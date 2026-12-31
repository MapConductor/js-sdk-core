import type { GeoPoint } from '../features';
import type { MarkerIcon } from '../marker/MarkerIcon';
import type { Offset } from '../types';

export interface InfoBubbleEntry {
    readonly id: string;
    readonly positionProvider: () => GeoPoint;
    /**
     * The zIndex of the marker the bubble belongs to, read when the bubbles are
     * stacked (see `sortByMarkerDrawOrder`). Absent for a bubble at a position.
     */
    readonly zIndexProvider?: () => number | null;
    readonly icon: MarkerIcon | null;
    readonly tailOffset: Offset;
    readonly content: unknown;
}
