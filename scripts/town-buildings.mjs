const village = 'assets/FertileSoil/modular_village/';
const round = value => Number(value.toFixed(6));
export const storeyHeight = 24;
export const buildingPlans = [
    { id: 'cottage', columns: 1, rows: 2, floors: 1 },
    { id: 'farmhouse', columns: 2, rows: 2, floors: 1 },
    { id: 'townhouse', columns: 2, rows: 2, floors: 2 },
    { id: 'longhouse', columns: 2, rows: 3, floors: 2 },
    { id: 'wide house', columns: 3, rows: 2, floors: 2 },
    { id: 'winged inn', columns: 3, rows: 3, floors: 3, wing: true }
];

export function buildHouse({ name, plan, x = 0, z = 0, angle = 0, variant = 0 }) {
    const items = [], portals = [], cells = [];
    const width = plan.columns * 20, depth = plan.rows * 20;
    const point = (u, y, v) => ({
        x: round(x + u * Math.cos(angle) + v * Math.sin(angle)), y: round(y),
        z: round(z - u * Math.sin(angle) + v * Math.cos(angle))
    });
    function add(role, mesh, u, y, v, sx = 10, sy = sx, sz = sx, yaw = 0) {
        const item = {
            name: name + ' - ' + role, position: point(u, y, v),
            scale: { x: sx, y: sy, z: sz }, rotation: { x: 0, y: round(yaw + angle), z: 0 },
            mesh: village + mesh + '.obj', material: village + 'Materials_Modular_Village.mtl'
        };
        items.push(item);
        return item;
    }
    for (let row = 0; row < plan.rows; row++) {
        for (let column = 0; column < plan.columns; column++) {
            if (plan.wing && column === 2 && row !== 2) continue;
            cells.push({
                column, row, x: column * 20 - width / 2 + 10, z: row * 20 - depth / 2 + 10,
                hall: plan.floors > 1 && column === 0 && row < 2,
                floors: plan.wing && column === 2 ? 1 : plan.floors
            });
        }
    }
    const hallX = -width / 2 + 10, hallZ = -depth / 2 + 20;
    const entry = cells.find(cell => cell.column === Math.min(1, plan.columns - 1) && cell.row === plan.rows - 1);
    let panelIndex = 0, floorIndex = 0;
    function floorRect(u, v, w, d, y, role) {
        for (let dx = -w / 2 + 5; dx < w / 2; dx += 10) {
            for (let dz = -d / 2 + 5; dz < d / 2; dz += 10) {
                add(`${role} ${++floorIndex}`, 'Wood_Floor_Straight_1', u + dx, y, v + dz);
            }
        }
    }
    function wall(u, v, yaw, base, opening, exterior, label, offset = 0) {
        const nx = Math.cos(yaw), nz = -Math.sin(yaw);
        const tx = Math.sin(yaw), tz = Math.cos(yaw);
        const stone = 'Stone_Wall_' + (variant % 3 + 1);
        function panel(t, w, level) {
            add(`${label} panel ${++panelIndex}`, stone,
                u + nx * 5.21875 + tx * t, base + level * 12,
                v + nz * 5.21875 + tz * t, 10, 12, w, yaw);
        }
        if (opening) {
            // Compress only facade depth; the original cube-deep modules otherwise consume the room.
            const mesh = opening === 'window' ?
                `Stucco_Window_${variant % 2 ? 'Double' : 'Single'}_Narrow_Tall` :
                (exterior ? 'Stone_Doorway_Narrow_Tall_2' : 'Stone_Doorway_Narrow_Tall_1');
            add(label, mesh, u + tx * offset - nx * 0.045, base, v + tz * offset - nz * 0.045,
                0.6, 12, 12, yaw);
            for (let level = 0; level < 2; level++) {
                for (const sign of [-1, 1]) {
                    const start = sign < 0 ? -10 : offset + 6;
                    const end = sign < 0 ? offset - 6 : 10;
                    if (end > start) panel((start + end) / 2, end - start + 0.4, level);
                }
            }
        } else {
            for (let level = 0; level < 2; level++) {
                for (const t of [-5, 5]) panel(t, 10.4, level);
            }
        }
    }
    for (let floor = 0; floor < plan.floors; floor++) {
        const base = floor * storeyHeight + 0.08;
        const active = cells.filter(cell => cell.floors > floor);
        const cellAt = (c, r) => active.find(cell => cell.column === c && cell.row === r);
        for (const cell of active) {
            if (!cell.hall || floor === 0) floorRect(cell.x, cell.z, 20, 20, base, `floor ${floor}`);
            for (const [dc, dr, yaw] of [[1, 0, 0], [0, 1, -Math.PI / 2], [-1, 0, Math.PI], [0, -1, Math.PI / 2]]) {
                const next = cellAt(cell.column + dc, cell.row + dr);
                const u = cell.x + dc * 10, v = cell.z + dr * 10;
                const exterior = !next;
                if (!exterior && (dc < 0 || dr < 0 || (cell.hall && next.hall))) continue;
                const entrance = floor === 0 && cell === entry && dr === 1;
                const passage = next && !(cell.hall && cell.row === 0);
                const offset = passage && cell.hall && dc === 1 ? 5 : 0;
                const label = entrance ? 'doorway' : `${exterior ? 'exterior' : 'passage'} ${floor} ${cell.column} ${cell.row} ${dc} ${dr}`;
                const opening = entrance || passage ? 'door' :
                    exterior && !cell.hall && (cell.column + cell.row + floor + dc + variant) % 2 === 0 ? 'window' : null;
                wall(u, v, yaw, base, opening, exterior, label, offset);
                if (passage) portals.push({
                    floor, from: cell, to: next,
                    x: u + Math.sin(yaw) * offset, z: v + Math.cos(yaw) * offset,
                    nx: dc, nz: dr
                });
            }
        }
        if (plan.floors > 1) {
            if (floor > 0) floorRect(hallX, hallZ + 15, 20, 10, base, `upper landing ${floor}`);
            if (floor < plan.floors - 1) {
                add(`stairs ${floor} lower`, 'Wood_Steps_Stucco', hallX - 5, base, hallZ + 5, 10, 10, 10, -Math.PI / 2);
                floorRect(hallX, hallZ - 15, 20, 10, base + 12, `turn landing ${floor}`);
                add(`stairs ${floor} upper`, 'Wood_Steps_Stucco', hallX + 5, base + 12, hallZ - 5, 10, 10, 10, Math.PI / 2);
            } else {
                add('stairwell guard', 'Wood_Railing_Straight', hallX - 5, base, hallZ + 5);
            }
        }
    }
    function roof(u, v, w, d, floors, label) {
        const base = floors * storeyHeight + 0.08;
        for (let dx = -w / 2 + 5; dx < w / 2; dx += 10) {
            for (const sign of [-1, 1]) {
                add(`${sign > 0 ? 'front' : 'back'} roof ${label} ${dx}`, 'Roof_Straight_Side_Eave',
                    u + dx, base, v + sign * d / 4, d / 2, 10, 10, -sign * Math.PI / 2);
            }
        }
    }
    if (plan.wing) {
        roof(-10, 0, 40, depth, plan.floors, 'main');
        roof(20, 20, 20, 20, 1, 'wing');
    } else roof(0, 0, width, depth, plan.floors, 'main');
    add('chimney', variant % 2 ? 'Roof_Prop_Chimney_Pipe' : 'Roof_Prop_Chimney_Stone',
        -width / 4, plan.floors * storeyHeight + 8, -5, 6);
    const entrance = point(entry.x, 0.08, depth / 2);
    return {
        name, plan, items, cells, portals, width, depth, point, hallX, hallZ, entrance,
        center: { x, y: 0, z }, angle
    };
}

