import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, clock, mondayOf, weekday } from '../src/lib/dates.ts';
import { Lapse, pack, unpack } from '../src/lib/pack.ts';
import { consistencyOf, planFor, streakOf, weekOf } from '../src/lib/stats.ts';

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
