export async function loadGameScene({ readScene, normalize, prepareSky, loadObject, manager, onProgress, concurrency = 8 }) {
    onProgress({ phase: 'scene', completed: 0, total: null });
    const raw = await readScene();
    const scene = normalize(raw);
    const total = scene.objects.length;
    const failures = [];
    const failedResources = new Set();
    let completed = 0;
    let next = 0;

    const resourcesDone = new Promise(resolve => { manager.onLoad = resolve; });
    manager.onError = url => failedResources.add(url);
    manager.itemStart('scene initialization');
    onProgress({ phase: 'assets', completed, total });

    const sky = Promise.resolve().then(() => prepareSky(raw, scene)).catch(error => {
        failures.push({ name: 'sky', error });
    });
    async function worker() {
        while (next < total) {
            const item = scene.objects[next++];
            try {
                await loadObject(item, manager);
            } catch (error) {
                failures.push({ name: item.name || item.mesh || 'asset', error });
            }
            completed++;
            onProgress({ phase: 'assets', completed, total });
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }

    try {
        await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
        onProgress({ phase: 'finishing', completed, total });
        await sky;
    } finally {
        manager.itemEnd('scene initialization');
    }
    await resourcesDone;
    if (failures.length || failedResources.size) {
        const detail = failures.length ? failures[0].name : Array.from(failedResources)[0];
        throw new Error('Could not load ' + detail + '. Check the connection and try again.');
    }
    onProgress({ phase: 'ready', completed, total });
    return scene;
}
