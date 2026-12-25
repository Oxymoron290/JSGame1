import { BASGIATH_SCENES, FOREST_PATH } from './basgiath-scenes.js';

const tracks = [
    ['Moonspire', '1. Moonspire.mp3'],
    ['Winds of Valor', '2. Winds of Valor.mp3'],
    ['Darkwood Path', '3. Darkwood Path.mp3'],
    ['Frostbound', '4. Frostbound.mp3'],
    ['Emberlight', '5. Emberlight .mp3'],
    ['Silverbrook', '6. Silverbrook .mp3'],
    ['Mystic Grove', '7. Mystic Grove .mp3'],
    ['Throne of Storms', '8. Throne of Storms .mp3'],
    ['Sorrow’s Edge', '9. Sorrow’s Edge  .mp3'],
    ['Elven Dawn', '10. Elven Dawn  .mp3']
];

const url = path => path.split('/').map(encodeURIComponent).join('/');
const clamp = value => Math.max(0, Math.min(1, value));
const storageKey = 'jsgame1.audio';
const forestDay = 'Forest Day/Forest Day', forestNight = 'Forest Night/Forest Night';
const countryside = { day: forestDay, night: forestNight, gain: 1 };
const sceneAmbience = new Map([
    [FOREST_PATH, countryside],
    ['entities/countryside_desert.json', countryside],
    [BASGIATH_SCENES.exterior.path, { day: forestDay, night: forestNight, gain: 0.42,
        water: 'Waterfalls Rivers and Streams/River Loop', waterGain: 0.55 }],
    [BASGIATH_SCENES.interior.path, { day: 'Interior Day/Inside Day', gain: 0.46 }],
    [BASGIATH_SCENES.scribe.path, { day: 'Interior Night/Inside Night', gain: 0.27 }],
    [BASGIATH_SCENES.threshing.path, { day: forestDay, night: forestNight, gain: 0.68,
        water: 'Waterfalls Rivers and Streams/River Stream Loop', waterGain: 0.42 }],
    [BASGIATH_SCENES.gauntlet.path, { day: 'Cave/Cave', gain: 0.36 }]
]);

function startingTrack(storage, random) {
    const key = storageKey + '.lastTrack';
    let previous;
    try { previous = JSON.parse(storage?.getItem(key) || 'null'); } catch { /* Storage is optional. */ }
    const excludePrevious = Number.isInteger(previous) && previous >= 0 && previous < tracks.length;
    let index = Math.floor(random() * (tracks.length - (excludePrevious ? 1 : 0)));
    if (excludePrevious && index >= previous) index++;
    try { storage?.setItem(key, String(index)); } catch { /* Storage is optional. */ }
    return index;
}

function soundUrl(surface, action, extension, random) {
    if (['door', 'gate', 'portcullis'].includes(surface) && ['open', 'close'].includes(action)) {
        const directory = 'assets/SFX/Doors Gates and Chests/';
        let clip;
        if (surface === 'portcullis' && action === 'open') clip = 'Portcullis Gate';
        else if (surface === 'gate' || surface === 'portcullis') clip = 'Gate ' + (action === 'open' ? 'Open' : 'Close');
        else clip = 'Door ' + (action === 'open' ? 'Open ' : 'Close ') + (Math.floor(random() * 2) + 1);
        return url(directory + clip + '.' + extension);
    }
    const names = { dirt: 'Dirt', stone: 'Stone', water: 'Water', wood: 'Wood' };
    const name = names[surface] || names.dirt;
    const clip = action === 'walk' || action === 'run'
        ? (action === 'walk' ? 'Walk ' : 'Run ') + (Math.floor(random() * 5) + 1)
        : action === 'jump' ? 'Jump' : 'Land';
    return url(`assets/SFX/Footsteps/${name}/${name} ${clip}.${extension}`);
}

function setVector(target, prefix, value) {
    target[prefix + 'X'].value = value.x;
    target[prefix + 'Y'].value = value.y;
    target[prefix + 'Z'].value = value.z;
}

