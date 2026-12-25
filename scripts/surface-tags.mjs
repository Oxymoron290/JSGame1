const village = 'assets/FertileSoil/modular_village/';
const dirt = 'assets/generated/countryside-desert/';
const tags = new Map([
    [village + 'Cobblestone_Floor_1.obj', 'stone'],
    [village + 'Stone_Floor_1.obj', 'stone'],
    [village + 'Wood_Floor_Straight_1.obj', 'wood'],
    ['assets/generated/town-fortifications/drawbridge.obj', 'wood'],
    ['assets/generated/town-fortifications/water.obj', 'water'],
    ['assets/FertileSoil/modular_terrain/Shared_Terrain_Dirt_Flat.obj', 'dirt'],
    [dirt + 'sand.obj', 'dirt'],
    [dirt + 'clearing.obj', 'dirt'],
    [dirt + 'trail-spur.obj', 'dirt']
]);

export function tagWalkableSurfaces(objects) {
    for (const object of objects) {
        const surface = tags.get(object.mesh) ||
            (/^assets\/generated\/countryside-desert\/trail-\d+\.obj$/.test(object.mesh) ? 'dirt' : undefined);
        if (surface && object.footstepSurface === undefined) object.footstepSurface = surface;
    }
}
