import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { rampartHeight, townFortifications } from '../scripts/town-fortifications.mjs';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';

const fort = townFortifications();
const templates = new Map(), world = new CollisionWorld();
for (const item of fort.objects) {
    if (!templates.has(item.mesh)) {
        templates.set(item.mesh, new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8')));
    }
    const object = templates.get(item.mesh).clone(true);
    object.position.copy(item.position);
    object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    object.scale.copy(item.scale);
    world.add(object);
}
function player(x, y, z) {
    const collider = new PlayerCollider(world, 10), p = new Vector3();
    collider.setPosition(new Vector3(x, y + 10.1, z));
    for (let i = 0; i < 10; i++) collider.move(new Vector3(), -0.2);
    function walk(x, z, max = 5000) {
        const target = new Vector3(x, 0, z);
        for (let i = 0; i < max; i++) {
            const delta = target.clone().sub(collider.getPosition(p)).setY(0);
            if (delta.length() < 0.02) return;
            collider.move(delta.clampLength(0, 0.4), -0.2);
        }
        assert.fail(`blocked at ${JSON.stringify(collider.getPosition(p))}, going to ${x}, ${z}`);
    }
    return { collider, walk, position: () => collider.getPosition(new Vector3()) };
}

test('east city gate is open and the lowered bridge carries the player onto the outside bank', () => {
    const p = player(700, 0.1, 0);
    p.walk(790, 0);
    assert.ok(p.position().y > 11.2 && p.position().y < 12.5, 'the deck, not the fallback ground, must support the player');
    p.walk(860, 0);
    assert.ok(Math.abs(p.position().y - 10.004) < 0.1);
    p.walk(700, 0);
    const gate = fort.objects.find(item => item.name.endsWith('raised portcullis'));
    const box = new Box3().setFromObject(templates.get(gate.mesh));
    assert.ok(gate.position.y + box.min.y * gate.scale.y > 40);
});

test('all four curtain walls and tower crossings form one walkable rampart circuit', () => {
    const p = player(744, rampartHeight + 0.08, 0);
    for (const [x, z] of [[744, -504], [-744, -504], [-744, 504], [744, 504], [744, 0]]) {
        p.walk(x, z, 6000);
        assert.ok(Math.abs(p.position().y - (rampartHeight + 10.081)) < 0.15,
            `rampart has a gap at ${x},${z}: ${JSON.stringify(p.position())}`);
    }
});

for (const tower of fort.towers) {
    test(`${tower.name}: stairs connect the ground, wall level and lookout without jumping`, () => {
        const start = tower.point(35, 0.1, tower.entryV);
        const p = player(start.x, start.y, start.z);
        function walk(u, v) {
            const target = tower.point(u, 0, v);
            p.walk(target.x, target.z);
        }
        walk(10, tower.entryV);
        walk(10, 15);
        walk(-15, 15);
        for (let level = 1; level <= 4; level++) {
            walk(-15, -15);
            walk(-5, -15);
            walk(-5, 15);
            assert.ok(Math.abs(p.position().y - (level * 24 + 10.081)) < 0.1, JSON.stringify(p.position()));
            if (level < 4) walk(-15, 15);
        }
        walk(10, 15);
        walk(10, 0);
        walk(10, 15);
        walk(-5, 15);
        for (let level = 3; level >= 0; level--) {
            walk(-5, -15);
            walk(-15, -15);
            walk(-15, 15);
            assert.ok(Math.abs(p.position().y - (level * 24 + 10.081)) < 0.1, JSON.stringify(p.position()));
            if (level > 0) walk(-5, 15);
        }
        walk(10, 15);
        walk(10, tower.entryV);
        walk(35, tower.entryV);
    });
}

test('rampart parapets and lookout stair guards stop ordinary walking off the decks', () => {
    for (const z of [0, 200]) {
        const p = player(744, rampartHeight + 0.08, z);
        for (let step = 0; step < 100; step++) p.collider.move(new Vector3(0.4, 0, 0), -0.2);
        assert.ok(p.position().x < 754 && p.position().y > 81.99, JSON.stringify(p.position()));
    }
    for (const angle of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
        const tower = fort.towers.find(item => item.angle === angle);
        const start = tower.point(10, 96.08, -5), q = player(start.x, start.y, start.z);
        const direction = new Vector3(-Math.cos(angle) * 0.4, 0, Math.sin(angle) * 0.4);
        for (let step = 0; step < 100; step++) q.collider.move(direction, -0.2);
        const position = q.position();
        const u = (position.x - tower.x) * Math.cos(angle) - (position.z - tower.z) * Math.sin(angle);
        assert.ok(u > 1 && position.y > 106, tower.name + ': unguarded stairwell');
    }
});

test('ground-level walls and the outer faces of towers prevent extra exits through the defenses', () => {
    for (const z of [-200, 75, 200]) {
        const p = player(700, 0.1, z);
        for (let step = 0; step < 300; step++) p.collider.move(new Vector3(0.4, 0, 0), -0.2);
        assert.ok(p.position().x < 780, `unintended east exit at ${z}`);
    }
});

test('generated defenses replace old border scenery and leave a clear east-gate forecourt', () => {
    const town = JSON.parse(readFileSync(new URL('../public/entities/town.json', import.meta.url), 'utf8'));
    assert.deepEqual(town.objects.filter(item => item.name.startsWith('City wall ')), fort.objects,
        'the saved scene must contain the defenses exercised by the navigation tests');
    assert.ok(!town.objects.some(item => item.name.startsWith('Border ')));
    assert.equal(fort.towers.length, 18);
    assert.ok(!town.objects.some(item => item.name.startsWith('Town house 4 6 2 ')));
    for (const item of town.objects.filter(item => /^(Foliage |Clutter )/.test(item.name))) {
        const template = templates.get(item.mesh) ||
            new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8'));
        const object = template.clone(true);
        object.position.copy(item.position);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.scale.copy(item.scale);
        const box = new Box3().setFromObject(object);
        if (item.name.startsWith('Foliage ')) {
            assert.ok(box.min.x >= -710 && box.max.x <= 710 && box.min.z >= -444 && box.max.z <= 444, item.name);
        }
        assert.ok(!(box.min.x < 764 && box.max.x > 656 && box.min.z < 40 && box.max.z > -40),
            item.name + ': blocks the gate approach');
    }
});
