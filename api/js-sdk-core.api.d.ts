declare class Mutex {
    private locked;
    private queue;
    withLock<T>(fn: () => Promise<T> | T): Promise<T>;
    private acquire;
    private release;
}

interface GeoPointInterface {
    latitude: number;
    longitude: number;
    altitude?: number | null;
    wrap?(): GeoPointInterface;
}
declare function fromLatLng({ latitude, longitude, altitude, }: {
    latitude: number;
    longitude: number;
    altitude?: number | null;
}): GeoPoint;
declare const fromLatLong: typeof fromLatLng;
declare function fromLngLat({ longitude, latitude, altitude, }: {
    longitude: number;
    latitude: number;
    altitude?: number | null;
}): GeoPoint;
declare const fromLongLat: typeof fromLngLat;
declare function fromGeoPoint(position: GeoPointInterface): GeoPoint;
/**
 * Creates a GeoPoint from latitude and longitude
 */
declare function createGeoPoint(params: {
    latitude: number;
    longitude: number;
    altitude?: number | null;
}): GeoPoint;
/**
 * Represents a geographic coordinate point with latitude, longitude, and optional altitude.
 */
interface GeoPoint extends GeoPointInterface {
    /** Latitude in degrees (-90 to 90) */
    latitude: number;
    /** Longitude in degrees (-180 to 180) */
    longitude: number;
    /** Altitude in meters (optional) */
    altitude?: number | null;
    isValid(): boolean;
    normalize(): GeoPoint;
    wrap(): GeoPoint;
    equals(other: GeoPoint): boolean;
    hashCode(): number;
    toUrlValue(precision: number): string;
}
declare namespace GeoPoint {
    const fromLatLng: (latitude: number, longitude: number, altitude?: number | null) => GeoPoint;
    const fromLatLong: (latitude: number, longitude: number, altitude?: number | null) => GeoPoint;
    const fromLngLat: (longitude: number, latitude: number, altitude?: number | null) => GeoPoint;
    const fromLongLat: (longitude: number, latitude: number, altitude?: number | null) => GeoPoint;
    const from: (position: GeoPointInterface) => GeoPoint;
}

/**
 * クリック座標を [-180,180] / [-90,90] に正規化する（日付変更線対策）。
 *
 * android-sdk / ios-sdk では PolylineEvent / PolygonEvent / CircleEvent /
 * GroundImageEvent の **コンストラクタ** が `clicked.wrap()` を行い、どの配送経路を
 * 通っても wrap 漏れが起きないようにしている（Polyline.kt / Polygon.kt / Circle.kt /
 * GroundImage.kt）。TypeScript の `*Event` は素の interface でコンストラクタを持てないため、
 * 代わりにイベントを配送する直前にこの関数を通すことで同じ保証を得る。
 *
 * `clicked.wrap()` を直接呼ばないこと: `GeoPoint.wrap` は `createGeoPoint` が作るオブジェクトの
 * メソッドで、プロバイダが組み立てるプレーンオブジェクトには存在しない
 * （`GeoPointInterface.wrap` は optional）。`fromGeoPoint` で正規の GeoPoint に
 * 引き上げてから wrap する。android-sdk の `GeoPoint.from(it.wrap())` に対応する。
 *
 * ヒットテストの**入力**座標は wrap しないこと。
 */
declare function wrapClickedPoint(clicked: GeoPointInterface): GeoPoint;
declare function wrapClickedPoint(clicked: GeoPointInterface | null | undefined): GeoPoint | null;

/**
 * Represents a rectangular geographic boundary
 */
interface GeoRectBounds {
    /** Southwest corner of the boundary */
    southWest: GeoPoint | null;
    /** Northeast corner of the boundary */
    northEast: GeoPoint | null;
    /** Extends bounds to include a point */
    center: GeoPoint | null;
    equals: (other: GeoRectBounds | null) => boolean;
    extend(point: GeoPointInterface): void;
    /** 南西/北東のどちらかが未設定なら true。android-sdk / ios-sdk と同じくプロパティ。 */
    readonly isEmpty: boolean;
    intersects(other: GeoRectBounds): boolean;
    contains(point: GeoPointInterface): boolean;
    toSpan(): GeoPoint | null;
    toString(): string;
    toUrlValue(precision: number): string;
    union(other: GeoRectBounds | null): GeoRectBounds;
    expandedByDegrees(latPad: number, lonPad: number): GeoRectBounds;
}
/**
 * Creates a GeoRectBounds from two corner points
 */
declare function createGeoRectBounds(params?: {
    southWest?: GeoPoint | null;
    northEast?: GeoPoint | null;
}): GeoRectBounds;

declare function createRandomId(): string;

declare const toInt: (n: number) => number;
declare const hashStr: (s: string) => number;
/**
 * Java `Long.hashCode()` 相当: `(int)(v ^ (v >>> 32))`。
 * v は truncate（0 方向切り捨て）した 64bit 整数。座標(lat/lng/alt)×1e7 のように
 * 負値・大きな値を扱うハッシュを android-sdk / ios-sdk と一致させるために使う。
 */
declare const longHashCode: (value: number) => number;
declare const hashNum: (n: number) => number;
declare const hashBool: (b: boolean) => 1231 | 1237;
declare const hashNullable: (n: number | null | undefined) => number;
declare const hashObj: (o: unknown) => number;
declare const combineHash: (result: number, hash: number) => number;
declare const hashGeoPoint: (p: GeoPoint) => number;
declare const generateIdFromHashes: (hashes: number[]) => number;

type Unsubscribe = () => void;
type Subscriber<T> = (v: T) => void;
declare const createSubject: <T>(isEqual: (a: T, b: T) => boolean) => {
    next: (v: T) => void;
    subscribe: (fn: Subscriber<T>) => Unsubscribe;
};

interface VisibleRegion {
    bounds: GeoRectBounds;
    nearLeft: GeoPoint | null;
    nearRight: GeoPoint | null;
    farLeft: GeoPoint | null;
    farRight: GeoPoint | null;
}

/**
 * Padding applied to the map edges, in CSS pixels.
 *
 * Each side may be left out when a camera is built
 * (`createMapCameraPosition({ paddings: { top: 300 } })`). A side that was left
 * out reads 0, and its `is…Specified` flag is `false`, the same way an unset
 * zoom reads 0 with `isZoomSpecified` false. When the camera is applied with
 * `MapViewState.moveCameraTo`, every unset side is taken from the current
 * camera's paddings ({@link MapCameraPosition.resolvedOnto}); a side that was
 * given is used as is, 0 included.
 *
 * The flags are absent on a fully given value: an object with no
 * `is…Specified` property has all four sides specified.
 */
interface MapPaddings {
    top: number;
    left: number;
    bottom: number;
    right: number;
    /** `false` when `top` was left out. Absent means it was given. */
    readonly isTopSpecified?: boolean;
    /** `false` when `left` was left out. Absent means it was given. */
    readonly isLeftSpecified?: boolean;
    /** `false` when `bottom` was left out. Absent means it was given. */
    readonly isBottomSpecified?: boolean;
    /** `false` when `right` was left out. Absent means it was given. */
    readonly isRightSpecified?: boolean;
}
declare namespace MapPaddings {
    const Zeros: MapPaddings;
    /**
     * Copies `paddings` into a {@link MapPaddings}. A side that is missing (or
     * flagged unset) reads 0 and keeps its `is…Specified` flag `false`.
     */
    const from: (paddings: Partial<MapPaddings>) => MapPaddings;
    /** True when all four sides were given. */
    const isFullySpecified: (paddings: Partial<MapPaddings>) => boolean;
    /**
     * Fills each unset side of `paddings` from `current` (0 when `current` is
     * null). The result has all four sides specified.
     */
    const resolvedOnto: (paddings: Partial<MapPaddings>, current: MapPaddings | null | undefined) => MapPaddings;
}
type MapPaddingsInterface = MapPaddings;
interface MapCameraPositionCopyParams {
    position?: GeoPointInterface | null;
    zoom?: number | null;
    bearing?: number | null;
    tilt?: number | null;
    visibleRegion?: VisibleRegion | null;
    /** Sides left out stay unset (see {@link MapPaddings}). */
    paddings?: Partial<MapPaddings> | null;
    fov?: number | null;
}
/**
 * Options for camera movement.
 */
interface CameraOptions {
    /** Duration of animation in milliseconds */
    duration?: number;
    /** Easing function for animation */
    easing?: (t: number) => number;
    /** Padding around the map in pixels */
    paddings?: MapPaddings;
    /** Backward-compatible alias used by early provider implementations */
    padding?: number | MapPaddings;
}
type MapCameraPositionInterface = {
    position: GeoPointInterface;
    zoom?: number;
    bearing?: number;
    tilt?: number;
    paddings?: Partial<MapPaddings> | null;
    visibleRegion?: VisibleRegion | null;
    fov?: number | null;
};
/**
 * Creates a camera position.
 *
 * `zoom`, `bearing` and `tilt` may be left out, and so may each side of
 * `paddings`: an unset value reads 0 here and is taken from the current camera
 * when the camera is applied with `MapViewState.moveCameraTo`
 * (`createMapCameraPosition({ position, paddings: { top: 300 } })` keeps the
 * current left, bottom and right). Leaving `paddings` out altogether means no
 * padding ({@link MapPaddings.Zeros}), as before.
 */
declare function createMapCameraPosition({ position, zoom: givenZoom, bearing: givenBearing, tilt: givenTilt, paddings, visibleRegion, fov, }: MapCameraPositionInterface): MapCameraPosition;
/**
 * Represents the camera position and orientation for the map view.
 */
interface MapCameraPosition {
    /** Kotlin-compatible camera target. */
    position: GeoPoint;
    /**
     * Zoom level (typically 0-22, where higher is more zoomed in).
     *
     * Reads 0 when the camera was built without one; {@link isZoomSpecified}
     * tells the two apart.
     */
    zoom: number;
    /**
     * Map rotation in degrees (0-360, where 0 is north).
     *
     * Increasing it turns the map **clockwise**: at 90 the map has rotated 90
     * degrees to the right, so west is at the top of the screen. This is the
     * opposite sign from the "camera heading" used by most native SDKs — see
     * `CameraBearing` for the conversion.
     */
    bearing: number;
    /** Kotlin-compatible tilt in degrees. */
    tilt: number;
    visibleRegion: VisibleRegion | null;
    /**
     * Edge padding: the target is placed at the centre of the area left after it.
     * A side left out when the camera was built reads 0 and is taken from the
     * current camera by {@link resolvedOnto} (see {@link MapPaddings}).
     */
    paddings: MapPaddings | null;
    /**
     * Vertical field of view of the map's camera, in degrees, as currently
     * rendered for this viewport.
     *
     * - `0`: tilt is drawn without perspective (the map plane is squashed, as the
     *   providers that emulate tilt with a CSS transform do).
     * - `null`: unknown, or the map cannot tilt.
     *
     * Read-only, like {@link visibleRegion}: the map fills it in when it reports
     * its camera, and it is ignored when moving the camera. Each provider reports
     * its own engine's value; there is no common default.
     */
    fov: number | null;
    /**
     * Whether `zoom` / `bearing` / `tilt` were given.
     *
     * Kept so an explicit 0 (zoom 0 is the whole world, bearing 0 is north up,
     * tilt 0 is straight down) is not mistaken for "not given".
     * `MapViewState.moveCameraTo` takes only the unset ones from the current
     * camera ({@link resolvedOnto}).
     */
    readonly isZoomSpecified: boolean;
    readonly isBearingSpecified: boolean;
    readonly isTiltSpecified: boolean;
    equals(other: MapCameraPosition | null, tolerance?: number): boolean;
    /** Keeps a property unset unless `partial` gives it. */
    copy(partial?: MapCameraPositionCopyParams): MapCameraPosition;
    /**
     * Returns this camera with the unset `zoom` / `bearing` / `tilt` and the
     * unset sides of `paddings` filled in from `current`. A property that was
     * given is used as is, 0 included.
     */
    resolvedOnto(current: MapCameraPosition): MapCameraPosition;
}
declare namespace MapCameraPosition {
    const Default: MapCameraPosition;
    function from(other: MapCameraPositionInterface | MapCameraPosition): MapCameraPosition;
}

interface Offset {
    x: number;
    y: number;
}
declare function createOffset(params: {
    x: number;
    y: number;
}): Offset;

interface AttributionRule {
    attribution: string;
    minZoom?: number;
    maxZoom?: number;
    bounds?: GeoRectBounds;
}
declare function resolveAttributionRules(rules: readonly AttributionRule[], camera: MapCameraPosition): string[];

/**
 * Base interface for map design types (style / map type).
 * Mirrors Android MapDesignTypeInterface<T> / iOS MapDesignTypeProtocol.
 *
 * T is String for MapLibre (style URL), String for Google Maps JS (map type id string).
 * Note: Android Google Maps uses Int for T; TypeScript uses string because
 * the Google Maps JS API identifies map types as strings ('roadmap', 'satellite', etc.).
 */
interface MapDesignTypeInterface<T> {
    readonly id: T;
    readonly attributionRules?: readonly AttributionRule[];
    getValue(): T;
}

/**
 * 地図面を描くときの投影法。
 *
 * android-sdk の `enum class MapProjection { Mercator, Globe }` /
 * ios-sdk の `enum MapProjection { case mercator, globe }` と同じ契約。
 * 値は Android の case 名に合わせてある。
 *
 * 対応プロバイダは web では mapbox / maplibre / maptiler の 3 つ。
 * HERE は JS SDK v3 が globe を持たないため mercator 固定（HereMapView2D.web.tsx の
 * コメント参照）。他は投影法が固定のため、このプロパティを受け取らない。
 */
declare enum MapProjection {
    Mercator = "Mercator",
    Globe = "Globe"
}

/**
 * カメラの可動範囲を制限する設定。
 *
 * - `bounds` : カメラ（ビューポート）がこの矩形の外へ出られないように制限する。null で無制限。
 * - `minZoom` / `maxZoom` : ズームの下限・上限。値は統一ズーム（Google Maps 準拠, 0..22 相当）で
 *   指定し、各プロバイダが自身のズーム体系へ変換して適用する。null で無制限。
 *
 * android-sdk の `CameraRestriction`（core/map/CameraRestriction.kt）に対応する。
 *
 * 適用方式はプロバイダによって2通りある（android-sdk と同じ振り分け）:
 * - ネイティブの範囲制限 API を持つもの（Mapbox / MapLibre / MapTiler / TomTom / Google /
 *   Leaflet / OpenLayers / Azure Maps）: `setCameraRestriction` をオーバーライドして直接適用する。
 * - 持たないもの（HERE / ArcGIS / MapKit / Cesium）: カメラ停止時に
 *   `BaseMapViewController.cameraRestrictionCorrection()` で中心座標・ズームを矩形内へ
 *   クランプして再適用する。
 */
interface CameraRestriction {
    bounds?: GeoRectBounds | null;
    minZoom?: number | null;
    maxZoom?: number | null;
}
/** 制限が実質的に無い（= 適用しても何も起きない）場合に true。 */
declare function isEmptyCameraRestriction(restriction: CameraRestriction | null | undefined): boolean;
/** android-sdk の `CameraRestriction.None` に対応する。 */
declare const NoCameraRestriction: CameraRestriction;
/**
 * `restrictBounds` / `minZoom` / `maxZoom` という個別 prop 形式を `CameraRestriction` に正規化する。
 *
 * react-for-* は歴史的に3つの独立した prop としてマップ生成時 config に渡していた。
 * 両方の形を受けられるようにして、既存利用側を壊さずに core へ集約するためのヘルパー。
 * 両方指定された場合は `cameraRestriction` を優先する。
 */
declare function resolveCameraRestriction(params: {
    cameraRestriction?: CameraRestriction | null;
    restrictBounds?: GeoRectBounds | null;
    minZoom?: number | null;
    maxZoom?: number | null;
}): CameraRestriction | null;

/** x / y of a projected point: the unit of {@link MapCoordinateSystem}. */
declare enum ProjectedUnit {
    Meters = "meters",
    Degrees = "degrees",
    /** Feet and the like, or a unit the engine defines itself. */
    Other = "other"
}
/**
 * The coordinate system the map engine lays the map out in. **Not screen
 * coordinates.**
 *
 * Tells which coordinate system the point returned by
 * `MapViewHolder.toProjectedPoint` is in.
 *
 * - `code` is an identifier such as `"EPSG:3857"`, or null for a projection the
 *   engine defines itself without an EPSG (or similar) number.
 * - `unit` is the unit of x / y.
 *
 * Engines that only have Mercator, and engines showing a globe, use
 * {@link MapCoordinateSystem.WebMercator} (EPSG:3857 meters).
 */
interface MapCoordinateSystem {
    readonly code: string | null;
    readonly unit: ProjectedUnit;
}
declare const MapCoordinateSystem: Readonly<{
    /** EPSG:3857. x / y are meters. */
    WebMercator: MapCoordinateSystem;
    /** EPSG:4326. x is longitude and y is latitude, in degrees. */
    WGS84: MapCoordinateSystem;
}>;

type ScreenOffsetResult = Offset | null | Promise<Offset | null>;
interface MapViewHolder<ActualMapView, ActualMap> {
    mapView: ActualMapView;
    map: ActualMap;
    toScreenOffset(position: GeoPointInterface): ScreenOffsetResult;
    fromScreenOffset(offset: Offset): Promise<GeoPoint | null>;
    fromScreenOffsetSync(offset: Offset): GeoPoint | null;
    /**
     * The coordinate system the map engine is using now. Values from
     * {@link toProjectedPoint} are in it.
     */
    readonly coordinateSystem: MapCoordinateSystem;
    /**
     * Geographic point -> projected point in {@link coordinateSystem}. **Not
     * screen coordinates.** Null when it cannot be converted (outside the
     * projection's domain, for instance).
     */
    toProjectedPoint(position: GeoPointInterface): Offset | null;
    /** Projected point in {@link coordinateSystem} -> geographic point. Null when it cannot be converted. */
    fromProjectedPoint(point: Offset): GeoPoint | null;
}
declare abstract class MapViewHolderBase<ActualMapView, ActualMap> implements MapViewHolder<ActualMapView, ActualMap> {
    abstract mapView: ActualMapView;
    abstract map: ActualMap;
    abstract toScreenOffset(position: GeoPointInterface): ScreenOffsetResult;
    /**
     * Default async wrapper over the synchronous path. Holders whose provider
     * only offers an asynchronous projection API override this.
     */
    fromScreenOffset(offset: Offset): Promise<GeoPoint | null>;
    fromScreenOffsetSync(_offset: Offset): GeoPoint | null;
    /**
     * Defaults to EPSG:3857 meters, which fits engines that only have Mercator
     * and engines showing a globe. Only engines with a coordinate system per
     * map (ArcGIS and the like) override these three.
     */
    get coordinateSystem(): MapCoordinateSystem;
    toProjectedPoint(position: GeoPointInterface): Offset | null;
    fromProjectedPoint(point: Offset): GeoPoint | null;
}

/**
 * Which map gestures the user is allowed to perform.
 *
 * Mirrors `MapUISettings` on Android and iOS. Every flag defaults to `true`, so
 * the default value leaves the provider's own behaviour untouched.
 *
 * Not every provider can honour every flag. Some map engines bundle two gestures
 * into one handler, and Leaflet, OpenLayers and the HERE 2D web view fake bearing
 * and tilt with a CSS transform — there is no rotate or tilt *gesture* there to
 * switch off. Setting an unsupported flag to `false` is ignored and logs a
 * one-time warning; see {@link MapUISettingsDiagnostics}.
 */
interface MapUISettings {
    /** Pan / drag the map. */
    scrollGesture: boolean;
    /** Wheel, pinch and double-click zoom. */
    zoomGesture: boolean;
    /** Rotate the map (change bearing). */
    rotateGesture: boolean;
    /** Tilt the map (change pitch). */
    tiltGesture: boolean;
}
/**
 * `MapUISettings.Default` / `MapUISettings.None` を提供する名前空間。
 *
 * android-sdk / ios-sdk の companion object（`MapUISettings.Default` / `.None`）に対応する。
 * TypeScript には companion object が無いので、interface と同名の const を宣言マージして
 * 型位置と値位置の両方で `MapUISettings` を使えるようにしている
 * （`DefaultMarkerIcon.ts` が Kotlin の typealias に対して使っているのと同じ手法）。
 */
declare const MapUISettings: {
    /** All gestures enabled — the default. */
    readonly Default: Readonly<MapUISettings>;
    /** Every gesture disabled; the map becomes non-interactive. */
    readonly None: Readonly<MapUISettings>;
};
/** Fills in any omitted flag with the default (`true`). */
declare function resolveMapUISettings(settings?: Partial<MapUISettings> | null): MapUISettings;
/** The gestures {@link MapUISettings} can turn on and off. */
type MapGesture = 'scroll' | 'zoom' | 'rotate' | 'tilt';
/**
 * Reports gesture flags a provider cannot honour.
 *
 * Providers call {@link warnIfRequested} when a flag is set to `false` that their
 * map engine has no way to disable. Warnings are logged once per provider+gesture
 * so a component that re-renders on every camera move does not flood the console.
 */
declare const MapUISettingsDiagnostics: {
    /**
     * Logs once if `requested` is `false` — i.e. the app asked to disable a
     * gesture this provider cannot disable. A `true` value needs no warning,
     * because leaving a gesture enabled is always achievable.
     *
     * 実体は {@link MapDiagnostics} に一般化済み。ジェスチャは「無効化を要求されたのに
     * できない」という向きなので、`requested = !requested` として渡している。
     */
    warnIfRequested(requested: boolean, gesture: MapGesture, provider: string, reason: string): void;
    /** Test hook — forget which warnings have already been logged. */
    resetWarnings(): void;
};

/**
 * オーバーレイの種別。
 *
 * {@link BaseMapViewController} が Capable ファサード（`compositionXxx` / `updateXxx` /
 * `hasXxx`）の既定実装で、登録済みの {@link OverlayController} を振り分けるのに使う。
 *
 * TypeScript のジェネリクスは実行時に消えるので状態の型では判別できない。
 * かといってコンストラクタを持たせると、状態型がプロバイダ固有になったときに破綻する。
 * 種別という別の軸で持つ。
 *
 * **描画順（{@link OVERLAY_STACK_ORDER}）とは別軸**であることに注意。重なりは groundImage が polygon の下だが、
 * クリックの探索は groundImage が先。
 *
 * android-sdk / ios-sdk にも同名・同じ並びで置く。
 */
type OverlayKind = 'marker' | 'circle' | 'groundImage' | 'polyline' | 'polygon' | 'rasterLayer';
/** 列挙するための一覧。android の `entries` / iOS の `allCases` に対応する。 */
declare const OVERLAY_KINDS: readonly OverlayKind[];

/** {@link OverlayHit} を作る。 */
declare function createOverlayHit(kind: OverlayKind, clicked: GeoPointInterface, deliver: () => void): OverlayHit;
/**
 * マーカーを除いた正準順。
 *
 * マーカーがここに無いのは「順序の外」という意味ではなく、
 * **判定手段が違う**（地理座標ではなく画面座標での矩形判定）ため。
 * 実際の全体順序は marker → circle → groundImage → polyline → polygon → map。
 */
declare const CANONICAL_ORDER: readonly OverlayKind[];

/**
 * `BaseMapViewController` のオーバーレイレジストリが必要とする最小の構造。
 *
 * `OverlayController` は状態/エンティティ/イベントの3型でパラメータ化されているため、
 * 異なるオーバーレイ種別を1つの配列に入れられない。android-sdk の
 * `OverlayControllerInterface<*, *>` によるスター射影に相当するものとして、
 * レジストリが実際に呼ぶメンバだけを非ジェネリックに切り出す。
 */
interface OverlayControllerLike {
    onCameraChanged?(mapCameraPosition: MapCameraPosition): Promise<void> | void;
    destroy?(): void;
    /**
     * 載せているものを全部外す。`BaseMapViewController.clearOverlayControllers` が呼ぶ
     * （プロバイダ自身のもの以外は、スロットに参加しているものだけ）。
     */
    clear?(): Promise<void> | void;
    readonly kind?: OverlayKind;
    hasId?(id: string): boolean;
    compositionAny?(data: unknown[]): Promise<void>;
    updateAny?(state: unknown): Promise<void>;
    setClickListenerAny?(listener: unknown): void;
    resolveTap?(position: GeoPointInterface): OverlayHit | null;
}
interface OverlayController<StateType, EntityType, EventType> {
    readonly zIndex: number;
    clickListener: ((event: EventType) => void) | null;
    add(data: StateType[]): Promise<void>;
    update(state: StateType): Promise<void>;
    clear(): Promise<void>;
    find(position: GeoPoint): EntityType | null;
    onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void> | void;
    /**
     * Cleanup resources when the controller is no longer needed.
     * IMPORTANT: Call this when switching map providers or disposing the map.
     */
    destroy(): void;
}
/** 登録済みコントローラが {@link SlottedOverlayController} を満たすか。 */
declare function isSlottedOverlayController(controller: OverlayControllerLike): controller is OverlayControllerLike & SlottedOverlayController;

declare enum TileScheme {
    XYZ = "XYZ",
    TMS = "TMS"
}
type RasterAttributionRule = AttributionRule;
type RasterLayerSource = {
    type: "UrlTemplate";
    template: string;
    tileSize?: number;
    minZoom?: number | null;
    maxZoom?: number | null;
    attributionRules?: AttributionRule[];
    scheme?: TileScheme;
} | {
    type: "TileJson";
    url: string;
} | {
    type: "ArcGisService";
    serviceUrl: string;
};
declare const RasterLayerSource: {
    DEFAULT_TILE_SIZE: number;
    UrlTemplate(params: {
        template: string;
        tileSize?: number;
        minZoom?: number | null;
        maxZoom?: number | null;
        attributionRules?: AttributionRule[];
        scheme?: TileScheme;
    }): RasterLayerSource;
    TileJson(url: string): RasterLayerSource;
    ArcGisService(serviceUrl: string): RasterLayerSource;
};
declare function resolveRasterAttributions(sources: RasterLayerSource[], camera: MapCameraPosition): string[];

/**
 * 明示指定が無いときの `userAgent`。
 *
 * 「利用者が指定した値かどうか」を判定するために公開している。空ではないので、
 * 既定のままの状態まで「指定あり」として扱うと、ラスタレイヤを 1 枚置いただけで
 * 非対応の警告が出てしまう。android-sdk の `RasterLayerState.DEFAULT_USER_AGENT` /
 * ios-sdk の `RasterLayerState.defaultUserAgent` と同じ値・同じ用途。
 */
declare const DEFAULT_RASTER_LAYER_USER_AGENT = "MapConductor/RasterLayerAgent(https://mapconductor.com)";
interface RasterLayerFingerPrint {
    id: number;
    source: number;
    opacity: number;
    visible: number;
    zIndex: number;
    userAgent: number;
    debug: number;
    /** `extraHeaders` のハッシュ。中身が extraHeaders しか無いので名前を実態に合わせている。 */
    extraHeaders: number;
}
interface RasterLayerEvent {
    state: RasterLayerState;
}
type OnRasterLayerEventHandler = (event: RasterLayerEvent) => void;
/** Receives the state whose layer was just added to the map. See `RasterLayerState.onAdded`. */
type OnRasterLayerAddedHandler = (state: RasterLayerState) => void;
interface RasterLayerState {
    readonly id: string;
    source: RasterLayerSource;
    opacity: number;
    visible: boolean;
    zIndex: number;
    userAgent: string;
    debug: boolean;
    extraHeaders: Record<string, string> | null;
    /**
     * Called once each time this layer goes from not being on the map to being on it,
     * after the map SDK's layer for it has been created (its tiles may still be loading).
     * Not called for an in-place change; called again if it is removed and added again.
     * Clearing or destroying the map calls nothing. Runs after the add has finished.
     *
     * Not part of the id, fingerprint, equality or hash: replacing it redraws nothing.
     */
    onAdded: OnRasterLayerAddedHandler | null;
    fingerPrint(): RasterLayerFingerPrint;
    copy(opts?: RasterLayerStateCopyParams): RasterLayerState;
    equals(other: unknown): boolean;
    hashCode(): number;
    asObservable(): {
        subscribe: (fn: (fp: RasterLayerFingerPrint) => void) => () => void;
    };
}
interface RasterLayerStateCopyParams {
    source?: RasterLayerSource;
    opacity?: number;
    visible?: boolean;
    zIndex?: number;
    userAgent?: string;
    debug?: boolean;
    extraHeaders?: Record<string, string> | null;
    id?: string | null;
    onAdded?: OnRasterLayerAddedHandler | null;
}
declare function createRasterLayerState(params: {
    source: RasterLayerSource;
    opacity?: number;
    visible?: boolean;
    zIndex?: number;
    userAgent?: string;
    debug?: boolean;
    extraHeaders?: Record<string, string> | null;
    id?: string | null;
    onAdded?: OnRasterLayerAddedHandler | null;
}): RasterLayerState;

interface TileRequest {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    /**
     * Device pixels per CSS pixel to draw the tile at (the `@2x` in its URL).
     * Absent means 1. A provider that does not draw at other ratios may ignore
     * it: the map still lays the tile out at its CSS size, just less sharply.
     */
    readonly pixelRatio?: number;
}

interface TileProvider {
    /**
     * Draws a tile, or returns null when there is nothing to draw there.
     *
     * @param signal aborted when the map stops waiting for this tile -- it
     *   zoomed or panned past it. A tile nobody will look at is not free to
     *   draw: it holds a place in the same queue as the tiles still on screen,
     *   so a provider that waits on the network or a worker should give up when
     *   this fires. What it returns after that is not used. Providers that draw
     *   fast enough can ignore it.
     *
     *   android-sdk-core's and ios-sdk-core's `renderTile(request, isCancelled)`.
     */
    renderTile(request: TileRequest, signal?: AbortSignal): Uint8Array | null | Promise<Uint8Array | null>;
}

/**
 * What a tile request resolved to.
 *
 * The distinction that matters is **empty** versus **failed**, because a map
 * library remembers them differently. A spot with nothing on it is a real
 * answer — a transparent picture, cacheable, replaced when the data version
 * moves the tile URL. A render that could not be completed right now is not:
 * answering it with a transparent picture paints a hole and caches it, and the
 * library never asks again, so the neighbouring tiles' overhang is cut off at
 * its edge.
 *
 * ios-sdk's `LocalTileServer.TileOutcome` and android-sdk-core's
 * `LocalTileServer.TileOutcome` are the same four cases.
 */
type TileOutcome = {
    readonly kind: 'tile';
    readonly bytes: Uint8Array;
}
/** Nothing to draw here. Answer with a transparent tile. */
 | {
    readonly kind: 'empty';
}
/** The provider could not draw it now. The caller should retry, not cache. */
 | {
    readonly kind: 'failed';
}
/** Nothing of that name: an unknown route, or a path that is not a tile. */
 | {
    readonly kind: 'notFound';
};
/**
 * A 1x1 transparent PNG, which scales to whatever the map draws it into.
 *
 * Shared so the several places that answer "empty" all answer with the same
 * bytes; the copies that used to live in each provider said the same thing in
 * seven different arrays.
 */
declare const TRANSPARENT_TILE_PNG: Uint8Array;
/**
 * Thrown by the helpers that hand tiles straight to a map library, where the
 * only way to say "this one failed, ask again" is to reject.
 */
declare class TileRenderFailedError extends Error {
    constructor(routeId: string, request: {
        x: number;
        y: number;
        z: number;
    });
}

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
interface SWPolygon {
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
interface SWPolyline {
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
interface SWCircle {
    readonly latitude: number;
    readonly longitude: number;
    readonly radiusMeters: number;
    readonly geodesic: boolean;
    readonly fill: string;
    readonly stroke: string;
    readonly strokeWidth: number;
}
/** How the local tile server treats the tiles it is asked for. */
interface LocalTileServerOptions {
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
interface TileRouteOptions {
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
declare class LocalTileServer {
    readonly baseUrl: string;
    private readonly providers;
    private readonly routeOptions;
    private timeoutMs;
    private showFailedTiles;
    private static instance;
    private static swRegistered;
    private workerRenderer;
    private readonly pendingRequests;
    private nextRequestId;
    private constructor();
    static startServer(): LocalTileServer;
    /**
     * Attach a Web Worker that handles tile rendering via `createTileWorkerHandler()`.
     * When attached, `handleFetch()` delegates `renderTile()` to the worker thread
     * instead of running it on the main thread.
     */
    attachRenderer(worker: Worker): void;
    /** Detach the renderer worker and fall back to main-thread rendering. */
    detachRenderer(): void;
    /**
     * Changes how tiles are treated, from the next tile asked for. Settings
     * left out are kept.
     *
     * @throws RangeError when `timeoutMs` is not a positive number or Infinity
     */
    configure(options: LocalTileServerOptions): void;
    /**
     * Serves `provider`'s tiles at `routeId`.
     *
     * @throws RangeError when `options.timeoutMs` is not a positive number or Infinity
     */
    register(routeId: string, provider: TileProvider, options?: TileRouteOptions): void;
    /** How long the service worker waits for one of `routeId`'s tiles. */
    private timeoutFor;
    /**
     * What the service worker is told with every message: a worker the
     * browser stopped and started again has forgotten it.
     */
    private swConfig;
    unregister(routeId: string): void;
    /**
     * Send provider data to the SW and await acknowledgment before returning.
     * This guarantees the SW can render tiles with OffscreenCanvas before the
     * caller adds the raster source (which triggers tile requests immediately).
     *
     * Falls back (resolves) after 500 ms if the SW does not respond — in that
     * case the postMessage fallback path in the SW will handle tile requests
     * using the provider already stored in `this.providers`.
     */
    sendSWRegisterAndWait(routeId: string, data: {
        items: {
            lat: number;
            lng: number;
            iconIndex: number;
            labelIndex?: number;
        }[];
        icons: {
            bitmap: ImageBitmap;
            anchor: {
                x: number;
                y: number;
            };
            size: {
                width: number;
                height: number;
            };
        }[];
        labels?: {
            bitmap: ImageBitmap;
            centerOffset: {
                x: number;
                y: number;
            };
            size: {
                width: number;
                height: number;
            };
        }[];
        zoomScales: number[];
        extraIconScale: number;
        declutterPx?: number;
    }): Promise<void>;
    /**
     * Hand the service worker the polygons it draws for `routeId`
     * (see `PolygonTileSet`). Resolves once it has them, so the raster source
     * can be added straight after; false when there is no controlling service
     * worker, in which case nothing will draw these tiles.
     */
    sendSWPolygonsAndWait(routeId: string, polygons: readonly SWPolygon[]): Promise<boolean>;
    /** Replace some of a route's polygons in place; `index` is their position in the registered list. */
    sendSWPolygonUpdates(routeId: string, updates: readonly {
        index: number;
        polygon: SWPolygon;
    }[]): Promise<boolean>;
    /**
     * Hand the service worker the polylines it draws for `routeId`
     * (see `PolylineTileSet`). Resolves once it has them; false when there is
     * no controlling service worker.
     */
    sendSWPolylinesAndWait(routeId: string, polylines: readonly SWPolyline[]): Promise<boolean>;
    /** Replace some of a route's polylines in place; `index` is their position in the registered list. */
    sendSWPolylineUpdates(routeId: string, updates: readonly {
        index: number;
        polyline: SWPolyline;
    }[]): Promise<boolean>;
    /**
     * Hand the service worker the circles it draws for `routeId`
     * (see `CircleTileSet`). Resolves once it has them; false when there is
     * no controlling service worker.
     */
    sendSWCirclesAndWait(routeId: string, circles: readonly SWCircle[]): Promise<boolean>;
    /** Replace some of a route's circles in place; `index` is their position in the registered list. */
    sendSWCircleUpdates(routeId: string, updates: readonly {
        index: number;
        circle: SWCircle;
    }[]): Promise<boolean>;
    private postToSWAndWait;
    private postToSW;
    /**
     * @param pixelRatio Device pixels per CSS pixel to draw tiles at — usually
     *   `tilePixelRatio()`. Omit (or 1) for the 1x URLs this always produced.
     */
    urlTemplate({ routeId, tileSize, cacheKey, pixelRatio, }: {
        routeId: string;
        tileSize: number;
        cacheKey?: string;
        pixelRatio?: number;
    }): string;
    /**
     * The bytes of one tile, or null when there are none.
     *
     * Null is two different things — nothing to draw, and a render that
     * failed — and callers that can tell a map library "ask again" should use
     * {@link handleFetchOutcome} or {@link fetchTileOrThrow} instead.
     */
    handleFetch(routeId: string, request: TileRequest): Promise<Uint8Array | null>;
    /**
     * One tile, said precisely: drawn, empty, failed, or no such route.
     *
     * A provider says "empty" by returning null and "failed" by throwing. The
     * two must not be answered the same way: a transparent tile is cacheable
     * and correct for an empty spot, and a lie for a failure — it paints a
     * hole the library keeps, with the neighbouring tiles' overhang cut off at
     * its edge.
     */
    handleFetchOutcome(routeId: string, request: TileRequest, signal?: AbortSignal): Promise<TileOutcome>;
    /**
     * Tile bytes for a map library that has no way to express "empty": an
     * empty spot comes back as a transparent tile, and a failure throws, which
     * every library reads as a load it may retry.
     */
    fetchTileOrThrow(routeId: string, request: TileRequest): Promise<Uint8Array>;
    handleFetchDataUrl(routeId: string, request: TileRequest): string | null;
    private dispatchToWorker;
    /**
     * Register a Service Worker that intercepts `/__tiles/` requests and routes them
     * to `handleFetch()` on the main thread.
     *
     * Call once at app startup, before the map is rendered. The page URL template
     * returned by `urlTemplate()` will then be resolvable by the browser.
     *
     * @param swPath Path to the tile service worker script (default: `/tile-sw.js`)
     */
    startServiceWorker(swPath?: string): void;
    hasProvider(routeId: string): boolean;
    /**
     * Returns true when Service Workers are available in the current context.
     * SW requires a secure origin (HTTPS or localhost). On plain HTTP non-localhost
     * origins (e.g. a local IP like 192.168.x.x), SW is unavailable and tile
     * rendering must use a provider-specific fallback to avoid unresolvable tile URLs.
     */
    static isServiceWorkerSupported(): boolean;
    /**
     * Resolves when the Service Worker is controlling the current page.
     * Returns immediately if the SW already controls the page.
     * Use this to avoid requesting tiles before the SW intercept is active.
     */
    waitForController(): Promise<void>;
}

/**
 * プロバイダが対応できる機能の識別子。
 *
 * 型付きの {@link MapServiceKey} が「どう実装するか」を運ぶのに対し、こちらは
 * 「対応しているか」だけを表す安定した ID。アプリ開発者に型キーを触らせずに
 * 対応状況を問い合わせられるようにするために分けてある。
 *
 * 値を持つ capability（例: 穴を何個描けるか）は型付きキーで別途登録すること。
 * ここは真偽ではなく {@link MapCapabilityStatus} の 4 段階で表現する。
 *
 * android-sdk / ios-sdk にも同名・同じ文字列で置く。この文字列は永続化やログに
 * 出るため、変えないこと。
 */
type MapCapability = 'marker' | 'polyline' | 'polygon' | 'circle' | 'groundImage' | 'rasterLayer'
/** 穴付きポリゴンを描けるか。何個描けるかは別途 {@link MapServiceKey} で値を登録する。 */
 | 'polygonHoles'
/**
 * オーバーレイをタップに対して透過させられるか。
 *
 * MapConductor は原則としてクリックを地図クリックで受け、コアがヒットテストして
 * 配送する。そのためにはネイティブのオーバーレイがタップを消費しないよう
 * 「透過」に設定できる必要がある。できない SDK ではネイティブのクリック
 * リスナーを使わざるを得ない。
 *
 * この capability が `unsupported` のプロバイダは、ネイティブのクリック
 * リスナー経由でイベントを受ける。判定自体はコアが行うので、アプリから見た
 * 挙動は揃う。
 */
 | 'clickPassthrough' | 'markerDrag' | 'cameraTilt' | 'cameraRotate' | 'cameraRestriction'
/**
 * 緯度経度と画面座標を **同期的に** 相互変換できるか。
 *
 * InfoBubble・マーカーアニメーション・タイル方式マーカーのヒットテストが
 * これを要求する。
 */
 | 'screenProjectionSync' | 'gestureScroll' | 'gestureZoom' | 'gestureRotate' | 'gestureTilt';
/** 列挙するための一覧。android/iOS の `entries` / `allCases` に対応する。 */
declare const MAP_CAPABILITIES: readonly MapCapability[];
declare function mapCapabilityFromId(id: string): MapCapability | null;
/** {@link MapGesture} に対応する {@link MapCapability}。 */
declare function capabilityOfGesture(gesture: MapGesture): MapCapability;
/**
 * ある {@link MapCapability} にプロバイダがどこまで応えられるか。
 *
 * 「未宣言（`unknown`）」と「恒久的に非対応（`unsupported`）」を区別できることが重要。
 * 区別が無いと、地図の初期化が終わっていないだけの状態と、その SDK では原理的に
 * できないことが同じに見えてしまう。
 */
type MapCapabilityStatus = 
/** 期待どおりに動く。 */
{
    readonly kind: 'supported';
    readonly reason?: undefined;
}
/** 動くが結果が別物になる。例: HERE の穴付きポリゴンは塗りが和集合になる。 */
 | {
    readonly kind: 'degraded';
    readonly reason: string;
}
/** 動くが数値が近似。例: 円を多角形で近似する、ズーム換算に較正誤差がある。 */
 | {
    readonly kind: 'approximated';
    readonly reason: string;
}
/** この SDK では実現できない。 */
 | {
    readonly kind: 'unsupported';
    readonly reason: string;
}
/**
 * まだ宣言されていない。初期化途中か、プロバイダが宣言を書いていないかのどちらか。
 *
 * **`unsupported` と同じに扱わないこと。** 非対応と断定してよいのは
 * `unsupported` のときだけ。
 */
 | {
    readonly kind: 'unknown';
    readonly reason?: undefined;
};
declare const MapCapabilityStatus: {
    readonly supported: MapCapabilityStatus;
    readonly unknown: MapCapabilityStatus;
    readonly degraded: (reason: string) => MapCapabilityStatus;
    readonly approximated: (reason: string) => MapCapabilityStatus;
    readonly unsupported: (reason: string) => MapCapabilityStatus;
};
/** 完全に期待どおりか（`supported` のみ true）。 */
declare function isFullySupported(status: MapCapabilityStatus): boolean;
/** 何らかの形で機能するか（`degraded` / `approximated` を含む）。 */
declare function isUsable(status: MapCapabilityStatus): boolean;
/** 宣言されていて、かつ使えないと分かっているか。 */
declare function isKnownUnsupported(status: MapCapabilityStatus): boolean;

/**
 * Typed key for registering and retrieving map-scoped services (plugins).
 * Mirrors `MapServiceKey` from `MapServiceRegistry.kt`.
 *
 * `capability` を指定すると、そのキーを {@link MutableMapServiceRegistry.put} した時点で
 * 対応状況が自動的に `supported` になる。プロバイダが「登録する」と
 * 「対応していると宣言する」を二重に書かなくて済むようにするため。
 */
interface MapServiceKey<T> {
    readonly __brand: T;
    readonly capability?: MapCapability;
}
declare function createMapServiceKey<T>(capability?: MapCapability): MapServiceKey<T>;
interface MapServiceRegistry {
    get<T>(key: MapServiceKey<T>): T | null;
    /**
     * キーが登録済みか。{@link get} の null 判定と同じだが、「値が欲しい」のではなく
     * 「対応しているかを知りたい」という意図をコード上で表せる。
     */
    has<T>(key: MapServiceKey<T>): boolean;
    /**
     * `capability` への対応状況。宣言が無ければ `unknown`。
     *
     * **`unknown` を非対応と解釈しないこと。** 初期化途中のマップも unknown を返す。
     */
    capabilityStatus(capability: MapCapability): MapCapabilityStatus;
}
/**
 * 登録の取り消し券。
 *
 * プロバイダも拡張モジュールも、自分が登録したものだけを {@link dispose} で外せる。
 * キー名をどこかにハードコードした撤収処理を不要にするためのもの。新しい capability を
 * 増やしても撤収コードを直す必要がない。
 */
interface MapServiceRegistration {
    dispose(): void;
}
/** 複数の {@link MapServiceRegistration} をまとめて破棄するための入れ物。 */
declare class MapServiceRegistrations {
    private readonly registrations;
    add(registration: MapServiceRegistration): MapServiceRegistration;
    /** 登録した順に関係なくすべて取り消す。二重呼び出しは安全。 */
    disposeAll(): void;
}
declare class MutableMapServiceRegistry implements MapServiceRegistry {
    private readonly services;
    private readonly capabilities;
    put<T>(key: MapServiceKey<T>, value: T): void;
    /**
     * サービスを登録し、取り消し券を返す。
     *
     * `key` が {@link MapServiceKey.capability} を持つ場合、その capability を
     * `supported` として宣言する。取り消すと宣言も戻る。
     */
    register<T>(key: MapServiceKey<T>, value: T): MapServiceRegistration;
    get<T>(key: MapServiceKey<T>): T | null;
    has<T>(key: MapServiceKey<T>): boolean;
    /**
     * 登録済みのサービスを1件だけ取り消す。未登録のキーを渡しても何も起きない。
     *
     * {@link clear} がレジストリ全体を空にするのに対し、こちらは他の capability を
     * 残したまま1つだけ取り下げたいプラグイン向け。android-sdk の
     * `MutableMapServiceRegistry.remove` / ios-sdk の `remove(_:)` と同じ意味論。
     */
    remove<T>(key: MapServiceKey<T>): void;
    clear(): void;
    /**
     * 対応状況を明示的に宣言する。
     *
     * 「まだ登録されていない」と「この SDK では原理的にできない」を区別するために使う。
     */
    declare(capability: MapCapability, status: MapCapabilityStatus): MapServiceRegistration;
    /** {@link declare} の短縮形。 */
    declareUnsupported(capability: MapCapability, reason: string): MapServiceRegistration;
    /** 宣言済みの capability を列挙する（診断・適合テスト用）。 */
    declaredCapabilities(): ReadonlyMap<MapCapability, MapCapabilityStatus>;
    capabilityStatus(capability: MapCapability): MapCapabilityStatus;
}
declare const EmptyMapServiceRegistry: MapServiceRegistry;

/**
 * How a map looks, as a property of the map rather than a layer inside it.
 *
 * A vector style *is* the basemap, so passing one to `<XxxView style={...}>`
 * says what it is rather than mounting something over it. What happens
 * underneath depends on the backend and the app does not have to know:
 * MapLibre, Mapbox and MapTiler are told the style and draw it themselves;
 * Google Maps, Leaflet, Cesium, OpenLayers and the rest are handed raster
 * tiles rendered from the same style in a worker. Either way the same
 * adjustments produce the same map.
 *
 * An interface rather than a class, for two reasons. Core must not depend on
 * the style compiler or the rasteriser — both are optional, and one of them
 * is a wasm binary — so what core holds is the seam and the modules bring
 * the implementation. And a provider's own styling, which is nothing like a
 * MapLibre style, can be added later as another implementation without this
 * changing.
 *
 * The concrete implementations live in the vector style module; an app does
 * not implement this.
 *
 * android-sdk-core and ios-sdk-core carry the same seam.
 */
interface MapViewStyle {
    /**
     * What identifies this style's content.
     *
     * The map re-installs a style whose key changed and leaves alone one
     * whose key did not. Two objects describing the same thing must have the
     * same key: a style built inline in JSX is a new object on every
     * render — which is exactly what a colour picker produces — and keying
     * off identity would reinstall the whole style on every unrelated state
     * change.
     */
    readonly key: string;
    /**
     * Puts the style on the map. Called once the map has a style loaded, and
     * again if it loads another one.
     *
     * @returns the ticket that takes it off again. Disposing must leave the
     *   map as it was found: a style that cannot be fully undone has no
     *   business being installed, because the app will switch away from it.
     */
    install(host: MapStyleHost): MapStyleInstallation;
}
/**
 * A ticket to undo, and a chance to take a change without tearing down.
 *
 * Returned by anything that sets something up on a map.
 */
interface MapStyleInstallation {
    dispose(): void;
    /**
     * Takes `next` in place, when it is near enough to what is installed,
     * and answers whether it did.
     *
     * Without this the whole point is lost. A style whose key changed is
     * installed again, and installing a style means handing the map a
     * document — which is the reload this design exists to avoid. Moving a
     * colour slider changes the adjustments and nothing else, so the
     * installed style answers true, applies the difference, and the map
     * never reloads anything.
     *
     * Left out, or false, and the caller disposes and installs `next` from
     * scratch. False is always correct, only slower.
     */
    update?(next: MapViewStyle): boolean;
}
/**
 * What a map offers to the style installed on it.
 *
 * The provider implements this; a {@link MapViewStyle} uses it and never
 * touches a provider type. That is what keeps one style implementation
 * working on every backend.
 */
interface MapStyleHost {
    /**
     * Where to look for what this map can do: `VectorStyleSupportKey` to
     * hand over a style document, `VectorStyleMutationSupportKey` to change
     * a loaded one in place, `RasterTilePreferenceKey` for the tile size it
     * would rather have.
     */
    readonly serviceRegistry: MapServiceRegistry;
    /** For serving a style document, or tiles rendered from one, to the map. */
    readonly tileServer: LocalTileServer;
    /**
     * The vector style the map is drawing now, when it is drawing one.
     *
     * Undefined on every backend that has no such thing, which is most of
     * them. It is how a rule set that adjusts "whatever is showing" finds
     * something to adjust: the style has to be read before a rule can be
     * matched against its layers, and only the map knows where it came from.
     */
    readonly vectorStyleUrl?: string;
    /**
     * Runs `block` whenever the map finishes loading a style, including the
     * one it has now if it already has one.
     *
     * Everything a style installs on a live renderer is lost when that
     * renderer loads a document again, for any reason. This is how it gets
     * put back.
     */
    onStyleLoaded(block: () => void): MapStyleInstallation;
    /**
     * Adds or updates a raster layer the app did not declare.
     *
     * The raster path needs somewhere to put its tiles, and that cannot be
     * the children of the view: the style is a prop, so it is installed from
     * outside the tree. Marker tiling already mounts its layer the same way.
     */
    upsertRaster(state: RasterLayerState): void;
    removeRaster(id: string): void;
    /**
     * Says what the app should know: a rule that matched nothing, an
     * adjustment this backend cannot make, a style that could not be read.
     *
     * Routed to whatever the host gave the style, so a module can report
     * without knowing how the app logs.
     */
    report(diagnostics: readonly string[]): void;
}
/**
 * ラスターレイヤを children の外から載せられるコントローラ。
 *
 * {@link RasterLayerController} が既に両方持っている。これは「どのプロバイダの
 * コントローラか」を知らずにそこへ届くための名前。
 */
interface RasterLayerMounting {
    upsert(state: RasterLayerState): Promise<void>;
    removeById(id: string): Promise<void>;
}
/**
 * A style that can be carried to a native map SDK instead of installed here.
 *
 * React Native is the one host where {@link MapViewStyle.install} cannot do
 * the work. The compiler is a wasm binary and Hermes has no wasm, so the
 * style cannot be compiled in JavaScript on a device — and the map is not a
 * JavaScript object anyway: it is the Android or iOS SDK, which already has
 * the whole of this working natively.
 *
 * So on React Native the style is not installed; it is **described**, sent
 * across the bridge as two strings, and rebuilt on the other side by the
 * platform's own vector style module. The map a user sees is produced by
 * exactly the code an Android or iOS app would run, which is why there is
 * nothing here about how it is drawn.
 *
 * Core declares the shape; `@mapconductor/react-vectorstyle` fills it in.
 */
interface NativeStyleDescriptor {
    /** The style document itself, when the app had it. */
    readonly documentJson?: string;
    /** Where to fetch the document, when the app named a URL. */
    readonly documentUrl?: string;
    /** Headers for that fetch — an API key, usually. */
    readonly documentHeaders?: Readonly<Record<string, string>>;
    /**
     * Neither of the above: adjust whatever the map is already drawing.
     * The native side reads the design's own style URL.
     */
    readonly fromCurrentDesign?: boolean;
    /** The rules document, in the form every platform's compiler reads. */
    readonly rulesJson: string;
}
/**
 * A {@link MapViewStyle} that knows how to describe itself to a native SDK.
 *
 * Checked structurally rather than by class, so core stays free of the
 * module that implements it.
 */
interface NativeDescribableStyle extends MapViewStyle {
    toNativeDescriptor(): NativeStyleDescriptor;
}
/** Whether `style` can be sent to a native SDK rather than installed here. */
declare function isNativeDescribableStyle(style: MapViewStyle | null | undefined): style is NativeDescribableStyle;

/**
 * Configuration options for initializing a map
 */
interface MapConfig {
    /** Container element for the map */
    container: HTMLElement | string;
    /** API key or access token for the map provider */
    apiKey?: string;
    /**
     * Additional provider-specific options. Deliberately typed as `Record<string,
     * any>`: provider configs extend MapConfig and NARROW this to their own
     * option interface (e.g. LeafletConfig -> Leaflet's `MapOptions`), which is
     * only assignable when the base is permissive. `Record<string, unknown>` would
     * break that subtyping (TS2430), so `any` is intentional here.
     */
    options?: Record<string, any>;
    initCameraPosition: MapCameraPosition;
}
/**
 * Abstract base class for map providers
 */
declare abstract class MapProvider {
    protected controller: MapViewControllerInterface | null;
    /**
     * Initialize the map provider
     */
    abstract initialize(config: MapConfig): Promise<MapViewControllerInterface>;
    /**
     * Get the current controller instance
     */
    getController(): MapViewControllerInterface | null;
    /**
     * Check if the provider is initialized
     */
    isInitialized(): boolean;
    /**
     * Clean up resources
     */
    abstract destroy(): void;
}
/**
 * Map provider types
 */
declare enum MapProviderType {
    GOOGLE_MAPS = "google-maps",
    MAPLIBRE = "maplibre",
    MAPBOX = "mapbox",
    HERE = "here",
    ARCGIS = "arcgis"
}

type OnMapLoadedHandler<TState> = (state: TState) => void;
type OnMapEventHandler = (point: GeoPoint) => void;
type OnCameraMoveHandler = (camera: MapCameraPosition) => void;
/**
 * Common props that every map-view component must accept.
 * Extend this interface in SDK-specific packages to add platform-specific props
 * (e.g. apiKey for Google Maps, style URL for MapLibre).
 */
interface MapViewBaseProps<TState extends MapViewStateInterface<MapDesignTypeInterface<unknown>>> {
    state: TState;
    onMapLoaded?: OnMapLoadedHandler<TState>;
    onMapClick?: OnMapEventHandler;
    onMapLongClick?: OnMapEventHandler;
    onCameraMoveStart?: OnCameraMoveHandler;
    onCameraMove?: OnCameraMoveHandler;
    onCameraMoveEnd?: OnCameraMoveHandler;
    className?: string;
    /**
     * カメラの可動範囲（パン範囲・ズーム上下限）を制限する。
     *
     * android-sdk の各 *MapView コンポーザブルが受け取る `cameraRestriction` 引数に対応する。
     * 個別の `restrictBounds` / `minZoom` / `maxZoom` prop も引き続き受け付けるが、
     * そちらはマップ生成時にしか反映されない。実行時に変更したい場合はこちらを使う。
     */
    cameraRestriction?: CameraRestriction | null;
    /**
     * 地図の見た目。デザイン名を選ぶ代わりにアプリが直接述べるときに渡す。
     *
     * ベクタースタイルは**ベースマップそのもの**なので、重ねるのではなく
     * 「これが地図だ」と言う。`@mapconductor/vectorstyle` が作る。下で何が
     * 起きるかはバックエンド次第で、アプリは知らなくてよい。
     *
     * **android-sdk と ios-sdk ではこの引数名は `style`。** JS だけ違うのは
     * `style` が React/React Native では要素自身の見た目を指す名前として
     * 予約同然だから。RN の `MapViewBaseProps` は実際に `style` を
     * コンテナのスタイルとして使っており、そこを奪うと React を書く人全員が
     * 踏む。web と RN で名前を割るほうが悪いので、JS 側は両方 `mapStyle`。
     */
    mapStyle?: MapViewStyle | null;
    /** スタイルが言ってきたこと。渡さなければ console に出る。 */
    onStyleDiagnostics?: (diagnostics: readonly string[]) => void;
}
/**
 * Abstract base for map-view implementations.
 *
 * Mirrors Android's MapViewBase and enforces the three-step initialization
 * contract that every new map SDK module must provide:
 *   1. sdkInitialize  — load the SDK (e.g. inject a script tag)
 *   2. createHolder   — wrap the native map in a MapViewHolder
 *   3. createController — wrap the holder in a map view controller
 *
 * Android equivalent: MapViewBase.kt (sdkInitialize / holderProvider / controllerProvider)
 * iOS equivalent:     Each view's Coordinator.bind() in MapConductorCore
 */
declare abstract class MapViewBase<TState extends MapViewStateInterface<MapDesignTypeInterface<unknown>>, THolder extends MapViewHolder<unknown, unknown>, TController extends MapViewControllerInterface> {
    /** Load the underlying map SDK. Return false to abort initialization. */
    protected abstract sdkInitialize(): Promise<boolean>;
    /** Build the SDK-specific config from the view state (camera position, design type, etc.). */
    protected abstract buildConfig(state: TState, container: HTMLElement): MapConfig;
    /** Create a holder that wraps the native map view instance. */
    protected abstract createHolder(container: HTMLElement): Promise<THolder>;
    /** Create the controller that exposes the MapConductor API. */
    protected abstract createController(holder: THolder): Promise<TController>;
}

/**
 * Options for polyline tiling.
 *
 * When enabled and a map holds enough polylines, they are drawn into raster
 * tiles by the tile service worker instead of being handed to the map SDK one
 * by one. Taps are still resolved against the original paths in
 * `PolylineManager`, so tiling changes how polylines look, never what a tap hits.
 *
 * The counterpart of {@link PolygonTilingOptions}, with the same thresholds.
 */
interface PolylineTilingOptions {
    readonly enabled: boolean;
    /** Tile once a map holds at least this many polylines… */
    readonly minPolylineCount: number;
    /** …or at least this many vertices across them, whichever comes first. */
    readonly minVertexCount: number;
}
declare namespace PolylineTilingOptions {
    const Default: PolylineTilingOptions;
    const Disabled: PolylineTilingOptions;
    /** The one place the threshold is decided; callers must not restate it. */
    function shouldUseTiles(options: PolylineTilingOptions, polylineCount: number, vertexCount: number): boolean;
}

/**
 * Options for circle tiling.
 *
 * When enabled and a map holds enough circles, they are drawn into raster
 * tiles by the tile service worker instead of being handed to the map SDK one
 * by one. Taps are still resolved against the original circles in
 * `CircleManager`, so tiling changes how circles look, never what a tap hits.
 *
 * The counterpart of {@link PolygonTilingOptions} and {@link PolylineTilingOptions},
 * with the same count. A circle has no vertices of its own, so there is no
 * vertex threshold.
 */
interface CircleTilingOptions {
    readonly enabled: boolean;
    /** Tile once a map holds at least this many circles. */
    readonly minCircleCount: number;
}
declare namespace CircleTilingOptions {
    const Default: CircleTilingOptions;
    const Disabled: CircleTilingOptions;
    /** The one place the threshold is decided; callers must not restate it. */
    function shouldUseTiles(options: CircleTilingOptions, circleCount: number): boolean;
}

type OnMapInitializedHandler = () => void;
/**
 * Core controller interface that all map SDK modules must implement.
 * Mirrors Android MapViewControllerInterface / iOS MapViewControllerProtocol.
 */
interface MapViewControllerInterface {
    readonly holder: MapViewHolder<unknown, unknown>;
    clearOverlays(): Promise<void>;
    setCameraMoveStartListener(listener: OnCameraMoveHandler | null): void;
    setCameraMoveListener(listener: OnCameraMoveHandler | null): void;
    setCameraMoveEndListener(listener: OnCameraMoveHandler | null): void;
    setMapClickListener(listener: OnMapEventHandler | null): void;
    setMapLongClickListener(listener: OnMapEventHandler | null): void;
    setMapInitializedListener(listener: OnMapInitializedHandler | null): void;
    moveCamera(position: MapCameraPosition): Promise<boolean>;
    /**
     * カメラをアニメーションで移動する。
     *
     * 引数は android-sdk の `animateCamera(position, duration: Long)` に揃えてある。
     * 以前は `CameraOptions` を受けていたが、実際に読まれていたのは `duration` だけで、
     * `easing` はどのプロバイダも見ておらず、`paddings` は `padding` の別名として
     * フォールバックされるだけだった。
     *
     * 戻り値が `Promise` なのは Kotlin の `Unit` / Swift の `Void` に対する TS 側の
     * 言い方の違いで、`clearOverlays()` が `suspend fun` に対して `Promise<void>` なのと同じ。
     */
    animateCamera(position: MapCameraPosition, durationMillis: number): Promise<boolean>;
    /**
     * Applies the gesture flags to the underlying map engine.
     *
     * Optional the same way Android's `applyUISettings` has an empty default body:
     * a provider that has not been wired up yet simply leaves the map as it is.
     */
    applyUISettings?(settings: MapUISettings): void;
    /**
     * カメラの可動範囲（パン範囲・ズーム上下限）を制限する。null または空の
     * `CameraRestriction` で制限解除。
     *
     * ネイティブに範囲制限 API を持つプロバイダは直接適用し、持たないプロバイダは
     * `BaseMapViewController.cameraRestrictionCorrection()` によるクランプで実現する。
     * ズームは統一ズーム（Google 準拠）で指定し、各プロバイダが自身の体系へ変換する。
     *
     * `applyUISettings` と同じく optional: 未対応のプロバイダはマップをそのままにする。
     */
    setCameraRestriction?(restriction: CameraRestriction | null): void;
    /**
     * オーバーレイコントローラを登録する。登録先にはカメラ変更が伝播し、`destroy()` で
     * 一括破棄される。`BaseMapViewController` が実装を提供する。
     */
    registerOverlayController?(controller: OverlayControllerLike): void;
    /** 登録を解除する。`BaseMapViewController` が実装を提供する。 */
    unregisterOverlayController?(controller: OverlayControllerLike): void;
    /**
     * 地図のクリック（どのオーバーレイも取らなかったもの）を、アプリのリスナーの後に
     * 知らせる。拡張が地図のクリックを読むためのもので、横取りはしない。
     * `BaseMapViewController` が実装を提供する。
     *
     * @returns 聞くのをやめる関数。
     */
    addMapClickObserver?(observer: OnMapEventHandler): () => void;
    /**
     * Replaces when this map draws its polylines as tiles (the provider's
     * `polylineTilingOptions` set it when the map was created). It takes effect
     * the next time the polylines are handed to the map, which decides again for
     * the whole list; polylines that then move between tiles and native drawing
     * stay on the map, and their `onAdded` is not called again. Nothing happens
     * on a map whose provider does not tile polylines.
     * `BaseMapViewController` が実装を提供する。
     */
    setPolylineTilingOptions?(options: PolylineTilingOptions): void;
    /**
     * Replaces when this map draws its circles as tiles (the provider's
     * `circleTilingOptions` set it when the map was created). It takes effect
     * the next time the circles are handed to the map, which decides again for
     * the whole list; circles that then move between tiles and native drawing
     * stay on the map, and their `onAdded` is not called again. Nothing happens
     * on a map whose provider does not tile circles.
     * `BaseMapViewController` が実装を提供する。
     */
    setCircleTilingOptions?(options: CircleTilingOptions): void;
    /**
     * 範囲が収まるようにカメラを合わせる。
     * 引数は android-sdk の `fitBounds(bounds, padding: Int)` に揃えてある。
     */
    fitBounds(bounds: GeoRectBounds, padding: number): Promise<boolean>;
    destroy(): void;
}

interface MapViewStateInterface<ActualMapDesignType extends MapDesignTypeInterface<unknown>> {
    readonly id: string;
    /**
     * 現在のカメラ。**カメラを読む正規の経路はここ**で、表示範囲は
     * `cameraPosition.visibleRegion.bounds` から取る。
     *
     * プロバイダが地図 SDK のカメライベントごとに `updateCameraPosition()` で
     * push する（初期化直後にも 1 回 push される）。変化を追いたい場合は
     * `onCameraMove` / `onCameraMoveEnd`、拡張モジュールは登録した
     * オーバーレイコントローラの `onCameraChanged` を使う。
     *
     * コントローラ側に `getCameraPosition()` / `getBounds()` を足さないこと。
     * 理由は `MapViewControllerInterface` のコメントと /docs/reading-camera を参照。
     */
    readonly cameraPosition: MapCameraPosition;
    mapDesignType: ActualMapDesignType;
    /**
     * このマップにスコープされたサービス（プラグイン）のレジストリ。
     *
     * プロバイダが capability を登録し、拡張モジュール（marker-clustering など）が解決する。
     * これによりプロバイダはプラグインのインタフェースを実装せずに済み、プラグインは
     * どのプロバイダ上で動いているかを知らずに済む。
     * ios-sdk の `MapViewState.serviceRegistry` と同じ位置づけで、React では
     * `MapServiceRegistryProvider` が `useMapServiceRegistry()` へ供給する
     * （android-sdk の `LocalMapServiceRegistry` CompositionLocal に相当）。
     */
    readonly serviceRegistry: MutableMapServiceRegistry;
    /** Which map gestures the user may perform. See {@link MapUISettings}. */
    uiSettings: MapUISettings;
    moveCameraTo(cameraPosition: MapCameraPosition, durationMillis?: number): void;
    moveCameraTo(position: GeoPoint, durationMillis?: number): void;
    fitBounds(bounds: GeoRectBounds, padding?: number): void;
    getMapViewHolder(): MapViewHolder<unknown, unknown> | null;
}
/**
 * プロバイダのビューと `js-sdk-react` だけが使う内部配線。**公開 API ではない。**
 *
 * ここにある 4 つはアプリから呼ぶものではない（呼ぶと押し込んだ値と地図の実態がずれる）。
 * 公開インタフェース {@link MapViewStateInterface} には出さず、SDK 内部からは
 * {@link mapViewStateInternal} を通して取り出す。
 *
 * android-sdk / ios-sdk では同じものが具象クラスの internal / 非 public として隠れている
 * （ビューが具象クラスを受け取るため）。React はビューがインタフェース越しに state を
 * 受け取るので、こうして型を分けないと公開面に出てしまう。
 */
interface MapViewStateInternal {
    /**
     * プロバイダのビューが、コントローラの準備完了時（アンマウント時は null）に呼ぶ。
     * MapConductor の React コンポーネント（LeafletMapView, GoogleMapView, ...）が
     * 内部で使っている共通の接続点。
     */
    setController(controller: MapViewControllerInterface | null): void;
    /** プロバイダのビューが、地図 SDK のカメラ移動イベントごとに現在値を押し込む。 */
    updateCameraPosition(camera: MapCameraPosition): void;
    /** カメラ変化で再レンダリングするためにプロバイダのビューが購読する。 */
    setCameraPositionChangeListener(listener: ((camera: MapCameraPosition) => void) | null): void;
    /**
     * `uiSettings` への代入をエンジンへ伝えるために `useMapUISettings` が購読する。
     *
     * state を持たないコンポーネントはフィールド代入では再レンダリングできないため、
     * ポーリングではなく push する（Android の `mutableStateOf` / iOS の `@Published` が
     * 暗黙にやっていることを手で書いている）。
     */
    setUISettingsChangeListener(listener: ((settings: MapUISettings) => void) | null): void;
    /**
     * `mapDesignType` への代入を知るためにプロバイダのビューが購読する。
     *
     * React のビューはアプリの再レンダリングのたびに `state.mapDesignType` を読み直すので
     * これが無くても困らないが、Vue のビューは依存が変わったときだけ描き直すため、フィールド
     * 代入では attribution もデザイン自体（deck.gl）も古いまま残る。`uiSettings` と同じく
     * push で伝える。各プロバイダの `mapDesignType` の setter が
     * {@link MapViewState.notifyMapDesignTypeChanged} を呼ぶ。
     */
    setMapDesignTypeChangeListener(listener: ((design: MapDesignTypeInterface<unknown>) => void) | null): void;
    /**
     * `cameraPosition`・`mapDesignType`・`uiSettings` のどれかが変わるたびに `listener` を呼ぶ。
     * 戻り値で購読をやめる。何人でも購読できる。
     *
     * state を持つコンポーネントを再描画するための口（React の `useSyncExternalStore`）。
     * iOS の `ObservableObject` の `objectWillChange`、android の `mutableStateOf` が
     * 暗黙にやっていることに当たる。
     */
    subscribe(listener: () => void): () => void;
    /** 変化のたびに増える数。{@link subscribe} と組で、再描画の要否を判定する。 */
    getRevision(): number;
}
/**
 * 公開 state から内部配線（{@link MapViewStateInternal}）を取り出す。
 *
 * **プロバイダのビューと `js-sdk-react` の専用**。アプリから呼ばないこと。
 * 実装は必ず {@link MapViewState} を継承しているので、実行時は常に成立する。
 */
declare function mapViewStateInternal(state: MapViewStateInterface<MapDesignTypeInterface<unknown>>): MapViewStateInternal;
/** {@link MapViewState} のコンストラクタ引数。 */
interface MapViewStateOptions {
    /** state の識別子。省略するとランダム。 */
    id?: string;
    /**
     * コントローラが繋がるまでの間、保持しておくカメラ。
     * {@link MapViewState.attachController} の時点でこの位置へ移動する。
     */
    cameraPosition?: MapCameraPosition;
    /** 初期のジェスチャ設定。 */
    uiSettings?: Partial<MapUISettings>;
}
/**
 * 全プロバイダ共通の state 実装。
 *
 * カメラの保持と、コントローラへの委譲（{@link moveCameraTo} / {@link fitBounds} /
 * {@link getMapViewHolder}）はどのプロバイダでも同じなのでここに置く。
 * プロバイダ固有なのは `mapDesignType` の型と、`getMapViewHolder()` の戻り型を
 * 絞るオーバーライドだけ。android-sdk / ios-sdk の `MapViewState` と同じ形。
 */
declare abstract class MapViewState<ActualMapDesignType extends MapDesignTypeInterface<unknown>> implements MapViewStateInterface<ActualMapDesignType>, MapViewStateInternal {
    protected readonly tag: string;
    readonly id: string;
    abstract mapDesignType: ActualMapDesignType;
    /** @see MapViewStateInterface.serviceRegistry */
    readonly serviceRegistry: MutableMapServiceRegistry;
    private _cameraPosition;
    private _cameraPositionChangeListener;
    /**
     * 接続済みのコントローラ。まだ地図が生成されていなければ null。
     *
     * 名前が `controller` でないのは、プロバイダが自分のコントローラ型で
     * `controller` フィールドを持てるようにするため。
     */
    protected attachedMapController: MapViewControllerInterface | null;
    private _uiSettings;
    private _uiSettingsChangeListener;
    private _mapDesignTypeChangeListener;
    private readonly _observers;
    private _revision;
    constructor(options?: MapViewStateOptions);
    get cameraPosition(): MapCameraPosition;
    get uiSettings(): MapUISettings;
    set uiSettings(value: MapUISettings);
    setUISettingsChangeListener(listener: ((settings: MapUISettings) => void) | null): void;
    setMapDesignTypeChangeListener(listener: ((design: MapDesignTypeInterface<unknown>) => void) | null): void;
    /**
     * `mapDesignType` が代入されたことを、購読しているビューへ伝える。
     *
     * `mapDesignType` は各プロバイダが getter / setter で持つ（型がプロバイダごとに違う）ので、
     * 基底クラスでは代入を横取りできない。setter の最後で呼ぶこと。
     */
    protected notifyMapDesignTypeChanged(): void;
    subscribe(listener: () => void): () => void;
    getRevision(): number;
    private notifyObservers;
    moveCameraTo(cameraPosition: MapCameraPosition, durationMillis?: number): void;
    moveCameraTo(position: GeoPoint, durationMillis?: number): void;
    fitBounds(bounds: GeoRectBounds, padding?: number): void;
    /**
     * 各プロバイダは戻り型を自分のホルダー型へ絞るオーバーライドを 1 つだけ置くこと。
     * アプリが `state.getMapViewHolder()?.map` でネイティブの地図を取れる形を保つため。
     */
    getMapViewHolder(): MapViewHolder<unknown, unknown> | null;
    /**
     * コントローラを接続する。プロバイダのビューが `setController` から呼ぶ。
     *
     * @param moveToInitialCamera 接続時に、保持していたカメラ位置へ移動するか。
     *   既定は `true`。地図の生成直後にカメラを動かすと初期位置が上書きされてしまう
     *   プロバイダは `false` を渡す。
     */
    protected attachController(controller: MapViewControllerInterface | null, moveToInitialCamera?: boolean): void;
    /**
     * 地図から通知された現在のカメラを保持する（地図を動かさない）。
     *
     * カメラを**動かしたい**ときは {@link moveCameraTo} を使うこと。
     */
    protected setCameraPositionInternal(camera: MapCameraPosition): void;
    setController(controller: MapViewControllerInterface | null): void;
    updateCameraPosition(camera: MapCameraPosition): void;
    setCameraPositionChangeListener(listener: ((camera: MapCameraPosition) => void) | null): void;
}

interface FitBoundsCameraResult {
    center: GeoPoint;
    /** Unified (Google-style, 256px tile) zoom level. */
    zoom: number;
}
declare function computeFitBoundsCameraPosition({ bounds, viewportWidthPx, viewportHeightPx, padding, bearing, tileSize, }: {
    bounds: GeoRectBounds;
    viewportWidthPx: number;
    viewportHeightPx: number;
    /** Inset in pixels applied on every side. */
    padding?: number;
    /** Map bearing in degrees; the fit accounts for a rotated viewport. */
    bearing?: number;
    tileSize?: number;
}): FitBoundsCameraResult | null;

interface MapOverlayInterface<DataType> {
    subscribe(fn: (data: ReadonlyMap<string, DataType>) => void): () => void;
    render(data: ReadonlyMap<string, DataType>, controller: MapViewControllerInterface): Promise<void>;
}
declare class MapOverlayRegistry {
    private readonly overlays;
    register(overlay: MapOverlayInterface<unknown>): void;
    getAll(): MapOverlayInterface<unknown>[];
}

/**
 * 同期の座標変換を要求する機能が、それを使えないプロバイダ上で動くときに
 * 「黙って無反応」にならないようにするための入口。
 *
 * ## なぜ要るか
 *
 * `MapViewHolder.toScreenOffset` / `fromScreenOffsetSync` が null を返す理由は 2 つある。
 *
 *  1. その点が画面外・地表外（正常。毎フレーム起きる）
 *  2. **そのプロバイダが同期変換を持たない**（恒久的）
 *
 * 呼び出し側は null からこの 2 つを区別できない。2 の場合、機能が一切動かないのに
 * 何のログも出ないことになる。区別できるのは `screenProjectionSync` の宣言だけなので、
 * ここで見る。
 *
 * ## Unsupported は「機能が動かない」ときだけ宣言すること
 *
 * ホルダーの API が同期変換を持たないことと、機能が動かないことは**別**。
 * 独自経路でオーバーレイを配置できているなら `degraded` にすること。
 * `unsupported` にするとここが**動いているものを止める**。
 *
 * ## Unknown を非対応と断定しない
 *
 * 宣言が無い（`unknown`）＝「まだ宣言していない」であって「使えない」ではない。
 * 地図の初期化途中もここに入る。**報告するのは `unsupported` と明示されているときだけ**。
 */
declare const ScreenProjectionRequirement: {
    /**
     * 同期投影が使えるか。使えないと**分かっている**ときだけ 1 回報告して `false` を返す。
     *
     * @param feature ログに出す機能名（"InfoBubble" など）。何が動かないのかを
     *   読み手に伝えるため、capability の id ではなくこちらを出す。
     * @returns 使える見込みがあれば `true`。`false` なら呼び出し側は機能を落とす。
     */
    check(registry: MapServiceRegistry, provider: string, feature: string): boolean;
};

/**
 * 要求に応えられなかった度合い。{@link MapCapabilityStatus} と対応するが、
 * こちらは「いま起きた 1 回の出来事」を表す。
 */
type MapDiagnosticLevel = 
/** 出せない。 */
'unsupported'
/** 出るが別物になる。 */
 | 'degraded'
/** 数値が近似になる。 */
 | 'approximated'
/** 要求を捨てた。 */
 | 'ignored';
/** 報告の出力先。 */
type MapDiagnosticsSink = (message: string) => void;
/**
 * プロバイダが応えられなかった要求を報告する。
 *
 * {@link MapUISettingsDiagnostics.warnIfRequested} を全 capability へ一般化したもの。
 * 元の実装が持っていた 2 つの正しい判断をそのまま引き継いでいる:
 *
 *  1. **アプリが実際にその機能を要求したときだけ報告する。** 起動時に非対応一覧を
 *     吐くとノイズになって読まれない。
 *  2. **provider + capability + level ごとに 1 回だけ。** 毎レンダーで呼ばれても
 *     コンソールが溢れない。
 *
 * 出力先は {@link MapDiagnostics.setSink} で差し替えられる。
 */
declare const MapDiagnostics: {
    /** 出力先を差し替える。テストや独自ロガー向け。 */
    setSink(next: MapDiagnosticsSink): void;
    /**
     * 要求に応えられなかったことを 1 回だけ報告する。
     *
     * @param subject ログに出す名前。既定は capability そのもの。要求と設定名が
     *   食い違う場合（ジェスチャ設定など）に上書きする。
     * @returns 実際に報告したら true（同じ内容の 2 回目以降は false）。
     */
    report(capability: MapCapability, level: MapDiagnosticLevel, provider: string, reason: string, subject?: string): boolean;
    /**
     * `requested` が true のとき（＝アプリがその機能を実際に要求したとき）だけ報告する。
     *
     * 要求していない機能について警告しても行動につながらないので黙る。
     */
    reportIfRequested(requested: boolean, capability: MapCapability, level: MapDiagnosticLevel, provider: string, reason: string, subject?: string): boolean;
    /** テスト用フック — どの報告を済ませたかを忘れる。 */
    resetWarnings(): void;
};

/** Map initialization lifecycle states. Mirrors `InitState` from `MapViewState.kt`. */
declare enum InitState {
    NotStarted = "NotStarted",
    Initializing = "Initializing",
    SdkInitialized = "SdkInitialized",
    MapViewCreated = "MapViewCreated",
    MapCreating = "MapCreating",
    MapCreated = "MapCreated",
    MapLoaded = "MapLoaded",
    Failed = "Failed"
}

/** ビューポートの大きさ（px）。 */
interface ViewportSize {
    readonly width: number;
    readonly height: number;
}
/**
 * ビューポートの 4 隅を逆投影して {@link VisibleRegion} を組み立てる。
 *
 * react-for-maplibre / mapbox / maptiler / tomtom / longdo / leaflet / azuremaps /
 * cesium が同じ 18 行を各自持っていたものの集約。android-sdk の
 * `VisibleRegionBuilder.kt`、ios-sdk の `VisibleRegionBuilder.swift` と
 * 同じ形・同じ隅の割り当て。
 *
 * ## 使えないプロバイダがある
 *
 * すべてのプロバイダがこの形ではない。無理に寄せないこと。
 *  - **googlemaps**: ネイティブの `projection.getVisibleRegion()` を使う。
 *    SDK が返す値の方が正確なので 4 隅の逆投影に置き換えない。
 *  - **here**: bounds はネイティブの `getBoundingBox()` から取る。
 *  - **arcgis**: カメラから幾何的に算出する。
 *  - **mapkit / openlayers**: ネイティブの extent から直接得られる。
 *
 * @param holder 投影の注入点。同期の逆投影を持たないホルダーでは null を返す。
 * @param size ビューポートの大きさ。0 なら null。
 * @param inset 端から何 px 内側の点を使うか。0 なら端ちょうど。
 * @param requireAllCorners `true`（既定）なら 4 隅すべてが解けないと null を返す。
 *   `false` なら解けた隅だけで bounds を作り、解けなかった隅は null のまま残す。
 *   傾けた地図や球体表示では隅の逆投影が地表に当たらないことがあり、そこで
 *   `VisibleRegion` ごと落とすと marker-clustering がビューポートを算出できず
 *   クラスタが一切描画されなくなる。それを避けたいプロバイダが `false` を使う。
 * @returns 隅が 1 つも解けなければ null。
 */
declare function buildVisibleRegion(holder: Pick<MapViewHolder<unknown, unknown>, 'fromScreenOffsetSync'>, size: ViewportSize, { inset, requireAllCorners }?: {
    inset?: number;
    requireAllCorners?: boolean;
}): VisibleRegion | null;
/**
 * DOM 要素からビューポートの大きさを解決する。
 *
 * GL 系は `map.getCanvas()`、その他は地図のコンテナ要素を渡す。
 * まだレイアウト前（幅か高さが 0）なら null。
 */
declare function viewportSizeOf(element: HTMLElement | null | undefined): ViewportSize | null;

/**
 * A MapLibre-style map with nothing in it but a background.
 *
 * What a provider shows for "no basemap" when it is built on MapLibre (or
 * takes a MapLibre style): the same colour as the device-side blank styles in
 * android-sdk-core / ios-sdk-core. A map that draws its whole viewport itself
 * -- vector tiles rendered on the client, say -- fetches and paints the basemap
 * under it for nobody; this is the style that fetches nothing.
 */
declare const BLANK_MAP_STYLE: {
    version: 8;
    name: string;
    sources: {};
    layers: {
        id: string;
        type: "background";
        paint: {
            'background-color': string;
        };
    }[];
};
/** [BLANK_MAP_STYLE] as a URL, for providers whose design carries a style URL. */
declare const BLANK_MAP_STYLE_URL: string;

/**
 * A map that can draw a MapLibre style itself.
 *
 * MapLibre, Mapbox and MapTiler are vector renderers already: handing them a
 * style is cheaper than rasterising it in a worker and feeding the result back
 * as PNG tiles, which is what a backend that only takes raster (Google Maps,
 * Leaflet, ArcGIS, Cesium...) has to be given. A provider that can take the
 * style directly registers this under {@link VectorStyleSupportKey}; a layer
 * that has a style to show looks the key up and, if it is there, skips the
 * rasteriser altogether.
 *
 * The style *becomes the basemap*: on every provider that can do this, the
 * style is the map, so showing one replaces the design the state names and
 * clearing it puts that design back. A style drawn this way is not an overlay
 * -- it has no opacity, and nothing of the previous basemap shows through it.
 * Anything that needs the style on top of another basemap goes through the
 * raster path.
 *
 * android-sdk-core and ios-sdk-core carry the same capability. There the
 * style is a URL served by the local tile server; in the browser the map
 * takes the parsed object directly, which is what `style` may be.
 */
interface VectorStyleSupport {
    /**
     * Draws `style` -- a `style.json` URL or the parsed object -- as the map's
     * basemap. `attributionRules` are the credits the style's sources ask for,
     * carried by the design so the map's attribution overlay shows them for as
     * long as the style is up.
     */
    showStyle(style: string | object, attributionRules?: readonly AttributionRule[]): void;
    /**
     * Restores the design that was showing before {@link showStyle}, unless
     * the app has since chosen another one, in which case that choice is left
     * alone.
     */
    clearStyle(): void;
    /**
     * Where the style the map is drawing came from, when that is knowable.
     *
     * This is what lets a rule set adjust *whatever is showing* rather than
     * a style the app had to name: the document has to be read before a rule
     * can be matched against its layers, and only the provider knows where
     * it came from.
     *
     * Undefined when it is not a URL anything can fetch — a provider's own
     * named design, a style that needs a key this does not have. A caller
     * that wanted it says so and leaves the map alone rather than showing
     * something unstyled.
     */
    readonly currentStyleUrl?: string;
}
/**
 * {@link VectorStyleSupport} の登録キー。
 *
 * 宣言しないプロバイダは「スタイルは受け取れない」。ベクタータイル層はその場合
 * ラスタータイルに描いて渡す。
 */
declare const VectorStyleSupportKey: MapServiceKey<VectorStyleSupport>;
/**
 * What identifies a style: its URL, or a digest of its content.
 *
 * The design a style is shown as is keyed by this. A map only re-reads a style
 * whose key changed, so a changed style must change the key -- and a remount
 * with the same style must not.
 */
declare function vectorStyleKey(style: string | object): string;
/**
 * {@link VectorStyleSupport} for a provider whose design type can carry a style.
 *
 * The MapLibre-based providers differ only in how a style is wrapped into
 * their design type, which is what `designFor` supplies; the remember-and-
 * restore dance is the same for all of them and lives here once. The "still
 * ours" check on {@link clearStyle} is what keeps this from fighting an app
 * that switched designs while the style was up: a layer unmounting must not
 * undo a choice the app made after it.
 *
 * {@link clearStyle} takes effect a moment later rather than at once, and a
 * {@link showStyle} of the same style in between cancels it. A view that
 * rebuilds on a design change remounts the layer that asked for the style
 * *by the change it caused* -- React's strict-mode double effects do the same
 * -- and clearing on that unmount would restore the old design, which would
 * rebuild again, without end. Waiting a beat lets the remount cancel it.
 */
declare class VectorStyleAsDesign<D extends MapDesignTypeInterface<string>> implements VectorStyleSupport {
    private readonly state;
    private readonly designFor;
    /**
     * Where this provider's design points, when it points at a plain
     * style document. Only some providers and only some designs do.
     */
    private readonly urlOf?;
    private installed;
    private installedKey;
    /** Set only when the style was handed over as a URL; a parsed object has none. */
    private installedUrl;
    private previous;
    private pendingClear;
    constructor(state: MapViewStateInterface<D>, designFor: (style: string | object, key: string, attributionRules: readonly AttributionRule[]) => D, 
    /**
     * Where this provider's design points, when it points at a plain
     * style document. Only some providers and only some designs do.
     */
    urlOf?: ((design: D) => string | undefined) | undefined);
    /**
     * The URL this put up, or else what the design the app chose points at.
     *
     * The first case is the one that matters: a style already installed here
     * came from somewhere reachable, so a rule set asking for "whatever is
     * showing" can fetch it too.
     */
    get currentStyleUrl(): string | undefined;
    showStyle(style: string | object, attributionRules?: readonly AttributionRule[]): void;
    clearStyle(): void;
}

/**
 * One change to one layer of a vector style the map has already loaded.
 *
 * This is what lets a style be adjusted without being reloaded. Handing a
 * map a new style document is the obvious way to change how it looks, and on
 * every provider it is the expensive way: the renderer drops its tiles,
 * re-reads the document, re-tessellates, and the overlays the app added have
 * to be put back. A paint property set in place costs none of that.
 *
 * Mutations are produced by the vector style compiler from the same
 * evaluation that produces the adjusted document, so the two can never
 * disagree about what the style should look like. A provider that can take
 * them declares {@link VectorStyleMutationSupport}.
 *
 * ## Why the values are JSON text
 *
 * A style property's value is anything the style spec allows: a string, a
 * number, or an expression tree. `map.setPaintProperty` here wants the
 * parsed value, MapLibre on Android wants a Gson tree, MapLibre on iOS an
 * `NSExpression` -- no shared typed representation saves anyone a
 * conversion. Text is the one form all three start from, and it is what
 * crossed the wasm boundary anyway.
 *
 * `"null"` means the property had no value, which is also how a renderer is
 * told to go back to the spec default.
 *
 * android-sdk-core and ios-sdk-core carry the same type. A discriminated
 * union here against a sealed class and an enum there: the same shape in
 * each language's own grammar.
 */
type StyleMutation = {
    readonly op: 'setPaint';
    readonly layerId: string;
    readonly key: string;
    readonly value: string;
    readonly previous: string;
} | {
    readonly op: 'setLayout';
    readonly layerId: string;
    readonly key: string;
    readonly value: string;
    readonly previous: string;
} | {
    readonly op: 'setFilter';
    readonly layerId: string;
    readonly value: string;
    readonly previous: string;
} | {
    readonly op: 'setZoomRange';
    readonly layerId: string;
    readonly minZoom: number | null;
    readonly maxZoom: number | null;
    readonly previousMinZoom: number | null;
    readonly previousMaxZoom: number | null;
}
/**
 * Adds a layer the style did not have.
 *
 * Used for one thing: a background under a style that has none, so that
 * "everything else muted" looks the same whether the style is drawn by
 * the map or rasterised into tiles over another basemap. Without it the
 * raster path leaves the gaps transparent and the two disagree.
 */
 | {
    readonly op: 'addLayer';
    /**
     * The new layer's id, carried rather than read back out of
     * `layer`: the compiler knew it, every reader needs it, and three
     * JSON parses of the same object to recover it are three chances
     * to get it wrong.
     */
    readonly layerId: string;
    readonly layer: string;
    readonly beforeId: string | null;
} | {
    readonly op: 'removeLayer';
    readonly layerId: string;
};
/** The layer a mutation acts on, or undefined for one that names no layer. */
declare function styleMutationLayerId(mutation: StyleMutation): string;
/**
 * What a mutation occupies, for working out which of two sets of mutations
 * replace each other. Two mutations with the same target are the same change
 * with different values.
 */
declare function styleMutationTarget(mutation: StyleMutation): string;
/**
 * What a mutation changes, named the way the style spec names it.
 *
 * For telling an app *what* a renderer would not do. The layer is the wrong
 * thing to name on its own: when a backend has no property for a spec key,
 * the same key fails on every layer that uses it, so a list of layers is
 * hundreds of names for one cause while the key is the cause.
 */
declare function styleMutationProperty(mutation: StyleMutation): string;
/** The mutation that puts back what was there, or null when there is nothing to put back. */
declare function reverseStyleMutation(mutation: StyleMutation): StyleMutation | null;
/**
 * Reads the compiler's `mutations` array.
 *
 * An entry this version does not know is skipped rather than fatal: the
 * array is produced by the wasm this package shipped with, so an unknown op
 * means the two went out of step, and dropping one change is better than
 * losing every change.
 */
declare function parseStyleMutations(json: string): StyleMutation[];

/**
 * A map that can be told to change a loaded style in place.
 *
 * Separate from {@link VectorStyleSupport}, which is about making a style
 * *be* the basemap. This one is about changing the one that is already up,
 * without the reload that would otherwise cost every tile on screen and
 * every overlay the app added. A provider declares it under
 * {@link VectorStyleMutationSupportKey}.
 *
 * Not every provider can take every change: MapLibre on iOS exposes its
 * paint properties as typed expressions rather than by name, so a raw
 * style-spec key it has no mapping for cannot be set. That is why
 * {@link apply} answers with what it could not do instead of returning
 * nothing -- a caller that silently assumed success would show a map that is
 * half adjusted and say nothing about it.
 *
 * android-sdk-core and ios-sdk-core carry the same capability.
 */
interface VectorStyleMutationSupport {
    /**
     * Applies `mutations` to the live style, replacing any set applied
     * before: anything the previous set changed and this one does not is put
     * back the way it was.
     *
     * @returns the mutations that could not be applied, empty when all were.
     */
    apply(mutations: readonly StyleMutation[]): StyleMutation[];
    /** Puts back everything {@link apply} changed. */
    clear(): void;
}
/**
 * {@link VectorStyleMutationSupport} の登録キー。
 *
 * 宣言しないプロバイダは「生きているスタイルは触れない」。スタイル調整は
 * その場合、文書を差し替えるか（地図が読み直す）、ラスター経路で描き直す。
 */
declare const VectorStyleMutationSupportKey: MapServiceKey<VectorStyleMutationSupport>;
/**
 * The bookkeeping every provider's {@link VectorStyleMutationSupport} needs,
 * so no provider has to get it right twice.
 *
 * Two things are easy to miss and both show up as "the adjustment worked,
 * and then stopped":
 *
 * - **Replacing a set has to undo what it drops.** Moving a slider sends a
 *   whole new set each time. A property the new set no longer mentions must
 *   go back to the value the style gave it — and only the mutation knows
 *   that value, because by now the renderer's own idea of it is the one this
 *   put there.
 * - **A style load wipes everything.** The app switching basemap, the
 *   provider reloading, a design change: whatever the reason, the renderer
 *   comes back with the document's own values and nothing this applied. The
 *   provider calls {@link onStyleLoaded} and the whole set goes on again.
 */
declare class StyleMutationStore implements VectorStyleMutationSupport {
    private readonly applyNow;
    private current;
    /**
     * @param applyNow puts mutations on the live style and returns the ones
     *   it could not.
     */
    constructor(applyNow: (mutations: readonly StyleMutation[]) => StyleMutation[]);
    apply(mutations: readonly StyleMutation[]): StyleMutation[];
    clear(): void;
    /**
     * Re-applies everything after the map has loaded a style.
     *
     * The provider calls this from whatever it has that fires on a style
     * being ready (`map.on('styledata')` and friends). Without it an
     * adjustment survives only until the next design change, which is the
     * kind of bug that is found weeks later by someone switching basemap
     * with a slider open.
     */
    onStyleLoaded(): void;
    /** What is applied right now. For tests and diagnostics. */
    get applied(): readonly StyleMutation[];
}

/**
 * Marker animation types
 */
declare enum MarkerAnimation {
    /** Marker drops from the sky */
    Drop = "Drop",
    /** Marker bounces */
    Bounce = "Bounce"
}

interface MarkerEntity<ActualMarker> {
    marker: ActualMarker | null;
    state: MarkerState;
    fingerPrint: MarkerFingerPrint;
    visible: boolean;
    isRendered: boolean;
    /**
     * タイル描画されるマーカーかどうか。
     *
     * android-sdk / ios-sdk の `MarkerEntity.tiling` に対応する。以前は「タイル済み」を
     * `marker === null` で表現していたが、それだとプロバイダの `onAdd` が失敗して null を
     * 返したエンティティまでタイル扱いになってしまうため、明示的なフラグを持つ。
     */
    tiling: boolean;
}
declare const createMarkerEntity: <ActualMarker>(params: {
    marker: ActualMarker | null;
    state: MarkerState;
    visible?: boolean;
    isRendered?: boolean;
    tiling?: boolean;
}) => MarkerEntity<ActualMarker>;

/**
 * A single marker animation request handed off to a screen-space overlay
 * layer instead of being played by mutating the provider's native marker.
 *
 * Mirrors Android's `MarkerAnimationOverlayEntry` (compose/marker):
 * the overlay animates `bitmapIcon` in screen space above the map view and
 * below InfoBubbles, re-projecting `state.position` every frame so the
 * animation tracks camera movement/tilt/rotation correctly.
 */
interface MarkerAnimationOverlayEntry {
    id: string;
    state: MarkerState;
    bitmapIcon: BitmapIcon;
    animation: MarkerAnimation;
    durationMillis: number;
    onFinished: () => void;
    /**
     * Which start of `MarkerAnimationStore` this is: a new animation of the
     * same marker is another entry with a larger serial. The UI layers key
     * the animation's view by id and serial. Set by the store.
     */
    serial?: number;
}
/**
 * Implemented by the view layer (e.g. a React component) that owns the
 * screen-space canvas/DOM overlay. Renderers call `host(entry)` to start
 * an animation instead of interpolating geographic coordinates themselves.
 */
type MarkerAnimationOverlayHost = (entry: MarkerAnimationOverlayEntry) => void;
/**
 * Ports Android's `BounceInterpolator` easing curve so overlay-driven and
 * legacy geo-interpolated bounce animations look identical.
 */
declare const bounceInterpolation: (time: number) => number;

type OnMarkerEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: MarkerState<TExtra>): void;
}["bivarianceHack"];

interface BitmapIcon {
    url: string;
    anchor: {
        x: number;
        y: number;
    };
    size: {
        width: number;
        height: number;
    };
    /**
     * Where the icon is actually drawn, as fractions of the bitmap (0 to 1). A
     * default pin sits in a square bitmap with transparent space on either side
     * of it; a tap there should not count. Absent: the whole bitmap. Read it
     * through {@link markerHitShape}.
     */
    hitBounds?: {
        left: number;
        top: number;
        right: number;
        bottom: number;
    };
}
interface AddParams {
    state: MarkerState;
    bitmapIcon: BitmapIcon;
}
interface ChangeParams<ActualMarker> {
    current: MarkerEntity<ActualMarker>;
    bitmapIcon: BitmapIcon;
    prev: MarkerEntity<ActualMarker>;
}
interface MarkerOverlayRenderer<ActualMarker> {
    animateStartListener: OnMarkerEventHandler | null;
    animateEndListener: OnMarkerEventHandler | null;
    /**
     * View holder used for screen-space hit testing (see
     * `StrategyMarkerController.find`). Mirrors the native
     * `MarkerOverlayRendererInterface.holder`; optional because the interface
     * predates it — every `AbstractMarkerOverlayRenderer` subclass provides it.
     */
    readonly holder?: MapViewHolder<unknown, unknown>;
    /**
     * Set by the view layer to hand animation playback off to a screen-space
     * overlay instead of interpolating geographic coordinates. `null` (the
     * default) falls back to the legacy per-provider geo-interpolation.
     */
    animationOverlayHost: MarkerAnimationOverlayHost | null;
    onAdd(data: AddParams[]): Promise<(ActualMarker | null)[]>;
    onChange(data: ChangeParams<ActualMarker>[]): Promise<(ActualMarker | null)[]>;
    onRemove(data: MarkerEntity<ActualMarker>[]): Promise<void>;
    onAnimate(entity: MarkerEntity<ActualMarker>): Promise<void>;
    onPostProcess(): Promise<void>;
    /** Toggle native marker visibility while a screen-space overlay animation is playing. */
    setMarkerVisible(entity: MarkerEntity<ActualMarker>, visible: boolean): void;
}

interface MarkerIcon {
    scale: number;
    anchor: Offset;
    iconSize: number;
    infoAnchor: Offset;
    debug: boolean;
    toBitmapIcon(): BitmapIcon;
}
declare abstract class AbstractMarkerIcon implements MarkerIcon {
    abstract scale: number;
    abstract anchor: Offset;
    abstract iconSize: number;
    abstract infoAnchor: Offset;
    abstract debug: boolean;
    abstract toBitmapIcon(): BitmapIcon;
    /**
     * デバッグ用の枠描画
     */
    protected drawDebugFrame(canvas: HTMLCanvasElement | CanvasRenderingContext2D): void;
}

interface MarkerFingerPrint {
    id: number;
    icon: number;
    clickable: number;
    draggable: number;
    latitude: number;
    longitude: number;
    animation: number;
    zIndex: number;
}
type MarkerFingerPrintState = {
    id: string;
    icon: MarkerIcon | null;
    clickable: boolean;
    draggable: boolean;
    position: GeoPoint;
    /** null は「未指定」。MarkerState.zIndex と同じく android-sdk の `Int?` に対応する。 */
    zIndex: number | null;
    getAnimation(): MarkerAnimation | null;
};
declare function markerIconHashCode(icon: MarkerIcon | null): number;
declare const createFingerPrint: (state: MarkerFingerPrintState) => MarkerFingerPrint;
declare function createMarkerFingerPrint(state: MarkerFingerPrintState): MarkerFingerPrint;
declare function createMarkerFingerPrint(params: {
    id: string;
    icon: MarkerIcon | null;
    clickable: boolean;
    draggable: boolean;
    position: GeoPoint;
    animation: MarkerAnimation | null;
    zIndex?: number | null;
}): MarkerFingerPrint;

type Serializable = string | number | boolean | null | {
    [key: string]: unknown;
} | unknown[];
/**
 * `TExtra` は `extra` の型。`createMarkerState<MyExtra>({ ... })` のように指定すると、
 * `state.extra` やイベントハンドラ引数の `extra` がその型で読める。省略時は `Serializable`。
 */
interface MarkerState<TExtra extends Serializable = Serializable> {
    position: GeoPoint;
    readonly id: string;
    extra: TExtra | null;
    icon: MarkerIcon | null;
    animation: MarkerAnimation | null;
    clickable: boolean;
    draggable: boolean;
    /**
     * 描画順。null は「未指定」で、0 とは意味が違う（android-sdk / ios-sdk は `Int?` 既定 null）。
     * 以前は number 固定で null を 0 に潰していたため、未指定と明示的な 0 を区別できなかった。
     */
    zIndex: number | null;
    onClick: OnMarkerEventHandler<TExtra> | null;
    onDragStart: OnMarkerEventHandler<TExtra> | null;
    onDrag: OnMarkerEventHandler<TExtra> | null;
    onDragEnd: OnMarkerEventHandler<TExtra> | null;
    onAnimateStart: OnMarkerEventHandler<TExtra> | null;
    onAnimateEnd: OnMarkerEventHandler<TExtra> | null;
    /**
     * Called once each time this marker goes from not being on the map to being on it:
     * after the map SDK's marker has been created, or, when it is drawn in tiles, after
     * the URL template of those tiles has been handed to the map as a raster layer (the
     * tile images may still be loading then). Not called for an in-place change, nor
     * when the marker moves between native drawing and tiles while staying on the map;
     * called again if it is removed and added again. Clearing or destroying the map calls
     * nothing. Runs after the add has finished, never from inside the drawing code.
     *
     * Like `onClick`, it is not part of the id, fingerprint, equality or hash: replacing
     * it redraws nothing.
     */
    onAdded: OnMarkerEventHandler<TExtra> | null;
    animate(animation: MarkerAnimation | null): void;
    getAnimation(): MarkerAnimation | null;
    setPosition(position: GeoPoint): void;
    setIcon(icon: MarkerIcon | null): void;
    setClickable(clickable: boolean): void;
    setDraggable(draggable: boolean): void;
    setZIndex(zIndex: number | null): void;
    copy(opts?: MarkerStateCopyParams<TExtra>): MarkerState<TExtra>;
    equals(other: unknown): boolean;
    hashCode(): number;
    fingerPrint(): MarkerFingerPrint;
    asObservable(): {
        subscribe: (fn: (fingerPrint: MarkerFingerPrint) => void) => () => void;
    };
}
interface MarkerStateCopyParams<TExtra extends Serializable = Serializable> {
    id?: string | null;
    position?: GeoPoint;
    extra?: TExtra | null;
    icon?: MarkerIcon | null;
    animation?: MarkerAnimation | null;
    zIndex?: number | null;
    clickable?: boolean | null;
    draggable?: boolean | null;
    onClick?: OnMarkerEventHandler<TExtra> | null;
    onDragStart?: OnMarkerEventHandler<TExtra> | null;
    onDrag?: OnMarkerEventHandler<TExtra> | null;
    onDragEnd?: OnMarkerEventHandler<TExtra> | null;
    onAnimateStart?: OnMarkerEventHandler<TExtra> | null;
    onAnimateEnd?: OnMarkerEventHandler<TExtra> | null;
    onAdded?: OnMarkerEventHandler<TExtra> | null;
}
interface CreateMarkerStateParams<TExtra extends Serializable = Serializable> {
    position: GeoPoint;
    id?: string | null;
    extra?: TExtra | null;
    icon?: MarkerIcon | null;
    animation?: MarkerAnimation | null;
    zIndex?: number | null;
    clickable?: boolean;
    draggable?: boolean;
    onClick?: OnMarkerEventHandler<TExtra> | null;
    onDragStart?: OnMarkerEventHandler<TExtra> | null;
    onDrag?: OnMarkerEventHandler<TExtra> | null;
    onDragEnd?: OnMarkerEventHandler<TExtra> | null;
    onAnimateStart?: OnMarkerEventHandler<TExtra> | null;
    onAnimateEnd?: OnMarkerEventHandler<TExtra> | null;
    onAdded?: OnMarkerEventHandler<TExtra> | null;
}
declare function createMarkerState<TExtra extends Serializable = Serializable>(params: CreateMarkerStateParams<TExtra>): MarkerState<TExtra>;
declare const fingerPrintEquals: (left: MarkerFingerPrint, right: MarkerFingerPrint) => boolean;

interface PolylineFingerPrint {
    id: number;
    strokeColor: number;
    strokeWidth: number;
    geodesic: number;
    clickable: number;
    zIndex: number;
    points: number;
    extra: number;
}
interface PolylineEvent<TExtra extends Serializable = Serializable> {
    state: PolylineState<TExtra>;
    clicked: GeoPoint;
}
type OnPolylineEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(event: PolylineEvent<TExtra>): void;
}["bivarianceHack"];
/** Receives the state whose overlay was just added to the map. See `PolylineState.onAdded`. */
type OnPolylineAddedHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: PolylineState<TExtra>): void;
}["bivarianceHack"];
/**
 * `TExtra` は `extra` の型。`createPolylineState<MyExtra>({ ... })` のように指定すると、
 * `state.extra` やクリックイベントの `state.extra` がその型で読める。省略時は `Serializable`。
 */
interface PolylineState<TExtra extends Serializable = Serializable> {
    readonly id: string;
    points: GeoPoint[];
    strokeColor: string;
    strokeWidth: number;
    geodesic: boolean;
    /**
     * タップを受け取るか。`false` ならこのポリラインはタップに対して透過し、
     * 下のオーバーレイ（無ければ地図クリック）へイベントが流れる。
     *
     * 判定はコアの `PolylineManager.find` が行うため、どのプロバイダでも同じ挙動になる。
     * fingerPrint に含めるのは、Google Maps のようにネイティブ側の `clickable` へ
     * 渡すプロバイダがあるため（CircleState と同じ）。
     */
    clickable: boolean;
    zIndex: number;
    extra: TExtra | null;
    onClick: OnPolylineEventHandler<TExtra> | null;
    /**
     * Called once each time this overlay goes from not being on the map to being on it:
     * after the map SDK's object for it has been created, or, when it is drawn in tiles,
     * after the URL template of those tiles has been handed to the map as a raster layer
     * (the tile images may still be loading then). Not called for an in-place change,
     * nor when it moves between native drawing and tiles while staying on the map;
     * called again if it is removed and added again. Clearing or destroying the map calls
     * nothing. Runs after the add has finished, never from inside the drawing code.
     *
     * Like `onClick`, it is not part of the id, fingerprint, equality or hash: replacing
     * it redraws nothing.
     */
    onAdded: OnPolylineAddedHandler<TExtra> | null;
    fingerPrint(): PolylineFingerPrint;
    copy(opts?: PolylineStateCopyParams<TExtra>): PolylineState<TExtra>;
    equals(other: unknown): boolean;
    hashCode(): number;
    asObservable(): {
        subscribe: (fn: (fp: PolylineFingerPrint) => void) => () => void;
    };
}
interface PolylineStateCopyParams<TExtra extends Serializable = Serializable> {
    points?: GeoPoint[];
    id?: string | null;
    strokeColor?: string;
    strokeWidth?: number;
    geodesic?: boolean;
    clickable?: boolean;
    zIndex?: number;
    extra?: TExtra | null;
    onClick?: OnPolylineEventHandler<TExtra> | null;
    onAdded?: OnPolylineAddedHandler<TExtra> | null;
}
type PolylineStateParams<TExtra extends Serializable = Serializable> = {
    points: GeoPoint[];
    id?: string | null;
    strokeColor?: string;
    strokeWidth?: number;
    geodesic?: boolean;
    clickable?: boolean;
    zIndex?: number;
    extra?: TExtra | null;
    onClick?: OnPolylineEventHandler<TExtra> | null;
    onAdded?: OnPolylineAddedHandler<TExtra> | null;
};
declare function createPolylineState<TExtra extends Serializable = Serializable>(params: PolylineStateParams<TExtra>): PolylineState<TExtra>;

declare abstract class AbstractMarkerOverlayRenderer<MapViewHolderType extends MapViewHolder<unknown, unknown>, ActualMarker> implements MarkerOverlayRenderer<ActualMarker> {
    abstract onAdd(data: AddParams[]): Promise<(ActualMarker | null)[]>;
    abstract onChange(data: ChangeParams<ActualMarker>[]): Promise<(ActualMarker | null)[]>;
    abstract onRemove(data: MarkerEntity<ActualMarker>[]): Promise<void>;
    abstract onPostProcess(): Promise<void>;
    animateStartListener: OnMarkerEventHandler | null;
    animateEndListener: OnMarkerEventHandler | null;
    animationOverlayHost: MarkerAnimationOverlayHost | null;
    /** The newest overlay run of each animating marker. */
    private readonly overlayRuns;
    private overlayRunSerial;
    /**
     * Set to `true` by a subclass constructor when the provider can hide its
     * native marker (see `setMarkerVisible`) so animation can be delegated to
     * a screen-space overlay instead of interpolating geo coordinates.
     * Mirrors Android's `AbstractMarkerOverlayRenderer.supportsAnimationOverlay`.
     */
    protected supportsAnimationOverlay: boolean;
    readonly holder: MapViewHolderType;
    readonly dropAnimateDuration: number;
    readonly bounceAnimateDuration: number;
    constructor({ holder, dropAnimateDuration, bounceAnimateDuration, }: {
        holder: MapViewHolderType;
        dropAnimateDuration?: number;
        bounceAnimateDuration?: number;
    });
    abstract setMarkerPosition(markerEntity: MarkerEntity<ActualMarker>, position: GeoPoint): void;
    /** Toggle native marker visibility. Overridden by providers that support the animation overlay. */
    setMarkerVisible(_markerEntity: MarkerEntity<ActualMarker>, _visible: boolean): void;
    onAnimate(entity: MarkerEntity<ActualMarker>): Promise<void>;
    /**
     * Instead of interpolating geographic coordinates (which produces wrong
     * directions when the map is tilted, rotated, or rendered as a globe/3D
     * scene), hand the animation to a screen-space overlay: hide the native
     * marker, let the host animate a bitmap of its icon in screen space
     * above the map (re-projecting every frame), then restore the marker.
     * Mirrors Android's `AbstractMarkerOverlayRenderer.animateOnOverlay`.
     */
    private animateOnOverlay;
    zoomToMetersPerPixel(zoom: number, tileSize: number): number;
    animateMarkerDrop(entity: MarkerEntity<ActualMarker>, duration: number): Promise<void>;
    animateMarkerBounce(entity: MarkerEntity<ActualMarker>, duration: number): Promise<void>;
    private animateFromScreenTop;
    private fromScreenOffset;
}

/**
 * Android ColorDefaultIcon / iOS ColorDefaultIcon の名前付きコンストラクタ引数に対応する
 * オプション群（fillColor を含む全パラメータを 1 つのオブジェクトで受ける）。
 * `labelTypeFace` は Android の Typeface / iOS の UIFont に対応する Web の font-family 文字列。
 */
/**
 * ラベルをピンに対してどこへ置くか。CSS の `background-position` と同じ書き方で、
 * 横（left / center / right）と縦（top / center / bottom）のキーワードを空白区切りで並べる。
 * 順序は問わず、片方だけなら残りは `center`。
 *
 * - `left` / `right` はピンの外側に置き、縦はピンの上端・上端と先端の中間・先端に揃える。
 * - `center` 列の `top` / `bottom` はピンの上・下の外側に置く。
 * - `"center center"`（既定）はピンの頭の中に重ねる（従来どおり）。
 */
type MarkerLabelHorizontalPosition = "left" | "center" | "right";
type MarkerLabelVerticalPosition = "top" | "center" | "bottom";
type MarkerLabelPosition = MarkerLabelHorizontalPosition | MarkerLabelVerticalPosition | `${MarkerLabelHorizontalPosition} ${MarkerLabelVerticalPosition}` | `${MarkerLabelVerticalPosition} ${MarkerLabelHorizontalPosition}`;
/**
 * 既定マーカーアイコンの見た目を決めるオプションと、その既定値。
 *
 * `BaseIconProperties` は「ピンの形と共通の装飾」を表し、塗り方（単色か画像か）だけが
 * サブクラスで変わる。オプションから内部表現へ落とすのが `createBaseProperties`。
 */
interface DefaultMarkerIconOptions {
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    scale?: number;
    label?: string | null;
    labelTextColor?: string | null;
    labelTextSize?: number;
    labelTypeFace?: string;
    labelStrokeColor?: string;
    labelPosition?: MarkerLabelPosition;
    /**
     * ラベルの書字方向。CSS の `writing-mode` と同じ書き方で、`"vertical-rl"` / `"vertical-lr"` を
     * 縦書きとして扱う（既定は `"horizontal-tb"`）。横の通りに沿って並ぶ点のように、横書きでは
     * 幅を取りすぎて並ばないラベルに使う。
     */
    labelWritingMode?: string;
    infoAnchor?: Offset;
    iconSize?: number;
    debug?: boolean;
}
/** ImageDefaultIcon のコンストラクタ引数。backgroundImage は必須。 */
interface ImageDefaultIconOptions extends DefaultMarkerIconOptions {
    backgroundImage: string | HTMLImageElement;
}
interface BaseIconProperties {
    strokeColor: string;
    strokeWidth: number;
    scale: number;
    label: string | null;
    labelTextColor: string | null;
    labelTextSize: number;
    labelTypeFace: string;
    labelStrokeColor: string;
    labelPosition: MarkerLabelPosition;
    /** 省略時は横書き。 */
    labelWritingMode?: string;
    infoAnchor: Offset;
    iconSize: number;
    debug: boolean;
}

type ImageSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
interface ImageIconOptions {
    iconSize?: number;
    scale?: number;
    /** 画像（iconSize × scale の正方形）に対する割合。ラベルがあってもこの基準は変わらない。 */
    anchor?: Offset;
    /** 画像に対する割合。`anchor` と同じ。 */
    infoAnchor?: Offset;
    debug?: boolean;
    /** 画像に添える文字列。書き方と既定値は `DefaultMarkerIconOptions` と同じ。 */
    label?: string | null;
    labelTextColor?: string | null;
    labelTextSize?: number;
    labelTypeFace?: string;
    labelStrokeColor?: string;
    /**
     * ラベルを画像に対してどこへ置くか。書き方は `DefaultMarkerIconOptions.labelPosition` と同じ。
     *
     * - `left` / `right` は画像の外側に置き、縦は画像の上端・中間・下端に揃える。
     * - `center` 列の `top` / `bottom` は画像の上・下の外側に置く。
     * - `"center center"`（既定）は画像の中央に重ねる。
     */
    labelPosition?: MarkerLabelPosition;
    /** ラベルの書字方向。書き方は `DefaultMarkerIconOptions.labelWritingMode` と同じ。 */
    labelWritingMode?: string;
}
/**
 * 任意の画像ソース（HTMLImageElement / HTMLCanvasElement / ImageBitmap）、または画像の URL を
 * マーカーアイコンとして使用するクラス。
 *
 * ## URL を渡したとき
 *
 * `new ImageIcon("https://…/pin.png")` は SDK が画像を読む（`GroundImageState.imageUrl` と同じ使い方）。
 *
 * - 読み終えるまでは、同じ大きさ・アンカーの透明な画像として描く（ラベルはその間も描く）。
 * - 読み終えたら、このアイコンを持つマーカーは描き直される。呼び出し側で何かする必要は無い。
 * - 同じ URL は 1 回しか読まない。別のアイコンでも、読み終えた画像を使い回す。
 * - CORS で許可された画像だけを描ける（canvas に描いてから地図へ渡すため）。許可されない、
 *   または読めない画像は透明のままになり、コンソールに 1 回警告を出す。
 *
 * Android SDK の ImageIcon に対応する実装。
 */
declare class ImageIcon extends AbstractMarkerIcon {
    /** URL で作ったときの、その URL。画像ソースで作ったときは null。 */
    readonly imageUrl: string | null;
    readonly iconSize: number;
    readonly scale: number;
    readonly debug: boolean;
    readonly label: string | null;
    readonly labelTextColor: string | null;
    readonly labelTextSize: number;
    readonly labelTypeFace: string;
    readonly labelStrokeColor: string;
    readonly labelPosition: MarkerLabelPosition;
    readonly labelWritingMode: string;
    private readonly options;
    private cachedLayout;
    private cachedTileParts;
    private readonly source;
    private urlState;
    private loadedImage;
    private settleListeners;
    constructor(image: ImageSource | string, options?: ImageIconOptions);
    /**
     * 描く画像。URL で作ったときは、読み終えるまで（または読めなかったとき）1px の透明な canvas。
     */
    get image(): ImageSource;
    private settle;
    /**
     * ビットマップに対する割合。ラベルを横や上に置くとビットマップがその側へ伸びるので、
     * 画像に対する指定値（`requestedAnchor`）をレイアウトから直す。ラベルが無ければ指定値のまま。
     */
    get anchor(): Offset;
    /** ビットマップに対する割合。`anchor` と同じく、画像に対する指定値から直す。 */
    get infoAnchor(): Offset;
    private toBitmapOffset;
    /** 画像の正方形全体を本体として、その外側（または中央）にラベルを置く。 */
    private computeLayout;
    private labelStyle;
    private labelProperties;
    private getImageIdentity;
    equals(other: unknown): boolean;
    hashCode(): number;
    toBitmapIcon(): BitmapIcon;
    /**
     * 既定のピンの SVG と同じく、アウトライン（stroke）を下に敷いてから塗りを重ねる。
     * 中心揃え（text-anchor="middle" / dominant-baseline="central" 相当）。
     */
    private drawLabel;
    /** 画像とラベル（ビットマップに対する割合）。その間の透明な部分は当たらない。 */
    private hitBounds;
}

declare enum Direction6 {
    Right = "Right",
    RightUp = "RightUp",
    LeftUp = "LeftUp",
    Left = "Left",
    LeftDown = "LeftDown",
    RightDown = "RightDown"
}
declare const Direction6Delta: Record<Direction6, {
    deltaQ: number;
    deltaR: number;
}>;

interface HexCoord {
    q: number;
    r: number;
    depth: number;
    readonly s: number;
    neighbors(): HexCoord[];
}
declare function createHexCoord({ q, r, depth, }: {
    q: number;
    r: number;
    depth?: number;
}): {
    q: number;
    r: number;
    depth: number;
    readonly s: number;
    neighbors(): HexCoord[];
};
declare function hexCoordToString(hexCoord: HexCoord): string;
declare function getNeighbors(hexCoord: HexCoord): HexCoord[];

interface HexCell {
    coord: HexCoord;
    centerLatLng: GeoPoint;
    centerXY: Offset;
    id: string;
    idPrefix(levels: number): string;
}
declare function createHexCell({ coord, centerLatLng, centerXY, id, }: {
    coord: HexCoord;
    centerLatLng: GeoPoint;
    centerXY: Offset;
    id: string;
}): HexCell;
declare function hexCellToIdPrefix(params: {
    hexCell: HexCell;
    levels: number;
}): string;

declare const Earth: Readonly<{
    /** WGS84 semi-major axis (equatorial radius) in meters. */
    RADIUS_METERS: 6378137;
    /** Equatorial circumference (2πa) in meters. */
    CIRCUMFERENCE_METERS: number;
    /** WGS84 flattening f = 1 / 298.257223563. */
    FLATTENING: number;
    /** WGS84 semi-minor axis (polar radius) b = a(1 - f) in meters. */
    SEMI_MINOR_AXIS_METERS: number;
    /** WGS84 first eccentricity squared e² = f(2 - f). */
    ECCENTRICITY_SQUARED: number;
}>;

interface Projection {
    project(position: GeoPointInterface): Offset;
    unproject(point: Offset): GeoPoint;
}

/**
 * Maximum extent of the Web Mercator projection: half the equatorial
 * circumference (πa ≈ 20037508.34 m). Projected x/y values fall within
 * ±this value.
 */
declare const WEB_MERCATOR_MAX_EXTENT_METERS: number;
/**
 * 投影が定義される緯度の端。
 *
 * Web Mercator は極で発散するので、正方形のワールドに収まる範囲で切る。
 * 世界中のタイルサーバが使っている値で、ここが `MAX_EXTENT` と一致する緯度。
 */
declare const WEB_MERCATOR_MAX_LATITUDE = 85.05112878;
declare class WebMercatorClass implements Projection {
    /**
     * 緯度経度 -> EPSG:3857 メートル。
     *
     * 入力は投影前に wrap とクランプを通す。通さないと `latitude = 90` で
     * `Math.tan()` が発散し、呼び出し側に無限大が渡る。実測では web / android の
     * 旧実装が `+90` で 238107693（有限のゴミ）を、`-90` で `-Infinity` を
     * 返していた -- 同じ式が符号で違う壊れ方をしていた。ios-sdk は最初から
     * クランプしていたので、そちらに合わせてある。
     */
    project(position: GeoPointInterface): Offset;
    /** EPSG:3857 メートル -> 緯度経度。結果は wrap して返す。 */
    unproject(point: Offset): GeoPoint;
}
declare const WebMercator: WebMercatorClass;

declare class WGS84class implements Projection {
    project(position: GeoPointInterface): Offset;
    unproject(point: Offset): GeoPoint;
}
declare const WGS84: WGS84class;

interface IdentifiedHexCell {
    id: string;
    cell: HexCell;
}
declare function createIdentifiedHexCell(id: string, cell: HexCell): IdentifiedHexCell;

interface HexGeocell {
    projection: Projection;
    baseHexSideLength: number;
    latLngToHexCoord(params: {
        position: GeoPoint;
        zoom: number;
    }): HexCoord;
    latLngToHexCell(params: {
        position: GeoPoint;
        zoom: number;
    }): HexCell;
    hexToLatLngCenter(params: {
        coord: HexCoord;
        latitude?: number;
        latHint?: number;
        zoom: number;
    }): GeoPoint;
    hexToCellId(params: {
        coord: HexCoord;
        zoom: number;
    }): string;
    hexToPolygonLatLng(params: {
        coord: HexCoord;
        latHint: number;
        zoom: number;
    }): GeoPoint[];
    enclosingCellOf(params: {
        points: MarkerState[];
        zoom: number;
    }): HexCell;
    hexCellsForPointsWithId(params: {
        points: MarkerState[];
        zoom: number;
    }): Set<IdentifiedHexCell>;
    hexDistance(params: {
        origin: HexCoord;
        dst: HexCoord;
    }): number;
    hexRange(params: {
        center: HexCoord;
        radius: number;
    }): HexCoord[];
}
declare class HexGeocellImpl implements HexGeocell {
    readonly projection: Projection;
    /** ズーム0における六角形の「辺の長さ」（m）。半径ではありません。 */
    readonly baseHexSideLength: number;
    constructor(params: {
        projection: Projection;
        baseHexSideLength?: number;
    });
    /** 緯度経度 -> 六角グリッド座標 */
    latLngToHexCoord(params: {
        position: GeoPoint;
        zoom: number;
    }): HexCoord;
    /** 緯度経度 -> HexCell（ID/中心座標など含む） */
    latLngToHexCell(params: {
        position: GeoPoint;
        zoom: number;
    }): HexCell;
    /** 六角グリッド座標 -> 中心の緯度経度 */
    hexToLatLngCenter(params: {
        coord: HexCoord;
        latitude?: number;
        latHint?: number;
        zoom: number;
    }): GeoPoint;
    /** ズームを含むユニークなセルID */
    hexToCellId(params: {
        coord: HexCoord;
        zoom: number;
    }): string;
    /** 六角形ポリゴン（6頂点）を緯度経度で返す（フラットトップ） */
    hexToPolygonLatLng(params: {
        coord: HexCoord;
        latHint: number;
        zoom: number;
    }): GeoPoint[];
    /** 複数点の重心を囲むセル */
    enclosingCellOf(params: {
        points: MarkerState[];
        zoom: number;
    }): HexCell;
    /** 複数点それぞれに対応する HexCell と元IDのセット */
    hexCellsForPointsWithId(params: {
        points: MarkerState[];
        zoom: number;
    }): Set<IdentifiedHexCell>;
    /** 六角座標距離 */
    hexDistance(params: {
        origin: HexCoord;
        dst: HexCoord;
    }): number;
    /** 半径 r の六角範囲（axial） */
    hexRange(params: {
        center: HexCoord;
        radius: number;
    }): HexCoord[];
    /** 緯度・ズームに応じて辺長を補正（ズームは 2^-zoom、緯度スケールは cos(lat) で補正） */
    private adjustedHexSideLength;
    /** 六角中心の XY を返す（フラットトップ） */
    private hexCenterXY;
    /** XY -> 六角座標（axial） */
    private pixelToHex;
    /** 連続値のaxial座標(q,r)を最も近い格子点へ丸める */
    private cubeRound;
    /** 地球曲率を考慮した重心（球面近似） */
    private computeGeographicCentroid;
    static defaultGeocell(): HexGeocell;
}

/**
 * Memory usage statistics for MarkerManager optimization
 */
interface MarkerManagerStats {
    entityCount: number;
    hasSpatialIndex: boolean;
    spatialIndexInitialized: boolean;
    estimatedMemoryKB: number;
}
declare class MarkerManager<ActualMarker> {
    readonly minMarkerCount: number;
    protected readonly geocell: HexGeocell;
    private readonly entities;
    /**
     * 空間インデックス。android-sdk / ios-sdk の `MarkerGridIndex` と同じ階層グリッド。
     *
     * 以前の六角セル + K-D 木は zoom 20 固定（セル 1 辺 約 12cm）で、マーカーがほぼ
     * 1 件ずつ別のセルに入り、何もまとめていなかった。しかもセルの集合が変わるたびに
     * 次の検索が全件の K-D 木を作り直していた。
     *
     * 足し引きはその場で索引に反映する（作り直さない）。理由は {@link MarkerGridIndex}。
     */
    private readonly gridIndex;
    private isDestroyed;
    constructor(geocell: HexGeocell, minMarkerCount?: number);
    lock(): void;
    unlock(): void;
    getEntity(id: string): MarkerEntity<ActualMarker> | null;
    hasEntity(id: string): boolean;
    removeEntity(id: string): MarkerEntity<ActualMarker> | null;
    metersPerPixel({ position, zoom, pixels, tileSize, }: {
        position: GeoPoint;
        zoom: number;
        pixels: number;
        tileSize?: number;
    }): number;
    findNearest(position: GeoPoint): MarkerEntity<ActualMarker> | null;
    private bruteForceNearest;
    registerEntity(entity: MarkerEntity<ActualMarker>): void;
    updateEntity(entity: MarkerEntity<ActualMarker>): void;
    /**
     * ドラッグできるエンティティが 1 つでもあるか。
     *
     * `MarkerState` はその場で書き換えられる（`state.draggable = true`）ので、
     * 数を持ち回らず毎回数える。数万件でも数ミリ秒で、空間インデックスの再構築よりずっと軽い。
     */
    hasDraggableEntity(): boolean;
    allEntities(): Array<MarkerEntity<ActualMarker>>;
    /** メモリ統計（概算） */
    getMemoryStats(): MarkerManagerStats;
    private estimateMemoryUsage;
    clear(): void;
    findMarkersInBounds(bounds: GeoRectBounds): Array<MarkerEntity<ActualMarker>>;
    /** マッププロバイダ切替時などに正しく破棄する */
    destroy(): void;
    static defaultManager<ActualMarker>(geocell?: HexGeocell | null, minMarkerCount?: number): MarkerManager<ActualMarker>;
}

/**
 * Strategy interface for handling marker rendering during camera changes.
 * Different map providers may have different optimal strategies for marker management.
 */
interface MarkerRenderingStrategy<ActualMarker> {
    markerManager: MarkerManager<ActualMarker>;
    clear(): void;
    onAdd(params: {
        data: MarkerState[];
        viewport: GeoRectBounds;
        renderer: MarkerOverlayRenderer<ActualMarker>;
    }): Promise<boolean>;
    onUpdate(params: {
        state: MarkerState;
        viewport: GeoRectBounds;
        renderer: MarkerOverlayRenderer<ActualMarker>;
    }): Promise<boolean>;
    /**
     * Handle camera position changes and update marker rendering accordingly.
     *
     * @param cameraPosition The new camera position
     * @param renderer The marker overlay renderer
     */
    onCameraChanged(cameraPosition: MapCameraPosition, renderer: MarkerOverlayRenderer<ActualMarker>): Promise<void>;
}

declare abstract class AbstractMarkerRenderingStrategy<ActualMarker> implements MarkerRenderingStrategy<ActualMarker> {
    /**
     * MarkerManager instance provided by dependency injection.
     * Each strategy can provide its own optimized MarkerManager implementation.
     */
    readonly markerManager: MarkerManager<ActualMarker>;
    protected readonly defaultMarkerIcon: BitmapIcon;
    constructor(
    /**
     * MarkerManager instance provided by dependency injection.
     * Each strategy can provide its own optimized MarkerManager implementation.
     */
    markerManager: MarkerManager<ActualMarker>);
    abstract onCameraChanged(cameraPosition: MapCameraPosition, renderer: MarkerOverlayRenderer<ActualMarker>): Promise<void>;
    clear(): void;
    onAdd(_params: {
        data: MarkerState[];
        viewport: GeoRectBounds;
        renderer: MarkerOverlayRenderer<ActualMarker>;
    }): Promise<boolean>;
    onUpdate(_params: {
        state: MarkerState;
        viewport: GeoRectBounds;
        renderer: MarkerOverlayRenderer<ActualMarker>;
    }): Promise<boolean>;
}

/**
 * Android ColorDefaultIcon / iOS ColorDefaultIcon の名前付きコンストラクタ引数に対応する
 * オプション群（fillColor を含む全パラメータを 1 つのオブジェクトで受ける）。
 * `labelTypeFace` は Android の Typeface / iOS の UIFont に対応する Web の font-family 文字列。
 */

interface IconLayout {
    /** マーカー本体の一辺（= iconSize * scale、Android の canvasSize）。 */
    markerSize: number;
    /** ビットマップ幅（ラベルが広い場合はマーカーより横に広がる）。 */
    bitmapWidth: number;
    /** ビットマップ高さ（= markerSize）。 */
    bitmapHeight: number;
    /** ビットマップ内でのマーカー本体の左上。 */
    markerOffsetX: number;
    markerOffsetY: number;
    /** ラベルのアウトライン幅（Android: max(1*scale, 2)）。 */
    outlineStroke: number;
    /** ラベル文字列の中心（text-anchor="middle" / dominant-baseline="central" で描く）。 */
    labelCenterX: number;
    labelCenterY: number;
    /** ラベルのアウトライン込みの幅と高さ。ラベルが無ければ 0。当たり判定に使う。 */
    labelWidth: number;
    labelHeight: number;
}

/**
 * 既定マーカーアイコンの土台。ピン形の輪郭・ラベル・寸法の計算を受け持ち、
 * 中身の塗り方だけをサブクラスに任せる。
 */
declare abstract class AbstractDefaultIcon extends AbstractMarkerIcon {
    protected readonly baseProperties: BaseIconProperties;
    private cachedLayout;
    private cachedTileParts;
    protected constructor(baseProperties: BaseIconProperties);
    /**
     * ピン先端の位置（ビットマップに対する割合）。ラベルをピンの横や上に置くと
     * ビットマップが片側へ伸びるので、固定の (0.5, 1) ではなくレイアウトから求める。
     */
    get anchor(): Offset;
    get strokeColor(): string;
    get strokeWidth(): number;
    get scale(): number;
    get label(): string | null;
    get labelTextColor(): string | null;
    get labelTextSize(): number;
    get labelTypeFace(): string;
    get labelStrokeColor(): string;
    get labelPosition(): MarkerLabelPosition;
    /** ラベルの書字方向。`"vertical-rl"` / `"vertical-lr"` で縦書き。 */
    get labelWritingMode(): string;
    get iconSize(): number;
    /**
     * 指定値はピン本体に対する割合として扱い、ビットマップに対する割合へ直して返す。
     * ラベルが中央にある限りは指定値と一致する（従来どおり）。
     */
    get infoAnchor(): Offset;
    get debug(): boolean;
    toBitmapIcon(): BitmapIcon;
    /**
     * The pin as drawn — its outline, stroke included — and the label when there
     * is one, as fractions of the bitmap. The bitmap is a square around a pin
     * about two thirds as wide, so taps beside the pin used to count.
     */
    protected hitBounds(layout: IconLayout): NonNullable<BitmapIcon["hitBounds"]>;
    hashCode(): number;
    /**
     * ピンの輪郭を避けてラベルを置く（計算は `computeIconLabelLayout`、画像アイコンと共通）。
     * アイコンは不変なので結果は 1 回だけ計算して使い回す。
     */
    protected computeLayout(): IconLayout;
    protected createSvg(layout: IconLayout, withLabel?: boolean): string;
    /**
     * ラベル描画。既定では Android drawLabel() と同じく円形部分の中心（markerSize * 0.35）へ
     * 通常ウェイト・絶対サイズで配置し（位置は computeLayout が決める）、アウトライン（stroke）を下に敷いてから塗りを重ねる。
     */
    protected createLabelSvg(layout: IconLayout): string;
    protected abstract createFillSvg(markerPath: string, markerSize: number, markerOffsetX: number, markerOffsetY: number): string;
    protected abstract getUniqueProperties(): unknown;
}

/**
 * 単色で塗る既定アイコン。`DefaultMarkerIcon` はこれの別名。
 */
declare class ColorDefaultIcon extends AbstractDefaultIcon {
    readonly fillColor: string;
    constructor(options?: DefaultMarkerIconOptions);
    copy(options?: DefaultMarkerIconOptions): ColorDefaultIcon;
    protected createFillSvg(markerPath: string): string;
    protected getUniqueProperties(): unknown;
}
/**
 * ピンの中に画像を敷く既定アイコン。
 */
declare class ImageDefaultIcon extends AbstractDefaultIcon {
    readonly backgroundImage: string | HTMLImageElement;
    constructor(options: ImageDefaultIconOptions);
    copy(options?: Partial<ImageDefaultIconOptions>): ImageDefaultIcon;
    /**
     * ロード済みの HTMLImageElement が渡された場合は Canvas で描画して PNG data URL を返す。
     * SVG data URL は「SVG as image」サンドボックスにより内部の <image href="..."> が
     * ブロックされるため、外部 URL を参照する場合は必ず Canvas パスを使用する。
     */
    toBitmapIcon(): BitmapIcon;
    private toCanvasBitmapIcon;
    protected createFillSvg(markerPath: string, markerSize: number, markerOffsetX: number, markerOffsetY: number): string;
    protected getUniqueProperties(): unknown;
    private imageSourceUrl;
}
type DefaultMarkerIcon = ColorDefaultIcon;
declare const DefaultMarkerIcon: typeof ColorDefaultIcon;
declare const createDefaultIcon: () => DefaultMarkerIcon;
declare const hashDefaultMarkerIcon: (icon: DefaultMarkerIcon) => number;

interface MarkerCapable {
    compositionMarkers(data: MarkerState[]): Promise<void>;
    updateMarker(state: MarkerState): Promise<void>;
    setOnMarkerDragStart(listener: OnMarkerEventHandler | null): void;
    setOnMarkerDrag(listener: OnMarkerEventHandler | null): void;
    setOnMarkerDragEnd(listener: OnMarkerEventHandler | null): void;
    setOnMarkerAnimateStart(listener: OnMarkerEventHandler | null): void;
    setOnMarkerAnimateEnd(listener: OnMarkerEventHandler | null): void;
    setOnMarkerClickListener(listener: OnMarkerEventHandler | null): void;
    /** Route marker animations (Drop/Bounce) to a screen-space overlay instead of geo-interpolation. */
    setMarkerAnimationOverlayHost(host: MarkerAnimationOverlayHost | null): void;
    hasMarker(state: MarkerState): boolean;
}

/** 1回の renderer 呼び出しで扱うマーカー数。android-sdk の MARKER_RENDER_BATCH_SIZE と同値。 */
declare const MARKER_RENDER_BATCH_SIZE = 500;
interface MarkerIngestionResult<ActualMarker> {
    /** タイル描画対象の集合が変化したか（タイルの再生成が要る）。 */
    tiledDataChanged: boolean;
    /** 現在タイル描画中のマーカーが1件以上あるか。 */
    hasTiledMarkers: boolean;
    /**
     * アニメーションを開始すべきエンティティ。
     *
     * android-sdk の engine は内部で `renderer.onAnimate` を直接呼ぶが、こちらは呼ばずに返す。
     * React 実装はロックの外で `Promise.all` して同時再生させる必要があるため
     * （スクリーン空間オーバーレイの `onAnimate` はアニメーション終了時に解決するので、
     * ロック内で await すると他のマーカー操作をブロックし、アニメーション同士も直列化する）。
     */
    entitiesToAnimate: MarkerEntity<ActualMarker>[];
    /**
     * Markers that were not on the map before this ingest and are now: natively
     * drawn ones whose `renderer.onAdd` returned a marker, and newly tiled ones.
     * A tiled one is on the map only once the caller has handed the tiles to the
     * map (`tiledDataChanged` is then true). The caller runs their `onAdded`.
     */
    addedStates: MarkerState[];
}
/**
 * マーカー取り込みの共有ロジック。
 *
 * 受け取った `MarkerState` の一覧を `MarkerManager` の現在状態と差分比較し、
 * `MarkerOverlayRenderer` を駆動して `MarkerManager` を更新する。
 *
 * プロバイダ固有のコントローラが差し込めるのは:
 * - 「タイル描画にするか、プロバイダのネイティブマーカーにするか」の判定（`shouldTile`）
 * - タイル済み ID の保持先（`tiledMarkerIds`）
 *
 * タイルオーバーレイそのもの（RasterLayer の state、キャッシュバスティング等）は
 * 引き続きコントローラ側の責務。
 *
 * android-sdk の `MarkerIngestionEngine.ingest` の移植。差分は上記 `entitiesToAnimate` と、
 * android-sdk が engine の外に置いているバッチ分割をこちらは engine 内に持つ点
 * （React 側は `AbstractMarkerController` に非タイル経路が別に無いため）。
 */
declare function ingestMarkers<ActualMarker>(params: {
    data: MarkerState[];
    markerManager: MarkerManager<ActualMarker>;
    renderer: MarkerOverlayRenderer<ActualMarker>;
    defaultMarkerIcon: BitmapIcon;
    tilingEnabled: boolean;
    tiledMarkerIds: Set<string>;
    shouldTile: (state: MarkerState) => boolean;
    onMarkerAdded?: (entity: MarkerEntity<ActualMarker>) => void;
}): Promise<MarkerIngestionResult<ActualMarker>>;

type SharedMutations<S> = {
    accepts(state: S): boolean;
    subscribe(listener: (state: S) => void): () => void;
};
/**
 * Per-map, per-overlay-type source of truth for overlay states.
 *
 * 変更の届け方は 3 プラットフォームで揃えてある。
 *
 * - **membership（add / remove）は debounce**。5ms の無入力窓で、イベントが来るたびに
 *   窓を延長し、件数が閾値に達したら待たずに出す。android-sdk の
 *   `debounceBatch(5ms, 100/300)`、ios-sdk の `scheduleMembership()` と同じ。
 * - **in-place 変更は sample**。1 つの state につき 1 窓 1 回、最新の値だけを配る。
 *   android-sdk の `sample(updateDebounce)`、ios-sdk の `scheduleUpdate()` と同じ。
 *
 * どちらの窓でも、コレクション自体の書き換えは同期のまま（`values()` / `get()` は常に
 * 最新）。遅らせるのは購読者・ハンドラへの通知だけ。
 */
declare class OverlayCollector<S extends {
    id: string;
}> {
    private readonly sharedMutations?;
    private readonly map;
    private readonly subs;
    private updateHandler;
    private stopSharedUpdates;
    private readonly updateSubs;
    private batchDepth;
    private batchDirty;
    private pendingAdds;
    private pendingRemoves;
    private flushTimer;
    private readonly pendingUpdates;
    private updateTimer;
    constructor(sharedMutations?: SharedMutations<S> | undefined);
    /**
     * `<Marker>` を1つマウントするたびに1回ずつ走っていた composition を、
     * android-sdk の OverlayCollector と同じ窓でまとめる。
     *
     * コレクション自体の書き換えは同期のまま（`values()` / `get()` は常に最新）で、
     * 遅らせるのは購読者への通知だけ。`applyDiff` / `replaceAll` / `clear` は
     * もともと1回しか通知しないバルク操作なので、android-sdk と同じくデバウンス対象外。
     */
    add(state: S): void;
    remove(id: string): void;
    /**
     * Applies a batch of upserts and removals with a single notification.
     * Unlike calling add()/remove() in a loop (which notifies subscribers once
     * per call and can trigger an expensive downstream re-render each time),
     * subscribers see the final state exactly once.
     */
    applyDiff(upserts: S[], removeIds: Iterable<string>): void;
    /**
     * Applies a group of collection and state mutations as one composition.
     *
     * `<Markers states={...}>` は毎レンダーで「既存 state をその場で書き換える」と
     * 「新しい id を追加し、消えた id を削除する」を同時にやる。素で走らせると:
     *
     * 1. `syncMarkerState` の代入1つごとに state の subject が発火 → `updateHandler` が
     *    1件ずつ呼ばれる（1000件なら最大1000回）
     * 2. そのあと `applyDiff` の membership 通知が1回
     *
     * つまり **membership より先に in-place 更新が飛ぶ**。まだコレクションに入っていない
     * マーカーの更新を受け取ることになり、マーカークラスタリングのように「membership を
     * 見てから作り直す」consumer が壊れる。
     *
     * batchChanges の間は:
     * - in-place 変更は `updateHandler` を呼ばず `batchDirty` を立てるだけ（サンプリング窓
     *   にも積まない）
     * - `notify()` も同じく `batchDirty` を立てるだけ
     * - 抜けるときに dirty なら `notify()` を **1回だけ**
     *
     * 結果、N件の in-place 更新 + membership 変化が購読者への通知1回に畳まれる。捨てられた
     * in-place 更新は失われない: 購読者は通知を受けて `values()` から最新の state を読み直す。
     */
    batchChanges(action: () => void): void;
    replaceAll(states: S[]): void;
    clear(): void;
    /**
     * Mirrors Android's OverlayCollector.setUpdateHandler.
     * When set, subscribes to each state's asObservable() and calls handler
     * only when the fingerprint actually changes (distinctUntilChanged) — never
     * for the value the subscription replays on registration. Membership
     * changes are delivered to subscribe() listeners, not to this handler.
     */
    setUpdateHandler(handler: ((state: S) => void) | null): void;
    values(): S[];
    get(id: string): S | undefined;
    subscribe(fn: (map: ReadonlyMap<string, S>) => void): () => void;
    private startUpdateSub;
    private stateChanged;
    /**
     * 変更を 5ms 窓にためて、窓の終わりに id ごと最新の1件だけ配る。
     *
     * debounce ではなく **sample**（最初の変更で窓を開き、以降は窓を延長しない）なのが
     * 重要で、android-sdk が `sample(updateDebounce)` を使うのと同じ理由。ドラッグは
     * 同じ state を毎フレーム書き換えるので、debounce だと指が止まるまで窓が延び続けて
     * 1回も配信されない。sample なら変更が続いている間も1窓に1回は届く。
     *
     * 以前はここが素通しで、`position` を1回書き換えるたびにプロバイダの
     * `update(state)`（＝ネイティブ SDK の再描画）が走っていた。
     */
    private scheduleUpdate;
    private cancelPendingUpdates;
    private stopUpdateSub;
    private notify;
    private notifyDebounced;
    private cancelFlushTimer;
    private notifySubscribers;
}

/**
 * Bridge between the React-side MarkerState collector and a MarkerCapable map controller.
 * Mirrors `MarkerOverlay.kt` in the Android SDK.
 *
 * Register an instance of this class with `MapOverlayRegistry` so that whenever
 * the marker collection changes, the controller's `compositionMarkers()` is called.
 */
declare class MarkerOverlay implements MapOverlayInterface<MarkerState> {
    private readonly collector;
    constructor(collector: OverlayCollector<MarkerState>);
    subscribe(fn: (data: ReadonlyMap<string, MarkerState>) => void): () => void;
    render(data: ReadonlyMap<string, MarkerState>, controller: MapViewControllerInterface): Promise<void>;
}

/**
 * Marker renderer backed by a map's marker collector.
 *
 * `MarkerRenderingStrategy` implementations (marker clustering など) only ever talk
 * to `MarkerOverlayRenderer` — the same contract `MarkerClusterStrategy.kt` uses on
 * Android — and the platform decides how the resulting markers reach the map.
 * Web では各 `react-for-*` がこのレンダラを `MarkerRenderingSupport.createMarkerRenderer`
 * から返す。コレクタから先はプロバイダ通常のマーカー経路がそのまま処理するので、
 * プロバイダごとの実装差は要らない（android-sdk / ios-sdk はネイティブのマーカー型が
 * プロバイダごとに違うため、そこで初めて実装が分かれる）。
 *
 * Add / change / remove are staged and committed as a single `applyDiff()` in
 * `onPostProcess()` — the same commit point Android uses. Notifying per marker
 * instead would re-run the provider's entire marker composition once per marker,
 * which reconstructs the tile renderer thousands of times on large datasets.
 *
 * `ActualMarker` is `MarkerState`: the collector is the "native" marker layer
 * here, so a rendered marker is identified by the state that was written to it.
 */
declare class CollectorMarkerOverlayRenderer implements MarkerOverlayRenderer<MarkerState> {
    private readonly collector;
    readonly holder: MapViewHolder<unknown, unknown> | undefined;
    animateStartListener: OnMarkerEventHandler | null;
    animateEndListener: OnMarkerEventHandler | null;
    animationOverlayHost: MarkerAnimationOverlayHost | null;
    private readonly pendingUpserts;
    private readonly pendingRemoveIds;
    /** Ids currently written to the collector, so unmount can take them all back. */
    private readonly renderedIds;
    constructor(collector: OverlayCollector<MarkerState>, holder: MapViewHolder<unknown, unknown> | undefined);
    onAdd(data: AddParams[]): Promise<(MarkerState | null)[]>;
    onChange(data: ChangeParams<MarkerState>[]): Promise<(MarkerState | null)[]>;
    onRemove(data: MarkerEntity<MarkerState>[]): Promise<void>;
    /**
     * Animation is driven by the strategy (it interpolates positions and calls
     * `onChange()` per frame), exactly as on Android — there is nothing for the
     * renderer to play back on its own.
     */
    onAnimate(_entity: MarkerEntity<MarkerState>): Promise<void>;
    onPostProcess(): Promise<void>;
    setMarkerVisible(_entity: MarkerEntity<MarkerState>, _visible: boolean): void;
    /** Drops every marker this renderer wrote. Used when the group unmounts. */
    reset(): void;
    private stage;
}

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
declare class StrategyMarkerController<ActualMarker> implements SlottedOverlayController, OverlayController<MarkerState, MarkerEntity<ActualMarker>, MarkerState> {
    readonly markerManager: MarkerManager<ActualMarker>;
    readonly zIndex: number;
    private mapCameraPosition;
    private lastKnownBounds;
    private readonly semaphore;
    private pendingStates;
    /** The ids of the last `add`, all of which the strategy has (see `add`). */
    private handed;
    dragStartListener: OnMarkerEventHandler | null;
    dragListener: OnMarkerEventHandler | null;
    dragEndListener: OnMarkerEventHandler | null;
    animateStartListener: OnMarkerEventHandler | null;
    animateEndListener: OnMarkerEventHandler | null;
    private readonly strategy;
    private readonly renderer;
    clickListener: OnMarkerEventHandler | null;
    constructor({ strategy, renderer, clickListener, }: {
        strategy: MarkerRenderingStrategy<ActualMarker>;
        renderer: MarkerOverlayRenderer<ActualMarker>;
        clickListener?: OnMarkerEventHandler | null;
    });
    /**
     * クリックを配送する。
     *
     * `clickable=false` のマーカーには配送しない。各プロバイダのクリック経路が
     * 先に弾いているが、ネイティブのクリックリスナー経由など
     * ヒットテストを通らない経路もあるため、出口でも守る。
     */
    dispatchClick(state: MarkerState): void;
    dispatchDragStart(state: MarkerState): void;
    dispatchDrag(state: MarkerState): void;
    dispatchDragEnd(state: MarkerState): void;
    dispatchAnimateStart(state: MarkerState): void;
    dispatchAnimateEnd(state: MarkerState): void;
    add(data: MarkerState[]): Promise<void>;
    update(state: MarkerState): Promise<void>;
    clear(): Promise<void>;
    getEntity(id: string): MarkerEntity<ActualMarker> | null;
    find(position: GeoPoint): MarkerEntity<ActualMarker> | null;
    /** `undefined` means the holder projects asynchronously (no sync value available). */
    private resolveSyncOffset;
    onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void>;
    destroy(): void;
    readonly kind: OverlayKind;
    hasId(id: string): boolean;
    compositionAny(data: unknown[]): Promise<void>;
    updateAny(state: unknown): Promise<void>;
    setClickListenerAny(listener: unknown): void;
    /** マーカーは別経路（`dispatchMarkerTap`）。ここでは当たらない。 */
    resolveTap(_position: GeoPointInterface): OverlayHit | null;
}

interface MarkerEventController<ActualMarker> {
    readonly controller?: StrategyMarkerController<ActualMarker>;
    readonly renderer?: MarkerOverlayRenderer<ActualMarker>;
}
/**
 * マーカー描画プラグイン（marker-clustering など）が、マップコントローラ自身に
 * プラグインのインタフェースを実装させずにレンダラ／コントローラを作るための
 * map スコープの capability。
 *
 * android-sdk の `MarkerRenderingSupport.kt` / ios-sdk の `MarkerRenderingSupport.swift`
 * と同じ契約。プロバイダが {@link MarkerRenderingSupportKey} で
 * {@link MutableMapServiceRegistry} に登録し、プラグインがそれを解決する。
 */
interface MarkerRenderingSupport<ActualMarker> {
    createMarkerRenderer(strategy: MarkerRenderingStrategy<ActualMarker>): MarkerOverlayRenderer<ActualMarker>;
    createMarkerEventController(controller: StrategyMarkerController<ActualMarker>, renderer: MarkerOverlayRenderer<ActualMarker>): MarkerEventController<ActualMarker>;
    registerMarkerEventController(controller: MarkerEventController<ActualMarker>): void;
    mapLoadedState?: {
        value: boolean;
    } | null;
    onMarkerRenderingReady?(): void;
}
/**
 * 型引数を消した {@link MarkerRenderingSupport}。レジストリのキーは 1 つなので、
 * `ActualMarker` の異なる実装を同じキーで出し入れするためにこの別名を使う。
 * ios-sdk の `AnyMarkerRenderingSupport` と同じ役割。
 */
type AnyMarkerRenderingSupport = MarkerRenderingSupport<any>;
/**
 * {@link MarkerRenderingSupport} をレジストリから引くためのキー。
 * android-sdk の `object MarkerRenderingSupportKey : MapServiceKey<MarkerRenderingSupport<*>>`、
 * ios-sdk の `enum MarkerRenderingSupportKey: MapServiceKey` に対応する。
 */
declare const MarkerRenderingSupportKey: MapServiceKey<AnyMarkerRenderingSupport>;
/**
 * web の各 `react-for-*` が登録する既定の {@link MarkerRenderingSupport}。
 *
 * android-sdk / ios-sdk ではプロバイダごとにネイティブのマーカー型が違うため実装も
 * 分かれるが、web ではクラスタ結果が `MarkerState` のままマーカーコレクタへ入り、
 * そこから先はプロバイダ通常のマーカー経路が処理する。つまり全プロバイダで同じ実装で
 * 足りるので、重複を避けてここに 1 つだけ置く。別の描画経路が要るプロバイダは、
 * 自前の {@link MarkerRenderingSupport} を登録すればよい。
 */
declare function createCollectorMarkerRenderingSupport(params: {
    collector: OverlayCollector<MarkerState>;
    holder: MapViewHolder<unknown, unknown> | undefined;
    /** 地図の準備完了状態。クラスタリング開始の合図に使う。 */
    mapLoadedState?: {
        value: boolean;
    } | null;
    /** 描画準備が整った直後に呼ばれる。初期カメラをオーバーレイへ配る等に使う。 */
    onMarkerRenderingReady?: () => void;
}): MarkerRenderingSupport<MarkerState>;

/**
 * Options for marker tiling optimization.
 *
 * When enabled, large sets of static markers can be rendered as tile overlays
 * to avoid per-marker add/update cost in native map SDKs.
 * Mirrors `MarkerTilingOptions` from `MarkerTilingOptions.kt`.
 */
interface MarkerTilingOptions {
    readonly enabled: boolean;
    readonly debugTileOverlay: boolean;
    readonly minMarkerCount: number;
    readonly cacheSize: number;
    /**
     * Per-marker icon scale multiplier applied during tile rendering.
     * `(state: MarkerState, zoom: number) => number`
     */
    readonly iconScaleCallback: ((state: MarkerState, zoom: number) => number) | null;
    /**
     * Keep one marker per cell of this many pixels, or 0 to keep them all.
     *
     * Markers a few pixels apart overlap almost completely, so thinning them is
     * a judgement about the map rather than a free optimisation — hence opt-in.
     * Tokyo's street trees are planted metres apart along a road: below street
     * level most of them sit on top of one another, and one per icon width
     * halves the tile bytes while showing the same map.
     *
     * Zero still drops markers that agree exactly — same rectangle, same icon —
     * which cannot change the tile.
     *
     * android-sdk's MarkerTilingOptions carries the same field.
     */
    readonly declutterPx: number;
}
declare namespace MarkerTilingOptions {
    const Default: MarkerTilingOptions;
    const Disabled: MarkerTilingOptions;
}

/**
 * Abstract base for marker rendering strategies that use viewport-based optimization.
 * Only markers within the current camera viewport are rendered; out-of-viewport
 * markers are tracked in the manager but not submitted to the renderer.
 * Mirrors `AbstractViewportStrategy` from `AbstractViewportStrategy.kt`.
 */
declare abstract class AbstractViewportStrategy<ActualMarker> extends AbstractMarkerRenderingStrategy<ActualMarker> {
    readonly markerManager: MarkerManager<ActualMarker>;
    constructor({ geocell, minMarkerCount, }: {
        geocell: HexGeocell;
        minMarkerCount?: number;
    });
    onAdd({ data, viewport, renderer, }: {
        data: MarkerState[];
        viewport: GeoRectBounds;
        renderer: MarkerOverlayRenderer<ActualMarker>;
    }): Promise<boolean>;
    onUpdate({ state, viewport, renderer, }: {
        state: MarkerState;
        viewport: GeoRectBounds;
        renderer: MarkerOverlayRenderer<ActualMarker>;
    }): Promise<boolean>;
    clear(): void;
}

/**
 * A hierarchical lat/lng grid used to cull the candidate set per tile without
 * scanning every marker.
 *
 * The cells are the ones {@link MarkerGrid} describes, the same ones android-sdk
 * and ios-sdk index on. What differs is the storage. Those two keep one sorted
 * array of `(cellKey << 24) | position`, which works because a `Long` has 63
 * bits and the pair needs 60. A JavaScript `number` has 53, so the pair does
 * not fit — and its bitwise operators would truncate to 32 in any case. Here
 * the position lives in the bucket instead of in the key, which needs no packing
 * at all.
 *
 * The consequence is that a level is a map of its own rather than a prefix of a
 * shared array, so each one is built when first asked for. In practice a
 * renderer asks for one or two: the level its tiles fall on, and the level its
 * declutter separation asks for.
 */
declare class GeoGridIndex<T extends {
    position: GeoPoint;
}> {
    private readonly items;
    /** Cells per level, built on demand. `level -> cellKey -> items`. */
    private readonly levels;
    /**
     * How many levels to keep built.
     *
     * A renderer settles on one or two and stays there; holding more would keep
     * a second reference to every marker for a zoom the user has left.
     */
    private static readonly LEVEL_CACHE_MAX;
    constructor(items: ReadonlyArray<T>);
    private cellsAt;
    /**
     * Items whose position falls within the given padded lat/lng bounds.
     *
     * `west` and `east` may run past ±180 or come in reversed: both callers pad
     * a tile or a click by a few pixels, and near the antimeridian that padding
     * walks off the end of the coordinate range. Comparing those numbers
     * directly means a click at 179.99° never reaches a marker at -179.99°, and
     * a reversed box iterates no cells at all and quietly returns nothing.
     */
    queryBounds(south: number, north: number, west: number, east: number): T[];
    /**
     * Walks the cells a box covers at `level`, folding columns onto the globe.
     *
     * The walk starts at the column holding `west` and runs eastward, which
     * covers a reversed or past-±180 box without a second loop.
     */
    private forEachCell;
    private static spanOf;
    private static insideTest;
    /** Whether `lng` lies within `span` degrees east of `west`. */
    private static withinLongitude;
}

/** Decodes BitmapIcon.url (a self-contained data: URL) into a drawable image, with dedup + caching. */
declare class IconImageCache {
    private readonly pixelRatio;
    /**
     * @param pixelRatio Device pixels per CSS pixel the icons will be drawn at.
     *   An SVG icon (the default pins) is rasterized at its own size times this,
     *   so a 2x tile gets a 2x icon instead of a 1x one stretched. A raster icon
     *   is used as it is: drawn at its `BitmapIcon.size`, it is as sharp as the
     *   pixels it was made with, so an app wanting 2x supplies a 2x image.
     */
    constructor(pixelRatio?: number);
    private readonly ready;
    private readonly pending;
    private readonly failed;
    private static readonly MAX_READY_ENTRIES;
    private static readonly MAX_FAILED_ENTRIES;
    get(url: string): ImageBitmap | HTMLImageElement | undefined;
    /** Decode (or return the in-flight/cached decode of) an icon image. Never throws. */
    ensure(url: string): Promise<ImageBitmap | HTMLImageElement | null>;
    private evictReadyIfNeeded;
    /**
     * An SVG drawn onto a canvas `pixelRatio` times its own size, or null when
     * there is nothing to gain (1x, a raster image) or no canvas to draw on.
     * Decoded at its own size, an SVG is a 1x bitmap like any other.
     */
    private rasterizeVector;
    private addFailed;
    private decode;
}

declare const MARKER_HIT_RADIUS_TOUCH_PX = 20;
/**
 * A mouse points at a pixel, so only what is drawn under it counts. A finger
 * covers an area and keeps the touch radius.
 */
declare const MARKER_HIT_RADIUS_MOUSE_PX = 0;
/** A marker resolved to its decoded image and tile-local draw geometry, ready for drawImage(). */
interface PreparedMarker {
    image: ImageBitmap | HTMLImageElement;
    centerNormX: number;
    centerNormY: number;
    drawW: number;
    drawH: number;
    anchorX: number;
    anchorY: number;
    /** 本体を描き終えたあとに重ねるラベル（`MarkerTileLabel`）。寸法は描画倍率を掛けたもの。 */
    label?: PreparedLabel | null;
}
/** タイル上のラベル。中心はアンカー点からのずれで持つ。 */
interface PreparedLabel {
    image: ImageBitmap | HTMLImageElement;
    centerOffsetX: number;
    centerOffsetY: number;
    drawW: number;
    drawH: number;
}

/**
 * Canvas-based tile renderer for large marker datasets.
 *
 * Mirrors Android/iOS MarkerTileRenderer: renders each marker's actual icon
 * (not a placeholder) onto Canvas tiles served via LocalTileServer, enabling
 * tens of thousands of markers without creating individual DOM elements.
 * A lat/lng grid index keeps per-tile queries proportional to the markers
 * actually near that tile instead of scanning the whole dataset.
 *
 * Also provides `findNearest()` for hit-testing click/tap events against the same
 * marker set, with an adaptive radius for touch vs. mouse input.
 */
declare class MarkerTileRenderer<T extends {
    position: GeoPoint;
    icon?: MarkerIcon | null;
}> implements TileProvider {
    private readonly items;
    readonly tileSize: number;
    readonly extraIconScale: number;
    private readonly iconScale;
    private readonly debugTileOverlay;
    /** Keep one marker per cell of this many pixels, or 0 to keep them all. */
    private readonly declutterPx;
    private readonly grid;
    private readonly icons;
    /** Device pixels per CSS pixel the icons are decoded at (and the default for requests without one). */
    readonly pixelRatio: number;
    private readonly defaultBitmapIcon;
    /** Per-instance tile output cache; each sync creates a fresh renderer instance, so no invalidation is needed. */
    private readonly tileCache;
    private readonly queryPaddingByZoom;
    constructor(items: ReadonlyArray<T>, tileSize?: number, iconScaleCallback?: (item: T, zoom: number) => number, extraIconScale?: number, debugTileOverlay?: boolean, declutterPx?: number, pixelRatio?: number);
    private bitmapIconOf;
    /**
     * タイルに描くもの。ラベルを分けて渡せるアイコンなら本体とラベル、それ以外は焼き込みの画像。
     * 当たり判定（`findHit`）はラベル込みの `bitmapIconOf` を使う。
     */
    private partsOf;
    private urlsOf;
    /** Decode every unique icon up front. Call before relying on the synchronous renderTileDataUrl() path. */
    preloadIcons(): Promise<void>;
    private tileKey;
    private ratioOf;
    private cacheTile;
    private queryCandidates;
    private queryPaddingPx;
    private prepareMarkers;
    /** Kick off (but don't await) decoding for any candidate not yet in the icon cache. */
    private warmIcons;
    private createCanvas;
    private draw;
    private drawDebugOverlay;
    private canvasToBytes;
    renderTile(req: TileRequest): Promise<Uint8Array | null>;
    /**
     * Synchronous best-effort render for APIs that require a data: URL
     * immediately (e.g. Google Maps ImageMapType.getTileUrl). Markers whose
     * icon hasn't finished decoding yet are skipped for this call and
     * decoded in the background — call `preloadIcons()` first to avoid this
     * gap on first paint.
     */
    renderTileDataUrl(req: TileRequest): string | null;
    /**
     * Serialize items + deduped icon bitmaps for transfer to the Service
     * Worker, so tiles can be rendered with OffscreenCanvas without a
     * main-thread round-trip. Icons are decoded (async) and deduplicated by
     * BitmapIcon.url so identical icons are only transferred once.
     *
     * `zoomScales` mirrors the original design: computed from a representative
     * item, since `iconScaleCallback` is usually zoom-only in practice. Items
     * whose icon could not be decoded to an ImageBitmap (SW contexts have no
     * <img>) fall back to the default icon's index rather than being dropped,
     * so they still render (as the default icon) instead of silently vanishing.
     *
     * The returned bitmaps belong to the caller, who must release them with
     * `closeSWIcons()` once they have been posted. `sendSWRegisterAndWait()`
     * already does this, so the usual one-line call site needs nothing extra.
     */
    toSWData(): Promise<{
        items: {
            lat: number;
            lng: number;
            iconIndex: number;
            labelIndex: number;
        }[];
        icons: {
            bitmap: ImageBitmap;
            anchor: {
                x: number;
                y: number;
            };
            size: {
                width: number;
                height: number;
            };
        }[];
        labels: {
            bitmap: ImageBitmap;
            centerOffset: {
                x: number;
                y: number;
            };
            size: {
                width: number;
                height: number;
            };
        }[];
        zoomScales: number[];
        extraIconScale: number;
        declutterPx: number;
    }>;
    /**
     * Find the item under `click` at the given zoom level, or the nearest one within `hitRadiusPx`.
     *
     * Use `MARKER_HIT_RADIUS_TOUCH_PX` for finger taps and `MARKER_HIT_RADIUS_MOUSE_PX`
     * for mouse/pen, or supply a custom radius. Returns `null` when nothing is close enough.
     */
    findNearest(click: GeoPoint, hitRadiusPx: number, zoom: number): T | null;
}

declare const MarkerGrid_GRID_DEPTH: typeof GRID_DEPTH;
declare const MarkerGrid_cellSize: typeof cellSize;
declare const MarkerGrid_columnWalk: typeof columnWalk;
declare const MarkerGrid_columns: typeof columns;
declare const MarkerGrid_eastwardSpan: typeof eastwardSpan;
declare const MarkerGrid_geocell: typeof geocell;
declare const MarkerGrid_latCell: typeof latCell;
declare const MarkerGrid_levelForSeparation: typeof levelForSeparation;
declare const MarkerGrid_lonCell: typeof lonCell;
declare const MarkerGrid_morton: typeof morton;
declare const MarkerGrid_mortonKeyFor: typeof mortonKeyFor;
declare const MarkerGrid_queryLevel: typeof queryLevel;
declare const MarkerGrid_rows: typeof rows;
declare const MarkerGrid_wrap: typeof wrap;
declare namespace MarkerGrid {
  export {
    MarkerGrid_GRID_DEPTH as GRID_DEPTH,
    MarkerGrid_cellSize as cellSize,
    MarkerGrid_columnWalk as columnWalk,
    MarkerGrid_columns as columns,
    MarkerGrid_eastwardSpan as eastwardSpan,
    MarkerGrid_geocell as geocell,
    MarkerGrid_latCell as latCell,
    MarkerGrid_levelForSeparation as levelForSeparation,
    MarkerGrid_lonCell as lonCell,
    MarkerGrid_morton as morton,
    MarkerGrid_mortonKeyFor as mortonKeyFor,
    MarkerGrid_queryLevel as queryLevel,
    MarkerGrid_rows as rows,
    MarkerGrid_wrap as wrap,
  };
}

/**
 * `items` back to front, stacked as markers are ({@link markerDrawOrder}):
 * a larger zIndex in front, then the one lower on screen, then the one further
 * left. Items with the same order keep their order in `items`.
 *
 * InfoBubbles are stacked with this, each as the marker it belongs to (a bubble
 * at a position as a marker with no zIndex there), so the bubble of the marker
 * in front is in front too. All bubbles stay above all markers.
 */
declare function sortByMarkerDrawOrder<T>(items: readonly T[], zIndexOf: (item: T) => number | null | undefined, positionOf: (item: T) => GeoPointInterface, headingDegrees?: number, originLongitude?: number): T[];

interface PolygonFingerPrint {
    id: number;
    strokeColor: number;
    strokeWidth: number;
    fillColor: number;
    geodesic: number;
    clickable: number;
    zIndex: number;
    points: number;
    holes: number;
    extra: number;
}
interface PolygonEvent<TExtra extends Serializable = Serializable> {
    state: PolygonState<TExtra>;
    clicked: GeoPoint;
}
type OnPolygonEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(event: PolygonEvent<TExtra>): void;
}["bivarianceHack"];
/** Receives the state whose overlay was just added to the map. See `PolygonState.onAdded`. */
type OnPolygonAddedHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: PolygonState<TExtra>): void;
}["bivarianceHack"];
/**
 * `TExtra` は `extra` の型。`createPolygonState<MyExtra>({ ... })` のように指定すると、
 * `state.extra` やクリックイベントの `state.extra` がその型で読める。省略時は `Serializable`。
 */
interface PolygonState<TExtra extends Serializable = Serializable> {
    readonly id: string;
    points: GeoPoint[];
    holes: GeoPoint[][];
    strokeColor: string;
    strokeWidth: number;
    fillColor: string;
    geodesic: boolean;
    /**
     * タップを受け取るか。`false` ならこのポリゴンはタップに対して透過し、
     * 下のオーバーレイ（無ければ地図クリック）へイベントが流れる。
     *
     * 判定はコアの `PolygonManager.find` が行うため、どのプロバイダでも同じ挙動になる。
     * fingerPrint に含めるのは、Google Maps のようにネイティブ側の `clickable` へ
     * 渡すプロバイダがあるため（CircleState と同じ）。
     */
    clickable: boolean;
    zIndex: number;
    extra: TExtra | null;
    onClick: OnPolygonEventHandler<TExtra> | null;
    /**
     * Called once each time this overlay goes from not being on the map to being on it:
     * after the map SDK's object for it has been created, or, when it is drawn in tiles,
     * after the URL template of those tiles has been handed to the map as a raster layer
     * (the tile images may still be loading then). Not called for an in-place change,
     * nor when it moves between native drawing and tiles while staying on the map;
     * called again if it is removed and added again. Clearing or destroying the map calls
     * nothing. Runs after the add has finished, never from inside the drawing code.
     *
     * Like `onClick`, it is not part of the id, fingerprint, equality or hash: replacing
     * it redraws nothing.
     */
    onAdded: OnPolygonAddedHandler<TExtra> | null;
    fingerPrint(): PolygonFingerPrint;
    copy(opts?: PolygonStateCopyParams<TExtra>): PolygonState<TExtra>;
    equals(other: unknown): boolean;
    hashCode(): number;
    asObservable(): {
        subscribe: (fn: (fp: PolygonFingerPrint) => void) => () => void;
    };
}
interface PolygonStateCopyParams<TExtra extends Serializable = Serializable> {
    points?: GeoPoint[];
    holes?: GeoPoint[][];
    id?: string | null;
    strokeColor?: string;
    strokeWidth?: number;
    fillColor?: string;
    geodesic?: boolean;
    clickable?: boolean;
    zIndex?: number;
    extra?: TExtra | null;
    onClick?: OnPolygonEventHandler<TExtra> | null;
    onAdded?: OnPolygonAddedHandler<TExtra> | null;
}
type PolygonStateParams<TExtra extends Serializable = Serializable> = {
    points: GeoPoint[];
    holes?: GeoPoint[][];
    id?: string | null;
    strokeColor?: string;
    strokeWidth?: number;
    fillColor?: string;
    geodesic?: boolean;
    clickable?: boolean;
    zIndex?: number;
    extra?: TExtra | null;
    onClick?: OnPolygonEventHandler<TExtra> | null;
    onAdded?: OnPolygonAddedHandler<TExtra> | null;
};
declare function createPolygonState<TExtra extends Serializable = Serializable>(params: PolygonStateParams<TExtra>): PolygonState<TExtra>;

interface CircleFingerPrint {
    id: number;
    center: number;
    radiusMeters: number;
    clickable: number;
    geodesic: number;
    strokeColor: number;
    strokeWidth: number;
    fillColor: number;
    zIndex: number;
    extra: number;
}
interface CircleEvent<TExtra extends Serializable = Serializable> {
    state: CircleState<TExtra>;
    clicked: GeoPoint;
}
type OnCircleEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(event: CircleEvent<TExtra>): void;
}["bivarianceHack"];
/** Receives the state whose overlay was just added to the map. See `CircleState.onAdded`. */
type OnCircleAddedHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: CircleState<TExtra>): void;
}["bivarianceHack"];
/**
 * `TExtra` は `extra` の型。`createCircleState<MyExtra>({ ... })` のように指定すると、
 * `state.extra` やクリックイベントの `state.extra` がその型で読める。省略時は `Serializable`。
 */
interface CircleState<TExtra extends Serializable = Serializable> {
    readonly id: string;
    center: GeoPoint;
    radiusMeters: number;
    geodesic: boolean;
    clickable: boolean;
    strokeColor: string;
    strokeWidth: number;
    fillColor: string;
    extra: TExtra | null;
    zIndex: number | null;
    onClick: OnCircleEventHandler<TExtra> | null;
    /**
     * Called once each time this overlay goes from not being on the map to being on it:
     * after the map SDK's object for it has been created, or, when it is drawn in tiles,
     * after the URL template of those tiles has been handed to the map as a raster layer
     * (the tile images may still be loading then). Not called for an in-place change,
     * nor when it moves between native drawing and tiles while staying on the map;
     * called again if it is removed and added again. Clearing or destroying the map calls
     * nothing. Runs after the add has finished, never from inside the drawing code.
     *
     * Like `onClick`, it is not part of the id, fingerprint, equality or hash: replacing
     * it redraws nothing.
     */
    onAdded: OnCircleAddedHandler<TExtra> | null;
    readonly revision?: number;
    readonly changedFields?: number;
    fingerPrint(): CircleFingerPrint;
    copy(opts?: CircleStateCopyParams<TExtra>): CircleState<TExtra>;
    equals(other: unknown): boolean;
    hashCode(): number;
    asObservable(): {
        subscribe: (fn: (fp: CircleFingerPrint) => void) => () => void;
    };
}
interface CircleStateCopyParams<TExtra extends Serializable = Serializable> {
    center?: GeoPoint;
    radiusMeters?: number;
    geodesic?: boolean;
    clickable?: boolean;
    strokeColor?: string;
    strokeWidth?: number;
    fillColor?: string;
    extra?: TExtra | null;
    zIndex?: number | null;
    onClick?: OnCircleEventHandler<TExtra> | null;
    onAdded?: OnCircleAddedHandler<TExtra> | null;
    id?: string | null;
}
type CircleStateParams<TExtra extends Serializable = Serializable> = {
    center: GeoPoint;
    radiusMeters: number;
    geodesic?: boolean;
    clickable?: boolean;
    strokeColor?: string;
    strokeWidth?: number;
    fillColor?: string;
    extra?: TExtra | null;
    zIndex?: number | null;
    onClick?: OnCircleEventHandler<TExtra> | null;
    onAdded?: OnCircleAddedHandler<TExtra> | null;
    id?: string | null;
};
declare function createCircleState<TExtra extends Serializable = Serializable>(params: CircleStateParams<TExtra>): CircleState<TExtra>;

interface GroundImageFingerPrint {
    id: number;
    bounds: number;
    imageUrl: number;
    opacity: number;
    tileSize: number;
    clickable: number;
    extra: number;
}
interface GroundImageEvent<TExtra extends Serializable = Serializable> {
    state: GroundImageState<TExtra>;
    clicked: GeoPoint | null;
}
type OnGroundImageEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(event: GroundImageEvent<TExtra>): void;
}["bivarianceHack"];
/** Receives the state whose overlay was just added to the map. See `GroundImageState.onAdded`. */
type OnGroundImageAddedHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: GroundImageState<TExtra>): void;
}["bivarianceHack"];
/**
 * `TExtra` は `extra` の型。`createGroundImageState<MyExtra>({ ... })` のように指定すると、
 * `state.extra` やクリックイベントの `state.extra` がその型で読める。省略時は `Serializable`。
 */
interface GroundImageState<TExtra extends Serializable = Serializable> {
    readonly id: string;
    bounds: GeoRectBounds;
    imageUrl: string;
    opacity: number;
    tileSize: number;
    /**
     * タップを受け取るか。`false` ならこのグラウンドイメージはタップに対して透過し、
     * 下のオーバーレイ（無ければ地図クリック）へイベントが流れる。
     *
     * 判定はコアの `GroundImageManager.find` が行うため、どのプロバイダでも同じ挙動になる。
     * fingerPrint に含めるのは、Google Maps のようにネイティブ側の `clickable` へ
     * 渡すプロバイダがあるため（CircleState と同じ）。
     */
    clickable: boolean;
    extra: TExtra | null;
    onClick: OnGroundImageEventHandler<TExtra> | null;
    /**
     * Called once each time this overlay goes from not being on the map to being on it:
     * after the map SDK's object for it has been created, or, when it is drawn in tiles,
     * after the URL template of those tiles has been handed to the map as a raster layer
     * (the tile images may still be loading then). Not called for an in-place change,
     * nor when it moves between native drawing and tiles while staying on the map;
     * called again if it is removed and added again. Clearing or destroying the map calls
     * nothing. Runs after the add has finished, never from inside the drawing code.
     *
     * Like `onClick`, it is not part of the id, fingerprint, equality or hash: replacing
     * it redraws nothing.
     */
    onAdded: OnGroundImageAddedHandler<TExtra> | null;
    fingerPrint(): GroundImageFingerPrint;
    copy(opts?: GroundImageStateCopyParams<TExtra>): GroundImageState<TExtra>;
    equals(other: unknown): boolean;
    hashCode(): number;
    asObservable(): {
        subscribe: (fn: (fp: GroundImageFingerPrint) => void) => () => void;
    };
}
interface GroundImageStateCopyParams<TExtra extends Serializable = Serializable> {
    bounds?: GeoRectBounds;
    imageUrl?: string;
    opacity?: number;
    tileSize?: number;
    clickable?: boolean;
    extra?: TExtra | null;
    onClick?: OnGroundImageEventHandler<TExtra> | null;
    onAdded?: OnGroundImageAddedHandler<TExtra> | null;
    id?: string | null;
}
declare const GROUND_IMAGE_DEFAULT_TILE_SIZE = 512;
declare function createGroundImageState<TExtra extends Serializable = Serializable>(params: {
    bounds: GeoRectBounds;
    imageUrl: string;
    opacity?: number;
    tileSize?: number;
    clickable?: boolean;
    id?: string | null;
    extra?: TExtra | null;
    onClick?: OnGroundImageEventHandler<TExtra> | null;
    onAdded?: OnGroundImageAddedHandler<TExtra> | null;
}): GroundImageState<TExtra>;

/**
 * Abstract base class implementing the listener-management contract of MapViewControllerInterface.
 * Concrete SDK controllers extend this and call notify*() methods when native events fire.
 *
 * Mirrors Android BaseMapViewController / iOS MapViewController (base methods).
 */
declare abstract class BaseMapViewController {
    protected cameraMoveStartCallback: OnCameraMoveHandler | null;
    protected cameraMoveCallback: OnCameraMoveHandler | null;
    protected cameraMoveEndCallback: OnCameraMoveHandler | null;
    protected mapClickCallback: OnMapEventHandler | null;
    protected mapLongClickCallback: OnMapEventHandler | null;
    protected mapInitializedCallback: OnMapInitializedHandler | null;
    private mapInitialized;
    private mapInitializedCallbackDelivered;
    private readonly overlayControllers;
    /**
     * ネイティブ SDK に直接のカメラ範囲制限 API を持たないプロバイダ（HERE/ArcGIS/MapKit/Cesium）が
     * クランプ方式で使う制限設定。ネイティブ API を持つプロバイダ（Mapbox/MapLibre/MapTiler/
     * TomTom/Google/Leaflet/OpenLayers/Azure Maps）は `setCameraRestriction` をオーバーライドして
     * 直接適用するため、この値は使わない。
     */
    private cameraRestriction;
    setCameraRestriction(restriction: CameraRestriction | null): void;
    protected hasCameraRestriction(): boolean;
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
    protected cameraRestrictionCorrection(current: MapCameraPosition): MapCameraPosition | null;
    setCameraMoveStartListener(listener: OnCameraMoveHandler | null): void;
    setCameraMoveListener(listener: OnCameraMoveHandler | null): void;
    setCameraMoveEndListener(listener: OnCameraMoveHandler | null): void;
    setMapClickListener(listener: OnMapEventHandler | null): void;
    setMapLongClickListener(listener: OnMapEventHandler | null): void;
    setMapInitializedListener(listener: OnMapInitializedHandler | null): void;
    /**
     * オーバーレイコントローラを登録する。
     *
     * 登録したコントローラには `notifyMapCameraPosition` からカメラ変更が伝播し、
     * `destroy()` で一括破棄される。android-sdk の
     * `BaseMapViewController.registerOverlayController` に対応する。
     */
    registerOverlayController(controller: OverlayControllerLike): void;
    /**
     * Replaces the polyline tiling options of this map's polyline controller.
     * See `MapViewControllerInterface.setPolylineTilingOptions`.
     */
    setPolylineTilingOptions(options: PolylineTilingOptions): void;
    /**
     * Replaces the circle tiling options of this map's circle controller.
     * See `MapViewControllerInterface.setCircleTilingOptions`.
     */
    setCircleTilingOptions(options: CircleTilingOptions): void;
    /** 登録を解除する。拡張コンポーネントのアンマウント時に呼ぶ。 */
    unregisterOverlayController(controller: OverlayControllerLike): void;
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
    mountRasterLayer(state: RasterLayerState): void;
    /** {@link mountRasterLayer} で載せたものを外す。無いものを渡しても何も起きない。 */
    unmountRasterLayer(id: string): void;
    private rasterLayerMounts;
    private styleLoadedListeners;
    /** スタイルが今載っているか。sticky: 聞かれる前に読み終わることがある。 */
    private styleLoaded;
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
    addStyleLoadedListener(block: () => void): () => void;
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
    notifyStyleLoaded(): void;
    /**
     * オーバーレイの探索順。既定は {@link CANONICAL_ORDER}。
     *
     * 種別を持たないプロバイダ（TomTom の円とグラウンドイメージはネイティブでは
     * どちらも Polygon）でも順序は同じでよい。判定はコアの Manager が行うので、
     * ネイティブの実装がどうであれ結果は他プロバイダと揃う。
     */
    protected get overlayCascadeOrder(): readonly OverlayKind[];
    /**
     * マーカーのヒットテストと配送。既定は「当たらない」。
     *
     * マーカーだけコアが既定を持たないのは、判定に画面投影が要り、プロバイダごとに
     * マーカーの実装方式（DOM 要素 / シンボルレイヤ / タイル）が違うため。
     *
     * @returns マーカーがタップを消費したら true。
     */
    protected dispatchMarkerTap(_position: GeoPoint): boolean;
    /**
     * オーバーレイ（マーカー以外）のタップを、正準順に 1 つだけ配送する。
     *
     * マーカーを含まないので、ネイティブのオーバーレイクリックリスナーから
     * 呼ぶこともできる。
     *
     * @returns 何かに当たって配送したら true。
     */
    dispatchOverlayTap(position: GeoPoint): boolean;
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
    dispatchTap(position: GeoPoint): boolean;
    /** 地図クリックをアプリへ通知する。 */
    emitMapClick(point: GeoPoint): void;
    private readonly mapClickObservers;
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
    addMapClickObserver(observer: OnMapEventHandler): () => void;
    private deliverMapClick;
    /** 地図の長押しをアプリへ通知する。 */
    emitMapLongClick(point: GeoPoint): void;
    /**
     * この種別の**主**コントローラ（最初に登録されたもの）。
     *
     * `compositionXxx` / `updateXxx` はここへ流す。クラスタリングは同じ marker 種別で
     * 追加のコントローラを登録するが、composition の受け口は最初の 1 つでよい
     * （追加分はクラスタリング側が自分で駆動する）。
     */
    protected primaryOverlayController(kind: OverlayKind): SlottedOverlayController | null;
    /** この種別に登録されたすべてのコントローラ。`hasXxx` は「どれかが持っていれば true」。 */
    protected overlayControllersOf(kind: OverlayKind): SlottedOverlayController[];
    /** `kind` のいずれかのコントローラがこの id を持っているか。`hasXxx` の既定実装。 */
    protected hasOverlay(kind: OverlayKind, id: string): boolean;
    protected compositionOverlays(kind: OverlayKind, data: unknown[]): Promise<void>;
    protected updateOverlay(kind: OverlayKind, state: unknown): Promise<void>;
    protected setOverlayClickListener(kind: OverlayKind, listener: unknown): void;
    compositionMarkers(data: MarkerState[]): Promise<void>;
    updateMarker(state: MarkerState): Promise<void>;
    hasMarker(state: MarkerState): boolean;
    compositionPolylines(data: PolylineState[]): Promise<void>;
    updatePolyline(state: PolylineState): Promise<void>;
    hasPolyline(state: PolylineState): boolean;
    /** @deprecated Use PolylineState.onClick instead. */
    setOnPolylineClickListener(listener: OnPolylineEventHandler | null): void;
    compositionPolygons(data: PolygonState[]): Promise<void>;
    updatePolygon(state: PolygonState): Promise<void>;
    hasPolygon(state: PolygonState): boolean;
    /** @deprecated Use PolygonState.onClick instead. */
    setOnPolygonClickListener(listener: OnPolygonEventHandler | null): void;
    compositionCircles(data: CircleState[]): Promise<void>;
    updateCircle(state: CircleState): Promise<void>;
    hasCircle(state: CircleState): boolean;
    /** @deprecated Use CircleState.onClick instead. */
    setOnCircleClickListener(listener: OnCircleEventHandler | null): void;
    compositionGroundImages(data: GroundImageState[]): Promise<void>;
    updateGroundImage(state: GroundImageState): Promise<void>;
    hasGroundImage(state: GroundImageState): boolean;
    /** @deprecated Use GroundImageState.onClick instead. */
    setOnGroundImageClickListener(listener: OnGroundImageEventHandler | null): void;
    compositionRasterLayers(data: RasterLayerState[]): Promise<void>;
    updateRasterLayer(state: RasterLayerState): Promise<void>;
    hasRasterLayer(state: RasterLayerState): boolean;
    protected notifyCameraMoveStart(camera: MapCameraPosition): void;
    protected notifyCameraMove(camera: MapCameraPosition): void;
    protected notifyCameraMoveEnd(camera: MapCameraPosition): void;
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
    protected applyCameraRestrictionOnIdle(camera: MapCameraPosition): boolean;
    protected notifyMapClick(point: GeoPoint): void;
    protected notifyMapLongClick(point: GeoPoint): void;
    /**
     * マップ初期化を記録し、リスナーが揃った時点で1回だけ配送する。
     *
     * プロバイダのコントローラは、React 側の effect がリスナーを張り終える前に初期化を
     * 完了させることがある（effect はマウント後に走るため）。sticky にしておくことで、
     * その隙間で初期化完了が取りこぼされるのを防ぐ。
     * android-sdk の `notifyMapInitialized` / `deliverMapInitializedCallbackIfReady` の移植。
     */
    protected notifyMapInitialized(): void;
    private deliverMapInitializedCallbackIfReady;
    /**
     * カメラ変更を登録済みオーバーレイコントローラへ伝播し、続けて利用者コールバックを呼ぶ。
     *
     * android-sdk の `notifyMapCameraPosition` に対応する。プロバイダが個別に
     * `Promise.all([...onCameraChanged])` を書く必要がなくなり、拡張機能
     * （marker-clustering 等）も自前でリスナースロットを奪わずにカメラ変更を受け取れる。
     */
    protected notifyMapCameraPosition(camera: MapCameraPosition): Promise<void>;
    destroy(): void;
}

/**
 * What a map offers the style installed on it, and the bookkeeping that
 * keeps it installed.
 *
 * One class for every provider. Everything it needs that differs per
 * backend is reached through seams every provider already fills in — the
 * service registry for what the map can do, the controller's overlay
 * controllers for mounting tiles, the controller's style-loaded listeners
 * for putting an adjustment back after a reload. Adding a provider needs
 * nothing here.
 *
 * android-sdk's `MapViewStyleEffect` and ios-sdk's `MapViewStyleHost` do the
 * same work; the shape differs because each framework owns its lifecycle
 * differently.
 */
declare class MapViewStyleHost implements MapStyleHost {
    readonly serviceRegistry: MapServiceRegistry;
    private readonly controller;
    private installation;
    private installedKey;
    private diagnosticsHandler;
    /** How many updates in a row the installed style has refused. See {@link apply}. */
    private refusedUpdates;
    constructor(serviceRegistry: MapServiceRegistry, controller: BaseMapViewController);
    /**
     * Keeps `style` installed on this map.
     *
     * Called on every render that reaches the hook, so most calls do
     * nothing. Three things have to line up and none of them is the render:
     *
     * - **A style whose key did not change must be left alone.** A style
     *   built inline in JSX is a new object on every render — which is
     *   exactly what a colour picker produces — so comparing objects would
     *   reinstall on every unrelated state change.
     * - **A changed style is usually an adjustment, not a new style.**
     *   Disposing and installing again hands the map a document and reloads
     *   it, which is the cost this whole design exists to avoid. What is
     *   installed is offered the new one first and only replaced if it
     *   refuses.
     * - **Null means take it off.** An app that stops passing a style gets
     *   the map it had before, not the one the style left behind.
     */
    apply(style: MapViewStyle | null | undefined, onDiagnostics?: ((diagnostics: readonly string[]) => void) | null): void;
    /** Takes the style off. The hook calls this when the view goes. */
    dispose(): void;
    get tileServer(): LocalTileServer;
    get vectorStyleUrl(): string | undefined;
    onStyleLoaded(block: () => void): MapStyleInstallation;
    upsertRaster(state: RasterLayerState): void;
    removeRaster(id: string): void;
    report(diagnostics: readonly string[]): void;
}

/**
 * The part of a GL-JS map that a style mutation needs.
 *
 * Structural on purpose. MapLibre GL JS, Mapbox GL JS and the MapTiler SDK
 * (which wraps MapLibre) all expose these under the same names, so one
 * applier serves three providers — and core stays free of all three, which
 * it has to be: every package in the SDK depends on core and none of them
 * should pull a renderer in with it.
 */
interface StylePatchableMap {
    /**
     * Whether the map has a style up to be changed.
     *
     * **False is not failure, and must not be reported as one.** A map with
     * no style loaded yet answers `undefined` to every `getLayer`, so
     * without this every mutation came back as one the map "cannot" make —
     * which is how an app got told "N adjustments were not applied" about a
     * map that was merely still loading, and, under the reloading policy,
     * had the adjusted document handed to it for no reason. Nothing is lost
     * by waiting: the store puts the whole set back when the style loads.
     *
     * Optional because it is read structurally off whatever map was handed
     * in; all three GL-JS-family SDKs have it.
     *
     * `boolean | void` because MapLibre answers nothing at all before the
     * style object exists — which is precisely the case this is here for,
     * so the result is read as falsy rather than compared to `false`.
     */
    isStyleLoaded?(): boolean | void;
    getLayer(id: string): unknown;
    setPaintProperty(layerId: string, name: string, value: unknown): void;
    setLayoutProperty(layerId: string, name: string, value: unknown): void;
    setFilter(layerId: string, filter?: unknown): void;
    setLayerZoomRange(layerId: string, minzoom: number, maxzoom: number): void;
    addLayer(layer: unknown, beforeId?: string): void;
    removeLayer(id: string): void;
}
/**
 * Applies style mutations to a live GL-JS map.
 *
 * The body of a provider's {@link VectorStyleMutationSupport}: a provider
 * wires this into a `StyleMutationStore` and registers that, and the three
 * MapLibre-family providers then behave identically by construction.
 *
 * @returns the mutations it could not apply. A layer the loaded style does
 *   not have, or a property the renderer rejected: the caller is told
 *   rather than left to assume the map looks the way the rules asked.
 *   Nothing is thrown — one bad property must not cost the other three
 *   hundred. Empty while the map has no style up, because then there is
 *   nothing it could not do — only something it has not done yet.
 */
declare function applyStyleMutations(map: StylePatchableMap, mutations: readonly StyleMutation[]): StyleMutation[];
/** For a message naming what would not apply. */
declare function describeStyleMutations(mutations: readonly StyleMutation[]): string;

/**
 * The attributions the map shows now: the map design's rules, then the rules
 * of the visible raster layers whose zoom range holds the tile zoom, each
 * once. Android's core `resolveMapAttributions`.
 */
declare function resolveMapAttributions(designRules: readonly AttributionRule[], rasterLayers: Iterable<RasterLayerState>, camera: MapCameraPosition): string[];

interface InfoBubbleEntry {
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

/**
 * The overlay collectors of one map. Android's core `MapViewScope`: the UI
 * layer (React, Vue, Astro) hands its components' states to these, and
 * {@link buildRegistry} connects them to the map's controller.
 *
 * `B` is the UI layer's info bubble entry: the same fields, with `content`
 * in that layer's own terms (a ReactNode, a Vue render function).
 */
declare class MapViewScope<B extends InfoBubbleEntry = InfoBubbleEntry> {
    readonly markerCollector: OverlayCollector<MarkerState<Serializable>>;
    readonly markerAnimationStore: MarkerAnimationStore;
    readonly circleCollector: OverlayCollector<CircleState<Serializable>>;
    readonly polylineCollector: OverlayCollector<PolylineState<Serializable>>;
    readonly polygonCollector: OverlayCollector<PolygonState<Serializable>>;
    readonly groundImageCollector: OverlayCollector<GroundImageState<Serializable>>;
    readonly rasterLayerCollector: OverlayCollector<RasterLayerState>;
    readonly bubbleCollector: OverlayCollector<B>;
    /**
     * A registry with a bridge overlay for every overlay type of this scope,
     * as Android's `MapViewScope.buildRegistry()`. State changes in each
     * collector go to the map's controller through the matching `*Capable`.
     */
    buildRegistry(): MapOverlayRegistry;
}

interface CircleEntity<ActualCircle> {
    circle: ActualCircle;
    readonly state: CircleState;
    readonly fingerPrint: CircleFingerPrint;
    readonly appliedRevision?: number;
}
declare const createCircleEntity: <ActualCircle>(params: {
    circle: ActualCircle;
    state: CircleState;
}) => CircleEntity<ActualCircle>;

interface CircleAddParams {
    readonly state: CircleState;
}
interface CircleChangeParams<ActualCircle> {
    readonly current: CircleEntity<ActualCircle>;
    readonly prev: CircleEntity<ActualCircle>;
}
interface CircleOverlayRenderer<ActualCircle> {
    onAdd(data: CircleAddParams[]): Promise<(ActualCircle | null)[]>;
    onChange(data: CircleChangeParams<ActualCircle>[]): Promise<(ActualCircle | null)[]>;
    onRemove(data: CircleEntity<ActualCircle>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

declare abstract class AbstractCircleOverlayRenderer<MapViewHolderType extends MapViewHolder<unknown, unknown>, ActualCircle> implements CircleOverlayRenderer<ActualCircle> {
    readonly holder: MapViewHolderType;
    constructor(holder: MapViewHolderType);
    abstract removeCircle(entity: CircleEntity<ActualCircle>): Promise<void>;
    abstract createCircle(state: CircleState): Promise<ActualCircle | null>;
    abstract updateCircleProperties(params: {
        circle: ActualCircle;
        current: CircleEntity<ActualCircle>;
        prev: CircleEntity<ActualCircle>;
    }): Promise<ActualCircle | null>;
    onAdd(data: CircleAddParams[]): Promise<(ActualCircle | null)[]>;
    onChange(data: CircleChangeParams<ActualCircle>[]): Promise<(ActualCircle | null)[]>;
    onRemove(data: CircleEntity<ActualCircle>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

interface CircleCapable {
    compositionCircles(data: CircleState[]): Promise<void>;
    updateCircle(state: CircleState): Promise<void>;
    /** @deprecated Use CircleState.onClick instead. */
    setOnCircleClickListener(listener: OnCircleEventHandler | null): void;
    hasCircle(state: CircleState): boolean;
}

/** The id of the raster layer that shows tiled circles. */
declare const CIRCLE_TILE_LAYER_ID = "mc-circle-tiles";
/** The raster layer state for tiled circles at `template`. */
declare function circleTileRasterLayerState(template: string, tileSize?: number): RasterLayerState;
/**
 * Decides which of a map's circles are drawn as tiles, keeps them registered
 * with the tile service worker, and tells the provider where the tiles are.
 * The counterpart of {@link PolygonTiler} and {@link PolylineTiler}, used the same way:
 * 1. {@link route} with the full list on every composition. It returns the ids
 *    now in tiles; the controller keeps those in its `CircleManager` (taps are
 *    resolved there, against the original circles) but gives the map SDK nothing
 *    for them, and removes any native circle it had drawn for one.
 * 2. {@link update} for an in-place change of a tiled circle, or {@link remove}
 *    when the change means it can no longer be tiled.
 * 3. {@link onTemplate} is how the tiles reach the map: a URL template to show
 *    as a raster layer, or null to remove it. A provider with a RasterLayer
 *    controller hands {@link circleTileRasterLayerState} to its `upsert`.
 *    The layer belongs to the circle band, at its bottom: over the polygons
 *    (tiled or not), under the natively drawn circles, the polylines (tiled or
 *    not) and the markers.
 *
 * The tiles draw in the order the map SDKs do: zIndex, a null one being the
 * automatic zIndex of the circle renderers (further south on top), then the
 * order given.
 */
declare class CircleTiler {
    options: CircleTilingOptions;
    onTemplate: ((template: string | null, tileSize: number) => void | Promise<void>) | null;
    private readonly shapes;
    /**
     * @param options When to tile. It may be replaced later: the next {@link route}
     *   decides again with the new value (the circles already routed stay as
     *   they are until then).
     */
    constructor(options?: CircleTilingOptions);
    /** Re-decides tiling for `data` and resolves to the ids drawn as tiles. */
    route(data: readonly CircleState[]): Promise<ReadonlySet<string>>;
    /** The states drawn as tiles, as of the last {@link route}. */
    tiledStates(): readonly CircleState[];
    isTiled(id: string): boolean;
    state(id: string): CircleState | null;
    visitStates(action: (state: CircleState) => void): void;
    /** An in-place change of a tiled circle; only the tiles it touches are redrawn. */
    update(state: CircleState): void;
    /**
     * Takes one circle out of the tiles, for a change that left it no longer
     * {@link CircleTileSet.canTile}; only the tiles it was in are redrawn. The
     * controller then hands it to the map SDK.
     */
    remove(id: string): void;
    clear(): Promise<void>;
}

interface CircleManagerInterface<ActualCircle> {
    registerEntity(entity: CircleEntity<ActualCircle>): void;
    removeEntity(id: string): CircleEntity<ActualCircle> | null;
    getEntity(id: string): CircleEntity<ActualCircle> | null;
    hasEntity(id: string): boolean;
    allEntities(): CircleEntity<ActualCircle>[];
    nativeEntities?(): CircleEntity<ActualCircle>[];
    setTiledSource?(source: CircleTiler | null): boolean;
    clear(): void;
    /**
     * The clickable circle `position` hits, or null. With `cameraPosition`, the
     * outer half of a circle's outline (`strokeWidth` CSS px at that zoom) is
     * part of it.
     */
    find(position: GeoPoint, cameraPosition?: MapCameraPosition | null): CircleEntity<ActualCircle> | null;
    updateEntity(entity: CircleEntity<ActualCircle>): void;
}
declare class CircleManager<ActualCircle> implements CircleManagerInterface<ActualCircle> {
    private readonly entities;
    private tiledSource;
    setTiledSource(source: CircleTiler | null): boolean;
    private tiledEntity;
    getEntity(id: string): CircleEntity<ActualCircle> | null;
    hasEntity(id: string): boolean;
    removeEntity(id: string): CircleEntity<ActualCircle> | null;
    registerEntity(entity: CircleEntity<ActualCircle>): void;
    updateEntity(entity: CircleEntity<ActualCircle>): void;
    allEntities(): CircleEntity<ActualCircle>[];
    nativeEntities(): CircleEntity<ActualCircle>[];
    clear(): void;
    /**
     * The clickable circle `position` hits; null when it hits none.
     *
     * A tap hits a circle when its distance from the centre (on the sphere) is
     * at most `radiusMeters` plus half the outline: `strokeWidth / 2` CSS pixels
     * at the camera's zoom, none without a camera. No finger tolerance is added:
     * a circle is an area, as a polygon is, and where small circles crowd a
     * finger's width would pick the neighbour. Circles are tested as they were
     * given, never as a tile drew them.
     *
     * Of several hits, the highest zIndex wins (a null zIndex is the automatic
     * one the renderers draw with), and of those the one whose centre is
     * nearest. A circle further in latitude than its reach is skipped before
     * the distance is computed.
     */
    find(position: GeoPoint, cameraPosition?: MapCameraPosition | null): CircleEntity<ActualCircle> | null;
}

declare abstract class CircleController<ActualCircle> implements SlottedOverlayController, OverlayController<CircleState, CircleEntity<ActualCircle>, CircleEvent> {
    readonly zIndex: number;
    readonly circleManager: CircleManagerInterface<ActualCircle>;
    readonly renderer: CircleOverlayRenderer<ActualCircle>;
    clickListener: OnCircleEventHandler | null;
    /**
     * Set by a provider that can show circle tiles (see {@link CircleTiler}).
     * Circles it tiles stay in {@link circleManager}, for taps, with no native
     * overlay: their entity's `circle` is null and the renderer never sees them.
     */
    tiler: CircleTiler | null;
    private nativeEntities;
    private unchanged;
    private tiledIds;
    private semaphore;
    private currentCameraPosition;
    constructor({ circleManager, renderer, clickListener, }: {
        circleManager: CircleManagerInterface<ActualCircle>;
        renderer: CircleOverlayRenderer<ActualCircle>;
        clickListener?: OnCircleEventHandler | null;
    });
    dispatchClick(event: CircleEvent): void;
    composition(data: CircleState[]): Promise<void>;
    has(state: CircleState): boolean;
    setOnClickListener(listener: OnCircleEventHandler | null): void;
    add(data: CircleState[]): Promise<void>;
    update(state: CircleState): Promise<void>;
    clear(): Promise<void>;
    find(position: GeoPoint): CircleEntity<ActualCircle> | null;
    onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void>;
    destroy(): void;
    readonly kind: OverlayKind;
    hasId(id: string): boolean;
    compositionAny(data: unknown[]): Promise<void>;
    updateAny(state: unknown): Promise<void>;
    setClickListenerAny(listener: unknown): void;
    resolveTap(position: GeoPointInterface): OverlayHit | null;
}

/**
 * Bridge between the React-side CircleState collector and a CircleCapable map controller.
 * Mirrors `CircleOverlay.kt` in the Android SDK.
 *
 * Register an instance of this class with `MapOverlayRegistry` so that whenever
 * the circle collection changes, the controller's `compositionCircles()` is called.
 */
declare class CircleOverlay implements MapOverlayInterface<CircleState> {
    private readonly collector;
    constructor(collector: OverlayCollector<CircleState>);
    subscribe(fn: (data: ReadonlyMap<string, CircleState>) => void): () => void;
    render(data: ReadonlyMap<string, CircleState>, controller: MapViewControllerInterface): Promise<void>;
}

/**
 * The circles of one map that are drawn as raster tiles, and their route on
 * the tile service worker. The counterpart of {@link PolygonTileSet} and
 * {@link PolylineTileSet}.
 *
 * A tile draws each circle as the map SDKs do: the ring `radiusMeters` from the
 * centre (`circleToRing`, on the sphere when `geodesic`), so its size on screen
 * doubles with each zoom level, filled, and outlined `strokeWidth` CSS pixels
 * wide at every zoom with the line centred on the ring. Where the ring is
 * round on screen to a quarter of a pixel it is drawn as an arc, else as the
 * ring's points; a circle under a pixel across is one pixel, and one under
 * 4 px across has no outline (as the polygons). The part of a circle that
 * overhangs a tile is drawn too, so it goes on in the next tile unbroken.
 *
 * In-place changes go through {@link update}; each one ends in a new template
 * (with a new version in it), reported to {@link onTemplateChanged}.
 *
 * Needs a service worker that can draw with OffscreenCanvas; {@link setCircles}
 * resolves to null without one, and the provider should draw the circles
 * itself instead.
 */
declare class CircleTileSet {
    readonly routeId: string;
    onTemplateChanged: ((template: string) => void) | null;
    private readonly shapes;
    constructor();
    /**
     * Whether a circle can be drawn in a tile. A radius that is not a positive
     * number draws nothing; a circle reaching a pole or past Web Mercator's
     * latitudes, or crossing the antimeridian, is left to the map SDK.
     */
    static canTile(state: CircleState): boolean;
    /**
     * Registers `states` (replacing whatever was registered) and resolves to
     * the URL template of their tiles, or null when no service worker can
     * draw them.
     */
    setCircles(states: readonly CircleState[]): Promise<string | null>;
    has(id: string): boolean;
    /**
     * One circle changed in place. A change of zIndex reorders the list and
     * needs {@link setCircles} instead; everything else is applied here.
     */
    update(state: CircleState): void;
    /**
     * Takes one circle out of the tiles. Its slot in the worker's list is left
     * empty, so the others keep their indices and only the tiles it was in are
     * drawn again.
     */
    remove(id: string): void;
    template(): string;
    get tileSize(): number;
    dispose(): void;
}

interface PolygonEntity<ActualPolygon> {
    readonly polygon: ActualPolygon;
    readonly state: PolygonState;
    readonly fingerPrint: PolygonFingerPrint;
}
declare const createPolygonEntity: <ActualPolygon>(params: {
    polygon: ActualPolygon;
    state: PolygonState;
}) => PolygonEntity<ActualPolygon>;

interface PolygonAddParams {
    readonly state: PolygonState;
}
interface PolygonChangeParams<ActualPolygon> {
    readonly current: PolygonEntity<ActualPolygon>;
    readonly prev: PolygonEntity<ActualPolygon>;
}
interface PolygonOverlayRenderer<ActualPolygon> {
    onAdd(data: PolygonAddParams[]): Promise<(ActualPolygon | null)[]>;
    onChange(data: PolygonChangeParams<ActualPolygon>[]): Promise<(ActualPolygon | null)[]>;
    onRemove(data: PolygonEntity<ActualPolygon>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

declare abstract class AbstractPolygonOverlayRenderer<MapViewHolderType extends MapViewHolder<unknown, unknown>, ActualPolygon> implements PolygonOverlayRenderer<ActualPolygon> {
    readonly holder: MapViewHolderType;
    constructor(holder: MapViewHolderType);
    abstract removePolygon(entity: PolygonEntity<ActualPolygon>): Promise<void>;
    abstract createPolygon(state: PolygonState): Promise<ActualPolygon | null>;
    abstract updatePolygonProperties(params: {
        polygon: ActualPolygon;
        current: PolygonEntity<ActualPolygon>;
        prev: PolygonEntity<ActualPolygon>;
    }): Promise<ActualPolygon | null>;
    /**
     * 描画に渡す直前に重なった穴を結合する。android-sdk の各 `PolygonOverlayRenderer` が持つ
     * `resolveHoles(state)` と同じ位置づけで、`Polygon.tsx` のコンポーネント段が再実行されない
     * 経路（頂点ドラッグ等での `state.holes` 差し替え）を補う。
     */
    protected resolveHoles(state: PolygonState): PolygonState;
    onAdd(data: PolygonAddParams[]): Promise<(ActualPolygon | null)[]>;
    onChange(data: PolygonChangeParams<ActualPolygon>[]): Promise<(ActualPolygon | null)[]>;
    onRemove(data: PolygonEntity<ActualPolygon>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

/**
 * Turns an outer ring plus any number of hole rings into a single ring whose
 * holes are stitched in with bridges (equivalent to mapbox/earcut's
 * `eliminateHoles`). android-sdk-core `HoleBridge.kt` and ios-sdk-core
 * `HoleBridge.swift` are the same algorithm.
 *
 * Use it with renderers that cannot express inner rings natively (TomTom's
 * plain Polygon, for instance) to fill a polygon-with-holes as one plain
 * polygon. Every hole is joined to the outer ring (or to a ring already
 * bridged) by a zero-width bridge, leaving one weakly simple polygon. The fill
 * cuts the holes out correctly, but the bridges remain as thin slits, so draw
 * the outline separately with stroke-only polygons.
 *
 * Input winding does not matter (normalized internally to CCW outer / CW
 * holes). Coordinates are treated as x = longitude, y = latitude.
 *
 * @param separation Degrees by which to offset the "outbound" and "inbound"
 *   edges of a bridge sideways. At 0 the bridge has zero width (the two edges
 *   have identical coordinates), which Android's TomTom fills as-is, but the
 *   tessellators in iOS TomTom (Orbis) and HERE treat as a self-touching ring
 *   and either break the fill or ignore the holes. A positive value yields a
 *   strictly simple ring whose holes still cut out under either fill rule (the
 *   gap is invisible on screen).
 */
declare function bridgeHolesIntoSingleRing(outer: GeoPoint[], holes: GeoPoint[][], separation?: number): GeoPoint[];
/**
 * Wrap-aware bridging.
 *
 * The standard (earcut-style) bridge searches westwards from a hole's leftmost
 * vertex, so on a world-mask-sized outer ring a bridge edge can span more than
 * 180° of longitude. Native map renderers (TomTom Orbis, HERE, …) draw such an
 * edge the "short way" (across the antimeridian), which self-intersects the
 * ring and breaks the fill. When the westward result contains an edge over
 * 180°, this mirrors the longitudes, bridges eastwards instead, and returns
 * whichever result keeps the longitude steps smaller.
 */
declare function bridgeHolesIntoSingleRingWrapAware(outer: GeoPoint[], holes: GeoPoint[][], separation?: number): GeoPoint[];

interface PolygonCapable {
    compositionPolygons(data: PolygonState[]): Promise<void>;
    updatePolygon(state: PolygonState): Promise<void>;
    /** @deprecated Use PolygonState.onClick instead. */
    setOnPolygonClickListener(listener: OnPolygonEventHandler | null): void;
    hasPolygon(state: PolygonState): boolean;
}

interface PolygonManagerInterface<ActualPolygon> {
    registerEntity(entity: PolygonEntity<ActualPolygon>): void;
    removeEntity(id: string): PolygonEntity<ActualPolygon> | null;
    getEntity(id: string): PolygonEntity<ActualPolygon> | null;
    hasEntity(id: string): boolean;
    allEntities(): PolygonEntity<ActualPolygon>[];
    clear(): void;
    find(position: GeoPoint): PolygonEntity<ActualPolygon> | null;
    updateEntity(entity: PolygonEntity<ActualPolygon>): void;
}
declare class PolygonManager<ActualPolygon> implements PolygonManagerInterface<ActualPolygon> {
    private readonly entities;
    registerEntity(entity: PolygonEntity<ActualPolygon>): void;
    updateEntity(entity: PolygonEntity<ActualPolygon>): void;
    removeEntity(id: string): PolygonEntity<ActualPolygon> | null;
    getEntity(id: string): PolygonEntity<ActualPolygon> | null;
    hasEntity(id: string): boolean;
    allEntities(): PolygonEntity<ActualPolygon>[];
    clear(): void;
    find(position: GeoPoint): PolygonEntity<ActualPolygon> | null;
    private pointInPolygonWindingNumber;
    private isLeft;
    private pointOnSegment;
    private unwrapLongitudesAround;
}

/**
 * Options for polygon tiling.
 *
 * When enabled and a map holds enough polygons, they are drawn into raster
 * tiles by the tile service worker instead of being handed to the map SDK one
 * by one. Taps are still resolved against the original shapes in
 * `PolygonManager`, so tiling changes how polygons look, never what a tap hits.
 *
 * The counterpart of {@link MarkerTilingOptions}.
 */
interface PolygonTilingOptions {
    readonly enabled: boolean;
    /** Tile once a map holds at least this many polygons… */
    readonly minPolygonCount: number;
    /** …or at least this many vertices across them, whichever comes first. */
    readonly minVertexCount: number;
}
declare namespace PolygonTilingOptions {
    const Default: PolygonTilingOptions;
    const Disabled: PolygonTilingOptions;
    /** The one place the threshold is decided; callers must not restate it. */
    function shouldUseTiles(options: PolygonTilingOptions, polygonCount: number, vertexCount: number): boolean;
}

/** The id of the raster layer that shows tiled polygons. */
declare const POLYGON_TILE_LAYER_ID = "mc-polygon-tiles";
/** The raster layer state for tiled polygons at `template`. */
declare function polygonTileRasterLayerState(template: string, tileSize?: number): RasterLayerState;
/**
 * Decides which of a map's polygons are drawn as tiles, keeps them registered
 * with the tile service worker, and tells the provider where the tiles are.
 *
 * Every provider's polygon controller uses it the same way:
 * 1. {@link route} with the full list on every composition. It returns the ids
 *    now in tiles; the controller keeps those in its `PolygonManager` (taps are
 *    resolved there, against the original shapes) but gives the map SDK nothing
 *    for them, and removes any native polygon it had drawn for one.
 * 2. {@link update} for an in-place change of a tiled polygon, or {@link remove}
 *    when the change means it can no longer be tiled.
 * 3. {@link onTemplate} is how the tiles reach the map: a URL template to show
 *    as a raster layer, or null to remove it. A provider with a RasterLayer
 *    controller hands {@link polygonTileRasterLayerState} to its `upsert`.
 */
declare class PolygonTiler {
    readonly options: PolygonTilingOptions;
    onTemplate: ((template: string | null, tileSize: number) => void | Promise<void>) | null;
    private readonly shapes;
    constructor(options?: PolygonTilingOptions);
    /** Re-decides tiling for `data` and resolves to the ids drawn as tiles. */
    route(data: readonly PolygonState[]): Promise<ReadonlySet<string>>;
    /** The states drawn as tiles, as of the last {@link route}. */
    tiledStates(): readonly PolygonState[];
    isTiled(id: string): boolean;
    /** An in-place change of a tiled polygon; only the tiles it touches are redrawn. */
    update(state: PolygonState): void;
    /**
     * Takes one polygon out of the tiles, for a change that left it no longer
     * {@link PolygonTileSet.canTile}; only the tiles it was in are redrawn. The
     * controller then hands it to the map SDK.
     */
    remove(id: string): void;
    clear(): Promise<void>;
}

declare abstract class PolygonController<ActualPolygon> implements SlottedOverlayController, OverlayController<PolygonState, PolygonEntity<ActualPolygon>, PolygonEvent> {
    readonly zIndex: number;
    readonly polygonManager: PolygonManagerInterface<ActualPolygon>;
    readonly renderer: PolygonOverlayRenderer<ActualPolygon>;
    clickListener: OnPolygonEventHandler | null;
    /**
     * Set by a provider that can show polygon tiles (see {@link PolygonTiler}).
     * Polygons it tiles stay in {@link polygonManager}, for taps, with no
     * native overlay: their entity's `polygon` is null and the renderer never
     * sees them.
     */
    tiler: PolygonTiler | null;
    private tiledIds;
    private semaphore;
    constructor({ polygonManager, renderer, clickListener, }: {
        polygonManager: PolygonManagerInterface<ActualPolygon>;
        renderer: PolygonOverlayRenderer<ActualPolygon>;
        clickListener?: OnPolygonEventHandler | null;
    });
    dispatchClick(event: PolygonEvent): void;
    composition(data: PolygonState[]): Promise<void>;
    has(state: PolygonState): boolean;
    setOnClickListener(listener: OnPolygonEventHandler | null): void;
    add(data: PolygonState[]): Promise<void>;
    update(state: PolygonState): Promise<void>;
    clear(): Promise<void>;
    find(position: GeoPoint): PolygonEntity<ActualPolygon> | null;
    onCameraChanged(_mapCameraPosition: MapCameraPosition): Promise<void>;
    destroy(): void;
    readonly kind: OverlayKind;
    hasId(id: string): boolean;
    compositionAny(data: unknown[]): Promise<void>;
    updateAny(state: unknown): Promise<void>;
    setClickListenerAny(listener: unknown): void;
    resolveTap(position: GeoPointInterface): OverlayHit | null;
}

/**
 * Bridge between the React-side PolygonState collector and a PolygonCapable map controller.
 * Mirrors `PolygonOverlay.kt` in the Android SDK.
 *
 * Register an instance of this class with `MapOverlayRegistry` so that whenever
 * the polygon collection changes, the controller's `compositionPolygons()` is called.
 */
declare class PolygonOverlay implements MapOverlayInterface<PolygonState> {
    private readonly collector;
    constructor(collector: OverlayCollector<PolygonState>);
    subscribe(fn: (data: ReadonlyMap<string, PolygonState>) => void): () => void;
    render(data: ReadonlyMap<string, PolygonState>, controller: MapViewControllerInterface): Promise<void>;
}

/**
 * Unions overlapping hole rings in a planar lon/lat coordinate space, with no
 * external geometry library.
 *
 * android-sdk (`PolygonHoleUnion.kt`) and ios-sdk have the equivalent port of
 * this implementation — no platform uses an external geometry library. Instead
 * of a Boolean-op sweep line, this builds the planar arrangement of all hole
 * edges (splitting them at every intersection), keeps only the sub-edges that
 * lie on the outer boundary of the union — those with the union interior on
 * exactly one side, decided by point-in-polygon coverage — and chains them back
 * into rings.
 *
 * Notes:
 * - Planar geometry (not geodesic). For very large polygons or near the poles,
 *   results may differ from spherical expectations.
 * - Any failure falls back to returning the rings unchanged.
 */
declare function unionHoleRings(holes: GeoPoint[][]): GeoPoint[][];
/** Unions overlapping hole rings and returns a copied PolygonState when changed. */
declare function unionHoles(state: PolygonState): PolygonState;
/** Alias: in-place mutation variant. */
declare function unionHolesInPlace(state: PolygonState): PolygonState;
/**
 * 描画直前に穴のユニオンを保証する（レンダラ段）。
 *
 * android-sdk / ios-sdk は穴のユニオンを 2 段構えで適用している:
 *   1. コンポーネント層（`PolygonComponent.kt` / `MapViewContent.swift` の `Polygon`）が
 *      state 1 インスタンスにつき 1 回 `unionHolesInPlace()` を呼ぶ。
 *   2. 各プロバイダの `PolygonOverlayRenderer` がジオメトリ組み立て時に `resolveHoles()` を通す。
 *
 * 2 が要るのは、頂点ドラッグのように後から `state.holes` が差し替わる経路では 1 が
 * 再実行されないため（`Polygon.tsx` の union は `[state]` 依存で、holes 差し替えでは走らない）。
 *
 * `state` は変更せず、必要なときだけコピーを返す。PolygonManager が保持する state は
 * 未ユニオンのままにしておき、ヒットテストは元の穴リングで行う（android-sdk と同じ）。
 */
declare function resolveHoles(state: PolygonState): PolygonState;

/**
 * Google's Encoded Polyline Algorithm Format, with the precision as a parameter.
 *
 * Each coordinate is rounded to `10^-precision` degrees, stored as the
 * difference from the previous one, and written as base-64 variable-length
 * groups. 5 is Google's own precision (about 1 m); 6 (about 0.1 m, "polyline6")
 * is what the polygon tiles use, so a building's corners survive the trip.
 *
 * Coordinates go in and come out as a flat `[lat, lng, lat, lng, ...]`, the
 * order the format itself uses.
 */
declare function encodePolyline(latLngs: ArrayLike<number>, precision?: number): string;
declare function decodePolyline(encoded: string, precision?: number): number[];

/**
 * The polygons of one map that are drawn as raster tiles, and their route on
 * the tile service worker.
 *
 * Provider-independent: a provider decides which polygons to tile
 * ({@link PolygonTilingOptions.shouldUseTiles}, {@link PolygonTileSet.canTile}),
 * hands them to {@link setPolygons}, and shows the returned URL template as a
 * raster layer. In-place changes go through {@link update}; each one ends in a
 * new template (the version in it is what makes the map ask again), reported
 * to {@link onTemplateChanged}. Tiles the change did not touch are still cached
 * by the worker and come back without being redrawn.
 *
 * Needs a service worker that can draw with OffscreenCanvas; {@link setPolygons}
 * resolves to null without one, and the provider should draw the polygons
 * itself instead.
 */
declare class PolygonTileSet {
    readonly routeId: string;
    onTemplateChanged: ((template: string) => void) | null;
    private readonly shapes;
    constructor();
    /**
     * Whether a polygon can be drawn in a tile. Geodesic edges are curves the
     * tile does not trace, and a ring spanning half the world or more crosses
     * the antimeridian; the map SDK draws both.
     */
    static canTile(state: PolygonState): boolean;
    static vertexCount(states: readonly PolygonState[]): number;
    /**
     * Registers `states` (replacing whatever was registered) and resolves to
     * the URL template of their tiles, or null when no service worker can
     * draw them.
     */
    setPolygons(states: readonly PolygonState[]): Promise<string | null>;
    has(id: string): boolean;
    /**
     * One polygon changed in place. A change of zIndex reorders the list and
     * needs {@link setPolygons} instead; everything else is applied here.
     */
    update(state: PolygonState): void;
    /**
     * Takes one polygon out of the tiles. Its slot in the worker's list is
     * left empty, so the others keep their indices and only the tiles it was
     * in are drawn again.
     */
    remove(id: string): void;
    template(): string;
    get tileSize(): number;
    dispose(): void;
}

interface RectangleEvent<TExtra extends Serializable = Serializable> {
    state: RectangleState<TExtra>;
    /** Where it was tapped, already wrapped into [-180, 180] by the polygon event. */
    clicked: GeoPoint;
}
type OnRectangleEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(event: RectangleEvent<TExtra>): void;
}["bivarianceHack"];
/** Receives the state whose rectangle was just added to the map. */
type OnRectangleAddedHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: RectangleState<TExtra>): void;
}["bivarianceHack"];
/**
 * A rectangle between two corners: edges along a meridian and a parallel.
 *
 * Unlike a polygon made from the corners once, the rectangle keeps its
 * `bounds`: assign new bounds and the rectangle on the map changes shape in
 * place, which is what an area being chosen by dragging two markers needs.
 *
 * A rectangle whose east edge is west of its west edge crosses the 180th
 * meridian and is drawn the short way across it. Empty bounds draw nothing.
 *
 * It is drawn as a polygon, so it sits where polygons sit among the overlays
 * and is tiled with them. Mirrors android-sdk's `RectangleState`.
 */
interface RectangleState<TExtra extends Serializable = Serializable> {
    readonly id: string;
    /**
     * The corners. A copy is kept and a copy is returned: extending the bounds
     * that were assigned does not change the rectangle; assign them again.
     */
    bounds: GeoRectBounds;
    strokeColor: string;
    strokeWidth: number;
    fillColor: string;
    /** Whether taps stop here; `false` lets them through, as for a polygon. */
    clickable: boolean;
    zIndex: number;
    extra: TExtra | null;
    onClick: OnRectangleEventHandler<TExtra> | null;
    /** Called as `PolygonState.onAdded` is, with this rectangle. */
    onAdded: OnRectangleAddedHandler<TExtra> | null;
    /**
     * Copies this state, carrying every property over unless overridden. As for
     * the other states, `id` is recomputed unless one is passed.
     */
    copy(opts?: RectangleStateCopyParams<TExtra>): RectangleState<TExtra>;
    equals(other: unknown): boolean;
    hashCode(): number;
}
interface RectangleStateParams<TExtra extends Serializable = Serializable> {
    bounds: GeoRectBounds;
    id?: string | null;
    strokeColor?: string;
    strokeWidth?: number;
    fillColor?: string;
    clickable?: boolean;
    zIndex?: number;
    extra?: TExtra | null;
    onClick?: OnRectangleEventHandler<TExtra> | null;
    onAdded?: OnRectangleAddedHandler<TExtra> | null;
}
type RectangleStateCopyParams<TExtra extends Serializable = Serializable> = Partial<RectangleStateParams<TExtra>>;
declare function createRectangleState<TExtra extends Serializable = Serializable>(params: RectangleStateParams<TExtra>): RectangleState<TExtra>;

interface PolylineEntity<ActualPolyline> {
    readonly polyline: ActualPolyline;
    readonly state: PolylineState;
    readonly fingerPrint: PolylineFingerPrint;
    readonly bounds: GeoRectBounds;
}
declare function createPolylineEntity<ActualPolyline>(params: {
    polyline: ActualPolyline;
    state: PolylineState;
}): PolylineEntity<ActualPolyline>;

interface PolylineAddParams {
    readonly state: PolylineState;
}
interface PolylineChangeParams<ActualPolyline> {
    readonly current: PolylineEntity<ActualPolyline>;
    readonly prev: PolylineEntity<ActualPolyline>;
}
interface PolylineOverlayRenderer<ActualPolyline> {
    onAdd(data: PolylineAddParams[]): Promise<(ActualPolyline | null)[]>;
    onChange(data: PolylineChangeParams<ActualPolyline>[]): Promise<(ActualPolyline | null)[]>;
    onRemove(data: PolylineEntity<ActualPolyline>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

declare abstract class AbstractPolylineOverlayRenderer<MapViewHolderType extends MapViewHolder<unknown, unknown>, ActualPolyline> implements PolylineOverlayRenderer<ActualPolyline> {
    readonly holder: MapViewHolderType;
    constructor(holder: MapViewHolderType);
    abstract createPolyline(state: PolylineState): Promise<ActualPolyline | null>;
    abstract updatePolylineProperties(params: {
        polyline: ActualPolyline;
        current: PolylineEntity<ActualPolyline>;
        prev: PolylineEntity<ActualPolyline>;
    }): Promise<ActualPolyline | null>;
    abstract removePolyline(entity: PolylineEntity<ActualPolyline>): Promise<void>;
    onAdd(data: PolylineAddParams[]): Promise<(ActualPolyline | null)[]>;
    onChange(data: PolylineChangeParams<ActualPolyline>[]): Promise<(ActualPolyline | null)[]>;
    onRemove(data: PolylineEntity<ActualPolyline>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

interface PolylineCapable {
    compositionPolylines(data: PolylineState[]): Promise<void>;
    updatePolyline(state: PolylineState): Promise<void>;
    /** @deprecated Use PolylineState.onClick instead. */
    setOnPolylineClickListener(listener: OnPolylineEventHandler | null): void;
    hasPolyline(state: PolylineState): boolean;
}

interface PolylineHitResult<ActualPolyline> {
    readonly entity: PolylineEntity<ActualPolyline>;
    readonly closestPoint: GeoPoint;
}
interface PolylineManagerInterface<ActualPolyline> {
    registerEntity(entity: PolylineEntity<ActualPolyline>): void;
    removeEntity(id: string): PolylineEntity<ActualPolyline> | null;
    getEntity(id: string): PolylineEntity<ActualPolyline> | null;
    hasEntity(id: string): boolean;
    allEntities(): PolylineEntity<ActualPolyline>[];
    clear(): void;
    updateEntity(entity: PolylineEntity<ActualPolyline>): void;
    find(position: GeoPoint, cameraPosition?: MapCameraPosition | null): PolylineHitResult<ActualPolyline> | null;
}
declare class PolylineManager<ActualPolyline> implements PolylineManagerInterface<ActualPolyline> {
    private readonly entities;
    private readonly boxes;
    registerEntity(entity: PolylineEntity<ActualPolyline>): void;
    updateEntity(entity: PolylineEntity<ActualPolyline>): void;
    removeEntity(id: string): PolylineEntity<ActualPolyline> | null;
    getEntity(id: string): PolylineEntity<ActualPolyline> | null;
    hasEntity(id: string): boolean;
    allEntities(): PolylineEntity<ActualPolyline>[];
    clear(): void;
    /**
     * The clickable polyline nearest to `position` that `position` hits, and the
     * point on it nearest to `position`; null when it hits none.
     *
     * A tap hits a line when it is within the size of a finger
     * (`TAP_TOLERANCE_PX`) of the line's edge: of its centre line plus half its
     * `strokeWidth`, both in CSS pixels at the camera's zoom. Lines are tested
     * as they were given (geodesic ones along the geodesic), never as a tile
     * drew them. A line whose bounding box, grown by that distance, does not
     * hold the tap is skipped without looking at its segments.
     */
    find(position: GeoPoint, cameraPosition?: MapCameraPosition | null): PolylineHitResult<ActualPolyline> | null;
    /**
     * Whether `position` is within `thresholdMeters` of the line's bounding box.
     * Generous on purpose (it only skips work): a false "maybe" costs a segment
     * test, a false "no" would lose a hit.
     */
    private mayHit;
    private boxOf;
}

/** The id of the raster layer that shows tiled polylines. */
declare const POLYLINE_TILE_LAYER_ID = "mc-polyline-tiles";
/** The raster layer state for tiled polylines at `template`. */
declare function polylineTileRasterLayerState(template: string, tileSize?: number): RasterLayerState;
/**
 * Decides which of a map's polylines are drawn as tiles, keeps them registered
 * with the tile service worker, and tells the provider where the tiles are.
 * The counterpart of {@link PolygonTiler}, used the same way:
 * 1. {@link route} with the full list on every composition. It returns the ids
 *    now in tiles; the controller keeps those in its `PolylineManager` (taps are
 *    resolved there, against the original paths) but gives the map SDK nothing
 *    for them, and removes any native polyline it had drawn for one.
 * 2. {@link update} for an in-place change of a tiled polyline, or {@link remove}
 *    when the change means it can no longer be tiled.
 * 3. {@link onTemplate} is how the tiles reach the map: a URL template to show
 *    as a raster layer, or null to remove it. A provider with a RasterLayer
 *    controller hands {@link polylineTileRasterLayerState} to its `upsert`.
 *    The layer belongs to the polyline band: over the circles, under the
 *    natively drawn polylines and the markers.
 */
declare class PolylineTiler {
    options: PolylineTilingOptions;
    onTemplate: ((template: string | null, tileSize: number) => void | Promise<void>) | null;
    private readonly shapes;
    /**
     * @param options When to tile. It may be replaced later: the next {@link route}
     *   decides again with the new value (the polylines already routed stay as
     *   they are until then).
     */
    constructor(options?: PolylineTilingOptions);
    /** Re-decides tiling for `data` and resolves to the ids drawn as tiles. */
    route(data: readonly PolylineState[]): Promise<ReadonlySet<string>>;
    /** The states drawn as tiles, as of the last {@link route}. */
    tiledStates(): readonly PolylineState[];
    isTiled(id: string): boolean;
    /** An in-place change of a tiled polyline; only the tiles it touches are redrawn. */
    update(state: PolylineState): void;
    /**
     * Takes one polyline out of the tiles, for a change that left it no longer
     * {@link PolylineTileSet.canTile}; only the tiles it was in are redrawn. The
     * controller then hands it to the map SDK.
     */
    remove(id: string): void;
    clear(): Promise<void>;
}

declare abstract class PolylineController<ActualPolyline> implements SlottedOverlayController, OverlayController<PolylineState, PolylineEntity<ActualPolyline>, PolylineEvent> {
    readonly zIndex: number;
    readonly polylineManager: PolylineManagerInterface<ActualPolyline>;
    readonly renderer: PolylineOverlayRenderer<ActualPolyline>;
    clickListener: OnPolylineEventHandler | null;
    /**
     * Set by a provider that can show polyline tiles (see {@link PolylineTiler}).
     * Polylines it tiles stay in {@link polylineManager}, for taps, with no
     * native overlay: their entity's `polyline` is null and the renderer never
     * sees them.
     */
    tiler: PolylineTiler | null;
    private tiledIds;
    private semaphore;
    private currentCameraPosition;
    constructor({ polylineManager, renderer, clickListener, }: {
        polylineManager: PolylineManagerInterface<ActualPolyline>;
        renderer: PolylineOverlayRenderer<ActualPolyline>;
        clickListener?: OnPolylineEventHandler | null;
    });
    dispatchClick(event: PolylineEvent): void;
    composition(data: PolylineState[]): Promise<void>;
    has(state: PolylineState): boolean;
    setOnClickListener(listener: OnPolylineEventHandler | null): void;
    add(data: PolylineState[]): Promise<void>;
    update(state: PolylineState): Promise<void>;
    clear(): Promise<void>;
    find(position: GeoPoint): PolylineEntity<ActualPolyline> | null;
    findWithClosestPoint(position: GeoPoint): PolylineHitResult<ActualPolyline> | null;
    onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void>;
    destroy(): void;
    readonly kind: OverlayKind;
    hasId(id: string): boolean;
    compositionAny(data: unknown[]): Promise<void>;
    updateAny(state: unknown): Promise<void>;
    setClickListenerAny(listener: unknown): void;
    /**
     * ポリラインだけ配送座標がタップ点ではない。**線上の最近傍点**を返す。
     * 線の上をきっかりタップすることはないので、タップ点をそのまま返すと
     * 線から外れた座標がアプリへ渡る。3 プラットフォーム共通の既存契約。
     */
    resolveTap(position: GeoPointInterface): OverlayHit | null;
}

/**
 * Bridge between the React-side PolylineState collector and a PolylineCapable map controller.
 * Mirrors `PolylineOverlay.kt` in the Android SDK.
 *
 * Register an instance of this class with `MapOverlayRegistry` so that whenever
 * the polyline collection changes, the controller's `compositionPolylines()` is called.
 */
declare class PolylineOverlay implements MapOverlayInterface<PolylineState> {
    private readonly collector;
    constructor(collector: OverlayCollector<PolylineState>);
    subscribe(fn: (data: ReadonlyMap<string, PolylineState>) => void): () => void;
    render(data: ReadonlyMap<string, PolylineState>, controller: MapViewControllerInterface): Promise<void>;
}

/**
 * The polylines of one map that are drawn as raster tiles, and their route on
 * the tile service worker. The counterpart of {@link PolygonTileSet}.
 *
 * A tile draws each polyline as one open path, `strokeWidth` CSS pixels wide
 * whatever the zoom, with round caps and joins, and draws the part of a line
 * that overhangs the tile too, so a line crossing a tile edge continues in the
 * next tile at the same place and width. A line shorter than a pixel at a zoom
 * is drawn as a dot as wide as the line.
 *
 * In-place changes go through {@link update}; each one ends in a new template
 * (with a new version in it), reported to {@link onTemplateChanged}.
 *
 * Needs a service worker that can draw with OffscreenCanvas; {@link setPolylines}
 * resolves to null without one, and the provider should draw the polylines
 * itself instead.
 */
declare class PolylineTileSet {
    readonly routeId: string;
    onTemplateChanged: ((template: string) => void) | null;
    private readonly shapes;
    constructor();
    /**
     * Whether a polyline can be drawn in a tile. Geodesic segments are curves
     * the tile does not trace, a line spanning half the world or more crosses
     * the antimeridian, and a single point is not a line; the map SDK draws
     * all of them.
     */
    static canTile(state: PolylineState): boolean;
    static vertexCount(states: readonly PolylineState[]): number;
    /**
     * Registers `states` (replacing whatever was registered) and resolves to
     * the URL template of their tiles, or null when no service worker can
     * draw them.
     */
    setPolylines(states: readonly PolylineState[]): Promise<string | null>;
    has(id: string): boolean;
    /**
     * One polyline changed in place. A change of zIndex reorders the list and
     * needs {@link setPolylines} instead; everything else is applied here.
     */
    update(state: PolylineState): void;
    /**
     * Takes one polyline out of the tiles. Its slot in the worker's list is
     * left empty, so the others keep their indices and only the tiles it was
     * in are drawn again.
     */
    remove(id: string): void;
    template(): string;
    get tileSize(): number;
    dispose(): void;
}

interface GroundImageEntity<ActualGroundImage> {
    readonly groundImage: ActualGroundImage;
    readonly state: GroundImageState;
    readonly fingerPrint: GroundImageFingerPrint;
}
declare const createGroundImageEntity: <ActualGroundImage>(params: {
    groundImage: ActualGroundImage;
    state: GroundImageState;
}) => GroundImageEntity<ActualGroundImage>;

interface GroundImageAddParams {
    readonly state: GroundImageState;
}
interface GroundImageChangeParams<ActualGroundImage> {
    readonly current: GroundImageEntity<ActualGroundImage>;
    readonly prev: GroundImageEntity<ActualGroundImage>;
}
interface GroundImageOverlayRenderer<ActualGroundImage> {
    onAdd(data: GroundImageAddParams[]): Promise<(ActualGroundImage | null)[]>;
    onChange(data: GroundImageChangeParams<ActualGroundImage>[]): Promise<(ActualGroundImage | null)[]>;
    onRemove(data: GroundImageEntity<ActualGroundImage>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

declare abstract class AbstractGroundImageOverlayRenderer<MapViewHolderType extends MapViewHolder<unknown, unknown>, ActualGroundImage> implements GroundImageOverlayRenderer<ActualGroundImage> {
    readonly holder: MapViewHolderType;
    constructor(holder: MapViewHolderType);
    abstract createGroundImage(state: GroundImageState): Promise<ActualGroundImage | null>;
    abstract updateGroundImageProperties(params: {
        groundImage: ActualGroundImage;
        current: GroundImageEntity<ActualGroundImage>;
        prev: GroundImageEntity<ActualGroundImage>;
    }): Promise<ActualGroundImage | null>;
    abstract removeGroundImage(entity: GroundImageEntity<ActualGroundImage>): Promise<void>;
    onAdd(data: GroundImageAddParams[]): Promise<(ActualGroundImage | null)[]>;
    onChange(data: GroundImageChangeParams<ActualGroundImage>[]): Promise<(ActualGroundImage | null)[]>;
    onRemove(data: GroundImageEntity<ActualGroundImage>[]): Promise<void>;
    onPostProcess(): Promise<void>;
}

interface GroundImageCapable {
    compositionGroundImages(data: GroundImageState[]): Promise<void>;
    updateGroundImage(state: GroundImageState): Promise<void>;
    /** @deprecated Use GroundImageState.onClick instead. */
    setOnGroundImageClickListener(listener: OnGroundImageEventHandler | null): void;
    hasGroundImage(state: GroundImageState): boolean;
}

interface GroundImageManagerInterface<ActualGroundImage> {
    registerEntity(entity: GroundImageEntity<ActualGroundImage>): void;
    removeEntity(id: string): GroundImageEntity<ActualGroundImage> | null;
    getEntity(id: string): GroundImageEntity<ActualGroundImage> | null;
    hasEntity(id: string): boolean;
    allEntities(): GroundImageEntity<ActualGroundImage>[];
    clear(): void;
    updateEntity(entity: GroundImageEntity<ActualGroundImage>): void;
    find(position: GeoPoint): GroundImageEntity<ActualGroundImage> | null;
}
declare class GroundImageManager<ActualGroundImage> implements GroundImageManagerInterface<ActualGroundImage> {
    private readonly entities;
    registerEntity(entity: GroundImageEntity<ActualGroundImage>): void;
    updateEntity(entity: GroundImageEntity<ActualGroundImage>): void;
    removeEntity(id: string): GroundImageEntity<ActualGroundImage> | null;
    getEntity(id: string): GroundImageEntity<ActualGroundImage> | null;
    hasEntity(id: string): boolean;
    allEntities(): GroundImageEntity<ActualGroundImage>[];
    clear(): void;
    find(position: GeoPoint): GroundImageEntity<ActualGroundImage> | null;
}

declare abstract class GroundImageController<ActualGroundImage> implements SlottedOverlayController, OverlayController<GroundImageState, GroundImageEntity<ActualGroundImage>, GroundImageEvent> {
    readonly zIndex: number;
    readonly groundImageManager: GroundImageManagerInterface<ActualGroundImage>;
    readonly renderer: GroundImageOverlayRenderer<ActualGroundImage>;
    clickListener: OnGroundImageEventHandler | null;
    private semaphore;
    constructor({ groundImageManager, renderer, clickListener, }: {
        groundImageManager: GroundImageManagerInterface<ActualGroundImage>;
        renderer: GroundImageOverlayRenderer<ActualGroundImage>;
        clickListener?: OnGroundImageEventHandler | null;
    });
    dispatchClick(event: GroundImageEvent): void;
    composition(data: GroundImageState[]): Promise<void>;
    has(state: GroundImageState): boolean;
    setOnClickListener(listener: OnGroundImageEventHandler | null): void;
    add(data: GroundImageState[]): Promise<void>;
    update(state: GroundImageState): Promise<void>;
    clear(): Promise<void>;
    find(position: GeoPoint): GroundImageEntity<ActualGroundImage> | null;
    onCameraChanged(_mapCameraPosition: MapCameraPosition): Promise<void>;
    destroy(): void;
    readonly kind: OverlayKind;
    hasId(id: string): boolean;
    compositionAny(data: unknown[]): Promise<void>;
    updateAny(state: unknown): Promise<void>;
    setClickListenerAny(listener: unknown): void;
    resolveTap(position: GeoPointInterface): OverlayHit | null;
}

/**
 * Bridge between the React-side GroundImageState collector and a GroundImageCapable map controller.
 * Mirrors `GroundImageOverlay.kt` in the Android SDK.
 *
 * Register an instance of this class with `MapOverlayRegistry` so that whenever
 * the ground image collection changes, the controller's `compositionGroundImages()` is called.
 */
declare class GroundImageOverlay implements MapOverlayInterface<GroundImageState> {
    private readonly collector;
    constructor(collector: OverlayCollector<GroundImageState>);
    subscribe(fn: (data: ReadonlyMap<string, GroundImageState>) => void): () => void;
    render(data: ReadonlyMap<string, GroundImageState>, controller: MapViewControllerInterface): Promise<void>;
}

/** 「この宛先へのリクエストにはこのヘッダを載せる」という 1 件の規則。 */
interface RasterHeaderRule {
    /** 適用先ホスト（小文字化済み）。 */
    readonly host: string;
    /** 適用先ポート。URL に明示が無ければ `null`。 */
    readonly port: number | null;
    /** 追加ヘッダ。 */
    readonly extraHeaders: Record<string, string>;
}
/** プロバイダがラスタタイル要求に何を載せられるか。 */
interface RasterHeaderSupport {
    /** ログに出す表示名。 */
    readonly provider: string;
    /** `extraHeaders` をタイル要求に載せられるか。 */
    readonly extraHeaders: boolean;
}
/**
 * ラスタレイヤの `extraHeaders` を、**宛先ホスト単位**で管理する。
 *
 * ## 何のためにあるか
 *
 * 地図ライブラリのリクエスト書き換えフック（maplibre-gl / mapbox-gl / azure-maps の
 * `transformRequest`、ArcGIS の `esriConfig.request.interceptors`）は、**URL しか
 * 受け取らない**。どのラスタレイヤの要求なのかはフック側からは分からないので、
 * 「この URL ならこのヘッダ」という対応表を外に置いておく必要がある。
 *
 * 自分でタイルを取りに行くプロバイダ（Leaflet / OpenLayers / Cesium）は
 * `RasterLayerState` を直接持っているので、この表は使わない。
 *
 * ## なぜホスト単位か
 *
 * `transformRequest` は**地図 1 つにつき 1 つ**で、ベースマップのスタイル・
 * ベクタタイル・スプライトの取得もすべて通る。無条件にヘッダを載せると、
 * ラスタレイヤ用の認証ヘッダが**ベースマップの配信元にも送られる**。
 * 宛先ホストで絞れば、そのラスタタイルを配信しているサーバ宛だけに載る。
 *
 * android-sdk / ios-sdk の `RasterHeaderRuleSet` と同じ構造・同じ意味論。
 * ネイティブ側はフックが**プロセス全体に 1 つ**しかないためさらに事情が厳しいが、
 * 絞る理由そのものは同じ。
 *
 * ## userAgent がここに無い理由
 *
 * ブラウザでは User-Agent が fetch/XHR の forbidden header name で、指定しても
 * 捨てられる。載せられないものを表に持つと「登録できたのだから効くはず」と読めて
 * しまうので、web 側の規則は `extraHeaders` だけにしてある。
 * React Native では値がネイティブ SDK へ渡り、そちらで効く（[warnUnsupported] 参照）。
 */
declare class RasterHeaderRuleSet {
    /** プロバイダ横断で共有する実体。 */
    static readonly shared: RasterHeaderRuleSet;
    /**
     * 登録元 1 つ分の規則。
     *
     * 登録元（コントローラ）は可能なら弱参照で持つ。`removeRules` を呼び忘れても
     * 地図ごとリークさせないため。`WeakRef` が無い実行環境では強参照になるので、
     * その場合は `removeRules` が唯一の解放手段になる（コントローラの `destroy` が呼ぶ）。
     */
    private readonly entries;
    /** 規則が 1 件も無いか。 */
    get isEmpty(): boolean;
    /** 登録元 1 つ分の規則を差し替える。 */
    setRules(rules: RasterHeaderRule[], owner: object): void;
    /** 登録元 1 つ分の規則を外す（破棄時）。 */
    removeRules(owner: object): void;
    /**
     * [url] に載せるべき追加ヘッダ。該当が無ければ `null`。
     *
     * 同じホストに値の違うラスタレイヤが複数あるとき、フックは 1 つしかないので
     * どれか 1 つしか選べない。**後勝ちにはせず**、登録順で最初に一致した規則を使う
     * （順序が決まるので結果が再現する）。ここは android-sdk / ios-sdk と同じ挙動。
     */
    headersFor(url: string): Record<string, string> | null;
    private purge;
    /** レイヤの状態から規則を組み立てる。ヘッダ指定が無い状態は規則を作らない。 */
    static makeRules(states: RasterLayerState[]): RasterHeaderRule[];
    /**
     * 載せられない指定を、黙って無視せずに知らせる。
     *
     * ここで出さないと、利用者は「認証が通らない理由」を自分のサーバ側で探すことになる。
     * android-sdk / ios-sdk の `warnUnsupported` と同じ役割。
     *
     * `userAgent` は**プロバイダに関係なく web では常に非対応**。ブラウザが上書きを
     * 許さないためで、SDK 側で回避する方法は無い。ただしプロパティ自体は残してある:
     * React Native では同じコードがネイティブ SDK へ値を渡し、そちらでは実際に効く。
     * web と RN でコードを分けずに済ませるための意図的な残し方なので、
     * 「効かないなら消す」ではなく「効かない環境では知らせる」を選んでいる。
     */
    static warnUnsupported(support: RasterHeaderSupport, state: RasterLayerState): void;
}
/** `transformRequest` が返す形のうち、ここで触る部分だけ。 */
interface RasterRequestParameters {
    url: string;
    headers?: Record<string, string>;
    [key: string]: unknown;
}
type RasterTransformRequest<ResourceType> = (url: string, resourceType: ResourceType) => RasterRequestParameters | undefined;
/**
 * GL 系ライブラリの `transformRequest` に差し込む関数を作る。
 *
 * maplibre-gl / mapbox-gl / azure-maps はいずれも `transformRequest` を**地図の生成時に
 * 1 つだけ**受け取る。利用者が `options.transformRequest` を渡している場合があるので、
 * 置き換えずに包む。包まないと、利用者が自分で足していた認証ヘッダが消える。
 *
 * 規則は毎回 [RasterHeaderRuleSet.shared] を引く。地図を作ったあとに追加された
 * ラスタレイヤにも効かせるためで、生成時のスナップショットを持つと最初の 1 枚しか
 * 効かない。
 */
declare function withRasterHeaderTransform<ResourceType>(userTransform?: RasterTransformRequest<ResourceType> | null): RasterTransformRequest<ResourceType>;

interface RasterLayerCapable {
    compositionRasterLayers(data: RasterLayerState[]): Promise<void>;
    updateRasterLayer(state: RasterLayerState): Promise<void>;
    hasRasterLayer(state: RasterLayerState): boolean;
}

interface RasterLayerEntity<ActualLayer> {
    readonly layer: ActualLayer;
    readonly state: RasterLayerState;
    readonly fingerPrint: RasterLayerFingerPrint;
}
declare const createRasterLayerEntity: <ActualLayer>(params: {
    layer: ActualLayer;
    state: RasterLayerState;
}) => RasterLayerEntity<ActualLayer>;

interface RasterLayerManagerInterface<ActualLayer> {
    registerEntity(entity: RasterLayerEntity<ActualLayer>): void;
    removeEntity(id: string): RasterLayerEntity<ActualLayer> | null;
    getEntity(id: string): RasterLayerEntity<ActualLayer> | null;
    hasEntity(id: string): boolean;
    allEntities(): RasterLayerEntity<ActualLayer>[];
    clear(): void;
    updateEntity(entity: RasterLayerEntity<ActualLayer>): void;
    find(position: GeoPoint): RasterLayerEntity<ActualLayer> | null;
}
declare class RasterLayerManager<ActualLayer> implements RasterLayerManagerInterface<ActualLayer> {
    private readonly entities;
    registerEntity(entity: RasterLayerEntity<ActualLayer>): void;
    updateEntity(entity: RasterLayerEntity<ActualLayer>): void;
    removeEntity(id: string): RasterLayerEntity<ActualLayer> | null;
    getEntity(id: string): RasterLayerEntity<ActualLayer> | null;
    hasEntity(id: string): boolean;
    allEntities(): RasterLayerEntity<ActualLayer>[];
    clear(): void;
    find(_position: GeoPoint): RasterLayerEntity<ActualLayer> | null;
}

interface RasterLayerAddParams {
    readonly state: RasterLayerState;
}
interface RasterLayerChangeParams<ActualLayer> {
    readonly current: RasterLayerEntity<ActualLayer>;
    readonly prev: RasterLayerEntity<ActualLayer>;
}
interface RasterLayerOverlayRenderer<ActualLayer> {
    onAdd(data: RasterLayerAddParams[]): Promise<(ActualLayer | null)[]>;
    onChange(data: RasterLayerChangeParams<ActualLayer>[]): Promise<(ActualLayer | null)[]>;
    onRemove(data: RasterLayerEntity<ActualLayer>[]): Promise<void>;
    onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void>;
    onPostProcess(): Promise<void>;
}

declare abstract class RasterLayerController<ActualLayer extends object> implements SlottedOverlayController, OverlayController<RasterLayerState, RasterLayerEntity<ActualLayer>, RasterLayerEvent> {
    readonly zIndex: number;
    readonly rasterLayerManager: RasterLayerManagerInterface<ActualLayer>;
    readonly renderer: RasterLayerOverlayRenderer<ActualLayer>;
    clickListener: OnRasterLayerEventHandler | null;
    private semaphore;
    private upsertedIds;
    /**
     * Layers that are declared but have nothing on the map: the renderer gave
     * no handle for them, as most do for a hidden layer. They are kept here,
     * not in the manager, so that showing one again goes back through
     * `onAdd`. Dropped from both, the change that shows it found nothing to
     * update and was ignored; left in the manager, its fingerprint still said
     * "visible" and the same change compared equal.
     */
    private readonly offMap;
    constructor({ rasterLayerManager, renderer, clickListener, }: {
        rasterLayerManager: RasterLayerManagerInterface<ActualLayer>;
        renderer: RasterLayerOverlayRenderer<ActualLayer>;
        clickListener?: OnRasterLayerEventHandler | null;
    });
    /**
     * このプロバイダがタイル要求に何を載せられるか。
     *
     * 既定は「載せられない」。宣言し忘れたプロバイダは**黙って無視するのではなく
     * 警告が出る**側に倒しておく（逆にすると、対応していないのに対応しているように見える）。
     * 実際に載せられるプロバイダだけが override して `extraHeaders: true` を宣言する。
     */
    protected get headerSupport(): RasterHeaderSupport;
    /**
     * ヘッダ指定の反映と、載せられない指定の通知。
     *
     * すべてのプロバイダがこの基底クラスを通るので、ここに置けば宣言（[headerSupport]）
     * だけで全プロバイダの挙動が決まる。renderer 側に散らすと、対応していないプロバイダが
     * 「何も書かない」ことで黙って無視する形になり、実装漏れと区別できない。
     */
    private syncHeaders;
    composition(data: RasterLayerState[]): Promise<void>;
    /**
     * Whether `state` is one of this controller's layers, shown or hidden. The
     * map views send a layer's changes only when this says yes, so a hidden
     * layer has to count, or nothing could show it again.
     */
    has(state: RasterLayerState): boolean;
    setOnClickListener(listener: OnRasterLayerEventHandler | null): void;
    add(data: RasterLayerState[]): Promise<void>;
    update(state: RasterLayerState): Promise<void>;
    upsert(state: RasterLayerState): Promise<void>;
    removeById(id: string): Promise<void>;
    clear(): Promise<void>;
    /**
     * 登録済みのラスターレイヤを、作り直された地図スタイルへ貼り直す。
     *
     * add / update / upsert / clear と**同じロックの中で**動かす。これらは
     * renderer の onChange などが終わってから manager へ登録するまでの間に await を挟むので、
     * ロックの外から読むと、その間は manager が古い状態を返す。スタイルのイベントが
     * そこに入ると（MapLibre は addImage の中で同期的に styledata を出す）、
     * 古いソースや不透明度で貼り直してしまう。ハンドルの ID が変わらないプロバイダでは、
     * 次の変更まで直らない。
     *
     * entity の登録はし直さない。ロックの中で読んだ状態が最新なので、貼り直すだけでよい。
     * entity が無くても onPostProcess は呼ぶ（スタイルが使えない間に clear() が保留した
     * 削除を、ここで初めて流せる）。
     */
    resync(): Promise<void>;
    /**
     * Records what the renderer made of `state`: a handle goes in the
     * manager; none means nothing of it is on the map (the renderer has taken
     * down any previous handle), so it waits in {@link offMap}.
     */
    private settle;
    find(_position: GeoPoint): RasterLayerEntity<ActualLayer> | null;
    onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void>;
    destroy(): void;
    readonly kind: OverlayKind;
    hasId(id: string): boolean;
    compositionAny(data: unknown[]): Promise<void>;
    updateAny(state: unknown): Promise<void>;
    setClickListenerAny(listener: unknown): void;
    /** ラスターレイヤはクリックを持たない。**明示的に null を返す**（実装忘れと区別するため）。 */
    resolveTap(_position: GeoPointInterface): OverlayHit | null;
}

/**
 * どの大きさのタイルなら、この地図 SDK がうまく扱えるか。
 *
 * タイルの一辺は本来アプリの好みで決めてよく、既定は 512。1 枚あたりの固定費
 * （タイルサーバへの往復、PNG の符号化・復号、レンダラの立ち上げ）が枚数に比例
 * するので、同じ画面を覆うなら枚数は少ないほうが安い。
 *
 * ところが SDK 側に都合があることがあり、その都合はタイルを供給する側からは
 * 見えない。実例が ArcGIS の 3D SceneView で、**タイルは 256px** という前提で
 * レベルを選ぶ。512px のタイルを渡すと 1 段深いレベルを 4 倍の枚数で取りに行く
 * （Android 実機・統一ズーム 12 で、2D は z=11、3D は z=12）。絵は正しいので
 * 気づきにくく、遅い端末ほど効く。
 *
 * android-sdk の `RasterTilePreference.kt`、ios-sdk の `RasterTilePreference.swift`
 * と同じもの。
 */
interface RasterTilePreference {
    /** この SDK に渡してほしいタイルの一辺（CSS px）。 */
    readonly preferredTileSize: number;
    /**
     * この SDK がラスタータイルを **device px** でレイアウトするなら true。
     *
     * 地図 SDK には 2 つの流儀がある。Google Maps や Leaflet は宣言された
     * 一辺を CSS px として敷き、HERE は device px として敷く。2x の画面で
     * 「512」と宣言すると、前者は 512 CSS px、後者は 256 CSS px しか覆わず、
     * HERE は 1 段深いズームを要求してスタイルをそこで読む — ラベルは半分、
     * 道路は倍の密度になる。供給側（ベクタータイルのラスタライザ）はこの
     * 流儀を知りようがないので、プロバイダが言う。
     *
     * true のとき、供給側は {@link preferredTileSize} × devicePixelRatio を
     * 宣言し、描画は同じピクセル数で行い、スタイルには
     * {@link preferredTileSize} CSS px として読ませる。省略時は false。
     */
    readonly layoutInDevicePixels?: boolean;
}
/**
 * {@link RasterTilePreference} の登録キー。
 *
 * 宣言しないプロバイダは「好みは無い」。その場合は供給側の既定が使われる。
 */
declare const RasterTilePreferenceKey: MapServiceKey<RasterTilePreference>;

/**
 * Bridge between the React-side RasterLayerState collector and a RasterLayerCapable map controller.
 * Mirrors `RasterLayerOverlay.kt` in the Android SDK.
 *
 * Register an instance of this class with `MapOverlayRegistry` so that whenever
 * the raster layer collection changes, the controller's `compositionRasterLayers()` is called.
 */
declare class RasterLayerOverlay implements MapOverlayInterface<RasterLayerState> {
    private readonly collector;
    constructor(collector: OverlayCollector<RasterLayerState>);
    subscribe(fn: (data: ReadonlyMap<string, RasterLayerState>) => void): () => void;
    render(data: ReadonlyMap<string, RasterLayerState>, controller: MapViewControllerInterface): Promise<void>;
}

/**
 * Device pixels per CSS pixel for raster tiles drawn on this page.
 *
 * A tile is laid out as `tileSize` CSS pixels whatever its image size, so a 1x
 * tile on a 2x display is stretched to twice its size and its icons and labels
 * blur. Drawing it at the display's ratio puts one image pixel on each screen
 * pixel.
 *
 * Capped at {@link MAX_TILE_PIXEL_RATIO}: phones commonly report 3, and a 3x
 * tile is nine times the pixels (and the memory, and the drawing time) of a 1x
 * one for a difference that is hard to see at icon size. Fractional ratios
 * round up, so a 1.5x display gets 2x tiles rather than blurred 1x ones.
 */
declare const MAX_TILE_PIXEL_RATIO = 2;
declare function tilePixelRatio(devicePixelRatio?: number | undefined): number;
/**
 * The `@{n}x` before `.png` in a tile URL: empty at 1x, so 1x URLs are the
 * same as they were before tiles had a ratio.
 */
declare function tilePixelRatioSuffix(pixelRatio: number | undefined): string;
/**
 * The ratio a tile URL's `@{n}x` asked for, or 1 without one. Kept to whole
 * numbers from 1 to 3, as the Service Worker does, so a bad URL cannot ask for
 * an enormous canvas.
 */
declare function parseTilePixelRatio(suffix: string | undefined): number;

declare const TileServerRegistry: {
    private_server: LocalTileServer | null;
    get(): LocalTileServer;
    warmup(): void;
};

/**
 * Call this inside a Web Worker to handle tile rendering requests from LocalTileServer.
 *
 * Usage in your worker file:
 * ```ts
 * import { createTileWorkerHandler } from '@mapconductor/js-sdk-core';
 *
 * createTileWorkerHandler({
 *   'my-layer': {
 *     renderTile({ x, y, z }) {
 *       return generateTileBytes(x, y, z);
 *     },
 *   },
 * });
 * ```
 * Then on the main thread:
 * ```ts
 * const worker = new Worker(new URL('./my-layer.worker.ts', import.meta.url), { type: 'module' });
 * LocalTileServer.startServer().attachRenderer(worker);
 * ```
 */
declare function createTileWorkerHandler(providers: Record<string, TileProvider>): void;

interface TileRenderRequest {
    readonly type: 'render';
    readonly id: number;
    readonly routeId: string;
    readonly request: TileRequest;
}
interface TileRenderResponse {
    readonly type: 'render';
    readonly id: number;
    readonly result: Uint8Array | null;
    /**
     * Why there are no bytes. Optional because a worker built against an
     * older version of this package does not send it; a missing outcome with
     * no bytes is read as `empty`, which is what null meant before.
     */
    readonly outcome?: TileOutcome['kind'];
}

/** What the tiles in an archive are. The values are the spec's codes. */
declare const PMTilesTileType: {
    readonly Unknown: 0;
    readonly Mvt: 1;
    readonly Png: 2;
    readonly Jpeg: 3;
    readonly Webp: 4;
    readonly Avif: 5;
};
type PMTilesTileType = (typeof PMTilesTileType)[keyof typeof PMTilesTileType];
/** How the directories, or the tiles, of an archive are compressed. The values are the spec's codes. */
declare const PMTilesCompression: {
    readonly Unknown: 0;
    readonly None: 1;
    readonly Gzip: 2;
    readonly Brotli: 3;
    readonly Zstd: 4;
};
type PMTilesCompression = (typeof PMTilesCompression)[keyof typeof PMTilesCompression];
/** Raster images, which a raster layer can show as they are. */
declare function isRasterTileType(tileType: number): boolean;
/** A name for a tile type, for messages. */
declare function pmtilesTileTypeName(tileType: number): string;
/**
 * What an archive says about itself: zooms, bounds, tile type, compression.
 *
 * For a v3 archive this is the fixed 127-byte header at its start; offsets are
 * absolute positions in the archive. A v2 archive has no such header -- the
 * same facts come from its metadata JSON, and the v3-only offsets and counts
 * are 0. `specVersion` says which. The bounds and centre are in degrees; the
 * zooms are tile zooms.
 *
 * android-pmtiles' and ios-pmtiles' `PMTilesHeader` have the same fields.
 */
interface PMTilesHeader {
    readonly rootDirectoryOffset: number;
    readonly rootDirectoryLength: number;
    readonly metadataOffset: number;
    readonly metadataLength: number;
    readonly leafDirectoryOffset: number;
    readonly leafDirectoryLength: number;
    readonly tileDataOffset: number;
    readonly tileDataLength: number;
    readonly addressedTilesCount: number;
    readonly tileEntriesCount: number;
    readonly tileContentsCount: number;
    readonly clustered: boolean;
    readonly internalCompression: number;
    readonly tileCompression: number;
    readonly tileType: number;
    readonly minZoom: number;
    readonly maxZoom: number;
    readonly minLongitude: number;
    readonly minLatitude: number;
    readonly maxLongitude: number;
    readonly maxLatitude: number;
    readonly centerZoom: number;
    readonly centerLongitude: number;
    readonly centerLatitude: number;
    /** The PMTiles spec version of the archive: 2 or 3. */
    readonly specVersion: number;
}
/** Bytes a v3 header takes. */
declare const PMTILES_HEADER_LENGTH = 127;
/**
 * Reads a v3 header from the first {@link PMTILES_HEADER_LENGTH} bytes of an
 * archive.
 *
 * @throws if the bytes are not a PMTiles v3 header (v2 archives have none;
 *   `PMTilesArchive` reads them from their metadata)
 */
declare function parsePMTilesHeader(bytes: Uint8Array): PMTilesHeader;

/**
 * Where the bytes of an archive come from: a range of it at a time.
 *
 * An archive is read in pieces -- the header and root directory once, then a
 * leaf directory or a tile per request -- so a source never has to hold the
 * whole file. Implement it to read through the app's own HTTP stack.
 *
 * android-pmtiles' and ios-pmtiles' `PMTilesByteSource` are the same contract.
 */
interface PMTilesByteSource {
    /** Identifies the archive, for caches shared between sources. */
    readonly key: string;
    /**
     * Reads `length` bytes starting at `offset`; fewer at the end of the file.
     *
     * @throws when the bytes cannot be read now; callers treat that as "try
     *   again", not as "no such tile". {@link PMTilesChangedError} when the
     *   archive was replaced since it was first read.
     */
    read(offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array>;
    /** Starts over with whatever version of the archive exists now. */
    forgetVersion?(): void;
}
/** The archive on the server is no longer the one whose directories were read. */
declare class PMTilesChangedError extends Error {
    constructor(message: string);
}
/**
 * A source for `location`: a URL, absolute or relative to the page.
 *
 * @param headers sent with every request, for auth tokens
 */
declare function pmtilesByteSourceOf(location: string, headers?: Record<string, string>): PMTilesByteSource;
/**
 * Reads an archive over HTTP with `Range` requests.
 *
 * The server has to honour ranges -- most object stores and CDNs do. One that
 * answers 200 with the whole file is refused rather than downloaded: a basemap
 * archive is tens of gigabytes.
 */
declare class HttpRangeSource implements PMTilesByteSource {
    private readonly url;
    private readonly headers;
    readonly key: string;
    /**
     * The archive's ETag from the first answer. Later reads ask for the same
     * version with `If-Match`, so a file replaced on the server is noticed
     * rather than read as a mixture of the two.
     */
    private etag;
    constructor(url: string, headers?: Record<string, string>);
    forgetVersion(): void;
    read(offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array>;
}
/** Reads an archive held in memory: a downloaded file, or a test fixture. */
declare class BytesSource implements PMTilesByteSource {
    private readonly bytes;
    readonly key: string;
    constructor(bytes: Uint8Array, key?: string);
    read(offset: number, length: number): Promise<Uint8Array>;
}

/**
 * A PMTiles archive, spec version 3 or 2, read a range at a time.
 *
 * {@link PMTilesArchive.open} reads the header and the root directory; after
 * that a tile costs one read, or two the first time its leaf directory is
 * needed. Directories are kept, so a session of panning settles into one read
 * per tile.
 *
 * Version 2 (deprecated, see `PMTilesV2`) is read the same way: its root
 * directory sits in the first 512,000 bytes, and its zooms, bounds, tile type
 * and compression come from the metadata JSON into the same {@link header}.
 *
 * Tiles come back decompressed: a vector tile is plain MVT, an image is the
 * image. No third-party code: gzip is the platform's `DecompressionStream`.
 *
 * android-pmtiles' and ios-pmtiles' `PMTilesArchive` are the same class.
 */
declare class PMTilesArchive {
    private readonly source;
    private state;
    /** The deepest zoom a Hilbert tile id can address. */
    static readonly MAX_ZOOM = 26;
    private static readonly MAX_DIRECTORY_DEPTH;
    private static readonly LEAF_CACHE_ENTRIES;
    /**
     * Leaf directories by offset, most recently used last: {@link Directory}
     * for v3, {@link V2Directory} for v2. A read that fails is not kept, so
     * the next request for a tile under it reads it again.
     */
    private readonly leaves;
    /** A reload after the archive changed on the server, shared by the reads that saw it. */
    private reloading;
    private constructor();
    /** The archive's header, as read when it was opened. */
    get header(): PMTilesHeader;
    /**
     * Opens the archive at `location` -- a URL, absolute or relative to the
     * page -- or read through `source`, and reads its header and root
     * directory.
     *
     * @param headers sent with every request, for auth tokens
     */
    static open(location: string | PMTilesByteSource, headers?: Record<string, string>): Promise<PMTilesArchive>;
    /** The JSON metadata the archive carries: layers, attribution, and so on. */
    metadata(signal?: AbortSignal): Promise<string>;
    /**
     * The tile at `z`/`x`/`y` (XYZ, y down), decompressed; null when the
     * archive has no tile there.
     *
     * @throws when it cannot be read now -- the network, not the archive.
     *   Callers retry that; null is final.
     */
    getTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array | null>;
    /** The tile at `z`/`x`/`y` as stored, still compressed; null when there is none. */
    getRawTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array | null>;
    private leaf;
    /**
     * Runs `block`; if the archive on the server was replaced meanwhile, reads
     * the new one's header and directories and runs it once more.
     */
    private retryingOnChange;
    /**
     * The Hilbert tile id of `z`/`x`/`y`: tiles of lower zooms first, then
     * along a Hilbert curve within the zoom. Exact up to zoom 26 (ids stay
     * below 2^53).
     */
    static zxyToTileId(z: number, x: number, y: number): number;
    /** The `z`/`x`/`y` of Hilbert id `tileId`: the inverse of {@link zxyToTileId}. */
    static tileIdToZxy(tileId: number): {
        z: number;
        x: number;
        y: number;
    };
}

/**
 * The bytes of SQLite's file format below the B-tree: varints, records and the
 * order between values.
 *
 * https://www.sqlite.org/fileformat2.html#record_format
 */
/** A value as SQLite stores it. Integers beyond 2^53 come back as `bigint`. */
type SqliteValue = null | number | bigint | string | Uint8Array;
/** The database's text encoding, from byte 56 of the header. */
type SqliteTextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';

/**
 * Just enough of SQLite's CREATE TABLE and CREATE INDEX to read rows: column
 * names and order, the column that is the rowid, and which columns each index
 * is built on. Constraints the reader has no use for -- CHECK, REFERENCES,
 * GENERATED, ON CONFLICT -- are skipped, not checked.
 */
/** A column as its table declares it. */
interface SqliteColumn {
    readonly name: string;
    /** The declared type as written, `''` when there is none. */
    readonly type: string;
    /** The DEFAULT, when it is a literal; rows written before ALTER TABLE ADD COLUMN take it. */
    readonly defaultValue: SqliteValue;
}
/** A column of an index, in key order. */
interface SqliteIndexColumn {
    readonly name: string;
    readonly descending: boolean;
}

/** What the 100-byte header at the start of the file says. */
interface SqliteFileHeader {
    readonly pageSize: number;
    /** The page size less the bytes each page reserves at its end for extensions. */
    readonly usableSize: number;
    /** Pages in the file, or null when the header's count is stale and cannot be trusted. */
    readonly pageCount: number | null;
    readonly textEncoding: SqliteTextEncoding;
    /** The file was last written in WAL mode; changes not yet checkpointed are not in it. */
    readonly wal: boolean;
    /**
     * Goes up whenever the file is written outside WAL mode: a cheap way to
     * tell one version of a file from the next, for cache keys.
     */
    readonly changeCounter: number;
}

/** A row, by column name as the table declares it. */
interface SqliteRow {
    readonly rowid: number;
    readonly values: Readonly<Record<string, SqliteValue>>;
}
/** An index the reader can look rows up through. */
interface SqliteIndexInfo {
    readonly name: string;
    readonly columns: readonly SqliteIndexColumn[];
}
/** A table as its schema declares it. */
interface SqliteTableInfo {
    readonly name: string;
    readonly columns: readonly SqliteColumn[];
    /** The INTEGER PRIMARY KEY column, the rowid under another name; null when there is none. */
    readonly rowidColumn: string | null;
    readonly indexes: readonly SqliteIndexInfo[];
}
interface SqliteOpenOptions {
    /** Sent with every request when the database is opened by URL, for auth tokens. */
    readonly headers?: Record<string, string>;
    /** Bytes read at a time; neighbouring pages come with the one asked for. Default 64 KiB. */
    readonly readAheadBytes?: number;
    /** Bytes of pages kept between reads. Default 16 MiB. */
    readonly cacheBytes?: number;
}
/**
 * A SQLite database, read-only, read a page at a time: no SQL engine, no
 * WebAssembly, no third-party code.
 *
 * It does what a GeoPackage needs and no more: list the tables, scan one,
 * fetch a row by rowid, and look rows up by equality through an index. A
 * remote file is read with HTTP Range requests, so a lookup in a
 * multi-gigabyte file costs a handful of small reads.
 *
 * What it does not read: a file whose latest changes are still in its `-wal`
 * (the main file is read as of the last checkpoint), WITHOUT ROWID tables,
 * and indexes on expressions. Text is compared by its UTF-8 bytes, which is
 * SQLite's BINARY collation for a UTF-8 database.
 */
declare class SqliteDatabase {
    private readonly source;
    private readonly options;
    private state;
    private reloading;
    private constructor();
    /**
     * Opens the database at `location` -- a URL, absolute or relative to the
     * page -- or read through `source`, and reads its schema.
     */
    static open(location: string | PMTilesByteSource, options?: SqliteOpenOptions): Promise<SqliteDatabase>;
    /** What the file header says. */
    get header(): SqliteFileHeader;
    /** The names of the tables, as the schema spells them. */
    tableNames(): string[];
    /** The table called `name` (case-insensitive, as in SQL), or undefined. */
    table(name: string): SqliteTableInfo | undefined;
    /** Every row of `table`, in rowid order. */
    rows(table: string, signal?: AbortSignal): AsyncGenerator<SqliteRow>;
    /** The row of `table` with this rowid, or null. */
    row(table: string, rowid: number, signal?: AbortSignal): Promise<SqliteRow | null>;
    /**
     * The rows of `table` whose columns equal `where`, in index order.
     *
     * The lookup goes through an index whose leading columns are exactly the
     * columns of `where`, in any order; when `where` names only the rowid
     * column it is a rowid lookup.
     *
     * @throws when no index serves `where`. A remote table is not scanned
     *   instead: that would quietly read the whole file.
     */
    lookup(table: string, where: Record<string, SqliteValue>, signal?: AbortSignal): Promise<SqliteRow[]>;
    /**
     * Runs `read`, and once more against a fresh schema when the file turned
     * out to have been replaced on the server meanwhile.
     */
    private retryingOnChange;
    private reload;
}

/** A position: x and y in the geometry's own system. Z and M are dropped. */
type GeoPackagePosition = [number, number];
/** A geometry in GeoJSON's shape, so it can be handed to anything that reads GeoJSON. */
type GeoPackageGeometry = {
    readonly type: 'Point';
    readonly coordinates: GeoPackagePosition;
} | {
    readonly type: 'MultiPoint';
    readonly coordinates: GeoPackagePosition[];
} | {
    readonly type: 'LineString';
    readonly coordinates: GeoPackagePosition[];
} | {
    readonly type: 'MultiLineString';
    readonly coordinates: GeoPackagePosition[][];
} | {
    readonly type: 'Polygon';
    readonly coordinates: GeoPackagePosition[][];
} | {
    readonly type: 'MultiPolygon';
    readonly coordinates: GeoPackagePosition[][][];
} | {
    readonly type: 'GeometryCollection';
    readonly geometries: GeoPackageGeometry[];
};
/** The extent a geometry blob carries in its header, when it carries one. */
interface GeoPackageEnvelope {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
}
/** A geometry column value, decoded. */
interface DecodedGeoPackageGeometry {
    readonly srsId: number;
    readonly envelope: GeoPackageEnvelope | null;
    /** Null for an empty geometry. */
    readonly geometry: GeoPackageGeometry | null;
}
/**
 * Decodes a GeoPackage geometry blob: the `GP` header, then the geometry as
 * ISO WKB. https://www.geopackage.org/spec/#gpb_format
 *
 * Points, line strings, polygons, their multi forms and collections, in 2D or
 * with Z and/or M (which are dropped). Curves are refused.
 *
 * @throws when the blob is not a GeoPackage geometry, or holds a curve
 */
declare function decodeGeoPackageGeometry(blob: Uint8Array): DecodedGeoPackageGeometry;

/**
 * A feature table's spatial index (the `gpkg_rtree_index` extension), read
 * from the shadow table SQLite keeps it in.
 *
 * An R-tree is a SQLite virtual table, so its rows are not in a B-tree of its
 * own: they are nodes in `rtree_<table>_<column>_node`, one blob per node, by
 * node number, with the root at 1. A node is a big-endian depth (meaningful
 * on the root only), a cell count, and cells of a 64-bit id and the box as
 * four 32-bit floats -- min x, max x, min y, max y. In a leaf the id is the
 * feature's rowid; above, it is a child node's number.
 * https://sqlite.org/src/file/ext/rtree/rtree.c
 *
 * The floats are rounded outwards when written, so a box found here may be a
 * little larger than the feature's own: a search can only find too much,
 * never too little.
 */
declare class GeoPackageRTree {
    private readonly database;
    private readonly nodeTable;
    /** Levels below the root; 0 when the root is a leaf. */
    readonly depth: number;
    /** Cells in the root. */
    readonly rootCells: number;
    /** Most cells a node can hold, from the node size. */
    readonly capacity: number;
    private constructor();
    /** The index of `column` in `table`, or null when the file has none. */
    static open(database: SqliteDatabase, table: string, column: string, signal?: AbortSignal): Promise<GeoPackageRTree | null>;
    /**
     * About how many features the index holds, from the root alone: a guess
     * good to an order of magnitude, for choosing zoom levels without reading
     * the tree.
     */
    estimateCount(): number;
    /**
     * The rowids of the features whose boxes meet `box`, in no particular
     * order. The nodes of a level are read together, so a search costs about
     * one round of reads per level.
     */
    search(box: GeoPackageEnvelope, signal?: AbortSignal): Promise<number[]>;
}

/** An attribute as handed out: blobs are left out, and integers too big for a number become text. */
type GeoPackagePropertyValue = string | number | boolean | null;
/** A row of a feature table, with its geometry in longitude and latitude. */
interface GeoPackageFeature {
    /** The row's id (its rowid). */
    readonly id: number;
    /** In degrees, x longitude and y latitude; null when the row has none. */
    readonly geometry: GeoPackageGeometry | null;
    readonly properties: Readonly<Record<string, GeoPackagePropertyValue>>;
}
/** An area in degrees. */
interface GeoPackageLonLatBounds {
    readonly west: number;
    readonly south: number;
    readonly east: number;
    readonly north: number;
}
/** A row of `gpkg_geometry_columns`. */
interface GeoPackageGeometryColumn {
    readonly tableName: string;
    readonly columnName: string;
    /** `'GEOMETRY'`, `'POINT'`, `'MULTIPOLYGON'`, … as written. */
    readonly geometryTypeName: string;
    readonly srsId: number;
}
/**
 * A feature table: rows with a geometry column, read by area through the
 * table's spatial index.
 *
 * Geometry comes out in longitude and latitude whatever the table is stored
 * in, as long as the map can show it as it is: WGS 84 and the national frames
 * that match it to a metre or two (JGD2011, ETRS89, NAD83, …), and Web
 * Mercator. Anything else -- a national grid, a UTM zone -- is refused by
 * name, for now, rather than drawn in the wrong place.
 *
 * android-geopackage's and ios-geopackage's `GeoPackageFeatureTable` are the
 * same class.
 */
declare class GeoPackageFeatureTable {
    private readonly database;
    /** The `gpkg_contents` row of the table. */
    readonly content: GeoPackageContent;
    /** The table's row in `gpkg_geometry_columns`. */
    readonly geometryColumn: GeoPackageGeometryColumn;
    /** The columns other than the id and the geometry: what goes in `properties`. */
    readonly attributeColumns: readonly SqliteColumn[];
    /** The table's spatial index; null when it has none, and is read whole on first use. */
    readonly spatialIndex: GeoPackageRTree | null;
    private readonly projection;
    /** The geometry column's name as the table spells it. */
    private readonly geometryKey;
    /** What the table covers, in degrees; null when nobody wrote it down. */
    readonly bounds: GeoPackageLonLatBounds | null;
    /** How many features, when the file says (GDAL's `gpkg_ogr_contents`) or the index can guess. */
    readonly estimatedCount: number | null;
    /** Rowids and boxes of a table without an index, read once. */
    private everything;
    private constructor();
    get tableName(): string;
    /**
     * The features whose extent meets `area` (in degrees), or every feature
     * when it is left out.
     *
     * With a spatial index this reads the index nodes along the way and the
     * rows found, nothing else. A table without one is read whole the first
     * time, and its rows' extents kept for the searches after.
     */
    features(area?: GeoPackageLonLatBounds, signal?: AbortSignal): Promise<GeoPackageFeature[]>;
    /**
     * The features a click at a point hits, at the camera's `zoom`: inside a
     * polygon, or within `tolerancePx` of a line, a point or an outline (see
     * {@link geoPackageGeometryHit}). Reads only the index nodes and rows near
     * the point. In the table's row order: the last is drawn on top.
     */
    featuresAt(longitude: number, latitude: number, zoom: number, tolerancePx: number, signal?: AbortSignal): Promise<GeoPackageFeature[]>;
    /**
     * A row as a feature; null when a box is given and the geometry's own
     * extent misses it (the index's boxes are a little generous).
     */
    private toFeature;
    private withoutIndex;
}

/** A row of `gpkg_tile_matrix`: one zoom level of a pyramid. */
interface GeoPackageTileMatrix {
    readonly zoomLevel: number;
    readonly matrixWidth: number;
    readonly matrixHeight: number;
    readonly tileWidth: number;
    readonly tileHeight: number;
    readonly pixelXSize: number;
    readonly pixelYSize: number;
}
/** What the tiles are, told from their first bytes. */
type GeoPackageTileFormat = 'png' | 'jpeg' | 'webp' | 'mvt' | 'unknown';
/** Is `srs` the spherical Mercator the map draws in? */
declare function isWebMercator(srs: GeoPackageSpatialRefSys | null): boolean;
/**
 * A tile table seen through the map's XYZ grid: `getTile(z, x, y)` finds the
 * GeoPackage tile that is that XYZ tile.
 *
 * A zoom level counts only where its tiles line up with XYZ tiles: Web
 * Mercator, square tiles whose span is the world divided by a power of two,
 * and a matrix origin on a tile corner. GDAL's GoogleMapsCompatible output is
 * like that at every level; a pyramid fitted to its data's own bounds may be
 * like that only at some, and the rest are left out rather than drawn in the
 * wrong place.
 */
declare class GeoPackageTilePyramid {
    private readonly database;
    /** The `gpkg_contents` row of the table. */
    readonly content: GeoPackageContent;
    /** The zoom levels as written, deepest last. */
    readonly matrices: readonly GeoPackageTileMatrix[];
    private readonly levels;
    /** What the tiles are, from the first one stored. */
    readonly format: GeoPackageTileFormat;
    /** The tiles' edge in pixels, at the shallowest level the map can use. */
    readonly tileSize: number;
    /** The area covered, in degrees. */
    readonly bounds: {
        west: number;
        south: number;
        east: number;
        north: number;
    };
    private constructor();
    /** The XYZ zooms the pyramid has tiles for, shallowest first. */
    get zooms(): number[];
    get minZoom(): number;
    get maxZoom(): number;
    /**
     * The XYZ tile `z`/`x`/`y` (y down, as GeoPackage rows are), as stored --
     * an image, or an MVT tile with any gzip taken off; null when there is no
     * tile there.
     *
     * @throws when it cannot be read now -- the network, not the file
     */
    getTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array | null>;
}

/** A row of `gpkg_contents`: one table of tiles or features. */
interface GeoPackageContent {
    readonly tableName: string;
    /** `'tiles'`, `'features'`, `'attributes'`, or an extension's own word such as `'vector-tiles'`. */
    readonly dataType: string;
    readonly identifier: string | null;
    readonly description: string | null;
    /** In the content's own spatial reference system; null when not given. */
    readonly bounds: {
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
    } | null;
    readonly srsId: number | null;
}
/** A row of `gpkg_spatial_ref_sys`. */
interface GeoPackageSpatialRefSys {
    readonly srsId: number;
    readonly name: string;
    readonly organization: string;
    readonly organizationCoordsysId: number;
    /** WKT, or `'undefined'`. */
    readonly definition: string;
}
/**
 * An OGC GeoPackage, read-only: a SQLite file read through
 * {@link SqliteDatabase}, so a remote one is read a page at a time with HTTP
 * Range requests and nothing beyond the platform is needed.
 *
 * android-geopackage's and ios-geopackage's `GeoPackage` read the same tables
 * through the platform's own SQLite.
 */
declare class GeoPackage {
    /** The database underneath, for tables this class does not cover. */
    readonly database: SqliteDatabase;
    private readonly contentRows;
    private readonly srs;
    private readonly geometryColumnRows;
    private constructor();
    /**
     * Opens the GeoPackage at `location` -- a URL, absolute or relative to the
     * page -- or read through `source`.
     *
     * @throws when the file is not SQLite, or has no `gpkg_contents` table
     */
    static open(location: string | PMTilesByteSource, options?: SqliteOpenOptions): Promise<GeoPackage>;
    /** What the GeoPackage holds, one entry per table. */
    contents(): readonly GeoPackageContent[];
    /** The spatial reference system `srsId` names, or undefined. */
    spatialRefSys(srsId: number): GeoPackageSpatialRefSys | undefined;
    /**
     * The tile tables: every content with a tile matrix set, raster or vector.
     * The kind of tile is told from the tiles themselves, not `data_type`,
     * which the vector tile extensions spell in more than one way.
     */
    tileTables(): readonly GeoPackageContent[];
    /** The feature tables: every content with a geometry column. */
    featureTables(): readonly GeoPackageContent[];
    /** The geometry column of `tableName`, from `gpkg_geometry_columns`. */
    geometryColumn(tableName: string): GeoPackageGeometryColumn | undefined;
    /**
     * The feature table `tableName`, or the first feature table when it is
     * omitted. Reads the root of its spatial index.
     *
     * @throws when there is no such table, or its geometry is in a system
     *   the map cannot show as it is
     */
    featureTable(tableName?: string, signal?: AbortSignal): Promise<GeoPackageFeatureTable>;
    /**
     * The tile pyramid in `tableName`, or the first tile table when it is
     * omitted.
     *
     * @throws when there is no such table, or its tiles are not in a
     *   projection the map can show as they are (Web Mercator only, for now)
     */
    tilePyramid(tableName?: string, signal?: AbortSignal): Promise<GeoPackageTilePyramid>;
}

/** Tile units per tile edge. */
declare const GEOPACKAGE_TILE_EXTENT = 4096;
interface GeoPackageVectorTilesOptions {
    /** The feature tables to serve; every one the map can show when left out. */
    readonly tables?: readonly string[];
    readonly signal?: AbortSignal;
}
/** A feature table that could not be opened, and why. */
interface GeoPackageSkippedTable {
    readonly tableName: string;
    readonly reason: string;
}
/**
 * Feature tables cut into Mapbox Vector Tiles as the map asks for them: one
 * MVT layer per table, named after it, with the table's columns as
 * attributes and the rowid as the feature id.
 *
 * Nothing is prepared ahead: a tile is a search of each table's spatial index
 * for the tile's area, the rows found, and the geometry projected, clipped and
 * simplified into the tile. So a remote file of any size costs only the rows
 * a tile needs -- and a table dense enough to need too many rows in one
 * tile is left out of the shallow zooms ({@link minZoom}).
 *
 * android-geopackage's and ios-geopackage's `GeoPackageVectorTiles` are the
 * same class.
 */
declare class GeoPackageVectorTiles {
    /** The tables served, a layer each. */
    readonly tables: readonly GeoPackageFeatureTable[];
    /** Tables asked for (or found) that cannot be shown. */
    readonly skipped: readonly GeoPackageSkippedTable[];
    /** Per table, the shallowest zoom it is put in tiles at. */
    private readonly minZooms;
    private constructor();
    static open(geoPackage: GeoPackage, options?: GeoPackageVectorTilesOptions): Promise<GeoPackageVectorTiles>;
    /** The layer names: the tables' names. */
    get layerNames(): string[];
    /** The shallowest zoom any table is in tiles at. */
    get minZoom(): number;
    /** The deepest zoom tiles are made for; deeper, a map magnifies these. */
    get maxZoom(): number;
    /** The shallowest zoom `table` is put in tiles at. */
    minZoomOf(table: string): number | undefined;
    /** What the tables cover, in degrees; null when any table does not say. */
    get bounds(): GeoPackageLonLatBounds | null;
    /**
     * The tile `z`/`x`/`y` (XYZ, y down) as MVT; empty -- zero bytes, which
     * every reader takes as a tile with nothing in it -- when no feature is
     * there.
     *
     * @param layers only these tables, when given: what a style draws, so
     *   tables it does not draw are not read
     * @throws when it cannot be read now -- the network, not the file
     */
    getTile(z: number, x: number, y: number, options?: {
        layers?: readonly string[];
        signal?: AbortSignal;
    }): Promise<Uint8Array>;
}

/**
 * Whether a click hits a feature's geometry, measured on screen: in pixels of
 * a Web Mercator world `256 * 2^zoom` wide (the zoom MapConductor's cameras
 * use).
 *
 * - A polygon is hit inside it (not in a hole), or within `tolerancePx` of
 *   its outline.
 * - A line is hit within `tolerancePx` of it.
 * - A point is hit within `tolerancePx` of it.
 *
 * android-geopackage's and ios-geopackage's `GeoPackageHitTest` are the same
 * function.
 */
declare function geoPackageGeometryHit(geometry: GeoPackageGeometry, longitude: number, latitude: number, zoom: number, tolerancePx: number): boolean;
/** The degrees `tolerancePx` covers around a point at `zoom`: the box a click searches. */
declare function geoPackageClickBox(longitude: number, latitude: number, zoom: number, tolerancePx: number): {
    west: number;
    south: number;
    east: number;
    north: number;
};

declare abstract class AbstractZoomAltitudeConverter {
    protected readonly zoom0Altitude: number;
    static readonly DEFAULT_ZOOM0_ALTITUDE = 171319879;
    static readonly ZOOM_FACTOR = 2;
    static readonly MIN_ZOOM_LEVEL = 0;
    static readonly MAX_ZOOM_LEVEL = 22;
    static readonly MIN_ALTITUDE = 100;
    static readonly MAX_ALTITUDE = 50000000;
    static readonly MIN_COS_LAT = 0.01;
    static readonly MIN_COS_TILT = 0.05;
    static readonly WEB_MERCATOR_INITIAL_MPP_256 = 156543.033928;
    constructor(zoom0Altitude?: number);
    abstract zoomLevelToAltitude(params: {
        zoomLevel: number;
        latitude: number;
        tilt: number;
    }): number;
    abstract altitudeToZoomLevel(params: {
        altitude: number;
        latitude: number;
        tilt: number;
    }): number;
}

/**
 * Web Mercator 系の地図SDK向けの、統一ズーム ⇄ 高度の変換。
 *
 * 統一ズームは Google Maps 基準（256px タイル）。各 SDK のネイティブズームとの差は
 * {@link zoomOffsetAt} だけなので、そこをパラメータにして実装を 1 本にまとめてある。
 *
 * ```
 * unifiedZoom = nativeZoom + zoomOffsetAt(latitude)
 * distance    = zoom0Altitude * cos(latitude) / 2^unifiedZoom
 * altitude    = distance * cos(tilt)
 * ```
 *
 * ## 継承ではなく合成で選ぶこと
 *
 * これは {@link AbstractZoomAltitudeConverter} の「既定の実装」ではなく、
 * **Web Mercator の参照実装**である。全プロバイダの親にしてはいけない。
 * ズームが `2^n` のスケール則に載らない SDK（ビューポート高さでスケールする
 * Map3DElement / Cesium / ArcGIS、WMTS の離散 scale-set、3D globe）では
 * この式自体が成立しない。そうした SDK は {@link AbstractZoomAltitudeConverter} を
 * 直接継承する。
 *
 * 較正定数（`zoom0Altitude`）も**プロバイダが持つ**。同じプロバイダでもプラットフォームで
 * 値が違う実例がある（ArcGIS の zoom0Altitude は iOS 141,600,000 /
 * Android・React 136,500,000）。コアに固定しないこと。
 *
 * @param zoomOffset `unifiedZoom = nativeZoom + zoomOffset`。512px タイルのベクタ
 *   エンジン（MapLibre / Mapbox / MapTiler / Azure Maps / TomTom web / Longdo web）は 1.0、
 *   256px 基準（MapKit JS / HERE for JavaScript）は 0.0。緯度に依存するプロバイダは
 *   {@link GroundScaleZoomAltitudeConverter} を使う。
 */
declare class WebMercatorZoomAltitudeConverter extends AbstractZoomAltitudeConverter {
    private readonly zoomOffset;
    constructor(zoom0Altitude?: number, zoomOffset?: number);
    /**
     * ネイティブズームに足すと統一ズームになる量。既定は緯度によらず `zoomOffset`。
     *
     * グラウンドスケール基準の SDK は緯度に依存するのでここを上書きする
     * （{@link GroundScaleZoomAltitudeConverter} を参照）。
     */
    protected zoomOffsetAt(_latitude: number): number;
    /** ネイティブズーム → 統一ズーム（Google Maps 基準）。 */
    toUnifiedZoom(nativeZoom: number, latitude?: number): number;
    /** 統一ズーム（Google Maps 基準） → ネイティブズーム。 */
    toNativeZoom(unifiedZoom: number, latitude?: number): number;
    /**
     * 緯度による水平スケール補正。極付近で発散しないよう緯度を ±85° に、
     * 係数を `MIN_COS_LAT` にクランプする。
     */
    protected cosLatitudeFactor(latitudeDeg: number): number;
    /** 傾きによる視距離補正。真横（90°）で発散しないよう `MIN_COS_TILT` にクランプする。 */
    protected cosTiltFactor(tiltDeg: number): number;
    zoomLevelToAltitude({ zoomLevel, latitude, tilt, }: {
        zoomLevel: number;
        latitude: number;
        tilt: number;
    }): number;
    altitudeToZoomLevel({ altitude, latitude, tilt, }: {
        altitude: number;
        latitude: number;
        tilt: number;
    }): number;
}
/**
 * グラウンドスケール基準（画面上の meter/pixel が緯度によらず一定）でズームを定義する
 * SDK 向け。Web Mercator 基準との差が `log2(cos φ)` なので、そこだけを足す。
 *
 * web のプロバイダで今これを使うものは無い（TomTom の web SDK は maplibre 系なので
 * オフセットは 1.0 固定）。ネイティブの TomTom SDK（android-for-tomtom /
 * ios-for-tomtom）がこちらを使っており、3 プラットフォームで形を揃えるために置いてある。
 *
 * @param baseZoomOffset 赤道でのオフセット。ネイティブ TomTom は 1.76（実測較正値）。
 */
declare class GroundScaleZoomAltitudeConverter extends WebMercatorZoomAltitudeConverter {
    private readonly baseZoomOffset;
    constructor(zoom0Altitude?: number, baseZoomOffset?: number);
    protected zoomOffsetAt(latitude: number): number;
}

declare abstract class AbstractMarkerController<ActualMarker> implements SlottedOverlayController, OverlayController<MarkerState, MarkerEntity<ActualMarker>, MarkerState> {
    readonly zIndex: number;
    private defaultIcon;
    private readonly draggingStates;
    /** タイル描画中のマーカー ID。android-sdk の各プロバイダが持つ tiledMarkerIds に対応する。 */
    protected readonly tiledMarkerIds: Set<string>;
    dragStartListener: OnMarkerEventHandler | null;
    dragListener: OnMarkerEventHandler | null;
    dragEndListener: OnMarkerEventHandler | null;
    animateStartListener: OnMarkerEventHandler | null;
    animateEndListener: OnMarkerEventHandler | null;
    /** 直近のカメラ位置。サブクラスのヒットテスト等が参照する。 */
    protected mapCameraPosition: MapCameraPosition | null;
    private semaphore;
    /** 待っているタイルの描き直し（`scheduleTiledMarkersChanged`）。走り始めたら null に戻す。 */
    private pendingTiledRefresh;
    markerManager: MarkerManager<ActualMarker>;
    renderer: MarkerOverlayRenderer<ActualMarker>;
    clickListener: OnMarkerEventHandler | null;
    constructor({ markerManager, renderer, clickListener, }: {
        markerManager: MarkerManager<ActualMarker>;
        renderer: MarkerOverlayRenderer<ActualMarker>;
        clickListener?: OnMarkerEventHandler | null;
    });
    /**
     * Nearest-entity lookup. Providers with icon-bounds hit testing
     * (screen-space tolerance) override this.
     */
    find(position: GeoPoint): MarkerEntity<ActualMarker> | null;
    composition(data: MarkerState[]): Promise<void>;
    has(state: MarkerState): boolean;
    /** ドラッグできるマーカーがあるか（`MarkerEventHost.hasDraggableMarker`） */
    hasDraggableMarker(): boolean;
    setOnClickListener(listener: OnMarkerEventHandler | null): void;
    setOnDragStart(listener: OnMarkerEventHandler | null): void;
    setOnDrag(listener: OnMarkerEventHandler | null): void;
    setOnDragEnd(listener: OnMarkerEventHandler | null): void;
    setOnAnimateStart(listener: OnMarkerEventHandler | null): void;
    setOnAnimateEnd(listener: OnMarkerEventHandler | null): void;
    /**
     * Return true if this marker should be rendered as a tile rather than an individual overlay.
     * `totalCount` is the total number of markers in the current composition call.
     */
    protected shouldTile(_state: MarkerState, _totalCount: number): boolean;
    /**
     * クリックを配送する。
     *
     * `clickable=false` のマーカーには配送しない。各プロバイダのクリック経路が
     * 先に弾いているが、ネイティブのクリックリスナー経由など
     * ヒットテストを通らない経路もあるため、出口でも守る。
     */
    dispatchClick(state: MarkerState): void;
    dispatchDragStart(state: MarkerState): void;
    dispatchDrag(state: MarkerState): void;
    dispatchDragEnd(state: MarkerState): void;
    dispatchAnimateStart(state: MarkerState): void;
    dispatchAnimateEnd(state: MarkerState): void;
    protected setDraggingState(markerState: MarkerState, dragging: boolean): void;
    protected isDragging(markerState: MarkerState): boolean;
    add(data: MarkerState[]): Promise<void>;
    /** Called when tiled markers are added or updated. Override in subclasses to manage tile overlay. */
    protected onTiledMarkersChanged(): Promise<void>;
    /**
     * 1 本ずつの変更からのタイルの描き直しを、1 フレームに 1 回へまとめる。
     *
     * ラベルの付け替えのように数十本が続けて変わると、1 本ごとに `onTiledMarkersChanged` が
     * 走り、そのたびに全件（街路樹なら 14 万件）を Service Worker へ送り直していた。続けて来た
     * 変更は `TILE_REFRESH_COALESCE_MS` の間に受けて、まとめて 1 回だけ描き直す。
     * android-sdk / ios-sdk の各プロバイダの `scheduleTileRefresh` と同じ。
     */
    private scheduleTiledMarkersChanged;
    /** Called after a provider marker is created and registered. */
    protected onMarkerAdded(_entity: MarkerEntity<ActualMarker>): void;
    update(state: MarkerState): Promise<void>;
    clear(): Promise<void>;
    onCameraChanged(mapCameraPosition: MapCameraPosition): Promise<void>;
    setMarkerAnimationOverlayHost(host: MarkerAnimationOverlayHost | null): void;
    destroy(): void;
    readonly kind: OverlayKind;
    hasId(id: string): boolean;
    compositionAny(data: unknown[]): Promise<void>;
    updateAny(state: unknown): Promise<void>;
    setClickListenerAny(listener: unknown): void;
    /**
     * マーカーは判定に画面投影が要るのでカスケードの別経路
     * （`BaseMapViewController.dispatchMarkerTap`）で扱う。ここでは当たらない。
     */
    resolveTap(_position: GeoPointInterface): OverlayHit | null;
}

interface ChangeParamsInterface<EntityType> {
    readonly current: EntityType;
    readonly prev: EntityType;
}
interface OverlayRendererInterface<ActualType, StateType, EntityType> {
    onAdd(data: StateType[]): Promise<Array<ActualType | null>> | Array<ActualType | null>;
    onChange(data: Array<ChangeParamsInterface<EntityType>>): Promise<Array<ActualType | null>> | Array<ActualType | null>;
    onRemove(data: EntityType[]): Promise<void> | void;
    onPostProcess(): Promise<void> | void;
}

interface NativeMapExtensionDescriptor {
    readonly id: string;
    readonly type: string;
    readonly payload: Record<string, unknown>;
}
interface NativeMapExtensionEvent {
    readonly extensionId: string;
    readonly eventName: string;
    readonly payload: Record<string, unknown>;
}
type NativeMapExtensionEventHandler = (event: NativeMapExtensionEvent) => void;
interface NativeMapExtensionCapable extends MapViewControllerInterface {
    upsertNativeMapExtension(extension: NativeMapExtensionDescriptor, eventHandler?: NativeMapExtensionEventHandler | null): void;
    removeNativeMapExtension(extensionId: string): void;
}
declare function isNativeMapExtensionCapable(controller: MapViewControllerInterface | null): controller is NativeMapExtensionCapable;

/**
 * The bubbles back to front: each stacked as the marker it belongs to, so the
 * bubble of the marker in front is in front (a bubble at a position as a marker
 * with no zIndex there). `headingDegrees` and `originLongitude` are the
 * camera's, as for `markerDrawOrder`. The UI layer draws them in this order.
 */
declare function sortInfoBubblesForStacking<B extends InfoBubbleEntry>(bubbles: readonly B[], headingDegrees?: number, originLongitude?: number): B[];

/** The bubble's look as values: what `<InfoBubble>` takes as props in each UI layer. */
interface InfoBubbleStyleValues {
    bubbleColor?: string;
    borderColor?: string;
    borderWidth?: number;
    contentPadding?: number;
    cornerRadius?: number;
    tailSize?: number;
}

interface MarkerOptions extends Partial<Omit<MarkerState, 'fingerPrint'>> {
    position: GeoPoint;
    id?: string;
    title?: string;
    zIndex?: number;
    opacity?: number;
}
interface CircleOptions {
    id?: string;
    center: GeoPoint;
    radius: number;
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWidth?: number;
    clickable?: boolean;
    visible?: boolean;
    zIndex?: number;
}
interface PolylineOptions {
    id?: string;
    path: GeoPoint[];
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWidth?: number;
    clickable?: boolean;
    visible?: boolean;
    zIndex?: number;
}
interface PolygonOptions {
    id?: string;
    path: GeoPoint[];
    holes?: GeoPoint[][];
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWidth?: number;
    clickable?: boolean;
    visible?: boolean;
    zIndex?: number;
}
interface GroundOverlayOptions {
    id?: string;
    bounds: GeoRectBounds;
    imageUrl: string;
    opacity?: number;
    clickable?: boolean;
    visible?: boolean;
    zIndex?: number;
}

/**
 * How far a collection (`<Markers>`, `<Circles>`, `<Polylines>`, `<Polygons>`)
 * is with putting its states on the map: for a list of thousands, the screen
 * shows nothing until they are drawn, and these say that work is going on.
 *
 * "On the map" is what each state's `onAdded` means: drawn natively, or, for a
 * state drawn in tiles, its tiles handed to the map. The work does not end
 * there for tiles, so the collection also counts as busy while its tiles are
 * being drawn ({@link AddProgressTracker.drawingChanged}): after a filter
 * change, and while the camera moves to where tiles are not drawn yet.
 *
 * - `onAddStart(total)`: a list was handed over, or tiles have been drawn for
 *   {@link DRAW_START_DELAY_MS} without one; `total` is how many states the
 *   list brought that are not on the map yet (0 when it only removed or
 *   updated states, or for tiles alone). An empty list after an empty one
 *   calls nothing.
 * - `onAddProgress(added, total)`: how many of them are on the map so far, at
 *   most every 100 ms, and once more with `added === total` before the end
 *   when `total` is not 0.
 * - `onAddEnd(total)`: all of them are on the map and nothing has been drawn
 *   for {@link SETTLE_MS}. A state taken out of the list before it got there
 *   no longer counts against the end.
 *
 * A list that brings new states while an earlier one is still being added
 * starts over: a new `onAddStart` with only the new states, and no `onAddEnd`
 * for the earlier list.
 */
interface AddProgressCallbacks {
    onAddStart?: (total: number) => void;
    onAddProgress?: (added: number, total: number) => void;
    onAddEnd?: (total: number) => void;
}

/**
 * Marker icon sizes shared by the bundled icon renderers.
 *
 * Mirrors `com.mapconductor.settings.MarkerIconSize` (Android) and `MarkerIconSize`
 * in `MapConductorCore` (iOS).
 */
declare const MarkerIconSize: Readonly<{
    Small: 32;
    Regular: 48;
    Large: 60;
}>;
/**
 * SDK-wide tuning constants.
 *
 * Mirrors `com.mapconductor.settings.Settings` (Android) and `Settings` in
 * `MapConductorCore` (iOS); member names and values are kept in sync across the
 * three platforms so that behaviour is portable.
 *
 * Lengths are CSS pixels here, `dp` on Android and points on iOS. Durations are in
 * milliseconds on all three platforms.
 */
declare const Settings: Readonly<{
    Default: Readonly<{
        tapTolerance: 48;
        markerDropAnimateDuration: 300;
        markerBounceAnimateDuration: 2000;
        iconSize: 48;
        iconStroke: 1;
        composeEventDebounce: 5;
    }>;
}>;

/**
 * The gesture handlers MapLibre GL JS exposes on its map object.
 *
 * Mapbox GL JS, the MapTiler SDK and the TomTom Maps SDK are all MapLibre/Mapbox
 * GL forks and expose the same handlers, so the four providers share one
 * implementation. Typed structurally rather than against any one SDK's types so
 * that this stays in the core package.
 */
interface GlGestureHandler {
    enable(): void;
    disable(): void;
}
interface GlTouchZoomRotateHandler extends GlGestureHandler {
    enableRotation(): void;
    disableRotation(): void;
}
interface GlGestureHandlers {
    dragPan: GlGestureHandler;
    scrollZoom: GlGestureHandler;
    doubleClickZoom: GlGestureHandler;
    touchZoomRotate: GlTouchZoomRotateHandler;
    dragRotate: GlGestureHandler;
    touchPitch: GlGestureHandler;
}
/**
 * Applies {@link MapUISettings} to a MapLibre-GL-style map.
 *
 * Two handlers cover more than one gesture, and neither can be split apart, so
 * the flags cannot always be honoured independently:
 *
 * - `touchZoomRotate` drives both pinch-zoom and pinch-rotate. It has to stay on
 *   for either, so disabling zoom while rotation is still wanted leaves
 *   pinch-zoom working.
 * - `dragRotate` rotates *and* pitches on a right-button drag, so a map that
 *   allows rotation also allows tilting with the mouse.
 *
 * Each case logs a one-time warning naming the gesture that stays available.
 */
declare function applyGlMapUISettings(map: Partial<GlGestureHandlers> | null | undefined, settings: MapUISettings, provider: string): void;

/** 円リング近似の既定分割数。 */
declare const DEFAULT_CIRCLE_SEGMENTS = 128;
/** 経度を [-180, 180] へ正規化する（geometry モジュール共有ヘルパー）。 */
declare function normalizeLngDegrees(lng: number): number;
/**
 * 円を頂点列（開いたリング）へ変換する共通ジオメトリ。各アダプターはこの結果を
 * 自 SDK の型へ変換して描画するだけにする（円の形状定義を全プロバイダで統一する）。
 *
 * - geodesic=true : 球面上で中心から等距離のリング（`Spherical.computeOffset`）。
 * - geodesic=false: 中心緯度の局所平面（正距円筒）近似での等距離リング。
 *   小さな半径・低〜中緯度では geodesic とほぼ一致する。
 *
 * 経度は中心経度まわりに連続化（unwrap）して返す。±180 を跨ぐ円でも経度が飛ばないため、
 * 範囲外経度を扱える GL 系 SDK（Mapbox GL / MapLibre GL 等）はこのまま 1 枚の
 * ポリゴンとして描画できる（子午線の継ぎ目が出ない）。経度 ±180 に制約のある SDK は、
 * 各点を normalize してから `splitRingByMeridian` で分割すること。
 *
 * リングは閉じていない（必要なら `closeRing` を使う）。半径 0 以下・分割数 3 未満は
 * 空配列を返す。android-sdk / ios-sdk の `circleToRing` と同一仕様。
 */
declare function circleToRing(center: GeoPoint, radiusMeters: number, geodesic: boolean, segments?: number): GeoPoint[];
/** リングが閉じていなければ先頭点を末尾へ追加して閉じる。 */
declare function closeRing(ring: GeoPoint[]): GeoPoint[];

/** ポリゴンの外周リングと穴リング。リングは閉じていない。 */
interface PolygonRings {
    outerRings: GeoPoint[][];
    holeRings: GeoPoint[][];
}
/** geodesic に応じた補間で点列を密度化し、緯度経度を正規化して返す。 */
declare function densifyAndNormalize(points: GeoPoint[], geodesic: boolean, maxSegmentLength?: number): GeoPoint[];
/**
 * ポリゴンのリング（外周・穴）を、閉じる辺（末尾 → 先頭）も含めて密度化する。
 *
 * geodesic なら大圏（`WGS84Geodesic`）、そうでなければ緯度経度の線形補間（`Planar`）。
 * どちらの `createInterpolatePoints` も隣り合う点の間しか補間しないため、開いたリング
 * （末尾 ≠ 先頭）をそのまま渡すと閉じる辺だけが補間されず、描画側で閉じたときに直線の弦に
 * なる。ポリゴンの輪郭はリングを閉じてからポリラインとして密度化するので、塗りと輪郭で
 * 閉じる辺の形が食い違う（geodesic=false でも、線形補間の辺はメルカトル上でわずかに曲がる）。
 * ここでは閉じる辺も他の辺と同じ方式で補間する。
 *
 * 入力が開いたリングなら開いたまま（末尾に先頭の重複点を付けない）、閉じたリングなら閉じた
 * まま返す。正規化はしない。頂点 2 未満の入力はそのまま `createInterpolatePoints` に渡す。
 */
declare function densifyPolygonRing(ring: GeoPoint[], geodesic: boolean, maxSegmentLength?: number): GeoPoint[];
/**
 * ポリライン用パイプライン（分割版）。密度化・正規化後に子午線で分割したセグメント列を返す。
 * 頂点 2 未満の入力、および分割で 2 点未満になったセグメントは除く（空配列になり得る）。
 */
declare function buildPolylineSegments(points: GeoPoint[], geodesic: boolean): GeoPoint[][];
/**
 * ポリゴン用パイプライン（分割版）。外周を密度化→分割し、穴も同じ方式で密度化する。
 *
 * 外周が子午線で複数リングに分割された場合、穴を分割後の各ピースへ再割当てできないため
 * 穴を含めない（従来から全 GeoJSON 系ドライバー共通の仕様）。頂点 3 未満の外周入力は
 * 空の結果を返し、3 点未満に縮退したリングは除外する。
 */
declare function buildPolygonRings(points: GeoPoint[], holes: GeoPoint[][], geodesic: boolean): PolygonRings;
/**
 * ポリライン用パイプライン（unwrap 版）。密度化後に経度を連続化した単一パスを返す。
 * 頂点 2 未満の入力は空配列を返す。
 */
declare function buildUnwrappedPolylinePath(points: GeoPoint[], geodesic: boolean, maxSegmentLength?: number): GeoPoint[];
/**
 * ポリゴン用パイプライン（unwrap 版）。外周・穴とも密度化し、外周の先頭経度を基準に
 * 同一の連続座標系へ unwrap する（±180 跨ぎでも常に外周 1 リング + 全穴を返せる）。
 * 頂点 3 未満の外周入力は空の結果を返し、3 点未満に縮退した穴は除外する。
 */
declare function buildUnwrappedPolygonRings(points: GeoPoint[], holes: GeoPoint[][], geodesic: boolean, maxSegmentLength?: number): PolygonRings;

/**
 * WebView 系ドライバー（MapTiler／Longdo 等）向けの GeoJSON Feature 文字列ビルダー。
 *
 * 座標は経度・緯度の順。properties は常に空オブジェクトで、数値座標のみを扱うため
 * エスケープは不要。出力形式は android-sdk / ios-sdk の実装と互換。
 */
declare const OverlayGeoJson: {
    /** MultiLineString の Feature を生成する。セグメントが空なら null。 */
    multiLineStringFeature(segments: GeoPoint[][]): string | null;
    /**
     * Polygon（外周 1 つ＋穴）または MultiPolygon（外周複数、穴なし）の Feature を生成する。
     * 各リングは自動的に閉じる。外周が空なら null。
     */
    polygonFeature(rings: PolygonRings): string | null;
    /** 穴のないリング列（円の分割結果等）を Polygon／MultiPolygon の Feature へ変換する。 */
    ringsFeature(rings: GeoPoint[][]): string | null;
};

/**
 * 閉じたリング（開いた頂点列として渡す）を ±180 子午線で分割する。
 *
 * `splitByMeridian` は開いたパス用で、末尾→先頭のラップセグメントを見ないため、
 * 子午線を偶数回跨ぐリングでは「最初の断片」と「最後の断片」が本来ひとつながりの
 * ピースなのに別々に閉じられ、隙間（くさび）が生じる。ここでは最初の交差の直後から
 * 始まるようにリングを回転させ、ラップセグメントも含めて分割したうえで、先頭と末尾の
 * 断片を結合して正しいピース分割を返す。
 *
 * 交差が無ければ入力リングをそのまま 1 断片として返す。
 * android-sdk / ios-sdk の `splitRingByMeridian` と同一仕様。
 */
declare function splitRingByMeridian(ring: GeoPoint[], geodesic: boolean): GeoPoint[][];

declare function toRadians(degrees: number): number;
declare function toDegrees(radians: number): number;

declare function computeDistanceBetween$1(from: GeoPoint, to: GeoPoint): number;
declare function computeHeading$1(from: GeoPoint, to: GeoPoint): number;
declare function computeOffset$1({ origin, distance, heading, }: {
    origin: GeoPoint;
    distance: number;
    heading: number;
}): GeoPoint;
declare function computeOffsetOrigin$1({ to, distance, heading, }: {
    to: GeoPoint;
    distance: number;
    heading: number;
}): GeoPoint | null;
declare function computeLength$1(path: GeoPoint[]): number;
declare function computeArea$1(path: GeoPoint[]): number;
/**
 * Signed area of a closed path in square meters.
 * Positive for a clockwise ring, negative for a counter-clockwise ring
 * (as seen on a north-up map, e.g. SW -> NW -> NE -> SE is clockwise and positive).
 */
declare function computeSignedArea$1(path: GeoPoint[]): number;
declare function interpolate$1({ from, to, fraction, }: {
    from: GeoPoint;
    to: GeoPoint;
    fraction: number;
}): GeoPoint;

declare namespace Spherical {
  export {
    computeArea$1 as computeArea,
    computeDistanceBetween$1 as computeDistanceBetween,
    computeHeading$1 as computeHeading,
    computeLength$1 as computeLength,
    computeOffset$1 as computeOffset,
    computeOffsetOrigin$1 as computeOffsetOrigin,
    computeSignedArea$1 as computeSignedArea,
    interpolate$1 as interpolate,
  };
}

declare function densifyAlongGeodesic(points: GeoPoint[], maxSegmentLength?: number): GeoPoint[];

type GeodesicPointDistancePair = [GeoPoint, number];
declare function geodesicPointOnLineOrNull({ from, to, position, thresholdMeters, }: {
    from: GeoPoint;
    to: GeoPoint;
    position: GeoPoint;
    thresholdMeters: number;
}): GeodesicPointDistancePair | null;

declare function computeDistanceBetween(from: GeoPoint, to: GeoPoint): number;
declare function computeHeading(from: GeoPoint, to: GeoPoint): number;
declare function computeOffset({ origin, distance, heading, }: {
    origin: GeoPoint;
    distance: number;
    heading: number;
}): GeoPoint;
declare function computeOffsetOrigin({ to, distance, heading, }: {
    to: GeoPoint;
    distance: number;
    heading: number;
}): GeoPoint | null;
declare function computeLength(path: GeoPoint[]): number;
/**
 * Ellipsoidal (authalic-sphere) signed area of a closed path in square meters.
 * The sign follows `Spherical.computeSignedArea`: positive for a clockwise ring,
 * negative for a counter-clockwise ring (as seen on a north-up map).
 */
declare function computeSignedArea(path: GeoPoint[]): number;
declare function computeArea(path: GeoPoint[]): number;
declare function interpolate({ from, to, fraction, }: {
    from: GeoPoint;
    to: GeoPoint;
    fraction: number;
}): GeoPoint;

declare const WGS84Geodesic_computeArea: typeof computeArea;
declare const WGS84Geodesic_computeDistanceBetween: typeof computeDistanceBetween;
declare const WGS84Geodesic_computeHeading: typeof computeHeading;
declare const WGS84Geodesic_computeLength: typeof computeLength;
declare const WGS84Geodesic_computeOffset: typeof computeOffset;
declare const WGS84Geodesic_computeOffsetOrigin: typeof computeOffsetOrigin;
declare const WGS84Geodesic_computeSignedArea: typeof computeSignedArea;
declare const WGS84Geodesic_interpolate: typeof interpolate;
declare namespace WGS84Geodesic {
  export {
    WGS84Geodesic_computeArea as computeArea,
    WGS84Geodesic_computeDistanceBetween as computeDistanceBetween,
    WGS84Geodesic_computeHeading as computeHeading,
    WGS84Geodesic_computeLength as computeLength,
    WGS84Geodesic_computeOffset as computeOffset,
    WGS84Geodesic_computeOffsetOrigin as computeOffsetOrigin,
    WGS84Geodesic_computeSignedArea as computeSignedArea,
    densifyAlongGeodesic as createInterpolatePoints,
    WGS84Geodesic_interpolate as interpolate,
    geodesicPointOnLineOrNull as pointOnLineOrNull,
  };
}

declare function planarInterpolate({ from, to, fraction, }: {
    from: GeoPoint;
    to: GeoPoint;
    fraction: number;
}): GeoPoint;

/**
 * 非測地線（直線補間）の点列を密度化する。
 *
 * 分割数はセグメント長に応じて決める（densifyAlongGeodesic と同じ方式）。固定分割だと
 * 短いセグメントが多い多頂点ポリゴンで点数が頂点数×分割数に膨れ上がり、描画が極端に
 * 遅くなるため、maxSegmentLength を超えるセグメントのみ分割する。
 * android-sdk / ios-sdk と同一仕様。
 */
declare function densifyAlongStraightLine(points: GeoPoint[], maxSegmentLength?: number): GeoPoint[];

type PointDistancePair = [GeoPoint, number];
declare function linearPointOnLineOrNull({ from, to, position, thresholdMeters, }: {
    from: GeoPoint;
    to: GeoPoint;
    position: GeoPoint;
    thresholdMeters: number;
}): PointDistancePair | null;

declare namespace Planar {
  export {
    densifyAlongStraightLine as createInterpolatePoints,
    planarInterpolate as interpolate,
    linearPointOnLineOrNull as pointOnLineOrNull,
  };
}

declare function calculateMetersPerPixel({ latitude, zoom, tileSize, }: {
    latitude: number;
    zoom: number;
    tileSize?: number;
}): number;

declare function closestPointOnSegment({ startPoint, endPoint, testPoint, }: {
    startPoint: Offset;
    endPoint: Offset;
    testPoint: Offset;
}): Offset;

declare function createOppositeMeridianPoint(point: GeoPoint): GeoPoint;

declare function expandBounds(bounds: GeoRectBounds, margin: number): GeoRectBounds;

declare function interpolateAtMeridianGeodesic(from: GeoPoint, to: GeoPoint): GeoPoint;

declare function interpolateAtMeridianLinear(from: GeoPoint, to: GeoPoint): GeoPoint;

declare function createSegmentBounds({ point1, point2, geodesic, }: {
    point1: GeoPoint;
    point2: GeoPoint;
    geodesic?: boolean;
}): GeoRectBounds;
declare function segmentIntersectsRegion({ start, end, region, geodesic, }: {
    start: GeoPoint;
    end: GeoPoint;
    region: GeoRectBounds;
    geodesic?: boolean;
}): boolean;

declare function splitByMeridian(points: GeoPoint[], geodesic: boolean): GeoPoint[][];

export { AbstractCircleOverlayRenderer, AbstractGroundImageOverlayRenderer, AbstractMarkerController, AbstractMarkerIcon, AbstractMarkerOverlayRenderer, AbstractMarkerRenderingStrategy, AbstractPolygonOverlayRenderer, AbstractPolylineOverlayRenderer, AbstractViewportStrategy, AbstractZoomAltitudeConverter, AddProgressTracker, BLANK_MAP_STYLE, BLANK_MAP_STYLE_URL, BaseMapViewController, BytesSource, CANONICAL_ORDER, CIRCLE_TILE_LAYER_ID, CircleController, CircleManager, CircleOverlay, CircleTileSet, CircleTiler, CircleTilingOptions, CollectorMarkerOverlayRenderer, ColorDefaultIcon, DEFAULT_CIRCLE_SEGMENTS, DEFAULT_RASTER_LAYER_USER_AGENT, DRAW_START_DELAY_MS, DefaultMarkerEventController, DefaultMarkerIcon, Direction6, Direction6Delta, Directory, DriverConformanceViolation, Earth, EmptyMapServiceRegistry, FlatJson, GEOPACKAGE_TILE_EXTENT, GROUND_IMAGE_DEFAULT_TILE_SIZE, GeoGridIndex, GeoPackage, GeoPackageFeatureTable, GeoPackageRTree, GeoPackageTilePyramid, GeoPackageVectorTiles, GeoPoint, GroundImageController, GroundImageManager, GroundImageOverlay, GroundScaleZoomAltitudeConverter, HexGeocellImpl, HttpRangeSource, IconImageCache, ImageDefaultIcon, ImageIcon, InitState, LocalTileServer, MAP_CAPABILITIES, MARKER_HIT_RADIUS_MOUSE_PX, MARKER_HIT_RADIUS_TOUCH_PX, MARKER_HIT_SEARCH_RADIUS_PX, MARKER_RENDER_BATCH_SIZE, MAX_TILE_PIXEL_RATIO, MapCameraPosition, MapCapabilityStatus, MapCoordinateSystem, MapDiagnostics, MapDriverConformance, MapOverlayRegistry, MapPaddings, MapProjection, MapProvider, MapProviderType, MapServiceRegistrations, MapUISettings, MapUISettingsDiagnostics, MapViewBase, MapViewBinder, MapViewHolderBase, MapViewScope, MapViewState, MapViewStyleHost, MarkerAnimation, MarkerAnimationStore, MarkerDrawOrderView, MarkerGrid, MarkerIconSize, MarkerManager, MarkerOverlay, MarkerRenderingSupportKey, MarkerTileRenderer, MarkerTilingOptions, MutableMapServiceRegistry, Mutex, NoCameraRestriction, OVERLAY_KINDS, OVERLAY_STACK_ORDER, OverlayCollector, OverlayGeoJson, OverlayHitResolver, OwnedOverlays, PMTILES_HEADER_LENGTH, PMTilesArchive, PMTilesChangedError, PMTilesCompression, PMTilesTileType, PMTilesV2, POLYGON_TILE_LAYER_ID, POLYLINE_TILE_LAYER_ID, Planar, PolygonController, PolygonManager, PolygonOverlay, PolygonTileSet, PolygonTiler, PolygonTilingOptions, PolylineController, PolylineManager, PolylineOverlay, PolylineTileSet, PolylineTiler, PolylineTilingOptions, ProjectedUnit, RasterHeaderRuleSet, RasterLayerController, RasterLayerManager, RasterLayerOverlay, RasterLayerSource, RasterTilePreferenceKey, SETTLE_MS, ScreenProjectionRequirement, Settings, Spherical, SqliteDatabase, StrategyMarkerController, StyleMutationStore, TRANSPARENT_TILE_PNG, TileActivity, TileRenderFailedError, TileScheme, TileServerRegistry, V2Directory, VectorStyleAsDesign, VectorStyleMutationSupportKey, VectorStyleSupportKey, WEB_MERCATOR_MAX_EXTENT_METERS, WEB_MERCATOR_MAX_LATITUDE, WGS84, WGS84Geodesic, WebMercator, WebMercatorZoomAltitudeConverter, applyGlMapUISettings, applyStyleMutations, bearingFromNativeHeading, bearingFromNativeRotation, bounceInterpolation, boundsRing, bridgeHolesIntoSingleRing, bridgeHolesIntoSingleRingWrapAware, buildPolygonRings, buildPolylineSegments, buildUnwrappedPolygonRings, buildUnwrappedPolylinePath, buildVisibleRegion, calculateMetersPerPixel, cameraFromPaddedCenter, cameraWithPaddedCenter, capabilityOfGesture, circleMutations, circleTileExtent, circleTileRasterLayerState, circleToRing, closeRing, closestPointOnSegment, combineHash, compareOverlayStackKeys, computeArea$1 as computeArea, computeDistanceBetween$1 as computeDistanceBetween, computeFitBoundsCameraPosition, computeHeading$1 as computeHeading, computeLength$1 as computeLength, computeOffset$1 as computeOffset, computeOffsetOrigin$1 as computeOffsetOrigin, computeSignedArea$1 as computeSignedArea, computeDistanceBetween as computeWGS84DistanceBetween, createCircleEntity, createCircleState, createCollectorMarkerRenderingSupport, createDefaultIcon, createFingerPrint, createGeoPoint, createGeoRectBounds, createGroundImageEntity, createGroundImageState, createHexCell, createHexCoord, createIdentifiedHexCell, createMapCameraPosition, createMapServiceKey, createMarkerEntity, createMarkerFingerPrint, createMarkerState, createOffset, createOppositeMeridianPoint, createOverlayHit, createPolygonEntity, createPolygonState, createPolylineEntity, createPolylineState, createRandomId, createRasterLayerEntity, createRasterLayerState, createRectangleState, createSegmentBounds, createSubject, createTileWorkerHandler, decodeGeoPackageGeometry, decodePolyline, decompress, densifyAndNormalize, densifyPolygonRing, describeStyleMutations, encodePolyline, ensureInfoBubbleStyles, expandBounds, fingerPrintEquals, fromGeoPoint, fromLatLng, fromLatLong, fromLngLat, fromLongLat, generateIdFromHashes, geoPackageClickBox, geoPackageGeometryHit, getNeighbors, hashBool, hashDefaultMarkerIcon, hashGeoPoint, hashNullable, hashNum, hashObj, hashStr, hexCellToIdPrefix, hexCoordToString, infoBubbleOffset, infoBubblePropsRule, ingestMarkers, interpolate$1 as interpolate, interpolateAtMeridianGeodesic, interpolateAtMeridianLinear, interpolate as interpolateWGS84, isEmptyCameraRestriction, isFullySupported, isKnownUnsupported, isNativeDescribableStyle, isNativeMapExtensionCapable, isRasterTileType, isSlottedOverlayController, isUsable, isWebMercator, longHashCode, mapCapabilityFromId, mapViewStateInternal, markerDrawOrder, markerHitShape, markerIconExtentPx, markerIconHashCode, markerSearchBounds, normalizeLngDegrees, notifyOverlaysAdded, overlayStackBand, overlayStackBeforeId, overlayStackZ, paddedCameraCenter, paddedCameraTarget, parsePMTilesHeader, parseStyleMutations, parseTilePixelRatio, pickMarkerHit, pickMarkerIndex, pmtilesByteSourceOf, pmtilesTileTypeName, polygonMutations, polygonOf, polygonTileRasterLayerState, polylineMutations, polylineTileRasterLayerState, preferMarkerHit, resolveAttributionRules, resolveCameraRestriction, resolveHoles, resolveMapAttributions, resolveMapUISettings, resolveRasterAttributions, reverseStyleMutation, samePoints, segmentIntersectsRegion, sortByMarkerDrawOrder, sortInfoBubblesForStacking, splitByMeridian, splitRingByMeridian, styleMutationLayerId, styleMutationProperty, styleMutationTarget, subscribeOverlaysAdded, syncCircleState, syncMarkerState, syncPolygonState, syncPolylineState, tilePixelRatio, tilePixelRatioSuffix, toDegrees, toInt, toNativeHeading, toNativeRotation, toRadians, unionHoleRings, unionHoles, unionHolesInPlace, vectorStyleKey, viewportSizeOf, withRasterHeaderTransform, wrapClickedPoint };
export type { AddParams, AddProgressCallbacks, AddProgressTimers, AnyMarkerRenderingSupport, AttributionRule, BitmapIcon, CameraOptions, CameraPaddingsParams, CameraPaddingsViewport, CameraRestriction, ChangeParams, ChangeParamsInterface, CircleAddParams, CircleCapable, CircleChangeParams, CircleEntity, CircleEvent, CircleFingerPrint, CircleManagerInterface, CircleOptions, CircleOverlayRenderer, CircleState, CircleStateCopyParams, CreateMarkerStateParams, DecodedGeoPackageGeometry, DefaultMarkerIconOptions, FitBoundsCameraResult, GeoPackageContent, GeoPackageEnvelope, GeoPackageFeature, GeoPackageGeometry, GeoPackageGeometryColumn, GeoPackageLonLatBounds, GeoPackagePosition, GeoPackagePropertyValue, GeoPackageSkippedTable, GeoPackageSpatialRefSys, GeoPackageTileFormat, GeoPackageTileMatrix, GeoPackageVectorTilesOptions, GeoPointInterface, GeoRectBounds, GlGestureHandler, GlGestureHandlers, GlMarkerDragMap, GlTouchZoomRotateHandler, GroundImageAddParams, GroundImageCapable, GroundImageChangeParams, GroundImageEntity, GroundImageEvent, GroundImageFingerPrint, GroundImageManagerInterface, GroundImageOverlayRenderer, GroundImageState, GroundImageStateCopyParams, GroundOverlayOptions, HexCell, HexCoord, HexGeocell, HexGeocell as HexGeocellInterface, IdentifiedHexCell, ImageDefaultIconOptions, ImageIconOptions, ImageSource, InfoBubbleEntry, InfoBubblePropsRule, InfoBubbleStyleValues, LocalTileServerOptions, MapCameraPositionCopyParams, MapCameraPositionInterface, MapCapability, MapConfig, MapDesignTypeInterface, MapDiagnosticLevel, MapDiagnosticsSink, MapGesture, MapOverlayInterface, MapPaddingsInterface, MapServiceKey, MapServiceRegistration, MapServiceRegistry, MapStyleHost, MapStyleInstallation, MapViewBaseProps, MapViewBinderHooks, MapViewControllerInterface, MapViewHolder, MapViewStateInterface, MapViewStateInternal, MapViewStateOptions, MapViewStyle, MarkerAnimationOverlayEntry, MarkerAnimationOverlayHost, MarkerCapable, MarkerEntity, MarkerEventController, MarkerEventHost, MarkerFingerPrint, MarkerHit, MarkerHitRect, MarkerIcon, MarkerIngestionResult, MarkerLabelHorizontalPosition, MarkerLabelPosition, MarkerLabelVerticalPosition, MarkerManagerStats, MarkerOptions, MarkerOverlayRenderer, MarkerRenderingStrategy, MarkerRenderingSupport, MarkerState, MarkerStateCopyParams, NativeDescribableStyle, NativeMapExtensionCapable, NativeMapExtensionDescriptor, NativeMapExtensionEvent, NativeMapExtensionEventHandler, NativeStyleDescriptor, Offset, OnCameraMoveHandler, OnCircleAddedHandler, OnCircleEventHandler, OnGroundImageAddedHandler, OnGroundImageEventHandler, OnMapEventHandler, OnMapInitializedHandler, OnMapLoadedHandler, OnMarkerEventHandler, OnPolygonAddedHandler, OnPolygonEventHandler, OnPolylineAddedHandler, OnPolylineEventHandler, OnRasterLayerAddedHandler, OnRasterLayerEventHandler, OnRectangleAddedHandler, OnRectangleEventHandler, OverlayController, OverlayControllerLike, OverlayHit, OverlayKind, OverlayRendererInterface, OverlayStackKey, PMTilesByteSource, PMTilesHeader, PolygonAddParams, PolygonCapable, PolygonChangeParams, PolygonEntity, PolygonEvent, PolygonFingerPrint, PolygonManagerInterface, PolygonOptions, PolygonOverlayRenderer, PolygonRings, PolygonState, PolygonStateCopyParams, PolylineAddParams, PolylineCapable, PolylineChangeParams, PolylineEntity, PolylineEvent, PolylineFingerPrint, PolylineHitResult, PolylineManagerInterface, PolylineOptions, PolylineOverlayRenderer, PolylineState, PolylineStateCopyParams, PreparedLabel, PreparedMarker, Projection, RasterAttributionRule, RasterHeaderRule, RasterHeaderSupport, RasterLayerAddParams, RasterLayerCapable, RasterLayerChangeParams, RasterLayerEntity, RasterLayerEvent, RasterLayerFingerPrint, RasterLayerManagerInterface, RasterLayerMounting, RasterLayerOverlayRenderer, RasterLayerState, RasterLayerStateCopyParams, RasterRequestParameters, RasterTilePreference, RasterTransformRequest, RectangleEvent, RectangleState, RectangleStateCopyParams, RectangleStateParams, SWCircle, SWPolygon, SWPolyline, ScreenOffsetResult, Serializable, SlottedOverlayController, SqliteColumn, SqliteFileHeader, SqliteIndexColumn, SqliteIndexInfo, SqliteOpenOptions, SqliteRow, SqliteTableInfo, SqliteTextEncoding, SqliteValue, StyleMutation, StylePatchableMap, TileOutcome, TileProvider, TileRenderRequest, TileRenderResponse, TileRequest, TileRouteOptions, VectorStyleMutationSupport, VectorStyleSupport, ViewportSize, VisibleRegion };
