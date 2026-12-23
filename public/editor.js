(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var status = $('status');
    var catalog = { models: [], materials: [] };
    var modelPaths = new Set();
    var materialPaths = new Set();
    var objects = [];
    var selected = null;
    var previewObject = null;
    var previewAsset = null;
    var previewRequest = 0;
    var busy = false;
    var keys = new Set();
    var clock = new THREE.Clock();

    function report(message, error) {
        status.textContent = message;
        if (error) console.error(message, error);
    }

    function renderer(container) {
        var result = new THREE.WebGLRenderer({ antialias: true });
        result.setPixelRatio(window.devicePixelRatio);
        result.setClearColor(0x252c37);
        container.appendChild(result.domElement);
        return result;
    }

    function addLights(scene) {
        scene.add(new THREE.HemisphereLight(0xffffff, 0x667080, 0.9));
        var light = new THREE.DirectionalLight(0xffffff, 0.8);
        light.position.set(20, 40, 25);
        scene.add(light);
    }

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    camera.position.set(40, 35, 40);
    var viewport = $('viewport');
    var mainRenderer = renderer(viewport);
    var orbit = new THREE.OrbitControls(camera, mainRenderer.domElement);
    orbit.target.set(0, 0, 0);
    orbit.update();
    addLights(scene);
    var grid = new THREE.GridHelper(1000, 100, 0x64748a, 0x414c5b);
    scene.add(grid);
    scene.add(new THREE.AxesHelper(10));
    var transform = new THREE.TransformControls(camera, mainRenderer.domElement);
    var transformPivot = new THREE.Object3D();
    scene.add(transformPivot);
    scene.add(transform);
    transform.addEventListener('dragging-changed', function (event) { orbit.enabled = !event.value; });
    transform.addEventListener('objectChange', function () {
        if (selected && transform.object === transformPivot) {
            selected.quaternion.copy(transformPivot.quaternion);
            selected.scale.copy(transformPivot.scale);
            var center = boundingCenter();
            selected.position.add(transformPivot.position).sub(center);
        }
        updateProperties();
    });
    transform.addEventListener('mouseUp', updateTransformTarget);

    var previewScene = new THREE.Scene();
    var previewCamera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
    var previewRenderer = renderer($('preview'));
    var previewOrbit = new THREE.OrbitControls(previewCamera, previewRenderer.domElement);
    addLights(previewScene);

    function resize(container, render, viewCamera) {
        var width = container.clientWidth;
        var height = container.clientHeight;
        if (!width || !height) return;
        if (render.domElement.clientWidth !== width || render.domElement.clientHeight !== height ||
            render.domElement.width !== Math.floor(width * render.getPixelRatio()) ||
            render.domElement.height !== Math.floor(height * render.getPixelRatio())) {
            render.setSize(width, height, false);
            viewCamera.aspect = width / height;
            viewCamera.updateProjectionMatrix();
        }
    }

    function dispose(object) {
        object.traverse(function (child) {
            if (child.geometry) child.geometry.dispose();
            var materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.filter(Boolean).forEach(function (material) {
                Object.keys(material).forEach(function (key) {
                    if (material[key] && material[key].isTexture) material[key].dispose();
                });
                material.dispose();
            });
        });
    }

    function listAssets() {
        var filter = $('search').value.toLowerCase().trim();
        var matches = catalog.models.filter(function (path) { return path.toLowerCase().includes(filter); });
        var list = $('assets');
        list.replaceChildren();
        matches.slice(0, 250).forEach(function (path) {
            var option = document.createElement('option');
            option.value = path;
            option.textContent = path;
            list.appendChild(option);
        });
        list.selectedIndex = -1;
        $('asset-count').textContent = matches.length + ' models' + (matches.length > 250 ? ' (first 250 shown; search to narrow)' : '');
    }

    function materialChoice() {
        var value = $('material').value.trim();
        if (!value) return undefined;
        if (value === '-') return '';
        if (!materialPaths.has(value)) throw new Error('Choose a material from the list, leave blank for automatic, or enter - for none.');
        return value;
    }

    async function showPreview() {
        var request = ++previewRequest;
        var path = $('assets').value;
        previewAsset = null;
        $('drag-asset').disabled = true;
        if (previewObject) {
            previewScene.remove(previewObject);
            dispose(previewObject);
            previewObject = null;
        }
        if (!path) {
            $('preview-message').textContent = 'Select a model to preview';
            return;
        }
        $('preview-message').textContent = 'Loading...';
        try {
            var choice = path.toLowerCase().endsWith('.obj') ? materialChoice() : undefined;
            var result = await loadSceneAsset(path, choice);
            if (request !== previewRequest) {
                dispose(result.object);
                return;
            }
            previewObject = result.object;
            previewScene.add(previewObject);
            var bounds = new THREE.Box3().setFromObject(previewObject);
            if (bounds.isEmpty()) throw new Error('Model contains no visible geometry.');
            var center = bounds.getCenter(new THREE.Vector3());
            var size = bounds.getSize(new THREE.Vector3());
            var distance = Math.max(size.x, size.y, size.z, 0.01) * 2;
            previewCamera.position.copy(center).add(new THREE.Vector3(distance, distance * 0.7, distance));
            previewCamera.near = Math.max(distance / 1000, 0.0001);
            previewCamera.far = Math.max(distance * 100, 1000);
            previewCamera.updateProjectionMatrix();
            previewOrbit.target.copy(center);
            previewOrbit.update();
            previewAsset = { mesh: path, material: result.material };
            $('preview-message').textContent = path.split('/').pop();
            $('drag-asset').disabled = false;
            report('Preview ready.');
        } catch (error) {
            if (request === previewRequest) {
                if (previewObject) {
                    previewScene.remove(previewObject);
                    dispose(previewObject);
                    previewObject = null;
                }
                $('preview-message').textContent = 'Preview failed';
                report('Could not preview ' + path + ': ' + error.message, error);
            }
        }
    }

    function selectObject(object) {
        selected = object;
        updateTransformTarget();
        $('no-selection').hidden = !!selected;
        $('properties').hidden = !selected;
        $('delete').disabled = !selected;
        updateProperties();
    }

    function boundingCenter(object) {
        object = object || selected;
        var bounds = new THREE.Box3().setFromObject(object);
        return bounds.isEmpty() ? object.position.clone() : bounds.getCenter(new THREE.Vector3());
    }

    function updateTransformTarget() {
        if (!selected) {
            transform.detach();
        } else if ($('transform-pivot').value === 'center') {
            transformPivot.position.copy(boundingCenter());
            transformPivot.quaternion.copy(selected.quaternion);
            transformPivot.scale.copy(selected.scale);
            transformPivot.updateMatrixWorld(true);
            transform.attach(transformPivot);
        } else {
            transform.attach(selected);
        }
    }

    function updateProperties() {
        if (!selected) return;
        var position = $('transform-pivot').value === 'center' ? boundingCenter() : selected.position;
        $('name').value = selected.name;
        $('selected-mesh').textContent = 'Model: ' + selected.userData.mesh;
        $('selected-material').textContent = selected.userData.material ? 'Material: ' + selected.userData.material : 'Material: embedded or none';
        document.querySelectorAll('.axes input').forEach(function (input) {
            var value = input.dataset.property === 'position' ? position[input.dataset.axis] : selected[input.dataset.property][input.dataset.axis];
            if (input.dataset.property === 'rotation') value = THREE.MathUtils.radToDeg(value);
            input.value = Number(value.toFixed(5));
        });
    }

    document.querySelectorAll('.axes').forEach(function (container) {
        ['x', 'y', 'z'].forEach(function (axis) {
            var label = document.createElement('label');
            label.textContent = axis.toUpperCase();
            var input = document.createElement('input');
            input.type = 'number';
            input.step = 'any';
            input.dataset.property = container.dataset.property;
            input.dataset.axis = axis;
            input.addEventListener('change', function () {
                if (!selected || input.value.trim() === '' || !Number.isFinite(input.valueAsNumber)) {
                    report('Enter a finite number.');
                    updateProperties();
                    return;
                }
                var value = input.valueAsNumber;
                if (input.dataset.property === 'rotation') value = THREE.MathUtils.degToRad(value);
                if ($('transform-pivot').value === 'center') {
                    var center = boundingCenter();
                    if (input.dataset.property === 'position') {
                        selected.position[axis] += value - center[axis];
                    } else {
                        selected[input.dataset.property][axis] = value;
                        var updatedCenter = boundingCenter();
                        selected.position.add(center).sub(updatedCenter);
                    }
                } else {
                    selected[input.dataset.property][axis] = value;
                }
                updateTransformTarget();
                updateProperties();
            });
            label.appendChild(input);
            container.appendChild(label);
        });
    });

    $('name').addEventListener('input', function () { if (selected) selected.name = this.value; });
    document.querySelectorAll('[data-mode]').forEach(function (button) {
        button.addEventListener('click', function () {
            transform.setMode(button.dataset.mode);
            updateTransformTarget();
            document.querySelectorAll('[data-mode]').forEach(function (item) { item.classList.toggle('active', item === button); });
        });
    });
    $('transform-pivot').addEventListener('change', function () {
        updateTransformTarget();
        updateProperties();
    });

    function snapSize() {
        var size = $('grid-size').valueAsNumber;
        if (!Number.isFinite(size) || size <= 0) throw new Error('Grid size must be a positive number.');
        return size;
    }

    function updateSnap() {
        try {
            var size = snapSize();
            transform.setTranslationSnap($('snap').checked ? size : null);
            scene.remove(grid);
            grid.geometry.dispose();
            grid.material.dispose();
            grid = new THREE.GridHelper(size * 100, 100, 0x64748a, 0x414c5b);
            scene.add(grid);
        } catch (error) {
            $('snap').checked = false;
            transform.setTranslationSnap(null);
            report(error.message, error);
        }
    }
    $('snap').addEventListener('change', updateSnap);
    $('grid-size').addEventListener('change', updateSnap);

    function addModel(result, data) {
        var root = new THREE.Group();
        root.name = data.name;
        root.userData.mesh = data.mesh;
        root.userData.material = result.material;
        root.position.set(data.position.x, data.position.y, data.position.z);
        root.rotation.set(data.rotation.x, data.rotation.y, data.rotation.z);
        root.scale.set(data.scale.x, data.scale.y, data.scale.z);
        root.add(result.object);
        return root;
    }

    function addToScene(object) {
        objects.push(object);
        scene.add(object);
    }

    $('drag-asset').addEventListener('dragstart', function (event) {
        if (!previewAsset || busy) { event.preventDefault(); return; }
        event.dataTransfer.setData('application/json', JSON.stringify(previewAsset));
        event.dataTransfer.effectAllowed = 'copy';
    });
    viewport.addEventListener('dragover', function (event) {
        if (event.dataTransfer.types.includes('application/json')) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
        }
    });
    viewport.addEventListener('drop', async function (event) {
        event.preventDefault();
        if (busy) return;
        busy = true;
        try {
            var asset = JSON.parse(event.dataTransfer.getData('application/json'));
            if (!modelPaths.has(asset.mesh) || (asset.material && !materialPaths.has(asset.material))) throw new Error('Invalid asset.');
            var rect = mainRenderer.domElement.getBoundingClientRect();
            var mouse = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
            var raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(mouse, camera);
            var position = new THREE.Vector3();
            if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), position)) throw new Error('Drop onto the ground grid.');
            if ($('snap').checked) {
                var size = snapSize();
                position.x = Math.round(position.x / size) * size;
                position.z = Math.round(position.z / size) * size;
            }
            report('Adding ' + asset.mesh + '...');
            var result = await loadSceneAsset(asset.mesh, asset.material);
            var object = addModel(result, {
                name: asset.mesh.split('/').pop().replace(/\.[^.]+$/, ''),
                mesh: asset.mesh,
                position: position,
                rotation: { x: 0, y: 0, z: 0 },
                scale: { x: 1, y: 1, z: 1 }
            });
            if ($('transform-pivot').value === 'center') {
                var center = boundingCenter(object);
                object.position.add(position).sub(center);
            }
            addToScene(object);
            selectObject(object);
            report('Added ' + object.name + '.');
        } catch (error) {
            report('Could not add model: ' + error.message, error);
        } finally {
            busy = false;
        }
    });

    var pointerStart = null;
    mainRenderer.domElement.addEventListener('pointerdown', function (event) {
        pointerStart = event.button === 0 && !transform.axis ? { x: event.clientX, y: event.clientY } : null;
    });
    mainRenderer.domElement.addEventListener('pointerup', function (event) {
        if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 4 || transform.dragging) {
            pointerStart = null;
            return;
        }
        pointerStart = null;
        var rect = mainRenderer.domElement.getBoundingClientRect();
        var mouse = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
        var raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(mouse, camera);
        var hits = raycaster.intersectObjects(objects, true);
        var object = hits.length ? hits[0].object : null;
        while (object && !objects.includes(object)) object = object.parent;
        selectObject(object);
    });

    $('delete').addEventListener('click', function () {
        if (!selected) return;
        var object = selected;
        selectObject(null);
        objects.splice(objects.indexOf(object), 1);
        scene.remove(object);
        dispose(object);
    });

    function serialize(object) {
        function vector(value) { return { x: value.x, y: value.y, z: value.z }; }
        return {
            name: object.name,
            position: vector(object.position),
            scale: vector(object.scale),
            rotation: vector(object.rotation),
            mesh: object.userData.mesh,
            material: object.userData.material
        };
    }

    $('save').addEventListener('click', function () {
        if (busy) {
            report('Wait for the current model or scene to finish loading.');
            return;
        }
        var blob = new Blob([JSON.stringify(objects.map(serialize), null, 2)], { type: 'application/json' });
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'scene.json';
        link.click();
        setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
        report('Scene JSON downloaded.');
    });

    function validate(item, index) {
        if (!item || typeof item.name !== 'string' || !modelPaths.has(item.mesh)) throw new Error('Invalid name or model at item ' + (index + 1) + '.');
        if (item.material !== undefined && (typeof item.material !== 'string' || (item.material && !materialPaths.has(item.material)))) throw new Error('Invalid material at item ' + (index + 1) + '.');
        ['position', 'rotation', 'scale'].forEach(function (property) {
            if (!item[property] || !['x', 'y', 'z'].every(function (axis) { return Number.isFinite(item[property][axis]); })) {
                throw new Error('Invalid ' + property + ' at item ' + (index + 1) + '.');
            }
        });
    }

    $('open').addEventListener('click', function () { if (!busy) $('open-file').click(); });
    $('open-file').addEventListener('change', async function () {
        var file = this.files[0];
        this.value = '';
        if (!file || busy) return;
        var loaded = [];
        busy = true;
        try {
            var data = JSON.parse(await file.text());
            if (!Array.isArray(data)) throw new Error('Scene JSON must contain an array.');
            data.forEach(validate);
            for (var i = 0; i < data.length; i++) {
                report('Opening scene: ' + (i + 1) + ' / ' + data.length);
                var result = await loadSceneAsset(data[i].mesh, data[i].material);
                loaded.push(addModel(result, data[i]));
            }
            selectObject(null);
            objects.forEach(function (object) { scene.remove(object); dispose(object); });
            objects = [];
            loaded.forEach(addToScene);
            report('Opened ' + file.name + ' (' + objects.length + ' objects).');
        } catch (error) {
            loaded.forEach(dispose);
            report('Could not open scene: ' + error.message, error);
        } finally {
            busy = false;
        }
    });

    $('search').addEventListener('input', function () { listAssets(); showPreview(); });
    $('assets').addEventListener('change', showPreview);
    $('material').addEventListener('change', showPreview);

    document.addEventListener('keydown', function (event) {
        if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName) || event.target.isContentEditable) return;
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code)) {
            keys.add(event.code);
            event.preventDefault();
        }
    });
    document.addEventListener('keyup', function (event) { keys.delete(event.code); });
    window.addEventListener('blur', function () { keys.clear(); });

    function animate() {
        requestAnimationFrame(animate);
        var delta = Math.min(clock.getDelta(), 0.1);
        var forward = new THREE.Vector3().subVectors(orbit.target, camera.position);
        forward.y = 0;
        forward.normalize();
        var right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
        var movement = new THREE.Vector3();
        if (keys.has('KeyW')) movement.add(forward);
        if (keys.has('KeyS')) movement.sub(forward);
        if (keys.has('KeyD')) movement.add(right);
        if (keys.has('KeyA')) movement.sub(right);
        if (movement.lengthSq()) {
            movement.normalize().multiplyScalar(40 * delta);
            camera.position.add(movement);
            orbit.target.add(movement);
        }
        resize(viewport, mainRenderer, camera);
        resize($('preview'), previewRenderer, previewCamera);
        orbit.update();
        previewOrbit.update();
        mainRenderer.render(scene, camera);
        previewRenderer.render(previewScene, previewCamera);
    }
    animate();

    fetch('/api/assets').then(function (response) {
        if (!response.ok) throw new Error('Asset catalog request failed: HTTP ' + response.status);
        return response.json();
    }).then(function (data) {
        catalog = data;
        modelPaths = new Set(data.models);
        materialPaths = new Set(data.materials);
        var fragment = document.createDocumentFragment();
        data.materials.forEach(function (path) {
            var option = document.createElement('option');
            option.value = path;
            fragment.appendChild(option);
        });
        $('materials').appendChild(fragment);
        listAssets();
        report('Select a model to get started.');
    }).catch(function (error) { report('Could not load asset catalog: ' + error.message, error); });
}());
