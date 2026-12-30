import { createGeoPoint, type GeoPoint } from '../features/GeoPoint';
import type { TileActivity } from '../tileserver/TileActivity';
import { isEmptyCameraRestriction, type CameraRestriction } from '../map/CameraRestriction';
import type { OnCameraMoveHandler, OnMapEventHandler } from '../map/MapViewBase';
import type { MapCameraPosition } from '../types/MapCamera';
import {
  isSlottedOverlayController,
  type OverlayControllerLike,
  type SlottedOverlayController,
} from './OverlayController';
import { CANONICAL_ORDER, OverlayHitResolver } from './OverlayHitResolver';
import type { OverlayKind } from './OverlayKind';
import type { OnMapInitializedHandler } from './MapViewControllerInterface';
import type { MarkerState } from '../marker/MarkerState';
import type { OnPolylineEventHandler, PolylineState } from '../polyline/PolylineState';
import type { OnPolygonEventHandler, PolygonState } from '../polygon/PolygonState';
import type { OnCircleEventHandler, CircleState } from '../circle/CircleState';
import type { OnGroundImageEventHandler, GroundImageState } from '../groundimage/GroundImageState';
import type { RasterLayerMounting } from '../map/MapViewStyle';
import type { RasterLayerState } from '../raster/RasterLayerState';
import type { PolylineTilingOptions } from '../polyline/PolylineTilingOptions';
import type { PolylineTiler } from '../polyline/PolylineTiler';
import type { CircleTilingOptions } from '../circle/CircleTilingOptions';
import type { CircleTiler } from '../circle/CircleTiler';

// 統一ズーム（Google 準拠）での許容誤差。これ未満の差では補正しない。
const ZOOM_EPS = 1e-3;

// 緯度経度（度）での許容誤差。
const COORD_EPS = 1e-7;

const clamp = (value: number, min: number, max: number): number =>
  value < min ? min : value > max ? max : value;

/**
 * Abstract base class implementing the listener-management contract of MapViewControllerInterface.
 * Concrete SDK controllers extend this and call notify*() methods when native events fire.
 *
 * Mirrors Android BaseMapViewController / iOS MapViewController (base methods).
 */
export abstract class BaseMapViewController {
  protected cameraMoveStartCallback: OnCameraMoveHandler | null = null;
  protected cameraMoveCallback: OnCameraMoveHandler | null = null;
  protected cameraMoveEndCallback: OnCameraMoveHandler | null = null;
  protected mapClickCallback: OnMapEventHandler | null = null;
  protected mapLongClickCallback: OnMapEventHandler | null = null;
  protected mapInitializedCallback: OnMapInitializedHandler | null = null;
  private mapInitialized = false;
  private mapInitializedCallbackDelivered = false;

  private readonly overlayControllers: OverlayControllerLike[] = [];

  /**
   * ネイティブ SDK に直接のカメラ範囲制限 API を持たないプロバイダ（HERE/ArcGIS/MapKit/Cesium）が
   * クランプ方式で使う制限設定。ネイティブ API を持つプロバイダ（Mapbox/MapLibre/MapTiler/
   * TomTom/Google/Leaflet/OpenLayers/Azure Maps）は `setCameraRestriction` をオーバーライドして
   * 直接適用するため、この値は使わない。
   */
  private cameraRestriction: CameraRestriction | null = null;

  setCameraRestriction(restriction: CameraRestriction | null): void {
    this.cameraRestriction = isEmptyCameraRestriction(restriction) ? null : restriction;
  }

  protected hasCameraRestriction(): boolean {
    return this.cameraRestriction != null;
  }

