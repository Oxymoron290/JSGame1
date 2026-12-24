import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { townDoors } from '../scripts/town-doors.mjs';
import { arrangeTownLamps } from '../scripts/town-lamps.mjs';
import { townBuildings } from '../scripts/town-buildings.mjs';
import { isTownMarket, marketSquares } from '../scripts/town-market.mjs';

const town = JSON.parse(readFileSync(new URL('../public/entities/town.json', import.meta.url)));
const templates = new Map();
const buildings = new Map();

for (const item of town.objects) {
    const [building, role] = item.name.split(' - ');
    if (!role) continue;
    if (!buildings.has(building)) buildings.set(building, []);
    buildings.get(building).push(item);
}

function model(item) {
    if (!templates.has(item.mesh)) {
        const text = readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8');
        templates.set(item.mesh, new OBJLoader().parse(text));
    }
    const object = templates.get(item.mesh).clone(true);
    object.position.copy(item.position);
    object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    object.scale.copy(item.scale);
    object.updateMatrixWorld(true);
    return object;
}

function bounds(item) {
    return new THREE.Box3().setFromObject(model(item));
}

function center(items) {
    const roofs = items.filter(item => / - (front|back) roof /.test(item.name));
    return roofs.reduce((sum, item) => sum.add(item.position), new THREE.Vector3()).divideScalar(roofs.length);
}

function curtains(items) {
    const meshes = [];
    for (const item of items) {
        model(item).traverse(child => {
            if (!child.isMesh || child.material.name !== 'Canvas') return;
            child.material = child.material.clone();
            child.material.side = THREE.DoubleSide;
            meshes.push(child);
        });
    }
    return meshes;
}

function horizontalOverlap(a, b) {
    return a.min.x < b.max.x - 0.001 && a.max.x > b.min.x + 0.001 &&
        a.min.z < b.max.z - 0.001 && a.max.z > b.min.z + 0.001;
}

test('every town doorway has a fitted, uniformly scaled door with a deterministic interaction flag', () => {
    const doors = town.objects.filter(item => item.door);
    const frames = town.objects.filter(item => / - doorway$/.test(item.name));
    assert.equal(doors.length, frames.length);
    assert.deepEqual(doors, townDoors(town.objects), 'town regeneration must preserve door placement and flags');
    assert.ok(doors.every(item => item.door.interactable), 'all homes must be accessible');
    for (let i = 0; i < frames.length; i++) {
        const frame = frames[i], door = doors[i];
        assert.equal(door.scale.y, frame.scale.y);
        assert.equal(door.scale.z, frame.scale.z);
        assert.equal(door.scale.x, door.scale.y);
        assert.equal(door.scale.x, door.scale.z);
        const frameObject = model(frame);
        const local = new THREE.Vector3(2 * frame.scale.y / frame.scale.x, 0.7, frame.mesh.includes('_Wide_') ? 0.5 : 0);
        const origin = frameObject.localToWorld(local);
        const direction = new THREE.Vector3(-1, 0, 0).transformDirection(frameObject.matrixWorld);
        const ray = new THREE.Raycaster(origin, direction, 0, frame.scale.y * 4);
        assert.equal(ray.intersectObject(frameObject, true).length, 0, `${frame.name}: probe must pass through the opening`);
        assert.ok(ray.intersectObject(model(door), true).length, `${door.name}: leaf must fill the opening`);
    }
});

test('town exterior stone panels face outward, including the recessed faces of L-shaped houses', () => {
    for (const house of townBuildings()) {
        const items = buildings.get(house.name);
        for (const item of items.filter(item => / - exterior .* panel /.test(item.name))) {
            const [, , , dx, dz] = item.name.match(/ - exterior \d+ (\d+) (\d+) (-?\d+) (-?\d+) panel /);
            const object = model(item);
            const outward = new THREE.Vector3(Number(dx), 0, Number(dz)).applyAxisAngle(new THREE.Vector3(0, 1, 0), house.angle);
            const stoneFace = new THREE.Vector3(1, 0, 0).transformDirection(object.matrixWorld);
            assert.ok(stoneFace.dot(outward) > 0.999, `inward-facing ${item.name}`);
        }
    }
});

