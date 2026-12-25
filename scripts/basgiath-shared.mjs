import { readFileSync } from 'node:fs';
import { normalizeSceneTravel } from '../public/scene-transitions.js';
import { BASGIATH_SCENES, FOREST_PATH } from '../public/basgiath-scenes.js';

export const vector = (x, y, z) => ({ x, y, z });

export function sceneTemplate() {
    return {
        fog: { near: 500, far: 1100 },
        skybox: { type: 'sky', parameters: { exposure: 0.1, cloudCoverage: 0.35, cloudDensity: 0.35 },
            timeOfDay: { mode: 'cycle', duration: 240, startHour: 6, stars: true } },
        lighting: { skyColor: '#d9e6e2', groundColor: '#536345', ambientIntensity: 7,
            sunColor: '#fff1d5', sunIntensity: 6.25, localIntensity: 3.5 },
        arrivals: {}, gates: [], objects: []
    };
}

const boundsCache = new Map();
export function nativeBounds(mesh) {
    if (typeof mesh !== 'string' || !/^assets\/(?:[a-zA-Z0-9_ -]+\/)*[a-zA-Z0-9_ -]+\.obj$/.test(mesh) ||
        mesh.startsWith('assets/generated/')) throw new Error('Expected a native public-relative OBJ path.');
    if (!boundsCache.has(mesh)) {
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        const text = readFileSync(new URL('../public/' + mesh, import.meta.url), 'utf8');
        for (const line of text.split(/\r?\n/)) {
            if (!/^v\s/.test(line)) continue;
            const values = line.trim().split(/\s+/).slice(1, 4).map(Number);
            if (values.length !== 3 || values.some(value => !Number.isFinite(value))) throw new Error('Invalid OBJ vertex: ' + mesh);
            values.forEach((value, i) => { min[i] = Math.min(min[i], value); max[i] = Math.max(max[i], value); });
        }
        if (!Number.isFinite(min[0])) throw new Error('OBJ has no vertices: ' + mesh);
        boundsCache.set(mesh, { min: vector(...min), max: vector(...max) });
    }
    return structuredClone(boundsCache.get(mesh));
}

// For meshes with no pitch or roll; their origin is not necessarily at their base.
export function placeOnGround(mesh, groundY, scale = vector(1, 1, 1)) {
    if (!Number.isFinite(groundY) || !scale || !['x', 'y', 'z'].every(key => Number.isFinite(scale[key]) && scale[key] > 0)) {
        throw new Error('Ground height and positive scale must be finite.');
    }
    return groundY - nativeBounds(mesh).min.y * scale.y;
}

export function validateBasgiathScene(key, scene) {
    const spec = BASGIATH_SCENES[key];
    if (!spec || !scene || !Array.isArray(scene.objects)) throw new Error('Invalid Basgiath scene: ' + key);
    const travel = normalizeSceneTravel(scene);
    for (const id of spec.arrivals) {
        if (!Object.hasOwn(travel.arrivals || {}, id)) throw new Error(key + ' missing arrival: ' + id);
    }
    for (const [id, [target, arrival]] of Object.entries(spec.gates)) {
        const gate = (travel.gates || []).find(item => item.id === id);
        const path = target === 'forest' ? FOREST_PATH : BASGIATH_SCENES[target].path;
        if (!gate || gate.destination.scene !== path || gate.destination.arrival !== arrival) {
            throw new Error(key + ' missing or incorrect gate: ' + id);
        }
    }
    return scene;
}

export function prepareBasgiathScenes(builders) {
    return Object.entries(BASGIATH_SCENES).map(([key, spec]) => {
        if (typeof builders[key] !== 'function') throw new Error(`basgiath-${key}.mjs must export buildScene().`);
        const scene = validateBasgiathScene(key, builders[key]());
        return { path: spec.path, contents: JSON.stringify(scene, null, 2) + '\n' };
    });
}
