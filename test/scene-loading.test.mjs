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
    assert.deepEqual(progress.filter(state => state.phase === 'assets').map(state => state.completed), [0, 1, 2]);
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
    let started = 0;
    const result = loadGameScene({
        manager,
        readScene: async () => ({ objects: pending }),
        normalize: value => value,
        prepareSky: async () => {},
        loadObject: item => { started++; return item.promise; },
        onProgress: () => {},
        concurrency: 2
    });
    await waitFor(() => started === 2);
    pending[0].resolve();
    await waitFor(() => started === 3);
    pending[1].resolve();
    await waitFor(() => started === 4);
    pending[2].resolve();
    pending[3].resolve();
    await result;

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
