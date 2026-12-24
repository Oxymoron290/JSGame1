import { Box3, DynamicDrawUsage, Frustum, InstancedMesh, Matrix4, Sphere, Vector3 } from 'three';

const batchData = new WeakMap();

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
        if (!render.geometry.boundingSphere) render.geometry.computeBoundingSphere();
        batchData.set(batch, {
            matrices: batch.instanceMatrix.array.slice(),
            spheres: meshes.map(mesh => {
                const sphere = render.geometry.boundingSphere.clone().applyMatrix4(mesh.matrixWorld);
                sphere.radius += 0.01;
                return sphere;
            }),
            indices: Uint32Array.from(meshes, (_, index) => index)
        });
        scene.add(batch);
        instances += meshes.length;
    }
    return instances;
}

export class StaticBatchVisibility {
    constructor(scene) {
        this.batches = scene.children.filter(object => batchData.has(object));
        this.frustum = new Frustum();
        this.projection = new Matrix4();
        this.previousProjection = null;
        this.sphere = new Sphere();
        this.visibleInstances = 0;
        for (const batch of this.batches) {
            batch.updateWorldMatrix(true, false);
            batch.matrixAutoUpdate = false;
            batch.matrixWorldAutoUpdate = false;
            batch.instanceMatrix.setUsage(DynamicDrawUsage);
        }
    }

    update(camera) {
        camera.updateWorldMatrix(true, false);
        this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        if (this.previousProjection?.equals(this.projection)) return;
        if (!this.previousProjection) this.previousProjection = new Matrix4();
        this.previousProjection.copy(this.projection);
        this.frustum.setFromProjectionMatrix(this.projection, camera.coordinateSystem, camera.reversedDepth);
        this.visibleInstances = 0;
        for (const batch of this.batches) {
            const data = batchData.get(batch);
            let count = 0, changed = false;
            for (let index = 0; index < data.spheres.length; index++) {
                this.sphere.copy(data.spheres[index]).applyMatrix4(batch.matrixWorld);
                if (!this.frustum.intersectsSphere(this.sphere)) continue;
                if (data.indices[count] !== index) {
                    batch.instanceMatrix.array.set(data.matrices.subarray(index * 16, index * 16 + 16), count * 16);
                    data.indices[count] = index;
                    changed = true;
                }
                count++;
            }
            batch.count = count;
            batch.visible = count > 0;
            this.visibleInstances += count;
            if (changed) {
                batch.instanceMatrix.clearUpdateRanges();
                batch.instanceMatrix.addUpdateRange(0, count * 16);
                batch.instanceMatrix.needsUpdate = true;
            }
        }
    }
}
