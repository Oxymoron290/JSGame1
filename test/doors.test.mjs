import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { Door, DoorInteractions, normalizeDoor } from '../public/doors.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';

function model(x = 0, z = 0) {
    const root = new Group();
    const leaf = new Mesh(new BoxGeometry(0.2, 4, 2), new MeshBasicMaterial());
    leaf.position.set(0, 2, -1);
    root.add(leaf);
    root.position.set(x, 0, z);
    return root;
}

function player(world, x, z) {
    const collider = new PlayerCollider(world, 4);
    collider.setPosition(new Vector3(x, 4, z));
    return collider;
}

test('validates door flags, hinges and swing angles without sharing saved metadata', () => {
    assert.equal(normalizeDoor(undefined), null);
    assert.equal(normalizeDoor({}).interactable, false);
    assert.equal(normalizeDoor({}).sound, 'door');
    assert.equal(normalizeDoor({ sound: 'gate' }).sound, 'gate');
    const raw = { interactable: true, hinge: { x: 0.35, y: 0, z: 0.35 }, openAngle: -Math.PI / 2 };
    const normalized = normalizeDoor(raw);
    normalized.hinge.x = 5;
    assert.equal(raw.hinge.x, 0.35);
    for (const invalid of [null, [], { interactable: 'true' }, { interactable: null }, { initiallyOpen: 1 },
        { hinge: null }, { hinge: { x: NaN } }, { openAngle: 0 }, { openAngle: Infinity }, { openAngle: Math.PI * 2 },
        { sound: 'unknown' }]) {
        assert.throws(() => normalizeDoor(invalid), /Invalid door/);
    }
});

test('open and close are separate idempotent actions around a fixed, transformed hinge', () => {
    const world = new CollisionWorld();
    const root = model(20, -40);
    root.rotation.y = Math.PI / 3;
    root.scale.setScalar(3);
    const leaf = root.children[0];
    const before = leaf.getWorldPosition(new Vector3());
    const door = new Door(root, { interactable: true, hinge: { x: 0, y: 0, z: 0.1 }, openAngle: -Math.PI / 2 }, world);
    world.add(root, door.pivot);
    assert.ok(leaf.getWorldPosition(new Vector3()).distanceTo(before) < 1e-8, 'adding the hinge must not move the closed leaf');
    const hinge = door.pivot.getWorldPosition(new Vector3());
    assert.equal(door.close(), false);
    assert.equal(door.open(), true);
    assert.equal(door.open(), false, 'a repeated open must not close the door');
    door.update(1);
    assert.ok(Math.abs(door.pivot.rotation.y + Math.PI / 2) < 1e-8);
    assert.ok(door.pivot.getWorldPosition(new Vector3()).distanceTo(hinge) < 1e-8);
    assert.equal(door.moving, false);
    assert.equal(door.close(), true);
    assert.equal(door.close(), false);
    door.update(1);
    assert.ok(leaf.getWorldPosition(new Vector3()).distanceTo(before) < 1e-8);
});

test('opening clears the passage and closing restores its collision geometry', () => {
    const world = new CollisionWorld();
    const root = model();
    const door = new Door(root, { interactable: true }, world);
    world.add(root, door.pivot);
    const collider = player(world, 2, -1);
    collider.move(new Vector3(-4, 0, 0), 0);
    assert.ok(collider.getPosition(new Vector3()).x > 0.7, 'closed door must block passage');
    door.open();
    door.update(1);
    collider.setPosition(new Vector3(2, 4, -1));
    collider.move(new Vector3(-4, 0, 0), 0);
    assert.ok(collider.getPosition(new Vector3()).x < -1.9, 'open door must clear passage');
    door.close();
    door.update(1);
    collider.setPosition(new Vector3(2, 4, -1));
    collider.move(new Vector3(-4, 0, 0), 0);
    assert.ok(collider.getPosition(new Vector3()).x > 0.7, 'closed collision must be restored');
});

test('a closing door stops before the player and can be reopened without moving them', () => {
    const world = new CollisionWorld();
    const root = model();
    const door = new Door(root, { interactable: true, initiallyOpen: true }, world);
    world.add(root, door.pivot);
    const collider = player(world, 0, -1);
    const before = collider.capsule.clone();
    door.close();
    door.update(1, collider.capsule);
    assert.equal(door.blocked, true);
    assert.ok(door.pivot.rotation.y > 0.1);
    assert.ok(!world.entries.get(root).capsuleIntersect(collider.capsule));
    assert.deepEqual(collider.capsule, before);
    door.open();
    door.update(1, collider.capsule);
    assert.equal(door.moving, false);
    assert.equal(door.blocked, false);
    assert.deepEqual(collider.capsule, before);
});

