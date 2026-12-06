import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    createGeoPoint,
    createGeoRectBounds,
    createRectangleState,
    OverlayCollector,
    PolygonController,
    PolygonManager,
    polygonMutations,
} from '../dist/index.mjs';

// RectangleState は PolygonState を 1 つ抱え、bounds の代入でその points をその場で
// 書き換える。android-sdk の RectangleState と同じ意味論。

const at = (latitude, longitude) => createGeoPoint({ latitude, longitude });
const bounds = (s, w, n, e) => createGeoRectBounds({ southWest: at(s, w), northEast: at(n, e) });
const ring = (state) => state.polygon.points.map((p) => [p.latitude, p.longitude]);

test('四隅を南西から反時計回りに持ち、測地線ではないポリゴンで描く', () => {
    const r = createRectangleState({ id: 'r', bounds: bounds(35, 139, 36, 140) });
    assert.deepEqual(ring(r), [[35, 139], [35, 140], [36, 140], [36, 139]]);
    assert.equal(r.polygon.id, 'rectangle:r');
    assert.equal(r.polygon.geodesic, false);
});

test('bounds の代入で同じポリゴンの points が書き換わる', () => {
    const r = createRectangleState({ id: 'r', bounds: bounds(35, 139, 36, 140) });
    const polygon = r.polygon;
    r.bounds = bounds(10, 20, 11, 21);
    assert.equal(r.polygon, polygon, 'the same polygon object');
    assert.deepEqual(ring(r), [[10, 20], [10, 21], [11, 21], [11, 20]]);
    assert.equal(r.bounds.southWest.latitude, 10);
});

test('bounds は写しを持ち、写しを返す', () => {
    const b = bounds(35, 139, 36, 140);
    const r = createRectangleState({ bounds: b });
    b.extend(at(40, 145));
    assert.equal(r.bounds.northEast.latitude, 36, 'extending what was assigned changes nothing');
    const got = r.bounds;
    got.extend(at(50, 150));
    assert.equal(r.bounds.northEast.latitude, 36, 'extending what was read changes nothing');
    assert.deepEqual(ring(r), [[35, 139], [35, 140], [36, 140], [36, 139]]);
});

test('東端が西端より西なら 180 度線をまたぎ、東端に 360 を足す', () => {
    const r = createRectangleState({ bounds: bounds(-10, 170, 10, -170) });
    assert.deepEqual(ring(r), [[-10, 170], [-10, 190], [10, 190], [10, 170]]);
});

test('空の bounds は点を持たない', () => {
    const r = createRectangleState({ bounds: createGeoRectBounds() });
    assert.deepEqual(r.polygon.points, []);
    r.bounds = bounds(1, 2, 3, 4);
    assert.equal(r.polygon.points.length, 4);
    r.bounds = createGeoRectBounds({ southWest: at(1, 2) });
    assert.deepEqual(r.polygon.points, []);
});

test('ポリゴンのクリックは矩形自身を持つ RectangleEvent として届く', () => {
    const events = [];
    const r = createRectangleState({ bounds: bounds(35, 139, 36, 140), onClick: (e) => events.push(e) });
    const clicked = at(35.5, 139.5);
    r.polygon.onClick({ state: r.polygon, clicked });
    assert.equal(events.length, 1);
    assert.equal(events[0].state, r);
    assert.equal(events[0].clicked, clicked);

    // 後から差し替えた onClick も使われる。
    const later = [];
    r.onClick = (e) => later.push(e);
    r.polygon.onClick({ state: r.polygon, clicked });
    assert.equal(later.length, 1);
    assert.equal(events.length, 1);
});

test('地図のタップは当たり判定からクリック配送まで矩形として届く', () => {
    const events = [];
    const r = createRectangleState({ bounds: bounds(35, 139, 36, 140), onClick: (e) => events.push(e) });
    const manager = new PolygonManager();
    manager.registerEntity({ state: r.polygon });
    const controller = new PolygonController({ polygonManager: manager, renderer: {} });
    const clicked = at(35.5, 139.5);
    const hit = manager.find(clicked);
    assert.equal(hit?.state, r.polygon);
    controller.dispatchClick({ state: hit.state, clicked });
    assert.equal(events.length, 1);
    assert.equal(events[0].state, r);
    assert.equal(manager.find(at(37, 139.5)), null);
});

test('onAdded は矩形を渡す', () => {
    const added = [];
    const r = createRectangleState({ bounds: bounds(35, 139, 36, 140), onAdded: (s) => added.push(s) });
    r.polygon.onAdded(r.polygon);
    assert.deepEqual(added, [r]);
});

test('プロパティはポリゴンへ転送される', () => {
    const r = createRectangleState({ bounds: bounds(35, 139, 36, 140), strokeColor: '#ff0000', fillColor: '#00ff0033', strokeWidth: 3, zIndex: 2, clickable: false, extra: { a: 1 } });
    assert.equal(r.polygon.strokeColor, '#ff0000');
    assert.equal(r.polygon.fillColor, '#00ff0033');
    assert.equal(r.polygon.strokeWidth, 3);
    assert.equal(r.polygon.zIndex, 2);
    assert.equal(r.polygon.clickable, false);
    assert.deepEqual(r.polygon.extra, { a: 1 });
    r.fillColor = '#0000ff';
    r.clickable = true;
    assert.equal(r.polygon.fillColor, '#0000ff');
    assert.equal(r.fillColor, '#0000ff');
    assert.equal(r.polygon.clickable, true);
});

test('copy は id を計算し直し、id を渡したときだけ引き継ぐ', () => {
    const r = createRectangleState({ bounds: bounds(35, 139, 36, 140) });
    const same = createRectangleState({ bounds: bounds(35, 139, 36, 140) });
    assert.equal(r.id, same.id, 'the id is a hash of the contents');

    const moved = r.copy({ bounds: bounds(1, 2, 3, 4) });
    assert.notEqual(moved.id, r.id);
    assert.notEqual(moved.polygon, r.polygon);
    assert.deepEqual(ring(moved), [[1, 2], [1, 4], [3, 4], [3, 2]]);

    const kept = r.copy({ id: r.id, fillColor: '#123456' });
    assert.equal(kept.id, r.id);
    assert.equal(kept.fillColor, '#123456');
    assert.deepEqual(ring(kept), ring(r));

    const named = createRectangleState({ id: 'n', bounds: bounds(35, 139, 36, 140) });
    assert.notEqual(named.copy().id, 'n');
});

for (const [label, shared] of [['web（共有チャネル）', polygonMutations], ['React Native（state ごとの購読）', undefined]]) {
    test(`bounds の代入は collector の更新としてその場で届く: ${label}`, async () => {
        const collector = new OverlayCollector(shared);
        const updated = [];
        collector.setUpdateHandler((s) => updated.push(s));
        const r = createRectangleState({ id: 'r', bounds: bounds(35, 139, 36, 140) });
        collector.add(r.polygon);
        await new Promise((resolve) => setTimeout(resolve, 20));
        updated.length = 0;

        r.bounds = bounds(35.1, 139.1, 36.1, 140.1);
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.deepEqual(updated, [r.polygon]);
        assert.deepEqual(ring(r)[0], [35.1, 139.1]);

        // 同じ四隅をもう一度代入しても何も届かない。
        updated.length = 0;
        r.bounds = bounds(35.1, 139.1, 36.1, 140.1);
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.deepEqual(updated, []);
    });
}
