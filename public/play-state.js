export class PlayState {
    constructor() {
        this.locked = false;
        this.resumed = false;
        this.hasCaptured = false;
    }

    lock() {
        this.locked = true;
        this.resumed = false;
        this.hasCaptured = true;
    }

    unlock() {
        this.locked = false;
        this.resumed = false;
    }

    resume() {
        if (!this.hasCaptured || this.locked) return false;
        this.resumed = true;
        return true;
    }

    pause() {
        this.resumed = false;
    }

    get playing() {
        return this.locked || this.resumed;
    }
}
