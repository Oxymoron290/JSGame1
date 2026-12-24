import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { batchStaticAssets } from '../public/static-batches.js';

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