test('generated house walls have no exposed seams around corners or facade inserts on any floor', () => {
    const examples = new Map(townBuildings().map(house => [house.plan.id, house]));
    for (const house of examples.values()) {
        const models = buildings.get(house.name).map(model);
        for (let floor = 0; floor < house.plan.floors; floor++) {
            const active = house.cells.filter(cell => cell.floors > floor);
            for (const cell of active) {
                for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    if (active.some(other => other.column === cell.column + dx && other.row === cell.row + dz)) continue;
                    for (const t of [-9.9, -6, -5.7, 0, 5.7, 6, 9.9]) {
                        const origin = new THREE.Vector3().copy(house.point(cell.x + dx * 13 + dz * t,
                            floor * 24 + 22, cell.z + dz * 13 + dx * t));
                        const direction = new THREE.Vector3(-dx, 0, -dz).applyAxisAngle(new THREE.Vector3(0, 1, 0), house.angle);
                        assert.ok(new THREE.Raycaster(origin, direction, 0, 6).intersectObjects(models, true).length,
                            `${house.name}: open exterior seam on floor ${floor}, cell ${cell.column},${cell.row}, offset ${t}`);
                    }
                }
            }
        }
    }
});

test('larger buildings and their roofs stay clear of streets and neighboring houses', () => {
    const houses = townBuildings().map(house => ({
        house, box: buildings.get(house.name).reduce((box, item) =>
            item.name.includes('entrance path') ? box : box.union(bounds(item)), new THREE.Box3())
    }));
    for (let index = 0; index < houses.length; index++) {
        const { house, box } = houses[index];
        for (const street of [-420, -300, -180, -60, 60, 180, 300, 420]) {
            assert.ok(!(box.min.z < street + 20 && box.max.z > street - 20), house.name);
        }
        for (const street of [-570, -190, 0, 190, 570]) {
            assert.ok(!(box.min.x < street + 20 && box.max.x > street - 20), house.name);
        }
        for (const other of houses.slice(index + 1)) {
            assert.ok(!horizontalOverlap(box, other.box), `${house.name} clips ${other.house.name}`);
        }
    }
});

test('street lamps use varied grounded timber bases aligned and overlapped with their uprights', () => {
    const lamps = town.objects.filter(item => item.mesh.endsWith('/Prop_Lamp_Street.obj'));
    assert.ok(lamps.length > 0);
    const variants = new Set();
    for (const lamp of lamps) {
        const base = town.objects.find(item => item.name === lamp.name + ' base');
        assert.ok(base, `${lamp.name}: missing timber base`);
        assert.match(base.mesh, /\/Stucco_Prop_Support_Pillar_[123]\.obj$/);
        variants.add(base.mesh);
        assert.equal(base.scale.x, base.scale.y, `${base.name}: timber must not be stretched`);
        assert.equal(base.scale.x, base.scale.z);
        const postBox = bounds(base);
        const lampObject = model(lamp);
        const lampBox = new THREE.Box3().setFromObject(lampObject);
        const nativeFoot = new THREE.Box3();
        lampObject.traverse(child => {
            if (!child.isMesh) return;
            const positions = child.geometry.attributes.position;
            for (let i = 0; i < positions.count; i++) {
                const vertex = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld);
                if (vertex.y < lampBox.min.y + 0.001) nativeFoot.expandByPoint(vertex);
            }
        });
        const footCenter = nativeFoot.getCenter(new THREE.Vector3());
        const postCenter = postBox.getCenter(new THREE.Vector3());
        assert.ok(Math.hypot(footCenter.x - postCenter.x, footCenter.z - postCenter.z) < 0.001,
            `${lamp.name}: timber is not centered under the upright`);
        assert.ok(postBox.min.y <= 0 && postBox.max.y > 0, `${base.name}: base must reach the ground`);
        const overlap = postBox.max.y - lampBox.min.y;
        assert.ok(overlap > 0 && overlap < postBox.getSize(new THREE.Vector3()).y * 0.1,
            `${lamp.name}: lamp must join the timber without a gap or excessive overlap`);
        const lampHeight = lampBox.getSize(new THREE.Vector3()).y;
        assert.ok(lampBox.max.y - postBox.min.y > lampHeight * 1.5, `${lamp.name}: assembly must be taller`);
    }
    assert.equal(variants.size, 3, 'use all three village timber-pillar variants');
});

