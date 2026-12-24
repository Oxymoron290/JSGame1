import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../public/skyboxes.js';
import '../public/scene-lighting.js';
import * as THREE from 'three';

const skies = globalThis.SceneSkyboxes;

test('normalizes legacy scene shapes without changing their objects', () => {
    const objects = [{ name: 'model' }];
    assert.deepEqual(skies.normalize(objects), { skybox: null, objects });
    assert.deepEqual(skies.normalize({ skybox: 'night', objects }), { skybox: 'night', objects });
    assert.deepEqual(skies.normalize({ objects }), { skybox: null, objects });
});

test('scene documents preserve and validate their embedded gates and arrivals across JSON round trips', () => {
    const source = {
        skybox: null, objects: [],
        arrivals: { start: { position: { x: 0, y: 0, z: 0 }, yaw: 0 } },
        gates: [{
            id: 'village', center: { x: 10, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 },
            halfWidth: 10, minY: 0, maxY: 20,
            destination: { scene: 'entities/FertileSoil/modular_village.json', arrival: 'start' }
        }]
    };
    assert.deepEqual(skies.normalize(JSON.parse(JSON.stringify(source))), source);
    source.gates[0].normal.x = 0;
    assert.throws(() => skies.normalize(source), /Invalid gate/);
});

test('procedural sky settings round-trip and missing parameters use defaults', () => {
    for (const type of ['sky', 'skymesh', 'skynode']) {
        const skybox = skies.defaults(type);
        skybox.parameters.elevation = -12.5;
        skybox.parameters.cloudCoverage = 0.9;
        skybox.parameters.showSunDisc = false;
        const scene = { skybox, objects: [] };
        assert.deepEqual(skies.normalize(JSON.parse(JSON.stringify(scene))), scene);
        assert.equal(skies.normalizeSky({ type, parameters: {} }).parameters.elevation, 60);
    }
});

test('older procedural scenes retain their saved settings without starting a cycle', () => {
    const old = { type: 'sky', parameters: { elevation: 22, exposure: 0.1 } };
    const result = skies.normalizeSky(old);
    assert.equal(result.parameters.elevation, 22);
    assert.equal(result.parameters.exposure, 0.1);
    assert.equal(result.timeOfDay.mode, 'manual');
    assert.equal(result.timeOfDay.stars, false);
    assert.equal(globalThis.SceneLighting.normalize(undefined, result).ambientIntensity, 0.75);
});

test('cycle wraps at the configured duration and passes through day and night', () => {
    const settings = { startHour: 0, duration: 120 };
    assert.ok(skies.cycleAt(settings, 0).elevation < -69);
    assert.ok(Math.abs(skies.cycleAt(settings, 30).elevation) < 1e-10);
    assert.ok(skies.cycleAt(settings, 60).elevation > 69);
    assert.deepEqual(skies.cycleAt(settings, 120), skies.cycleAt(settings, 0));
    assert.equal(skies.daylight(-20), 0);
    assert.equal(skies.daylight(20), 1);
});

test('town atmosphere repeats two-minute days and nights with stars enabled', () => {
    const town = JSON.parse(readFileSync(new URL('../public/entities/town.json', import.meta.url), 'utf8'));
    const sky = skies.normalize(town).skybox;
    assert.ok(skies.procedural(sky));
    assert.equal(sky.timeOfDay.mode, 'cycle');
    assert.ok(sky.timeOfDay.stars);
    assert.ok(sky.parameters.cloudCoverage > 0 && sky.parameters.cloudDensity > 0);
    let day = 0, night = 0;
    for (let second = 0; second < sky.timeOfDay.duration; second++) {
        const frame = skies.cycleAt(sky.timeOfDay, second + 0.5);
        if (frame.elevation > 0) day++;
        else night++;
    }
    assert.equal(day, 120);
    assert.equal(night, 120);
    assert.deepEqual(skies.cycleAt(sky.timeOfDay, 240), skies.cycleAt(sky.timeOfDay, 0));
});

test('town starts with a full two-minute day before its first two-minute night', () => {
    const town = JSON.parse(readFileSync(new URL('../public/entities/town.json', import.meta.url), 'utf8'));
    const sky = skies.normalize(town).skybox;
    for (let second = 0; second < 240; second++) {
        const frame = skies.cycleAt(sky.timeOfDay, second + 0.5);
        assert.equal(frame.elevation > 0, second < 120, 'unexpected solar phase at second ' + second);
    }
});

