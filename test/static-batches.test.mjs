import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';
import { batchStaticAssets, StaticBatchVisibility } from '../public/static-batches.js';

test('batches repeated static meshes by cell and preserves their complete world transforms', () => {
    const scene = new Scene();
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial();
    const roots = [1, 8, 300].map(x => {
        const root = new Group();
        root.position.set(x, 2, 3);
        root.rotation.y = x / 10;
        root.scale.setScalar(2);
        const mesh = new Mesh(geometry, material);
        mesh.position.y = 4;
        root.add(mesh);
        scene.add(root);
        return root;
    });
    scene.updateMatrixWorld(true);
    const matrices = roots.map(root => root.children[0].matrixWorld.clone());
    assert.equal(batchStaticAssets(scene, roots), 2);
    const batches = scene.children.filter(object => object.isInstancedMesh);
    assert.equal(batches.length, 1);
    assert.equal(roots[0].children[0].visible, false);
    assert.equal(roots[2].children[0].visible, true);
    const matrix = new Matrix4();
    for (let i = 0; i < 2; i++) {
        batches[0].getMatrixAt(i, matrix);
        assert.ok(matrix.elements.every((value, j) => Math.abs(value - matrices[i].elements[j]) < 0.00001));
        const center = new Vector3().setFromMatrixPosition(matrix);
        assert.ok(batches[0].boundingSphere.containsPoint(center));
    }
});

test('keeps transparent meshes and different materials out of a shared batch', () => {
    const scene = new Scene();
    const geometry = new BoxGeometry();
    const roots = [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial({ transparent: true })]
        .map(material => {
            const mesh = new Mesh(geometry, material);
            scene.add(mesh);
            return mesh;
        });

    assert.equal(batchStaticAssets(scene, roots), 0);
    assert.ok(roots.every(mesh => mesh.visible));
});

test('coalesces repeated opaque material groups without changing triangles or the source geometry', () => {
    const scene = new Scene();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([
        0, 0, 0, 1, 0, 0, 0, 1, 0,
        2, 0, 0, 3, 0, 0, 2, 1, 0,
        4, 0, 0, 5, 0, 0, 4, 1, 0
    ], 3));
    geometry.addGroup(0, 3, 0);
    geometry.addGroup(3, 3, 1);
    geometry.addGroup(6, 3, 2);
    const a = new MeshBasicMaterial(), b = new MeshBasicMaterial();
    const meshes = [0, 10].map(x => {
        const mesh = new Mesh(geometry, [a, b, a]);
        mesh.position.x = x;
        scene.add(mesh);
        return mesh;
    });
    batchStaticAssets(scene, meshes);
    const batch = scene.children.find(object => object.isInstancedMesh);
    assert.equal(batch.geometry.groups.length, 2);
    assert.deepEqual(batch.material, [a, b]);
    assert.deepEqual(Array.from(batch.geometry.index.array), [0, 1, 2, 6, 7, 8, 3, 4, 5]);
    assert.equal(geometry.groups.length, 3);
    assert.equal(geometry.index, null, 'collision and editor geometry must remain unchanged');
});

test('culls individual instances behind the camera and beyond its far plane, restoring them as the view changes', () => {
    for (const coordinateSystem of [WebGLCoordinateSystem, WebGPUCoordinateSystem]) {
        const scene = new Scene(), camera = new PerspectiveCamera(75, 1, 0.1, 50);
        camera.coordinateSystem = coordinateSystem;
        camera.updateProjectionMatrix();
        const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
        const roots = [-10, -30, 10, -100].map(z => {
            const mesh = new Mesh(geometry, material);
            mesh.position.z = z;
            scene.add(mesh);
            return mesh;
        });
        batchStaticAssets(scene, roots, Infinity);
        const batch = scene.children.find(object => object.isInstancedMesh);
        const originalSphere = batch.boundingSphere.clone();
        const visibility = new StaticBatchVisibility(scene);
        const matrix = new Matrix4();
        function positions() {
            return Array.from({ length: batch.count }, (_, index) => {
                batch.getMatrixAt(index, matrix);
                return matrix.elements[14];
            });
        }
        visibility.update(camera);
        assert.deepEqual(positions(), [-10, -30]);
        assert.equal(visibility.visibleInstances, 2);
        camera.rotation.y = Math.PI;
        visibility.update(camera);
        assert.deepEqual(positions(), [10], 'turning around must restore previously culled objects');
        const version = batch.instanceMatrix.version;
        visibility.update(camera);
        assert.equal(batch.instanceMatrix.version, version, 'a stationary view must not re-upload instance buffers');
        camera.position.x = 100;
        visibility.update(camera);
        assert.equal(batch.count, 0);
        assert.equal(batch.visible, false, 'fully culled batches must not issue draw calls');
        camera.position.x = 0;
        camera.rotation.y = 0;
        camera.far = 150;
        camera.updateProjectionMatrix();
        visibility.update(camera);
        assert.deepEqual(positions(), [-10, -30, -100]);
        assert.equal(batch.visible, true);
        assert.ok(batch.boundingSphere.equals(originalSphere), 'packing visible instances must not shrink the restoration bounds');
        assert.ok(roots.every(mesh => mesh.parent === scene && !mesh.visible), 'source objects must remain available for collisions');
    }
});

test('keeps instances whose geometry reaches into view even when their centers are behind the camera', () => {
    const scene = new Scene(), camera = new PerspectiveCamera(75, 1, 0.1, 20);
    const geometry = new BoxGeometry(2, 2, 30), material = new MeshBasicMaterial();
    const roots = [5, 80].map(z => {
        const mesh = new Mesh(geometry, material);
        mesh.position.z = z;
        scene.add(mesh);
        return mesh;
    });
    batchStaticAssets(scene, roots, Infinity);
    const visibility = new StaticBatchVisibility(scene);
    visibility.update(camera);
    assert.equal(visibility.visibleInstances, 1, 'bounds, rather than instance centers, must determine visibility');
    const batch = scene.children.find(object => object.isInstancedMesh);
    const matrix = new Matrix4();
    batch.getMatrixAt(0, matrix);
    assert.equal(matrix.elements[14], 5);
});
