// 吹き出しの重なり順は、付いているマーカーの重なり順と同じ。

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGeoPoint, sortByMarkerDrawOrder, sortInfoBubblesForStacking } from '../dist/index.mjs';

const at = (latitude, longitude) => createGeoPoint({ latitude, longitude });
const bubble = (id, latitude, longitude, zIndex) => ({
    id,
    positionProvider: () => at(latitude, longitude),
    ...(zIndex === undefined ? {} : { zIndexProvider: () => zIndex }),
    icon: null,
    tailOffset: { x: 0.5, y: 1 },
    content: null,
});
const ids = (list) => list.map((b) => b.id);

describe('sortInfoBubblesForStacking', () => {
    it('puts the bubble of the marker lower on screen in front, whatever the add order', () => {
        // info-bubble-multiple: Pier 39 is added last but is north of Coit Tower, so it is behind.
        const bridge = bubble('golden-gate-bridge', 37.8199, -122.4783, null);
        const tower = bubble('coit-tower', 37.8024, -122.4058, null);
        const pier = bubble('pier-39', 37.8087, -122.4098, null);
        assert.deepEqual(ids(sortInfoBubblesForStacking([bridge, tower, pier])), ['golden-gate-bridge', 'pier-39', 'coit-tower']);
        assert.deepEqual(ids(sortInfoBubblesForStacking([tower, pier, bridge])), ['golden-gate-bridge', 'pier-39', 'coit-tower']);
    });

    it('follows the marker zIndex first, read when sorted', () => {
        let z = 1;
        const north = { ...bubble('north', 36, 139), zIndexProvider: () => z };
        const south = bubble('south', 35, 139, null);
        assert.deepEqual(ids(sortInfoBubblesForStacking([north, south])), ['south', 'north']);
        z = null;
        assert.deepEqual(ids(sortInfoBubblesForStacking([north, south])), ['north', 'south']);
    });

    it('stacks a bubble at a position as a marker with no zIndex there', () => {
        const atPoint = bubble('point', 35, 139);
        const marker = bubble('marker', 36, 139, 0);
        assert.deepEqual(ids(sortInfoBubblesForStacking([atPoint, marker])), ['marker', 'point']);
    });

    it('turns with the map: with the heading at 180 the northern one is lower on screen', () => {
        const north = bubble('north', 36, 139, null);
        const south = bubble('south', 35, 139, null);
        assert.deepEqual(ids(sortInfoBubblesForStacking([north, south], 180, 139)), ['south', 'north']);
    });
});

describe('sortByMarkerDrawOrder', () => {
    it('keeps the given order for the same draw order', () => {
        const items = ['a', 'b', 'c'];
        assert.deepEqual(sortByMarkerDrawOrder(items, () => null, () => at(35, 139)), ['a', 'b', 'c']);
    });
});
