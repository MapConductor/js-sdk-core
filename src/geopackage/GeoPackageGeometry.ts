/** A position: x and y in the geometry's own system. Z and M are dropped. */
export type GeoPackagePosition = [number, number];

/** A geometry in GeoJSON's shape, so it can be handed to anything that reads GeoJSON. */
export type GeoPackageGeometry =
    | { readonly type: 'Point'; readonly coordinates: GeoPackagePosition }
    | { readonly type: 'MultiPoint'; readonly coordinates: GeoPackagePosition[] }
    | { readonly type: 'LineString'; readonly coordinates: GeoPackagePosition[] }
    | { readonly type: 'MultiLineString'; readonly coordinates: GeoPackagePosition[][] }
    | { readonly type: 'Polygon'; readonly coordinates: GeoPackagePosition[][] }
    | { readonly type: 'MultiPolygon'; readonly coordinates: GeoPackagePosition[][][] }
    | { readonly type: 'GeometryCollection'; readonly geometries: GeoPackageGeometry[] };

/** The extent a geometry blob carries in its header, when it carries one. */
export interface GeoPackageEnvelope {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
}

/** A geometry column value, decoded. */
export interface DecodedGeoPackageGeometry {
    readonly srsId: number;
    readonly envelope: GeoPackageEnvelope | null;
    /** Null for an empty geometry. */
    readonly geometry: GeoPackageGeometry | null;
}

/** Doubles in the header's envelope, by the envelope indicator in the flags. */
const ENVELOPE_DOUBLES = [0, 4, 6, 6, 8];

/**
 * Decodes a GeoPackage geometry blob: the `GP` header, then the geometry as
 * ISO WKB. https://www.geopackage.org/spec/#gpb_format
 *
 * Points, line strings, polygons, their multi forms and collections, in 2D or
 * with Z and/or M (which are dropped). Curves are refused.
 *
 * @throws when the blob is not a GeoPackage geometry, or holds a curve
 */
export function decodeGeoPackageGeometry(blob: Uint8Array): DecodedGeoPackageGeometry {
    if (blob.length < 8 || blob[0] !== 0x47 || blob[1] !== 0x50) {
        throw new Error('not a GeoPackage geometry: no GP header');
    }
    const flags = blob[3];
    const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
    const littleHeader = (flags & 1) === 1;
    const envelopeKind = (flags >> 1) & 7;
    const empty = (flags & 0x10) !== 0;
    if ((flags & 0x20) !== 0) throw new Error('an ExtendedGeoPackageBinary geometry cannot be read');
    if (envelopeKind >= ENVELOPE_DOUBLES.length) throw new Error(`unknown envelope kind ${envelopeKind}`);
    const srsId = view.getInt32(4, littleHeader);
    let envelope: GeoPackageEnvelope | null = null;
    if (envelopeKind > 0) {
        envelope = {
            minX: view.getFloat64(8, littleHeader),
            maxX: view.getFloat64(16, littleHeader),
            minY: view.getFloat64(24, littleHeader),
            maxY: view.getFloat64(32, littleHeader),
        };
    }
    const start = 8 + ENVELOPE_DOUBLES[envelopeKind] * 8;
    if (empty) return { srsId, envelope, geometry: null };
    const reader = new WkbReader(view, start);
    const geometry = reader.geometry();
    return { srsId, envelope: envelope ?? envelopeOf(geometry), geometry: isEmpty(geometry) ? null : geometry };
}

/** The extent of a geometry; null for an empty one. */
export function envelopeOf(geometry: GeoPackageGeometry | null): GeoPackageEnvelope | null {
    if (!geometry) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    forEachPosition(geometry, ([x, y]) => {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    });
    return minX <= maxX ? { minX, maxX, minY, maxY } : null;
}

/** Calls `visit` with every position of `geometry`. */
export function forEachPosition(geometry: GeoPackageGeometry, visit: (position: GeoPackagePosition) => void): void {
    switch (geometry.type) {
        case 'Point':
            visit(geometry.coordinates);
            return;
        case 'MultiPoint':
        case 'LineString':
            geometry.coordinates.forEach(visit);
            return;
        case 'MultiLineString':
        case 'Polygon':
            for (const line of geometry.coordinates) line.forEach(visit);
            return;
        case 'MultiPolygon':
            for (const polygon of geometry.coordinates) for (const ring of polygon) ring.forEach(visit);
            return;
        case 'GeometryCollection':
            for (const part of geometry.geometries) forEachPosition(part, visit);
    }
}

