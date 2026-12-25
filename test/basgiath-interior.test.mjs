import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, PerspectiveCamera, Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { Door } from '../public/doors.js';
import { SceneTransitions, placePlayer } from '../public/scene-transitions.js';
import { buildScene } from '../scripts/basgiath-interior.mjs';
import { validateBasgiathScene } from '../scripts/basgiath-shared.mjs';

const scene = buildScene();
const playerHeight = 10;
const playerRadius = playerHeight / 6;
const templates = new Map();

function collisionWorld(layout = scene) {
    const world = new CollisionWorld();
    for (const item of layout.objects) {
        if (item.collision === false || item.animation || item.motion?.type === 'spin') continue;
        if (!templates.has(item.mesh)) {
            const text = readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8');
            templates.set(item.mesh, new OBJLoader().parse(text));
        }
        const object = templates.get(item.mesh).clone(true);
        object.name = item.name;
        object.position.set(item.position.x, item.position.y, item.position.z);
        object.scale.set(item.scale.x, item.scale.y, item.scale.z);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        const door = item.door && new Door(object, item.door, world);
        world.add(object, door ? door.pivot : null);
    }
    return world;
}

function walk(collider, target) {
    const position = new Vector3();
    for (let i = 0; i < 2600; i++) {
        collider.getPosition(position);
        const step = new Vector3(target.x - position.x, 0, target.z - position.z);
        if (step.length() < 0.02) return;
        collider.move(step.clampLength(0, 0.4), -0.15);
    }
    assert.fail('Blocked at ' + JSON.stringify(collider.getPosition(position)) +
        ' walking to ' + JSON.stringify(target));
}

function spawn(world, arrivalName = 'start', layout = scene) {
    const player = new PlayerCollider(world, playerHeight);
    const feet = placePlayer(layout.arrivals[arrivalName], player, new PerspectiveCamera());
    assert.equal(world.intersect(player.capsule), null);
    return { player, feet };
}

test('interior builder returns deterministic enclosed rooms and the registered travel contract', () => {
    const fresh = buildScene();
    validateBasgiathScene('interior', fresh);
    assert.deepEqual(fresh, scene);
    assert.ok(scene.objects.length > 700);
    assert.deepEqual(scene.gates.map(gate => gate.id), ['to-exterior', 'to-scribe']);
    assert.deepEqual(scene.gates.map(gate => gate.destination), [
        { scene: 'entities/basgiath_exterior.json', arrival: 'fromInterior' },
        { scene: 'entities/basgiath_scribe.json', arrival: 'fromInterior' }
    ]);
    assert.deepEqual(Object.keys(scene.arrivals), ['start', 'fromExterior', 'fromScribe']);

    const names = scene.objects.map(item => item.name);
    for (const landmark of [
        'Dragon Rotunda polygon wall', 'Dragon Rotunda vaulted roof',
        'Six-pillar gathering threshold', 'First-year communal dormitory wall',
        'First-year commons wall', 'Sparring chamber wall', 'Academic study hall wall',
        'Library and archive commons wall', 'Battle Brief classroom wall',
        'Descending Scribe archive floor', 'Gathering hall exterior gate lintel'
    ]) assert.ok(names.some(name => name.startsWith(landmark)), `missing ${landmark}`);

    const positions = scene.objects.map(item => item.position);
    const bounds = new Box3().setFromPoints(positions.map(point => new Vector3(point.x, point.y, point.z)));
    assert.ok(bounds.min.x < -90 && bounds.max.x > 150);
    assert.ok(bounds.min.z < -110 && bounds.max.z > 100);
    assert.ok(scene.objects.some(item => item.name.startsWith('Dragon Rotunda vaulted roof')));
    assert.ok(scene.objects.some(item => item.name.startsWith('Battle Brief classroom roof')));
    assert.equal(scene.lighting.mode, 'fixed');
    assert.equal(scene.skybox.parameters.exposure, 0.5);
    assert.equal(scene.objects.some(item => item.mesh.endsWith('/Stone_Arch.obj')), false);
    assert.ok(scene.objects.some(item => item.name.startsWith('Sparring practice mat') &&
        item.footstepSurface === 'wood' && item.collision === true));
});

