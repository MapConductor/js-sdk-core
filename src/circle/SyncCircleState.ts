import type { CircleState } from './CircleState';

/**
 * Copies every property of `source` into `target`: a bulk overlay keeps the
 * first object handed with an id, and a later object with that id gives it its
 * values ({@link OwnedOverlays}). Android's core `syncCircleState`. Only changed
 * properties are assigned, so an unchanged state stays quiet.
 * @internal
 */
export function syncCircleState(target: CircleState, source: CircleState): void {
    if (!target.center.equals(source.center)) target.center = source.center;
    if (target.radiusMeters !== source.radiusMeters) target.radiusMeters = source.radiusMeters;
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