export function townBuildings() {
    const houses = [];
    const streets = [-420, -300, -180, -60, 60, 180, 300, 420];
    const plots = [[-714, -596], [-544, -216], [-164, -36], [36, 164], [216, 544], [596, 714]];
    let index = 0;
    for (let row = 0; row < streets.length - 1; row++) {
        const z = (streets[row] + streets[row + 1]) / 2;
        for (let district = 0; district < plots.length; district++) {
            const [min, max] = plots[district];
            const count = max - min > 300 ? 5 : 2;
            const spacing = (max - min) / count;
            for (let slot = 0; slot < count; slot++) {
                const x = min + spacing * (slot + 0.5);
                if ((district === 1 || district === 4) && row % 2 === 0 && Math.abs(Math.abs(x) - 380) < 55) continue;
                const variant = index++;
                if (row === 3 && district === 5 && slot === 1) continue;
                let plan = buildingPlans[variant % buildingPlans.length];
                if (plan.columns * 20 > spacing - 4) plan = buildingPlans[2 + variant % 2];
                houses.push(buildHouse({
                    name: `Town house ${row + 1} ${district + 1} ${slot + 1} ${plan.id}`,
                    plan, x, z, angle: (row + slot + district) % 2 ? Math.PI : 0, variant
                }));
            }
        }
    }
    return houses;
}
