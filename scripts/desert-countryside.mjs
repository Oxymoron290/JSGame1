import { CatmullRomCurve3, Vector3 } from 'three';
import { desertCityGateway } from './desert-city-gateway.mjs';

export const desertAssets = 'assets/generated/countryside-desert/';
export const routeLength = 8000;
const round = value => Number(value.toFixed(6)) || 0;
export function desertRoute() {
    const controls = [[0, 0], [0, -120], [180, -420], [350, -780], [-120, -1140],
        [-330, -1500], [80, -1830], [390, -2220], [40, -2580], [-290, -2940],
        [-170, -3300], [310, -3670], [400, -4050], [-60, -4430], [-340, -4780],
        [-50, -5160], [270, -5520], [160, -5920], [-240, -6290], [-260, -6660]];
    let curve = new CatmullRomCurve3(controls.map(([x, z]) => new Vector3(x, 0, z)));
    curve.arcLengthDivisions = 8000;
    const factor = routeLength / curve.getLength();
    curve = new CatmullRomCurve3(curve.points.map(p => p.multiplyScalar(factor)));
    curve.arcLengthDivisions = 8000;
    return Array.from({ length: 1001 }, (_, index) => {
        const s = index * 8, p = curve.getPointAt(s / routeLength), t = curve.getTangentAt(s / routeLength);
        return { s, x: p.x, z: p.z, nx: -t.z, nz: t.x, width: 23 + 3 * Math.sin(s / 190) + 2 * Math.sin(s / 71) };
    });
}

