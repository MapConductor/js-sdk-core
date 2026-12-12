// Registered overlay controllers hear about the camera while it moves, not
// only when it stops: android-sdk's providers call notifyMapCameraPosition on
// every camera update. Extensions (heatmap zoom, marker clustering) rely on it.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BaseMapViewController, createMapCameraPosition, createGeoPoint } from '../dist/index.mjs';

class TestController extends BaseMapViewController {
  move(camera) { this.notifyCameraMove(camera); }
  moveEnd(camera) { this.notifyCameraMoveEnd(camera); }
}

const camera = (zoom) => createMapCameraPosition({ position: createGeoPoint({ latitude: 35, longitude: 139 }), zoom });

test('a registered overlay controller gets every camera move, then the move end', () => {
  const controller = new TestController();
  const seen = [];
  controller.registerOverlayController({ onCameraChanged: async (c) => { seen.push(c.zoom); } });
  const moves = [];
  controller.setCameraMoveListener((c) => moves.push(c.zoom));
  controller.move(camera(10));
  controller.move(camera(11));
  controller.moveEnd(camera(12));
  assert.deepEqual(seen, [10, 11, 12]);
  assert.deepEqual(moves, [10, 11]);
});

test('an unregistered controller no longer hears moves', () => {
  const controller = new TestController();
  const seen = [];
  const overlay = { onCameraChanged: async (c) => { seen.push(c.zoom); } };
  controller.registerOverlayController(overlay);
  controller.move(camera(5));
  controller.unregisterOverlayController(overlay);
  controller.move(camera(6));
  assert.deepEqual(seen, [5]);
});
