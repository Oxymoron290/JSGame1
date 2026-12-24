import { Euler, Quaternion, Vector3 } from 'three';
import { townFortifications, rampartHeight } from './town-fortifications.mjs';

const round = value => Number(value.toFixed(6)) || 0;
const vector = value => ({ x: round(value.x), y: round(value.y), z: round(value.z) });
const assets = 'assets/generated/town-fortifications/';
export function desertCityGateway(route) {
    const finish = route.at(-1), previous = route.at(-2);
    const forward = new Vector3(finish.x - previous.x, 0, finish.z - previous.z).normalize();
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(forward.z, -forward.x));
    const anchor = new Vector3(finish.x, 0.45, finish.z);
    function point(x, y = 0, z = 0) {
        return new Vector3(x - 850, y, z).applyQuaternion(rotation).add(anchor);
    }
    const source = townFortifications().gateObjects.map(item => structuredClone(item));
    for (const [from, to] of [[-130, -30], [30, 130]]) {
        source.push({
            name: 'City wall entrance flank ' + from, mesh: assets + 'curtain-wall.obj',
            material: assets + 'fortifications.mtl',
            position: { x: 732, y: 0, z: to }, scale: { x: 2.4, y: rampartHeight / 11.8, z: (to - from) / 10 },
            rotation: { x: 0, y: 0, z: 0 }
        });
        source.push({
            name: 'City wall entrance foundation ' + from, mesh: assets + 'stone-block.obj',
            material: assets + 'fortifications.mtl',
            position: { x: 744, y: -3, z: (from + to) / 2 },
            scale: { x: 24, y: 6, z: to - from }, rotation: { x: 0, y: 0, z: 0 }
        });
    }
    const objects = source.map(item => {
        const q = new Quaternion().setFromEuler(new Euler(item.rotation.x, item.rotation.y, item.rotation.z));
        const e = new Euler().setFromQuaternion(rotation.clone().multiply(q));
        return { ...item, name: item.name.replace('City wall ', 'Desert city entrance '),
            position: vector(point(item.position.x, item.position.y, item.position.z)),
            rotation: vector(e) };
    });
    objects.push({
        name: 'Desert city entrance approach ground',
        mesh: 'assets/generated/countryside-desert/trail-spur.obj',
        material: 'assets/generated/countryside-desert/desert.mtl',
        position: vector(point(770, 0.2)), scale: { x: 60, y: 1, z: 200 },
        rotation: { x: 0, y: Math.atan2(forward.x, forward.z), z: 0 }
    });
    const desertArrival = vector(point(870, 0.2));
    const desertTrigger = vector(point(720, 0));
    const travel = {
        arrivals: {
            start: { position: { x: 0, y: 0.65, z: 0 }, yaw: 0 },
            fromTown: { position: desertArrival, yaw: Math.atan2(forward.x, forward.z) }
        },
        gates: [{
            id: 'enter-town', center: desertTrigger, normal: vector(forward),
            halfWidth: 18, minY: 0.4, maxY: 28,
            destination: { scene: 'entities/town.json', arrival: 'fromDesert' }
        }]
    };
    function clear(x, z, radius) {
        const dx = x - finish.x, dz = z - finish.z;
        const along = dx * forward.x + dz * forward.z;
        const across = dx * -forward.z + dz * forward.x;
        return along + radius < -32 || along - radius > 180 || Math.abs(across) - radius > 140;
    }
    return { objects, travel, clear, point, forward };
}
