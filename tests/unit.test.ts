import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { addDays, clock, dayGroup, length, mondayOf, weekday } from '../src/lib/dates.ts';
import { Lapse, pack, unpack } from '../src/lib/pack.ts';
import { consistencyOf, crewTotal, planFor, rank, streakOf, weekOf } from '../src/lib/stats.ts';
import { threads } from '../src/lib/threads.ts';
import type { Comment } from '../src/lib/types.ts';
import { color } from '../src/ui/theme.ts';
import { cleanDays } from '../src/lib/workouts.ts';

// 2026-12-21 is a Monday.
const ppl = { from: '2026-12-07', days: ['Push', null, 'Pull', null, 'Legs', null, null] };

test('dates', () => {
  assert.equal(weekday('2026-12-21'), 0);
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(clock(75), '1:15');
  assert.equal(clock(4000), '1:06:40');
});

test('plan uses the split that applied on that day', () => {
  const splits = [ppl, { from: '2026-12-22', days: [null, 'Arms', null, null, null, null, null] }];
  assert.equal(planFor(splits, '2026-12-06'), undefined);
  assert.equal(planFor(splits, '2026-12-21'), 'Push');
  assert.equal(planFor(splits, '2026-12-22'), 'Arms');
});

test('a missed day can be made up on a rest day', () => {
  const r = { splits: [ppl], trained: ['2026-12-22', '2026-12-23'] };
  const w = weekOf(r, '2026-12-23', '2026-12-23');
  assert.deepEqual([w.target, w.done, w.lost, w.percent], [3, 2, 0, 67]);
});

test('workouts are lost once too few days remain', () => {
  const w = weekOf({ splits: [ppl], trained: [] }, '2026-12-26', '2026-12-26');
  assert.equal(w.lost, 1);
  assert.equal(weekOf({ splits: [ppl], trained: [] }, '2026-12-07', '2026-12-26').lost, 3);
});

test('streak runs across full weeks and stops at a short one', () => {
  const wk = (m: string) => [m, addDays(m, 2), addDays(m, 4)];
  const full = { splits: [ppl], trained: [...wk('2026-12-07'), ...wk('2026-12-14'), '2026-12-21'] };
  assert.equal(streakOf(full, '2026-12-22'), 7);
  assert.equal(streakOf({ ...full, trained: full.trained.filter((d) => d !== '2026-12-16') }, '2026-12-22'), 1);
  // This week can no longer be saved, so only this week's workouts count.
  assert.equal(streakOf(full, '2026-12-27'), 1);
});

test('joining midweek only counts from that day', () => {
  const r = { splits: [{ ...ppl, from: '2026-12-23' }], trained: ['2026-12-23'] };
  assert.equal(weekOf(r, '2026-12-23', '2026-12-23').target, 2);
  assert.equal(consistencyOf(r, '2026-12-23'), 100);
  assert.equal(consistencyOf({ ...r, trained: [] }, '2026-12-23'), null);
});

test('pack round trip', () => {
  const frames = [{ t: 0, jpeg: new Uint8Array([1, 2, 3]) }, { t: 60, jpeg: new Uint8Array([9]) }];
  const back = unpack(pack(frames).buffer as ArrayBuffer);
  assert.deepEqual(back.map((f) => [f.t, [...f.jpeg]]), [[0, [1, 2, 3]], [60, [9]]]);
  assert.throws(() => unpack(new ArrayBuffer(20)));
});

test('a two hour workout stays within 120 evenly spaced frames', () => {
  const l = new Lapse();
  for (let s = 0; s <= 7200; s++) if (l.due(s)) l.add({ t: s, jpeg: new Uint8Array() });
  assert.ok(l.frames.length >= 50 && l.frames.length < 120, String(l.frames.length));
  const gaps = new Set(l.frames.slice(1).map((f, i) => f.t - l.frames[i].t));
  assert.equal(gaps.size, 1);
});

test('ranking goes by share of your own split, and equal shares share a place', () => {
  const six = { from: '2026-12-07', days: ['A', 'B', 'C', 'D', 'E', 'F', null] };
  const on = (n: number) => Array.from({ length: n }, (_, i) => addDays('2026-12-21', i));
  const who = (name: string, split: typeof ppl, days: number) => ({ name, splits: [split], trained: on(days) });
  const crew = [who('four of six', six, 4), who('none', six, 0), who('three of three', ppl, 3), who('six of six', six, 6)];
  const rows = rank(crew, '2026-12-26', '2026-12-26');
  assert.deepEqual(rows.map((r) => [r.m.name, r.place]).sort(), [['four of six', 3], ['none', null], ['six of six', 1], ['three of three', 1]]);
  assert.deepEqual(crewTotal(rows.map((r) => r.week)), { done: 13, target: 21 });
  // One person's extra day does not fill in for someone else.
  assert.deepEqual(crewTotal(rank([who('extra', ppl, 5), who('none', ppl, 0)], '2026-12-26', '2026-12-26').map((r) => r.week)), { done: 3, target: 6 });
});

test('typed splits are tidied', () => {
  assert.deepEqual(cleanDays([' Chest  and tris ', 'legs', 'Rest', '', '  ', null, 'off']), ['Chest and tris', 'Legs', null, null, null, null, null]);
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
  assert.deepEqual(seen.filter((l) => !/'kairo-draft'|'kairo\.invite'|KAIRO_BASE_URL|github\.com|kairo\)\$/.test(l.line)).map((l) => l.at), []);
  for (const f of ['public/index.html', 'public/manifest.json']) assert.doesNotMatch(fs.readFileSync(f, 'utf8').replace('"id": "kairo"', ''), /kairo/i);
});
