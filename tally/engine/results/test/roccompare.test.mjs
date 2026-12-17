// Catalogue 13.12, the parts beside the ROC curve: DeLong comparison of two AUCs (paired and independent), partial
// AUC with McClish standardisation, precision-recall curve and average precision.
// References: docs/jobs/partly-finish/b/refs-13.12-r.json (R 4.3.3, pROC 1.18.5) and refs-13.12-pr.json
// (scikit-learn 1.9.1). Tolerances: closed-form values 1e-10 (sums of ranks and trapezia: only rounding differs);
// p-values 1e-9 relative; bootstrap intervals 0.012 absolute (two independent sets of 20000 resamples: the Monte Carlo
// standard error of a 2.5% percentile here is about 0.002 to 0.003, so 0.012 is four of them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';
import { createRocCompare } from '../roccompare.mjs';

const here = f => JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/b/' + f, import.meta.url), 'utf8'));
const RR = here('refs-13.12-r.json').datasets, PR = here('refs-13.12-pr.json').datasets;
const dist = await loadDist();
const C = createRocCompare({ dist });
const near = (got, want, tol, label) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${label}: got ${got}, expected ${want}`);
};
const nearP = (got, want, rel, label) => { assert.ok(Number.isFinite(got), label); assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, expected ${want}`); };
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const OPT = { positive: 1 };
const names = Object.keys(RR);

test('paired DeLong: both AUCs, variances, covariance, difference, z, p and interval', () => {
  for (const nm of names) {
    const d = RR[nm], r = C.aucDifferencePaired(d.data.score1, d.data.score2, d.data.outcome, OPT);
    assert.equal(r.ok, true, nm); assert.equal(r.analysis, 'auc_difference'); assert.equal(r.design, 'paired');
    near(r.auc[0], d.auc1, 1e-10, nm + ' auc1'); near(r.auc[1], d.auc2, 1e-10, nm + ' auc2');
    near(r.variance[0], d.var1, 1e-10, 'var1'); near(r.variance[1], d.var2, 1e-10, 'var2'); near(r.covariance, d.cov12, 1e-10, 'cov');
    near(r.difference, d.paired.difference, 1e-10, 'difference');
    near(r.z, d.paired.z, 1e-9, nm + ' z'); nearP(r.p, d.paired.p, 1e-9, nm + ' p');
    near(r.ci[0], d.paired.ci[0], 1e-9, 'ci low'); near(r.ci[1], d.paired.ci[1], 1e-9, 'ci high');
    assert.equal(r.counts.positive, d.data.outcome.filter(v => v === 1).length);
    noBadNumbers(r);
  }
});

test('independent samples DeLong: z from the two variances, normal p', () => {
  for (const nm of names) {
    const d = RR[nm], u = d.unpaired, pick = (v, idx) => idx.map(i => v[i - 1]);
    const r = C.aucDifferenceIndependent({ score: pick(d.data.score1, u.index_a), outcome: pick(d.data.outcome, u.index_a) },
      { score: pick(d.data.score2, u.index_b), outcome: pick(d.data.outcome, u.index_b) }, OPT);
    assert.equal(r.ok, true, nm); assert.equal(r.design, 'independent');
    near(r.auc[0], u.auc_a, 1e-10, 'auc a'); near(r.auc[1], u.auc_b, 1e-10, 'auc b');
    near(r.variance[0], u.var_a, 1e-10, 'var a'); near(r.variance[1], u.var_b, 1e-10, 'var b');
    assert.equal(r.covariance, 0);
    near(r.z, u.z, 1e-9, nm + ' z'); near(r.z, u.proc_statistic, 1e-9, nm + ' z (pROC statistic)');
    nearP(r.p, u.p_normal, 1e-9, nm + ' p');
    noBadNumbers(r);
  }
});

