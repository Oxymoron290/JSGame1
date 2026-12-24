import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Box3, BoxGeometry, Mesh, MeshPhongMaterial, TorusGeometry, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';

const source = new URL('../public/assets/kenney/castle-kit-1.0/Models/', import.meta.url);
const target = new URL('../public/assets/generated/town-fortifications/', import.meta.url);

export function prepareFortificationAssets() {
    mkdirSync(target, { recursive: true });
    const materials = new Map();
    const exporter = new OBJExporter();
    function save(name, model) {
        model.updateMatrixWorld(true);
        writeFileSync(new URL(name + '.obj', target),
            '# Generated from the CC0 Kenney Castle Kit and procedural primitives.\n' +
            'mtllib fortifications.mtl\n' + exporter.parse(model));
    }
    for (const [name, original] of [
        ['curtain-wall', 'wall'], ['gatehouse', 'wallNarrowGate'],
        ['portcullis', 'metalGate'], ['drawbridge', 'bridge'],
        ['tower-shell', 'towerSquareMidOpen'], ['tower-crown', 'towerTop']
    ]) {
        const text = readFileSync(new URL(original + '.obj', source), 'utf8');
        const model = new OBJLoader().parse(text.replace(/^usemap .*$/gm, ''));
        const mtl = readFileSync(new URL(original + '.mtl', source), 'utf8');
        for (const section of mtl.split(/^newmtl /m).slice(1)) {
            const material = section.slice(0, section.indexOf('\n')).trim();
            if (!materials.has(material)) materials.set(material, 'newmtl ' + section.trim() + '\n');
        }
        if (name === 'tower-shell') {
            for (const child of [...model.children]) {
                const list = Array.isArray(child.material) ? child.material : [child.material];
                if (list.every(material => material.name === 'wood')) model.remove(child);
            }
        }
        if (name.startsWith('tower-')) {
            const center = new Box3().setFromObject(model).getCenter(new Vector3());
            model.position.set(-center.x, 0, -center.z);
        }
        if (name === 'portcullis') model.traverse(child => {
            if (!child.isMesh) return;
            for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.name = 'iron';
        });
        save(name, model);
    }
    for (const [name, material] of [['stone-block', 'wall'], ['wood-block', 'wood'], ['water', 'water']]) {
        const model = new Mesh(new BoxGeometry(1, 1, 1), new MeshPhongMaterial());
        model.name = name;
        model.material.name = material;
        save(name, model);
    }
    const link = new Mesh(new TorusGeometry(0.55, 0.12, 5, 10), new MeshPhongMaterial());
    link.name = 'chain-link';
    link.material.name = 'iron';
    save('chain-link', link);
    materials.set('iron', 'newmtl iron\nKa 0 0 0\nKd 0.15 0.18 0.21\nKs 0.35 0.35 0.35\nNs 32\n');
    materials.set('water', 'newmtl water\nKa 0 0 0\nKd 0.08 0.28 0.34\nKs 0.4 0.4 0.4\nNs 64\nd 0.88\n');
    writeFileSync(new URL('fortifications.mtl', target), [...materials.values()].join('\n').replace(/[ \t]+$/gm, ''));
}
