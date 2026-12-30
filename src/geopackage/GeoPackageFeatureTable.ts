import { geoPackageClickBox, geoPackageGeometryHit } from './GeoPackageHitTest';
import type { SqliteDatabase } from '../sqlite/SqliteDatabase';
import type { SqliteColumn } from '../sqlite/SqliteSchema';
import type { SqliteValue } from '../sqlite/SqliteRecord';
import type { GeoPackageContent, GeoPackageSpatialRefSys } from './GeoPackage';
import {
    decodeGeoPackageGeometry,
    mapPositions,
    type GeoPackageEnvelope,
    type GeoPackageGeometry,
    type GeoPackagePosition,
} from './GeoPackageGeometry';
import { GeoPackageRTree } from './GeoPackageRTree';
import { isWebMercator } from './GeoPackageTilePyramid';

/** An attribute as handed out: blobs are left out, and integers too big for a number become text. */
export type GeoPackagePropertyValue = string | number | boolean | null;

/** A row of a feature table, with its geometry in longitude and latitude. */
export interface GeoPackageFeature {
    /** The row's id (its rowid). */
    readonly id: number;
    /** In degrees, x longitude and y latitude; null when the row has none. */
    readonly geometry: GeoPackageGeometry | null;
    readonly properties: Readonly<Record<string, GeoPackagePropertyValue>>;
}

/** An area in degrees. */
export interface GeoPackageLonLatBounds {
    readonly west: number;
    readonly south: number;
    readonly east: number;
    readonly north: number;
}

/** A row of `gpkg_geometry_columns`. */
export interface GeoPackageGeometryColumn {
    readonly tableName: string;
    readonly columnName: string;
    /** `'GEOMETRY'`, `'POINT'`, `'MULTIPOLYGON'`, … as written. */
    readonly geometryTypeName: string;
    readonly srsId: number;
}

/**
 * Geographic systems whose longitude and latitude are WGS 84's to within a
 * metre or two -- national realisations of the same frame -- so they are drawn
 * as they are. A datum that differs by more (Tokyo, NAD27, ED50) is refused.
 */
const WGS84_LIKE = new Set([
    4326, // WGS 84
    4258, // ETRS89
    4269, // NAD83
    4283, // GDA94
    7844, // GDA2020
    4612, // JGD2000
    6668, // JGD2011
    4167, // NZGD2000
    4490, // CGCS2000
]);

/** The radius of the spherical Mercator, in metres. */
const RADIUS = 6378137;
/** How far north and south Web Mercator reaches, in degrees. */
const MAX_LATITUDE = 85.0511287798066;

/** How a table's coordinates become degrees. */
type Projection = 'lonlat' | 'mercator';

/** The projection the map can turn `srs` into, or null when it cannot. */
export function projectionOf(srsId: number, srs: GeoPackageSpatialRefSys | null): Projection | null {
    // 0 is the standard's "undefined geographic" system: degrees, frame unsaid.
    if (srsId === 0) return 'lonlat';
    if (!srs) return null;
    if (isWebMercator(srs)) return 'mercator';
    const organization = srs.organization.toUpperCase();
    if (organization === 'EPSG' && WGS84_LIKE.has(srs.organizationCoordsysId)) return 'lonlat';
    if (organization === 'OGC' && (srs.organizationCoordsysId === 84 || /CRS84/i.test(srs.name))) return 'lonlat';
    return null;
}

function toLonLat(projection: Projection): ((position: GeoPackagePosition) => GeoPackagePosition) | null {
    if (projection === 'lonlat') return null;
    return ([x, y]) => [
        (x / RADIUS) * (180 / Math.PI),
        (Math.atan(Math.sinh(y / RADIUS)) * 180) / Math.PI,
    ];
}

function boxInTable(projection: Projection, area: GeoPackageLonLatBounds): GeoPackageEnvelope {
    if (projection === 'lonlat') {
        return { minX: area.west, maxX: area.east, minY: area.south, maxY: area.north };
    }
    const y = (latitude: number): number => {
        const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));
        return RADIUS * Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360));
    };
    // A box reaching a pole reaches the edge of the Mercator world, and
    // beyond: geometry written past ±85° is still found.
    const north = area.north >= MAX_LATITUDE ? Infinity : y(area.north);
    const south = area.south <= -MAX_LATITUDE ? -Infinity : y(area.south);
    return {
        minX: (area.west * Math.PI * RADIUS) / 180,
        maxX: (area.east * Math.PI * RADIUS) / 180,
        minY: south,
        maxY: north,
    };
}

