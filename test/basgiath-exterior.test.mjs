import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PerspectiveCamera, Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { Door } from '../public/doors.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { SceneTransitions, placePlayer } from '../public/scene-transitions.js';
import { buildScene } from '../scripts/basgiath-exterior.mjs';
import { validateBasgiathScene } from '../scripts/basgiath-shared.mjs';

const scene = buildScene();
const published = JSON.parse(readFileSync(new URL('../public/entities/basgiath_exterior.json', import.meta.url), 'utf8'));
const templates = new Map();
const parapetWalkRoute = {
    start: { x: 0, y: 0.2, z: -42 },
    targets: [
        { x: 0, y: 3.2, z: 180 },
        { x: 0, y: 3.2, z: 190 },
        { x: 80, y: 3.2, z: 190 },
        { x: 80, y: 3.2, z: 180 },
        { x: 100, y: 3.2, z: 180 }
    ]
};

function collisionWorld(layout = scene) {
    const world = new CollisionWorld();
    for (const item of layout.objects) {
        if (item.collision === false) continue;
        let template = templates.get(item.mesh);
        if (!template) {
            template = new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8'));
            templates.set(item.mesh, template);
        }
        const object = template.clone(true);
        object.position.copy(item.position);
        object.name = item.name;
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.scale.copy(item.scale);
        world.add(object);
    }
    return world;
}

const world = collisionWorld();
const publishedWorld = collisionWorld(published);

function spawn(arrival, layout = scene, collision = world) {
    const player = new PlayerCollider(collision, 10);
    const camera = new PerspectiveCamera();
    const feet = placePlayer(layout.arrivals[arrival], player, camera);
    assert.equal(collision.intersect(player.capsule), null, `${arrival} should start clear of colliders`);
    return { player, feet };
}

function walkTo(player, target, onStep = () => {}) {
    const position = new Vector3();
    for (let i = 0; i < 4000; i++) {
        player.getPosition(position);
        position.y -= 10;
        const step = new Vector3(target.x - position.x, 0, target.z - position.z);
        if (step.length() < 0.025) return position.clone();
        player.move(step.clampLength(0, 0.35), -0.12);
        player.getPosition(position);
        position.y -= 10;
        onStep(position.clone());
    }
    assert.fail(`Blocked at ${JSON.stringify(player.getPosition(new Vector3()))} walking to ${JSON.stringify(target)}`);
}

function destinationAfterRoute(arrival, points, onTarget = () => {}, layout = scene, collision = world) {
    const { player, feet } = spawn(arrival, layout, collision);
    const transitions = new SceneTransitions(layout.gates, feet, player.radius);
    let destination = null;
    for (const point of points) {
        const reached = walkTo(player, point, position => {
            destination ||= transitions.update(position);
        });
        onTarget(reached);
    }
    return destination;
}

test('exterior builder keeps every arrival supported and every native mesh resolvable', () => {
    assert.equal(validateBasgiathScene('exterior', scene), scene);
    for (const mesh of new Set(scene.objects.map(item => item.mesh))) {
        assert.ok(existsSync(new URL('../public/' + mesh, import.meta.url)), `missing native mesh ${mesh}`);
    }
    for (const arrival of ['start', 'fromInterior', 'fromThreshing', 'fromGauntlet']) {
        const { player, feet } = spawn(arrival);
        assert.ok(Number.isFinite(feet.y));
        assert.equal(player.grounded, true);
    }
});

