export function normalizeSceneFog(value) {
    if (value === undefined) return undefined;
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        !Number.isFinite(value.near) || value.near < 0 ||
        !Number.isFinite(value.far) || value.far <= value.near || value.far > 100000) {
        throw new Error('Invalid scene fog distances.');
    }
    return { near: value.near, far: value.far };
}

export function applySceneVisibility(scene, camera, fog, defaultDistance) {
    const settings = normalizeSceneFog(fog);
    scene.fog.near = settings ? settings.near : defaultDistance * 0.45;
    scene.fog.far = settings ? settings.far : defaultDistance - 20;
    camera.far = settings ? Math.max(defaultDistance, settings.far + 20) : defaultDistance;
    camera.updateProjectionMatrix();
}
