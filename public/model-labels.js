import { Box3, CanvasTexture, Group, LinearFilter, Matrix4, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

const font = '24px monospace';
function linesFor(context, text) {
    const lines = [];
    while (context.measureText(text).width > 480) {
        let end = text.length;
        while (end > 1 && context.measureText(text.slice(0, end)).width > 480) end--;
        const boundary = text.lastIndexOf('_', end - 1) + 1;
        if (boundary > end / 2) end = boundary;
        lines.push(text.slice(0, end));
        text = text.slice(end);
    }
    return [...lines, text];
}

export class ModelLabels {
    constructor(scene, createCanvas = () => document.createElement('canvas')) {
        this.createCanvas = createCanvas;
        this.entries = new Map();
        this.materials = new Map();
        this.root = new Group();
        this.root.name = 'Model labels';
        scene.add(this.root);
    }

    add(object, mesh = object.userData.mesh) {
        if (this.entries.has(object)) return;
        const text = mesh ? mesh.split(/[\\/]/).pop().replace(/\.[^.]+$/, '') : object.name;
        if (!text) return;
        if (!this.materials.has(text)) {
            const canvas = this.createCanvas(), context = canvas.getContext('2d');
            context.font = font;
            const lines = linesFor(context, text);
            canvas.width = Math.ceil(Math.max(...lines.map(line => context.measureText(line).width))) + 24;
            canvas.height = lines.length * 30 + 20;
            context.font = font;
            context.fillStyle = 'rgba(66, 78, 96, 0.88)';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.strokeStyle = '#9bacc4';
            context.strokeRect(0.5, 0.5, canvas.width - 1, canvas.height - 1);
            context.fillStyle = '#ffffff';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            lines.forEach((line, index) => context.fillText(line, canvas.width / 2, 25 + index * 30));
            const texture = new CanvasTexture(canvas);
            texture.colorSpace = SRGBColorSpace;
            texture.generateMipmaps = false;
            texture.minFilter = texture.magFilter = LinearFilter;
            const material = new SpriteMaterial({
                map: texture, transparent: true, depthWrite: false, toneMapped: false
            });
            this.materials.set(text, { material, count: 0, height: lines.length * 1.6 + 0.8 });
        }
        const shared = this.materials.get(text);
        shared.count++;
        const sprite = new Sprite(shared.material);
        sprite.name = 'Model label: ' + text;
        sprite.center.set(0.5, 0);
        sprite.scale.set(shared.height * shared.material.map.image.width / shared.material.map.image.height, shared.height, 1);
        sprite.raycast = () => {};
        this.root.add(sprite);
        const entry = { sprite, text, matrix: new Matrix4(), bounds: new Box3(), initialized: false };
        this.entries.set(object, entry);
        this.updateEntry(object, entry);
    }

    updateEntry(object, entry) {
        object.updateWorldMatrix(true, false);
        if (entry.initialized && entry.matrix.equals(object.matrixWorld)) return;
        entry.matrix.copy(object.matrixWorld);
        entry.initialized = true;
        entry.bounds.setFromObject(object);
        entry.sprite.visible = !entry.bounds.isEmpty();
        if (!entry.sprite.visible) return;
        entry.bounds.getCenter(entry.sprite.position);
        entry.sprite.position.y = entry.bounds.max.y + 3;
    }

    update() {
        for (const [object, entry] of this.entries) this.updateEntry(object, entry);
    }

    sync(objects) {
        const active = new Set(objects);
        for (const object of this.entries.keys()) if (!active.has(object)) this.remove(object);
        for (const object of objects) this.add(object);
        this.update();
    }

    remove(object) {
        const entry = this.entries.get(object);
        if (!entry) return;
        entry.sprite.removeFromParent();
        this.entries.delete(object);
        const shared = this.materials.get(entry.text);
        if (--shared.count === 0) {
            shared.material.map.dispose();
            shared.material.dispose();
            this.materials.delete(entry.text);
        }
    }

    dispose() {
        for (const object of this.entries.keys()) this.remove(object);
        this.root.removeFromParent();
    }
}
