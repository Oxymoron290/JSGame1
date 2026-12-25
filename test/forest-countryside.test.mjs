import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, DoubleSide, PerspectiveCamera, Ray, Raycaster, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { forestLayout, forestLength } from '../scripts/forest-countryside.mjs';
import { DoorInteractions } from '../public/doors.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { SceneTransitions, normalizeSceneTravel, placePlayer } from '../public/scene-transitions.js';

const layout = forestLayout(), world = new CollisionWorld(), borderWorld = new CollisionWorld(),
    templates = new Map(), caves = [], water = [], doorObjects = [];
const read = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
for (const item of layout.scene.objects) {
    if (!templates.has(item.mesh)) templates.set(item.mesh, new OBJLoader().parse(read(item.mesh)));
    const object = templates.get(item.mesh).clone(true);
    object.position.copy(item.position);
    object.scale.copy(item.scale);
    object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    object.updateMatrixWorld(true);
    if (item.collision !== false) world.add(object);
    if (item.door) doorObjects.push({ item, object });
    if (/^Forest (boundary \/|ground )/.test(item.name)) borderWorld.add(object);
    if (/Forest (near|far) cave \//.test(item.name)) caves.push(object);
    if (/^Forest stream \d/.test(item.name)) water.push(object);
}
function playerAt(arrival, collision = world) {
    const player = new PlayerCollider(collision, 10), camera = new PerspectiveCamera();
    placePlayer(arrival, player, camera);
    return { player, camera };
}
function walk(player, target) {
    for (let i = 0; i < 2500; i++) {
        const p = player.getPosition(new Vector3()), delta = new Vector3(target.x - p.x, 0, target.z - p.z);
        if (delta.length() < 0.03) {
            assert.ok(p.y > 10.15 && p.y < 12, 'missing support at ' + JSON.stringify(p));
            return;
        }
        player.move(delta.clampLength(0, 0.5), -0.2);
    }
    assert.fail('blocked at ' + JSON.stringify(player.getPosition(new Vector3())) + ' toward ' + JSON.stringify(target));
}

function reaches(player, target) {
    for (let i = 0; i < 2500; i++) {
        const p = player.getPosition(new Vector3()), delta = new Vector3(target.x - p.x, 0, target.z - p.z);
        if (delta.length() < 0.03) return true;
        player.move(delta.clampLength(0, 0.5), -0.2);
    }
    return false;
}

function placed(item, spin = 0) {
    const object = templates.get(item.mesh).clone(true);
    object.position.copy(item.position);
    object.scale.copy(item.scale);
    object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    if (spin) object.rotateX(spin);
    object.updateMatrixWorld(true);
    return object;
}

function millBounds(item, spin = 0, rimOnly = false) {
    const object = placed(item, spin), bounds = new Box3(), origin = layout.terrain.mill.point(0, 0, 0);
    const p = layout.route[Math.round(layout.clearings[5].s / 8)];
    object.traverse(mesh => {
        if (!mesh.isMesh) return;
        const positions = mesh.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++) {
            const point = new Vector3().fromBufferAttribute(positions, i);
            if (rimOnly && Math.hypot(point.y, point.z) <= 1.7) continue;
            point.applyMatrix4(mesh.matrixWorld);
            const dx = point.x - origin.x, dz = point.z - origin.z;
            bounds.expandByPoint(new Vector3(dx * p.nx + dz * p.nz, point.y, -dx * p.nz + dz * p.nx));
        }
    });
    return bounds;
}

test('forest route, clearings, and generated scene are deterministic and preserve river-side composition', () => {
    assert.deepEqual(layout.scene, JSON.parse(read('entities/countryside_forest.json')));
    assert.deepEqual(forestLayout().scene, layout.scene);
    const length = layout.route.slice(1).reduce((sum, p, index) =>
        sum + Math.hypot(p.x - layout.route[index].x, p.z - layout.route[index].z), 0);
    assert.ok(Math.abs(length - forestLength) < 8, String(length));
    assert.equal(layout.clearings.length, 12);
    assert.ok(layout.route.slice(1).every((p, index) => p.z < layout.route[index].z));
    for (const [index, c] of layout.clearings.entries()) {
        assert.equal(c.side, index % 2 ? 1 : -1);
        if (c.side === 1) {
            const p = layout.route[Math.round(c.s / 8)];
            const offset = Math.hypot(c.x - p.x, c.z - p.z);
            assert.ok(offset + c.radius < p.riverOffset - p.riverWidth / 2);
        }
    }
    assert.ok(layout.footprints.length > 2500, 'dense forest and undergrowth');
    assert.ok(layout.footprints.every(p => layout.corridorClear(p.x, p.z, p.radius)), 'reserve every approach');
});

