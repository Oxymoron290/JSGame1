import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Ray, Raycaster, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { Door } from '../public/doors.js';
import { SceneTransitions, placePlayer } from '../public/scene-transitions.js';
import { validateBasgiathScene } from '../scripts/basgiath-shared.mjs';
import { expandBasgiathFootprint } from '../scripts/basgiath-footprint.mjs';
import { buildScene } from '../scripts/basgiath-scribe.mjs';

const scene = buildScene();
const expandedAssets = new Map();
const expanded = expandBasgiathFootprint(scene, expandedAssets);
const readAsset = path => expandedAssets.get(path) ?? readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');

function makeWorld(items, doors = new Map()) {
    const world = new CollisionWorld(), templates = new Map();
    for (const item of items) {
        if (item.collision === false) continue;
        if (!templates.has(item.mesh)) {
            templates.set(item.mesh, new OBJLoader().parse(readAsset(item.mesh)));
        }
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.scale.copy(item.scale);
        const door = item.door && new Door(object, item.door, world);
        world.add(object, door?.settings.interactable ? door.pivot : null);
        if (door) doors.set(item.name, door);
    }
    return world;
}

function makeVisuals(items) {
    const templates = new Map(), objects = [];
    for (const item of items) {
        if (!templates.has(item.mesh)) {
            templates.set(item.mesh, new OBJLoader().parse(readAsset(item.mesh)));
        }
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.scale.copy(item.scale);
        if (item.door) new Door(object, item.door, null);
        object.userData.sceneItem = item.name;
        object.updateMatrixWorld(true);
        objects.push(object);
    }
    return objects;
}

function firstVisibleItem(eye, target, objects) {
    const origin = new Vector3(eye.x, eye.y, eye.z);
    const direction = new Vector3(target.x, target.y, target.z).sub(origin);
    const far = direction.length();
    const ray = new Raycaster(origin, direction.normalize(), 0, far);
    const hit = ray.intersectObjects(objects, true)[0];
    let object = hit?.object;
    while (object && !object.userData.sceneItem) object = object.parent;
    return object?.userData.sceneItem;
}

function walkTo(player, target, transitions) {
    const position = new Vector3(), eyeToFeet = new Vector3(0, -player.height, 0);
    for (let i = 0; i < 4000; i++) {
        player.getPosition(position);
        const step = new Vector3(target.x - position.x, 0, target.z - position.z);
        if (step.length() < 0.025) return null;
        player.move(step.clampLength(0, 0.4), -0.15);
        if (transitions) {
            const destination = transitions.update(player.getPosition(position).add(eyeToFeet));
            if (destination) return destination;
        }
    }
    assert.fail(`Blocked at ${JSON.stringify(player.getPosition(position))} walking to ${JSON.stringify(target)}`);
}

test('builder satisfies the Scribe travel contract and uses existing native scene assets', () => {
    assert.equal(validateBasgiathScene('scribe', scene), scene);
    assert.deepEqual(buildScene(), scene);
    assert.deepEqual(Object.keys(scene.arrivals).sort(), ['fromInterior', 'start']);
    assert.deepEqual(scene.gates[0].destination,
        { scene: 'entities/basgiath_interior.json', arrival: 'fromScribe' });
    assert.ok(scene.objects.length > 300);
    for (const item of scene.objects) {
        assert.doesNotThrow(() => readAsset(item.mesh), item.name);
        assert.doesNotThrow(() => readAsset(item.material), item.name);
    }
    assert.ok(scene.objects.some(item => item.name === 'Royal Vault barred door'));
    assert.ok(scene.objects.some(item => item.name.startsWith('Archive stack')));
    assert.ok(scene.objects.some(item => item.name === 'Storage sorting table'));
    assert.ok(scene.objects.some(item => item.name === 'Copyist folio table'));

    const aisleVolume = scene.objects.find(item => item.name === 'Archive spine -15,-4,-1,1,3');
    assert.ok(aisleVolume);
    assert.equal(aisleVolume.rotation.y, 0);
    assert.equal(aisleVolume.collision, false);
    const spines = scene.objects.filter(item => /^(Archive|Workroom) spine/.test(item.name));
    assert.equal(new Set(spines.map(item => item.material)).size, 3);
    assert.ok(scene.objects.some(item => item.name === 'Copyist folio table laid folio 2'));
});

