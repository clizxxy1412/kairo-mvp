import { AD_GAP, withAds } from '../src/lib/ads.ts';
import { PRODUCTS, termsOf, type Plan } from '../src/lib/plans.ts';
import { library } from '../src/lib/music.ts';
import { PRODUCTS as SERVER_PRODUCTS } from '../supabase/functions/purchases/stores.ts';
import { codeIn } from '../src/lib/invite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { clipsOn, combine, DAILY_FRAMES, focusOf, openDays, type Part } from '../src/lib/daily.ts';
import { addDays, clock, dayGroup, length, mondayOf, weekday } from '../src/lib/dates.ts';
import { FPS, held, Lapse, MAX_HOLD, pack, unpack } from '../src/lib/pack.ts';
import { longestOf, numberToTurn, rank, streakOf, weekOf } from '../src/lib/stats.ts';
import { threads } from '../src/lib/threads.ts';
import type { Comment, Post } from '../src/lib/types.ts';
import { color } from '../src/ui/theme.ts';

// 2026-12-21 is a Monday.

test('dates', () => {
  assert.equal(weekday('2026-12-21'), 0);
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(clock(75), '1:15');
  assert.equal(clock(4000), '1:06:40');
});

test('a week shows which days had a post', () => {
  const w = weekOf({ trained: ['2026-12-20', '2026-12-21', '2026-12-23', '2026-12-28'] }, '2026-12-24');
  assert.equal(w.done, 2);
  assert.deepEqual(w.days.map((d) => d.active), [true, false, true, false, false, false, false]);
});

test('a streak counts days in a row and stays alive until today is over', () => {
  const trained = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2026-12-20'];
  assert.equal(streakOf({ trained }, '2027-01-01'), 5);
  assert.equal(streakOf({ trained }, '2027-01-02'), 5);
  assert.equal(streakOf({ trained }, '2027-01-03'), 0);
  assert.equal(streakOf({ trained: [] }, '2027-01-01'), 0);
  assert.equal(longestOf({ trained: [...trained, '2026-12-30'] }), 5);
  assert.equal(longestOf({ trained: [] }), 0);
});

test('pack round trip', () => {
  const frames = [{ t: 0, jpeg: new Uint8Array([1, 2, 3]) }, { t: 60, jpeg: new Uint8Array([9]) }];
  const back = unpack(pack(frames).buffer as ArrayBuffer);
  assert.deepEqual(back.map((f) => [f.t, [...f.jpeg]]), [[0, [1, 2, 3]], [60, [9]]]);
  assert.throws(() => unpack(new ArrayBuffer(20)));
});

const part = (n: number, duration_s: number, kind: Part['kind'] = 'timelapse'): Part => ({
  kind, duration_s, frames: Array.from({ length: n }, (_, i) => ({ t: n > 1 ? (i * duration_s) / (n - 1) : 0, jpeg: new Uint8Array([n, i]) })),
});

test('a day of clips becomes one short video, in order, with the clock running on', () => {
  assert.deepEqual(combine([]), []);
  // A single clip is left as it was filmed.
  const one = part(100, 600);
  assert.deepEqual(combine([one]), one.frames);
  for (const n of [2, 3, 9, 20]) {
    const frames = combine(Array.from({ length: n }, () => part(120, 1800)));
    assert.ok(frames.length <= Math.max(DAILY_FRAMES, n * 6), `${n} clips gave ${frames.length}`);
    assert.ok(frames.every((f, i) => !i || f.t >= frames[i - 1].t));
    assert.equal(frames.at(-1)!.t, n * 1800);
  }
  const mixed = combine([part(60, 300), part(1, 0, 'photo'), part(80, 900)]);
  assert.deepEqual(mixed.filter((f) => f.hold).map((f) => f.t), [300]);
  assert.deepEqual([mixed[0].t, mixed.at(-1)!.t], [0, 1200]);
  // The same clips always give the same video.
  assert.deepEqual(pack(mixed), pack(combine([part(60, 300), part(1, 0, 'photo'), part(80, 900)])));
});

test('a held photo is stored once and played for its whole time', () => {
  const back = unpack(pack([{ t: 0, jpeg: new Uint8Array([1]) }, { t: 5, jpeg: new Uint8Array([2]), hold: 3 }]).buffer as ArrayBuffer);
  assert.deepEqual(back.map((f) => [f.t, f.jpeg[0]]), [[0, 1], [5, 2], [5, 2], [5, 2]]);
});

