export async function loadGameScene({ readScene, normalize, prepareSky, loadObject, manager, onProgress, concurrency = 8 }) {
    onProgress({ phase: 'scene', completed: 0, total: null });
    const raw = await readScene();
    const scene = normalize(raw);
    const total = scene.objects.length;
    const failures = [];
    const failedResources = new Set();
    let completed = 0;
    let next = 0;
    let reported = 0;
    let resumeAt = performance.now() + 8;
    let pause;

    function reportAssets() {
        if (completed === reported) return;
        reported = completed;
        onProgress({ phase: 'assets', completed, total });
    }

    function yieldToBrowser() {
        if (!pause) {
            reportAssets();
            pause = new Promise(resolve => setTimeout(() => {
                resumeAt = performance.now() + 8;
                pause = null;
                resolve();
            }, 0));
        }
        return pause;
    }

    const resourcesDone = new Promise(resolve => { manager.onLoad = resolve; });
    manager.onError = url => failedResources.add(url);
    manager.itemStart('scene initialization');
    onProgress({ phase: 'assets', completed, total });

    const sky = Promise.resolve().then(() => prepareSky(raw, scene)).catch(error => {
        failures.push({ name: 'sky', error });
    });
    async function worker() {
        while (next < total) {
            const index = next++;
            const item = scene.objects[index];
            try {
                await loadObject(item, manager, index);
            } catch (error) {
                failures.push({ name: item.name || item.mesh || 'asset', error });
            }
            completed++;
            if (performance.now() >= resumeAt) await yieldToBrowser();
        }
    }

    try {
        await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
        reportAssets();
        onProgress({ phase: 'finishing', completed, total });
        await sky;
    } finally {
        manager.itemEnd('scene initialization');
    }
    await resourcesDone;
    if (failures.length || failedResources.size) {
        const detail = failures.length ? failures[0].name : Array.from(failedResources)[0];
        throw new Error('Could not load ' + detail + '. Check the connection and try again.',
            failures.length ? { cause: failures[0].error } : undefined);
    }
    onProgress({ phase: 'ready', completed, total });
    return scene;
}
