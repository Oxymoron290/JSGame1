export function desertLandform(kind, size, variant, gentle = false) {
    const parts = [];
    function add(mesh, x, y, z, yaw = 0, mirror = false) {
        parts.push({ mesh: mesh + '_' + variant, x, y, z, yaw, mirror });
    }
    const half = size / 2;
    for (let quarter = 0; quarter < 4; quarter++) {
        const yaw = quarter * Math.PI / 2, c = Math.cos(yaw), s = Math.sin(yaw);
        function edge(mesh, x, z, rotation = 0, mirror = false) {
            add(mesh, x * c + z * s, 0, z * c - x * s, yaw + rotation, mirror);
        }
        if (kind === 'hill') {
            edge('Hilly_Terrain_Hill_Corner_Outer_2x2', half + 0.5, -half - 0.5);
            let along = -half;
            function section(mesh, width, crest, mirror = false) {
                edge(mesh, along + (width === 1 || mirror ? 0.5 : 1.5), -half - crest, 0, mirror);
                along += width;
            }
            if (gentle) {
                for (let i = 0; i < (size - 5) / 2; i++) section('Hilly_Terrain_Hill_Side_Sharp', 1, 1.5);
                section('Hilly_Terrain_Hill_Transition_Gentle_Sharp_Flush_Crest', 2, 2.5, true);
                section('Hilly_Terrain_Hill_Side_Gentle', 1, 3.5);
                section('Hilly_Terrain_Hill_Transition_Gentle_Sharp_Flush_Crest', 2, 2.5);
                for (let i = 0; i < (size - 5) / 2; i++) section('Hilly_Terrain_Hill_Side_Sharp', 1, 1.5);
            } else {
                for (let i = 0; i < size; i++) section('Hilly_Terrain_Hill_Side_Sharp', 1, 1.5);
            }
        } else {
            const family = kind === 'cliff' ? 'Cliff' : 'Escarpment';
            edge(family + '_Terrain_Corner_Outer_1x1_Top', half + 0.5, -half - 0.5);
            for (let i = 0; i < size; i++) {
                edge(family + '_Terrain_Side_Top', -half + i + 0.5, -half - 0.5, Math.PI / 2);
            }
        }
    }
    for (let x = 0; x < size; x++) {
        for (let z = 0; z < size; z++) {
            add('Hilly_Terrain_Grass_Floor', x - half + 0.5, 1, z - half + 0.5);
        }
    }
    return parts;
}

export function desertCave() {
    const parts = [];
    function add(mesh, x, y, z, yaw = 0, mirrorZ = false, ceiling = false) {
        parts.push({ mesh: mesh + '_Sandstone', x, y, z, yaw, mirrorZ, ceiling });
    }
    for (let z = -4; z <= 1; z++) {
        if (z === 0 || z === -3) {
            add('Cave_Cliff_Terrain_Entrance_Round_Base', 0, 0, z, 0, z === -3);
            add('Cave_Cliff_Terrain_Entrance_Round_Top', 0, 1, z, 0, z === -3);
            add('Cave_Cliff_Terrain_Entrance_Flat_Base', 1, 0, z, 0, z === -3);
            add('Cliff_Terrain_Side_Top', 1, 1, z);
        } else if (z === 1 || z === -4) {
            add('Cave_Cliff_Terrain_Entrance_Flat_Base', 1, 0, z, 0, z === 1);
            add('Cliff_Terrain_Side_Top', 1, 1, z);
        } else {
            add('Cave_Cliff_Terrain_Entrance_Round_Top_Center', 0, 2, z);
        }
    }
    for (let segment = 1; segment <= 7; segment++) {
        for (const [z, yaw] of [[0, Math.PI / 2], [-3, -Math.PI / 2]]) {
            if (segment === 7) {
                add('Cave_Terrain_Corner_Inner_1x1_Base', -segment, 0, z, 0, z === -3);
                add('Cave_Terrain_Corner_Inner_1x1_Top', -segment, 1, z, 0, z === -3);
            } else {
                add('Cave_Terrain_Side_Base', -segment, 0, z, yaw);
                add('Cave_Terrain_Side_Top', -segment, 1, z, yaw);
            }
        }
        if (segment === 7) continue;
        for (const z of [-1, -2]) {
            add('Cave_Terrain_Floor_Normal', -segment, 0, z);
            add('Cave_Terrain_Floor_Normal', -segment, 2, z, 0, false, true);
        }
    }
    for (const z of [-1, -2]) {
        add('Cave_Terrain_Side_Base', -7, 0, z);
        add('Cave_Terrain_Side_Top', -7, 1, z);
    }
    return parts;
}
