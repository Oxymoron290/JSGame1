import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group, PerspectiveCamera, Ray, Raycaster, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { desertLayout, routeLength } from '../scripts/desert-countryside.mjs';
import { caveEntranceBaseAsset, caveMouthLedgeAsset, caveMouthRoundSideAsset,
    caveMouthFlatSideAsset, caveMouthArchSideAsset } from '../scripts/desert-terrain.mjs';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { placePlayer, SceneTransitions } from '../public/scene-transitions.js';

const layout = desertLayout(), templates = new Map(), world = new CollisionWorld(), borderWorld = new CollisionWorld();
for (const item of layout.scene.objects) {
    if (item.animation) continue;
    if (!templates.has(item.mesh)) templates.set(item.mesh,
        new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8')));
    const object = templates.get(item.mesh).clone(true);
    object.position.copy(item.position);
    object.scale.copy(item.scale);
    object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    world.add(object);
    if (/^Desert (?:boundary \/|ground )/.test(item.name)) borderWorld.add(object);
}
function fixture(start, maxEyeHeight = 10.7, collision = world) {
    const player = new PlayerCollider(collision, 10);
    player.setPosition(new Vector3(start.x, 10.5, start.z));
    for (let i = 0; i < 10; i++) player.move(new Vector3(), -0.2);
    function walk(target) {
        for (let i = 0; i < 1500; i++) {
            const p = player.getPosition(new Vector3());
            const delta = new Vector3(target.x - p.x, 0, target.z - p.z);
            if (delta.length() < 0.02) {
                assert.ok(p.y > 10.15 && p.y < maxEyeHeight, 'missing actual terrain support: ' + JSON.stringify(p));
                return;
            }
            player.move(delta.clampLength(0, 0.5), -0.2);
        }
        assert.fail('blocked walking to ' + JSON.stringify(target) + ' at ' +
            JSON.stringify(player.getPosition(new Vector3())));
    }
    return { player, walk };
}
function segmentDistance(x, z, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
}
test('desert scene has a long non-self-crossing route and twelve separate clearing approaches', () => {
    const { route, clearings } = layout;
    const length = route.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - route[i].x, p.z - route[i].z), 0);
    assert.ok(Math.abs(length - routeLength) < 8, String(length));
    assert.equal(route[0].x, 0);
    assert.equal(route[0].z, 0);
    assert.ok(route[1].z < 0 && Math.abs(route[1].x) < 0.5);
    assert.ok(route.every(p => p.width >= 18 && p.width <= 28));
    for (let i = 1; i < route.length; i++) assert.ok(route[i].z < route[i - 1].z, 'route folds back on itself');
    assert.equal(clearings.length, 12);
    for (const c of clearings) {
        assert.ok(c.radius * 2 >= 40 && c.radius * 2 <= 70);
        for (const other of clearings) {
            if (other !== c) assert.ok(Math.hypot(c.x - other.x, c.z - other.z) > c.radius + other.radius + 50);
        }
    }
});
test('scenery geometry fits its reserved footprint and leaves every route and clearing entrance open', () => {
    for (const [mesh, object] of templates) {
        if (!/\/(?:scrub-|dry-grass-|sandstone-|hill-|deadwood)/.test(mesh)) continue;
        object.traverse(child => {
            if (!child.isMesh) return;
            const p = child.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.getX(i), p.getZ(i)) <= 1.00001, mesh);
            if (mesh.includes('/hill-')) {
                const normals = child.geometry.attributes.normal;
                for (let i = 0; i < normals.count; i++) {
                    assert.ok(normals.getY(i) > 0, 'hills must slope into the ground, not overhang it');
                }
            }
        });
    }
    for (const p of layout.footprints) {
        for (let i = 0; i < layout.route.length - 1; i++) {
            const a = layout.route[i], b = layout.route[i + 1];
            assert.ok(segmentDistance(p.x, p.z, a, b) >= p.radius + Math.max(a.width, b.width) / 2 + 2.99, p.name);
        }
        for (const c of layout.clearings) {
            assert.ok(Math.hypot(p.x - c.x, p.z - c.z) >= p.radius + c.radius + 2.99, p.name);
            assert.ok(segmentDistance(p.x, p.z, c.entrance, c) >= p.radius + c.spurWidth / 2 + 2.99, p.name);
        }
    }
    assert.ok(layout.footprints.filter(p => p.kind === 'scrub').length > 1000, 'keep plentiful desert scrub');
    assert.ok(!layout.scene.objects.some(item => /\/(?:sandstone-|hill-)\d+\.obj$/.test(item.mesh)),
        'replace the old trail-edge boulders and procedural hills');
    assert.ok(layout.footprints.filter(p => p.kind === 'hill').length > 100, 'include hills along the journey');
    for (const kind of ['mountain', 'escarpment', 'cliff']) {
        assert.ok(layout.footprints.filter(p => p.kind === kind).length > 20, 'layer ' + kind + ' formations along the route');
    }
    for (const footprint of layout.footprints.filter(p => p.solid)) {
        const items = layout.scene.objects.filter(object =>
            object.name.startsWith(footprint.name + ' / '));
        assert.ok(items.length > 0, footprint.name);
        for (const item of items) {
            assert.equal(Math.abs(item.scale.x), Math.abs(item.scale.y), 'preserve native mesh proportions');
            assert.equal(Math.abs(item.scale.z), Math.abs(item.scale.y), 'use one shared assembly grid unit');
            const object = templates.get(item.mesh).clone(true);
            object.position.copy(item.position);
            object.scale.copy(item.scale);
            object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
            object.updateMatrixWorld(true);
            const point = new Vector3();
            object.traverse(child => {
                if (!child.isMesh) return;
                const vertices = child.geometry.attributes.position;
                for (let i = 0; i < vertices.count; i++) {
                    point.fromBufferAttribute(vertices, i).applyMatrix4(child.matrixWorld);
                    assert.ok(Math.hypot(point.x - footprint.x, point.z - footprint.z) <= footprint.radius + 0.002, item.name);
                }
            });
        }
    }
});

