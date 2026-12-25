import { mkdirSync, writeFileSync } from 'node:fs';
import { BASGIATH_SCENES } from '../public/basgiath-scenes.js';
import { prepareBasgiathScenes } from './basgiath-shared.mjs';
import { basgiathHorizontalScale, expandBasgiathFootprint } from './basgiath-footprint.mjs';

const builders = {};
const assets = new Map();
for (const key of Object.keys(BASGIATH_SCENES)) {
    const module = await import(`./basgiath-${key}.mjs`);
    builders[key] = () => expandBasgiathFootprint(module.buildScene(), assets, basgiathHorizontalScale(key));
    for (const [path, contents] of module.buildAssets?.() ?? []) assets.set(path, contents);
}
const outputs = prepareBasgiathScenes(builders);
for (const [path, contents] of assets) {
    const destination = new URL('../public/' + path, import.meta.url);
    mkdirSync(new URL('.', destination), { recursive: true });
    writeFileSync(destination, contents);
}
for (const { path, contents } of outputs) writeFileSync(new URL('../public/' + path, import.meta.url), contents);
console.log(`Generated ${outputs.length} Basgiath scenes.`);