/** How many rows are fetched at once after a search. */
const ROW_CONCURRENCY = 64;

/**
 * A feature table: rows with a geometry column, read by area through the
 * table's spatial index.
 *
 * Geometry comes out in longitude and latitude whatever the table is stored
 * in, as long as the map can show it as it is: WGS 84 and the national frames
 * that match it to a metre or two (JGD2011, ETRS89, NAD83, …), and Web
 * Mercator. Anything else -- a national grid, a UTM zone -- is refused by
 * name, for now, rather than drawn in the wrong place.
 *
 * android-geopackage's and ios-geopackage's `GeoPackageFeatureTable` are the
 * same class.
 */
export class GeoPackageFeatureTable {
    /** Rowids and boxes of a table without an index, read once. */
    private everything: Promise<{ rowid: number; box: GeoPackageEnvelope }[]> | null = null;

    private constructor(
        private readonly database: SqliteDatabase,
        /** The `gpkg_contents` row of the table. */
        readonly content: GeoPackageContent,
        /** The table's row in `gpkg_geometry_columns`. */
        readonly geometryColumn: GeoPackageGeometryColumn,
        /** The columns other than the id and the geometry: what goes in `properties`. */
        readonly attributeColumns: readonly SqliteColumn[],
        /** The table's spatial index; null when it has none, and is read whole on first use. */
        readonly spatialIndex: GeoPackageRTree | null,
        private readonly projection: Projection,
        /** The geometry column's name as the table spells it. */
        private readonly geometryKey: string,
        /** What the table covers, in degrees; null when nobody wrote it down. */
        readonly bounds: GeoPackageLonLatBounds | null,
        /** How many features, when the file says (GDAL's `gpkg_ogr_contents`) or the index can guess. */
        readonly estimatedCount: number | null,
    ) {}

    get tableName(): string {
        return this.content.tableName;
    }

    /** @internal Built by {@link GeoPackage.featureTable}. */
    static async create(
        database: SqliteDatabase,
        content: GeoPackageContent,
        geometryColumn: GeoPackageGeometryColumn,
        srs: GeoPackageSpatialRefSys | null,
        signal?: AbortSignal,
    ): Promise<GeoPackageFeatureTable> {
        const projection = projectionOf(geometryColumn.srsId, srs);
        if (!projection) {
            const name = srs ? `${srs.name} (${srs.organization}:${srs.organizationCoordsysId})` : `srs ${geometryColumn.srsId}`;
            throw new Error(
                `the features of ${content.tableName} are in ${name}; only longitude/latitude (WGS 84 and frames like it) and Web Mercator can be shown`,
            );
        }
        const info = database.table(content.tableName);
        if (!info) throw new Error(`no table named ${content.tableName}`);
        const geometryName = geometryColumn.columnName.toLowerCase();
        const geometryKey = info.columns.find((column) => column.name.toLowerCase() === geometryName)?.name;
        if (!geometryKey) throw new Error(`${content.tableName} has no column ${geometryColumn.columnName}`);
        const attributeColumns = info.columns.filter(
            (column) => column.name !== info.rowidColumn && column.name !== geometryKey,
        );
        const index = await GeoPackageRTree.open(database, content.tableName, geometryColumn.columnName, signal);

        let bounds: GeoPackageLonLatBounds | null = null;
        if (content.bounds && (content.srsId === null || content.srsId === geometryColumn.srsId)) {
            const convert = toLonLat(projection) ?? ((p: GeoPackagePosition) => p);
            const [west, south] = convert([content.bounds.minX, content.bounds.minY]);
            const [east, north] = convert([content.bounds.maxX, content.bounds.maxY]);
            if ([west, south, east, north].every(Number.isFinite) && west <= east && south <= north) {
                bounds = { west, south, east, north };
            }
        }

        let estimatedCount: number | null = null;
        if (database.table('gpkg_ogr_contents')) {
            const [row] = await database
                .lookup('gpkg_ogr_contents', { table_name: content.tableName }, signal)
                .catch(() => []);
            const count = row?.values.feature_count;
            if (typeof count === 'number' || typeof count === 'bigint') estimatedCount = Number(count);
        }
        if (estimatedCount === null && index) estimatedCount = Math.round(index.estimateCount());

        return new GeoPackageFeatureTable(
            database,
            content,
            geometryColumn,
            attributeColumns,
            index,
            projection,
            geometryKey,
            bounds,
            estimatedCount,
        );
    }

