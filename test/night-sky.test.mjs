import test from 'node:test';
import assert from 'node:assert/strict';
import { MathUtils, PerspectiveCamera, Scene, Vector3 } from 'three';
import { NightSky } from '../public/night-sky.js';
import '../public/skyboxes.js';

const skies = globalThis.SceneSkyboxes;
const settings = { startHour: 0, duration: 240 };

function update(night, camera, elapsed, stars = true) {
    const frame = skies.cycleAt(settings, elapsed);
    night.update(camera, frame, 1 - skies.daylight(frame.elevation), stars);
    return frame;
}

test('stars rotate around a fixed tilted pole and remain continuous through midnight', () => {
    const night = new NightSky(), camera = new PerspectiveCamera(75, 1, 0.1, 320);
    update(night, camera, 0);
    const before = night.stars.quaternion.clone();
    const pole = new Vector3(0, Math.SQRT1_2, -Math.SQRT1_2);
    const star = new Vector3().fromBufferAttribute(night.stars.geometry.attributes.position, 0);
    const start = star.clone().applyQuaternion(before);
    update(night, camera, 30);
    assert.ok(Math.abs(before.angleTo(night.stars.quaternion) - Math.PI / 4) < 1e-8);
    const end = star.clone().applyQuaternion(night.stars.quaternion);
    assert.ok(Math.abs(start.dot(pole) - end.dot(pole)) < 1e-8, 'stars must circle the celestial pole, not rotate with the camera');
    assert.ok(start.distanceTo(end) > 0.1);
    update(night, camera, 239.99);
    const midnightBefore = star.clone().applyQuaternion(night.stars.quaternion);
    update(night, camera, 240.01);
    assert.ok(midnightBefore.distanceTo(star.clone().applyQuaternion(night.stars.quaternion)) < 0.001);
    night.dispose();
});

test('a full celestial sphere supplies stars throughout the night while hiding and fading below-horizon points', () => {
    const night = new NightSky(), camera = new PerspectiveCamera();
    const positions = night.stars.geometry.attributes.position;
    assert.ok(Array.from(positions.array).every(Number.isFinite));
    assert.ok(Array.from({ length: positions.count }, (_, i) => positions.getY(i)).some(y => y < -0.5));
    for (const elapsed of [0, 25, 50, 190, 215, 240]) {
        update(night, camera, elapsed);
        const geometry = night.stars.geometry;
        assert.ok(geometry.drawRange.count > positions.count * 0.4 && geometry.drawRange.count < positions.count * 0.6);
        let dimmed = false;
        for (let i = 0; i < geometry.drawRange.count; i++) {
            const index = geometry.index.getX(i);
            const direction = new Vector3().fromBufferAttribute(positions, index).applyQuaternion(night.stars.quaternion);
            assert.ok(direction.y > 0, 'rotating stars must not appear through the ground or below the horizon');
            const brightness = geometry.attributes.color.getX(index);
            assert.ok(brightness > 0 && brightness <= 1);
            if (brightness < 0.5) dimmed = true;
        }
        assert.ok(dimmed, 'rising and setting stars must fade near the horizon');
    }
    night.dispose();
});

test('moon follows the opposite sun, rises at dusk, sets at dawn, and stays independent of the stars toggle', () => {
    const night = new NightSky(), camera = new PerspectiveCamera(75, 1, 0.1, 320);
    for (const elapsed of [0, 45, 80, 120, 160, 195, 240]) {
        const frame = update(night, camera, elapsed);
        const sun = new Vector3().setFromSphericalCoords(1,
            MathUtils.degToRad(90 - frame.elevation), MathUtils.degToRad(frame.azimuth));
        assert.ok(night.moon.position.clone().normalize().dot(sun) < -0.999999);
        assert.equal(night.moon.visible, frame.elevation < -1e-8);
        assert.ok(night.moon.position.length() + night.moon.scale.x < camera.far);
        if (night.moon.visible) assert.ok(night.moon.position.y > 0);
    }
    update(night, camera, 0, false);
    assert.equal(night.stars.visible, false);
    assert.equal(night.moon.visible, true);
    update(night, camera, 120);
    assert.equal(night.visible, false);
    night.dispose();
});

test('camera movement and render distance do not change celestial directions or the apparent moon size', () => {
    const night = new NightSky(), camera = new PerspectiveCamera(75, 1, 0.1, 320);
    new Scene().add(night);
    update(night, camera, 0);
    const direction = night.moon.position.clone().normalize();
    const angularRadius = night.moon.scale.x / night.moon.position.length();
    const rotation = night.stars.quaternion.clone();
    camera.position.set(200, 30, -400);
    camera.rotation.set(0.4, 1.2, 0);
    camera.far = 1000;
    update(night, camera, 0);
    night.updateMatrixWorld(true);
    assert.ok(night.position.distanceTo(camera.position) < 1e-8);
    assert.ok(night.stars.quaternion.angleTo(rotation) < 1e-8);
    assert.ok(night.moon.getWorldPosition(new Vector3()).sub(camera.position).normalize().distanceTo(direction) < 1e-8);
    assert.ok(Math.abs(night.moon.scale.x / night.moon.position.length() - angularRadius) < 1e-8);
    assert.equal(night.moon.material.fog, false);
    assert.equal(night.moon.material.depthWrite, false);
    night.dispose();
});

test('disposing the night sky removes it and releases its generated geometry, materials and texture', () => {
    const scene = new Scene(), night = new NightSky();
    scene.add(night);
    const resources = [night.stars.geometry, night.stars.material, night.moon.geometry, night.moon.material, night.moon.material.map];
    const disposed = [];
    for (const resource of resources) resource.addEventListener('dispose', () => disposed.push(resource));
    night.dispose();
    assert.equal(night.parent, null);
    assert.equal(new Set(disposed).size, resources.length);
});
