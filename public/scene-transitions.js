import { Ray, Vector3 } from 'three';

const finiteVector = v => v && ['x', 'y', 'z'].every(key => Number.isFinite(v[key]));
const scenePath = value => typeof value === 'string' && /^entities\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.json$/.test(value);
const name = value => typeof value === 'string' && value.trim().length > 0;
export function normalizeSceneTravel(value) {
    const result = {};
    if (value.arrivals !== undefined) {
        if (!value.arrivals || typeof value.arrivals !== 'object' || Array.isArray(value.arrivals)) {
            throw new Error('Scene arrivals must be a named object.');
        }
        for (const [id, arrival] of Object.entries(value.arrivals)) {
            if (!name(id) || !arrival || !finiteVector(arrival.position) || !Number.isFinite(arrival.yaw)) {
                throw new Error('Invalid arrival: ' + id);
            }
        }
        result.arrivals = structuredClone(value.arrivals);
    }
    if (value.gates !== undefined) {
        if (!Array.isArray(value.gates)) throw new Error('Scene gates must be an array.');
        const ids = new Set();
        for (const gate of value.gates) {
            if (!gate || !name(gate.id) || ids.has(gate.id) ||
                !finiteVector(gate.center) || !finiteVector(gate.normal) || Math.abs(gate.normal.y) > 1e-6 ||
                Math.abs(Math.hypot(gate.normal.x, gate.normal.z) - 1) > 1e-5 ||
                !Number.isFinite(gate.halfWidth) || gate.halfWidth <= 0 ||
                !Number.isFinite(gate.minY) || !Number.isFinite(gate.maxY) || gate.maxY <= gate.minY ||
                !gate.destination || !scenePath(gate.destination.scene) || !name(gate.destination.arrival)) {
                throw new Error('Invalid gate: ' + (gate?.id || '(unnamed)'));
            }
            ids.add(gate.id);
        }
        result.gates = structuredClone(value.gates);
    }
    return result;
}

export function resolveArrival(scene, arrival) {
    if (arrival !== undefined && !name(arrival)) throw new Error('Arrival must be a non-empty name.');
    const arrivals = scene.arrivals || {};
    const id = arrival === undefined ? 'start' : arrival;
    if (Object.hasOwn(arrivals, id)) return arrivals[id];
    if (arrival !== undefined) throw new Error('Unknown arrival: ' + arrival);
}

export class SceneTransitions {
    constructor(gates, position, radius) {
        this.gates = gates;
        this.previous = position.clone();
        this.radius = radius;
        this.armed = new Set();
        this.pending = false;
    }

    update(position, playing = true) {
        const previous = this.previous.clone();
        this.previous.copy(position);
        if (!playing || this.pending) return null;
        for (const exit of this.gates) {
            const n = exit.normal, c = exit.center;
            const from = (previous.x - c.x) * n.x + (previous.z - c.z) * n.z;
            const to = (position.x - c.x) * n.x + (position.z - c.z) * n.z;
            if (from < -this.radius) this.armed.add(exit.id);
            if (!this.armed.has(exit.id) || from > 0 || to <= 0) continue;
            const fraction = -from / (to - from);
            const x = previous.x + (position.x - previous.x) * fraction - c.x;
            const z = previous.z + (position.z - previous.z) * fraction - c.z;
            const y = previous.y + (position.y - previous.y) * fraction;
            if (Math.abs(-n.z * x + n.x * z) > exit.halfWidth - this.radius ||
                y < exit.minY || y > exit.maxY) continue;
            this.pending = true;
            return exit.destination;
        }
        return null;
    }
}

export function placePlayer(arrival, collider, camera) {
    const feet = new Vector3().copy(arrival.position);
    const ground = collider.world.raycast(new Ray(feet.clone().add(new Vector3(0, 2, 0)), new Vector3(0, -1, 0)), 4);
    if (!ground || Math.abs(ground.position.y - feet.y) > 2) throw new Error('Arrival has no nearby walkable ground.');
    camera.position.set(feet.x, ground.position.y + collider.height + 0.002, feet.z);
    collider.setPosition(camera.position);
    camera.position.y = collider.world.stepSurface(collider.capsule, ground.position.y, 0.5) + collider.height + 0.002;
    collider.setPosition(camera.position);
    const hit = collider.world.intersect(collider.capsule);
    if (hit && hit.correction.length() > 0.01) throw new Error('Arrival is obstructed.');
    collider.grounded = true;
    camera.rotation.set(0, arrival.yaw, 0);
    return camera.position.clone().add(new Vector3(0, -collider.height, 0));
}

export function frozenHour(settings, now, startedAt) {
    if (!settings || settings.mode !== 'cycle' || startedAt === undefined) return undefined;
    return ((settings.startHour + Math.max(0, now - startedAt) * 24 / settings.duration) % 24 + 24) % 24;
}

export function resumeEpoch(settings, hour, now) {
    if (hour === undefined || !settings || settings.mode !== 'cycle') return undefined;
    return now - ((hour - settings.startHour + 24) % 24) * settings.duration / 24;
}
