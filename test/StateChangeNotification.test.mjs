// The state holds the camera the map reported, as on android and iOS, and tells
// its subscribers whenever that, the design or the gesture settings change.
// A React component re-renders from this (useSyncExternalStore); there is no
// optimistic write of a requested camera to stand in for it.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MapViewState, createMapCameraPosition } from '../dist/index.mjs';

const tokyo = { latitude: 35.6812, longitude: 139.7671 };
const osaka = { latitude: 34.7025, longitude: 135.4959 };

/** A controller whose engine reports the camera later, as every web engine does. */
function asyncController() {
  const requested = [];
  const record = (camera) => {
    requested.push(camera);
    return Promise.resolve(true);
  };
  return { requested, moveCamera: record, animateCamera: record, fitBounds: () => Promise.resolve(true) };
}

test('a move asks the map and leaves the camera to what the map reports', () => {
  const state = new MapViewState({ cameraPosition: createMapCameraPosition({ position: tokyo, zoom: 12 }) });
  const controller = asyncController();
  state.setController(controller);
  let notified = 0;
  state.subscribe(() => notified++);

  state.moveCameraTo(osaka, 0);
  assert.equal(controller.requested.at(-1).position.latitude, osaka.latitude, 'the map is asked');
  assert.equal(state.cameraPosition.position.latitude, tokyo.latitude, 'not written before the map reports');
  assert.equal(notified, 0);

  state.updateCameraPosition(controller.requested.at(-1));
  assert.equal(state.cameraPosition.position.latitude, osaka.latitude);
  assert.equal(notified, 1);
});

test('before a map is attached, a move is the camera the map will start at', () => {
  const state = new MapViewState({ cameraPosition: createMapCameraPosition({ position: tokyo, zoom: 12 }) });
  let notified = 0;
  state.subscribe(() => notified++);
  state.moveCameraTo(osaka, 0);
  assert.equal(state.cameraPosition.position.latitude, osaka.latitude);
  assert.equal(notified, 1);
});

test('every subscriber hears camera and settings changes until it unsubscribes', () => {
  const state = new MapViewState();
  const heard = [];
  const stopA = state.subscribe(() => heard.push('a'));
  state.subscribe(() => heard.push('b'));
  const before = state.getRevision();

  state.updateCameraPosition(createMapCameraPosition({ position: osaka, zoom: 10 }));
  state.uiSettings = { ...state.uiSettings, rotateGesturesEnabled: false };
  assert.deepEqual(heard, ['a', 'b', 'a', 'b']);
  assert.equal(state.getRevision(), before + 2);

  stopA();
  state.updateCameraPosition(createMapCameraPosition({ position: tokyo, zoom: 10 }));
  assert.deepEqual(heard.slice(4), ['b']);
});
