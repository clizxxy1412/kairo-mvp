// Plays a post's music in the iOS and Android app. The browser version is player.web.ts.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import type { Music } from './types';

const FILES: Record<string, number> = {
  'warm-up': require('../../public/music/warm-up.mp3'),
  'heavy-set': require('../../public/music/heavy-set.mp3'),
  'last-rep': require('../../public/music/last-rep.mp3'),
  'first-light': require('../../public/music/first-light.mp3'),
  'cool-down': require('../../public/music/cool-down.mp3'),
};

export type Playing = { stop(): void; setVolume(v: number): void };

export function play(music: Music): Playing {
  const source = FILES[music.track];
  if (!source) return { stop() {}, setVolume() {} };
  // Mix with whatever the person is already listening to, and stay quiet when the phone is on silent.
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
  let player: AudioPlayer | null = createAudioPlayer(source);
  player.loop = true;
  player.volume = music.volume;
  player.seekTo(music.start).then(() => player?.play(), () => {});
  return {
    stop() {
      player?.remove();
      player = null;
    },
    setVolume(v) {
      if (player) player.volume = v;
    },
  };
}
