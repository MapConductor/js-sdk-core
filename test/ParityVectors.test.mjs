// Runs the shared behaviour vectors of MapConductor/parity against this SDK.
// The same JSON is run by android-sdk-core, ios-sdk-core and flatter-sdk-core;
// a case that passes here and fails there (or the reverse) is a drift.
//
// The vectors live in the parity submodule of the umbrella repository
// (react-sdk/parity, next to this package). Run from a lone checkout, there are
// none and this test is skipped; PARITY_VECTORS points elsewhere.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import {
  createGeoPoint,
  createGeoRectBounds,
  createMapCameraPosition,
  resolveAttributionRules,
  resolveRasterAttributions,
} from '../dist/index.mjs';

const dir = process.env.PARITY_VECTORS ?? fileURLToPath(new URL('../../parity/vectors', import.meta.url));

/**
 * Functions the manifest still marks `pending` for js. A case for one of these
 * is skipped (and reported), not failed; remove the name here when it lands.
 */
const PENDING = new Set(['resolveMapAttributions']);

const point = (p) => createGeoPoint({ latitude: p.latitude, longitude: p.longitude });
const bounds = (b) => createGeoRectBounds({ southWest: point(b.southWest), northEast: point(b.northEast) });
const rule = (r) => ({
  attribution: r.attribution,
  minZoom: r.minZoom ?? undefined,
  maxZoom: r.maxZoom ?? undefined,
  bounds: r.bounds ? bounds(r.bounds) : undefined,
});
const camera = (c) => createMapCameraPosition({
  position: point(c.position),
  zoom: c.zoom,
  visibleRegion: c.visibleBounds
    ? { bounds: bounds(c.visibleBounds), nearLeft: null, nearRight: null, farLeft: null, farRight: null }
    : null,
});

const ADAPTERS = {
  resolveAttributionRules: (i) => resolveAttributionRules(i.rules.map(rule), camera(i.camera)),
  // resolveRasterAttributions is the js half of resolveMapAttributions (pending).
  resolveRasterAttributions: (i) => resolveRasterAttributions(i.sources, camera(i.camera)),
};

if (!existsSync(dir)) {
  test('parity vectors', { skip: `no vectors at ${dir}` }, () => {});
} else {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const { cases } = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    for (const c of cases) {
      const name = `${file}: ${c.id}`;
      const run = ADAPTERS[c.fn];
      if (!run) {
        if (PENDING.has(c.fn)) test(name, { skip: `${c.fn} is pending on js (parity manifest)` }, () => {});
        else test(name, () => assert.fail(`no adapter for ${c.fn}: add one, or list it as pending`));
        continue;
      }
      test(name, () => assert.deepEqual(run(c.input), c.expected));
    }
  }
}
