import { GeoPoint, GeoRectBounds } from "../features";
import { combineHash, hashBool, hashNum, hashObj } from "../features/hash-utils";
import { createSubject } from "../features/subscribe";
import { Serializable } from "../marker/MarkerState";

export interface GroundImageFingerPrint {
    id: number;
    bounds: number;
    imageUrl: number;
    opacity: number;
    tileSize: number;
    clickable: number;
    extra: number;
}

export interface GroundImageEvent<TExtra extends Serializable = Serializable> {
    state: GroundImageState<TExtra>;
    clicked: GeoPoint | null;
}

// メソッド記法で引数を双変にする（OnMarkerEventHandler と同じ）。関数型のままだと
// `GroundImageState<MyExtra>` を `GroundImageState` として渡せなくなる。
export type OnGroundImageEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(event: GroundImageEvent<TExtra>): void;
}["bivarianceHack"];

/** Receives the state whose overlay was just added to the map. See `GroundImageState.onAdded`. */
export type OnGroundImageAddedHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: GroundImageState<TExtra>): void;
}["bivarianceHack"];

/**
 * `TExtra` は `extra` の型。`createGroundImageState<MyExtra>({ ... })` のように指定すると、
 * `state.extra` やクリックイベントの `state.extra` がその型で読める。省略時は `Serializable`。
 */
export interface GroundImageState<TExtra extends Serializable = Serializable> {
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
    asObservable(): { subscribe: (fn: (fp: GroundImageFingerPrint) => void) => () => void };
}

export interface GroundImageStateCopyParams<TExtra extends Serializable = Serializable> {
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

// android-sdk / ios-sdk と一致（GroundImageTileProvider.DEFAULT_TILE_SIZE = 512）。
// js-sdk-react の <GroundImage> も既定値をここから取ること。ハードコードすると
// state 生成時（512）と useEffect の更新時で値がずれる。
export const GROUND_IMAGE_DEFAULT_TILE_SIZE = 512;

const fingerPrintEquals = (a: GroundImageFingerPrint, b: GroundImageFingerPrint): boolean =>
    a.id === b.id &&
    a.bounds === b.bounds &&
    a.imageUrl === b.imageUrl &&
    a.opacity === b.opacity &&
    a.tileSize === b.tileSize &&
    a.clickable === b.clickable &&
    a.extra === b.extra;

export function createGroundImageState<TExtra extends Serializable = Serializable>(params: {
    bounds: GeoRectBounds;
    imageUrl: string;
    opacity?: number;
    tileSize?: number;
    clickable?: boolean;
    id?: string | null;
    extra?: TExtra | null;
    onClick?: OnGroundImageEventHandler<TExtra> | null;
    onAdded?: OnGroundImageAddedHandler<TExtra> | null;
}): GroundImageState<TExtra> {
    let bounds = params.bounds;
    let imageUrl = params.imageUrl;
    let opacity = params.opacity ?? 1.0;
    let tileSize = params.tileSize ?? GROUND_IMAGE_DEFAULT_TILE_SIZE;
    let clickable = params.clickable ?? true;
    let extra = params.extra ?? null;
    let onClick = params.onClick ?? null;
    let onAdded = params.onAdded ?? null;

    const generateId = (): string => {
        let result = hashObj(bounds);
        result = combineHash(result, hashObj(imageUrl));
        result = combineHash(result, hashNum(opacity));
        result = combineHash(result, tileSize);
        result = combineHash(result, clickable ? 1231 : 1237);
        result = combineHash(result, extra == null ? 0 : hashObj(extra));
        return (result | 0).toString();
    };

    const id = params.id ?? generateId();
    const subject = createSubject<GroundImageFingerPrint>(fingerPrintEquals);
    const emit = () => subject.next(fingerPrint());

    function fingerPrint(): GroundImageFingerPrint {
        return {
            id: hashObj(id),
            bounds: hashObj(bounds),
            imageUrl: hashObj(imageUrl),
            opacity: hashNum(opacity),
            tileSize,
            clickable: hashBool(clickable),
            extra: extra == null ? 0 : hashObj(extra),
        };
    }

    // android-sdk と一致: fingerprint の全フィールドを *31 で畳み込む
    // （opacity/tileSize/extra を含める。以前は id/bounds/imageUrl の XOR だけで、
    // opacity や tileSize のみ変えた ground image が equals 扱いになり差分が落ちていた）。
    const hashCode = (): number => {
        const fp = fingerPrint();
        let result = fp.id;
        result = combineHash(result, fp.bounds);
        result = combineHash(result, fp.imageUrl);
        result = combineHash(result, fp.opacity);
        result = combineHash(result, fp.tileSize);
        result = combineHash(result, fp.clickable);
        result = combineHash(result, fp.extra);
        return result;
    };

    /**
     * 中身を引き継いだ新しい GroundImageState を返す。id は引き継がず、新しい中身から計算し直す
     * （`id` を渡したときだけそれを使う）。描画側は id で区別するので、引き継ぐと copy で
     * 増やした図形が元の図形を上書きして 1 つにしか見えなかった。
     * 同じ図形として更新したいときは `copy({ id: state.id, ... })` と明示する。
     */
    const copy = (opts: GroundImageStateCopyParams<TExtra> = {}): GroundImageState<TExtra> =>
        createGroundImageState<TExtra>({
            id: opts.id ?? null,
            bounds: opts.bounds ?? bounds,
            imageUrl: opts.imageUrl ?? imageUrl,
            opacity: opts.opacity ?? opacity,
            tileSize: opts.tileSize ?? tileSize,
            clickable: opts.clickable ?? clickable,
            extra: "extra" in opts ? opts.extra ?? null : extra,
            onClick: "onClick" in opts ? opts.onClick ?? null : onClick,
            onAdded: "onAdded" in opts ? opts.onAdded ?? null : onAdded,
        });

    const equals = (other: unknown): boolean => {
        const o = other as { hashCode?: () => number } | null | undefined;
        return typeof o?.hashCode === "function" && hashCode() === o.hashCode();
    };

    const state: GroundImageState<TExtra> = {
        get id() { return id; },
        get bounds() { return bounds; },
        set bounds(v: GeoRectBounds) { bounds = v; emit(); },
        get imageUrl() { return imageUrl; },
        set imageUrl(v: string) { imageUrl = v; emit(); },
        get opacity() { return opacity; },
        set opacity(v: number) { opacity = v; emit(); },
        get tileSize() { return tileSize; },
        set tileSize(v: number) { tileSize = v; emit(); },
        get clickable() { return clickable; },
        set clickable(v: boolean) { clickable = v; emit(); },
        get extra() { return extra; },
        set extra(v: TExtra | null) { extra = v; emit(); },
        get onClick() { return onClick; },
        set onClick(v: OnGroundImageEventHandler<TExtra> | null) { onClick = v; emit(); },
        get onAdded() { return onAdded; },
        // No emit: onAdded is not part of the fingerprint, so changing it redraws nothing.
        set onAdded(v: OnGroundImageAddedHandler<TExtra> | null) { onAdded = v; },
        fingerPrint,
        copy,
        equals,
        hashCode,
        asObservable: () => ({ subscribe: subject.subscribe }),
    };

    emit();
    return state;
}
