import type { MarkerState } from './MarkerState';

/**
 * Copies every property of `source` into `target`: a bulk overlay keeps the
 * first object handed with an id, and a later object with that id gives it its
 * values ({@link OwnedOverlays}). Android's core `syncMarkerState`. Only changed
 * properties are assigned, so an unchanged state stays quiet.
 * @internal
 */
export function syncMarkerState(target: MarkerState, source: MarkerState): void {
    if (!target.position.equals(source.position)) target.position = source.position;
    if (target.extra !== source.extra) target.extra = source.extra;
    if (target.icon !== source.icon) target.icon = source.icon;
    if (target.animation !== source.animation) target.animation = source.animation;
    if (target.clickable !== source.clickable) target.clickable = source.clickable;
    if (target.draggable !== source.draggable) target.draggable = source.draggable;
    if (target.zIndex !== source.zIndex) target.zIndex = source.zIndex;
    if (target.onClick !== source.onClick) target.onClick = source.onClick;
    if (target.onDragStart !== source.onDragStart) target.onDragStart = source.onDragStart;
    if (target.onDrag !== source.onDrag) target.onDrag = source.onDrag;
    if (target.onDragEnd !== source.onDragEnd) target.onDragEnd = source.onDragEnd;
    if (target.onAnimateStart !== source.onAnimateStart) target.onAnimateStart = source.onAnimateStart;
    if (target.onAnimateEnd !== source.onAnimateEnd) target.onAnimateEnd = source.onAnimateEnd;
    if (target.onAdded !== source.onAdded) target.onAdded = source.onAdded;
}