test('the actual player traverses the full forest trail, usable edges, and every clearing spur', () => {
    const { player } = playerAt(layout.scene.arrivals.start);
    for (const p of layout.route) walk(player, p);
    for (const c of layout.clearings) {
        const { player } = playerAt({ position: { ...c.entrance, y: 0.6 }, yaw: 0 });
        walk(player, c);
        walk(player, c.entrance);
    }
    for (const side of [-1, 1]) {
        const { player } = playerAt(layout.scene.arrivals.start);
        for (const p of layout.route.filter((_, index) => index % 4 === 0)) {
            walk(player, { x: p.x + p.nx * (p.width / 2 - 2) * side,
                z: p.z + p.nz * (p.width / 2 - 2) * side });
        }
    }
});

test('scattered riverside trees remain sparse and leave the watermill yard and approaches clear', () => {
    const dense = layout.scene.objects.filter(item => /^Forest foliage .*Hilly_Prop_Tree_/.test(item.name));
    assert.ok(layout.riverTrees.length > 50, 'riverside should not be barren');
    assert.ok(layout.riverTrees.length < dense.length / 5, 'preserve the much denser opposite forest');
    for (const item of layout.riverTrees) {
        assert.ok(layout.terrain.mill.clear(item.position.x, item.position.z, item.scale.x * 1.8));
    }
});

test('the mill connects to its wheel and the fenced yard, building, and stable have usable entrances', () => {
    const { mill, wheel } = layout.terrain, clearing = layout.clearings[5];
    const { player } = playerAt({ position: { ...clearing.entrance, y: 0.6 }, yaw: 0 });
    walk(player, clearing);
    walk(player, mill.gate);
    walk(player, clearing);
    walk(player, mill.gate);
    const outsideTarget = mill.point(-52, 0.65, 24), insideTarget = mill.point(-23, 0.7, 24);
    walk(player, outsideTarget);
    assert.equal(reaches(player, insideTarget), false, 'closed door collision must block mill access');
    const { item: doorItem, object: doorObject } =
        doorObjects.find(({ item }) => item.name === 'Forest sawmill front door');
    assert.ok(doorItem.door.interactable);
    assert.equal(doorItem.door.sound, 'door');
    const prompt = { hidden: true, textContent: '' }, sounds = [];
    const interactions = new DoorInteractions(world, prompt, 12,
        (profile, action) => sounds.push([profile, action]));
    const door = interactions.add(doorObject, doorItem.door);
    world.add(doorObject, door.pivot);
    const target = new Box3().setFromObject(doorObject).getCenter(new Vector3());
    const camera = new PerspectiveCamera();
    camera.position.copy(player.getPosition(new Vector3()));
    camera.lookAt(target);
    assert.equal(interactions.findTarget(camera), door, 'the closed entrance leaf should be targetable');
    assert.equal(interactions.handleKey({ code: 'KeyE', preventDefault() {} }, camera, true), true);
    door.update(1);
    assert.equal(door.targetOpen, true);
    assert.deepEqual(sounds, [['door', 'open']]);
    walk(player, insideTarget);
    walk(player, outsideTarget);
    assert.equal(interactions.closeDoor(doorObject), true);
    door.update(1);
    assert.deepEqual(sounds, [['door', 'open'], ['door', 'close']]);
    const outsidePlayer = playerAt({ position: { ...outsideTarget, y: 0.65 }, yaw: 0 }).player;
    assert.equal(reaches(outsidePlayer, insideTarget), false,
        'closing the door must restore its collision across the doorway');
    walk(player, mill.point(-52, 0.2, 60));
    walk(player, mill.point(-52, 0.2, 84));
    walk(player, mill.point(-26, 0.62, 84));
    const axle = mill.items.find(item => item.name.includes('drive axle'));
    const coupling = millBounds(axle).expandByScalar(0.001), p = layout.route[Math.round(clearing.s / 8)];
    const origin = mill.point(0, 0, 0);
    const wheelU = (wheel.position.x - origin.x) * p.nx + (wheel.position.z - origin.z) * p.nz;
    assert.ok(coupling.min.x < -3, 'drive axle must reach the mill wall');
    assert.ok(coupling.containsPoint(new Vector3(wheelU, wheel.position.y, 0)),
        'drive axle must reach the wheel shaft');
    assert.ok(mill.items.some(item => item.name.includes('yard fence')));
    assert.ok(mill.items.some(item => item.name.includes('stable hay')));
});

