import { TileProvider } from "./TileProvider";
import { TileOutcome, TileRenderFailedError, TRANSPARENT_TILE_PNG } from "./TileOutcome";
import { TileRequest } from "./TileRequest";
import { parseTilePixelRatio, tilePixelRatioSuffix } from "./TilePixelRatio";
import type { TileRenderRequest, TileRenderResponse } from "./WorkerProtocol";
import { closeSWIcons } from '../marker/swIconBitmaps';

/**
 * Browser-side tile server implemented via a Service Worker interceptor.
 *
 * The Service Worker intercepts requests to `/__tiles/{routeId}/{tileSize}/{z}/{x}/{y}.png`
 * (`{y}@2x.png` for a tile drawn at two device pixels per CSS pixel)
 * and renders registered SW-side tile data with OffscreenCanvas when possible.
 * If SW-side rendering is unavailable, it forwards requests back to the registered
 * TileProvider on the main thread.
 *
 * For CPU-intensive tile rendering, attach a Web Worker via `attachRenderer()` so that
 * `renderTile()` executes off the main thread. The worker should call
 * `createTileWorkerHandler()` from `@mapconductor/js-sdk-core`.
 */
/**
 * One polygon as the tile service worker draws it. Rings are polyline6
 * strings (Encoded Polyline at 1e-6 degrees), outline first, then holes in any
 * winding and unmerged: the worker fills with `nonzero` after orienting them.
 */
export interface SWPolygon {
    readonly rings: readonly string[];
    readonly fill: string;
    readonly stroke: string;
    readonly strokeWidth: number;
}

/**
 * One polyline as the tile service worker draws it: an open path as a
 * polyline6 string (Encoded Polyline at 1e-6 degrees), stroked `strokeWidth`
 * CSS pixels wide with round caps and joins. An empty path draws nothing.
 */
export interface SWPolyline {
    readonly path: string;
    readonly stroke: string;
    readonly strokeWidth: number;
}

/**
 * One circle as the tile service worker draws it: the ring of points
 * `radiusMeters` from the centre (on the sphere when `geodesic`, else on the
 * centre latitude's local plane), the same circle the map SDKs are given
 * (`circleToRing`), filled and outlined `strokeWidth` CSS pixels wide. The
 * longitude is in [-180, 180]. A radius of 0 draws nothing.
 */
export interface SWCircle {
    readonly latitude: number;
    readonly longitude: number;
    readonly radiusMeters: number;
    readonly geodesic: boolean;
    readonly fill: string;
    readonly stroke: string;
    readonly strokeWidth: number;
}

/** How the local tile server treats the tiles it is asked for. */
export interface LocalTileServerOptions {
    /**
     * How long a tile drawn on the page may take before the service worker
     * gives up on it, in milliseconds; `Infinity` waits however long it takes.
     * A route may set its own ({@link TileRouteOptions.timeoutMs}). 5000 when
     * never set.
     */
    timeoutMs?: number;
    /**
     * Answer a tile that could not be drawn -- it took too long, or the
     * provider failed -- with a transparent tile crossed in red, instead of a
     * failure the map asks again for. For telling such a tile apart from an
     * empty one while developing: the map keeps the picture, so that tile is
     * not asked for again until the map drops it (it is panned or zoomed
     * away). Only for routes whose tiles are pictures
     * ({@link TileRouteOptions.content}). Off when never set.
     */
    showFailedTiles?: boolean;
}

/** How the local tile server treats one route's tiles. */
export interface TileRouteOptions {
    /**
     * How long one of this route's tiles may take, in milliseconds, over the
     * server's {@link LocalTileServerOptions.timeoutMs}; `Infinity` waits
     * however long it takes.
     */
    timeoutMs?: number;
    /**
     * What the tiles are: `'image'`, pictures a map shows, or `'data'`, bytes
     * another reader decodes, such as vector tiles. A data tile that failed
     * is never crossed out ({@link LocalTileServerOptions.showFailedTiles}):
     * its reader would take the picture for a tile with nothing in it.
     * `'image'` when never set.
     */
    content?: 'image' | 'data';
}

/** What the service worker waits for when neither the server nor the route says. */
const DEFAULT_TILE_TIMEOUT_MS = 5000;

