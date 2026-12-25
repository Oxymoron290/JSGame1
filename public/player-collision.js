import { Box3, Matrix4, Ray, Triangle, Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { Octree } from 'three/addons/math/Octree.js';

const UP = new Vector3(0, 1, 0);
const SKIN = 0.001;

class PositionedTree {
    constructor(tree, offset, object) {
        this.tree = tree;
        this.offset = offset;
        this.object = object;
        this.box = tree.box.clone().translate(offset);
        this.bounds = tree.bounds.clone().translate(offset);
        this.subTrees = tree.subTrees;
        this.cells = [];
    }

    capsuleIntersect(capsule) {
        return this.tree.capsuleIntersect(capsule.clone().translate(this.offset.clone().negate()));
    }

    rayIntersect(ray) {
        const local = ray.clone();
        local.origin.sub(this.offset);
        const hit = this.tree.rayIntersect(local);
        return hit && { distance: hit.distance, position: hit.position.add(this.offset), object: this.object };
    }

    getCapsuleTriangles(capsule, triangles) {
        const local = [];
        this.tree.getCapsuleTriangles(capsule.clone().translate(this.offset.clone().negate()), local);
        for (const triangle of local) {
            const transformed = triangle.clone();
            transformed.a.add(this.offset);
            transformed.b.add(this.offset);
            transformed.c.add(this.offset);
            triangles.push(transformed);
        }
    }
}

class MovingTree {
    constructor(tree, transform, object) {
        this.tree = tree;
        this.transform = transform;
        this.object = object;
        this.matrix = new Matrix4();
        this.inverse = new Matrix4();
        this.box = new Box3();
        this.bounds = new Box3();
        this.cells = [];
        this.update();
    }

    update() {
        this.transform.updateWorldMatrix(true, false);
        this.matrix.copy(this.transform.matrixWorld);
        this.inverse.copy(this.matrix).invert();
        this.box.copy(this.tree.box).applyMatrix4(this.matrix);
        this.bounds.copy(this.tree.bounds).applyMatrix4(this.matrix);
    }

    getCapsuleTriangles(capsule, triangles) {
        // Query conservatively in local space, then test in world space so nonuniform scales stay exact.
        const box = new Box3().setFromPoints([capsule.start, capsule.end])
            .expandByScalar(capsule.radius).applyMatrix4(this.inverse);
        const local = [];
        this.tree.getBoxTriangles(box, local);
        for (const triangle of local) {
            const transformed = triangle.clone();
            transformed.a.applyMatrix4(this.matrix);
            transformed.b.applyMatrix4(this.matrix);
            transformed.c.applyMatrix4(this.matrix);
            triangles.push(transformed);
        }
    }

    capsuleIntersect(capsule) {
        if (!capsule.intersectsBox(this.box)) return false;
        const triangles = [];
        this.getCapsuleTriangles(capsule, triangles);
        const adjusted = capsule.clone();
        let hit = false;
        for (const triangle of triangles) {
            const result = this.tree.triangleCapsuleIntersect(adjusted, triangle);
            if (!result) continue;
            adjusted.translate(result.normal.multiplyScalar(result.depth));
            hit = true;
        }
        if (!hit) return false;
        const correction = adjusted.start.sub(capsule.start);
        return { normal: correction.clone().normalize(), depth: correction.length() };
    }

    rayIntersect(ray) {
        const hit = this.tree.rayIntersect(ray.clone().applyMatrix4(this.inverse));
        if (!hit) return false;
        const position = hit.position.applyMatrix4(this.matrix);
        return { distance: position.distanceTo(ray.origin), position, object: this.object };
    }
}

export class CollisionWorld {
    constructor() {
        this.entries = new Map();
        this.cache = new Map();
        this.cells = new Map();
        this.largeEntries = new Set();
        this.cellSize = 64;
    }

    add(object, transform = null) {
        this.remove(object);
        object.updateWorldMatrix(true, true);
        const offset = new Vector3().setFromMatrixPosition(object.matrixWorld);
        // Moving colliders keep a local tree; static copies share baked rotation and scale.
        const local = (transform || object).clone(true);
        local.matrixAutoUpdate = false;
        if (transform) local.matrix.identity();
        else local.matrix.copy(object.matrixWorld).setPosition(0, 0, 0);
        local.matrixWorldNeedsUpdate = true;
        local.updateWorldMatrix(true, true);
        const signature = [];
        local.traverse(mesh => {
            if (!mesh.isMesh || !mesh.geometry.getAttribute('position')) return;
            signature.push(mesh.geometry.uuid, mesh.geometry.getAttribute('position').version,
                mesh.geometry.index?.version, ...mesh.matrixWorld.elements);
        });
        const key = signature.join(',');
        let tree = this.cache.get(key);
        if (!tree) {
            tree = this.buildTree(local);
            this.cache.set(key, tree);
            // Animated transforms must not retain an unlimited history of trees.
            if (this.cache.size > 256) this.cache.delete(this.cache.keys().next().value);
        } else {
            this.cache.delete(key);
            this.cache.set(key, tree);
        }
        if (tree.bounds.isEmpty()) return;
        const entry = transform ? new MovingTree(tree, transform, object) : new PositionedTree(tree, offset, object);
        this.entries.set(object, entry);
        this.index(entry);
    }

    index(entry) {
        const minX = Math.floor(entry.box.min.x / this.cellSize), maxX = Math.floor(entry.box.max.x / this.cellSize);
        const minZ = Math.floor(entry.box.min.z / this.cellSize), maxZ = Math.floor(entry.box.max.z / this.cellSize);
        if ((maxX - minX + 1) * (maxZ - minZ + 1) > 64) {
            this.largeEntries.add(entry);
            return;
        }
        for (let x = minX; x <= maxX; x++) {
            for (let z = minZ; z <= maxZ; z++) {
                const cell = x + ',' + z;
                if (!this.cells.has(cell)) this.cells.set(cell, new Set());
                this.cells.get(cell).add(entry);
                entry.cells.push(cell);
            }
        }
    }

    remove(object) {
        const entry = this.entries.get(object);
        if (!entry) return;
        this.unindex(entry);
        this.entries.delete(object);
    }

    unindex(entry) {
        for (const cell of entry.cells) {
            const bucket = this.cells.get(cell);
            bucket.delete(entry);
            if (!bucket.size) this.cells.delete(cell);
        }
        entry.cells.length = 0;
        this.largeEntries.delete(entry);
    }

    candidates(capsule) {
        const box = new Box3().setFromPoints([capsule.start, capsule.end]).expandByScalar(capsule.radius);
        const result = new Set(this.largeEntries);
        for (let x = Math.floor(box.min.x / this.cellSize); x <= Math.floor(box.max.x / this.cellSize); x++) {
            for (let z = Math.floor(box.min.z / this.cellSize); z <= Math.floor(box.max.z / this.cellSize); z++) {
                const bucket = this.cells.get(x + ',' + z);
                if (bucket) for (const entry of bucket) result.add(entry);
            }
        }
        return result;
    }

    raycast(ray, maxDistance) {
        const segment = new Capsule(ray.origin, ray.at(maxDistance, new Vector3()), 0);
        return this.raycastCandidates(ray, maxDistance, this.candidates(segment));
    }

    raycastDown(origin) {
        const ray = new Ray(origin, new Vector3(0, -1, 0));
        return this.raycastCandidates(ray, Infinity, this.candidates(new Capsule(origin, origin, 0)));
    }

    raycastCandidates(ray, maxDistance, candidates) {
        let closest = null;
        for (const entry of candidates) {
            if (!ray.intersectsBox(entry.box)) continue;
            const hit = entry.rayIntersect(ray);
            if (hit && hit.distance <= maxDistance && (!closest || hit.distance < closest.distance)) closest = hit;
        }
        return closest;
    }

    buildTree(object) {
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
        return tree;
    }

    update(object) {
        for (let current = object; current; current = current.parent) {
            const entry = this.entries.get(current);
            if (entry) {
                if (entry.transform) {
                    this.unindex(entry);
                    entry.update();
                    this.index(entry);
                } else this.add(current);
                return;
            }
        }
    }

    intersect(capsule) {
        const adjusted = capsule.clone();
        let hit = false;
        for (let pass = 0; pass < 3; pass++) {
            let changed = false;
            for (const tree of this.candidates(adjusted)) {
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
        for (const tree of this.candidates(capsule)) {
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
            // Retain the default floor only where no authored below-zero terrain exists.
            const lowerGround = foot < 0 && this.world.raycastDown(
                new Vector3(this.capsule.start.x, SKIN, this.capsule.start.z));
            if (foot < 0 && (!lowerGround || lowerGround.position.y >= -SKIN)) {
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
