import { BoxGeometry, Color, Mesh, MeshBasicMaterial, PointLight, Vector3 } from 'three';

const LANTERN_CENTER = new Vector3(0.002132575, 0.56362623, 0);
const GLOW_COLOR = new Color(0xffd18c);
const FADE_SECONDS = 0.5;

export class StreetLampLights {
    constructor(scene, maxLights = 8) {
        this.scene = scene;
        this.sources = new Map();
        this.registered = new WeakSet();
        this.cameraPosition = new Vector3();
        this.scale = new Vector3();
        this.updatedAt = null;
        this.lights = Array.from({ length: maxLights }, (_, index) => {
            const light = new PointLight(0xffc477, 0, 45, 2);
            light.name = 'Street lamp light ' + (index + 1);
            scene.add(light);
            return light;
        });
        this.slots = this.lights.map(light => ({ light, source: null, fade: 0 }));
    }

    register(object, mesh) {
        if (!/(?:^|\/)FertileSoil\/modular_village\/Prop_Lamp_Street\.obj$/i.test(mesh) ||
            this.registered.has(object)) return false;
        this.registered.add(object);
        // Cover the inset lantern panels, leaving the iron frame exposed.
        const glow = new Mesh(
            new BoxGeometry(0.2046, 0.176, 0.2046),
            new MeshBasicMaterial({ color: 0xffd18c, toneMapped: false })
        );
        glow.name = 'Lantern glow';
        glow.position.copy(LANTERN_CENTER);
        object.add(glow);

        const source = { object, glow, position: new Vector3(), scale: 1, distanceSquared: 0 };
        object.addEventListener('added', () => {
            if (object.parent === this.scene) this.sources.set(object, source);
        });
        object.addEventListener('removed', () => { this.sources.delete(object); });
        if (object.parent === this.scene) this.sources.set(object, source);
        return true;
    }

    update(camera, nightFactor = 1, now = performance.now() / 1000) {
        const delta = this.updatedAt === null ? 0 : Math.max(0, Math.min(0.1, now - this.updatedAt));
        this.updatedAt = now;
        const step = delta / FADE_SECONDS;
        camera.getWorldPosition(this.cameraPosition);
        const strength = Math.max(0, Math.min(1, nightFactor));
        const candidates = [];
        for (const source of this.sources.values()) {
            source.glow.visible = strength > 0;
            source.glow.material.color.copy(GLOW_COLOR).multiplyScalar(strength);
            if (!source.object.visible) continue;
            source.object.updateWorldMatrix(true, false);
            source.position.copy(LANTERN_CENTER).applyMatrix4(source.object.matrixWorld);
            this.scale.setFromMatrixScale(source.object.matrixWorld);
            source.scale = Math.max(this.scale.x, this.scale.y, this.scale.z) / 9;
            source.distanceSquared = source.position.distanceToSquared(this.cameraPosition);
            candidates.push(source);
        }
        const held = new Set(this.slots.map(slot => slot.source));
        // A small preference for active lamps prevents churn near selection boundaries.
        const priority = source => source.distanceSquared * (held.has(source) ? 0.81 : 1);
        candidates.sort((a, b) => priority(a) - priority(b));
        const desired = candidates.slice(0, this.lights.length);
        const selected = new Set(desired);
        const available = new Set(candidates);
        for (const slot of this.slots) {
            if (!available.has(slot.source)) {
                slot.source = null;
                slot.fade = 0;
            }
            if (!slot.source) continue;
            slot.fade = selected.has(slot.source) ? Math.min(1, slot.fade + step) : Math.max(0, slot.fade - step);
            if (slot.fade === 0 && !selected.has(slot.source)) slot.source = null;
        }
        const assigned = new Set(this.slots.map(slot => slot.source));
        for (const slot of this.slots) {
            if (slot.source) continue;
            const source = desired.find(candidate => !assigned.has(candidate));
            if (!source) continue;
            slot.source = source;
            slot.fade = 0;
            assigned.add(source);
        }
        // Keep the light count fixed so moving around does not recompile scene shaders.
        this.slots.forEach(({ light, source, fade }) => {
            const eased = fade * fade * (3 - 2 * fade);
            light.intensity = source ? 900 * source.scale * source.scale * strength * eased : 0;
            if (!source) return;
            this.scene.worldToLocal(light.position.copy(source.position));
            light.distance = 45 * source.scale;
        });
    }
}