function checkTimeout(timeoutMs: number | undefined): void {
    if (timeoutMs === undefined) return;
    if (typeof timeoutMs !== 'number' || Number.isNaN(timeoutMs) || timeoutMs <= 0) {
        throw new RangeError(`timeoutMs must be a positive number of milliseconds or Infinity, not ${timeoutMs}`);
    }
}

export class LocalTileServer {
    private readonly providers = new Map<string, TileProvider>();
    private readonly routeOptions = new Map<string, TileRouteOptions>();
    private timeoutMs = DEFAULT_TILE_TIMEOUT_MS;
    private showFailedTiles = false;
    private static instance: LocalTileServer | null = null;
    private static swRegistered = false;
    private workerRenderer: Worker | null = null;
    private readonly pendingRequests = new Map<number, (outcome: TileOutcome) => void>();
    private nextRequestId = 0;

    private constructor(public readonly baseUrl: string = "/__tiles") {}

    static startServer(): LocalTileServer {
        if (!LocalTileServer.instance) {
            LocalTileServer.instance = new LocalTileServer();
        }
        return LocalTileServer.instance;
    }

    /**
     * Attach a Web Worker that handles tile rendering via `createTileWorkerHandler()`.
     * When attached, `handleFetch()` delegates `renderTile()` to the worker thread
     * instead of running it on the main thread.
     */
    attachRenderer(worker: Worker): void {
        this.workerRenderer = worker;
        worker.onmessage = (event: MessageEvent<TileRenderResponse>) => {
            const { id, result, outcome } = event.data;
            const resolve = this.pendingRequests.get(id);
            if (!resolve) return;
            this.pendingRequests.delete(id);
            if (result) {
                // Wrap in a new Uint8Array in case the buffer was transferred
                // (detached on the worker side).
                resolve({ kind: 'tile', bytes: new Uint8Array(result) });
                return;
            }
            // A worker built against an older version sends no outcome, and
            // there null only ever meant "nothing to draw".
            resolve({ kind: outcome === 'tile' ? 'empty' : (outcome ?? 'empty') });
        };
    }

    /** Detach the renderer worker and fall back to main-thread rendering. */
    detachRenderer(): void {
        if (this.workerRenderer) {
            this.workerRenderer.onmessage = null;
            this.workerRenderer = null;
        }
        // Nothing will answer these now. They failed; they are not empty, so
        // the caller retries instead of caching a transparent tile.
        for (const resolve of this.pendingRequests.values()) {
            resolve({ kind: 'failed' });
        }
        this.pendingRequests.clear();
    }

    /**
     * Changes how tiles are treated, from the next tile asked for. Settings
     * left out are kept.
     *
     * @throws RangeError when `timeoutMs` is not a positive number or Infinity
     */
    configure(options: LocalTileServerOptions): void {
        checkTimeout(options.timeoutMs);
        if (options.timeoutMs !== undefined) this.timeoutMs = options.timeoutMs;
        if (options.showFailedTiles !== undefined) this.showFailedTiles = options.showFailedTiles;
        this.postToSW({ type: 'sw-config' });
    }

    /**
     * Serves `provider`'s tiles at `routeId`.
     *
     * @throws RangeError when `options.timeoutMs` is not a positive number or Infinity
     */
    register(routeId: string, provider: TileProvider, options?: TileRouteOptions): void {
        checkTimeout(options?.timeoutMs);
        this.providers.set(routeId, provider);
        if (options) this.routeOptions.set(routeId, { ...options });
        else this.routeOptions.delete(routeId);
    }

    /** How long the service worker waits for one of `routeId`'s tiles. */
    private timeoutFor(routeId: string): number {
        return this.routeOptions.get(routeId)?.timeoutMs ?? this.timeoutMs;
    }

    /**
     * What the service worker is told with every message: a worker the
     * browser stopped and started again has forgotten it.
     */
    private swConfig(): { showFailedTiles: boolean } {
        return { showFailedTiles: this.showFailedTiles };
    }

    unregister(routeId: string): void {
        this.providers.delete(routeId);
        this.routeOptions.delete(routeId);
        this.postToSW({ type: 'sw-unregister', routeId });
    }