test('days, clips and focus words', () => {
  const c = (local_date: string, recorded_at: string, state = 'new', focus = '', place: number | null = null) => ({ local_date, recorded_at, state, focus, place });
  const clips = [c('2026-12-31', '2027-01-01T05:50:00Z'), c('2026-12-31', '2026-12-31T15:00:00Z'), c('2027-01-01', '2027-01-01T06:10:00Z'), c('2026-12-29', '2026-12-29T15:00:00Z', 'posted'), c('2026-12-28', '2026-12-28T15:00:00Z', 'left_out')];
  // A clip that ran past midnight stays with the day it began.
  assert.deepEqual(clipsOn(clips, '2026-12-31').map((x) => x.recorded_at), ['2026-12-31T15:00:00Z', '2027-01-01T05:50:00Z']);
  const placed = [{ ...clips[1], place: 2 }, { ...clips[0], place: 1 }, c('2026-12-31', '2026-12-31T20:00:00Z')];
  assert.deepEqual(clipsOn(placed, '2026-12-31').map((x) => x.place), [1, 2, null]);
  assert.deepEqual(openDays(clips, '2027-01-01'), ['2026-12-31']);
  assert.deepEqual(openDays([], '2027-01-01'), []);
  assert.equal(focusOf(['legs', ' Legs', '', 'meal prep'].map((focus) => ({ focus }))), 'legs, meal prep');
  assert.ok(focusOf(Array.from({ length: 9 }, (_, i) => ({ focus: `something long ${i}` }))).length <= 60);
});

test('a two hour workout stays within 120 evenly spaced frames', () => {
  const l = new Lapse();
  for (let s = 0; s <= 7200; s++) if (l.due(s)) l.add({ t: s, jpeg: new Uint8Array() });
  assert.ok(l.frames.length >= 50 && l.frames.length < 120, String(l.frames.length));
  const gaps = new Set(l.frames.slice(1).map((f, i) => f.t - l.frames[i].t));
  assert.equal(gaps.size, 1);
});

test('ranking goes by active days, and equal weeks share a place', () => {
  const who = (name: string, days: number) => ({ name, trained: Array.from({ length: days }, (_, i) => addDays('2026-12-21', i)) });
  const rows = rank([who('none', 0), who('three', 3), who('five', 5), who('also five', 5)], '2026-12-26', '2026-12-26');
  assert.deepEqual(rows.map((r) => [r.m.name, r.place]), [['five', 1], ['also five', 1], ['three', 3], ['none', null]]);
});

