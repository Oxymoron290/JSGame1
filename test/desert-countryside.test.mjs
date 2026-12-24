import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { desertLayout, routeLength } from '../scripts/desert-countryside.mjs';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';

const layout = desertLayout(), templates = new Map(), world = new CollisionWorld();
for (const item of layout.scene.objects) {
    if (item.animation) continue;
    if (!templates.has(item.mesh)) templates.set(item.mesh,
        new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8')));
    const object = templates.get(item.mesh).clone(true);
    object.position.copy(item.position);
    object.scale.copy(item.scale);
    object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    world.add(object);
}
function fixture(start) {
    const player = new PlayerCollider(world, 10);
    player.setPosition(new Vector3(start.x, 10.5, start.z));
    for (let i = 0; i < 10; i++) player.move(new Vector3(), -0.2);
    function walk(target) {
        for (let i = 0; i < 1500; i++) {
            const p = player.getPosition(new Vector3());
            const delta = new Vector3(target.x - p.x, 0, target.z - p.z);
            if (delta.length() < 0.02) {
                assert.ok(p.y > 10.15 && p.y < 10.7, 'missing actual terrain support: ' + JSON.stringify(p));
                return;
            }
            player.move(delta.clampLength(0, 0.5), -0.2);
        }
        assert.fail('blocked walking to ' + JSON.stringify(target) + ' at ' +
            JSON.stringify(player.getPosition(new Vector3())));
    }
    return { player, walk };
}
function segmentDistance(x, z, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
}
test('desert scene has a long non-self-crossing route and twelve separate clearing approaches', () => {
    const { route, clearings } = layout;
    const length = route.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - route[i].x, p.z - route[i].z), 0);
    assert.ok(Math.abs(length - routeLength) < 8, String(length));
    assert.equal(route[0].x, 0);
    assert.equal(route[0].z, 0);
    assert.ok(route[1].z < 0 && Math.abs(route[1].x) < 0.5);
    assert.ok(route.every(p => p.width >= 18 && p.width <= 28));
    for (let i = 1; i < route.length; i++) assert.ok(route[i].z < route[i - 1].z, 'route folds back on itself');
    assert.equal(clearings.length, 12);
    for (const c of clearings) {
        assert.ok(c.radius * 2 >= 40 && c.radius * 2 <= 70);
        for (const other of clearings) {
            if (other !== c) assert.ok(Math.hypot(c.x - other.x, c.z - other.z) > c.radius + other.radius + 50);
        }
    }
});
test('scenery geometry fits its reserved footprint and leaves every route and clearing entrance open', () => {
    for (const [mesh, object] of templates) {
        if (!/\/(?:scrub-|dry-grass-|sandstone-|hill-|deadwood)/.test(mesh)) continue;
        object.traverse(child => {
            if (!child.isMesh) return;
            const p = child.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.getX(i), p.getZ(i)) <= 1.00001, mesh);
            if (mesh.includes('/hill-')) {
                const normals = child.geometry.attributes.normal;
                for (let i = 0; i < normals.count; i++) {
                    assert.ok(normals.getY(i) > 0, 'hills must slope into the ground, not overhang it');
                }
            }
        });
    }
    for (const p of layout.footprints) {
        for (let i = 0; i < layout.route.length - 1; i++) {
            const a = layout.route[i], b = layout.route[i + 1];
            assert.ok(segmentDistance(p.x, p.z, a, b) >= p.radius + Math.max(a.width, b.width) / 2 + 2.99, p.name);
        }
        for (const c of layout.clearings) {
            assert.ok(Math.hypot(p.x - c.x, p.z - c.z) >= p.radius + c.radius + 2.99, p.name);
            assert.ok(segmentDistance(p.x, p.z, c.entrance, c) >= p.radius + c.spurWidth / 2 + 2.99, p.name);
        }
    }
    assert.ok(layout.footprints.filter(p => p.kind === 'scrub').length > 1000, 'keep plentiful desert scrub');
    assert.ok(layout.footprints.filter(p => p.kind === 'rock').length > 200, 'use real rock barriers');
    assert.ok(layout.footprints.filter(p => p.kind === 'hill').length > 100, 'include hills along the journey');
});
test('the actual player collider can walk the entire trail and both usable edges without jumping', () => {
    for (const side of [0, -1, 1]) {
        const start = layout.route[0], f = fixture({ x: start.x + side * 6, z: start.z });
        for (const point of layout.route) {
            const offset = side * (point.width / 2 - 3);
            f.walk({ x: point.x + point.nx * offset, z: point.z + point.nz * offset });
        }
    }
});
test('all twelve clearings are flat and accessible from the trail and back', () => {
    for (const c of layout.clearings) {
        const f = fixture(c.entrance);
        f.walk(c);
        for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const p = { x: c.x + dx * (c.radius - 3), z: c.z + dz * (c.radius - 3) };
            const hit = world.raycast(new Ray(new Vector3(p.x, 5, p.z), new Vector3(0, -1, 0)), 10);
            assert.ok(hit && Math.abs(hit.position.y - 0.65) < 0.01, 'clearing surface must be real and flat');
            f.walk(p);
            f.walk(c);
        }
        f.walk(c.entrance);
    }
});
test('the saved desert uses valid local assets and the exact deterministic layout tested here', () => {
    const saved = JSON.parse(readFileSync(new URL('../public/entities/countryside_desert.json', import.meta.url), 'utf8'));
    assert.deepEqual(saved, layout.scene);
    assert.deepEqual(desertLayout().scene, saved);
    const libraries = new Map();
    for (const item of saved.objects) {
        assert.ok(!/cactus|saguaro/i.test(item.mesh));
        assert.ok([...Object.values(item.position), ...Object.values(item.scale), ...Object.values(item.rotation)].every(Number.isFinite));
        if (!/\.obj$/i.test(item.mesh)) continue;
        if (!libraries.has(item.material)) {
            const materials = readFileSync(new URL('../public/' + item.material, import.meta.url), 'utf8');
            libraries.set(item.material, new Set([...materials.matchAll(/^newmtl (.+)$/gm)].map(match => match[1])));
        }
        const defined = libraries.get(item.material);
        const text = readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8');
        for (const [, material] of text.matchAll(/^usemtl (.+)$/gm)) assert.ok(defined.has(material));
    }
});
