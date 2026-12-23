import { Triangle, Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { Octree } from 'three/addons/math/Octree.js';

const UP = new Vector3(0, 1, 0);
const SKIN = 0.001;

export class CollisionWorld {
    constructor() {
        this.entries = new Map();
    }

    add(object) {
        const tree = new Octree();
        let triangleCount = 0;
        object.traverse(mesh => {
            if (mesh.isMesh && mesh.geometry.getAttribute('position')) {
                triangleCount += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.getAttribute('position').count) / 3;
            }
        });
        if (triangleCount > 32) {
            // Detailed modular meshes otherwise duplicate triangles into very deep trees.
            tree.maxLevel = 5;
            tree.trianglesPerLeaf = 16;
        }
        // Padding both sides avoids losing faces at rounded octree bounds.
        tree.calcBox = function () {
            this.box = this.bounds.clone().expandByScalar(0.01);
            return this;
        };
        const addTriangle = tree.addTriangle.bind(tree);
        tree.addTriangle = triangle => {
            addTriangle(triangle);
            addTriangle(new Triangle(triangle.a, triangle.c, triangle.b));
            return tree;
        };
        tree.fromGraphNode(object);
        delete tree.addTriangle;
        if (!tree.bounds.isEmpty()) this.entries.set(object, tree);
    }

    update(object) {
        for (const root of this.entries.keys()) {
            let current = object;
            while (current && current !== root) current = current.parent;
            if (current === root) {
                this.entries.delete(root);
                this.add(root);
                return;
            }
        }
    }

    intersect(capsule) {
        const adjusted = capsule.clone();
        let hit = false;
        for (let pass = 0; pass < 3; pass++) {
            let changed = false;
            for (const tree of this.entries.values()) {
                if (!tree.box || !adjusted.intersectsBox(tree.box)) continue;
                const result = tree.capsuleIntersect(adjusted);
                if (result && result.depth > 1e-8) {
                    adjusted.translate(result.normal.clone().multiplyScalar(result.depth + SKIN));
                    changed = hit = true;
                }
            }
            if (!changed) break;
        }
        if (!hit) return null;
        const correction = adjusted.start.clone().sub(capsule.start);
        return { normal: correction.clone().normalize(), correction };
    }

    stepSurface(capsule, foot, height) {
        const center = capsule.start;
        const point = new Vector3(center.x, 0, center.z);
        const projected = new Triangle();
        const closest = new Vector3();
        const normal = new Vector3();
        const radiusSquared = capsule.radius * capsule.radius;
        let surface = foot;
        for (const tree of this.entries.values()) {
            if (!tree.box || !capsule.intersectsBox(tree.box)) continue;
            const triangles = [];
            tree.getCapsuleTriangles(capsule, triangles);
            for (const triangle of triangles) {
                if (triangle.getNormal(normal).y < 0.6) continue;
                projected.a.set(triangle.a.x, 0, triangle.a.z);
                projected.b.set(triangle.b.x, 0, triangle.b.z);
                projected.c.set(triangle.c.x, 0, triangle.c.z);
                projected.closestPointToPoint(point, closest);
                if (closest.distanceToSquared(point) > radiusSquared) continue;

                const consider = (x, z) => {
                    const y = triangle.a.y - (normal.x * (x - triangle.a.x) + normal.z * (z - triangle.a.z)) / normal.y;
                    if (y > surface && y <= foot + height + SKIN) surface = y;
                };
                // Maximize the surface height over the triangle's intersection with the footprint.
                consider(closest.x, closest.z);
                const slope = Math.hypot(normal.x, normal.z);
                if (slope > 1e-8) {
                    closest.set(point.x - capsule.radius * normal.x / slope, 0, point.z - capsule.radius * normal.z / slope);
                    if (projected.containsPoint(closest)) consider(closest.x, closest.z);
                }
                const vertices = [projected.a, projected.b, projected.c];
                for (let i = 0; i < 3; i++) {
                    const a = vertices[i];
                    const b = vertices[(i + 1) % 3];
                    const ax = a.x - point.x, az = a.z - point.z;
                    const dx = b.x - a.x, dz = b.z - a.z;
                    if (ax * ax + az * az <= radiusSquared) consider(a.x, a.z);
                    const lengthSquared = dx * dx + dz * dz;
                    if (lengthSquared < 1e-12) continue;
                    const dot = ax * dx + az * dz;
                    const discriminant = dot * dot - lengthSquared * (ax * ax + az * az - radiusSquared);
                    if (discriminant < 0) continue;
                    const root = Math.sqrt(discriminant);
                    for (const t of [(-dot - root) / lengthSquared, (-dot + root) / lengthSquared]) {
                        if (t >= 0 && t <= 1) consider(a.x + t * dx, a.z + t * dz);
                    }
                }
            }
        }
        return surface;
    }
}

