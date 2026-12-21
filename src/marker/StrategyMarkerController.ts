import type { GeoPointInterface } from '../features/GeoPoint';
import type { OverlayHit } from '../controller/OverlayHitResolver';
import type { SlottedOverlayController } from '../controller/OverlayController';
import type { OverlayKind } from '../controller/OverlayKind';
import { GeoPoint, GeoRectBounds } from "../features";
import type { OverlayController } from "../controller/OverlayController";
import { MapCameraPosition, Offset } from "../types";
import { Settings } from "../settings";
import { Mutex } from "../base/Mutex";
import { notifyOverlaysAdded } from "../overlay/OverlayAdded";
import { markerIconExtentPx } from "./MarkerIconExtent";
import { markerSearchBounds, pickMarkerHit } from "./MarkerHitPick";
import { createDefaultIcon } from "./ColorDefaultIcon";
import { MarkerEntity } from "./MarkerEntity";
import { MarkerManager } from "./MarkerManager";
import { MarkerOverlayRenderer } from "./MarkerOverlayRenderer";
import { MarkerRenderingStrategy } from "./MarkerRenderingStrategy";
import { MarkerState } from "./MarkerState";
import { OnMarkerEventHandler } from "./OnMarkerEventHandler";

/**
 * Strategy-driven marker controller.
 *
 * Mirrors `StrategyMarkerController.kt` (android-sdk-core) /
 * `StrategyMarkerController.swift` (ios-sdk-core): camera bounds are remembered
 * via `lastKnownBounds` so add/update keep working between camera events, states
 * received before the first camera fix are queued in `pendingStates`, and
 * `find()` hit-tests the tapped point against the nearest marker's icon bounds
 * with `Settings.Default.tapTolerance`.
 */
