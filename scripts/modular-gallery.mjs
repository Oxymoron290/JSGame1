export const modularCollections = [
    { name: 'village', offset: { x: 550, y: 0, z: 0 } },
    { name: 'temple', offset: { x: 0, y: 0, z: 550 } },
    { name: 'terrain', offset: { x: 0, y: 0, z: 0 } },
    { name: 'desert', offset: { x: 550, y: 0, z: 550 } }
];

export function modularGallery(collections) {
    const scene = structuredClone(collections.village);
    delete scene.arrivals;
    delete scene.gates;
    function translate(position, offset) {
        for (const axis of ['x', 'y', 'z']) position[axis] += offset[axis];
    }
    for (const { name, offset } of modularCollections) {
        const source = collections[name];
        if (source.arrivals !== undefined) {
            scene.arrivals ||= {};
            for (const [id, arrival] of Object.entries(source.arrivals)) {
                const copied = structuredClone(arrival);
                translate(copied.position, offset);
                scene.arrivals[name + ': ' + id] = copied;
                if (name === 'terrain' && id === 'start') scene.arrivals.start = structuredClone(copied);
            }
        }
        if (source.gates !== undefined) {
            scene.gates ||= [];
            for (const gate of source.gates) {
                const copied = structuredClone(gate);
                copied.id = name + ': ' + gate.id;
                translate(copied.center, offset);
                copied.minY += offset.y;
                copied.maxY += offset.y;
                scene.gates.push(copied);
            }
        }
    }
    scene.objects = modularCollections.flatMap(({ name, offset }) =>
        collections[name].objects.map(source => {
            const object = structuredClone(source);
            object.name = name + ': ' + source.name;
            translate(object.position, offset);
            return object;
        }));
    return scene;
}