test('expanded furnishings keep their proportions and books stay with their shelves', () => {
    const find = (layout, name) => layout.objects.find(item => item.name === name);
    for (const name of ['Archive stack -15,-4', 'Archive spine -15,-4,-1,1,3',
        'Reading table -10,-31', "Reader's chair -10,-31,-1", 'Storage sorting table laid folio 1']) {
        assert.deepEqual(find(expanded, name).scale, find(scene, name).scale, name);
    }
    const relative = layout => {
        const rack = find(layout, 'Archive stack -15,-4');
        const book = find(layout, 'Archive spine -15,-4,-1,1,3');
        return { x: book.position.x - rack.position.x, z: book.position.z - rack.position.z };
    };
    assert.deepEqual(relative(expanded), relative(scene));
    const wall = find(scene, 'West arcade 0');
    assert.match(readAsset(wall.material), /map_Kd -s 6 4 1 masonry\.svg/);
    assert.match(readAsset('assets/basgiath-scribe/masonry.svg'), /<svg /);
});

test('expanded archive doors swing on fixed hinges and update their collision', () => {
    for (const name of ['Workroom barred door', 'Royal Vault barred door']) {
        const item = expanded.objects.find(object => object.name === name);
        assert.equal(item.scale.x, item.scale.z, name);
        assert.equal(item.door.sound, 'gate');
        const world = new CollisionWorld();
        const root = new OBJLoader().parse(readAsset(item.mesh));
        root.position.copy(item.position);
        root.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        root.scale.copy(item.scale);
        const door = new Door(root, item.door, world);
        world.add(root, door.pivot);
        if (door.targetOpen) { door.close(); door.update(1); }
        const hinge = door.pivot.getWorldPosition(new Vector3());
        const centerZ = item.position.z - item.scale.z * 0.5;
        const rays = Array.from({ length: 60 }, (_, i) =>
            new Ray(new Vector3(item.position.x - item.scale.x * 0.3 + i * item.scale.x * 0.01,
                item.position.y + item.scale.y * 0.5, centerZ - 30), new Vector3(0, 0, 1)));
        const closed = rays.map(ray => !!world.raycast(ray, 60));
        assert.ok(closed.some(Boolean), name + ' blocks rays when closed');
        assert.equal(door.open(), true);
        door.update(1);
        assert.ok(door.pivot.getWorldPosition(new Vector3()).distanceTo(hinge) < 1e-8);
        assert.ok(rays.some((ray, i) => closed[i] && !world.raycast(ray, 60)), name + ' clears a passage');
        assert.equal(door.close(), true);
        door.update(1);
        const restored = rays.map(ray => !!world.raycast(ray, 60));
        assert.ok(restored.filter((value, i) => value !== closed[i]).length < 3, name + ' restores collision');
    }
});

test('the opened vault gate leads into a walkable alcove', () => {
    const doors = new Map(), world = makeWorld(expanded.objects, doors);
    const player = new PlayerCollider(world, 10);
    placePlayer({ position: { x: 0, y: -24, z: 292 }, yaw: 0 }, player, new PerspectiveCamera());
    for (let i = 0; i < 80; i++) player.move(new Vector3(0, 0, 0.4), -0.15);
    assert.ok(player.getPosition(new Vector3()).z < 304, 'closed grille blocks the alcove');
    const door = doors.get('Royal Vault barred door');
    door.open();
    door.update(1, player.capsule);
    assert.equal(door.moving, false);
    assert.equal(walkTo(player, { x: 0, z: 315 }), null);
});

test('archive floors and stair treads use repeating flagstones distinct from masonry', () => {
    for (const [name, repeat] of [
        [/^Archive floor /, '3 3'],
        [/^Cataloguing floor /, '3 3'],
        [/^Stair head landing$/, '3 3'],
        [/^Grand stair \d+$/, '8 1']
    ]) {
        const surfaces = scene.objects.filter(item => name.test(item.name));
        assert.ok(surfaces.length > 0, String(name));
        for (const surface of surfaces) {
            assert.equal(surface.footstepSurface, 'stone');
            assert.match(readAsset(surface.material), new RegExp(`^map_Kd -s ${repeat} 1 flagstones\\.svg$`, 'm'));
        }
    }
    assert.match(readAsset('assets/basgiath-scribe/flagstones.svg'), /<svg /);
    assert.match(readAsset(scene.objects.find(item => item.name.startsWith('West arcade')).material), /masonry\.svg/);
});

