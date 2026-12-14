import type { GeoPackage } from './GeoPackage';
import type { GeoPackageFeature, GeoPackageFeatureTable, GeoPackageLonLatBounds } from './GeoPackageFeatureTable';
import type { GeoPackageGeometry, GeoPackagePosition } from './GeoPackageGeometry';
import { encodeMvt, type MvtFeature, type MvtLayer } from './MvtEncoder';

/** Tile units per tile edge. */
export const GEOPACKAGE_TILE_EXTENT = 4096;
/** How far past its edges a tile carries geometry, in tile units, so strokes and labels meet across the seam. */
const BUFFER = 256;
/**
 * How far a simplified line may stray, in tile units: half a pixel of a
 * 512-pixel tile, a quarter on a 2x screen.
 */
const TOLERANCE = 4;
/** About how many features one tile is allowed to need at the shallowest zoom. */
const FEATURES_PER_TILE = 16384;
/** The deepest zoom tiles are made for; deeper, the map magnifies these. */
const DEFAULT_MAX_ZOOM = 18;

const MAX_LATITUDE = 85.0511287798066;

export interface GeoPackageVectorTilesOptions {
    /** The feature tables to serve; every one the map can show when left out. */
    readonly tables?: readonly string[];
    readonly signal?: AbortSignal;
}

/** A feature table that could not be opened, and why. */
export interface GeoPackageSkippedTable {
    readonly tableName: string;
    readonly reason: string;
}

/**
 * Feature tables cut into Mapbox Vector Tiles as the map asks for them: one
 * MVT layer per table, named after it, with the table's columns as
 * attributes and the rowid as the feature id.
 *
 * Nothing is prepared ahead: a tile is a search of each table's spatial index
 * for the tile's area, the rows found, and the geometry projected, clipped and
 * simplified into the tile. So a remote file of any size costs only the rows
 * a tile needs -- and a table dense enough to need too many rows in one
 * tile is left out of the shallow zooms ({@link minZoom}).
 *
 * android-geopackage's and ios-geopackage's `GeoPackageVectorTiles` are the
 * same class.
 */
export class GeoPackageVectorTiles {
    private constructor(
        /** The tables served, a layer each. */
        readonly tables: readonly GeoPackageFeatureTable[],
        /** Tables asked for (or found) that cannot be shown. */
        readonly skipped: readonly GeoPackageSkippedTable[],
        /** Per table, the shallowest zoom it is put in tiles at. */
        private readonly minZooms: ReadonlyMap<string, number>,
    ) {}

    static async open(geoPackage: GeoPackage, options: GeoPackageVectorTilesOptions = {}): Promise<GeoPackageVectorTiles> {
        const names = options.tables ?? geoPackage.featureTables().map((content) => content.tableName);
        const tables: GeoPackageFeatureTable[] = [];
        const skipped: GeoPackageSkippedTable[] = [];
        const minZooms = new Map<string, number>();
        for (const name of names) {
            try {
                const table = await geoPackage.featureTable(name, options.signal);
                tables.push(table);
                minZooms.set(table.tableName, shallowestZoom(table));
            } catch (error) {
                if (options.signal?.aborted) throw error;
                skipped.push({ tableName: name, reason: error instanceof Error ? error.message : String(error) });
            }
        }
        return new GeoPackageVectorTiles(tables, skipped, minZooms);
    }

    /** The layer names: the tables' names. */
    get layerNames(): string[] {
        return this.tables.map((table) => table.tableName);
    }

    /** The shallowest zoom any table is in tiles at. */
    get minZoom(): number {
        return this.tables.length === 0 ? 0 : Math.min(...this.minZooms.values());
    }

    /** The deepest zoom tiles are made for; deeper, a map magnifies these. */
    get maxZoom(): number {
        return DEFAULT_MAX_ZOOM;
    }

    /** The shallowest zoom `table` is put in tiles at. */
    minZoomOf(table: string): number | undefined {
        const found = this.tables.find((t) => t.tableName.toLowerCase() === table.toLowerCase());
        return found ? this.minZooms.get(found.tableName) : undefined;
    }

    /** What the tables cover, in degrees; null when any table does not say. */
    get bounds(): GeoPackageLonLatBounds | null {
        if (this.tables.length === 0 || this.tables.some((table) => !table.bounds)) return null;
        return {
            west: Math.min(...this.tables.map((t) => t.bounds!.west)),
            south: Math.min(...this.tables.map((t) => t.bounds!.south)),
            east: Math.max(...this.tables.map((t) => t.bounds!.east)),
            north: Math.max(...this.tables.map((t) => t.bounds!.north)),
        };
    }

