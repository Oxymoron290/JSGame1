import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Fog, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { BASGIATH_ENTRY, BASGIATH_SCENES, FOREST_PATH, sceneTravelTitle } from '../public/basgiath-scenes.js';
import { DoorInteractions } from '../public/doors.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { applySceneVisibility, normalizeSceneFog } from '../public/scene-visibility.js';
import '../public/skyboxes.js';
import '../public/scene-lighting.js';
import { SceneTransitions, placePlayer, resolveArrival } from '../public/scene-transitions.js';
import { expandBasgiathFootprint } from '../scripts/basgiath-footprint.mjs';
import { nativeBounds, placeOnGround, prepareBasgiathScenes, sceneTemplate, validateBasgiathScene, vector } from '../scripts/basgiath-shared.mjs';

function fixture(key) {
    const scene = sceneTemplate(), spec = BASGIATH_SCENES[key];
    for (const id of spec.arrivals) scene.arrivals[id] = { position: vector(0, 0, 0), yaw: 0 };
    for (const [id, [target, arrival]] of Object.entries(spec.gates)) {
        scene.gates.push({ id, center: vector(0, 0, 0), normal: vector(1, 0, 0),
            halfWidth: 5, minY: -1, maxY: 2,
            destination: { scene: target === 'forest' ? FOREST_PATH : BASGIATH_SCENES[target].path, arrival } });
    }
    return scene;
}

test('registry and required gates resolve to named arrivals, including the unchanged forest', () => {
    const forest = JSON.parse(readFileSync(new URL('../public/' + FOREST_PATH, import.meta.url), 'utf8'));
    const scenes = Object.fromEntries(Object.keys(BASGIATH_SCENES).map(key => [key, fixture(key)]));
    for (const [key, scene] of Object.entries(scenes)) {
        assert.equal(validateBasgiathScene(key, scene), scene);
        for (const gate of scene.gates) {
            const target = Object.keys(BASGIATH_SCENES).find(name => BASGIATH_SCENES[name].path === gate.destination.scene);
            assert.ok(resolveArrival(target ? scenes[target] : forest, gate.destination.arrival));
            const transitions = new SceneTransitions([gate], new Vector3(-3, 0, 0), 10 / 6);
            assert.deepEqual(transitions.update(new Vector3(3, 0, 0)), gate.destination);
        }
    }
    assert.ok(forest.arrivals.futureCave);
    assert.deepEqual(BASGIATH_ENTRY, { scene: BASGIATH_SCENES.exterior.path, arrival: 'start' });
});

test('travel validation rejects missing, misdirected and malformed builder metadata', () => {
    const scene = fixture('interior');
    delete scene.arrivals.fromScribe;
    assert.throws(() => validateBasgiathScene('interior', scene), /fromScribe/);
    const wrong = fixture('interior');
    wrong.gates[0].destination.arrival = 'start';
    assert.throws(() => validateBasgiathScene('interior', wrong), /to-exterior/);
    const malformed = fixture('interior');
    malformed.gates[0].normal.x = 2;
    assert.throws(() => validateBasgiathScene('interior', malformed), /Invalid gate/);
    assert.throws(() => validateBasgiathScene('bogus', {}), /Invalid Basgiath scene/);
});

test('aggregation validates all builders and produces deterministic named scene outputs', () => {
    const builders = Object.fromEntries(Object.keys(BASGIATH_SCENES).map(key => [key, () => fixture(key)]));
    const first = prepareBasgiathScenes(builders);
    assert.deepEqual(first, prepareBasgiathScenes(builders));
    assert.deepEqual(first.map(item => item.path), Object.values(BASGIATH_SCENES).map(spec => spec.path));
    assert.deepEqual(JSON.parse(first[0].contents), fixture('exterior'));
    delete builders.gauntlet;
    assert.throws(() => prepareBasgiathScenes(builders), /basgiath-gauntlet/);
    builders.gauntlet = () => ({ objects: [] });
    assert.throws(() => prepareBasgiathScenes(builders), /arrival/);
});

