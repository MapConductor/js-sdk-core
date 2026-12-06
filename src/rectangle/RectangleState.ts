import { createGeoPoint, type GeoPoint } from "../features/GeoPoint";
import { createGeoRectBounds, type GeoRectBounds } from "../features/GeoRectBounds";
import { combineHash, generateIdFromHashes, hashBool, hashGeoPoint, hashNum, hashObj } from "../features/hash-utils";
import type { Serializable } from "../marker";
import { createPolygonState, type PolygonEvent, type PolygonState } from "../polygon/PolygonState";

export interface RectangleEvent<TExtra extends Serializable = Serializable> {
    state: RectangleState<TExtra>;
    /** Where it was tapped, already wrapped into [-180, 180] by the polygon event. */
    clicked: GeoPoint;
}

// メソッド記法で引数を双変にする（OnPolygonEventHandler と同じ）。
export type OnRectangleEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(event: RectangleEvent<TExtra>): void;
}["bivarianceHack"];

/** Receives the state whose rectangle was just added to the map. */
export type OnRectangleAddedHandler<TExtra extends Serializable = Serializable> = {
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
export interface RectangleState<TExtra extends Serializable = Serializable> {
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
     * The polygon that draws this rectangle. Its id is this rectangle's id with
     * `rectangle:` in front, so it never takes the place of a polygon.
     * @internal
     */
    readonly polygon: PolygonState<TExtra>;
    /**
     * Copies this state, carrying every property over unless overridden. As for
     * the other states, `id` is recomputed unless one is passed.
     */
    copy(opts?: RectangleStateCopyParams<TExtra>): RectangleState<TExtra>;
    equals(other: unknown): boolean;
    hashCode(): number;
}

export interface RectangleStateParams<TExtra extends Serializable = Serializable> {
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

export type RectangleStateCopyParams<TExtra extends Serializable = Serializable> = Partial<RectangleStateParams<TExtra>>;

function copyOf(bounds: GeoRectBounds): GeoRectBounds {
    return createGeoRectBounds({ southWest: bounds.southWest, northEast: bounds.northEast });
}

function boundsHashCode(bounds: GeoRectBounds): number {
    const sw = bounds.southWest == null ? 0 : hashGeoPoint(bounds.southWest);
    const ne = bounds.northEast == null ? 0 : hashGeoPoint(bounds.northEast);
    return combineHash(sw, ne);
}

/**
 * The ring, from the south-west corner anticlockwise. Across the 180th
 * meridian the east edge goes past 180 so the ring takes the short way.
 */
function corners(bounds: GeoRectBounds): GeoPoint[] {
    const sw = bounds.southWest;
    const ne = bounds.northEast;
    if (sw == null || ne == null) return [];
    const west = sw.longitude;
    const east = ne.longitude < west ? ne.longitude + 360 : ne.longitude;
    return [
        createGeoPoint({ latitude: sw.latitude, longitude: west }),
        createGeoPoint({ latitude: sw.latitude, longitude: east }),
        createGeoPoint({ latitude: ne.latitude, longitude: east }),
        createGeoPoint({ latitude: ne.latitude, longitude: west }),
    ];
}

class RectangleStateValue<TExtra extends Serializable = Serializable> implements RectangleState<TExtra> {
    readonly id: string;
    readonly polygon: PolygonState<TExtra>;
    private _bounds: GeoRectBounds;
    private _onClick: OnRectangleEventHandler<TExtra> | null;
    private _onAdded: OnRectangleAddedHandler<TExtra> | null;

    constructor(params: RectangleStateParams<TExtra>) {
        const strokeColor = params.strokeColor ?? "#000000";
        const strokeWidth = params.strokeWidth ?? 1;
        const fillColor = params.fillColor ?? "transparent";
        const clickable = params.clickable ?? true;
        const extra = params.extra ?? null;
        this.id =
            params.id ??
            generateIdFromHashes([
                boundsHashCode(params.bounds),
                hashObj(strokeColor),
                hashNum(strokeWidth),
                hashObj(fillColor),
                hashBool(clickable),
                extra == null ? 0 : hashObj(extra),
            ]).toString();
        this._bounds = copyOf(params.bounds);
        this._onClick = params.onClick ?? null;
        this._onAdded = params.onAdded ?? null;
        this.polygon = createPolygonState<TExtra>({
            points: corners(params.bounds),
            id: `rectangle:${this.id}`,
            strokeColor,
            strokeWidth,
            fillColor,
            geodesic: false,
            clickable,
            zIndex: params.zIndex ?? 0,
            extra,
            onClick: (event: PolygonEvent<TExtra>) => this._onClick?.({ state: this, clicked: event.clicked }),
            onAdded: () => this._onAdded?.(this),
        });
    }

    get bounds(): GeoRectBounds { return copyOf(this._bounds); }
    set bounds(v: GeoRectBounds) {
        this._bounds = copyOf(v);
        this.polygon.points = corners(v);
    }
    get strokeColor() { return this.polygon.strokeColor; }
    set strokeColor(v: string) { this.polygon.strokeColor = v; }
    get strokeWidth() { return this.polygon.strokeWidth; }
    set strokeWidth(v: number) { this.polygon.strokeWidth = v; }
    get fillColor() { return this.polygon.fillColor; }
    set fillColor(v: string) { this.polygon.fillColor = v; }
    get clickable() { return this.polygon.clickable; }
    set clickable(v: boolean) { this.polygon.clickable = v; }
    get zIndex() { return this.polygon.zIndex; }
    set zIndex(v: number) { this.polygon.zIndex = v; }
    get extra() { return this.polygon.extra; }
    set extra(v: TExtra | null) { this.polygon.extra = v; }
    get onClick() { return this._onClick; }
    set onClick(v: OnRectangleEventHandler<TExtra> | null) { this._onClick = v; }
    get onAdded() { return this._onAdded; }
    set onAdded(v: OnRectangleAddedHandler<TExtra> | null) { this._onAdded = v; }

    copy(opts: RectangleStateCopyParams<TExtra> = {}): RectangleState<TExtra> {
        return createRectangleState<TExtra>({
            bounds: opts.bounds ?? this._bounds,
            id: opts.id ?? null,
            strokeColor: opts.strokeColor ?? this.strokeColor,
            strokeWidth: opts.strokeWidth ?? this.strokeWidth,
            fillColor: opts.fillColor ?? this.fillColor,
            clickable: opts.clickable ?? this.clickable,
            zIndex: opts.zIndex ?? this.zIndex,
            extra: "extra" in opts ? opts.extra ?? null : this.extra,
            onClick: "onClick" in opts ? opts.onClick ?? null : this._onClick,
            onAdded: "onAdded" in opts ? opts.onAdded ?? null : this._onAdded,
        });
    }

    equals(other: unknown): boolean {
        return other instanceof RectangleStateValue && this.polygon.equals(other.polygon);
    }

    hashCode(): number {
        return this.polygon.hashCode();
    }
}

export function createRectangleState<TExtra extends Serializable = Serializable>(
    params: RectangleStateParams<TExtra>,
): RectangleState<TExtra> {
    return new RectangleStateValue<TExtra>(params);
}
