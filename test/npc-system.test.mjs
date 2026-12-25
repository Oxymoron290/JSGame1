import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene, Vector3, Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { NPCActor, NPCSystem, PatrolRoute, RoutePatrol, normalizeNPC } from '../public/npc-system.js';
import { desertPatrolRoute } from '../scripts/desert-patrol-route.mjs';
import { desertRoute } from '../scripts/desert-countryside.mjs';

const read = url => JSON.parse(readFileSync(new URL('../public/' + url, import.meta.url), 'utf8'));
const definition = read('npcs/desert-traveler.json');
const routeData = read('routes/countryside-desert.json');
const bytes = readFileSync(new URL('../public/assets/Characters/AdventurerMan.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
gltf.scene.animations = gltf.animations;
const route = new PatrolRoute(routeData);
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-7, message || `${a} != ${b}`);
const angleClose = (a, b) => close(Math.atan2(Math.sin(a - b), Math.cos(a - b)), 0);

function fixture(definitions = [definition]) {
    const files = definitions.map((_, i) => 'npcs/actor-' + i + '.json');
    const data = {
        'npcs/manifest.json': { scenes: { 'entities/countryside_desert.json': files } },
        'routes/countryside-desert.json': routeData
    };
    definitions.forEach((value, i) => { data[files[i]] = value; });
    const requests = [], loads = [];
    return {
        data, requests, loads,
        readJSON: async url => {
            requests.push(url);
            if (!(url in data)) throw new Error('HTTP 404');
            return structuredClone(data[url]);
        },
        loadAsset: async (...args) => {
            loads.push(args[0]);
            return { object: clone(gltf.scene) };
        }
    };
}

test('patrol carries time across unequal segments, both smooth turns, and complete repeating round trips', () => {
    const r = new PatrolRoute({ points: [
        { x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, { x: 3, y: 0, z: -7 }
    ] });
    const p = new RoutePatrol(r, 2, 1);
    p.update(2);
    assert.deepEqual(p.position.toArray(), [3, 0, -1]);
    p.update(3);
    assert.equal(p.turning, true);
    assert.deepEqual(p.position.toArray(), [3, 0, -7]);
    const heading = p.heading;
    p.update(0.5);
    assert.deepEqual(p.position.toArray(), [3, 0, -7]);
    angleClose(p.heading - heading, Math.PI / 2);
    p.update(1);
    assert.equal(p.direction, -1);
    assert.equal(p.turning, false);
    assert.deepEqual(p.position.toArray(), [3, 0, -6]);
    p.update(4.5);
    assert.equal(p.turning, true);
    assert.deepEqual(p.position.toArray(), [0, 0, 0]);
    p.update(1);
    assert.equal(p.direction, 1);
    assert.equal(p.turning, false);
    assert.deepEqual(p.position.toArray(), [0, 0, 0]);
    p.update(12 * 8 + 2);
    assert.deepEqual(p.position.toArray(), [3, 0, -1]);
});

test('patrol state and heading are independent of frame subdivisions, even across many endpoints', () => {
    const a = new RoutePatrol(route, 9, 0.7), b = new RoutePatrol(route, 9, 0.7);
    const duration = a.period * 3 + a.travelTime + 0.35;
    a.update(duration);
    for (let t = 0; t < duration;) {
        const dt = Math.min(0.137, duration - t);
        b.update(dt);
        t += dt;
    }
    close(a.distance, b.distance);
    close(a.position.distanceTo(b.position), 0);
    angleClose(a.heading, b.heading);
    assert.equal(a.turning, b.turning);
    assert.equal(a.direction, b.direction);
});

test('generated route matches the trail exactly and is followed completely in both directions', () => {
    assert.deepEqual(routeData, desertPatrolRoute());
    const trail = desertRoute();
    assert.equal(route.points.length, trail.length);
    const patrol = new RoutePatrol(route, definition.ai.speed, definition.ai.turnDuration);
    for (let i = 0; i < trail.length; i++) {
        close(route.points[i].x, Number(trail[i].x.toFixed(6)));
        close(route.points[i].z, Number(trail[i].z.toFixed(6)));
        const outward = route.distances[i] / definition.ai.speed;
        const backward = patrol.travelTime + patrol.turnDuration + (route.length - route.distances[i]) / definition.ai.speed;
        for (const time of [outward, backward]) {
            const p = new RoutePatrol(route, definition.ai.speed, definition.ai.turnDuration);
            p.update(time);
            close(p.position.distanceTo(route.points[i]), 0);
            assert.ok(p.position.y >= 0.6 && p.position.y <= 0.65);
        }
    }
    assert.deepEqual(route.points[0].toArray(), [definition.position.x, definition.position.y, definition.position.z]);
    assert.ok(route.length > 7990 && route.length < 8010);
});

test('actual adventurer walk changes bones, stays grounded at human scale, and preserves independent clones', () => {
    const a = new NPCActor(gltf.scene, definition, route), b = new NPCActor(gltf.scene, definition, route);
    const left = a.model.getObjectByName('FootL'), right = b.model.getObjectByName('FootL');
    assert.notEqual(left, right);
    const original = right.position.clone();
    a.update(0.3);
    assert.notDeepEqual(left.position, original);
    assert.deepEqual(right.position, original);
    close(a.root.position.distanceTo(a.patrol.position), 0);
    b.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(b.root, true), size = box.getSize(new Vector3());
    assert.ok(size.y > 11 && size.y < 13, 'match human scale to the player eye height of 10');
    assert.ok(box.min.y >= 0.64 && box.min.y < 0.8, 'feet should meet the start pad');
    a.model.traverse(mesh => {
        if (mesh.isSkinnedMesh) assert.ok(mesh.boundingSphere.radius > 0);
    });
    a.dispose();
    a.dispose();
    b.update(0.3);
    assert.notDeepEqual(right.position, original);
    a.update(1);
    b.dispose();
});

test('NPC footsteps follow traveled distance and remain silent while turning or disposed', () => {
    const shortRoute = new PatrolRoute({ points: [
        { x: 0, y: 0.65, z: 0 }, { x: 0, y: 0.65, z: -12 }
    ] });
    const actor = new NPCActor(gltf.scene, definition, shortRoute);
    const steps = [];
    const emit = position => steps.push(position.clone());
    for (let i = 0; i < 12; i++) actor.update(0.1, emit);
    assert.equal(steps.length, 1);
    actor.update(0.14, emit);
    assert.equal(steps.length, 2);
    assert.ok(actor.patrol.turning);
    for (let i = 0; i < 5; i++) actor.update(0.1, emit);
    assert.equal(steps.length, 2);
    actor.dispose();
    actor.update(1, emit);
    assert.equal(steps.length, 2);
});

test('manifest loads shared models/routes once, stages attachment, and excludes unmapped scenes', async () => {
    const f = fixture([definition, { ...definition, id: 'second-traveler' }]);
    const system = await NPCSystem.load('entities/countryside_desert.json', f);
    assert.deepEqual(f.loads, [definition.model]);
    assert.equal(f.requests.filter(url => url === definition.ai.route).length, 1);
    assert.equal(system.actors.length, 2);
    assert.ok(system.actors.every(actor => actor.root.parent === null));
    const scene = new Scene();
    system.attach(scene);
    assert.equal(scene.children.length, 2);
    let footsteps = 0;
    system.update(1, () => { footsteps++; });
    assert.equal(footsteps, 2, 'each moving NPC emits its own footstep');
    assert.ok(system.actors.every(actor => actor.patrol.distance > 0));
    system.dispose();
    system.dispose();
    assert.equal(scene.children.length, 0);
    const emptyFixture = fixture();
    const empty = await NPCSystem.load('entities/town.json', emptyFixture);
    assert.equal(empty.actors.length, 0);
    assert.deepEqual(emptyFixture.requests, ['npcs/manifest.json']);
    assert.deepEqual(emptyFixture.loads, []);
    empty.dispose();
});

test('matte material overrides preserve colors and isolate cached models and other actors, including disposal', () => {
    const a = new NPCActor(gltf.scene, definition, route);
    const b = new NPCActor(gltf.scene, { ...definition, material: undefined }, route);
    const c = new NPCActor(gltf.scene, definition, route);
    function materials(object) {
        const result = [];
        object.traverse(child => {
            if (child.material) result.push(...(Array.isArray(child.material) ? child.material : [child.material]));
        });
        return result;
    }
    const original = materials(gltf.scene), matte = materials(a.model), untouched = materials(b.model), other = materials(c.model);
    assert.ok(original.some(material => material.roughness < 1 && material.metalness > 0),
        'the supplied model should reproduce the shiny finish without the override');
    for (let i = 0; i < original.length; i++) {
        assert.notEqual(matte[i], original[i]);
        assert.notEqual(matte[i], other[i]);
        assert.equal(untouched[i], original[i]);
        assert.equal(matte[i].roughness, 1);
        assert.equal(matte[i].metalness, 0);
        assert.ok(matte[i].color.equals(original[i].color));
    }
    assert.equal(new Set(matte).size, new Set(original).size, 'reuse each actor-local material across its meshes');
    let disposed = 0, sharedDisposed = 0;
    const listener = () => { sharedDisposed++; };
    for (const material of new Set(matte)) material.addEventListener('dispose', () => { disposed++; });
    for (const material of new Set(original)) material.addEventListener('dispose', listener);
    try {
        a.dispose();
        a.dispose();
        assert.equal(disposed, new Set(matte).size);
        assert.equal(sharedDisposed, 0);
        c.update(0.3);
        assert.ok(other.every(material => material.roughness === 1 && material.metalness === 0));
    } finally {
        b.dispose();
        c.dispose();
        for (const material of new Set(original)) material.removeEventListener('dispose', listener);
    }
});

test('NPC material overrides reject invalid finishes and remain optional', () => {
    for (const material of [null, {}, { roughness: -0.1, metalness: 0 },
        { roughness: 1.1, metalness: 0 }, { roughness: 1, metalness: NaN },
        { roughness: 1, metalness: 2 }]) {
        assert.throws(() => normalizeNPC({ ...definition, material }), /NPC material/);
    }
    assert.equal(normalizeNPC({ ...definition, material: undefined }).material, undefined);
});

test('loading reports data/model/clip errors and disposes staged actors and shared resources on failure', async t => {
    const second = { ...definition, id: 'second', animation: { ...definition.animation, clip: 'missing' } };
    const f = fixture([definition, second]);
    let disposed = 0;
    t.mock.method(NPCActor.prototype, 'dispose', function () { disposed++; this.root.removeFromParent(); });
    let geometryDisposals = 0;
    const geometry = gltf.scene.getObjectByProperty('isSkinnedMesh', true).geometry;
    const listener = () => geometryDisposals++;
    geometry.addEventListener('dispose', listener);
    try {
        await assert.rejects(NPCSystem.load('entities/countryside_desert.json', f), /Missing or empty NPC animation clip: missing/);
        assert.equal(disposed, 1);
        assert.equal(geometryDisposals, 1);
    } finally { geometry.removeEventListener('dispose', listener); }
    const missingData = fixture();
    delete missingData.data[definition.ai.route];
    await assert.rejects(NPCSystem.load('entities/countryside_desert.json', missingData), /routes\/countryside-desert.json: HTTP 404/);
    await assert.rejects(NPCSystem.load('entities/countryside_desert.json', {
        ...fixture(), loadAsset: async () => { throw new Error('model HTTP 404'); }
    }), /model HTTP 404/);
    await assert.rejects(NPCSystem.load('entities/countryside_desert.json', {
        ...fixture(), loadAsset: async (...args) => {
            args[2].itemError('missing-texture.png');
            return { object: clone(gltf.scene) };
        }
    }), /NPC resource: missing-texture.png/);
});

test('invalid manifests, duplicate IDs, definitions, routes, spawn alignment, and frame deltas fail explicitly', async () => {
    for (const change of [
        { position: { x: 0, y: Infinity, z: 0 } }, { scale: 0 }, { model: 'assets/../bad.glb' },
        { animation: { clip: '', playbackRate: 1 } }, { ai: { ...definition.ai, speed: -1 } },
        { ai: { ...definition.ai, type: 'unknown' } }, { modelYaw: NaN }
    ]) assert.throws(() => normalizeNPC({ ...definition, ...change }));
    for (const points of [[], [{ x: 0, y: 0, z: 0 }], [{ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }],
        [{ x: 0, y: 0, z: 0 }, { x: NaN, y: 1, z: 1 }]]) {
        assert.throws(() => new PatrolRoute({ points }));
    }
    assert.throws(() => new NPCActor(gltf.scene, {
        ...definition, position: { x: 4, y: 0.65, z: 0 }
    }, route), /spawn/);
    for (const delta of [-1, NaN, Infinity]) assert.throws(() => new RoutePatrol(route, 9, 0.7).update(delta));
    await assert.rejects(NPCSystem.load('entities/countryside_desert.json', fixture([definition, definition])), /Duplicate NPC ID/);
    const f = fixture();
    f.data['npcs/manifest.json'].scenes['entities/countryside_desert.json'] = ['../outside.json'];
    await assert.rejects(NPCSystem.load('entities/countryside_desert.json', f), /Invalid NPC scene manifest/);
});
