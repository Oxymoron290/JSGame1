(function () {
    function url(path) {
        return path.split('/').map(encodeURIComponent).join('/');
    }

    function loadWith(loader, path) {
        return new Promise(function (resolve, reject) {
            loader.load(url(path), resolve, undefined, reject);
        });
    }

    function relativeMaterial(mesh, reference) {
        var base = new URL(url(mesh), window.location.href);
        var resolved = new URL(reference.replace(/\\/g, '/'), base);
        if (resolved.origin !== window.location.origin || !resolved.pathname.startsWith('/assets/')) {
            throw new Error('Material must be inside the assets directory: ' + reference);
        }
        return decodeURIComponent(resolved.pathname.slice(1));
    }

    window.loadSceneAsset = async function (mesh, material) {
        var extension = mesh.split('.').pop().toLowerCase();
        var object;
        var resolvedMaterial = material || '';

        if (extension === 'obj') {
            var text = await loadWith(new THREE.FileLoader(), mesh);
            if (material === undefined) {
                var match = text.match(/^\s*mtllib\s+(.+?)\s*$/im);
                resolvedMaterial = match ? relativeMaterial(mesh, match[1]) : '';
            }
            var loader = new THREE.OBJLoader();
            if (resolvedMaterial) {
                var materials = await loadWith(new THREE.MTLLoader(), resolvedMaterial);
                loader.setMaterials(materials);
            }
            object = loader.parse(text);
        } else if (extension === 'fbx') {
            object = await loadWith(new THREE.FBXLoader(), mesh);
        } else if (extension === 'gltf' || extension === 'glb') {
            var gltfLoader = new THREE.GLTFLoader();
            var dracoLoader = new THREE.DRACOLoader();
            dracoLoader.setDecoderPath('/js/libs/draco/');
            gltfLoader.setDRACOLoader(dracoLoader);
            gltfLoader.setDDSLoader(new THREE.DDSLoader());
            try {
                object = (await loadWith(gltfLoader, mesh)).scene;
            } finally {
                dracoLoader.dispose();
            }
        } else if (extension === 'dae') {
            object = (await loadWith(new THREE.ColladaLoader(), mesh)).scene;
        } else if (extension === 'stl') {
            object = new THREE.Mesh(await loadWith(new THREE.STLLoader(), mesh), new THREE.MeshStandardMaterial({ color: 0xb0b9c9 }));
        } else if (extension === '3ds') {
            object = await loadWith(new THREE.TDSLoader(), mesh);
        } else {
            throw new Error('Unsupported model format: ' + mesh);
        }
        if (!object) throw new Error('Model has no scene: ' + mesh);
        return { object: object, material: resolvedMaterial };
    };
}());
