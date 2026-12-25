import { Ray, Vector3 } from 'three';

const surfaces = new Set(['dirt', 'stone', 'water', 'wood']);
const airborneGrace = 0.1;

export function normalizeFootstepSurface(value) {
    if (value === undefined) return undefined;
    if (!surfaces.has(value)) throw new Error('Invalid footstep surface.');
    return value;
}

export function footstepSurface(world, feet) {
    const origin = new Vector3(feet.x, feet.y + 0.2, feet.z);
    const hit = world.raycast(new Ray(origin, new Vector3(0, -1, 0)), 0.5);
    return hit?.object?.userData?.footstepSurface || 'dirt';
}

export class PlayerSounds {
    constructor(play) {
        this.play = play;
        this.reset();
    }

    reset() {
        this.distance = 0;
        this.grounded = null;
        this.jumped = false;
        this.airborneTime = 0;
        this.hasGrounded = false;
    }

    jump(surface) {
        this.play(surface, 'jump');
        this.jumped = true;
        this.distance = 0;
    }

    update({ grounded, distance, sprint, surface, delta = 0 }) {
        if (this.grounded === false && grounded) {
            if (this.jumped || (this.hasGrounded && this.airborneTime >= airborneGrace)) {
                this.play(surface(), 'land');
                this.distance = 0;
            }
            this.jumped = false;
        }
        if (grounded) {
            this.airborneTime = 0;
            this.hasGrounded = true;
        } else {
            this.airborneTime += delta;
        }
        if (this.jumped || (!grounded && this.airborneTime >= airborneGrace)) {
            this.distance = 0;
        } else if (grounded || this.hasGrounded) {
            this.distance += distance;
            const stride = sprint ? 24 : 16;
            if (grounded && this.distance >= stride) {
                this.distance %= stride;
                this.play(surface(), sprint ? 'run' : 'walk');
            }
        }
        this.grounded = grounded;
    }
}