  /**
   * カメラ位置が `setCameraRestriction` の制限に違反していれば補正後の位置を返す。違反が無ければ null。
   *
   * ズームは統一ズーム（Google 準拠）前提。範囲制限はネイティブの
   * `setLatLngBoundsForCameraTarget` 相当（カメラ中心を矩形内へクランプ）のセマンティクスに揃える。
   * クランプ方式のプロバイダはカメラ停止時にこれを呼び、返り値があれば `moveCamera` で再適用する。
   * ε を用いて微小な誤差では補正しないことで、再適用 → イベント → 再補正の無限ループを防ぐ。
   *
   * android-sdk の `BaseMapViewController.cameraRestrictionCorrection` の移植。ε の値も同一。
   */
  protected cameraRestrictionCorrection(current: MapCameraPosition): MapCameraPosition | null {
    const restriction = this.cameraRestriction;
    if (restriction == null) return null;

    let lat = current.position.latitude;
    let lng = current.position.longitude;
    let zoom = current.zoom;
    let changed = false;

    const { minZoom, maxZoom } = restriction;
    if (minZoom != null && zoom < minZoom - ZOOM_EPS) {
      zoom = minZoom;
      changed = true;
    }
    if (maxZoom != null && zoom > maxZoom + ZOOM_EPS) {
      zoom = maxZoom;
      changed = true;
    }

    const sw = restriction.bounds?.southWest ?? null;
    const ne = restriction.bounds?.northEast ?? null;
    if (sw != null && ne != null) {
      const south = Math.min(sw.latitude, ne.latitude);
      const north = Math.max(sw.latitude, ne.latitude);
      const west = Math.min(sw.longitude, ne.longitude);
      const east = Math.max(sw.longitude, ne.longitude);
      const clampedLat = clamp(lat, south, north);
      const clampedLng = clamp(lng, west, east);
      if (Math.abs(clampedLat - lat) > COORD_EPS) {
        lat = clampedLat;
        changed = true;
      }
      if (Math.abs(clampedLng - lng) > COORD_EPS) {
        lng = clampedLng;
        changed = true;
      }
    }

    if (!changed) return null;
    return current.copy({ position: createGeoPoint({ latitude: lat, longitude: lng }), zoom });
  }

  setCameraMoveStartListener(listener: OnCameraMoveHandler | null): void {
    this.cameraMoveStartCallback = listener;
  }

  setCameraMoveListener(listener: OnCameraMoveHandler | null): void {
    this.cameraMoveCallback = listener;
  }

  setCameraMoveEndListener(listener: OnCameraMoveHandler | null): void {
    this.cameraMoveEndCallback = listener;
  }

  setMapClickListener(listener: OnMapEventHandler | null): void {
    this.mapClickCallback = listener;
  }

  setMapLongClickListener(listener: OnMapEventHandler | null): void {
    this.mapLongClickCallback = listener;
  }

  setMapInitializedListener(listener: OnMapInitializedHandler | null): void {
    this.mapInitializedCallback = listener;
    this.deliverMapInitializedCallbackIfReady();
  }

  /**
   * オーバーレイコントローラを登録する。
   *
   * 登録したコントローラには `notifyMapCameraPosition` からカメラ変更が伝播し、
   * `destroy()` で一括破棄される。android-sdk の
   * `BaseMapViewController.registerOverlayController` に対応する。
   */
  registerOverlayController(controller: OverlayControllerLike): void {
    if (this.overlayControllers.includes(controller)) return;
    this.overlayControllers.push(controller);
    if (acceptsMapTap(controller)) controller.mapTapDispatcher = this.forwardMapTap;
  }

  /**
   * Replaces the polyline tiling options of this map's polyline controller.
   * See `MapViewControllerInterface.setPolylineTilingOptions`.
   */
  setPolylineTilingOptions(options: PolylineTilingOptions): void {
    const controller = this.primaryOverlayController('polyline') as
      | (SlottedOverlayController & { tiler?: PolylineTiler | null })
      | null;
    if (controller?.tiler) controller.tiler.options = options;
  }

  /**
   * Whether this map's tiler of `kind` is busy -- taking a list or drawing tiles --
   * for the collections' onAddStart / onAddEnd; null for a kind without tiles.
   *
   * @internal
   */
  overlayTileActivity(kind: OverlayKind): TileActivity | null {
    const controller = this.primaryOverlayController(kind) as { tiler?: { activity?: TileActivity } | null } | null;
    return controller?.tiler?.activity ?? null;
  }

  /**
   * Replaces the circle tiling options of this map's circle controller.
   * See `MapViewControllerInterface.setCircleTilingOptions`.
   */
  setCircleTilingOptions(options: CircleTilingOptions): void {
    const controller = this.primaryOverlayController('circle') as
      | (SlottedOverlayController & { tiler?: CircleTiler | null })
      | null;
    if (controller?.tiler) controller.tiler.options = options;
  }

