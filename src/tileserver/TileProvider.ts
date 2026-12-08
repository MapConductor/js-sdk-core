import { TileRequest } from "./TileRequest";

export interface TileProvider {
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
