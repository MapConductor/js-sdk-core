import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MapViewBinder,
  MapViewScope,
  MarkerRenderingSupportKey,
  MutableMapServiceRegistry,
  VectorStyleSupportKey,
  createCircleState,
  createGeoPoint,
  createMarkerState,
  createRasterLayerState,
  RasterLayerSource,
} from '../dist/index.mjs';

/**
 * MapViewBinder: the wiring every provider view hands to core (android-sdk-core's
 * MapViewBinderTest covers the same points).
 */

const p = (latitude, longitude) => createGeoPoint({ latitude, longitude });
const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

function fakeController() {
  const calls = [];
  const has = new Set();
  return {
    calls,
    has,
    hasMarker: (s) => has.has(s.id),
    updateMarker: async (s) => { calls.push(`updateMarker ${s.id}`); },
    hasCircle: (s) => has.has(s.id),
    updateCircle: async (s) => { calls.push(`updateCircle ${s.id}`); },
    compositionMarkers: async (list) => { calls.push(`markers ${list.length}`); },
    compositionCircles: async (list) => { calls.push(`circles ${list.length}`); },
    compositionPolylines: async () => {},
    compositionPolygons: async () => {},
    compositionGroundImages: async () => {},
    compositionRasterLayers: async () => {},
    hasRasterLayer: (s) => has.has(s.id),
    updateRasterLayer: async (s) => { calls.push(`updateRasterLayer ${s.id}`); },
    setMarkerAnimationOverlayHost: (host) => { calls.push(host ? 'host set' : 'host cleared'); },
    applyUISettings: (s) => { calls.push(`ui ${s.scrollGesturesEnabled}`); },
    setCameraRestriction: (r) => { calls.push(`restriction ${r === null ? 'none' : 'set'}`); },
  };
}

test('bindOverlays renders what the collectors hold and sets the animation host', async () => {
  const scope = new MapViewScope();
  const binder = new MapViewBinder(scope);
  const controller = fakeController();
  scope.circleCollector.add(createCircleState({ id: 'c', center: p(1, 1), radiusMeters: 5 }));
  binder.bindOverlays(controller);
  await tick();
  assert.ok(controller.calls.includes('circles 1'), controller.calls.join(', '));
  assert.ok(controller.calls.includes('host set'));
  assert.equal(binder.boundController, controller);
});

test('an in-place change goes to updateX only for a state the controller has', async () => {
  const scope = new MapViewScope();
  const binder = new MapViewBinder(scope);
  const controller = fakeController();
  const updated = [];
  const marker = createMarkerState({ id: 'm', position: p(1, 1) });
  const other = createMarkerState({ id: 'n', position: p(2, 2) });
  scope.markerCollector.add(marker);
  scope.markerCollector.add(other);
  binder.bindOverlays(controller, { onMarkerUpdated: (s) => updated.push(s.id) });
  controller.has.add('m');
  marker.position = p(3, 3);
  other.position = p(4, 4);
  await tick();
  assert.ok(controller.calls.includes('updateMarker m'), controller.calls.join(', '));
  assert.ok(!controller.calls.includes('updateMarker n'));
  assert.deepEqual(updated, ['m']);
});

test('unbindOverlays stops rendering and updates and clears the host', async () => {
  const scope = new MapViewScope();
  const binder = new MapViewBinder(scope);
  const controller = fakeController();
  const circle = createCircleState({ id: 'c', center: p(1, 1), radiusMeters: 5 });
  scope.circleCollector.add(circle);
  binder.bindOverlays(controller);
  await tick();
  binder.unbindOverlays();
  assert.ok(controller.calls.includes('host cleared'));
  assert.equal(binder.boundController, null);
  controller.calls.length = 0;
  controller.has.add('c');
  circle.radiusMeters = 10;
  scope.circleCollector.add(createCircleState({ id: 'd', center: p(2, 2), radiusMeters: 5 }));
  await tick();
  assert.deepEqual(controller.calls, []);
});

test('markers = false leaves marker updates and the animation host alone', async () => {
  const scope = new MapViewScope();
  const binder = new MapViewBinder(scope, scope.buildRegistry(), false);
  const controller = fakeController();
  const marker = createMarkerState({ id: 'm', position: p(1, 1) });
  scope.markerCollector.add(marker);
  binder.bindOverlays(controller);
  controller.has.add('m');
  marker.position = p(3, 3);
  await tick();
  assert.ok(!controller.calls.includes('updateMarker m'));
  assert.ok(!controller.calls.includes('host set'));
});

test('a controller without hasX/updateX is skipped, not called', async () => {
  const scope = new MapViewScope();
  const binder = new MapViewBinder(scope);
  const controller = fakeController();
  delete controller.hasCircle;
  const circle = createCircleState({ id: 'c', center: p(1, 1), radiusMeters: 5 });
  scope.circleCollector.add(circle);
  binder.bindOverlays(controller);
  circle.radiusMeters = 10;
  await tick();
  assert.ok(!controller.calls.some((c) => c.startsWith('updateCircle')));
});

test('applyUISettings, applyCameraRestriction and releaseServices', () => {
  const scope = new MapViewScope();
  const binder = new MapViewBinder(scope);
  const controller = fakeController();
  binder.applyUISettings(controller, { scrollGesturesEnabled: false });
  binder.applyCameraRestriction(controller, null);
  assert.deepEqual(controller.calls, ['ui false', 'restriction none']);

  const registry = new MutableMapServiceRegistry();
  const keep = { name: 'other' };
  const otherKey = { name: 'other-key' };
  registry.put(MarkerRenderingSupportKey, {});
  registry.put(VectorStyleSupportKey, {});
  registry.put(otherKey, keep);
  binder.releaseServices(registry);
  assert.equal(registry.get(MarkerRenderingSupportKey) ?? null, null);
  assert.equal(registry.get(VectorStyleSupportKey) ?? null, null);
  assert.equal(registry.get(otherKey), keep);
});

test('onRasterLayerUpdated hears an in-place raster change', async () => {
  const scope = new MapViewScope();
  const binder = new MapViewBinder(scope);
  const controller = fakeController();
  const heard = [];
  const layer = createRasterLayerState({ id: 'r', source: RasterLayerSource.UrlTemplate({ template: 'https://a/{z}/{x}/{y}.png' }) });
  scope.rasterLayerCollector.add(layer);
  binder.bindOverlays(controller, { onRasterLayerUpdated: (s) => heard.push(s.id) });
  controller.has.add('r');
  layer.visible = false;
  await tick();
  assert.deepEqual(heard, ['r']);
  assert.ok(controller.calls.includes('updateRasterLayer r'));
});
