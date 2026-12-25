import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { CollisionWorld } from '../public/player-collision.js';
import { DoorInteractions } from '../public/doors.js';
import { expandBasgiathFootprint } from '../scripts/basgiath-footprint.mjs';
import { buildScene, pathsObjText, terrainObjText } from '../scripts/basgiath-threshing.mjs';

const readAsset = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');

test('expanded ridge shelter retains its proportions and has a usable door', () => {
    const authored = buildScene();
    const expanded = expandBasgiathFootprint(authored);
    const parts = expanded.objects.filter(item => item.name.includes('Ridge observation shelter'));
    assert.equal(parts.length, 6);
    const original = authored.objects.filter(item => item.name.includes('Ridge observation shelter'));
    for (const [index, item] of parts.entries()) {
        assert.deepEqual(item.scale, original[index].scale);
        assert.equal(item.position.x, original[index].position.x * 4);
        assert.equal(item.position.z, original[index].position.z * 4);
    }

    const world = new CollisionWorld();
    const sounds = [];
    const doors = new DoorInteractions(world, {}, 12, (...args) => sounds.push(args));
    let doorObject;
    for (const item of parts) {
        const object = new OBJLoader().parse(readAsset(item.mesh));
        object.position.set(item.position.x, item.position.y, item.position.z);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.scale.set(item.scale.x, item.scale.y, item.scale.z);
        const door = item.door && doors.add(object, item.door);
        world.add(object, door ? door.pivot : null);
        if (door) doorObject = object;
    }
    const camera = new PerspectiveCamera();
    camera.position.set(doorObject.position.x + 12, doorObject.position.y + 7, doorObject.position.z);
    camera.lookAt(doorObject.position.x, camera.position.y, camera.position.z);
    camera.updateMatrixWorld(true);
    assert.equal(doors.findTarget(camera)?.object, doorObject);
    assert.ok(doors.openDoor(doorObject));
    doors.update(1, camera, true);
    const ray = new Ray(camera.position.clone(), new Vector3(-1, 0, 0));
    assert.notEqual(world.raycast(ray, 12)?.object, doorObject, 'open leaf clears the doorway');
    assert.ok(doors.closeDoor(doorObject));
    doors.update(1, camera, true);
    assert.equal(doors.findTarget(camera)?.object, doorObject);
    assert.deepEqual(sounds.map(([profile, action]) => [profile, action]), [['door', 'open'], ['door', 'close']]);
});

test('trails have repeating texture coordinates and the meadow retains vertex colors', () => {
    const text = pathsObjText();
    assert.match(text, /^mtllib \.\.\/\.\.\/basgiath-threshing\/trail\.mtl$/m);
    assert.match(readAsset('assets/basgiath-threshing/trail.mtl'), /^map_Kd trail\.svg$/m);
    assert.match(readAsset('assets/basgiath-threshing/trail.svg'), /<svg/);
    const paths = new OBJLoader().parse(text);
    paths.traverse(object => {
        if (object.isMesh) assert.ok(object.geometry.attributes.uv);
    });
    const terrain = new OBJLoader().parse(terrainObjText());
    terrain.traverse(object => {
        if (!object.isMesh) return;
        assert.equal(object.material.vertexColors, true);
    });
});
