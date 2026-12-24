import { Box3, InstancedMesh, Vector3 } from 'three';

function compactMaterials(source) {
    const groups = new Map();
    const original = source.geometry;
    for (const group of original.groups) {
        const material = source.material[group.materialIndex];
        if (!groups.has(material.uuid)) groups.set(material.uuid, { material, indices: [] });
        const indices = groups.get(material.uuid).indices;
        const start = Math.max(group.start, original.drawRange.start);
        const end = Math.min(group.start + group.count, original.drawRange.start + original.drawRange.count);
        for (let i = start; i < end; i++) indices.push(original.index ? original.index.getX(i) : i);
    }
    if (groups.size === original.groups.length) return source;
    const geometry = original.clone();
    geometry.clearGroups();
    const indices = [], material = [];
    for (const group of groups.values()) {
        const start = indices.length;
        for (const index of group.indices) indices.push(index);
        geometry.addGroup(start, group.indices.length, material.length);
        material.push(group.material);
    }
    geometry.setIndex(indices);
    geometry.setDrawRange(0, indices.length);
    return { geometry, material };
}

export function batchStaticAssets(scene, roots, cellSize = 256) {
    scene.updateMatrixWorld(true);
    const groups = new Map();
    const center = new Vector3();
    for (const root of roots) {
        root.traverse(mesh => {
            if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.morphTargetInfluences ||
                !mesh.visible || mesh.matrixWorld.determinant() <= 0) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            if (materials.some(material => material.transparent)) return;
            new Box3().setFromObject(mesh).getCenter(center);
            const key = [Math.floor(center.x / cellSize), Math.floor(center.z / cellSize), mesh.geometry.uuid,
                ...materials.map(material => material.uuid), mesh.castShadow, mesh.receiveShadow,
                mesh.renderOrder, mesh.layers.mask].join(',');
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(mesh);
        });
    }
    let instances = 0;
    const compacted = new Map();
    for (const meshes of groups.values()) {
        if (meshes.length < 2) continue;
        const source = meshes[0];
        let render = source;
        if (Array.isArray(source.material) && source.geometry.groups.length > 1) {
            const key = source.geometry.uuid + ':' + source.material.map(material => material.uuid).join(',');
            if (!compacted.has(key)) compacted.set(key, compactMaterials(source));
            render = compacted.get(key);
        }
        const batch = new InstancedMesh(render.geometry, render.material, meshes.length);
        batch.castShadow = source.castShadow;
        batch.receiveShadow = source.receiveShadow;
        batch.renderOrder = source.renderOrder;
        batch.layers.mask = source.layers.mask;
        meshes.forEach((mesh, index) => {
            batch.setMatrixAt(index, mesh.matrixWorld);
            mesh.visible = false;
        });
        batch.instanceMatrix.needsUpdate = true;
        batch.computeBoundingSphere();
        scene.add(batch);
        instances += meshes.length;
    }
    return instances;
}