test('opening and closing a detailed town door reuse its collision tree for every animation step', () => {
    const world = new CollisionWorld();
    const source = readFileSync(new URL('../public/assets/FertileSoil/modular_village/Wall_Prop_Door_Simple.obj', import.meta.url), 'utf8');
    const root = new OBJLoader().parse(source);
    root.position.set(64, 0, 64);
    root.scale.setScalar(8);
    root.rotation.y = Math.PI / 3;
    const door = new Door(root, { interactable: true, hinge: { x: 0.35, y: 0, z: 0.35 } }, world);
    world.add(root, door.pivot);
    const entry = world.entries.get(root);
    const tree = entry.tree;
    const cacheSize = world.cache.size;
    world.buildTree = () => assert.fail('animation must not rebuild collision trees');
    const collider = player(world, 1000, 1000);
    for (let cycle = 0; cycle < 2; cycle++) {
        door.open();
        for (let frame = 0; frame < 24; frame++) door.update(1 / 60, collider.capsule);
        assert.equal(door.moving, false);
        door.close();
        for (let frame = 0; frame < 24; frame++) door.update(1 / 60, collider.capsule);
        assert.equal(door.moving, false);
    }
    assert.equal(world.entries.get(root), entry);
    assert.equal(entry.tree, tree);
    assert.equal(world.cache.size, cacheSize, 'animation must not pollute the shared static tree cache');
});

test('unflagged doors keep their saved pose and reject both interaction actions', () => {
    const world = new CollisionWorld();
    const door = new Door(model(), { initiallyOpen: true }, world);
    assert.equal(door.open(), false);
    assert.equal(door.close(), false);
    assert.equal(door.moving, false);
    assert.equal(door.pivot.rotation.y, Math.PI / 2);
});

test('E selects one explicit action, ignores repeats and only works while playing', () => {
    const world = new CollisionWorld();
    const prompt = { hidden: true, textContent: '' };
    const interactions = new DoorInteractions(world, prompt);
    const root = model();
    const door = interactions.add(root, { interactable: true });
    world.add(root, door.pivot);
    const camera = new PerspectiveCamera();
    camera.position.set(5, 2, -1);
    camera.lookAt(0, 2, -1);
    const event = { code: 'KeyE', repeat: false, preventDefault() {} };
    interactions.update(0, camera, true);
    assert.match(prompt.textContent, /Open door/);
    assert.equal(interactions.handleKey(event, camera, false), false);
    assert.equal(interactions.handleKey({ ...event, ctrlKey: true }, camera, true), false);
    assert.equal(interactions.handleKey({ ...event, target: { closest() { return {}; } } }, camera, true), false);
    assert.equal(interactions.handleKey(event, camera, true), true);
    assert.equal(interactions.handleKey({ ...event, repeat: true }, camera, true), false);
    interactions.update(1, camera, false);
    assert.equal(door.pivot.rotation.y, 0, 'pausing must stop the swing');
    assert.equal(prompt.hidden, true);
    interactions.update(1, camera, true);
    camera.lookAt(-1, 2, 0);
    interactions.update(0, camera, true);
    assert.match(prompt.textContent, /Close door/);
    assert.equal(interactions.handleKey(event, camera, true), true);
    interactions.update(1, camera, true);
    assert.ok(Math.abs(door.pivot.rotation.y) < 1e-8);
});

test('successful door interactions emit one spatial sound per action using door metadata', () => {
    const world = new CollisionWorld();
    const sounds = [];
    const interactions = new DoorInteractions(world, { hidden: true, textContent: '' }, 12,
        (profile, action, position) => sounds.push({ profile, action, position }));
    const root = model(8, -5);
    const door = interactions.add(root, { interactable: true, sound: 'gate' });
    world.add(root, door.pivot);

    assert.equal(interactions.openDoor(root), true);
    assert.equal(interactions.openDoor(root), false, 'repeated actions must not replay a sound');
    assert.equal(interactions.closeDoor(root), true);
    assert.equal(interactions.closeDoor(root), false);
    assert.deepEqual(sounds.map(({ profile, action }) => [profile, action]), [['gate', 'open'], ['gate', 'close']]);
    assert.deepEqual(sounds[0].position, new Vector3(8, 0, -5));

    const unflagged = model();
    interactions.add(unflagged, {});
    assert.equal(interactions.openDoor(unflagged), false);
    assert.equal(sounds.length, 2, 'rejected actions must remain silent');
});

test('targeting respects reach, translated colliders and occluders, even with hidden batched source meshes', () => {
    const world = new CollisionWorld();
    const interactions = new DoorInteractions(world, { hidden: true, textContent: '' });
    const root = model(20, -25);
    const door = interactions.add(root, { interactable: true });
    world.add(root, door.pivot);
    const camera = new PerspectiveCamera();
    camera.position.set(35, 2, -26);
    camera.lookAt(20, 2, -26);
    assert.equal(interactions.findTarget(camera), null, 'distant doors must not be reachable');
    camera.position.x = 25;
    assert.equal(interactions.findTarget(camera), door);
    const wall = new Mesh(new BoxGeometry(0.2, 4, 5), new MeshBasicMaterial());
    wall.position.set(22, 2, -26);
    wall.visible = false;
    world.add(wall);
    assert.equal(interactions.findTarget(camera), null, 'hidden static-batch sources must still block interaction');
    world.remove(wall);
    assert.equal(interactions.findTarget(camera), door);
    door.settings.interactable = false;
    assert.equal(interactions.findTarget(camera), null);
});
