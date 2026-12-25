import {
    nativeBounds, placeOnGround, sceneTemplate, validateBasgiathScene, vector
} from './basgiath-shared.mjs';

const terrainAssets = 'assets/FertileSoil/modular_terrain/';
const templeAssets = 'assets/FertileSoil/modular_temple/';
const terrainMaterial = terrainAssets + 'Materials_Modular_Terrain.mtl';
const templeMaterial = templeAssets + 'Materials_Modular_Temple.mtl';
const waterMaterial = 'assets/basgiath-threshing/tarn.mtl';
const scorchedMaterial = 'assets/basgiath-threshing/scorched-wood.mtl';
const pathMaterial = 'assets/basgiath-threshing/trail.mtl';
const villageAssets = 'assets/FertileSoil/modular_village/';
const villageMaterial = villageAssets + 'Materials_Modular_Village.mtl';
const generatedAssets = 'assets/generated/basgiath-threshing/';
const terrainMesh = generatedAssets + 'valley-floor.obj';
const pathMesh = generatedAssets + 'ridge-paths.obj';
const xMin = -400, zMin = -420, xStep = 10, zStep = 10, columns = 81, rows = 85;
const tarn = { x: -171, z: 65, radiusX: 34, radiusZ: 31 };
const burn = { x: 163, z: 246, radiusX: 30, radiusZ: 22 };
const shelter = { x: -283, z: -245 };

export const threshingClearings = [
    { id: 'northwest', name: 'Northwest clearing', x: -135, z: 42, radiusX: 68, radiusZ: 58 },
    { id: 'basin', name: 'Threshing basin', x: 45, z: 48, radiusX: 106, radiusZ: 96 },
    { id: 'east', name: 'Eastern clearing', x: 222, z: -22, radiusX: 80, radiusZ: 70 },
    { id: 'south', name: 'Southern clearing', x: 110, z: 220, radiusX: 84, radiusZ: 74 }
];

export const threshingPaths = [
    { id: 'ridge-descent', name: 'Ridge descent', width: 18, points: [
        [-250, -300], [-235, -270], [-212, -235], [-185, -198], [-153, -163],
        [-119, -130], [-82, -94], [-43, -57], [-8, -27], [24, 5], [47, 38], [51, 69], [55, 98]
    ] },
    { id: 'return-ridge', name: 'Return to the parapet', width: 16, points: [
        [-250, -300], [-277, -322], [-302, -344], [-330, -365], [-350, -380]
    ] },
    { id: 'northwest-clearing', name: 'Northwest clearing spur', width: 13, points: [
        [-82, -94], [-103, -69], [-128, -38], [-143, -1], [-135, 42]
    ] },
    { id: 'eastern-clearing', name: 'Eastern clearing spur', width: 15, points: [
        [47, 38], [77, 18], [113, 1], [151, -11], [185, -19]
    ] },
    { id: 'southern-clearing', name: 'Southern clearing spur', width: 15, points: [
        [51, 69], [65, 107], [81, 147], [99, 185], [110, 202]
    ] },
    { id: 'vale-trail', name: 'Sealed Vale trail', width: 12, points: [
        [110, 202], [136, 246], [170, 287], [210, 322], [247, 347]
    ] }
];

const gatePosition = { x: -330, z: -365 };
const gateNormal = { x: -0.8, z: -0.6 };

const round = value => Number(value.toFixed(6)) || 0;
const distance2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = value => value * value * (3 - 2 * value);
const ellipseDistance = (x, z, oval) => Math.hypot((x - oval.x) / oval.radiusX, (z - oval.z) / oval.radiusZ);

function rawGroundHeight(x, z) {
    const radius = Math.hypot((x - 25) / 380, (z - 15) / 395);
    const rise = Math.max(0, radius - 0.18);
    return -1.3 + 34 * Math.pow(rise, 1.55) +
        1.05 * Math.sin(x / 83 + z / 120) * Math.sin(z / 97) +
        0.42 * Math.sin((x - z) / 48);
}