test('published Basgiath scenes preserve college proportions and expand the other scenes with working gates', async () => {
    const readAsset = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
    const scenes = new Map(), assets = new Map(), templates = new Map();
    for (const [key, spec] of Object.entries(BASGIATH_SCENES)) {
        const { buildScene } = await import(`../scripts/basgiath-${key}.mjs`);
        const source = buildScene();
        const scene = JSON.parse(readAsset(spec.path));
        const factor = ['interior', 'exterior'].includes(key) ? 1 : 4;
        assert.deepEqual(scene, expandBasgiathFootprint(source, assets, factor));
        assert.deepEqual(scene.fog, { near: 500 * factor, far: 1100 * factor });
        const world = new CollisionWorld();
        const doors = new DoorInteractions(world, {});
        let interactiveDoors = 0;
        const axes = ['x', 'y', 'z'];
        function model(item) {
            if (!templates.has(item.mesh)) templates.set(item.mesh, new OBJLoader().parse(readAsset(item.mesh)));
            const object = templates.get(item.mesh).clone(true);
            object.position.copy(item.position);
            object.rotation.set(...axes.map(axis => item.rotation[axis]));
            object.scale.copy(item.scale);
            object.updateMatrixWorld(true);
            return object;
        }
        for (const [index, item] of scene.objects.entries()) {
            const sourceItem = source.objects[index];
            if (item.animation !== undefined) {
                assert.deepEqual(item.scale, sourceItem.scale, 'animated creatures keep their proportions');
                assert.deepEqual(item.position, vector(sourceItem.position.x * factor, sourceItem.position.y, sourceItem.position.z * factor));
            }
            if (!/\.obj$/i.test(item.mesh)) continue;
            const original = model(sourceItem), expanded = model(item);
            const anchor = sourceItem.footprintAnchor;
            assert.equal(Object.hasOwn(item, 'footprintAnchor'), false, 'authoring anchors are not published');
            original.children.forEach((mesh, childIndex) => {
                const before = mesh.geometry.attributes.position;
                const result = expanded.children[childIndex];
                const after = result.geometry.attributes.position;
                for (let vertex = 0; vertex < before.count; vertex++) {
                    const expected = mesh.localToWorld(new Vector3().fromBufferAttribute(before, vertex));
                    if (anchor) expected.add(new Vector3(anchor.x * (factor - 1), 0, anchor.z * (factor - 1)));
                    else expected.multiply(new Vector3(factor, 1, factor));
                    const actual = result.localToWorld(new Vector3().fromBufferAttribute(after, vertex));
                    assert.ok(expected.distanceTo(actual) < 0.001, `${key}: ${item.name}`);
                }
            });
            const door = item.door !== undefined ? doors.add(expanded, item.door) : null;
            if (door?.settings.interactable) {
                interactiveDoors++;
                assert.notEqual(item.collision, false, `${key}: doors must participate in collision and targeting`);
                assert.ok(factor === 1 || anchor, `${key}: a door must move with its frame without stretching`);
            }
            if (item.collision !== false) world.add(expanded, door?.settings.interactable ? door.pivot : null);
        }
        assert.ok(interactiveDoors > 0, `${key}: at least one door must be available to players`);
        for (const [id, arrival] of Object.entries(scene.arrivals)) {
            const baseline = source.arrivals[id].position;
            assert.deepEqual(arrival.position, vector(baseline.x * factor, baseline.y, baseline.z * factor));
            placePlayer(arrival, new PlayerCollider(world, 10), new PerspectiveCamera());
        }
        for (const gate of scene.gates) {
            const old = source.gates.find(item => item.id === gate.id);
            assert.equal(gate.halfWidth, old.halfWidth * factor);
            const center = new Vector3().copy(gate.center);
            center.y = (gate.minY + gate.maxY) / 2;
            const normal = new Vector3().copy(gate.normal);
            const transitions = new SceneTransitions([gate], center.clone().addScaledVector(normal, -3), 10 / 6);
            assert.deepEqual(transitions.update(center.clone().addScaledVector(normal, 3)), gate.destination);
        }
        scenes.set(spec.path, scene);
    }
    for (const [path, contents] of assets) assert.equal(readAsset(path), contents);
    scenes.set(FOREST_PATH, JSON.parse(readAsset(FOREST_PATH)));
    for (const [path, scene] of scenes) {
        if (path === FOREST_PATH) continue;
        for (const { destination } of scene.gates) assert.ok(resolveArrival(scenes.get(destination.scene), destination.arrival));
    }
});

test('scene fog preserves long Basgiath views and restores legacy camera distances', () => {
    const scene = new Scene(), camera = new PerspectiveCamera(75, 1, 0.1, 320);
    scene.fog = new Fog(0, 144, 300);
    const settings = sceneTemplate().fog;
    assert.deepEqual(globalThis.SceneSkyboxes.normalize({ objects: [], fog: settings }).fog, settings);
    applySceneVisibility(scene, camera, settings, 320);
    assert.deepEqual([scene.fog.near, scene.fog.far, camera.far], [500, 1100, 1120]);
    assert.ok(scene.fog.near > 300, 'gorge water should not be obscured directly below');
    applySceneVisibility(scene, camera, undefined, 320);
    assert.deepEqual([scene.fog.near, scene.fog.far, camera.far], [144, 300, 320]);
    for (const fog of [null, {}, { near: -1, far: 10 }, { near: 10, far: 10 },
        { near: 1, far: Infinity }, { near: 0, far: 100001 }]) {
        assert.throws(() => normalizeSceneFog(fog), /fog/);
        assert.throws(() => globalThis.SceneSkyboxes.normalize({ objects: [], fog }), /fog/);
    }
});

