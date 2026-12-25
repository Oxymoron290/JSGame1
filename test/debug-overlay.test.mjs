import test from 'node:test';
import assert from 'node:assert/strict';
import { DebugOverlay } from '../public/debug-overlay.js';
import { GameAudio } from '../public/audio.js';
import { sceneDisplayTitle } from '../public/basgiath-scenes.js';

function element() {
    return {
        children: [],
        hidden: false,
        textContent: '',
        ownerDocument: { createElement: element },
        append(...children) { this.children.push(...children); }
    };
}

function key(overrides = {}) {
    return {
        code: 'F3',
        repeat: false,
        prevented: false,
        preventDefault() { this.prevented = true; },
        ...overrides
    };
}

test('F3 toggles diagnostics and suppresses Find without toggling on key repeat', () => {
    const root = element();
    const overlay = new DebugOverlay(root);
    assert.equal(root.hidden, true);
    const press = key();
    overlay.handleKey(press);
    assert.equal(press.prevented, true);
    assert.equal(root.hidden, false);
    const repeat = key({ repeat: true });
    overlay.handleKey(repeat);
    assert.equal(repeat.prevented, true);
    assert.equal(root.hidden, false);
    overlay.handleKey(key());
    assert.equal(root.hidden, true);
});

test('leaves other shortcuts and editable controls alone', () => {
    const root = element();
    const overlay = new DebugOverlay(root);
    for (const overrides of [
        { code: 'F4' }, { ctrlKey: true }, { altKey: true },
        { metaKey: true }, { shiftKey: true },
        { target: { closest: () => ({}) } }
    ]) {
        const event = key(overrides);
        overlay.handleKey(event);
        assert.equal(event.prevented, false);
        assert.equal(root.hidden, true);
    }
});

test('samples actual elapsed frame time, updates added metrics, and resets after hiding', () => {
    const root = element();
    const overlay = new DebugOverlay(root);
    let position = '10.25';
    let reads = 0;
    overlay.addMetric('X', () => { reads++; return position; });
    overlay.update(0);
    assert.equal(reads, 0);
    overlay.handleKey(key());
    overlay.update(0);
    assert.equal(root.children[0].children[1].textContent, '...');
    assert.equal(root.children[1].children[1].textContent, '10.25');
    position = '20.50';
    for (let frame = 1; frame <= 30; frame++) overlay.update(frame * 1000 / 60);
    assert.equal(root.children[0].children[1].textContent, '60');
    assert.equal(root.children[1].children[1].textContent, '20.50');
    assert.ok(reads <= 3, 'throttles DOM updates');
    overlay.handleKey(key());
    const previousReads = reads;
    overlay.update(10000);
    assert.equal(reads, previousReads);
    overlay.handleKey(key());
    overlay.update(20000);
    assert.equal(root.children[0].children[1].textContent, '...');
    for (let frame = 1; frame <= 15; frame++) overlay.update(20000 + frame * 1000 / 30);
    assert.equal(root.children[0].children[1].textContent, '30');
});

test('a music metric follows playlist changes and unavailable playback', () => {
    function sound() {
        return {
            listeners: {}, paused: true,
            addEventListener(name, callback) { this.listeners[name] = callback; },
            play() { this.paused = false; return Promise.resolve(); },
            pause() { this.paused = true; }
        };
    }
    const audio = new GameAudio({ createAudio: sound, storage: null, random: () => 0 });
    const root = element();
    const overlay = new DebugOverlay(root);
    overlay.addMetric('Music', () => audio.playingTitle || 'Not playing');
    overlay.handleKey(key());
    overlay.update(0);
    assert.equal(root.children[1].children[1].textContent, 'Not playing');
    audio.start();
    overlay.update(250);
    assert.equal(root.children[1].children[1].textContent, 'Moonspire');
    audio.music.listeners.ended();
    overlay.update(500);
    assert.equal(root.children[1].children[1].textContent, 'Winds of Valor');
    audio.music.listeners.error();
    overlay.update(750);
    assert.equal(root.children[1].children[1].textContent, 'Not playing');
});

test('scene names use the registered title or a readable filename for unregistered scenes', () => {
    assert.equal(sceneDisplayTitle(null), 'No scene loaded');
    assert.equal(sceneDisplayTitle('entities/basgiath_scribe.json'), 'Scribe Quadrant');
    assert.equal(sceneDisplayTitle('entities/basgiath_gauntlet.json'), 'The Gauntlet');
    assert.equal(sceneDisplayTitle('entities/countryside_forest.json'), 'Forest');
    assert.equal(sceneDisplayTitle('entities/FertileSoil/modular_gallery.json'), 'Modular gallery');
});