  /**
   * マーカーコントローラへ渡すタップの入口。登録解除のときに自分が渡したものか
   * 見分けるため、同じ関数を使い回す。
   *
   * マーカーのドラッグはドライバーではなくコアの `DefaultMarkerEventController` が
   * ポインタを取って処理するので、`clickable: false` のマーカーのタップはそこから
   * 地図のカスケードへ戻す必要がある。ここで配線しておけば、ドライバーは何も
   * 書かなくてよい（書き忘れても「コンパイルは通るが何も起きない」にならない）。
   *
   * @internal
   */
  private readonly forwardMapTap = (position: GeoPoint): void => {
    this.dispatchTap(position);
  };

  /**
   * `clearOverlays()` の中身。プロバイダは自分のコントローラを渡して呼ぶだけでよい。
   *
   * 1. `own` を渡された順に 1 つずつ clear する（今までプロバイダが並べていたもの）。
   * 2. 続けて、登録済みのうち `own` に無く、スロットに参加している（`kind` を持つ）
   *    コントローラを登録順に clear する。拡張が足すストラテジ駆動のマーカー
   *    （MarkerClusterGroup や MarkerRenderingSupport で作った `StrategyMarkerController`）がここに入る。
   *
   * 以前はプロバイダの `clearOverlays()` が自分の 6 つしか clear しておらず、
   * クラスタリングなどのマーカーは `clearOverlays()` の後も地図に残った。
   * カメラ購読だけのために登録するもの（heatmap など、スロットに参加しないもの）は
   * オーバーレイを持たないので触らない。
   *
   * android-sdk / ios-sdk の `clearOverlays()` も同じ範囲を clear する。
   *
   * @internal ドライバー実装点。
   */
  protected async clearOverlayControllers(
    own: readonly { clear(): Promise<void> | void }[],
  ): Promise<void> {
    for (const controller of own) await controller.clear();
    const ownSet = new Set<unknown>(own);
    for (const controller of [...this.overlayControllers]) {
      if (ownSet.has(controller)) continue;
      if (!isSlottedOverlayController(controller)) continue;
      if (typeof controller.clear !== 'function') continue;
      await controller.clear();
    }
  }

  /** 登録を解除する。拡張コンポーネントのアンマウント時に呼ぶ。 */
  unregisterOverlayController(controller: OverlayControllerLike): void {
    const index = this.overlayControllers.indexOf(controller);
    if (index >= 0) this.overlayControllers.splice(index, 1);
    if (acceptsMapTap(controller) && controller.mapTapDispatcher === this.forwardMapTap) {
      controller.mapTapDispatcher = null;
    }
  }

  /**
   * ラスターレイヤを **children の外から**載せる／外す。
   *
   * `compositionRasterLayers` は宣言された集合でまるごと置き換えるので、外から
   * 足したものは次の再レンダーで消える。{@link RasterLayerController.upsert} は
   * その掃除から id を外すので、外から載せたいものはここを通す。
   *
   * 呼ぶのは 2 つだけ: マーカータイリングと、ベクタースタイルを描けない
   * バックエンドに渡す「スタイルから描いたタイル」。
   *
   * **プロバイダ非依存**。raster コントローラはどのプロバイダも
   * `registerOverlayController` 済みなので、プロバイダごとの配線は要らない。
   * android-sdk の `BaseMapViewController.mountRasterLayer` と同じ。
   */
  mountRasterLayer(state: RasterLayerState): void {
    for (const controller of this.rasterLayerMounts()) void controller.upsert(state);
  }

  /** {@link mountRasterLayer} で載せたものを外す。無いものを渡しても何も起きない。 */
  unmountRasterLayer(id: string): void {
    for (const controller of this.rasterLayerMounts()) void controller.removeById(id);
  }

  private rasterLayerMounts(): RasterLayerMounting[] {
    return this.overlayControllers.filter(
      (controller): controller is OverlayControllerLike & RasterLayerMounting =>
        isSlottedOverlayController(controller) &&
        controller.kind === 'rasterLayer' &&
        typeof (controller as Partial<RasterLayerMounting>).upsert === 'function' &&
        typeof (controller as Partial<RasterLayerMounting>).removeById === 'function',
    );
  }

