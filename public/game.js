import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { CollisionWorld, PlayerCollider } from './player-collision.js';
import { loadGameScene } from './scene-loading.js';
import { DebugOverlay } from './debug-overlay.js';
import { CompassBar, compassWaypoints, headingDegrees, formatHeading } from './compass.js';
import { SceneMotion, normalizeCollision } from './scene-motion.js';
import { batchStaticAssets, StaticBatchVisibility } from './static-batches.js';
import { DoorInteractions } from './doors.js';
import { StreetLampLights } from './street-lights.js';
import { SceneAnimation } from './scene-animation.js';
import { NPCSystem } from './npc-system.js';
import { SceneResources } from './scene-resources.js';
import { SceneTransitions, resolveArrival, placePlayer, frozenHour, resumeEpoch } from './scene-transitions.js';
import { BASGIATH_ENTRY, FOREST_PATH, sceneDisplayTitle, sceneTravelTitle } from './basgiath-scenes.js';
import { applySceneVisibility } from './scene-visibility.js';
import { ModelLabels } from './model-labels.js';
import { audio } from './audio-bootstrap.js';
import { PlayerSounds, footstepSurface, normalizeFootstepSurface } from './footsteps.js';
import { PlayState } from './play-state.js';
import { WaterProximity } from './water-proximity.js';
import './asset-loader.js';
import './skyboxes.js';
import './scene-lighting.js';