export class PlayerCollider {
    constructor(world, height, radius = height / 6) {
        this.world = world;
        this.height = height;
        this.radius = radius;
        this.stepHeight = height / 3;
        this.capsule = new Capsule(new Vector3(), new Vector3(), radius);
        this.grounded = true;
    }

    setPosition(position) {
        this.capsule.start.set(position.x, position.y - this.height + this.radius, position.z);
        this.capsule.end.set(position.x, position.y - this.radius, position.z);
    }

    getPosition(target) {
        return target.set(this.capsule.start.x, this.capsule.start.y - this.radius + this.height, this.capsule.start.z);
    }

    tryStep(horizontal) {
        if (!this.grounded || horizontal.lengthSq() < 1e-12) return false;
        const foot = this.capsule.start.y - this.radius;
        const candidate = this.capsule.clone().translate(horizontal);
        const rise = this.world.stepSurface(candidate, foot, this.stepHeight) - foot;
        if (rise <= SKIN) return false;

        const lift = rise + SKIN * 2;
        const increments = Math.ceil(lift / (this.radius / 3));
        for (let i = 1; i <= increments; i++) {
            const lifted = this.capsule.clone().translate(UP.clone().multiplyScalar(lift * i / increments));
            if (this.world.intersect(lifted)) return false;
        }
        candidate.translate(UP.clone().multiplyScalar(lift));
        if (this.world.intersect(candidate)) return false;
        this.capsule.copy(candidate);
        return true;
    }

    move(horizontal, vertical, allowStep = true) {
        const distance = Math.max(horizontal.length(), Math.abs(vertical));
        const steps = Math.max(1, Math.ceil(distance / (this.radius / 3)));
        const movement = horizontal.clone().multiplyScalar(1 / steps);
        const dy = vertical / steps;
        let hitCeiling = false;
        for (let i = 0; i < steps; i++) {
            this.capsule.translate(new Vector3(0, dy, 0));
            const verticalHit = this.world.intersect(this.capsule);
            if (verticalHit) {
                if (verticalHit.normal.y > 0.5 && dy <= 0) {
                    // Resolve ground contact vertically instead of sliding sideways on each gravity tick.
                    let groundHit = verticalHit;
                    for (let pass = 0; pass < 5 && groundHit && groundHit.normal.y > 0.5; pass++) {
                        const correction = groundHit.correction;
                        this.capsule.translate(new Vector3(0, correction.lengthSq() / correction.y, 0));
                        groundHit = this.world.intersect(this.capsule);
                    }
                    this.grounded = true;
                } else {
                    this.capsule.translate(verticalHit.correction);
                    if (verticalHit.normal.y < -0.5 && dy > 0) hitCeiling = true;
                }
            }
            const foot = this.capsule.start.y - this.radius;
            if (foot < 0) {
                this.capsule.translate(new Vector3(0, -foot, 0));
                if (dy <= 0) this.grounded = true;
            } else if (!verticalHit || verticalHit.normal.y <= 0.5) {
                this.grounded = false;
            }

            if (movement.lengthSq() < 1e-12) continue;
            const candidate = this.capsule.clone().translate(movement);
            const collision = this.world.intersect(candidate);
            if (!collision) {
                this.capsule.copy(candidate);
            } else if (!(allowStep && dy <= 0 && this.tryStep(movement))) {
                const correction = collision.correction;
                const length = Math.hypot(correction.x, correction.z);
                if (collision.normal.y > 0.99 && correction.y < this.radius / 10) {
                    candidate.translate(correction);
                    if (!this.world.intersect(candidate)) this.capsule.copy(candidate);
                } else if (length > 1e-8) {
                    const horizontalNormal = new Vector3(correction.x / length, 0, correction.z / length);
                    candidate.translate(horizontalNormal.multiplyScalar(correction.length() / length * collision.correction.length()));
                    this.capsule.copy(candidate);
                }
            }
        }
        return { grounded: this.grounded, hitCeiling };
    }
}
