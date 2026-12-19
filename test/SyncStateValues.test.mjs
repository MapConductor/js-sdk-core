import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createCircleState,
  createGeoPoint,
  createPolygonState,
  createPolylineState,
  syncCircleState,
  syncPolygonState,
  syncPolylineState,
} from '../dist/index.mjs';

/**
 * syncXxxState compares centers and point lists by value: a state rebuilt
 * with the same values (a re-rendered prop, a re-parsed Astro attribute)
 * is not assigned (no redraw), and a changed value still goes through.
 */

const p = (latitude, longitude) => createGeoPoint({ latitude, longitude });
test('the same center and points rebuilt keep the target objects', () => {
  const circle = createCircleState({ id: 'c', center: p(1, 2), radiusMeters: 5 });
  const line = createPolylineState({ id: 'l', points: [p(1, 2), p(3, 4)] });
  const polygon = createPolygonState({ id: 'g', points: [p(1, 2), p(3, 4), p(5, 6)] });
  const before = [circle.center, line.points, polygon.points];
  syncCircleState(circle, createCircleState({ id: 'c', center: p(1, 2), radiusMeters: 5 }));
  syncPolylineState(line, createPolylineState({ id: 'l', points: [p(1, 2), p(3, 4)] }));
  syncPolygonState(polygon, createPolygonState({ id: 'g', points: [p(1, 2), p(3, 4), p(5, 6)] }));
  assert.equal(circle.center, before[0]);
  assert.equal(line.points, before[1]);
  assert.equal(polygon.points, before[2]);
});

test('a changed center or point still goes through', () => {
  const circle = createCircleState({ id: 'c', center: p(1, 2), radiusMeters: 5 });
  const line = createPolylineState({ id: 'l', points: [p(1, 2), p(3, 4)] });
  syncCircleState(circle, createCircleState({ id: 'c', center: p(1, 3), radiusMeters: 5 }));
  syncPolylineState(line, createPolylineState({ id: 'l', points: [p(1, 2), p(3, 5)] }));
  assert.equal(circle.center.longitude, 3);
  assert.equal(line.points[1].longitude, 5);
});