test('rules that always hold for the comparison', () => {
  const d = RR.smooth90.data;
  const r = C.aucDifferencePaired(d.score1, d.score2, d.outcome, OPT);
  const swapped = C.aucDifferencePaired(d.score2, d.score1, d.outcome, OPT);
  near(swapped.difference, -r.difference, 1e-14, 'swap'); near(swapped.z, -r.z, 1e-12, 'swap z'); near(swapped.p, r.p, 1e-12, 'swap p');
  // any increasing change of a score leaves everything as it was
  const mono = C.aucDifferencePaired(d.score1.map(v => Math.exp(v)), d.score2.map(v => 2 * v + 7), d.outcome, OPT);
  near(mono.z, r.z, 1e-12, 'monotone');
  // 'lower' on negated scores is the same analysis
  const low = C.aucDifferencePaired(d.score1.map(v => -v), d.score2.map(v => -v), d.outcome, { positive: 1, direction: 'lower' });
  near(low.z, r.z, 1e-12, 'direction');
  // the other level as the condition: both areas become 1 - area
  const other = C.aucDifferencePaired(d.score1, d.score2, d.outcome, { positive: 0 });
  near(other.auc[0], 1 - r.auc[0], 1e-12, 'complement'); near(other.z, -r.z, 1e-12, 'complement z');
  // a score against itself: no difference and no test
  const same = C.aucDifferencePaired(d.score1, d.score1, d.outcome, OPT);
  assert.equal(same.ok, false); assert.equal(same.reason, 'difference_has_no_spread');
  // text outcome levels
  const txt = C.aucDifferencePaired(d.score1, d.score2, d.outcome.map(v => (v === 1 ? 'ill' : 'well')), { positive: 'ill' });
  near(txt.z, r.z, 1e-14, 'text levels');
});

test('partial AUC: raw area and McClish standardised, both axes', () => {
  for (const nm of names) {
    const d = RR[nm];
    for (const p of d.partial) {
      const r = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, focus: p.focus, range: p.range });
      assert.equal(r.ok, true, `${nm} ${p.focus} ${p.range}`); assert.equal(r.analysis, 'partial_auc');
      near(r.partial, p.partial, 1e-10, `${nm} ${p.focus} ${p.range} partial`);
      if (p.standardised !== null) near(r.standardised, p.standardised, 1e-10, `${nm} ${p.focus} ${p.range} standardised`);
      else { assert.equal(r.standardised, null); assert.equal(r.standardisedReason, 'curve_below_chance_over_this_range'); }
      const [hi, lo] = p.range;
      near(r.largest, hi - lo, 1e-14, 'largest possible'); near(r.chance, (hi - lo) - (hi * hi - lo * lo) / 2, 1e-14, 'chance area');
      noBadNumbers(r);
    }
  }
});

test('partial AUC: the whole range is the AUC; range order does not matter; a curve on the diagonal standardises to 0.5', () => {
  const d = RR.ties40;
  for (const focus of ['specificity', 'sensitivity']) {
    const r = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, focus, range: [0, 1] });
    near(r.partial, d.auc1, 1e-12, 'whole'); near(r.standardised, d.auc1, 1e-12, 'whole standardised');
  }
  const a = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, range: [0.8, 1] }), b = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, range: [1, 0.8] });
  assert.equal(a.partial, b.partial); assert.deepEqual(a.range, [1, 0.8]); assert.equal(a.focus, 'specificity');
  // two strips add up
  const lo = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, range: [1, 0.9] }), hi = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, range: [0.9, 0.8] });
  near(lo.partial + hi.partial, b.partial, 1e-13, 'additive');
  // every score tied across the classes in the same pattern: the curve is the diagonal
  const diag = C.partialAuc([1, 1, 2, 2, 1, 1, 2, 2], [1, 1, 1, 1, 0, 0, 0, 0], { positive: 1, range: [1, 0.7] });
  near(diag.standardised, 0.5, 1e-12, 'diagonal');
});

