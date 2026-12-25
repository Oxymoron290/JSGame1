import { nativeBounds, placeOnGround, sceneTemplate, validateBasgiathScene, vector } from './basgiath-shared.mjs';

const terrain = 'assets/FertileSoil/modular_terrain/';
const village = 'assets/FertileSoil/modular_village/';
const dungeon = 'assets/FertileSoil/dungeon_collection_2/';
const temple = 'assets/FertileSoil/modular_temple/';
const terrainMaterial = terrain + 'Materials_Modular_Terrain.mtl';
const villageMaterial = village + 'Materials_Modular_Village.mtl';
const stoneMaterial = mesh => mesh.replace(/\.obj$/, '.mtl');
const zeroRotation = () => vector(0, 0, 0);
const floorMesh = 'assets/FertileSoil/modular_temple/Floor_Normal_Square.obj';
const blockMesh = dungeon + 'struct_block_normal.obj';
const rampMesh = dungeon + 'struct_large_straight_ramp.obj';
const markerMesh = 'assets/FertileSoil/dungeon_collection/Floor_Square.obj';
const courseMaterials = 'assets/basgiath-gauntlet/';
const pavingMaterial = courseMaterials + 'paving.mtl';
const canvasMaterial = courseMaterials + 'hut-canvas.mtl';
const doorMaterial = courseMaterials + 'weathered-oak.mtl';
const signMaterial = courseMaterials + 'kit-sign.mtl';
const sashMaterial = courseMaterials + 'rider-sash.mtl';

const levels = [0, 12, 24, 36, 48, 60];
const rowZ = index => index === 0 ? 0 : -24 * index;
const tileX = Array.from({ length: 7 }, (_, index) => index * 20);

function addObject(scene, name, mesh, position, scale, {
    material, rotation = zeroRotation(), collision, footstepSurface, footprintAnchor, door
} = {}) {
    const object = { name, mesh, material, position, rotation, scale };
    if (collision !== undefined) object.collision = collision;
    if (footstepSurface) object.footstepSurface = footstepSurface;
    if (footprintAnchor) object.footprintAnchor = footprintAnchor;
    if (door) object.door = door;
    scene.objects.push(object);
    return object;
}

function addCentered(scene, name, mesh, center, scale, options = {}) {
    const bounds = nativeBounds(mesh);
    const midpoint = vector(
        (bounds.min.x + bounds.max.x) * scale.x / 2,
        (bounds.min.y + bounds.max.y) * scale.y / 2,
        (bounds.min.z + bounds.max.z) * scale.z / 2
    );
    const yaw = options.rotation?.y || 0;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const offset = vector(
        midpoint.x * cos + midpoint.z * sin,
        midpoint.y,
        -midpoint.x * sin + midpoint.z * cos
    );
    return addObject(scene, name, mesh, vector(
        center.x - offset.x, center.y - offset.y, center.z - offset.z
    ), scale, options);
}

function addGrounded(scene, name, mesh, groundY, x, z, scale, options = {}) {
    return addObject(scene, name, mesh, vector(x, placeOnGround(mesh, groundY, scale), z),
        scale, options);
}

