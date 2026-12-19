import type { Offset } from '../types/Offset';

/**
 * Where an info bubble's top-left corner goes on screen, in the same units as
 * `position`: the point of the map the marker stands on. Android's core
 * `infoBubbleOffset`; every UI layer places its bubble with this.
 *
 * Per axis: `position - tailOffset * bubbleSize + (0.5 - iconAnchor) * iconSize
 * + (infoAnchor - 0.5) * iconSize`, that is, the bubble's tail point (0..1
 * within the bubble) meets the icon's info anchor (0..1 within the icon).
 * @internal
 */
export function infoBubbleOffset(params: {
    position: Offset;
    iconSize: { width: number; height: number };
    iconAnchor: Offset;
    infoAnchor: Offset;
    tailOffset: Offset;
    bubbleSize: { width: number; height: number };
}): Offset {
    const { position, iconSize, iconAnchor, infoAnchor, tailOffset, bubbleSize } = params;
    return {
        x: position.x + (-tailOffset.x * bubbleSize.width) +
            ((0.5 - iconAnchor.x) * iconSize.width) + ((infoAnchor.x - 0.5) * iconSize.width),
        y: position.y + (-tailOffset.y * bubbleSize.height) +
            ((0.5 - iconAnchor.y) * iconSize.height) + ((infoAnchor.y - 0.5) * iconSize.height),
    };
}
