import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { BufferGeometry, CircleGeometry, Float32BufferAttribute, Mesh, MeshPhongMaterial, PlaneGeometry,
    Shape, ShapeGeometry, Vector2 } from 'three';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { closeCaveArchSide, closeCaveBase, closeCaveLedge } from './desert-cave-mouth.mjs';

const target = new URL('../public/assets/generated/countryside-forest/', import.meta.url);
const native = new URL('../public/assets/FertileSoil/modular_terrain/', import.meta.url);
function writeAsset(name, text) {
    const file = new URL(name, target);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
}
export function prepareForestAssets(chunks, groundTiles, ground, millYardOutline) {
    mkdirSync(target, { recursive: true });
    const groundFiles = new Set(groundTiles.map(tile => 'ground-' + tile.id + '.obj'));
    for (const file of readdirSync(target)) {
        if (/^ground-\d{4}\.obj$/.test(file) && !groundFiles.has(file)) unlinkSync(new URL(file, target));
    }
    const read = name => readFileSync(new URL(name + '.obj', native), 'utf8');
    const base = read('Cave_Cliff_Terrain_Entrance_Round_Base').split(/\r?\n/).map(line => {
        if (line.startsWith('f ')) return 'f ' + line.slice(2).trim().split(/\s+/).reverse().join(' ');
        if (line.startsWith('vn ')) return 'vn ' + line.slice(3).trim().split(/\s+/).map(value => -Number(value)).join(' ');
        return line;
    }).join('\n');
    for (const [name, text] of [
        ['cave-round', closeCaveBase(base, true)],
        ['cave-flat', closeCaveBase(read('Cave_Cliff_Terrain_Entrance_Flat_Base'), false)],
        ['cave-arch', closeCaveArchSide(read('Cave_Cliff_Terrain_Entrance_Round_Top'))],
        ['cave-ledge', closeCaveLedge(read('Cliff_Terrain_Side_Top'))]
    ]) {
        writeAsset(name + '.obj', text.replace(
            '../../FertileSoil/modular_desert/Materials_Modular_Desert.mtl',
            '../../FertileSoil/modular_terrain/Materials_Modular_Terrain.mtl'));
    }
    const exporter = new OBJExporter();
    function save(name, geometry, color) {
        const material = new MeshPhongMaterial();
        material.name = color;
        const object = new Mesh(geometry, material);
        object.updateMatrixWorld(true);
        writeAsset(name + '.obj', '# Forest countryside generated trail/stream geometry.\n' +
            'mtllib forest.mtl\n' + exporter.parse(object).replace(/[ \t]+$/gm, ''));
    }
    save('clearing', new CircleGeometry(1, 48).rotateX(-Math.PI / 2), 'trail');
    save('spur', new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 'trail');
    save('water-spur', new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 'water');
    save('fall-foot', new PlaneGeometry(1, 1), 'water');
    save('platform', new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 'grass');
    save('mill-yard', new ShapeGeometry(new Shape(millYardOutline.map(point =>
        new Vector2(point.u, -point.v)))).rotateX(-Math.PI / 2), 'trail');
    for (const chunk of chunks) {
        for (const water of [false, true]) {
            const vertices = [], indices = [], uvs = [], columns = water ? 2 : 4;
            for (const point of chunk.points) {
                for (let column = 0; column < columns; column++) {
                    const side = column < columns / 2 ? -1 : 1;
                    const shoulder = !water && (column === 0 || column === 3);
                    const offset = water ? point.riverOffset + point.riverWidth / 2 * side :
                        (point.width / 2 + (shoulder ? 2 : 0)) * side;
                    vertices.push(point.x - chunk.origin.x + point.nx * offset, water ? point.waterY : shoulder ? -0.4 : 0,
                        point.z - chunk.origin.z + point.nz * offset);
                    uvs.push(column / (columns - 1), point.s / 64);
                }
            }
            for (let i = 0; i < chunk.points.length - 1; i++) {
                for (let strip = 0; strip < columns - 1; strip++) {
                    const a = i * columns + strip;
                    indices.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
                }
            }
            const geometry = new BufferGeometry();
            geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
            geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
            geometry.setIndex(indices);
            geometry.computeVertexNormals();
            save((water ? 'stream-' : 'trail-') + chunk.id, geometry, water ? 'water' : 'trail');
        }
    }
    for (const tile of groundTiles) {
        const vertices = [], indices = [], uvs = [], columns = 17;
        for (let row = 0; row < columns; row++) {
            for (let column = 0; column < columns; column++) {
                const x = tile.x + column * 8, z = tile.z + row * 8;
                vertices.push(column * 8 - 64, ground.heightAt(x, z), row * 8 - 64);
                uvs.push(column / 16, row / 16);
            }
        }
        for (let row = 0; row < columns - 1; row++) {
            for (let column = 0; column < columns - 1; column++) {
                const a = row * columns + column;
                indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
        geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        save('ground-' + tile.id, geometry, 'grass');
    }
    writeAsset('forest.mtl', 'newmtl trail\nKa 0 0 0\nKd 0.42 0.32 0.19\nKs 0 0 0\nNs 0\n\n' +
        'newmtl water\nKa 0 0 0\nKd 0.16 0.43 0.48\nKs 0.3 0.3 0.3\nNs 32\n\n' +
        'newmtl grass\nKa 0 0 0\nKd 0.1333 0.5451 0.1333\nKs 1 1 1\nNs 0\n');
}
