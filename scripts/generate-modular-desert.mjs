import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const directory = new URL('../public/entities/FertileSoil/', import.meta.url);
const assets = 'assets/FertileSoil/modular_desert/';
const models = readdirSync(new URL('../public/' + assets, import.meta.url))
    .filter(name => /\.obj$/i.test(name)).sort();
const columns = Math.ceil(Math.sqrt(models.length));
const template = JSON.parse(readFileSync(new URL('modular_village.json', directory), 'utf8'));
const scene = {
    skybox: template.skybox,
    modelLabels: true,
    lighting: template.lighting,
    objects: models.map((file, index) => ({
        name: file.replace(/\.obj$/i, ''),
        position: { x: Math.floor(index / columns) * 30, y: 0, z: (index % columns) * 30 },
        scale: { x: 5, y: 5, z: 5 },
        rotation: { x: 0, y: 0, z: 0 },
        mesh: assets + file,
        material: assets + 'Materials_Modular_Desert.mtl'
    }))
};
writeFileSync(new URL('modular_desert.json', directory), JSON.stringify(scene, null, 2) + '\n');
console.log(`Modular desert: ${models.length} models on a 30-unit grid at scale 5.`);