export function threshingGroundHeight(x, z) {
    const raw = rawGroundHeight(x, z);
    let target = raw, weight = 0;
    for (const clearing of threshingClearings) {
        const dx = (x - clearing.x) / clearing.radiusX;
        const dz = (z - clearing.z) / clearing.radiusZ;
        const radial = Math.hypot(dx, dz);
        if (radial >= 1) continue;
        const influence = (1 - smoothstep(radial)) * 0.72;
        if (influence > weight) {
            target = rawGroundHeight(clearing.x, clearing.z);
            weight = influence;
        }
    }
    const tarnDepth = 8 * (1 - smoothstep(Math.min(1, ellipseDistance(x, z, tarn))));
    return mix(raw, target, weight) - tarnDepth;
}

const groundGrid = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) =>
        threshingGroundHeight(xMin + column * xStep, zMin + row * zStep)));

function groundSurfaceAt(x, z) {
    const gx = Math.max(0, Math.min(columns - 2, Math.floor((x - xMin) / xStep)));
    const gz = Math.max(0, Math.min(rows - 2, Math.floor((z - zMin) / zStep)));
    const u = Math.max(0, Math.min(1, (x - (xMin + gx * xStep)) / xStep));
    const v = Math.max(0, Math.min(1, (z - (zMin + gz * zStep)) / zStep));
    const a = groundGrid[gz][gx], b = groundGrid[gz][gx + 1];
    const c = groundGrid[gz + 1][gx], d = groundGrid[gz + 1][gx + 1];
    return u + v <= 1 ? a * (1 - u - v) + b * u + c * v :
        b * (1 - v) + c * (1 - u) + d * (u + v - 1);
}

function segmentDistance(x, z, a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
        ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSquared));
    return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

function closeToRoute(x, z, radius, extra = 4) {
    return threshingPaths.some(path => path.points.some((point, index) => index > 0 &&
        segmentDistance(x, z, path.points[index - 1], point) < radius + path.width / 2 + extra));
}

function inClearingCore(x, z, margin = 0) {
    return threshingClearings.some(clearing =>
        Math.hypot((x - clearing.x) / (clearing.radiusX + margin),
            (z - clearing.z) / (clearing.radiusZ + margin)) < 0.78);
}

