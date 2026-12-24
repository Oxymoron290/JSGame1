import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { SceneAnimation, normalizeAnimation } from '../public/scene-animation.js';
import { EditorAssetCache } from '../public/editor-assets.js';
import { desertLayout } from '../scripts/desert-countryside.mjs';

const bytes = readFileSync(new URL('../public/assets/Characters/FlyingRavenAnimated.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
gltf.scene.animations = gltf.animations;
const sequence = ['Glide', 'raven_flyA', 'raven_flyA', 'Glide', 'Glide', 'raven_flyA'];
const settings = { sequence, bank: { clip: 'Glide', angle: 0.20944, duration: 0.9 } };
function actor() { return new SceneAnimation(clone(gltf.scene), settings); }

test('raven starts in Glide and plays every occurrence of the requested repeating sequence', () => {
    const animation = actor();
    assert.equal(animation.clip.name, 'Glide');
    assert.equal(animation.motion.rotation.z, 0);
    for (let cycle = 0; cycle < 3; cycle++) {
        for (let index = 0; index < sequence.length; index++) {
            assert.equal(animation.clip.name, sequence[index]);
            assert.equal(animation.index, index);
            assert.equal(animation.cycle, cycle);
            animation.update(animation.clip.duration);
        }
    }
    assert.equal(animation.clip.name, 'Glide');
    assert.equal(animation.cycle, 3);
    assert.ok(animation.object.children[0].morphTargetInfluences.some(value => value > 0),
        'the GLB morph animation must actually be applied');
    animation.dispose();
});

test('clip transitions carry fractional frame time and crossfade without skipping repeated clips', () => {
    const animation = actor(), glide = gltf.animations.find(clip => clip.name === 'Glide').duration;
    const fly = gltf.animations.find(clip => clip.name === 'raven_flyA').duration;
    animation.update(glide + fly + 0.1);
    assert.equal(animation.index, 2);
    assert.ok(Math.abs(animation.elapsed - 0.1) < 1e-10);
    const weights = animation.object.children[0].morphTargetInfluences.slice();
    animation.update(0.1);
    assert.notDeepEqual(animation.object.children[0].morphTargetInfluences, weights);
    animation.update(fly - 0.2 + 0.02);
    assert.equal(animation.index, 3);
    assert.ok(animation.action.getEffectiveWeight() < 1, 'Glide should fade in rather than snap');
    animation.update(0.15);
    assert.ok(Math.abs(animation.action.getEffectiveWeight() - 1) < 1e-8);
    animation.dispose();
});

test('brief, smooth banks occur only in selected glides; the raven otherwise stays level and stationary', () => {
    const animation = actor();
    animation.root.position.set(13, 10.65, -17);
    animation.root.rotation.y = 0.8;
    animation.root.scale.setScalar(0.07);
    const origin = animation.root.position.clone(), rotation = animation.root.quaternion.clone();
    let straight = 0, banked = 0, positive = false, negative = false, previous = 0;
    while (animation.cycle < 3) {
        animation.update(0.01);
        const roll = animation.motion.rotation.z;
        if (Math.abs(roll) < 1e-8) straight++; else {
            banked++;
            assert.equal(animation.clip.name, 'Glide');
            assert.ok(Math.abs(roll) <= settings.bank.angle);
            positive ||= roll > 0;
            negative ||= roll < 0;
        }
        assert.ok(Math.abs(roll - previous) < 0.02, 'banking must ease in and out');
        previous = roll;
        assert.deepEqual(animation.root.position, origin);
        assert.ok(animation.root.quaternion.equals(rotation));
        assert.deepEqual(animation.motion.position, new Vector3());
    }
    assert.ok(straight / (straight + banked) > 0.9, 'spend most of the sequence straight and level');
    assert.ok(positive && negative, 'alternate banking direction across cycles');
    animation.dispose();
});

test('cached raven clones keep their clips but animate independently, including after another clone is disposed', async () => {
    const cache = new EditorAssetCache(async () => ({ object: gltf.scene, material: '' }));
    const a = await cache.load('raven.glb', ''), b = await cache.load('raven.glb', '');
    const first = new SceneAnimation(a.object, settings), second = new SceneAnimation(b.object, settings);
    const weights = b.object.children[0].morphTargetInfluences.slice();
    first.update(first.clip.duration + 0.2);
    assert.notDeepEqual(a.object.children[0].morphTargetInfluences, weights);
    assert.deepEqual(b.object.children[0].morphTargetInfluences, weights);
    first.dispose();
    second.update(second.clip.duration + 0.2);
    assert.notDeepEqual(b.object.children[0].morphTargetInfluences, weights);
    second.dispose();
    cache.dispose();
});

test('invalid descriptors and missing clips fail explicitly instead of silently playing the wrong animation', () => {
    for (const value of [null, {}, { sequence: [] }, { sequence: [''] }, { sequence: [1] },
        { sequence, bank: { clip: 'Landing', angle: 0.2, duration: 1 } },
        { sequence, bank: { clip: 'Glide', angle: Infinity, duration: 1 } }]) {
        assert.throws(() => normalizeAnimation(value));
    }
    assert.throws(() => new SceneAnimation(clone(gltf.scene), { sequence: ['missing'] }), /Missing/);
    const animation = actor();
    for (const delta of [-1, NaN, Infinity]) assert.throws(() => animation.update(delta));
    animation.dispose();
});

test('the first desert clearing has the supplied raven hovering at eye height with the exact animation settings', () => {
    const layout = desertLayout(), clearing = layout.clearings[0];
    const raven = layout.scene.objects.find(item => item.animation);
    assert.equal(raven.mesh, 'assets/Characters/FlyingRavenAnimated.glb');
    assert.ok(Math.hypot(raven.position.x - clearing.x, raven.position.z - clearing.z) < 0.001);
    assert.equal(raven.position.y - layout.scene.objects.find(item => item.name === 'Desert clearing 01 ground').position.y, 10);
    assert.deepEqual(raven.animation, settings);
    const animation = actor();
    animation.root.position.copy(raven.position);
    animation.root.scale.copy(raven.scale);
    const size = new Box3().setFromObject(animation.root, true).getSize(new Vector3());
    assert.ok(size.x > 6 && size.x < 7, 'use a raven-sized wingspan relative to the 10-unit player');
    animation.dispose();
});