test('partial AUC bootstrap: stratified percentile interval against pROC (20000 resamples each)', () => {
  for (const nm of names) {
    const d = RR[nm], b = d.partial_boot;
    const r = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, focus: b.focus, range: b.range, bootstrap: { replicates: 20000, seed: 20261125 } });
    assert.equal(r.interval.replicates, 20000); assert.equal(r.interval.method, 'percentile_stratified_bootstrap'); assert.equal(r.interval.of, 'standardised');
    // a limit whose raw area is below chance has no standardised value (McClish is defined from chance upward)
    if (r.interval.ci[0] === null) { assert.ok(r.interval.ciPartial[0] < r.chance, nm + ' null only below chance'); assert.equal(r.interval.limitBelowChance, true); }
    else near(r.interval.ci[0], b.ci[0], 0.012, nm + ' boot low');
    if (nm === 'ties40') assert.equal(r.interval.ci[0], null);
    near(r.interval.ci[1], b.ci[2], 0.012, nm + ' boot high');
    near(r.interval.ciPartial[0], b.ci_raw[0], 0.012 * 0.36, nm + ' boot raw low'); near(r.interval.ciPartial[1], b.ci_raw[2], 0.012 * 0.36, nm + ' boot raw high'); // the raw area is the standardised one times 0.36 here
    const again = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, focus: b.focus, range: b.range, bootstrap: { replicates: 500, seed: 3 } });
    const again2 = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, focus: b.focus, range: b.range, bootstrap: { replicates: 500, seed: 3 } });
    assert.deepEqual(again.interval, again2.interval);
    noBadNumbers(r);
  }
  const d = RR.ties40.data;
  assert.equal(C.partialAuc(d.score1, d.outcome, { positive: 1, range: [1, 0.8] }).interval, null);
  assert.equal(C.partialAuc(d.score1, d.outcome, { positive: 1, range: [1, 0.8], bootstrap: { replicates: 2000 } }).reason, 'bootstrap_needs_a_seed');
  assert.equal(C.partialAuc(d.score1, d.outcome, { positive: 1, range: [1, 0.8], bootstrap: { replicates: 10, seed: 1 } }).reason, 'bad_bootstrap_replicates');
});

test('precision-recall curve and average precision against scikit-learn', () => {
  for (const nm of names) {
    for (const key of ['score1', 'score2']) {
      const d = RR[nm].data, ref = PR[nm][key];
      const r = C.precisionRecall(d[key], d.outcome, OPT);
      assert.equal(r.ok, true); assert.equal(r.analysis, 'precision_recall');
      near(r.averagePrecision, ref.average_precision, 1e-12, `${nm} ${key} AP`);
      near(r.prevalence, ref.prevalence, 1e-14, 'prevalence');
      assert.equal(r.curve.thresholds.length, ref.thresholds.length);
      ref.thresholds.forEach((t, i) => {
        assert.ok(r.curve.thresholds[i] === t, `threshold ${i}: ${r.curve.thresholds[i]} against ${t}`); // === so that 0 and -0 (a rounded score) count as the same threshold
        near(r.curve.precision[i], ref.precision[i], 1e-12, `${nm} ${key} precision ${i}`);
        near(r.curve.recall[i], ref.recall[i], 1e-12, `${nm} ${key} recall ${i}`);
      });
      near(C.precisionRecall(d[key], d.outcome, { positive: 1, direction: 'lower' }).averagePrecision, ref.ap_lower_score_positive, 1e-12, 'lower');
      noBadNumbers(r);
    }
  }
});

test('precision-recall: perfect separation gives 1; bootstrap interval against a NumPy bootstrap', () => {
  const perfect = C.precisionRecall([5, 6, 7, 1, 2, 3], [1, 1, 1, 0, 0, 0], OPT);
  assert.equal(perfect.averagePrecision, 1);
  const d = RR.smooth90.data, ref = PR.smooth90.score1;
  const r = C.precisionRecall(d.score1, d.outcome, { positive: 1, bootstrap: { replicates: 20000, seed: 11 } });
  near(r.interval.ci[0], ref.boot_ci[0], 0.012, 'AP boot low'); near(r.interval.ci[1], ref.boot_ci[1], 0.012, 'AP boot high');
  assert.equal(C.precisionRecall(d.score1, d.outcome, OPT).interval, null);
});

