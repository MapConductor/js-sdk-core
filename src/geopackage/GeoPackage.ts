import type { PMTilesByteSource } from '../pmtiles/PMTilesByteSource';
import { SqliteDatabase, type SqliteOpenOptions } from '../sqlite/SqliteDatabase';
import type { SqliteValue } from '../sqlite/SqliteRecord';
import { GeoPackageFeatureTable, type GeoPackageGeometryColumn } from './GeoPackageFeatureTable';
import { GeoPackageTilePyramid, type GeoPackageTileMatrix } from './GeoPackageTilePyramid';

/** A row of `gpkg_contents`: one table of tiles or features. */
export interface GeoPackageContent {
    readonly tableName: string;
    /** `'tiles'`, `'features'`, `'attributes'`, or an extension's own word such as `'vector-tiles'`. */
    readonly dataType: string;
    readonly identifier: string | null;
    readonly description: string | null;
    /** In the content's own spatial reference system; null when not given. */
    readonly bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
    readonly srsId: number | null;
}

/** A row of `gpkg_spatial_ref_sys`. */
export interface GeoPackageSpatialRefSys {
    readonly srsId: number;
    readonly name: string;
    readonly organization: string;
    readonly organizationCoordsysId: number;
    /** WKT, or `'undefined'`. */
    readonly definition: string;
}

/**
 * An OGC GeoPackage, read-only: a SQLite file read through
 * {@link SqliteDatabase}, so a remote one is read a page at a time with HTTP
 * Range requests and nothing beyond the platform is needed.
 *
 * android-geopackage's and ios-geopackage's `GeoPackage` read the same tables
 * through the platform's own SQLite.
 */
export class GeoPackage {
    private constructor(
        /** The database underneath, for tables this class does not cover. */
        readonly database: SqliteDatabase,
        private readonly contentRows: GeoPackageContent[],
        private readonly srs: ReadonlyMap<number, GeoPackageSpatialRefSys>,
        private readonly geometryColumnRows: GeoPackageGeometryColumn[],
    ) {}

    /**
     * Opens the GeoPackage at `location` -- a URL, absolute or relative to the
     * page -- or read through `source`.
     *
     * @throws when the file is not SQLite, or has no `gpkg_contents` table
     */
    static async open(location: string | PMTilesByteSource, options: SqliteOpenOptions = {}): Promise<GeoPackage> {
        const database = await SqliteDatabase.open(location, options);
        if (!database.table('gpkg_contents') || !database.table('gpkg_spatial_ref_sys')) {
            throw new Error('not a GeoPackage: it has no gpkg_contents or gpkg_spatial_ref_sys table');
        }
        const contents: GeoPackageContent[] = [];
        for await (const { values } of database.rows('gpkg_contents')) {
            const minX = num(values.min_x);
            const minY = num(values.min_y);
            const maxX = num(values.max_x);
            const maxY = num(values.max_y);
            contents.push({
                tableName: String(values.table_name),
                dataType: String(values.data_type),
                identifier: str(values.identifier),
                description: str(values.description),
                bounds:
                    minX !== null && minY !== null && maxX !== null && maxY !== null
                        ? { minX, minY, maxX, maxY }
                        : null,
                srsId: num(values.srs_id),
            });
        }
        const srs = new Map<number, GeoPackageSpatialRefSys>();
        for await (const { values } of database.rows('gpkg_spatial_ref_sys')) {
            const srsId = num(values.srs_id);
            if (srsId === null) continue;
            srs.set(srsId, {
                srsId,
                name: String(values.srs_name ?? ''),
                organization: String(values.organization ?? ''),
                organizationCoordsysId: num(values.organization_coordsys_id) ?? -1,
                definition: String(values.definition ?? 'undefined'),
            });
        }
        const geometryColumns: GeoPackageGeometryColumn[] = [];
        if (database.table('gpkg_geometry_columns')) {
            for await (const { values } of database.rows('gpkg_geometry_columns')) {
                geometryColumns.push({
                    tableName: String(values.table_name),
                    columnName: String(values.column_name),
                    geometryTypeName: String(values.geometry_type_name ?? 'GEOMETRY'),
                    srsId: num(values.srs_id) ?? 0,
                });
            }
        }
        return new GeoPackage(database, contents, srs, geometryColumns);
    }

    /** What the GeoPackage holds, one entry per table. */
    contents(): readonly GeoPackageContent[] {
        return this.contentRows;
    }

