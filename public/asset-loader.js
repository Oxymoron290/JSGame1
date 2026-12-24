import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { TDSLoader } from 'three/addons/loaders/TDSLoader.js';

(function () {
    var materialCaches = new WeakMap();

    function url(path) {
        return path.split('/').map(encodeURIComponent).join('/');
    }

    function loadWith(loader, path) {
        return new Promise(function (resolve, reject) {
            loader.load(url(path), resolve, undefined, reject);
        });
    }

    function loadMaterials(path, manager) {
        if (!manager) return loadWith(new MTLLoader(), path);
        if (!materialCaches.has(manager)) materialCaches.set(manager, new Map());
        var cache = materialCaches.get(manager);
        if (!cache.has(path)) {
            cache.set(path, loadWith(new MTLLoader(manager), path).catch(function (error) {
                cache.delete(path);
                throw error;
            }));
        }
        return cache.get(path);
    }

    function relativeMaterial(mesh, reference) {
        var base = new URL(url(mesh), window.location.href);
        var resolved = new URL(reference.replace(/\\/g, '/'), base);
        if (resolved.origin !== window.location.origin || !resolved.pathname.startsWith('/assets/')) {
            throw new Error('Material must be inside the assets directory: ' + reference);
        }
        return decodeURIComponent(resolved.pathname.slice(1));
    }

    window.loadSceneAsset = async function (mesh, material, manager) {
        var extension = mesh.split('.').pop().toLowerCase();
        var object;
        var resolvedMaterial = material || '';

        if (extension === 'obj') {
            var text = await loadWith(new THREE.FileLoader(manager), mesh);
            if (material === undefined) {
                var match = text.match(/^\s*mtllib\s+(.+?)\s*$/im);
                resolvedMaterial = match ? relativeMaterial(mesh, match[1]) : '';
            }
            var loader = new OBJLoader(manager);
            if (resolvedMaterial) {
                var materials = await loadMaterials(resolvedMaterial, manager);
                loader.setMaterials(materials);
            }
            object = loader.parse(text);
        } else if (extension === 'fbx') {
            object = await loadWith(new FBXLoader(manager), mesh);
        } else if (extension === 'gltf' || extension === 'glb') {
            var gltfLoader = new GLTFLoader(manager);
            var dracoLoader = new DRACOLoader(manager);
            dracoLoader.setDecoderPath('/three/addons/libs/draco/');
            gltfLoader.setDRACOLoader(dracoLoader);
            try {
                var gltf = await loadWith(gltfLoader, mesh);
                if ((gltf.parser.json.extensionsUsed || []).includes('MSFT_texture_dds')) {
                    throw new Error('glTF DDS textures are not supported: ' + mesh);
                }
                object = gltf.scene;
                object.animations = gltf.animations;
            } finally {
                dracoLoader.dispose();
            }
        } else if (extension === 'dae') {
            object = (await loadWith(new ColladaLoader(manager), mesh)).scene;
        } else if (extension === 'stl') {
            object = new THREE.Mesh(await loadWith(new STLLoader(manager), mesh), new THREE.MeshStandardMaterial({ color: 0xb0b9c9 }));
        } else if (extension === '3ds') {
            object = await loadWith(new TDSLoader(manager), mesh);
        } else {
            throw new Error('Unsupported model format: ' + mesh);
        }
        if (!object) throw new Error('Model has no scene: ' + mesh);
        return { object: object, material: resolvedMaterial };
    };
}());
