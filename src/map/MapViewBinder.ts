import type { MapViewControllerInterface } from '../controller/MapViewControllerInterface';
import type { OverlayCollector } from '../overlay/OverlayCollector';
import type { MarkerAnimationOverlayHost } from '../marker/MarkerAnimationOverlay';
import type { MarkerState } from '../marker/MarkerState';
import type { RasterLayerState } from '../raster/RasterLayerState';
import type { MapUISettings } from '../settings/MapUISettings';
import type { CameraRestriction } from './CameraRestriction';
import type { MapOverlayRegistry } from './MapOverlayRegistry';
import type { MutableMapServiceRegistry } from './MapServiceRegistry';
import { MarkerRenderingSupportKey } from '../marker/MarkerRenderingSupport';
import { VectorStyleSupportKey } from './VectorStyleSupport';
import { VectorStyleMutationSupportKey } from './VectorStyleMutationSupport';
import type { MapViewScope } from './MapViewScope';

/** What a UI layer wants to hear while overlays are bound. @internal */
export interface MapViewBinderHooks {
    /**
     * A marker on the map changed in place (a drag, a new position). The view
     * re-projects what follows markers on screen, such as info bubbles.
     */
    onMarkerUpdated?: (state: MarkerState) => void;
    /**
     * A raster layer on the map changed in place (shown, hidden, a new source).
     * The view re-resolves what depends on it, such as the attribution.
     */
    onRasterLayerUpdated?: (state: RasterLayerState) => void;
}

type Capable = Record<string, ((state: never) => unknown) | undefined>;

/**
 * The UI-free wiring between a map view's overlay collectors and its
 * controller: Android's core `MapViewBinder`. Every provider view (react-for-*,
 * vue-for-*, astro-for-*) makes one per map and calls it instead of wiring the
 * collectors itself, so that what a view connects cannot drift between
 * providers or UI layers.
 *
 * Tearing the map down stays with the provider (`provider.destroy()`), which
 * owns the controller in JS; call {@link unbindOverlays} before it.
 *
 * @internal
 */
export class MapViewBinder {
    private bound: MapViewControllerInterface | null = null;
    private unsubscribers: (() => void)[] = [];

    /**
     * @param markers false when the view hands markers to the map itself (React
     *   Native's native views): marker update handlers and the marker animation
     *   host are then left alone.
     */
    constructor(
        readonly scope: MapViewScope<any>,
        readonly registry: MapOverlayRegistry = scope.buildRegistry(),
        private readonly markers: boolean = true,
    ) {}

    /**
     * The map is ready and `controller` draws on it: render what the collectors
     * hold now and whenever it changes, send in-place state changes to the
     * controller, and show marker animations through the scope's
     * `markerAnimationStore`. Until {@link unbindOverlays}.
     */
    bindOverlays(controller: MapViewControllerInterface, hooks: MapViewBinderHooks = {}): void {
        this.unbindOverlays();
        this.bound = controller;
        const add = (unsubscribe: () => void) => this.unsubscribers.push(unsubscribe);

        for (const overlay of this.registry.getAll()) {
            add(overlay.subscribe((data) => {
                overlay.render(data, controller).catch((error: unknown) => {
                    console.error('[MapConductor] overlay render error', error);
                });
            }));
        }

        const capable = controller as unknown as Capable;
        const handle = <S extends { id: string }>(
            collector: OverlayCollector<S>,
            kind: string,
            onUpdated?: (state: S) => void,
        ) => {
            const has = capable[`has${kind}`] as ((state: S) => boolean) | undefined;
            const update = capable[`update${kind}`] as ((state: S) => unknown) | undefined;
            if (!has || !update) return;
            collector.setUpdateHandler((state) => {
                if (!has.call(controller, state)) return;
                void update.call(controller, state);
                onUpdated?.(state);
            });
            add(() => collector.setUpdateHandler(null));
        };

        const { scope } = this;
        if (this.markers) handle(scope.markerCollector, 'Marker', hooks.onMarkerUpdated);
        handle(scope.circleCollector, 'Circle');
        handle(scope.polylineCollector, 'Polyline');
        handle(scope.polygonCollector, 'Polygon');
        handle(scope.groundImageCollector, 'GroundImage');
        handle(scope.rasterLayerCollector, 'RasterLayer', hooks.onRasterLayerUpdated);

        const animated = controller as unknown as {
            setMarkerAnimationOverlayHost?: (host: MarkerAnimationOverlayHost | null) => void;
        };
        if (this.markers && animated.setMarkerAnimationOverlayHost) {
            animated.setMarkerAnimationOverlayHost(scope.markerAnimationStore.start);
            add(() => animated.setMarkerAnimationOverlayHost?.(null));
        }
    }

    /** Stops what {@link bindOverlays} started. The overlays stay on the map. */
    unbindOverlays(): void {
        const unsubscribers = this.unsubscribers;
        this.unsubscribers = [];
        this.bound = null;
        for (const unsubscribe of unsubscribers) unsubscribe();
    }

    /** The controller {@link bindOverlays} was given, until {@link unbindOverlays}. */
    get boundController(): MapViewControllerInterface | null {
        return this.bound;
    }

    /** The gesture flags, now. Call again whenever they change. */
    applyUISettings(controller: MapViewControllerInterface, settings: MapUISettings): void {
        controller.applyUISettings?.(settings);
    }

    /** null lifts it. Call again whenever it changes. */
    applyCameraRestriction(controller: MapViewControllerInterface, restriction: CameraRestriction | null): void {
        controller.setCameraRestriction?.(restriction);
    }

    /**
     * Takes back what the provider registered on the state's registry for this
     * map. The registry belongs to the state, which outlives the view; a
     * capability left there holds the dead controller. `remove`, not `clear`,
     * so others' capabilities stay.
     */
    releaseServices(registry: MutableMapServiceRegistry): void {
        registry.remove(MarkerRenderingSupportKey);
        registry.remove(VectorStyleSupportKey);
        registry.remove(VectorStyleMutationSupportKey);
    }
}
