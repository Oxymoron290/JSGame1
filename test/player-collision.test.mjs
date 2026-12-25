import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Group, Matrix3, Mesh, MeshBasicMaterial, Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';

function box(world, x, y, z, width, height, depth) {
    const object = new Mesh(new BoxGeometry(width, height, depth), new MeshBasicMaterial());
    object.position.set(x, y, z);
    world.add(object);
    return object;
}

function player(world, position = new Vector3(0, 10, 0)) {
    const collider = new PlayerCollider(world, 10);
    collider.setPosition(position);
    return collider;
}

function position(collider) {
    return collider.getPosition(new Vector3());
}

test('blocks a tall wall, including fast movement, and slides along it', () => {
    const world = new CollisionWorld();
    box(world, 5, 5, 0, 0.1, 10, 20);
    const collider = player(world);
    collider.move(new Vector3(20, 0, 5), -0.1);
    const p = position(collider);
    assert.ok(p.x < 5 - collider.radius + 0.01, JSON.stringify(p));
    assert.ok(p.z > 3, JSON.stringify(p));
    assert.ok(p.y < 10.1, JSON.stringify(p));
});

test('steps onto obstacles no taller than one third of the player height', () => {
    const world = new CollisionWorld();
    box(world, 5, 1.5, 0, 4, 3, 10);
    const collider = player(world);
    for (let i = 0; i < 25; i++) collider.move(new Vector3(0.2, 0, 0), -0.1);
    const p = position(collider);
    assert.ok(p.x > 4, JSON.stringify(p));
    assert.ok(p.y > 12.9 && p.y < 13.1, JSON.stringify(p));
    assert.equal(collider.grounded, true);
});

test('authored below-zero ground replaces the implicit floor without removing the empty-world safety floor', () => {
    const world = new CollisionWorld();
    box(world, 0, -8.5, 0, 30, 1, 30);
    const collider = player(world);
    for (let i = 0; i < 100; i++) collider.move(new Vector3(), -0.2);
    assert.ok(Math.abs(position(collider).y - 2) < 0.01, JSON.stringify(position(collider)));
    assert.equal(collider.grounded, true);
    const empty = player(new CollisionWorld());
    for (let i = 0; i < 100; i++) empty.move(new Vector3(), -0.2);
    assert.equal(position(empty).y, 10);
    assert.equal(empty.grounded, true);
});

test('walks over a small pebble narrower than the player capsule', () => {
    const world = new CollisionWorld();
    box(world, 5, 0.1, 0, 0.2, 0.2, 0.2);
    const collider = player(world);
    let highest = 10;
    for (let i = 0; i < 80; i++) {
        collider.move(new Vector3(0.1, 0, 0), -0.1);
        highest = Math.max(highest, position(collider).y);
    }
    assert.ok(position(collider).x > 7.5, JSON.stringify(position(collider)));
    assert.ok(highest < 10.25, `unexpected step height: ${highest}`);
});

test('walks across the uneven cobblestone transition without getting stuck', () => {
    const world = new CollisionWorld();
    const url = new URL('../public/assets/FertileSoil/modular_village/Cobblestone_Dirt_Transition_1.obj', import.meta.url);
    const object = new OBJLoader().parse(readFileSync(url, 'utf8'));
    object.position.set(2.5, 0.42968750931322575, 2.5);
    object.scale.setScalar(5);
    object.rotation.y = -Math.PI / 2;
    world.add(object);
    const collider = player(world);
    for (let i = 0; i < 80; i++) collider.move(new Vector3(0, 0, -0.1), -0.1);
    assert.ok(position(collider).z < -7, JSON.stringify(position(collider)));
});

test('does not drift sideways while standing on uneven cobblestone', () => {
    const world = new CollisionWorld();
    const url = new URL('../public/assets/FertileSoil/modular_village/Cobblestone_Floor_1.obj', import.meta.url);
    const object = new OBJLoader().parse(readFileSync(url, 'utf8'));
    object.position.y = 0.43;
    object.scale.setScalar(5);
    world.add(object);
    for (const [x, z] of [[-2, 0], [0, 0], [1, 2]]) {
        const collider = player(world, new Vector3(x, 11, z));
        for (let i = 0; i < 500; i++) collider.move(new Vector3(), -0.27);
        const p = position(collider);
        assert.ok(Math.abs(p.x - x) < 1e-8 && Math.abs(p.z - z) < 1e-8, JSON.stringify(p));
        assert.ok(p.y > 10.4 && p.y < 10.8, JSON.stringify(p));
        assert.equal(collider.grounded, true);
    }
});