function randomGenerator() {
    let seed = 4827019;
    return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function addObject(objects, name, mesh, material, position, scale, yaw = 0, extra = {}) {
    const object = { name, mesh };
    if (material !== undefined) object.material = material;
    Object.assign(object, { position, scale, rotation: vector(0, yaw, 0), ...extra });
    objects.push(object);
    return objects.at(-1);
}

function nativeItem(objects, name, meshName, x, z, scale, yaw, material = terrainMaterial, extra = {}) {
    const base = material === villageMaterial ? villageAssets : terrainAssets;
    const mesh = base + meshName + '.obj';
    const unitScale = vector(scale, scale, scale);
    const groundY = groundSurfaceAt(x, z);
    return addObject(objects, name, mesh, material,
        vector(x, placeOnGround(mesh, groundY, unitScale), z), unitScale, yaw,
        { footprintAnchor: { x, z }, ...extra });
}

const trailMarkers = [
    ['Ridge arrival cairn', -248, -287],
    ['Northwest trail fork cairn', -89, -91],
    ['Eastern trail fork cairn', 51, 32],
    ['Southern trail fork cairn', 58, 68],
    ['Sealed Vale trail cairn', 113, 205]
];
const eastPerch = [
    [246, -57, 25], [246, -55, 20], [243, -53, 15], [248, -53, 12], [242, -56, 18]
];
const ridgeGrove = [
    [-240, -254], [-211, -270], [-224, -229], [-180, -230], [-204, -191],
    [-158, -190], [-167, -151], [-124, -153], [-128, -110], [-93, -121]
];

function addWoodland(objects, random) {
    const fixedLandmarks = [
        { x: -355, z: -282, radius: 22 }, { x: -265, z: -340, radius: 17 }, { x: -390, z: -255, radius: 14 },
        { x: -350, z: -120, radius: 40 }, { x: -360, z: 50, radius: 42 },
        { x: -350, z: 220, radius: 40 }, { x: -260, z: 360, radius: 37 },
        { ...shelter, radius: 18 },
        { x: gatePosition.x + 19 * 0.6, z: gatePosition.z - 19 * 0.8, radius: 5 },
        { x: gatePosition.x - 19 * 0.6, z: gatePosition.z + 19 * 0.8, radius: 5 },
        { x: 247, z: 347, radius: 34 }, { x: 238, z: 357, radius: 24 }, { x: 256, z: 337, radius: 24 },
        { x: tarn.x, z: tarn.z, radius: 27 }, { x: burn.x, z: burn.z, radius: 24 },
        { x: 245, z: -55, radius: 14 }, ...trailMarkers.map(([, x, z]) => ({ x, z, radius: 4 })),
        ...ridgeGrove.map(([x, z]) => ({ x, z, radius: 7 }))
    ];
    const nearFixedLandmark = (x, z, radius) =>
        fixedLandmarks.some(item => Math.hypot(x - item.x, z - item.z) < radius + item.radius + 2);
    const treeFootprints = [], groundDressing = [];
    const treeVariants = [
        'Hilly_Prop_Tree_Oak_1', 'Hilly_Prop_Tree_Oak_2', 'Hilly_Prop_Tree_Oak_3',
        'Hilly_Prop_Tree_Cedar_1', 'Hilly_Prop_Tree_Cedar_2',
        'Hilly_Prop_Tree_Pine_1', 'Hilly_Prop_Tree_Pine_2', 'Hilly_Prop_Tree_Pine_3'
    ];
    let treeIndex = 0;
    for (let baseX = -380; baseX <= 380; baseX += 46) {
        for (let baseZ = -396; baseZ <= 396; baseZ += 46) {
            if (random() > 0.76) continue;
            const x = baseX + (random() - 0.5) * 26;
            const z = baseZ + (random() - 0.5) * 26;
            const scale = 11 + random() * 13;
            const clearance = scale * 0.65;
            if (x - clearance < xMin || x + clearance > -xMin ||
                z - clearance < zMin || z + clearance > -zMin ||
                closeToRoute(x, z, clearance, 5) ||
                inClearingCore(x, z, clearance + 7) || nearFixedLandmark(x, z, clearance)) continue;
            const mesh = treeVariants[Math.floor(random() * treeVariants.length)];
            nativeItem(objects, 'Threshing woodland ' + String(++treeIndex).padStart(3, '0') + ' ' + mesh,
                mesh, x, z, scale, random() * Math.PI * 2);
            treeFootprints.push({ x, z, radius: clearance });
        }
    }

    let rockIndex = 0;
    for (let baseX = -380; baseX <= 380; baseX += 27) {
        for (let baseZ = -396; baseZ <= 396; baseZ += 27) {
            if (random() > 0.21) continue;
            const x = baseX + (random() - 0.5) * 16;
            const z = baseZ + (random() - 0.5) * 16;
            const scale = 4.5 + random() * 4;
            const radius = scale * 0.9;
            if (closeToRoute(x, z, radius, 6) || inClearingCore(x, z, 24) ||
                nearFixedLandmark(x, z, radius) ||
                treeFootprints.some(tree => Math.hypot(x - tree.x, z - tree.z) < radius + tree.radius) ||
                groundDressing.some(item => Math.hypot(x - item.x, z - item.z) < radius + item.radius + 1)) continue;
            const mesh = 'Hilly_Prop_Rock_' + (1 + Math.floor(random() * 4));
            nativeItem(objects, 'Threshing scree ' + String(++rockIndex).padStart(3, '0') + ' ' + mesh,
                mesh, x, z, scale, random() * Math.PI * 2);
            groundDressing.push({ x, z, radius });
        }
    }

    const grasses = ['Hilly_Prop_Grass_Clump_1', 'Hilly_Prop_Grass_Clump_2',
        'Hilly_Prop_Grass_Clump_3', 'Hilly_Prop_Grass_Clump_4'];
    let detailIndex = 0;
    for (let baseX = -380; baseX <= 380; baseX += 25) {
        for (let baseZ = -396; baseZ <= 396; baseZ += 25) {
            if (random() > 0.34) continue;
            const x = baseX + (random() - 0.5) * 15;
            const z = baseZ + (random() - 0.5) * 15;
            const radius = 1.2;
            if (closeToRoute(x, z, radius, 3) || inClearingCore(x, z, 4) ||
                nearFixedLandmark(x, z, radius) ||
                treeFootprints.some(tree => Math.hypot(x - tree.x, z - tree.z) < radius + tree.radius) ||
                groundDressing.some(item => Math.hypot(x - item.x, z - item.z) < radius + item.radius)) continue;
            const mesh = grasses[Math.floor(random() * grasses.length)];
            nativeItem(objects, 'Threshing grass tuft ' + String(++detailIndex).padStart(3, '0'),
                mesh, x, z, 1.7 + random() * 1.8, random() * Math.PI * 2);
            groundDressing.push({ x, z, radius });
        }
    }

    const litterMeshes = ['Hilly_Prop_Branch_1', 'Hilly_Prop_Branch_2', 'Hilly_Prop_Branch_3',
        'Hilly_Prop_Stump', 'Hilly_Prop_Hollow_Trunk'];
    let litterIndex = 0;
    for (let index = 0; index < 120; index++) {
        const x = -380 + random() * 760, z = -390 + random() * 780;
        const mesh = litterMeshes[Math.floor(random() * litterMeshes.length)];
        const scale = mesh.includes('Branch') ? 2.2 + random() * 1.3 :
            mesh.includes('Trunk') ? 5.5 + random() * 2 : 4 + random() * 2;
        const radius = scale * (mesh.includes('Branch') ? 1.5 : 0.9);
        if (closeToRoute(x, z, radius, 5) || inClearingCore(x, z, radius + 8) ||
            nearFixedLandmark(x, z, radius) ||
            treeFootprints.some(tree => Math.hypot(x - tree.x, z - tree.z) < radius + tree.radius) ||
            groundDressing.some(item => Math.hypot(x - item.x, z - item.z) < radius + item.radius)) continue;
        nativeItem(objects, 'Threshing leaf litter ' + String(++litterIndex).padStart(3, '0') + ' ' + mesh,
            mesh, x, z, scale, random() * Math.PI * 2);
        groundDressing.push({ x, z, radius });
    }
}

function meadowColor(x, z) {
    const variation = 0.5 + 0.23 * Math.sin(x / 24 + z / 38) + 0.21 * Math.sin(z / 29 - x / 57);
    const grass = [mix(0.30, 0.43, variation), mix(0.40, 0.51, variation), mix(0.22, 0.28, variation)];
    const wetness = (1 - smoothstep(Math.min(1, ellipseDistance(x, z, tarn)))) * 0.8;
    const scorch = 1 - smoothstep(Math.min(1, ellipseDistance(x, z, burn)));
    return grass.map((value, index) => round(mix(mix(value, [0.25, 0.26, 0.16][index], wetness),
        [0.20, 0.18, 0.16][index], scorch))).join(' ');
}

export function terrainObjText() {
    const lines = [
        '# Continuous, triangulated bowl ground for the Basgiath threshing fields',
        'o BasgiathThreshingValley'
    ];
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            const x = xMin + column * xStep, z = zMin + row * zStep;
            lines.push(`v ${x} ${round(groundGrid[row][column])} ${z} ${meadowColor(x, z)}`);
        }
    }
    lines.push('usemtl Grass');
    const at = (row, column) => row * columns + column + 1;
    for (let row = 0; row < rows - 1; row++) {
        for (let column = 0; column < columns - 1; column++) {
            const a = at(row, column), b = at(row, column + 1);
            const c = at(row + 1, column), d = at(row + 1, column + 1);
            lines.push(`f ${a} ${c} ${b}`, `f ${b} ${c} ${d}`);
        }
    }
    return lines.join('\n') + '\n';
}

