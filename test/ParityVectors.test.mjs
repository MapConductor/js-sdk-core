// Runs the shared behaviour vectors of MapConductor/parity against this SDK.
// The same JSON is run by android-sdk-core, ios-sdk-core and flatter-sdk-core;
// a case that passes here and fails there (or the reverse) is a drift.
//
// The vectors and the manifest live in the parity submodule of the umbrella
// repository (react-sdk/parity, next to this package). Run from a lone
// checkout, there are none and this test is skipped; PARITY_DIR points elsewhere.
//
// Which cases run is the manifest's call, not this file's: a case whose unit
// is `pending` for js, or `"behaviour": "pending"`, is skipped and reported;
// every other case must pass, and one without an adapter here fails.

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
} from '../dist/index.mjs';

const PLATFORM = 'js';
const parity = process.env.PARITY_DIR ?? fileURLToPath(new URL('../../parity', import.meta.url));

/** unit name -> why its cases are skipped on this platform (absent: they must pass). */
function pendingUnits() {
  const pending = new Map();
  const dir = join(parity, 'manifest');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    for (const unit of JSON.parse(readFileSync(join(dir, file), 'utf8')).units) {
      const entry = unit[PLATFORM] ?? {};
      if (entry.status === 'pending') pending.set(unit.name, `pending on ${PLATFORM}: ${entry.note ?? ''}`);
      else if (entry.behaviour === 'pending') pending.set(unit.name, `behaviour pending on ${PLATFORM}: ${entry.behaviourNote ?? ''}`);
    }
  }
  return pending;
}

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
};

const vectors = join(parity, 'vectors');
if (!existsSync(vectors)) {
  test('parity vectors', { skip: `no parity at ${parity}` }, () => {});
} else {
  const pending = pendingUnits();
  for (const file of readdirSync(vectors).filter((f) => f.endsWith('.json')).sort()) {
    const { cases } = JSON.parse(readFileSync(join(vectors, file), 'utf8'));
    for (const c of cases) {
      const name = `${file}: ${c.id}`;
      if (pending.has(c.fn)) {
        test(name, { skip: `${c.fn} ${pending.get(c.fn)}` }, () => {});
        continue;
      }
      const run = ADAPTERS[c.fn];
      if (!run) {
        test(name, () => assert.fail(`${c.fn} is ok on ${PLATFORM} in the parity manifest, but this runner has no adapter for it`));
        continue;
      }
      test(name, () => assert.deepEqual(run(c.input), c.expected));
    }
  }
}