var game = function(){
    var scene, camera, renderer, controls, sceneLights, streetLights;
    var skybox = null, skyResource = null;
    var skyStartedAt, sceneLighting = null;
    var ready = false;
    var animations = [], animationTime = performance.now();
    var npcs = null;
    var resources = new SceneResources(), transitions = null;
    var loadingLevel = false, pendingLoad = null, activePath = null;
    var staticVisibility = null, animatedBarrel = null;
    var modelLabels = null;
    var debugOverlay = new DebugOverlay(document.getElementById('debug-overlay'));
    var compass = new CompassBar(document.getElementById('compass'));
    var playerSounds = new PlayerSounds(function (surface, action) { audio.effect(surface, action); });
    var playState = new PlayState(), lastUnlockAt = -Infinity;
    var dayFog = new THREE.Color(0xafc4f2), nightFog = new THREE.Color(0x2e3b68);

    var playerHeight = 10;
    var renderDistance = 320;
    var collisionWorld = new CollisionWorld();
    var waterProximity = new WaterProximity();
    var playerCollider = new PlayerCollider(collisionWorld, playerHeight);
    var doors = new DoorInteractions(collisionWorld, document.getElementById('interaction-prompt'), 12,
        function (sound, action, position) { audio.effectAt(sound, action, position); });

    var moveForward = false;
    var moveBackward = false;
    var moveLeft = false;
    var moveRight = false;
    var speedBoost = false;
    var canJump = false;
    
    var prevTime = performance.now();
    var velocity = new THREE.Vector3();
    var direction = new THREE.Vector3();
    var vertex = new THREE.Vector3();
    var color = new THREE.Color();

    init();
    animate();

    function initControls(){
        controls = new PointerLockControls( camera, document.body );
        
        var blocker = document.getElementById( 'blocker' );
        var instructions = document.getElementById( 'instructions' );

        var options = document.getElementById('options');
        var captureHint = document.getElementById('capture-hint');
        var fallbackLook = new THREE.Euler(0, 0, 0, 'YXZ');
        function showPlayScreen() {
            playState.pause();
            resetMovement();
            playerSounds.reset();
            blocker.style.display = '';
            instructions.style.display = ready ? '' : 'none';
            captureHint.hidden = true;
            document.getElementById('crosshair').hidden = true;
            document.getElementById('interaction-prompt').hidden = true;
        }
        document.getElementById('play-button').addEventListener('click', function () {
            if (!ready) return;
            audio.start();
            controls.lock();
        });
        document.getElementById('explore-basgiath').addEventListener('click', function () {
            if (!ready) return;
            audio.start();
            loadObjFromJSON(BASGIATH_ENTRY.scene, BASGIATH_ENTRY.arrival,
                frozenHour(skybox && skybox.timeOfDay, performance.now() / 1000, skyStartedAt));
        });
        document.addEventListener('pointerdown', function (event) {
            if (!ready || !playState.resumed || event.target !== renderer.domElement) return;
            audio.start();
            controls.lock();
        });
        document.addEventListener('mousemove', function (event) {
            if (!ready || !playState.resumed || event.target !== renderer.domElement) return;
            fallbackLook.setFromQuaternion(camera.quaternion);
            fallbackLook.y -= event.movementX * 0.002 * controls.pointerSpeed;
            fallbackLook.x -= event.movementY * 0.002 * controls.pointerSpeed;
            fallbackLook.x = THREE.MathUtils.clamp(fallbackLook.x,
                Math.PI / 2 - controls.maxPolarAngle, Math.PI / 2 - controls.minPolarAngle);
            camera.quaternion.setFromEuler(fallbackLook);
        });
        document.getElementById('open-options').addEventListener('click', function () {
            instructions.hidden = true;
            options.hidden = false;
            document.getElementById('music-volume').focus();
        });
        document.getElementById('close-options').addEventListener('click', function () {
            options.hidden = true;
            instructions.hidden = false;
            document.getElementById('open-options').focus();
        });
        ['music', 'sfx'].forEach(function (channel) {
            var input = document.getElementById(channel + '-volume');
            var output = document.getElementById(channel + '-volume-value');
            input.value = Math.round(audio[channel + 'Volume'] * 100);
            output.value = input.value + '%';
            input.addEventListener('input', function () {
                audio.setVolume(channel, Number(input.value) / 100);
                output.value = input.value + '%';
            });
        });

        controls.addEventListener( 'lock', function () {
            playState.lock();
            prevTime = performance.now();
            if (skyStartedAt === undefined) skyStartedAt = prevTime / 1000;
            instructions.style.display = 'none';
            blocker.style.display = 'none';
            captureHint.hidden = true;
            document.getElementById('crosshair').hidden = false;
        } );

        controls.addEventListener( 'unlock', function () {
            playState.unlock();
            lastUnlockAt = performance.now();
            showPlayScreen();
        } );
        
        scene.add( camera );

        var onKeyDown = function ( event ) {
            debugOverlay.handleKey(event);
            if (event.code === 'Escape' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey && ready) {
                if (playState.locked) return;
                if (playState.resumed) {
                    event.preventDefault();
                    showPlayScreen();
                    return;
                }
                if (!instructions.hidden && instructions.style.display !== 'none' &&
                    performance.now() - lastUnlockAt >= 150 && playState.resume()) {
                    event.preventDefault();
                    audio.start();
                    prevTime = performance.now();
                    instructions.style.display = 'none';
                    blocker.style.display = 'none';
                    captureHint.hidden = false;
                    document.getElementById('crosshair').hidden = false;
                    if (navigator.userActivation?.isActive) {
                        try {
                            var request = document.body.requestPointerLock();
                            if (request?.catch) request.catch(function () {});
                        } catch {}
                    }
                    return;
                }
            }
            if ( !playState.playing || !ready ) return;
            doors.handleKey(event, camera, ready);
            speedBoost = event.shiftKey;
            switch ( event.keyCode ) {
                case 38: // up
                case 87: // w
                    moveForward = true;
                    break;
                case 37: // left
                case 65: // a
                    moveLeft = true;
                    break;
                case 40: // down
                case 83: // s
                    moveBackward = true;
                    break;
                case 39: // right
                case 68: // d
                    moveRight = true;
                    break;
                case 32: // space
                    if ( canJump === true ) {
                        velocity.y += 175;
                        var jumpFeet = camera.position.clone();
                        jumpFeet.y -= playerHeight;
                        playerSounds.jump(footstepSurface(collisionWorld, jumpFeet));
                    }
                    canJump = false;
                    break;
            }
        };
        var onKeyUp = function ( event ) {
            speedBoost = event.shiftKey;
            switch ( event.keyCode ) {
                case 38: // up
                case 87: // w
                    moveForward = false;
                    break;
                case 37: // left
                case 65: // a
                    moveLeft = false;
                    break;
                case 40: // down
                case 83: // s
                    moveBackward = false;
                    break;
                case 39: // right
                case 68: // d
                    moveRight = false;
                    break;
            }
        };
        document.addEventListener( 'keydown', onKeyDown, false );
        document.addEventListener( 'keyup', onKeyUp, false );
        window.addEventListener( 'blur', function () {
            speedBoost = false;
            if (playState.resumed) showPlayScreen();
        } );
    }

    function initScene(){
        // // floor
        // var floorGeometry = new THREE.PlaneBufferGeometry( 2000, 2000, 100, 100 );
        // floorGeometry.rotateX( - Math.PI / 2 );

        // // vertex displacement
        // var position = floorGeometry.attributes.position;
        // for ( var i = 0, l = position.count; i < l; i ++ ) {
        //     vertex.fromBufferAttribute( position, i );
        //     vertex.x += Math.random() * 20 - 10;
        //     vertex.y += Math.random() * 2;
        //     vertex.z += Math.random() * 20 - 10;
        //     position.setXYZ( i, vertex.x, vertex.y, vertex.z );
        // }

        // floorGeometry = floorGeometry.toNonIndexed(); // ensure each face has unique vertices
        // position = floorGeometry.attributes.position;
        // var colors = [];
        // for ( var i = 0, l = position.count; i < l; i ++ ) {
        //     color.setHSL( Math.random() * 0.3 + 0.5, 0.75, Math.random() * 0.25 + 0.75 );
        //     colors.push( color.r, color.g, color.b );
        // }
        // floorGeometry.addAttribute( 'color', new THREE.Float32BufferAttribute( colors, 3 ) );
        // var floorMaterial = new THREE.MeshBasicMaterial( { vertexColors: THREE.VertexColors } );
        // var floor = new THREE.Mesh( floorGeometry, floorMaterial );
        // scene.add( floor );
        // // objects
        // var boxGeometry = new THREE.BoxBufferGeometry( 20, 20, 20 );
        // boxGeometry = boxGeometry.toNonIndexed(); // ensure each face has unique vertices
        // position = boxGeometry.attributes.position;
        // colors = [];
        // for ( var i = 0, l = position.count; i < l; i ++ ) {
        //     color.setHSL( Math.random() * 0.3 + 0.5, 0.75, Math.random() * 0.25 + 0.75 );
        //     colors.push( color.r, color.g, color.b );
        // }
        // boxGeometry.addAttribute( 'color', new THREE.Float32BufferAttribute( colors, 3 ) );
        // for ( var i = 0; i < 500; i ++ ) {
        //     var boxMaterial = new THREE.MeshPhongMaterial( { specular: 0xffffff, flatShading: true, vertexColors: THREE.VertexColors } );
        //     boxMaterial.color.setHSL( Math.random() * 0.2 + 0.5, 0.75, Math.random() * 0.25 + 0.75 );
        //     var box = new THREE.Mesh( boxGeometry, boxMaterial );
        //     box.position.x = Math.floor( Math.random() * 20 - 10 ) * 20;
        //     box.position.y = Math.floor( Math.random() * 20 ) * 20 + 10;
        //     box.position.z = Math.floor( Math.random() * 20 - 10 ) * 20;
        //     scene.add( box );
        //     objects.push( box );
        // }
        
        //loadObjFromJSON('entities/barrels.json');

        //loadObjFromJSON('entities/cart.json');
        //loadObjFromJSON('entities/scene.json');

        //loadObjFromJSON('entities/eracoon/scene1.json');
        //loadObjFromJSON('entities/eracoon/landscape_asset_v2a.json');
        //loadObjFromJSON('entities/eracoon/LandscapeAsset_v1.json');
        //loadObjFromJSON('entities/FertileSoil/modular_gallery.json');
        //loadObjFromJSON('entities/FertileSoil/modular_village.json');
        //loadObjFromJSON('entities/FertileSoil/modular_temple.json');
        //loadObjFromJSON('entities/FertileSoil/modular_terrain.json');
        //loadObjFromJSON('entities/scene.json');
        //loadObjFromJSON('entities/countryside_forest.json');
        //loadObjFromJSON('entities/town.json');
        loadObjFromJSON('entities/basgiath_scribe.json');
    }

    function init(){
        camera = new THREE.PerspectiveCamera( 75, window.innerWidth / window.innerHeight, 0.1, renderDistance );
        camera.position.y = playerHeight;
        playerCollider.setPosition(camera.position);
        debugOverlay.addMetric('Scene', function () { return sceneDisplayTitle(activePath); });
        debugOverlay.addMetric('X', function () { return camera.position.x.toFixed(2); });
        debugOverlay.addMetric('Y (eye height)', function () { return camera.position.y.toFixed(2); });
        debugOverlay.addMetric('Z', function () { return camera.position.z.toFixed(2); });
        debugOverlay.addMetric('Facing', function () { return formatHeading(headingDegrees(camera.quaternion)); });
        debugOverlay.addMetric('Draw calls', function () { return renderer.info.render.calls.toLocaleString(); });
        debugOverlay.addMetric('Triangles', function () { return renderer.info.render.triangles.toLocaleString(); });
        debugOverlay.addMetric('Music', function () { return audio.playingTitle || 'Not playing'; });

        scene = new THREE.Scene();
        streetLights = new StreetLampLights(scene);
        scene.background = new THREE.Color( 0x333333 );
        scene.fog = new THREE.Fog( 0x333333, renderDistance * 0.45, renderDistance - 20 );

        sceneLights = SceneLighting.create(scene);
        SceneLighting.apply(sceneLights, SceneLighting.preset(null));

        initControls();

        renderer = new THREE.WebGLRenderer( { antialias: true } );
        renderer.setPixelRatio( window.devicePixelRatio );
        renderer.setSize( window.innerWidth, window.innerHeight );
        document.body.appendChild( renderer.domElement );

        window.addEventListener( 'resize', onWindowResize, false );
        document.getElementById('retry-loading').addEventListener('click', function () {
            if (pendingLoad && !loadingLevel) {
                loadObjFromJSON(pendingLoad.path, pendingLoad.arrival, pendingLoad.hour);
            }
        });
        document.getElementById('return-to-forest').addEventListener('click', function () {
            if (pendingLoad && !loadingLevel) loadObjFromJSON(FOREST_PATH, 'start', pendingLoad.hour);
        });
        initScene();
    }

    function onWindowResize() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize( window.innerWidth, window.innerHeight );
    }
    
    function animate() {
        requestAnimationFrame( animate );
        if ( !ready ) {
            compass.update(camera.quaternion, false);
            debugOverlay.update(performance.now());
            return;
        }
        var time = performance.now();
        var animationDelta = Math.min((time - animationTime) / 1000, 0.1);
        animationTime = time;
        animations.forEach(function (animation) {
            if (!(animation instanceof SceneMotion) || playState.playing) animation.update(animationDelta);
        });
        var delta = Math.min(( time - prevTime ) / 1000, 0.05);
        if ( playState.playing ) {
            velocity.x -= velocity.x * 10.0 * delta;
            velocity.z -= velocity.z * 10.0 * delta;
            velocity.y -= 9.8 * 100.0 * delta; // 100.0 = mass
            direction.z = Number( moveForward ) - Number( moveBackward );
            direction.x = Number( moveLeft ) - Number( moveRight );
            direction.normalize(); // this ensures consistent movements in all directions
            if ( moveForward || moveBackward ) velocity.z -= direction.z * 400.0 * ( speedBoost ? 2 : 1 ) * delta;
            if ( moveLeft || moveRight ) velocity.x -= direction.x * 400.0 * delta;
            var right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
            right.y = 0;
            right.normalize();
            var forward = new THREE.Vector3().crossVectors(camera.up, right).normalize();
            var horizontal = right.multiplyScalar(velocity.x * delta).addScaledVector(forward, -velocity.z * delta);
            var previousPosition = camera.position.clone();
            var contact = playerCollider.move(horizontal, velocity.y * delta, velocity.y <= 0);
            playerCollider.getPosition(camera.position);
            var stepFeet = camera.position.clone();
            stepFeet.y -= playerHeight;
            playerSounds.update({
                grounded: contact.grounded,
                delta: delta,
                distance: Math.hypot(camera.position.x - previousPosition.x, camera.position.z - previousPosition.z),
                sprint: speedBoost && (moveForward || moveBackward),
                surface: function () { return footstepSurface(collisionWorld, stepFeet); }
            });
            canJump = contact.grounded;
            if ((contact.grounded && velocity.y < 0) || (contact.hitCeiling && velocity.y > 0)) velocity.y = 0;
            prevTime = time;
        }

        var listenerForward = new THREE.Vector3();
        camera.getWorldDirection(listenerForward);
        var listenerUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        audio.updateListener(camera.position, listenerForward, listenerUp);
        audio.updateWaterAmbience(waterProximity.distanceTo(camera.position, 130), animationDelta);
        if (npcs) npcs.update(animationDelta, function (position) {
            if (audio.canHear(position)) audio.effectAt(footstepSurface(collisionWorld, position), 'walk', position);
        });

        var feet = camera.position.clone();
        feet.y -= playerHeight;
        var destination = transitions && transitions.update(feet, playState.playing);
        if (destination) {
            loadObjFromJSON(destination.scene, destination.arrival,
                frozenHour(skybox && skybox.timeOfDay, time / 1000, skyStartedAt));
            return;
        }
        doors.update(delta, camera, playState.playing, playerCollider.capsule);
        if(animatedBarrel){
            animatedBarrel.rotation.y += 0.01;
            collisionWorld.update(animatedBarrel);
        }
        updateSky(time / 1000);
        if (modelLabels) modelLabels.update();
        if (staticVisibility) staticVisibility.update(camera);
        renderer.render( scene, camera );
        compass.update(camera.quaternion, playState.playing, camera.position);
        debugOverlay.update(performance.now());
    }

    function updateSky(time) {
        var skyFrame = SceneSkyboxes.tick(skyResource, skybox, camera, time, skyStartedAt);
        if (skyFrame && skybox.timeOfDay.mode === 'cycle') {
            var daylight = SceneLighting.applyFrame(sceneLights, sceneLighting, skyFrame.elevation, skyFrame.azimuth);
            scene.fog.color.copy(nightFog).lerp(dayFog, daylight);
        }
        var nightFactor = SceneSkyboxes.nightFactor(skybox, skyFrame);
        streetLights.update(camera, nightFactor);
        audio.setNightFactor(nightFactor);
    }

    function resetMovement() {
        moveForward = moveBackward = moveLeft = moveRight = speedBoost = canJump = false;
        velocity.set(0, 0, 0);
    }

    function unloadLevel() {
        audio.stopPositional();
        audio.stopWaterAmbience();
        waterProximity.clear();
        if (modelLabels) modelLabels.dispose();
        modelLabels = null;
        if (npcs) npcs.dispose();
        npcs = null;
        animations.forEach(function (animation) { animation.dispose(); });
        animations = [];
        SceneSkyboxes.dispose(skyResource);
        skyResource = skybox = sceneLighting = null;
        camera.removeFromParent();
        resources.dispose(scene);
        resources = new SceneResources();
        staticVisibility = animatedBarrel = transitions = null;
        activePath = null;
        compass.setWaypoints([]);
        scene = sceneLights = streetLights = null;
        collisionWorld = new CollisionWorld();
        playerCollider = new PlayerCollider(collisionWorld, playerHeight);
        doors = new DoorInteractions(collisionWorld, document.getElementById('interaction-prompt'), 12,
            function (sound, action, position) { audio.effectAt(sound, action, position); });
        if (renderer.renderLists) renderer.renderLists.dispose();
    }

    function createLevel() {
        scene = new THREE.Scene();
        scene.add(camera);
        scene.background = new THREE.Color(0x333333);
        scene.fog = new THREE.Fog(0x333333, renderDistance * 0.45, renderDistance - 20);
        sceneLights = SceneLighting.create(scene);
        SceneLighting.apply(sceneLights, SceneLighting.preset(null));
        streetLights = new StreetLampLights(scene);
    }

    async function loadObjFromJSON(path, arrival, hour){
        if (loadingLevel) return;
        loadingLevel = true;
        ready = false;
        pendingLoad = { path: path, arrival: arrival, hour: hour };
        resetMovement();
        playerSounds.reset();
        audio.setScene(null);
        var loading = document.getElementById('loading');
        var message = document.getElementById('loading-message');
        var progress = document.getElementById('loading-progress');
        var retry = document.getElementById('retry-loading');
        var returnToForest = document.getElementById('return-to-forest');
        var manager = new THREE.LoadingManager();
        var objCache = new Map();
        var staticAssets = [];
        var labeledObjects = [], showModelLabels = false;
        var instructions = document.getElementById('instructions');
        loading.hidden = false;
        loading.setAttribute('aria-busy', 'true');
        document.getElementById('loading-title').textContent = activePath ? 'Traveling to ' +
            sceneTravelTitle(path) : 'Loading scene';
        document.getElementById('blocker').style.display = '';
        instructions.hidden = true;
        document.getElementById('options').hidden = true;
        instructions.style.display = 'none';
        document.getElementById('crosshair').hidden = true;
        document.getElementById('capture-hint').hidden = true;
        document.getElementById('interaction-prompt').hidden = true;
        retry.hidden = true;
        returnToForest.hidden = true;
        progress.hidden = false;

        try {
            unloadLevel();
            createLevel();
            var level = await loadGameScene({
                manager: manager,
                readScene: async function () {
                    var response = await fetch(path);
                    if (!response.ok) throw new Error('Could not fetch scene (' + response.status + ').');
                    return response.json();
                },
                normalize: function (raw) {
                    var result = SceneSkyboxes.normalize(raw);
                    applySceneVisibility(scene, camera, result.fog, renderDistance);
                    showModelLabels = result.modelLabels === true;
                    return result;
                },
                prepareSky: async function (raw, result) {
                    if (Array.isArray(raw)) return;
                    var lighting = SceneLighting.normalize(raw.lighting, result.skybox);
                    var prepared = await SceneSkyboxes.prepare(result.skybox, camera, 0x333333);
                    var oldRenderer = renderer;
                    document.body.replaceChild(prepared.renderer.domElement, oldRenderer.domElement);
                    renderer = prepared.renderer;
                    renderer.setSize(window.innerWidth, window.innerHeight);
                    SceneSkyboxes.apply(scene, prepared.skybox, prepared.resource, 0x333333);
                    SceneSkyboxes.dispose(skyResource);
                    skybox = prepared.skybox;
                    skyResource = prepared.resource;
                    sceneLighting = lighting;
                    SceneLighting.apply(sceneLights, lighting);
                    if (SceneSkyboxes.procedural(skybox) && skybox.timeOfDay.mode !== 'manual') {
                        SceneLighting.positionSun(sceneLights, skybox.parameters.elevation, skybox.parameters.azimuth);
                    } else sceneLights.sun.position.set(20, 40, 25);
                    oldRenderer.dispose();
                    if (oldRenderer.forceContextLoss) oldRenderer.forceContextLoss();
                },
                loadObject: async function (entity) {
                    var object = await loadObj(entity, null, manager, objCache);
                    if (showModelLabels) labeledObjects.push({ object: object, mesh: entity.mesh });
                    if (/\.obj$/i.test(entity.mesh) && entity.motion === undefined && entity.animation === undefined &&
                        entity.name !== 'Prop_Barrel_1' &&
                        !object.userData.door?.interactable) staticAssets.push(object);
                },
                onProgress: function (state) {
                    if (state.phase === 'scene') {
                        message.textContent = 'Fetching scene data...';
                        progress.removeAttribute('value');
                    } else if (state.phase === 'assets') {
                        progress.max = state.total + 1;
                        progress.value = state.completed;
                        message.textContent = 'Preparing placements: ' + state.completed.toLocaleString() + ' / ' +
                            state.total.toLocaleString() + ' (' + objCache.size + ' shared OBJ models)';
                    } else if (state.phase === 'finishing') {
                        message.textContent = 'Finishing textures and sky...';
                    }
                }
            });
            if (showModelLabels) {
                modelLabels = new ModelLabels(scene);
                labeledObjects.forEach(function (item) { modelLabels.add(item.object, item.mesh); });
            }
            message.textContent = 'Loading NPCs...';
            progress.removeAttribute('value');
            npcs = await NPCSystem.load(path, {
                loadAsset: loadSceneAsset,
                onProgress: function (completed, total) {
                    message.textContent = 'Preparing NPCs: ' + completed + ' / ' + total;
                }
            });
            npcs.attach(scene);
            animatedBarrel = scene.getObjectByName('Prop_Barrel_1', true);
            if (animatedBarrel) {
                var animatedRoot = animatedBarrel;
                while (animatedRoot.parent && animatedRoot.parent !== scene) animatedRoot = animatedRoot.parent;
                staticAssets = staticAssets.filter(function (object) { return object !== animatedRoot; });
            }
            if (staticAssets.length > 2000) {
                message.textContent = 'Optimizing scene rendering...';
                await new Promise(function (resolve) { setTimeout(resolve, 0); });
                batchStaticAssets(scene, staticAssets, Infinity);
                for (const object of staticAssets) {
                    object.traverse(function (child) {
                        child.matrixAutoUpdate = false;
                        child.matrixWorldAutoUpdate = false;
                    });
                }
                staticVisibility = new StaticBatchVisibility(scene);
            }
            var spawn = resolveArrival(level, arrival);
            if (spawn) {
                placePlayer(spawn, playerCollider, camera);
            } else {
                camera.position.set(0, playerHeight, 0);
                camera.rotation.set(0, 0, 0);
                playerCollider.setPosition(camera.position);
            }
            var feet = camera.position.clone();
            feet.y -= playerHeight;
            transitions = new SceneTransitions(level.gates || [], feet, playerCollider.radius);
            compass.setWaypoints(compassWaypoints(level));
            message.textContent = 'Preparing the first frame...';
            await new Promise(function (resolve) { requestAnimationFrame(resolve); });
            skyStartedAt = resumeEpoch(skybox && skybox.timeOfDay, hour, performance.now() / 1000);
            updateSky(performance.now() / 1000);
            if (staticVisibility) staticVisibility.update(camera);
            if (renderer.isWebGPURenderer) await renderer.renderAsync(scene, camera);
            else renderer.render(scene, camera);
            animationTime = performance.now();
            skyStartedAt = resumeEpoch(skybox && skybox.timeOfDay, hour, animationTime / 1000);
            prevTime = animationTime;
            resetMovement();
            activePath = path;
            audio.setScene(path);
            ready = true;
            loading.hidden = true;
            loading.setAttribute('aria-busy', 'false');
            instructions.hidden = false;
            instructions.style.display = playState.playing ? 'none' : '';
            document.getElementById('blocker').style.display = playState.playing ? 'none' : '';
            document.getElementById('crosshair').hidden = !playState.playing;
            document.getElementById('capture-hint').hidden = !playState.resumed;
        } catch (error) {
            unloadLevel();
            console.error('Failed to load scene ' + path, error);
            document.getElementById('loading-title').textContent = 'Unable to load scene';
            message.textContent = error.message || 'An unexpected error occurred while loading.';
            progress.hidden = true;
            loading.setAttribute('aria-busy', 'false');
            retry.hidden = false;
            returnToForest.hidden = path === FOREST_PATH;
            if (controls.isLocked) controls.unlock();
            retry.focus();
        } finally {
            loadingLevel = false;
        }
    }

    async function loadObj(entity, offset, manager, objCache){
        if(!offset){
            offset = {
                position: {x: 0, y: 0, z: 0},
                scale: {x: 0, y: 0, z: 0},
                rotation: {x: 0, y: 0, z: 0}
            }
        }

        var result;
        if (/\.obj$/i.test(entity.mesh)) {
            var key = JSON.stringify([entity.mesh, entity.material === undefined ? { automatic: true } : entity.material]);
            if (!objCache.has(key)) objCache.set(key, loadSceneAsset(entity.mesh, entity.material, manager).then(function (result) {
                resources.track(result.object);
                return result;
            }));
            result = await objCache.get(key);
            result = { object: result.object.clone(true) };
        } else {
            result = await loadSceneAsset(entity.mesh, entity.material, manager);
            resources.track(result.object);
        }
        var obj = result.object;
        if (entity.animation !== undefined) {
            var animation = new SceneAnimation(obj, entity.animation);
            animations.push(animation);
            obj = animation.root;
        }
        if (entity.motion !== undefined) animations.push(new SceneMotion(obj, entity.motion));
        obj.name = entity.name;
        if (entity.footstepSurface !== undefined) obj.userData.footstepSurface = normalizeFootstepSurface(entity.footstepSurface);
        obj.position.set(entity.position.x + offset.position.x, entity.position.y + offset.position.y, entity.position.z + offset.position.z);
        obj.scale.set(entity.scale.x + offset.scale.x, entity.scale.y + offset.scale.y, entity.scale.z + offset.scale.z);
        obj.rotation.set(entity.rotation.x + offset.rotation.x, entity.rotation.y + offset.rotation.y, entity.rotation.z + offset.rotation.z);
        var door = entity.door !== undefined ? doors.add(obj, entity.door) : null;
        if (entity.animation === undefined && normalizeCollision(entity.collision) !== false &&
            entity.motion?.type !== 'spin') collisionWorld.add(obj, door?.settings.interactable ? door.pivot : null);
        scene.add(obj);
        waterProximity.add(obj);
        streetLights.register(obj, entity.mesh);
        return obj;
    }
}();