test('room doors fit their openings, swing clear for travel, and close against passage', () => {
    const doors = scene.objects.filter(item => item.door);
    assert.equal(doors.length, 4);
    for (const item of doors) {
        assert.equal(item.door.interactable, true);
        assert.equal(item.door.initiallyOpen, true);
        assert.equal(item.scale.x, item.scale.y);
        assert.equal(item.scale.y, item.scale.z);
        const world = collisionWorld({ ...scene, objects: scene.objects.filter(object => !object.door) });
        const object = templates.get(item.mesh)?.clone(true) ??
            new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8'));
        object.name = item.name;
        object.position.set(item.position.x, item.position.y, item.position.z);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.scale.set(item.scale.x, item.scale.y, item.scale.z);
        const door = new Door(object, item.door, world);
        world.add(object, door.pivot);
        const centerX = item.position.x + 0.01875 * item.scale.z;
        const planeZ = item.position.z - 0.35 * item.scale.x;
        const player = new PlayerCollider(world, playerHeight);
        placePlayer({ position: { x: centerX, y: item.position.y, z: planeZ - 7 }, yaw: 0 },
            player, new PerspectiveCamera());
        walk(player, { x: centerX, z: planeZ + 7 });
        assert.equal(door.close(), true);
        door.update(1);
        assert.equal(door.moving, false, `${item.name} did not close`);
        for (let step = 0; step < 80; step++) player.move(new Vector3(0, 0, -0.25), -0.15);
        assert.ok(player.getPosition(new Vector3()).z > planeZ + 1,
            `${item.name} should block the closed doorway`);
        assert.equal(door.open(), true);
        door.update(1);
        walk(player, { x: centerX, z: planeZ - 7 });
    }
});

test('interior textiles and masonry have original textures and display props retain native proportions', () => {
    for (const [material, texture] of [['runner', 'runner.svg'], ['keep-stone', 'stone-grain.svg']]) {
        const url = new URL(`../public/assets/basgiath-interior/${material}.mtl`, import.meta.url);
        assert.match(readFileSync(url, 'utf8'), new RegExp(`^map_Kd ${texture.replace('.', '\\.')}$`, 'm'));
        assert.match(readFileSync(new URL(texture, url), 'utf8'), /<svg /);
    }
    for (const item of scene.objects.filter(item => /standard|training dummy/i.test(item.name))) {
        assert.equal(item.scale.x, item.scale.y, item.name);
        assert.equal(item.scale.y, item.scale.z, item.name);
    }
});

test('the inlay and briefing map sit above their supports without blocking movement', () => {
    const layout = scene;
    const world = collisionWorld(layout);
    for (const [name, supportName] of [
        ['Dragon Rotunda heraldic floor inlay', 'Dragon Rotunda stone'],
        ['Battle Brief tactical map', 'Battle Brief map table']
    ]) {
        const overlay = layout.objects.find(item => item.name.startsWith(name));
        assert.ok(overlay, name);
        assert.equal(overlay.collision, false);
        const { x, y, z } = overlay.position;
        const hit = world.raycast(new Ray(new Vector3(x, y + 0.15, z), new Vector3(0, -1, 0)), 0.25);
        assert.ok(hit?.object.name.startsWith(supportName), `${name} needs ${supportName} beneath it`);
        assert.ok(y > hit.position.y && y - hit.position.y < 0.1, `${name} should not float or clip`);
        const url = new URL('../public/' + overlay.material, import.meta.url);
        const texture = readFileSync(url, 'utf8').match(/^map_Kd (.+)$/m)?.[1];
        assert.ok(texture, `${name} needs its illustrated texture`);
        assert.match(readFileSync(new URL(texture, url), 'utf8'), /<svg /);
    }
});

