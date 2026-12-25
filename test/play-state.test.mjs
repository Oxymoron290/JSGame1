import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayState } from '../public/play-state.js';

test('Escape resume is unavailable until pointer lock has been captured', () => {
    const state = new PlayState();
    assert.equal(state.resume(), false);
    assert.equal(state.playing, false);
    state.lock();
    assert.equal(state.playing, true);
    assert.equal(state.resume(), false);
    state.unlock();
    assert.equal(state.playing, false);
    assert.equal(state.resume(), true);
    assert.equal(state.playing, true);
    assert.equal(state.resumed, true);
    state.pause();
    assert.equal(state.playing, false);
    assert.equal(state.resume(), true);
    state.lock();
    assert.equal(state.playing, true);
    assert.equal(state.resumed, false);
    state.unlock();
    assert.equal(state.playing, false);
});
