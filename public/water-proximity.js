import { Box3, Triangle, Vector3 } from 'three';

const isWater = material => /^water$/i.test(material?.name || '');

export class WaterProximity {
    constructor() {
        this.surfaces = [];
        this.closest = new Vector3();
    }

    add(object) {
        object.traverse(mesh => {
            if (!mesh.isMesh) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            if (!materials.some(isWater)) return;
            const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
            if (!position) return;
            mesh.updateWorldMatrix(true, false);
            const groups = Array.isArray(mesh.material) ? mesh.geometry.groups :
                [{ start: 0, count: index ? index.count : position.count, materialIndex: 0 }];
            const triangles = [], bounds = new Box3();
            for (const group of groups) {
                if (!isWater(materials[group.materialIndex])) continue;
                for (let i = group.start; i + 2 < group.start + group.count; i += 3) {
                    const points = [i, i + 1, i + 2].map(vertex => new Vector3()
                        .fromBufferAttribute(position, index ? index.getX(vertex) : vertex)
                        .applyMatrix4(mesh.matrixWorld));
                    const triangle = new Triangle(...points);
                    if (triangle.getArea() === 0) continue;
                    triangles.push(triangle);
                    for (const point of points) bounds.expandByPoint(point);
                }
            }
            if (triangles.length) this.surfaces.push({ triangles, bounds });
        });
    }

    distanceTo(position, maxDistance = Infinity) {
        let distance = maxDistance;
        for (const surface of this.surfaces) {
            if (surface.bounds.distanceToPoint(position) >= distance) continue;
            for (const triangle of surface.triangles) {
                triangle.closestPointToPoint(position, this.closest);
                distance = Math.min(distance, this.closest.distanceTo(position));
            }
        }
        return distance;
    }

    clear() {
        this.surfaces.length = 0;
    }
}
