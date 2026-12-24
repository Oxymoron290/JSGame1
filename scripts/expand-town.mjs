import { readFileSync, writeFileSync } from 'node:fs';
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { townDoors } from './town-doors.mjs';
import { arrangeTownMarket, isTownMarket, townMarket } from './town-market.mjs';
import { arrangeTownLamps } from './town-lamps.mjs';

const file = new URL('../public/entities/town.json', import.meta.url);
const scene = JSON.parse(readFileSync(file, 'utf8'));
const village = 'assets/FertileSoil/modular_village/';
const terrain = 'assets/FertileSoil/modular_terrain/';
const villageMaterial = village + 'Materials_Modular_Village.mtl';
const terrainMaterial = terrain + 'Materials_Modular_Terrain.mtl';
const generated = /^(Expansion |Foliage |Clutter |Border |North market |Door: )/;
const core = scene.objects.filter(item => !generated.test(item.name) && !isTownMarket(item));
const objects = [...core];
const boxes = new Map();
const matrix = new Matrix4();
const up = new Vector3(0, 1, 0);
const horizontal = [-420, -300, -180, -60, 60, 180, 300, 420];
const vertical = [-570, -190, 0, 190, 570];
const round = value => Number(value.toFixed(6));
let seed = 90731;
function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
}
function choose(items) { return items[Math.floor(random() * items.length)]; }
function localBox(mesh) {
    if (!boxes.has(mesh)) {
        const model = new OBJLoader().parse(readFileSync(new URL('../public/' + mesh, import.meta.url), 'utf8'));
        boxes.set(mesh, new Box3().setFromObject(model));
    }
    return boxes.get(mesh);
}
function bounds(item) {
    matrix.compose(new Vector3().copy(item.position),
        new Quaternion().setFromAxisAngle(up, item.rotation.y), new Vector3().copy(item.scale));
    return localBox(item.mesh).clone().applyMatrix4(matrix);
}
function entity(name, mesh, x, y, z, scale, angle = 0) {
    return {
        name, position: { x: round(x), y: round(y), z: round(z) },
        scale: { x: scale, y: scale, z: scale }, rotation: { x: 0, y: angle, z: 0 },
        mesh, material: mesh.startsWith(terrain) ? terrainMaterial : villageMaterial
    };
}
function centered(name, mesh, x, z, scale, angle = 0, buried = 0) {
    const item = entity(name, mesh, 0, 0, 0, scale, angle);
    const box = bounds(item), center = box.getCenter(new Vector3());
    item.position = { x: round(x - center.x), y: round(-box.min.y - buried), z: round(z - center.z) };
    return item;
}

if (process.argv.includes('--lamps-only')) {
    const result = arrangeTownLamps(scene.objects, bounds);
    writeFileSync(file, JSON.stringify(scene, null, 2) + '\n');
    console.log(`Checked ${result.checked} street lamps; moved ${result.moved} to nearby dirt (up to ${result.maxDistance} units).`);
    process.exit(0);
}

if (process.argv.includes('--market-only')) {
    scene.objects = arrangeTownMarket(scene.objects, bounds);
    writeFileSync(file, JSON.stringify(scene, null, 2) + '\n');
    console.log('Placed market stalls on the dirt verges and cleared their footprints.');
    process.exit(0);
}

const ground = core.find(item => item.name === 'Town ground');
ground.position.x = 760;
ground.scale.x = 1520;
ground.scale.z = 1040;
objects.push(...townMarket());

const roadCells = new Set(core.filter(item => item.name.includes('tile')).map(item => {
    const center = bounds(item).getCenter(new Vector3());
    return round(center.x) + ',' + round(center.z);
}));
const tileMesh = village + 'Cobblestone_Floor_1.obj';
for (let x = -715; x <= 715; x += 10) {
    for (let z = -475; z <= 475; z += 10) {
        if (!horizontal.some(road => Math.abs(z - road) < 20) && !vertical.some(road => Math.abs(x - road) < 20)) continue;
        const key = x + ',' + z;
        if (roadCells.has(key)) continue;
        const item = centered(`Expansion road tile ${x} ${z}`, tileMesh, x, z, 5, Math.floor(random() * 4) * Math.PI / 2);
        item.position.y = 0.02;
        objects.push(item);
        roadCells.add(key);
    }
}

