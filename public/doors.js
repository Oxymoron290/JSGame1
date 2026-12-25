import { Group, Ray, Vector3 } from 'three';

export function normalizeDoor(value) {
    if (value === undefined) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid door settings.');
    const door = {
        interactable: value.interactable === undefined ? false : value.interactable,
        initiallyOpen: value.initiallyOpen === undefined ? false : value.initiallyOpen,
        openAngle: value.openAngle === undefined ? Math.PI / 2 : value.openAngle,
        sound: value.sound === undefined ? 'door' : value.sound,
        hinge: { x: 0, y: 0, z: 0, ...value.hinge }
    };
    if (typeof door.interactable !== 'boolean' || typeof door.initiallyOpen !== 'boolean' ||
        !Number.isFinite(door.openAngle) || Math.abs(door.openAngle) < 0.01 || Math.abs(door.openAngle) > Math.PI ||
        !['door', 'gate', 'portcullis'].includes(door.sound) ||
        (value.hinge !== undefined && (!value.hinge || typeof value.hinge !== 'object' || Array.isArray(value.hinge))) ||
        !['x', 'y', 'z'].every(axis => Number.isFinite(door.hinge[axis]))) {
        throw new Error('Invalid door settings.');
    }
    return door;
}

export class Door {
    constructor(object, settings, world) {
        this.object = object;
        this.settings = normalizeDoor(settings);
        this.world = world;
        this.targetOpen = this.settings.initiallyOpen;
        this.blocked = false;
        this.pivot = new Group();
        this.pivot.position.copy(this.settings.hinge);
        for (const child of [...object.children]) {
            this.pivot.add(child);
            child.position.sub(this.pivot.position);
        }
        object.add(this.pivot);
        object.userData.door = this.settings;
        this.pivot.rotation.y = this.targetOpen ? this.settings.openAngle : 0;
    }

    open() {
        if (!this.settings.interactable || this.targetOpen) return false;
        this.targetOpen = true;
        this.blocked = false;
        return true;
    }

    close() {
        if (!this.settings.interactable || !this.targetOpen) return false;
        this.targetOpen = false;
        this.blocked = false;
        return true;
    }

    get moving() {
        return Math.abs(this.pivot.rotation.y - (this.targetOpen ? this.settings.openAngle : 0)) > 1e-8;
    }

    update(delta, capsule) {
        if (!this.moving || delta <= 0) return;
        const remaining = (this.targetOpen ? this.settings.openAngle : 0) - this.pivot.rotation.y;
        const change = Math.sign(remaining) * Math.min(Math.abs(remaining), Math.abs(this.settings.openAngle) * delta / 0.35);
        // Small angular steps prevent the swinging leaf from passing through the player.
        const steps = Math.ceil(Math.abs(change) / (Math.PI / 90));
        this.blocked = false;
        for (let i = 0; i < steps; i++) {
            const previous = this.pivot.rotation.y;
            this.pivot.rotation.y += change / steps;
            this.world.update(this.object);
            const contact = capsule && this.world.entries.get(this.object)?.capsuleIntersect(capsule);
            if (contact && contact.depth > 0.0001) {
                this.pivot.rotation.y = previous;
                this.world.update(this.object);
                this.blocked = true;
                break;
            }
        }
    }
}

export class DoorInteractions {
    constructor(world, prompt, range = 12, onSound = () => {}) {
        this.world = world;
        this.prompt = prompt;
        this.range = range;
        this.onSound = onSound;
        this.doors = new Map();
        this.moving = new Set();
        this.ray = new Ray();
    }

    add(object, settings) {
        const door = new Door(object, settings, this.world);
        this.doors.set(object, door);
        return door;
    }

    openDoor(object) {
        const door = this.doors.get(object);
        if (!door?.open()) return false;
        this.moving.add(door);
        this.playSound(door, 'open');
        return true;
    }

    closeDoor(object) {
        const door = this.doors.get(object);
        if (!door?.close()) return false;
        this.moving.add(door);
        this.playSound(door, 'close');
        return true;
    }

    playSound(door, action) {
        if (typeof this.onSound !== 'function') return;
        const position = door.object.getWorldPosition(new Vector3());
        this.onSound(door.settings.sound, action, position);
    }

    findTarget(camera) {
        camera.getWorldPosition(this.ray.origin);
        camera.getWorldDirection(this.ray.direction);
        const hit = this.world.raycast(this.ray, this.range);
        const door = hit && this.doors.get(hit.object);
        return door?.settings.interactable ? door : null;
    }

    handleKey(event, camera, playing) {
        if (!playing || event.code !== 'KeyE' || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
            event.target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
        const door = this.findTarget(camera);
        if (!door) return false;
        event.preventDefault();
        return door.targetOpen ? this.closeDoor(door.object) : this.openDoor(door.object);
    }

    update(delta, camera, playing, capsule) {
        if (playing) {
            for (const door of this.moving) {
                door.update(delta, capsule);
                if (!door.moving) this.moving.delete(door);
            }
        }
        const door = playing && this.findTarget(camera);
        this.prompt.hidden = !door;
        if (door) {
            const text = '[E] ' + (door.targetOpen ? 'Close door' : 'Open door') +
                (door.blocked ? ' - blocked: move clear' : '');
            if (this.prompt.textContent !== text) this.prompt.textContent = text;
        }
    }
}