test('the turning wheel rim clears the mill, foundation, bearings, and overhead flumes', () => {
    const wheel = layout.terrain.wheel;
    const obstacles = layout.scene.objects.filter(item =>
        /^(Forest mill |Forest sawmill)/.test(item.name) && item !== wheel &&
        !item.name.includes('drive axle')).map(item => ({ name: item.name, bounds: millBounds(item) }));
    for (let phase = 0; phase < 16; phase++) {
        const rim = millBounds(wheel, phase * Math.PI / 8, true);
        for (const obstacle of obstacles) {
            assert.ok(!rim.intersectsBox(obstacle.bounds), 'wheel clips ' + obstacle.name + ' at phase ' + phase);
            if (obstacle.name.includes('flume support')) {
                assert.ok(obstacle.bounds.max.x < rim.min.x, 'flume posts must not hide the river-facing rim');
            }
            if (obstacle.name.includes('flume crossbeam')) {
                assert.ok(obstacle.bounds.min.y > rim.max.y, 'flume crossbeams must stay above the turning rim');
            }
        }
    }
});

test('the stable canopy is half-height and its inset posts reach inside the actual canvas roof', () => {
    const mill = layout.terrain.mill, roof = mill.items.find(item => item.name.includes('stable roof'));
    const native = new Box3().setFromObject(templates.get(roof.mesh)), bounds = millBounds(roof);
    const oldHeight = 16.2 + native.max.y * 16;
    assert.ok(bounds.max.y > oldHeight * 0.45 && bounds.max.y < oldHeight * 0.55);
    const object = placed(roof), canvas = [];
    object.traverse(mesh => {
        if (mesh.isMesh && mesh.material.name === 'Canvas') {
            mesh.material = mesh.material.clone();
            mesh.material.side = DoubleSide;
            canvas.push(mesh);
        }
    });
    const posts = mill.items.filter(item => item.name.includes('stable post'));
    assert.equal(posts.length, 4);
    for (const post of posts) {
        const bounds = millBounds(post), center = bounds.getCenter(new Vector3());
        const origin = mill.point(center.x, 0, center.z);
        const hits = new Raycaster(new Vector3(origin.x, 0, origin.z), new Vector3(0, 1, 0))
            .intersectObjects(canvas, false).filter(hit => hit.face.normal.y > 0.25);
        assert.ok(hits.length, 'post must lie under the roof, not outside its edge');
        const top = Math.max(...hits.map(hit => hit.point.y));
        assert.ok(Math.abs(bounds.min.y - 0.22) < 0.001, 'post must reach the property ground');
        assert.ok(bounds.max.y > top && bounds.max.y < top + 0.1, 'post must reach into, not through, the roof');
    }
});

