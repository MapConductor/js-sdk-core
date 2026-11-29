import type { MarkerState, Serializable } from "./MarkerState";

// メソッド記法で引数を双変にする（React の EventHandler と同じ手法）。関数型のままだと
// strictFunctionTypes で反変になり、`MarkerState<MyExtra>` を `MarkerState` として渡せなくなる。
export type OnMarkerEventHandler<TExtra extends Serializable = Serializable> = {
    bivarianceHack(state: MarkerState<TExtra>): void;
}["bivarianceHack"];