test('bad input is refused, never thrown, never NaN', () => {
  const s = [1, 2, 3, 4, 5, 6], s2 = [2, 1, 4, 3, 6, 5.5], y = [0, 0, 1, 0, 1, 1];
  const each = fn => [
    [fn(s, [0, 0, 1], OPT), 'unaligned_pairs'],
    [fn(s, y, {}), 'positive_level_not_given'],
    [fn(s, y, { positive: 7 }), 'positive_level_not_present'],
    [fn(s, [0, 1, 2, 0, 1, 2], OPT), 'outcome_needs_two_levels'],
    [fn(s, [1, 1, 1, 1, 1, 1], OPT), 'a_class_is_empty'],
    [fn([1, 2, 'x', 4, 5, 6], y, OPT), 'values_not_numbers'],
    [fn([1, 2, null, 4, 5, 6], y, OPT), 'missing_values'],
    [fn([1, 2, NaN, 4, 5, 6], y, OPT), 'missing_values'],
    [fn(s, [0, 0, 1, null, 1, 1], OPT), 'missing_values'],
    [fn([1, 2, Infinity, 4, 5, 6], y, OPT), 'values_not_numbers'],
    [fn([3, 3, 3, 3, 3, 3], y, OPT), 'a_group_has_no_spread'],
    [fn(s, y, { positive: 1, direction: 'up' }), 'bad_direction'],
    [fn('abc', y, OPT), 'values_not_numbers'],
    [fn(undefined, undefined, OPT), 'values_not_numbers'],
    [fn([], [], OPT), 'a_class_is_empty'],
  ];
  const fns = {
    auc_difference: (a, b, o) => C.aucDifferencePaired(a, s2.slice(0, Array.isArray(a) ? a.length : 0), b, o),
    partial_auc: (a, b, o) => C.partialAuc(a, b, { ...o, range: [1, 0.8] }),
    precision_recall: (a, b, o) => C.precisionRecall(a, b, o),
  };
  for (const [analysis, fn] of Object.entries(fns)) for (const [r, reason] of each(fn)) {
    assert.equal(r.ok, false, `${analysis} ${reason}`); assert.equal(r.analysis, analysis); assert.equal(r.reason, reason, `${analysis}: ${r.reason}`); noBadNumbers(r);
  }
  assert.equal(C.aucDifferencePaired(s, s2, [1, 0, 0, 0, 0, 0], OPT).reason, 'too_few_units_per_class');
  assert.equal(C.aucDifferencePaired(s, [1, 2, 3], y, OPT).reason, 'unaligned_pairs');
  assert.equal(C.aucDifferenceIndependent({ score: s, outcome: y }, null, OPT).reason, 'sample_not_given');
  assert.equal(C.aucDifferenceIndependent({ score: s, outcome: y }, { score: s2, outcome: [1, 0, 0, 0, 0, 0] }, OPT).reason, 'too_few_units_per_class');
  for (const range of [undefined, [1], [1, 1], [1.2, 0.5], [0.5, -0.1], ['a', 0.5], [NaN, 0.5]]) assert.equal(C.partialAuc(s, y, { positive: 1, range }).reason, 'bad_range');
  assert.equal(C.partialAuc(s, y, { positive: 1, range: [1, 0.8], focus: 'both' }).reason, 'bad_focus');
  for (const junk of [undefined, null, 5, 'x']) { assert.equal(C.partialAuc(s, y, junk).ok, false); assert.equal(C.precisionRecall(s, y, junk).ok, false); assert.equal(C.aucDifferencePaired(s, s2, y, junk).ok, false); }
});

