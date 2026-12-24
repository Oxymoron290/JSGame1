import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { normalWorldGeometry } from 'three/tsl';
import { Sky } from 'three/addons/objects/Sky.js';
import { SkyMesh, sky as skyNode } from 'three/addons/objects/SkyMesh.js';

(function () {
    'use strict';

    var skies = {
        day: { label: 'Day', fog: 0xafc4f2 },
        morning: { label: 'Morning', fog: 0xf9dfc4 },
        night: { label: 'Night', fog: 0x2e3b68 },
        alien: { label: 'Alien', fog: 0xd6c6ea },
        space: { label: 'Space', fog: 0x242e61 },
        sky: { label: 'Sky (WebGL)', fog: 0xafc4f2 },
        skymesh: { label: 'SkyMesh (WebGPU)', fog: 0xafc4f2 },
        skynode: { label: 'SkyNode (WebGPU)', fog: 0xafc4f2 }
    };
    var color = function (r, g, b) { return '#' + new THREE.Color(r, g, b).getHexString(); };
    var parameters = {
        elevation: { label: 'Sun elevation', value: 60, min: -90, max: 90, step: 0.1 },
        azimuth: { label: 'Sun azimuth', value: 45, min: -180, max: 180, step: 0.1 },
        exposure: { label: 'Exposure', value: 0.1, min: 0, max: 2, step: 0.01 },
        sunSize: { label: 'Sun size', value: 1, min: 0.01, max: 10, step: 0.01 },
        showSunDisc: { label: 'Show sun disc', value: true },
        rayleigh: { label: 'Rayleigh scattering', value: 3, min: 0, max: 10, step: 0.01 },
        mieCoefficient: { label: 'Mie scattering', value: 0.025, min: 0, max: 2, step: 0.001 },
        mieDirectionalG: { label: 'Mie direction', value: 0.7, min: -0.99, max: 0.99, step: 0.01 },
        mieDirectionalGSpread: { label: 'Mie direction spread', value: 0, min: 0, max: 1, step: 0.01 },
        mieColor: { label: 'Mie color', value: color(0.451084, 0.681483, 1) },
        mieAlbedo: { label: 'Mie albedo', value: '#ffffff' },
        absorptionScale: { label: 'Absorption strength', value: 1, min: 0, max: 100, step: 0.1 },
        absorptionColor: { label: 'Absorption color', value: color(0.3125, 1, 0.04375) },
        cloudCoverage: { label: 'Cloud coverage', value: 0.4, min: 0, max: 1, step: 0.01 },
        cloudDensity: { label: 'Cloud density', value: 0.4, min: 0, max: 1, step: 0.01 },
        cloudElevation: { label: 'Cloud elevation', value: 0.5, min: 0, max: 1, step: 0.01 },
        cloudScale: { label: 'Cloud scale', value: 0.0002, min: 0, max: 0.01, step: 0.00001 },
        cloudSpeed: { label: 'Cloud speed', value: 0.00002, min: 0, max: 0.01, step: 0.00001 }
    };

    var starFields = new WeakMap();
    function type(value) { return value && typeof value === 'object' ? value.type : value; }
    function procedural(value) { return ['sky', 'skymesh', 'skynode'].includes(type(value)); }
    function defaults(id) {
        var result = {};
        Object.keys(parameters).forEach(function (key) { result[key] = parameters[key].value; });
        return { type: id, parameters: result, timeOfDay: { mode: 'day', duration: 300, startHour: 12, stars: true } };
    }
    function normalizeSky(value) {
        if (value === undefined || value === null) return null;
        if (typeof value === 'string' && Object.hasOwn(skies, value) && !procedural(value)) return value;
        if (!value || typeof value !== 'object' || Array.isArray(value) || !procedural(value) ||
            !value.parameters || typeof value.parameters !== 'object' || Array.isArray(value.parameters)) {
            throw new Error('Invalid skybox configuration.');
        }
        var result = defaults(value.type);
        Object.keys(parameters).forEach(function (key) {
            var definition = parameters[key], input = value.parameters[key];
            if (input === undefined) return;
            if (typeof definition.value === 'number') {
                if (!Number.isFinite(input) || input < definition.min || input > definition.max) throw new Error('Invalid sky ' + key + '.');
            } else if (typeof definition.value === 'boolean') {
                if (typeof input !== 'boolean') throw new Error('Invalid sky ' + key + '.');
            } else if (typeof input !== 'string' || !/^#[0-9a-f]{6}$/i.test(input)) {
                throw new Error('Invalid sky ' + key + '.');
            }
            result.parameters[key] = input;
        });
        if (value.timeOfDay === undefined) {
            result.timeOfDay = { mode: 'manual', duration: 300, startHour: 12, stars: false };
        } else {
            var time = value.timeOfDay;
            if (!time || typeof time !== 'object' || Array.isArray(time) ||
                !['manual', 'day', 'night', 'cycle'].includes(time.mode) ||
                !Number.isFinite(time.duration) || time.duration < 10 || time.duration > 86400 ||
                !Number.isFinite(time.startHour) || time.startHour < 0 || time.startHour >= 24 ||
                typeof time.stars !== 'boolean') throw new Error('Invalid time of day settings.');
            result.timeOfDay = { mode: time.mode, duration: time.duration, startHour: time.startHour, stars: time.stars };
        }
        return result;
    }
    function cycleAt(settings, elapsed) {
        var hour = ((settings.startHour + elapsed * 24 / settings.duration) % 24 + 24) % 24;
        var elevation = Math.sin((hour - 6) * Math.PI / 12) * 70;
        var azimuth = ((hour * 15 + 90) % 360) - 180;
        return { hour: hour, elevation: elevation, azimuth: azimuth };
    }
    function daylight(elevation) {
        var x = THREE.MathUtils.clamp((elevation + 8) / 20, 0, 1);
        return x * x * (3 - 2 * x);
    }
    function nightFactor(value, frame) {
        if (!procedural(value)) return ['night', 'space'].includes(type(value)) ? 1 : 0;
        var elevation = frame ? frame.elevation : value.timeOfDay.mode === 'cycle' ?
            cycleAt(value.timeOfDay, 0).elevation : value.parameters.elevation;
        return 1 - daylight(elevation);
    }
    function makeStars(resource) {
        var coordinates = [], seed = 12037;
        function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
        for (var i = 0; i < 1200; i++) {
            var y = 0.02 + random() * 0.98;
            var angle = random() * Math.PI * 2;
            var radius = Math.sqrt(1 - y * y);
            coordinates.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        }
        var geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3));
        var material = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false,
            transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
        var stars = new THREE.Points(geometry, material);
        stars.frustumCulled = false;
        stars.renderOrder = 1;
        starFields.set(resource, stars);
    }
    function normalize(data) {
        if (Array.isArray(data)) return { skybox: null, objects: data };
        if (!data || !Array.isArray(data.objects)) throw new Error('Scene JSON must contain an objects array.');
        return { skybox: normalizeSky(data.skybox), objects: data.objects };
    }
    function load(value) {
        if (value === null || procedural(value)) return Promise.resolve(null);
        return new Promise(function (resolve, reject) {
            new THREE.TextureLoader().load('assets/skyboxes/skybox-' + value + '.png', function (texture) {
                texture.mapping = THREE.EquirectangularReflectionMapping;
                texture.colorSpace = THREE.SRGBColorSpace;
                resolve(texture);
            }, undefined, function () { reject(new Error('Could not load skybox: ' + value)); });
        });
    }
    function update(resource, value, renderer) {
        if (!resource || !procedural(value)) return;
        var uniforms = type(value) === 'sky' ? resource.material.uniforms : resource;
        var p = value.parameters;
        Object.keys(parameters).forEach(function (key) {
            if (key === 'elevation' || key === 'azimuth' || key === 'exposure') return;
            var uniform = uniforms[key];
            if (uniform.value && uniform.value.isColor) uniform.value.set(p[key]);
            else uniform.value = key === 'showSunDisc' ? Number(p[key]) : p[key];
        });
        var phi = THREE.MathUtils.degToRad(90 - p.elevation);
        var theta = THREE.MathUtils.degToRad(p.azimuth);
        uniforms.sunPosition.value.setFromSphericalCoords(1, phi, theta);
        if (renderer) renderer.toneMappingExposure = p.exposure;
    }
    function apply(scene, value, resource, defaultColor) {
        scene.backgroundNode = null;
        scene.background = new THREE.Color(defaultColor);
        if (resource && resource.isTexture) scene.background = resource;
        else if (resource && type(value) === 'skynode') scene.backgroundNode = resource;
        else if (resource) scene.add(resource);
        if (resource && starFields.has(resource)) scene.add(starFields.get(resource));
        if (scene.fog) scene.fog.color.setHex(value === null ? defaultColor :
            procedural(value) && value.timeOfDay.mode === 'night' ? skies.night.fog : skies[type(value)].fog);
    }
    function dispose(resource) {
        if (!resource) return;
        var stars = starFields.get(resource);
        if (stars) {
            if (stars.parent) stars.parent.remove(stars);
            stars.geometry.dispose();
            stars.material.dispose();
            starFields.delete(resource);
        }
        if (resource.parent) resource.parent.remove(resource);
        resource.dispose();
    }
    function tick(resource, value, camera, time, startedAt) {
        if (!resource || !procedural(value)) return;
        if (resource.isObject3D) resource.position.copy(camera.position);
        if (type(value) === 'sky') resource.material.uniforms.time.value = time;
        var info = value.timeOfDay.mode === 'cycle' ?
            cycleAt(value.timeOfDay, Math.max(0, time - (startedAt === undefined ? time : startedAt))) :
            { elevation: value.parameters.elevation, azimuth: value.parameters.azimuth };
        var uniforms = type(value) === 'sky' ? resource.material.uniforms : resource;
        uniforms.sunPosition.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - info.elevation), THREE.MathUtils.degToRad(info.azimuth));
        var stars = starFields.get(resource);
        if (stars) {
            stars.position.copy(camera.position);
            stars.scale.setScalar(camera.far * 0.8);
            stars.material.opacity = value.timeOfDay.stars ? 1 - daylight(info.elevation) : 0;
            stars.visible = stars.material.opacity > 0;
        }
        return info;
    }
    async function prepare(value, camera, defaultColor) {
        value = normalizeSky(value);
        var renderer, resource;
        try {
            renderer = ['skymesh', 'skynode'].includes(type(value)) ?
                new WebGPURenderer({ antialias: true, alpha: false }) : new THREE.WebGLRenderer({ antialias: true });
            renderer.setPixelRatio(window.devicePixelRatio);
            renderer.setSize(64, 64, false);
            if (procedural(value)) {
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                resource = type(value) === 'sky' ? new Sky() : type(value) === 'skymesh' ? new SkyMesh() : skyNode(normalWorldGeometry);
                if (resource.isObject3D) {
                    resource.scale.setScalar(10000);
                    resource.frustumCulled = false;
                }
                makeStars(resource);
                update(resource, value, renderer);
            } else {
                resource = await load(value);
            }
            var testScene = new THREE.Scene();
            var testCamera = camera.clone();
            apply(testScene, value, resource, defaultColor);
            tick(resource, value, testCamera, performance.now() / 1000);
            if (renderer.isWebGPURenderer) {
                await renderer.init();
                await renderer.renderAsync(testScene, testCamera);
            } else {
                renderer.render(testScene, testCamera);
            }
            if (resource && resource.parent === testScene) testScene.remove(resource);
            var stars = resource && starFields.get(resource);
            if (stars && stars.parent === testScene) testScene.remove(stars);
            return { renderer: renderer, resource: resource, skybox: value };
        } catch (error) {
            dispose(resource);
            if (renderer) renderer.dispose();
            throw error;
        }
    }

    globalThis.SceneSkyboxes = { skies: skies, parameters: parameters, type: type, procedural: procedural,
        defaults: defaults, normalize: normalize, normalizeSky: normalizeSky, cycleAt: cycleAt, daylight: daylight, nightFactor: nightFactor, load: load, update: update,
        apply: apply, dispose: dispose, tick: tick, prepare: prepare };
}());