test('fixed indoor lights keep authored colors and intensities across the sky cycle', () => {
    const lighting = globalThis.SceneLighting;
    const source = { mode: 'fixed', skyColor: '#f3dfc1', groundColor: '#53443c',
        ambientIntensity: 12, sunColor: '#ffe3bf', sunIntensity: 0.2, localIntensity: 4 };
    const settings = lighting.normalize(source, null), lights = lighting.create(new Scene());
    assert.deepEqual(settings, source);
    for (const elevation of [-70, 70]) {
        lighting.applyFrame(lights, settings, elevation, 45);
        assert.equal(lights.ambient.intensity, 12);
        assert.equal(lights.sun.intensity, 0.2);
        assert.equal(lights.local.intensity, 4);
        assert.equal(lights.ambient.color.getHexString(), 'f3dfc1');
        assert.equal(lights.ambient.groundColor.getHexString(), '53443c');
        assert.equal(lights.sun.color.getHexString(), 'ffe3bf');
    }
    const legacy = { ...settings };
    delete legacy.mode;
    lighting.applyFrame(lights, legacy, -70, 45);
    assert.notEqual(lights.ambient.intensity, 12, 'legacy lighting still follows night cycle');
    assert.throws(() => lighting.normalize({ ...source, mode: 'unlit' }, null), /mode/);
});

test('native OBJ bounds use true origin and grounding accounts for offset and scale', () => {
    const grass = 'assets/FertileSoil/modular_terrain/Hilly_Terrain_Grass_Floor.obj';
    const floor = 'assets/FertileSoil/modular_village/Stone_Floor_1.obj';
    const rail = 'assets/FertileSoil/dungeon_collection/Rail.obj';
    const grassBounds = nativeBounds(grass);
    assert.ok(Math.abs(grassBounds.min.y - 0.2) < 1e-6);
    assert.ok(Math.abs(placeOnGround(grass, 10, vector(2, 5, 2)) - 9) < 1e-6);
    assert.ok(Math.abs(placeOnGround(floor, 0, vector(1, 10, 1)) - 2) < 1e-6);
    assert.ok(nativeBounds(rail).min.x > 0);
    grassBounds.min.y = 999;
    assert.ok(nativeBounds(grass).min.y < 1);
    assert.throws(() => nativeBounds('assets/../entities/scene.obj'), /native/);
    assert.throws(() => placeOnGround(grass, 0, vector(1, -1, 1)), /positive/);
});

test('deep authored ground replaces the fallback floor only directly above it', () => {
    const world = new CollisionWorld();
    const floor = new Mesh(new BoxGeometry(20, 1, 20));
    floor.position.y = -300.5;
    world.add(floor);
    const player = new PlayerCollider(world, 10);
    player.setPosition(new Vector3(0, 11, 0));
    player.move(new Vector3(), -2);
    assert.ok(player.getPosition(new Vector3()).y < 10, 'deep floor must not create an invisible zero floor');
    player.move(new Vector3(), -310);
    assert.ok(Math.abs(player.getPosition(new Vector3()).y - (-290)) < 0.02);
    assert.equal(player.grounded, true);
    const empty = new PlayerCollider(world, 10);
    empty.setPosition(new Vector3(100, 11, 0));
    empty.move(new Vector3(), -2);
    assert.equal(empty.getPosition(new Vector3()).y, 10);
    assert.equal(empty.grounded, true);
});

test('templates are independent and loading entry retains accessible fallback', () => {
    const a = sceneTemplate(), b = sceneTemplate();
    a.skybox.timeOfDay.duration = 999;
    a.objects.push({});
    assert.equal(b.skybox.timeOfDay.duration, 240);
    assert.equal(b.objects.length, 0);
    assert.equal(sceneTravelTitle(BASGIATH_ENTRY.scene), 'Basgiath exterior');
    assert.equal(sceneTravelTitle('entities/countryside_desert.json'), 'the desert');
    const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    const game = readFileSync(new URL('../public/game.js', import.meta.url), 'utf8');
    assert.match(html, /<button id="explore-basgiath" type="button">Explore Basgiath<\/button>/);
    assert.match(html, /<button id="return-to-forest" type="button" hidden>/);
    assert.match(game, /loadObjFromJSON\(BASGIATH_ENTRY\.scene, BASGIATH_ENTRY\.arrival/);
    assert.match(game, /loadObjFromJSON\(FOREST_PATH, 'start', pendingLoad\.hour\)/);
    assert.match(game, /if \(loadingLevel\) return;\s*loadingLevel = true;\s*ready = false;/);
    assert.match(game, /if \(controls\.isLocked\) controls\.unlock\(\);\s*retry\.focus\(\);/);
    assert.match(game, /staticVisibility = animatedBarrel = transitions = null;\s*activePath = null;/);
    assert.match(game, /entity\.animation === undefined/);
});
