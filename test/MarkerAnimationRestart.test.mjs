import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    AbstractMarkerController,
    AbstractMarkerOverlayRenderer,
    createGeoPoint,
    createMarkerState,
    HexGeocellImpl,
    MarkerAnimation,
    MarkerAnimationStore,
    MarkerManager,
} from '../dist/index.mjs';

/**
 * A marker animated on the screen-space overlay is hidden while it plays and
 * shown again when it ends. These are the cases where the marker's entity is
 * replaced while it plays (every state change re-registers it), and where a
 * new animation starts before the old one ends: the marker is shown again
 * once, at the end of the newest run, through the entity registered then.
 *
 * The renderer keeps visibility on the entity, as js-for-maplibre does.
 */

class Renderer extends AbstractMarkerOverlayRenderer {
    constructor() {
        super({ holder: {}, dropAnimateDuration: 300, bounceAnimateDuration: 300 });
        this.supportsAnimationOverlay = true;
    }
    async onAdd(data) { return data.map((d) => ({ id: d.state.id })); }
    async onChange(data) { return data.map((d) => d.current.marker); }
    async onRemove() {}
    async onPostProcess() {}
    setMarkerPosition() {}
    setMarkerVisible(entity, visible) { entity.visible = visible; }
}

class Markers extends AbstractMarkerController {}

function setUp() {
    const store = new MarkerAnimationStore();
    const renderer = new Renderer();
    renderer.animationOverlayHost = store.start;
    const markers = new Markers({
        markerManager: new MarkerManager(HexGeocellImpl.defaultGeocell(), 100),
        renderer,
    });
    const state = createMarkerState({ id: 'm', position: createGeoPoint({ latitude: 0, longitude: 0 }) });
    const ends = [];
    state.onAnimateEnd = () => ends.push(state.getAnimation());
    const visible = () => markers.markerManager.getEntity('m').visible;
    // The view layer's part: play the running animation to its end.
    const finishRunning = () => store.values().forEach((entry) => entry.onFinished());
    return { store, markers, state, ends, visible, finishRunning };
}

// update() resolves only when the animation it starts ends.
const startAnimation = (markers, state, animation) => {
    state.animate(animation);
    void markers.update(state);
    return new Promise((resolve) => setTimeout(resolve, 0));
};

test('a single run hides the marker and shows it again', async () => {
    const { markers, state, visible, finishRunning, ends } = setUp();
    await markers.add([state]);
    await startAnimation(markers, state, MarkerAnimation.Drop);
    assert.equal(visible(), false);
    finishRunning();
    assert.equal(visible(), true);
    assert.equal(state.getAnimation(), null);
    assert.equal(ends.length, 1);
});

test('a state change while it plays does not leave the marker hidden', async () => {
    const { markers, state, visible, finishRunning } = setUp();
    await markers.add([state]);
    await startAnimation(markers, state, MarkerAnimation.Bounce);
    state.position = createGeoPoint({ latitude: 1, longitude: 1 });
    await markers.update(state);
    assert.equal(visible(), false);
    finishRunning();
    await markers.update(state);
    assert.equal(visible(), true);
});

test('a new animation started mid-run shows the marker once, at its own end', async () => {
    const { store, markers, state, visible, finishRunning, ends } = setUp();
    await markers.add([state]);
    await startAnimation(markers, state, MarkerAnimation.Bounce);
    await startAnimation(markers, state, MarkerAnimation.Drop);

    // The first run ended when the second started; the marker stays hidden
    // under the second one, which still owns its animation value.
    assert.equal(store.values().length, 1);
    assert.equal(visible(), false);
    assert.equal(state.getAnimation(), MarkerAnimation.Drop);

    finishRunning();
    await markers.update(state);
    assert.equal(visible(), true);
    assert.equal(state.getAnimation(), null);
    // Every start gets its end.
    assert.equal(ends.length, 2);
});