test('does not launch sideways on nearly horizontal overlapping road tiles', () => {
    const world = new CollisionWorld();
    const url = new URL('../public/assets/FertileSoil/modular_village/Cobblestone_Floor_1.obj', import.meta.url);
    const source = readFileSync(url, 'utf8');
    for (const x of [-2.5, 7.5]) {
        const object = new OBJLoader().parse(source);
        object.position.set(x, 0.02, 25);
        object.scale.set(5, 5, 10);
        world.add(object);
    }
    const collider = player(world, new Vector3(0.155569438712542, 10.162624996274713, 35.88426935077606));
    collider.move(new Vector3(0, 0, 0.2), -0.1);
    const p = position(collider);
    assert.ok(Math.abs(p.x) < 1, JSON.stringify(p));
    assert.ok(p.z > 36, JSON.stringify(p));
});

test('walks uphill over the dirt incline from either side of the path', () => {
    const url = new URL('../public/assets/FertileSoil/modular_village/Dirt_Fading.obj', import.meta.url);
    const source = readFileSync(url, 'utf8');
    for (const side of [-1, 1]) {
        const world = new CollisionWorld();
        const object = new OBJLoader().parse(source);
        object.position.set(-10, 0.43, side === 1 ? 12.5 : -32.5);
        object.scale.set(5, 5, 50);
        object.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
        world.add(object);
        const collider = player(world, new Vector3(-10, 10, side === 1 ? 20 : -40));
        let highest = 10;
        for (let i = 0; i < 140; i++) {
            collider.move(new Vector3(0, 0, -side * 0.15), -0.1);
            highest = Math.max(highest, position(collider).y);
        }
        const p = position(collider);
        assert.ok(side === 1 ? p.z < 5 : p.z > -25, JSON.stringify({ side, p }));
        assert.ok(highest > 10.3, JSON.stringify({ side, highest }));
    }
});

test('bounds detailed facade collision trees while preserving doorway and wall collisions', () => {
    const world = new CollisionWorld();
    const url = new URL('../public/assets/FertileSoil/modular_village/Stone_to_Stucco_Doorway_Wide_Tall_1.obj', import.meta.url);
    const object = new OBJLoader().parse(readFileSync(url, 'utf8'));
    object.scale.setScalar(8);
    world.add(object);
    let nodes = 0;
    function count(tree) {
        nodes++;
        tree.subTrees.forEach(count);
    }
    count(world.entries.get(object));
    assert.ok(nodes < 10000, `excessive collision-tree size: ${nodes}`);

    const throughDoor = player(world, new Vector3(12, 10, 4));
    const intoWall = player(world, new Vector3(12, 10, -3));
    for (let i = 0; i < 100; i++) {
        throughDoor.move(new Vector3(-0.2, 0, 0), -0.1);
        intoWall.move(new Vector3(-0.2, 0, 0), -0.1);
    }
    assert.ok(position(throughDoor).x < -5, JSON.stringify(position(throughDoor)));
    assert.ok(position(intoWall).x > 5, JSON.stringify(position(intoWall)));
});

test('does not climb obstacles higher than the step limit', () => {
    const world = new CollisionWorld();
    box(world, 5, 1.75, 0, 4, 3.5, 10);
    const collider = player(world);
    for (let i = 0; i < 100; i++) collider.move(new Vector3(0.2, 0, 0), -0.1);
    const p = position(collider);
    assert.ok(p.x < 3 - collider.radius + 0.02, JSON.stringify(p));
    assert.ok(p.y < 10.1, JSON.stringify(p));
});

