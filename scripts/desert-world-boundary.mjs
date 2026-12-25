const unit = 14, height = 224, ground = 0.62;
const round = value => Number(value.toFixed(6)) || 0;

export function desertWorldBoundary(bounds) {
    const minX = Math.ceil((bounds.minX + 140) / 56) * 56;
    const maxX = Math.floor((bounds.maxX - 140) / 56) * 56;
    const minZ = Math.ceil((bounds.minZ + 170) / 56) * 56;
    // Keep the recessed spawn entrance inside the game's 320-unit far plane.
    const north = Math.min(168, Math.floor((bounds.maxZ - 196) / 56) * 56);
    const caveFaceZ = north + 56, recess = 84;
    const vertices = [
        [minX, minZ], [maxX, minZ], [maxX, north], [recess, north],
        [recess, caveFaceZ], [-recess, caveFaceZ], [-recess, north], [minX, north]
    ].map(([x, z]) => ({ x, z }));
    const segments = vertices.map((a, i) => {
        const b = vertices[(i + 1) % vertices.length];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const tangent = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
        return { a, b, length, tangent, normal: { x: -tangent.z, z: tangent.x },
            doorway: a.z === caveFaceZ && b.z === caveFaceZ, rear: a.z >= north && b.z >= north };
    });
    const corners = vertices.map((point, i) => {
        const before = segments[(i + segments.length - 1) % segments.length], after = segments[i];
        return { point, before: before.normal, after: after.normal, rear: point.z >= north,
            inner: before.tangent.x * after.tangent.z - before.tangent.z * after.tangent.x > 0 };
    });
    const objects = [], rearFaces = [];
    const terraces = [4.2 * unit, 8.2 * unit, 12.2 * unit, height];
    function add(mesh, x, y, z, scale, yaw, label = 'boundary') {
        const item = {
            name: 'Desert ' + label + ' / ' + String(objects.length + 1).padStart(4, '0') + ' ' + mesh,
            mesh: 'assets/FertileSoil/modular_desert/' + mesh + '_Sandstone.obj',
            material: 'assets/FertileSoil/modular_desert/Materials_Modular_Desert.mtl',
            position: { x: round(x), y: round(y), z: round(z) },
            scale: { x: round(scale), y: round(scale), z: round(scale) }, rotation: { x: 0, y: round(yaw), z: 0 }
        };
        objects.push(item);
        return item;
    }
    for (const [index, segment] of segments.entries()) {
        const first = objects.length;
        const { a, tangent, normal, length } = segment;
        const yaw = Math.atan2(-normal.z, normal.x);
        for (let along = 0; along < length;) {
            const size = segment.doorway ? unit : Math.min(56, length - along);
            const x = a.x + tangent.x * (along + size / 2);
            const z = a.z + tangent.z * (along + size / 2);
            const top = segment.rear ? 4 * unit : height;
            const start = segment.doorway && Math.abs(x) < 28 ? top : 0;
            for (let y = start; y < top; y += size) {
                add('Cave_Terrain_Side_Mid', x + normal.x * size / 2, ground + y,
                    z + normal.z * size / 2, size, yaw);
            }
            along += size;
        }
        const start = corners[index].inner ? unit : 0;
        const end = length - (corners[(index + 1) % corners.length].inner ? unit : 0);
        for (const top of segment.rear ? [] : terraces) {
            for (let along = start; along < end; along += unit) {
                const x = a.x + tangent.x * (along + unit / 2) + normal.x * unit / 2;
                if (segment.doorway && Math.abs(x) < 28) continue;
                add('Cliff_Terrain_Side_Top', x,
                    ground + top - 1.2 * unit,
                    a.z + tangent.z * (along + unit / 2) + normal.z * unit / 2, unit, yaw);
            }
        }
        if (segment.rear) rearFaces.push(...objects.slice(first));
    }
    for (const corner of corners) {
        const first = objects.length;
        let { before, after } = corner;
        if (before.x * after.z - before.z * after.x > 0) [before, after] = [after, before];
        for (const top of corner.rear ? [] : terraces) {
            add('Cliff_Terrain_Corner_' + (corner.inner ? 'Inner' : 'Outer') + '_1x1_Top',
                corner.point.x + (before.x + after.x) * unit / 2, ground + top - 1.2 * unit,
                corner.point.z + (before.z + after.z) * unit / 2, unit, Math.atan2(-before.z, before.x));
        }
        if (corner.rear) rearFaces.push(...objects.slice(first));
    }
    const rearMountains = [];
    function peak(variant, x, y, z, scale, yaw) {
        rearMountains.push(add('Mountain_' + variant, x, y, z, scale, yaw, 'rear mountains'));
    }
    for (const side of [-1, 1]) {
        peak(side === -1 ? 2 : 1, side * 60, -2, caveFaceZ + 24, 18,
            side === -1 ? Math.PI / 2 : -Math.PI / 2);
        for (let i = 0; i < 6; i++) {
            peak(1 + (i + (side === 1 ? 2 : 0)) % 4, side * (130 + i * 110), -2,
                caveFaceZ + [4, 28, -8][i % 3], [28, 32, 36, 32, 36, 40][i], (i % 4) * Math.PI / 2);
        }
        for (let i = 0; i < 5; i++) {
            peak(1 + (i + (side === 1 ? 1 : 0)) % 4, side * (190 + i * 117), -3,
                north + [38, 24, 44, 32, 18][i], [24, 28, 22, 26, 30][i],
                ((i + 1) % 4) * Math.PI / 2);
        }
        peak(side === -1 ? 1 : 2, side * (maxX - 48), -2, north - 40, 70, side === -1 ? 0 : Math.PI);
    }
    // Keep the mountain bases above the vault rather than filling the walkable tunnel.
    peak(4, 0, 29.5, caveFaceZ + 52, 24, 0);
    peak(1, -8, 75.5, caveFaceZ + 52, 16, Math.PI / 2);
    peak(2, 8, 91.5, caveFaceZ + 54, 12, Math.PI);
    // The elevated mountain has an open base; native floor tiles face down over the cave.
    const caveRoof = [];
    for (let x = -2; x <= 2; x++) {
        for (let z = -2; z <= 2; z++) {
            const tile = add('Cave_Terrain_Floor_Normal', x * 24, 29.5,
                caveFaceZ + 52 + z * 24, 24, 0, 'cave mountain underside');
            tile.scale.y = -24;
            caveRoof.push(tile);
        }
    }
    function contains(x, z, radius = 0) {
        let inside = false;
        for (const { a, b, length, tangent } of segments) {
            if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) inside = !inside;
            const t = Math.max(0, Math.min(length, (x - a.x) * tangent.x + (z - a.z) * tangent.z));
            if (Math.hypot(x - a.x - t * tangent.x, z - a.z - t * tangent.z) < radius) return false;
        }
        return inside;
    }
    return { objects, segments, corners, contains, height, ground, terraces, rearFaces, rearMountains, caveRoof,
        cave: { originZ: caveFaceZ + 7, faceZ: caveFaceZ, entranceZ: caveFaceZ + 14,
            backWallZ: caveFaceZ + 112, arrivalZ: caveFaceZ - 32 } };
}
