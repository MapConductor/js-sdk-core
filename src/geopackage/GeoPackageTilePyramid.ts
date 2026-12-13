import type { SqliteDatabase } from '../sqlite/SqliteDatabase';
import type { GeoPackageContent, GeoPackageSpatialRefSys } from './GeoPackage';

/** A row of `gpkg_tile_matrix`: one zoom level of a pyramid. */
export interface GeoPackageTileMatrix {
    readonly zoomLevel: number;
    readonly matrixWidth: number;
    readonly matrixHeight: number;
    readonly tileWidth: number;
    readonly tileHeight: number;
    readonly pixelXSize: number;
    readonly pixelYSize: number;
}

/** What the tiles are, told from their first bytes. */
export type GeoPackageTileFormat = 'png' | 'jpeg' | 'webp' | 'mvt' | 'unknown';

/** Where a GeoPackage zoom level sits in the map's XYZ grid. */
interface XyzLevel {
    readonly zoomLevel: number;
    readonly columnOffset: number;
    readonly rowOffset: number;
    readonly matrixWidth: number;
    readonly matrixHeight: number;
}

/** The width of the Web Mercator world in metres: 2πr, r = 6,378,137 m. */
const WORLD = 2 * Math.PI * 6378137;

/** EPSG and ESRI codes that mean spherical Web Mercator. */
const WEB_MERCATOR_CODES = new Set([3857, 900913, 3785, 102100, 102113]);

/** Is `srs` the spherical Mercator the map draws in? */
export function isWebMercator(srs: GeoPackageSpatialRefSys | null): boolean {
    if (!srs) return false;
    const organization = srs.organization.toUpperCase();
    if ((organization === 'EPSG' || organization === 'ESRI') && WEB_MERCATOR_CODES.has(srs.organizationCoordsysId)) {
        return true;
    }
    return /Pseudo[- ]Mercator|Popular Visuali[sz]ation/i.test(srs.definition);
}

/** Whole when within a millionth: a matrix written in floating point is never exact. */
function whole(value: number): number | null {
    const rounded = Math.round(value);
    return Math.abs(value - rounded) < 1e-6 * Math.max(1, Math.abs(value)) ? rounded : null;
}

/**
 * A tile table seen through the map's XYZ grid: `getTile(z, x, y)` finds the
 * GeoPackage tile that is that XYZ tile.
 *
 * A zoom level counts only where its tiles line up with XYZ tiles: Web
 * Mercator, square tiles whose span is the world divided by a power of two,
 * and a matrix origin on a tile corner. GDAL's GoogleMapsCompatible output is
 * like that at every level; a pyramid fitted to its data's own bounds may be
 * like that only at some, and the rest are left out rather than drawn in the
 * wrong place.
 */
export class GeoPackageTilePyramid {
    private constructor(
        private readonly database: SqliteDatabase,
        /** The `gpkg_contents` row of the table. */
        readonly content: GeoPackageContent,
        /** The zoom levels as written, deepest last. */
        readonly matrices: readonly GeoPackageTileMatrix[],
        private readonly levels: ReadonlyMap<number, XyzLevel>,
        /** What the tiles are, from the first one stored. */
        readonly format: GeoPackageTileFormat,
        /** The tiles' edge in pixels, at the shallowest level the map can use. */
        readonly tileSize: number,
        /** The area covered, in degrees. */
        readonly bounds: { west: number; south: number; east: number; north: number },
    ) {}

    /** The XYZ zooms the pyramid has tiles for, shallowest first. */
    get zooms(): number[] {
        return [...this.levels.keys()].sort((a, b) => a - b);
    }

    get minZoom(): number {
        return this.zooms[0];
    }

    get maxZoom(): number {
        const zooms = this.zooms;
        return zooms[zooms.length - 1];
    }

