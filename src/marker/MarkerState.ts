import { GeoPoint } from "../features";
import {
    combineHash,
    generateIdFromHashes,
    hashBool,
    hashNum,
    hashObj,
    toInt,
} from "../features/hash-utils";
import { createSubject } from "../features/subscribe";
import { createFingerPrint, markerIconHashCode, MarkerFingerPrint } from "./MarkerFingerPrint";
import { MarkerAnimation } from "./MarkerAnimation";
import { MarkerIcon } from "./MarkerIcon";
import type { OnMarkerEventHandler } from "./OnMarkerEventHandler";

export type Serializable = string | number | boolean | null | { [key: string]: unknown } | unknown[];

/**
 * `TExtra` は `extra` の型。`createMarkerState<MyExtra>({ ... })` のように指定すると、
 * `state.extra` やイベントハンドラ引数の `extra` がその型で読める。省略時は `Serializable`。
 */
export interface MarkerState<TExtra extends Serializable = Serializable> {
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

export interface MarkerStateCopyParams<TExtra extends Serializable = Serializable> {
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

export interface CreateMarkerStateParams<TExtra extends Serializable = Serializable> {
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

export function createMarkerState<TExtra extends Serializable = Serializable>(
    params: CreateMarkerStateParams<TExtra>,
): MarkerState<TExtra> {
    return new MarkerStateImpl<TExtra>(params);
}

type FingerPrintSubject = ReturnType<typeof createSubject<MarkerFingerPrint>>;

/**
 * Prototype-based MarkerState. Accessors and methods live on the prototype and are shared across
 * instances, instead of the ~30 per-instance closures the previous factory-function
 * implementation allocated for every marker. This matters at scale: apps commonly render marker
 * sets in the thousands (e.g. all post offices in a region), where closure + Subject allocation
 * per marker was a measurable chunk of the time spent building the marker list.
 */
class MarkerStateImpl<TExtra extends Serializable = Serializable> implements MarkerState<TExtra> {
    readonly id: string;

    private _position: GeoPoint;
    private _extra: TExtra | null;
    private _icon: MarkerIcon | null;
    private _animation: MarkerAnimation | null;
    private _clickable: boolean;
    private _draggable: boolean;
    private _zIndex: number | null;
    private _onClick: OnMarkerEventHandler<TExtra> | null;
    private _onDragStart: OnMarkerEventHandler<TExtra> | null;
    private _onDrag: OnMarkerEventHandler<TExtra> | null;
    private _onDragEnd: OnMarkerEventHandler<TExtra> | null;
    private _onAnimateStart: OnMarkerEventHandler<TExtra> | null;
    private _onAnimateEnd: OnMarkerEventHandler<TExtra> | null;
    private _onAdded: OnMarkerEventHandler<TExtra> | null;
    // 読み込みを待っているアイコン。同じアイコンを何度代入しても待ちを重ねない。
    private _watchedIcon: MarkerIcon | null = null;


    // Created lazily on the first asObservable() call rather than at construction. Most markers
    // in a large set are never individually subscribed to (OverlayCollector only subscribes when
    // an update handler has been registered), so this avoids a Set + closure allocation per
    // marker that would otherwise go unused.
    private _subject: FingerPrintSubject | null = null;

    constructor(params: CreateMarkerStateParams<TExtra>) {
        this._position = params.position;
        this._extra = params.extra ?? null;
        this._icon = params.icon ?? null;
        this._clickable = params.clickable ?? true;
        this._draggable = params.draggable ?? false;
        this._zIndex = params.zIndex ?? null;
        this._onClick = params.onClick ?? null;
        this._onDragStart = params.onDragStart ?? null;
        this._onDrag = params.onDrag ?? null;
        this._onDragEnd = params.onDragEnd ?? null;
        this._onAnimateStart = params.onAnimateStart ?? null;
        this._onAnimateEnd = params.onAnimateEnd ?? null;
        this._onAdded = params.onAdded ?? null;
        this._animation = params.animation ?? null;
        this.watchIconImage(this._icon);

        this.id =
            params.id ??
            generateIdFromHashes([
                this._position.hashCode(),
                this._extra == null ? 0 : hashObj(this._extra),
                markerIconHashCode(this._icon),
                hashBool(this._clickable),
                hashBool(this._draggable),
                this._animation ? hashObj(this._animation) : 0,
            ]).toString();
    }