const lamps = core.filter(item => item.mesh.endsWith('/Prop_Lamp_Street.obj'));
let lampIndex = 0;
for (const street of horizontal) {
    for (const side of [-1, 1]) {
        const sources = lamps.filter(item => (item.rotation.y === 0 ? 1 : -1) === side);
        for (let x = -675; x <= 675; x += 90) {
            if (Math.abs(street) === 60 && Math.abs(x) < 180) continue;
            if (vertical.some(avenue => Math.abs(x - avenue) < 30)) continue;
            const source = sources[lampIndex++ % sources.length];
            const base = core.find(item => item.name === source.name + ' base');
            const name = `Expansion street lamp ${street} ${x} ${side}`;
            for (const item of [base, source]) {
                objects.push({
                    ...structuredClone(item), name: item === source ? name : name + ' base',
                    position: { x: round(item.position.x + x - source.position.x), y: item.position.y,
                        z: round(item.position.z + street + side * 18 - source.position.z) }
                });
            }
        }
    }
}

const templates = new Map();
for (const item of core) {
    const [name, role] = item.name.split(' - ');
    if (!role) continue;
    if (!templates.has(name)) templates.set(name, []);
    templates.get(name).push(item);
}
function houseCenter(items) {
    const roofs = items.filter(item => / - (front|back) roof /.test(item.name));
    return roofs.reduce((sum, item) => sum.add(item.position), new Vector3()).divideScalar(roofs.length);
}
const houses = [...templates].map(([name, items]) => ({ name, items, center: houseCenter(items) }));
const reservations = [];
const occupied = new Map();
function reserve(box) {
    const index = reservations.push(box) - 1;
    for (let x = Math.floor(box.min.x / 32); x <= Math.floor(box.max.x / 32); x++) {
        for (let z = Math.floor(box.min.z / 32); z <= Math.floor(box.max.z / 32); z++) {
            const key = x + ',' + z;
            if (!occupied.has(key)) occupied.set(key, []);
            occupied.get(key).push(index);
        }
    }
}
function reserveHouse(items) {
    const box = new Box3();
    for (const item of items) box.union(bounds(item));
    reserve(box.expandByScalar(2));
    const door = items.find(item => item.name.endsWith(' - doorway'));
    const front = new Vector3(Math.cos(door.rotation.y), 0, -Math.sin(door.rotation.y));
    const center = new Vector3().copy(door.position).addScaledVector(front, door.scale.x * 0.5 + 4);
    reserve(new Box3().setFromCenterAndSize(center, new Vector3(6, 40, 10)));
}
for (const house of houses) reserveHouse(house.items);
let houseIndex = 0;
for (const street of horizontal) {
    for (const side of [-1, 1]) {
        const candidates = houses.filter(house => Math.sign(Math.sin(house.items[0].rotation.y)) === side);
        for (const sign of [-1, 1]) {
            for (let distance = 40; distance <= 690; distance += 50) {
                const x = sign * distance, z = street + side * 38;
                if (vertical.some(road => Math.abs(x - road) < 38)) continue;
                if (Math.abs(street) === 60 && Math.abs(x) <= 140) continue;
                const source = candidates[houseIndex++ % candidates.length];
                const name = `Expansion district ${street} ${side} ${x}`;
                const items = source.items.map(item => ({
                    ...structuredClone(item), name: name + ' - ' + item.name.split(' - ')[1],
                    position: { x: round(item.position.x + x - source.center.x), y: item.position.y,
                        z: round(item.position.z + z - source.center.z) }
                }));
                objects.push(...items);
                reserveHouse(items);
                houses.push({ name, items, center: new Vector3(x, 0, z) });
            }
        }
    }
}

for (const canopy of objects.filter(item => isTownMarket(item) && item.name.includes('canopy'))) {
    reserve(bounds(canopy).expandByScalar(1));
}

