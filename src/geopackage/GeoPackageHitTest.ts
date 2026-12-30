import type { GeoPackageGeometry, GeoPackagePosition } from './GeoPackageGeometry';

/**
 * Whether a click hits a feature's geometry, measured on screen: in pixels of
 * a Web Mercator world `256 * 2^zoom` wide (the zoom MapConductor's cameras
 * use).
 *
 * - A polygon is hit inside it (not in a hole), or within `tolerancePx` of
 *   its outline.
 * - A line is hit within `tolerancePx` of it.
 * - A point is hit within `tolerancePx` of it.
 *
 * android-geopackage's and ios-geopackage's `GeoPackageHitTest` are the same
 * function.
 */
export function geoPackageGeometryHit(
    geometry: GeoPackageGeometry,
    longitude: number,
    latitude: number,
    zoom: number,
    tolerancePx: number,
): boolean {
    const world = 256 * Math.pow(2, zoom);
    const project = ([x, y]: GeoPackagePosition): [number, number] => [mercatorX(x, world), mercatorY(y, world)];
    const at = project([longitude, latitude]);
    const tolerance = tolerancePx * tolerancePx;
    const nearPoint = (p: GeoPackagePosition) => distanceSquared(at, project(p)) <= tolerance;
    const nearLine = (line: GeoPackagePosition[]) => {
        for (let i = 1; i < line.length; i++) {
            if (segmentDistanceSquared(at, project(line[i - 1]!), project(line[i]!)) <= tolerance) return true;
        }
        return line.length === 1 && nearPoint(line[0]!);
    };
    const inPolygon = (rings: GeoPackagePosition[][]) => {
        if (rings.length === 0) return false;
        if (rings.some(nearLine)) return true;
        let inside = false;
        for (const ring of rings) if (inRing(at, ring.map(project))) inside = !inside;
        return inside;
    };
    switch (geometry.type) {
        case 'Point':
            return nearPoint(geometry.coordinates);
        case 'MultiPoint':
            return geometry.coordinates.some(nearPoint);
        case 'LineString':
            return nearLine(geometry.coordinates);
        case 'MultiLineString':
            return geometry.coordinates.some(nearLine);
        case 'Polygon':
            return inPolygon(geometry.coordinates);
        case 'MultiPolygon':
            return geometry.coordinates.some(inPolygon);
        case 'GeometryCollection':
            return geometry.geometries.some((part) => geoPackageGeometryHit(part, longitude, latitude, zoom, tolerancePx));
    }
}

/** The degrees `tolerancePx` covers around a point at `zoom`: the box a click searches. */
export function geoPackageClickBox(
    longitude: number,
    latitude: number,
    zoom: number,
    tolerancePx: number,
): { west: number; south: number; east: number; north: number } {
    const world = 256 * Math.pow(2, zoom);
    const x = mercatorX(longitude, world);
    const y = mercatorY(latitude, world);
    return {
        west: (x - tolerancePx) / world * 360 - 180,
        east: (x + tolerancePx) / world * 360 - 180,
        north: latitudeOf(y - tolerancePx, world),
        south: latitudeOf(y + tolerancePx, world),
    };
}

const MAX_LATITUDE = 85.05112878;

function mercatorX(longitude: number, world: number): number {
    return ((longitude + 180) / 360) * world;
}

function mercatorY(latitude: number, world: number): number {
    const lat = (Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude)) * Math.PI) / 180;
    return ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * world;
}

function latitudeOf(y: number, world: number): number {
    const n = Math.PI * (1 - (2 * y) / world);
    return (Math.atan(Math.sinh(n)) * 180) / Math.PI;
}

function distanceSquared(a: [number, number], b: [number, number]): number {
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    return dx * dx + dy * dy;
}

function segmentDistanceSquared(p: [number, number], a: [number, number], b: [number, number]): number {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
    return distanceSquared(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** Even-odd: whether `p` is inside the closed ring. */
function inRing(p: [number, number], ring: [number, number][]): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]!;
        const [xj, yj] = ring[j]!;
        if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}
