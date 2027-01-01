import { addDays, mondayOf, type Day } from './dates.ts';

/** `trained` holds every day with at least one clip, private ones too. Any kind counts. */
export type Active = { trained: Day[]; streak?: { current: number } };
export type Week = { days: { day: Day; active: boolean }[]; done: number };

export function weekOf(r: Active, anyDay: Day): Week {
  const monday = mondayOf(anyDay);
  const active = new Set(r.trained);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => ({ day, active: active.has(day) }));
  return { days, done: days.filter((d) => d.active).length };
}

/** Days in a row up to now, for the demo and for a database that does not count them yet. Today still has time, so a streak that reaches yesterday is alive. */
export function streakOf(r: Active, today: Day): number {
  const active = new Set(r.trained);
  let day = active.has(today) ? today : addDays(today, -1);
  let count = 0;
  for (; active.has(day); day = addDays(day, -1)) count++;
  return count;
}

export function longestOf(r: Active): number {
  const active = new Set(r.trained);
  let best = 0;
  for (const first of active) {
    if (active.has(addDays(first, -1))) continue;
    let count = 1;
    while (active.has(addDays(first, count))) count++;
    best = Math.max(best, count);
  }
  return best;
}

export type Placed<M> = { m: M; week: Week; streak: number; place: number | null };

/** The crew in order of days active in one week. Equal weeks share a place, and nobody is placed on zero days. */
export function rank<M extends Active>(crew: M[], anyDay: Day, today: Day): Placed<M>[] {
  const rows = crew
    .map((m) => ({ m, week: weekOf(m, anyDay), streak: m.streak?.current ?? streakOf(m, today) }))
    .sort((a, b) => b.week.done - a.week.done || b.streak - a.streak);
  return rows.map((r) => ({ ...r, place: r.week.done ? rows.findIndex((x) => x.week.done === r.week.done) + 1 : null }));
}

export type Seen = { day: string; value: number };
/** The number a streak counter should turn over from, or null to just show it. */
export function numberToTurn(seen: Seen | null, now: Seen): number | null {
  if (now.value < 1) return null;
  if (seen && seen.value < now.value) return seen.value;
  return seen?.day === now.day ? null : now.value - 1;
}