export class GameAudio {
    constructor({ createAudio = () => new Audio(), createContext, storage, random = Math.random } = {}) {
        this.createAudio = createAudio;
        this.createContext = createContext || (() => {
            const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
            return Context ? new Context() : null;
        });
        try { this.storage = storage === undefined ? globalThis.localStorage : storage; } catch { this.storage = null; }
        this.musicVolume = 0.5;
        this.sfxVolume = 0.5;
        this.musicMuted = false;
        this.lastMusicVolume = 0.5;
        try {
            const saved = JSON.parse(this.storage?.getItem(storageKey) || '{}');
            if (Number.isFinite(saved.music)) this.musicVolume = clamp(saved.music);
            if (Number.isFinite(saved.sfx)) this.sfxVolume = clamp(saved.sfx);
            if (typeof saved.musicMuted === 'boolean') this.musicMuted = saved.musicMuted;
            if (Number.isFinite(saved.lastMusicVolume) && saved.lastMusicVolume > 0) {
                this.lastMusicVolume = clamp(saved.lastMusicVolume);
            } else if (this.musicVolume > 0) this.lastMusicVolume = this.musicVolume;
        } catch { /* Storage is optional. */ }
        this.music = createAudio();
        this.music.preload = 'auto';
        this.index = startingTrack(this.storage, random);
        this.music.src = url('assets/Music/Tracks/' + tracks[this.index][1]);
        this.music.muted = this.musicMuted;
        this.day = createAudio();
        this.night = createAudio();
        this.sfxExtension = this.day.canPlayType && !this.day.canPlayType('audio/ogg; codecs="vorbis"') ? 'wav' : 'ogg';
        this.day.src = this.ambienceUrl(forestDay);
        this.night.src = this.ambienceUrl(forestNight);
        this.day.loop = this.night.loop = true;
        this.sea = null;
        this.waterSource = null;
        this.waterFactor = 0;
        this.waterAttempt = 0;
        this.waterPlaybackFailed = false;
        this.scenePath = null;
        this.started = false;
        this.playingTitle = null;
        this.musicConfirmed = false;
        this.musicAttempt = 0;
        this.musicListeners = new Set();
        this.ambience = false;
        this.ambientProfile = null;
        this.nightFactor = 0;
        this.effects = [];
        this.positionalEffects = [];
        this.listenerPosition = null;
        this.context = null;
        this.music.addEventListener('ended', () => {
            this.index = (this.index + 1) % tracks.length;
            this.playTrack();
        });
        this.music.addEventListener('error', () => {
            this.musicAttempt++;
            this.playingTitle = null;
            this.musicConfirmed = false;
        });
        this.applyVolumes();
    }

    play(element, onFailure = () => {}) {
        try {
            const result = element.play();
            if (result?.catch) result.catch(onFailure);
        } catch { onFailure(); }
    }

    start() {
        if (!this.started) {
            try { this.context = this.createContext(); } catch { this.context = null; }
        }
        if (this.context?.state === 'suspended') {
            try { this.context.resume()?.catch(() => {}); } catch { /* Playback can be retried on the next gesture. */ }
        }
        this.waterPlaybackFailed = false;
        if (this.sea?.paused) this.startWaterAmbience();
        if (this.started) {
            if (!this.musicConfirmed || this.music.paused) this.startMusic();
            if (this.ambience) this.startAmbience();
            return;
        }
        this.started = true;
        if (!this.musicConfirmed || this.music.paused) this.startMusic();
        if (this.ambience) this.startAmbience();
    }

    playTrack() {
        this.music.src = url('assets/Music/Tracks/' + tracks[this.index][1]);
        this.startMusic();
    }

    startMusic() {
        const attempt = ++this.musicAttempt;
        this.playingTitle = tracks[this.index][0];
        this.musicConfirmed = false;
        const failed = () => {
            if (attempt === this.musicAttempt) {
                this.playingTitle = null;
                this.musicConfirmed = false;
            }
        };
        try {
            const result = this.music.play();
            if (result?.then) result.then(() => {
                if (attempt === this.musicAttempt) this.musicConfirmed = true;
            }, failed);
            else this.musicConfirmed = true;
        } catch { failed(); }
    }