  // ── スタイル読み込みの通知 ────────────────────────────────────────────

  private styleLoadedListeners = new Set<() => void>();
  /** スタイルが今載っているか。sticky: 聞かれる前に読み終わることがある。 */
  private styleLoaded = false;

  /**
   * スタイル文書を読み終わるたびに `block` を呼ぶ。既に読み終わっていれば今すぐ 1 回。
   *
   * {@link MapViewStyle} が生きたレンダラへ入れたもの（paint プロパティ、足した
   * レイヤ）は、レンダラが文書を読み直した時点で全部消える——アプリのベースマップ
   * 切替、デザイン変更、プロバイダのビュー作り直し、理由は何であれ。ここが戻し場所。
   * 1 本のリスナーではなく登録簿なのは、ミューテーションストアと設置済みスタイルの
   * **両方**が聞く必要があるため。
   *
   * そういう概念を持たないプロバイダ（Google Maps、Leaflet…）は
   * {@link notifyStyleLoaded} を呼ばない。そこに載ったスタイルはラスター化された
   * もので、ベースマップ切替では消えない。
   *
   * @returns 聞くのをやめる手形。
   */
  addStyleLoadedListener(block: () => void): () => void {
    this.styleLoadedListeners.add(block);
    if (this.styleLoaded) block();
    return () => this.styleLoadedListeners.delete(block);
  }

  /**
   * スタイルが載り、**かつオーバーレイが戻った**時点でプロバイダが呼ぶ。
   *
   * 読み込み開始時ではなく、プロバイダが自分のレイヤを戻す前でもない。作り直しの
   * 途中でパッチを当てるリスナーは、これから置き換わるものにパッチを当てることになる。
   *
   * android / iOS では protected。web だけ public なのは、GL 系 3 プロバイダで
   * `styledata` を聞いているのがコントローラではなく
   * `useVectorStyleMutationSupport`（共有フック）だから——呼ぶのは依然として
   * 「プロバイダ側の 1 か所」で、その 1 か所がフックに寄っているだけ。
   */
  notifyStyleLoaded(): void {
    this.styleLoaded = true;
    for (const listener of [...this.styleLoadedListeners]) listener();
  }

  // ── タップのカスケード ────────────────────────────────────────────────
  //
  // marker → circle → groundImage → polyline → polygon → map の一本道。
  // 13 プロバイダが同じ 40〜50 行を各自持っていたものの集約。しかも順序が
  // 揃っていなかった（Azure Maps は circle → polyline → polygon → groundImage）。
  // 順序と先勝ちの規則は {@link OverlayHitResolver} にある。

  /**
   * オーバーレイの探索順。既定は {@link CANONICAL_ORDER}。
   *
   * 種別を持たないプロバイダ（TomTom の円とグラウンドイメージはネイティブでは
   * どちらも Polygon）でも順序は同じでよい。判定はコアの Manager が行うので、
   * ネイティブの実装がどうであれ結果は他プロバイダと揃う。
   */
  protected get overlayCascadeOrder(): readonly OverlayKind[] {
    return CANONICAL_ORDER;
  }

  /**
   * マーカーのヒットテストと配送。既定は「当たらない」。
   *
   * マーカーだけコアが既定を持たないのは、判定に画面投影が要り、プロバイダごとに
   * マーカーの実装方式（DOM 要素 / シンボルレイヤ / タイル）が違うため。
   *
   * @returns マーカーがタップを消費したら true。
   */
  protected dispatchMarkerTap(_position: GeoPoint): boolean {
    return false;
  }

  /**
   * オーバーレイ（マーカー以外）のタップを、正準順に 1 つだけ配送する。
   *
   * マーカーを含まないので、ネイティブのオーバーレイクリックリスナーから
   * 呼ぶこともできる。
   *
   * @returns 何かに当たって配送したら true。
   */
  dispatchOverlayTap(position: GeoPoint): boolean {
    const hit = OverlayHitResolver.resolve(this.overlayControllers, position, this.overlayCascadeOrder);
    if (hit == null) return false;
    hit.dispatch();
    return true;
  }

