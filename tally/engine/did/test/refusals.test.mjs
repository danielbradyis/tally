// Deliberate-error and bad-input checks: every refusal names its reason; nothing returns a wrong number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { did, refData } from './ref.mjs';
const copy = () => ({ id: [...refData.id], t: [...refData.t], g: [...refData.g], y: [...refData.y] });

test('bad panels are refused with a reason', () => {
  const d = copy(); d.y[3] = NaN; assert.equal(did.attGt(d).reason, 'missing-outcome');
  const e = copy(); e.t[1] = e.t[0]; assert.equal(did.attGt(e).reason, 'duplicate-row');
  const f = copy(); f.g[0] = 4; assert.equal(did.attGt(f).reason, 'group-varies');
  const g = copy(); for (const k of Object.keys(g)) g[k] = g[k].slice(1); assert.equal(did.attGt(g).reason, 'unbalanced-panel');
  const h = copy(); h.g[0] = -1; assert.equal(did.attGt(h).reason, 'bad-group');
  assert.equal(did.attGt({ id: [1], t: [1], y: [1] }).reason, 'bad-input');
  assert.equal(did.attGt({ id: [1, 1], t: [1, 1], y: [1, 2], g: [0, 0] }).reason, 'too-few-periods');
  assert.equal(did.attGt({ id: [1, 2], t: [1, 1], y: [1, 2], g: [0, 0] }).reason, 'too-few-periods');
  const never = copy(); never.g = never.g.map(() => 0); assert.equal(did.attGt(never).reason, 'no-treated');
  assert.equal(did.attGt(copy(), { controlGroup: 'x' }).reason, 'bad-option');
  assert.equal(did.attGt(copy(), { anticipation: -1 }).reason, 'bad-option');
  assert.equal(did.aggregate(did.attGt(copy()), 'weekly').reason, 'bad-option');
  assert.equal(did.aggregate(null, 'group').reason, 'bad-input');
  assert.equal(did.groupTime(did.attGt(copy()), { draws: 5 }).reason, 'bad-option');
  const ff = did.attGt(copy());
  for (const a of [2, 0, -1, NaN]) { assert.equal(did.aggregate(ff, 'dynamic', { alpha: a }).reason, 'bad-option'); assert.equal(did.groupTime(ff, { alpha: a }).reason, 'bad-option'); }
});
test('never-treated controls refused when there are none; the last cohort then controls and later periods go', () => {
  const d = copy(); const keep = d.g.map((g) => g > 0);
  for (const k of Object.keys(d)) d[k] = d[k].filter((_, i) => keep[i]);
  assert.equal(did.attGt(d, { controlGroup: 'nevertreated' }).reason, 'no-never-treated');
  const f = did.attGt(d);
  assert.equal(f.ok, true);
  assert.deepEqual(f.periods, [1, 2, 3, 4, 5]); // cohort 6 is the control; periods 6 and 7 are dropped
  assert.ok(f.notes.some((s) => /cohort 6/.test(s)));
  assert.ok(f.cells.every((c) => c.g !== 6 && c.t < 6));
  assert.ok(f.cells.every((c) => Number.isFinite(c.att) && c.se > 0));
});
test('units already treated in the first period are left out and said so', () => {
  const d = copy(); d.g = d.g.map((g, i) => (d.id[i] === 1 ? 1 : g));
  const f = did.attGt(d); assert.equal(f.ok, true);
  assert.equal(f.dropped.length, 1); assert.equal(f.units, 49);
});
test('cells without a base period are listed, not guessed', () => {
  const f = did.attGt(refData); assert.equal(f.cells.length, 18);
  assert.equal(f.refusedCells.length, 0); // the first period is simply not a cell
});
test('simple and calendar aggregations: weights and the share influence are in the SE', () => {
  const f = did.attGt(refData);
  const s = did.aggregate(f, 'simple'), c = did.aggregate(f, 'calendar', { bootstrap: false });
  // simple: cell-weighted mean of the 11 post cells with cohort shares (12 of 50 each)
  const post = f.cells.filter((x) => x.t >= x.g);
  assert.ok(Math.abs(s.overall.att - post.reduce((a, x) => a + x.att, 0) / post.length) < 1e-12);
  assert.equal(s.items, undefined);
  assert.deepEqual(c.items.map((x) => x.t), [3, 4, 5, 6, 7]);
  assert.ok(c.overall.se > 0 && c.items.every((x) => x.se > 0));
  // a bootstrap on the aggregate of one group is a band of its own
  const gr = did.aggregate(f, 'group', { seed: 3 });
  assert.ok(gr.band.crit > 1.96 && gr.items.every((x) => x.bandLower < x.lower && x.bandUpper > x.upper));
});
test('anticipation shifts the base period and the controls (cells differ from no anticipation)', () => {
  const a = did.attGt(refData, { anticipation: 1 }), b = did.attGt(refData);
  const cell = (f, g, t) => f.cells.find((c) => c.g === g && c.t === t);
  assert.equal(cell(a, 3, 3).base, 1); assert.equal(cell(b, 3, 3).base, 2);
  assert.ok(Math.abs(cell(a, 3, 3).att - cell(b, 3, 3).att) > 1e-3);
});
