import { nativeBounds, placeOnGround, sceneTemplate, vector } from './basgiath-shared.mjs';
import { archMesh, stoneArch } from './basgiath-arches.mjs';

const village = 'assets/FertileSoil/modular_village/';
const temple = 'assets/FertileSoil/modular_temple/';
const furniture = 'assets/Furniture/';
const dungeon = 'assets/FertileSoil/dungeon_collection/';
const practice = 'assets/Quaternius/medieval-pack-modular/OBJ/';
const decor = 'assets/basgiath-interior/';
const stone = decor + 'keep-stone.mtl';
const templeMaterials = temple + 'Materials_Modular_Temple.mtl';
const villageMaterials = village + 'Materials_Modular_Village.mtl';
const stoneSurface = 2.0625;
const hallCeiling = 42;
const rotundaCeiling = 50;

const scale = (x, y = x, z = x) => vector(x, y, z);
const rotation = (y = 0, z = 0) => vector(0, y, z);
const round = value => Number(value.toFixed(4));

export function buildScene() {
    const scene = sceneTemplate();
    const items = scene.objects;
    let serial = 0;

    function add(name, mesh, position, size, yaw = 0, options = {}) {
        const item = {
            name: `${name} ${++serial}`,
            mesh,
            position: vector(round(position.x), round(position.y), round(position.z)),
            rotation: rotation(round(yaw), round(options.tilt || 0)),
            scale: size
        };
        if (options.material) item.material = options.material;
        if (options.collision !== undefined) item.collision = options.collision;
        if (options.footstepSurface) item.footstepSurface = options.footstepSurface;
        items.push(item);
        return item;
    }

    function floorTile(name, mesh, x, z, y = 0, material, surface = 'stone') {
        const size = scale(10, 10, 10);
        return add(name, mesh, vector(x, placeOnGround(mesh, y, size), z), size, 0, {
            material, collision: true, footstepSurface: surface
        });
    }

    function floorRect(name, bounds, mesh = village + 'Stone_Floor_1.obj', material = village + 'Materials_Modular_Village.mtl', surface = 'stone') {
        for (let x = bounds.x0 + 5; x < bounds.x1; x += 10) {
            for (let z = bounds.z0 + 5; z < bounds.z1; z += 10) {
                floorTile(name, mesh, x, z, bounds.y || 0, material, surface);
            }
        }
    }

    function ceilingRect(name, bounds, y, mesh = village + 'Stone_Floor_1.obj', material = village + 'Materials_Modular_Village.mtl') {
        for (let x = bounds.x0 + 5; x < bounds.x1; x += 10) {
            for (let z = bounds.z0 + 5; z < bounds.z1; z += 10) {
                const size = scale(10, 10, 10);
                add(name, mesh, vector(x, placeOnGround(mesh, y, size), z), size, 0, {
                    material, collision: true
                });
            }
        }
    }

    function wallPanel(name, axis, x, z, baseY = 0, height = 22, tiltZ = 0, width = 10) {
        const yaw = axis === 'x' ? Math.PI / 2 : 0;
        const size = scale(10, height, width);
        const center = axis === 'x' ? vector(x, 0, z - 5.21875) : vector(x + 5.21875, 0, z);
        const mesh = village + 'Stone_Wall_1.obj';
        const item = add(name, mesh,
            vector(center.x, tiltZ ? baseY : placeOnGround(mesh, baseY, size), center.z),
            size, yaw, { material: tiltZ ? villageMaterials : stone, collision: true });
        if (tiltZ) item.rotation.z = tiltZ;
    }

    function roomWalls(name, bounds, openings = [], height = 24) {
        for (const [side, axis, start, end, plane] of [
            ['north', 'x', bounds.x0, bounds.x1, bounds.z0], ['south', 'x', bounds.x0, bounds.x1, bounds.z1],
            ['west', 'z', bounds.z0, bounds.z1, bounds.x0], ['east', 'z', bounds.z0, bounds.z1, bounds.x1]
        ]) {
            const fill = (from, to) => {
                for (let left = from; left < to; left += 10) {
                    const width = Math.min(10, to - left);
                    const center = left + width / 2;
                    wallPanel(name, axis, axis === 'x' ? center : plane, axis === 'x' ? plane : center,
                        bounds.y || 0, height, 0, width);
                }
            };
            let cursor = start;
            for (const { at, width } of openings.filter(opening => opening.side === side).sort((a, b) => a.at - b.at)) {
                fill(cursor, Math.min(end, at - width / 2));
                cursor = Math.max(cursor, at + width / 2);
            }
            fill(cursor, end);
        }
    }

    function lamp(name, x, z, yaw = 0, y = 9) {
        const mesh = village + 'Wall_Prop_Lamp.obj';
        const size = scale(8);
        add(name, mesh, vector(x, placeOnGround(mesh, y, size), z), size, yaw, {
            material: stone, collision: false
        });
    }

    function furnitureItem(name, mesh, x, z, size, yaw = 0, surface, groundY = stoneSurface) {
        const path = furniture + mesh + '.obj';
        const y = placeOnGround(path, groundY, size);
        return add(name, path, vector(x, y, z), size, yaw, {
            collision: true,
            ...(surface ? { footstepSurface: surface } : {})
        });
    }

    function overlay(name, x, y, z, width, length, material = 'runner') {
        return add(name, dungeon + 'Floor_Square.obj', vector(x, y + 0.055, z), scale(width, 1, length), 0,
            { material: decor + material + '.mtl', collision: false });
    }

    function banner(name, x, z, bottom, yaw, size = scale(10)) {
        const mesh = temple + 'Prop_Flag_Eclipse.obj';
        const depth = 0.36 * size.z;
        add(name, mesh, vector(x - Math.sin(yaw) * depth, placeOnGround(mesh, bottom, size),
            z - Math.cos(yaw) * depth), size, yaw, { material: templeMaterials, collision: false });
    }

    function volume(name, x, z, y, size, yaw = 0) {
        const mesh = furniture + 'book.obj';
        add(name, mesh, vector(x, placeOnGround(mesh, y, size), z), size, yaw,
            { material: stone, collision: false });
    }

    function tabletop(mesh, groundY, height) {
        const { min, max } = nativeBounds(furniture + mesh + '.obj');
        return groundY + (max.y - min.y) * height;
    }

    function footlocker(name, x, z, groundY = 1) {
        const mesh = village + 'Prop_Crate_1.obj';
        const size = scale(2.75, 2.35, 2.4);
        add(name, mesh, vector(x, placeOnGround(mesh, groundY, size), z), size, 0,
            { material: villageMaterials, collision: true });
    }

    function room(name, bounds, floorMesh, floorMaterial, openings = [], surface = 'stone') {
        floorRect(name + ' floor', bounds, floorMesh, floorMaterial, surface);
        roomWalls(name + ' wall', bounds, openings);
        ceilingRect(name + ' roof', bounds, 24, floorMesh, floorMaterial);
    }

    function roomDoor(name, x, z, floorY, ornate = false, openAngle = -Math.PI / 2) {
        const mesh = village + (ornate ? 'Wall_Prop_Door_Ornate.obj' : 'Wall_Prop_Door_Simple.obj');
        const size = scale(12.8);
        // The native leaf runs along local Z, with its hinge at the positive end.
        const item = add(name, mesh, vector(x - 0.01875 * size.z, floorY, z + 0.35 * size.x),
            size, Math.PI / 2, { material: villageMaterials, collision: true });
        item.door = {
            interactable: true, initiallyOpen: true,
            hinge: vector(0.35, 0, 0.35), openAngle
        };
    }

    scene.skybox = {
        ...scene.skybox,
        timeOfDay: { mode: 'cycle', duration: 240, startHour: 6, stars: true }
    };
    scene.skybox.parameters.exposure = 0.5;
    scene.lighting = {
        mode: 'fixed',
        skyColor: '#f4e9d8',
        groundColor: '#6b6262',
        ambientIntensity: 8.5,
        sunColor: '#ffe1bb',
        sunIntensity: 0.15,
        localIntensity: 2.5
    };

    const hall = { x0: -40, x1: 40, z0: -112, z1: -52 };
    floorRect('Gathering hall stone', hall);
    roomWalls('Gathering hall', hall, [{ side: 'north', at: 0, width: 20 }, { side: 'south', at: 0, width: 20 }],
        hallCeiling);
    const gateWidth = 16, gateHeight = 18, gateTop = stoneSurface + gateHeight;
    const exteriorArch = stoneArch(0, stoneSurface, hall.z0, gateWidth, gateHeight, 6);
    add('Gathering hall exterior gate arch', archMesh, exteriorArch.position, exteriorArch.scale, 0, {
        material: stone, collision: true
    });
    const gateEdge = gateWidth / 2 - 0.06;
    for (const side of [-1, 1]) {
        wallPanel('Gathering hall exterior gate jamb infill', 'x', side * (10 + gateEdge) / 2,
            hall.z0, 0, hallCeiling, 0, 10 - gateEdge);
    }
    for (const x of [-5, 5]) {
        wallPanel('Gathering hall exterior gate lintel', 'x', x, hall.z0, gateTop - 0.05, hallCeiling - gateTop + 0.05);
        wallPanel('Gathering hall passage upper header', 'x', x, hall.z1, 24, hallCeiling - 24);
    }
    ceilingRect('Gathering hall roof', hall, hallCeiling);
    overlay('Gathering hall processional runner', 0, stoneSurface, -82, 8, 56);
    for (const side of [-1, 1]) {
        for (const z of [-92, -71]) {
            banner('Gathering hall Riders standard', side * 38.8, z, 8, side * -Math.PI / 2);
        }
        banner('Gathering hall threshold standard', side * 20, -53.1, 23, Math.PI, scale(11));
    }
    const rotundaFloor = { x0: -40, x1: 40, z0: -40, z1: 40 };
    floorRect('Dragon Rotunda stone', rotundaFloor,
        temple + 'Floor_Normal_Square.obj', temple + 'Materials_Modular_Temple.mtl');
    const rotundaRadius = 20 / (2 * Math.sin(Math.PI / 12));
    const wallCenterRadius = rotundaRadius * Math.cos(Math.PI / 12);
    for (let side = 0; side < 12; side++) {
        if ([0, 3, 6, 9].includes(side)) continue;
        const phi = side * Math.PI / 6;
        const radial = vector(Math.sin(phi), 0, Math.cos(phi));
        const tangentYaw = Math.PI / 2 + phi;
        const x = wallCenterRadius * radial.x;
        const z = wallCenterRadius * radial.z;
        const size = scale(10, rotundaCeiling, 20);
        const mesh = village + 'Stone_Wall_1.obj';
        add('Dragon Rotunda polygon wall', mesh,
            vector(x - radial.x * 5.21875, placeOnGround(mesh, 0, size), z - radial.z * 5.21875),
            size, tangentYaw, { material: stone, collision: true });
    }
    ceilingRect('Dragon Rotunda vaulted roof', rotundaFloor, rotundaCeiling,
        temple + 'Floor_Normal_Square.obj', temple + 'Materials_Modular_Temple.mtl');
    overlay('Dragon Rotunda heraldic floor inlay', 0, 2, 0, 19, 19, 'dragon-inlay');
    for (const phi of [Math.PI / 6, 5 * Math.PI / 6, 7 * Math.PI / 6, 11 * Math.PI / 6]) {
        banner('Dragon Rotunda standard', 36 * Math.sin(phi), 36 * Math.cos(phi), 10, phi + Math.PI,
            scale(11));
    }
    const northPassage = { x0: -10, x1: 10, z0: -52, z1: -36 };
    floorRect('Rotunda north passage', northPassage);
    const westPassage = { x0: -54, x1: -36, z0: -10, z1: 10 };
    floorRect('Rotunda west passage', westPassage);
    const eastPassage = { x0: 36, x1: 56, z0: -10, z1: 10 };
    floorRect('Rotunda east passage', eastPassage);
    const southPassage = { x0: -10, x1: 10, z0: 38, z1: 58 };
    floorRect('Rotunda south passage', southPassage);

    for (const x of [-10, 10]) {
        for (let z = -47; z < -32; z += 10) wallPanel('North passage side', 'z', x, z, 0, 24);
        for (const z of [43, 53]) wallPanel('South passage side', 'z', x, z, 0, 24);
    }
    for (const z of [-10, 10]) {
        for (let x = -49; x < -34; x += 10) wallPanel('West passage side', 'x', x, z, 0, 24);
        for (let x = 41; x < 56; x += 10) wallPanel('East passage side', 'x', x, z, 0, 24);
    }
    for (const x of [-5, 5]) {
        wallPanel('Rotunda north portal upper header', 'x', x, -37, 24, rotundaCeiling - 24);
        wallPanel('Rotunda south portal upper header', 'x', x, 37, 24, rotundaCeiling - 24);
    }
    for (const z of [-5, 5]) {
        wallPanel('Rotunda west portal upper header', 'z', -37, z, 24, rotundaCeiling - 24);
        wallPanel('Rotunda east portal upper header', 'z', 37, z, 24, rotundaCeiling - 24);
    }
    ceilingRect('Rotunda north passage roof', northPassage, 24);
    ceilingRect('Rotunda west passage roof', westPassage, 24);
    ceilingRect('Rotunda east passage roof', eastPassage, 24);
    ceilingRect('Rotunda south passage roof', southPassage, 24);

    const dorms = { x0: -104, x1: -54, z0: -24, z1: 26 };
    room('First-year communal dormitory', dorms, village + 'Wood_Floor_Straight_1.obj',
        village + 'Materials_Modular_Village.mtl', [{ side: 'east', at: 0, width: 20 }, { side: 'north', at: -79, width: 10 }], 'wood');

    const commons = { x0: -104, x1: -54, z0: -54, z1: -24 };
    room('First-year commons', commons, village + 'Wood_Floor_Straight_1.obj',
        village + 'Materials_Modular_Village.mtl', [{ side: 'south', at: -79, width: 10 }], 'wood');

    const study = { x0: 56, x1: 106, z0: -42, z1: -12 };
    room('Academic study hall', study, village + 'Stone_Floor_2.obj',
        village + 'Materials_Modular_Village.mtl', [{ side: 'south', at: 61, width: 10 }]);

    const library = { x0: 56, x1: 106, z0: 8, z1: 48 };
    room('Library and archive commons', library, village + 'Stone_Floor_2.obj',
        village + 'Materials_Modular_Village.mtl', [
            { side: 'north', at: 61, width: 10 },
            { side: 'east', at: 28, width: 20 },
            { side: 'south', at: 82, width: 10 }
        ]);

    const briefing = { x0: 56, x1: 106, z0: 48, z1: 98 };
    room('Battle Brief classroom', briefing, village + 'Stone_Floor_1.obj',
        village + 'Materials_Modular_Village.mtl', [{ side: 'north', at: 82, width: 10 }]);

    const sparring = { x0: -30, x1: 30, z0: 58, z1: 108 };
    room('Sparring chamber', sparring, village + 'Stone_Floor_1.obj',
        village + 'Materials_Modular_Village.mtl', [{ side: 'north', at: 0, width: 20 }]);

    roomDoor('Commons door', -79, -24, 1);
    roomDoor('Study hall door', 61, -12, stoneSurface, false, Math.PI / 2);
    roomDoor('Library door', 61, 8, stoneSurface, true);
    roomDoor('Battle Brief door', 82, 48, stoneSurface, true);

    const vestibule = { x0: 56, x1: 66, z0: -12, z1: 8 };
    floorRect('Academic wing vestibule', vestibule);
    ceilingRect('Academic wing vestibule roof', vestibule, 24);
    for (const z of [-7, 3]) wallPanel('Academic vestibule east wall', 'z', 66, z, 0, 24);

    for (const x of [-30, -18, -6, 6, 18, 30]) {
        const size = scale(6, hallCeiling / 4.15, 6);
        const correction = 3;
        const parts = [
            ['Pillar_Large_Base', 0],
            ['Pillar_Large_Middle', size.y],
            ['Pillar_Large_Middle', size.y * 2],
            ['Pillar_Large_Top', size.y * 3]
        ];
        for (const [part, y] of parts) {
            const mesh = temple + part + '.obj';
            add('Six-pillar gathering threshold', mesh,
                vector(x + correction, placeOnGround(mesh, y, size), -58 - correction),
                size, 0, { material: temple + 'Materials_Modular_Temple.mtl', collision: true });
        }
    }

    const bunkSize = scale(6);
    for (const x of [-96, -62]) {
        for (const z of [-14, 16]) {
            const inward = Math.sign(-79 - x);
            const yaw = inward === 1 ? 0 : Math.PI;
            furnitureItem('Dormitory bunk', 'bed', x, z, bunkSize, yaw, undefined, 1);
            footlocker('Dormitory cadet footlocker', x + inward * 7.5, z);
        }
    }
    for (const x of [-91, -69]) {
        furnitureItem('Commons long table', 'table_simple', x, -39, scale(8, 8, 8), 0, undefined, 1);
        furnitureItem('Commons bench', 'bench', x, -35, scale(7), Math.PI, undefined, 1);
        furnitureItem('Commons bench', 'bench', x, -43, scale(7), 0, undefined, 1);
    }
    for (const x of [-99, -59]) {
        furnitureItem('Commons bookcase', 'rack', x, -38, scale(12), Math.PI / 2, undefined, 1);
        for (const offset of [-2, 0, 2]) {
            volume('Commons shared volume', x + offset, -38, 1 + 0.15 * 12, scale(4, 5, 8), Math.PI / 2);
        }
    }

    for (const x of [72, 90]) {
        for (const z of [-35, -23]) {
            furnitureItem('Study table', 'table', x, z, scale(8));
            furnitureItem('Study chair', 'chair', x, z + 4, scale(6), Math.PI);
            volume('Study desk reference', x, z, tabletop('table', stoneSurface, 8), scale(5, 5, 7), Math.PI / 4);
        }
    }
    for (const [x, zs] of [[61, [24, 36]], [101, [19, 37]]]) {
        for (const z of zs) {
            furnitureItem('Archive rack', 'rack', x, z, scale(12));
            for (const tier of [0.15, 0.45]) {
                for (const offset of [-2.7, -1.35, 0, 1.35, 2.7]) {
                    volume('Library shelved reference', x, z + offset, stoneSurface + tier * 12,
                        scale(8, 4 + Math.abs(offset), 11 + Math.abs(offset)), x < 80 ? Math.PI : 0);
                }
            }
        }
    }
    overlay('Library central runner', 82, stoneSurface, 28, 5, 29);
    for (const x of [71, 93]) {
        furnitureItem('Library reading table', 'table_simple', x, 18, scale(8));
        furnitureItem('Library reading chair', 'chair', x, 22, scale(6), Math.PI);
        furnitureItem('Library reading table', 'table_simple', x, 38, scale(8));
        furnitureItem('Library reading chair', 'chair', x, 34, scale(6));
    }
    furnitureItem('Library reading bench', 'bench', 70, 45, scale(8));
    for (const row of [60, 70, 80]) {
        for (const x of [68, 96]) furnitureItem('Briefing hall bench', 'bench', x, row, scale(8));
    }
    furnitureItem('Battle Brief map table', 'table_simple', 82, 91, scale(12, 9, 9));
    const mapTop = tabletop('table_simple', stoneSurface, 9);
    overlay('Battle Brief tactical map', 82, mapTop, 91, 11.5, 3.65, 'briefing-map');
    for (const x of [75, 89]) volume('Battle Brief tabletop reference', x, 91, mapTop, scale(6, 5, 6));
    for (const x of [70, 94]) banner('Battle Brief wall standard', x, 96.8, 7.5, Math.PI);
    furnitureItem('Battle Brief instructor stand', 'stand', 98, 90, scale(9));

    const matSize = scale(10, 2, 10);
    for (const x of [-10, 0, 10]) {
        for (const z of [73, 83]) {
            const mesh = village + 'Wood_Floor_Straight_1.obj';
            add('Sparring practice mat', mesh,
                vector(x, placeOnGround(mesh, 2.0625, matSize), z), matSize, 0, {
                    material: village + 'Materials_Modular_Village.mtl',
                    collision: true, footstepSurface: 'wood'
                });
        }
    }
    furnitureItem('Sparring equipment rack', 'rack', -24, 88, scale(10));
    furnitureItem('Sparring equipment rack', 'rack', 24, 88, scale(10));
    for (const x of [-22, 22]) furnitureItem('Sparring waiting bench', 'bench', x, 66, scale(8));
    for (const x of [-18, 18]) {
        const mesh = practice + 'Dummy.obj';
        const size = scale(9);
        add('Sparring training dummy', mesh, vector(x, placeOnGround(mesh, stoneSurface, size), 96),
            size, Math.PI, { material: practice + 'Dummy.mtl', collision: true });
        banner('Sparring wall standard', x, 106.8, 8, Math.PI);
    }

    for (const x of [-36.5, 36.5]) {
        for (const z of [-99, -80, -60]) lamp('Gathering hall wall lamp', x, z, x < 0 ? 0 : Math.PI);
    }
    for (const phi of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4]) {
        lamp('Rotunda wall lamp', 35 * Math.sin(phi), 35 * Math.cos(phi), phi + Math.PI / 2);
    }
    for (const [bounds, zs] of [[dorms, [-15]], [commons, [-40]], [study, [-30]], [library, [40]],
        [briefing, [90]], [sparring, [65, 100]]]) {
        for (const z of zs) {
            lamp('Warm interior wall lamp', bounds.x0 + 3.5, z, 0, 8);
            lamp('Warm interior wall lamp', bounds.x1 - 3.5, z, Math.PI, 8);
        }
    }

    const rampBounds = { x0: 106, x1: 166, z0: 18, z1: 38 };
    const rampAngle = -0.11;
    for (let x = rampBounds.x0 + 5; x < rampBounds.x1; x += 10) {
        for (let z = rampBounds.z0 + 5; z < rampBounds.z1; z += 10) {
            const size = scale(10, 2, 10);
            const mesh = village + 'Stone_Floor_1.obj';
            const y = -(x - rampBounds.x0) * 0.11;
            add('Descending Scribe archive floor', mesh,
                vector(x, y - 0.00625 * size.y, z), size, 0, {
                    material: village + 'Materials_Modular_Village.mtl',
                    collision: true, footstepSurface: 'stone'
                }).rotation.z = rampAngle;
        }
    }
    for (let x = rampBounds.x0 + 5; x < rampBounds.x1; x += 10) {
        const baseY = -(x - rampBounds.x0) * 0.11;
        for (const z of [rampBounds.z0, rampBounds.z1]) {
            wallPanel('Descending Scribe passage retaining wall', 'x', x, z, baseY, 24, rampAngle);
        }
        const ceilingMesh = village + 'Stone_Floor_1.obj';
        for (const z of [23, 33]) {
            const size = scale(10, 10, 10);
            const item = add('Descending Scribe passage vaulted roof', ceilingMesh,
                vector(x, baseY + 24 - 0.00625 * size.y, z), size, 0, {
                    material: village + 'Materials_Modular_Village.mtl', collision: true
                });
            item.rotation.z = rampAngle;
        }
    }
    wallPanel('Scribe passage end wall beyond gate', 'z', rampBounds.x1, 28, -7, 24, 0, 20);
    for (const x of [110, 130, 150]) {
        lamp('Scribe passage wall lamp', x, 21.5, -Math.PI / 2, 8 - (x - rampBounds.x0) * 0.11);
    }

    scene.arrivals = {
        start: { position: vector(0, 2.0625, -100), yaw: 0 },
        fromExterior: { position: vector(0, 2.0625, -100), yaw: 0 },
        fromScribe: { position: vector(150, -4.84, 28), yaw: Math.PI }
    };
    scene.gates = [
        {
            id: 'to-exterior', center: vector(0, 0, -112), normal: vector(0, 0, -1),
            halfWidth: 10, minY: -1, maxY: 4,
            destination: { scene: 'entities/basgiath_exterior.json', arrival: 'fromInterior' }
        },
        {
            id: 'to-scribe', center: vector(162, -6.16, 28), normal: vector(1, 0, 0),
            halfWidth: 10, minY: -8, maxY: -4,
            destination: { scene: 'entities/basgiath_scribe.json', arrival: 'fromInterior' }
        }
    ];

    return scene;
}
