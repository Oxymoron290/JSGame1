import { CatmullRomCurve3, Vector3 } from 'three';
import { forestTerrain } from './forest-terrain.mjs';
import { forestGround, forestRiverOffset, forestWaterHeight } from './forest-ground.mjs';

export const forestAssets = 'assets/generated/countryside-forest/';
export const forestLength = 8000;
export const round = value => Number(value.toFixed(6)) || 0;
export const vector = (x, y, z) => ({ x: round(x), y: round(y), z: round(z) });
export function forestRoute() {
    const controls = [[0, 0], [0, -160], [100, -480], [230, -880], [90, -1280],
        [-170, -1680], [-240, -2080], [-50, -2480], [180, -2880], [250, -3280],
        [80, -3680], [-190, -4080], [-250, -4480], [-30, -4880], [190, -5280],
        [230, -5680], [70, -6080], [-90, -6480], [-90, -6800], [-90, -7000]];
    let curve = new CatmullRomCurve3(controls.map(([x, z]) => new Vector3(x, 0, z)));
    curve.arcLengthDivisions = 8000;
    const factor = forestLength / curve.getLength();
    curve = new CatmullRomCurve3(curve.points.map(point => point.multiplyScalar(factor)));
    curve.arcLengthDivisions = 8000;
    return Array.from({ length: 1001 }, (_, index) => {
        const s = index * 8, p = curve.getPointAt(s / forestLength), t = curve.getTangentAt(s / forestLength);
        return { s, x: p.x, z: p.z, nx: -t.z, nz: t.x,
            width: 22 + 2 * Math.sin(s / 137),
            riverOffset: forestRiverOffset(s, 44 + 8 * Math.sin(s / 185)),
            riverWidth: 44 + 8 * Math.sin(s / 185), waterY: forestWaterHeight(s) };
    });
}

