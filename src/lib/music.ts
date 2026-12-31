// Where music comes from. The app only talks to MusicLibrary, so a licensed
// catalog can replace these tracks without touching a screen.
import type { Music } from './types';

export type Track = { id: string; title: string; mood: string; seconds: number };
export type MusicLibrary = {
  tracks(): Promise<Track[]>;
  /** The address of the sound file in the browser version. */
  url(id: string): string;
};

/** Made for this app by scripts/music.py, so they may be used in it and in exported videos. */
const STARTERS: Track[] = [
  { id: 'warm-up', title: 'Warm up', mood: 'Upbeat', seconds: 40 },
  { id: 'heavy-set', title: 'Heavy set', mood: 'Hard and slow', seconds: 41 },
  { id: 'last-rep', title: 'Last rep', mood: 'Fast', seconds: 41 },
  { id: 'first-light', title: 'First light', mood: 'Relaxed', seconds: 37 },
  { id: 'cool-down', title: 'Cool down', mood: 'Calm', seconds: 36 },
];

export const library: MusicLibrary = {
  tracks: async () => STARTERS,
  url: (id) => `${process.env.EXPO_BASE_URL ?? ''}/music/${id}.mp3`,
};
export const isTrack = (id: string) => STARTERS.some((t) => t.id === id);
export const titleOfTrack = (m: Music) => STARTERS.find((t) => t.id === m.track)?.title ?? 'Music';
