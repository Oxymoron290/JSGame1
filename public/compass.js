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
        element.append(window);
    }

    update(quaternion, visible = true) {
        this.element.hidden = !visible;
        if (!visible) return;
        const heading = headingDegrees(quaternion);
        this.tape.style.transform = `translateX(${-heading * 2}px)`;
        const text = formatHeading(heading);
        this.element.setAttribute('aria-label', 'Compass heading: ' + text);
    }
}