test('experimental units: several values per unit are refused; a unit in both independent samples is refused', () => {
  // three sections from each of 4 animals: the animal is the unit, 12 values are not 12 units
  const animal = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4], y = [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0];
  const s1 = [5, 6, 5.5, 7, 6.5, 7.2, 3, 4, 3.5, 5.1, 4.2, 4.9], s2 = [3, 4, 5, 6, 5, 4, 3, 2, 4, 5, 3, 3.5];
  const want = { ok: false, reason: 'several_values_per_unit_values_are_not_independent', values: 12, units: 4 };
  assert.deepEqual(C.aucDifferencePaired(s1, s2, y, { positive: 1, units: animal }), { ...want, analysis: 'auc_difference' });
  assert.deepEqual(C.partialAuc(s1, y, { positive: 1, range: [1, 0.5], units: animal }), { ...want, analysis: 'partial_auc' });
  assert.deepEqual(C.precisionRecall(s1, y, { positive: 1, units: animal }), { ...want, analysis: 'precision_recall' });
  assert.equal(C.aucDifferencePaired(s1, s2, y, { positive: 1, units: [1, 2] }).reason, 'unit_list_must_match_the_values');
  const ids = animal.map((_, i) => 'u' + i);
  const ok = C.aucDifferencePaired(s1, s2, y, { positive: 1, units: ids });
  assert.equal(ok.ok, true); assert.equal(ok.counts.units, 12); assert.ok(!ok.warnings.includes('assumes_each_value_is_a_separate_unit'));
  assert.ok(C.aucDifferencePaired(s1, s2, y, OPT).warnings.includes('assumes_each_value_is_a_separate_unit'));
  const both = C.aucDifferenceIndependent({ score: s1, outcome: y, units: ids }, { score: s2, outcome: y, units: ids }, OPT);
  assert.equal(both.ok, false); assert.equal(both.reason, 'a_unit_is_in_both_samples_use_the_paired_comparison');
  const apart = C.aucDifferenceIndependent({ score: s1, outcome: y, units: ids }, { score: s2, outcome: y, units: ids.map(u => 'b' + u) }, OPT);
  assert.equal(apart.ok, true);
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/b/REVIEW-13.12.md) ----
test('review 1: below chance the standardised partial AUC is not given (McClish is defined from chance upward; pROC gives NA)', () => {
  const s = [1, 2, 3, 4, 5, 6, 7, 8], y = [1, 1, 0, 1, 0, 0, 1, 0];
  for (const range of [[0.37, 0.11], [0.2, 0.1]]) for (const focus of ['specificity', 'sensitivity']) {
    const r = C.partialAuc(s, y, { positive: 1, range, focus });
    assert.equal(r.ok, true); assert.ok(r.partial < r.chance);
    assert.equal(r.standardised, null); assert.equal(r.standardisedReason, 'curve_below_chance_over_this_range');
    assert.ok(r.warnings.includes('curve_below_chance_over_this_range'));
    const b = C.partialAuc(s, y, { positive: 1, range, focus, bootstrap: { seed: 1, replicates: 2000 } });
    assert.equal(b.interval.ci, null); assert.equal(b.interval.of, 'partial');
    assert.ok(b.interval.ciPartial[0] >= 0 && b.interval.ciPartial[1] <= b.largest + 1e-15);
    noBadNumbers(b);
  }
  // at or above chance every standardised value is inside 0.5..1
  for (const nm of names) for (const p of RR[nm].partial) {
    const r = C.partialAuc(RR[nm].data.score1, RR[nm].data.outcome, { positive: 1, focus: p.focus, range: p.range });
    if (r.standardised !== null) assert.ok(r.standardised >= 0.5 && r.standardised <= 1 + 1e-12);
  }
});

test('review 2: a very narrow range is refused; a narrow one keeps its accuracy', () => {
  const s = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const focus of ['specificity', 'sensitivity']) for (const w of [1e-170, 1e-9, 9e-7]) {
    const r = C.partialAuc(s, [0, 0, 1, 0, 1, 1, 0, 1], { positive: 1, range: [0, w], focus });
    assert.equal(r.ok, false); assert.equal(r.reason, 'bad_range'); assert.equal(r.narrowest, 1e-6);
  }
  // a perfect curve over a strip 2e-6 wide: the standardised value is 1, not 0.99 or 1.5
  const perfect = C.partialAuc(s, [0, 0, 0, 0, 1, 1, 1, 1], { positive: 1, range: [1, 1 - 2e-6] });
  near(perfect.standardised, 1, 1e-9, 'perfect narrow');
  const lowEnd = C.partialAuc(s, [0, 0, 0, 0, 1, 1, 1, 1], { positive: 1, range: [2e-6, 0] });
  near(lowEnd.standardised, 1, 1e-9, 'perfect narrow at the low end');
});

test('review 9: a unit that is not a number, text or true/false is refused, not thrown', () => {
  const s = [1, 2, 3, 4, 5, 6], y = [0, 0, 1, 0, 1, 1];
  for (const units of [s.map(() => Object.create(null)), s.map(() => ({})), s.map((_, i) => [i]), s.map((_, i) => (i ? i : Symbol('u')))]) {
    assert.equal(C.precisionRecall(s, y, { positive: 1, units }).reason, 'bad_unit_list');
    assert.equal(C.partialAuc(s, y, { positive: 1, range: [1, 0.5], units }).reason, 'bad_unit_list');
    assert.equal(C.aucDifferencePaired(s, [2, 1, 4, 3, 6, 5.5], y, { positive: 1, units }).reason, 'bad_unit_list');
    assert.equal(C.aucDifferenceIndependent({ score: s, outcome: y, units }, { score: s, outcome: y }, { positive: 1 }).reason, 'bad_unit_list');
  }
});