function addTerrain(scene) {
    const connectorCells = new Set();
    for (let index = 0; index < levels.length - 1; index++) {
        const west = index % 2 === 1;
        const cellXs = west ? [0, 20] : [100, 120];
        for (const levelIndex of [index, index + 1]) {
            for (const x of cellXs) connectorCells.add(`${levelIndex}:${x}`);
        }
    }

    for (let index = 0; index < levels.length; index++) {
        const y = levels[index], z = rowZ(index);
        for (const x of tileX) {
            addObject(scene, `Gauntlet terrace ${index + 1} stone paving`, floorMesh,
                vector(x, y, z), vector(20, 1, 24), {
                    material: pavingMaterial, footstepSurface: 'stone'
                });

            if (!connectorCells.has(`${index}:${x}`)) {
                addObject(scene, `Cliff mass below terrace ${index + 1}`, blockMesh,
                    vector(x, y - 12, z), vector(20, 11.9, 24), {
                        material: stoneMaterial(blockMesh), footstepSurface: 'stone'
                    });
            } else {
                addObject(scene, `Visual cliff mass beside switchback ${index + 1}`, blockMesh,
                    vector(x, y - 12, z), vector(20, 11.9, 24), {
                        material: stoneMaterial(blockMesh), footstepSurface: 'stone', collision: false
                    });
            }

            if (!connectorCells.has(`${index}:${x}`)) {
                addGrounded(scene, `Exposed cliff face at terrace ${index + 1}`,
                    terrain + 'Cliff_Terrain_Side_Base.obj', y - 12, x,
                    z - 10 + 20 / 3, vector(80 / 3, 11.9, 20), {
                        material: terrainMaterial, collision: false
                    });
            }
        }
    }

    for (let index = 0; index < levels.length - 1; index++) {
        const westbound = index % 2 === 1;
        const boundary = (rowZ(index) + rowZ(index + 1)) / 2;
        const z = boundary + 8;
        const rotation = vector(0, westbound ? Math.PI / 2 : -Math.PI / 2, 0);
        const positionX = westbound ? 9 : 109;
        const positionZ = z + (westbound ? 12 : -12);
        addObject(scene, `Practice switchback ramp ${index + 1}`, rampMesh,
            vector(positionX, levels[index], positionZ), vector(24, 12, 18), {
                material: stoneMaterial(rampMesh), rotation, footstepSurface: 'stone'
            });
    }

    for (const x of [100, 120]) {
        addObject(scene, 'Flight Field overlook stone landing', floorMesh,
            vector(x, 60, -140), vector(20, 1, 20), {
                material: pavingMaterial, footstepSurface: 'stone'
            });
    }

    for (let index = 0; index < levels.length; index++) {
        const y = levels[index], z = rowZ(index);
        for (const x of [20, 60, 100]) {
            addGrounded(scene, `Canyon wall outcrop ${index + 1}`, terrain + `Cliff_Prop_Rock_${(index + x) % 2 + 1}.obj`,
                y - 8, x, z - 12, vector(7, 7, 7), {
                    material: terrainMaterial, collision: false, footprintAnchor: { x, z: z - 12 }
                });
        }
    }
}

function addCanyonBackdrop(scene) {
    const valleyFloor = terrain + 'Hilly_Terrain_Grass_Floor.obj';
    const cliffFace = terrain + 'Cliff_Terrain_Side_Base.obj';
    const solid = (name, x, z, width, depth, top, bottom = -90) =>
        addObject(scene, name, blockMesh, vector(x, bottom, z), vector(width, top - bottom, depth), {
            material: stoneMaterial(blockMesh), collision: false
        });

    // Closed native cores hide the modular cliff skins' deliberately open backs.
    for (let index = 0; index < levels.length; index++) {
        solid(`Connected bedrock beneath terrace ${index + 1}`, 60, rowZ(index),
            140, 24, levels[index] - 12);
    }
    solid('Flight Field continuous bedrock', 60, -197.5, 140, 131, 59.9);
    solid('Flight Field overlook bedrock connector', 60, -132, 140, 24, 59.9);
    solid('Box canyon valley floor bedrock', 60, -100, 300, 366, -90, -94);
    addGrounded(scene, 'Box canyon valley floor far below the course',
        valleyFloor, -89.9, 60, -100, vector(300, 1, 366), {
            material: terrainMaterial, collision: false
        });
    addGrounded(scene, 'Flight Field meadow beyond the overlook',
        valleyFloor, 60.1, 60, -206.5, vector(140, 1, 113), {
            material: terrainMaterial, collision: false
        });
    addGrounded(scene, 'Flight Field meadow beside stone overlook',
        valleyFloor, 60.1, 40, -141, vector(100, 1, 18), {
            material: terrainMaterial, collision: false
        });
    for (let index = 0; index < 5; index++) {
        const z = -15.5 - index * 55, top = [78, 84, 91, 100, 112][index];
        for (const side of ['West', 'East']) {
            const west = side === 'West';
            solid(`${side} canyon closed ridge ${index + 1}`, west ? -45 : 165,
                z, 20, 55, top);
            addObject(scene, `${side} canyon inward rock face ${index + 1}`, cliffFace,
                vector(west ? -25 : 145, -90, z), vector(40, top + 90, 55), {
                    material: terrainMaterial, collision: false,
                    rotation: vector(0, west ? 0 : Math.PI, 0)
                });
        }
    }
    solid('Flight Field closed far canyon rim', 60, -273, 230, 20, 108);
    addObject(scene, 'Flight Field inward far canyon rock face', cliffFace,
        vector(60, -90, -253), vector(40, 198, 230), {
            material: terrainMaterial, collision: false, rotation: vector(0, -Math.PI / 2, 0)
        });
}

