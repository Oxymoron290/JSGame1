import { AnimationMixer, Group, LoopOnce } from 'three';

export function normalizeAnimation(value) {
    if (value === undefined) return undefined;
    if (!value || !Array.isArray(value.sequence) || !value.sequence.length || value.sequence.length > 64 ||
        !value.sequence.every(name => typeof name === 'string' && name.trim())) {
        throw new Error('Animation requires a sequence of clip names.');
    }
    const result = { sequence: value.sequence.slice() };
    if (value.bank !== undefined) {
        const bank = value.bank;
        if (!bank || !value.sequence.includes(bank.clip) || !Number.isFinite(bank.angle) ||
            bank.angle <= 0 || bank.angle > Math.PI / 4 ||
            !Number.isFinite(bank.duration) || bank.duration <= 0) throw new Error('Invalid animation banking settings.');
        result.bank = { clip: bank.clip, angle: bank.angle, duration: bank.duration };
    }
    return result;
}

export class SceneAnimation {
    constructor(object, settings) {
        this.settings = normalizeAnimation(settings);
        this.clips = this.settings.sequence.map(name => {
            const clip = object.animations.find(item => item.name === name);
            if (!clip || !Number.isFinite(clip.duration) || clip.duration <= 0) {
                throw new Error('Missing or empty animation clip: ' + name);
            }
            return clip;
        });
        this.object = object;
        this.root = new Group();
        this.motion = new Group();
        this.root.add(this.motion);
        this.motion.add(object);
        this.mixer = new AnimationMixer(object);
        this.index = 0;
        this.cycle = 0;
        this.elapsed = 0;
        this.bankSlots = this.settings.sequence.flatMap((name, index) =>
            name === this.settings.bank?.clip ? [index] : []);
        this.play();
        this.mixer.update(0);
    }

    get clip() { return this.clips[this.index]; }

    play() {
        const previous = this.action;
        const action = this.mixer.clipAction(this.clip);
        action.reset().setLoop(LoopOnce, 1).setEffectiveTimeScale(1).setEffectiveWeight(1);
        action.clampWhenFinished = true;
        action.play();
        if (previous && previous !== action) previous.crossFadeTo(action, Math.min(0.12, this.clip.duration / 4), false);
        this.action = action;
    }

    update(delta) {
        if (!Number.isFinite(delta) || delta < 0) throw new Error('Animation delta must be finite and nonnegative.');
        let remaining = delta;
        while (remaining > 0) {
            const step = Math.min(remaining, this.clip.duration - this.elapsed);
            this.mixer.update(step);
            this.elapsed += step;
            remaining -= step;
            if (this.elapsed >= this.clip.duration) {
                this.index++;
                if (this.index === this.clips.length) { this.index = 0; this.cycle++; }
                this.elapsed = 0;
                this.play();
                this.mixer.update(0);
            }
        }
        let roll = 0;
        const bank = this.settings.bank;
        if (bank && this.index === this.bankSlots[this.cycle % this.bankSlots.length]) {
            const duration = Math.min(bank.duration, this.clip.duration * 0.3);
            const start = (this.clip.duration - duration) / 2;
            const phase = (this.elapsed - start) / duration;
            if (phase > 0 && phase < 1) {
                roll = Math.sin(phase * Math.PI) ** 2 * bank.angle * (this.cycle % 2 ? -1 : 1);
            }
        }
        this.motion.rotation.z = roll;
    }

    dispose() {
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(this.object);
    }
}