/** `geometry` with every position passed through `map`. */
export function mapPositions(
    geometry: GeoPackageGeometry,
    map: (position: GeoPackagePosition) => GeoPackagePosition,
): GeoPackageGeometry {
    switch (geometry.type) {
        case 'Point':
            return { type: 'Point', coordinates: map(geometry.coordinates) };
        case 'MultiPoint':
            return { type: 'MultiPoint', coordinates: geometry.coordinates.map(map) };
        case 'LineString':
            return { type: 'LineString', coordinates: geometry.coordinates.map(map) };
        case 'MultiLineString':
            return { type: 'MultiLineString', coordinates: geometry.coordinates.map((line) => line.map(map)) };
        case 'Polygon':
            return { type: 'Polygon', coordinates: geometry.coordinates.map((ring) => ring.map(map)) };
        case 'MultiPolygon':
            return {
                type: 'MultiPolygon',
                coordinates: geometry.coordinates.map((polygon) => polygon.map((ring) => ring.map(map))),
            };
        case 'GeometryCollection':
            return { type: 'GeometryCollection', geometries: geometry.geometries.map((part) => mapPositions(part, map)) };
    }
}

function isEmpty(geometry: GeoPackageGeometry): boolean {
    if (geometry.type === 'Point') return Number.isNaN(geometry.coordinates[0]);
    if (geometry.type === 'GeometryCollection') return geometry.geometries.every(isEmpty);
    return geometry.coordinates.length === 0;
}

const TYPE_NAMES = ['', 'Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString', 'MultiPolygon', 'GeometryCollection'];

/** Reads ISO WKB, and the EWKB-style Z/M flags some writers use instead. */
class WkbReader {
    constructor(
        private readonly view: DataView,
        private at: number,
    ) {}

    geometry(): GeoPackageGeometry {
        const little = this.u8() === 1;
        const raw = this.u32(little);
        // ISO: 1000s for Z, M, ZM. EWKB: high bits.
        let dimensions = 2;
        if (raw & 0x80000000) dimensions += 1;
        if (raw & 0x40000000) dimensions += 1;
        const iso = raw & 0x0fffffff;
        const base = iso % 1000;
        const thousands = Math.floor(iso / 1000);
        if (thousands === 1 || thousands === 2) dimensions += 1;
        else if (thousands === 3) dimensions += 2;
        if (base < 1 || base > 7) {
            throw new Error(`WKB geometry type ${base} (${base >= 8 && base <= 17 ? 'a curve or surface' : 'unknown'}) cannot be read`);
        }
        const count = (): number => this.u32(little);
        const position = (): GeoPackagePosition => {
            const x = this.f64(little);
            const y = this.f64(little);
            this.at += (dimensions - 2) * 8;
            return [x, y];
        };
        const positions = (): GeoPackagePosition[] => {
            const n = count();
            const out: GeoPackagePosition[] = new Array(n);
            for (let i = 0; i < n; i++) out[i] = position();
            return out;
        };
        const parts = (expected: number): GeoPackageGeometry[] => {
            const n = count();
            const out: GeoPackageGeometry[] = [];
            for (let i = 0; i < n; i++) {
                const part = this.geometry();
                if (expected && TYPE_NAMES[expected] !== part.type) {
                    throw new Error(`a ${TYPE_NAMES[base]} holds a ${part.type}`);
                }
                out.push(part);
            }
            return out;
        };
        switch (base) {
            case 1:
                return { type: 'Point', coordinates: position() };
            case 2:
                return { type: 'LineString', coordinates: positions() };
            case 3: {
                const rings = count();
                const coordinates: GeoPackagePosition[][] = [];
                for (let i = 0; i < rings; i++) coordinates.push(positions());
                return { type: 'Polygon', coordinates };
            }
            case 4:
                return {
                    type: 'MultiPoint',
                    coordinates: parts(1)
                        .map((part) => (part as { coordinates: GeoPackagePosition }).coordinates)
                        .filter((p) => !Number.isNaN(p[0])),
                };
            case 5:
                return {
                    type: 'MultiLineString',
                    coordinates: parts(2).map((part) => (part as { coordinates: GeoPackagePosition[] }).coordinates),
                };
            case 6:
                return {
                    type: 'MultiPolygon',
                    coordinates: parts(3).map((part) => (part as { coordinates: GeoPackagePosition[][] }).coordinates),
                };
            default:
                return { type: 'GeometryCollection', geometries: parts(0) };
        }
    }

    private u8(): number {
        return this.view.getUint8(this.at++);
    }

    private u32(little: boolean): number {
        const value = this.view.getUint32(this.at, little);
        this.at += 4;
        return value;
    }

    private f64(little: boolean): number {
        const value = this.view.getFloat64(this.at, little);
        this.at += 8;
        return value;
    }
}
