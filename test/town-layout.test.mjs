import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const town = JSON.parse(readFileSync(new URL('../public/entities/town.json', import.meta.url)));
const templates = new Map();
const buildings = new Map();

for (const item of town.objects) {
    const [building, role] = item.name.split(' - ');
    if (!role) continue;
    if (!buildings.has(building)) buildings.set(building, []);
    buildings.get(building).push(item);
}

function model(item) {
    if (!templates.has(item.mesh)) {
        const text = readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8');
        templates.set(item.mesh, new OBJLoader().parse(text));
    }
    const object = templates.get(item.mesh).clone(true);
    object.position.copy(item.position);
    object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    object.scale.copy(item.scale);
    object.updateMatrixWorld(true);
    return object;
}

function bounds(item) {
    return new THREE.Box3().setFromObject(model(item));
}

function center(items) {
    const roofs = items.filter(item => / - (front|back) roof /.test(item.name));
    return roofs.reduce((sum, item) => sum.add(item.position), new THREE.Vector3()).divideScalar(roofs.length);
}

test('town stone panels face outward rather than showing their flat backs', () => {
    for (const [name, items] of buildings) {
        const origin = center(items);
        for (const item of items.filter(item => / - (back|left|right) wall /.test(item.name))) {
            const object = model(item);
            const position = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
            const outward = position.clone().sub(origin).setY(0).normalize();
            const stoneFace = new THREE.Vector3(1, 0, 0).transformDirection(object.matrixWorld);
            assert.ok(stoneFace.dot(outward) > 0.8, `${name}: inward-facing ${item.name}`);
        }
    }
});

test('perpendicular town wall panels overlap at exterior rear corners on each floor', () => {
    for (const items of buildings.values()) {
        for (const back of items.filter(item => / - back wall /.test(item.name))) {
            const backBox = bounds(back);
            const backCenter = backBox.getCenter(new THREE.Vector3());
            const sides = items.filter(item =>
                / - (left|right) wall /.test(item.name) && item.position.y === back.position.y
            );
            sides.sort((a, b) => bounds(a).distanceToPoint(backCenter) - bounds(b).distanceToPoint(backCenter));
            const overlap = backBox.intersect(bounds(sides[0])).getSize(new THREE.Vector3());
            assert.ok(overlap.x > back.scale.x * 0.02 && overlap.z > back.scale.x * 0.02,
                `${back.name}: corner must overlap rather than meet at an exposed edge`);
        }
    }
});

test('front facades cover the side-panel ends without coplanar corner faces', () => {
    for (const items of buildings.values()) {
        const fronts = items.filter(item => / - (doorway|front window)$/.test(item.name));
        for (const front of fronts) {
            const normal = new THREE.Vector3(Math.cos(front.rotation.y), 0, -Math.sin(front.rotation.y));
            const facadePlane = new THREE.Vector3().copy(front.position).dot(normal) + front.scale.x * 0.5;
            for (const side of items.filter(item => / - (left|right) wall /.test(item.name))) {
                const box = bounds(side);
                let end = -Infinity;
                for (const x of [box.min.x, box.max.x]) {
                    for (const z of [box.min.z, box.max.z]) {
                        end = Math.max(end, new THREE.Vector3(x, 0, z).dot(normal));
                    }
                }
                assert.ok(facadePlane - end > 0.001, `${side.name}: front joint is exposed or coplanar`);
            }
        }
    }
});

test('street lamps use varied grounded timber bases aligned and overlapped with their uprights', () => {
    const lamps = town.objects.filter(item => item.mesh.endsWith('/Prop_Lamp_Street.obj'));
    assert.ok(lamps.length > 0);
    const variants = new Set();
    for (const lamp of lamps) {
        const base = town.objects.find(item => item.name === lamp.name + ' base');
        assert.ok(base, `${lamp.name}: missing timber base`);
        assert.match(base.mesh, /\/Stucco_Prop_Support_Pillar_[123]\.obj$/);
        variants.add(base.mesh);
        assert.equal(base.scale.x, base.scale.y, `${base.name}: timber must not be stretched`);
        assert.equal(base.scale.x, base.scale.z);
        const postBox = bounds(base);
        const lampObject = model(lamp);
        const lampBox = new THREE.Box3().setFromObject(lampObject);
        const nativeFoot = new THREE.Box3();
        lampObject.traverse(child => {
            if (!child.isMesh) return;
            const positions = child.geometry.attributes.position;
            for (let i = 0; i < positions.count; i++) {
                const vertex = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld);
                if (vertex.y < lampBox.min.y + 0.001) nativeFoot.expandByPoint(vertex);
            }
        });
        const footCenter = nativeFoot.getCenter(new THREE.Vector3());
        const postCenter = postBox.getCenter(new THREE.Vector3());
        assert.ok(Math.hypot(footCenter.x - postCenter.x, footCenter.z - postCenter.z) < 0.001,
            `${lamp.name}: timber is not centered under the upright`);
        assert.ok(postBox.min.y <= 0 && postBox.max.y > 0, `${base.name}: base must reach the ground`);
        const overlap = postBox.max.y - lampBox.min.y;
        assert.ok(overlap > 0 && overlap < postBox.getSize(new THREE.Vector3()).y * 0.1,
            `${lamp.name}: lamp must join the timber without a gap or excessive overlap`);
        const lampHeight = lampBox.getSize(new THREE.Vector3()).y;
        assert.ok(lampBox.max.y - postBox.min.y > lampHeight * 1.5, `${lamp.name}: assembly must be taller`);
    }
    assert.equal(variants.size, 3, 'use all three village timber-pillar variants');
});

test('market canopy underside frames sit on the posts with the fabric draped below', () => {
    const canopies = town.objects.filter(item => item.mesh.endsWith('/Canopy_Full.obj'));
    assert.ok(canopies.length > 0);
    for (const canopy of canopies) {
        const roof = model(canopy);
        const roofBox = new THREE.Box3().setFromObject(roof);
        const frame = [];
        roof.traverse(child => {
            if (child.isMesh && child.material.name === 'Wood_Dark') frame.push(child);
        });
        const prefix = canopy.name.replace(/ canopy$/, ' post ');
        const posts = town.objects.filter(item => item.name.startsWith(prefix));
        assert.ok(posts.length > 0, `${canopy.name}: missing supports`);
        for (const post of posts) {
            const postBox = bounds(post);
            const top = postBox.getCenter(new THREE.Vector3()).setY(postBox.max.y);
            const probe = top.clone().lerp(new THREE.Vector3(canopy.position.x, top.y, canopy.position.z), 0.02);
            probe.y -= 0.01;
            const ray = new THREE.Raycaster(probe, new THREE.Vector3(0, 1, 0), 0, canopy.scale.y * 0.05);
            const [hit] = ray.intersectObjects(frame);
            assert.ok(hit && Math.abs(hit.point.y - top.y) < canopy.scale.y * 0.01,
                `${post.name}: post top must meet the canopy's underside frame`);
            assert.ok(top.y - roofBox.min.y > roofBox.getSize(new THREE.Vector3()).y * 0.5,
                `${canopy.name}: most of the fabric must hang below the post tops`);
        }
    }
});
