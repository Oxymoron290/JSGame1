import { LoadingManager } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const references = new WeakMap();
const disposed = new WeakSet();

function resources(object) {
    const result = new Set();
    object.traverse(child => {
        if (child.geometry) result.add(child.geometry);
        if (child.skeleton) result.add(child.skeleton);
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials.filter(Boolean)) {
            result.add(material);
            for (const value of Object.values(material)) {
                if (value?.isTexture) result.add(value);
            }
        }
    });
    return result;
}

function retain(object) {
    for (const resource of resources(object)) {
        references.set(resource, (references.get(resource) || 0) + 1);
    }
}

export function disposeEditorObject(object) {
    if (disposed.has(object)) return;
    disposed.add(object);
    for (const resource of resources(object)) {
        const count = references.get(resource) || 1;
        if (count > 1) references.set(resource, count - 1);
        else {
            references.delete(resource);
            resource.dispose();
        }
    }
}

export class EditorAssetCache {
    constructor(loadAsset) {
        this.loadAsset = loadAsset;
        this.manager = new LoadingManager();
        this.entries = new Map();
        this.templates = new Set();
        this.closed = false;
    }

    get size() {
        return new Set(this.entries.values()).size;
    }

    async load(mesh, material) {
        if (this.closed) throw new Error('Editor asset cache is closed.');
        const key = JSON.stringify([mesh, material === undefined ? { automatic: true } : material]);
        if (!this.entries.has(key)) {
            const request = Promise.resolve().then(() => this.loadAsset(mesh, material, this.manager))
                .then(result => {
                    retain(result.object);
                    if (this.closed) {
                        disposeEditorObject(result.object);
                        throw new Error('Editor asset cache is closed.');
                    }
                    this.templates.add(result.object);
                    if (material === undefined) {
                        const resolvedKey = JSON.stringify([mesh, result.material]);
                        if (!this.entries.has(resolvedKey)) this.entries.set(resolvedKey, request);
                    }
                    return result;
                }).catch(error => {
                    this.entries.delete(key);
                    throw error;
                });
            this.entries.set(key, request);
        }
        const result = await this.entries.get(key);
        if (this.closed) throw new Error('Editor asset cache is closed.');
        const object = clone(result.object);
        const materials = new Map();
        object.traverse(child => {
            function copy(material) {
                if (!materials.has(material)) materials.set(material, material.clone());
                return materials.get(material);
            }
            if (Array.isArray(child.material)) child.material = child.material.map(copy);
            else if (child.material) child.material = copy(child.material);
        });
        retain(object);
        return { object, material: result.material };
    }

    dispose() {
        if (this.closed) return;
        this.closed = true;
        this.entries.clear();
        for (const template of this.templates) disposeEditorObject(template);
        this.templates.clear();
    }
}
