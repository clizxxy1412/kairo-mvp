import { addDays, mondayOf, weekday, type Day } from './dates.ts';

export type Split = { from: Day; days: (string | null)[] };
export type Record_ = { splits: Split[]; trained: Day[] };

/** The workout planned for a day, null for rest, undefined before the first split. */
export function planFor(splits: Split[], day: Day): string | null | undefined {
  let current: Split | undefined;
  for (const s of splits) if (s.from <= day && (!current || s.from > current.from)) current = s;
  return current?.days[weekday(day)];
}

export type WeekDay = { day: Day; plan: string | null | undefined; trained: boolean };
export type Week = {
  days: WeekDay[];
  target: number;
  done: number;
  /** Planned workouts there are no longer enough days left to make up. */
  lost: number;
  percent: number;
};

/**
 * One week against the person's own split. Any training day counts toward the
 * target, so a missed Monday can be made up on a rest day.
 */
export function weekOf(r: Record_, anyDay: Day, today: Day): Week {
  const monday = mondayOf(anyDay);
  const trainedSet = new Set(r.trained);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    return { day, plan: planFor(r.splits, day), trained: trainedSet.has(day) };
  });
  const target = days.filter((d) => d.plan).length;
  const done = days.filter((d) => d.trained).length;
  const daysLeft = days.filter((d) => d.day >= today && !d.trained).length;
  return {
    days,
    target,
    done,
    lost: Math.max(0, target - done - daysLeft),
    percent: target ? Math.min(100, Math.round((done / target) * 100)) : 0,
  };
}

/**
 * Workouts in a row while keeping your weekly commitment. Only a week that
 * falls short of its own target ends a streak; rest days never do.
 */
export function streakOf(r: Record_, today: Day): number {
  const current = weekOf(r, today, today);
  let count = current.done;
  if (current.lost > 0) return count;
  for (let monday = addDays(mondayOf(today), -7); ; monday = addDays(monday, -7)) {
    const w = weekOf(r, monday, today);
    if (w.target === 0 || w.done < w.target) return count;
    count += w.done;
  }
}

/** Average of the last few finished weeks plus this one, by workouts. */
export function consistencyOf(r: Record_, today: Day, weeks = 4): number | null {
  let done = 0;
  let due = 0;
  for (let i = 0; i < weeks; i++) {
    const w = weekOf(r, addDays(today, -7 * i), today);
    // Workouts still ahead this week are not held against you.
    const expected = i
      ? w.target
      : Math.max(w.days.filter((d) => d.plan && d.day < today).length, Math.min(w.done, w.target));
    done += Math.min(w.done, expected);
    due += expected;
  }
  return due ? Math.min(100, Math.round((done / due) * 100)) : null;
}

export type Placed<M> = { m: M; week: Week; streak: number; place: number | null };

/**
 * The crew in order for one week, by share of each person's own split, so three
 * days out of three beats four out of six. Equal shares share a place. People
 * with nothing planned that week, or nothing done yet, have no place.
 */
export function rank<M extends Record_>(crew: M[], anyDay: Day, today: Day): Placed<M>[] {
  const rows = crew
    .map((m) => ({ m, week: weekOf(m, anyDay, today), streak: streakOf(m, today) }))
    .sort((a, b) => b.week.percent - a.week.percent || b.streak - a.streak);
  return rows.map((r) => ({
    ...r,
    place: r.week.percent ? rows.findIndex((x) => x.week.percent === r.week.percent) + 1 : null,
  }));
}

/** Workouts done out of workouts planned, for everyone together. Extra days do not cover for someone else. */
export function crewTotal(weeks: Week[]): { done: number; target: number } {
  return weeks.reduce((n, w) => ({ done: n.done + Math.min(w.done, w.target), target: n.target + w.target }), { done: 0, target: 0 });
}
