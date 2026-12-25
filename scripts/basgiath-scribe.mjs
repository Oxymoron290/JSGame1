import { nativeBounds, placeOnGround, sceneTemplate, vector } from './basgiath-shared.mjs';
import { archMesh, archHalfSpan, stoneArch } from './basgiath-arches.mjs';

const FLOOR = 'assets/FertileSoil/dungeon_collection/Floor_Square.obj';
const CEILING = 'assets/FertileSoil/dungeon_collection/Floor_Square_Full.obj';
const WALL = 'assets/FertileSoil/dungeon_collection/Wall_Straight.obj';
const RACK = 'assets/Furniture/rack.obj';
const TABLE = 'assets/Furniture/table.obj';
const CHAIR = 'assets/Furniture/chair.obj';
const BOOK = 'assets/Furniture/book.obj';
const PILLAR = 'assets/FertileSoil/dungeon_collection/Pillar_Side.obj';
const PILLAR_CAP = 'assets/FertileSoil/dungeon_collection/Pillar_Top_Side.obj';
const PEDESTAL = 'assets/FertileSoil/dungeon_collection/Pedestal.obj';
const CELL_DOOR = 'assets/FertileSoil/dungeon_collection/Wall_Cell_Door.obj';
const CELL_FRAME = 'assets/FertileSoil/dungeon_collection/Wall_Cell_Doorframe.obj';
const LAMP = 'assets/FertileSoil/modular_village/Wall_Prop_Lamp.obj';
const CRATE = 'assets/FertileSoil/modular_village/Prop_Crate_1.obj';
const BANNER = 'assets/FertileSoil/modular_temple/Prop_Flag_Stars.obj';
const PALETTE = 'assets/basgiath-scribe/';
const STONE = PALETTE + 'stonework.mtl';
const MASONRY = PALETTE + 'masonry.mtl';
const FLAGSTONES = PALETTE + 'flagstones.mtl';
const STAIR_STONE = PALETTE + 'stair-stone.mtl';
const BINDINGS = ['oxblood', 'indigo', 'ochre'].map(color => PALETTE + color + '.mtl');
const VILLAGE = 'assets/FertileSoil/modular_village/Materials_Modular_Village.mtl';
const TEMPLE = 'assets/FertileSoil/modular_temple/Materials_Modular_Temple.mtl';

const FLOOR_Y = -24;
const ROOF_Y = 14;
const wallScale = vector(10, ROOF_Y - FLOOR_Y, 10);
const defaultRotation = () => vector(0, 0, 0);
const stoneMeshes = new Set([FLOOR, CEILING, WALL, PILLAR, PILLAR_CAP, PEDESTAL, CELL_FRAME, LAMP]);
const tableHeight = nativeBounds(TABLE).max.y - nativeBounds(TABLE).min.y;
const rackBase = nativeBounds(RACK).min.y;
const shelfLevels = [0.150078, 0.450078];

