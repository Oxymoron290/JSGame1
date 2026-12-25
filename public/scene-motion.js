import { DataTexture, RepeatWrapping, RGBAFormat } from 'three';

export function normalizeMotion(value) {
    if (value === undefined) return undefined;
    if (!value || !['spin', 'flow'].includes(value.type) || !Number.isFinite(value.speed) ||
        Math.abs(value.speed) > 20 || (value.type === 'spin' && !['x', 'y', 'z'].includes(value.axis))) {
        throw new Error('Invalid scene motion.');
    }
    return value.type === 'spin' ? { type: value.type, axis: value.axis, speed: value.speed } :
        { type: value.type, speed: value.speed };
}

export function normalizeCollision(value) {
    if (value !== undefined && typeof value !== 'boolean') throw new Error('Scene collision must be a boolean.');
    return value;
}

export class SceneMotion {
    constructor(object, value, { cloneMaterials = true } = {}) {
        this.object = object;
        this.settings = normalizeMotion(value);
        this.elapsed = 0;
        this.materials = [];
        if (this.settings.type !== 'flow') return;
        const width = 32, height = 64, data = new Uint8Array(width * height * 4);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const shade = Math.round(210 + 45 * Math.pow(Math.max(0,
                    Math.sin(y * Math.PI / 8 + Math.sin(x * Math.PI / 16))), 8));
                data.set([shade, shade, 255, 255], (y * width + x) * 4);
            }
        }
        this.texture = new DataTexture(data, width, height, RGBAFormat);
        this.texture.wrapS = this.texture.wrapT = RepeatWrapping;
        this.texture.repeat.set(2, 8);
        this.texture.needsUpdate = true;
        const clones = new Map();
        object.traverse(child => {
            if (!child.isMesh) return;
            const original = Array.isArray(child.material) ? child.material : [child.material];
            const materials = original.map(material => {
                if (!clones.has(material)) {
                    const clone = cloneMaterials ? material.clone() : material;
                    clone.map = this.texture;
                    clone.needsUpdate = true;
                    clones.set(material, clone);
                    this.materials.push(clone);
                }
                return clones.get(material);
            });
            child.material = Array.isArray(child.material) ? materials : materials[0];
        });
    }

    update(delta) {
        if (!Number.isFinite(delta) || delta < 0) throw new Error('Motion delta must be finite and nonnegative.');
        this.elapsed += delta;
        if (this.settings.type === 'spin') {
            this.object.rotation[this.settings.axis] += delta * this.settings.speed;
        } else {
            this.texture.offset.y = ((this.elapsed * this.settings.speed) % 1 + 1) % 1;
        }
    }

    dispose() {
        // Materials and textures are released by the level/editor resource owner.
        this.materials = [];
        this.texture = null;
    }
}
