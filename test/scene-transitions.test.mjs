import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, BoxGeometry, Euler, InstancedMesh, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, Scene, Texture, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { SceneResources } from '../public/scene-resources.js';
import { SceneTransitions, normalizeSceneTravel, resolveArrival, placePlayer, frozenHour, resumeEpoch } from '../public/scene-transitions.js';
import { desertLayout } from '../scripts/desert-countryside.mjs';
import { townFortifications, townGateTravel } from '../scripts/town-fortifications.mjs';

const read = name => JSON.parse(readFileSync(new URL('../public/' + name, import.meta.url), 'utf8'));
const desertPath = 'entities/countryside_desert.json', townPath = 'entities/town.json';
const data = Object.fromEntries([desertPath, townPath, 'entities/countryside_forest.json']
    .map(path => [path, normalizeSceneTravel(read(path))]));
const layout = desertLayout(), templates = new Map();
function world(items, region) {
    const result = new CollisionWorld();
    for (const item of items) {
        if (item.animation) continue;
        if (!templates.has(item.mesh)) templates.set(item.mesh,
            new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8')));
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        if (!region || new Box3().setFromObject(object).intersectsBox(region)) result.add(object);
    }
    return result;
}
const desertWorld = world(layout.scene.objects);
const townWorld = world(read(townPath).objects, new Box3(new Vector3(650, -20, -65), new Vector3(900, 110, 65)));

function walk(collider, target) {
    const position = new Vector3();
    for (let i = 0; i < 2500; i++) {
        collider.getPosition(position);
        const step = new Vector3(target.x - position.x, 0, target.z - position.z);
        if (step.length() < 0.02) return;
        collider.move(step.clampLength(0, 0.4), -0.15);
    }
    assert.fail('Blocked at ' + JSON.stringify(collider.getPosition(position)) + ' walking to ' + JSON.stringify(target));
}

test('desert gateway preserves the original town assembly and clears local scenery without changing the NPC route', () => {
    assert.deepEqual(layout.gateway.travel.gates[0], data[desertPath].gates[0]);
    for (const [name, arrival] of Object.entries(layout.gateway.travel.arrivals)) {
        assert.deepEqual(arrival, data[desertPath].arrivals[name]);
    }
    assert.deepEqual(normalizeSceneTravel(layout.scene), data[desertPath]);
    assert.deepEqual(townGateTravel(), data[townPath]);
    for (const scene of Object.values(data)) {
        for (const gate of scene.gates) {
            assert.ok(resolveArrival(data[gate.destination.scene], gate.destination.arrival));
        }
    }
    const source = townFortifications().gateObjects;
    for (const original of source) {
        const copied = layout.gateway.objects.find(item => item.name === original.name.replace('City wall ', 'Desert city entrance '));
        assert.ok(copied);
        assert.equal(copied.mesh, original.mesh);
        assert.deepEqual(copied.scale, original.scale);
        assert.ok(new Vector3().copy(copied.position).distanceTo(
            layout.gateway.point(original.position.x, original.position.y, original.position.z)) < 0.000002);
        const q = item => new Quaternion().setFromEuler(new Euler(item.rotation.x, item.rotation.y, item.rotation.z));
        const yaw = Math.atan2(layout.gateway.forward.z, -layout.gateway.forward.x);
        const expected = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(q(original));
        assert.ok(expected.angleTo(q(copied)) < 0.000002, 'preserve full chain-link orientation');
    }
    assert.ok(layout.footprints.every(p => layout.gateway.clear(p.x, p.z, p.radius)));
    assert.equal(layout.route[0].x, 0);
    assert.equal(layout.route[0].z, 0);
    assert.equal(layout.route.length, read('routes/countryside-desert.json').points.length);
});

test('real player crosses the full desert bridge and gate and can walk back to its supported return spawn', () => {
    const player = new PlayerCollider(desertWorld, 10), camera = new PerspectiveCamera();
    const level = data[desertPath], arrival = level.arrivals.fromTown;
    const feet = placePlayer(arrival, player, camera);
    assert.ok(feet.y > 0.64 && feet.y < 0.66);
    assert.equal(desertWorld.intersect(player.capsule), null);
    const transitions = new SceneTransitions(level.gates, feet, player.radius);
    for (const x of [850, 840, 820, 800, 780, 760, 740, 715]) {
        walk(player, layout.gateway.point(x));
    }
    const after = player.getPosition(new Vector3()).add(new Vector3(0, -10, 0));
    assert.deepEqual(transitions.update(after), { scene: townPath, arrival: 'fromDesert' });
    for (const x of [740, 760, 780, 800, 820, 840, 870]) walk(player, layout.gateway.point(x));
    const back = player.getPosition(new Vector3());
    assert.ok(back.distanceTo(new Vector3(arrival.position.x, 10.652, arrival.position.z)) < 0.03);
});

test('town arrival has real support and clear passage through the gate and bridge toward the return trigger', () => {
    const player = new PlayerCollider(townWorld, 10), camera = new PerspectiveCamera();
    const level = data[townPath];
    const feet = placePlayer(level.arrivals.fromDesert, player, camera);
    assert.ok(feet.y > 0 && feet.y < 0.2);
    assert.equal(townWorld.intersect(player.capsule), null);
    const controller = new SceneTransitions(level.gates, feet, player.radius);
    assert.equal(controller.update(feet), null);
    walk(player, { x: 855, z: 0 });
    const after = player.getPosition(new Vector3()).add(new Vector3(0, -10, 0));
    assert.deepEqual(controller.update(after), { scene: desertPath, arrival: 'fromTown' });
    assert.equal(controller.update(after), null);
    assert.ok(after.y > 0 && after.y < 0.1);
});

test('directed transitions handle large steps once and ignore wrong direction, sides, height, paused movement, and unarmed arrivals', () => {
    const exit = data[townPath].gates[0];
    const point = (x, y = 0.1, z = 0) => new Vector3(x, y, z);
    const make = start => new SceneTransitions([exit], start, 10 / 6);
    const fast = make(point(820));
    assert.deepEqual(fast.update(point(890)), exit.destination);
    assert.equal(fast.update(point(820)), null);
    assert.equal(fast.update(point(890)), null);
    assert.equal(make(point(890)).update(point(820)), null);
    assert.equal(make(point(820, 72)).update(point(890, 72)), null);
    assert.equal(make(point(820, 0.1, 25)).update(point(890, 0.1, 25)), null);
    const paused = make(point(820));
    assert.equal(paused.update(point(890), false), null);
    assert.equal(paused.update(point(890)), null);
    const arrival = make(point(850.1));
    assert.equal(arrival.update(point(852)), null);
    arrival.update(point(820));
    assert.deepEqual(arrival.update(point(860)), exit.destination);
});

test('clock phase freezes across loading and resumes correctly through midnight without starting initial play early', () => {
    const settings = { mode: 'cycle', duration: 240, startHour: 6 };
    const hour = frozenHour(settings, 180, 0);
    assert.equal(hour, 0);
    const resumed = resumeEpoch(settings, hour, 1000);
    assert.equal(frozenHour(settings, 1000, resumed), hour);
    assert.equal(frozenHour(settings, 1010, resumed), 1);
    assert.equal(frozenHour(settings, 180, undefined), undefined);
    assert.equal(resumeEpoch(settings, undefined, 1000), undefined);
    const differentStart = { ...settings, startHour: 18, duration: 480 };
    const other = resumeEpoch(differentStart, 23.5, 2000);
    assert.equal(frozenHour(differentStart, 2000, other), 23.5);
});

test('level cleanup releases shared templates, textures, materials, batch geometry, and instance buffers once', () => {
    const scene = new Scene(), owner = new SceneResources();
    const geometry = new BoxGeometry(), texture = new Texture();
    const material = new MeshStandardMaterial({ map: texture });
    const template = owner.track(new Mesh(geometry, material));
    scene.add(template.clone(), template.clone());
    const compacted = geometry.clone(), batch = new InstancedMesh(compacted, material, 2);
    scene.add(batch);
    const counts = new Map();
    for (const object of [geometry, texture, material, compacted, batch]) {
        counts.set(object, 0);
        object.addEventListener('dispose', () => counts.set(object, counts.get(object) + 1));
    }
    owner.dispose(scene);
    owner.dispose(scene);
    assert.equal(scene.children.length, 0);
    assert.equal(owner.templates.size, 0);
    for (const count of counts.values()) assert.equal(count, 1);
});

test('scene gate validation and spawn checks reject bad targets, invalid geometry, obstructions, and missing ground', () => {
    for (const edit of [
        value => { value.gates[0].destination.arrival = ''; },
        value => { value.gates[0].destination.scene = 'entities/../outside.json'; },
        value => { value.gates[0].normal.x = 0; },
        value => { value.gates[0].halfWidth = -1; },
        value => { value.arrivals.start.position.y = Infinity; },
        value => { value.gates.push(structuredClone(value.gates[0])); },
        value => { value.gates = {}; },
        value => { value.arrivals = []; }
    ]) {
        const value = structuredClone(data[townPath]); edit(value);
        assert.throws(() => normalizeSceneTravel(value));
    }
    assert.throws(() => resolveArrival(data[townPath], 'missing'), /Unknown arrival/);
    assert.throws(() => resolveArrival(data[townPath], {}), /name/);
    assert.throws(() => resolveArrival({}, 'toString'), /Unknown arrival/);
    const camera = new PerspectiveCamera();
    assert.throws(() => placePlayer(data[desertPath].arrivals.start,
        new PlayerCollider(new CollisionWorld(), 10), camera), /ground/);
    const blocked = new CollisionWorld(), box = new Mesh(new BoxGeometry(2, 20, 20));
    box.position.set(1.5, 10, 0);
    const floor = new Mesh(new BoxGeometry(20, 1, 20));
    floor.position.y = -0.5;
    blocked.add(floor);
    blocked.add(box);
    assert.throws(() => placePlayer({ position: { x: 0, y: 0, z: 0 }, yaw: 0 },
        new PlayerCollider(blocked, 10), camera), /obstructed/);
});

test('scene-local travel metadata is optional, independent, and supports nested scene destinations', () => {
    assert.deepEqual(normalizeSceneTravel({ objects: [] }), {});
    assert.equal(resolveArrival({}), undefined);
    assert.deepEqual(resolveArrival(data[townPath]), data[townPath].arrivals.start);
    const source = structuredClone(data[townPath]);
    source.gates[0].destination.scene = 'entities/FertileSoil/modular_village.json';
    const normalized = normalizeSceneTravel(source);
    assert.deepEqual(normalized, source);
    normalized.gates[0].center.x++;
    normalized.arrivals.start.position.x++;
    assert.equal(source.gates[0].center.x, 850);
    assert.equal(source.arrivals.start.position.x, 710);
    for (const path of ['https://example.com/scene.json', '/entities/town.json',
        'entities//town.json', 'entities/sub/../town.json', 'entities/town.json?arrival=here']) {
        source.gates[0].destination.scene = path;
        assert.throws(() => normalizeSceneTravel(source), /gate/);
    }
});
