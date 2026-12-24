import {
    BufferAttribute, BufferGeometry, CircleGeometry, DataTexture, DynamicDrawUsage, Group,
    LinearFilter, MathUtils, Mesh, MeshBasicMaterial, Points, PointsMaterial, SRGBColorSpace, Vector3
} from 'three';

const CELESTIAL_AXIS = new Vector3(0, Math.SQRT1_2, -Math.SQRT1_2);
const UP = new Vector3(0, 1, 0);

function moonTexture() {
    const size = 128, pixels = new Uint8Array(size * size * 4);
    const craters = [
        [-0.48, 0.3, 0.2], [-0.2, 0.48, 0.13], [0.35, 0.26, 0.17],
        [0.22, -0.46, 0.13], [-0.3, -0.2, 0.1], [0.57, -0.12, 0.09],
        [-0.5, -0.48, 0.08], [0.06, 0.1, 0.07], [0.08, -0.72, 0.08]
    ];
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const u = (x + 0.5) * 2 / size - 1, v = (y + 0.5) * 2 / size - 1;
            const radiusSquared = u * u + v * v;
            if (radiusSquared > 1) continue;
            const noise = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
            let shade = 0.72 + 0.24 * Math.sqrt(1 - radiusSquared) + (noise - Math.floor(noise) - 0.5) * 0.07;
            shade -= 0.2 * Math.exp(-((u + 0.25) ** 2 / 0.22 + (v - 0.25) ** 2 / 0.35));
            for (const [cx, cy, radius] of craters) {
                const distance = Math.hypot(u - cx, v - cy) / radius;
                shade -= 0.15 * Math.max(0, 1 - distance * distance);
                const rim = (distance - 1) / 0.12;
                shade += 0.1 * Math.exp(-rim * rim);
            }
            const value = Math.round(MathUtils.clamp(shade, 0, 1) * 255);
            const offset = (y * size + x) * 4;
            pixels.set([value, value, value, 255], offset);
        }
    }
    const texture = new DataTexture(pixels, size, size);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

export class NightSky extends Group {
    constructor() {
        super();
        this.name = 'Night sky';
        this.visible = false;
        this.direction = new Vector3();
        this.horizon = new Vector3();
        const coordinates = [], count = 2400;
        let seed = 12037;
        function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
        for (let i = 0; i < count; i++) {
            const y = random() * 2 - 1, angle = random() * Math.PI * 2;
            const radius = Math.sqrt(1 - y * y);
            coordinates.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(new Float32Array(coordinates), 3));
        geometry.setAttribute('color', new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage));
        geometry.setIndex(new BufferAttribute(new Uint16Array(count), 1).setUsage(DynamicDrawUsage));
        geometry.setDrawRange(0, 0);
        this.stars = new Points(geometry, new PointsMaterial({
            color: 0xffffff, size: 2, sizeAttenuation: false, vertexColors: true, fog: false,
            transparent: true, opacity: 0, depthWrite: false, toneMapped: false
        }));
        this.stars.name = 'Rotating stars';
        this.stars.frustumCulled = false;
        this.stars.renderOrder = 1;
        this.moon = new Mesh(new CircleGeometry(1, 64), new MeshBasicMaterial({
            color: 0xf4f1de, map: moonTexture(), fog: false, transparent: true,
            opacity: 0, depthWrite: false, toneMapped: false
        }));
        this.moon.name = 'Moon';
        this.moon.frustumCulled = false;
        this.moon.renderOrder = 2;
        this.add(this.stars, this.moon);
    }

    update(camera, frame, nightFactor, showStars) {
        camera.getWorldPosition(this.position);
        const hour = frame.hour === undefined ? 0 : frame.hour;
        this.stars.quaternion.setFromAxisAngle(CELESTIAL_AXIS, -hour * Math.PI / 12);
        this.stars.scale.setScalar(camera.far * 0.8);
        this.stars.material.opacity = nightFactor;
        this.stars.visible = showStars && nightFactor > 0;
        if (this.stars.visible) this.updateStars();

        this.direction.setFromSphericalCoords(1, MathUtils.degToRad(90 - frame.elevation), MathUtils.degToRad(frame.azimuth)).negate();
        const distance = camera.far * 0.72;
        this.moon.position.copy(this.direction).multiplyScalar(distance);
        this.moon.scale.setScalar(distance * Math.tan(MathUtils.degToRad(1)));
        this.moon.lookAt(this.position);
        this.moon.material.opacity = nightFactor * MathUtils.smoothstep(this.direction.y, 0, Math.sin(MathUtils.degToRad(4)));
        this.moon.visible = this.moon.material.opacity > 0;
        this.visible = this.stars.visible || this.moon.visible;
    }

    updateStars() {
        this.horizon.copy(UP).applyQuaternion(this.stars.quaternion.clone().invert());
        const geometry = this.stars.geometry;
        const positions = geometry.attributes.position, colors = geometry.attributes.color, indices = geometry.index;
        let count = 0, changed = false;
        for (let i = 0; i < positions.count; i++) {
            const altitude = positions.getX(i) * this.horizon.x + positions.getY(i) * this.horizon.y + positions.getZ(i) * this.horizon.z;
            if (altitude <= 0) continue;
            const brightness = MathUtils.smoothstep(altitude, 0, 0.08);
            colors.setXYZ(i, brightness, brightness, brightness);
            if (indices.array[count] !== i) {
                indices.array[count] = i;
                changed = true;
            }
            count++;
        }
        geometry.setDrawRange(0, count);
        if (changed) indices.needsUpdate = true;
        colors.needsUpdate = true;
    }

    dispose() {
        this.removeFromParent();
        this.stars.geometry.dispose();
        this.stars.material.dispose();
        this.moon.geometry.dispose();
        this.moon.material.map.dispose();
        this.moon.material.dispose();
    }
}
