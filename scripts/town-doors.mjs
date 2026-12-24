import { Euler, Vector3 } from 'three';

export function townDoors(objects) {
    const village = 'assets/FertileSoil/modular_village/';
    return objects.filter(item => item.mesh.startsWith(village) && /\/(?:Stone_to_Stucco|Stucco|Stone)_Doorway_/.test(item.mesh))
        .map((frame, index) => {
            const offset = new Vector3(0, 0, frame.mesh.includes('_Wide_') ? 0.5 : 0)
                .multiply(frame.scale).applyEuler(new Euler(frame.rotation.x, frame.rotation.y, frame.rotation.z));
            const position = new Vector3().copy(frame.position).add(offset);
            return {
                name: 'Door: ' + frame.name.replace(/ - doorway$/, ''),
                position: { x: position.x, y: position.y, z: position.z },
                rotation: { ...frame.rotation },
                scale: { ...frame.scale },
                mesh: village + (index % 2 ? 'Wall_Prop_Door_Ornate.obj' : 'Wall_Prop_Door_Simple.obj'),
                material: village + 'Materials_Modular_Village.mtl',
                door: {
                    interactable: index % 3 === 0,
                    initiallyOpen: false,
                    hinge: { x: 0.35, y: 0, z: 0.35 },
                    openAngle: Math.PI / 2
                }
            };
        });
}
