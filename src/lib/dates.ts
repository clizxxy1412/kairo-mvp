// Calendar days are plain 'YYYY-MM-DD' strings in the user's own time zone.
export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function dayOf(d: Date): Day {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const today = () => dayOf(new Date());

const utc = (day: Day) => new Date(day + 'T00:00:00Z');

export function addDays(day: Day, n: number): Day {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 0 = Monday … 6 = Sunday */
export const weekday = (day: Day) => (utc(day).getUTCDay() + 6) % 7;
export const mondayOf = (day: Day) => addDays(day, -weekday(day));

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** 'January 5, 2027' in the phone's own language, or 'Jan 5'. */
export const dateOf = (iso: string, short?: boolean) =>
  new Date(iso).toLocaleDateString(undefined, short ? { month: 'short', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' });

/** The heading an item goes under in a list grouped by day. */
export function dayGroup(iso: string, now: Day = today()): string {
  const day = dayOf(new Date(iso));
  if (day >= now) return 'Today';
  if (day === addDays(now, -1)) return 'Yesterday';
  return day > addDays(now, -7) ? DAY_NAMES[weekday(day)] : 'Earlier';
}

/** 2880 -> '48 min', 4500 -> '1 h 15 min' */
export function length(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/** 75 -> '1:15', 4000 -> '1:06:40' */
export function clock(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
