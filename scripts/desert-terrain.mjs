import { readFileSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { desertCave, desertLandform } from './desert-terrain-assemblies.mjs';
import { desertWorldBoundary } from './desert-world-boundary.mjs';

export const modularDesertAssets = 'assets/FertileSoil/modular_desert/';
export const caveEntranceBaseAsset = 'assets/generated/countryside-desert/cave-entrance-round-base.obj';
export const caveMouthLedgeAsset = 'assets/generated/countryside-desert/cave-mouth-ledge.obj';
export const caveMouthRoundSideAsset = 'assets/generated/countryside-desert/cave-mouth-round-side.obj';
export const caveMouthFlatSideAsset = 'assets/generated/countryside-desert/cave-mouth-flat-side.obj';
export const caveMouthArchSideAsset = 'assets/generated/countryside-desert/cave-mouth-arch-side.obj';
const templates = new Map(), metrics = new Map();
const round = value => Number(value.toFixed(6)) || 0;
function template(mesh) {
    if (!templates.has(mesh)) templates.set(mesh, new OBJLoader().parse(
        readFileSync(new URL('../public/' + modularDesertAssets + mesh + '.obj', import.meta.url), 'utf8')));
    return templates.get(mesh);
}
function nativeGroup(parts) {
    const box = new Box3(), points = [];
    for (const part of parts) {
        const object = template(part.mesh).clone(true);
        object.position.set(part.x, part.y, part.z);
        object.rotation.y = part.yaw;
        object.scale.set(part.mirror ? -1 : 1, part.ceiling ? -1 : 1, part.mirrorZ ? -1 : 1);
        object.updateMatrixWorld(true);
        box.union(new Box3().setFromObject(object));
        object.traverse(child => {
            if (!child.isMesh) return;
            const vertices = child.geometry.attributes.position;
            for (let i = 0; i < vertices.count; i++) {
                points.push(new Vector3().fromBufferAttribute(vertices, i).applyMatrix4(child.matrixWorld));
            }
        });
    }
    const center = box.getCenter(new Vector3());
    const radius = Math.max(...points.map(p => Math.hypot(p.x - center.x, p.z - center.z)));
    return { parts, center, radius, bottom: box.min.y };
}
function landform(kind, size, variant, gentle) {
    const key = [kind, size, variant, gentle].join('/');
    if (!metrics.has(key)) metrics.set(key, nativeGroup(desertLandform(kind, size, variant, gentle)));
    return metrics.get(key);
}

export function desertTerrain(route, corridorClear, gateway, groundBounds) {
    const objects = [], footprints = [], assemblies = [];
    const boundary = desertWorldBoundary(groundBounds);
    let seed = 375187, serial = 0;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const choose = list => list[Math.floor(random() * list.length)];
    function assembly(kind, group, x, z, unit, yaw, y = 0.08 - group.bottom * unit) {
        const radius = group.radius * unit;
        if (!corridorClear(x, z, radius) || !gateway.clear(x, z, radius) ||
            (kind !== 'cave' && !boundary.contains(x, z, radius + 56))) return;
        const name = `Desert ${kind} ${++serial}`, c = Math.cos(yaw), s = Math.sin(yaw);
        const placed = group.parts.map((part, index) => {
            const px = (part.x - group.center.x) * unit, pz = (part.z - group.center.z) * unit;
            return {
                name: name + ' / ' + String(index + 1).padStart(3, '0') + ' ' + part.mesh,
                mesh: part.mesh === 'Cave_Cliff_Terrain_Entrance_Round_Base_Sandstone' ?
                    caveMouthRoundSideAsset : kind === 'cave' && part.mesh === 'Cliff_Terrain_Side_Top_Sandstone' ?
                        caveMouthLedgeAsset : kind === 'cave' &&
                            part.mesh === 'Cave_Cliff_Terrain_Entrance_Flat_Base_Sandstone' ?
                            caveMouthFlatSideAsset : kind === 'cave' &&
                                part.mesh === 'Cave_Cliff_Terrain_Entrance_Round_Top_Sandstone' ?
                                caveMouthArchSideAsset : modularDesertAssets + part.mesh + '.obj',
                material: modularDesertAssets + 'Materials_Modular_Desert.mtl',
                position: { x: round(x + px * c + pz * s), y: round(y + part.y * unit), z: round(z + pz * c - px * s) },
                scale: { x: part.mirror ? -unit : unit, y: part.ceiling ? -unit : unit, z: part.mirrorZ ? -unit : unit },
                rotation: { x: 0, y: round(yaw + part.yaw), z: 0 }
            };
        });
        objects.push(...placed);
        footprints.push({ name, x, z, radius, kind, solid: true });
        const result = { name, kind, objects: placed };
        assemblies.push(result);
        return result;
    }
    function mountain(x, z, unit, variant, yaw, kind = 'mountain') {
        const mesh = 'Mountain_' + choose([1, 2, 3, 4]) + '_' + variant;
        if (!metrics.has(mesh)) metrics.set(mesh, nativeGroup([{ mesh, x: 0, y: 0, z: 0, yaw: 0 }]));
        return assembly(kind, metrics.get(mesh), x, z, unit, yaw, -2);
    }
    function caveClear(x, z, radius) {
        return z + radius < 45 || z - radius > 320 || Math.abs(x) - radius > 280;
    }
    for (let index = 0; index < route.length; index += 10) {
        const p = route[index], region = Math.floor(p.s / 900) % 4;
        const variant = region === 2 ? 'Terracotta' : 'Sandstone';
        for (const side of [-1, 1]) {
            const facing = Math.atan2(-p.nx * side, -p.nz * side);
            function beside(kind, group, unit, extra) {
                const radius = group.radius * unit, distance = p.width / 2 + radius + extra;
                const x = p.x + p.nx * distance * side, z = p.z + p.nz * distance * side;
                if (caveClear(x, z, radius)) assembly(kind, group, x, z, unit, facing);
            }
            const gentle = index % 30 === 0;
            beside('hill', landform('hill', gentle ? 5 : 2, region === 2 ? 'Terracotta' : 'Sand', gentle),
                gentle ? choose([10, 12]) : choose([12, 14, 16]), 5 + random() * 8);
            if (index % 20 === 0) {
                beside('escarpment', landform('escarpment', choose([2, 3]), variant, false),
                    choose([24, 28, 32]), 22 + random() * 12);
            }
            if (index % 40 === 0 && region !== 1) {
                beside('cliff', landform('cliff', choose([2, 3]), variant, false),
                    choose([40, 44, 48]), 38 + random() * 16);
            }
            if (index % 20 === 0) {
                const unit = choose([22, 26, 30]), distance = 220 + random() * 75;
                const x = p.x + p.nx * distance * side, z = p.z + p.nz * distance * side;
                if (caveClear(x, z, unit * 4)) mountain(x, z, unit, variant, random() * Math.PI * 2);
            }
        }
    }
    const caveGroup = nativeGroup(desertCave());
    const caveCenter = { x: 21 + caveGroup.center.z * 14, z: boundary.cave.originZ - caveGroup.center.x * 14 };
    const cave = assembly('cave', caveGroup, caveCenter.x, caveCenter.z, 14, Math.PI / 2, 0.62);
    if (!cave) throw new Error('The spawn cave must remain clear of the trail and city gateway.');
    const generated = 'assets/generated/countryside-desert/';
    objects.push({
        name: 'Desert cave inner timber frame', mesh: modularDesertAssets + 'Cave_Prop_Entrance_1.obj',
        material: modularDesertAssets + 'Materials_Modular_Desert.mtl',
        position: { x: 7, y: 0.62, z: boundary.cave.entranceZ }, scale: { x: 14, y: 14, z: 14 }, rotation: { x: 0, y: 0, z: 0 }
    }, {
        name: 'Desert cave approach', mesh: generated + 'trail-spur.obj', material: generated + 'desert.mtl',
        position: { x: 0, y: 0.62, z: (24 + boundary.cave.entranceZ) / 2 },
        scale: { x: 28, y: 1, z: boundary.cave.entranceZ - 24 }, rotation: { x: 0, y: 0, z: 0 }
    });
    objects.push(...boundary.objects);
    return { objects, footprints, assemblies, boundary, cave: boundary.cave,
        arrival: { position: { x: 0, y: 0.62, z: boundary.cave.arrivalZ }, yaw: 0 } };
}