    /**
     * The tile `z`/`x`/`y` (XYZ, y down) as MVT; empty -- zero bytes, which
     * every reader takes as a tile with nothing in it -- when no feature is
     * there.
     *
     * @param layers only these tables, when given: what a style draws, so
     *   tables it does not draw are not read
     * @throws when it cannot be read now -- the network, not the file
     */
    async getTile(
        z: number,
        x: number,
        y: number,
        options: { layers?: readonly string[]; signal?: AbortSignal } = {},
    ): Promise<Uint8Array> {
        const wanted = options.layers?.map((name) => name.toLowerCase());
        const tables = this.tables.filter(
            (table) =>
                (!wanted || wanted.includes(table.tableName.toLowerCase())) &&
                z >= (this.minZooms.get(table.tableName) ?? 0),
        );
        if (tables.length === 0) return new Uint8Array(0);
        const transform = new TileTransform(z, x, y);
        const area = transform.area();
        const layers: MvtLayer[] = await Promise.all(
            tables.map(async (table) => {
                const features = await table.features(area, options.signal);
                const encoded: MvtFeature[] = [];
                for (const feature of features) cutFeature(feature, transform, encoded);
                return { name: table.tableName, extent: GEOPACKAGE_TILE_EXTENT, features: encoded };
            }),
        );
        return encodeMvt(layers);
    }
}

/**
 * The shallowest zoom at which `table` needs no more than about
 * {@link FEATURES_PER_TILE} features in a tile, its features taken as spread
 * evenly over its bounds. A table without an index is read whole anyway, so
 * it is in every zoom.
 */
function shallowestZoom(table: GeoPackageFeatureTable): number {
    const count = table.estimatedCount;
    if (!table.spatialIndex || count === null || count <= FEATURES_PER_TILE) return 0;
    const bounds = table.bounds ?? { west: -180, south: -MAX_LATITUDE, east: 180, north: MAX_LATITUDE };
    for (let z = 0; z < DEFAULT_MAX_ZOOM; z++) {
        const n = 2 ** z;
        // Tiles the bounds span, at least one each way.
        const across = Math.max(1, Math.ceil(((bounds.east - bounds.west) / 360) * n));
        const down = Math.max(1, Math.ceil(Math.abs(mercatorY(bounds.south) - mercatorY(bounds.north)) * n));
        const tiles = across * down;
        if (count / tiles <= FEATURES_PER_TILE) return z;
    }
    return DEFAULT_MAX_ZOOM;
}

/** Latitude to the Mercator y of the unit square, 0 at the top. */
function mercatorY(latitude: number): number {
    const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));
    const r = (clamped * Math.PI) / 180;
    return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
}

/** Degrees to the units of one tile, and the tile's area back in degrees. */
class TileTransform {
    private readonly scale: number;

    constructor(
        z: number,
        private readonly x: number,
        private readonly y: number,
    ) {
        this.scale = 2 ** z;
    }

    project([longitude, latitude]: GeoPackagePosition): [number, number] {
        return [
            (((longitude + 180) / 360) * this.scale - this.x) * GEOPACKAGE_TILE_EXTENT,
            (mercatorY(latitude) * this.scale - this.y) * GEOPACKAGE_TILE_EXTENT,
        ];
    }

    /** The tile and its buffer, in degrees. */
    area(): GeoPackageLonLatBounds {
        const margin = BUFFER / GEOPACKAGE_TILE_EXTENT;
        const lon = (u: number): number => (u / this.scale) * 360 - 180;
        const lat = (v: number): number => {
            const n = Math.PI * (1 - (2 * v) / this.scale);
            return (Math.atan(Math.sinh(n)) * 180) / Math.PI;
        };
        return {
            west: lon(this.x - margin),
            east: lon(this.x + 1 + margin),
            north: lat(Math.max(0, this.y - margin)),
            south: lat(Math.min(this.scale, this.y + 1 + margin)),
        };
    }
}

const LOW = -BUFFER;
const HIGH = GEOPACKAGE_TILE_EXTENT + BUFFER;

/** Adds `feature`, cut to the tile, to `out`: one MVT feature per kind of geometry it holds. */
function cutFeature(feature: GeoPackageFeature, transform: TileTransform, out: MvtFeature[]): void {
    if (!feature.geometry) return;
    const points: number[][] = [];
    const lines: number[][] = [];
    const rings: number[][] = [];
    collect(feature.geometry, transform, points, lines, rings);
    const base = { id: feature.id, properties: feature.properties };
    if (points.length > 0) out.push({ ...base, type: 1, parts: points });
    if (lines.length > 0) out.push({ ...base, type: 2, parts: lines });
    if (rings.length > 0) out.push({ ...base, type: 3, parts: rings });
}

