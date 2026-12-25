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

function setup(storage = null, random = () => 0) {
    const sounds = [];
    const audio = new GameAudio({ storage, random, createAudio: () => {
        const sound = new FakeAudio();
        sounds.push(sound);
        return sound;
    } });
    return { audio, sounds };
}

test('loads can start anywhere in the playlist and continue in order from that track', () => {
    for (const [random, index] of [[0, 0], [0.45, 4], [0.999, 9]]) {
        const { audio } = setup(null, () => random);
        assert.equal(audio.index, index);
        accessSync(new URL('../public/' + audio.music.src, import.meta.url));
        audio.start();
        audio.music.emit('ended');
        assert.equal(audio.index, (index + 1) % 10);
        accessSync(new URL('../public/' + audio.music.src, import.meta.url));
    }
});

test('reloads never repeat the previous starting track, even after playback or volume changes', () => {
    const values = new Map();
    const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
    let previous;
    for (const random of [0, 0, 0.45, 0.45, 0.999, 0.999, 0]) {
        const { audio } = setup(storage, () => random);
        assert.notEqual(audio.index, previous);
        previous = audio.index;
        audio.start();
        audio.music.emit('ended');
        audio.setVolume('music', 0.3);
        assert.equal(audio.musicVolume, 0.3);
    }
});

test('invalid or unavailable track storage still allows a random starting track', () => {
    for (const value of ['invalid JSON', 'null', '"4"', '-1', '10', '1.5']) {
        const storage = { getItem: () => value, setItem() {} };
        assert.equal(setup(storage, () => 0.45).audio.index, 4);
    }
    const storage = { getItem() { throw Error('unavailable'); }, setItem() { throw Error('unavailable'); } };
    assert.equal(setup(storage, () => 0.999).audio.index, 9);
});

test('forest ambience starts in the new default scene and stops when traveling to town', () => {
    const { audio } = setup();
    audio.setScene('entities/countryside_forest.json');
    audio.start();
    assert.equal(audio.ambience, true);
    assert.equal(audio.day.paused, false);
    assert.equal(audio.night.paused, false);
    audio.setScene('entities/town.json');
    assert.equal(audio.ambience, false);
    assert.equal(audio.day.paused, true);
    assert.equal(audio.night.paused, true);
});

test('Basgiath swaps outdoor and enclosed sound beds without leaking loops across travel', () => {
    const { audio } = setup();
    const activate = scene => audio.setScene(`entities/basgiath_${scene}.json`);
    activate('scribe');
    assert.equal(audio.day.plays, 0, 'start is still gated on user interaction');
    audio.start();
    assert.match(audio.day.src, /Interior%20Night\/Inside%20Night\.ogg$/);
    assert.equal(audio.night.paused, true);
    audio.setNightFactor(1);
    assert.equal(audio.day.volume, 0.5 * 0.27, 'the archive sound bed does not change with the sky');
    activate('interior');
    assert.match(audio.day.src, /Interior%20Day\/Inside%20Day\.ogg$/);
    assert.equal(audio.day.paused, false);
    activate('exterior');
    assert.match(audio.night.src, /Forest%20Night\/Forest%20Night\.ogg$/);
    assert.equal(audio.day.volume, 0);
    assert.ok(audio.night.volume > 0);
    assert.equal(audio.night.paused, false);
    const plays = audio.day.plays;
    activate('exterior');
    assert.equal(audio.day.plays, plays, 'a repeated scene update does not restart the track');
    activate('threshing');
    assert.ok(audio.night.volume > 0.5 * 0.42, 'the wooded basin uses a more present outdoor bed');
    activate('gauntlet');
    assert.match(audio.day.src, /Cave\/Cave\.ogg$/);
    assert.equal(audio.night.paused, true);
    accessSync(new URL('../public/' + audio.day.src, import.meta.url));
    audio.setScene(null);
    assert.equal(audio.day.paused, true);
    assert.equal(audio.night.paused, true);
});

test('Basgiath water uses local river loops and restores the forest sound on return', () => {
    const { audio } = setup();
    audio.start();
    for (const [path, clip, gain] of [
        ['basgiath_exterior', 'River Loop', 0.55],
        ['basgiath_threshing', 'River Stream Loop', 0.42],
        ['countryside_forest', 'Sea', 1]
    ]) {
        audio.setScene(`entities/${path}.json`);
        assert.equal(audio.waterFactor, 0);
        if (audio.sea) assert.equal(audio.sea.paused, true);
        audio.updateWaterAmbience(10, 2);
        assert.match(decodeURIComponent(audio.sea.src), new RegExp(`/${clip}\\.ogg$`));
        accessSync(new URL('../public/' + audio.sea.src, import.meta.url));
        assert.ok(Math.abs(audio.sea.volume - audio.sfxVolume * gain) < 0.01);
        assert.equal(audio.sea.paused, false);
    }
});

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