  /**
   * タップの入口。marker → オーバーレイ → 地図クリックの順に 1 つだけ配送する。
   *
   * プロバイダは SDK のタップを地理座標に直してこれを呼ぶだけでよい。
   *
   * **必ずどれか 1 つだけ**が配送される。オーバーレイに当たったのに地図クリックも
   * 飛ぶ、という二重配送を防ぐのがこの関数の役目。
   *
   * @returns 常に true（タップは必ずどこかで処理される）。
   */
  dispatchTap(position: GeoPoint): boolean {
    if (this.dispatchMarkerTap(position)) return true;
    if (this.dispatchOverlayTap(position)) return true;
    this.emitMapClick(position);
    return true;
  }

  /** 地図クリックをアプリへ通知する。 */
  emitMapClick(point: GeoPoint): void {
    this.deliverMapClick(point);
  }

  private readonly mapClickObservers = new Set<OnMapEventHandler>();

  /**
   * 地図のクリック（どのオーバーレイも取らなかったもの）を、アプリのリスナーの後に
   * `observer` にも知らせる。アプリの `onMapClick` は 1 本しか持てないので、地図の
   * クリックを読む拡張（VectorTileLayer の onClick など）はこちらを使う。
   * クリックを横取りはしない。
   *
   * android-sdk / ios-sdk の `BaseMapViewController.addMapClickObserver` と同じ。
   *
   * @returns 聞くのをやめる関数。
   */
  addMapClickObserver(observer: OnMapEventHandler): () => void {
    this.mapClickObservers.add(observer);
    return () => {
      this.mapClickObservers.delete(observer);
    };
  }

  private deliverMapClick(point: GeoPoint): void {
    this.mapClickCallback?.(point);
    for (const observer of [...this.mapClickObservers]) observer(point);
  }

  /** 地図の長押しをアプリへ通知する。 */
  emitMapLongClick(point: GeoPoint): void {
    this.mapLongClickCallback?.(point);
  }

  // ── Capable ファサードの既定実装 ──────────────────────────────────────
  //
  // 各プロバイダの *ViewController が `compositionXxx` / `updateXxx` / `hasXxx` を
  // 「登録済みコントローラへ 1 行転送するだけ」で 13 プロバイダ x 約 100 行あった。
  // 登録済みの SlottedOverlayController から kind で解決して既定実装にする。
  //
  // 描画前に追加処理が要るプロバイダ（MapLibre / Mapbox のポリゴンは z レイヤの
  // 再構築が要る）は override して super を呼ぶ。

  /**
   * この種別の**主**コントローラ（最初に登録されたもの）。
   *
   * `compositionXxx` / `updateXxx` はここへ流す。クラスタリングは同じ marker 種別で
   * 追加のコントローラを登録するが、composition の受け口は最初の 1 つでよい
   * （追加分はクラスタリング側が自分で駆動する）。
   */
  protected primaryOverlayController(kind: OverlayKind): SlottedOverlayController | null {
    for (const controller of this.overlayControllers) {
      if (isSlottedOverlayController(controller) && controller.kind === kind) return controller;
    }
    return null;
  }

  /** この種別に登録されたすべてのコントローラ。`hasXxx` は「どれかが持っていれば true」。 */
  protected overlayControllersOf(kind: OverlayKind): SlottedOverlayController[] {
    return this.overlayControllers
      .filter(isSlottedOverlayController)
      .filter((controller) => controller.kind === kind);
  }

  /** `kind` のいずれかのコントローラがこの id を持っているか。`hasXxx` の既定実装。 */
  protected hasOverlay(kind: OverlayKind, id: string): boolean {
    return this.overlayControllersOf(kind).some((controller) => controller.hasId(id));
  }

  protected async compositionOverlays(kind: OverlayKind, data: unknown[]): Promise<void> {
    await this.primaryOverlayController(kind)?.compositionAny(data);
  }

  protected async updateOverlay(kind: OverlayKind, state: unknown): Promise<void> {
    await this.primaryOverlayController(kind)?.updateAny(state);
  }