export function desertLayout() {
    const route = desertRoute(), objects = [], chunks = [], clearings = [], footprints = [];
    let seed = 814729;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const choose = list => list[Math.floor(random() * list.length)];
    function add(name, mesh, x, y, z, sx = 1, sy = sx, sz = sx, yaw = 0) {
        const item = {
            name, mesh: desertAssets + mesh + '.obj', material: desertAssets + 'desert.mtl',
            position: { x: round(x), y: round(y), z: round(z) },
            scale: { x: round(sx), y: round(sy), z: round(sz) },
            rotation: { x: 0, y: round(yaw), z: 0 }
        };
        objects.push(item);
        return item;
    }
    const cells = new Map(), cellSize = 64;
    for (let i = 0; i < route.length - 1; i++) {
        const a = route[i], b = route[i + 1];
        for (let x = Math.floor(Math.min(a.x, b.x) / cellSize); x <= Math.floor(Math.max(a.x, b.x) / cellSize); x++) {
            for (let z = Math.floor(Math.min(a.z, b.z) / cellSize); z <= Math.floor(Math.max(a.z, b.z) / cellSize); z++) {
                const k = x + ',' + z;
                if (!cells.has(k)) cells.set(k, []);
                cells.get(k).push(i);
            }
        }
    }
    function segmentDistance(x, z, a, b) {
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
    }
    function routeAt(s) { return route[Math.min(1000, Math.max(0, Math.round(s / 8)))]; }
    for (let i = 0; i < 12; i++) {
        const p = routeAt((i + 1) * routeLength / 13), side = i % 2 ? -1 : 1;
        const radius = [24, 28, 32, 35][i % 4], offset = 78 + radius;
        const clearing = { id: i + 1, s: p.s, radius, x: p.x + p.nx * offset * side,
            z: p.z + p.nz * offset * side, entrance: { x: p.x, z: p.z }, spurWidth: 18 };
        clearings.push(clearing);
        const name = 'Desert clearing ' + String(i + 1).padStart(2, '0');
        add(name + ' ground', 'clearing', clearing.x, 0.65, clearing.z, radius, 1, radius);
        add(name + ' approach', 'trail-spur', (p.x + clearing.x) / 2, 0.62, (p.z + clearing.z) / 2,
            18, 1, offset, Math.atan2(clearing.x - p.x, clearing.z - p.z));
    }
    function corridorClear(x, z, radius) {
        const reach = 20 + radius + 3;
        const seen = new Set();
        for (let gx = Math.floor((x - reach) / cellSize); gx <= Math.floor((x + reach) / cellSize); gx++) {
            for (let gz = Math.floor((z - reach) / cellSize); gz <= Math.floor((z + reach) / cellSize); gz++) {
                for (const index of cells.get(gx + ',' + gz) || []) {
                    if (seen.has(index)) continue;
                    seen.add(index);
                    if (segmentDistance(x, z, route[index], route[index + 1]) < radius + 3 +
                        Math.max(route[index].width, route[index + 1].width) / 2) return false;
                }
            }
        }
        for (const c of clearings) {
            if (Math.hypot(x - c.x, z - c.z) < c.radius + radius + 3 ||
                segmentDistance(x, z, c.entrance, c) < c.spurWidth / 2 + radius + 3) return false;
        }
        for (const p of [route[0], route.at(-1)]) {
            if (Math.hypot(x - p.x, z - p.z) < 28 + radius) return false;
        }
        return true;
    }
    const groundBounds = {
        minX: Math.floor((Math.min(...route.map(p => p.x)) - 500) / 200) * 200,
        maxX: Math.ceil((Math.max(...route.map(p => p.x)) + 500) / 200) * 200,
        minZ: Math.floor((route.at(-1).z - 500) / 200) * 200, maxZ: 600
    };
    for (let x = groundBounds.minX; x < groundBounds.maxX; x += 200) {
        for (let z = groundBounds.minZ; z < groundBounds.maxZ; z += 200) {
            add(`Desert ground ${x} ${z}`, 'sand', x + 100, 0.2, z + 100, 200, 1, 200);
        }
    }
    for (let i = 0; i < route.length - 1; i += 16) {
        const points = route.slice(i, Math.min(i + 17, route.length));
        const mesh = 'trail-' + String(chunks.length).padStart(3, '0');
        const origin = points[0];
        chunks.push({ mesh, points, origin });
        add('Desert trail ' + chunks.length, mesh, origin.x, 0.6, origin.z);
    }
    for (const [name, p] of [['start', route[0]], ['finish', route.at(-1)]]) {
        add('Desert trail ' + name, 'clearing', p.x, 0.65, p.z, 28, 1, 28);
    }
    let scenery = 0;
    function scatter(kind, variant, x, z, radius, height, buried = 0) {
        if (!corridorClear(x, z, radius)) return;
        if (!['rock', 'hill'].includes(kind) && footprints.some(p =>
            ['rock', 'hill'].includes(p.kind) && Math.hypot(x - p.x, z - p.z) < radius + p.radius + 0.5)) return;
        const rotations = ['rock', 'hill'].includes(kind) ? 6 : 4;
        const item = add(`Desert ${kind} ${++scenery}`, variant, x, 0.2 - buried, z,
            radius, height, radius, Math.floor(random() * rotations) * Math.PI * 2 / rotations);
        footprints.push({ name: item.name, x: item.position.x, z: item.position.z, radius, kind });
    }
    for (let index = 0; index < route.length; index += 2) {
        const p = route[index];
        for (const side of [-1, 1]) {
            const openValley = Math.floor(p.s / 480) % 4 === 1;
            if (index % 4 === 0 && random() < (openValley ? 0.25 : 0.9)) {
                const radius = choose([10, 14, 18]);
                const offset = p.width / 2 + radius + 4 + random() * 10;
                scatter('rock', 'sandstone-' + choose([1, 2, 3, 4, 5]),
                    p.x + p.nx * offset * side, p.z + p.nz * offset * side, radius, choose([20, 28, 36]), 1);
            }
            if (index % 8 === 0) {
                const offset = choose([100, 145, 190]), radius = choose([34, 46, 60]);
                scatter('hill', 'hill-' + choose([1, 2, 3]), p.x + p.nx * offset * side,
                    p.z + p.nz * offset * side, radius, choose([35, 50, 70]), 8);
            }
        }
    }
    for (let index = 0; index < route.length; index += 2) {
        const p = route[index];
        for (const side of [-1, 1]) {
            const cluster = p.width / 2 + 8 + random() * 115;
            for (let plant = 0; plant < 7; plant++) {
                const offset = Math.max(p.width / 2 + 6, cluster + (random() - 0.5) * 28);
                const along = (random() - 0.5) * 25;
                const x = p.x + p.nx * offset * side - p.nz * along;
                const z = p.z + p.nz * offset * side + p.nx * along;
                const grass = plant % 3 === 0;
                scatter(grass ? 'grass' : 'scrub',
                    grass ? 'dry-grass-' + choose([1, 2]) : 'scrub-' + choose([1, 2, 3, 4]),
                    x, z, choose([1.2, 1.8, 2.4, 3]), grass ? choose([1, 1.5, 2]) : choose([2, 3, 4]), 0.03);
            }
            if (index % 16 === 0 && random() < 0.6) {
                const offset = 45 + random() * 90;
                scatter('deadwood', 'deadwood', p.x + p.nx * offset * side,
                    p.z + p.nz * offset * side, 6, choose([8, 12]), 0.1);
            }
        }
    }
    const scene = {
        skybox: { type: 'sky', parameters: { exposure: 0.1, cloudCoverage: 0.12, cloudDensity: 0.2 },
            timeOfDay: { mode: 'cycle', duration: 240, startHour: 6, stars: true } },
        lighting: { skyColor: '#eee8dc', groundColor: '#a39078', ambientIntensity: 7,
            sunColor: '#fff2db', sunIntensity: 6.25, localIntensity: 3.5 },
        objects
    };
    const clearing = clearings[0];
    objects.push({
        name: 'Desert clearing 01 hovering raven',
        mesh: 'assets/Characters/FlyingRavenAnimated.glb', material: '',
        position: { x: round(clearing.x), y: 10.65, z: round(clearing.z) },
        scale: { x: 0.07, y: 0.07, z: 0.07 },
        rotation: { x: 0, y: round(Math.atan2(clearing.entrance.x - clearing.x, clearing.entrance.z - clearing.z)), z: 0 },
        animation: {
            sequence: ['Glide', 'raven_flyA', 'raven_flyA', 'Glide', 'Glide', 'raven_flyA'],
            bank: { clip: 'Glide', angle: 0.20944, duration: 0.9 }
        }
    });
    const gateway = desertCityGateway(route);
    Object.assign(scene, gateway.travel);
    // Preserve seeded foliage elsewhere when reserving the new entrance.
    const removed = new Set(footprints.filter(p => !gateway.clear(p.x, p.z, p.radius)).map(p => p.name));
    for (let i = footprints.length - 1; i >= 0; i--) if (removed.has(footprints[i].name)) footprints.splice(i, 1);
    for (let i = objects.length - 1; i >= 0; i--) if (removed.has(objects[i].name)) objects.splice(i, 1);
    objects.push(...gateway.objects);
    return { scene, route, chunks, clearings, footprints, groundBounds, corridorClear, gateway };
}
