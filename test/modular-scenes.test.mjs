import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import '../public/skyboxes.js';
import '../public/scene-lighting.js';
import { modularCollections, modularGallery } from '../scripts/modular-gallery.mjs';

const directory = new URL('../public/entities/FertileSoil/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL('modular_' + name + '.json', directory), 'utf8'));
const collections = Object.fromEntries(modularCollections.map(({ name }) => [name, read(name)]));

test('desert gallery includes every new model once in the open quadrant using the existing grid and scale', () => {
    const assets = 'assets/FertileSoil/modular_desert/';
    const files = readdirSync(new URL('../public/' + assets, import.meta.url)).filter(name => /\.obj$/i.test(name)).sort();
    const source = collections.desert.objects;
    assert.deepEqual(source.map(object => object.mesh), files.map(file => assets + file));
    const materials = new Set([...readFileSync(new URL('../public/' + assets + 'Materials_Modular_Desert.mtl', import.meta.url), 'utf8')
        .matchAll(/^newmtl\s+(.+)$/gm)].map(match => match[1].trim()));
    const gallery = read('gallery').objects.filter(object => object.name.startsWith('desert: '));
    assert.equal(gallery.length, files.length);
    const columns = Math.ceil(Math.sqrt(files.length));
    for (const [index, object] of source.entries()) {
        assert.deepEqual(object.position, { x: Math.floor(index / columns) * 30, y: 0, z: (index % columns) * 30 });
        assert.deepEqual(object.scale, { x: 5, y: 5, z: 5 });
        assert.equal(object.material, assets + 'Materials_Modular_Desert.mtl');
        assert.equal(gallery[index].position.x, object.position.x + 550);
        assert.equal(gallery[index].position.z, object.position.z + 550);
        const mesh = readFileSync(new URL('../public/' + object.mesh, import.meta.url), 'utf8');
        for (const match of mesh.matchAll(/^usemtl\s+(.+)$/gm)) {
            assert.ok(materials.has(match[1].trim()), object.name + ': missing material ' + match[1]);
        }
    }
});

test('all modular collections and the gallery are complete, loadable scene documents', () => {
    for (const name of [...modularCollections.map(item => item.name), 'gallery']) {
        const document = read(name);
        assert.ok(!Array.isArray(document), name);
        const normalized = globalThis.SceneSkyboxes.normalize(document);
        assert.ok(normalized.objects.length > 0, name);
        globalThis.SceneLighting.normalize(document.lighting, normalized.skybox);
        for (const object of normalized.objects) {
            for (const path of [object.mesh, object.material]) {
                assert.ok(existsSync(new URL('../public/' + path, import.meta.url)), path);
            }
        }
    }
});

test('the generated gallery preserves every source model and applies each collection offset once', () => {
    const original = structuredClone(collections);
    const gallery = modularGallery(collections);
    assert.deepEqual(read('gallery'), gallery, 'regenerate the gallery after editing a collection');
    let index = 0;
    for (const { name, offset } of modularCollections) {
        for (const source of collections[name].objects) {
            const object = gallery.objects[index++];
            assert.deepEqual(object, {
                ...source,
                name: name + ': ' + source.name,
                position: {
                    x: source.position.x + offset.x,
                    y: source.position.y + offset.y,
                    z: source.position.z + offset.z
                }
            });

        }
    }
    assert.equal(gallery.objects.length, index);
    assert.equal(new Set(gallery.objects.map(object => object.name)).size, index);
    assert.deepEqual(collections, original, 'building the gallery must not alter source scenes');
    gallery.objects[0].scale.x = 999;
    assert.deepEqual(collections, original, 'gallery editing must not mutate source transforms');
});

test('gallery gates and arrivals follow collection offsets without colliding or changing destinations', () => {
    const sources = structuredClone(collections);
    for (const { name } of modularCollections) {
        sources[name].arrivals = { start: { position: { x: 5, y: 1, z: 10 }, yaw: 0.5 } };
        sources[name].gates = [{
            id: 'exit', center: { x: 20, y: 1, z: 10 }, normal: { x: 1, y: 0, z: 0 },
            halfWidth: 10, minY: 1, maxY: 21,
            destination: { scene: 'entities/town.json', arrival: 'fromDesert' }
        }];
    }
    const before = structuredClone(sources);
    const gallery = modularGallery(sources);
    globalThis.SceneSkyboxes.normalize(gallery);
    for (const [index, { name, offset }] of modularCollections.entries()) {
        assert.deepEqual(gallery.arrivals[name + ': start'], {
            position: { x: 5 + offset.x, y: 1 + offset.y, z: 10 + offset.z }, yaw: 0.5
        });
        assert.deepEqual(gallery.gates[index], {
            ...sources[name].gates[0],
            id: name + ': exit',
            center: { x: 20 + offset.x, y: 1 + offset.y, z: 10 + offset.z },
            minY: 1 + offset.y, maxY: 21 + offset.y
        });
    }
    assert.deepEqual(gallery.arrivals.start, sources.terrain.arrivals.start);
    assert.deepEqual(sources, before);
});
