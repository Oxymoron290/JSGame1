import * as THREE from 'three';

(function () {
    'use strict';

    var presets = {
        default: { skyColor: '#eeeeff', groundColor: '#777788', ambientIntensity: 0.75, sunColor: '#ffffff', sunIntensity: 0, localIntensity: 1 },
        day: { skyColor: '#eeeeff', groundColor: '#777788', ambientIntensity: 0.75, sunColor: '#fff2db', sunIntensity: 0.45, localIntensity: 0.5 },
        morning: { skyColor: '#ffe2c0', groundColor: '#80656a', ambientIntensity: 0.55, sunColor: '#ffc99e', sunIntensity: 0.35, localIntensity: 0.35 },
        night: { skyColor: '#7185c9', groundColor: '#222940', ambientIntensity: 0.2, sunColor: '#8198e0', sunIntensity: 0.1, localIntensity: 0.15 },
        alien: { skyColor: '#dfbaf2', groundColor: '#70527a', ambientIntensity: 0.55, sunColor: '#e8b8ff', sunIntensity: 0.3, localIntensity: 0.35 },
        space: { skyColor: '#7286be', groundColor: '#202038', ambientIntensity: 0.15, sunColor: '#9eafff', sunIntensity: 0.2, localIntensity: 0.1 },
        proceduralDay: { skyColor: '#eeeeff', groundColor: '#a4a4b0', ambientIntensity: 7, sunColor: '#fff2db', sunIntensity: 6.25, localIntensity: 3.5 },
        proceduralNight: { skyColor: '#788fce', groundColor: '#303a56', ambientIntensity: 1.75, sunColor: '#aabaff', sunIntensity: 1, localIntensity: 1.75 }
    };

    function preset(skybox) {
        var type = skybox && typeof skybox === 'object' ? skybox.type : skybox;
        var key = type === null ? 'default' : (['sky', 'skymesh', 'skynode'].includes(type) ?
            (skybox.timeOfDay && skybox.timeOfDay.mode === 'night' ? 'proceduralNight' : 'proceduralDay') : type);
        if (!Object.prototype.hasOwnProperty.call(presets, key)) throw new Error('Unknown lighting preset: ' + key);
        return Object.assign({}, presets[key]);
    }

    function normalize(value, skybox) {
        if (value === undefined) {
            if (skybox && skybox.timeOfDay && skybox.timeOfDay.mode === 'manual') return Object.assign({}, presets.day);
            return preset(skybox);
        }
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid scene lighting.');
        var result = {};
        ['skyColor', 'groundColor', 'sunColor'].forEach(function (key) {
            if (typeof value[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(value[key])) throw new Error('Invalid lighting ' + key + '.');
            result[key] = value[key].toLowerCase();
        });
        ['ambientIntensity', 'sunIntensity', 'localIntensity'].forEach(function (key) {
            if (!Number.isFinite(value[key]) || value[key] < 0) throw new Error('Invalid lighting ' + key + '.');
            result[key] = value[key];
        });
        if (value.mode !== undefined) {
            if (!['fixed', 'cycle'].includes(value.mode)) throw new Error('Invalid lighting mode.');
            result.mode = value.mode;
        }
        return result;
    }

    function create(scene) {
        var ambient = new THREE.HemisphereLight();
        ambient.position.set(0.5, 1, 0.75);
        var sun = new THREE.DirectionalLight();
        sun.position.set(20, 40, 25);
        var local = new THREE.PointLight(0xafafaf, 1, 100);
        local.position.set(15, 15, 15);
        scene.add(ambient, sun, local);
        return { ambient: ambient, sun: sun, local: local };
    }

    function apply(lights, settings) {
        lights.ambient.color.set(settings.skyColor);
        lights.ambient.groundColor.set(settings.groundColor);
        lights.ambient.intensity = settings.ambientIntensity;
        lights.sun.color.set(settings.sunColor);
        lights.sun.intensity = settings.sunIntensity;
        lights.local.intensity = settings.localIntensity;
    }

    var nightColor = new THREE.Color();
    var dayColor = new THREE.Color();
    function positionSun(lights, elevation, azimuth) {
        lights.sun.position.setFromSphericalCoords(40, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth));
        if (elevation < 0) lights.sun.position.negate();
    }
    function applyCycle(lights, day, elevation, azimuth) {
        var night = presets.proceduralNight;
        var blend = globalThis.SceneSkyboxes.daylight(elevation);
        function mixColor(target, key) {
            target.copy(nightColor.set(night[key])).lerp(dayColor.set(day[key]), blend);
        }
        mixColor(lights.ambient.color, 'skyColor');
        mixColor(lights.ambient.groundColor, 'groundColor');
        mixColor(lights.sun.color, 'sunColor');
        lights.ambient.intensity = THREE.MathUtils.lerp(night.ambientIntensity, day.ambientIntensity, blend);
        lights.sun.intensity = THREE.MathUtils.lerp(night.sunIntensity, day.sunIntensity, blend);
        lights.local.intensity = THREE.MathUtils.lerp(night.localIntensity, day.localIntensity, blend);
        positionSun(lights, elevation, azimuth);
        return blend;
    }

    function applyFrame(lights, settings, elevation, azimuth) {
        if (settings.mode !== 'fixed') return applyCycle(lights, settings, elevation, azimuth);
        apply(lights, settings);
        return globalThis.SceneSkyboxes.daylight(elevation);
    }

    globalThis.SceneLighting = { preset: preset, normalize: normalize, create: create, apply: apply,
        applyCycle: applyCycle, applyFrame: applyFrame, positionSun: positionSun };
}());