  protected setOverlayClickListener(kind: OverlayKind, listener: unknown): void {
    this.overlayControllersOf(kind).forEach((controller) => controller.setClickListenerAny(listener));
  }

  // Marker
  async compositionMarkers(data: MarkerState[]): Promise<void> {
    await this.compositionOverlays('marker', data);
  }

  async updateMarker(state: MarkerState): Promise<void> {
    await this.updateOverlay('marker', state);
  }

  hasMarker(state: MarkerState): boolean {
    return this.hasOverlay('marker', state.id);
  }

  // Polyline
  async compositionPolylines(data: PolylineState[]): Promise<void> {
    await this.compositionOverlays('polyline', data);
  }

  async updatePolyline(state: PolylineState): Promise<void> {
    await this.updateOverlay('polyline', state);
  }

  hasPolyline(state: PolylineState): boolean {
    return this.hasOverlay('polyline', state.id);
  }

  /** @deprecated Use PolylineState.onClick instead. */
  setOnPolylineClickListener(listener: OnPolylineEventHandler | null): void {
    this.setOverlayClickListener('polyline', listener);
  }

  // Polygon
  async compositionPolygons(data: PolygonState[]): Promise<void> {
    await this.compositionOverlays('polygon', data);
  }

  async updatePolygon(state: PolygonState): Promise<void> {
    await this.updateOverlay('polygon', state);
  }

  hasPolygon(state: PolygonState): boolean {
    return this.hasOverlay('polygon', state.id);
  }

  /** @deprecated Use PolygonState.onClick instead. */
  setOnPolygonClickListener(listener: OnPolygonEventHandler | null): void {
    this.setOverlayClickListener('polygon', listener);
  }

  // Circle
  async compositionCircles(data: CircleState[]): Promise<void> {
    await this.compositionOverlays('circle', data);
  }

  async updateCircle(state: CircleState): Promise<void> {
    await this.updateOverlay('circle', state);
  }

  hasCircle(state: CircleState): boolean {
    return this.hasOverlay('circle', state.id);
  }

  /** @deprecated Use CircleState.onClick instead. */
  setOnCircleClickListener(listener: OnCircleEventHandler | null): void {
    this.setOverlayClickListener('circle', listener);
  }

  // GroundImage
  async compositionGroundImages(data: GroundImageState[]): Promise<void> {
    await this.compositionOverlays('groundImage', data);
  }

  async updateGroundImage(state: GroundImageState): Promise<void> {
    await this.updateOverlay('groundImage', state);
  }

  hasGroundImage(state: GroundImageState): boolean {
    return this.hasOverlay('groundImage', state.id);
  }

  /** @deprecated Use GroundImageState.onClick instead. */
  setOnGroundImageClickListener(listener: OnGroundImageEventHandler | null): void {
    this.setOverlayClickListener('groundImage', listener);
  }

  // RasterLayer
  async compositionRasterLayers(data: RasterLayerState[]): Promise<void> {
    await this.compositionOverlays('rasterLayer', data);
  }

  async updateRasterLayer(state: RasterLayerState): Promise<void> {
    await this.updateOverlay('rasterLayer', state);
  }

  hasRasterLayer(state: RasterLayerState): boolean {
    return this.hasOverlay('rasterLayer', state.id);
  }

  protected notifyCameraMoveStart(camera: MapCameraPosition): void {
    this.cameraMoveStartCallback?.(camera);
  }

  protected notifyCameraMove(camera: MapCameraPosition): void {
    // 移動中もオーバーレイコントローラへ伝播する（android-sdk の各プロバイダが
    // カメラ更新のたびに呼ぶ `notifyMapCameraPosition` と同じ）。以前は移動終了時
    // だけだったので、拡張機能（heatmap のズーム、marker-clustering の再計算）は
    // 移動中の変化を受け取れなかった。React ではビューの再描画のたびに拡張の effect が
    // 登録をやり直して初期カメラを読み直すため目立たなかったが、Vue のビューは
    // カメラ移動で子を描き直さないので、heatmap が古いズームでタイルを描いた。
    // 組み込みのコントローラの onCameraChanged は位置を覚えるだけなので、
    // フレームごとに呼んでも重くない。待たずに投げ、移動中の通知を止めない。
    for (const controller of this.overlayControllers) {
      void controller.onCameraChanged?.(camera);
    }
    this.cameraMoveCallback?.(camera);
  }

