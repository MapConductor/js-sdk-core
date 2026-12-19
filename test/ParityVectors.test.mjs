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
  AddProgressTracker,
  OwnedOverlays,
  RasterLayerSource,
  createGeoPoint,
  createGeoRectBounds,
  createMapCameraPosition,
  createRasterLayerState,
  infoBubbleOffset,
  resolveAttributionRules,
  resolveMapAttributions,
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

const rasterLayer = (l) => createRasterLayerState({
  visible: l.visible,
  source: l.source.type === 'UrlTemplate'
    ? RasterLayerSource.UrlTemplate({
      template: l.source.template,
      minZoom: l.source.minZoom ?? null,
      maxZoom: l.source.maxZoom ?? null,
      attributionRules: (l.source.attributionRules ?? []).map(rule),
    })
    : RasterLayerSource.TileJson(l.source.url),
});

/**
 * The vector's lists through OwnedOverlays into a collector standing for the
 * map's, with `others` there from other overlays.
 */
function ownedOverlays(input) {
  const objects = new Map();
  const obj = (s) => {
    if (!objects.has(s.ref)) objects.set(s.ref, { id: s.id, value: s.value, ref: s.ref });
    return objects.get(s.ref);
  };
  const held = new Map((input.others ?? []).map((s) => [s.id, obj(s)]));
  const collector = {
    batchChanges: (f) => f(),
    applyDiff: (added, removedIds) => {
      for (const id of removedIds) held.delete(id);
      for (const s of added) held.set(s.id, s);
    },
  };
  const owned = new OwnedOverlays(collector, (target, source) => { target.value = source.value; });
  return input.steps.map((step) => {
    let added = [];
    let removedIds = [];
    if (step.clear) {
      const before = new Set(held.keys());
      owned.clear();
      removedIds = [...before].filter((id) => !held.has(id));
    } else {
      ({ added, removedIds } = owned.set(step.set.map(obj)));
    }
    return {
      added: added.map((s) => s.ref),
      removedIds: [...removedIds].sort(),
      holds: Object.fromEntries([...held.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, s]) => [id, { ref: s.ref, value: s.value }])),
    };
  });
}

/** The vector's timeline on a clock that starts at 10000 ms and moves only on `advance`. */
function addProgress(input) {
  let now = 10_000;
  let order = 0;
  const tasks = new Map();
  const calls = [];
  const timers = {
    set: (cb, ms) => { const h = ++order; tasks.set(h, { due: now + ms, order: h, cb }); return h; },
    clear: (h) => tasks.delete(h),
  };
  const tracker = new AddProgressTracker(() => ({
    onAddStart: (t) => calls.push(`start ${t}`),
    onAddProgress: (a, t) => calls.push(`progress ${a}/${t}`),
    onAddEnd: (t) => calls.push(`end ${t}`),
  }), () => now, timers);
  const objects = new Map();
  const obj = (s) => { if (!objects.has(s.ref)) objects.set(s.ref, { id: s.id }); return objects.get(s.ref); };
  let lastIds = new Set();
  for (const step of input.steps) {
    if (step.set) {
      const list = step.set.map(obj);
      const ids = new Set(list.map((s) => s.id));
      tracker.track(list.filter((s) => !lastIds.has(s.id)), [...lastIds].filter((id) => !ids.has(id)), list.length);
      lastIds = ids;
    } else if (step.arrived) {
      tracker.arrived(step.arrived.map((ref) => objects.get(ref)));
    } else if ('drawing' in step) {
      tracker.drawingChanged(step.drawing);
    } else if ('advance' in step) {
      const end = now + step.advance;
      for (;;) {
        const next = [...tasks.values()]
          .filter((t) => t.due <= end)
          .sort((a, b) => a.due - b.due || a.order - b.order)[0];
        if (!next) break;
        tasks.delete(next.order);
        now = Math.max(now, next.due);
        next.cb();
      }
      now = end;
    }
  }
  return calls;
}

const ADAPTERS = {
  resolveAttributionRules: (i) => resolveAttributionRules(i.rules.map(rule), camera(i.camera)),
  resolveMapAttributions: (i) =>
    resolveMapAttributions(i.designRules.map(rule), i.rasterLayers.map(rasterLayer), camera(i.camera)),
  OwnedOverlays: ownedOverlays,
  AddProgressTracker: addProgress,
  infoBubbleOffset: (i) => infoBubbleOffset(i),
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