function addTimberFrame(scene, label, x, y, z, width = 12, height = 8) {
    const post = village + 'Wood_Post_Large.obj';
    const beam = terrain + 'Hilly_Prop_Bridge_Log_Middle.obj';
    const postScale = vector(5, height, 5);
    const footprintAnchor = { x, z };
    for (const side of [-1, 1]) {
        addCentered(scene, `${label} timber support`, post,
            vector(x + side * (width / 2 - 1), y + height / 2, z), postScale, {
                material: villageMaterial, collision: false, footprintAnchor
            });
    }
    addCentered(scene, `${label} overhead timber`, beam,
        vector(x, y + height, z), vector(width, 3, 3), {
            material: terrainMaterial, collision: false, footprintAnchor
        });
}

function floorMark(scene, name, x, y, z, width, length, material, yaw = 0, footprintAnchor) {
    addObject(scene, name, markerMesh, vector(x, y + 0.045, z), vector(width, 1, length), {
        material: courseMaterials + material + '.mtl', rotation: vector(0, yaw, 0), collision: false,
        footprintAnchor
    });
}

function chevron(scene, name, x, y, z, yaw = 0, anchor = { x, z }, size = 6) {
    floorMark(scene, name, x, y, z, size, size, 'chevron', yaw, anchor);
}

function addCourseMarkers(scene) {
    for (let index = 0; index < levels.length - 1; index++) {
        const east = index % 2 === 0;
        const y = levels[index], z = rowZ(index);
        for (const x of [29, 60, 90]) {
            chevron(scene, 'Terrace route chevron', x, y, z + 8.5, east ? -Math.PI / 2 : Math.PI / 2);
        }
        chevron(scene, 'Switchback turn chevron', east ? 118 : 1, y, z + 5);
    }
    for (const z of [-130, -141]) {
        chevron(scene, 'Flight Field finish chevron', 118, levels[5], z);
    }
}

function addSlalom(scene, pillars) {
    const y = levels[0];
    for (const side of [-1, 1]) {
        floorMark(scene, 'Pillar slalom lane edge', 63, y, side * 1.65, 35, 0.12, 'lane');
    }
    for (const [index, x] of [52, 63, 74].entries()) {
        const side = index % 2 ? -1 : 1;
        const anchor = { x, z: 0 };
        addGrounded(scene, 'Pillar slalom obstacle', pillars[index % 2 + 1], y, x, side * 1.15,
            vector(5.5, 7 + index, 5.5), { material: terrainMaterial, footprintAnchor: anchor });
        chevron(scene, 'Pillar slalom pass marker', x, y, side * -3.85, -Math.PI / 2, anchor, 3.5);
    }
}

function addSummit(scene) {
    const y = levels[5];
    addTimberFrame(scene, 'Flight Field finish arch', 118, y, -137, 18, 16);
    const rail = village + 'Wood_Railing_Straight.obj';
    for (const [x, z, length, sections, yaw] of [
        [110, -149, 38, 10, 0],
        [91, -141, 16, 4, Math.PI / 2],
        [129, -141, 16, 4, Math.PI / 2]
    ]) {
        const sectionLength = length / sections;
        for (let index = 0; index < sections; index++) {
            const offset = (index + 0.5) * sectionLength - length / 2;
            addCentered(scene, 'Flight Field overlook guardrail', rail,
                vector(x + (yaw ? 0 : offset), y + 2.65, z + (yaw ? offset : 0)),
                vector(sectionLength, 8, 3), { material: villageMaterial, rotation: vector(0, yaw, 0) });
        }
    }
}

