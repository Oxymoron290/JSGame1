import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { StreetLampLights } from '../public/street-lights.js';
import { batchStaticAssets } from '../public/static-batches.js';

const path = 'assets/FertileSoil/modular_village/Prop_Lamp_Street.obj';
const template = new OBJLoader().parse(readFileSync(new URL('../public/' + path, import.meta.url), 'utf8'));
const times = new WeakMap();

function advance(lighting, camera, nightFactor = 1, frames = 90) {
    let time = times.get(lighting) ?? 0;
    for (let frame = 0; frame < frames; frame++) {
        time += 1 / 60;
        lighting.update(camera, nightFactor, time);
    }
    times.set(lighting, time);
}

function fixture(maxLights = 1) {
    const scene = new Scene(), camera = new PerspectiveCamera();
    const lighting = new StreetLampLights(scene, maxLights);
    const lamps = [0, 100].map(x => {
        const lamp = template.clone(true);
        lamp.position.x = x;
        lamp.scale.setScalar(9);
        scene.add(lamp);
        lighting.register(lamp, path);
        return lamp;
    });
    return { scene, camera, lighting, lamps };
}

test('places warm light inside the transformed lantern and fits glowing panels within its frame', () => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    const lighting = new StreetLampLights(scene, 1);
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const lamp = template.clone(true);
        lamp.position.set(45, 8.7, -60);
        lamp.rotation.y = angle;
        lamp.scale.setScalar(9);
        const originalBounds = new Box3().setFromObject(lamp);
        scene.add(lamp);
        assert.equal(lighting.register(lamp, path), true);
        advance(lighting, camera);
        const glow = lamp.getObjectByName('Lantern glow');
        const lightPosition = lamp.worldToLocal(lighting.lights[0].getWorldPosition(new Vector3()));
        assert.ok(lightPosition.distanceTo(glow.position) < 1e-8, 'light must sit inside the lantern, not at the post origin');
        assert.ok(lightPosition.y > 0.475 && lightPosition.y < 0.652);
        assert.ok(Math.abs(lightPosition.x) < 0.01 && Math.abs(lightPosition.z) < 0.01);
        assert.ok(originalBounds.clone().expandByScalar(0.001).containsBox(new Box3().setFromObject(glow)));
        assert.ok(lighting.lights[0].color.r > lighting.lights[0].color.b, 'lantern light must be warm');
        assert.equal(glow.material.toneMapped, false);
        assert.equal(lighting.lights[0].castShadow, false);
        scene.remove(lamp);
    }
});

test('reuses a fixed pool for the nearest lamps and follows transforms without changing other materials', () => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    const lighting = new StreetLampLights(scene, 2);
    const lamps = Array.from({ length: 10 }, (_, index) => {
        const lamp = template.clone(true);
        lamp.position.x = index * 100;
        lamp.scale.setScalar(9);
        scene.add(lamp);
        lighting.register(lamp, path);
        return lamp;
    });
    const ids = lighting.lights.map(light => light.uuid);
    const material = lamps[0].children[0].material;
    assert.equal(material, template.children[0].material, 'lighting must not replace the pack materials');
    advance(lighting, camera);
    assert.ok(lighting.lights[0].position.x < 1 && lighting.lights[1].position.x > 100);
    camera.position.x = 900;
    advance(lighting, camera);
    assert.ok(lighting.lights[0].position.x > 900 && lighting.lights[1].position.x > 800);
    const oldIntensity = lighting.lights[0].intensity, oldRange = lighting.lights[0].distance;
    lamps[9].scale.setScalar(18);
    lamps[9].position.y = 25;
    advance(lighting, camera);
    assert.ok(lighting.lights[0].position.y > 35, 'emitter must follow edited scale and height');
    assert.equal(lighting.lights[0].intensity, oldIntensity * 4);
    assert.equal(lighting.lights[0].distance, oldRange * 2);
    assert.deepEqual(lighting.lights.map(light => light.uuid), ids);
    assert.equal(scene.children.filter(object => object.isPointLight).length, 2);
    const glows = lamps.map(lamp => lamp.getObjectByName('Lantern glow'));
    assert.notEqual(glows[0].material, glows[1].material, 'disposing an editor object must not dispose another lamp glow');
});

test('stages new lamps safely and removes and restores their lighting through scene edits', () => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    const lighting = new StreetLampLights(scene);
    const lamp = template.clone(true);
    lighting.register(lamp, path);
    assert.equal(lighting.sources.size, 0, 'staged scene loads must not illuminate the current scene');
    scene.add(lamp);
    advance(lighting, camera);
    assert.equal(lighting.sources.size, 1);
    assert.ok(lighting.lights[0].intensity > 0);
    assert.ok(lighting.lights.slice(1).every(light => light.intensity === 0 && light.visible));
    assert.equal(lighting.register(lamp, path), false);
    assert.equal(lamp.children.filter(object => object.name === 'Lantern glow').length, 1);
    scene.remove(lamp);
    advance(lighting, camera);
    assert.equal(lighting.sources.size, 0);
    assert.ok(lighting.lights.every(light => light.intensity === 0));
    scene.add(lamp);
    advance(lighting, camera);
    assert.equal(lighting.sources.size, 1, 'undo must restore lamp lighting');
    assert.ok(lighting.lights[0].intensity > 0);
    const post = new Group();
    assert.equal(lighting.register(post, 'assets/FertileSoil/modular_village/Stucco_Prop_Support_Pillar_1.obj'), false);
    assert.equal(post.children.length, 0, 'support posts must not emit light');
});