export class StrategyMarkerController<ActualMarker>
    implements SlottedOverlayController, OverlayController<MarkerState, MarkerEntity<ActualMarker>, MarkerState>
{
    readonly markerManager: MarkerManager<ActualMarker>;
    readonly zIndex: number = 10;
    private mapCameraPosition: MapCameraPosition | null = null;
    private lastKnownBounds: GeoRectBounds | null = null;
    private readonly semaphore = new Mutex();
    private pendingStates: MarkerState[] | null = null;
    /** The ids of the last `add`, all of which the strategy has (see `add`). */
    private handed: ReadonlySet<string> = new Set();

    dragStartListener: OnMarkerEventHandler | null = null;
    dragListener: OnMarkerEventHandler | null = null;
    dragEndListener: OnMarkerEventHandler | null = null;
    animateStartListener: OnMarkerEventHandler | null = null;
    animateEndListener: OnMarkerEventHandler | null = null;

    private readonly strategy: MarkerRenderingStrategy<ActualMarker>;
    private readonly renderer: MarkerOverlayRenderer<ActualMarker>;
    public clickListener: OnMarkerEventHandler | null;

    constructor({
        strategy,
        renderer,
        clickListener = null,
    }: {
        strategy: MarkerRenderingStrategy<ActualMarker>;
        renderer: MarkerOverlayRenderer<ActualMarker>;
        clickListener?: OnMarkerEventHandler | null;
    }) {
        this.strategy = strategy;
        this.renderer = renderer;
        this.clickListener = clickListener;
        this.markerManager = strategy.markerManager;
        this.renderer.animateStartListener = (state) => this.dispatchAnimateStart(state);
        this.renderer.animateEndListener = (state) => this.dispatchAnimateEnd(state);
        this.renderer.currentEntity = (id) => this.strategy.markerManager.getEntity(id);
    }

    /**
     * クリックを配送する。
     *
     * `clickable=false` のマーカーには配送しない。各プロバイダのクリック経路が
     * 先に弾いているが、ネイティブのクリックリスナー経由など
     * ヒットテストを通らない経路もあるため、出口でも守る。
     */
    dispatchClick(state: MarkerState): void {
        if (!state.clickable) return;
        state.onClick?.(state);
        this.clickListener?.(state);
    }

    dispatchDragStart(state: MarkerState): void {
        state.onDragStart?.(state);
        this.dragStartListener?.(state);
    }

    dispatchDrag(state: MarkerState): void {
        state.onDrag?.(state);
        this.dragListener?.(state);
    }

    dispatchDragEnd(state: MarkerState): void {
        state.onDragEnd?.(state);
        this.dragEndListener?.(state);
    }

    dispatchAnimateStart(state: MarkerState): void {
        state.onAnimateStart?.(state);
        this.animateStartListener?.(state);
    }

    dispatchAnimateEnd(state: MarkerState): void {
        state.onAnimateEnd?.(state);
        this.animateEndListener?.(state);
    }

    async add(data: MarkerState[]): Promise<void> {
        const bounds = this.mapCameraPosition?.visibleRegion?.bounds ?? this.lastKnownBounds;
        if (bounds == null) {
            this.pendingStates = data;
            return;
        }
        // A state is on the map once the strategy has it. A clustering strategy
        // draws it as itself or inside a cluster, later (its renders are queued),
        // and the members of a cluster have no entity of their own, so the
        // manager cannot tell. The states new since the last add are reported;
        // an id that leaves the list is forgotten, so adding it again reports
        // it again. Same as android-sdk-core and flatter-sdk-core.
        let added: MarkerState[] = [];
        await this.semaphore.withLock(async () => {
            await this.strategy.onAdd({ data, viewport: bounds, renderer: this.renderer });
            const previous = this.handed;
            added = data.filter((state) => !previous.has(state.id));
            this.handed = new Set(data.map((state) => state.id));
        });
        notifyOverlaysAdded(added);
    }

    async update(state: MarkerState): Promise<void> {
        const bounds = this.mapCameraPosition?.visibleRegion?.bounds ?? this.lastKnownBounds;
        if (bounds == null) return;
        await this.semaphore.withLock(async () => {
            await this.strategy.onUpdate({ state, viewport: bounds, renderer: this.renderer });
        });
    }

    async clear(): Promise<void> {
        // Same order as the other controllers' clear(): onRemove(everything) → empty → onPostProcess.
        // onRemove releases the renderer's per-marker resources (the GL providers' reference-counted
        // icon images, Azure's sprites); strategy.clear() only drops the bookkeeping. The GL renderers
        // draw from the manager in onPostProcess, so without it the cleared markers stayed on the map.
        // Under the same lock as add/update so a clear cannot interleave with a strategy pass.
        await this.semaphore.withLock(async () => {
            const entities = this.strategy.markerManager.allEntities();
            if (entities.length > 0) {
                await this.renderer.onRemove(entities);
            }
            this.strategy.clear();
            this.handed = new Set();
            // Markers queued before the first camera fix were cleared too; don't add them later.
            this.pendingStates = null;
            await this.renderer.onPostProcess();
        });
    }

    getEntity(id: string): MarkerEntity<ActualMarker> | null {
        return this.strategy.markerManager.getEntity(id);
    }

    find(position: GeoPoint): MarkerEntity<ActualMarker> | null {
        const holder = this.renderer.holder;
        if (holder == null) return this.strategy.markerManager.findNearest(position);

        const touchScreen = this.resolveSyncOffset(holder.toScreenOffset(position));
        // Screen projection only resolves asynchronously on this holder; the
        // native icon-bounds hit test needs synchronous offsets, so degrade to
        // the geo-nearest result instead of dropping the hit entirely.
        if (touchScreen === undefined) return this.strategy.markerManager.findNearest(position);
        if (touchScreen === null) return null;

        // android-sdk / ios-sdk の StrategyMarkerController.find と同じ。タップ点の周りのマーカーを
        // 候補にし、指の下にアイコン（ラベル込み）が描かれているものを優先する（pickMarkerHit）。
        const project = (p: GeoPointInterface): Offset | null =>
            this.resolveSyncOffset(holder.toScreenOffset(p as GeoPoint)) ?? null;
        const bounds = markerSearchBounds(position, touchScreen, project);
        if (!bounds) return null;

        // Native multiplies tapTolerance (dp) by the display density; on the
        // web both tolerance and offsets are CSS pixels, so no scaling applies.
        const tolerancePx = Settings.Default.tapTolerance;
        const hit = pickMarkerHit(
            touchScreen,
            this.strategy.markerManager.findMarkersInBounds(bounds),
            entity => {
                const anchorScreen = project(entity.state.position);
                if (!anchorScreen) return null;
                const icon = entity.state.icon ?? createDefaultIcon();
                // 既定アイコンはラベルの分だけビットマップがピン本体より広い。anchor はその
                // ビットマップに対する割合なので、矩形も実寸で取る（android / iOS の MarkerHitTest と同じ）。
                const extent = markerIconExtentPx(icon);
                return { anchorScreen, width: extent.width, height: extent.height, anchor: icon.anchor };
            },
            tolerancePx,
        );
        return hit?.item ?? null;
    }

    /** `undefined` means the holder projects asynchronously (no sync value available). */
    private resolveSyncOffset(
        result: Offset | null | Promise<Offset | null>,
    ): Offset | null | undefined {
        if (result != null && typeof (result as Promise<Offset | null>).then === "function") {
            return undefined;
        }
        return result as Offset | null;
    }

    async onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void> {
        this.mapCameraPosition = mapCameraPosition;
        const bounds = mapCameraPosition.visibleRegion?.bounds;
        if (bounds != null) this.lastKnownBounds = bounds;
        await this.semaphore.withLock(async () => {
            await this.strategy.onCameraChanged(mapCameraPosition, this.renderer);
        });
        const pending = this.pendingStates;
        if (pending == null) return;
        this.pendingStates = null;
        await this.add(pending);
    }

    destroy(): void {
        this.strategy.clear();
    }
    // ── SlottedOverlayController（Capable ファサードのスロット） ─────────
    //
    // kind は**必須メンバ**。宣言を忘れると型エラーになる。既定値を持たせると
    // 「登録したのに composition が黙って捨てられる」という、ビルドも型検査も
    // 通ってしまう不具合になる（android-sdk で実際に踏んだ）。

    readonly kind: OverlayKind = 'marker';

    hasId(id: string): boolean {
        return this.getEntity(id) != null;
    }

    async compositionAny(data: unknown[]): Promise<void> {
        await this.add(data as MarkerState[]);
    }

    async updateAny(state: unknown): Promise<void> {
        await this.update(state as MarkerState);
    }

    setClickListenerAny(listener: unknown): void {
        this.clickListener = listener as OnMarkerEventHandler | null;
    }

    /** マーカーは別経路（`dispatchMarkerTap`）。ここでは当たらない。 */
    resolveTap(_position: GeoPointInterface): OverlayHit | null {
        return null;
    }

}