    get position(): GeoPoint {
        return this._position;
    }
    set position(nextPosition: GeoPoint) {
        this.setPosition(nextPosition);
    }

    get extra(): TExtra | null {
        return this._extra;
    }
    set extra(nextExtra: TExtra | null) {
        this._extra = nextExtra;
        this.emit();
    }

    get icon(): MarkerIcon | null {
        return this._icon;
    }
    set icon(nextIcon: MarkerIcon | null) {
        this.setIcon(nextIcon);
    }

    get animation(): MarkerAnimation | null {
        return this._animation;
    }
    set animation(nextAnimation: MarkerAnimation | null) {
        this.animate(nextAnimation);
    }

    get clickable(): boolean {
        return this._clickable;
    }
    set clickable(nextClickable: boolean) {
        this.setClickable(nextClickable);
    }

    get draggable(): boolean {
        return this._draggable;
    }
    set draggable(nextDraggable: boolean) {
        this.setDraggable(nextDraggable);
    }

    get zIndex(): number | null {
        return this._zIndex;
    }
    set zIndex(nextZIndex: number | null) {
        this.setZIndex(nextZIndex);
    }

    get onAdded(): OnMarkerEventHandler<TExtra> | null {
        return this._onAdded;
    }
    // No emit: onAdded is not part of the fingerprint, so changing it redraws nothing.
    set onAdded(listener: OnMarkerEventHandler<TExtra> | null) {
        this._onAdded = listener;
    }

    get onClick(): OnMarkerEventHandler<TExtra> | null {
        return this._onClick;
    }
    set onClick(listener: OnMarkerEventHandler<TExtra> | null) {
        this._onClick = listener;
        this.emit();
    }

    get onDragStart(): OnMarkerEventHandler<TExtra> | null {
        return this._onDragStart;
    }
    set onDragStart(listener: OnMarkerEventHandler<TExtra> | null) {
        this._onDragStart = listener;
        this.emit();
    }

    get onDrag(): OnMarkerEventHandler<TExtra> | null {
        return this._onDrag;
    }
    set onDrag(listener: OnMarkerEventHandler<TExtra> | null) {
        this._onDrag = listener;
        this.emit();
    }

    get onDragEnd(): OnMarkerEventHandler<TExtra> | null {
        return this._onDragEnd;
    }
    set onDragEnd(listener: OnMarkerEventHandler<TExtra> | null) {
        this._onDragEnd = listener;
        this.emit();
    }

    get onAnimateStart(): OnMarkerEventHandler<TExtra> | null {
        return this._onAnimateStart;
    }
    set onAnimateStart(listener: OnMarkerEventHandler<TExtra> | null) {
        this._onAnimateStart = listener;
        this.emit();
    }

    get onAnimateEnd(): OnMarkerEventHandler<TExtra> | null {
        return this._onAnimateEnd;
    }
    set onAnimateEnd(listener: OnMarkerEventHandler<TExtra> | null) {
        this._onAnimateEnd = listener;
        this.emit();
    }

    setPosition(nextPosition: GeoPoint): void {
        this._position = nextPosition;
        this.emit();
    }

    setIcon(nextIcon: MarkerIcon | null): void {
        this._icon = nextIcon;
        this.watchIconImage(nextIcon);
        this.emit();
    }

    /**
     * URL の画像を読み込み中のアイコン（`new ImageIcon(url)`）なら、読み終えたときに描き直す。
     * 読み終えるとアイコンのハッシュが変わるので、指紋が変わった変更として流れる。
     * それまでに別のアイコンへ差し替えていたら何もしない。
     */
    private watchIconImage(icon: MarkerIcon | null): void {
        const loading = icon as { onceImageSettled?: (listener: () => void) => boolean } | null;
        if (icon === this._watchedIcon || typeof loading?.onceImageSettled !== "function") return;
        const waiting = loading.onceImageSettled(() => {
            if (this._watchedIcon === icon) this._watchedIcon = null;
            if (this._icon === icon) this.emit();
        });
        if (waiting) this._watchedIcon = icon;
    }

    setClickable(nextClickable: boolean): void {
        this._clickable = nextClickable;
        this.emit();
    }

    setDraggable(nextDraggable: boolean): void {
        this._draggable = nextDraggable;
        this.emit();
    }

