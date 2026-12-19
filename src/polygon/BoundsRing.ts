import { fromLatLng } from '../features';
import type { GeoPoint } from '../features';
import type { GeoRectBounds } from '../features';

/**
 * The closed ring around `bounds`, as `<Polyline bounds>` and `<Polygon bounds>`
 * draw it (north-east, south-east, south-west, north-west, north-east); null
 * when a corner is missing.
 *
 * @internal
 */
export function boundsRing(bounds: GeoRectBounds): GeoPoint[] | null {
    const ne = bounds.northEast;
    const sw = bounds.southWest;
    if (!ne || !sw) return null;
    return [
        ne,
        fromLatLng({ latitude: sw.latitude, longitude: ne.longitude }),
        sw,
        fromLatLng({ latitude: ne.latitude, longitude: sw.longitude }),
        ne,
    ];
}
