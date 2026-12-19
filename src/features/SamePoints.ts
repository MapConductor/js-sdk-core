import type { GeoPoint } from './GeoPoint';

/**
 * Whether two point lists hold the same points: the same array, or the same
 * length with every point equal. The sync functions use it so that a list
 * rebuilt with the same values (a re-parsed attribute, a re-rendered prop)
 * does not redraw.
 *
 * @internal
 */
export function samePoints(a: readonly GeoPoint[], b: readonly GeoPoint[]): boolean {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!a[i]!.equals(b[i]!)) return false;
    return true;
}
