import test from 'node:test';
import assert from 'node:assert/strict';
import { LoadingManager } from 'three';
import { loadGameScene } from '../public/scene-loading.js';

function deferred() {
    let resolve, reject;
    const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
}

async function waitFor(predicate) {
    for (let i = 0; i < 100 && !predicate(); i++) {
        await new Promise(resolve => setTimeout(resolve, 1));
    }
    assert.ok(predicate(), 'timed out waiting for loading state');
}

test('reports object progress and waits for the sky and pending textures', async () => {
    const manager = new LoadingManager();
    const sceneRequest = deferred();
    const sky = deferred();
    const progress = [];
    let ready = false;
    const result = loadGameScene({
        manager,
        readScene: () => sceneRequest.promise,
        normalize: value => value,
        prepareSky: () => sky.promise,
        loadObject: async item => {
            if (item.name === 'first') manager.itemStart('texture.png');
        },
        onProgress: state => progress.push(state)
    }).then(scene => { ready = true; return scene; });
    assert.equal(progress[0].phase, 'scene');
    sceneRequest.resolve({ objects: [{ name: 'first' }, { name: 'second' }] });
    await waitFor(() => progress.some(state => state.phase === 'finishing'));
    assert.equal(ready, false);
    const completed = progress.filter(state => state.phase === 'assets').map(state => state.completed);
    assert.equal(completed[0], 0);
    assert.equal(completed.at(-1), 2);
    assert.ok(completed.every((value, index) => !index || value > completed[index - 1]));
    sky.resolve();
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(ready, false);
    manager.itemEnd('texture.png');
    assert.equal((await result).objects.length, 2);
    assert.equal(progress.at(-1).phase, 'ready');
});

test('limits concurrent object preparation and handles an empty scene', async () => {
    const manager = new LoadingManager();
    const pending = Array.from({ length: 4 }, deferred);
    const prepared = [];
    let started = 0;
    const result = loadGameScene({
        manager,
        readScene: async () => ({ objects: pending }),
        normalize: value => value,
        prepareSky: async () => {},
        loadObject: async (item, manager, index) => {
            started++;
            await item.promise;
            prepared[index] = item;
        },
        onProgress: () => {},
        concurrency: 2
    });
    await waitFor(() => started === 2);
    pending[1].resolve();
    await waitFor(() => started === 3);
    pending[0].resolve();
    await waitFor(() => started === 4);
    pending[2].resolve();
    pending[3].resolve();
    await result;
    assert.deepEqual(prepared, pending, 'concurrent preparation must preserve the source placement order');

    const phases = [];
    await loadGameScene({
        manager: new LoadingManager(),
        readScene: async () => ({ objects: [] }),
        normalize: value => value,
        prepareSky: async () => {},
        loadObject: () => assert.fail('empty scene should not load an object'),
        onProgress: state => phases.push(state.phase)
    });
    assert.deepEqual(phases, ['scene', 'assets', 'finishing', 'ready']);
});

test('does not report ready after a scene, sky, object, or texture failure', async () => {
    for (const kind of ['scene', 'sky', 'object', 'texture']) {
        const manager = new LoadingManager();
        const phases = [];
        await assert.rejects(loadGameScene({
            manager,
            readScene: async () => {
                if (kind === 'scene') throw new Error('scene unavailable');
                return { objects: [{ name: 'model' }] };
            },
            normalize: value => value,
            prepareSky: async () => { if (kind === 'sky') throw new Error('sky unavailable'); },
            loadObject: async () => {
                if (kind === 'object') throw new Error('model unavailable');
                if (kind === 'texture') {
                    manager.itemStart('texture.png');
                    manager.itemError('texture.png');
                    manager.itemEnd('texture.png');
                }
            },
            onProgress: state => phases.push(state.phase)
        }));
        assert.ok(!phases.includes('ready'), kind);
    }
});

test('prepares cached placements in time-sliced batches with shared yields and throttled progress', async t => {
    let now = 0, yields = 0;
    const timeout = globalThis.setTimeout;
    t.mock.method(performance, 'now', () => now);
    t.mock.method(globalThis, 'setTimeout', (...args) => {
        yields++;
        return timeout(...args);
    });
    const objects = Array.from({ length: 512 }, (_, index) => ({ name: 'placement ' + index }));
    const prepared = [];
    const progress = [];
    let preparedAtLastYield = 0;
    await loadGameScene({
        manager: new LoadingManager(),
        readScene: async () => ({ objects }),
        normalize: value => value,
        prepareSky: async () => {},
        loadObject: async item => {
            now++;
            prepared.push(item);
        },
        onProgress: state => {
            progress.push(state);
            if (state.phase === 'assets') {
                assert.ok(state.completed - preparedAtLastYield <= 16, 'preparation must yield regularly');
                preparedAtLastYield = state.completed;
            }
        }
    });
    assert.deepEqual(prepared, objects);
    assert.ok(yields > 1 && yields < objects.length / 4, 'workers should share a yield instead of scheduling one per object');
    const updates = progress.filter(state => state.phase === 'assets');
    assert.ok(updates.length < objects.length / 4);
    assert.equal(updates.at(-1).completed, objects.length);
    assert.equal(progress.at(-1).phase, 'ready');
});
