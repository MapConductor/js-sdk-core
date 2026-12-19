import { OverlayCollector } from '../overlay/OverlayCollector';
import { MarkerOverlay } from '../marker/MarkerOverlay';
import type { MarkerState } from '../marker/MarkerState';
import { MarkerAnimationStore } from '../marker/MarkerAnimationStore';
import { CircleOverlay } from '../circle/CircleOverlay';
import { circleMutations, type CircleState } from '../circle/CircleState';
import { PolylineOverlay } from '../polyline/PolylineOverlay';
import { polylineMutations, type PolylineState } from '../polyline/PolylineState';
import { PolygonOverlay } from '../polygon/PolygonOverlay';
import { polygonMutations, type PolygonState } from '../polygon/PolygonState';
import { GroundImageOverlay } from '../groundimage/GroundImageOverlay';
import type { GroundImageState } from '../groundimage/GroundImageState';
import { RasterLayerOverlay } from '../raster/RasterLayerOverlay';
import type { RasterLayerState } from '../raster/RasterLayerState';
import type { InfoBubbleEntry } from '../info/InfoBubbleEntry';
import { MapOverlayRegistry, type MapOverlayInterface } from './MapOverlayRegistry';

/**
 * The overlay collectors of one map. Android's core `MapViewScope`: the UI
 * layer (React, Vue, Astro) hands its components' states to these, and
 * {@link buildRegistry} connects them to the map's controller.
 *
 * `B` is the UI layer's info bubble entry: the same fields, with `content`
 * in that layer's own terms (a ReactNode, a Vue render function).
 */
export class MapViewScope<B extends InfoBubbleEntry = InfoBubbleEntry> {
    readonly markerCollector = new OverlayCollector<MarkerState>();
    readonly markerAnimationStore = new MarkerAnimationStore();
    readonly circleCollector = new OverlayCollector<CircleState>(circleMutations);
    readonly polylineCollector = new OverlayCollector<PolylineState>(polylineMutations);
    readonly polygonCollector = new OverlayCollector<PolygonState>(polygonMutations);
    readonly groundImageCollector = new OverlayCollector<GroundImageState>();
    readonly rasterLayerCollector = new OverlayCollector<RasterLayerState>();
    readonly bubbleCollector = new OverlayCollector<B>();

    /**
     * A registry with a bridge overlay for every overlay type of this scope,
     * as Android's `MapViewScope.buildRegistry()`. State changes in each
     * collector go to the map's controller through the matching `*Capable`.
     */
    buildRegistry(): MapOverlayRegistry {
        const registry = new MapOverlayRegistry();
        registry.register(new MarkerOverlay(this.markerCollector) as MapOverlayInterface<unknown>);
        registry.register(new CircleOverlay(this.circleCollector) as MapOverlayInterface<unknown>);
        registry.register(new PolylineOverlay(this.polylineCollector) as MapOverlayInterface<unknown>);
        registry.register(new PolygonOverlay(this.polygonCollector) as MapOverlayInterface<unknown>);
        registry.register(new GroundImageOverlay(this.groundImageCollector) as MapOverlayInterface<unknown>);
        registry.register(new RasterLayerOverlay(this.rasterLayerCollector) as MapOverlayInterface<unknown>);
        return registry;
    }
}