test('uses the step limit relative to the current surface', () => {
    const world = new CollisionWorld();
    box(world, 0, 1, 0, 40, 2, 20);
    box(world, 5, 2 + 5 / 3, 0, 4, 10 / 3, 10);
    const collider = player(world, new Vector3(0, 12.001, 0));
    for (let i = 0; i < 25; i++) collider.move(new Vector3(0.2, 0, 0), -0.1);
    const p = position(collider);
    assert.ok(p.x > 4, JSON.stringify(p));
    assert.ok(Math.abs(p.y - (12 + 10 / 3)) < 0.05, JSON.stringify(p));
});

test('does not climb a ledge just above the step limit', () => {
    const world = new CollisionWorld();
    box(world, 5, 1.675, 0, 4, 3.35, 10);
    const collider = player(world);
    for (let i = 0; i < 100; i++) collider.move(new Vector3(0.2, 0, 0), -0.1);
    const p = position(collider);
    assert.ok(p.x < 3 - collider.radius + 0.02, JSON.stringify(p));
    assert.ok(p.y < 10.1, JSON.stringify(p));
});

test('blocks a ledge above the step limit on a raised floor', () => {
    const world = new CollisionWorld();
    box(world, 0, 1, 0, 40, 2, 20);
    box(world, 5, 2 + 3.35 / 2, 0, 4, 3.35, 10);
    const collider = player(world, new Vector3(0, 12.001, 0));
    for (let i = 0; i < 50; i++) collider.move(new Vector3(0.2, 0, 0), -0.1);
    const p = position(collider);
    assert.ok(p.x < 3 - collider.radius + 0.02, JSON.stringify(p));
    assert.ok(Math.abs(p.y - 12) < 0.02, JSON.stringify(p));
});

test('lands on top of a tall object and blocks upward movement into ceilings', () => {
    const world = new CollisionWorld();
    box(world, 5, 3, 0, 6, 6, 6);
    const collider = player(world, new Vector3(5, 30, 0));
    const result = collider.move(new Vector3(), -20, false);
    assert.equal(result.grounded, true);
    assert.ok(Math.abs(position(collider).y - 16) < 0.02, JSON.stringify(position(collider)));
    box(world, 5, 22, 0, 6, 2, 6);
    const jump = collider.move(new Vector3(), 10, false);
    assert.equal(jump.hitCeiling, true);
    assert.ok(position(collider).y <= 21.01, JSON.stringify(position(collider)));
});

test('uses transformed mesh geometry and follows updated object transforms', () => {
    const world = new CollisionWorld();
    const group = new Group();
    const mesh = new Mesh(new BoxGeometry(1, 10, 10), new MeshBasicMaterial());
    group.position.x = 5;
    group.add(mesh);
    world.add(group);
    const collider = player(world);
    collider.move(new Vector3(10, 0, 0), -0.1);
    assert.ok(position(collider).x < 4, JSON.stringify(position(collider)));
    group.position.x = 20;
    world.update(group);
    collider.move(new Vector3(6, 0, 0), -0.1);
    assert.ok(position(collider).x > 7, JSON.stringify(position(collider)));
});

test('does not step into a low overhead obstruction', () => {
    const world = new CollisionWorld();
    box(world, 5, 1, 0, 4, 2, 10);
    box(world, 2, 10.5, 0, 8, 1, 10);
    const collider = player(world);
    for (let i = 0; i < 50; i++) collider.move(new Vector3(0.2, 0, 0), -0.1);
    assert.ok(position(collider).x < 3 - collider.radius + 0.02, JSON.stringify(position(collider)));
});

test('translated clones share collision geometry while retaining separate positions and spatial cells', () => {
    const world = new CollisionWorld();
    const first = box(world, 5, 5, 0, 1, 10, 10);
    const far = first.clone();
    far.position.x = 1005;
    world.add(far);
    assert.equal(world.entries.get(first).tree, world.entries.get(far).tree);
    const collider = player(world, new Vector3(1000, 10, 0));
    assert.equal(world.candidates(collider.capsule).size, 1);
    collider.move(new Vector3(10, 0, 0), -0.1);
    assert.ok(position(collider).x < 1004);
    far.position.x = 1200;
    world.update(far);
    assert.equal(world.candidates(collider.capsule).size, 0, 'old spatial cells must be removed');
    collider.move(new Vector3(10, 0, 0), -0.1);
    assert.ok(position(collider).x > 1010);
});

