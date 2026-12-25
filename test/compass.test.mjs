import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion } from 'three';
import { CompassBar, compassWaypoints, headingDegrees, formatHeading } from '../public/compass.js';

function orientation(degrees, pitch = 0) {
    return new Quaternion().setFromEuler(new Euler(pitch * Math.PI / 180, -degrees * Math.PI / 180, 0, 'YXZ'));
}

function element() {
    return {
        children: [], style: {}, textContent: '', hidden: false,
        ownerDocument: { createElement: element },
        setAttribute(name, value) { this[name] = value; },
        remove() { this.removed = true; },
        append(...children) { this.children.push(...children); }
    };
}

test('headings follow north -Z and clockwise compass degrees without pitch drift', () => {
    for (const heading of [0, 45, 90, 135, 180, 225, 270, 315, 359.9]) {
        for (const pitch of [-90, -75, 0, 75, 90]) {
            const actual = headingDegrees(orientation(heading, pitch));
            assert.ok(Math.abs(actual - heading) < 0.00001 ||
                Math.abs(actual - heading - 360) < 0.00001, JSON.stringify({ heading, pitch, actual }));
        }
    }
    assert.equal(formatHeading(0), '0.0\u00b0 N');
    assert.equal(formatHeading(90), '90.0\u00b0 E');
    assert.equal(formatHeading(180), '180.0\u00b0 S');
    assert.equal(formatHeading(270), '270.0\u00b0 W');
    assert.equal(formatHeading(359.99), '0.0\u00b0 N');
    assert.equal(formatHeading(-45), '315.0\u00b0 NW');
});

test('exit icons track scene gates and spawn bearings while moving and wrapping north', () => {
    const points = compassWaypoints({
        gates: [{ id: 'enter-desert', center: { x: 0, y: 0, z: -100 } }],
        arrivals: { start: { position: { x: 100, y: 0, z: 0 } },
            duplicate: { position: { x: 0, y: 1, z: -100 } } }
    });
    assert.equal(points.length, 2);
    const compass = new CompassBar(element());
    compass.setWaypoints(points);
    compass.update(orientation(359), true, { x: 0, z: 0 });
    const north = compass.markers[0].icon;
    assert.equal(north.src, 'assets/icons/PNG/White/2x/exit.png');
    assert.equal(north.alt, 'enter desert');
    assert.equal(north.hidden, false);
    assert.ok(Math.abs(Number(north.style.transform.match(/([-\d.]+)px/)[1]) - 2) < 0.00001);
    compass.update(orientation(1), true, { x: 0, z: 0 });
    assert.ok(Math.abs(Number(north.style.transform.match(/([-\d.]+)px/)[1]) + 2) < 0.00001);
    compass.update(orientation(45), true, { x: -100, z: 0 });
    assert.equal(north.style.transform, 'translateX(calc(-50% + 0px))');
    compass.update(orientation(0), true, { x: 0, z: -100 });
    assert.equal(north.hidden, true);
    compass.setWaypoints([]);
    assert.equal(north.removed, true);
    assert.equal(compass.markers.length, 0);
});

test('the compass scrolls matching ticks past a fixed center and wraps north continuously', () => {
    const root = element(), compass = new CompassBar(root);
    assert.equal(root.hidden, true);
    assert.deepEqual(root.children.map(child => child.className), ['compass-window']);
    compass.update(orientation(90));
    assert.equal(root.hidden, false);
    assert.equal(root['aria-label'], 'Compass heading: 90.0\u00b0 E');
    const east = compass.tape.children.find(mark => mark.style.left === '180px');
    assert.equal(east.children[0].textContent, 'E');
    assert.equal(compass.tape.style.transform, 'translateX(-180px)');
    compass.update(orientation(359));
    const lastNorth = compass.tape.children.find(mark => mark.style.left === '720px');
    assert.equal(lastNorth.children[0].textContent, 'N');
    assert.ok(Math.abs(720 - headingDegrees(orientation(359)) * 2 - 2) < 0.00001);
    compass.update(orientation(1));
    const firstNorth = compass.tape.children.find(mark => mark.style.left === '0px');
    assert.equal(firstNorth.children[0].textContent, 'N');
    assert.ok(Math.abs(headingDegrees(orientation(1)) * 2 - 2) < 0.00001);
    compass.update(orientation(180), false);
    assert.equal(root.hidden, true);
    compass.update(orientation(180));
    assert.equal(root.hidden, false);
    assert.equal(root['aria-label'], 'Compass heading: 180.0\u00b0 S');
});