test('all street-lamp bases stand on dirt, clear of stone paving and surrounding objects', () => {
    const records = town.objects.map(item => ({ item, box: bounds(item) }));
    const ground = records.find(record => record.item.name === 'Town ground').box;
    const stone = records.filter(record =>
        /\/(?:(?:Cobblestone|Stone)_Floor_|Hilly_Prop_Rock_|Cliff_)/.test(record.item.mesh));
    const lamps = records.filter(record => record.item.mesh.endsWith('/Prop_Lamp_Street.obj'));
    assert.ok(lamps.length > 0);
    for (const lamp of lamps) {
        const base = records.find(record => record.item.name === lamp.item.name + ' base');
        assert.ok(base, `${lamp.item.name}: missing timber base`);
        const footprint = base.box.clone().expandByScalar(0.5);
        assert.ok(base.box.min.x >= ground.min.x && base.box.max.x <= ground.max.x &&
            base.box.min.z >= ground.min.z && base.box.max.z <= ground.max.z,
        `${lamp.item.name}: must stand within the dirt ground`);
        assert.ok(!stone.some(record => horizontalOverlap(footprint, record.box)),
            `${lamp.item.name}: timber base must clear cobblestone and stone by half a unit`);
        for (const other of records) {
            if (other === lamp || other === base || other.box === ground) continue;
            for (const part of [base, lamp]) {
                const overlap = part.box.clone().intersect(other.box).getSize(new THREE.Vector3());
                assert.ok(Math.min(overlap.x, overlap.y, overlap.z) < 0.001,
                    `${lamp.item.name}: must not intersect ${other.item.name}`);
            }
        }
    }
});

test('lamp placement repairs a paved assembly without moving other objects and is idempotent', () => {
    const objects = structuredClone(town.objects);
    const lamp = objects.find(item => item.mesh.endsWith('/Prop_Lamp_Street.obj'));
    const base = objects.find(item => item.name === lamp.name + ' base');
    const dzToRoad = -60 - bounds(base).getCenter(new THREE.Vector3()).z;
    for (const part of [lamp, base]) part.position.z += dzToRoad;
    const before = structuredClone(objects);
    const result = arrangeTownLamps(objects, bounds);
    assert.equal(result.moved, 1);
    const dz = lamp.position.z - before.find(item => item.name === lamp.name).position.z;
    assert.ok(Math.abs(dz) > 0.1);
    for (let index = 0; index < objects.length; index++) {
        const item = objects[index], original = before[index];
        if (item === lamp || item === base) {
            assert.deepEqual({ ...item, position: original.position }, original);
            assert.equal(item.position.y, original.position.y);
            assert.ok(Math.abs(item.position.z - original.position.z - dz) < 1e-6);
        } else assert.deepEqual(item, original);
    }
    const placed = structuredClone(objects);
    assert.equal(arrangeTownLamps(objects, bounds).moved, 0);
    assert.deepEqual(objects, placed);
});

test('market canopy underside frames sit on the posts with the fabric draped below', () => {
    const names = new Set(town.objects.filter(item => isTownMarket(item) && item.name.includes('canopy'))
        .map(item => item.name.split(' canopy')[0]));
    for (const name of names) {
        const canopies = town.objects.filter(item => item.name.startsWith(name + ' canopy'));
        assert.ok(canopies.length > 0);
        const roofs = canopies.map(model);
        const roofBox = new THREE.Box3();
        const frame = [];
        for (const roof of roofs) {
            roofBox.expandByObject(roof);
            roof.traverse(child => {
                if (child.isMesh && child.material.name === 'Wood_Dark') frame.push(child);
            });
        }
        const center = roofBox.getCenter(new THREE.Vector3());
        const posts = town.objects.filter(item => item.name.startsWith(name + ' post '));
        assert.ok(posts.length > 0, `${name}: missing supports`);
        for (const post of posts) {
            const postBox = bounds(post);
            const top = postBox.getCenter(new THREE.Vector3()).setY(postBox.max.y);
            const probe = top.clone().lerp(center.clone().setY(top.y), 0.02);
            probe.y -= 0.01;
            const ray = new THREE.Raycaster(probe, new THREE.Vector3(0, 1, 0), 0, post.scale.y * 0.05);
            const [hit] = ray.intersectObjects(frame);
            assert.ok(hit && Math.abs(hit.point.y - top.y) < post.scale.y * 0.01,
                `${post.name}: post top must meet the canopy's underside frame`);
            assert.ok(top.y - roofBox.min.y > roofBox.getSize(new THREE.Vector3()).y * 0.5,
                `${name}: most of the fabric must hang below the post tops`);
        }
    }
});

