export function isTownMarket(item) {
    return /^(West|East|North) market /.test(item.name);
}

export function townMarket() {
    const village = 'assets/FertileSoil/modular_village/';
    const objects = [];
    function add(name, mesh, x, y, z, scale, angle = 0) {
        objects.push({
            name, position: { x, y, z }, scale: { x: scale, y: scale, z: scale },
            rotation: { x: 0, y: angle, z: 0 }, mesh: village + mesh + '.obj',
            material: village + 'Materials_Modular_Village.mtl'
        });
    }

    for (const [side, sign, x, z] of [['West', -1, -24.25, 16], ['East', 1, 27, 0]]) {
        const name = side + ' market';
        add(name + ' canopy', 'Canopy_Full', x, 7, z, 7, sign < 0 ? Math.PI : 0);
        for (let i = 0; i < 4; i++) add(name + ' post ' + (i + 1), 'Canopy_Beam', x, 0, z, 7, i * Math.PI / 2);
        add(name + ' crate', 'Prop_Crate_1', x + sign * 1.7, 0.2, z - 1.25, 3.5);
        add(name + ' barrel', 'Prop_Barrel_2', x + sign * 1.7, 0.2, z + 2.25, 6);
    }

    const x = -24.5;
    add('North market canopy north', 'Canopy_Corner', x, 7, -32.5, 7, Math.PI / 2);
    add('North market canopy south', 'Canopy_Corner', x, 7, -25.5, 7, Math.PI);
    for (const [index, z, angle] of [[1, -25.5, Math.PI / 2], [2, -25.5, Math.PI * 1.5],
        [3, -25.5, 0], [4, -32.5, Math.PI], [5, -32.5, Math.PI * 1.5]]) {
        add('North market post ' + index, 'Canopy_Beam', x, 0, z, 7, angle);
    }
    add('North market crate north', 'Prop_Crate_1_Open', -25.5, 0.2, -34, 3.5, Math.PI);
    add('North market crate south', 'Prop_Crate_1', -25.5, 0.2, -24.5, 3.5, Math.PI / 2);
    add('North market barrel', 'Prop_Barrel_2', -25.8, 0.2, -29, 6, Math.PI / 2);
    return objects;
}

export function arrangeTownMarket(objects, bounds) {
    const market = townMarket();
    const footprints = market.filter(item => item.name.includes('canopy')).map(item => bounds(item).expandByScalar(1));
    const retained = objects.filter(item => {
        if (isTownMarket(item)) return false;
        if (!/^(Foliage |Clutter )/.test(item.name)) return true;
        const box = bounds(item);
        return !footprints.some(area => box.min.x < area.max.x && box.max.x > area.min.x &&
            box.min.z < area.max.z && box.max.z > area.min.z);
    });
    return [...retained, ...market];
}