function collect(
    geometry: GeoPackageGeometry,
    transform: TileTransform,
    points: number[][],
    lines: number[][],
    rings: number[][],
): void {
    switch (geometry.type) {
        case 'Point':
            addPoint(geometry.coordinates, transform, points);
            return;
        case 'MultiPoint':
            for (const p of geometry.coordinates) addPoint(p, transform, points);
            return;
        case 'LineString':
            addLine(geometry.coordinates, transform, lines);
            return;
        case 'MultiLineString':
            for (const line of geometry.coordinates) addLine(line, transform, lines);
            return;
        case 'Polygon':
            addPolygon(geometry.coordinates, transform, rings);
            return;
        case 'MultiPolygon':
            for (const polygon of geometry.coordinates) addPolygon(polygon, transform, rings);
            return;
        case 'GeometryCollection':
            for (const part of geometry.geometries) collect(part, transform, points, lines, rings);
    }
}

function addPoint(position: GeoPackagePosition, transform: TileTransform, out: number[][]): void {
    const [x, y] = transform.project(position);
    if (x < LOW || x > HIGH || y < LOW || y > HIGH) return;
    out.push([Math.round(x), Math.round(y)]);
}

function addLine(line: GeoPackagePosition[], transform: TileTransform, out: number[][]): void {
    if (line.length < 2) return;
    const projected = line.map((p) => transform.project(p));
    for (const part of clipLine(projected)) {
        const rounded = simplify(dedupe(part), TOLERANCE);
        if (rounded.length >= 4) out.push(rounded);
    }
}

function addPolygon(polygon: GeoPackagePosition[][], transform: TileTransform, out: number[][]): void {
    let exterior = true;
    for (const ring of polygon) {
        const isExterior = exterior;
        exterior = false;
        if (ring.length < 4) {
            if (isExterior) return;
            continue;
        }
        let projected = ring.map((p) => transform.project(p));
        // Rings are closed in the file; the clipper and MVT want them open.
        const first = projected[0];
        const last = projected[projected.length - 1];
        if (first[0] === last[0] && first[1] === last[1]) projected = projected.slice(0, -1);
        const clipped = clipRing(projected);
        let flat = simplifyRing(dedupeRing(clipped), TOLERANCE);
        if (flat.length < 6) {
            // A shell that vanishes takes its holes with it.
            if (isExterior) return;
            continue;
        }
        const area = signedArea(flat);
        if (area === 0) {
            if (isExterior) return;
            continue;
        }
        // Exterior rings have positive area in tile units (y down), holes negative.
        if ((area > 0) !== isExterior) flat = reverseRing(flat);
        out.push(flat);
    }
}

/** The parts of a projected line inside the buffered tile (Liang–Barsky per segment). */
function clipLine(line: [number, number][]): [number, number][][] {
    const parts: [number, number][][] = [];
    let current: [number, number][] = [];
    for (let i = 0; i < line.length - 1; i++) {
        const segment = clipSegment(line[i], line[i + 1]);
        if (!segment) {
            if (current.length > 0) parts.push(current);
            current = [];
            continue;
        }
        const [a, b] = segment;
        const tail = current[current.length - 1];
        if (!tail || tail[0] !== a[0] || tail[1] !== a[1]) {
            if (current.length > 0) parts.push(current);
            current = [a];
        }
        // A segment that left the tile is followed by one that misses it, or
        // comes back in somewhere else: either way a new part starts.
        current.push(b);
    }
    if (current.length > 0) parts.push(current);
    return parts;
}

function clipSegment(a: [number, number], b: [number, number]): [[number, number], [number, number]] | null {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    let t0 = 0;
    let t1 = 1;
    const edges: [number, number][] = [
        [-dx, a[0] - LOW],
        [dx, HIGH - a[0]],
        [-dy, a[1] - LOW],
        [dy, HIGH - a[1]],
    ];
    for (const [p, q] of edges) {
        if (p === 0) {
            if (q < 0) return null;
            continue;
        }
        const t = q / p;
        if (p < 0) {
            if (t > t1) return null;
            if (t > t0) t0 = t;
        } else {
            if (t < t0) return null;
            if (t < t1) t1 = t;
        }
    }
    const start: [number, number] = t0 === 0 ? a : [a[0] + t0 * dx, a[1] + t0 * dy];
    const end: [number, number] = t1 === 1 ? b : [a[0] + t1 * dx, a[1] + t1 * dy];
    return [start, end];
}