export function forestLayout() {
    const route = forestRoute(), objects = [], chunks = [], clearings = [], footprints = [];
    const terrainAssets = 'assets/FertileSoil/modular_terrain/';
    let seed = 261224;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    function add(name, mesh, position, scale = vector(1, 1, 1), yaw = 0, extra = {}) {
        const native = !mesh.startsWith(forestAssets);
        const item = { name, mesh, material: native ? terrainAssets + 'Materials_Modular_Terrain.mtl' :
            forestAssets + 'forest.mtl', position, scale, rotation: vector(0, yaw, 0), ...extra };
        objects.push(item);
        return item;
    }
    for (let index = 0; index < 12; index++) {
        const p = route[Math.round((index + 1) * 1000 / 13)], side = index % 2 ? 1 : -1;
        const radius = [26, 32, 28, 35][index % 4], offset = side === 1 ? 64 + radius / 3 : 86 + radius;
        const clearing = { id: index + 1, s: p.s, side, radius, x: p.x + p.nx * offset * side,
            z: p.z + p.nz * offset * side, entrance: { x: p.x, z: p.z }, spurWidth: 18 };
        clearings.push(clearing);
        const name = 'Forest clearing ' + String(index + 1).padStart(2, '0');
        if (index !== 5) add(name + ' ground', forestAssets + 'clearing.obj', vector(clearing.x, 0.65, clearing.z),
            vector(radius, 1, radius), 0, { footstepSurface: 'dirt' });
        add(name + ' approach', forestAssets + 'spur.obj',
            vector((p.x + clearing.x) / 2, 0.62, (p.z + clearing.z) / 2),
            vector(18, 1, offset), Math.atan2(clearing.x - p.x, clearing.z - p.z), { footstepSurface: 'dirt' });
    }
    function distance(x, z, a, b) {
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
    }
    const cells = new Map(), cellSize = 64;
    for (let i = 0; i < route.length - 1; i++) {
        const a = route[i], b = route[i + 1];
        for (let x = Math.floor(Math.min(a.x, b.x) / cellSize); x <= Math.floor(Math.max(a.x, b.x) / cellSize); x++) {
            for (let z = Math.floor(Math.min(a.z, b.z) / cellSize); z <= Math.floor(Math.max(a.z, b.z) / cellSize); z++) {
                const key = x + ',' + z;
                if (!cells.has(key)) cells.set(key, []);
                cells.get(key).push(i);
            }
        }
    }
    function corridorClear(x, z, radius) {
        const reach = 20 + radius, seen = new Set();
        for (let gx = Math.floor((x - reach) / cellSize); gx <= Math.floor((x + reach) / cellSize); gx++) {
            for (let gz = Math.floor((z - reach) / cellSize); gz <= Math.floor((z + reach) / cellSize); gz++) {
                for (const index of cells.get(gx + ',' + gz) || []) {
                    if (seen.has(index)) continue;
                    seen.add(index);
                    const a = route[index], b = route[index + 1];
                    if (distance(x, z, a, b) < radius + Math.max(a.width, b.width) / 2 + 4) return false;
                }
            }
        }
        for (const c of clearings) {
            if (Math.hypot(x - c.x, z - c.z) < radius + c.radius + 4 ||
                distance(x, z, c.entrance, c) < radius + c.spurWidth / 2 + 4) return false;
        }
        for (const p of [route[0], route.at(-1)]) {
            if (Math.hypot(x - p.x, z - p.z) < radius + 35) return false;
        }
        return true;
    }
    for (let i = 0; i < route.length - 1; i += 16) {
        const points = route.slice(i, Math.min(i + 17, route.length)), origin = points[0];
        const id = String(chunks.length).padStart(3, '0');
        chunks.push({ id, points, origin });
        add('Forest trail ' + id, forestAssets + 'trail-' + id + '.obj', vector(origin.x, 0.6, origin.z),
            undefined, 0, { footstepSurface: 'dirt' });
        add('Forest stream ' + id, forestAssets + 'stream-' + id + '.obj', vector(origin.x, 0, origin.z),
            undefined, 0, { motion: { type: 'flow', speed: -0.07 }, collision: false });
    }
    for (const [name, p] of [['start', route[0]], ['finish', route.at(-1)]]) {
        add('Forest trail ' + name, forestAssets + 'clearing.obj', vector(p.x, 0.65, p.z),
            vector(32, 1, 32), 0, { footstepSurface: 'dirt' });
    }
    const terrain = forestTerrain(route, clearings, add);
    const bounds = terrain.bounds;
    const ground = forestGround(route, clearings), groundTiles = [];
    for (let x = bounds.minX; x < bounds.maxX; x += 128) {
        for (let z = bounds.minZ; z < bounds.maxZ; z += 128) {
            if (ground.needsTile(x, z)) {
                const id = String(groundTiles.length).padStart(4, '0');
                groundTiles.push({ id, x, z });
                add(`Forest ground ${x} ${z}`, forestAssets + 'ground-' + id + '.obj',
                    vector(x + 64, 0, z + 64), undefined, 0, { footstepSurface: 'dirt' });
            } else {
                add(`Forest ground ${x} ${z}`, terrainAssets + 'Hilly_Terrain_Grass_Floor.obj',
                    vector(x + 64, -25.4, z + 64), vector(128, 128, 128), 0, { footstepSurface: 'dirt' });
            }
        }
    }
    let serial = 0;
    function plant(mesh, x, z, unit, radius) {
        if (!corridorClear(x, z, radius) || !terrain.contains(x, z, radius + 4) ||
            !terrain.mill.clear(x, z, radius + 4)) return;
        const item = add('Forest foliage ' + ++serial + ' ' + mesh, terrainAssets + mesh + '.obj',
            vector(x, ground.heightAt(x, z), z), vector(unit, unit, unit), random() * Math.PI * 2);
        footprints.push({ name: item.name, x, z, radius });
    }
    const trees = ['Cedar_1', 'Cedar_2', 'Oak_1', 'Oak_2', 'Oak_3', 'Pine_1', 'Pine_2', 'Pine_3'];
    for (let index = 0; index < route.length; index += 2) {
        const p = route[index];
        for (let row = 0; row < 6; row++) {
            const offset = p.width / 2 + 30 + row * 40 + random() * 28, along = (random() - 0.5) * 22;
            const x = p.x - p.nx * offset - p.nz * along, z = p.z - p.nz * offset + p.nx * along;
            const unit = 7 + random() * 6;
            plant('Hilly_Prop_Tree_' + trees[Math.floor(random() * trees.length)], x, z, unit, unit * 1.8);
        }
        for (const side of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
                const offset = 20 + random() * (side === 1 ? 74 : 150), along = (random() - 0.5) * 22;
                const unit = 1.5 + random() * 1.5;
                plant('Hilly_Prop_Grass_Clump_' + (1 + Math.floor(random() * 4)),
                    p.x + p.nx * offset * side - p.nz * along, p.z + p.nz * offset * side + p.nx * along,
                    unit, unit * 1.2);
            }
        }
    }
    const riverTrees = [];
    let riverSeed = 781241;
    const riverRandom = () => ((riverSeed = (Math.imul(riverSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let index = 8; index < route.length - 8; index += 4) {
        if (riverRandom() > 0.7) continue;
        const p = route[index], offset = 48 + riverRandom() * 44, along = (riverRandom() - 0.5) * 16;
        const unit = 5 + riverRandom() * 3, first = objects.length;
        plant('Hilly_Prop_Tree_' + trees[Math.floor(riverRandom() * trees.length)],
            p.x + p.nx * offset - p.nz * along, p.z + p.nz * offset + p.nx * along, unit, unit * 1.8);
        if (objects.length > first) {
            objects.at(-1).name = objects.at(-1).name.replace('Forest foliage', 'Forest riverside tree');
            footprints.at(-1).name = objects.at(-1).name;
            riverTrees.push(objects.at(-1));
        }
    }
    const scene = {
        skybox: { type: 'sky', parameters: { exposure: 0.1, cloudCoverage: 0.35, cloudDensity: 0.35 },
            timeOfDay: { mode: 'cycle', duration: 240, startHour: 6, stars: true } },
        lighting: { skyColor: '#d9e6e2', groundColor: '#536345', ambientIntensity: 7,
            sunColor: '#fff1d5', sunIntensity: 6.25, localIntensity: 3.5 },
        arrivals: {
            start: { position: vector(0, 0.65, 0), yaw: 0 },
            fromDesert: terrain.far.arrival,
            futureCave: terrain.near.arrival
        },
        gates: [{ id: 'enter-desert-cave', ...terrain.far.gate,
            destination: { scene: 'entities/countryside_desert.json', arrival: 'fromCave' } }],
        objects
    };
    return { scene, route, chunks, clearings, footprints, terrain, corridorClear, riverTrees,
        groundTiles, ground };
}