function addKitHut(scene) {
    const anchor = { x: 14, z: -7 };
    const wall = village + 'Stone_Wall_1.obj';
    const floor = village + 'Wood_Floor_Straight_1.obj';
    const door = village + 'Wall_Prop_Door_Simple.obj';
    const sign = village + 'Wall_Prop_Sign_1.obj';
    const post = village + 'Wood_Post_Large.obj';
    const beam = terrain + 'Hilly_Prop_Bridge_Log_Middle.obj';
    const center = vector(anchor.x, 0, anchor.z);
    const hutOptions = { material: canvasMaterial, collision: true, footprintAnchor: anchor };

    addObject(scene, 'Riders course kit hut plank floor', floor,
        vector(center.x, 0.1, center.z), vector(12, 1, 10), {
            material: villageMaterial, footstepSurface: 'wood', footprintAnchor: anchor
        });
    addObject(scene, 'Riders course kit hut low timber roof', floor,
        vector(center.x, 12.1, center.z), vector(14, 1, 12), {
            material: villageMaterial, collision: false, footprintAnchor: anchor
        });

    for (const [label, x, z, width, yaw] of [
        ['back wall', center.x, -12, 12, Math.PI / 2],
        ['west wall', 8, center.z, 10, 0],
        ['east wall', 20, center.z, 10, 0],
        ['front left wing', 9.5, -2, 3, Math.PI / 2],
        ['front right wing', 18.5, -2, 3, Math.PI / 2]
    ]) {
        addCentered(scene, `Riders course kit hut canvas ${label}`, wall,
            vector(x, 6, z), vector(1, 12, width), {
                ...hutOptions, rotation: vector(0, yaw, 0)
            });
    }

    const supportOptions = { material: villageMaterial, collision: false, footprintAnchor: anchor };
    for (const x of [8.5, 19.5]) {
        for (const z of [-11.5, -2.5]) {
            addCentered(scene, 'Riders course kit hut timber corner post', post,
                vector(x, 6, z), vector(3, 12, 3), supportOptions);
        }
    }
    for (const [x, z, yaw] of [
        [center.x, -11.5, 0],
        [center.x, -2.5, 0],
        [8.5, center.z, Math.PI / 2],
        [19.5, center.z, Math.PI / 2]
    ]) {
        addCentered(scene, 'Riders course kit hut heavy roof beam', beam,
            vector(x, 11.6, z), vector(12, 12, 3), {
                ...supportOptions, material: terrainMaterial, rotation: vector(0, yaw, 0)
            });
    }

    addCentered(scene, 'Riders course kit hut interactive timber door', door,
        vector(center.x, 5.4, -2), vector(8, 8, 8), {
            material: doorMaterial, collision: true, footprintAnchor: anchor,
            rotation: vector(0, -Math.PI / 2, 0),
            door: {
                interactable: true, initiallyOpen: false, openAngle: Math.PI / 2, sound: 'door',
                hinge: { x: 0.35, y: 0, z: 0.35 }
            }
        });

    addCentered(scene, 'Riders course kit hut painted kit-check sign', sign,
        vector(center.x, 14, -2), vector(2.4, 2.4, 2.4), {
            material: signMaterial, collision: false, footprintAnchor: anchor,
            rotation: vector(0, -Math.PI / 2, 0)
        });

    const flag = temple + 'Prop_Flag_2.obj';
    const smallPost = village + 'Wood_Post_Small.obj';
    for (const side of [-1, 1]) {
        const x = center.x + side * 6;
        addCentered(scene, 'Muster pennant timber staff', smallPost,
            vector(x, 15.5, -2), vector(6, 6, 6), supportOptions);
        addCentered(scene, 'Muster pennant', flag,
            vector(x, 15.5, -2.2), vector(6, 6, 6), {
                material: sashMaterial, collision: false, footprintAnchor: anchor
            });
    }

    const crate = village + 'Prop_Crate_1.obj';
    addGrounded(scene, 'Riders course kit supply crate', crate, 0, 22, -7, vector(2.5, 2.5, 2.5), {
        material: villageMaterial, footprintAnchor: anchor
    });
    floorMark(scene, 'Kit hut waiting-line stripe', 14, 0, 1.5, 8, 0.65, 'lane', 0, anchor);
}