    setVolume(channel, value) {
        if (!Number.isFinite(value) || !['music', 'sfx'].includes(channel)) return;
        this[channel + 'Volume'] = clamp(value);
        if (channel === 'music' && this.musicVolume > 0) {
            this.lastMusicVolume = this.musicVolume;
            this.musicMuted = false;
        }
        this.applyVolumes();
        this.saveSettings();
        if (channel === 'music') this.notifyMusicChange();
    }

    get isMusicMuted() { return this.musicMuted || this.musicVolume === 0; }

    toggleMusicMute() {
        if (this.isMusicMuted) {
            this.musicMuted = false;
            if (this.musicVolume === 0) this.musicVolume = this.lastMusicVolume;
        } else this.musicMuted = true;
        this.applyVolumes();
        this.saveSettings();
        this.notifyMusicChange();
    }

    onMusicChange(listener) {
        this.musicListeners.add(listener);
        listener();
    }

    notifyMusicChange() {
        for (const listener of this.musicListeners) listener();
    }

    saveSettings() {
        try {
            this.storage?.setItem(storageKey, JSON.stringify({
                music: this.musicVolume, sfx: this.sfxVolume,
                musicMuted: this.musicMuted, lastMusicVolume: this.lastMusicVolume
            }));
        } catch { /* Storage is optional. */ }
    }

    applyVolumes() {
        this.music.volume = this.musicVolume;
        this.music.muted = this.musicMuted;
        const ambientVolume = this.sfxVolume * (this.ambientProfile?.gain ?? 0);
        const night = this.ambientProfile?.night ? this.nightFactor : 0;
        this.day.volume = ambientVolume * (1 - night);
        this.night.volume = ambientVolume * night;
        if (this.sea) this.sea.volume = this.sfxVolume * this.waterFactor * (this.ambientProfile?.waterGain ?? 1);
        for (const effect of this.effects) effect.volume = this.sfxVolume;
        for (const effect of this.positionalEffects) this.updatePositionalVolume(effect);
    }

    setScene(path) {
        if (path === this.scenePath) return;
        this.stopWaterAmbience();
        this.scenePath = path;
        const profile = sceneAmbience.get(path) ?? null;
        if (profile === this.ambientProfile) return;
        for (const [channel, element] of [['day', this.day], ['night', this.night]]) {
            element.pause();
            if (profile?.[channel]) element.src = this.ambienceUrl(profile[channel]);
        }
        this.ambientProfile = profile;
        this.ambience = profile !== null;
        this.applyVolumes();
        if (this.ambience && this.started) this.startAmbience();
    }

    ambienceUrl(stem) {
        return url(`assets/SFX/${stem}.${this.sfxExtension}`);
    }

    startAmbience() {
        if (this.day.paused) this.play(this.day);
        if (this.ambientProfile?.night && this.night.paused) this.play(this.night);
    }

    setNightFactor(value) {
        this.nightFactor = clamp(Number.isFinite(value) ? value : 0);
        this.applyVolumes();
    }

    updateWaterAmbience(distance, delta) {
        const amount = Number.isFinite(distance) ? clamp((130 - distance) / 110) : 0;
        const target = amount * amount * (3 - 2 * amount), previous = this.waterFactor;
        const elapsed = Number.isFinite(delta) ? Math.max(0, delta) : 0;
        this.waterFactor += (target - this.waterFactor) * (1 - Math.exp(-2.5 * elapsed));
        if (target === 0 && this.waterFactor < 0.001) this.waterFactor = 0;
        if (this.waterFactor === 0) {
            if (previous > 0) this.stopWaterAmbience();
            return;
        }
        if (!this.sea && this.waterFactor > 0.001) {
            this.sea = this.createAudio();
            this.sea.loop = true;
        }
        if (!this.sea) return;
        const source = this.ambientProfile?.water ?? 'Sea/Sea';
        if (source !== this.waterSource) {
            this.sea.src = this.ambienceUrl(source);
            this.waterSource = source;
        }
        this.sea.volume = this.sfxVolume * this.waterFactor * (this.ambientProfile?.waterGain ?? 1);
        if (this.started && this.sea.paused) this.startWaterAmbience();
    }