test('daylight extinguishes both illumination and batched-lamp glow, with a reversible dusk fade', () => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    const lighting = new StreetLampLights(scene);
    const lamps = [0, 20].map(x => {
        const lamp = template.clone(true);
        lamp.position.x = x;
        lamp.scale.setScalar(9);
        scene.add(lamp);
        lighting.register(lamp, path);
        return lamp;
    });
    assert.ok(batchStaticAssets(scene, lamps) > 0);
    const glows = lamps.map(lamp => lamp.getObjectByName('Lantern glow'));
    const ids = lighting.lights.map(light => light.uuid);
    advance(lighting, camera, 1);
    const nightIntensity = lighting.lights[0].intensity;
    const nightColor = glows[0].material.color.clone();
    advance(lighting, camera, 0);
    assert.ok(lighting.lights.every(light => light.intensity === 0 && light.visible));
    assert.ok(glows.every(glow => !glow.visible), 'daytime must show the unlit lantern, not a glowing panel');
    advance(lighting, camera, 0.5);
    assert.equal(lighting.lights[0].intensity, nightIntensity * 0.5);
    assert.ok(glows.every(glow => glow.visible));
    assert.equal(glows[0].material.color.r, nightColor.r * 0.5);
    advance(lighting, camera, 1);
    assert.equal(lighting.lights[0].intensity, nightIntensity);
    assert.ok(glows[0].material.color.equals(nightColor));
    assert.deepEqual(lighting.lights.map(light => light.uuid), ids, 'sunrise and sunset must not change shader light counts');
    advance(lighting, camera, 0);
    assert.ok(glows.every(glow => !glow.visible), 'the next dawn must turn all lamps off again');
});

test('pool handoffs fade out before moving a light, then gradually fade in without changing distant glow', () => {
    const { scene, camera, lighting, lamps } = fixture();
    advance(lighting, camera);
    const light = lighting.lights[0], id = light.uuid;
    const originalPosition = light.position.clone();
    const glow = lamps[1].getObjectByName('Lantern glow');
    const glowColor = glow.material.color.clone();
    assert.equal(light.intensity, 900);
    camera.position.x = 100;
    advance(lighting, camera, 1, 1);
    assert.ok(light.position.equals(originalPosition), 'outgoing illumination must stay at its original lamp');
    assert.ok(light.intensity > 0 && light.intensity < 900);
    let switched = false;
    for (let frame = 0; frame < 90; frame++) {
        const previousPosition = light.position.clone(), previousIntensity = light.intensity;
        advance(lighting, camera, 1, 1);
        if (!light.position.equals(previousPosition)) {
            assert.equal(light.intensity, 0, 'a pooled light must be completely dark when reassigned');
            assert.ok(previousIntensity < 5);
            assert.equal(switched, false);
            switched = true;
        } else if (switched) {
            assert.ok(light.intensity >= previousIntensity, 'incoming illumination must rise smoothly');
        } else {
            assert.ok(light.intensity <= previousIntensity, 'outgoing illumination must fall smoothly');
        }
        assert.ok(Math.abs(light.intensity - previousIntensity) < 60, 'walking must not cause a brightness jump');
        assert.equal(glow.visible, true);
        assert.ok(glow.material.color.equals(glowColor), 'distant glow must not depend on pool assignment');
    }
    assert.equal(switched, true);
    assert.ok(light.position.x > 100);
    assert.equal(light.intensity, 900);
    assert.equal(light.uuid, id);
    assert.equal(scene.children.filter(object => object.isPointLight).length, 1);
});

test('distance ranking keeps active light slots stable and avoids churn around a selection boundary', () => {
    const { camera, lighting } = fixture(2);
    advance(lighting, camera);
    const positions = lighting.lights.map(light => light.position.clone());
    camera.position.x = 100;
    advance(lighting, camera, 1, 1);
    lighting.lights.forEach((light, index) => {
        assert.ok(light.position.equals(positions[index]), 'selected lamps must not swap slots when their distance order changes');
        assert.equal(light.intensity, 900);
    });

    const single = fixture();
    advance(single.lighting, single.camera);
    const light = single.lighting.lights[0], position = light.position.clone();
    for (let frame = 0; frame < 60; frame++) {
        single.camera.position.x = 50 + (frame % 2 ? 0.1 : -0.1);
        advance(single.lighting, single.camera, 1, 1);
        assert.ok(light.position.equals(position));
        assert.equal(light.intensity, 900, 'tiny changes at the cutoff must not repeatedly restart fading');
    }
    single.camera.position.x = 100;
    advance(single.lighting, single.camera, 1, 10);
    const fadingIntensity = light.intensity;
    assert.ok(fadingIntensity > 0 && fadingIntensity < 900);
    single.camera.position.x = 0;
    advance(single.lighting, single.camera, 1, 1);
    assert.ok(light.position.equals(position));
    assert.ok(light.intensity > fadingIntensity && light.intensity < 900, 'returning must reverse the fade without snapping');
});

test('approach fade is elapsed-time based and daylight still extinguishes a transitioning light immediately', () => {
    const fast = fixture(), slow = fixture();
    for (const { lighting, camera } of [fast, slow]) {
        lighting.update(camera, 1, 0);
        assert.equal(lighting.lights[0].intensity, 0, 'newly assigned lamps must start dark');
    }
    for (let frame = 1; frame <= 24; frame++) fast.lighting.update(fast.camera, 1, frame / 60);
    for (let frame = 1; frame <= 12; frame++) slow.lighting.update(slow.camera, 1, frame / 30);
    const intensity = fast.lighting.lights[0].intensity;
    assert.ok(intensity > 0 && intensity < 900);
    assert.ok(Math.abs(intensity - slow.lighting.lights[0].intensity) < 1e-8);
    fast.lighting.update(fast.camera, 0, 0.4);
    assert.equal(fast.lighting.lights[0].intensity, 0);
    assert.ok(fast.lamps.every(lamp => !lamp.getObjectByName('Lantern glow').visible));
});