function samplePath(points, spacing) {
    const samples = [];
    for (let index = 1; index < points.length; index++) {
        const a = points[index - 1], b = points[index];
        const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const count = Math.max(1, Math.ceil(distance / spacing));
        for (let step = index === 1 ? 0 : 1; step <= count; step++) {
            const t = step / count;
            samples.push({ x: mix(a[0], b[0], t), z: mix(a[1], b[1], t) });
        }
    }
    return samples;
}

export function pathsObjText() {
    const lines = [
        '# Dirt walking paths draped over the continuous Basgiath threshing bowl',
        'mtllib ../../basgiath-threshing/trail.mtl',
        'o BasgiathThreshingPaths',
        'usemtl Dirt'
    ];
    let vertex = 1;
    for (const path of threshingPaths) {
        const samples = samplePath(path.points, 3.5);
        for (let index = 0; index < samples.length; index++) {
            const previous = samples[Math.max(0, index - 1)];
            const next = samples[Math.min(samples.length - 1, index + 1)];
            const dx = next.x - previous.x, dz = next.z - previous.z;
            const length = Math.hypot(dx, dz) || 1;
            const point = samples[index];
            const half = path.width * (0.29 + 0.035 * Math.sin(point.x / 8 + point.z / 13));
            const nx = dz / length, nz = -dx / length;
            const leftX = point.x + nx * half, leftZ = point.z + nz * half;
            const rightX = point.x - nx * half, rightZ = point.z - nz * half;
            lines.push(`v ${round(leftX)} ${round(groundSurfaceAt(leftX, leftZ) + 0.075)} ${round(leftZ)}`);
            lines.push(`v ${round(rightX)} ${round(groundSurfaceAt(rightX, rightZ) + 0.075)} ${round(rightZ)}`);
            lines.push(`vt ${round(leftX / 8)} ${round(leftZ / 8)}`);
            lines.push(`vt ${round(rightX / 8)} ${round(rightZ / 8)}`);
        }
        for (let index = 0; index < samples.length - 1; index++) {
            const a = vertex + index * 2, b = a + 1, c = a + 2, d = a + 3;
            lines.push(`f ${a}/${a} ${b}/${b} ${c}/${c}`, `f ${b}/${b} ${d}/${d} ${c}/${c}`);
        }
        vertex += samples.length * 2;
    }
    return lines.join('\n') + '\n';
}

