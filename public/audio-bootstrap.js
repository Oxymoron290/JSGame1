import { GameAudio } from './audio.js';

export const audio = new GameAudio();

const button = document.getElementById('music-toggle');
const musicVolume = document.getElementById('music-volume');
const musicVolumeValue = document.getElementById('music-volume-value');

audio.onMusicChange(() => {
    const muted = audio.isMusicMuted;
    button.setAttribute('aria-pressed', String(muted));
    button.setAttribute('aria-label', muted ? 'Unmute music' : 'Mute music');
    button.title = muted ? 'Unmute music' : 'Mute music';
    document.getElementById('music-icon-on').toggleAttribute('hidden', muted);
    document.getElementById('music-icon-muted').toggleAttribute('hidden', !muted);
    musicVolume.value = Math.round(audio.musicVolume * 100);
    musicVolumeValue.value = musicVolume.value + '%';
});

button.addEventListener('click', () => {
    audio.toggleMusicMute();
    if (!audio.musicConfirmed || audio.music.paused) audio.startMusic();
});

function unlockMusic(event) {
    if (event.target?.closest?.('#music-toggle')) return;
    if (!audio.musicConfirmed || audio.music.paused) audio.startMusic();
}

document.addEventListener('pointerdown', unlockMusic, true);
document.addEventListener('keydown', unlockMusic, true);
audio.startMusic();
