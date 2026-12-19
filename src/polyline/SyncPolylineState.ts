import { samePoints } from '../features/SamePoints';
import type { PolylineState } from './PolylineState';

/**
 * Copies every property of `source` into `target`: a bulk overlay keeps the
 * first object handed with an id, and a later object with that id gives it its
 * values ({@link OwnedOverlays}). Android's core `syncPolylineState`. Only changed
 * properties are assigned, so an unchanged state stays quiet.
 * @internal
 */
export function syncPolylineState(target: PolylineState, source: PolylineState): void {
    if (!samePoints(target.points, source.points)) target.points = source.points;
    if (target.strokeColor !== source.strokeColor) target.strokeColor = source.strokeColor;
    if (target.strokeWidth !== source.strokeWidth) target.strokeWidth = source.strokeWidth;
    if (target.geodesic !== source.geodesic) target.geodesic = source.geodesic;
    if (target.clickable !== source.clickable) target.clickable = source.clickable;
    if (target.zIndex !== source.zIndex) target.zIndex = source.zIndex;
    if (target.extra !== source.extra) target.extra = source.extra;
    if (target.onClick !== source.onClick) target.onClick = source.onClick;
    if (target.onAdded !== source.onAdded) target.onAdded = source.onAdded;
}