export function buildAssets() {
    return [[terrainMesh, terrainObjText()], [pathMesh, pathsObjText()]];
}

function addCitadelSilhouette(objects) {
    const towers = [
        { mesh: 'Tower_Bottom', x: -355, z: -282, scale: 8 },
        { mesh: 'Tower_Parapet_Simple_Crowned', x: -265, z: -340, scale: 6 },
        { mesh: 'Tower_Parapet_Simple_Crowned', x: -390, z: -255, scale: 5 }
    ];
    for (const [index, tower] of towers.entries()) {
        const mesh = tower.mesh + '.obj';
        const scale = vector(tower.scale, tower.scale, tower.scale);
        addObject(objects, 'Distant Basgiath ridge tower ' + String(index + 1), templeAssets + mesh, templeMaterial,
            vector(tower.x, placeOnGround(templeAssets + mesh, groundSurfaceAt(tower.x, tower.z), scale), tower.z),
            scale, 0, { footprintAnchor: tower });
    }

    const peaks = [
        [-350, -120, 15], [-360, 50, 16], [-350, 220, 15], [-260, 360, 14]
    ];
    peaks.forEach(([x, z, scale], index) => {
        const mesh = 'Mountain_' + (index % 4 + 1) + '.obj';
        const path = terrainAssets + mesh;
        const unitScale = vector(scale, scale, scale);
        addObject(objects, 'Outer ridge cliff silhouette ' + String(index + 1), path, terrainMaterial,
            vector(x, placeOnGround(path, groundSurfaceAt(x, z), unitScale), z), unitScale,
            0, { footprintAnchor: { x, z } });
    });
}

