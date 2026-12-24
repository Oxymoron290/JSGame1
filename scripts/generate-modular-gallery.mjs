import { readFileSync, writeFileSync } from 'node:fs';
import { modularCollections, modularGallery } from './modular-gallery.mjs';

const directory = new URL('../public/entities/FertileSoil/', import.meta.url);
const collections = Object.fromEntries(modularCollections.map(({ name }) => [
    name, JSON.parse(readFileSync(new URL('modular_' + name + '.json', directory), 'utf8'))
]));
const scene = modularGallery(collections);
writeFileSync(new URL('modular_gallery.json', directory), JSON.stringify(scene, null, 2) + '\n');
console.log(`Modular gallery: ${scene.objects.length} placements from ${modularCollections.length} collections.`);
