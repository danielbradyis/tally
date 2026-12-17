// engine-fix-1 job B (item 5 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent test, written before the fix.
// Units 1-3 treated from the first period, units 4-6 never: treatment is constant within every unit, so it is collinear
// with the unit effects. R 4.3.3: lm(y ~ factor(id) + factor(t) + D) gives D = NA (aliased); the two-way demeaned D is
// 1.5e-15 (item05-06-bacon-jn.R.out.txt). There is nothing to decompose: goodmanBacon must refuse, not return 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { did } from './ref.mjs';

const yv = (i, t) => Math.round(1000 * Math.sin(7 * i + 3 * t)) / 1000;
const panel = (firstTreated) => {
  const id = [], t = [], y = [], g = [];
  for (let i = 1; i <= 6; i++) for (let s = 1; s <= 4; s++) { id.push(i); t.push(s); y.push(yv(i, s)); g.push(firstTreated(i)); }
  return { id, t, y, g };
};
test('item 5: always-treated plus never-treated units only: refused (R: D aliased), never coefficient 0', () => {
  const gb = did.goodmanBacon(panel((i) => (i <= 3 ? 1 : 0)));
  assert.equal(gb.ok, false);
  assert.equal(gb.reason, 'no-variation');
  assert.equal(typeof gb.message, 'string');
  assert.equal(gb.coefficient, undefined);
});
test('item 5: the same panel with treatment starting at period 3 is still decomposed, and equals twfe', () => {
  const d = panel((i) => (i <= 3 ? 3 : 0));
  const gb = did.goodmanBacon(d), tw = did.twfe(d);
  assert.equal(gb.ok, true); assert.equal(tw.ok, true);
  assert.ok(Number.isFinite(gb.coefficient) && Math.abs(gb.coefficient - tw.coefficient) < 1e-9);
  assert.ok(Math.abs(gb.comparisons.reduce((s, c) => s + c.weight, 0) - 1) < 1e-12);
});
