import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, PerspectiveCamera, Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { SceneTransitions, placePlayer } from '../public/scene-transitions.js';
import { buildScene, pathsObjText, terrainObjText, threshingClearings, threshingPaths } from '../scripts/basgiath-threshing.mjs';

const scene = buildScene();
const assetText = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
const templates = new Map();
const sceneBounds = new Box3();

function collisionWorld(layout) {
    const world = new CollisionWorld();
    for (const item of layout.objects) {
        if (item.animation || item.collision === false) continue;
        if (!templates.has(item.mesh)) {
            templates.set(item.mesh, new OBJLoader().parse(assetText(item.mesh)));
        }
        const object = templates.get(item.mesh).clone(true);
        object.position.set(item.position.x, item.position.y, item.position.z);
        object.scale.set(item.scale.x, item.scale.y, item.scale.z);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        sceneBounds.union(new Box3().setFromObject(object));
        world.add(object);
    }
    return world;
}

const expanded = JSON.parse(assetText('entities/basgiath_threshing.json'));
const world = collisionWorld(expanded);

function position(collider) {
    return collider.getPosition(new Vector3());
}

function feet(collider) {
    return position(collider).add(new Vector3(0, -10, 0));
}

function moveTo(collider, target, transitions) {
    const p = position(collider);
    for (let frame = 0; frame < 2400; frame++) {
        const step = new Vector3(target.x - p.x, 0, target.z - p.z);
        if (step.length() < 0.12) return;
        collider.move(step.clampLength(0, 0.4), -0.15);
        p.copy(position(collider));
        if (transitions) transitions.update(feet(collider));
    }
    assert.fail('Blocked at ' + JSON.stringify(p) + ' walking to ' + JSON.stringify(target));
}

function enter() {
    const collider = new PlayerCollider(world, 10);
    const camera = new PerspectiveCamera();
    const spawn = placePlayer(expanded.arrivals.fromExterior, collider, camera);
    assert.equal(world.intersect(collider.capsule), null);
    return { collider, spawn, camera };
}

function walkPath(collider, id, fromIndex = 0, transitions, toIndex = Infinity) {
    const path = threshingPaths.find(item => item.id === id);
    assert.ok(path, id);
    for (const [x, z] of path.points.slice(fromIndex, toIndex + 1)) {
        moveTo(collider, { x: x * 4, z: z * 4 }, transitions);
    }
}

test('builder is deterministic and emits continuous, surfaced bowl terrain with the required travel contract', () => {
    assert.deepEqual(buildScene(), scene);
    assert.equal(assetText('assets/generated/basgiath-threshing/valley-floor.obj'), terrainObjText());
    assert.equal(assetText('assets/generated/basgiath-threshing/ridge-paths.obj'), pathsObjText());
    for (const key of ['skybox', 'lighting', 'arrivals', 'gates', 'objects']) {
        assert.ok(Object.hasOwn(scene, key), `missing ${key}`);
    }
    assert.deepEqual(Object.keys(scene.arrivals).sort(), ['fromExterior', 'start']);
    assert.equal(scene.gates.length, 1);
    assert.deepEqual(scene.gates[0].destination,
        { scene: 'entities/basgiath_exterior.json', arrival: 'fromThreshing' });
    assert.equal(new Set(scene.objects.map(item => item.name)).size, scene.objects.length);
    assert.ok(scene.objects.some(item => item.mesh === 'assets/generated/basgiath-threshing/valley-floor.obj'));
    assert.ok(scene.objects.filter(item => item.animation).length >= 3);
    assert.deepEqual(threshingClearings.map(item => item.id), ['northwest', 'basin', 'east', 'south']);
    const terrain = templates.get('assets/generated/basgiath-threshing/valley-floor.obj');
    assert.equal(expanded.objects.find(item => item.mesh.endsWith('/valley-floor.obj')).material, undefined,
        'the OBJ uses its vertex colors rather than a flat MTL override');
    const heights = [];
    terrain.traverse(item => {
        if (!item.isMesh) return;
        assert.equal(item.material.vertexColors, true);
        const positions = item.geometry.attributes.position;
        for (let index = 0; index < positions.count; index++) heights.push(positions.getY(index));
    });
    assert.ok(Math.min(...heights) < -1);
    assert.ok(Math.max(...heights) > 35);
    assert.equal(sceneBounds.min.x, -1600);
    assert.equal(sceneBounds.min.z, -1680);
    assert.equal(sceneBounds.max.x, 1600);
    assert.equal(sceneBounds.max.z, 1680);
    const woodland = expanded.objects.filter(item => item.name.startsWith('Threshing woodland '));
    assert.ok(woodland.length > 100);
    for (const { scale } of woodland) {
        assert.equal(scale.x, scale.y, 'valley expansion should not flatten tree canopies');
        assert.equal(scale.z, scale.y, 'valley expansion should not flatten tree canopies');
    }
});