test('review 10: DeLong at another level and with a lower score pointing to the condition; sensitivity-focus bootstrap', () => {
  for (const nm of names) {
    const d = RR[nm];
    const r90 = C.aucDifferencePaired(d.data.score1, d.data.score2, d.data.outcome, { positive: 1, level: 0.90 });
    near(r90.ci[0], d.paired_90.ci[0], 1e-9, nm + ' 90% low'); near(r90.ci[1], d.paired_90.ci[1], 1e-9, nm + ' 90% high');
    const low = C.aucDifferencePaired(d.data.score1, d.data.score2, d.data.outcome, { positive: 1, direction: 'lower' });
    near(low.auc[0], d.paired_lower.auc1, 1e-10, nm + ' lower auc1'); near(low.auc[1], d.paired_lower.auc2, 1e-10, nm + ' lower auc2');
    near(low.z, d.paired_lower.z, 1e-9, nm + ' lower z'); near(low.ci[0], d.paired_lower.ci[0], 1e-9, nm + ' lower ci');
    const b = d.partial_boot_sens;
    const r = C.partialAuc(d.data.score1, d.data.outcome, { positive: 1, focus: b.focus, range: b.range, level: b.level, bootstrap: { replicates: 20000, seed: 77 } });
    near(r.interval.ciPartial[0], b.ci_raw[0], 0.006, nm + ' sens boot low'); near(r.interval.ciPartial[1], b.ci_raw[2], 0.006, nm + ' sens boot high'); // width 0.4: the 0.012 of the standardised scale halves
    assert.equal(r.interval.level, 0.90);
  }
  const d = RR.smooth90.data;
  const ind = C.aucDifferenceIndependent({ score: d.score1, outcome: d.outcome }, { score: d.score2, outcome: d.outcome }, { positive: 1 });
  assert.equal(ind.negative, 0);
  assert.equal('chanceLevel' in C.precisionRecall(d.score1, d.outcome, { positive: 1 }), false);
});

test('review of 13.13, same rule here: 1 and "1", or a trailing space, name one unit', () => {
  const s = [1, 2, 3, 4, 5, 6], y = [0, 0, 1, 0, 1, 1];
  for (const units of [[1, '1', 3, 4, 5, 6], ['A', 'A ', 'c', 'd', 'e', 'f']]) {
    assert.deepEqual(C.precisionRecall(s, y, { positive: 1, units }), { ok: false, analysis: 'precision_recall', reason: 'several_values_per_unit_values_are_not_independent', values: 6, units: 5 });
  }
  assert.equal(C.precisionRecall(s, y, { positive: 1, units: [' ', 'b', 'c', 'd', 'e', 'f'] }).reason, 'missing_values');
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.equal(C.aucDifferenceIndependent({ score: s, outcome: y, units: ids }, { score: s, outcome: y, units: ids.map(u => u + ' ') }, { positive: 1 }).reason, 'a_unit_is_in_both_samples_use_the_paired_comparison');
});

test('second look: a curve exactly on the diagonal standardises to 0.5 for every range, never "below chance"', () => {
  let cases = 0;
  for (const per of [1, 2, 3, 4, 5, 7]) {
    const s = [], y = [];
    for (const score of [1, 2, 3]) for (let i = 0; i < per; i++) { s.push(score, score); y.push(1, 0); }
    for (const focus of ['specificity', 'sensitivity']) for (let hi = 0.1; hi <= 1.0001; hi += 0.1) for (let lo = 0; lo < hi - 0.05; lo += 0.1) {
      const r = C.partialAuc(s, y, { positive: 1, focus, range: [Math.min(1, hi), lo] });
      assert.equal(r.ok, true); cases++;
      assert.ok(r.standardised !== null && Math.abs(r.standardised - 0.5) <= 1e-9, `${per} ${focus} [${hi}, ${lo}]: ${r.standardised}`);
      assert.ok(!r.warnings.includes('curve_below_chance_over_this_range'));
    }
  }
  assert.ok(cases > 600);
  const b = C.partialAuc([1, 1, 2, 2, 3, 3, 1, 1, 2, 2, 3, 3], [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0], { positive: 1, range: [0.2, 0], bootstrap: { seed: 4, replicates: 500 } });
  assert.equal(b.standardised, 0.5); if (b.interval.ci[1] !== null) assert.ok(b.interval.ci[1] >= 0.5);
});