test('workout splits are gone from the app', () => {
  const found = linesOf(files('src')).filter((l) => /\b(splits?|saveSplit|rest day)\b/i.test(l.line) && !/\.split\(|before version 2/.test(l.line));
  assert.deepEqual(found.map((l) => l.at), []);
});

test('inbox groups and workout lengths', () => {
  const at = (day: string) => new Date(`${day}T12:00:00`).toISOString();
  assert.deepEqual(['2026-12-26', '2026-12-25', '2026-12-22', '2026-12-19'].map((d) => dayGroup(at(d), '2026-12-26')), ['Today', 'Yesterday', 'Tuesday', 'Earlier']);
  assert.deepEqual([20, 2880, 3600, 4500].map(length), ['20 sec', '48 min', '1 h', '1 h 15 min']);
});

test('the pinned thread comes first and replies stay under their comment', () => {
  const c = (id: string, parent_id: string | null = null, pinned = false) => ({ id, parent_id, pinned }) as Comment;
  const list = threads([c('a'), c('b', null, true), c('a1', 'a'), c('b1', 'b'), c('x1', 'hidden')]);
  assert.deepEqual(list.map((t) => [t.top.id, ...t.replies.map((r) => r.id)]), [['b', 'b1'], ['a', 'a1'], ['x1']]);
});

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${dir}/${f.name}`] : []));
const linesOf = (paths: string[]) => paths.flatMap((p) => fs.readFileSync(p, 'utf8').split('\n').map((line, i) => ({ line, at: `${p}:${i + 1}: ${line.trim()}` })));

test('screens take colours, type, spacing and corners from the design tokens', () => {
  const raw = /#[0-9a-f]{3,8}\b(?!\w)|fontSize: *\d|lineHeight: *\d|borderRadius: *\d|\b(padding\w*|margin\w*|gap): *-?[1-9]/i;
  const found = linesOf([...files('src/app'), ...files('src/ui').filter((p) => p !== 'src/ui/theme.ts')]).filter((l) => raw.test(l.line));
  assert.deepEqual(found.map((l) => l.at), []);
});

test('text colours are readable', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  for (const back of [color.background, color.surface, color.accent, color.accentSoft]) assert.ok(contrast(color.textPrimary, back) >= 4.5);
  for (const ink of [color.danger, color.success]) for (const back of [color.background, color.surface]) assert.ok(contrast(ink, back) >= 4.5);
});

test('the old name is nowhere people can see it', () => {
  const seen = linesOf([...files('src'), 'app.config.ts']).filter((l) => /kairo/i.test(l.line) && !/^\s*(\/\/|\*)/.test(l.line));
  // Storage keys on people's phones, the build setting and the repository's address.
  assert.deepEqual(seen.filter((l) => !/'kairo-draft'|'app\.kairo\.gym'|'kairo\.invite'|KAIRO_BASE_URL|github\.com|kairo\)\$/.test(l.line)).map((l) => l.at), []);
  for (const f of ['public/index.html', 'public/manifest.json']) assert.doesNotMatch(fs.readFileSync(f, 'utf8').replace('"id": "kairo"', ''), /kairo/i);
});

test('an invite is found in a link, a whole message or a bare code', () => {
  assert.equal(codeIn('https://example.com/kairo-mvp/add/A1b2c3d4e5'), 'a1b2c3d4e5');
  assert.equal(codeIn('Join my crew on Repeat. https://example.com/add/a1b2c3d4e5?x=1 see you there'), 'a1b2c3d4e5');
  assert.equal(codeIn(' Iron-Temple '), 'irontemple');
  assert.equal(codeIn('  '), '');
});

test('text on a clip and the length of a photo survive being put together, saved and opened', () => {
  const photo: Part = { kind: 'photo', frames: [{ t: 0, jpeg: new Uint8Array([7]) }], duration_s: 0, overlay: ' Leg day ', overlay_y: 0.2, hold_s: 10 };
  const film: Part = { kind: 'timelapse', frames: [0, 1, 2].map((t) => ({ t, jpeg: new Uint8Array([t]) })), duration_s: 3 };
  const made = combine([film, photo, film]);
  const back = unpack(pack(made).buffer as ArrayBuffer);
  assert.equal(back.length, 3 + 10 * FPS + 3);
  assert.deepEqual(back.map((f) => f.say?.text), held(made).map((f) => f.say?.text));
  assert.equal(back.filter((f) => f.say?.text === 'Leg day' && f.say.y === 0.2).length, 10 * FPS);
  // Nobody can make a picture stay for longer than 30 seconds.
  assert.equal(unpack(pack([{ t: 0, jpeg: new Uint8Array([1]), hold: 1e9 }]).buffer as ArrayBuffer).length, MAX_HOLD);
});

test('the streak number turns over on the first visit of a day and whenever it grows', () => {
  const now = { day: '2027-01-02', value: 5 };
  assert.equal(numberToTurn(null, now), 4);
  assert.equal(numberToTurn({ day: '2027-01-01', value: 4 }, now), 4);
  assert.equal(numberToTurn({ day: '2027-01-01', value: 5 }, now), 4);
  assert.equal(numberToTurn({ day: '2027-01-02', value: 5 }, now), null);
  assert.equal(numberToTurn({ day: '2027-01-02', value: 4 }, now), 4);
  assert.equal(numberToTurn({ day: '2027-01-01', value: 9 }, { day: '2027-01-02', value: 0 }), null);
});

test('at most one ad after every eight posts, and none before that', () => {
  const posts = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}` }) as Post);
  const ad = (id: string) => ({ id, sponsor: 's', title: 't', body: '', link: 'https://x.test' });
  assert.equal(withAds(posts).length, 20);
  assert.equal(withAds(posts.slice(0, AD_GAP - 1), [ad('a')]).length, AD_GAP - 1);
  const feed = withAds(posts, [ad('a'), ad('b')]);
  assert.deepEqual(feed.flatMap((x, i) => (x.ad ? [[i, x.ad.id]] : [])), [[8, 'a'], [17, 'b']]);
  assert.equal(new Set(feed.map((x) => x.key)).size, feed.length);
});

test('the paywall says the price, the renewal and how to cancel', () => {
  const plan: Plan = { id: 'premium_monthly', name: 'Monthly', each: 'month', price: '$4.99', trial: null };
  const plain = termsOf(plan, 'App Store');
  for (const words of ['$4.99 a month', 'renews by itself every month', 'Cancel any time in your App Store account']) assert.ok(plain.includes(words), words);
  assert.ok(!/free/i.test(plain));
  assert.ok(termsOf({ ...plan, trial: { unit: 'week', value: 1 } }, 'App Store').startsWith('Free for 1 week, then $4.99 a month'));
});

test('the app and the server agree on what Premium is', async () => {
  assert.deepEqual([...PRODUCTS], SERVER_PRODUCTS);
  const sql = fs.readFileSync('supabase/migrations/20270102010000_premium_stats_ads.sql', 'utf8');
  const listed = [...sql.match(/insert into private\.premium_tracks \(id\) values (.*) on conflict/)![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const tracks = await library.tracks();
  assert.deepEqual(tracks.filter((t) => t.premium).map((t) => t.id).sort(), listed.sort());
  for (const t of tracks) assert.ok(fs.existsSync(`public/music/${t.id}.mp3`), t.id);
});