    /**
     * Send provider data to the SW and await acknowledgment before returning.
     * This guarantees the SW can render tiles with OffscreenCanvas before the
     * caller adds the raster source (which triggers tile requests immediately).
     *
     * Falls back (resolves) after 500 ms if the SW does not respond — in that
     * case the postMessage fallback path in the SW will handle tile requests
     * using the provider already stored in `this.providers`.
     */
    sendSWRegisterAndWait(
        routeId: string,
        data: {
            items: { lat: number; lng: number; iconIndex: number; labelIndex?: number }[];
            icons: { bitmap: ImageBitmap; anchor: { x: number; y: number }; size: { width: number; height: number } }[];
            labels?: { bitmap: ImageBitmap; centerOffset: { x: number; y: number }; size: { width: number; height: number } }[];
            zoomScales: number[];
            extraIconScale: number;
            declutterPx?: number;
        },
    ): Promise<void> {
        if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) {
            // Nothing will be posted, so the payload's bitmaps have no reader.
            // Bailing out without this leaks one copy per distinct icon every
            // time the markers change on a page with no controlling SW.
            closeSWIcons(data.icons);
            closeSWIcons(data.labels ?? []);
            return Promise.resolve();
        }
        const controller = navigator.serviceWorker.controller;
        return new Promise<void>((resolve) => {
            const channel = new MessageChannel();
            const fallback = setTimeout(resolve, 500);
            channel.port1.onmessage = () => {
                clearTimeout(fallback);
                resolve();
            };
            // Icon bitmaps are intentionally NOT transferred: ImageBitmap
            // supports structured cloning, so the SW gets an independent copy
            // while the main thread keeps its own (still needed for the
            // sync renderTileDataUrl()/Worker rendering paths).
            controller.postMessage(
                {
                    type: 'sw-register',
                    routeId,
                    items: data.items,
                    icons: data.icons,
                    labels: data.labels ?? [],
                    zoomScales: data.zoomScales,
                    extraIconScale: data.extraIconScale,
                    declutterPx: data.declutterPx ?? 0,
                    config: this.swConfig(),
                },
                [channel.port2],
            );
            // The clone above is synchronous, so the SW has its copy and the
            // payload's own bitmaps can go. Doing it here rather than at the
            // 14 provider call sites keeps `await server.sendSWRegisterAndWait(
            // id, await renderer.toSWData())` a complete, leak-free handover.
            closeSWIcons(data.icons);
            closeSWIcons(data.labels ?? []);
        });
    }

    /**
     * Hand the service worker the polygons it draws for `routeId`
     * (see `PolygonTileSet`). Resolves once it has them, so the raster source
     * can be added straight after; false when there is no controlling service
     * worker, in which case nothing will draw these tiles.
     */
    sendSWPolygonsAndWait(routeId: string, polygons: readonly SWPolygon[]): Promise<boolean> {
        return this.postToSWAndWait({ type: 'sw-register-polygons', routeId, polygons });
    }

    /** Replace some of a route's polygons in place; `index` is their position in the registered list. */
    sendSWPolygonUpdates(routeId: string, updates: readonly { index: number; polygon: SWPolygon }[]): Promise<boolean> {
        return this.postToSWAndWait({ type: 'sw-update-polygons', routeId, updates });
    }

    /**
     * Hand the service worker the polylines it draws for `routeId`
     * (see `PolylineTileSet`). Resolves once it has them; false when there is
     * no controlling service worker.
     */
    sendSWPolylinesAndWait(routeId: string, polylines: readonly SWPolyline[]): Promise<boolean> {
        return this.postToSWAndWait({ type: 'sw-register-polylines', routeId, polylines });
    }

    /** Replace some of a route's polylines in place; `index` is their position in the registered list. */
    sendSWPolylineUpdates(routeId: string, updates: readonly { index: number; polyline: SWPolyline }[]): Promise<boolean> {
        return this.postToSWAndWait({ type: 'sw-update-polylines', routeId, updates });
    }

    /**
     * Hand the service worker the circles it draws for `routeId`
     * (see `CircleTileSet`). Resolves once it has them; false when there is
     * no controlling service worker.
     */
    sendSWCirclesAndWait(routeId: string, circles: readonly SWCircle[]): Promise<boolean> {
        return this.postToSWAndWait({ type: 'sw-register-circles', routeId, circles });
    }

    /**
     * Stream one acknowledged block at a time, without cloning a whole population.
     * `order` (stored position -> index) stores them in another order than the
     * indices, which stay what activation, updates and the draw order use.
     * @internal
     */
    async sendSWCircleBlocks(
        routeId: string, count: number, encodeAt: (index: number) => SWCircle, order?: Uint32Array,
    ): Promise<boolean> {
        const token = Math.random().toString(36).slice(2);
        const blockSize = 4096;
        let committed = false;
        try {
            if (!(await this.postToSWAndWait({ type: 'sw-circle-file-begin', routeId, token, count, blockSize, order }))) return false;
            for (let start = 0; start < count; start += blockSize) {
                const circles = Array.from(
                    { length: Math.min(blockSize, count - start) },
                    (_, i) => encodeAt(order ? order[start + i] : start + i),
                );
                if (!(await this.postToSWAndWait({ type: 'sw-circle-file-block', routeId, token, start, circles }))) return false;
            }
            committed = await this.postToSWAndWait({ type: 'sw-circle-file-commit', routeId, token });
            return committed;
        } finally {
            if (!committed) this.postToSW({ type: 'sw-circle-file-abort', routeId, token });
        }
    }

    /** @internal */
    activateSWCircles(routeId: string, mask: Uint8Array): Promise<boolean> {
        return this.postToSWAndWait({ type: 'sw-circle-file-activate', routeId, mask });
    }

    /** Replace some of a route's circles in place; `index` is their position in the registered list. */
    sendSWCircleUpdates(routeId: string, updates: readonly { index: number; circle: SWCircle }[]): Promise<boolean> {
        return this.postToSWAndWait({ type: 'sw-update-circles', routeId, updates });
    }

    private postToSWAndWait(message: object): Promise<boolean> {
        if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) {
            return Promise.resolve(false);
        }
        const controller = navigator.serviceWorker.controller;
        return new Promise<boolean>((resolve) => {
            const channel = new MessageChannel();
            // Polygons are megabytes, and the worker decodes them before
            // answering; a slow answer is not a missing one.
            const finish = (ok: boolean) => {
                clearTimeout(fallback);
                channel.port1.close?.();
                resolve(ok);
            };
            const fallback = setTimeout(() => finish(false), 30_000);
            channel.port1.onmessage = (event) => finish(event.data?.ok !== false);
            controller.postMessage({ ...message, config: this.swConfig() }, [channel.port2]);
        });
    }

    private postToSW(msg: object): void {
        if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
            navigator.serviceWorker.controller.postMessage({ ...msg, config: this.swConfig() });
        }
    }

    /**
     * @param pixelRatio Device pixels per CSS pixel to draw tiles at — usually
     *   `tilePixelRatio()`. Omit (or 1) for the 1x URLs this always produced.
     */
    urlTemplate({
        routeId,
        tileSize,
        cacheKey,
        pixelRatio,
    }: {
        routeId: string;
        tileSize: number;
        cacheKey?: string;
        pixelRatio?: number;
    }): string {
        const base = `${this.baseUrl}/${routeId}/${tileSize}`;
        const tile = `{z}/{x}/{y}${tilePixelRatioSuffix(pixelRatio)}.png`;
        if (cacheKey) {
            return `${base}/${cacheKey}/${tile}`;
        }
        return `${base}/${tile}`;
    }

    /**
     * The bytes of one tile, or null when there are none.
     *
     * Null is two different things — nothing to draw, and a render that
     * failed — and callers that can tell a map library "ask again" should use
     * {@link handleFetchOutcome} or {@link fetchTileOrThrow} instead.
     */
    async handleFetch(routeId: string, request: TileRequest): Promise<Uint8Array | null> {
        const outcome = await this.handleFetchOutcome(routeId, request);
        return outcome.kind === 'tile' ? outcome.bytes : null;
    }

    /**
     * One tile, said precisely: drawn, empty, failed, or no such route.
     *
     * A provider says "empty" by returning null and "failed" by throwing. The
     * two must not be answered the same way: a transparent tile is cacheable
     * and correct for an empty spot, and a lie for a failure — it paints a
     * hole the library keeps, with the neighbouring tiles' overhang cut off at
     * its edge.
     */
    async handleFetchOutcome(routeId: string, request: TileRequest, signal?: AbortSignal): Promise<TileOutcome> {
        if (this.workerRenderer) {
            return this.dispatchToWorker(routeId, request);
        }
        const provider = this.providers.get(routeId);
        if (!provider) return { kind: 'notFound' };
        // Nobody is waiting: whatever is answered is thrown away unread.
        if (signal?.aborted) return { kind: 'failed' };
        let bytes: Uint8Array | null;
        try {
            bytes = await Promise.resolve(provider.renderTile(request, signal));
        } catch (error) {
            console.warn('[LocalTileServer] renderTile threw for', routeId, request, error);
            return { kind: 'failed' };
        }
        return bytes ? { kind: 'tile', bytes } : { kind: 'empty' };
    }

    /**
     * Tile bytes for a map library that has no way to express "empty": an
     * empty spot comes back as a transparent tile, and a failure throws, which
     * every library reads as a load it may retry.
     */
    async fetchTileOrThrow(routeId: string, request: TileRequest): Promise<Uint8Array> {
        const outcome = await this.handleFetchOutcome(routeId, request);
        switch (outcome.kind) {
            case 'tile':
                return outcome.bytes;
            case 'empty':
            case 'notFound':
                return TRANSPARENT_TILE_PNG;
            case 'failed':
                throw new TileRenderFailedError(routeId, request);
        }
    }

    handleFetchDataUrl(routeId: string, request: TileRequest): string | null {
        const provider = this.providers.get(routeId) as
            | (TileProvider & { renderTileDataUrl?: (request: TileRequest) => string | null })
            | undefined;
        if (!provider?.renderTileDataUrl) return null;
        return provider.renderTileDataUrl(request);
    }

    private dispatchToWorker(routeId: string, request: TileRequest): Promise<TileOutcome> {
        const id = this.nextRequestId++;
        return new Promise<TileOutcome>((resolve) => {
            this.pendingRequests.set(id, resolve);
            const msg: TileRenderRequest = { type: 'render', id, routeId, request };
            this.workerRenderer!.postMessage(msg);
        });
    }

    /** @internal */
    private static readonly shapeActivity = new Map<string, { busy: boolean; seq: number; listeners: Set<(busy: boolean) => void> }>();

    /**
     * Calls `listener` whenever the service worker starts or stops drawing
     * tiles of the shape route `routeId` (true while at least one is drawn).
     * Returns the unsubscribe.
     *
     * @internal
     */
    static onShapeActivity(routeId: string, listener: (busy: boolean) => void): () => void {
        let entry = LocalTileServer.shapeActivity.get(routeId);
        if (!entry) {
            entry = { busy: false, seq: 0, listeners: new Set() };
            LocalTileServer.shapeActivity.set(routeId, entry);
        }
        entry.listeners.add(listener);
        return () => {
            entry!.listeners.delete(listener);
            if (entry!.listeners.size === 0) LocalTileServer.shapeActivity.delete(routeId);
        };
    }

    /** @internal */
    private static shapeActivityChanged(routeId: string, busy: boolean, seq: number): void {
        const entry = LocalTileServer.shapeActivity.get(routeId);
        // Numbered by the worker: a change that arrives after a later one is old.
        // A restarted worker numbers from 1 again.
        if (!entry || (seq <= entry.seq && seq !== 1)) return;
        entry.seq = seq;
        if (entry.busy === busy) return;
        entry.busy = busy;
        for (const listener of [...entry.listeners]) listener(busy);
    }

    /**
     * Register a Service Worker that intercepts `/__tiles/` requests and routes them
     * to `handleFetch()` on the main thread.
     *
     * Call once at app startup, before the map is rendered. The page URL template
     * returned by `urlTemplate()` will then be resolvable by the browser.
     *
     * @param swPath Path to the tile service worker script (default: `/tile-sw.js`)
     */
    startServiceWorker(swPath: string = '/tile-sw.js'): void {
        if (!LocalTileServer.isServiceWorkerSupported()) return;
        if (LocalTileServer.swRegistered) return;
        LocalTileServer.swRegistered = true;

        navigator.serviceWorker.register(swPath).catch((err) => {
            console.error('[LocalTileServer] SW registration failed:', err);
        });

        navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
            const { type, pathname } = event.data as { type: string; pathname: string };
            if (type === 'mc-shape-activity') {
                const { routeId, busy, seq } = event.data as { routeId: string; busy: boolean; seq: number };
                LocalTileServer.shapeActivityChanged(routeId, busy, seq);
                return;
            }
            if (type !== 'tile-request') return;

            // pathname: /__tiles/{routeId}/{tileSize}/{cacheKey?}/{z}/{x}/{y}{@2x?}.png
            const match = pathname.match(
                /^\/__tiles\/([^/]+)\/\d+\/(?:[^/]+\/)?(\d+)\/(\d+)\/(\d+)(@\d+x)?\.png$/,
            );
            if (!match) {
                event.ports[0].postMessage({ result: null, outcome: 'notFound' });
                return;
            }
            const [, routeId, z, x, y, ratio] = match;
            const request: TileRequest = { x: +x, y: +y, z: +z, pixelRatio: parseTilePixelRatio(ratio) };
            // How long the worker should wait for this one; it starts with
            // the default and waits this long from here instead.
            // It also says whether a failure here may be crossed out.
            const timeoutMs = this.timeoutFor(routeId);
            const showFailed = this.showFailedTiles && this.routeOptions.get(routeId)?.content !== 'data';
            if (timeoutMs !== DEFAULT_TILE_TIMEOUT_MS || this.showFailedTiles) {
                event.ports[0].postMessage({ type: 'deadline', timeoutMs, showFailed, config: this.swConfig() });
            }
            // The service worker says on this port when the map stopped
            // waiting for the tile, so the provider can give it up instead of
            // drawing it ahead of the tiles still on screen.
            const cancel = new AbortController();
            event.ports[0].onmessage = (message: MessageEvent) => {
                if ((message.data as { type?: string } | null)?.type === 'abort') cancel.abort();
            };
            this.handleFetchOutcome(routeId, request, cancel.signal).then(
                (outcome) => {
                    if (outcome.kind === 'tile') {
                        // Copy before transferring: providers may cache and reuse
                        // the returned bytes (e.g. HeatmapTileRenderer's LRU and
                        // its shared transparent tile), so transferring their
                        // buffer would detach it and break subsequent responses.
                        const bytes = new Uint8Array(outcome.bytes);
                        event.ports[0].postMessage({ result: bytes, outcome: 'tile', config: this.swConfig() }, [bytes.buffer]);
                        return;
                    }
                    event.ports[0].postMessage({ result: null, outcome: outcome.kind, config: this.swConfig() });
                },
                // The worker died, the page is tearing down: the service worker
                // has to hear something, and what it must not hear is "empty".
                () => event.ports[0].postMessage({ result: null, outcome: 'failed', config: this.swConfig() }),
            );
        });
    }

    hasProvider(routeId: string): boolean {
        return this.providers.has(routeId);
    }

    /**
     * Returns true when Service Workers are available in the current context.
     * SW requires a secure origin (HTTPS or localhost). On plain HTTP non-localhost
     * origins (e.g. a local IP like 192.168.x.x), SW is unavailable and tile
     * rendering must use a provider-specific fallback to avoid unresolvable tile URLs.
     */
    static isServiceWorkerSupported(): boolean {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
            return false;
        }
        if (typeof location === 'undefined') {
            return false;
        }

        if (location.protocol === 'https:') {
            return true;
        }

        if (location.protocol !== 'http:') {
            return false;
        }

        return (
            location.hostname === 'localhost' ||
            location.hostname === '127.0.0.1' ||
            location.hostname === '[::1]' ||
            location.hostname === '::1'
        );
    }

    /**
     * Resolves when the Service Worker is controlling the current page.
     * Returns immediately if the SW already controls the page.
     * Use this to avoid requesting tiles before the SW intercept is active.
     */
    waitForController(): Promise<void> {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
            return Promise.resolve();
        }
        if (navigator.serviceWorker.controller) {
            return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
            const handler = () => {
                navigator.serviceWorker.removeEventListener('controllerchange', handler);
                resolve();
            };
            navigator.serviceWorker.addEventListener('controllerchange', handler);
        });
    }
}