test('a real player descends the ridge path and reaches the northwest and main dragon clearings', () => {
    const { collider, camera } = enter();
    assert.ok(camera.getWorldDirection(new Vector3()).dot(new Vector3(15, 0, 30).normalize()) > 0.98,
        'arrival faces downhill along the entrance trail');
    walkPath(collider, 'ridge-descent', 1, undefined, 6);
    walkPath(collider, 'northwest-clearing', 1);
    moveTo(collider, { x: -540, z: 168 });
    const west = feet(collider);
    assert.ok(west.y < 10, JSON.stringify(west));
    assert.equal(world.intersect(collider.capsule), null);
    for (const [x, z] of threshingPaths.find(item => item.id === 'northwest-clearing').points.slice(0, -1).reverse()) {
        moveTo(collider, { x: x * 4, z: z * 4 });
    }
    walkPath(collider, 'ridge-descent', 7, undefined, 10);
    moveTo(collider, { x: 180, z: 192 });
    const basin = feet(collider);
    assert.ok(basin.y < 8, JSON.stringify(basin));
    assert.equal(world.intersect(collider.capsule), null);
});

test('the northwest tarn sits below its banks and can be reached on foot', () => {
    const { collider } = enter();
    walkPath(collider, 'ridge-descent', 1, undefined, 6);
    walkPath(collider, 'northwest-clearing', 1);
    moveTo(collider, { x: -147 * 4, z: 64 * 4 });
    const water = expanded.objects.find(item => item.name === 'Northwest tarn water');
    const waterY = water.position.y + 0.7;
    assert.ok(feet(collider).y > waterY, 'the path reaches the dry bank');
    const groundAt = (x, z) => world.raycast(
        new Ray(new Vector3(x * 4, 20, z * 4), new Vector3(0, -1, 0)), 40).position.y;
    assert.ok(groundAt(-171, 65) < waterY - 3, 'water covers the recessed pond bed');
    for (const [x, z] of [[-205, 65], [-137, 65], [-171, 34], [-171, 96]]) {
        assert.ok(groundAt(x, z) > waterY, 'the edges of the water plane are buried in the banks');
    }
});

test('branching paths support travel into the eastern and southern dragon clearings', () => {
    const east = enter().collider;
    walkPath(east, 'ridge-descent', 1, undefined, 10);
    walkPath(east, 'eastern-clearing', 1);
    moveTo(east, { x: 888, z: -88 });
    assert.ok(world.intersect(east.capsule) === null);
    assert.ok(Math.abs(feet(east).y - 4.8) < 3, JSON.stringify(feet(east)));

    const south = enter().collider;
    walkPath(south, 'ridge-descent', 1, undefined, 11);
    walkPath(south, 'southern-clearing', 1);
    moveTo(south, { x: 440, z: 880 });
    assert.ok(world.intersect(south.capsule) === null);
    assert.ok(Math.abs(feet(south).y - 6.1) < 3, JSON.stringify(feet(south)));
    walkPath(south, 'vale-trail', 1, undefined, 3);
    assert.equal(world.intersect(south.capsule), null);
});

test('return trail reaches and crosses the outward gate without auto-travel at its arrival', () => {
    const { collider, spawn } = enter();
    const gate = expanded.gates[0];
    const transitions = new SceneTransitions(expanded.gates, spawn, collider.radius);
    assert.equal(transitions.update(spawn), null);
    walkPath(collider, 'return-ridge', 1, transitions, 2);
    moveTo(collider, {
        x: gate.center.x - gate.normal.x * 3,
        z: gate.center.z - gate.normal.z * 3
    }, transitions);
    assert.equal(transitions.update(feet(collider)), null);
    moveTo(collider, {
        x: gate.center.x + gate.normal.x * 5,
        z: gate.center.z + gate.normal.z * 5
    });
    assert.deepEqual(transitions.update(feet(collider)), gate.destination);
});