test('authored doors swing clear and restore their collision at both doorway orientations', () => {
    const doors = scene.objects.filter(item => item.door);
    assert.equal(doors.length, 3);
    for (const item of doors) {
        const root = templates.get(item.mesh).clone(true);
        root.position.copy(item.position);
        root.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        root.scale.copy(item.scale);
        const collision = new CollisionWorld();
        const door = new Door(root, item.door, collision);
        collision.add(root, door.pivot);
        const scribe = item.name.startsWith('Scribe');
        const center = scribe ? new Vector3(45, 6, -130) :
            new Vector3(item.name.includes('west') ? -55 : 55, 9, 165);
        const direction = scribe ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
        const ray = () => new Ray(center.clone().addScaledVector(direction, -10), direction);
        assert.equal(world.raycast(ray(), 20)?.object.name, item.name,
            `${item.name} should be targetable in the complete scene`);
        assert.ok(collision.raycast(ray(), 20), `${item.name} should block its closed passage`);
        assert.equal(door.open(), true);
        door.update(1);
        assert.equal(collision.raycast(ray(), 20), null, `${item.name} should swing clear`);
        assert.equal(door.close(), true);
        door.update(1);
        assert.ok(collision.raycast(ray(), 20), `${item.name} should block again`);
    }
});

test('current builder keeps the travel gates and assembly hall accessible without opening doors', () => {
    for (const [points, destination] of [
        [[{ x: 0, z: 180 }, { x: 0, z: 190 }, { x: 80, z: 190 }, { x: 80, z: 180 }, { x: 100, z: 180 }], 'entities/basgiath_threshing.json'],
        [[{ x: 0, z: 180 }, { x: 0, z: 190 }, { x: -80, z: 190 }, { x: -80, z: 180 }, { x: -100, z: 180 }], 'entities/basgiath_gauntlet.json'],
        [[{ x: 0, z: -46 }, { x: -60, z: -46 }, { x: -60, z: -100 }, { x: -100, z: -100 }], 'entities/basgiath_interior.json'],
        [[{ x: 0, z: -230 }], 'entities/countryside_forest.json']
    ]) {
        assert.equal(destinationAfterRoute('start', points)?.scene, destination);
    }
    const { player } = spawn('start');
    walkTo(player, { x: 0, z: 180 });
    assert.ok(Math.abs(walkTo(player, { x: 0, z: 210 }).y - 3.2) < 0.02);
    const garden = spawn('start').player;
    for (const point of [{ x: 0, z: -130 }, { x: 40, z: -130 }, { x: 40, z: -105 },
        { x: 40, z: -130 }, { x: -38, z: -130 }, { x: -38, z: -105 }]) {
        assert.ok(Math.abs(walkTo(garden, point).y - 0.2) < 0.02);
    }
});

test('player crosses the exposed parapet into the Riders yard and can reach its outbound courts', () => {
    const targets = parapetWalkRoute.targets;
    const reached = [];
    const start = spawn('start', published, publishedWorld).feet;
    assert.ok(start.distanceTo(new Vector3().copy(parapetWalkRoute.start)) < 0.01);
    assert.deepEqual(destinationAfterRoute('start', targets, point => reached.push(point), published, publishedWorld),
        { scene: 'entities/basgiath_threshing.json', arrival: 'fromExterior' });
    for (let i = 0; i < reached.length; i++) {
        assert.ok(reached[i].distanceTo(new Vector3(
            targets[i].x, targets[i].y, targets[i].z)) < 0.01,
        JSON.stringify(reached[i]));
    }
    assert.deepEqual(destinationAfterRoute('start', [
        { x: 0, z: 180 },
        { x: 0, z: 190 },
        { x: -80, z: 190 },
        { x: -80, z: 180 },
        { x: -100, z: 180 }
    ], undefined, published, publishedWorld), { scene: 'entities/basgiath_gauntlet.json', arrival: 'fromExterior' });
});

test('the Riders assembly hall faces the court and its front entry is passable', () => {
    const { player } = spawn('start', published, publishedWorld);
    walkTo(player, { x: 0, z: 180 });
    const inside = walkTo(player, { x: 0, z: 210 });
    assert.ok(Math.abs(inside.y - 3.2) < 0.02, JSON.stringify(inside));

    const towardHall = (x, y) => publishedWorld.raycast(
        new Ray(new Vector3(x, y, 190), new Vector3(0, 0, 1)), 10);
    assert.equal(towardHall(0, 13.2), null, 'door center has player-height clearance');
    assert.match(towardHall(5.3, 13.2)?.object.name, /assembly hall facade doorway/i);
    assert.match(towardHall(12, 13.2)?.object.name, /assembly hall facade/i);
});

