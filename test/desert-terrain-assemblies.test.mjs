import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Raycaster, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { desertCave, desertLandform } from '../scripts/desert-terrain-assemblies.mjs';
import { desertWorldBoundary } from '../scripts/desert-world-boundary.mjs';

const meshes = new Map(), epsilon = 0.0001;
function boundary(parts, unit = 1, yaw = 0) {
    const edges = new Map();
    for (const part of parts) {
        if (!meshes.has(part.mesh)) {
            const text = readFileSync(new URL('../public/assets/FertileSoil/modular_desert/' + part.mesh + '.obj', import.meta.url), 'utf8');
            meshes.set(part.mesh, {
                vertices: text.split('\n').filter(line => line.startsWith('v ')).map(line => line.trim().split(/\s+/).slice(1, 4).map(Number)),
                faces: text.split('\n').filter(line => line.startsWith('f ')).map(line =>
                    line.trim().split(/\s+/).slice(1).map(vertex => Number(vertex.split('/')[0]) - 1))
            });
        }
        const mesh = meshes.get(part.mesh), c = Math.cos(part.yaw), s = Math.sin(part.yaw);
        const vertices = mesh.vertices.map(([x, y, z]) => {
            if (part.mirror) x = -x;
            if (part.mirrorZ) z = -z;
            if (part.ceiling) y = -y;
            const px = part.x + x * c + z * s, pz = part.z + z * c - x * s;
            return [unit * (px * Math.cos(yaw) + pz * Math.sin(yaw)),
                unit * (part.y + y), unit * (pz * Math.cos(yaw) - px * Math.sin(yaw))];
        });
        for (const face of mesh.faces) {
            for (let i = 0; i < face.length; i++) {
                const a = vertices[face[i]], b = vertices[face[(i + 1) % face.length]];
                const key = [a, b].map(point => point.map(v => Math.round(v * 100000) / 100000).join(',')).sort().join('|');
                if (edges.has(key)) edges.get(key).count++;
                else edges.set(key, { a, b, count: 1, mesh: part.mesh });
            }
        }
    }
    return [...edges.values()].filter(edge => edge.count === 1);
}
function covered(edge, candidates, tolerance = epsilon) {
    const delta = edge.b.map((v, i) => v - edge.a[i]), length = delta.reduce((sum, v) => sum + v * v, 0);
    if (length < epsilon * epsilon) return true;
    const intervals = [];
    for (const other of candidates) {
        if (other === edge) continue;
        const parameters = [other.a, other.b].map(point =>
            point.reduce((sum, v, i) => sum + (v - edge.a[i]) * delta[i], 0) / length);
        const start = Math.max(0, Math.min(...parameters)), end = Math.min(1, Math.max(...parameters));
        if (end <= start) continue;
        const aligned = [start, end].every(t => {
            const fraction = (t - parameters[0]) / (parameters[1] - parameters[0]);
            return other.a.every((v, i) =>
                Math.abs(v + (other.b[i] - v) * fraction - edge.a[i] - t * delta[i]) < tolerance);
        });
        if (aligned) intervals.push([start, end]);
    }
    let end = 0;
    for (const interval of intervals.sort((a, b) => a[0] - b[0])) {
        if (interval[0] > end + tolerance) return false;
        end = Math.max(end, interval[1]);
    }
    return end > 1 - tolerance;
}
test('native sides, rounded corners, slope transitions, and plateau floors snap into complete landforms', () => {
    for (const [kind, size, variant, gentle] of [
        ['hill', 2, 'Sand', false], ['hill', 5, 'Terracotta', true],
        ['escarpment', 2, 'Sandstone', false], ['escarpment', 3, 'Terracotta', false],
        ['cliff', 2, 'Sandstone', false], ['cliff', 3, 'Terracotta', false]
    ]) {
        for (const [unit, yaw] of [[1, 0], [37, 0.628]]) {
            const edges = boundary(desertLandform(kind, size, variant, gentle), unit, yaw);
            const ground = (kind === 'hill' ? 0.2 : 0) * unit;
            const exposed = edges.filter(edge => Math.max(edge.a[1], edge.b[1]) > ground + epsilon);
            for (const edge of exposed) assert.ok(covered(edge, edges), JSON.stringify({ kind, size, unit, edge }));
        }
    }
});
test('cave entrance, vault, crown, and return corners share matching native edge profiles', () => {
    const piece = (mesh, x = 0, y = 0, z = 0, yaw = 0) => ({ mesh: mesh + '_Sandstone', x, y, z, yaw });
    const unmatched = [];
    for (const [a, b, axis, plane] of [
        [piece('Cave_Cliff_Terrain_Entrance_Round_Base'), piece('Cave_Cliff_Terrain_Entrance_Round_Top', 0, 1), 1, 1],
        [piece('Cave_Cliff_Terrain_Entrance_Round_Top', 0, 1), piece('Cliff_Terrain_Side_Top', 1, 3), 1, 3],
        [piece('Cave_Cliff_Terrain_Entrance_Round_Top_Center', 0, 2), piece('Cliff_Terrain_Side_Top', 1, 3), 1, 3],
        [piece('Cave_Cliff_Terrain_Entrance_Flat_Base'), piece('Cliff_Terrain_Side_Top', 0, 1), 1, 1],
        [piece('Cave_Cliff_Terrain_Entrance_Flat_Base'),
            { ...piece('Cave_Cliff_Terrain_Entrance_Flat_Base', 0, 0, 1), mirrorZ: true }, 2, 0.5],
        [piece('Cave_Cliff_Terrain_Entrance_Round_Base'), piece('Cave_Terrain_Side_Base', -1, 0, 0, Math.PI / 2), 0, -0.5],
        [piece('Cave_Cliff_Terrain_Entrance_Round_Top', 0, 1), piece('Cave_Terrain_Side_Top', -1, 1, 0, Math.PI / 2), 0, -0.5],
        [piece('Cave_Terrain_Corner_Inner_1x1_Base', -7), piece('Cave_Terrain_Side_Base', -7, 0, -1), 2, -0.5],
        [piece('Cave_Terrain_Corner_Inner_1x1_Top', -7, 1), piece('Cave_Terrain_Side_Top', -7, 1, -1), 2, -0.5],
        [piece('Cave_Terrain_Corner_Inner_1x1_Base', -7), piece('Cave_Terrain_Side_Base', -6, 0, 0, Math.PI / 2), 0, -6.5]
    ]) {
        const seam = boundary([a]).filter(edge => [edge.a, edge.b].every(point => Math.abs(point[axis] - plane) < epsilon));
        const matching = boundary([b]);
        assert.ok(seam.length > 0, a.mesh + ' must have a real edge on the mating plane');
        // The source entrance boolean cut deviates by 0.004783 native units at one vertex.
        const tolerance = a.mesh === 'Cave_Cliff_Terrain_Entrance_Round_Base_Sandstone' &&
            b.mesh === 'Cave_Cliff_Terrain_Entrance_Round_Top_Sandstone' ? 0.005 : epsilon;
        for (const edge of seam) if (!covered(edge, matching, tolerance)) unmatched.push({ a: a.mesh, b: b.mesh, edge });
    }
    assert.deepEqual(unmatched, []);
});
test('the enclosing cliff crown snaps through straight runs, inner corners, and recessed outer corners', () => {
    const border = desertWorldBoundary({ minX: -1000, maxX: 1000, minZ: -6600, maxZ: 600 });
    const mountains = border.rearMountains.map(item => {
        const object = new OBJLoader().parse(readFileSync(new URL('../public/' + item.mesh, import.meta.url), 'utf8'));
        object.position.copy(item.position);
        object.scale.copy(item.scale);
        object.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        object.updateMatrixWorld(true);
        return object;
    });
    const parts = border.objects.filter(item => item.mesh.includes('/Cliff_')).map(item => ({
        mesh: item.mesh.split('/').at(-1).slice(0, -4), x: item.position.x / 14,
        y: item.position.y / 14, z: item.position.z / 14, yaw: item.rotation.y
    }));
    const edges = boundary(parts, 14), levels = border.terraces.flatMap(top =>
        [border.ground + top, border.ground + top - 1.2 * 14]);
    for (const edge of edges) {
        if (levels.some(y => [edge.a, edge.b].every(point => Math.abs(point[1] - y) < epsilon))) continue;
        if (covered(edge, edges)) continue;
        // Upper side-wall returns end inside the rear mountain masses.
        for (const point of [edge.a, edge.b, edge.a.map((v, i) => (v + edge.b[i]) / 2)]) {
            const [hit] = new Raycaster(new Vector3(point[0], 1000, point[2]),
                new Vector3(0, -1, 0)).intersectObjects(mountains);
            assert.ok(hit && hit.point.y > point[1] + epsilon,
                'unmatched exposed perimeter crown edge: ' + JSON.stringify(edge));
        }
    }
    const arch = boundary(desertCave()).filter(edge => [edge.a, edge.b].every(point => Math.abs(point[1] - 3) < epsilon));
    assert.ok(arch.length > 0);
    for (const edge of arch) {
        const [x, y, z] = edge.a.map((v, i) => (v + edge.b[i]) / 2);
        const [hit] = new Raycaster(new Vector3(21 + z * 14, 1000, border.cave.originZ - x * 14),
            new Vector3(0, -1, 0)).intersectObjects(mountains);
        assert.ok(hit && hit.point.y > border.ground + y * 14,
            'the cave arch must be covered by actual mountain terrain');
    }
});
