// Tests for ../planning.mjs. Run: npm test in tally/engine/planning. References: test/reference.json
// (make_reference.py: SciPy 1.18, quadrature; no engine code), Wan 2014 Table 1 (copied from the open-access paper
// as extracted by a fetch tool: check against the PDF), hand arithmetic, and a seeded simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPlanning } from '../planning.mjs';
import { loadPower } from '../../power/power.mjs';

const E = await loadPlanning();
const P = await loadPower();
const REF = JSON.parse(readFileSync(new URL('./reference.json', import.meta.url), 'utf8'));
const close = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${label}: got ${got}, want ${want}`);
const caught = (wrong, want, tol, label) => assert.ok(Math.abs(wrong - want) > tol * Math.max(1, Math.abs(want)), `${label}: deliberate error not caught`);

test('rows 1 and 2: both screens give one answer, and the answers agree with each other', () => {
  let cases = 0;
  for (const design of ['two-sample', 'paired'])
    for (const sd of [0.5, 2.5, 30]) for (const delta of [0.4 * sd, 1 * sd, 2 * sd]) for (const n of [2, 3, 6, 7, 12, 40]) {
      const o = { design, n, sd, delta };
      const a = E.rNumber(o), b = E.rCheck(o);
      assert.deepEqual(a, b);                                   // same input, same numbers, on both screens
      assert.ok(a.ok);
      // "found 8 times in 10 at n" <=> the smallest change found 8 in 10 is <= delta <=> n >= the n for 8 in 10
      assert.equal(a.finds === 'yes', a.changeAt80 <= delta * (1 + 1e-9));
      assert.equal(a.finds === 'yes', n >= a.nFor80);
      assert.equal(a.finds === 'yes', a.powerAtDelta >= 0.8);
      assert.ok(a.nFor90 >= a.nFor80 && a.changeAt90 > a.changeAt80);
      assert.ok(a.nFor80 === 2 || E.planningNumbers({ ...o, n: a.nFor80 - 1 }).powerAtDelta < 0.8);
      close(E.planningNumbers({ ...o, delta: a.changeAt80 }).powerAtDelta, 0.8, 1e-9, 'power at the change found 8 in 10');
      cases++;
    }
  assert.equal(cases, 108);
  // the contradiction of trial 1: 6 cages, "8 times in 10" with "8 in 10 takes 7"; the two numbers cannot both appear
  const t = E.rNumber({ design: 'two-sample', n: 6, sd: 1, delta: 1.7 });
  assert.ok(t.powerAtDelta < 0.8 && t.nFor80 === 7 && t.finds === 'no' && t.changeAt80 > 1.7);   // 6 is short, so 8 in 10 is not claimed
  assert.equal(E.rNumber({ design: 'two-sample', n: 7, sd: 1, delta: 1.7 }).finds, 'yes');
});
test('rows 1 and 2: power equals SciPy and the power module; fold change on the log scale; no spread, no figure', () => {
  for (const [k, want] of Object.entries(REF.power)) {
    const [d, n] = k.split('_').map(Number);
    const g = E.planningNumbers({ design: 'two-sample', n, sd: 1, delta: d });
    close(g.powerAtDelta, want, 1e-9, 'SciPy ' + k);
    close(g.powerAtDelta, P.tPower({ design: 'two-sample', d, n }).power, 1e-9, 'power module ' + k);
  }
  for (const [k, want] of Object.entries(REF.n_two)) { const [d, p] = k.split('_').map(Number); assert.equal(E.rNumber({ design: 'two-sample', n: 5, sd: 1, delta: d })[p === 0.8 ? 'nFor80' : 'nFor90'], want, 'n ' + k); }
  for (const [k, want] of Object.entries(REF.n_paired)) { const [d, p] = k.split('_').map(Number); assert.equal(E.rNumber({ design: 'paired', n: 5, sd: 1, delta: d })[p === 0.8 ? 'nFor80' : 'nFor90'], want, 'paired n ' + k); }
  const lg = E.rNumber({ design: 'two-sample', n: 8, sd: 0.4, delta: 2, scale: 'log' }); // twice as high; SD on the log scale
  close(lg.delta, Math.log(2), 1e-12, 'log delta'); close(lg.ratioAt80, Math.exp(lg.changeAt80), 1e-12, 'ratio');
  assert.ok(lg.ratioAt80 > 1);
  assert.equal(E.rCheck({ design: 'two-sample', n: 6, delta: 1 }).why, 'sd');   // never "times the usual spread"
  assert.equal(E.rCheck({ design: 'two-sample', n: 1, sd: 1 }).why, 'n');
  // extra model terms cost a df each; exact unequal sizes
  assert.ok(E.rNumber({ design: 'two-sample', n: 6, sd: 1, delta: 1, extraDf: 2 }).powerAtDelta < E.rNumber({ design: 'two-sample', n: 6, sd: 1, delta: 1 }).powerAtDelta);
  close(E.rNumber({ design: 'two-sample', n: 6, n1: 5, n2: 9, sd: 1, delta: 1 }).powerAtDelta, P.tPower({ design: 'two-sample', d: 1, n1: 5, n2: 9 }).power, 1e-9, 'n1 n2');
  caught(E.rNumber({ design: 'two-sample', n: 6, sd: 1, delta: 1 }).powerAtDelta, P.tPower({ design: 'two-sample', d: 1, n: 6 }).power * 1.02, 1e-3, 'wrong power');
});
test('review round 1: unequal sizes, paired with n1 n2, alpha in the quick answer', () => {
  const u = E.rNumber({ design: 'two-sample', n: 10, n1: 10, n2: 100, sd: 1, delta: 1 });
  assert.equal(u.df, 108); assert.equal(u.finds === 'yes', u.powerAtDelta >= 0.8); assert.equal(u.finds === 'yes', u.changeAt80 <= 1 + 1e-9);
  close(u.powerAtDelta, P.tPower({ design: 'two-sample', d: 1, n1: 10, n2: 100 }).power, 1e-9, 'n1 n2 power');
  assert.ok(u.nFor80 <= 10);                                                      // 10 against 100 already finds a change of 1
  const u2 = E.rNumber({ design: 'two-sample', n: 6, n1: 5, n2: 9, sd: 1, delta: 1.4 });
  assert.equal(u2.finds === 'yes', u2.n >= u2.nFor80);
  assert.equal(E.rNumber({ design: 'paired', n: 10, n1: 10, n2: 30, sd: 1, delta: 1 }).why, 'n1_n2_paired');
  // n1 and n2 alone, with no n (as the header says): the same figure as with n beside them, and n reports n1
  const u3 = E.rNumber({ design: 'two-sample', n1: 5, n2: 9, sd: 1, delta: 1 });
  assert.equal(u3.ok, true); assert.equal(u3.n, 5);
  close(u3.powerAtDelta, P.tPower({ design: 'two-sample', d: 1, n1: 5, n2: 9 }).power, 1e-9, 'n1 n2 without n');
  assert.equal(E.rNumber({ design: 'two-sample', n1: 5, sd: 1 }).why, 'n1_n2');
  assert.equal(E.rNumber({ design: 'two-sample', sd: 1 }).why, 'n');
  assert.equal(E.rNumber({ design: 'two-sample', n: 1, n1: 5, n2: 9, sd: 1, delta: 1 }).n, 5);   // an n beside n1 and n2 is replaced by n1
  const q = E.clusterPlan({ holdersPerSide: 5, m: 4, icc: 0.2, sd: 1, delta: 1, alpha: 0.01 });
  assert.ok(q.nFor80Quick >= 10 && q.nFor80Quick <= q.nFor80 && q.nFor80QuickApprox === true);   // 0.05 would give 7
});
test('row 26: holders as the unit, against SciPy and the 11 November table', () => {
  for (const [k, want] of Object.entries(REF.cluster_n)) {
    const [m, icc, d, p] = k.split('_').map(Number);
    const r = E.clusterPlan({ holdersPerSide: 3, m, icc, sd: 1, delta: d });
    assert.equal(r[p === 0.8 ? 'nFor80' : 'nFor90'], want, 'holders ' + k);
  }
  const t = REF.cluster_n; assert.deepEqual([t['4_0.05_0.2_0.8'], t['4_0.05_0.5_0.8'], t['4_0.05_0.8_0.8'], t['25_0.2_0.2_0.8']], [114, 20, 9, 93]);
  const two = E.clusterPlan({ holdersPerSide: 2, m: 4, icc: 0.15, sd: 1, delta: 1 });
  close(two.powerAtDelta, REF.cluster_pow2, 1e-9, 'power with two holders a side'); assert.equal(two.df, 2);
  assert.deepEqual(two.warnings, ['few_holders', 'two_holders_df2']); assert.equal(two.analysis, 'holder_means_t'); assert.equal(two.unitOfAnalysis, 'holder');
  assert.equal(E.clusterPlan({ holdersPerSide: 1, m: 4, icc: 0.15, sd: 1 }).why, 'one_holder_a_side');
  // ICC 0: holder means of m are two-sample on SD / sqrt(m)
  close(E.clusterPlan({ holdersPerSide: 5, m: 4, icc: 0, sd: 1, delta: 1 }).powerAtDelta, E.planningNumbers({ design: 'two-sample', n: 5, sd: 0.5, delta: 1 }).powerAtDelta, 1e-12, 'icc 0');
  const de = E.clusterPlan({ holdersPerSide: 6, m: 25, icc: 0.2, sd: 1, delta: 0.5 }); close(de.deff, 5.8, 1e-12, 'DE');
  assert.ok(de.nFor80Quick <= de.nFor80 && de.nFor80 - de.nFor80Quick <= 1);                  // the quick answer is a little low
  const sens = E.clusterPlan({ holdersPerSide: 6, m: 4, icc: 0.2, sd: 1, delta: 1, iccRange: [0.05, 0.5] }).sensitivity;
  assert.ok(sens[0].nFor80 <= sens[1].nFor80);
  // deliberate error: counting the 25 pupils of a class as independent (64 per side / 25 = 3 classes) is far from the 16 classes needed
  caught(Math.ceil(REF.n_two['0.5_0.8'] / 25), REF.cluster_n['25_0.2_0.5_0.8'], 0.5, 'ignoring the ICC');
});
test('row 28: SE, CI, quartiles and range -> SD', () => {
  assert.equal(E.sdFromSummary({ form: 'se', mean: 10, se: 1.2, n: 25 }).sd, 6);
  for (const n of [2, 6, 12, 30]) {
    const r = E.sdFromSummary({ form: 'ci', mean: 10, lower: 8, upper: 12, n }), t = REF.tq[n];
    close(r.sd, Math.sqrt(n) * 4 / (2 * t), 1e-9, 'CI n=' + n); close(r.tCritical, t, 1e-9, 't n=' + n);
  }
  caught(E.sdFromSummary({ form: 'ci', mean: 10, lower: 8, upper: 12, n: 6 }).sd, Math.sqrt(6) * 4 / (2 * 1.96), 1e-3, 'normal quantile at n = 6');
  assert.ok(E.sdFromSummary({ form: 'ci', lower: 1, upper: 9, mean: 2, n: 20 }).warnings.includes('interval_not_symmetric'));
  const pm = E.sdFromSummary({ form: 'pm_unmarked', mean: 10, pm: 2, n: 16 }); assert.equal(pm.sd, 8); assert.equal(pm.ifSd, 2); assert.ok(pm.assumes.includes('pm_read_as_se'));
  // Wan Table 1 (as extracted; n <= 50), and SciPy quadrature
  const T1 = { 2: 1.128, 5: 2.326, 10: 3.078, 27: 3.997, 50: 4.498 };
  for (const [n, v] of Object.entries(T1)) {
    const sd = E.sdFromSummary({ form: 'median_range', min: 0, median: v / 2, max: v, n: Number(n) }).sd;
    close(sd, 1, 5e-4, 'Table 1 n=' + n); close(1 / E.sdFromSummary({ form: 'median_range', min: 0, median: 0.5, max: 1, n: Number(n) }).sd, REF.xi[n], 1e-9, 'SciPy xi n=' + n);
  }
  for (const [n, v] of Object.entries(REF.eta)) close(E.sdFromSummary({ form: 'median_iqr', q1: 0, median: v / 2, q3: v, n: Number(n) }).sd, 1, 0.012, 'eta n=' + n); // Blom form vs exact order statistic
  close(E.sdFromSummary({ form: 'median_iqr', q1: 4, median: 7, q3: 9, n: 20 }).mean, 20 / 3, 1e-12, 'C2 mean');
  close(E.sdFromSummary({ form: 'median_range', min: 3, median: 10, max: 17, n: 100 }).warnings.length, 1, 0, 'large n warning');
  const h = E.sdFromSummary({ form: 'median_range', method: 'hozo', min: 2, median: 6, max: 14, n: 10 });
  close(h.mean, 7, 1e-12, 'Hozo mean'); close(h.sd, Math.sqrt(((2 - 12 + 14) ** 2 / 4 + 144) / 12), 1e-12, 'Hozo SD n<=15');
  assert.equal(E.sdFromSummary({ form: 'median_range', method: 'hozo', min: 2, median: 6, max: 14, n: 40 }).sd, 3);
  assert.equal(E.sdFromSummary({ form: 'median_range', method: 'hozo', min: 2, median: 6, max: 14, n: 100 }).mean, 6);
  assert.equal(E.sdFromSummary({ form: 'median_range', min: 9, median: 6, max: 14, n: 10 }).why, 'input');
  // seeded simulation: normal samples of n = 25 (= 4 x 6 + 1), true SD 5: each estimator averages within 3%
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const nrm = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const acc = { s1: 0, c2: 0, c3: 0 }, R = 4000, n = 25;
  const q = (x, p) => { const h = (n - 1) * p, i = Math.floor(h); return x[i] + (h - i) * (x[Math.min(i + 1, n - 1)] - x[i]); };
  for (let r = 0; r < R; r++) {
    const x = Array.from({ length: n }, () => 50 + 5 * nrm()).sort((a, b) => a - b), m = x[12], q1 = q(x, 0.25), q3 = q(x, 0.75);
    acc.s1 += E.sdFromSummary({ form: 'median_range', min: x[0], median: m, max: x[n - 1], n }).sd; acc.c2 += E.sdFromSummary({ form: 'median_iqr', q1, median: m, q3, n }).sd;
    acc.c3 += E.sdFromSummary({ form: 'median_range_iqr', min: x[0], q1, median: m, q3, max: x[n - 1], n }).sd;
  }
  for (const k of Object.keys(acc)) close(acc[k] / R, 5, 0.03, 'simulated mean of ' + k);
});
test('row 29: the default range is standardised, never a standard deviation in units', () => {
  const r = E.defaultRange({ n: 10 });
  assert.equal(r.status, 'standardised_only'); assert.equal(r.sd, null);
  assert.deepEqual(r.table.map((x) => x.n80), [64, 26, 17, 9]);
  assert.deepEqual(r.table.map((x) => x.n80), [0.5, 0.8, 1, 1.5].map((d) => REF.n_two[d.toFixed(1) + '_0.8']));
  close(E.planningNumbers({ design: 'two-sample', n: 10, sd: 1, delta: r.changeAt80InSd }).powerAtDelta, 0.8, 1e-9, 'change found 8 in 10 in SD units');
});
