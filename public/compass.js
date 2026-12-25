import { Vector3 } from 'three';

const right = new Vector3();
const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const normalize = degrees => ((degrees % 360) + 360) % 360;

export function headingDegrees(quaternion) {
    // Camera-right stays horizontal under pitch, including looking straight up or down.
    right.set(1, 0, 0).applyQuaternion(quaternion);
    return normalize(Math.atan2(right.z, right.x) * 180 / Math.PI);
}

export function formatHeading(degrees) {
    const rounded = normalize(Math.round(degrees * 10) / 10);
    return rounded.toFixed(1) + '\u00b0 ' + directions[Math.round(rounded / 45) % 8];
}

export function compassWaypoints(scene) {
    const points = (scene.gates || []).map(gate => ({ label: gate.id.replace(/-/g, ' '), position: gate.center }));
    for (const [id, arrival] of Object.entries(scene.arrivals || {})) {
        if (points.some(point => Math.hypot(point.position.x - arrival.position.x,
            point.position.z - arrival.position.z) < 5)) continue;
        points.push({ label: id.replace(/([a-z])([A-Z])/g, '$1 $2'), position: arrival.position });
    }
    return points;
}

export class CompassBar {
    constructor(element) {
        this.element = element;
        element.hidden = true;
        const document = element.ownerDocument;
        const window = document.createElement('div');
        window.className = 'compass-window';
        this.tape = document.createElement('div');
        this.tape.className = 'compass-tape';
        this.tape.setAttribute('aria-hidden', 'true');
        for (let degrees = -180; degrees <= 540; degrees += 5) {
            const mark = document.createElement('span');
            mark.className = 'compass-mark' + (degrees % 45 === 0 ? ' cardinal' : degrees % 15 === 0 ? ' numbered' : '');
            mark.style.left = degrees * 2 + 'px';
            if (degrees % 15 === 0) {
                const label = document.createElement('span');
                label.className = 'compass-label';
                label.textContent = degrees % 45 === 0 ? directions[normalize(degrees) / 45] : String(normalize(degrees));
                mark.append(label);
            }
            this.tape.append(mark);
        }
        window.append(this.tape);
        this.window = window;
        this.markers = [];
        element.append(window);
    }

    setWaypoints(points) {
        for (const marker of this.markers) marker.icon.remove();
        this.markers = points.map(point => {
            const icon = this.element.ownerDocument.createElement('img');
            icon.className = 'compass-exit';
            icon.src = 'assets/icons/PNG/White/2x/exit.png';
            icon.alt = point.label;
            icon.title = point.label;
            this.window.append(icon);
            return { ...point, icon };
        });
    }

    update(quaternion, visible = true, position) {
        this.element.hidden = !visible;
        if (!visible) return;
        const heading = headingDegrees(quaternion);
        this.tape.style.transform = `translateX(${-heading * 2}px)`;
        const text = formatHeading(heading);
        this.element.setAttribute('aria-label', 'Compass heading: ' + text);
        for (const marker of this.markers) {
            marker.icon.hidden = !position;
            if (!position) continue;
            const dx = marker.position.x - position.x, dz = marker.position.z - position.z;
            if (Math.hypot(dx, dz) < 2) {
                marker.icon.hidden = true;
                continue;
            }
            const bearing = normalize(Math.atan2(dx, -dz) * 180 / Math.PI);
            const offset = ((bearing - heading + 540) % 360) - 180;
            marker.icon.style.transform = `translateX(calc(-50% + ${offset * 2}px))`;
        }
    }
}
