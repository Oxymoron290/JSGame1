export class SceneResources {
    constructor() { this.templates = new Set(); }

    track(object) { this.templates.add(object); return object; }

    dispose(scene) {
        const resources = new Set(), instances = new Set();
        const collect = object => object.traverse(child => {
            if (child.isInstancedMesh) instances.add(child);
            if (child.geometry) resources.add(child.geometry);
            if (child.skeleton) resources.add(child.skeleton);
            for (const material of (Array.isArray(child.material) ? child.material : [child.material]).filter(Boolean)) {
                resources.add(material);
                for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
            }
        });
        if (scene) collect(scene);
        for (const template of this.templates) collect(template);
        for (const instance of instances) instance.dispose();
        for (const resource of resources) resource.dispose();
        scene?.clear();
        this.templates.clear();
    }
}
