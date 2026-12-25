import { BASGIATH_HORIZONTAL_SCALE } from './basgiath-footprint.mjs';
import { nativeBounds, vector } from './basgiath-shared.mjs';

export const archMesh = 'assets/FertileSoil/modular_temple/Wall_Straight_Doorway_Large.obj';

export function stoneArch(x, y, z, width, height, depth, yaw = 0) {
    const { min, max } = nativeBounds(archMesh);
    const scale = vector(width / (max.x - min.x), height / (max.y - min.y), depth / (max.z - min.z));
    const offsetX = (min.x + max.x) / 2 * scale.x;
    const offsetZ = (min.z + max.z) / 2 * scale.z;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    return {
        position: vector(x - offsetX * cos - offsetZ * sin, y - min.y * scale.y,
            z + offsetX * sin - offsetZ * cos),
        scale,
        footprintAnchor: { x, z }
    };
}

export const archHalfSpan = width => width / (2 * BASGIATH_HORIZONTAL_SCALE);