    /**
     * The features whose extent meets `area` (in degrees), or every feature
     * when it is left out.
     *
     * With a spatial index this reads the index nodes along the way and the
     * rows found, nothing else. A table without one is read whole the first
     * time, and its rows' extents kept for the searches after.
     */
    async features(area?: GeoPackageLonLatBounds, signal?: AbortSignal): Promise<GeoPackageFeature[]> {
        const box = area ? boxInTable(this.projection, area) : null;
        let rowids: number[];
        if (this.spatialIndex && box) {
            rowids = await this.spatialIndex.search(box, signal);
        } else {
            const all = await this.withoutIndex(signal);
            rowids = all.filter((entry) => !box || meets(entry.box, box)).map((entry) => entry.rowid);
        }
        rowids.sort((a, b) => a - b);
        const found: GeoPackageFeature[] = [];
        for (let i = 0; i < rowids.length; i += ROW_CONCURRENCY) {
            const rows = await Promise.all(
                rowids.slice(i, i + ROW_CONCURRENCY).map((rowid) => this.database.row(this.tableName, rowid, signal)),
            );
            for (const row of rows) {
                if (!row) continue;
                const feature = this.toFeature(row.rowid, row.values, box);
                if (feature) found.push(feature);
            }
        }
        return found;
    }

    /**
     * The features a click at a point hits, at the camera's `zoom`: inside a
     * polygon, or within `tolerancePx` of a line, a point or an outline (see
     * {@link geoPackageGeometryHit}). Reads only the index nodes and rows near
     * the point. In the table's row order: the last is drawn on top.
     */
    async featuresAt(
        longitude: number,
        latitude: number,
        zoom: number,
        tolerancePx: number,
        signal?: AbortSignal,
    ): Promise<GeoPackageFeature[]> {
        const near = await this.features(geoPackageClickBox(longitude, latitude, zoom, tolerancePx), signal);
        return near.filter((feature) => feature.geometry && geoPackageGeometryHit(feature.geometry, longitude, latitude, zoom, tolerancePx));
    }

    /**
     * A row as a feature; null when a box is given and the geometry's own
     * extent misses it (the index's boxes are a little generous).
     */
    private toFeature(
        rowid: number,
        values: Readonly<Record<string, SqliteValue>>,
        box: GeoPackageEnvelope | null,
    ): GeoPackageFeature | null {
        const blob = values[this.geometryKey];
        let geometry: GeoPackageGeometry | null = null;
        if (blob instanceof Uint8Array && blob.length > 0) {
            const decoded = decodeGeoPackageGeometry(blob);
            if (box && decoded.envelope && !meets(decoded.envelope, box)) return null;
            const convert = toLonLat(this.projection);
            geometry = decoded.geometry && convert ? mapPositions(decoded.geometry, convert) : decoded.geometry;
        }
        const properties: Record<string, GeoPackagePropertyValue> = {};
        for (const column of this.attributeColumns) {
            const value = values[column.name];
            if (value instanceof Uint8Array) continue;
            if (typeof value === 'bigint') {
                properties[column.name] = Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
            } else if (/^BOOL/i.test(column.type) && typeof value === 'number') {
                properties[column.name] = value !== 0;
            } else {
                properties[column.name] = value ?? null;
            }
        }
        return { id: rowid, geometry, properties };
    }

    private withoutIndex(signal?: AbortSignal): Promise<{ rowid: number; box: GeoPackageEnvelope }[]> {
        if (!this.everything) {
            this.everything = (async () => {
                const all: { rowid: number; box: GeoPackageEnvelope }[] = [];
                for await (const row of this.database.rows(this.tableName, signal)) {
                    const blob = row.values[this.geometryKey];
                    if (!(blob instanceof Uint8Array) || blob.length === 0) continue;
                    const { envelope } = decodeGeoPackageGeometry(blob);
                    if (envelope) all.push({ rowid: row.rowid, box: envelope });
                }
                return all;
            })();
            // A read that failed is not kept: the next search tries again.
            this.everything.catch(() => {
                this.everything = null;
            });
        }
        return this.everything;
    }
}

function meets(a: GeoPackageEnvelope, b: GeoPackageEnvelope): boolean {
    return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

