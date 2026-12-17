// Job stats-jobs-1 (3 Dec 2026): the samplesize id against an independent reference (samplesize-refs.json, written by
// samplesize-refs.py from SciPy 1.18.1 and the published formulas before the engine's answers were read; R was not
// installable in the session). Integers must agree exactly; curve points to 1e-6 relative.
// Run from tally/: node --test engine/results/test/samplesize.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { CASES } from './samplesize-cases.mjs';
const refs = JSON.parse(readFileSync(new URL('./samplesize-refs.json', import.meta.url), 'utf8')).cases;
const A = await load();

test('every design against the reference', async () => {
  for (const [name, plan] of CASES) {
    const r = await A.samplesize(plan), ref = refs[name];
    assert.ok(ref, 'no reference for ' + name); assert.equal(r.ok, true, name + ': ' + r.reason);
    for (const k of ['perGroup', 'total', 'totalSubjects', 'events']) if (ref[k] !== undefined && ref[k] !== null) assert.equal(r[k], ref[k], `${name} ${k}`);
    /* compared at each n both give; a rank curve starts at the exact test's smallest workable n (tested below), so it may leave out the first points */
    if (ref.curve) for (const { n, detectable } of r.curve) { const at = ref.curve.find(x => x[0] === n); if (!at) continue; assert.ok(Math.abs(detectable - at[1]) <= 1e-6 * at[1], `${name} curve n=${n}: Tally ${detectable}, reference ${at[1]}`); }
    if (ref.curve) assert.ok(r.curve.length >= ref.curve.length - 3, name + ': the curve lost more than the unreachable points');
  }
});
test('the rules that always hold', async () => {
  const at = async p => (await A.samplesize(p)).perGroup;
  /* more power, a smaller difference or a larger spread never needs fewer */
  assert.ok(await at({ design: 'groups', k: 2, sd: 1, difference: 1, power: 0.9 }) > await at({ design: 'groups', k: 2, sd: 1, difference: 1, power: 0.8 }));
  assert.ok(await at({ design: 'groups', k: 2, sd: 1, difference: 0.5 }) > await at({ design: 'groups', k: 2, sd: 1, difference: 1 }));
  /* holders: one subject per holder is separate groups; likeness within a holder never lowers the number */
  assert.equal(await at({ design: 'holders', k: 2, sd: 1, difference: 1, m: 1, icc: 0.3 }), await at({ design: 'groups', k: 2, sd: 1, difference: 1 }));
  assert.ok(await at({ design: 'holders', k: 2, sd: 1, difference: 1, m: 4, icc: 0.5 }) >= await at({ design: 'holders', k: 2, sd: 1, difference: 1, m: 4, icc: 0.1 }));
  /* a rank test never needs fewer than its t test; each against a control needs no more than every pair */
  assert.ok(await at({ design: 'groups', k: 2, sd: 1, difference: 1, rank: true }) > await at({ design: 'groups', k: 2, sd: 1, difference: 1 }));
  assert.ok(await at({ design: 'groups', k: 4, sd: 1, difference: 1, comparisons: 3 }) <= await at({ design: 'groups', k: 4, sd: 1, difference: 1 }));
  /* nested data: totals count holders and subjects */
  const h = await A.samplesize({ design: 'holders', k: 3, sd: 1, difference: 1, m: 5, icc: 0.2 });
  assert.equal(h.total, h.perGroup * 3); assert.equal(h.totalSubjects, h.perGroup * 3 * 5);
});
test('refusals in codes, never a number for a design Tally does not size', async () => {
  assert.equal((await A.samplesize({ design: 'twoway', k: 4 })).reason, 'design_not_sized');
  assert.equal((await A.samplesize({ design: 'survival', k: 3, controlDead: 0.3, treatedDead: 0.6 })).reason, 'survival_two_groups_only');
  assert.equal((await A.samplesize({ design: 'holders', k: 2, sd: 1, difference: 1, m: 4, icc: 0.2, rank: true })).reason, 'rank_on_holders');
  assert.equal((await A.samplesize({ design: 'holders', k: 2, sd: 1, difference: 1, m: 4, icc: 1 })).reason, 'icc');
  assert.equal((await A.samplesize({ design: 'groups', k: 2, sd: 0, difference: 1 })).reason, 'sd');
  assert.equal((await A.samplesize(null)).reason, 'plan_not_an_object');
});
test('rank tests are never sized below the n at which an exact test can reach the level (final review, 3 Dec)', async () => {
  /* the smallest two-sided exact P: Mann-Whitney 2 / C(2n, n), Wilcoxon signed-rank 2 / 2^n (all ranks one way) */
  const C = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
  const floorTwo = a => { let n = 2; while (2 / C(2 * n, n) > a) n++; return n; };
  const floorOne = a => { let n = 2; while (2 / 2 ** n > a) n++; return n; };
  const mw = await A.samplesize({ design: 'groups', k: 2, sd: 1, difference: 5, rank: true });
  assert.equal(mw.perGroup, floorTwo(0.05));   /* 4; the engine gave 3, where the smallest exact P is 0.10 */
  const kw = await A.samplesize({ design: 'groups', k: 3, sd: 1, difference: 4, rank: true });
  assert.equal(kw.perGroup, floorTwo(0.05 / 3));   /* 5 */
  const wx = await A.samplesize({ design: 'paired', k: 2, sdDiff: 1, difference: 4, rank: true });
  assert.equal(wx.perGroup, floorOne(0.05));   /* 6 */
  const w1 = await A.samplesize({ design: 'one', sd: 1, difference: 4, rank: true });
  assert.equal(w1.perGroup, floorOne(0.05));
  /* the curve leaves out the numbers no exact test can reach */
  assert.ok(mw.curve.every(p => p.n >= floorTwo(0.05)) && wx.curve.every(p => p.n >= floorOne(0.05)));
  /* a t test keeps its own small numbers */
  assert.equal((await A.samplesize({ design: 'groups', k: 2, sd: 1, difference: 5 })).curve[0].n, 3);
});
