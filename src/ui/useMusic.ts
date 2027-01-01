import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isTrack } from '@/lib/music';
import { play, type Playing } from '@/lib/player';
import type { Music } from '@/lib/types';

// One choice for the whole app: turning the sound off on one video turns it off on the next.
const flag = (value: boolean) => {
  const listeners = new Set<() => void>();
  const get = () => value;
  return {
    set(to: boolean) {
      value = to;
      listeners.forEach((l) => l());
    },
    use: () =>
      useSyncExternalStore((l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      }, get, get),
  };
};
const muted = flag(false);
export const setMuted = muted.set;
export const useMuted = muted.use;

/** The feed is separate, and starts silent: nobody should be surprised by sound while scrolling. */
const feed = flag(false);
export const setFeedSound = (on: boolean) => {
  feed.set(on);
  if (on) setMuted(false);
};
export const useFeedSound = feed.use;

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
