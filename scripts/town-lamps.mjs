import { Vector3 } from 'three';

const isLamp = item => item.mesh.endsWith('/Prop_Lamp_Street.obj');
const isStone = item => /\/(?:(?:Cobblestone|Stone)_Floor_|Hilly_Prop_Rock_|Cliff_)/.test(item.mesh);
const clearance = 0.50001;
const radius = 48;
const round = value => Number(value.toFixed(6));

export function arrangeTownLamps(objects, bounds) {
    const ground = bounds(objects.find(item => item.name === 'Town ground'));
    const records = objects.filter(item => item.name !== 'Town ground')
        .map(item => ({ item, box: bounds(item) }));
    const named = new Map(records.map(record => [record.item.name, record]));
    const lamps = records.filter(record => isLamp(record.item));
    let moved = 0, maxDistance = 0;
    for (const lamp of lamps) {
        const base = named.get(lamp.item.name + ' base');
        if (!base) throw new Error('Missing lamp base: ' + lamp.item.name);
        const area = base.box.clone().union(lamp.box).expandByScalar(radius + clearance);
        const nearby = records.filter(record => record !== lamp && record !== base &&
            record.box.min.x < area.max.x && record.box.max.x > area.min.x &&
            record.box.min.z < area.max.z && record.box.max.z > area.min.z);
        const blocked = [];
        for (const other of nearby) {
            for (const part of [base, lamp]) {
                if (!(part === base && isStone(other.item)) &&
                    (part.box.min.y >= other.box.max.y || part.box.max.y <= other.box.min.y)) continue;
                blocked.push({
                    minX: other.box.min.x - part.box.max.x - clearance,
                    maxX: other.box.max.x - part.box.min.x + clearance,
                    minZ: other.box.min.z - part.box.max.z - clearance,
                    maxZ: other.box.max.z - part.box.min.z + clearance
                });
            }
        }
        function free(x, z) {
            return base.box.min.x + x >= ground.min.x && base.box.max.x + x <= ground.max.x &&
                base.box.min.z + z >= ground.min.z && base.box.max.z + z <= ground.max.z &&
                !blocked.some(box => x > box.minX + 1e-6 && x < box.maxX - 1e-6 &&
                    z > box.minZ + 1e-6 && z < box.maxZ - 1e-6);
        }
        if (free(0, 0)) continue;
        const xs = new Set([0]), zs = new Set([0]);
        for (const box of blocked) {
            for (const x of [box.minX, box.maxX]) if (Math.abs(x) <= radius) xs.add(x);
            for (const z of [box.minZ, box.maxZ]) if (Math.abs(z) <= radius) zs.add(z);
        }
        const candidates = [];
        for (const x of xs) {
            for (const z of zs) {
                const distance = x * x + z * z;
                if (distance <= radius * radius) candidates.push({ x, z, distance });
            }
        }
        candidates.sort((a, b) => a.distance - b.distance || a.x - b.x || a.z - b.z);
        const target = candidates.find(({ x, z }) => free(x, z));
        if (!target) throw new Error('No nearby dirt available for ' + lamp.item.name);
        for (const part of [base, lamp]) {
            const before = { ...part.item.position };
            part.item.position.x = round(before.x + target.x);
            part.item.position.z = round(before.z + target.z);
            part.box.translate(new Vector3(part.item.position.x - before.x, 0, part.item.position.z - before.z));
        }
        moved++;
        maxDistance = Math.max(maxDistance, Math.sqrt(target.distance));
    }
    return { checked: lamps.length, moved, maxDistance: round(maxDistance) };
}