function addObservationShelter(objects) {
    const { x, z } = shelter;
    const groundY = groundSurfaceAt(x, z);
    const scale = vector(10, 10, 10);
    const add = (name, meshName, y, yaw = 0, extra = {}, size = scale) => {
        const mesh = villageAssets + meshName + '.obj';
        return addObject(objects, name, mesh, villageMaterial, vector(x, y, z), size, yaw,
            { footprintAnchor: shelter, ...extra });
    };
    add('Ridge observation shelter doorway', 'Stone_Doorway_Narrow_Tall_1', groundY);
    const wallScale = vector(10, 20, 10);
    add('Ridge observation shelter rear wall', 'Stone_Wall_1', groundY, 0, {}, wallScale);
    add('Ridge observation shelter north wall', 'Stone_Wall_1', groundY, Math.PI / 2, {}, wallScale);
    add('Ridge observation shelter south wall', 'Stone_Wall_1', groundY, -Math.PI / 2, {}, wallScale);
    add('Ridge observation shelter roof', 'Canopy_Full', groundY + 20);
    add('Door: Ridge observation shelter', 'Wall_Prop_Door_Simple', groundY, 0, {
        door: { interactable: true, initiallyOpen: false,
            hinge: { x: 0.35, y: 0, z: 0.35 }, openAngle: Math.PI / 2 }
    });
}

function addGateStones(objects) {
    const tangent = { x: -gateNormal.z, z: gateNormal.x };
    for (const side of [-1, 1]) {
        const x = gatePosition.x + tangent.x * 19 * side;
        const z = gatePosition.z + tangent.z * 19 * side;
        nativeItem(objects, side < 0 ? 'Return trail western marker stone' : 'Return trail eastern marker stone',
            'Hilly_Prop_Ruins_Pillar_' + (side < 0 ? '2' : '3'), x, z, 9.5, side * 0.08);
    }
}

function addValeRockfall(objects) {
    const tangent = { x: -0.66, z: 0.75 };
    for (const [index, offset] of [-13, -9, -5, 0, 5, 9, 13].entries()) {
        const x = 247 + tangent.x * offset, z = 347 + tangent.z * offset;
        const mesh = 'Hilly_Prop_Rock_' + (index % 4 + 1);
        nativeItem(objects, 'Sealed Vale rockfall ' + String(index + 1), mesh, x, z,
            index === 3 ? 33 : 28, index * 0.43);
    }
}

function addClearingLandmarks(objects) {
    for (const [index, [x, z]] of ridgeGrove.entries()) {
        nativeItem(objects, `Ridge trail grove ${index + 1}`, 'Hilly_Prop_Tree_Pine_' + (index % 3 + 1),
            x, z, 18 + index % 4 * 2, index * 0.89);
    }
    const water = terrainAssets + 'Hilly_Terrain_Water_Flat.obj';
    const waterLevel = groundSurfaceAt(tarn.x, tarn.z) + 3.5;
    addObject(objects, 'Northwest tarn water', water, waterMaterial,
        vector(tarn.x, waterLevel - nativeBounds(water).max.y, tarn.z),
        vector(tarn.radiusX * 2, 1, tarn.radiusZ * 2), 0,
        { footstepSurface: 'water', collision: false });
    for (let index = 0; index < 14; index++) {
        const angle = index * Math.PI / 7;
        const x = tarn.x + Math.cos(angle) * 23, z = tarn.z + Math.sin(angle) * 21;
        nativeItem(objects, `Tarn shore tuft ${index + 1}`, 'Hilly_Prop_Grass_Clump_' + (index % 4 + 1),
            x, z, 5 + index % 3, angle, terrainMaterial, { collision: false });
        if (index % 3 === 0) {
            nativeItem(objects, `Tarn bank stone ${index + 1}`, 'Hilly_Prop_Rock_' + (index % 4 + 1),
                x, z, 10 + index % 4, angle + 0.4);
        }
    }
    for (const [index, [x, z, scale]] of eastPerch.entries()) {
        nativeItem(objects, `Eastern dragon perch outcrop ${index + 1}`, 'Hilly_Prop_Rock_' + (index % 4 + 1),
            x, z, scale, index * 0.72);
    }
    for (const [index, [x, z]] of [[-24, 35], [-21, 39], [-21, 43], [-19, 46], [-16, 49],
        [21, 85], [24, 87], [26, 91], [29, 94], [32, 97]].entries()) {
        nativeItem(objects, `Basin wildflowers ${index + 1}`, index % 3 ?
            'Hilly_Prop_Flower_Daisy' : 'Hilly_Prop_Flower_Tulip', x, z, 4 + index % 3, index * 0.8,
        terrainMaterial, { collision: false });
    }
    for (const [index, [x, z]] of [[157, 246], [169, 251], [171, 232], [177, 246], [162, 254]].entries()) {
        nativeItem(objects, `Scorched clearing fallen timber ${index + 1}`, index % 2 ?
            'Hilly_Prop_Stump' : 'Hilly_Prop_Hollow_Trunk', x, z, 6 + index % 3, index * 0.98, scorchedMaterial);
    }
    for (const [name, x, z] of trailMarkers) {
        nativeItem(objects, name, 'Hilly_Prop_Ruins_Pillar_2', x, z, 7, 0);
        nativeItem(objects, `${name} lantern`, 'Prop_Lamp_Street', x + 1.2, z, 8, Math.PI / 4,
            villageMaterial, { collision: false });
    }
}

