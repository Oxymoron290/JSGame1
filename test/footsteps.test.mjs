import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { PlayerSounds, footstepSurface, normalizeFootstepSurface } from '../public/footsteps.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { tagWalkableSurfaces } from '../scripts/surface-tags.mjs';

test('validates explicit surfaces and falls back on untagged ground', () => {
    for (const surface of ['dirt', 'stone', 'water', 'wood', undefined]) assert.equal(normalizeFootstepSurface(surface), surface);
    assert.throws(() => normalizeFootstepSurface('sand'), /Invalid footstep surface/);
    assert.equal(footstepSurface({ raycast: () => null }, new Vector3()), 'dirt');
    assert.equal(footstepSurface({ raycast: () => ({ object: { userData: { footstepSurface: 'wood' } } }) }, new Vector3()), 'wood');
});

test('finds the surface on the actual closest collision object', () => {
    const world = new CollisionWorld();
    const floor = new Mesh(new BoxGeometry(10, 1, 10), new MeshBasicMaterial());
    floor.position.y = -0.5;
    floor.userData.footstepSurface = 'stone';
    world.add(floor);
    assert.equal(footstepSurface(world, new Vector3(0, 0, 0)), 'stone');
    delete floor.userData.footstepSurface;
    assert.equal(footstepSurface(world, new Vector3(0, 0, 0)), 'dirt');
});

test('generation labels known walkable assets without overwriting authored surfaces', () => {
    const objects = [
        { mesh: 'assets/FertileSoil/modular_village/Cobblestone_Floor_1.obj' },
        { mesh: 'assets/FertileSoil/modular_village/Wood_Floor_Straight_1.obj', footstepSurface: 'stone' },
        { mesh: 'assets/generated/countryside-desert/trail-003.obj' },
        { mesh: 'assets/other.obj' }
    ];
    tagWalkableSurfaces(objects);
    assert.deepEqual(objects.map(object => object.footstepSurface), ['stone', 'stone', 'dirt', undefined]);
});

test('plays steps based on actual grounded distance and landing only after airborne', () => {
    const heard = [];
    const sounds = new PlayerSounds((surface, action) => heard.push([surface, action]));
    const update = (grounded, distance, sprint = false) => sounds.update({ grounded, distance, sprint, surface: () => 'stone' });
    update(true, 0);
    update(true, 15);
    assert.deepEqual(heard, []);
    update(true, 1);
    assert.deepEqual(heard, [['stone', 'walk']]);
    sounds.jump('stone');
    update(false, 50);
    update(true, 0);
    update(true, 24, true);
    assert.deepEqual(heard, [['stone', 'walk'], ['stone', 'jump'], ['stone', 'land'], ['stone', 'run']]);
    sounds.reset();
    update(true, 0);
    assert.equal(heard.length, 4);
});

test('brief ground-contact gaps preserve stride without producing landing sounds', () => {
    const heard = [];
    const sounds = new PlayerSounds((surface, action) => heard.push(action));
    for (let frame = 0; frame < 120; frame++) {
        sounds.update({
            grounded: frame % 2 === 0, distance: 1, sprint: true,
            surface: () => 'dirt', delta: 1 / 60
        });
    }
    assert.deepEqual(heard, Array(4).fill('run'));
});

test('real falls and jumps still produce a single landing while spawn does not', () => {
    const heard = [];
    const sounds = new PlayerSounds((surface, action) => heard.push(action));
    const update = (grounded, delta = 1 / 60) => sounds.update({
        grounded, distance: 1, sprint: false, surface: () => 'dirt', delta
    });
    update(false, 0.5);
    update(true);
    assert.deepEqual(heard, []);
    update(false, 0.2);
    update(true);
    update(true);
    sounds.jump('dirt');
    update(false);
    update(true);
    assert.deepEqual(heard, ['land', 'jump', 'land']);
});

test('running uphill produces regular steps instead of repeated landings', () => {
    const world = new CollisionWorld();
    const incline = new Mesh(new BoxGeometry(200, 1, 60), new MeshBasicMaterial());
    incline.rotation.z = 0.08;
    incline.position.y = 35;
    world.add(incline);
    const collider = new PlayerCollider(world, 10);
    collider.setPosition(new Vector3(-50, 10 + 35 + Math.tan(0.08) * -50 + 2, 0));
    for (let i = 0; i < 60; i++) collider.move(new Vector3(), -0.3);
    const heard = [];
    const sounds = new PlayerSounds((surface, action) => heard.push(action));
    let verticalVelocity = 0, horizontalVelocity = 0;
    const delta = 1 / 60;
    for (let frame = 0; frame < 80; frame++) {
        const before = collider.getPosition(new Vector3());
        horizontalVelocity -= horizontalVelocity * 10 * delta;
        verticalVelocity -= 980 * delta;
        horizontalVelocity += 800 * delta;
        const contact = collider.move(new Vector3(horizontalVelocity * delta, 0, 0), verticalVelocity * delta, verticalVelocity <= 0);
        const after = collider.getPosition(new Vector3());
        sounds.update({
            grounded: contact.grounded, delta, sprint: true, surface: () => 'dirt',
            distance: Math.hypot(after.x - before.x, after.z - before.z)
        });
        if ((contact.grounded && verticalVelocity < 0) || (contact.hitCeiling && verticalVelocity > 0)) verticalVelocity = 0;
    }
    assert.ok(heard.filter(action => action === 'run').length >= 3, JSON.stringify(heard));
    assert.equal(heard.filter(action => action === 'land').length, 0, JSON.stringify(heard));
});