    setZIndex(nextZIndex: number | null): void {
        this._zIndex = nextZIndex;
        this.emit();
    }

    animate(animation: MarkerAnimation | null): void {
        this._animation = animation;
        this.emit();
    }

    getAnimation(): MarkerAnimation | null {
        return this._animation;
    }

    fingerPrint(): MarkerFingerPrint {
        return createFingerPrint({
            id: this.id,
            icon: this._icon,
            clickable: this._clickable,
            draggable: this._draggable,
            position: this._position,
            zIndex: this._zIndex,
            getAnimation: () => this._animation,
        });
    }

    /**
     * 中身を引き継いだ新しい MarkerState を返す。id は引き継がず、新しい中身から計算し直す
     * （`id` を渡したときだけそれを使う）。同じ id のままだと描画側は「元のマーカーの更新」と
     * 見なすので、copy で増やしたマーカーが元のマーカーを上書きして 1 個にしか見えなかった。
     * 同じマーカーとして動かしたいときは `copy({ id: state.id, ... })` と明示する。
     */
    copy(opts: MarkerStateCopyParams<TExtra> = {}): MarkerState<TExtra> {
        const has = (key: keyof MarkerStateCopyParams<TExtra>): boolean =>
            Object.prototype.hasOwnProperty.call(opts, key);

        return createMarkerState<TExtra>({
            id: opts.id ?? null,
            position: has("position") ? opts.position! : this._position,
            extra: has("extra") ? opts.extra ?? null : this._extra,
            icon: has("icon") ? opts.icon ?? null : this._icon,
            animation: has("animation") ? opts.animation ?? null : this._animation,
            zIndex: has("zIndex") ? opts.zIndex ?? null : this._zIndex,
            clickable: opts.clickable ?? this._clickable,
            draggable: opts.draggable ?? this._draggable,
            onClick: has("onClick") ? opts.onClick ?? null : this._onClick,
            onDragStart: has("onDragStart") ? opts.onDragStart ?? null : this._onDragStart,
            onDrag: has("onDrag") ? opts.onDrag ?? null : this._onDrag,
            onDragEnd: has("onDragEnd") ? opts.onDragEnd ?? null : this._onDragEnd,
            onAnimateStart: has("onAnimateStart") ? opts.onAnimateStart ?? null : this._onAnimateStart,
            onAnimateEnd: has("onAnimateEnd") ? opts.onAnimateEnd ?? null : this._onAnimateEnd,
            onAdded: has("onAdded") ? opts.onAdded ?? null : this._onAdded,
        });
    }

    hashCode(): number {
        let result = this._extra == null ? 0 : hashObj(this._extra);
        result = combineHash(result, hashBool(this._clickable));
        result = combineHash(result, hashBool(this._draggable));
        result = combineHash(result, hashNum(this._position.latitude));
        result = combineHash(result, hashNum(this._position.longitude));
        result = combineHash(result, hashNum(this._position.altitude ?? 0));
        result = combineHash(result, markerIconHashCode(this._icon));
        // Kotlin の `null.hashCode() == 0` に合わせる。
        result = combineHash(result, this._zIndex ?? 0);
        return toInt(result);
    }

    equals(other: unknown): boolean {
        const candidate = other as { hashCode?: () => number } | null | undefined;
        return typeof candidate?.hashCode === "function" && this.hashCode() === candidate.hashCode();
    }

    asObservable(): {
        subscribe: (fn: (fingerPrint: MarkerFingerPrint) => void) => () => void;
    } {
        return { subscribe: (fn) => this.ensureSubject().subscribe(fn) };
    }

    private ensureSubject(): FingerPrintSubject {
        if (!this._subject) {
            this._subject = createSubject<MarkerFingerPrint>(fingerPrintEquals);
            this._subject.next(this.fingerPrint());
        }
        return this._subject;
    }

    private emit(): void {
        this._subject?.next(this.fingerPrint());
    }
}

export const fingerPrintEquals = (left: MarkerFingerPrint, right: MarkerFingerPrint): boolean =>
    left.id === right.id &&
    left.icon === right.icon &&
    left.clickable === right.clickable &&
    left.draggable === right.draggable &&
    left.latitude === right.latitude &&
    left.longitude === right.longitude &&
    left.animation === right.animation &&
    left.zIndex === right.zIndex;
