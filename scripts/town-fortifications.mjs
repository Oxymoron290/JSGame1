import { Euler, Quaternion, Vector3 } from 'three';
import { tagWalkableSurfaces } from './surface-tags.mjs';

const generated = 'assets/generated/town-fortifications/';
const village = 'assets/FertileSoil/modular_village/';
const terrain = 'assets/FertileSoil/modular_terrain/';
const round = value => Number(value.toFixed(6)) || 0;
export const rampartHeight = 72;
export const lookoutHeight = 96;

export function townGateTravel() {
    return {
        arrivals: {
            start: { position: { x: 710, y: 0.1, z: 0 }, yaw: Math.PI / 2 },
            fromDesert: { position: { x: 710, y: 0.1, z: 0 }, yaw: Math.PI / 2 }
        },
        gates: [{
            id: 'leave-town', center: { x: 850, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 },
            halfWidth: 18, minY: -0.1, maxY: 28,
            destination: { scene: 'entities/countryside_desert.json', arrival: 'fromTown' }
        }]
    };
}

export function townFortifications() {
    const objects = [], towers = [], walls = [], reservations = [];
    function add(name, mesh, x, y, z, sx = 1, sy = sx, sz = sx, yaw = 0) {
        const root = mesh.startsWith('assets/') ? mesh : generated + mesh + '.obj';
        const material = root.startsWith(village) ? village + 'Materials_Modular_Village.mtl' :
            root.startsWith(terrain) ? terrain + 'Materials_Modular_Terrain.mtl' : generated + 'fortifications.mtl';
        const item = {
            name: 'City wall ' + name, mesh: root, material,
            position: { x: round(x), y: round(y), z: round(z) },
            scale: { x: round(sx), y: round(sy), z: round(sz) },
            rotation: { x: 0, y: round(yaw), z: 0 }
        };
        objects.push(item);
        return item;
    }
    function block(name, x, y, z, width, height, depth, wood = false) {
        return add(name, wood ? 'wood-block' : 'stone-block', x, y + height / 2, z, width, height, depth);
    }
    function reserve(x, z, width, depth) { reservations.push({ x, z, width, depth }); }
    function ground(name, minX, maxX, minZ, maxZ) {
        add('exterior ground ' + name, terrain + 'Shared_Terrain_Dirt_Flat.obj',
            maxX, 0.004213, (minZ + maxZ) / 2, maxX - minX, 1, maxZ - minZ);
    }
    function tower(name, x, z, angle) {
        // Offset corner entrances so neither intersecting curtain wall blocks the approach.
        const entryV = Math.abs(z) === 508 && Math.abs(x) === 748 ? -Math.sign(z) * Math.cos(angle) * 18 : 0;
        const point = (u, y, v) => ({
            x: x + u * Math.cos(angle) + v * Math.sin(angle), y,
            z: z - u * Math.sin(angle) + v * Math.cos(angle)
        });
        function part(role, mesh, u, y, v, sx = 10, sy = sx, sz = sx, yaw = 0) {
            const p = point(u, y, v);
            return add(name + ' ' + role, mesh, p.x, p.y, p.z, sx, sy, sz, yaw + angle);
        }
        let floorIndex = 0, railIndex = 0;
        function floorRect(u, v, width, depth, y) {
            for (let dx = -width / 2 + 5; dx < width / 2; dx += 10) {
                for (let dz = -depth / 2 + 5; dz < depth / 2; dz += 10) {
                    part('deck ' + (++floorIndex), village + 'Wood_Floor_Straight_1.obj', u + dx, y, v + dz);
                }
            }
        }
        function rail(u, v, y, length, yaw = 0) {
            part('guard ' + (++railIndex), village + 'Wood_Railing_Straight.obj',
                u - Math.sin(yaw) * 5, y, v - Math.cos(yaw) * 5, length, 10, 10, yaw);
        }
        for (let level = 0; level <= 4; level++) {
            const y = level * 24 + 0.08;
            if (level > 0 && level < 4) part('masonry ' + level, 'tower-shell', 0, y, 0, 6, 2.5, 6);
            for (let u = -25; u <= 25; u += 10) {
                for (let v = -25; v <= 25; v += 10) {
                    if (level > 0 && u > -20 && u < 0 && v > -20 && v < 10) continue;
                    floorRect(u, v, 10, 10, y);
                }
            }
            if (level < 4) {
                part(`stairs ${level} lower`, village + 'Wood_Steps_Stucco.obj', -15, y, 5, 10, 10, 10, -Math.PI / 2);
                floorRect(-10, -15, 20, 10, y + 12);
                part(`stairs ${level} upper`, village + 'Wood_Steps_Stucco.obj', -5, y + 12, -5, 10, 10, 10, Math.PI / 2);
            }
            if (level > 0) {
                for (const v of [-15, -5, 5]) {
                    for (const u of [-20, 0]) rail(u, v, y, 10, Math.PI / 2);
                }
                for (const u of [-15, -5]) rail(u, -20, y, 10);
                if (level === 4) rail(-15, 10, y, 10);
            }
            if (level > 0 && level < 4) {
                for (const along of [-25, -15, -5, 5, 15, 25]) {
                    if (level === 3 && Math.abs(along) < 10) continue;
                    for (const side of [-1, 1]) {
                        rail(along, side * 27, y, 10);
                        rail(side * 27, along, y, 10, Math.PI / 2);
                    }
                }
            }
        }
        part('outer base wall', 'stone-block', -27, 12, 0, 3, 24, 54);
        for (const side of [-1, 1]) part('side base wall ' + side, 'stone-block', 0, 12, side * 27, 54, 24, 3);
        for (const [from, to] of [[-27, entryV - 6], [entryV + 6, 27]]) {
            part('entry wall ' + from, 'stone-block', 27, 12, (from + to) / 2, 3, 24, to - from);
        }
        part('entry lintel', 'stone-block', 27, 21, entryV, 3, 6, 12);
        part('battlements', 'tower-crown', 0, lookoutHeight + 0.08, 0, 6);
        const p = point(0, -6, 0);
        block(name + ' foundation', p.x, -6, p.z, 60, 6, 60);
        reserve(x, z, 64, 64);
        towers.push({ name, x, z, angle, point, entryV });
    }
    for (const side of [-1, 1]) {
        for (const z of [-508, -300, -75, 75, 300, 508]) {
            tower(`${side < 0 ? 'west' : 'east'} watchtower ${z}`, side * 748, z, side > 0 ? Math.PI : 0);
        }
    }
    for (const side of [-1, 1]) {
        for (const x of [-380, 0, 380]) {
            tower(`${side < 0 ? 'north' : 'south'} watchtower ${x}`, x, side * 508,
                side > 0 ? Math.PI / 2 : -Math.PI / 2);
        }
    }
    function wallRun(axis, line, from, to) {
        const count = Math.ceil((to - from) / 60), length = (to - from) / count;
        for (let segment = 0; segment < count; segment++) {
            const mid = from + (segment + 0.5) * length;
            const name = `${axis} ${line} section ${round(mid)}`;
            if (axis === 'x') {
                add(name, 'curtain-wall', line - 12, 0, mid + length / 2, 2.4, rampartHeight / 11.8, length / 10);
                for (const sign of [-1, 1]) block(name + ' parapet ' + sign, line + sign * 6, rampartHeight, mid, 1.5, 4.5, length + 0.1);
                reserve(line, mid, 28, length);
            } else {
                add(name, 'curtain-wall', mid + length / 2, 0, line + 12, 2.4, rampartHeight / 11.8, length / 10, Math.PI / 2);
                for (const sign of [-1, 1]) block(name + ' parapet ' + sign, mid, rampartHeight, line + sign * 6, length + 0.1, 4.5, 1.5);
                reserve(mid, line, length, 28);
            }
            walls.push({ axis, line, from: mid - length / 2, to: mid + length / 2 });
        }
    }
    for (const x of [-744, 744]) {
        const centers = [-508, -300, -75, 75, 300, 508];
        for (let index = 0; index < centers.length - 1; index++) {
            const from = centers[index] + 20, to = centers[index + 1] - 20;
            if (x > 0 && from < 0 && to > 0) {
                wallRun('x', x, from, -30);
                wallRun('x', x, 30, to);
            } else wallRun('x', x, from, to);
        }
    }
    for (const z of [-504, 504]) {
        const centers = [-748, -380, 0, 380, 748];
        for (let index = 0; index < centers.length - 1; index++) {
            wallRun('z', z, centers[index] + 20, centers[index + 1] - 20);
        }
    }
    const gateStart = objects.length;
    add('east gatehouse', 'gatehouse', 732, 0, 30, 4.8, rampartHeight / 11.8, 6);
    for (const side of [-1, 1]) block('east gate parapet ' + side, 744 + side * 6, rampartHeight, 0, 1.5, 4.5, 60);
    add('east gate raised portcullis', 'portcullis', 758, 48, -19.866, 6);
    add('east gate lowered drawbridge', 'drawbridge', 756, 0.2, 0, 8, 4, 4.8);
    for (let x = 761; x <= 841; x += 10) {
        for (let z = -15; z <= 15; z += 10) {
            add(`drawbridge deck ${x} ${z}`, village + 'Wood_Floor_Straight_1.obj', x, 2.4, z, 10);
        }
    }
    for (const side of [-1, 1]) {
        for (let x = 756; x <= 836; x += 10) block(`drawbridge post ${side} ${x}`, x, 1.4, side * 19, 0.8, 8, 0.8, true);
        block('drawbridge rail ' + side, 796, 8.6, side * 19, 80, 0.8, 0.8, true);
        const start = new Vector3(758, 46, side * 18), end = new Vector3(832, 3, side * 18);
        const direction = end.clone().sub(start).normalize();
        const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction);
        const links = Math.ceil(start.distanceTo(end) / 0.9);
        for (let index = 0; index <= links; index++) {
            const p = start.clone().lerp(end, index / links);
            const item = add(`drawbridge chain ${side} link ${index}`, 'chain-link', p.x, p.y, p.z);
            const q = rotation.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), index % 2 * Math.PI / 2));
            const euler = new Euler().setFromQuaternion(q);
            item.rotation = { x: round(euler.x), y: round(euler.y), z: round(euler.z) };
        }
    }
    for (let x = 665; x <= 755; x += 10) {
        for (let z = -35; z <= 35; z += 10) {
            add(`forecourt tile ${x} ${z}`, village + 'Cobblestone_Floor_1.obj', x + 2.5, 0.02, z - 2.5, 5);
        }
    }
    const gateObjects = objects.slice(gateStart);
    reserve(710, 0, 108, 80);
    ground('west', -1040, -760, -800, 800);
    ground('north', -760, 760, -800, -520);
    ground('south', -760, 760, 520, 800);
    ground('east north', 760, 1040, -800, -70);
    ground('east south', 760, 1040, 70, 800);
    ground('east inner bank', 760, 764, -70, 70);
    ground('east outer bank', 832, 1040, -70, 70);
    add('gate moat water', 'water', 798, -6, 0, 68, 0.2, 140);
    block('gate moat bed', 798, -12, 0, 68, 1, 140);
    for (const x of [762, 834]) block('gate moat abutment ' + x, x, -12, 0, 4, 12, 140);
    for (const z of [-70, 70]) block('gate moat retaining wall ' + z, 798, -12, z, 68, 12, 4);
    tagWalkableSurfaces(objects);
    return { objects, towers, walls, reservations, gateObjects };
}