    startWaterAmbience() {
        if (!this.sea || this.waterFactor === 0 || this.waterPlaybackFailed) return;
        const attempt = ++this.waterAttempt;
        this.play(this.sea, () => {
            if (attempt === this.waterAttempt) this.waterPlaybackFailed = true;
        });
    }

    stopWaterAmbience() {
        this.waterAttempt++;
        this.waterPlaybackFailed = false;
        this.waterFactor = 0;
        if (this.sea) {
            this.sea.volume = 0;
            this.sea.pause();
        }
    }

    effect(surface, action, random = Math.random) {
        if (!this.started || !this.sfxVolume) return;
        let sound = this.effects.find(item => item.paused || item.ended);
        if (!sound && this.effects.length < 8) {
            sound = this.createAudio();
            this.effects.push(sound);
        }
        if (!sound) return;
        sound.volume = this.sfxVolume;
        sound.src = soundUrl(surface, action, this.sfxExtension, random);
        this.play(sound);
    }

    updateListener(position, forward, up) {
        this.listenerPosition = { x: position.x, y: position.y, z: position.z };
        const listener = this.context?.listener;
        if (listener) {
            if (listener.positionX) {
                setVector(listener, 'position', position);
                setVector(listener, 'forward', forward);
                setVector(listener, 'up', up);
            } else {
                listener.setPosition(position.x, position.y, position.z);
                listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
            }
        }
        for (const effect of this.positionalEffects) this.updatePositionalVolume(effect);
    }

    canHear(position) {
        if (!this.started || !this.sfxVolume || !this.listenerPosition) return false;
        const p = this.listenerPosition;
        return Math.hypot(position.x - p.x, position.y - p.y, position.z - p.z) < 300;
    }

    updatePositionalVolume(effect) {
        if (effect.panner) {
            effect.sound.volume = this.sfxVolume;
        } else if (this.listenerPosition) {
            const p = this.listenerPosition, s = effect.position;
            const distance = Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z);
            effect.sound.volume = this.sfxVolume / (1 + Math.max(0, distance - 12) / 12);
        }
    }

    effectAt(surface, action, position, random = Math.random) {
        if (!this.canHear(position)) return;
        let effect = this.positionalEffects.find(item => item.sound.paused || item.sound.ended);
        if (!effect && this.positionalEffects.length < 8) {
            const sound = this.createAudio();
            let panner = null;
            if (this.context) {
                let source;
                try {
                    panner = this.context.createPanner();
                    panner.panningModel = 'equalpower';
                    panner.distanceModel = 'inverse';
                    panner.refDistance = 12;
                    panner.rolloffFactor = 1;
                    panner.connect(this.context.destination);
                    source = this.context.createMediaElementSource(sound);
                    source.connect(panner);
                } catch {
                    panner?.disconnect?.();
                    panner = null;
                    if (source) {
                        try { source.connect(this.context.destination); } catch { return; }
                    }
                }
            }
            effect = { sound, panner, position: null };
            this.positionalEffects.push(effect);
        }
        if (!effect) return;
        if (surface === 'door') {
            const key = surface + ':' + action;
            const previous = this.lastDoorSound?.get(key);
            let variant = Math.min(1, Math.max(0, Math.floor(random() * 2)));
            if (variant === previous) variant = 1 - variant;
            this.lastDoorSound ||= new Map();
            this.lastDoorSound.set(key, variant);
            effect.sound.src = soundUrl(surface, action, this.sfxExtension, () => variant / 2);
        } else {
            effect.sound.src = soundUrl(surface, action, this.sfxExtension, random);
        }
        effect.position = { x: position.x, y: position.y, z: position.z };
        if (effect.panner) {
            if (effect.panner.positionX) setVector(effect.panner, 'position', position);
            else effect.panner.setPosition(position.x, position.y, position.z);
        }
        this.updatePositionalVolume(effect);
        this.play(effect.sound);
    }

    stopPositional() {
        for (const effect of this.positionalEffects) effect.sound.pause();
    }
}
