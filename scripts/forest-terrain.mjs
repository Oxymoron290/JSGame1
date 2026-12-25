import { desertCave } from './desert-terrain-assemblies.mjs';
import { forestMill } from './forest-mill.mjs';

const assets = 'assets/FertileSoil/modular_terrain/';
const generated = 'assets/generated/countryside-forest/';
const village = 'assets/FertileSoil/modular_village/';
const round = value => Number(value.toFixed(6)) || 0;
const vector = (x, y, z) => ({ x: round(x), y: round(y), z: round(z) });

export function forestTerrain(route, clearings, add) {
    const finish = route.at(-1), north = 192, south = Math.floor((finish.z - 192) / 32) * 32;
    const rows = [];
    for (let z = south; z < north; z += 128) {
        const points = route.filter(p => p.z >= z - 80 && p.z <= z + 208);
        if (!points.length) points.push(z < finish.z ? finish : route[0]);
        const left = Math.floor((Math.min(...points.map(p => p.x)) - 380) / 32) * 32;
        const right = Math.ceil(Math.max(...points.map(p =>
            p.x + p.nx * (p.riverOffset + p.riverWidth / 2) + 60)) / 32) * 32;
        rows.push({ z, endZ: Math.min(north, z + 128), left, right });
    }
    const vertices = [{ x: rows[0].left, z: south }, { x: rows[0].right, z: south }];
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        vertices.push({ x: row.right, z: row.endZ });
        if (rows[i + 1] && row.right !== rows[i + 1].right) vertices.push({ x: rows[i + 1].right, z: row.endZ });
    }
    vertices.push({ x: rows.at(-1).left, z: north });
    for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        vertices.push({ x: row.left, z: row.z });
        if (rows[i - 1] && row.left !== rows[i - 1].left) vertices.push({ x: rows[i - 1].left, z: row.z });
    }
    if (vertices.at(-1).x === vertices[0].x && vertices.at(-1).z === vertices[0].z) vertices.pop();
    const segments = vertices.map((a, index) => {
        const b = vertices[(index + 1) % vertices.length], length = Math.hypot(b.x - a.x, b.z - a.z);
        const tangent = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
        return { a, b, length, tangent, normal: { x: -tangent.z, z: tangent.x } };
    });
    let serial = 0;
    function native(label, mesh, x, y, z, unit, yaw = 0, extra = {}) {
        return add('Forest ' + label + ' / ' + ++serial + ' ' + mesh, assets + mesh + '.obj',
            vector(x, y, z), vector(unit, unit, unit), yaw, extra);
    }
    for (const segment of segments) {
        const { a, b, tangent, normal, length } = segment;
        const endpoint = a.z === b.z && (a.z === north || a.z === south);
        const openingX = a.z === north ? 0 : finish.x;
        const intervals = endpoint ? [[0, (openingX - 28 - a.x) / tangent.x],
            [(openingX + 28 - a.x) / tangent.x, length]] : [[0, length]];
        // The southern edge runs rightwards; the northern edge runs leftwards.
        if (endpoint && tangent.x < 0) {
            intervals[0][1] = (openingX + 28 - a.x) / tangent.x;
            intervals[1][0] = (openingX - 28 - a.x) / tangent.x;
        }
        for (const [start, end] of intervals) {
            for (let along = start; along < end - 0.001;) {
                const size = Math.min(32, end - along), x = a.x + tangent.x * (along + size / 2),
                    z = a.z + tangent.z * (along + size / 2);
                for (let y = 0; y < 64 - 0.001; y += size) {
                    native('boundary', 'Cave_Terrain_Side_Mid', x + normal.x * size / 2,
                        0.2 + y, z + normal.z * size / 2, size, Math.atan2(-normal.z, normal.x));
                }
                along += size;
            }
        }
    }
    for (let index = 0; index < rows.length; index++) {
        const row = rows[index], z = (row.z + row.endZ) / 2;
        if (z > 120 || z < finish.z - 120) continue;
        native('river mountains', 'Mountain_' + (1 + index % 4), row.right + 44, -2, z,
            [24, 28, 32, 26][index % 4], index % 4 * Math.PI / 2);
        if (index % 3 === 0) native('river mountain crown', 'Mountain_' + (1 + (index + 1) % 4),
            row.right + 82, -2, z - 30, 24, (index + 1) % 4 * Math.PI / 2);
    }
    function cave(label, x, z, yaw) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        function point(px, py, pz) { return vector(x + px * c + pz * s, py, z + pz * c - px * s); }
        const repairs = {
            Cave_Cliff_Terrain_Entrance_Round_Base: 'cave-round.obj',
            Cave_Cliff_Terrain_Entrance_Flat_Base: 'cave-flat.obj',
            Cave_Cliff_Terrain_Entrance_Round_Top: 'cave-arch.obj',
            Cliff_Terrain_Side_Top: 'cave-ledge.obj'
        };
        for (const [index, part] of desertCave().entries()) {
            const mesh = part.mesh.replace(/_Sandstone$/, '');
            const px = 21 + part.z * 14, pz = 7 - part.x * 14;
            add('Forest ' + label + ' cave / ' + index + ' ' + mesh,
                repairs[mesh] ? generated + repairs[mesh] : assets + mesh + '.obj',
                point(px, 0.62 + part.y * 14, pz),
                vector(14, part.ceiling ? -14 : 14, part.mirrorZ ? -14 : 14),
                yaw + Math.PI / 2 + part.yaw,
                { material: assets + 'Materials_Modular_Terrain.mtl', footstepSurface: 'stone' });
        }
        native(label + ' cave timber frame', 'Cave_Prop_Entrance_1',
            point(7, 0.62, 14).x, 0.62, point(7, 0.62, 14).z, 14, yaw);
        add('Forest ' + label + ' cave approach', generated + 'spur.obj',
            point(0, 0.62, -82), vector(28, 1, 192), yaw, { footstepSurface: 'dirt' });
        for (const side of [-1, 1]) {
            for (let i = 0; i < 5; i++) {
                const p = point(side * (60 + i * 70), -2, [20, 8, 32][i % 3]);
                native(label + ' cave mountains', 'Mountain_' + (1 + (i + (side === 1 ? 1 : 0)) % 4),
                    p.x, p.y, p.z, i ? 26 + i % 2 * 4 : 18, yaw + i * Math.PI / 2);
            }
        }
        const p = point(0, 29.5, 52);
        native(label + ' cave mountain roof', 'Mountain_4', p.x, p.y, p.z, 24, yaw);
        for (let gx = -2; gx <= 2; gx++) {
            for (let gz = -2; gz <= 2; gz++) {
                const roof = point(gx * 24, 29.5, 52 + gz * 24);
                const tile = native(label + ' cave underside', 'Cave_Terrain_Floor_Normal',
                    roof.x, roof.y, roof.z, 24, yaw);
                tile.scale.y = -24;
            }
        }
        return { point, yaw, arrival: { position: point(0, 0.62, -32), yaw: yaw },
            gate: { center: point(0, 0.62, 70), normal: vector(Math.sin(yaw), 0, Math.cos(yaw)),
                halfWidth: 12, minY: 0.2, maxY: 18 } };
    }
    const near = cave('near', 0, north, 0), far = cave('far', finish.x, south, Math.PI);
    const waterfalls = [];
    for (const [index, s] of [1500, 3500, 5800].entries()) {
        const p = route[Math.round(s / 8)], offset = p.riverOffset + p.riverWidth / 2 + 24;
        const x = p.x + p.nx * offset, z = p.z + p.nz * offset, unit = 16;
        const yaw = Math.atan2(p.nx, p.nz);
        const parts = [];
        for (const [mesh, y] of [['Cliff_Terrain_Waterfall_Base_Flat', 0],
            ['Cliff_Terrain_Waterfall_Mid', 16], ['Cliff_Terrain_Waterfall_Mid', 32],
            ['Cliff_Terrain_Waterfall_Top', 48]]) {
            parts.push(native('waterfall ' + index, mesh, x, p.waterY - 0.12 + y, z, unit, yaw));
        }
        for (const y of [0, 16, 32, 48]) {
            parts.push(native('waterfall ' + index + ' water', y === 48 ?
                'Cliff_Terrain_Waterfall_Water_Top' : 'Cliff_Terrain_Waterfall_Water_Mid',
            x, p.waterY - 0.12 + y, z, unit, yaw, { motion: { type: 'flow', speed: -0.15 }, collision: false }));
        }
        add('Forest waterfall ' + index + ' foot', generated + 'fall-foot.obj',
            vector(x - p.nx * 11.2, p.waterY + 1.545, z - p.nz * 11.2), vector(16, 3.07, 1), yaw + Math.PI,
            { motion: { type: 'flow', speed: -0.15 }, collision: false });
        native('waterfall mountain', 'Mountain_' + (1 + index), x + p.nx * 60, -2,
            z + p.nz * 60, 26, yaw);
        const riverX = p.x + p.nx * p.riverOffset, riverZ = p.z + p.nz * p.riverOffset;
        const length = Math.hypot(x - riverX, z - riverZ);
        add('Forest waterfall ' + index + ' tributary', generated + 'water-spur.obj',
            vector((x + riverX) / 2, p.waterY + 0.01, (z + riverZ) / 2), vector(20, 1, length + 24),
            Math.atan2(x - riverX, z - riverZ), { motion: { type: 'flow', speed: -0.1 }, collision: false });
        waterfalls.push({ s, parts });
    }
    for (const s of [2400, 4800, 6900]) {
        const p = route[Math.round(s / 8)];
        for (let i = 0; i < 7; i++) {
            const across = p.riverOffset + (i % 3 - 1) * 12, along = (i - 3) * 8;
            native('stream rapids', 'Hilly_Prop_Rock_' + (1 + i % 4),
                p.x + p.nx * across - p.nz * along, p.waterY - 1.32,
                p.z + p.nz * across + p.nx * along, 2.5 + i % 3, i * Math.PI / 3);
        }
    }
    const wheelClearing = clearings[5], p = route[Math.round(wheelClearing.s / 8)];
    const anchor = vector(p.x + p.nx * (p.riverOffset - p.riverWidth / 2 + 5),
        p.waterY + 10.6, p.z + p.nz * (p.riverOffset - p.riverWidth / 2 + 5));
    const wheelX = anchor.x + p.nx * 8, wheelZ = anchor.z + p.nz * 8;
    const wheelYaw = Math.atan2(-p.nz, p.nx);
    function villagePart(name, mesh, x, y, z, unit, extra = {}) {
        return add('Forest mill ' + name, village + mesh + '.obj', vector(x, y, z),
            vector(unit, unit, unit), wheelYaw,
            { material: village + 'Materials_Modular_Village.mtl', ...extra });
    }
    const wheel = villagePart('waterwheel', 'Waterwheel_1', wheelX, p.waterY + 10.6, wheelZ, 5,
        { motion: { type: 'spin', axis: 'x', speed: -0.35 }, collision: false });
    for (const side of [-1, 1]) {
        villagePart('axle support ' + side, 'Waterwheel_Flume_Support_Pillar',
            wheelX + p.nx * side * 5, p.waterY - 0.65, wheelZ + p.nz * side * 5, 11.25);
    }
    for (let i = 0; i < 3; i++) {
        const x = wheelX - p.nz * (i * 5), z = wheelZ + p.nx * (i * 5);
        const flume = villagePart('flume ' + i, 'Waterwheel_Flume_Straight', x, p.waterY + 22.2, z, 5);
        flume.rotation.y += Math.PI / 2;
        const support = villagePart('flume support ' + i, 'Waterwheel_Flume_Support_Pillar',
            x - p.nx * 3.5, p.waterY - 0.65, z - p.nz * 3.5, 4);
        support.scale.y = 22.4;
        const crossbeam = villagePart('flume crossbeam ' + i, 'Stucco_Prop_Support_Beam_1',
            x - p.nx + p.nz * 2, p.waterY + 22.1, z - p.nz - p.nx * 2, 4);
        crossbeam.scale.z = 5;
        crossbeam.rotation.y += Math.PI / 2;
    }
    const mill = forestMill(p, wheel, add, anchor);
    const bounds = { minX: Math.floor((Math.min(...rows.map(row => row.left)) - 160) / 128) * 128,
        maxX: Math.ceil((Math.max(...rows.map(row => row.right)) + 240) / 128) * 128,
        minZ: Math.floor((south - 160) / 128) * 128, maxZ: 384 };
    function contains(x, z, radius = 0) {
        const row = rows.find(row => z >= row.z && z <= row.endZ);
        return !!row && x > row.left + radius && x < row.right - radius &&
            z > south + radius && z < north - radius;
    }
    return { bounds, rows, segments, near, far, waterfalls, wheel, mill, contains };
}
