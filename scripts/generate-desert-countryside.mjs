import { mkdirSync, writeFileSync } from 'node:fs';
import { desertLayout } from './desert-countryside.mjs';
import { prepareDesertAssets } from './desert-countryside-assets.mjs';
import { desertPatrolRoute } from './desert-patrol-route.mjs';

const layout = desertLayout();
prepareDesertAssets(layout.chunks);
writeFileSync(new URL('../public/entities/countryside_desert.json', import.meta.url),
    JSON.stringify(layout.scene, null, 2) + '\n');
mkdirSync(new URL('../public/routes/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/routes/countryside-desert.json', import.meta.url),
    JSON.stringify(desertPatrolRoute(layout.route), null, 2) + '\n');
console.log(`Desert countryside: 8,000-unit trail, ${layout.clearings.length} clearings, ` +
    `${layout.scene.objects.length} placements, ${new Set(layout.scene.objects.map(item => item.mesh)).size} shared models.`);
