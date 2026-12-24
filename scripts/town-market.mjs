export function isTownMarket(item) {
    return /^(West|East|North|District) market /.test(item.name);
}

export function marketSquares() {
    return [-380, 380].flatMap(x => [-360, -120, 120, 360].map(z => ({ x, z, width: 70, depth: 60 })));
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
        add(name + ' crate', 'Prop_Crate_1', x, 0.08, z, 6);
        add(name + ' barrel', 'Prop_Barrel_2', x + sign * 7.5, 0.17, z, 12);
    }

    const x = -24.5;
    add('North market canopy north', 'Canopy_Corner', x, 7, -32.5, 7, Math.PI / 2);
    add('North market canopy south', 'Canopy_Corner', x, 7, -25.5, 7, Math.PI);
    for (const [index, z, angle] of [[1, -25.5, Math.PI / 2], [2, -25.5, Math.PI * 1.5],
        [3, -25.5, 0], [4, -32.5, Math.PI], [5, -32.5, Math.PI * 1.5]]) {
        add('North market post ' + index, 'Canopy_Beam', x, 0, z, 7, angle);
    }
    add('North market crate north', 'Prop_Crate_1_Open', -24.5, 0.08, -32.5, 6, Math.PI);
    add('North market crate south', 'Prop_Crate_1', -24.5, 0.08, -25.5, 6, Math.PI / 2);
    add('North market barrel', 'Prop_Barrel_2', -32, 0.17, -29, 12, Math.PI / 2);
    for (const [index, square] of marketSquares().entries()) {
        for (let stall = 0; stall < 3; stall++) {
            const name = `District market ${index + 1} stall ${stall + 1}`;
            const x = square.x + (stall - 1) * 20, z = square.z;
            add(name + ' canopy', 'Canopy_Full', x, 10, z, 10, Math.PI / 2);
            for (let post = 0; post < 4; post++) {
                add(name + ' post ' + (post + 1), 'Canopy_Beam', x, 0, z, 10, post * Math.PI / 2);
            }
            add(name + ' crate', stall % 2 ? 'Prop_Crate_1_Open' : 'Prop_Crate_1', x, 0.08, z, 6);
            add(name + ' barrel', stall % 2 ? 'Prop_Barrel_1' : 'Prop_Barrel_2', x, stall % 2 ? 0.02 : 0.17, z - 10, 12);
            add(name + ' crate display', 'Prop_Crate_1_Open', x - 9, 0.08, z, 6);
        }
        const name = `District market ${index + 1}`;
        add(name + ' wagon', index % 2 ? 'Prop_Cart_1_Hay' : 'Prop_Cart_1_Barrels',
            square.x + 20, 0.02, square.z + 18, 5);
        add(name + ' stock crate', 'Prop_Crate_1', square.x - 20, 0.08, square.z + 18, 7);
        add(name + ' stock crate upper', 'Prop_Crate_1_Open', square.x - 20, 7.08, square.z + 18, 6);
    }
    return objects;
}

export function arrangeTownMarket(objects, bounds) {
    const market = townMarket();
    const footprints = market.map(item => bounds(item).expandByScalar(1));
    const retained = objects.filter(item => {
        if (isTownMarket(item)) return false;
        if (!/^(Foliage |Clutter )/.test(item.name)) return true;
        const box = bounds(item);
        return !footprints.some(area => box.min.x < area.max.x && box.max.x > area.min.x &&
            box.min.z < area.max.z && box.max.z > area.min.z);
    });
    return [...retained, ...market];
}
