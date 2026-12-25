import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { WaterProximity } from '../public/water-proximity.js';

function material(name) {
    const result = new MeshBasicMaterial();
    result.name = name;
    return result;
}

test('water proximity follows long shorelines instead of the centers of water meshes', () => {
    const water = new WaterProximity();
    water.add(new Mesh(new PlaneGeometry(20, 200).rotateX(-Math.PI / 2), material('water')));
    assert.ok(Math.abs(water.distanceTo(new Vector3(25, 10, 95)) - Math.hypot(15, 10)) < 1e-6);
    assert.equal(water.distanceTo(new Vector3(0, 10, 0)), 10);
    assert.equal(water.distanceTo(new Vector3(500, 10, 0), 130), 130);
});

test('water proximity respects rotated, scaled, translated parents and non-indexed geometry', () => {
    const water = new WaterProximity(), group = new Group();
    const mesh = new Mesh(new PlaneGeometry(2, 10).rotateX(-Math.PI / 2).toNonIndexed(), material('Water'));
    mesh.scale.set(10, 1, 20);
    group.position.set(100, -5, 20);
    group.rotation.y = Math.PI / 2;
    group.add(mesh);
    water.add(group);
    assert.ok(Math.abs(water.distanceTo(new Vector3(190, 5, 35)) - Math.hypot(10, 5)) < 1e-6);
    water.clear();
    assert.equal(water.distanceTo(new Vector3(190, 5, 35)), Infinity);
});

test('only water material groups contribute to proximity, not surrounding solid terrain', () => {
    const water = new WaterProximity(), geometry = new PlaneGeometry(20, 20).rotateX(-Math.PI / 2);
    geometry.addGroup(0, 3, 0);
    geometry.addGroup(3, 3, 1);
    water.add(new Mesh(geometry, [material('Grass'), material('Water')]));
    assert.ok(water.distanceTo(new Vector3(-8, 0, -8)) > 10);
    assert.ok(water.distanceTo(new Vector3(8, 0, 8)) < 1e-6);
    water.add(new Mesh(new PlaneGeometry(20, 20).rotateX(-Math.PI / 2), material('Grass')));
    assert.ok(water.distanceTo(new Vector3(-8, 0, -8)) > 10);
});
