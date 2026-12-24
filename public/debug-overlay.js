export class DebugOverlay {
    constructor(element) {
        this.element = element;
        this.metrics = [];
        this.fps = null;
        this.sampleStarted = null;
        this.frames = 0;
        this.lastUpdated = null;
        this.element.hidden = true;
        this.addMetric('FPS', () => this.fps === null ? '...' : this.fps.toFixed(0));
    }

    addMetric(label, read) {
        const document = this.element.ownerDocument;
        const row = document.createElement('div');
        const name = document.createElement('span');
        const value = document.createElement('span');
        name.textContent = label;
        row.append(name, value);
        this.element.append(row);
        this.metrics.push({ value, read });
    }

    handleKey(event) {
        if (event.code !== 'F3' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        if (event.target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
        event.preventDefault();
        if (event.repeat) return;
        this.element.hidden = !this.element.hidden;
        this.sampleStarted = null;
        this.lastUpdated = null;
        this.frames = 0;
        this.fps = null;
    }

    update(now) {
        if (this.element.hidden) return;
        let sampled = false;
        if (this.sampleStarted === null) {
            this.sampleStarted = now;
        } else {
            this.frames++;
            const elapsed = now - this.sampleStarted;
            if (elapsed >= 500) {
                this.fps = this.frames * 1000 / elapsed;
                this.frames = 0;
                this.sampleStarted = now;
                sampled = true;
            }
        }
        if (!sampled && this.lastUpdated !== null && now - this.lastUpdated < 250) return;
        this.lastUpdated = now;
        for (const metric of this.metrics) metric.value.textContent = metric.read();
    }
}