    /** The spatial reference system `srsId` names, or undefined. */
    spatialRefSys(srsId: number): GeoPackageSpatialRefSys | undefined {
        return this.srs.get(srsId);
    }

    /**
     * The tile tables: every content with a tile matrix set, raster or vector.
     * The kind of tile is told from the tiles themselves, not `data_type`,
     * which the vector tile extensions spell in more than one way.
     */
    tileTables(): readonly GeoPackageContent[] {
        const hasMatrixSet = this.database.table('gpkg_tile_matrix_set') !== undefined;
        if (!hasMatrixSet) return [];
        return this.contentRows.filter((content) => /tile/i.test(content.dataType));
    }

    /** The feature tables: every content with a geometry column. */
    featureTables(): readonly GeoPackageContent[] {
        return this.contentRows.filter((content) => this.geometryColumn(content.tableName) !== undefined);
    }

    /** The geometry column of `tableName`, from `gpkg_geometry_columns`. */
    geometryColumn(tableName: string): GeoPackageGeometryColumn | undefined {
        const lowered = tableName.toLowerCase();
        return this.geometryColumnRows.find((row) => row.tableName.toLowerCase() === lowered);
    }

    /**
     * The feature table `tableName`, or the first feature table when it is
     * omitted. Reads the root of its spatial index.
     *
     * @throws when there is no such table, or its geometry is in a system
     *   the map cannot show as it is
     */
    async featureTable(tableName?: string, signal?: AbortSignal): Promise<GeoPackageFeatureTable> {
        const tables = this.featureTables();
        const content = tableName
            ? tables.find((table) => table.tableName.toLowerCase() === tableName.toLowerCase())
            : tables[0];
        if (!content) {
            throw new Error(tableName ? `no feature table named ${tableName}` : 'the GeoPackage has no feature table');
        }
        const column = this.geometryColumn(content.tableName)!;
        return GeoPackageFeatureTable.create(this.database, content, column, this.srs.get(column.srsId) ?? null, signal);
    }

    /**
     * The tile pyramid in `tableName`, or the first tile table when it is
     * omitted.
     *
     * @throws when there is no such table, or its tiles are not in a
     *   projection the map can show as they are (Web Mercator only, for now)
     */
    async tilePyramid(tableName?: string, signal?: AbortSignal): Promise<GeoPackageTilePyramid> {
        const tables = this.tileTables();
        const content = tableName
            ? tables.find((table) => table.tableName.toLowerCase() === tableName.toLowerCase())
            : tables[0];
        if (!content) {
            throw new Error(tableName ? `no tile table named ${tableName}` : 'the GeoPackage has no tile table');
        }
        const [set] = await this.database.lookup('gpkg_tile_matrix_set', { table_name: content.tableName }, signal)
            .catch(async () => {
                // Some writers drop the primary key's index; the table is tiny.
                const rows = [];
                for await (const row of this.database.rows('gpkg_tile_matrix_set', signal)) {
                    if (String(row.values.table_name).toLowerCase() === content.tableName.toLowerCase()) rows.push(row);
                }
                return rows;
            });
        if (!set) throw new Error(`${content.tableName} has no row in gpkg_tile_matrix_set`);
        const srsId = num(set.values.srs_id) ?? -1;
        const matrices: GeoPackageTileMatrix[] = [];
        for await (const { values } of this.database.rows('gpkg_tile_matrix', signal)) {
            if (String(values.table_name).toLowerCase() !== content.tableName.toLowerCase()) continue;
            matrices.push({
                zoomLevel: num(values.zoom_level) ?? 0,
                matrixWidth: num(values.matrix_width) ?? 0,
                matrixHeight: num(values.matrix_height) ?? 0,
                tileWidth: num(values.tile_width) ?? 0,
                tileHeight: num(values.tile_height) ?? 0,
                pixelXSize: num(values.pixel_x_size) ?? 0,
                pixelYSize: num(values.pixel_y_size) ?? 0,
            });
        }
        return GeoPackageTilePyramid.create(
            this.database,
            content,
            this.srs.get(srsId) ?? null,
            {
                minX: num(set.values.min_x) ?? 0,
                minY: num(set.values.min_y) ?? 0,
                maxX: num(set.values.max_x) ?? 0,
                maxY: num(set.values.max_y) ?? 0,
            },
            matrices,
        );
    }
}

function num(value: SqliteValue | undefined): number | null {
    if (typeof value === 'number') return value;
    if (typeof value === 'bigint') return Number(value);
    return null;
}

function str(value: SqliteValue | undefined): string | null {
    return typeof value === 'string' ? value : null;
}
