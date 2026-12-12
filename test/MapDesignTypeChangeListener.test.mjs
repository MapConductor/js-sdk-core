// A provider's `mapDesignType` setter calls notifyMapDesignTypeChanged(), and a
// view subscribed through mapViewStateInternal hears about the new design. Vue
// views need this: they only re-render when something they track changes, and
// a field assignment on the state is not tracked (React re-reads the field on
// every render, so it never needed it).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MapViewState, mapViewStateInternal } from '../dist/index.mjs';

/** The shape every provider's view state has: the design behind a getter/setter. */
class TestViewState extends MapViewState {
  #design;
  constructor(design) {
    super();
    this.#design = design;
  }
  get mapDesignType() {
    return this.#design;
  }
  set mapDesignType(value) {
    this.#design = value;
    this.notifyMapDesignTypeChanged();
  }
}

const light = { id: 'light' };
const dark = { id: 'dark' };

test('a design assignment reaches the subscribed listener with the new design', () => {
  const state = new TestViewState(light);
  const heard = [];
  mapViewStateInternal(state).setMapDesignTypeChangeListener((design) => heard.push(design));
  state.mapDesignType = dark;
  state.mapDesignType = light;
  assert.deepEqual(heard, [dark, light]);
});

test('without a listener, or after it is cleared, assigning does nothing else', () => {
  const state = new TestViewState(light);
  state.mapDesignType = dark;
  const heard = [];
  mapViewStateInternal(state).setMapDesignTypeChangeListener((design) => heard.push(design));
  mapViewStateInternal(state).setMapDesignTypeChangeListener(null);
  state.mapDesignType = light;
  assert.deepEqual(heard, []);
  assert.equal(state.mapDesignType, light);
});