test('the spawn cliff has a real, supported cave passage and a safe forest arrival', () => {
    const cave = layout.terrain.cave;
    for (const x of [-24, 24]) {
        const origin = new Vector3(0, 10.65, cave.faceZ - 61);
        const hit = world.raycast(new Ray(origin, new Vector3(x, 6, cave.faceZ + 7).sub(origin).normalize()), 200);
        assert.ok(hit && hit.position.z < cave.entranceZ, 'native outer buttresses must close the lower cave flanks');
    }
    const arrival = layout.scene.arrivals.fromCave;
    const camera = new PerspectiveCamera(), f = fixture(layout.route[0], 13);
    placePlayer(arrival, f.player, camera);
    assert.equal(world.intersect(f.player.capsule), null);
    assert.equal(camera.rotation.y, 0, 'returning from the future cave should face down the trail');
    f.walk({ x: 0, z: 0 });
    for (const x of [-5, 0, 5]) {
        f.walk({ x, z: 40 });
        for (const z of [cave.faceZ - 14, cave.entranceZ, cave.entranceZ + 28, cave.backWallZ - 15]) f.walk({ x, z });
        f.walk({ x, z: 40 });
    }
    f.walk({ x: 0, z: cave.backWallZ - 15 });
    for (let i = 0; i < 100; i++) f.player.move(new Vector3(0, 0, 0.5), -0.2);
    const stopped = f.player.getPosition(new Vector3());
    assert.ok(stopped.z > layout.terrain.cave.backWallZ - 14 && stopped.z < layout.terrain.cave.backWallZ,
        'the unfinished cave ends at a real back wall');
    const controller = new SceneTransitions(layout.scene.gates, new Vector3(0, 0.62, 0), f.player.radius);
    assert.equal(controller.update(new Vector3(0, 0.62, 120)), null);
    assert.equal(layout.scene.gates.length, 2, 'keep town travel and add forest cave travel');
    const forest = layout.scene.gates.find(gate => gate.id === 'enter-forest-cave');
    assert.deepEqual(forest.destination, { scene: 'entities/countryside_forest.json', arrival: 'fromDesert' });
    assert.deepEqual(controller.update(new Vector3(0, 0.62, forest.center.z + 2)), forest.destination);
});
test('the cave entrance floor preserves its source shape and is visible when walking out', () => {
    const original = readFileSync(new URL('../public/assets/FertileSoil/modular_desert/' +
        'Cave_Cliff_Terrain_Entrance_Round_Base_Sandstone.obj', import.meta.url), 'utf8');
    const corrected = readFileSync(new URL('../public/' + caveEntranceBaseAsset, import.meta.url), 'utf8');
    const lines = (text, prefix) => text.split(/\r?\n/).filter(line => line.startsWith(prefix));
    for (const prefix of ['v ', 'vt ']) assert.deepEqual(lines(corrected, prefix), lines(original, prefix));
    assert.deepEqual(lines(corrected, 'f '), lines(original, 'f ').map(line =>
        'f ' + line.slice(2).trim().split(/\s+/).reverse().join(' ')));
    assert.deepEqual(lines(corrected, 'vn ').map(line => line.slice(3).split(/\s+/).map(Number)),
        lines(original, 'vn ').map(line => line.slice(3).split(/\s+/).map(value => -Number(value) || 0)));
    const cave = new Group();
    for (const item of layout.scene.objects.filter(item => item.name.startsWith('Desert cave'))) {
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.traverse(child => { child.userData.sceneMesh = item.mesh; });
        cave.add(object);
    }
    cave.updateMatrixWorld(true);
    for (const distance of [4, 12]) {
        const origin = new Vector3(0, 10.65, layout.terrain.cave.entranceZ + distance);
        for (const x of [-24, 24]) {
            for (const offset of [-2, 2]) {
                const target = new Vector3(x, 5, layout.terrain.cave.originZ + offset);
                const [hit] = new Raycaster(origin, target.sub(origin).normalize()).intersectObject(cave);
                assert.equal(hit?.object.userData.sceneMesh, caveMouthRoundSideAsset,
                    'floor must render with normal front-face culling on both sides of the exit');
            }
        }
    }
});
test('rear ledges are replaced by varied mountains and the cave exit has front-facing rock overhead', () => {
    const { boundary } = layout.terrain;
    assert.ok(boundary.rearFaces.every(item => !item.mesh.includes('/Cliff_')),
        'remove the continuous rear ledge ridge rather than repeat one cap');
    const foothills = boundary.rearMountains.filter(item =>
        Math.abs(item.position.x) >= 190 && item.position.z < boundary.cave.faceZ);
    assert.ok(new Set(foothills.map(item => item.mesh)).size >= 3);
    assert.ok(new Set(foothills.map(item => item.scale.x)).size >= 3);
    assert.ok(new Set(foothills.map(item => item.position.z)).size >= 3);
    function placed(item) {
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        return object;
    }
    const roof = boundary.caveRoof.map(placed);
    for (const x of [-5, 0, 5]) {
        for (const z of [boundary.cave.faceZ, boundary.cave.entranceZ, boundary.cave.entranceZ + 28]) {
            const [hit] = new Raycaster(new Vector3(x, 10.65, z),
                new Vector3(0, 1, 0)).intersectObjects(roof);
            assert.ok(hit && Math.abs(hit.point.y - 29.5) < 0.001,
                'the elevated mountain base must be visible from below with front-face culling');
        }
    }
});
test('cave mouth ledges preserve the exterior and form closed rock on every side', () => {
    const original = readFileSync(new URL('../public/assets/FertileSoil/modular_desert/' +
        'Cliff_Terrain_Side_Top_Sandstone.obj', import.meta.url), 'utf8');
    const closed = readFileSync(new URL('../public/' + caveMouthLedgeAsset, import.meta.url), 'utf8');
    const lines = (text, prefix) => text.split(/\r?\n/).filter(line => line.startsWith(prefix));
    assert.deepEqual(lines(closed, 'v '), lines(original, 'v '), 'keep native geometry and mating profiles');
    const originalFaces = lines(original, 'f ');
    assert.deepEqual(lines(closed, 'f ').slice(0, originalFaces.length), originalFaces,
        'preserve the original outward-facing rock');
    const edges = new Map();
    for (const line of lines(closed, 'f ')) {
        const face = line.slice(2).trim().split(/\s+/).map(token => Number(token.split('/')[0]));
        for (let i = 0; i < face.length; i++) {
            const key = [face[i], face[(i + 1) % face.length]].sort((a, b) => a - b).join('/');
            edges.set(key, (edges.get(key) || 0) + 1);
        }
    }
    for (const [edge, count] of edges) assert.equal(count, 2, 'unclosed or overlapping mouth edge ' + edge);
    const ledges = layout.terrain.objects.filter(item => item.mesh === caveMouthLedgeAsset);
    assert.equal(ledges.length, 4);
    for (const item of ledges) {
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        for (const z of [layout.terrain.cave.faceZ - 60, layout.terrain.cave.entranceZ + 28]) {
            const origin = new Vector3(item.position.x, 10.65, z);
            const target = new Vector3(item.position.x, item.position.y + 8, item.position.z);
            assert.ok(new Raycaster(origin, target.sub(origin).normalize()).intersectObject(object).length,
                'rock must render from both entering and exiting viewpoints');
        }
        const [underside] = new Raycaster(new Vector3(item.position.x, 10.65, item.position.z + 6),
            new Vector3(0, 1, 0)).intersectObject(object);
        assert.ok(underside, 'look up at a matching solid underside, not a projecting floor patch');
    }
});
test('lower cave-mouth sides are closed and visible from the exiting player viewpoint', () => {
    for (const [asset, source] of [
        [caveMouthRoundSideAsset, caveEntranceBaseAsset],
        [caveMouthFlatSideAsset, 'assets/FertileSoil/modular_desert/' +
            'Cave_Cliff_Terrain_Entrance_Flat_Base_Sandstone.obj']
    ]) {
        const original = readFileSync(new URL('../public/' + source, import.meta.url), 'utf8');
        const closed = readFileSync(new URL('../public/' + asset, import.meta.url), 'utf8');
        const lines = (text, prefix) => text.split(/\r?\n/).filter(line => line.startsWith(prefix));
        for (const prefix of ['v ', 'vt ', 'vn ', 'f ']) {
            const native = lines(original, prefix);
            assert.deepEqual(lines(closed, prefix).slice(0, native.length), native,
                'preserve the existing exterior and inward floor: ' + asset);
        }
        const edges = new Map();
        for (const line of lines(closed, 'f ')) {
            const face = line.slice(2).trim().split(/\s+/).map(token => Number(token.split('/')[0]));
            for (let i = 0; i < face.length; i++) {
                const key = [face[i], face[(i + 1) % face.length]].sort((a, b) => a - b).join('/');
                edges.set(key, (edges.get(key) || 0) + 1);
            }
        }
        for (const [edge, count] of edges) assert.equal(count, 2, asset + ' has an open side at ' + edge);
    }
    const sides = layout.terrain.objects.filter(item => item.mesh === caveMouthFlatSideAsset);
    assert.equal(sides.length, 4);
    for (const item of sides) {
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        for (const offset of [4, 14, 28]) {
            const origin = new Vector3(0, 10.65, layout.terrain.cave.entranceZ + offset);
            const target = new Vector3(item.position.x, 6, item.position.z + 7);
            const [hit] = new Raycaster(origin, target.clone().sub(origin).normalize()).intersectObject(object);
            assert.ok(hit && Math.abs(hit.point.z - target.z) < 0.001,
                'the rear side must face the player exiting the cave, not show through to the exterior');
        }
    }
});
test('the mouth arch joins the side walls without a see-through gap above the lower pieces', () => {
    const text = readFileSync(new URL('../public/' + caveMouthArchSideAsset, import.meta.url), 'utf8');
    const edges = new Map();
    for (const line of text.split(/\r?\n/).filter(line => line.startsWith('f '))) {
        const face = line.slice(2).trim().split(/\s+/).map(token => Number(token.split('/')[0]));
        for (let i = 0; i < face.length; i++) {
            const key = [face[i], face[(i + 1) % face.length]].sort((a, b) => a - b).join('/');
            edges.set(key, (edges.get(key) || 0) + 1);
        }
    }
    for (const [edge, count] of edges) assert.equal(count, 2, 'open transition edge: ' + edge);
    const arch = layout.terrain.objects.filter(item => item.mesh === caveMouthArchSideAsset);
    assert.equal(arch.length, 2);
    for (const item of arch) {
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        for (const y of [20, 24, 28]) {
            const origin = new Vector3(0, 10.65, layout.terrain.cave.entranceZ + 14);
            const target = new Vector3(Math.sign(item.position.x) * 27, y, layout.terrain.cave.entranceZ);
            const [hit] = new Raycaster(origin, target.clone().sub(origin).normalize()).intersectObject(object);
            assert.ok(hit && Math.abs(hit.point.z - target.z) < 0.001,
                'fill the side-to-opening gap on both sides at height ' + y);
        }
    }
});
test('continuous cliff terrain stops the actual player at every border tile seam and every corner', () => {
    const { boundary } = layout.terrain;
    for (const { a, tangent, normal, length, doorway } of boundary.segments) {
        for (let along = 14; along < length; along += 14) {
            const x = a.x + tangent.x * along, z = a.z + tangent.z * along;
            if (doorway && Math.abs(x) < 28) continue;
            const f = fixture({ x: x + normal.x * 10, z: z + normal.z * 10 }, 13, borderWorld);
            for (let i = 0; i < 32; i++) f.player.move(new Vector3(-normal.x * 0.75, 0, -normal.z * 0.75), -0.2);
            const stopped = f.player.getPosition(new Vector3());
            assert.ok((stopped.x - x) * normal.x + (stopped.z - z) * normal.z >= f.player.radius - 0.2,
                'open boundary at ' + JSON.stringify({ x, z, stopped }));
            assert.ok(stopped.y > 10.15 && stopped.y < 13, 'border has real ground support: ' + JSON.stringify({ x, z, stopped }));
        }
    }
    for (const { point, before, after } of boundary.corners) {
        const inward = new Vector3(before.x + after.x, 0, before.z + after.z).normalize();
        const f = fixture({ x: point.x + inward.x * 20, z: point.z + inward.z * 20 }, 13, borderWorld);
        for (let i = 0; i < 60; i++) f.player.move(inward.clone().multiplyScalar(-0.75), -0.2);
        const stopped = f.player.getPosition(new Vector3());
        assert.ok(boundary.contains(stopped.x, stopped.z), 'diagonal corner escape at ' + JSON.stringify(point));
    }
    assert.ok(layout.terrain.cave.backWallZ + 14 < layout.groundBounds.maxZ, 'cave ends before the ground ends');
    for (const group of layout.terrain.assemblies.filter(group => group.kind !== 'cave')) {
        const footprint = layout.footprints.find(p => p.name === group.name);
        assert.ok(boundary.contains(footprint.x, footprint.z, footprint.radius + 55.99),
            'keep climbable scenery away from the border');
    }
});
test('layered native rear mountains replace the tall tiled facade without blocking the cave or opening an escape', () => {
    const { boundary } = layout.terrain;
    assert.ok(boundary.rearMountains.length > 10);
    assert.ok(boundary.rearMountains.every(item => /\/Mountain_[1-4]_Sandstone\.obj$/.test(item.mesh) &&
        item.scale.x === item.scale.y && item.scale.y === item.scale.z));
    assert.ok(boundary.rearMountains.some(item => item.position.y > 42), 'stack peaks above the cave vault');
    const mountains = boundary.rearMountains.map(item => {
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        return { item, object };
    });
    for (const [x, y] of [[-35, 12], [0, 36], [35, 12]]) {
        const origin = new Vector3(0, 12, boundary.cave.faceZ - 100);
        const target = new Vector3(x, y, boundary.cave.faceZ);
        const [hit] = new Raycaster(origin, target.sub(origin).normalize()).intersectObjects(
            mountains.map(peak => peak.object));
        assert.ok(hit && hit.point.z < boundary.cave.faceZ,
            'the visible cave facade should be native mountain terrain at ' + x);
    }
    for (const { item, object } of mountains.filter(peak => peak.item.position.y > 42)) {
        const supports = mountains.filter(peak => peak.item.position.y < item.position.y).map(peak => peak.object);
        object.traverse(child => {
            if (!child.isMesh) return;
            const points = child.geometry.attributes.position;
            for (let i = 0; i < points.count; i++) {
                if (Math.abs(points.getY(i)) > 0.001) continue;
                const point = new Vector3().fromBufferAttribute(points, i).applyMatrix4(child.matrixWorld);
                const [hit] = new Raycaster(new Vector3(point.x, 1000, point.z),
                    new Vector3(0, -1, 0)).intersectObjects(supports);
                assert.ok(hit && hit.point.y > point.y + 0.001,
                    'bury stacked mountain bases rather than leave floating edges: ' + item.name);
            }
        });
    }
    for (const item of boundary.rearFaces) {
        const object = templates.get(item.mesh).clone(true);
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        object.traverse(child => {
            if (!child.isMesh) return;
            const points = child.geometry.attributes.position;
            for (let i = 0; i < points.count; i++) {
                const point = new Vector3().fromBufferAttribute(points, i).applyMatrix4(child.matrixWorld);
                assert.ok(point.y <= boundary.ground + boundary.terraces[0] + 0.001,
                    'do not restore the repeated upper rear cliff tiers');
            }
        });
    }
    for (let x = -252; x <= 252; x += 42) {
        const f = fixture({ x, z: 60 });
        for (let i = 0; i < 1000; i++) f.player.move(new Vector3(0, 0, 0.75), -0.2);
        const stopped = f.player.getPosition(new Vector3());
        assert.ok(stopped.z < boundary.cave.backWallZ + 14 && stopped.y > 10.15,
            'mountain approaches must stay enclosed: ' + JSON.stringify({ x, stopped }));
    }
});
test('terrain and the cave use native puzzle pieces with only targeted mouth repairs', () => {
    assert.ok(!layout.scene.objects.some(item => /backing-|cave-interior/.test(item.mesh)));
    assert.ok(layout.terrain.assemblies.every(group =>
        group.objects.every(item => item.mesh.startsWith('assets/FertileSoil/modular_desert/') ||
            item.mesh === caveEntranceBaseAsset || item.mesh === caveMouthLedgeAsset ||
            item.mesh === caveMouthRoundSideAsset || item.mesh === caveMouthFlatSideAsset ||
            item.mesh === caveMouthArchSideAsset)));
    for (const pattern of ['Corner_Outer', 'Grass_Floor', 'Side_Gentle', 'Transition_Gentle_Sharp',
        'Cave_Terrain_Side_Base', 'Cave_Terrain_Side_Top', 'Round_Top_Center', 'Entrance_Flat_Base']) {
        assert.ok(layout.terrain.objects.some(item => item.mesh.includes(pattern) ||
            item.name.includes(pattern)), 'use the matching ' + pattern + ' pieces');
    }
});
test('the actual player collider can walk the entire trail and both usable edges without jumping', () => {
    for (const side of [0, -1, 1]) {
        const start = layout.route[0], f = fixture({ x: start.x + side * 6, z: start.z });
        for (const point of layout.route) {
            const offset = side * (point.width / 2 - 3);
            f.walk({ x: point.x + point.nx * offset, z: point.z + point.nz * offset });
        }
    }
});
test('all twelve clearings are flat and accessible from the trail and back', () => {
    for (const c of layout.clearings) {
        const f = fixture(c.entrance);
        f.walk(c);
        for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const p = { x: c.x + dx * (c.radius - 3), z: c.z + dz * (c.radius - 3) };
            const hit = world.raycast(new Ray(new Vector3(p.x, 5, p.z), new Vector3(0, -1, 0)), 10);
            assert.ok(hit && Math.abs(hit.position.y - 0.65) < 0.01, 'clearing surface must be real and flat');
            f.walk(p);
            f.walk(c);
        }
        f.walk(c.entrance);
    }
});
test('the saved desert uses valid local assets and the exact deterministic layout tested here', () => {
    const saved = JSON.parse(readFileSync(new URL('../public/entities/countryside_desert.json', import.meta.url), 'utf8'));
    assert.deepEqual(saved, layout.scene);
    assert.deepEqual(desertLayout().scene, saved);
    const libraries = new Map();
    for (const item of saved.objects) {
        assert.ok(!/cactus|saguaro/i.test(item.mesh));
        assert.ok([...Object.values(item.position), ...Object.values(item.scale), ...Object.values(item.rotation)].every(Number.isFinite));
        if (!/\.obj$/i.test(item.mesh)) continue;
        if (!libraries.has(item.material)) {
            const materials = readFileSync(new URL('../public/' + item.material, import.meta.url), 'utf8');
            libraries.set(item.material, new Set([...materials.matchAll(/^newmtl (.+)$/gm)].map(match => match[1])));
        }
        const defined = libraries.get(item.material);
        const text = readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8');
        for (const [, material] of text.matchAll(/^usemtl (.+)$/gm)) assert.ok(defined.has(material));
    }
});
