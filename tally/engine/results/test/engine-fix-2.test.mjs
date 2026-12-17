// Faults confirmed in R by docs/jobs/engine-review-2026-11-29/verify-out/REPORT.md (rows 10, 11, 18, 19, 26).
// Reference numbers (REPORT.md "Versions"): R 4.3.3 wilcox.test (checks/roc-rank-test.R); car 3.1.2
// (checks/threeway-sameclass.R, data engine-fix-2-threeway-data.json); survival 3.5.8
// (../../survival/test/engine-fix-2-km-cluster.R); survRM2 1.0.5 (checks/m-survival-rmst-horizon.R); irr 0.85
// (checks/m-wkappa-weights.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadAssoc } from '../assoc.mjs';
import { load as loadFactorial } from '../factorial.mjs';
import { load as loadSurvival } from '../survival.mjs';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const near = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, R ${want}`);
const A = await loadAssoc(), X = await loadFactorial(), V = await loadSurvival();

test('row 10: roc rank test is the exact Mann-Whitney P when there are no ties (R wilcox.test), so a separated small sample is not called a difference', () => {
  const run = (pos, neg) => A.roc([{ values: [...pos, ...neg] }, { values: [...pos.map(() => 'p'), ...neg.map(() => 'n')] }], { positive: 'p' });
  for (const [pos, neg, p] of [[[4, 5, 6], [1, 2, 3], 0.1], [[7, 8], [1, 2, 3, 4, 5, 6], 0.071428571], [[8, 9], [1, 2, 3, 4, 5, 6, 7], 0.055555556]]) {
    const r = run(pos, neg);
    assert.equal(r.rankTest.method, 'mann_whitney_exact');
    near(r.rankTest.p, p, 1e-8, pos.length + ' v ' + neg.length + ' p');
    assert.equal(r.classFrom, 'rank_test'); assert.equal(r.resultClass, 'C0_inconclusive');
  }
  // 4 v 4 separated: exact P 2 / 70 = 0.02857 (wilcox.test), a difference
  const r = run([5, 6, 7, 8], [1, 2, 3, 4]);
  near(r.rankTest.p, 2 / 70, 1e-12, '4 v 4 p'); assert.equal(r.resultClass, 'C0_difference');
  // not at the extreme: U = 14 of 16, P(U >= 14) = 4 / 70, two-sided 8 / 70 (wilcox.test(c(3, 6, 7, 8), c(1, 2, 4, 5)) = 0.1143)
  near(run([3, 6, 7, 8], [1, 2, 4, 5]).rankTest.p, 8 / 70, 1e-12, 'inner p');
  // ties: the tie-corrected normal approximation stays
  assert.equal(run([4, 5, 6, 6], [1, 2, 3, 4]).rankTest.method, 'mann_whitney_normal_tie_corrected');
});

test('row 11: threeWay type 2 sensitivity compares every gate (A:B:C, A:B, A:C), not the three-way term alone', () => {
  const r = X.threeWay(json('engine-fix-2-threeway-data.json'), { response: 'y', factor: 'A', by: ['B', 'C'], control: 'ctl' });
  const p = (rows, term) => rows.find(x => x.term === term).p;
  near(p(r.test.rows, 'A:B'), 0.052998, 1e-6, 'type III A:B'); near(p(r.sensitivity.result.rows, 'A:B'), 0.047715, 1e-6, 'type II A:B');
  near(p(r.test.rows, 'A:B:C'), 0.30361, 1e-5, 'A:B:C');
  assert.equal(r.effect.report, 'main_effect');
  assert.equal(r.sensitivity.sameClass, false);
  assert.deepEqual(r.sensitivity.differs, ['A:B']);
});

test('row 18: kaplanmeier with a cluster column gives cluster-robust limits (R survfit cluster =)', () => {
  const d = json('../../survival/test/engine-fix-2-km-cluster-data.json'), e = json('../../survival/test/engine-fix-2-km-cluster-r.json').groups.a;
  const r = V.kaplanmeier(d, { order: ['a', 'b'], at: 0.5 });
  assert.equal(r.curveVariance, 'cluster_robust');
  near(r.groups[0].at.survival, 0.633333, 1e-6, 'S');
  near(r.groups[0].at.ci[0], 0.463253, 1e-6, 'lower'); near(r.groups[0].at.ci[1], 0.762519, 1e-6, 'upper');
  near(r.groups[0].medianCi[0], e.medianLower, 1e-9, 'median lower'); near(r.groups[0].medianCi[1], e.medianUpper, 1e-9, 'median upper');
  const plain = V.kaplanmeier({ time: d.time, event: d.event, group: d.group }, { order: ['a', 'b'], at: 0.5 });
  assert.equal(plain.curveVariance, 'greenwood');
  near(plain.groups[0].at.ci[0], 0.498467, 1e-6, 'Greenwood lower');
});

test('row 19: RMST default horizon and limit as survRM2 (a curve that has reached 0 sets no limit)', () => {
  const d = { time: [1, 2, 3, 4, 2, 4, 6, 8], event: [1, 1, 1, 1, 1, 1, 1, 1], group: ['0', '0', '0', '0', '1', '1', '1', '1'] };
  const s = V.kaplanmeier(d, { order: ['0', '1'] }).sensitivity;
  assert.equal(s.result.horizon, 8); assert.equal(s.result.horizonFrom, 'largest_horizon_allowed_survrm2');
  const q = s.result.differences[0];
  near(q.estimate, 2.5, 1e-12, 'difference'); near(q.ci[0], 0.050, 5e-4, 'lower'); near(q.ci[1], 4.950, 5e-4, 'upper'); near(q.p, 0.0455, 5e-5, 'p');
  const s6 = V.kaplanmeier(d, { order: ['0', '1'], horizon: 6 }).sensitivity;
  near(s6.result.differences[0].estimate, 2, 1e-12, 'difference at 6');
  near(V.kaplanmeier(d, { order: ['0', '1'], horizon: 4 }).sensitivity.result.differences[0].estimate, 1, 1e-12, 'difference at 4');
  assert.equal(V.kaplanmeier(d, { order: ['0', '1'], horizon: 9 }).sensitivity.reason, 'horizon_beyond_follow_up');
  // the shorter arm ends in a censored observation: its last time is the limit (survRM2 case 3)
  const c = { ...d, event: [1, 1, 1, 0, 1, 1, 1, 1] }, sc = V.kaplanmeier(c, { order: ['0', '1'] }).sensitivity;
  assert.equal(sc.result.horizon, 4); assert.equal(sc.result.horizonFrom, 'smallest_last_follow_up');
  assert.equal(V.kaplanmeier(c, { order: ['0', '1'], horizon: 6 }).sensitivity.reason, 'horizon_beyond_follow_up');
});

test('row 26: weighted kappa weights by distance on the whole scale (Cohen 1968), stated in the result; ranks of the categories used give irr', () => {
  const r = A.wkappa([{ values: [1, 1, 2, 2, 5, 5] }, { values: [1, 2, 2, 5, 5, 5] }], {});
  near(r.effect.estimate, 0.647059, 1e-6, 'kappa on the scale 1 to 5');
  assert.equal(r.effect.scores, 'whole_integer_scale'); assert.deepEqual(r.table.levels, [1, 2, 3, 4, 5]);
  // irr::kappa2(weight = "equal") weights by the rank of the categories that occur: the same as scores 1, 2, 3
  const k = A.wkappa([{ values: [1, 1, 2, 2, 3, 3] }, { values: [1, 2, 2, 3, 3, 3] }], {});
  near(k.effect.estimate, 0.625, 1e-9, 'kappa on ranks (irr)'); near(k.test.value, 2.1004, 5e-5, 'z (irr)'); near(k.test.p, 0.03569, 5e-6, 'p (irr)');
  assert.equal(A.wkappa([{ values: [1, 1, 2, 2, 5, 5] }, { values: [1, 2, 2, 5, 5, 5] }], { levels: [1, 2, 5] }).effect.scores, 'levels_given');
});

// Fix round 1, item 1: the layout of the report (where the factor's effect is given) is worked out from type 2 as from
// type 3 and the two layouts compared; A:B and A:C count only when neither type finds A:B:C.
test('row 11 (round 1): when both types find A:B:C the report is the same, whatever A:B does', () => {
  const d = json('engine-fix-2-threeway-data.json'), lv = k => [...new Set(d[k])].sort();
  const sign = (k, i) => (d[k][i] === lv(k)[0] ? -1 : 1);
  const p = (rows, term) => rows.find(x => x.term === term).p;
  let both = 0, abFlips = 0;
  for (const s of [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, -0.5, -1, -1.5, -2, -2.5, -3, -3.5, -4]) {
    const y = d.y.map((v, i) => v + s * sign('A', i) * sign('B', i) * sign('C', i));
    for (const eachLevel of [false, true]) {
      const r = X.threeWay({ ...d, y }, { response: 'y', factor: 'A', by: ['B', 'C'], control: 'ctl', eachLevel });
      const t3 = r.test.rows, t2 = r.sensitivity.result.rows, three3 = p(t3, 'A:B:C') < 0.05, three2 = p(t2, 'A:B:C') < 0.05;
      const abDiff = (p(t3, 'A:B') < 0.05) !== (p(t2, 'A:B') < 0.05) || (p(t3, 'A:C') < 0.05) !== (p(t2, 'A:C') < 0.05);
      if (three3 && three2) {
        both++; if (abDiff) abFlips++;
        assert.equal(r.sensitivity.sameClass, true, `s ${s}, eachLevel ${eachLevel}`); assert.deepEqual(r.sensitivity.differs, []);
      } else if (three3 !== three2) { assert.equal(r.sensitivity.sameClass, false); assert.deepEqual(r.sensitivity.differs, ['A:B:C']); }
      else if (eachLevel) assert.equal(r.sensitivity.sameClass, true, 'each level asked: the two-way terms do not move the report');
    }
  }
  assert.ok(both >= 2 && abFlips >= 1, `cases with A:B:C in both types: ${both}, with a two-way term flipping: ${abFlips}`);
});
