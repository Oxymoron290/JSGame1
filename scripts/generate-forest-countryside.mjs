import { writeFileSync } from 'node:fs';
import { forestLayout } from './forest-countryside.mjs';
import { prepareForestAssets } from './forest-countryside-assets.mjs';

const layout = forestLayout();
prepareForestAssets(layout.chunks, layout.groundTiles, layout.ground, layout.terrain.mill.yardOutline);
writeFileSync(new URL('../public/entities/countryside_forest.json', import.meta.url),
    JSON.stringify(layout.scene, null, 2) + '\n');
console.log(`Forest countryside: 8,000-unit trail, ${layout.clearings.length} clearings, ` +
    `${layout.scene.objects.length} placements, ${new Set(layout.scene.objects.map(item => item.mesh)).size} shared models.`);