test('archive landmarks and books stay visible from walkable viewpoints', () => {
    const world = makeWorld(scene.objects), visuals = makeVisuals(scene.objects);
    const views = [
        {
            feet: { x: 0, y: -4.2, z: -100 },
            eye: { x: 0, y: 5.8, z: -100 },
            target: { x: 0, y: -17, z: -68 },
            hit: /^Grand stair runner /
        },
        {
            feet: { x: 0, y: -24, z: -42 },
            eye: { x: 0, y: -14, z: -42 },
            target: { x: 0, y: -21, z: 0 },
            hit: /^Index lectern pedestal$/
        },
        {
            feet: { x: -20, y: -24, z: -4 },
            eye: { x: -20, y: -14, z: -4 },
            target: { x: -16.9, y: -19.3, z: -4 },
            hit: /^Archive spine -15,-4,-1,1,3$/
        },
        {
            feet: { x: 46.25, y: -24, z: 1.5 },
            eye: { x: 46.25, y: -14, z: 1.5 },
            target: { x: 50.5, y: -19.4, z: 8 },
            hit: /^Workroom spine 52,8,-1,1,/
        },
        {
            feet: { x: 0, y: -24, z: 56 },
            eye: { x: 0, y: -14, z: 56 },
            target: { x: 1.5, y: -14, z: 80 },
            hit: /^Royal Vault barred door$/
        }
    ];
    for (const view of views) {
        const player = new PlayerCollider(world, 10);
        const feet = placePlayer({ position: view.feet, yaw: 0 }, player, new PerspectiveCamera());
        assert.ok(feet.distanceTo(new Vector3(view.feet.x, view.feet.y, view.feet.z)) < 0.1);
        assert.equal(world.intersect(player.capsule), null);
        assert.match(firstVisibleItem(view.eye, view.target, visuals) || '', view.hit);
    }
});

test('player walks from the archive entrance through reading aisles and workrooms, then back up to the return gate', () => {
    const scene = expanded;
    const world = makeWorld(scene.objects);
    const player = new PlayerCollider(world, 10);
    const camera = new PerspectiveCamera();
    for (const arrival of Object.values(scene.arrivals)) {
        const spawn = new PlayerCollider(world, 10);
        const spawnCamera = new PerspectiveCamera();
        const supportedFeet = placePlayer(arrival, spawn, spawnCamera);
        assert.ok(Math.abs(supportedFeet.y - arrival.position.y) < 0.1);
        assert.equal(world.intersect(spawn.capsule), null);
    }
    const feet = placePlayer(scene.arrivals.fromInterior, player, camera);
    assert.ok(Math.abs(feet.y - scene.arrivals.fromInterior.position.y) < 0.1);
    assert.equal(world.intersect(player.capsule), null);

    const transitions = new SceneTransitions(scene.gates, feet, player.radius);
    for (const point of [
        { x: 0, z: -12 },
        { x: -20, z: -9.5 },
        { x: -20, z: 18 },
        { x: -20, z: 33 },
        { x: 0, z: 33 },
        { x: 0, z: 69 },
        { x: 0, z: 33 },
        { x: -20, z: 33 },
        { x: -20, z: 18 },
        { x: -20, z: -9.5 },
        { x: 20, z: -9.5 },
        { x: 20, z: 1.5 },
        { x: 46.25, z: 1.5 },
        { x: 46.25, z: 10 },
        { x: 46.25, z: -10 },
        { x: 46.25, z: 10 },
        { x: 46.25, z: 1.5 },
        { x: 20, z: 1.5 },
        { x: 20, z: -9.5 },
        { x: 23, z: -36 },
        { x: 0, z: -43 }
    ]) {
        assert.equal(walkTo(player, { x: point.x * 4, z: point.z * 4 }), null,
            `could not reach expanded waypoint ${JSON.stringify(point)}`);
    }

    const destination = walkTo(player, { x: 0, z: -440 }, transitions);
    assert.deepEqual(destination,
        { scene: 'entities/basgiath_interior.json', arrival: 'fromScribe' });
    const gate = scene.gates[0];
    const finalFeet = player.getPosition(new Vector3()).add(new Vector3(0, -10, 0));
    assert.ok(finalFeet.z < gate.center.z);
});