function free(item, margin = 0) {
    const box = bounds(item).expandByScalar(margin);
    if (box.min.x < -722 || box.max.x > 722 || box.min.z < -480 || box.max.z > 480) return false;
    if (horizontal.some(z => box.min.z < z + 22 && box.max.z > z - 22)) return false;
    if (vertical.some(x => box.min.x < x + 22 && box.max.x > x - 22)) return false;
    const seen = new Set();
    for (let x = Math.floor(box.min.x / 32); x <= Math.floor(box.max.x / 32); x++) {
        for (let z = Math.floor(box.min.z / 32); z <= Math.floor(box.max.z / 32); z++) {
            for (const index of occupied.get(x + ',' + z) || []) {
                if (seen.has(index)) continue;
                seen.add(index);
                const obstacle = reservations[index];
                if (box.min.x < obstacle.max.x && box.max.x > obstacle.min.x &&
                    box.min.z < obstacle.max.z && box.max.z > obstacle.min.z) return false;
            }
        }
    }
    return true;
}
let foliage = 0, clutter = 0;
const trees = ['Oak_1', 'Oak_2', 'Oak_3', 'Pine_1', 'Pine_2', 'Cedar_1', 'Cedar_2'];
const flowers = ['Daisy', 'Lily_Blue', 'Lily_Pink', 'Rose', 'Sunflower', 'Tulip'];
function plant(mesh, x, z, scale) {
    const item = centered('Foliage ' + (++foliage), terrain + mesh + '.obj', x, z, scale, Math.floor(random() * 4) * Math.PI / 2, 0.02);
    if (!free(item, 0.5)) { foliage--; return; }
    objects.push(item);
    reserve(bounds(item).expandByScalar(0.5));
}
for (const house of houses) {
    const door = house.items[0];
    const side = Math.sign(Math.sin(door.rotation.y));
    const scale = door.scale.x;
    plant('Hilly_Prop_Tree_' + choose(trees), house.center.x, house.center.z + side * (scale + 11), choose([5, 6, 7]));
    for (const sign of [-1, 1]) {
        const x = house.center.x + sign * (scale + 6);
        plant('Hilly_Prop_Bush_' + choose([1, 2, 3, 4]), x, house.center.z, choose([2, 3]));
        for (let i = 0; i < 3; i++) {
            plant('Hilly_Prop_Flower_' + choose(flowers), x + (random() - 0.5) * 5,
                house.center.z + (i - 1) * 2.5, choose([2, 3]));
        }
    }
}
for (let x = -700; x <= 700; x += 16) {
    for (let z = -464; z <= 464; z += 16) {
        if (random() > 0.65) continue;
        const mesh = random() < 0.18 ? 'Hilly_Prop_Bush_' + choose([1, 2, 3, 4]) :
            'Hilly_Prop_Grass_Clump_' + choose([1, 2, 3, 4]);
        plant(mesh, x + (random() - 0.5) * 8, z + (random() - 0.5) * 8, choose([3, 4]));
    }
}
const debris = [
    [village + 'Prop_Crate_1.obj', [3.5, 4]], [village + 'Prop_Crate_1_Open.obj', [3.5]],
    [village + 'Prop_Barrel_1.obj', [4, 5]], [village + 'Prop_Barrel_2.obj', [4, 5]],
    [village + 'Prop_Cart_1.obj', [4]], [village + 'Prop_Hay_1.obj', [4]],
    [terrain + 'Hilly_Prop_Camp_Wood_Pile.obj', [4, 5]], [terrain + 'Hilly_Prop_Stump.obj', [3, 4]],
    ...[1, 2, 3].map(i => [terrain + `Hilly_Prop_Branch_${i}.obj`, [3, 4]]),
    ...[1, 2, 3, 4].map(i => [terrain + `Hilly_Prop_Rock_${i}.obj`, [3, 4]])
];
for (const house of houses) {
    for (let i = 0; i < 3; i++) {
        const [mesh, scales] = choose(debris);
        const item = centered('Clutter ' + (++clutter), mesh,
            house.center.x + choose([-1, 1]) * (house.items[0].scale.x + 5),
            house.center.z + (random() - 0.5) * 14, choose(scales), Math.floor(random() * 4) * Math.PI / 2);
        if (!free(item, 0.25)) { clutter--; continue; }
        objects.push(item);
        reserve(bounds(item).expandByScalar(0.5));
    }
}

let border = 0;
for (const axis of ['x', 'z']) {
    const length = axis === 'x' ? 1000 : 1480;
    for (const sign of [-1, 1]) {
        for (let along = -length / 2 + 16; along < length / 2; along += 24) {
            const gates = axis === 'x' ? horizontal : vertical;
            if (gates.some(gate => Math.abs(along - gate) < 48)) continue;
            const cliff = random() < 0.4;
            const mesh = terrain + (cliff ? 'Cliff_Terrain_Side_Top.obj' : `Shared_Prop_Boulder_${choose([1, 2, 3, 4, 5])}.obj`);
            const scale = choose(cliff ? [20, 24, 28] : [16, 20, 24]);
            const angle = axis === 'x' ? (sign > 0 ? Math.PI : 0) : (sign > 0 ? Math.PI / 2 : -Math.PI / 2);
            objects.push(centered('Border ' + (++border), mesh,
                axis === 'x' ? sign * 743 : along, axis === 'z' ? sign * 503 : along, scale,
                cliff ? angle : Math.floor(random() * 4) * Math.PI / 2, cliff ? 1 : 2));
        }
    }
}

objects.push(...townDoors(objects));
arrangeTownLamps(objects, bounds);

const names = new Set();
for (const item of objects) {
    if (names.has(item.name)) throw new Error('Duplicate object: ' + item.name);
    names.add(item.name);
}
scene.objects = objects;
writeFileSync(file, JSON.stringify(scene, null, 2) + '\n');
console.log(`Expanded town: 1520 × 1040; ${houses.length} buildings, ${roadCells.size} road tiles, ` +
    `${foliage} plants, ${clutter} clutter props, ${border} border rocks/cliffs; ${objects.length} objects.`);
