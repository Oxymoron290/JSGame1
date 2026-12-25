import { AnimationMixer, Group, LoadingManager, LoopRepeat, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

function vector(value) {
    return value && ['x', 'y', 'z'].every(axis => Number.isFinite(value[axis]));
}

function path(value, directory, extension = '.json') {
    return typeof value === 'string' && value.startsWith(directory + '/') && value.endsWith(extension) &&
        !/[\\?#:]/.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..');
}

function positive(value) { return Number.isFinite(value) && value > 0; }
function angleDifference(a, b) { return Math.atan2(Math.sin(b - a), Math.cos(b - a)); }

export function normalizeNPC(value) {
    if (!value || typeof value.id !== 'string' || !value.id.trim() ||
        typeof value.name !== 'string' || !value.name.trim() ||
        !path(value.model, 'assets', '.glb') || !vector(value.position) ||
        !positive(value.scale) || !vector(value.modelOffset) || !Number.isFinite(value.modelYaw) ||
        !value.animation || typeof value.animation.clip !== 'string' || !value.animation.clip.trim() ||
        !positive(value.animation.playbackRate)) throw new Error('Invalid NPC model, transform, or animation configuration.');
    const ai = value.ai;
    if (!ai || ai.type !== 'patrol' || ai.mode !== 'ping-pong' || !path(ai.route, 'routes') ||
        !positive(ai.speed) || !positive(ai.turnDuration)) throw new Error('Invalid NPC patrol configuration.');
    if (value.material !== undefined && (!value.material ||
        !['roughness', 'metalness'].every(key => Number.isFinite(value.material[key]) &&
            value.material[key] >= 0 && value.material[key] <= 1))) {
        throw new Error('NPC material roughness and metalness must be between 0 and 1.');
    }
    return {
        id: value.id, name: value.name, model: value.model, position: { ...value.position },
        scale: value.scale, modelOffset: { ...value.modelOffset }, modelYaw: value.modelYaw,
        material: value.material === undefined ? undefined :
            { roughness: value.material.roughness, metalness: value.material.metalness },
        animation: { clip: value.animation.clip, playbackRate: value.animation.playbackRate },
        ai: { type: ai.type, mode: ai.mode, route: ai.route, speed: ai.speed, turnDuration: ai.turnDuration }
    };
}

export class PatrolRoute {
    constructor(value) {
        if (!value || !Array.isArray(value.points) || value.points.length < 2 ||
            !value.points.every(vector)) throw new Error('NPC route requires at least two finite world-space points.');
        this.points = value.points.map(p => new Vector3(p.x, p.y, p.z));
        this.distances = [0];
        for (let i = 1; i < this.points.length; i++) {
            const a = this.points[i - 1], b = this.points[i];
            if (Math.hypot(b.x - a.x, b.z - a.z) < 1e-6) throw new Error('NPC route contains duplicate or vertical-only segments.');
            this.distances.push(this.distances[i - 1] + a.distanceTo(b));
        }
        this.length = this.distances.at(-1);
        if (!positive(this.length)) throw new Error('Invalid NPC route length.');
        this.headings = this.points.map((point, index) => {
            const a = this.points[Math.max(0, index - 1)];
            const b = this.points[Math.min(this.points.length - 1, index + 1)];
            return Math.atan2(b.x - a.x, b.z - a.z);
        });
    }

    sample(distance, target) {
        const d = Math.max(0, Math.min(this.length, distance));
        let low = 0, high = this.points.length - 1;
        while (low + 1 < high) {
            const middle = (low + high) >>> 1;
            if (this.distances[middle] <= d) low = middle; else high = middle;
        }
        const t = (d - this.distances[low]) / (this.distances[high] - this.distances[low]);
        target.copy(this.points[low]).lerp(this.points[high], t);
        return this.headings[low] + angleDifference(this.headings[low], this.headings[high]) * t;
    }
}

export class RoutePatrol {
    constructor(route, speed, turnDuration) {
        if (!positive(speed) || !positive(turnDuration)) throw new Error('Invalid NPC patrol timing.');
        this.route = route;
        this.travelTime = route.length / speed;
        this.turnDuration = turnDuration;
        this.period = 2 * (this.travelTime + turnDuration);
        if (!positive(this.period)) throw new Error('Invalid NPC patrol duration.');
        this.time = 0;
        this.position = new Vector3();
        this.update(0);
    }

    update(delta) {
        if (!Number.isFinite(delta) || delta < 0) throw new Error('NPC delta must be finite and nonnegative.');
        this.time += delta;
        const t = this.time % this.period, travel = this.travelTime, turn = this.turnDuration;
        this.turning = t >= travel && t < travel + turn || t >= 2 * travel + turn;
        this.direction = t < travel + turn ? 1 : -1;
        if (t < travel) this.distance = t / travel * this.route.length;
        else if (t < travel + turn) this.distance = this.route.length;
        else if (t < 2 * travel + turn) this.distance = (1 - (t - travel - turn) / travel) * this.route.length;
        else this.distance = 0;
        this.heading = this.route.sample(this.distance, this.position);
        if (this.direction < 0) this.heading += Math.PI;
        if (this.turning) {
            const phase = this.direction > 0 ? (t - travel) / turn : (t - 2 * travel - turn) / turn;
            this.heading += Math.PI * phase * phase * (3 - 2 * phase);
        }
    }
}

function disposeSkeletons(object) {
    const skeletons = new Set();
    object?.traverse(child => { if (child.skeleton) skeletons.add(child.skeleton); });
    for (const skeleton of skeletons) skeleton.dispose();
}

function disposeTemplates(templates) {
    const resources = new Set();
    for (const object of templates) object.traverse(child => {
        if (child.geometry) resources.add(child.geometry);
        if (child.skeleton) resources.add(child.skeleton);
        for (const material of (Array.isArray(child.material) ? child.material : [child.material]).filter(Boolean)) {
            resources.add(material);
            for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
        }
    });
    for (const resource of resources) resource.dispose();
}

export class NPCActor {
    constructor(template, definition, route) {
        this.settings = normalizeNPC(definition);
        const clip = template.animations.find(item => item.name === this.settings.animation.clip);
        if (!clip || !positive(clip.duration)) throw new Error('Missing or empty NPC animation clip: ' + this.settings.animation.clip);
        if (route.points[0].distanceTo(new Vector3().copy(this.settings.position)) > 0.001) {
            throw new Error('NPC spawn must match the first point of its patrol route.');
        }
        this.patrol = new RoutePatrol(route, this.settings.ai.speed, this.settings.ai.turnDuration);
        this.footstepDistance = 0;
        this.root = new Group();
        this.root.name = this.settings.name;
        this.root.userData.npcId = this.settings.id;
        this.model = clone(template);
        this.root.add(this.model);
        this.model.scale.multiplyScalar(this.settings.scale);
        this.model.position.add(new Vector3().copy(this.settings.modelOffset));
        this.model.rotation.y += this.settings.modelYaw;
        this.materials = new Map();
        try {
            if (this.settings.material) this.model.traverse(child => {
                const copy = material => {
                    if (!material?.isMeshStandardMaterial) return material;
                    if (!this.materials.has(material)) {
                        const local = material.clone();
                        Object.assign(local, this.settings.material);
                        this.materials.set(material, local);
                    }
                    return this.materials.get(material);
                };
                if (Array.isArray(child.material)) child.material = child.material.map(copy);
                else if (child.material) child.material = copy(child.material);
            });
            this.mixer = new AnimationMixer(this.model);
            this.action = this.mixer.clipAction(clip).setLoop(LoopRepeat, Infinity).play();
            const bounds = new Map();
            for (let i = 0; i <= 16; i++) {
                this.mixer.setTime(clip.duration * i / 16);
                this.root.updateMatrixWorld(true);
                this.model.traverse(child => {
                    if (!child.isSkinnedMesh) return;
                    child.computeBoundingSphere();
                    if (!bounds.has(child)) bounds.set(child, child.boundingSphere.clone());
                    else bounds.get(child).union(child.boundingSphere);
                });
            }
            for (const [mesh, sphere] of bounds) {
                sphere.radius *= 1.1;
                mesh.boundingSphere = sphere;
            }
            this.mixer.setTime(0);
            this.update(0);
        } catch (error) {
            this.dispose();
            throw error;
        }
    }

    update(delta, onFootstep) {
        if (this.disposed) return;
        const previous = this.patrol.position.clone();
        this.patrol.update(delta);
        this.root.position.copy(this.patrol.position);
        this.root.rotation.y = this.patrol.heading;
        this.mixer.update(delta * this.settings.animation.playbackRate);
        this.footstepDistance += Math.hypot(this.patrol.position.x - previous.x, this.patrol.position.z - previous.z);
        if (this.footstepDistance >= 6) {
            this.footstepDistance %= 6;
            if (onFootstep) onFootstep(this.root.position);
        }
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.mixer?.stopAllAction();
        this.mixer?.uncacheRoot(this.model);
        this.root.removeFromParent();
        disposeSkeletons(this.model);
        for (const material of this.materials.values()) material.dispose();
        this.materials.clear();
    }
}

async function fetchJSON(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
}

export class NPCSystem {
    constructor() {
        this.actors = [];
        this.templates = new Set();
    }

    static async load(scenePath, { loadAsset, readJSON = fetchJSON, onProgress = () => {} }) {
        const system = new NPCSystem(), json = new Map(), models = new Map(), routes = new Map();
        const manager = new LoadingManager(), failures = new Set();
        let ended = false;
        const resourcesDone = new Promise(resolve => { manager.onLoad = resolve; });
        manager.onError = url => failures.add(url);
        function read(url) {
            if (!json.has(url)) json.set(url, Promise.resolve().then(() => readJSON(url)).catch(error => {
                throw new Error('Could not load NPC data ' + url + ': ' + error.message, { cause: error });
            }));
            return json.get(url);
        }
        manager.itemStart('NPC initialization');
        try {
            const manifest = await read('npcs/manifest.json');
            if (!manifest || !manifest.scenes || Array.isArray(manifest.scenes) || typeof manifest.scenes !== 'object' ||
                !Object.entries(manifest.scenes).every(([scene, files]) => path(scene, 'entities') &&
                    Array.isArray(files) && files.every(file => path(file, 'npcs')) && new Set(files).size === files.length)) {
                throw new Error('Invalid NPC scene manifest.');
            }
            const files = Object.hasOwn(manifest.scenes, scenePath) ? manifest.scenes[scenePath] : [];
            const ids = new Set();
            onProgress(0, files.length);
            for (const file of files) {
                const definition = normalizeNPC(await read(file));
                if (ids.has(definition.id)) throw new Error('Duplicate NPC ID: ' + definition.id);
                ids.add(definition.id);
                if (!routes.has(definition.ai.route)) routes.set(definition.ai.route, new PatrolRoute(await read(definition.ai.route)));
                if (!models.has(definition.model)) {
                    const result = await loadAsset(definition.model, '', manager);
                    system.templates.add(result.object);
                    models.set(definition.model, result.object);
                }
                system.actors.push(new NPCActor(models.get(definition.model), definition, routes.get(definition.ai.route)));
                onProgress(system.actors.length, files.length);
            }
            manager.itemEnd('NPC initialization');
            ended = true;
            await resourcesDone;
            if (failures.size) throw new Error('Could not load NPC resource: ' + [...failures][0]);
            return system;
        } catch (error) {
            if (!ended) manager.itemEnd('NPC initialization');
            await resourcesDone;
            system.dispose();
            throw error;
        }
    }

    attach(scene) { for (const actor of this.actors) scene.add(actor.root); }
    update(delta, onFootstep) { for (const actor of this.actors) actor.update(delta, onFootstep); }

    dispose() {
        for (const actor of this.actors) actor.dispose();
        this.actors.length = 0;
        disposeTemplates(this.templates);
        this.templates.clear();
    }
}