test('single market stalls open toward the street rather than showing a curtain to it', () => {
    for (const side of ['West', 'East']) {
        const canopy = town.objects.find(item => item.name === side + ' market canopy');
        const canvas = curtains([canopy]);
        const center = new THREE.Vector3(canopy.position.x, 10, canopy.position.z);
        const origin = new THREE.Vector3(0, 10, center.z);
        const direction = center.clone().sub(origin);
        assert.equal(new THREE.Raycaster(origin, direction.clone().normalize(), 0, direction.length())
            .intersectObjects(canvas).length, 0, `${side}: street-facing side must be open`);
        const behind = center.clone().add(new THREE.Vector3(Math.sign(center.x) * 10, 0, 0));
        assert.ok(new THREE.Raycaster(behind, center.clone().sub(behind).normalize(), 0, 10)
            .intersectObjects(canvas).length, `${side}: rear curtain must face away from the street`);
    }
});

test('complete market assemblies stand on dirt, clear of road tiles and surrounding foliage', () => {
    const market = town.objects.filter(isTownMarket);
    const roads = town.objects.filter(item => item.name.includes('tile')).map(bounds);
    const footprints = market.map(item => bounds(item).expandByScalar(1));
    for (const item of market) {
        const box = bounds(item);
        assert.ok(!roads.some(road => horizontalOverlap(box, road)), `${item.name}: must not overhang cobblestone`);
    }
    for (const item of town.objects.filter(item => /^(Foliage |Clutter )/.test(item.name))) {
        const box = bounds(item);
        assert.ok(!footprints.some(area => horizontalOverlap(box, area)), `${item.name}: market space must remain clear`);
    }
});

test('market stalls do not clip houses and merchandise stays clear of the support posts', () => {
    const market = town.objects.filter(isTownMarket);
    const houseParts = town.objects.filter(item => item.name.includes(' - ')).map(item => ({ name: item.name, box: bounds(item) }));
    function penetrates(a, b) {
        const size = a.clone().intersect(b).getSize(new THREE.Vector3());
        return Math.min(size.x, size.y, size.z) > 0.01;
    }
    for (const item of market) {
        const box = bounds(item);
        assert.ok(!houseParts.some(part => penetrates(box, part.box)), `${item.name}: must not clip a house`);
        if (!/crate|barrel/.test(item.name)) continue;
        const prefix = item.name.split(/ crate| barrel/)[0];
        const posts = market.filter(post => post.name.startsWith(prefix + ' post '));
        assert.ok(!posts.some(post => penetrates(box, bounds(post))), `${item.name}: merchandise must not clip a post`);
    }
});

test('district markets supplement the central square and barrels and crates are sized to the player', () => {
    const canopies = town.objects.filter(item => isTownMarket(item) && item.name.includes('canopy'));
    assert.equal(canopies.length, 28);
    for (const square of marketSquares()) {
        assert.equal(canopies.filter(item => Math.abs(item.position.x - square.x) <= 21 && item.position.z === square.z).length, 3);
    }
    const clutter = town.objects.filter(item => item.name.startsWith('Clutter '));
    assert.ok(clutter.length >= 350, 'add substantially more than the original 196 clutter props');
    for (const item of town.objects.filter(item => /\/Prop_(?:Barrel|Crate)_/.test(item.mesh))) {
        const size = bounds(item).getSize(new THREE.Vector3());
        assert.ok(size.y >= 5.9 && size.y <= 8.5, `${item.name}: expected waist/chest-sized supplies, got ${size.y}`);
        assert.equal(item.scale.x, item.scale.y);
        assert.equal(item.scale.z, item.scale.y);
    }
});