test('real player walks from the rotunda into the dorms, commons, sparring chamber and academic branches', () => {
    const world = collisionWorld();
    for (const [name, x, y, z, roofY] of [
        ['gathering hall', 0, 15, -80, 42],
        ['Dragon Rotunda', 0, 15, 0, 50],
        ['library', 82, 15, 28, 24],
        ['archive passage edge', 141, 10, 18.5, 18.075]
    ]) {
        const roof = world.raycast(new Ray(new Vector3(x, y, z), new Vector3(0, 1, 0)), 40);
        assert.ok(roof, `${name} has an open roof`);
        assert.ok(Math.abs(roof.position.y - roofY) < 0.02,
            `${name} roof is at ${roof.position.y}, not ${roofY}`);
    }
    for (const [name, origin, direction] of [
        ['hall-to-passage side', [14, 12, -44], [0, 0, -1]],
        ['rotunda north jamb', [14, 12, -30], [0, 0, -1]],
        ['rotunda west jamb', [-30, 12, 14], [-1, 0, 0]],
        ['rotunda east jamb', [30, 12, 14], [1, 0, 0]],
        ['rotunda south jamb', [14, 12, 30], [0, 0, 1]]
    ]) {
        assert.ok(world.raycast(new Ray(new Vector3(...origin), new Vector3(...direction)), 24),
            `${name} leaves an open side gap`);
    }
    assert.equal(world.raycast(new Ray(new Vector3(0, 12, 10), new Vector3(0, 0, -1)), 140), null,
        'the remaining central white view should be the exterior gate, not a room-side opening');
    const rotundaCamera = new Vector3(15, 12, 10);
    for (const [name, target] of [
        ['north', new Vector3(0, 29, -37)],
        ['west', new Vector3(-37, 29, 0)],
        ['east', new Vector3(37, 29, 0)],
        ['south', new Vector3(0, 29, 37)]
    ]) {
        const direction = target.clone().sub(rotundaCamera);
        const distance = direction.length();
        const header = world.raycast(new Ray(rotundaCamera, direction.normalize()), distance + 1);
        assert.ok(header, `${name} rotunda opening has an uncovered upper gap`);
        assert.ok(header.object.name.startsWith(`Rotunda ${name} portal upper header`),
            `${name} upper-opening ray hit ${header.object.name}, not its header`);
        assert.ok(header.position.y >= 24 && header.position.y < 33,
            `${name} upper-opening ray hit at unexpected height ${header.position.y}`);
    }
    const hallHeader = world.raycast(
        new Ray(new Vector3(0, 26, -56), new Vector3(0, 0, 1)), 8);
    assert.ok(hallHeader?.object.name.startsWith('Gathering hall passage upper header') &&
        Math.abs(hallHeader.position.z + 52) < 1,
        'the upper gap above the hall-to-passage doorway is open');

    const routes = [
        { name: 'dormitory and commons', surfaceY: 1, points: [[0, 0], [-79, 0], [-79, -39]] },
        { name: 'sparring chamber', surfaceY: 2.26, points: [[0, 0], [0, 86]] },
        { name: 'academic study hall', surfaceY: 2.06,
            points: [[0, 0], [60, 0], [62, 0], [62, -14], [82, -14], [82, -30]] },
        { name: 'library', surfaceY: 2.06,
            points: [[0, 0], [60, 0], [62, 0], [62, 10], [82, 10], [82, 28]] },
        { name: 'Battle Brief classroom', surfaceY: 2.06,
            points: [[0, 0], [60, 0], [62, 0], [62, 10], [82, 10], [82, 28], [82, 84]] }
    ];

    const layout = scene;
    const expandedWorld = collisionWorld(layout);
    for (const route of routes) {
        const { player } = spawn(expandedWorld, 'start', layout);
        for (const [x, z] of route.points) walk(player, { x, z });
        const feet = player.getPosition(new Vector3()).add(new Vector3(0, -playerHeight, 0));
        assert.equal(expandedWorld.intersect(player.capsule), null, `${route.name} ends obstructed`);
        assert.ok(Math.abs(feet.y - route.surfaceY) < 0.2,
            `${route.name} lost its floor at ${feet.y}`);
    }
});

test('proposed browser camera positions are grounded and clear of collidable props', () => {
    const world = collisionWorld();
    for (const [x, z] of [[0, -94], [15, 10], [82, 12]]) {
        const player = new PlayerCollider(world, playerHeight);
        placePlayer({ position: { x, y: 2.0625, z }, yaw: 0 }, player, new PerspectiveCamera());
        assert.equal(world.intersect(player.capsule), null, `camera at ${x},${z} is obstructed`);
    }
});

