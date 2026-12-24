import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute } from 'three';
import { EditorAssetCache, disposeEditorObject } from '../public/editor-assets.js';

function model() {
    const texture = new Texture();
    const material = new MeshBasicMaterial({ map: texture });
    const geometry = new BoxGeometry();
    const object = new Group();
    object.add(new Mesh(geometry, [material, material]), new Mesh(geometry, material));
    return { object, material: 'assets/shared.mtl', geometry, texture, sourceMaterial: material };
}

test('coalesces repeated assets while keeping transforms and materials independently editable', async () => {
    const source = model();
    let loads = 0;
    const cache = new EditorAssetCache(async () => { loads++; return source; });
    const [a, b] = await Promise.all([cache.load('assets/model.obj'), cache.load('assets/model.obj')]);
    assert.equal(loads, 1);
    assert.notEqual(a.object, b.object);
    assert.equal(a.object.children[0].geometry, source.geometry);
    assert.equal(b.object.children[0].geometry, source.geometry);
    const aMaterial = a.object.children[0].material[0];
    const bMaterial = b.object.children[0].material[0];
    assert.equal(aMaterial, a.object.children[1].material);
    assert.notEqual(aMaterial, bMaterial);
    assert.notEqual(aMaterial, source.sourceMaterial);
    a.object.position.x = 12;
    aMaterial.color.setHex(0xff0000);
    assert.equal(b.object.position.x, 0);
    assert.equal(source.object.position.x, 0);
    assert.equal(bMaterial.color.getHex(), 0xffffff);
    assert.equal(aMaterial.map, bMaterial.map);
    const pasted = await cache.load('assets/model.obj', 'assets/shared.mtl');
    assert.equal(loads, 1, 'saved material paths must reuse automatically resolved templates');
    assert.equal(cache.size, 1, 'material aliases must not inflate the unique-model count');
    disposeEditorObject(pasted.object);
    disposeEditorObject(a.object);
    disposeEditorObject(b.object);
    cache.dispose();
});

test('keeps material variants distinct and retries rejected asset requests', async () => {
    const choices = [];
    let fail = true;
    const cache = new EditorAssetCache(async (mesh, material) => {
        choices.push(material);
        if (fail) { fail = false; throw new Error('unavailable'); }
        return model();
    });
    await assert.rejects(cache.load('assets/model.obj'), /unavailable/);
    const a = await cache.load('assets/model.obj');
    const b = await cache.load('assets/model.obj', '');
    const c = await cache.load('assets/model.obj', 'assets/other.mtl');
    assert.deepEqual(choices, [undefined, undefined, '', 'assets/other.mtl']);
    for (const result of [a, b, c]) disposeEditorObject(result.object);
    cache.dispose();
});

test('releases shared resources only after both templates and live or undoable copies are gone', async () => {
    const source = model();
    const counts = { geometry: 0, texture: 0, sourceMaterial: 0, instanceMaterial: 0 };
    for (const key of ['geometry', 'texture', 'sourceMaterial']) source[key].addEventListener('dispose', () => counts[key]++);
    const cache = new EditorAssetCache(async () => source);
    const a = await cache.load('assets/model.obj');
    const b = await cache.load('assets/model.obj');
    a.object.children[0].material[0].addEventListener('dispose', () => counts.instanceMaterial++);
    const wrapper = new Group();
    wrapper.add(a.object);
    disposeEditorObject(wrapper);
    disposeEditorObject(wrapper);
    assert.deepEqual(counts, { geometry: 0, texture: 0, sourceMaterial: 0, instanceMaterial: 1 });
    cache.dispose();
    assert.deepEqual(counts, { geometry: 0, texture: 0, sourceMaterial: 1, instanceMaterial: 1 });
    disposeEditorObject(b.object);
    assert.deepEqual(counts, { geometry: 1, texture: 1, sourceMaterial: 1, instanceMaterial: 1 });
});

test('cleans up assets that finish after their staging cache is discarded', async () => {
    const source = model();
    let finish;
    let disposed = 0;
    source.geometry.addEventListener('dispose', () => disposed++);
    const cache = new EditorAssetCache(() => new Promise(resolve => { finish = resolve; }));
    const pending = cache.load('assets/model.obj');
    await Promise.resolve();
    cache.dispose();
    finish(source);
    await assert.rejects(pending, /closed/);
    assert.equal(disposed, 1);
    await assert.rejects(cache.load('assets/other.obj'), /closed/);
});

test('duplicates skinned models with independent skeletons and bones', async () => {
    const geometry = new BoxGeometry();
    const count = geometry.attributes.position.count;
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
    const weights = new Float32Array(count * 4);
    for (let index = 0; index < count; index++) weights[index * 4] = 1;
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
    const bone = new Bone();
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
    mesh.add(bone);
    mesh.bind(new Skeleton([bone]));
    const object = new Group();
    object.add(mesh);
    const cache = new EditorAssetCache(async () => ({ object, material: '' }));
    const a = await cache.load('assets/character.glb');
    const b = await cache.load('assets/character.glb');
    const first = a.object.children[0], second = b.object.children[0];
    assert.notEqual(first.skeleton, second.skeleton);
    assert.equal(first.skeleton.bones[0], first.children[0]);
    first.skeleton.bones[0].position.y = 5;
    assert.equal(second.skeleton.bones[0].position.y, 0);
    assert.equal(bone.position.y, 0);
    disposeEditorObject(a.object);
    disposeEditorObject(b.object);
    cache.dispose();
});
