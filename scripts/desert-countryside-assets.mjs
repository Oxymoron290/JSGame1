import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Box3, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group,
    Mesh, MeshPhongMaterial, PlaneGeometry, CircleGeometry, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { closeCaveArchSide, closeCaveBase, closeCaveLedge } from './desert-cave-mouth.mjs';

const target = new URL('../public/assets/generated/countryside-desert/', import.meta.url);
const source = new URL('../public/assets/kenney/nature-kit/OBJ%20format/', import.meta.url);
export function prepareDesertAssets(chunks) {
    mkdirSync(target, { recursive: true });
    writeFileSync(new URL('cave-mouth-ledge.obj', target), closeCaveLedge(readFileSync(new URL(
        '../public/assets/FertileSoil/modular_desert/Cliff_Terrain_Side_Top_Sandstone.obj', import.meta.url), 'utf8')));
    const entranceBase = readFileSync(new URL('../public/assets/FertileSoil/modular_desert/' +
        'Cave_Cliff_Terrain_Entrance_Round_Base_Sandstone.obj', import.meta.url), 'utf8');
    const inwardBase = entranceBase.split(/\r?\n/).map(line => {
        if (line.startsWith('f ')) return 'f ' + line.slice(2).trim().split(/\s+/).reverse().join(' ');
        if (line.startsWith('vn ')) return 'vn ' + line.slice(3).trim().split(/\s+/).map(value => -Number(value)).join(' ');
        if (line.startsWith('mtllib ')) return 'mtllib ../../FertileSoil/modular_desert/Materials_Modular_Desert.mtl';
        return line;
    }).join('\n');
    writeFileSync(new URL('cave-entrance-round-base.obj', target),
        '# Native cave entrance base with corrected winding; source positions and UVs are unchanged.\n' + inwardBase);
    writeFileSync(new URL('cave-mouth-round-side.obj', target), closeCaveBase(inwardBase, true));
    writeFileSync(new URL('cave-mouth-flat-side.obj', target), closeCaveBase(readFileSync(new URL(
        '../public/assets/FertileSoil/modular_desert/Cave_Cliff_Terrain_Entrance_Flat_Base_Sandstone.obj',
        import.meta.url), 'utf8'), false));
    writeFileSync(new URL('cave-mouth-arch-side.obj', target), closeCaveArchSide(readFileSync(new URL(
        '../public/assets/FertileSoil/modular_desert/Cave_Cliff_Terrain_Entrance_Round_Top_Sandstone.obj',
        import.meta.url), 'utf8')));
    const exporter = new OBJExporter();
    const materials = {
        sand: [0.76, 0.65, 0.48], trail: [0.84, 0.75, 0.58], sandstone: [0.72, 0.50, 0.34],
        limestone: [0.80, 0.72, 0.56], sage: [0.45, 0.50, 0.34], olive: [0.35, 0.36, 0.20],
        straw: [0.63, 0.52, 0.29], wood: [0.37, 0.29, 0.21]
    };
    function material(name) { const result = new MeshPhongMaterial(); result.name = name; return result; }
    function save(name, object) {
        object.updateMatrixWorld(true);
        writeFileSync(new URL(name + '.obj', target), '# Desert scene: procedural geometry / CC0 Kenney Nature Kit derivatives.\n' +
            'mtllib desert.mtl\n' + exporter.parse(object).replace(/[ \t]+$/gm, ''));
    }
    function normalize(object) {
        object.updateMatrixWorld(true);
        const box = new Box3().setFromObject(object), center = box.getCenter(new Vector3());
        let radius = 0;
        object.traverse(mesh => {
            if (!mesh.isMesh) return;
            const p = mesh.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
                radius = Math.max(radius, Math.hypot(v.x - center.x, v.z - center.z));
            }
        });
        object.traverse(mesh => {
            if (!mesh.isMesh) return;
            const geometry = mesh.geometry.clone(), p = geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
                p.setXYZ(i, (v.x - center.x) / radius, (v.y - box.min.y) / (box.max.y - box.min.y),
                    (v.z - center.z) / radius);
            }
            geometry.computeVertexNormals();
            mesh.geometry = geometry;
        });
    }
    for (const [name, filename, color] of [
        ...[1, 2, 3, 4, 5].map(i => ['sandstone-' + i, 'rock_large' + i, i % 2 ? 'sandstone' : 'limestone']),
        ['scrub-1', 'plant_bush', 'sage'], ['scrub-2', 'plant_bushDetailed', 'olive'],
        ['scrub-3', 'plant_bushSmall', 'sage'], ['scrub-4', 'plant_bushLarge', 'straw'],
        ['dry-grass-1', 'grass', 'straw'], ['dry-grass-2', 'grass_dense', 'olive']
    ]) {
        const object = new OBJLoader().parse(readFileSync(new URL(filename + '.obj', source), 'utf8').replace(/^usemap .*$/gm, ''));
        normalize(object);
        object.traverse(child => { if (child.isMesh) child.material = material(color); });
        save(name, object);
    }
    for (let i = 1; i <= 3; i++) {
        const vertices = [0, 1, 0], indices = [], sides = 16;
        const rings = [[0.28, 0.85], [0.62, 0.42], [1, 0]];
        for (const [radius, height] of rings) {
            for (let slice = 0; slice < sides; slice++) {
                const angle = slice * Math.PI * 2 / sides;
                const y = height * (1 + 0.12 * Math.sin(angle * (i + 1)));
                vertices.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
            }
        }
        for (let slice = 0; slice < sides; slice++) indices.push(0, 1 + (slice + 1) % sides, 1 + slice);
        for (let ring = 0; ring < rings.length - 1; ring++) {
            for (let slice = 0; slice < sides; slice++) {
                const a = 1 + ring * sides + slice, b = 1 + ring * sides + (slice + 1) % sides;
                indices.push(a, b, a + sides, b, b + sides, a + sides);
            }
        }
        let geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
        geometry.setIndex(indices);
        geometry = geometry.toNonIndexed();
        const object = new Mesh(geometry, material(i === 2 ? 'limestone' : 'sand'));
        normalize(object);
        save('hill-' + i, object);
    }
    const deadwood = new Group();
    for (const [a, b, radius] of [
        [[0, 0, 0], [0.2, 5, 0], 0.3], [[0.2, 3, 0], [2, 5, 0.3], 0.18],
        [[0.15, 2, 0], [-1.4, 3, 0], 0.2], [[-1.4, 3, 0], [-1.8, 4.5, -0.5], 0.1],
        [[0.2, 4, 0], [0.1, 5.5, 1.2], 0.12]
    ]) {
        const start = new Vector3(...a), end = new Vector3(...b), delta = end.clone().sub(start);
        const branch = new Mesh(new CylinderGeometry(radius * 0.4, radius, delta.length(), 5), material('wood'));
        branch.position.copy(start).add(end).multiplyScalar(0.5);
        branch.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
        branch.updateMatrixWorld(true);
        branch.geometry.applyMatrix4(branch.matrixWorld);
        branch.position.set(0, 0, 0);
        branch.quaternion.identity();
        deadwood.add(branch);
    }
    normalize(deadwood);
    save('deadwood', deadwood);
    for (const [name, geometry, color] of [
        ['sand', new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 'sand'],
        ['trail-spur', new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 'trail'],
        ['clearing', new CircleGeometry(1, 48).rotateX(-Math.PI / 2), 'trail']
    ]) save(name, new Mesh(geometry, material(color)));
    for (const chunk of chunks) {
        const vertices = [], indices = [];
        for (const point of chunk.points) {
            for (const [side, shoulder] of [[-1, true], [-1, false], [1, false], [1, true]]) {
                const offset = (point.width / 2 + (shoulder ? 2 : 0)) * side;
                vertices.push(point.x - chunk.origin.x + point.nx * offset, shoulder ? -0.4 : 0,
                    point.z - chunk.origin.z + point.nz * offset);
            }
        }
        for (let i = 0; i < chunk.points.length - 1; i++) {
            for (let strip = 0; strip < 3; strip++) {
                const a = i * 4 + strip;
                indices.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        save(chunk.mesh, new Mesh(geometry, material('trail')));
    }
    writeFileSync(new URL('desert.mtl', target), Object.entries(materials).map(([name, rgb]) =>
        `newmtl ${name}\nKa 0 0 0\nKd ${rgb.join(' ')}\nKs 0 0 0\nNs 0\n`).join('\n'));
}
