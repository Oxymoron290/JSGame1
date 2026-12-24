import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { buildingPlans, buildHouse, storeyHeight, townBuildings } from '../scripts/town-buildings.mjs';
import { townDoors } from '../scripts/town-doors.mjs';
import { CollisionWorld, PlayerCollider } from '../public/player-collision.js';
import { Door } from '../public/doors.js';

const templates = new Map();
function object(item) {
    if (!templates.has(item.mesh)) {
        templates.set(item.mesh, new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8')));
    }
    const result = templates.get(item.mesh).clone(true);
    result.position.copy(item.position);
    result.scale.copy(item.scale);
    result.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
    return result;
}
function fixture(plan, angle = 0) {
    const house = buildHouse({ name: 'Town house test', plan, x: 110, z: -35, angle, variant: 1 });
    const world = new CollisionWorld();
    for (const item of house.items) world.add(object(item));
    const player = new PlayerCollider(world, 10);
    const position = () => player.getPosition(new Vector3());
    function start(x, y, z) {
        player.setPosition(new Vector3().copy(house.point(x, y + 10.1, z)));
        for (let i = 0; i < 10; i++) player.move(new Vector3(), -0.2);
    }
    function walk(x, z) {
        const target = new Vector3().copy(house.point(x, 0, z));
        for (let i = 0; i < 500; i++) {
            const delta = target.clone().sub(position()).setY(0);
            if (delta.length() < 0.02) return;
            player.move(delta.clampLength(0, 0.15), -0.2);
        }
        assert.fail(`${plan.id}: blocked walking to ${JSON.stringify(target)} at ${JSON.stringify(position())}`);
    }
    return { house, world, player, start, walk, position };
}

for (const plan of buildingPlans) {
    test(`${plan.id}: all rooms connect through capsule-sized passages on every floor`, () => {
        const f = fixture(plan, Math.PI);
        const { house } = f;
        for (let floor = 0; floor < plan.floors; floor++) {
            const active = house.cells.filter(cell => cell.floors > floor);
            const reached = new Set([active[0]]);
            const edges = house.portals.filter(portal => portal.floor === floor);
            for (let pass = 0; pass < active.length; pass++) {
                for (const edge of edges) {
                    if (reached.has(edge.from)) reached.add(edge.to);
                    if (reached.has(edge.to)) reached.add(edge.from);
                }
                for (const cell of active.filter(cell => cell.hall)) {
                    if (active.some(other => other.hall && reached.has(other))) reached.add(cell);
                }
            }
            assert.equal(reached.size, active.length, `disconnected room on floor ${floor}`);
            for (const edge of edges) {
                for (const direction of [-1, 1]) {
                    f.start(edge.x - edge.nx * 6 * direction, floor * storeyHeight + 0.08,
                        edge.z - edge.nz * 6 * direction);
                    f.walk(edge.x + edge.nx * 6 * direction, edge.z + edge.nz * 6 * direction);
                    assert.ok(Math.abs(f.position().y - (floor * storeyHeight + 10.081)) < 0.05);
                }
            }
        }
    });
    if (plan.floors > 1) test(`${plan.id}: walks upstairs to every floor and back down without jumping`, () => {
        const f = fixture(plan, Math.PI / 2);
        const { hallX: x, hallZ: z } = f.house;
        f.start(x - 5, 0.08, z + 15);
        for (let floor = 1; floor < plan.floors; floor++) {
            f.walk(x - 5, z - 15);
            f.walk(x + 5, z - 15);
            f.walk(x + 5, z + 15);
            assert.ok(Math.abs(f.position().y - (floor * storeyHeight + 10.081)) < 0.1, JSON.stringify(f.position()));
            if (floor < plan.floors - 1) f.walk(x - 5, z + 15);
        }
        for (let floor = plan.floors - 2; floor >= 0; floor--) {
            f.walk(x + 5, z - 15);
            f.walk(x - 5, z - 15);
            f.walk(x - 5, z + 15);
            assert.ok(Math.abs(f.position().y - (floor * storeyHeight + 10.081)) < 0.1, JSON.stringify(f.position()));
            if (floor > 0) f.walk(x + 5, z + 15);
        }
    });
    test(`${plan.id}: its fitted door opens and the player can enter from the street side`, () => {
        const f = fixture(plan);
        const [item] = townDoors(f.house.items);
        const mesh = object(item);
        const door = new Door(mesh, item.door, f.world);
        f.world.add(mesh, door.pivot);
        const entry = f.house.cells.find(cell => cell.column === Math.min(1, plan.columns - 1) && cell.row === plan.rows - 1);
        f.start(entry.x, 0.08, f.house.depth / 2 + 8);
        assert.equal(door.open(), true);
        door.update(0.5, f.player.capsule);
        assert.equal(door.moving, false);
        f.walk(entry.x, f.house.depth / 2 - 8);
    });
}

test('town distributes distinct footprints, room counts and one-to-three storeys across every district', () => {
    const houses = townBuildings();
    assert.ok(houses.length > 100);
    assert.equal(new Set(houses.map(house => house.plan.id)).size, buildingPlans.length);
    assert.ok(houses.some(house => house.plan.wing && house.cells.length === 7));
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
        const district = houses.filter(house => Math.sign(house.center.x) === x && Math.sign(house.center.z) === z);
        assert.ok(new Set(district.map(house => house.plan.id)).size >= 4);
    }
});

test('every saved house has a walkable approach from the street through its opened door', () => {
    const town = JSON.parse(readFileSync(new URL('../public/entities/town.json', import.meta.url), 'utf8'));
    const world = new CollisionWorld();
    for (const item of town.objects) {
        const mesh = object(item);
        const door = item.door && new Door(mesh, { ...item.door, initiallyOpen: true }, world);
        world.add(mesh, door ? door.pivot : null);
    }
    const player = new PlayerCollider(world, 10);
    const position = new Vector3();
    for (const house of townBuildings()) {
        const entry = house.cells.find(cell => cell.column === Math.min(1, house.plan.columns - 1) &&
            cell.row === house.plan.rows - 1);
        player.setPosition(new Vector3().copy(house.point(entry.x, 10.6, 44)));
        for (let tick = 0; tick < 10; tick++) player.move(new Vector3(), -0.2);
        const target = new Vector3().copy(house.point(entry.x, 0, house.depth / 2 - 8));
        for (let tick = 0; tick < 500; tick++) {
            const delta = target.clone().sub(player.getPosition(position)).setY(0);
            if (delta.length() < 0.02) break;
            player.move(delta.clampLength(0, 0.15), -0.2);
        }
        player.getPosition(position);
        assert.ok(Math.hypot(position.x - target.x, position.z - target.z) < 0.02,
            `${house.name}: approach blocked at ${JSON.stringify(position)}`);
        assert.ok(Math.abs(position.y - 10.081) < 0.1, `${house.name}: entrance is not grounded`);
    }
});
