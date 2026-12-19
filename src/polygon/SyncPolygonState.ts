import { samePoints } from '../features/SamePoints';
import type { PolygonState } from './PolygonState';

/**
 * Copies every property of `source` into `target`: a bulk overlay keeps the
 * first object handed with an id, and a later object with that id gives it its
 * values ({@link OwnedOverlays}). Android's core `syncPolygonState`. Only changed
 * properties are assigned, so an unchanged state stays quiet.
 * @internal
 */
export function syncPolygonState(target: PolygonState, source: PolygonState): void {
    if (!samePoints(target.points, source.points)) target.points = source.points;
    // Holes replaced later are unioned by the renderer's resolveHoles(), as with
    // vertex drags; unioning here would make them differ from source every render.
    if (target.holes !== source.holes) target.holes = source.holes;
    if (target.strokeColor !== source.strokeColor) target.strokeColor = source.strokeColor;
    if (target.strokeWidth !== source.strokeWidth) target.strokeWidth = source.strokeWidth;
    if (target.fillColor !== source.fillColor) target.fillColor = source.fillColor;
    if (target.geodesic !== source.geodesic) target.geodesic = source.geodesic;
    if (target.clickable !== source.clickable) target.clickable = source.clickable;
    if (target.zIndex !== source.zIndex) target.zIndex = source.zIndex;
    if (target.extra !== source.extra) target.extra = source.extra;
    if (target.onClick !== source.onClick) target.onClick = source.onClick;
    if (target.onAdded !== source.onAdded) target.onAdded = source.onAdded;
}