test('the dirt clearing fits the fenced property and connected forecourt without spilling over the river', () => {
    const mill = layout.terrain.mill, yard = mill.items.find(item => item.name.includes('yard ground'));
    const object = placed(yard);
    const hits = (u, v) => {
        const p = mill.point(u, 10, v);
        return new Raycaster(new Vector3(p.x, p.y, p.z), new Vector3(0, -1, 0))
            .intersectObject(object, true);
    };
    for (const [u, v] of [[-62, -22], [-5, -22], [-5, 110], [-62, 110], [-52, 24], [-20, 84], [-94, 0]]) {
        const ground = hits(u, v)[0];
        assert.ok(ground && Math.abs(ground.point.y - 0.22) < 0.001, 'missing property dirt');
    }
    for (const [u, v] of [[1, 40], [-65, 80], [-20, 116]]) assert.equal(hits(u, v).length, 0);
    assert.ok(!layout.scene.objects.some(item => item.name === 'Forest clearing 06 ground'),
        'replace the disconnected circular clearing');
});
test('stream chunks meet exactly, use coherent flow UVs, and do not become solid floating water', () => {
    for (let index = 1; index < layout.chunks.length; index++) {
        const before = layout.chunks[index - 1], after = layout.chunks[index];
        assert.deepEqual(before.points.at(-1), after.points[0]);
        const positions = chunk => read('assets/generated/countryside-forest/stream-' + chunk.id + '.obj')
            .split(/\r?\n/).filter(line => line.startsWith('v '))
            .map(line => new Vector3(...line.trim().split(/\s+/).slice(1).map(Number)));
        const a = positions(before), b = positions(after);
        for (const side of [0, 1]) {
            const last = a[a.length - 2 + side].add(new Vector3(before.origin.x, 0, before.origin.z));
            const first = b[side].add(new Vector3(after.origin.x, 0, after.origin.z));
            assert.ok(last.distanceTo(first) < 0.0001, 'stream seam ' + index);
        }
    }
    const streams = layout.scene.objects.filter(item => /^Forest stream \d/.test(item.name));
    assert.ok(streams.every(item => item.collision === false && item.motion.type === 'flow'));
    const p = layout.route[300], { player } = playerAt({ position: {
        x: p.x + p.nx * p.riverOffset, y: p.waterY - 0.65, z: p.z + p.nz * p.riverOffset }, yaw: 0 });
    assert.ok(Math.abs(player.getPosition(new Vector3()).y - (p.waterY + 9.35)) < 0.15,
        'stand on the recessed shallow bed, not the water surface or the implicit zero floor');
});

test('the visible stream is four to ten units below the trail, with continuous supporting banks and bed', () => {
    for (const p of layout.route.filter((_, index) => index < 1000 && index % 16 === 8)) {
        assert.ok(0.6 - p.waterY >= 4 - 1e-6 && 0.6 - p.waterY <= 10 + 1e-6);
        const surface = new Raycaster(new Vector3(p.x + p.nx * p.riverOffset, 20,
            p.z + p.nz * p.riverOffset), new Vector3(0, -1, 0)).intersectObjects(water, true)[0];
        assert.ok(surface && Math.abs(surface.point.y - p.waterY) < 0.001,
            'actual water surface must meet the depth profile at s=' + p.s);
        const bed = world.raycast(new Ray(new Vector3(p.x + p.nx * p.riverOffset, 20,
            p.z + p.nz * p.riverOffset), new Vector3(0, -1, 0)), 40);
        assert.ok(bed && bed.position.y < p.waterY - 0.35, 'water buried at s=' + p.s);
        assert.ok(Math.abs(bed.position.y - (p.waterY - 0.65)) < 0.15, 'unsupported stream bed at s=' + p.s);
    }
    for (const index of [110, 310, 660, 900]) {
        const p = layout.route[index], near = p.riverOffset - p.riverWidth / 2;
        let previous = 0.2;
        for (let offset = near - 50; offset <= p.riverOffset; offset += 2) {
            const hit = borderWorld.raycast(new Ray(new Vector3(p.x + p.nx * offset, 20,
                p.z + p.nz * offset), new Vector3(0, -1, 0)), 40);
            assert.ok(hit, 'bank hole');
            assert.ok(Math.abs(hit.position.y - previous) < 1, 'abrupt bank step');
            previous = hit.position.y;
        }
        const { player } = playerAt({ position: { x: p.x, y: 0.6, z: p.z }, yaw: 0 }, borderWorld);
        const targets = [near - 50, p.riverOffset, near - 50, 0];
        for (const offset of targets) {
            const target = new Vector3(p.x + p.nx * offset, 0, p.z + p.nz * offset);
            let arrived = false;
            for (let step = 0; step < 1200; step++) {
                const eye = player.getPosition(new Vector3());
                const delta = new Vector3(target.x - eye.x, 0, target.z - eye.z);
                if (delta.length() < 0.03) {
                    arrived = true;
                    break;
                }
                player.move(delta.clampLength(0, 0.5), -0.2);
            }
            assert.ok(arrived, 'blocked descending or ascending the riverbank at s=' + p.s);
            for (let step = 0; step < 20; step++) player.move(new Vector3(), -0.2);
            const eye = player.getPosition(new Vector3());
            const ground = borderWorld.raycast(new Ray(new Vector3(eye.x, 20, eye.z), new Vector3(0, -1, 0)), 40);
            assert.ok(Math.abs(eye.y - 10 - ground.position.y) < 0.15, 'floating over the channel');
        }
    }
    const rises = layout.route.filter((_, index) => index % 30 === 0).map(p =>
        layout.ground.heightAt(p.x - p.nx * 180, p.z - p.nz * 180));
    assert.ok(Math.max(...rises) - Math.min(...rises) > 2, 'forest floor should undulate too');
});