test('players cannot walk out along the exposed edges of the passage doorways', () => {
    const world = collisionWorld();
    for (const [name, x, z, dx, dz, boundary] of [
        ['dormitory south jamb', -73, 11, 1, 0, -54],
        ['dormitory north jamb', -73, -11, 1, 0, -54],
        ['study beyond the vestibule', 68.5, -16, 0, 1, -12],
        ['library beyond the vestibule', 69, 11, 0, -1, 8],
        ['far end of the sparring passage', 7, 55, 1, 0, 10]
    ]) {
        const player = new PlayerCollider(world, playerHeight);
        assert.doesNotThrow(() => placePlayer({ position: { x, y: stoneFloorHeight(world, x, z), z }, yaw: 0 },
            player, new PerspectiveCamera()), name);
        for (let step = 0; step < 80; step++) player.move(new Vector3(dx * 0.4, 0, dz * 0.4), -0.15);
        const position = player.getPosition(new Vector3());
        assert.ok((dx ? position.x : position.z) * (dx || dz) < boundary * (dx || dz), name);
        assert.equal(player.grounded, true, name);
    }
});

function stoneFloorHeight(world, x, z) {
    return world.raycast(new Ray(new Vector3(x, 5, z), new Vector3(0, -1, 0)), 8).position.y;
}

test('library return follows its door turns back through the rotunda and gathering hall', () => {
    const world = collisionWorld();
    const { player } = spawn(world);
    for (const [x, z] of [
        [0, 0], [60, 0], [62, 0], [62, 10], [82, 10], [82, 28],
        [82, 10], [62, 10], [62, 0], [0, 0], [0, -100]
    ]) {
        walk(player, { x, z });
    }
    const feet = player.getPosition(new Vector3()).add(new Vector3(0, -playerHeight, 0));
    assert.ok(Math.abs(feet.x) < 0.02 && Math.abs(feet.z + 100) < 0.02);
    assert.ok(Math.abs(feet.y - 2.0625) < 0.2);
    assert.equal(world.intersect(player.capsule), null);
});

test('both gates are approached from supported interior ground and archive descent reaches its gate', () => {
    const world = collisionWorld(scene);
    const exteriorLintel = world.raycast(
        new Ray(new Vector3(-2, 22, -110), new Vector3(0, 0, -1)), 5);
    assert.ok(exteriorLintel, 'the exterior gate opening is capped above its lintel');
    assert.ok(exteriorLintel.position.z < -111);
    const player = new PlayerCollider(world, playerHeight);
    const feet = placePlayer(scene.arrivals.start, player, new PerspectiveCamera());
    assert.ok(Math.abs(feet.y - 2.0625) < 0.02);
    const exit = scene.gates.find(gate => gate.id === 'to-exterior');
    const exitTransitions = new SceneTransitions([exit], feet, playerRadius);
    walk(player, { x: 0, z: -116 });
    const outsideCrossing = player.getPosition(new Vector3()).add(new Vector3(0, -playerHeight, 0));
    assert.deepEqual(exitTransitions.update(outsideCrossing), exit.destination);

    const archivePlayer = new PlayerCollider(world, playerHeight);
    const archiveSpawn = placePlayer(scene.arrivals.fromScribe, archivePlayer, new PerspectiveCamera());
    assert.ok(archiveSpawn.y < -4 && archiveSpawn.y > -5.2);
    const archiveGate = scene.gates.find(gate => gate.id === 'to-scribe');
    const archiveTransitions = new SceneTransitions([archiveGate], archiveSpawn, playerRadius);
    walk(archivePlayer, { x: 163, z: 28 });
    const archiveCrossing = archivePlayer.getPosition(new Vector3()).add(new Vector3(0, -playerHeight, 0));
    assert.ok(archiveCrossing.y > archiveGate.minY && archiveCrossing.y < archiveGate.maxY);
    assert.deepEqual(archiveTransitions.update(archiveCrossing), archiveGate.destination);
    for (let step = 0; step < 50; step++) archivePlayer.move(new Vector3(0.4, 0, 0), -0.15);
    assert.ok(archivePlayer.getPosition(new Vector3()).x < 166, 'the end wall prevents overshooting the gate into the void');
    assert.equal(archivePlayer.grounded, true);
});