test('music controls switch between the music on and off icons', async () => {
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
        const onIcon = elements['music-icon-on'];
        const offIcon = elements['music-icon-muted'];
        assert.equal(onIcon.hasAttribute('hidden'), false);
        assert.equal(offIcon.hasAttribute('hidden'), true);
        button.listeners.click();
        assert.equal(audio.isMusicMuted, true);
        assert.equal(button.attributes.get('aria-label'), 'Unmute music');
        assert.equal(onIcon.hasAttribute('hidden'), true);
        assert.equal(offIcon.hasAttribute('hidden'), false);
        button.listeners.click();
        assert.equal(audio.isMusicMuted, false);
        assert.equal(onIcon.hasAttribute('hidden'), false);
        assert.equal(offIcon.hasAttribute('hidden'), true);
        audio.setVolume('music', 0);
        assert.equal(offIcon.hasAttribute('hidden'), false);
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
    audio.updateListener({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    audio.effectAt('door', 'open', { x: 0, y: 0, z: 0 }, () => 0);
    assert.match(audio.positionalEffects[0].sound.src, /Door%20Open%201\.wav$/);
    accessSync(new URL('../public/' + audio.positionalEffects[0].sound.src, import.meta.url));
    audio.updateWaterAmbience(10, 0.1);
    assert.match(audio.sea.src, /Sea\/Sea\.wav$/);
    accessSync(new URL('../public/' + audio.sea.src, import.meta.url));
});

test('Sea ambience fades in near water, starts on a gesture, and obeys SFX rather than music volume', () => {
    const { audio } = setup();
    audio.setScene('entities/countryside_forest.json');
    audio.updateWaterAmbience(200, 1);
    assert.equal(audio.sea, null, 'do not allocate distant water playback');
    audio.updateWaterAmbience(20, 1 / 60);
    assert.ok(audio.sea.volume > 0 && audio.sea.volume < 0.05, 'smooth initial fade');
    assert.equal(audio.sea.paused, true);
    accessSync(new URL('../public/' + audio.sea.src, import.meta.url));
    audio.start();
    assert.equal(audio.sea.paused, false);
    assert.equal(audio.sea.loop, true);
    for (let i = 0; i < 30; i++) audio.updateWaterAmbience(20, 0.1);
    assert.ok(audio.sea.volume > 0.49);
    assert.equal(audio.sea.plays, 1, 'do not restart the loop every frame');
    audio.toggleMusicMute();
    assert.ok(audio.sea.volume > 0.49);
    audio.setVolume('sfx', 0.2);
    assert.ok(audio.sea.volume > 0.19 && audio.sea.volume <= 0.2);
    audio.setVolume('sfx', 0);
    assert.equal(audio.sea.volume, 0);
});

test('Sea ambience fades away, reuses its loop, and clears on countryside-to-countryside travel', () => {
    const { audio } = setup();
    audio.setScene('entities/countryside_forest.json');
    audio.start();
    audio.updateWaterAmbience(20, 1);
    const sea = audio.sea, nearVolume = sea.volume;
    audio.updateWaterAmbience(75, 1);
    assert.ok(sea.volume > 0 && sea.volume < nearVolume);
    audio.updateWaterAmbience(Infinity, 1);
    assert.ok(sea.volume > 0 && sea.volume < 0.1, 'fade out rather than cutting off');
    for (let i = 0; i < 40; i++) audio.updateWaterAmbience(Infinity, 0.1);
    assert.equal(sea.volume, 0);
    assert.equal(sea.paused, true);
    audio.updateWaterAmbience(20, 1);
    assert.equal(audio.sea, sea);
    assert.equal(sea.paused, false);
    audio.setScene('entities/countryside_desert.json');
    assert.equal(sea.volume, 0);
    assert.equal(sea.paused, true);
    assert.equal(audio.waterFactor, 0);
});

test('water fades are frame-rate independent and blocked playback retries on the next gesture', async () => {
    const a = setup().audio, b = setup().audio;
    a.updateWaterAmbience(20, 1);
    for (let i = 0; i < 10; i++) b.updateWaterAmbience(20, 0.1);
    assert.ok(Math.abs(a.waterFactor - b.waterFactor) < 1e-12);
    let attempts = 0;
    a.sea.play = () => { attempts++; return Promise.reject(Error('blocked')); };
    a.start();
    await Promise.resolve();
    for (let i = 0; i < 10; i++) a.updateWaterAmbience(20, 0.1);
    assert.equal(attempts, 1, 'do not retry blocked playback every frame');
    a.sea.play = FakeAudio.prototype.play;
    a.start();
    assert.equal(a.sea.paused, false);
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

test('door opening and closing sounds use distinct reusable variants and valid assets', () => {
    const audio = new GameAudio({ storage: null, createAudio: () => new FakeAudio() });
    const position = { x: 0, y: 0, z: 0 };
    audio.start();
    audio.updateListener(position, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });

    const play = (profile, action, random = () => 0) => {
        audio.effectAt(profile, action, position, random);
        const sound = audio.positionalEffects.at(-1).sound;
        accessSync(new URL('../public/' + sound.src, import.meta.url));
        return sound.src;
    };

    const openOne = play('door', 'open');
    const openTwo = play('door', 'open');
    const closeOne = play('door', 'close');
    const closeTwo = play('door', 'close');
    assert.match(openOne, /Door%20Open%201\.ogg$/);
    assert.match(openTwo, /Door%20Open%202\.ogg$/);
    assert.match(closeOne, /Door%20Close%201\.ogg$/);
    assert.match(closeTwo, /Door%20Close%202\.ogg$/);
    assert.notEqual(openOne, closeOne, 'opening and closing must sound distinct');
    assert.match(play('gate', 'open'), /Gate%20Open\.ogg$/);
    assert.match(play('gate', 'close'), /Gate%20Close\.ogg$/);
    assert.match(play('portcullis', 'open'), /Portcullis%20Gate\.ogg$/);
    assert.match(play('portcullis', 'close'), /Gate%20Close\.ogg$/);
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
