import test from 'node:test';
import assert from 'node:assert/strict';
import { FileLoader, LoadingManager } from 'three';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { readFileSync } from 'node:fs';
import { SceneAnimation } from '../public/scene-animation.js';

globalThis.window = { location: new URL('http://localhost:3000/') };
await import('../public/asset-loader.js');
const loadAsset = window.loadSceneAsset;
const obj = 'mtllib shared.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl Stone\nf 1 2 3\n';
const mtl = 'newmtl Stone\nKd 0.4 0.5 0.6\n';

test('loaded GLB clips remain available for the raven sequence and drive its morph targets', async t => {
    const bytes = readFileSync(new URL('../public/assets/Characters/FlyingRavenAnimated.glb', import.meta.url));
    t.mock.method(FileLoader.prototype, 'load', function (url, onLoad) {
        queueMicrotask(() => onLoad(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
        return this;
    });
    const result = await loadAsset('assets/Characters/FlyingRavenAnimated.glb', '');
    const animation = new SceneAnimation(result.object, { sequence: ['Glide', 'raven_flyA'] });
    const weights = result.object.children[0].morphTargetInfluences.slice();
    animation.update(animation.clip.duration + 0.2);
    assert.equal(animation.clip.name, 'raven_flyA');
    assert.notDeepEqual(result.object.children[0].morphTargetInfluences, weights);
    animation.dispose();
});

test('shares in-flight and completed material libraries within one scene load only', async t => {
    const requests = [];
    t.mock.method(FileLoader.prototype, 'load', function (url, onLoad) {
        queueMicrotask(() => onLoad(obj));
        return this;
    });
    t.mock.method(MTLLoader.prototype, 'load', function (url, onLoad) {
        requests.push(url);
        queueMicrotask(() => onLoad(this.parse(mtl, 'assets/')));
        return this;
    });
    const manager = new LoadingManager();
    const [a, b] = await Promise.all([
        loadAsset('assets/a.obj', undefined, manager),
        loadAsset('assets/b.obj', 'assets/shared.mtl', manager)
    ]);
    assert.equal(requests.length, 1);
    assert.notEqual(a.object, b.object);
    assert.notEqual(a.object.children[0].geometry, b.object.children[0].geometry);
    assert.equal(a.object.children[0].material, b.object.children[0].material);
    const c = await loadAsset('assets/c.obj', 'assets/shared.mtl', manager);
    assert.equal(requests.length, 1);
    assert.equal(c.object.children[0].material, a.object.children[0].material);
    await loadAsset('assets/d.obj', 'assets/other.mtl', manager);
    assert.equal(requests.length, 2);
    const independent = await loadAsset('assets/e.obj', 'assets/shared.mtl', new LoadingManager());
    assert.equal(requests.length, 3);
    assert.notEqual(independent.object.children[0].material, a.object.children[0].material);
    await loadAsset('assets/f.obj', 'assets/shared.mtl');
    await loadAsset('assets/g.obj', 'assets/shared.mtl');
    assert.equal(requests.length, 5, 'independent editor and preview loads must not share disposable materials');
});

test('evicts rejected material requests so the same scene can retry', async t => {
    let requests = 0;
    t.mock.method(FileLoader.prototype, 'load', function (url, onLoad) {
        queueMicrotask(() => onLoad(obj));
        return this;
    });
    t.mock.method(MTLLoader.prototype, 'load', function (url, onLoad, onProgress, onError) {
        const request = ++requests;
        queueMicrotask(() => {
            if (request === 1) onError(new Error('material unavailable'));
            else onLoad(this.parse(mtl, 'assets/'));
        });
        return this;
    });
    const manager = new LoadingManager();
    const failed = await Promise.allSettled([
        loadAsset('assets/a.obj', 'assets/shared.mtl', manager),
        loadAsset('assets/b.obj', 'assets/shared.mtl', manager)
    ]);
    assert.ok(failed.every(result => result.status === 'rejected'));
    assert.equal(requests, 1);
    const retried = await loadAsset('assets/a.obj', 'assets/shared.mtl', manager);
    assert.equal(requests, 2);
    assert.ok(retried.object.isObject3D);
});