test('twilight gives equal time and weight to daylight and nighttime', () => {
    const settings = { startHour: 0, duration: 240 };
    let bright = 0, dark = 0, fullDay = 0, fullNight = 0, daylightWeight = 0;
    for (let step = 0; step < 2400; step++) {
        const frame = skies.cycleAt(settings, (step + 0.5) / 10);
        const blend = skies.daylight(frame.elevation);
        if (blend > 0.5) bright++;
        else dark++;
        if (blend === 1) fullDay++;
        if (blend === 0) fullNight++;
        daylightWeight += blend / 10;
    }
    assert.equal(bright, dark);
    assert.equal(fullDay, fullNight);
    assert.ok(Math.abs(daylightWeight - 120) < 1e-8);
    assert.equal(skies.daylight(0), 0.5);
});

test('cycle stays at its saved start until a playback start time is supplied', () => {
    const sky = skies.defaults('sky');
    sky.timeOfDay = { ...sky.timeOfDay, mode: 'cycle', startHour: 6, duration: 240 };
    const resource = new THREE.Object3D();
    resource.material = { uniforms: { time: { value: 0 }, sunPosition: { value: new THREE.Vector3() } } };
    const camera = new THREE.PerspectiveCamera();
    assert.equal(skies.tick(resource, sky, camera, 100).hour, 6);
    assert.equal(skies.tick(resource, sky, camera, 600).hour, 6);
    assert.equal(skies.tick(resource, sky, camera, 660, 600).hour, 12);
    assert.equal(skies.tick(resource, sky, camera, 720, 600).hour, 18);
    assert.equal(skies.tick(resource, sky, camera, 840, 600).hour, 6);
});

test('night lighting follows the current sun through twilight and fixed sky changes', () => {
    const sky = skies.defaults('sky');
    sky.timeOfDay.mode = 'cycle';
    assert.equal(skies.nightFactor(sky), 0, 'a cycle starting at noon must initially leave lamps off');
    assert.equal(skies.nightFactor(sky, { elevation: -20 }), 1, 'live cycle elevation overrides saved daytime parameters');
    const dusk = [8, 4, 0, -4, -8].map(elevation => skies.nightFactor(sky, { elevation }));
    assert.equal(dusk[0], 0);
    assert.equal(dusk.at(-1), 1);
    assert.ok(dusk.every((value, index) => !index || value > dusk[index - 1]));
    sky.timeOfDay.mode = 'manual';
    sky.parameters.elevation = -45;
    assert.equal(skies.nightFactor(sky), 1);
    assert.equal(skies.nightFactor('night'), 1);
    assert.equal(skies.nightFactor('space'), 1);
    assert.equal(skies.nightFactor('day'), 0);
    assert.equal(skies.nightFactor(null), 0);
});

test('cycle settings reject invalid durations, starting times and star options', () => {
    const sky = skies.defaults('skynode');
    for (const [key, value] of [['duration', 0], ['duration', Infinity], ['startHour', 24], ['stars', 'yes'], ['mode', 'unknown']]) {
        assert.throws(() => skies.normalizeSky({ ...sky, timeOfDay: { ...sky.timeOfDay, [key]: value } }));
    }
});

test('cycle blends lighting without modifying the saved daytime settings', () => {
    const lighting = globalThis.SceneLighting;
    const sky = skies.defaults('sky');
    const day = lighting.preset(sky);
    const before = structuredClone(day);
    const lights = lighting.create(new THREE.Scene());
    lighting.applyCycle(lights, day, 60, 45);
    assert.equal(lights.ambient.intensity, day.ambientIntensity);
    lighting.applyCycle(lights, day, -60, 45);
    assert.ok(lights.ambient.intensity < day.ambientIntensity);
    assert.ok(lights.sun.position.y > 0);
    assert.deepEqual(day, before);
});

test('invalid sky types and atmospheric values are rejected', () => {
    assert.throws(() => skies.normalize({ skybox: 'unknown', objects: [] }));
    assert.throws(() => skies.normalizeSky({ type: 'skymesh', parameters: { cloudCoverage: 2 } }));
    assert.throws(() => skies.normalizeSky({ type: 'sky', parameters: { elevation: NaN } }));
    assert.throws(() => skies.normalizeSky({ type: 'skynode', parameters: { mieColor: 'red' } }));
    assert.throws(() => skies.normalizeSky({ type: 'sky', parameters: { showSunDisc: 1 } }));
});
