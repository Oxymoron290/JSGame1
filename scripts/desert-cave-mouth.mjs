import { ShapeUtils, Vector2, Vector3 } from 'three';

function closeSurfaces(source, caps) {
    const lines = source.split(/\r?\n/);
    const vertices = lines.filter(line => line.startsWith('v ')).map(line =>
        line.trim().split(/\s+/).slice(1).map(Number));
    let normalCount = lines.filter(line => line.startsWith('vn ')).length;
    let uvCount = lines.filter(line => line.startsWith('vt ')).length;
    const additions = [];
    function cap(points, normal, axes) {
        const indices = points.map(point => {
            let index = vertices.findIndex(vertex =>
                vertex.every((value, i) => Math.abs(value - point[i]) < 0.00001));
            if (index < 0) {
                index = vertices.length;
                vertices.push(point);
                additions.push('v ' + point.join(' '));
            }
            return index + 1;
        });
        const contour = points.map(point => new Vector2(point[axes[0]], point[axes[1]]));
        const uvStart = uvCount + 1;
        for (const point of contour) additions.push(`vt ${point.x} ${point.y}`);
        uvCount += contour.length;
        additions.push('vn ' + normal.join(' '));
        normalCount++;
        for (const triangle of ShapeUtils.triangulateShape(contour, [])) {
            const [a, b, c] = triangle.map(i => new Vector3(...points[i]));
            if (b.sub(a).cross(c.sub(a)).dot(new Vector3(...normal)) < 0) triangle.reverse();
            additions.push('f ' + triangle.map(i =>
                `${indices[i]}/${uvStart + i}/${normalCount}`).join(' '));
        }
    }
    for (const [points, normal, axes] of caps) cap(points, normal, axes);
    return '# Native cave mouth piece with matching closed surfaces.\n' +
        lines.map(line => line.startsWith('mtllib ') ?
            'mtllib ../../FertileSoil/modular_desert/Materials_Modular_Desert.mtl' : line).join('\n') +
        '\n' + additions.join('\n') + '\n';
}

export function closeCaveLedge(source) {
    const caps = [
        [[[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1.2, 0.5], [-0.5, 1.2, -0.5]],
            [-1, 0, 0], [2, 1]],
        [[[-0.5, 0, -0.5], [-0.25, 0, 0], [-0.5, 0, 0.5]], [0, -1, 0], [0, 2]]
    ];
    for (const z of [-0.5, 0.5]) {
        caps.push([[[-0.5, 0, z], [-0.4330127, 0.5, z], [-0.25, 0.8660254, z],
            [0, 1, z], [0, 1.05, z], [-0.1, 1.15, z], [-0.25, 1.2, z], [-0.5, 1.2, z]],
        [0, 0, Math.sign(z)], [0, 1]]);
    }
    return closeSurfaces(source, caps);
}

export function closeCaveBase(source, rounded) {
    if (rounded) return closeSurfaces(source, [
        [[[-0.5, 0, -0.5], [-0.5, 0.04894348, -0.19098301], [-0.5, 0.19098301, 0.08778525],
            [-0.5, 0.41221475, 0.30901699], [-0.5, 0.69098301, 0.45105652],
            [-0.5, 1, 0.5], [-0.5, 0, 0.5]], [-1, 0, 0], [2, 1]],
        [[[-0.5, 0, -0.5], [0, 0, -0.5], [0.5, 0, -0.3660254], [0.8660254, 0, 0],
            [1, 0, 0.5], [-0.5, 0, 0.5]], [0, -1, 0], [0, 2]],
        [[[-0.5, 0, 0.5], [1, 0, 0.5], [0.75, 0.1339746, 0.5], [0.5669873, 0.5, 0.5],
            [0.5, 1, 0.5], [0.4330127, 1, 0.5], [0.25138071, 1, 0.49521709],
            [0, 1, 0.5], [-0.5, 1, 0.5]], [0, 0, 1], [0, 1]]
    ]);
    return closeSurfaces(source, [
        [[[-0.5, 0, -0.5], [-0.5, 0.19098301, -0.5], [-0.5, 0.41221475, -0.5],
            [-0.5, 1, -0.5], [-0.5, 1, 0.5], [-0.5, 0, 0.5]], [-1, 0, 0], [2, 1]],
        [[[-0.5, 0, 0.5], [0, 0, 0.5], [-0.25, 0.1339746, 0.5],
            [-0.4330127, 0.5, 0.5], [-0.5, 1, 0.5]], [0, 0, 1], [0, 1]],
        [[[-0.5, 0, -0.5], [-0.25, 0, -0.5], [0.125, 0, -0.25], [0.25, 0, 0],
            [0, 0, 0.5], [-0.5, 0, 0.5]], [0, -1, 0], [0, 2]],
        [[[-0.5, 1, -0.5], [-0.25, 1, 0], [-0.5, 1, 0.5]], [0, 1, 0], [0, 2]]
    ]);
}

export function closeCaveArchSide(source) {
    // Merge the native coplanar side triangle into the closure, avoiding overlapping faces.
    const merged = source.split(/\r?\n/).filter(line => !line.startsWith('f ') ||
        line.slice(2).trim().split(/\s+/).map(token => Number(token.split('/')[0]))
            .sort((a, b) => a - b).join(',') !== '26,27,28').join('\n');
    return closeSurfaces(merged, [
        [[[-0.5, 0, 0.5], [-0.5, 0.30901699, 0.45105652], [-0.5, 0.58778525, 0.30901699],
            [-0.5, 0.80901699, 0.08778525], [-0.5, 0.95105652, -0.19098301],
            [-0.5, 1, -0.5], [-0.5, 2, -0.5], [-0.5, 2, 0.5]], [-1, 0, 0], [2, 1]],
        [[[-0.5, 0, 0.5], [0, 0, 0.5], [0.4330127, 0, 0.5],
            [0.5, 0.30901699, 0.5], [0.5, 0.44840112, 0.5], [0.5, 0.58778525, 0.5],
            [0.5, 0.80901699, 0.5], [0.5, 0.95105652, 0.5], [0.5, 1, 0.5],
            [0.5, 2, 0.5], [-0.5, 2, 0.5]], [0, 0, 1], [0, 1]],
        [[[-0.5, 1, -0.5], [0, 1, -0.5], [0.25, 1.1339746, -0.5],
            [0.4330127, 1.5, -0.5], [0.5, 2, -0.5], [-0.5, 2, -0.5]], [0, 0, -1], [0, 1]],
        [[[-0.5, 2, -0.5], [0.5, 2, -0.5], [0.5669873, 2, -0.3660254],
            [0.75, 2, 0], [0.5, 2, 0.5], [-0.5, 2, 0.5]], [0, 1, 0], [0, 2]]
    ]);
}
