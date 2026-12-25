import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Box3, PerspectiveCamera, Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { DoorInteractions } from '../public/doors.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { SceneTransitions, placePlayer } from '../public/scene-transitions.js';
import { buildScene } from '../scripts/basgiath-gauntlet.mjs';

const templates = new Map();
function sceneWorld(scene, includeScenery = false) {
    const world = new CollisionWorld();
    for (const item of scene.objects) {
        if (item.collision === false && !includeScenery) continue;
        if (!templates.has(item.mesh)) {
            templates.set(item.mesh, new OBJLoader().parse(
                readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8')));
        }
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        world.add(object);
    }
    return world;
}

function feetPosition(player) {
    return player.getPosition(new Vector3()).add(new Vector3(0, -player.height, 0));
}

function settleOnSurface(player, world) {
    for (let frame = 0; frame < 80; frame++) player.move(new Vector3(), -0.15);
    const feet = feetPosition(player);
    const probe = world.raycast(new Ray(feet.clone().add(new Vector3(0, 2, 0)), new Vector3(0, -1, 0)), 30);
    assert.equal(player.grounded, true,
        `practice route remains grounded at each ledge: ${JSON.stringify(feet)}; lower support ${JSON.stringify(probe?.position)}`);
    assert.equal(world.intersect(player.capsule), null, 'the player capsule clears the authored course');
    return feet;
}

function walkTo(player, world, target, afterStep = () => {}) {
    const position = new Vector3();
    for (let frame = 0; frame < 5000; frame++) {
        player.getPosition(position);
        const horizontal = new Vector3(target.x - position.x, 0, target.z - position.z);
        if (horizontal.length() < 0.02) break;
        player.move(horizontal.clampLength(0, 0.4), -0.15);
        afterStep(feetPosition(player));
        if (frame === 4999) {
            assert.fail(`Practice path is blocked near ${JSON.stringify(feetPosition(player))} on its way to ${JSON.stringify(target)}.`);
        }
    }

    const feet = settleOnSurface(player, world);
    const support = world.raycast(new Ray(
        feet.clone().add(new Vector3(0, 2, 0)), new Vector3(0, -1, 0)), 4);
    assert.ok(support && Math.abs(support.position.y - feet.y) < 0.5,
        `ledge continuity lost at ${JSON.stringify(feet)}; support ${JSON.stringify(support?.position)}`);
    return feet;
}

const route = [
    { x: 100, z: 8.5 }, { x: 100, z: -4 }, { x: 118, z: -4 }, { x: 118, z: -15.5 },
    { x: 18, z: -15.5 }, { x: 18, z: -28 }, { x: 1, z: -28 }, { x: 1, z: -39.5 },
    { x: 100, z: -39.5 }, { x: 100, z: -52 }, { x: 118, z: -52 }, { x: 118, z: -63.5 },
    { x: 18, z: -63.5 }, { x: 18, z: -76 }, { x: 1, z: -76 }, { x: 1, z: -87.5 },
    { x: 100, z: -87.5 }, { x: 100, z: -100 }, { x: 118, z: -100 },
    { x: 118, z: -111.5 }, { x: 118, z: -126 }, { x: 118, z: -144 }
];
const published = JSON.parse(readFileSync(new URL('../public/entities/basgiath_gauntlet.json', import.meta.url), 'utf8'));

test('gauntlet builder returns a fresh scene with native assets and the named exterior route', () => {
    const scene = buildScene();
    assert.deepEqual(scene, buildScene());
    assert.deepEqual(Object.keys(scene.arrivals), ['start', 'fromExterior']);
    assert.deepEqual(scene.arrivals.start, scene.arrivals.fromExterior);
    assert.deepEqual(scene.gates, [{
        id: 'to-exterior', center: { x: -8, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 },
        halfWidth: 5, minY: -1, maxY: 3,
        destination: { scene: 'entities/basgiath_exterior.json', arrival: 'fromGauntlet' }
    }]);
    for (const item of scene.objects) {
        assert.ok(existsSync(new URL('../public/' + item.mesh, import.meta.url)), item.mesh);
        if (item.material) assert.ok(existsSync(new URL('../public/' + item.material, import.meta.url)), item.material);
    }
    const terracePaving = scene.objects.filter(item => item.name.startsWith('Gauntlet terrace'));
    const cliffMass = scene.objects.filter(item => item.name.toLowerCase().includes('cliff mass'));
    assert.equal(cliffMass.length, terracePaving.length);
    for (const paving of terracePaving) {
        assert.ok(cliffMass.some(mass => mass.position.x === paving.position.x &&
            mass.position.z === paving.position.z && mass.scale.x === paving.scale.x),
        `terrace at ${paving.position.x}, ${paving.position.z} has a closed underside`);
    }
    assert.ok(scene.objects.some(item => item.mesh.endsWith('/Waterwheel_1.obj')));
    assert.ok(scene.objects.some(item => item.mesh.endsWith('/Hilly_Prop_Bridge_Log_Middle.obj')));
    assert.ok(scene.objects.some(item => item.mesh.endsWith('/Cliff_Terrain_Side_Base.obj')));
    assert.ok(scene.objects.some(item => item.mesh.endsWith('/struct_large_straight_ramp.obj')));
});

test('the starting kit hut has a textured, standard interactive wood door without narrowing the practice route', () => {
    const scene = buildScene();
    const door = scene.objects.find(item => item.name === 'Riders course kit hut interactive timber door');
    assert.ok(door);
    assert.deepEqual(door.door, {
        interactable: true, initiallyOpen: false, openAngle: Math.PI / 2, sound: 'door',
        hinge: { x: 0.35, y: 0, z: 0.35 }
    });
    assert.equal(door.scale.x, door.scale.z, 'the swinging leaf preserves its horizontal proportions');

    const anchor = { x: 14, z: -7 };
    const hut = scene.objects.filter(item =>
        /Riders course kit hut|Muster pennant|Kit hut waiting-line stripe/.test(item.name));
    assert.ok(hut.length > 10);
    assert.ok(hut.every(item => JSON.stringify(item.footprintAnchor) === JSON.stringify(anchor)),
        'the hut and pennants retain their dimensions when the course footprint expands');

    for (const material of [
        'assets/basgiath-gauntlet/hut-canvas.mtl',
        'assets/basgiath-gauntlet/weathered-oak.mtl',
        'assets/basgiath-gauntlet/kit-sign.mtl',
        'assets/basgiath-gauntlet/rider-sash.mtl'
    ]) {
        const materialUrl = new URL('../public/' + material, import.meta.url);
        const texture = readFileSync(materialUrl, 'utf8')
            .match(/^map_Kd\s+(?:-s\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+)?([^\s]+)$/m)?.[1];
        assert.ok(texture, `${material} references an original course texture`);
        assert.ok(existsSync(new URL(texture, materialUrl)), `${material} texture is present`);
    }

    const world = sceneWorld(scene);
    const player = new PlayerCollider(world, 10);
    placePlayer(scene.arrivals.start, player, new PerspectiveCamera());
    const firstPracticeTurn = walkTo(player, world, { x: 100, z: 8.5 });
    assert.ok(Math.abs(firstPracticeTurn.y) < 0.2,
        'the kit hut leaves the starting traverse and slalom approach playable');
});

test('the kit hut door is ray-interactable and completes both swings clear of its doorway', () => {
    const scene = buildScene();
    const descriptor = scene.objects.find(item => item.door);
    const world = sceneWorld({ objects: scene.objects.filter(item => item !== descriptor) });
    const object = templates.get(descriptor.mesh).clone(true);
    object.position.copy(descriptor.position);
    object.scale.copy(descriptor.scale);
    object.rotation.set(descriptor.rotation.x, descriptor.rotation.y, descriptor.rotation.z);
    const interactions = new DoorInteractions(world, { hidden: true, textContent: '' });
    const door = interactions.add(object, descriptor.door);
    world.add(object, door.pivot);

    const camera = new PerspectiveCamera();
    camera.position.set(14, 5, 3);
    camera.lookAt(14, 5, -2);
    camera.updateMatrixWorld(true);
    assert.equal(interactions.findTarget(camera), door);

    const press = () => interactions.handleKey({
        code: 'KeyE', repeat: false, target: { closest: () => false }, preventDefault() {}
    }, camera, true);
    assert.equal(press(), true);
    interactions.update(0.35, camera, true, null);
    assert.equal(door.targetOpen, true);
    assert.equal(door.moving, false);
    assert.equal(interactions.closeDoor(object), true);
    interactions.update(0.35, camera, true, null);
    assert.equal(door.targetOpen, false);
    assert.equal(door.moving, false);
});

test('closed bedrock grounds the course and meadow and player-eye views clear the canyon skins', () => {
    const scene = buildScene();
    const cliffTops = sceneWorld({ objects: scene.objects.filter(item =>
        /cliff mass|Exposed cliff face/i.test(item.name)) }, true);
    for (const [x, z, y] of [[60, 0, 0], [100, 8, 0], [60, -48, 24]]) {
        const hit = cliffTops.raycast(new Ray(new Vector3(x, y + 1, z), new Vector3(0, -1, 0)), 3);
        assert.ok(hit && hit.position.y < y - 0.05, 'cliff top sits below the visible terrace paving');
    }
    const bedrock = scene.objects.filter(item => /bedrock|closed ridge|closed far canyon rim/.test(item.name));
    assert.ok(bedrock.every(item => item.collision === false));
    const foundations = sceneWorld({ objects: bedrock }, true);
    for (let index = 0; index < 6; index++) {
        for (const x of [0, 60, 120]) {
            const hit = foundations.raycast(new Ray(new Vector3(x, index * 12 - 11, index * -24),
                new Vector3(0, -1, 0)), 5);
            assert.ok(hit && Math.abs(hit.position.y - (index * 12 - 12)) < 0.01,
                `terrace ${index + 1} is attached to bedrock extending to the valley floor`);
        }
    }
    for (const z of [-138, -160, -220, -250]) {
        const hit = foundations.raycast(new Ray(new Vector3(60, 61, z), new Vector3(0, -1, 0)), 5);
        assert.ok(hit && Math.abs(hit.position.y - 60) < 0.11,
            `Flight Field land remains connected at ${z}`);
    }
    const canyon = sceneWorld({
        objects: scene.objects.filter(item => /canyon closed ridge|canyon inward rock face/.test(item.name))
    }, true);
    const westFace = canyon.raycast(new Ray(new Vector3(60, 0, -125.5), new Vector3(-1, 0, 0)), 120);
    const eastFace = canyon.raycast(new Ray(new Vector3(60, 0, -125.5), new Vector3(1, 0, 0)), 120);
    assert.ok(westFace && westFace.position.x > -35, 'west native cliff skin projects in front of its closed backing');
    assert.ok(eastFace && eastFace.position.x < 155, 'east native cliff skin faces the course rather than its hidden back');
    const visual = sceneWorld(scene, true);
    for (const [eye, target] of [
        [new Vector3(2, 10.002, 0), new Vector3(65, 18, -24)],
        [new Vector3(100, 34.002, -39.5), new Vector3(58, 31, -48)],
        [new Vector3(100, 70.002, -120), new Vector3(65, 66, -200)]
    ]) {
        const probe = new PlayerCollider(visual, 10);
        probe.setPosition(eye);
        assert.equal(visual.intersect(probe.capsule), null, `player-eye camera clears terrain at ${eye.toArray()}`);
        const direction = target.clone().sub(eye).normalize();
        const hit = visual.raycast(new Ray(eye, direction), 3);
        assert.equal(hit, null, 'the camera is not embedded behind a cliff or immediate obstruction');
    }
});

test('Flight Field render skins clear bedrock and do not overlap the stone overlook', () => {
    const scene = buildScene();
    const grass = scene.objects.filter(item => item.name.startsWith('Flight Field meadow'));
    const grassWorld = sceneWorld({ objects: grass }, true);
    const groundWorld = sceneWorld({
        objects: scene.objects.filter(item => /Flight Field.*bedrock/.test(item.name))
    }, true);
    for (const [x, z] of [[60, -200], [40, -141]]) {
        const ray = new Ray(new Vector3(x, 62, z), new Vector3(0, -1, 0));
        const skin = grassWorld.raycast(ray, 5), bedrock = groundWorld.raycast(ray, 5);
        assert.ok(skin && bedrock && skin.position.y - bedrock.position.y > 0.05,
            'grass and its closed foundation have separate render surfaces');
    }
    const box = item => {
        if (!templates.has(item.mesh)) {
            templates.set(item.mesh, new OBJLoader().parse(
                readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8')));
        }
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        return new Box3().setFromObject(object);
    };
    const paving = scene.objects.filter(item =>
        item.name === 'Flight Field overlook stone landing' || item.name === 'Gauntlet terrace 6 stone paving');
    for (const meadow of grass) {
        const a = box(meadow);
        for (const stone of paving) {
            const b = box(stone);
            const overlapX = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
            const overlapZ = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
            assert.ok(overlapX <= 0 || overlapZ <= 0, 'grass is trimmed around the stone path');
        }
    }
});

test('the player walks the five switchbacks to the Flight Field overlook and returns over the same supported ledges', () => {
    const scene = published;
    const world = sceneWorld(scene);
    const expandedRoute = route.map(({ x, z }) => ({ x: x * 4, z: z * 4 }));
    const player = new PlayerCollider(world, 10), camera = new PerspectiveCamera();
    const start = placePlayer(scene.arrivals.fromExterior, player, camera);
    assert.ok(Math.abs(start.y) < 0.2);
    assert.equal(world.intersect(player.capsule), null);

    let highest = start.y;
    const reached = [];
    for (const target of expandedRoute) {
        const feet = walkTo(player, world, target);
        highest = Math.max(highest, feet.y);
        reached.push(feet);
    }
    assert.ok(highest - start.y > 50, 'the practice route reaches the high overlook');
    for (let frame = 0; frame < 100; frame++) player.move(new Vector3(0, 0, -0.4), -0.15);
    const stoppedAtRail = settleOnSurface(player, world);
    assert.ok(stoppedAtRail.z < -580 && stoppedAtRail.z > -596, 'the summit rail stops a player before the ledge');

    for (const target of expandedRoute.slice(0, -1).reverse()) walkTo(player, world, target);
    const returned = walkTo(player, world, scene.arrivals.start.position);
    assert.ok(returned.distanceTo(start) < 0.2, 'the full descent returns to the safe entry ledge');

    const exitPlayer = new PlayerCollider(world, 10);
    const exitFeet = placePlayer(scene.arrivals.start, exitPlayer, new PerspectiveCamera());
    const transitions = new SceneTransitions(scene.gates, exitFeet, exitPlayer.radius);
    let result = null;
    walkTo(exitPlayer, world, { x: -40, z: 0 }, feet => {
        result ||= transitions.update(feet);
    });
    assert.deepEqual(result, scene.gates[0].destination);
});

test('the Gauntlet builder keeps the complete practice ascent and return walkable around the hut', () => {
    const scene = buildScene();
    const world = sceneWorld(scene);
    const player = new PlayerCollider(world, 10);
    const start = placePlayer(scene.arrivals.start, player, new PerspectiveCamera());

    let highest = start.y;
    for (const target of route) {
        highest = Math.max(highest, walkTo(player, world, target).y);
    }
    assert.ok(highest - start.y > 50, 'the authored route reaches the high overlook');
    for (const target of route.slice(0, -1).reverse()) walkTo(player, world, target);
    const returned = walkTo(player, world, scene.arrivals.start.position);
    assert.ok(returned.distanceTo(start) < 0.2, 'the authored descent returns to its safe entry');
});

test('the slalom pillars block the straight route but leave alternating walkable gaps', () => {
    const world = sceneWorld(published);
    const player = new PlayerCollider(world, 10);
    placePlayer(published.arrivals.start, player, new PerspectiveCamera());
    walkTo(player, world, { x: 192, z: 0 });
    for (let frame = 0; frame < 100; frame++) player.move(new Vector3(0.4, 0, 0), -0.15);
    assert.ok(feetPosition(player).x < 208, 'the first pillar blocks the centerline');
    for (const [x, z] of [[192, 0], [200, -3.85], [225, -3.85], [242, 3.85],
        [270, 3.85], [285, -3.85], [308, -3.85], [320, 0]]) {
        assert.ok(Math.abs(walkTo(player, world, { x, z }).y) < 0.02);
    }
});