    /** @internal Built by {@link GeoPackage.tilePyramid}. */
    static async create(
        database: SqliteDatabase,
        content: GeoPackageContent,
        srs: GeoPackageSpatialRefSys | null,
        set: { minX: number; minY: number; maxX: number; maxY: number },
        matrices: GeoPackageTileMatrix[],
    ): Promise<GeoPackageTilePyramid> {
        if (!isWebMercator(srs)) {
            const name = srs ? `${srs.name} (${srs.organization}:${srs.organizationCoordsysId})` : 'an unknown system';
            throw new Error(
                `the tiles of ${content.tableName} are in ${name}; only Web Mercator (EPSG:3857) tiles can be shown`,
            );
        }
        const sorted = [...matrices].sort((a, b) => a.zoomLevel - b.zoomLevel);
        const levels = new Map<number, XyzLevel>();
        for (const matrix of sorted) {
            const spanX = matrix.tileWidth * matrix.pixelXSize;
            const spanY = matrix.tileHeight * matrix.pixelYSize;
            if (!(spanX > 0) || Math.abs(spanX - spanY) > 1e-6 * spanX) continue;
            const tilesAcross = whole(WORLD / spanX);
            if (tilesAcross === null || (tilesAcross & (tilesAcross - 1)) !== 0) continue;
            const z = Math.log2(tilesAcross);
            const columnOffset = whole((set.minX + WORLD / 2) / spanX);
            const rowOffset = whole((WORLD / 2 - set.maxY) / spanY);
            if (columnOffset === null || rowOffset === null) continue;
            if (!levels.has(z)) {
                levels.set(z, {
                    zoomLevel: matrix.zoomLevel,
                    columnOffset,
                    rowOffset,
                    matrixWidth: matrix.matrixWidth,
                    matrixHeight: matrix.matrixHeight,
                });
            }
        }
        if (levels.size === 0) {
            throw new Error(`no zoom level of ${content.tableName} lines up with the Web Mercator XYZ grid`);
        }

        let format: GeoPackageTileFormat = 'unknown';
        for await (const row of database.rows(content.tableName)) {
            const data = row.values.tile_data;
            if (data instanceof Uint8Array) format = await detectFormat(data);
            break;
        }
        const shallowest = Math.min(...levels.keys());
        const tileSize =
            sorted.find((matrix) => matrix.zoomLevel === levels.get(shallowest)!.zoomLevel)?.tileWidth ?? 256;
        // The matrix set may cover the whole world (GoogleMapsCompatible);
        // gpkg_contents gives the data's own extent, when it is in the same
        // system.
        const extent = content.bounds && content.srsId === srs?.srsId ? content.bounds : set;
        const bounds = {
            west: mercatorXToLongitude(extent.minX),
            south: mercatorYToLatitude(extent.minY),
            east: mercatorXToLongitude(extent.maxX),
            north: mercatorYToLatitude(extent.maxY),
        };
        return new GeoPackageTilePyramid(database, content, sorted, levels, format, tileSize, bounds);
    }

    /**
     * The XYZ tile `z`/`x`/`y` (y down, as GeoPackage rows are), as stored --
     * an image, or an MVT tile with any gzip taken off; null when there is no
     * tile there.
     *
     * @throws when it cannot be read now -- the network, not the file
     */
    async getTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array | null> {
        const level = this.levels.get(z);
        if (!level) return null;
        const column = x - level.columnOffset;
        const row = y - level.rowOffset;
        if (column < 0 || row < 0 || column >= level.matrixWidth || row >= level.matrixHeight) return null;
        const [found] = await this.database.lookup(
            this.content.tableName,
            { zoom_level: level.zoomLevel, tile_column: column, tile_row: row },
            signal,
        );
        const data = found?.values.tile_data;
        if (!(data instanceof Uint8Array) || data.length === 0) return null;
        return isGzip(data) ? gunzip(data) : data;
    }
}

function isGzip(bytes: Uint8Array): boolean {
    return bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function detectFormat(bytes: Uint8Array): Promise<GeoPackageTileFormat> {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
    if (
        String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
        String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
    ) {
        return 'webp';
    }
    const plain = isGzip(bytes) ? await gunzip(bytes) : bytes;
    // An MVT tile is a protobuf whose fields are layers: field 3, length-delimited.
    if (plain.length === 0 || plain[0] === 0x1a) return 'mvt';
    return 'unknown';
}

function mercatorXToLongitude(x: number): number {
    return Math.max(-180, Math.min(180, (x / (WORLD / 2)) * 180));
}

function mercatorYToLatitude(y: number): number {
    const clamped = Math.max(-WORLD / 2, Math.min(WORLD / 2, y));
    return (Math.atan(Math.sinh((clamped / (WORLD / 2)) * Math.PI)) * 180) / Math.PI;
}
