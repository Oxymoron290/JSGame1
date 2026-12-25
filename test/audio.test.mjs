import test from 'node:test';
import assert from 'node:assert/strict';
import { accessSync } from 'node:fs';
import { GameAudio } from '../public/audio.js';

class FakeAudio {
    constructor() { this.listeners = {}; this.paused = true; this.ended = false; this.plays = 0; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    play() { this.plays++; this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    emit(name) { this.listeners[name]?.(); }
}

function setup(storage = null) {
    const sounds = [];
    const audio = new GameAudio({ storage, createAudio: () => {
        const sound = new FakeAudio();
        sounds.push(sound);
        return sound;
    } });
    return { audio, sounds };
}

test('preloads and starts music before gameplay without restarting it on play', async () => {
    const { audio } = setup();
    assert.equal(audio.music.preload, 'auto');
    assert.match(audio.music.src, /Music\/Tracks\/1\.%20Moonspire\.mp3$/);
    audio.startMusic();
    assert.equal(audio.started, false);
    await Promise.resolve();
    assert.equal(audio.musicConfirmed, true);
    audio.music.currentTime = 12;
    audio.start();
    assert.equal(audio.started, true);
    assert.equal(audio.music.plays, 1);
    assert.equal(audio.music.currentTime, 12);
});

test('a later gesture can recover from blocked autoplay without a stale rejection', async () => {
    const { audio } = setup();
    let reject;
    audio.music.play = () => new Promise((resolve, fail) => { reject = fail; });
    audio.startMusic();
    audio.music.play = () => Promise.resolve();
    audio.startMusic();
    reject(Error('autoplay blocked'));
    await Promise.resolve();
    assert.equal(audio.musicConfirmed, true);
    assert.equal(audio.playingTitle, 'Moonspire');
});

test('music mute persists independently of SFX and restores the previous volume', () => {
    const values = new Map();
    const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
    const { audio } = setup(storage);
    let changes = 0;
    audio.onMusicChange(() => changes++);
    audio.setVolume('music', 0.3);
    audio.toggleMusicMute();
    assert.equal(audio.isMusicMuted, true);
    assert.equal(audio.music.muted, true);
    assert.equal(audio.music.volume, 0.3);
    assert.equal(audio.sfxVolume, 0.5);
    const restored = setup(storage).audio;
    assert.equal(restored.isMusicMuted, true);
    restored.toggleMusicMute();
    assert.equal(restored.isMusicMuted, false);
    assert.equal(restored.music.volume, 0.3);
    restored.setVolume('music', 0);
    assert.equal(restored.isMusicMuted, true);
    restored.toggleMusicMute();
    assert.equal(restored.musicVolume, 0.3);
    restored.toggleMusicMute();
    restored.setVolume('music', 0.7);
    assert.equal(restored.isMusicMuted, false);
    assert.equal(restored.music.volume, 0.7);
    assert.equal(changes, 3);
});

test('music controls show the muted SVG indicator and restore the speaker waves', async () => {
    class Element {
        constructor(hidden = false) {
            this.attributes = new Map(hidden ? [['hidden', '']] : []);
            this.listeners = {};
        }
        setAttribute(name, value) { this.attributes.set(name, value); }
        toggleAttribute(name, force) {
            if (force) this.attributes.set(name, '');
            else this.attributes.delete(name);
        }
        hasAttribute(name) { return this.attributes.has(name); }
        addEventListener(name, callback) { this.listeners[name] = callback; }
    }
    const elements = {
        'music-toggle': new Element(),
        'music-volume': new Element(),
        'music-volume-value': new Element(),
        'music-icon-on': new Element(),
        'music-icon-muted': new Element(true)
    };
    const oldDocument = globalThis.document;
    const oldAudio = globalThis.Audio;
    globalThis.document = {
        getElementById: id => elements[id],
        addEventListener() {}
    };
    globalThis.Audio = FakeAudio;
    try {
        const { audio } = await import('../public/audio-bootstrap.js');
        const button = elements['music-toggle'];
        const waves = elements['music-icon-on'];
        const cross = elements['music-icon-muted'];
        assert.equal(waves.hasAttribute('hidden'), false);
        assert.equal(cross.hasAttribute('hidden'), true);
        button.listeners.click();
        assert.equal(audio.isMusicMuted, true);
        assert.equal(button.attributes.get('aria-label'), 'Unmute music');
        assert.equal(waves.hasAttribute('hidden'), true);
        assert.equal(cross.hasAttribute('hidden'), false);
        button.listeners.click();
        assert.equal(audio.isMusicMuted, false);
        assert.equal(waves.hasAttribute('hidden'), false);
        assert.equal(cross.hasAttribute('hidden'), true);
        audio.setVolume('music', 0);
        assert.equal(cross.hasAttribute('hidden'), false);
    } finally {
        globalThis.document = oldDocument;
        globalThis.Audio = oldAudio;
    }
});

test('plays the numbered full tracks in order and wraps without individual loops', () => {
    const { audio } = setup();
    assert.equal(audio.playingTitle, null);
    audio.start();
    assert.equal(audio.playingTitle, 'Moonspire');
    assert.match(audio.music.src, /Music\/Tracks\/1\.%20Moonspire\.mp3$/);
    for (let index = 0; index < 8; index++) {
        accessSync(new URL('../public/' + audio.music.src, import.meta.url));
        audio.music.emit('ended');
    }
    assert.equal(audio.playingTitle, 'Sorrow’s Edge');
    assert.match(audio.music.src, /Sorrow%E2%80%99s%20Edge%20%20\.mp3$/);
    accessSync(new URL('../public/' + audio.music.src, import.meta.url));
    audio.music.emit('ended');
    assert.equal(audio.playingTitle, 'Elven Dawn');
    accessSync(new URL('../public/' + audio.music.src, import.meta.url));
    audio.music.emit('ended');
    assert.equal(audio.playingTitle, 'Moonspire');
    assert.notEqual(audio.music.loop, true);
});

test('persists independent volumes and blends countryside ambience', () => {
    const values = new Map();
    const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
    const { audio } = setup(storage);
    audio.setVolume('music', 0.2);
    audio.setVolume('sfx', 0.8);
    audio.setScene('entities/countryside_desert.json');
    audio.setNightFactor(0.25);
    assert.equal(audio.day.plays, 0);
    audio.start();
    assert.equal(audio.music.volume, 0.2);
    assert.ok(Math.abs(audio.day.volume - 0.6) < 1e-10);
    assert.equal(audio.night.volume, 0.2);
    assert.equal(audio.day.loop, true);
    assert.equal(audio.night.loop, true);
    audio.setScene('entities/town.json');
    assert.equal(audio.day.paused, true);
    assert.equal(audio.night.paused, true);
    assert.equal(audio.music.paused, false);
    audio.setScene('entities/countryside_desert.json');
    assert.equal(audio.day.plays, 2);
    const restored = setup(storage).audio;
    assert.equal(restored.musicVolume, 0.2);
    assert.equal(restored.sfxVolume, 0.8);
});

test('handles unavailable storage, failed playback and bounded effects', async () => {
    const storage = { getItem() { throw Error('unavailable'); }, setItem() { throw Error('unavailable'); } };
    const { audio, sounds } = setup(storage);
    audio.setVolume('sfx', 0.3);
    audio.music.play = () => Promise.reject(Error('blocked'));
    audio.start();
    await Promise.resolve();
    assert.equal(audio.playingTitle, null);
    audio.music.play = FakeAudio.prototype.play;
    audio.start();
    assert.equal(audio.playingTitle, 'Moonspire');
    for (let i = 0; i < 12; i++) audio.effect('wood', 'walk', () => 0);
    assert.equal(audio.effects.length, 8);
    assert.match(sounds[3].src, /Wood\/Wood%20Walk%201\.ogg$/);
    assert.equal(sounds[3].volume, 0.3);
    audio.music.emit('error');
    assert.equal(audio.playingTitle, null);
});

test('uses WAV sound effects when Ogg Vorbis is unavailable', () => {
    const audio = new GameAudio({
        storage: null,
        createAudio: () => Object.assign(new FakeAudio(), { canPlayType: () => '' })
    });
    audio.start();
    audio.effect('dirt', 'jump');
    assert.match(audio.day.src, /Forest%20Day\.wav$/);
    assert.match(audio.effects[0].src, /Dirt%20Jump\.wav$/);
});

test('spatial footsteps follow the listener, use SFX volume, and stop on scene unload', () => {
    const vectorParams = prefix => Object.fromEntries(['X', 'Y', 'Z'].map(axis => [prefix + axis, { value: 0 }]));
    const listener = { ...vectorParams('position'), ...vectorParams('forward'), ...vectorParams('up') };
    const panners = [];
    const context = {
        state: 'running', listener, destination: {},
        createPanner() {
            const node = { ...vectorParams('position'), connect(destination) { this.destination = destination; } };
            panners.push(node);
            return node;
        },
        createMediaElementSource(sound) { return { connect(node) { sound.panner = node; } }; }
    };
    const audio = new GameAudio({ storage: null, createAudio: () => new FakeAudio(), createContext: () => context });
    const position = { x: 10, y: 0, z: 0 }, forward = { x: 0, y: 0, z: -1 }, up = { x: 0, y: 1, z: 0 };
    audio.updateListener(position, forward, up);
    assert.equal(audio.canHear(position), false);
    audio.start();
    audio.updateListener(position, forward, up);
    audio.effectAt('stone', 'walk', { x: 20, y: 0, z: 3 }, () => 0);
    const effect = audio.positionalEffects[0];
    assert.equal(effect.sound.panner, panners[0]);
    assert.equal(effect.panner.distanceModel, 'inverse');
    assert.equal(effect.panner.refDistance, 12);
    assert.equal(effect.panner.positionX.value, 20);
    assert.equal(effect.panner.positionZ.value, 3);
    assert.equal(listener.positionX.value, 10);
    assert.equal(listener.forwardZ.value, -1);
    assert.match(effect.sound.src, /Stone\/Stone%20Walk%201\.ogg$/);
    audio.setVolume('sfx', 0.25);
    audio.setNightFactor(0.8);
    assert.equal(effect.sound.volume, 0.25);
    audio.updateListener({ x: 400, y: 0, z: 0 }, forward, up);
    assert.equal(listener.positionX.value, 400);
    audio.effectAt('dirt', 'walk', position);
    assert.equal(audio.positionalEffects.length, 1, 'inaudible footsteps must not allocate a sound');
    audio.stopPositional();
    assert.equal(effect.sound.paused, true);
});

test('distance attenuation remains available without Web Audio', () => {
    const audio = new GameAudio({ storage: null, createAudio: () => new FakeAudio(), createContext: () => null });
    const position = { x: 0, y: 0, z: 0 }, forward = { x: 0, y: 0, z: -1 }, up = { x: 0, y: 1, z: 0 };
    audio.start();
    audio.updateListener(position, forward, up);
    audio.effectAt('dirt', 'walk', position);
    const sound = audio.positionalEffects[0].sound;
    assert.equal(sound.volume, 0.5);
    audio.updateListener({ x: 48, y: 0, z: 0 }, forward, up);
    assert.equal(sound.volume, 0.125);
    audio.setVolume('sfx', 0.2);
    assert.equal(sound.volume, 0.05);
    audio.setVolume('sfx', 0);
    assert.equal(audio.canHear(position), false);
});

test('falls back to distance-based volume if a spatial panner is unavailable', () => {
    const audio = new GameAudio({
        storage: null, createAudio: () => new FakeAudio(),
        createContext: () => ({ state: 'running', createPanner() { throw Error('unavailable'); } })
    });
    audio.start();
    audio.updateListener({ x: 0, y: 0, z: 0 }, {}, {});
    audio.effectAt('dirt', 'walk', { x: 48, y: 0, z: 0 });
    assert.equal(audio.positionalEffects[0].sound.volume, 0.125);
});