test('cached collisions distinguish rotation, scale, and updated geometry', () => {
    const world = new CollisionWorld();
    const first = box(world, 5, 5, 0, 1, 10, 10);
    const rotated = first.clone();
    rotated.rotation.y = Math.PI / 2;
    rotated.scale.z = 2;
    world.add(rotated);
    assert.notEqual(world.entries.get(first).tree, world.entries.get(rotated).tree);
    const old = world.entries.get(first).tree;
    first.geometry.translate(30, 0, 0);
    world.update(first);
    assert.notEqual(world.entries.get(first).tree, old);
    assert.ok(world.entries.get(first).bounds.min.x > 30);
});

test('large ground planes remain queryable without filling thousands of spatial cells', () => {
    const world = new CollisionWorld();
    box(world, 0, -0.5, 0, 1520, 1, 1040);
    const collider = player(world, new Vector3(700, 11, 450));
    collider.move(new Vector3(), -3);
    assert.ok(Math.abs(position(collider).y - 10) < 0.02);
    assert.ok(world.cells.size < 10);
});

test('moving trees preserve collisions, ray reach and step surfaces under nonuniform parent transforms', () => {
    const world = new CollisionWorld();
    const parent = new Group();
    parent.scale.set(2, 1, 3);
    parent.rotation.y = Math.PI / 4;
    const object = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
    object.scale.set(0.5, 2, 0.75);
    parent.add(object);
    parent.position.set(63, 5, 63);
    world.add(object, object);
    const entry = world.entries.get(object);
    const tree = entry.tree;
    world.buildTree = () => assert.fail('transform updates must reuse the local tree');
    let previous;
    for (const [x, z, angle] of [[63, 63, 0.35], [195, -195, -1.1], [-64, 64, 2.4]]) {
        parent.position.set(x, 5, z);
        object.rotation.y = angle;
        world.update(object);
        assert.equal(world.entries.get(object), entry);
        assert.equal(entry.tree, tree);
        if (previous) {
            assert.equal(world.candidates(previous).has(entry), false, 'old spatial cells must release the collider');
            assert.equal(world.intersect(previous), null);
        }

        const reference = new CollisionWorld();
        const baked = object.clone();
        baked.matrixAutoUpdate = false;
        baked.matrix.copy(object.matrixWorld);
        reference.add(baked);
        const face = object.localToWorld(new Vector3(1, 0, 0));
        const normal = new Vector3(1, 0, 0).applyMatrix3(new Matrix3().getNormalMatrix(object.matrixWorld)).normalize();
        const collider = new PlayerCollider(world, 1.5, 0.2);
        collider.capsule.start.copy(face).addScaledVector(normal, 0.1).y -= 0.25;
        collider.capsule.end.copy(collider.capsule.start).y += 0.5;
        const hit = entry.capsuleIntersect(collider.capsule);
        const expected = reference.entries.get(baked).capsuleIntersect(collider.capsule);
        assert.ok(hit && expected);
        assert.ok(Math.abs(hit.depth - expected.depth) < 1e-8);
        assert.ok(hit.normal.distanceTo(expected.normal) < 1e-8);
        assert.ok(world.intersect(collider.capsule));
        previous = collider.capsule.clone();

        const ray = new Ray(face.clone().addScaledVector(normal, 5), normal.clone().negate());
        assert.equal(world.raycast(ray, 4.99), null);
        const target = world.raycast(ray, 5.01);
        assert.equal(target.object, object);
        assert.ok(Math.abs(target.distance - 5) < 1e-8);
        assert.ok(target.position.distanceTo(face) < 1e-8);

        const top = object.localToWorld(new Vector3(0, 1, 0));
        collider.capsule.start.copy(top).y += 0.1;
        collider.capsule.end.copy(collider.capsule.start).y += 0.5;
        assert.ok(Math.abs(world.stepSurface(collider.capsule, top.y - 0.1, 0.2) - top.y) < 1e-8);
    }
    world.remove(object);
    assert.equal(world.cells.size, 0);
    assert.equal(world.entries.size, 0);
});
