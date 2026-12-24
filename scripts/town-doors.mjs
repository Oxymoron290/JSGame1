import { Euler, Vector3 } from 'three';

export function townDoors(objects) {
    const village = 'assets/FertileSoil/modular_village/';
    return objects.filter(item => item.mesh.startsWith(village) && /\/(?:Stone_to_Stucco|Stucco|Stone)_Doorway_/.test(item.mesh) &&
        !item.name.includes(' - passage '))
        .map((frame, index) => {
            const offset = new Vector3(0.35 * (frame.scale.x - frame.scale.y), 0,
                frame.mesh.includes('_Wide_') ? frame.scale.z * 0.5 : 0)
                .applyEuler(new Euler(frame.rotation.x, frame.rotation.y, frame.rotation.z));
            const position = new Vector3().copy(frame.position).add(offset);
            return {
                name: 'Door: ' + frame.name.replace(/ - doorway$/, ''),
                position: { x: position.x, y: position.y, z: position.z },
                rotation: { ...frame.rotation },
                scale: { x: frame.scale.y, y: frame.scale.y, z: frame.scale.z },
                mesh: village + (index % 2 ? 'Wall_Prop_Door_Ornate.obj' : 'Wall_Prop_Door_Simple.obj'),
                material: village + 'Materials_Modular_Village.mtl',
                door: {
                    interactable: frame.name.startsWith('Town house ') || index % 3 === 0,
                    initiallyOpen: false,
                    hinge: { x: 0.35, y: 0, z: 0.35 },
                    openAngle: Math.PI / 2
                }
            };
        });
}