  protected notifyCameraMoveEnd(camera: MapCameraPosition): void {
    this.applyCameraRestrictionOnIdle(camera);
    // 登録済みオーバーレイコントローラへ伝播してから利用者コールバックを呼ぶ。
    // 拡張機能（marker-clustering 等）はこの経路でカメラ変更を受け取るので、
    // 単一スロットの cameraMoveEndCallback を奪い合う必要が無い。
    for (const controller of this.overlayControllers) {
      void controller.onCameraChanged?.(camera);
    }
    this.cameraMoveEndCallback?.(camera);
  }

  /**
   * カメラ停止時に制限違反があれば補正位置へ移動し直す。
   *
   * ネイティブの範囲制限 API を持たないプロバイダ（HERE / ArcGIS / MapKit / Cesium /
   * OpenLayers / Longdo）はこの経路で制限が効く。ネイティブ API を持つプロバイダは
   * `setCameraRestriction` をオーバーライドして `super` を呼ばないため、
   * ここでは何も起きない（android-sdk と同じ振り分け）。
   *
   * 補正したら true。ε による不感帯があるので、再適用 → moveend → 再補正 のループにはならない。
   */
  protected applyCameraRestrictionOnIdle(camera: MapCameraPosition): boolean {
    const corrected = this.cameraRestrictionCorrection(camera);
    if (corrected == null) return false;
    // moveCamera は MapViewControllerInterface 側のメンバで、この基底クラスには無い。
    // 実装クラスは必ず持っているので構造的に呼ぶ。
    const self = this as unknown as { moveCamera?(position: MapCameraPosition): unknown };
    void self.moveCamera?.(corrected);
    return true;
  }

  protected notifyMapClick(point: GeoPoint): void {
    this.deliverMapClick(point);
  }

  protected notifyMapLongClick(point: GeoPoint): void {
    this.mapLongClickCallback?.(point);
  }

  /**
   * マップ初期化を記録し、リスナーが揃った時点で1回だけ配送する。
   *
   * プロバイダのコントローラは、React 側の effect がリスナーを張り終える前に初期化を
   * 完了させることがある（effect はマウント後に走るため）。sticky にしておくことで、
   * その隙間で初期化完了が取りこぼされるのを防ぐ。
   * android-sdk の `notifyMapInitialized` / `deliverMapInitializedCallbackIfReady` の移植。
   */
  protected notifyMapInitialized(): void {
    this.mapInitialized = true;
    this.deliverMapInitializedCallbackIfReady();
  }

  private deliverMapInitializedCallbackIfReady(): void {
    if (!this.mapInitialized || this.mapInitializedCallbackDelivered) return;
    const callback = this.mapInitializedCallback;
    if (callback == null) return;
    this.mapInitializedCallbackDelivered = true;
    callback();
  }

  /**
   * カメラ変更を登録済みオーバーレイコントローラへ伝播し、続けて利用者コールバックを呼ぶ。
   *
   * android-sdk の `notifyMapCameraPosition` に対応する。プロバイダが個別に
   * `Promise.all([...onCameraChanged])` を書く必要がなくなり、拡張機能
   * （marker-clustering 等）も自前でリスナースロットを奪わずにカメラ変更を受け取れる。
   */
  protected async notifyMapCameraPosition(camera: MapCameraPosition): Promise<void> {
    for (const controller of this.overlayControllers) {
      await controller.onCameraChanged?.(camera);
    }
    this.cameraMoveCallback?.(camera);
  }

  destroy(): void {
    for (const controller of this.overlayControllers) {
      controller.destroy?.();
    }
    this.overlayControllers.length = 0;
  }
}

/** マーカーのタップを地図のカスケードへ戻せるコントローラ（`AbstractMarkerController`）。 */
function acceptsMapTap(
  controller: OverlayControllerLike,
): controller is OverlayControllerLike & { mapTapDispatcher: ((position: GeoPoint) => void) | null } {
  return 'mapTapDispatcher' in controller;
}