function addStations(scene) {
    const woodBeam = terrain + 'Hilly_Prop_Bridge_Log_Middle.obj';
    const rock = terrain + 'Hilly_Prop_Rock_4.obj';
    const ruinPillars = [1, 2, 3, 4, 5].map(index => terrain + `Hilly_Prop_Ruins_Pillar_${index}.obj`);

    addTimberFrame(scene, 'Rotating-timber practice motif', 30, levels[0], rowZ(0), 14, 9);
    addSlalom(scene, ruinPillars);

    const wheelCenter = vector(82, levels[1] + 7, rowZ(1));
    const wheelOptions = { material: villageMaterial, collision: false, footprintAnchor: wheelCenter };
    addCentered(scene, 'Static practice waterwheel',
        village + 'Waterwheel_1.obj', wheelCenter, vector(1.4, 3, 3), wheelOptions);
    for (const side of [-1, 1]) {
        addGrounded(scene, 'Waterwheel timber bearing', village + 'Waterwheel_Flume_Support_Pillar.obj',
            levels[1], wheelCenter.x + side * 1.15, wheelCenter.z, vector(3, 7.1, 3), wheelOptions);
    }
    addCentered(scene, 'Practice waterwheel axle', woodBeam,
        wheelCenter, vector(2.75, 1.4, 0.5), { ...wheelOptions, material: terrainMaterial });
    addTimberFrame(scene, 'Suspended stone spheres practice motif', 38, levels[2], rowZ(2), 30, 16);
    for (const [index, x] of [28, 38, 48].entries()) {
        const footprintAnchor = { x: 38, z: rowZ(2) };
        addCentered(scene, 'Suspended rounded cliff boulder', rock,
            vector(x, levels[2] + 7 + (index % 2), rowZ(2)), vector(4, 4, 4), {
                material: terrainMaterial, collision: false, footprintAnchor
            });
        addCentered(scene, 'Static timber boulder hanger', village + 'Wood_Post_Small.obj',
            vector(x, levels[2] + 11, rowZ(2)), vector(2, 5, 2), {
                material: villageMaterial, collision: false, footprintAnchor
            });
    }

    addTimberFrame(scene, 'Hanging-rod practice motif', 78, levels[2], rowZ(2), 18, 15);
    for (const [index, x] of [72, 78, 84].entries()) {
        addCentered(scene, 'Fixed hanging timber rod', village + 'Wood_Post_Large.obj',
            vector(x, levels[2] + 9 - index, rowZ(2)), vector(3, 9, 3), {
                material: villageMaterial, collision: false, footprintAnchor: { x: 78, z: rowZ(2) }
            });
    }

    for (const [index, x] of [92, 82, 72].entries()) {
        addGrounded(scene, 'Shaking-pillar static practice motif', ruinPillars[(index + 2) % 5],
            levels[3], x, rowZ(3), vector(6, 10 + index, 6), {
                material: terrainMaterial, rotation: vector(0, index * 0.16, index % 2 ? 0.08 : -0.08),
                collision: false, footprintAnchor: { x, z: rowZ(3) }
            });
    }

    addTimberFrame(scene, 'Crushing-log practice motif', 54, levels[3], rowZ(3), 18, 10);
    addCentered(scene, 'Static crossing timber log', woodBeam,
        vector(54, levels[3] + 7, rowZ(3)), vector(18, 4, 4), {
            material: terrainMaterial, collision: false, footprintAnchor: { x: 54, z: rowZ(3) }
        });
    for (let step = 0; step < 5; step++) {
        addObject(scene, 'Chimney-climb stone step', blockMesh,
            vector(38 - step * 3.5, levels[3] + step * 2.5, rowZ(3)),
            vector(4, 2.5, 4), {
                material: stoneMaterial(blockMesh), footstepSurface: 'stone'
            });
    }
    addGrounded(scene, 'Chimney-climb stone crown', ruinPillars[4],
        levels[3] + 11, 22, rowZ(3) + 12.5, vector(7, 6, 7), {
            material: terrainMaterial, collision: false, footprintAnchor: { x: 22, z: rowZ(3) + 12.5 }
        });

    const nearVerticalRamp = rampMesh;
    addObject(scene, 'Near-vertical final ramp motif; gentle outer bypass remains open',
        nearVerticalRamp, vector(55, levels[4] - 0.63, rowZ(4)),
        vector(16, 2, 8), {
            material: stoneMaterial(nearVerticalRamp),
            rotation: vector(0, 0, 1.25), collision: false, footprintAnchor: { x: 55, z: rowZ(4) }
        });

    addSummit(scene);
}

export function buildScene() {
    const scene = sceneTemplate();
    scene.skybox.parameters.exposure = 0.23;
    scene.lighting = {
        skyColor: '#b8cbd4', groundColor: '#514e48', ambientIntensity: 5.1,
        sunColor: '#fff0d7', sunIntensity: 6.2, localIntensity: 3.2
    };
    scene.arrivals = {
        start: { position: vector(2, 0, 0), yaw: 0 },
        fromExterior: { position: vector(2, 0, 0), yaw: 0 }
    };
    scene.gates = [{
        id: 'to-exterior', center: vector(-8, 0, 0), normal: vector(-1, 0, 0),
        halfWidth: 5, minY: -1, maxY: 3,
        destination: { scene: 'entities/basgiath_exterior.json', arrival: 'fromGauntlet' }
    }];

    addTerrain(scene);
    addCanyonBackdrop(scene);
    addStations(scene);
    addKitHut(scene);
    addCourseMarkers(scene);
    return validateBasgiathScene('gauntlet', scene);
}
