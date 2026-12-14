import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    createRasterLayerState,
    RasterLayerController,
    RasterLayerManager,
    RasterLayerSource,
} from '../dist/index.mjs';

/**
 * A layer hidden and shown again comes back.
 *
 * Most renderers give no handle for a hidden layer. The map views pass a
 * layer's changes on only while `has()` says the controller holds it, and the
 * controller compares each change with the last one it drew, so a hidden layer
 * has to stay known without being taken for one on the map.
 */

class Controller extends RasterLayerController {}

function fixture() {
    const onMap = new Map();
    let next = 0;
    const renderer = {
        async onAdd(data) {
            return data.map(({ state }) => {
                if (!state.visible) return null;
                const layer = { n: ++next, id: state.id };
                onMap.set(state.id, { layer, opacity: state.opacity });
                return layer;
            });
        },
        async onChange(data) {
            return data.map(({ prev, current }) => {
                onMap.delete(prev.state.id);
                if (!current.state.visible) return null;
                const layer = { n: ++next, id: current.state.id };
                onMap.set(current.state.id, { layer, opacity: current.state.opacity });
                return layer;
            });
        },
        async onRemove(data) {
            for (const entity of data) onMap.delete(entity.state.id);
        },
        async onCameraChanged() {},
        async onPostProcess() {},
    };
    const controller = new Controller({ rasterLayerManager: new RasterLayerManager(), renderer });
    return { controller, onMap };
}

function tiles(overrides = {}) {
    return createRasterLayerState({
        id: 'tiles',
        source: RasterLayerSource.UrlTemplate({ template: '/{z}/{x}/{y}.png', tileSize: 256 }),
        ...overrides,
    });
}

/** What the map views do with a change: pass it on only if the controller has the layer. */
async function change(controller, state) {
    if (controller.has(state)) await controller.update(state);
}

test('a layer hidden through update() is shown again by update()', async () => {
    const { controller, onMap } = fixture();
    const state = tiles();
    await controller.composition([state]);
    assert.ok(onMap.has('tiles'));

    state.visible = false;
    await change(controller, state);
    assert.ok(!onMap.has('tiles'));
    assert.ok(controller.has(state), 'a hidden layer is still the controller\'s');

    state.visible = true;
    await change(controller, state);
    assert.ok(onMap.has('tiles'));
});

test('a layer hidden through composition is shown again by composition', async () => {
    const { controller, onMap } = fixture();
    const state = tiles();
    await controller.composition([state]);
    state.visible = false;
    await controller.composition([state]);
    assert.ok(!onMap.has('tiles'));
    state.visible = true;
    await controller.composition([state]);
    assert.ok(onMap.has('tiles'));
});

test('a layer added hidden is shown by update()', async () => {
    const { controller, onMap } = fixture();
    const state = tiles({ visible: false });
    await controller.composition([state]);
    assert.ok(!onMap.has('tiles'));
    state.visible = true;
    await change(controller, state);
    assert.ok(onMap.has('tiles'));
});

test('changes made while hidden are drawn when shown', async () => {
    const { controller, onMap } = fixture();
    const state = tiles();
    await controller.composition([state]);
    state.visible = false;
    await change(controller, state);
    state.opacity = 0.4;
    await change(controller, state);
    assert.ok(!onMap.has('tiles'));
    state.visible = true;
    await change(controller, state);
    assert.equal(onMap.get('tiles')?.opacity, 0.4);
});

test('a hidden layer left out of the composition is forgotten', async () => {
    const { controller, onMap } = fixture();
    const state = tiles({ visible: false });
    await controller.composition([state]);
    await controller.composition([]);
    assert.ok(!controller.has(state));
    state.visible = true;
    await change(controller, state);
    assert.ok(!onMap.has('tiles'), 'a removed layer is not brought back by a late change');
});

test('a hidden layer removed by id is forgotten', async () => {
    const { controller, onMap } = fixture();
    const state = tiles();
    await controller.upsert(state);
    state.visible = false;
    await controller.upsert(state);
    assert.ok(!onMap.has('tiles'));
    await controller.removeById('tiles');
    assert.ok(!controller.has(state));
    state.visible = true;
    await change(controller, state);
    assert.ok(!onMap.has('tiles'));
});

test('upsert() shows a layer it hid', async () => {
    const { controller, onMap } = fixture();
    const state = tiles();
    await controller.upsert(state);
    state.visible = false;
    await controller.upsert(state);
    assert.ok(!onMap.has('tiles'));
    state.visible = true;
    await controller.upsert(state);
    assert.ok(onMap.has('tiles'));
});
