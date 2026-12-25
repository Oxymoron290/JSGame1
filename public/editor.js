import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { normalizeDoor } from './doors.js';
import { StreetLampLights } from './street-lights.js';
import { EditorAssetCache, disposeEditorObject } from './editor-assets.js';
import { SceneAnimation, normalizeAnimation } from './scene-animation.js';
import { loadGameScene as loadEditorScene } from './scene-loading.js';
import { normalizeSceneTravel } from './scene-transitions.js';
import { ModelLabels } from './model-labels.js';
import { normalizeFootstepSurface } from './footsteps.js';
import { SceneMotion, normalizeMotion, normalizeCollision } from './scene-motion.js';
import './asset-loader.js';
import './skyboxes.js';
import './scene-lighting.js';

(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var status = $('status');
    var catalog = { models: [], materials: [] };
    var modelPaths = new Set();
    var materialPaths = new Set();
    var objects = [];
    var travel = {};
    var sceneFog;
    var modelLabels = null, showModelLabels;
    var animations = new Map();
    var sceneAssets = new EditorAssetCache(loadSceneAsset);
    var selected = null;
    var selection = [];
    var selectionHelpers = [];
    var groupState = null;
    var clipboard = [];
    var pasteCount = 0;
    var undoStack = [];
    var redoStack = [];
    var detachedObjects = new Set();
    var nameEdit = null;
    var dragBefore = null;
    var skybox = null;
    var skyResource = null;
    var skyStartedAt = 0;
    var displayedMinute = -1;
    var lighting = SceneLighting.preset(null);
    var previewObject = null;
    var previewAsset = null;
    var previewRequest = 0;
    var busy = false;
    var openingScene = false;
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
    var streetLights = new StreetLampLights(scene);
    scene.background = new THREE.Color(0x252c37);
    var sceneLights = SceneLighting.create(scene);
    setLighting(lighting);

    function setLighting(value) {
        lighting = value;
        SceneLighting.apply(sceneLights, lighting);
        document.querySelectorAll('[data-lighting]').forEach(function (input) {
            input.value = lighting[input.dataset.lighting];
        });
    }

    document.querySelectorAll('[data-lighting]').forEach(function (input) {
        function updateLighting() {
            var value = input.type === 'number' ? input.valueAsNumber : input.value;
            if (input.type === 'number' && (!Number.isFinite(value) || value < 0)) return false;
            var updated = Object.assign({}, lighting);
            updated[input.dataset.lighting] = value;
            lighting = updated;
            SceneLighting.apply(sceneLights, lighting);
            return true;
        }
        input.addEventListener('input', updateLighting);
        input.addEventListener('change', function () {
            if (!updateLighting()) {
                input.value = lighting[input.dataset.lighting];
                report('Lighting strength must be a non-negative number.');
            } else {
                setLighting(lighting);
            }
        });
    });
    $('reset-lighting').addEventListener('click', function () {
        setLighting(SceneLighting.preset(skybox));
        report('Lighting reset to the sky preset.');
    });
    Object.keys(SceneSkyboxes.skies).forEach(function (id) {
        var option = document.createElement('option');
        option.value = id;
        option.textContent = SceneSkyboxes.skies[id].label;
        $('skybox').appendChild(option);
    });

    $('skybox').addEventListener('change', async function () {
        if (busy) {
            this.value = SceneSkyboxes.type(skybox) || '';
            return;
        }
        var id = this.value || null;
        var next = SceneSkyboxes.procedural(id) ? SceneSkyboxes.defaults(id) : id;
        busy = true;
        this.disabled = true;
        $('scene-lighting').disabled = true;
        $('sky-settings').disabled = true;
        try {
            var prepared = await SceneSkyboxes.prepare(next, camera, 0x252c37);
            commitSky(prepared);
            setLighting(SceneLighting.preset(skybox));
            showSkySettings();
            report(id ? 'Skybox set to ' + SceneSkyboxes.skies[id].label + '.' : 'Skybox cleared.');
        } catch (error) {
            this.value = SceneSkyboxes.type(skybox) || '';
            report(error.message, error);
        } finally {
            this.disabled = false;
            $('scene-lighting').disabled = false;
            $('sky-settings').disabled = false;
            busy = false;
        }
    });
    var camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    camera.position.set(40, 35, 40);
    var viewport = $('viewport');
    var mainRenderer = renderer(viewport);
    var orbit = new OrbitControls(camera, mainRenderer.domElement);
    orbit.target.set(0, 0, 0);
    orbit.update();
    var grid = new THREE.GridHelper(1000, 100, 0x64748a, 0x414c5b);
    scene.add(grid);
    scene.add(new THREE.AxesHelper(10));
    var transform = new TransformControls(camera, mainRenderer.domElement);
    var transformPivot = new THREE.Object3D();
    scene.add(transformPivot);
    scene.add(transform.getHelper());
    transform.addEventListener('dragging-changed', function (event) { orbit.enabled = !event.value; });
    transform.addEventListener('objectChange', function () {
        applySelectionTransform();
        updateProperties();
    });
    transform.addEventListener('mouseDown', function () { dragBefore = captureTransforms(selection); });
    transform.addEventListener('mouseUp', function () {
        if (dragBefore) recordTransforms(dragBefore, captureTransforms(dragBefore.map(function (entry) { return entry.object; })));
        dragBefore = null;
        updateTransformTarget();
    });

    function commitSky(prepared) {
        var oldRenderer = mainRenderer;
        var oldResource = skyResource;
        orbit.disconnect();
        transform.disconnect();
        viewport.replaceChild(prepared.renderer.domElement, oldRenderer.domElement);
        mainRenderer = prepared.renderer;
        orbit.connect(mainRenderer.domElement);
        transform.connect(mainRenderer.domElement);
        SceneSkyboxes.apply(scene, prepared.skybox, prepared.resource, 0x252c37);
        skybox = prepared.skybox;
        skyResource = prepared.resource;
        skyStartedAt = performance.now() / 1000;
        displayedMinute = -1;
        if (SceneSkyboxes.procedural(skybox) && skybox.timeOfDay.mode !== 'manual') {
            SceneLighting.positionSun(sceneLights, skybox.parameters.elevation, skybox.parameters.azimuth);
        } else {
            sceneLights.sun.position.set(20, 40, 25);
        }
        SceneSkyboxes.dispose(oldResource);
        oldRenderer.dispose();
    }

    function showSkySettings() {
        var container = $('sky-parameters');
        container.replaceChildren();
        $('sky-settings').hidden = !SceneSkyboxes.procedural(skybox);
        if ($('sky-settings').hidden) return;
        var time = skybox.timeOfDay;
        $('time-mode').value = time.mode;
        $('time-stars').checked = time.stars;
        $('time-duration').value = time.duration;
        $('time-start').value = time.startHour;
        $('time-duration').disabled = time.mode !== 'cycle';
        $('time-start').disabled = time.mode !== 'cycle';
        $('cycle-time').textContent = '';
        displayedMinute = -1;
        Object.keys(SceneSkyboxes.parameters).forEach(function (key) {
            var definition = SceneSkyboxes.parameters[key];
            var label = document.createElement('label');
            label.textContent = definition.label;
            var input = document.createElement('input');
            input.dataset.sky = key;
            if (typeof definition.value === 'boolean') {
                input.type = 'checkbox';
                input.checked = skybox.parameters[key];
            } else if (typeof definition.value === 'string') {
                input.type = 'color';
                input.value = skybox.parameters[key];
            } else {
                input.type = 'number';
                input.min = definition.min;
                input.max = definition.max;
                input.step = definition.step;
                input.value = skybox.parameters[key];
            }
            if ((key === 'elevation' || key === 'azimuth') && time.mode === 'cycle') input.disabled = true;
            function update() {
                var value = input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.valueAsNumber : input.value;
                try {
                    var next = { type: skybox.type, parameters: Object.assign({}, skybox.parameters, { [key]: value }), timeOfDay: skybox.timeOfDay };
                    skybox = SceneSkyboxes.normalizeSky(next);
                    SceneSkyboxes.update(skyResource, skybox, mainRenderer);
                    if ((key === 'elevation' || key === 'azimuth') && skybox.timeOfDay.mode !== 'manual') {
                        if (skybox.timeOfDay.mode === 'manual') sceneLights.sun.position.set(20, 40, 25);
                        else SceneLighting.positionSun(sceneLights, skybox.parameters.elevation, skybox.parameters.azimuth);
                    }
                } catch (error) {
                    return false;
                }
                return true;
            }
            input.addEventListener('input', update);
            input.addEventListener('change', function () {
                if (!update()) {
                    input.value = skybox.parameters[key];
                    report('Invalid value for ' + definition.label + '.');
                }
            });
            label.appendChild(input);
            container.appendChild(label);
        });
    }

    function updateTimeSettings(changed) {
        if (busy || !SceneSkyboxes.procedural(skybox)) return;
        var next = {
            type: skybox.type,
            parameters: Object.assign({}, skybox.parameters),
            timeOfDay: {
                mode: $('time-mode').value,
                stars: $('time-stars').checked,
                duration: $('time-duration').valueAsNumber,
                startHour: $('time-start').valueAsNumber
            }
        };
        if (changed === 'mode' && next.timeOfDay.mode !== 'manual') {
            next.parameters.exposure = SceneSkyboxes.parameters.exposure.value;
            if (next.timeOfDay.mode === 'day') next.parameters.elevation = 60;
            if (next.timeOfDay.mode === 'night') next.parameters.elevation = -45;
        }
        try {
            skybox = SceneSkyboxes.normalizeSky(next);
            SceneSkyboxes.update(skyResource, skybox, mainRenderer);
            if (changed !== 'stars') skyStartedAt = performance.now() / 1000;
            if (changed === 'mode') {
                if (skybox.timeOfDay.mode !== 'manual') {
                    setLighting(SceneLighting.preset(skybox));
                } else {
                    setLighting(lighting);
                }
                SceneLighting.positionSun(sceneLights, skybox.parameters.elevation, skybox.parameters.azimuth);
                showSkySettings();
            }
        } catch (error) {
            report(error.message, error);
            showSkySettings();
        }
    }
    $('time-mode').addEventListener('change', function () { updateTimeSettings('mode'); });
    $('time-stars').addEventListener('change', function () { updateTimeSettings('stars'); });
    $('time-duration').addEventListener('change', function () { updateTimeSettings('duration'); });
    $('time-start').addEventListener('change', function () { updateTimeSettings('start'); });

    function applySelectionTransform() {
        if (selection.length > 1) {
            groupState.objects.forEach(function (start) {
                start.object.position.copy(start.position).sub(groupState.position)
                    .multiply(transformPivot.scale).applyQuaternion(transformPivot.quaternion).add(transformPivot.position);
                start.object.quaternion.copy(transformPivot.quaternion).multiply(start.quaternion);
                start.object.scale.copy(start.scale).multiply(transformPivot.scale);
            });
        } else if (selected && transform.object === transformPivot) {
            selected.quaternion.copy(transformPivot.quaternion);
            selected.scale.copy(transformPivot.scale);
            var center = boundingCenter();
            selected.position.add(transformPivot.position).sub(center);
        }
    }

    var previewScene = new THREE.Scene();
    var previewCamera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
    var previewRenderer = renderer($('preview'));
    var previewOrbit = new OrbitControls(previewCamera, previewRenderer.domElement);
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
        animations.get(object)?.dispose();
        animations.delete(object);
        disposeEditorObject(object);
    }

    function updateHistoryButtons() {
        $('undo').disabled = !undoStack.length && !nameEdit;
        $('redo').disabled = !redoStack.length;
    }

    function releaseDetached() {
        var retained = new Set();
        undoStack.concat(redoStack).forEach(function (command) {
            command.refs.forEach(function (object) { retained.add(object); });
        });
        detachedObjects.forEach(function (object) {
            if (!retained.has(object)) {
                detachedObjects.delete(object);
                dispose(object);
            }
        });
    }

    function recordHistory(command) {
        redoStack = [];
        undoStack.push(command);
        if (undoStack.length > 100) undoStack.shift();
        releaseDetached();
        updateHistoryButtons();
    }

    function clearHistory() {
        undoStack = [];
        redoStack = [];
        releaseDetached();
        updateHistoryButtons();
    }

    function runHistory(redo) {
        if (busy || transform.dragging) {
            report('Wait for the current operation to finish.');
            return;
        }
        flushNameEdit();
        var source = redo ? redoStack : undoStack;
        var target = redo ? undoStack : redoStack;
        if (!source.length) return;
        var command = source.pop();
        (redo ? command.redo : command.undo)();
        target.push(command);
        updateHistoryButtons();
        report((redo ? 'Redid ' : 'Undid ') + command.label + '.');
    }

    $('undo').addEventListener('click', function () { runHistory(false); });
    $('redo').addEventListener('click', function () { runHistory(true); });

    function captureTransforms(items) {
        return items.map(function (object) {
            return {
                object: object,
                position: object.position.toArray(),
                quaternion: object.quaternion.toArray(),
                scale: object.scale.toArray()
            };
        });
    }

    function applyTransforms(entries) {
        entries.forEach(function (entry) {
            entry.object.position.fromArray(entry.position);
            entry.object.quaternion.fromArray(entry.quaternion);
            entry.object.scale.fromArray(entry.scale);
        });
        selectObjects(entries.map(function (entry) { return entry.object; }));
    }

    function recordTransforms(before, after) {
        var changed = before.some(function (entry, index) {
            return ['position', 'quaternion', 'scale'].some(function (key) {
                return entry[key].some(function (value, axis) { return value !== after[index][key][axis]; });
            });
        });
        if (!changed) return;
        recordHistory({
            label: 'transform',
            refs: before.map(function (entry) { return entry.object; }),
            undo: function () { applyTransforms(before); },
            redo: function () { applyTransforms(after); }
        });
    }

    function setPresence(entries, present, nextSelection) {
        selectObjects([]);
        entries.forEach(function (entry) {
            if (present) {
                objects.splice(entry.index, 0, entry.object);
                scene.add(entry.object);
                detachedObjects.delete(entry.object);
            } else {
                objects.splice(objects.indexOf(entry.object), 1);
                scene.remove(entry.object);
                detachedObjects.add(entry.object);
            }
        });
        selectObjects(nextSelection.filter(function (object) { return objects.includes(object); }));
    }

    function recordPresence(label, items, previousSelection, added) {
        var entries = items.map(function (object) { return { object: object, index: objects.indexOf(object) }; })
            .sort(function (a, b) { return a.index - b.index; });
        recordHistory({
            label: label,
            refs: items.slice(),
            undo: function () { setPresence(entries, !added, previousSelection); },
            redo: function () { setPresence(entries, added, added ? items : []); }
        });
    }

    function flushNameEdit() {
        if (!nameEdit) return;
        var edit = nameEdit;
        nameEdit = null;
        var after = edit.object.name;
        if (edit.before !== after) {
            function applyName(name) {
                edit.object.name = name;
                selectObjects([edit.object]);
            }
            recordHistory({
                label: 'rename',
                refs: [edit.object],
                undo: function () { applyName(edit.before); },
                redo: function () { applyName(after); }
            });
        } else {
            updateHistoryButtons();
        }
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

    function selectObjects(next) {
        flushNameEdit();
        selectionHelpers.forEach(function (helper) {
            scene.remove(helper);
            helper.geometry.dispose();
            helper.material.dispose();
        });
        selection = next;
        selected = selection.length ? selection[selection.length - 1] : null;
        groupState = null;
        selectionHelpers = selection.map(function (object) {
            var helper = new THREE.BoxHelper(object, object === selected ? 0x80bfff : 0xffc56e);
            scene.add(helper);
            return helper;
        });
        updateTransformTarget();
        $('no-selection').hidden = !!selected;
        $('properties').hidden = !selected;
        $('delete').disabled = !selected;
        updateProperties();
    }

    function selectObject(object, toggle) {
        if (!toggle) {
            selectObjects(object ? [object] : []);
        } else if (object) {
            selectObjects(selection.includes(object) ? selection.filter(function (item) { return item !== object; }) : selection.concat(object));
        }
    }

    function boundingCenter(object) {
        object = object || selected;
        var bounds = new THREE.Box3().setFromObject(object);
        return bounds.isEmpty() ? object.position.clone() : bounds.getCenter(new THREE.Vector3());
    }

    function updateTransformTarget() {
        if (!selected) {
            transform.detach();
        } else if (selection.length > 1) {
            if (!groupState) {
                var bounds = new THREE.Box3();
                selection.forEach(function (object) { bounds.expandByObject(object); });
                transformPivot.position.copy($('transform-pivot').value === 'center' && !bounds.isEmpty() ? bounds.getCenter(new THREE.Vector3()) : selected.position);
                transformPivot.quaternion.identity();
                transformPivot.scale.set(1, 1, 1);
                groupState = {
                    position: transformPivot.position.clone(),
                    objects: selection.map(function (object) {
                        return { object: object, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone() };
                    })
                };
            }
            transformPivot.updateMatrixWorld(true);
            transform.attach(transformPivot);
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
        $('copy').disabled = !selection.length;
        $('paste').disabled = !clipboard.length;
        $('selection-summary').textContent = selection.length ? selection.length + (selection.length === 1 ? ' object selected' : ' objects selected') : '';
        selectionHelpers.forEach(function (helper) { helper.update(); });
        if (!selected) return;
        var multiple = selection.length > 1;
        var target = multiple ? transformPivot : selected;
        var position = multiple ? transformPivot.position : $('transform-pivot').value === 'center' ? boundingCenter() : selected.position;
        $('name').disabled = multiple;
        $('footstep-surface').disabled = multiple;
        $('footstep-surface').value = multiple ? '' : (selected.userData.footstepSurface || '');
        $('name').value = multiple ? selection.length + ' objects' : selected.name;
        $('selected-mesh').textContent = multiple ? 'Transforms apply to the entire selection. Group rotation and scale are relative to the selection.' : 'Model: ' + selected.userData.mesh;
        $('selected-material').textContent = multiple ? 'Origin pivot: last selected model. Center pivot: combined bounding box. Scale factors affect model scales and spacing.' : selected.userData.material ? 'Material: ' + selected.userData.material : 'Material: embedded or none';
        $('door-settings').hidden = multiple || !selected.userData.door;
        if (!multiple && selected.userData.door) {
            $('door-interactable').checked = selected.userData.door.interactable;
            $('door-initially-open').checked = selected.userData.door.initiallyOpen;
        }
        document.querySelectorAll('.axes input').forEach(function (input) {
            var value = input.dataset.property === 'position' ? position[input.dataset.axis] : target[input.dataset.property][input.dataset.axis];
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
                var before = captureTransforms(selection);
                if (input.dataset.property === 'rotation') value = THREE.MathUtils.degToRad(value);
                if (selection.length > 1) {
                    transformPivot[input.dataset.property][axis] = value;
                    applySelectionTransform();
                } else if ($('transform-pivot').value === 'center') {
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
                recordTransforms(before, captureTransforms(before.map(function (entry) { return entry.object; })));
            });
            label.appendChild(input);
            container.appendChild(label);
        });
    });

    $('name').addEventListener('input', function () {
        if (selection.length !== 1) return;
        if (!nameEdit) nameEdit = { object: selected, before: selected.name };
        selected.name = this.value;
        updateHistoryButtons();
    });
    $('name').addEventListener('change', flushNameEdit);
    $('name').addEventListener('blur', flushNameEdit);
    $('footstep-surface').addEventListener('change', function () {
        if (busy || selection.length !== 1) return;
        var object = selected;
        var before = object.userData.footstepSurface;
        var after = normalizeFootstepSurface(this.value || undefined);
        function apply(value) {
            if (value === undefined) delete object.userData.footstepSurface;
            else object.userData.footstepSurface = value;
            selectObjects([object]);
        }
        apply(after);
        recordHistory({
            label: 'footstep surface', refs: [object],
            undo: function () { apply(before); },
            redo: function () { apply(after); }
        });
    });
    ['interactable', 'initiallyOpen'].forEach(function (property) {
        var input = $(property === 'interactable' ? 'door-interactable' : 'door-initially-open');
        input.addEventListener('change', function () {
            if (busy || selection.length !== 1 || !selected.userData.door) return;
            var object = selected;
            var before = normalizeDoor(object.userData.door);
            var after = normalizeDoor(Object.assign({}, before, { [property]: this.checked }));
            function apply(value) {
                object.userData.door = normalizeDoor(value);
                selectObjects([object]);
            }
            apply(after);
            recordHistory({
                label: 'door settings', refs: [object],
                undo: function () { apply(before); },
                redo: function () { apply(after); }
            });
        });
    });
    document.querySelectorAll('[data-mode]').forEach(function (button) {
        button.addEventListener('click', function () {
            transform.setMode(button.dataset.mode);
            updateTransformTarget();
            document.querySelectorAll('[data-mode]').forEach(function (item) { item.classList.toggle('active', item === button); });
        });
    });
    $('transform-pivot').addEventListener('change', function () {
        groupState = null;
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
        if (data.footstepSurface !== undefined) root.userData.footstepSurface = normalizeFootstepSurface(data.footstepSurface);
        if (data.animation !== undefined) root.userData.animation = normalizeAnimation(data.animation);
        if (data.motion !== undefined) root.userData.motion = normalizeMotion(data.motion);
        if (data.collision !== undefined) root.userData.collision = normalizeCollision(data.collision);
        if (data.door !== undefined) root.userData.door = normalizeDoor(data.door);
        else if (/\/Wall_Prop_Door_(Simple|Ornate)\.obj$/i.test(data.mesh)) {
            root.userData.door = normalizeDoor({ hinge: { x: 0.35, y: 0, z: 0.35 } });
        }
        root.position.set(data.position.x, data.position.y, data.position.z);
        root.rotation.set(data.rotation.x, data.rotation.y, data.rotation.z);
        root.scale.set(data.scale.x, data.scale.y, data.scale.z);
        if (data.animation !== undefined) {
            var animation;
            try { animation = new SceneAnimation(result.object, data.animation); }
            catch (error) { disposeEditorObject(result.object); throw error; }
            root.add(animation.root);
            animations.set(root, animation);
        } else {
            root.add(result.object);
            if (data.motion !== undefined) animations.set(root, new SceneMotion(result.object, data.motion, { cloneMaterials: false }));
        }
        streetLights.register(root, data.mesh);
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
        flushNameEdit();
        var previousSelection = selection.slice();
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
            var result = await sceneAssets.load(asset.mesh, asset.material);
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
            recordPresence('add object', [object], previousSelection, true);
            selectObject(object);
            report('Added ' + object.name + '.');
        } catch (error) {
            report('Could not add model: ' + error.message, error);
        } finally {
            busy = false;
        }
    });

    var pointerStart = null;
    viewport.addEventListener('pointerdown', function (event) {
        viewport.focus({ preventScroll: true });
        pointerStart = !busy && event.button === 0 && !transform.axis ? { x: event.clientX, y: event.clientY } : null;
    });
    viewport.addEventListener('pointerup', function (event) {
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
        selectObject(object, event.shiftKey);
    });

    $('delete').addEventListener('click', function () {
        if (!selected || busy) return;
        flushNameEdit();
        var removed = selection.slice();
        recordPresence('delete', removed, removed, false);
        selectObject(null);
        removed.forEach(function (object) {
            objects.splice(objects.indexOf(object), 1);
            scene.remove(object);
            detachedObjects.add(object);
        });
        report('Deleted ' + removed.length + (removed.length === 1 ? ' object.' : ' objects.'));
    });

    function serialize(object) {
        function vector(value) { return { x: value.x, y: value.y, z: value.z }; }
        return {
            name: object.name,
            position: vector(object.position),
            scale: vector(object.scale),
            rotation: vector(object.rotation),
            mesh: object.userData.mesh,
            material: object.userData.material,
            footstepSurface: normalizeFootstepSurface(object.userData.footstepSurface),
            door: object.userData.door ? normalizeDoor(object.userData.door) : undefined,
            animation: normalizeAnimation(object.userData.animation),
            motion: normalizeMotion(object.userData.motion),
            collision: normalizeCollision(object.userData.collision)
        };
    }

    function copySelection() {
        if (busy) {
            report('Wait for the current model or scene to finish loading.');
            return;
        }
        if (!selection.length) return;
        clipboard = selection.map(serialize);
        pasteCount = 0;
        updateProperties();
        report('Copied ' + clipboard.length + (clipboard.length === 1 ? ' object.' : ' objects.'));
    }

    async function pasteSelection() {
        if (busy) {
            report('Wait for the current model or scene to finish loading.');
            return;
        }
        if (!clipboard.length) return;
        flushNameEdit();
        var previousSelection = selection.slice();
        var pasted = [];
        busy = true;
        try {
            var offset = snapSize() * (pasteCount + 1);
            var names = new Set(objects.map(function (object) { return object.name; }));
            for (var i = 0; i < clipboard.length; i++) {
                var data = clipboard[i];
                var name = data.name + ' copy';
                var suffix = 2;
                while (names.has(name)) name = data.name + ' copy ' + suffix++;
                names.add(name);
                report('Pasting: ' + (i + 1) + ' / ' + clipboard.length);
                var result = await sceneAssets.load(data.mesh, data.material);
                pasted.push(addModel(result, {
                    name: name,
                    mesh: data.mesh,
                    position: { x: data.position.x + offset, y: data.position.y, z: data.position.z + offset },
                    rotation: data.rotation,
                    scale: data.scale,
                    footstepSurface: data.footstepSurface,
                    door: data.door,
                    animation: data.animation,
                    motion: data.motion,
                    collision: data.collision
                }));
            }
            pasted.forEach(addToScene);
            recordPresence('paste', pasted, previousSelection, true);
            selectObjects(pasted);
            pasteCount++;
            report('Pasted ' + pasted.length + (pasted.length === 1 ? ' object.' : ' objects.'));
        } catch (error) {
            pasted.forEach(dispose);
            report('Could not paste objects: ' + error.message, error);
        } finally {
            busy = false;
        }
    }

    $('copy').addEventListener('click', copySelection);
    $('paste').addEventListener('click', pasteSelection);

    $('save').addEventListener('click', function () {
        if (busy) {
            report('Wait for the current model or scene to finish loading.');
            return;
        }
        var blob = new Blob([JSON.stringify({
            skybox: skybox, lighting: lighting, fog: sceneFog,
            modelLabels: showModelLabels,
            arrivals: travel.arrivals, gates: travel.gates, objects: objects.map(serialize)
        }, null, 2)], { type: 'application/json' });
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
        normalizeDoor(item.door);
        normalizeAnimation(item.animation);
        normalizeMotion(item.motion);
        normalizeCollision(item.collision);
        normalizeFootstepSurface(item.footstepSurface);
    }

    $('open').addEventListener('click', function () { if (!busy) $('open-file').click(); });
    $('open-file').addEventListener('change', async function () {
        var file = this.files[0];
        this.value = '';
        if (!file || busy) return;
        var loaded = [];
        var prepared = null;
        var nextAssets = new EditorAssetCache(loadSceneAsset);
        busy = true;
        openingScene = true;
        $('skybox').disabled = true;
        $('scene-lighting').disabled = true;
        $('sky-settings').disabled = true;
        try {
            var nextLighting;
            var openedDocument = await loadEditorScene({
                manager: nextAssets.manager,
                readScene: async function () { return JSON.parse(await file.text()); },
                normalize: function (raw) {
                    var documentData = SceneSkyboxes.normalize(raw);
                    nextLighting = SceneLighting.normalize(raw.lighting, documentData.skybox);
                    documentData.objects.forEach(validate);
                    return documentData;
                },
                prepareSky: async function (raw, documentData) {
                    prepared = await SceneSkyboxes.prepare(documentData.skybox, camera, 0x252c37);
                },
                loadObject: async function (data, manager, index) {
                    var result = await nextAssets.load(data.mesh, data.material);
                    loaded[index] = addModel(result, data);
                },
                onProgress: function (state) {
                    if (state.phase === 'scene') report('Reading scene JSON...');
                    else if (state.phase === 'assets') {
                        report('Opening placements: ' + state.completed.toLocaleString() + ' / ' +
                            state.total.toLocaleString() + ' (' + nextAssets.size + ' shared models)');
                    } else if (state.phase === 'finishing') report('Finishing textures and sky...');
                }
            });
            commitSky(prepared);
            prepared = null;
            selectObject(null);
            clearHistory();
            objects.forEach(function (object) { scene.remove(object); dispose(object); });
            sceneAssets.dispose();
            sceneAssets = nextAssets;
            nextAssets = null;
            objects = [];
            loaded.forEach(addToScene);
            travel = normalizeSceneTravel(openedDocument);
            sceneFog = openedDocument.fog;
            if (modelLabels) modelLabels.dispose();
            showModelLabels = openedDocument.modelLabels;
            modelLabels = showModelLabels ? new ModelLabels(scene) : null;
            if (modelLabels) modelLabels.sync(objects);
            $('skybox').value = SceneSkyboxes.type(skybox) || '';
            setLighting(nextLighting);
            showSkySettings();
            report('Opened ' + file.name + ' (' + objects.length + ' objects).');
        } catch (error) {
            loaded.forEach(dispose);
            if (nextAssets) nextAssets.dispose();
            if (prepared) {
                SceneSkyboxes.dispose(prepared.resource);
                prepared.renderer.dispose();
            }
            report('Could not open scene: ' + (error.cause ? error.cause.message : error.message), error);
        } finally {
            busy = false;
            openingScene = false;
            $('skybox').disabled = false;
            $('scene-lighting').disabled = false;
            $('sky-settings').disabled = false;
        }
    });

    $('search').addEventListener('input', function () { listAssets(); showPreview(); });
    $('assets').addEventListener('change', showPreview);
    $('material').addEventListener('change', showPreview);

    document.addEventListener('keydown', function (event) {
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.target.isContentEditable) return;
        if ((event.ctrlKey || event.metaKey) && !event.altKey &&
            (event.code === 'KeyZ' || (event.code === 'KeyY' && !event.shiftKey))) {
            event.preventDefault();
            if (!event.repeat) runHistory(event.code === 'KeyY' || event.shiftKey);
            return;
        }
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
            if (['KeyA', 'KeyC', 'KeyV'].includes(event.code)) {
                event.preventDefault();
                if (event.repeat) return;
                if (event.code === 'KeyA' && !busy) selectObjects(objects.slice());
                if (event.code === 'KeyC') copySelection();
                if (event.code === 'KeyV') pasteSelection();
            }
            return;
        }
        if (event.target.tagName === 'BUTTON') return;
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
        animations.forEach(function (animation, object) {
            if (object.parent && !openingScene) animation.update(delta);
        });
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
        var frame = SceneSkyboxes.tick(skyResource, skybox, camera, performance.now() / 1000, skyStartedAt);
        if (frame && skybox.timeOfDay.mode === 'cycle') {
            SceneLighting.applyFrame(sceneLights, lighting, frame.elevation, frame.azimuth);
            var minute = Math.floor(frame.hour * 60);
            if (minute !== displayedMinute) {
                displayedMinute = minute;
                $('cycle-time').textContent = 'Current time: ' + String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
            }
        }
        streetLights.update(camera, SceneSkyboxes.nightFactor(skybox, frame));
        if (modelLabels && !openingScene) modelLabels.sync(objects);
        if (!openingScene) mainRenderer.render(scene, camera);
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
