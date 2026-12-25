const smooth = (a, b, value) => {
    const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

export const forestWaterfallDistances = [1500, 3500, 5800];

export function forestRiverOffset(s, width) {
    const base = 148 + 12 * Math.sin(s / 230);
    let offset = base;
    for (let index = 1; index < 12; index += 2) {
        const radius = [26, 32, 28, 35][index % 4];
        const center = Math.round((index + 1) * 1000 / 13) * 8;
        const needed = 64 + radius / 3 + radius + 8 + 48 + width / 2;
        const weight = 1 - smooth(radius + 40, radius + 220, Math.abs(s - center));
        offset = Math.max(offset, base + Math.max(0, needed - base) * weight);
    }
    return offset;
}

export function forestWaterHeight(s) {
    const t = s / 8000;
    return 0.6 - (4 + 6 * t + 0.18 * Math.sin(s * Math.PI / 1200) * Math.sin(Math.PI * t));
}

function segmentDistance(x, z, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    return { t, distance: Math.hypot(x - a.x - t * dx, z - a.z - t * dz) };
}

export function forestGround(route, clearings) {
    const areas = route.slice(1).map((p, index) => {
        const points = [route[index], p].flatMap(p => [-340, p.riverOffset + p.riverWidth / 2 + 60]
            .map(offset => ({ x: p.x + p.nx * offset, z: p.z + p.nz * offset })));
        const padding = index === 0 || index === route.length - 2 ? 64 : 8;
        return { minX: Math.min(...points.map(p => p.x)) - padding,
            maxX: Math.max(...points.map(p => p.x)) + padding,
            minZ: Math.min(...points.map(p => p.z)) - padding,
            maxZ: Math.max(...points.map(p => p.z)) + padding };
    });
    const falls = forestWaterfallDistances.map(s => {
        const p = route[Math.round(s / 8)];
        const point = offset => ({ x: p.x + p.nx * offset, z: p.z + p.nz * offset });
        return { a: point(p.riverOffset - 12), b: point(p.riverOffset + p.riverWidth / 2 + 36),
            bed: p.waterY - 0.65 };
    });
    function sample(x, z) {
        let low = 0, high = route.length - 1;
        while (low < high) {
            const mid = (low + high) >> 1;
            if (route[mid].z > z) low = mid + 1;
            else high = mid;
        }
        let closest = Infinity, index = 0, fraction = 0;
        for (let i = Math.max(0, low - 64); i < Math.min(route.length - 1, low + 64); i++) {
            const a = route[i], b = route[i + 1], dx = b.x - a.x, dz = b.z - a.z;
            const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
            const squared = (x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2;
            if (squared < closest) {
                closest = squared;
                index = i;
                fraction = t;
            }
        }
        const a = route[index], b = route[index + 1], mix = key => a[key] + (b[key] - a[key]) * fraction;
        const nx = mix('nx'), nz = mix('nz'), length = Math.hypot(nx, nz);
        return { s: mix('s'), across: ((x - mix('x')) * nx + (z - mix('z')) * nz) / length,
            near: mix('riverOffset') - mix('riverWidth') / 2,
            far: mix('riverOffset') + mix('riverWidth') / 2, waterY: mix('waterY') };
    }
    function heightAt(x, z) {
        const p = sample(x, z), bed = p.waterY - 0.65;
        const forest = smooth(24, 80, -p.across) * (1 - smooth(270, 340, -p.across));
        let height = 0.2 + forest * (1.7 + Math.sin(p.s / 170 + p.across / 50) +
            0.5 * Math.sin(p.s / 75 - p.across / 30));
        if (p.across > p.near - 48 && p.across < p.far + 48) {
            const bank = p.across < p.near ? 1 - smooth(p.near - 48, p.near, p.across) :
                smooth(p.far, p.far + 48, p.across);
            height = bed + (0.2 - bed) * bank;
        }
        // Close the channel beyond the stream ends, leaving the cave approaches level.
        const first = route[0], last = route.at(-1);
        const end = Math.max(z - first.z, last.z - z, 0);
        height += (0.2 - height) * smooth(0, 48, end);
        for (const fall of falls) {
            const distance = segmentDistance(x, z, fall.a, fall.b).distance;
            if (distance < 24) height = Math.min(height, fall.bed + (0.2 - fall.bed) * smooth(10, 24, distance));
        }
        if (forest > 0) {
            for (const clearing of clearings) {
                const distance = Math.hypot(x - clearing.x, z - clearing.z);
                const spur = segmentDistance(x, z, clearing.entrance, clearing).distance;
                const weight = Math.min(smooth(clearing.radius + 4, clearing.radius + 20, distance),
                    smooth(clearing.spurWidth / 2 + 4, clearing.spurWidth / 2 + 20, spur));
                height = 0.2 + (height - 0.2) * weight;
            }
        }
        return height;
    }
    const needsTile = (x, z) => areas.some(area => x < area.maxX && x + 128 > area.minX &&
        z < area.maxZ && z + 128 > area.minZ);
    return { heightAt, sample, needsTile };
}