test('the north market stall joins two unscaled bays with an open interior and faces the street and well', () => {
    const canopies = town.objects.filter(item => item.name.startsWith('North market canopy'));
    assert.equal(canopies.length, 2);
    const canvas = curtains(canopies);
    const centers = canopies.map(item => new THREE.Vector3().copy(item.position).setY(10));
    const between = centers[1].clone().sub(centers[0]);
    assert.equal(between.length(), canopies[0].scale.x, 'adjacent bays must meet edge-to-edge');
    assert.ok(canopies.every(item => item.scale.x === item.scale.y && item.scale.x === item.scale.z));
    assert.equal(new THREE.Raycaster(centers[0], between.clone().normalize(), 0, between.length())
        .intersectObjects(canvas).length, 0, 'no curtain may divide the interior');
    const well = town.objects.find(item => item.name === 'Central well');
    const wellCenter = bounds(well).getCenter(new THREE.Vector3());
    assert.ok(canopies.every(item => item.position.z < well.position.z));
    for (const center of centers) {
        for (const origin of [new THREE.Vector3(0, center.y, center.z), wellCenter.clone().setY(center.y)]) {
            const direction = center.clone().sub(origin);
            assert.equal(new THREE.Raycaster(origin, direction.clone().normalize(), 0, direction.length())
                .intersectObjects(canvas).length, 0, 'stall opening must face the street and well');
        }
    }
});

test('expanded town covers sixteen times the land area and develops all sixteen districts', () => {
    const ground = bounds(town.objects.find(item => item.name === 'Town ground')).getSize(new THREE.Vector3());
    assert.equal(ground.x, 380 * 4);
    assert.equal(ground.z, 260 * 4);
    const sectors = new Set();
    for (const items of buildings.values()) {
        const point = center(items);
        sectors.add(Math.floor((point.x + 760) / 380) + ',' + Math.floor((point.z + 520) / 260));
    }
    assert.equal(sectors.size, 16);
});

test('expanded cobblestone streets are uniformly tiled, unique, and connected', () => {
    const cells = new Set();
    for (const item of town.objects.filter(item => item.name.includes('tile'))) {
        assert.equal(item.scale.x, item.scale.y);
        assert.equal(item.scale.x, item.scale.z);
        const point = bounds(item).getCenter(new THREE.Vector3());
        const key = Math.round(point.x) + ',' + Math.round(point.z);
        assert.ok(!cells.has(key), `${item.name}: duplicate road tile`);
        cells.add(key);
    }
    const remaining = new Set(cells);
    const queue = [remaining.values().next().value];
    remaining.delete(queue[0]);
    for (let i = 0; i < queue.length; i++) {
        const [x, z] = queue[i].split(',').map(Number);
        for (const [dx, dz] of [[10, 0], [-10, 0], [0, 10], [0, -10]]) {
            const key = (x + dx) + ',' + (z + dz);
            if (remaining.delete(key)) queue.push(key);
        }
    }
    assert.equal(remaining.size, 0, 'every street must connect to the original center');
});

test('gardens and clutter leave road corridors clear and border rocks leave road exits open', () => {
    const horizontal = [-420, -300, -180, -60, 60, 180, 300, 420];
    const vertical = [-570, -190, 0, 190, 570];
    const plants = new Set(), clutter = new Set(), border = new Set();
    for (const item of town.objects) {
        if (/^(Foliage |Clutter )/.test(item.name)) {
            const box = bounds(item);
            assert.ok(!horizontal.some(z => box.min.z < z + 20 && box.max.z > z - 20), item.name);
            assert.ok(!vertical.some(x => box.min.x < x + 20 && box.max.x > x - 20), item.name);
            (item.name.startsWith('Foliage ') ? plants : clutter).add(item.mesh);
        }
        if (item.name.startsWith('Border ')) {
            const box = bounds(item), point = box.getCenter(new THREE.Vector3());
            border.add(item.mesh);
            const roads = Math.abs(point.x) > 730 ? horizontal : vertical;
            const min = Math.abs(point.x) > 730 ? box.min.z : box.min.x;
            const max = Math.abs(point.x) > 730 ? box.max.z : box.max.x;
            assert.ok(!roads.some(road => min < road + 20 && max > road - 20), item.name);
        }
    }
    assert.ok(plants.size > 15 && clutter.size > 8 && border.size >= 5, 'use a varied asset palette');
});