test('the college return gate and north forest approach are walkable from the parapet arrival', () => {
    assert.deepEqual(destinationAfterRoute('start', [
        { x: 0, z: -46 },
        { x: -60, z: -46 },
        { x: -60, z: -100 },
        { x: -100, z: -100 }
    ], undefined, published, publishedWorld), { scene: 'entities/basgiath_interior.json', arrival: 'fromExterior' });
    assert.deepEqual(destinationAfterRoute('start', [
        { x: 0, z: -230 }
    ], undefined, published, publishedWorld), { scene: 'entities/countryside_forest.json', arrival: 'start' });
});

test('courtyard gardens leave a level route across the roundel between the seating areas', () => {
    const { player } = spawn('start', published, publishedWorld);
    for (const point of [
        { x: 0, z: -130 }, { x: 40, z: -130 }, { x: 40, z: -105 },
        { x: 40, z: -130 }, { x: -38, z: -130 }, { x: -38, z: -105 }
    ]) {
        assert.ok(Math.abs(walkTo(player, point).y - 0.2) < 0.02);
    }
    const groundAt = (x, z) => publishedWorld.raycast(
        new Ray(new Vector3(x, 12, z), new Vector3(0, -1, 0)), 20);
    const curb = groundAt(34, -105);
    assert.equal(curb.object.name, 'Courtyard planter curb');
    assert.ok(Math.abs(curb.position.y - 1.25) < 0.01, 'planter has a raised stone base');
    assert.ok(Math.abs(groundAt(0, -130).position.y - 0.2) < 0.01, 'roundel does not add a collision lip');
});

test('the separate covered Healer bridge is continuous and has full-height clearance', () => {
    const player = new PlayerCollider(world, 10), camera = new PerspectiveCamera();
    const feet = placePlayer({ position: { x: -55, y: 0.2, z: -42 }, yaw: 0 }, player, camera);
    assert.equal(world.intersect(player.capsule), null);
    walkTo(player, { x: -55, z: 155 });
    const end = player.getPosition(new Vector3());
    assert.ok(end.y - 10 > 3.0 && end.y - 10 < 3.5, JSON.stringify(end));
});

test('the narrow parapet alone spans near-level ground above the deep gorge bed', () => {
    assert.equal(published.objects.some(item => /railing|low parapet coping/i.test(item.name + item.mesh)), false);
    const ray = (x, z) => world.raycast(
        new Ray(new Vector3(x, 150, z), new Vector3(0, -1, 0)), 500);
    const onBridge = ray(0, 55);
    const besideBridge = ray(5, 55);
    const besideOtherEdge = ray(-5, 55);
    const bed = ray(30, 20);
    assert.ok(onBridge && onBridge.position.y > 0 && onBridge.position.y < 5,
        JSON.stringify(onBridge?.position));
    assert.ok(besideBridge && besideBridge.position.y < -250,
        JSON.stringify(besideBridge?.position));
    assert.ok(besideOtherEdge && besideOtherEdge.position.y < -250,
        JSON.stringify(besideOtherEdge?.position));
    assert.ok(bed && bed.position.y < -290 && bed.position.y > -310,
        JSON.stringify(bed?.position));
});

test('falling off the parapet reaches the authored gorge bed instead of the fallback floor', () => {
    const { player } = spawn('start');
    walkTo(player, { x: 0, z: 55 });
    for (let i = 0; i < 80; i++) player.move(new Vector3(0.15, 0, 0), -0.12);
    const offBridge = player.getPosition(new Vector3());
    assert.ok(offBridge.x > 3 && offBridge.y - 10 < 0, JSON.stringify(offBridge));

    for (let i = 0; i < 500; i++) player.move(new Vector3(), -1);
    const landed = player.getPosition(new Vector3());
    assert.ok(Math.abs(landed.y - 10 - (-300)) < 0.02, JSON.stringify(landed));
    assert.equal(player.grounded, true);
});
