import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Euler, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

export const BASGIATH_HORIZONTAL_SCALE = 4;
export const basgiathHorizontalScale = key => ['interior', 'exterior'].includes(key) ? 1 : BASGIATH_HORIZONTAL_SCALE;
const mixesHeight = angle => Math.abs(Math.sin(angle)) > 1e-8;

function stretchTiltedObj(object, assets, factor) {
    const { mesh, rotation, scale } = object;
    if (!mesh.endsWith('.obj') || !object.material || object.animation || object.motion) {
        throw new Error('Expected a static tilted Basgiath OBJ with an explicit material: ' + mesh);
    }
    const transformKey = JSON.stringify([mesh, object.material, rotation, scale, factor]);
    const hash = createHash('sha256').update(transformKey).digest('hex').slice(0, 12);
    const path = `assets/generated/basgiath-footprint/${mesh.split('/').at(-1).slice(0, -4)}-${hash}.obj`;
    if (!assets.has(path)) {
        // World-space stretching introduces shear on tilted models, which cannot be stored as rotation and scale.
        const orientation = new Quaternion().setFromEuler(new Euler(rotation.x, rotation.y, rotation.z));
        const stretch = new Matrix4().makeScale(factor, 1, factor);
        const transform = new Matrix4().compose(new Vector3(), orientation, new Vector3().copy(scale)).premultiply(stretch);
        const normals = new Matrix3().getNormalMatrix(transform);
        const source = readFileSync(new URL('../public/' + mesh, import.meta.url), 'utf8');
        const contents = source.replace(/^[ \t]*(v|vn)[ \t]+(\S+)[ \t]+(\S+)[ \t]+(\S+)/gm,
            (line, type, x, y, z) => {
                const point = new Vector3(Number(x), Number(y), Number(z));
                if (type === 'v') point.applyMatrix4(transform);
                else point.applyNormalMatrix(normals);
                return `${type} ${point.toArray().join(' ')}`;
            }).replace(/^[ \t]*mtllib[ \t]+[^\r\n]+/gm, `mtllib ../../${object.material.slice('assets/'.length)}`);
        assets.set(path, contents.replace(/\r\n/g, '\n'));
    }
    return { mesh: path, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } };
}

export function expandBasgiathFootprint(scene, assets = new Map(), factor = BASGIATH_HORIZONTAL_SCALE) {
    const stretchPoint = ({ x, y, z }) => ({ x: x * factor, y, z: z * factor });
    return {
        ...scene,
        fog: { near: scene.fog.near * factor, far: scene.fog.far * factor },
        arrivals: Object.fromEntries(Object.entries(scene.arrivals).map(([id, arrival]) =>
            [id, { ...arrival, position: stretchPoint(arrival.position) }])),
        gates: scene.gates.map(gate => ({
            ...gate, center: stretchPoint(gate.center), halfWidth: gate.halfWidth * factor
        })),
        objects: scene.objects.map(object => {
            const { footprintAnchor, ...placement } = object;
            if (factor === 1) return placement;
            placement.position = stretchPoint(object.position);
            if (footprintAnchor) {
                // Move an obstacle assembly with the terrain without scaling its shape or part spacing.
                placement.position = {
                    x: object.position.x + footprintAnchor.x * (factor - 1),
                    y: object.position.y,
                    z: object.position.z + footprintAnchor.z * (factor - 1)
                };
                return placement;
            }
            if (object.animation !== undefined) return placement;
            if (mixesHeight(object.rotation.x) || mixesHeight(object.rotation.z)) {
                return { ...placement, ...stretchTiltedObj(object, assets, factor) };
            }
            return { ...placement, scale: stretchPoint(object.scale) };
        })
    };
}
