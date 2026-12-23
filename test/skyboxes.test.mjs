import test from 'node:test';
import assert from 'node:assert/strict';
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
