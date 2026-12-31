import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isTrack } from '@/lib/music';
import { play, type Playing } from '@/lib/player';
import type { Music } from '@/lib/types';

// One choice for the whole app: turning the sound off on one video turns it off on the next.
let muted = false;
const listeners = new Set<() => void>();
export const setMuted = (to: boolean) => {
  muted = to;
  listeners.forEach((l) => l());
};
export const useMuted = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, () => muted, () => muted);

/** Plays while "on". A new volume applies at once; a new track or start point begins again. */
export function useMusic(music: Music | null | undefined, on: boolean) {
  const playing = useRef<Playing | null>(null);
  const known = !!music && isTrack(music.track);
  useEffect(() => {
    if (!on || !known) return;
    playing.current = play(music);
    return () => {
      playing.current?.stop();
      playing.current = null;
    };
  }, [on, known, music?.track, music?.start]);
  useEffect(() => {
    if (music) playing.current?.setVolume(music.volume);
  }, [music?.volume]);
}
