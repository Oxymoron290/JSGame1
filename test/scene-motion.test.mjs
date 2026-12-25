import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshPhongMaterial, Scene } from 'three';
import { SceneMotion, normalizeMotion, normalizeCollision } from '../public/scene-motion.js';
import { SceneResources } from '../public/scene-resources.js';

test('wheel motion rotates around its local axle without moving its center or supports', () => {
    const root = new Group(), wheel = new Group(), support = new Group();
    root.rotation.y = 1.2;
    root.add(wheel, support);
    wheel.position.set(20, 10, -30);
    const motion = new SceneMotion(wheel, { type: 'spin', axis: 'x', speed: -0.35 });
    motion.update(2);
    assert.equal(wheel.rotation.x, -0.7);
    assert.deepEqual(wheel.position.toArray(), [20, 10, -30]);
    assert.equal(support.rotation.x, 0);
    assert.throws(() => motion.update(-1));
});

test('flowing water owns animated materials without affecting shared stationary assets and disposes once', () => {
    const geometry = new BoxGeometry(), material = new MeshPhongMaterial(), scene = new Scene();
    const flowing = new Mesh(geometry, material), staticRock = new Mesh(geometry, material);
    scene.add(flowing, staticRock);
    const motion = new SceneMotion(flowing, { type: 'flow', speed: -0.15 });
    assert.notEqual(flowing.material, material);
    assert.equal(staticRock.material.map, null);
    motion.update(2);
    assert.ok(Math.abs(motion.texture.offset.y - 0.7) < 0.00001);
    motion.update(10);
    assert.ok(motion.texture.offset.y >= 0 && motion.texture.offset.y < 1);
    const owned = [geometry, material, flowing.material, motion.texture], counts = new Map();
    for (const resource of owned) resource.addEventListener('dispose', () =>
        counts.set(resource, (counts.get(resource) || 0) + 1));
    motion.dispose();
    new SceneResources().dispose(scene);
    assert.ok(owned.every(resource => counts.get(resource) === 1));
});

test('motion and collision metadata reject unsupported or non-finite settings', () => {
    for (const value of [{ type: 'spin', axis: 'q', speed: 1 }, { type: 'flow', speed: Infinity },
        { type: 'other', speed: 1 }, null]) assert.throws(() => normalizeMotion(value));
    assert.throws(() => normalizeCollision('false'));
    assert.equal(normalizeCollision(false), false);
    assert.equal(normalizeMotion(undefined), undefined);
});
