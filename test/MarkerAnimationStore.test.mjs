import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MarkerAnimation, MarkerAnimationStore } from '../dist/index.mjs';

/** The rules of android-sdk-core's / ios-sdk-core's / flatter-sdk-core's MarkerAnimationStore. */
const entry = (id, onFinished) => ({
    id,
    state: null,
    bitmapIcon: { url: '', anchor: { x: 0.5, y: 1 }, size: { width: 1, height: 1 } },
    animation: MarkerAnimation.Bounce,
    durationMillis: 2000,
    onFinished,
});

test('an animation leaves when it finishes, once', () => {
    const store = new MarkerAnimationStore();
    const seen = [];
    store.subscribe((entries) => seen.push(entries.map((e) => e.id)));
    let finished = 0;
    store.start(entry('a', () => finished++));
    const running = store.values()[0];
    running.onFinished();
    running.onFinished();
    assert.deepEqual(store.values(), []);
    assert.equal(finished, 1);
    assert.deepEqual(seen, [[], ['a'], []]);
});

test('a new animation of a marker finishes the old one first, with a larger serial', () => {
    const store = new MarkerAnimationStore();
    const finished = [];
    store.start(entry('a', () => finished.push('old')));
    const old = store.values()[0];
    store.start(entry('a', () => finished.push('new')));
    assert.deepEqual(finished, ['old']);
    const current = store.values();
    assert.equal(current.length, 1);
    assert.ok(current[0].serial > old.serial);

    // The old one's view finishing late does not take the new one off.
    old.onFinished();
    assert.equal(store.values().length, 1);
    assert.deepEqual(finished, ['old']);
    current[0].onFinished();
    assert.deepEqual(finished, ['old', 'new']);
    assert.deepEqual(store.values(), []);
});