/** A ring cut to the buffered tile (Sutherland–Hodgman); open in, open out. */
function clipRing(ring: [number, number][]): [number, number][] {
    let points = ring;
    const edges: [(p: [number, number]) => boolean, (a: [number, number], b: [number, number]) => [number, number]][] = [
        [(p) => p[0] >= LOW, (a, b) => atX(a, b, LOW)],
        [(p) => p[0] <= HIGH, (a, b) => atX(a, b, HIGH)],
        [(p) => p[1] >= LOW, (a, b) => atY(a, b, LOW)],
        [(p) => p[1] <= HIGH, (a, b) => atY(a, b, HIGH)],
    ];
    for (const [inside, cross] of edges) {
        if (points.length === 0) break;
        const next: [number, number][] = [];
        let previous = points[points.length - 1];
        let previousInside = inside(previous);
        for (const point of points) {
            const pointInside = inside(point);
            if (pointInside) {
                if (!previousInside) next.push(cross(previous, point));
                next.push(point);
            } else if (previousInside) {
                next.push(cross(previous, point));
            }
            previous = point;
            previousInside = pointInside;
        }
        points = next;
    }
    return points;
}

function atX(a: [number, number], b: [number, number], x: number): [number, number] {
    return [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
}

function atY(a: [number, number], b: [number, number], y: number): [number, number] {
    return [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
}

/** Rounded to whole units, flat, consecutive repeats dropped. */
function dedupe(points: [number, number][]): number[] {
    const out: number[] = [];
    for (const [x, y] of points) {
        const rx = Math.round(x);
        const ry = Math.round(y);
        const n = out.length;
        if (n >= 2 && out[n - 2] === rx && out[n - 1] === ry) continue;
        out.push(rx, ry);
    }
    return out;
}

/** {@link dedupe}, and the last point dropped when it is the first again. */
function dedupeRing(points: [number, number][]): number[] {
    const out = dedupe(points);
    while (out.length >= 4 && out[0] === out[out.length - 2] && out[1] === out[out.length - 1]) out.length -= 2;
    return out;
}

/** Douglas–Peucker over a flat line, ends kept. */
function simplify(flat: number[], tolerance: number): number[] {
    const n = flat.length / 2;
    if (n <= 2) return flat;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[n - 1] = 1;
    const stack: [number, number][] = [[0, n - 1]];
    const squared = tolerance * tolerance;
    while (stack.length > 0) {
        const [first, last] = stack.pop()!;
        let farthest = -1;
        let max = squared;
        for (let i = first + 1; i < last; i++) {
            const d = segmentDistanceSquared(flat, i, first, last);
            if (d > max) {
                max = d;
                farthest = i;
            }
        }
        if (farthest >= 0) {
            keep[farthest] = 1;
            stack.push([first, farthest], [farthest, last]);
        }
    }
    const out: number[] = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(flat[i * 2], flat[i * 2 + 1]);
    return out;
}

/** {@link simplify} for an open ring: split at the point farthest from the first, so both halves have fixed ends. */
function simplifyRing(flat: number[], tolerance: number): number[] {
    const n = flat.length / 2;
    if (n <= 4) return flat;
    let far = 0;
    let max = -1;
    for (let i = 1; i < n; i++) {
        const dx = flat[i * 2] - flat[0];
        const dy = flat[i * 2 + 1] - flat[1];
        const d = dx * dx + dy * dy;
        if (d > max) {
            max = d;
            far = i;
        }
    }
    const first = simplify(flat.slice(0, far * 2 + 2), tolerance);
    const second = simplify([...flat.slice(far * 2), flat[0], flat[1]], tolerance);
    // The halves share the far point; the second ends where the first began.
    return [...first, ...second.slice(2, -2)];
}

function segmentDistanceSquared(flat: number[], i: number, a: number, b: number): number {
    const px = flat[i * 2];
    const py = flat[i * 2 + 1];
    const ax = flat[a * 2];
    const ay = flat[a * 2 + 1];
    const dx = flat[b * 2] - ax;
    const dy = flat[b * 2 + 1] - ay;
    const length = dx * dx + dy * dy;
    let t = length === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / length;
    t = Math.max(0, Math.min(1, t));
    const ex = ax + t * dx - px;
    const ey = ay + t * dy - py;
    return ex * ex + ey * ey;
}

/** The surveyor's formula over an open flat ring, in tile units (y down). */
function signedArea(flat: number[]): number {
    let sum = 0;
    const n = flat.length / 2;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        sum += flat[i * 2] * flat[j * 2 + 1] - flat[j * 2] * flat[i * 2 + 1];
    }
    return sum / 2;
}

function reverseRing(flat: number[]): number[] {
    const out: number[] = new Array(flat.length);
    const n = flat.length / 2;
    for (let i = 0; i < n; i++) {
        out[i * 2] = flat[(n - 1 - i) * 2];
        out[i * 2 + 1] = flat[(n - 1 - i) * 2 + 1];
    }
    return out;
}
