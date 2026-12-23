import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { CollisionWorld, PlayerCollider } from './player-collision.js';
import './asset-loader.js';
import './skyboxes.js';
import './scene-lighting.js';

var game = function(){
    var scene, camera, renderer, controls, sceneLights;
    var skybox = null, skyResource = null;
    var skyStartedAt = 0, sceneLighting = null;
    var dayFog = new THREE.Color(0xafc4f2), nightFog = new THREE.Color(0x2e3b68);

    var playerHeight = 10;
    var collisionWorld = new CollisionWorld();
    var playerCollider = new PlayerCollider(collisionWorld, playerHeight);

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

        instructions.addEventListener( 'click', function () {
            controls.lock();
        }, false );

        controls.addEventListener( 'lock', function () {
            prevTime = performance.now();
            instructions.style.display = 'none';
            blocker.style.display = 'none';
        } );

        controls.addEventListener( 'unlock', function () {
            speedBoost = false;
            blocker.style.display = 'block';
            instructions.style.display = '';
        } );
        
        scene.add( camera );

        var onKeyDown = function ( event ) {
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
                    if ( canJump === true ) velocity.y += 350;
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
        // loadObjFromJSON('entities/FertileSoil/modular_village.json',
        // {
        //     position: {x: 550, y: 0, z: 0},
        //     scale: {x: 0, y: 0, z: 0},
        //     rotation: {x: 0, y: 0, z: 0}
        // });
        // loadObjFromJSON('entities/FertileSoil/modular_temple.json',
        // {
        //     position: {x: 0, y: 0, z: 550},
        //     scale: {x: 0, y: 0, z: 0},
        //     rotation: {x: 0, y: 0, z: 0}
        // });
        // loadObjFromJSON('entities/FertileSoil/modular_terrain.json');
        //loadObjFromJSON('entities/scene.json');
        loadObjFromJSON('entities/town.json');
    }

    function init(){
        camera = new THREE.PerspectiveCamera( 75, window.innerWidth / window.innerHeight, 0.1, 1000 );
        camera.position.y = playerHeight;
        playerCollider.setPosition(camera.position);

        scene = new THREE.Scene();
        scene.background = new THREE.Color( 0x333333 );
        scene.fog = new THREE.Fog( 0x333333, 0, 750 );

        sceneLights = SceneLighting.create(scene);
        SceneLighting.apply(sceneLights, SceneLighting.preset(null));

        initControls();

        initScene();

        renderer = new THREE.WebGLRenderer( { antialias: true } );
        renderer.setPixelRatio( window.devicePixelRatio );
        renderer.setSize( window.innerWidth, window.innerHeight );
        document.body.appendChild( renderer.domElement );

        window.addEventListener( 'resize', onWindowResize, false );
    }

    function onWindowResize() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize( window.innerWidth, window.innerHeight );
    }
    
    function animate() {
        requestAnimationFrame( animate );
        if ( controls.isLocked === true ) {
            var time = performance.now();
            var delta = Math.min(( time - prevTime ) / 1000, 0.05);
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
            var contact = playerCollider.move(horizontal, velocity.y * delta, velocity.y <= 0);
            playerCollider.getPosition(camera.position);
            canJump = contact.grounded;
            if ((contact.grounded && velocity.y < 0) || (contact.hitCeiling && velocity.y > 0)) velocity.y = 0;
            prevTime = time;
        }

        var pinkie = scene.getObjectByName("Prop_Barrel_1", true);
        if(pinkie){
            pinkie.rotation.y += 0.01;
            collisionWorld.update(pinkie);
        }
        var skyFrame = SceneSkyboxes.tick(skyResource, skybox, camera, performance.now() / 1000, skyStartedAt);
        if (skyFrame && skybox.timeOfDay.mode === 'cycle') {
            var daylight = SceneLighting.applyCycle(sceneLights, sceneLighting, skyFrame.elevation, skyFrame.azimuth);
            scene.fog.color.copy(nightFog).lerp(dayFog, daylight);
        }
        renderer.render( scene, camera );
    }
    
    function loadObjFromJSON(path, offset){
        var xobj = new XMLHttpRequest();
        xobj.overrideMimeType("application/json");
        xobj.open('GET', path, true); // Replace 'my_data' with the path to your file
        xobj.onreadystatechange = function () {
            if (xobj.readyState == 4 && xobj.status == "200") {
                // Required use of an anonymous callback as .open will NOT return a value but simply returns undefined in asynchronous mode
                
                try {
                    var raw = JSON.parse(xobj.responseText);
                    var result = SceneSkyboxes.normalize(raw);
                    if (!Array.isArray(raw)) {
                        var lighting = SceneLighting.normalize(raw.lighting, result.skybox);
                        SceneSkyboxes.prepare(result.skybox, camera, 0x333333).then(function(prepared) {
                            var oldRenderer = renderer;
                            document.body.replaceChild(prepared.renderer.domElement, oldRenderer.domElement);
                            renderer = prepared.renderer;
                            renderer.setSize(window.innerWidth, window.innerHeight);
                            SceneSkyboxes.apply(scene, prepared.skybox, prepared.resource, 0x333333);
                            SceneSkyboxes.dispose(skyResource);
                            skybox = prepared.skybox;
                            skyResource = prepared.resource;
                            skyStartedAt = performance.now() / 1000;
                            sceneLighting = lighting;
                            SceneLighting.apply(sceneLights, lighting);
                            if (SceneSkyboxes.procedural(skybox) && skybox.timeOfDay.mode !== 'manual') {
                                SceneLighting.positionSun(sceneLights, skybox.parameters.elevation, skybox.parameters.azimuth);
                            } else sceneLights.sun.position.set(20, 40, 25);
                            oldRenderer.dispose();
                            document.getElementById('game-status').textContent = '';
                        }).catch(function(error) {
                            console.error('Failed to load scene skybox', error);
                            document.getElementById('game-status').textContent = 'Could not load scene sky: ' + error.message;
                        });
                    }
                    result.objects.forEach((item) => loadObj(item, offset));
                } catch (error) {
                    console.error('Failed to read scene ' + path, error);
                    document.getElementById('game-status').textContent = 'Could not load scene: ' + error.message;
                }
            }
        };
        xobj.send(null);
    }

    function loadObj(entity, offset){
        if(!offset){
            offset = {
                position: {x: 0, y: 0, z: 0},
                scale: {x: 0, y: 0, z: 0},
                rotation: {x: 0, y: 0, z: 0}
            }
        }

        loadSceneAsset(entity.mesh, entity.material).then(function(result) {
            var obj = result.object;
            obj.name = entity.name;
            obj.position.set(entity.position.x + offset.position.x, entity.position.y + offset.position.y, entity.position.z + offset.position.z);
            obj.scale.set(entity.scale.x + offset.scale.x, entity.scale.y + offset.scale.y, entity.scale.z + offset.scale.z);
            obj.rotation.set(entity.rotation.x + offset.rotation.x, entity.rotation.y + offset.rotation.y, entity.rotation.z + offset.rotation.z);
            scene.add(obj);
            collisionWorld.add(obj);
        }).catch(function(error) {
            console.error('Failed to load ' + entity.mesh, error);
        });
    }
}();