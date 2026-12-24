import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { ModelLabels } from '../public/model-labels.js';
import '../public/skyboxes.js';

function canvas() {
    const context = {
        measureText: text => ({ width: text.length * 14 }),
        fillRect() {}, strokeRect() {}, fillText() {}
    };
    return { getContext: () => context };
}
function model(mesh = 'assets/models/House.obj') {
    const object = new Group();
    const part = new Mesh(new BoxGeometry(2, 4, 6), new MeshBasicMaterial());
    part.position.set(1, 2, -2);
    object.add(part);
    object.userData.mesh = mesh;
    return object;
}

test('model labels hover above transformed geometry without changing model bounds and follow edits', () => {
    const scene = new Scene(), parent = new Group(), object = model();
    scene.add(parent);
    parent.position.set(20, 2, -10);
    parent.rotation.y = Math.PI / 3;
    parent.add(object);
    object.scale.set(3, 5, 2);
    object.updateWorldMatrix(true, true);
    const before = new Box3().setFromObject(object);
    const labels = new ModelLabels(scene, canvas);
    labels.add(object);
    const sprite = labels.entries.get(object).sprite;
    const center = before.getCenter(new Vector3());
    assert.ok(Math.abs(sprite.position.x - center.x) < 1e-10);
    assert.ok(Math.abs(sprite.position.z - center.z) < 1e-10);
    assert.ok(sprite.position.y > before.max.y);
    assert.deepEqual(new Box3().setFromObject(object), before);
    const original = sprite.position.clone(), size = sprite.scale.clone();
    parent.position.y += 10;
    object.scale.y *= 2;
    labels.update();
    const after = new Box3().setFromObject(object);
    assert.ok(sprite.position.y > after.max.y && sprite.position.y > original.y + 10);
    assert.deepEqual(sprite.scale, size, 'nameplate size must not inherit the model scale');
    const hits = [];
    sprite.raycast({}, hits);
    assert.deepEqual(hits, [], 'editor picking must ignore labels');
    labels.dispose();
});

test('repeated model names share label textures and clean up exactly once after the last label', () => {
    const scene = new Scene(), labels = new ModelLabels(scene, canvas);
    const a = model(), b = model();
    labels.add(a);
    labels.add(a);
    labels.add(b);
    assert.equal(labels.entries.size, 2);
    const first = labels.entries.get(a).sprite, second = labels.entries.get(b).sprite;
    assert.equal(first.material, second.material);
    let materials = 0, textures = 0;
    first.material.addEventListener('dispose', () => materials++);
    first.material.map.addEventListener('dispose', () => textures++);
    labels.remove(a);
    assert.equal(materials, 0);
    assert.equal(textures, 0);
    labels.dispose();
    labels.dispose();
    assert.equal(materials, 1);
    assert.equal(textures, 1);
    assert.equal(labels.entries.size, 0);
    assert.equal(labels.materials.size, 0);
    assert.equal(labels.root.parent, null);
});

test('labels synchronize editor deletion and undo and wrap long model names without gallery prefixes', () => {
    const labels = new ModelLabels(new Scene(), canvas);
    const object = model('assets/models/Beach_Terrain_Sand_Transition_Gentle_Sharp_Flush_Crest.obj');
    object.name = 'terrain: display copy';
    labels.sync([object]);
    const sprite = labels.entries.get(object).sprite;
    assert.equal(labels.entries.get(object).text, 'Beach_Terrain_Sand_Transition_Gentle_Sharp_Flush_Crest');
    assert.ok(sprite.material.map.image.height > 50);
    assert.ok(sprite.material.map.image.width <= 504);
    labels.sync([]);
    assert.equal(labels.entries.size, 0);
    labels.sync([object]);
    assert.equal(labels.entries.size, 1);
    labels.dispose();
});

test('scene documents round-trip the opt-in label setting and reject invalid settings', () => {
    const normalize = globalThis.SceneSkyboxes.normalize;
    for (const modelLabels of [true, false]) {
        const source = { skybox: null, modelLabels, objects: [] };
        assert.deepEqual(normalize(JSON.parse(JSON.stringify(source))), source);
    }
    assert.ok(!Object.hasOwn(normalize({ objects: [] }), 'modelLabels'));
    for (const modelLabels of ['true', 1, {}]) {
        assert.throws(() => normalize({ modelLabels, objects: [] }), /modelLabels/);
    }
});
