import { buildHouse } from './town-buildings.mjs';
import { readFileSync } from 'node:fs';
import { DoubleSide, Euler, Raycaster, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const village = 'assets/FertileSoil/modular_village/';
const terrain = 'assets/FertileSoil/modular_terrain/';
const round = value => Number(value.toFixed(6)) || 0;
const canopy = new OBJLoader().parse(readFileSync(new URL('../public/' + village + 'Canopy_Full.obj',
    import.meta.url), 'utf8')), canopyFaces = [];
canopy.traverse(mesh => {
    if (mesh.isMesh && mesh.material.name === 'Canvas') {
        mesh.material.side = DoubleSide;
        canopyFaces.push(mesh);
    }
});
canopy.updateMatrixWorld(true);

export function forestMill(p, wheel, add, origin = wheel.position) {
    const items = [], nx = p.nx, nz = p.nz, tx = -nz, tz = nx;
    const angle = Math.atan2(-nz, nx);
    function point(u, y, v) {
        return { x: round(origin.x + nx * u + tx * v), y: round(y), z: round(origin.z + nz * u + tz * v) };
    }
    function place(role, mesh, u, y, v, unit, yaw = 0, extra = {}) {
        const item = add('Forest mill ' + role, village + mesh + '.obj', point(u, y, v),
            { x: unit, y: unit, z: unit }, angle + yaw,
            { material: village + 'Materials_Modular_Village.mtl', ...extra });
        items.push(item);
        return item;
    }
    items.push(add('Forest mill platform', 'assets/generated/countryside-forest/platform.obj',
        point(-33.5, 0.2, 44), { x: 61, y: 1, z: 136 }, angle, { footstepSurface: 'dirt' }));
    const yardOutline = [{ u: -100, v: -16 }, { u: -96, v: -24 }, { u: -3, v: -24 },
        { u: -3, v: 112 }, { u: -64, v: 112 }, { u: -64, v: 28 },
        { u: -96, v: 28 }, { u: -100, v: 20 }];
    items.push(add('Forest mill yard ground', 'assets/generated/countryside-forest/mill-yard.obj',
        point(0, 0.22, 0), { x: 1, y: 1, z: 1 }, angle, { footstepSurface: 'dirt' }));
    const outline = [{ u: -64, v: -24 }, { u: -3, v: -24 }, { u: -3, v: 112 }, { u: -64, v: 112 }];
    for (let index = 0; index < outline.length; index++) {
        const a = outline[index], b = outline[(index + 1) % outline.length];
        const du = b.u - a.u, dv = b.v - a.v, length = Math.hypot(du, dv);
        const nu = dv / length, nv = -du / length, yaw = Math.atan2(-nv, nu);
        for (let along = 0; along < length; along += 8) {
            const unit = Math.min(8, length - along);
            const u = a.u + du / length * (along + unit / 2) + nu * unit / 2;
            const v = a.v + dv / length * (along + unit / 2) + nv * unit / 2;
            for (let depth = 0; depth < 16; depth += unit) {
                place('stone foundation', 'Stone_Wall_2', u, 0.2 - depth - unit, v, unit, yaw);
            }
        }
    }
    const center = point(-23, 0, 24);
    const house = buildHouse({ name: 'Forest sawmill', plan: { columns: 3, rows: 2, floors: 1 },
        x: center.x, z: center.z, angle: angle - Math.PI / 2, variant: 1 });
    for (const item of house.items) {
        const mesh = item.mesh;
        items.push(add(item.name, mesh, { ...item.position, y: round(item.position.y + 0.62) },
            item.scale, item.rotation.y, { material: item.material,
                ...(mesh.includes('Wood_Floor') ? { footstepSurface: 'wood' } : {}) }));
    }
    const entrance = house.items.find(item => item.name.endsWith(' - doorway'));
    if (!entrance) throw new Error('Forest sawmill has no main entrance.');
    const doorOffset = new Vector3(0.35 * (entrance.scale.x - entrance.scale.y), 0, 0)
        .applyEuler(new Euler(entrance.rotation.x, entrance.rotation.y, entrance.rotation.z));
    const doorPosition = {
        x: round(entrance.position.x + doorOffset.x),
        y: round(entrance.position.y + 0.62),
        z: round(entrance.position.z + doorOffset.z)
    };
    const doorScale = { x: entrance.scale.y, y: entrance.scale.y, z: entrance.scale.z };
    items.push(add('Forest sawmill front door', village + 'Wall_Prop_Door_Simple.obj', doorPosition,
        doorScale, entrance.rotation.y, {
            material: village + 'Materials_Modular_Village.mtl',
            door: {
                interactable: true, initiallyOpen: false, hinge: { x: 0.35, y: 0, z: 0.35 },
                openAngle: Math.PI / 2, sound: 'door'
            }
        }));
    // Native posts have a grid-corner pivot at (-0.5, +0.5).
    for (const u of [-43, -3]) {
        for (const v of [-6, 14, 34, 54]) {
            place('timber facade post', 'Wood_Post_Large', u + 12, 8.225, v - 12, 24);
        }
    }
    const axle = place('waterwheel drive axle', 'Stucco_Prop_Support_Beam_1', 2, wheel.position.y, -3, 6,
        Math.PI / 2, { collision: false });
    axle.scale.z = 12;
    function fence(a, b) {
        const du = b.u - a.u, dv = b.v - a.v, length = Math.hypot(du, dv);
        const yaw = Math.atan2(-dv, du);
        for (let along = 4; along < length; along += 8) {
            const u = a.u + du / length * along - Math.sin(yaw) * 4;
            const v = a.v + dv / length * along - Math.cos(yaw) * 4;
            place('yard fence', 'Wood_Railing_Straight', u, 1.353, v, 8, yaw);
        }
    }
    for (const [a, b] of [
        [{ u: -64, v: -24 }, { u: -8, v: -24 }],
        [{ u: -64, v: 112 }, { u: -8, v: 112 }],
        [{ u: -64, v: -24 }, { u: -64, v: -16 }],
        [{ u: -64, v: 16 }, { u: -64, v: 112 }],
        [{ u: -8, v: -24 }, { u: -8, v: -16 }],
        [{ u: -8, v: 56 }, { u: -8, v: 112 }]
    ]) fence(a, b);
    const stable = { u: -20, v: 84 };
    const roof = place('stable roof', 'Canopy_Full', stable.u, 8.2, stable.v, 16);
    roof.scale.y = 8;
    place('stable floor', 'Wood_Floor_Straight_1', stable.u, 0.62, stable.v, 16, 0,
        { footstepSurface: 'wood' });
    for (let quarter = 0; quarter < 4; quarter++) {
        const yaw = quarter * Math.PI / 2, cx = -Math.cos(yaw) + Math.sin(yaw),
            cz = Math.sin(yaw) + Math.cos(yaw);
        const hits = new Raycaster(new Vector3(cx * 7.5 / 16, -1, cz * 7.5 / 16),
            new Vector3(0, 1, 0)).intersectObjects(canopyFaces, false).filter(hit => hit.face.normal.y > 0.25);
        if (!hits.length) throw new Error('Stable support has no canopy roof face.');
        const top = roof.position.y + Math.max(...hits.map(hit => hit.point.y)) * roof.scale.y + 0.05;
        const post = place('stable post', 'Canopy_Beam', stable.u + cx * 3.5, 0.22,
            stable.v + cz * 3.5, 8, yaw);
        post.scale.y = (top - post.position.y) / 2;
    }
    fence({ u: -28, v: 76 }, { u: -12, v: 76 });
    fence({ u: -28, v: 92 }, { u: -12, v: 92 });
    fence({ u: -12, v: 76 }, { u: -12, v: 92 });
    for (const v of [80, 86]) place('stable hay', 'Prop_Hay_1', -20, 0.85, v, 4);
    place('hay cart', 'Prop_Cart_1_Hay', -44, 0.2, 102, 4, Math.PI / 2);
    place('timber crate', 'Prop_Crate_1', -36, 0.2, 62, 4);
    place('open timber crate', 'Prop_Crate_1_Open', -38, 0.2, 70, 4);
    place('yard barrels', 'Prop_Barrel_2', -42, 0.2, 76, 4);
    const logs = add('Forest mill stacked timber', terrain + 'Hilly_Prop_Camp_Wood_Pile.obj',
        point(-18, 0.2, -14), { x: 6, y: 6, z: 6 }, angle,
        { material: terrain + 'Materials_Modular_Terrain.mtl' });
    items.push(logs);
    const door = { ...house.entrance, y: 0.7 };
    function clear(x, z, radius = 0) {
        const dx = x - origin.x, dz = z - origin.z, u = dx * nx + dz * nz, v = dx * tx + dz * tz;
        return u + radius < -68 || u - radius > 12 || v + radius < -28 || v - radius > 116;
    }
    return { items, house, door, point, clear, yardOutline,
        gate: point(-64, 0.22, 0), stable: point(-20, 0.62, 84) };
}
