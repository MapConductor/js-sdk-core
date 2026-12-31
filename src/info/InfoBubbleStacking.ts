import { sortByMarkerDrawOrder } from '../marker/MarkerDrawOrder';
import type { InfoBubbleEntry } from './InfoBubbleEntry';

/**
 * The bubbles back to front: each stacked as the marker it belongs to, so the
 * bubble of the marker in front is in front (a bubble at a position as a marker
 * with no zIndex there). `headingDegrees` and `originLongitude` are the
 * camera's, as for `markerDrawOrder`. The UI layer draws them in this order.
 */
export function sortInfoBubblesForStacking<B extends InfoBubbleEntry>(
    bubbles: readonly B[],
    headingDegrees = 0,
    originLongitude = 0,
): B[] {
    return sortByMarkerDrawOrder(
        bubbles,
        (bubble) => bubble.zIndexProvider?.() ?? null,
        (bubble) => bubble.positionProvider(),
        headingDegrees,
        originLongitude,
    );
}
