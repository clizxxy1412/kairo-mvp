// One day's clips become one short video. Everything here is plain data in, plain
// data out, so the same clips always give the same video.
import type { Day } from './dates.ts';
import { FPS, MAX_HOLD, type Frame } from './pack.ts';

export type Part = { kind: 'timelapse' | 'photo'; frames: Frame[]; duration_s: number; overlay?: string; overlay_y?: number; hold_s?: number | null };

/** About 15 seconds at 12 frames a second. */
export const DAILY_FRAMES = 180;
const LEAST = 6;
/** How long a photo stays on screen, in frames, unless someone chose a length. */
const PHOTO_HOLD = 18;

const spread = <T,>(list: T[], n: number): T[] =>
  list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]);

/** Joins clips in the order given. The timer keeps counting from one clip to the next. */
export function combine(parts: Part[], budget = DAILY_FRAMES): Frame[] {
  const clips = parts.filter((p) => p.frames.length);
  const each = Math.max(LEAST, Math.floor(budget / Math.max(1, clips.length)));
  let before = 0;
  return clips.flatMap((p) => {
    const at = before;
    before += p.duration_s;
    const text = p.overlay?.trim();
    const words = text ? { say: { text, y: p.overlay_y ?? 0.5 } } : {};
    if (p.kind === 'photo') return [{ t: at, jpeg: p.frames[0].jpeg, hold: p.hold_s ? Math.min(MAX_HOLD, p.hold_s * FPS) : Math.min(PHOTO_HOLD, each), ...words }];
    return spread(p.frames, each).map((f) => ({ t: at + f.t, jpeg: f.jpeg, ...words }));
  });
}

/** Every different focus of the day, in order, as far as they fit. */
export function focusOf(clips: { focus: string }[], max = 60): string {
  let text = '';
  const seen = new Set<string>();
  for (const { focus } of clips) {
    const word = focus.trim();
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    const next = text ? `${text}, ${word}` : word;
    if (next.length > max) break;
    text = next;
  }
  return text;
}

type Dated = { local_date: Day; recorded_at: string; state: string; place?: number | null };

/** Days before today with clips nobody has decided about, newest first. */
export const openDays = (clips: Dated[], today: Day): Day[] =>
  [...new Set(clips.filter((c) => c.state === 'new' && c.local_date < today).map((c) => c.local_date))].sort().reverse();

const LAST = 1e6;
/** A day's clips: first the order chosen when it was posted, then anything newer by the time it was filmed. */
export const clipsOn = <C extends Dated>(clips: C[], day: Day): C[] =>
  clips.filter((c) => c.local_date === day).sort((a, b) => (a.place ?? LAST) - (b.place ?? LAST) || a.recorded_at.localeCompare(b.recorded_at));