test('generated bank and forest tiles meet without open terrain seams', () => {
    const tiles = new Map(layout.groundTiles.map(tile => [tile.x + ',' + tile.z, tile])), vertices = new Map();
    const positions = tile => {
        if (!vertices.has(tile.id)) vertices.set(tile.id,
            read('assets/generated/countryside-forest/ground-' + tile.id + '.obj').split(/\r?\n/)
                .filter(line => line.startsWith('v ')).map(line => line.trim().split(/\s+/).slice(1).map(Number)));
        return vertices.get(tile.id);
    };
    for (const tile of layout.groundTiles) {
        for (const axis of ['x', 'z']) {
            const next = tiles.get((tile.x + (axis === 'x' ? 128 : 0)) + ',' +
                (tile.z + (axis === 'z' ? 128 : 0)));
            if (!next) continue;
            const a = positions(tile), b = positions(next);
            for (let index = 0; index < 17; index++) {
                const last = axis === 'x' ? a[index * 17 + 16] : a[16 * 17 + index];
                const first = axis === 'x' ? b[index * 17] : b[index];
                assert.ok(Math.abs(last[1] - first[1]) < 1e-6, 'open bank or forest ground seam');
            }
        }
    }
});

test('waterfall feet and tributaries meet the lowered river, and the mill wheel still dips into water', () => {
    const { wheel } = layout.terrain, p = layout.route[Math.round(layout.clearings[5].s / 8)];
    const wheelObject = templates.get(wheel.mesh).clone(true);
    wheelObject.position.copy(wheel.position);
    wheelObject.scale.copy(wheel.scale);
    wheelObject.rotation.y = wheel.rotation.y;
    wheelObject.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(wheelObject);
    assert.ok(bounds.min.y < p.waterY && bounds.min.y > p.waterY - 0.65, 'wheel must engage water, not dry bank');
    const axle = layout.terrain.mill.items.find(item => item.name.includes('drive axle'));
    assert.equal(axle.position.y, wheel.position.y);
    for (const [index, waterfall] of layout.terrain.waterfalls.entries()) {
        const p = layout.route[Math.round(waterfall.s / 8)];
        const foot = layout.scene.objects.find(item => item.name === 'Forest waterfall ' + index + ' foot');
        const tributary = layout.scene.objects.find(item => item.name === 'Forest waterfall ' + index + ' tributary');
        assert.ok(Math.abs(foot.position.y - foot.scale.y / 2 - tributary.position.y) < 1e-5);
        assert.ok(Math.abs(tributary.position.y - p.waterY) < 0.02);
        const ground = world.raycast(new Ray(new Vector3(tributary.position.x, 20, tributary.position.z),
            new Vector3(0, -1, 0)), 40);
        assert.ok(ground && ground.position.y < tributary.position.y, 'buried waterfall tributary');
    }
});