function addDragons(objects) {
    const dragons = [
        { file: 'Dragon Evolved.glb', name: 'First-year threshing dragon in basin', x: 8, z: 54, scale: 8.7, yaw: 0.68 },
        { file: 'Dragon.glb', name: 'Second threshing dragon in basin', x: 97, z: 74, scale: 8.1, yaw: -1.13 },
        { file: 'Dragon Evolved.glb', name: 'Eastern meadow dragon', x: 240, z: -49, scale: 8.8, yaw: 1.85 },
        { file: 'Dragon.glb', name: 'Southern meadow dragon', x: 139, z: 240, scale: 8.4, yaw: -0.28 }
    ];
    for (const dragon of dragons) {
        const scale = vector(dragon.scale, dragon.scale, dragon.scale);
        const groundY = groundSurfaceAt(dragon.x, dragon.z);
        addObject(objects, dragon.name, 'assets/Characters/monsters/' + dragon.file, undefined,
            vector(dragon.x, groundY + dragon.scale * 1.12, dragon.z), scale, dragon.yaw,
            { animation: { sequence: ['CharacterArmature|Flying_Idle'] }, collision: false });
    }
}

export function buildScene() {
    const scene = sceneTemplate();
    scene.skybox.parameters = { exposure: 0.3, cloudCoverage: 0.53, cloudDensity: 0.48 };
    scene.skybox.timeOfDay.startHour = 17.25;
    scene.lighting = {
        skyColor: '#87928c', groundColor: '#41483c', ambientIntensity: 4.6,
        sunColor: '#e6d8bd', sunIntensity: 3.8, localIntensity: 1.8
    };

    const entryY = groundSurfaceAt(-250, -300) + 0.035;
    const gateGroundY = groundSurfaceAt(gatePosition.x, gatePosition.z) + 0.035;
    const [start, next] = threshingPaths[0].points;
    const entryYaw = Math.atan2(start[0] - next[0], start[1] - next[1]);
    scene.arrivals = {
        start: { position: vector(-250, entryY, -300), yaw: entryYaw },
        fromExterior: { position: vector(-250, entryY, -300), yaw: entryYaw }
    };
    scene.gates = [{
        id: 'to-exterior',
        center: vector(gatePosition.x, gateGroundY + 5, gatePosition.z),
        normal: vector(gateNormal.x, 0, gateNormal.z),
        halfWidth: 18,
        minY: round(gateGroundY - 1),
        maxY: round(gateGroundY + 12),
        destination: { scene: 'entities/basgiath_exterior.json', arrival: 'fromThreshing' }
    }];

    scene.objects.push({
        name: 'Continuous Threshing Fields bowl and rolling ground',
        mesh: terrainMesh,
        position: vector(0, 0, 0), scale: vector(1, 1, 1), rotation: vector(0, 0, 0),
        footstepSurface: 'dirt'
    }, {
        name: 'Branching dirt paths from the Citadel ridge through the fields',
        mesh: pathMesh, material: pathMaterial,
        position: vector(0, 0, 0), scale: vector(1, 1, 1), rotation: vector(0, 0, 0),
        footstepSurface: 'dirt'
    });

    addCitadelSilhouette(scene.objects);
    addGateStones(scene.objects);
    addObservationShelter(scene.objects);
    addWoodland(scene.objects, randomGenerator());
    addValeRockfall(scene.objects);
    addClearingLandmarks(scene.objects);
    addDragons(scene.objects);
    return validateBasgiathScene('threshing', scene);
}