export function buildScene() {
    const scene = sceneTemplate();
    scene.skybox.parameters.exposure = 0.5;
    scene.lighting = {
        mode: 'fixed',
        skyColor: '#e3e7ef',
        groundColor: '#526075',
        ambientIntensity: 5.5,
        sunColor: '#ffe4bc',
        sunIntensity: 0.35,
        localIntensity: 4.2
    };

    const add = (name, mesh, position, scale, rotation = defaultRotation(), options = {}) => {
        const item = {
            name, mesh, material: stoneMeshes.has(mesh) ? STONE : mesh.replace(/\.obj$/i, '.mtl'),
            position, rotation, scale,
            ...options
        };
        scene.objects.push(item);
        return item;
    };
    const ground = (name, mesh, x, z, y, scale, options = {}, rotation = defaultRotation()) =>
        add(name, mesh, vector(x, placeOnGround(mesh, y, scale), z), scale, rotation,
            { footprintAnchor: { x, z }, ...options });
    const wall = (name, x, z, yaw = 0, scale = wallScale) =>
        add(name, WALL, vector(x, FLOOR_Y, z), scale, vector(0, yaw, 0), { material: MASONRY });
    const portal = (name, x, z, width, height, yaw = 0, base = FLOOR_Y, span = 0) => {
        const depth = 4;
        const { position, scale, footprintAnchor } = stoneArch(x, base, z, width, height, depth, yaw);
        add(name, archMesh, position, scale, vector(0, yaw, 0), {
            footprintAnchor, material: PALETTE + 'arches.mtl'
        });
        if (!span) return;
        const half = archHalfSpan(width) - 0.06;
        const panel = (label, center, bottom, length, rise) =>
            add(`${name} ${label}`, WALL, vector(x + center * Math.cos(yaw) + 5 * Math.sin(yaw), bottom,
                z - center * Math.sin(yaw) + 5 * Math.cos(yaw)),
            vector(length / 1.1, rise, 10), vector(0, yaw, 0), { material: MASONRY });
        for (const side of [-1, 1]) {
            panel(`jamb infill ${side}`, side * (span + half) / 2, base, span - half, ROOF_Y - base);
        }
        panel('header', 0, base + height - 0.08, 2 * (half + 0.1), ROOF_Y - base - height + 0.08);
    };
    const runner = (name, x, y, z, width, length, binding) =>
        add(name, FLOOR, vector(x, y + 0.04, z), vector(width, 1, length),
            defaultRotation(), { collision: false, material: binding });
    const sconce = (name, x, z, bottom, yaw) =>
        ground(name, LAMP, x, z, bottom, vector(2, 4.5, 2), { collision: false }, vector(0, yaw, 0));
    const pier = (name, x, z, height, width = 6) => {
        const position = vector(x + width / 2, FLOOR_Y, z - width / 2);
        const scale = vector(width, height, width);
        add(`${name} shaft`, PILLAR, position, scale, defaultRotation(), { footprintAnchor: { x, z } });
        add(`${name} capital`, PILLAR_CAP, position, scale, defaultRotation(), { footprintAnchor: { x, z } });
    };
    const bound = (name, x, z, surface, scale, color, yaw = 0, anchor = { x, z }) =>
        ground(name, BOOK, x, z, surface, scale,
            { collision: false, footprintAnchor: anchor, material: BINDINGS[color % BINDINGS.length] }, vector(0, yaw, 0));
    const shelve = (label, x, z, shelfScale, sides = [-1, 1]) => {
        for (const side of sides) {
            for (const [tier, level] of shelfLevels.entries()) {
                for (const [index, offset] of [-2, -1, 0, 1, 2].entries()) {
                    const seed = Math.abs(x + z + 2 * index + tier + side);
                    const scale = vector(4.5 + seed % 3, 6 + seed % 4, 9 + seed % 5);
                    bound(`${label} ${x},${z},${side},${tier + 1},${index + 1}`,
                        x + side * 1.5, z + offset, FLOOR_Y + (level - rackBase) * shelfScale.y,
                        scale, seed, side === 1 ? Math.PI : 0, { x, z });
                }
            }
        }
    };
    const ironDoor = (name, x, z, size, height, yaw, initiallyOpen, openAngle) => {
        // The native panel lies at local z=-0.5; place its centre in the arch.
        const position = vector(x + size * 0.5 * Math.sin(yaw), FLOOR_Y,
            z + size * 0.5 * Math.cos(yaw));
        const scale = vector(size, height, size);
        const footprintAnchor = { x, z };
        add(`${name} surround`, CELL_FRAME, position, scale, vector(0, yaw, 0), { footprintAnchor });
        add(`${name} barred door`, CELL_DOOR, position, scale, vector(0, yaw, 0), {
            footprintAnchor, material: STONE,
            door: { interactable: true, initiallyOpen, openAngle, hinge: vector(-0.35, 0, -0.5), sound: 'gate' }
        });
    };

    scene.arrivals = {
        start: { position: vector(0, -4.2, -100), yaw: Math.PI },
        fromInterior: { position: vector(0, -4.2, -100), yaw: Math.PI }
    };
    scene.gates = [{
        id: 'to-interior',
        center: vector(0, -4.2, -108),
        normal: vector(0, 0, -1),
        halfWidth: 8,
        minY: -6,
        maxY: 3,
        destination: { scene: 'entities/basgiath_interior.json', arrival: 'fromScribe' }
    }];

    for (let x = -55; x <= 55; x += 10) {
        for (let z = -45; z <= 45; z += 10) {
            add(`Archive floor ${x},${z}`, FLOOR, vector(x, FLOOR_Y, z), vector(10, 1, 10),
                defaultRotation(), { material: FLAGSTONES, footstepSurface: 'stone' });
            add(`Vaulted ceiling ${x},${z}`, CEILING, vector(x, ROOF_Y - 1, z), vector(10, 1, 10));
        }
    }

    for (const x of [-55, -44, -33, -22, -11, 11, 22, 33, 44, 55]) {
        wall(`South arcade ${x}`, x, -45);
        wall(`North arcade ${x}`, x, 55);
    }
    for (const z of [-44, -33, -22, -11, 0, 11, 22, 33, 44]) {
        wall(`West arcade ${z}`, -64.5, z, -Math.PI / 2);
        wall(`East arcade ${z}`, 64.5, z, Math.PI / 2);
    }
    for (const z of [-36, -16, 4, 24, 44]) {
        for (const side of [-1, 1]) {
            pier(`Archive gallery pier ${side},${z}`, side * 36, z, 36, 5);
            sconce(`Archive gallery sconce ${side},${z}`, side * 34.2, z, FLOOR_Y + 10,
                side === -1 ? 0 : Math.PI);
        }
        add(`Archive gallery crossbeam ${z}`, CEILING, vector(0, 10, z), vector(74, 3, 2),
            defaultRotation(), { collision: false });
    }

    portal('Descending portal arch', 0, -50, 24, 20, 0, FLOOR_Y, 5.5);
    for (let step = 0; step <= 33; step++) {
        const y = FLOOR_Y + step * 0.6;
        const z = -50.8 - step * 1.5;
        add(`Grand stair ${String(step + 1).padStart(2, '0')}`, FLOOR,
            vector(0, y, z), vector(26, 1, 2), defaultRotation(),
            { material: STAIR_STONE, footstepSurface: 'stone' });
        runner(`Grand stair runner ${step + 1}`, 0, y, z + 0.25, 4.5, 1.5, BINDINGS[0]);
        if (step > 0) {
            add(`Grand stair riser ${step}`, CEILING, vector(0, y - 0.6, z + 0.97), vector(26, 0.6, 0.06),
                defaultRotation(), { collision: false });
        }
    }
    add('Stair head landing', FLOOR, vector(0, -4.2, -105), vector(26, 1, 12),
        defaultRotation(), { material: FLAGSTONES, footstepSurface: 'stone' });
    portal('Upper stair gateway', 0, -101, 24, 17, 0, -4.2, 13);
    for (let i = 0; i <= 5; i++) {
        const z = -51.5 - i * 11;
        wall(`East stair vault ${i}`, 18, z, Math.PI / 2);
        wall(`West stair vault ${i}`, -18, z, -Math.PI / 2);
        if (i % 2 === 0) {
            for (const side of [-1, 1]) {
                sconce(`Stair gallery sconce ${side},${i}`, side * 12.1, z, FLOOR_Y + i * 4 + 9,
                    side === -1 ? 0 : Math.PI);
            }
        }
    }
    for (const x of [-11, 0, 11]) wall(`Stair landing rear wall ${x}`, x, -106);
    for (let x = -10; x <= 10; x += 10) {
        for (let z = -55; z >= -105; z -= 10) {
            add(`Stair vault ceiling ${x},${z}`, CEILING, vector(x, ROOF_Y - 1, z),
                vector(10, 1, z === -105 ? 12 : 10));
        }
    }

    for (const x of [39, 50, 58]) {
        wall(`Copyist wing south wall ${x}`, x, -22);
        wall(`Copyist wing north wall ${x}`, x, 32);
    }
    for (const z of [-22, -11, 11, 22]) {
        wall(`Library to copyist screen ${z}`, 39, z, Math.PI / 2);
    }
    portal('Copyist wing arch', 34, 1.5, 18, 16, Math.PI / 2, FLOOR_Y, 7);
    for (const x of [38, 54.5]) wall(`Workroom dividing screen ${x}`, x, 5);
    portal('Workroom connecting arch', 46.25, 0, 18, 16, 0, FLOOR_Y, 2.8);
    ironDoor('Workroom', 46.25, 0, 16, 15, 0, true, Math.PI / 2);

    for (const x of [-5, 5]) {
        for (const z of [54, 62, 70, 78]) {
            add(`Cataloguing floor ${x},${z}`, FLOOR, vector(x, FLOOR_Y, z),
                vector(10, 1, 8), defaultRotation(), { material: FLAGSTONES, footstepSurface: 'stone' });
            add(`Cataloguing vault ${x},${z}`, CEILING, vector(x, ROOF_Y - 1, z),
                vector(10, 1, 10));
        }
    }
    for (const z of [56, 67, 78]) {
        wall(`Royal Vault east pier ${z}`, 14.5, z, Math.PI / 2);
        wall(`Royal Vault west pier ${z}`, -14.5, z, -Math.PI / 2);
    }
    for (const x of [-11, 0, 11]) wall(`Royal Vault sealed end ${x}`, x, 85);
    portal('Royal Vault inner arch', 0, 50, 22, 19, 0, FLOOR_Y, 5.5);
    ironDoor('Royal Vault', 0, 76, 22, 21, 0, false, -Math.PI / 2);
    runner('Royal Vault approach runner', 0, FLOOR_Y, 61.5, 5.5, 23, BINDINGS[1]);
    for (const side of [-1, 1]) {
        ground(`Royal Vault standards ${side}`, BANNER, side * 6.5, 71, FLOOR_Y + 6,
            vector(5, 12, 5), { collision: false, material: TEMPLE }, vector(0, Math.PI, 0));
        sconce(`Royal Vault sconce ${side}`, side * 8.5, 62, FLOOR_Y + 10,
            side === -1 ? 0 : Math.PI);
    }

    for (const x of [-25, -15, 15, 25]) {
        for (const z of [-15, -4, 7, 18]) {
            const shelfScale = vector(6, 26, 8);
            const shelfY = placeOnGround(RACK, FLOOR_Y, shelfScale);
            add(`Archive stack ${x},${z}`, RACK, vector(x, shelfY, z), shelfScale,
                defaultRotation(), { footprintAnchor: { x, z } });
            shelve('Archive spine', x, z, shelfScale);
        }
    }

    for (const x of [-10, 10]) {
        for (const z of [-31, -22]) {
            const scale = vector(8, 8, 6);
            ground(`Reading table ${x},${z}`, TABLE, x, z, FLOOR_Y, scale);
            for (const side of [-1, 1]) {
                const chairScale = vector(2.6, 6, 2.6);
                ground(`Reader's chair ${x},${z},${side}`, CHAIR,
                    x + side * 4.7, z, FLOOR_Y, chairScale,
                    { footprintAnchor: { x, z } }, vector(0, side * Math.PI / 2, 0));
            }
            bound(`Study volume ${x},${z}`, x, z, FLOOR_Y + scale.y * tableHeight, vector(5, 6, 7),
                Math.abs(x + z));
        }
    }
    for (const side of [-1, 1]) {
        runner(`Reading bay rug ${side}`, side * 10, FLOOR_Y, -26.5, 15, 16, BINDINGS[1]);
        runner(`Reading bay rug border ${side}`, side * 17.25, FLOOR_Y, -26.5, 0.5, 16, BINDINGS[2]);
    }
    runner('Entry processional runner', 0, FLOOR_Y, -30.5, 4.5, 38.8, BINDINGS[0]);
    runner('Index rotunda inlay', 0, FLOOR_Y, 0, 12, 15, BINDINGS[2]);
    runner('Index rotunda rug', 0, FLOOR_Y + 0.025, 0, 11, 14, BINDINGS[0]);

    for (const x of [-8, 8]) {
        for (const z of [-8, 8]) {
            pier(`Rotunda pier ${x},${z}`, x, z, 28);
            sconce(`Index arcade sconce ${x},${z}`, x, z - Math.sign(z) * 1.8, FLOOR_Y + 11,
                z > 0 ? Math.PI / 2 : -Math.PI / 2);
        }
    }
    ground('Index lectern pedestal', PEDESTAL, 0, 0, FLOOR_Y, vector(8, 8, 8));
    bound('Central index volume', 0, 0, FLOOR_Y + 4.8, vector(6, 9, 8), 2);

    for (const z of [-17, -7, 8, 19]) {
        const scale = vector(6, 24, 8);
        ground(`Workroom catalogue rack ${z}`, RACK, 52, z, FLOOR_Y, scale);
        shelve('Workroom spine', 52, z, scale, [-1]);
    }
    for (const [name, x, z] of [
        ['Storage sorting table', 39.5, -15],
        ['Copyist folio table', 39.5, 13]
    ]) {
        const scale = vector(7, 8, 8);
        ground(name, TABLE, x, z, FLOOR_Y, scale);
        for (const [i, offset] of [-1.5, 0, 1.5].entries()) {
            const folio = vector(6, 6, 7);
            add(`${name} laid folio ${i + 1}`, BOOK,
                vector(x + offset, FLOOR_Y + scale.y * tableHeight + folio.z * 0.03, z),
                folio, vector(Math.PI / 2, 0, 0),
                { collision: false, footprintAnchor: { x, z }, material: BINDINGS[i] });
        }
        sconce(`${name} lamp`, x, z - 3, FLOOR_Y + 9, Math.PI / 2);
    }
    for (const [x, z, height] of [[57, -18, 0], [57, -14.5, 0], [57, -18, 2.5], [57, -11, 0]]) {
        ground(`Catalogue shipping crate ${x},${z},${height}`, CRATE, x, z, FLOOR_Y + height,
            vector(3, 2.5, 3), { material: VILLAGE });
    }

    return scene;
}
