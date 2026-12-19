import type { PolygonState } from '../polygon/PolygonState';
import type { RectangleState } from './RectangleState';

/**
 * The polygon that draws `state`: `Rectangle` and `Rectangles` hand it to the
 * map as a polygon. The same object for as long as the state lives. Android's
 * core `polygonOf`.
 * @internal
 */
export function polygonOf(state: RectangleState): PolygonState {
    return state.polygon as PolygonState;
}
