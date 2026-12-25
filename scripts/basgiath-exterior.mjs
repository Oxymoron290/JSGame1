import { nativeBounds, placeOnGround, sceneTemplate, validateBasgiathScene, vector } from './basgiath-shared.mjs';
import { archMesh, stoneArch } from './basgiath-arches.mjs';

const TEMPLE = 'assets/FertileSoil/modular_temple/';
const TERRAIN = 'assets/FertileSoil/modular_terrain/';
const VILLAGE = 'assets/FertileSoil/modular_village/';
const MEDIEVAL = 'assets/Quaternius/medieval-pack-modular/OBJ/';
const FLOOR = TEMPLE + 'Floor_Normal_Square.obj';
const INLAY = 'assets/FertileSoil/dungeon_collection/Floor_Square.obj';
const WALL = MEDIEVAL + 'TallWallBricks.obj';
const TOWER = TEMPLE + 'Tower_Bottom.obj';
const TOWER_TOP = TEMPLE + 'Tower_Top.obj';
const FLAG = TEMPLE + 'Prop_Flag_1.obj';
const MATERIALS = 'assets/FertileSoil/modular_temple/Materials_Modular_Temple.mtl';
const VILLAGE_MATERIALS = 'assets/FertileSoil/modular_village/Materials_Modular_Village.mtl';
const TERRAIN_MATERIALS = TERRAIN + 'Materials_Modular_Terrain.mtl';
const COURT = 'assets/basgiath-exterior/';
const signMesh = COURT + 'sign.obj';
const courtSigns = {
    'war-college': 'BASGIATH WAR COLLEGE',
    'infantry': 'INFANTRY QUADRANT',
    'scribe': 'SCRIBE QUADRANT',
    'healer': 'HEALER QUADRANT',
    'parapet': 'THE PARAPET',
    'riders': 'RIDERS COURTYARD',
    'assembly': 'ASSEMBLY HALL',
    'gauntlet': 'THE GAUNTLET',
    'threshing': 'THRESHING FIELDS'
};
const FLOOR_TILE = 10;
const WALL_HEIGHT = 12;
const objects = [];

function add(name, mesh, position, scale = vector(1, 1, 1), yaw = 0, properties = {}) {
    objects.push({
        name, mesh, position, rotation: vector(0, yaw, 0), scale,
        ...(mesh.startsWith(TEMPLE) ? { material: MATERIALS } : {}),
        ...properties
    });
}

function addRotated(name, mesh, position, scale, rotation, properties = {}) {
    objects.push({
        name, mesh, position, rotation, scale,
        ...(mesh.startsWith(TEMPLE) ? { material: MATERIALS } : {}),
        ...properties
    });
}

function floorTile(x, z, baseY, width = FLOOR_TILE, length = FLOOR_TILE, name = 'Basalt paving', material = MATERIALS) {
    const scale = vector(width, 1, length);
    add(name, FLOOR, vector(x, placeOnGround(FLOOR, baseY, scale), z), scale, 0,
        { material, footstepSurface: 'stone' });
}

function floorPatch({ minX, maxX, minZ, maxZ, baseY, stride = FLOOR_TILE, name, materialAt }) {
    for (let z = minZ; z <= maxZ; z += stride) {
        for (let x = minX; x <= maxX; x += stride) {
            floorTile(x, z, baseY, stride, stride, name, materialAt?.(x, z));
        }
    }
}

function groundedProp(name, mesh, x, z, baseY, scale, material, yaw = 0, collision = true) {
    add(name, mesh, vector(x, placeOnGround(mesh, baseY, scale), z), scale, yaw, { material, collision });
}

function courtInlay(name, x, z, surfaceY, width, length, material) {
    add(name, INLAY, vector(x, surfaceY + 0.045, z), vector(width, 1, length), 0,
        { material: COURT + material + '.mtl', collision: false });
}

function sign(id, x, y, z, yaw = 0, width = 13) {
    add(courtSigns[id], signMesh, vector(x, y, z), vector(width, 2.5, 1), yaw,
        { material: 'assets/generated/basgiath-signs/' + id + '.mtl', collision: false });
}