test('both integrated caves are walkable, with two-way far travel and an inactive near placeholder', () => {
    normalizeSceneTravel(layout.scene);
    const desert = normalizeSceneTravel(JSON.parse(read('entities/countryside_desert.json')));
    const gate = layout.scene.gates[0], back = desert.gates.find(gate => gate.id === 'enter-forest-cave');
    assert.deepEqual(gate.destination, { scene: 'entities/countryside_desert.json', arrival: 'fromCave' });
    assert.deepEqual(back.destination, { scene: 'entities/countryside_forest.json', arrival: 'fromDesert' });
    for (const cave of [layout.terrain.near, layout.terrain.far]) {
        const { player } = playerAt(cave.arrival);
        const transitions = new SceneTransitions(layout.scene.gates,
            player.getPosition(new Vector3()).add(new Vector3(0, -10, 0)), player.radius);
        assert.equal(transitions.update(player.getPosition(new Vector3()).add(new Vector3(0, -10, 0))), null);
        for (const x of [-5, 0, 5]) {
            for (const z of [-32, 14, 42, 84]) walk(player, cave.point(x, 0, z));
            for (const z of [42, 14, -32]) walk(player, cave.point(x, 0, z));
        }
        walk(player, cave.point(0, 0, 84));
        const destination = transitions.update(player.getPosition(new Vector3()).add(new Vector3(0, -10, 0)));
        assert.deepEqual(destination, cave === layout.terrain.far ? gate.destination : null);
    }
});

test('native cave mouths close exit-side joins and original mesh edges form closed surfaces', () => {
    for (const name of ['round', 'flat', 'arch', 'ledge']) {
        const text = read('assets/generated/countryside-forest/cave-' + name + '.obj'), edges = new Map();
        for (const line of text.split(/\r?\n/).filter(line => line.startsWith('f '))) {
            const face = line.trim().split(/\s+/).slice(1).map(token => Number(token.split('/')[0]));
            for (let i = 0; i < face.length; i++) {
                const key = [face[i], face[(i + 1) % face.length]].sort((a, b) => a - b).join('/');
                edges.set(key, (edges.get(key) || 0) + 1);
            }
        }
        assert.ok([...edges.values()].every(count => count === 2), 'unclosed or overlapping ' + name);
    }
    for (const cave of [layout.terrain.near, layout.terrain.far]) {
        const origin = new Vector3().copy(cave.point(0, 10.65, 28));
        for (const x of [-27, 27]) {
            for (const y of [20, 24, 28]) {
                const target = new Vector3().copy(cave.point(x, y, 14));
                const hits = new Raycaster(origin, target.clone().sub(origin).normalize(), 0, 100).intersectObjects(caves);
                assert.ok(hits.some(hit => hit.point.distanceTo(target) < 0.02), JSON.stringify({ x, y }));
            }
        }
    }
});

test('real native perimeter prevents leaving the forest at seams and corners', () => {
    for (const segment of layout.terrain.segments) {
        const { a, b, normal } = segment, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
        if (a.z === b.z && (Math.abs(x) < 35 ||
            Math.abs(x - layout.route.at(-1).x) < 35)) continue;
        const { player } = playerAt({ position: { x: x + normal.x * 12, y: 0.2, z: z + normal.z * 12 }, yaw: 0 }, borderWorld);
        for (let i = 0; i < 140; i++) player.move(new Vector3(-normal.x, 0, -normal.z).multiplyScalar(0.5), -0.2);
        const p = player.getPosition(new Vector3());
        assert.ok((p.x - x) * normal.x + (p.z - z) * normal.z > -0.05, JSON.stringify(p));
    }
    for (const [index, segment] of layout.terrain.segments.entries()) {
        const before = layout.terrain.segments[(index + layout.terrain.segments.length - 1) %
            layout.terrain.segments.length];
        const normal = new Vector3(segment.normal.x + before.normal.x, 0, segment.normal.z + before.normal.z);
        const corner = new Vector3(segment.a.x, 0.2, segment.a.z);
        const start = corner.clone().addScaledVector(normal, 24);
        const ground = borderWorld.raycast(new Ray(new Vector3(start.x, 20, start.z), new Vector3(0, -1, 0)), 40);
        assert.ok(ground, 'perimeter corner needs supporting terrain');
        start.y = ground.position.y;
        const { player } = playerAt({ position: start, yaw: 0 }, borderWorld);
        for (let i = 0; i < 160; i++) player.move(normal.clone().normalize().multiplyScalar(-0.5), -0.2);
        const p = player.getPosition(new Vector3());
        assert.ok(layout.terrain.contains(p.x, p.z), 'open perimeter corner ' + index + ' ' + JSON.stringify(p));
    }
});
