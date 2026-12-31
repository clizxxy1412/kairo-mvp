import { api } from './api';
import { clipFrames, clipsNow, queries, refresh } from './data';
import { combine, clipsOn, DAILY_FRAMES, focusOf, openDays } from './daily';
import { type Day, today } from './dates';
import { send, waiting } from './outbox';
import { pack, type Frame } from './pack';
import type { Clip, Music, Post } from './types';

/** Just under what the server accepts for one file. */
const MAX_BYTES = 14_000_000;

export async function buildDay(clips: Clip[], budget = DAILY_FRAMES): Promise<Frame[]> {
  const parts = await Promise.all(clips.map(async (c) => ({ kind: c.kind, duration_s: c.duration_s, frames: await clipFrames(c) })));
  return combine(parts, budget);
}

/** Posts a day, or replaces its video. False when another phone or run already did. */
export async function postDay(day: Day, use: Clip[], skip: Clip[], o: { caption: string; visibility: Post['visibility']; music: Music | null; before: Post | null }) {
  let budget = DAILY_FRAMES;
  let frames = await buildDay(use, budget);
  let media = pack(frames);
  while (media.length > MAX_BYTES && budget > 30) {
    frames = await buildDay(use, (budget = Math.round(budget / 1.5)));
    media = pack(frames);
  }
  const posted = await api.postDaily({
    day, media, cover: frames[Math.floor(frames.length / 2)].jpeg, use: use.map((c) => c.id), skip: skip.map((c) => c.id),
    caption: o.caption, focus: focusOf(use), duration_s: Math.min(86400, use.reduce((n, c) => n + c.duration_s, 0)), visibility: o.visibility, music: o.music, before: o.before,
  });
  await queries.invalidateQueries({ queryKey: ['clips'] });
  refresh('posts', 'crew', 'streak');
  return posted;
}

let closing: Promise<number> | null = null;

/**
 * Posts finished days by itself, only for people who asked for that and only for
 * days since they did. Runs whenever the app opens. Returns how many it posted.
 */
export const closeDays = (): Promise<number> =>
  (closing ??= (async () => {
    let done = 0;
    try {
      if (!(await api.hasDaily())) return 0;
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      let settings = await api.settings();
      if (zone && settings.time_zone !== zone) {
        settings = await api.saveSettings({ time_zone: zone });
        refresh('crew', 'streak');
      }
      await send();
      if (!settings.auto_post_from) return 0;
      const clips = await clipsNow();
      for (const day of openDays(clips, today()).filter((d) => d >= settings.auto_post_from!).reverse()) {
        // Part of the day is still on this phone, so wait for the next time.
        if ((await waiting()).some((w) => w.local_date === day)) continue;
        const before = await api.dailyOn(day);
        const use = clipsOn(clips, day).filter((c) => c.state !== 'left_out');
        if (await postDay(day, use, [], { caption: before?.caption ?? '', visibility: before?.visibility ?? settings.auto_audience, music: before?.music ?? null, before })) done++;
      }
    } catch (e) {
      console.log('Finished days will be posted next time', e);
    } finally {
      closing = null;
    }
    return done;
  })());