export function buildAssets() {
    return Object.entries(courtSigns).flatMap(([id, label]) => {
        const path = 'assets/generated/basgiath-signs/' + id;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="96" viewBox="0 0 512 96">
  <rect width="512" height="96" fill="#2c2926"/>
  <rect x="5" y="5" width="502" height="86" fill="none" stroke="#9d8359" stroke-width="3"/>
  <text x="256" y="62" text-anchor="middle" fill="#f1dfb7" font-family="serif" font-size="39" font-weight="bold" textLength="445" lengthAdjust="spacing">${label}</text>
</svg>\n`;
        return [[path + '.mtl', `newmtl Plaque\nKd 1 1 1\nKs 0 0 0\nmap_Kd ${id}.svg\n`], [path + '.svg', svg]];
    });
}

function wallAlongX(x, planeZ, baseY, height = WALL_HEIGHT, name = 'Outer curtain wall', width = 10) {
    const bounds = nativeBounds(WALL), scale = vector(
        width / (bounds.max.x - bounds.min.x), height / (bounds.max.y - bounds.min.y), 5
    );
    add(name, WALL, vector(
        x - (bounds.min.x + bounds.max.x) * scale.x / 2,
        placeOnGround(WALL, baseY, scale),
        planeZ - (bounds.min.z + bounds.max.z) * scale.z / 2
    ), scale, 0, { material: MEDIEVAL + 'TallWallBricks.mtl' });
}

function wallAlongZ(planeX, z, baseY, height = WALL_HEIGHT, name = 'Outer curtain wall', width = 10) {
    const bounds = nativeBounds(WALL), scale = vector(
        width / (bounds.max.x - bounds.min.x), height / (bounds.max.y - bounds.min.y), 5
    );
    add(name, WALL, vector(
        planeX - (bounds.min.z + bounds.max.z) * scale.z / 2,
        placeOnGround(WALL, baseY, scale),
        z + (bounds.min.x + bounds.max.x) * scale.x / 2
    ), scale, Math.PI / 2, { material: MEDIEVAL + 'TallWallBricks.mtl' });
}

function buildPortalWall(min, max, plane, baseY, openings, height, name, alongZ, gate) {
    const width = gate ? 16 : 12;
    const halfOpening = width / 2;
    const archHeight = gate ? height + 3 : height + 2;
    const yaw = alongZ ? Math.PI / 2 : 0;
    const addWall = (start, end) => {
        for (let left = start; left < end - 0.0001; left += FLOOR_TILE) {
            const size = Math.min(FLOOR_TILE, end - left);
            const center = left + size / 2;
            if (alongZ) wallAlongZ(plane, center, baseY, height, name, size);
            else wallAlongX(center, plane, baseY, height, name, size);
        }
    };
    let cursor = min;
    for (const center of openings.slice().sort((a, b) => a - b)) {
        addWall(cursor, Math.min(max, center - halfOpening + 0.1));
        const x = alongZ ? plane : center, z = alongZ ? center : plane;
        const { position, scale, footprintAnchor } = stoneArch(x, baseY, z, width, archHeight, 8, yaw);
        add(`${name} ${gate ? 'arch' : 'doorway'}`, archMesh, position, scale, yaw, { footprintAnchor });
        cursor = Math.min(max, Math.max(cursor, center + halfOpening - 0.1));
    }
    addWall(cursor, max);
}

function pitchedRoof(name, minX, maxX, minZ, maxZ, baseY) {
    const halfWidth = (maxX - minX) / 2;
    const rise = Math.max(4, halfWidth * 0.34);
    const roof = VILLAGE + 'Roof_Straight_Side.obj';
    const roofScale = vector(halfWidth, rise / 1.2, FLOOR_TILE);
    const ridgeY = baseY + WALL_HEIGHT + rise;
    for (let z = minZ + 5; z <= maxZ - 5; z += FLOOR_TILE) {
        for (const side of [-1, 1]) {
            const rotation = vector(0, side < 0 ? Math.PI : 0, 0);
            const ridgeOffset = 0.5 * halfWidth;
            const x = (minX + maxX) / 2 + side * ridgeOffset;
            addRotated(`${name} pitched roof`, roof,
                vector(x, baseY + WALL_HEIGHT, z), roofScale, rotation,
                { material: VILLAGE_MATERIALS, collision: false });
        }
        const ridge = VILLAGE + 'Roof_Accent_Ridge.obj';
        const ridgeScale = vector(FLOOR_TILE, 1.5, 1);
        addRotated(`${name} roof ridge`, ridge,
            vector((minX + maxX) / 2 - 0.5, ridgeY - 0.15, z),
            ridgeScale, vector(0, Math.PI / 2, 0),
            { material: VILLAGE_MATERIALS, collision: false });
    }
}

function buildWallLineX(minX, maxX, planeZ, baseY, openings = [], height = WALL_HEIGHT, name) {
    buildPortalWall(minX, maxX, planeZ, baseY, openings, height, name, false, true);
}

function buildWallLineZ(planeX, minZ, maxZ, baseY, openings = [], height = WALL_HEIGHT, name) {
    buildPortalWall(minZ, maxZ, planeX, baseY, openings, height, name, true, true);
}

function buildBuilding({ name, minX, maxX, minZ, maxZ, baseY, openings = [] }) {
    for (const [side, min, max, plane, alongZ] of [
        ['north', minX, maxX, minZ, false], ['south', minX, maxX, maxZ, false],
        ['west', minZ, maxZ, minX, true], ['east', minZ, maxZ, maxX, true]
    ]) {
        const centers = openings.filter(door => door.side === side).map(door => door.at);
        buildPortalWall(min, max, plane, baseY, centers, WALL_HEIGHT, `${name} facade`, alongZ, false);
        for (const opening of openings.filter(door => door.side === side && door.leaf)) {
            const mesh = VILLAGE + `Wall_Prop_Door_${opening.leaf}.obj`;
            const size = 9.5, yaw = alongZ ? 0 : Math.PI / 2;
            const bounds = nativeBounds(mesh);
            const offsetX = (bounds.min.x + bounds.max.x) * size / 2;
            const offsetZ = (bounds.min.z + bounds.max.z) * size / 2;
            const x = alongZ ? plane : opening.at, z = alongZ ? opening.at : plane;
            add(`${name} ${side} door`, mesh, vector(
                x - offsetX * Math.cos(yaw) - offsetZ * Math.sin(yaw),
                placeOnGround(mesh, baseY, vector(size, size, size)),
                z + offsetX * Math.sin(yaw) - offsetZ * Math.cos(yaw)
            ), vector(size, size, size), yaw, {
                material: VILLAGE_MATERIALS,
                door: { interactable: true, initiallyOpen: false,
                    hinge: vector(0.35, 0, 0.35), openAngle: Math.PI / 2 }
            });
        }
    }

    pitchedRoof(name, minX, maxX, minZ, maxZ, baseY);
}

function buildTower(x, z, baseY, size = 7) {
    const scale = vector(size, size, size);
    const towerY = placeOnGround(TOWER, baseY, scale);
    add('Round bastion tower', TOWER, vector(x, towerY, z), scale, 0, { material: MATERIALS });
    const towerTopBase = baseY + nativeBounds(TOWER).max.y * size - nativeBounds(TOWER).min.y * size;
    const topScale = vector(size, size, size);
    const bounds = nativeBounds(TOWER_TOP);
    const topPosition = vector(
        x - (bounds.min.x + bounds.max.x) / 2 * size,
        placeOnGround(TOWER_TOP, towerTopBase, topScale),
        z - (bounds.min.z + bounds.max.z) / 2 * size
    );
    add('Crenellated tower crown', TOWER_TOP, topPosition, topScale, 0, { material: MATERIALS });
    const flagScale = vector(2.5, 2.5, 2.5);
    const flagY = towerTopBase + (bounds.max.y - bounds.min.y) * size + 0.3;
    add('College pennant', FLAG, vector(x - 1.25, flagY, z - 1.25),
        flagScale, 0, { material: MATERIALS, collision: false });
}

function buildNativeTower(name, model, x, z, baseY, size) {
    const mesh = MEDIEVAL + model + '.obj';
    const material = MEDIEVAL + model + '.mtl';
    const bounds = nativeBounds(mesh), scale = vector(size, size, size);
    add(name, mesh, vector(
        x - (bounds.min.x + bounds.max.x) * scale.x / 2,
        placeOnGround(mesh, baseY, scale),
        z - (bounds.min.z + bounds.max.z) * scale.z / 2
    ), scale, 0, { material });
}

function buildBridgeheadTurrets(x, z, baseY) {
    for (const side of [-1, 1]) {
        const centerX = x + side * 15;
        buildTower(centerX, z, baseY, 4);
        const stairs = TEMPLE + 'Stairs_Steps_Curved.obj';
        const scale = vector(4, 4, 4);
        add('Turret stair flight', stairs,
            vector(centerX, placeOnGround(stairs, baseY, scale), z + (baseY < 1 ? -9 : 9)),
            scale, side < 0 ? 0 : Math.PI, { material: MATERIALS, footstepSurface: 'stone' });
    }
}

function buildMainFortress() {
    const baseY = 0.2;
    buildWallLineX(-90, 90, -220, baseY, [0], WALL_HEIGHT, 'College north wall');
    buildWallLineX(-90, 90, -30, baseY, [-55, 0], WALL_HEIGHT, 'College parapet wall');
    buildWallLineZ(-90, -220, -30, baseY, [-100], WALL_HEIGHT, 'College west wall');
    buildWallLineZ(90, -220, -30, baseY, [], WALL_HEIGHT, 'College east wall');

    buildBuilding({
        name: 'Infantry Quadrant', minX: -30, maxX: 30, minZ: -210, maxZ: -180, baseY,
        openings: [{ side: 'north', at: 0 }, { side: 'south', at: 0 }]
    });
    buildBuilding({
        name: 'Administration wing', minX: -75, maxX: -45, minZ: -180, maxZ: -80, baseY,
        openings: [{ side: 'east', at: -100 }, { side: 'west', at: -100 }, { side: 'south', at: -60 }]
    });
    buildBuilding({
        name: 'Scribe Quadrant', minX: 45, maxX: 75, minZ: -180, maxZ: -80, baseY,
        openings: [{ side: 'west', at: -130, leaf: 'Ornate' }, { side: 'south', at: 60 }]
    });
    buildBuilding({
        name: 'Healer Quadrant', minX: -30, maxX: 30, minZ: -75, maxZ: -55, baseY,
        openings: [{ side: 'north', at: 0 }, { side: 'south', at: 0 }]
    });

    buildTower(-80, -210, baseY);
    buildNativeTower('Pointed college watchtower', 'PointyTower', 80, -210, baseY, 7);
    buildNativeTower('Square college bastion', 'LargeSquareTowerBricks', -80, -50, baseY, 8);
    buildTower(80, -50, baseY);
    buildBridgeheadTurrets(0, -30, baseY);
    add('Main parapet approach pennant', FLAG, vector(-7, 4.2, -36), vector(3, 3, 3), 0,
        { material: MATERIALS, collision: false });
    sign('war-college', -19, 8, -218.85, 0, 19);
    sign('infantry', -14, 9, -178.85, 0, 13);
    sign('scribe', 43.85, 8, -143, -Math.PI / 2);
    sign('healer', 14, 9, -76.15, Math.PI, 13);
    sign('parapet', 14, 8, -31.15, Math.PI);
}

function buildMainCourtyard() {
    const surfaceY = 0.2;
    const planterTop = 1.25;
    for (const side of [-1, 1]) {
        const x = side * 27;
        for (const [z, tree, turn] of [[-155, 'Cedar_2', 0.25], [-105, 'Cedar_1', 1.1]]) {
            groundedProp('Courtyard planter curb', FLOOR, x, z, surfaceY,
                vector(17, (planterTop - surfaceY) / 0.2, 19), COURT + 'court-stone.mtl');
            groundedProp('Courtyard garden bed', TERRAIN + 'Hilly_Terrain_Grass_Floor.obj',
                x, z, planterTop + 0.025, vector(15.5, 1, 17.5), COURT + 'garden.mtl', 0, false);
            groundedProp('Courtyard cedar', TERRAIN + `Hilly_Prop_Tree_${tree}.obj`,
                x, z, planterTop, vector(8, 8, 8), TERRAIN_MATERIALS, turn * side);
            for (const [dx, dz, variant] of [[-5, -5, 1], [4, -4, 2], [-4, 5, 3], [5, 5, 4]]) {
                groundedProp('Courtyard underplanting', TERRAIN + `Hilly_Prop_Bush_${variant}.obj`,
                    x + dx * side, z + dz, planterTop, vector(3.5, 4, 3.5), TERRAIN_MATERIALS, turn * variant, false);
            }
        }
        for (const z of [-142, -118]) {
            groundedProp('Courtyard garden bench', 'assets/Furniture/bench.obj',
                x, z, surfaceY, vector(8, 8, 8), 'assets/Furniture/bench.mtl', z === -142 ? Math.PI : 0);
        }
        for (const z of [-170, -137, -91]) {
            groundedProp('Courtyard lantern', VILLAGE + 'Prop_Lamp_Street.obj',
                side * 15, z, surfaceY, vector(8, 8, 8), VILLAGE_MATERIALS, side < 0 ? Math.PI : 0);
        }
    }
    floorTile(-27, -82, surfaceY, 15, 10, 'Courtyard well apron', COURT + 'processional-stone.mtl');
    groundedProp('College courtyard well', VILLAGE + 'Prop_Well_1.obj', -27, -82,
        surfaceY + 0.2, vector(6, 8, 6), VILLAGE_MATERIALS, Math.PI / 2);
    courtInlay('Courtyard heraldic roundel', 0, -130, surfaceY, 17, 17, 'roundel');
}

function buildCitadel() {
    const baseY = 3.0;
    buildWallLineX(-90, 90, 140, baseY, [-55, 0], 14, 'Riders north curtain');
    buildWallLineX(-90, 90, 240, baseY, [], 14, 'Riders south curtain');
    buildWallLineZ(-90, 140, 240, baseY, [180], 14, 'Gauntlet curtain');
    buildWallLineZ(90, 140, 240, baseY, [180], 14, 'Threshing curtain');

    buildBuilding({
        name: 'Riders barracks west', minX: -70, maxX: -40, minZ: 165, maxZ: 225, baseY: 3.2,
        openings: [{ side: 'east', at: 190 }, { side: 'west', at: 190 }, { side: 'north', at: -55, leaf: 'Simple' }]
    });
    buildBuilding({
        name: 'Riders barracks east', minX: 40, maxX: 70, minZ: 165, maxZ: 225, baseY: 3.2,
        openings: [{ side: 'west', at: 190 }, { side: 'east', at: 190 }, { side: 'north', at: 55, leaf: 'Ornate' }]
    });

    buildBuilding({
        name: 'Riders assembly hall', minX: -25, maxX: 25, minZ: 195, maxZ: 225, baseY: 3.2,
        openings: [{ side: 'north', at: 0 }]
    });

    buildTower(-80, 150, 3.2);
    buildNativeTower('Timber-roofed Riders watchtower', 'WatchTowerWRoof', 80, 150, 3.2, 9);
    buildNativeTower('Pointed south Riders bastion', 'PointyTower', -80, 230, 3.2, 7);
    buildTower(80, 230, 3.2);
    buildBridgeheadTurrets(0, 140, 3.2);
    sign('riders', 14, 10, 141.15, 0, 16);
    sign('assembly', 14, 12, 193.85, Math.PI, 13);
    sign('gauntlet', -88.85, 10, 187, Math.PI / 2);
    sign('threshing', 88.85, 10, 187, -Math.PI / 2);

    for (const x of [-60, -30, 30, 60]) {
        const z = Math.abs(x) === 60 ? 162 : 196;
        const cap = 3.8;
        groundedProp('Riders standard plinth', FLOOR, x, z, 3.2,
            vector(2.4, (cap - 3.2) / 0.2, 2.4), COURT + 'processional-stone.mtl');
        groundedProp('Riders courtyard battle pennant', MEDIEVAL + 'Banner.obj',
            x - Math.sign(x) * 0.12, z, cap, vector(12, 12, 12),
            MEDIEVAL + 'Banner.mtl', x < 0 ? Math.PI : 0, false);
    }

    for (const side of [-1, 1]) {
        const x = side * 18;
        for (const z of [158, 169, 180]) {
            courtInlay('Riders drill lane crossmark', x, z, 3.2, 10, 0.7, 'drill-mark');
        }
        courtInlay('Riders drill lane boundary', x + side * 5, 169, 3.2, 0.7, 22, 'drill-mark');
        groundedProp('Riders training supply crate', VILLAGE + 'Prop_Crate_1.obj',
            side * 37, 156, 3.2, vector(3, 4, 3), VILLAGE_MATERIALS, side * 0.3);
    }

    const props = [
        ['Riders archery target', 'TargetWithArrows', vector(-29, 3.2, 160), vector(7, 7, 7)],
        ['Riders archery target', 'TargetWithArrows', vector(29, 3.2, 160), vector(7, 7, 7)],
        ['Riders practice dummy', 'Dummy', vector(-50, 3.2, 158), vector(8, 8, 8)],
        ['Riders practice dummy', 'Dummy', vector(50, 3.2, 158), vector(8, 8, 8)]
    ];
    for (const [name, model, position, scale] of props) {
        const mesh = MEDIEVAL + model + '.obj';
        const seated = vector(position.x,
            placeOnGround(mesh, 3.2, scale), position.z);
        add(name, mesh, seated, scale, 0, { material: MEDIEVAL + model + '.mtl' });
    }
}

function buildOpenParapet() {
    const startZ = -25, segments = 17, bridgeWidth = 5;
    for (let i = 0; i < segments; i++) {
        const z = startZ + i * 10;
        const baseY = 3 * i / (segments - 1);
        floorTile(0, z, baseY, bridgeWidth, 10, 'Exposed parapet paving');
    }
}

function buildCoveredHealerBridge() {
    const startZ = -25, segments = 17, centerX = -55;
    const sideWalls = [centerX - 7, centerX + 7];
    for (let i = 0; i < segments; i++) {
        const z = startZ + i * 10;
        const baseY = 3 * i / (segments - 1);
        floorTile(centerX, z, baseY, 14, 10, 'Covered Healer bridge stone floor');
        for (const x of sideWalls) wallAlongZ(x, z, baseY + 0.2, 11, 'Healer bridge stone parapet');
        for (const x of [centerX - 3, centerX + 3]) {
            const scale = vector(6, 1, 10);
            add('Healer bridge stone roof', FLOOR,
                vector(x, placeOnGround(FLOOR, 13.8, scale), z), scale, 0,
                { material: MATERIALS, collision: false });
        }
    }
}

function buildGorge() {
    const gorgeFloor = FLOOR;
    const gorgeScale = vector(320, 1, 360);
    add('Deep gorge floor below the crossing', gorgeFloor,
        vector(0, placeOnGround(gorgeFloor, -300.2, gorgeScale), 20), gorgeScale, 0,
        { material: MATERIALS, footstepSurface: 'stone' });

    const waterScale = vector(240, 1, 180);
    const water = TERRAIN + 'Hilly_Terrain_Water_Flat.obj';
    add('River beneath the crossings', water,
        vector(0, -275.7, 20), waterScale, 0,
        { material: 'assets/FertileSoil/modular_terrain/Materials_Modular_Terrain.mtl',
            motion: { type: 'flow', speed: -0.08 }, collision: false, footstepSurface: 'water' });

    const mountains = [
        [-165, -100, 1, 22, 24, 0], [165, -100, 2, 22, 24, Math.PI / 2],
        [-165, 20, 3, 23, 24, Math.PI / 2], [165, 20, 4, 22, 24, 0],
        [-165, 140, 2, 22, 24, 0], [165, 140, 3, 23, 24, Math.PI / 2]
    ];
    // The native ridge meshes are open-bottom; flipped, non-collidable copies show rock from below.
    for (const [x, z, variant, horizontalScale, depthScale, yaw] of mountains) {
        const scale = vector(horizontalScale, 44, depthScale);
        const mesh = TERRAIN + `Mountain_${variant}.obj`;
        const position = vector(x, -300, z);
        const material = 'assets/FertileSoil/modular_terrain/Materials_Modular_Terrain.mtl';
        add('Gorge escarpment', mesh, position, scale, yaw, { material });
        addRotated('Gorge escarpment gorge-facing surface', mesh,
            vector(x, position.y + nativeBounds(mesh).max.y * scale.y, z),
            scale, vector(Math.PI, yaw, 0), { material, collision: false });
    }

    const foundations = [
        [-100, -220, 1], [100, -220, 2],
        [-100, -140, 3], [100, -140, 4],
        [-100, -60, 2], [100, -60, 1],
        [-100, 80, 4], [100, 80, 3],
        [-100, 160, 3], [100, 160, 1],
        [-100, 230, 4], [100, 230, 2]
    ];
    for (const [x, z, variant] of foundations) {
        const mesh = TERRAIN + `Mountain_${variant}.obj`;
        const scale = vector(18, 44.5, 18);
        const topY = -1.5, material = 'assets/FertileSoil/modular_terrain/Materials_Modular_Terrain.mtl';
        add('Ridge foundation below the fortress', mesh,
            vector(x, topY - nativeBounds(mesh).max.y * scale.y, z), scale, 0,
            { material, collision: false });
        addRotated('Ridge foundation gorge-facing surface', mesh,
            vector(x, topY, z), scale, vector(Math.PI, 0, 0),
            { material, collision: false });
    }
}

export function buildScene() {
    objects.length = 0;
    const scene = sceneTemplate();
    scene.skybox.parameters = { exposure: 0.25, cloudCoverage: 0.82, cloudDensity: 0.78 };
    scene.skybox.timeOfDay.startHour = 16;
    scene.lighting = {
        skyColor: '#aab9c4', groundColor: '#39434c', ambientIntensity: 5.5,
        sunColor: '#e6e8df', sunIntensity: 4.5, localIntensity: 3.5
    };

    floorPatch({ minX: -100, maxX: 100, minZ: -240, maxZ: -30, baseY: 0,
        name: 'Basalt college court',
        materialAt: (x, z) => {
            if ((Math.abs(x) <= 10 && z >= -220 && z <= -40) || (z === -130 && Math.abs(x) <= 40)) {
                return COURT + 'processional-stone.mtl';
            }
            return COURT + 'court-stone.mtl';
        } });
    floorPatch({ minX: -100, maxX: 100, minZ: 140, maxZ: 240, baseY: 3,
        name: 'Riders citadel yard', materialAt: () => COURT + 'riders-stone.mtl' });
    buildGorge();
    buildOpenParapet();
    buildCoveredHealerBridge();
    buildMainFortress();
    buildMainCourtyard();
    buildCitadel();

    const arrival = (x, y, z, yaw) => ({ position: vector(x, y, z), yaw });
    scene.arrivals = {
        start: arrival(0, 0.2, -42, 0),
        fromInterior: arrival(0, 0.2, -34, 0),
        fromThreshing: arrival(80, 3.2, 190, -Math.PI / 2),
        fromGauntlet: arrival(-80, 3.2, 190, Math.PI / 2)
    };
    scene.gates = [
        {
            id: 'to-interior', center: vector(-90, 0.2, -100), normal: vector(-1, 0, 0),
            halfWidth: 12, minY: -4, maxY: 18,
            destination: { scene: 'entities/basgiath_interior.json', arrival: 'fromExterior' }
        },
        {
            id: 'to-threshing', center: vector(90, 3.2, 180), normal: vector(1, 0, 0),
            halfWidth: 12, minY: -4, maxY: 20,
            destination: { scene: 'entities/basgiath_threshing.json', arrival: 'fromExterior' }
        },
        {
            id: 'to-gauntlet', center: vector(-90, 3.2, 180), normal: vector(-1, 0, 0),
            halfWidth: 12, minY: -4, maxY: 20,
            destination: { scene: 'entities/basgiath_gauntlet.json', arrival: 'fromExterior' }
        },
        {
            id: 'to-forest', center: vector(0, 0.2, -220), normal: vector(0, 0, -1),
            halfWidth: 12, minY: -4, maxY: 18,
            destination: { scene: 'entities/countryside_forest.json', arrival: 'start' }
        }
    ];
    scene.objects = objects.slice();
    return validateBasgiathScene('exterior', scene);
}
