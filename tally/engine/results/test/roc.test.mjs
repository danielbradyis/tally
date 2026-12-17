// ROC curve and AUC (engine id roc; catalogue row 13.12, the core): hand-worked cases, then references.
// refs-roc.json (made by make_refs_roc.py; versions inside): AUC and ROC points from scikit-learn, DeLong SE from a direct
// kernel implementation of DeLong et al. (1988), rank test and Clopper-Pearson from SciPy, log-method ratios.
// R pROC 1.18.5 (the tool the method is matched to): se_delong of refs-superiority.json (made by make_refs_superiority.R)
// and the pROC values of rocAuc.1 (tally/docs/research/2026-11-followup/reference-values.md line 171, 7 figures).
// Tolerances: AUC 1e-10; SE, interval, z and p 1e-8 (relative to max(1, |value|); p relative to itself).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const REF = JSON.parse(readFileSync(new URL('./refs-roc.json', import.meta.url), 'utf8'));
const PROC = JSON.parse(readFileSync(new URL('./refs-superiority.json', import.meta.url), 'utf8'));
const nearP = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
// input from the scores of the positive and of the negative units
const G = (pos, neg) => [{ name: 'score', values: [...pos, ...neg] }, { name: 'outcome', values: [...pos.map(() => 'ill'), ...neg.map(() => 'well')] }];

test('wired: id, aliases, part and function', () => {
  assert.deepEqual(META.roc, { part: 'assoc', fn: 'roc', options: {}, input: 'groups' });
  assert.equal(ALIASES.roc_curve, 'roc'); assert.equal(ALIASES.roc_auc, 'roc');
  assert.ok(!A.unavailable.includes('roc'));
  assert.equal(A.roc_curve, A.roc);
});

test('hand-worked: 4 positive, 4 negative, no ties', () => {
  // positive 0.9 0.8 0.6 0.55, negative 0.7 0.5 0.4 0.3. Pairs where the positive is higher: 4 + 4 + 3 + 3 = 14 of 16.
  // Placements: V10 = 1, 1, 0.75, 0.75 (variance 0.0625/3); V01 = 0.5, 1, 1, 1 (variance 0.0625).
  // var = (0.0625/3)/4 + 0.0625/4 = 1/48.
  const r = A.roc(G([0.9, 0.8, 0.6, 0.55], [0.7, 0.5, 0.4, 0.3]), { positive: 'ill' });
  assert.equal(r.ok, true); assert.equal(r.analysis, 'roc');
  assert.equal(r.effect.estimate, 0.875); assert.equal(r.effect.u, 14);
  near(r.effect.se, Math.sqrt(1 / 48), 1e-14, 'se');
  const z = 1.959963984540054, se = Math.sqrt(1 / 48);
  near(r.effect.ci[0], 0.875 - z * se, 1e-12, 'lower'); assert.equal(r.effect.ci[1], 1); assert.equal(r.effect.truncated, true);
  near(r.test.value, 0.375 / se, 1e-12, 'z');
  // rank test: U = 14, mean 8, variance 4 x 4 x 9 / 12 = 12
  near(r.rankTest.value, 6 / Math.sqrt(12), 1e-14, 'rank z');
  assert.deepEqual([r.counts.positive, r.counts.negative, r.counts.pairs], [4, 4, 8]);
  assert.equal(r.positive, 'ill'); assert.equal(r.negative, 'well'); assert.equal(r.direction, 'higher');
  // curve: thresholds between neighbours, from (1, 1) to (0, 0)
  assert.deepEqual(r.curve.thresholds, [-Infinity, 0.35, 0.45, 0.525, 0.575, 0.6499999999999999, 0.75, 0.8500000000000001, Infinity]);
  assert.deepEqual(r.curve.sensitivity, [1, 1, 1, 1, 0.75, 0.5, 0.5, 0.25, 0]);
  assert.deepEqual(r.curve.fpr, [1, 0.75, 0.5, 0.25, 0.25, 0.25, 0, 0, 0]);
  // Youden: the largest sensitivity - fpr is 0.75 at threshold 0.525 (1, 0.25); information only
  assert.equal(r.youden.j, 0.75); assert.deepEqual(r.youden.at, [{ threshold: 0.525, sensitivity: 1, specificity: 0.75 }]);
  assert.equal(r.youden.chosenFromData, true); assert.equal(r.youden.use, 'information_only');
  assert.equal(r.cutoff, null); assert.ok(r.notes.includes('no_cutoff_in_plan'));
});

test('hand-worked: ties between the classes count one half', () => {
  // positive 2 3 3, negative 1 2 3: pairs 2 v (1 2 3) = 1 + 0.5 + 0; 3 v (1 2 3) = 1 + 1 + 0.5, twice: U = 6.5 of 9.
  const r = A.roc(G([2, 3, 3], [1, 2, 3]), { positive: 'ill' });
  near(r.effect.estimate, 6.5 / 9, 1e-15, 'auc'); assert.equal(r.effect.u, 6.5);
  // V10 = 0.5, 5/6, 5/6; V01 = 1, 5/6, 1/3
  const m = 6.5 / 9, v = a => a.reduce((s, x) => s + (x - m) ** 2, 0) / 2;
  near(r.effect.se, Math.sqrt(v([0.5, 5 / 6, 5 / 6]) / 3 + v([1, 5 / 6, 1 / 3]) / 3), 1e-14, 'se');
  assert.equal(r.checks[0].outcome, 'ties_present');
  assert.deepEqual(r.curve.thresholds, [-Infinity, 1.5, 2.5, Infinity]);
  assert.deepEqual(r.curve.sensitivity, [1, 1, 2 / 3, 0]); assert.deepEqual(r.curve.fpr, [1, 2 / 3, 1 / 3, 0]);
});

test('hand-worked: cut-off from the plan, 2 x 2 table and ratios', () => {
  // positive 0.9 0.8 0.6 0.55, negative 0.7 0.5 0.4 0.3, positive when score >= 0.6: TP 3, FN 1, FP 1, TN 3
  const r = A.roc(G([0.9, 0.8, 0.6, 0.55], [0.7, 0.5, 0.4, 0.3]), { positive: 'ill', cutoff: 0.6 });
  const c = r.cutoff;
  assert.deepEqual(c.table, { tp: 3, fn: 1, fp: 1, tn: 3 });
  assert.equal(c.sensitivity.estimate, 0.75); assert.equal(c.specificity.estimate, 0.75); assert.equal(c.ppv.estimate, 0.75); assert.equal(c.npv.estimate, 0.75);
  near(c.lrPositive.estimate, 3, 1e-15, 'LR+'); near(c.lrNegative.estimate, 1 / 3, 1e-15, 'LR-');
  // log method: SE of ln LR+ = sqrt(1/3 - 1/4 + 1/1 - 1/4) = sqrt(5/6)
  const z = 1.959963984540054, se = Math.sqrt(5 / 6);
  near(c.lrPositive.ci[0], 3 * Math.exp(-z * se), 1e-12, 'LR+ lower'); near(c.lrPositive.ci[1], 3 * Math.exp(z * se), 1e-12, 'LR+ upper');
  near(c.lrNegative.ci[0], Math.exp(-z * se) / 3, 1e-12, 'LR- lower'); near(c.lrNegative.ci[1], Math.exp(z * se) / 3, 1e-12, 'LR- upper');
  // Clopper-Pearson for 3 of 4: the upper end solves p^4 = 0.975; the lower end solves P(X >= 3) = 4 p^3 - 3 p^4 = 0.025
  near(c.sensitivity.ci[1], Math.pow(0.975, 1 / 4), 1e-12, 'sens upper');
  const lo = c.sensitivity.ci[0]; near(4 * lo ** 3 - 3 * lo ** 4, 0.025, 1e-12, 'sens lower solves the tail equation');
  assert.equal(c.source, 'plan'); assert.ok(r.notes.includes('cutoff_from_plan'));
});

test('the positive level must be given', () => {
  const r = A.roc(G([2, 3, 4], [1, 2, 3]), {});
  assert.equal(r.ok, false); assert.equal(r.reason, 'positive_level_not_given');
});

// ---------- references ----------
for (const [name, c] of Object.entries(REF.cases)) {
  test(`reference ${name}: AUC, DeLong SE, interval, tests, curve`, () => {
    const r = A.roc(G(c.pos, c.neg), { positive: 'ill', direction: c.direction });
    assert.equal(r.ok, true, r.reason);
    near(r.effect.estimate, c.auc, 1e-10, 'auc');
    near(r.effect.u, c.u, 1e-10, 'U');   // SciPy's U of the positive scores (negated first for direction 'lower', as the script does)
    assert.deepEqual([r.counts.positive, r.counts.negative], [c.pos.length, c.neg.length]);
    if (c.se === null) { assert.ok(Number.isNaN(r.effect.se)); assert.equal(r.intervalReason, 'interval_needs_2_units_per_class'); assert.equal(r.test.p, null); }
    else { near(r.effect.se, c.se, 1e-8, 'se'); near(r.effect.ci[0], c.ci[0], 1e-8, 'lower'); near(r.effect.ci[1], c.ci[1], 1e-8, 'upper'); }
    if (c.p !== undefined) { near(r.test.value, c.z, 1e-8, 'z'); nearP(r.test.p, c.p, 1e-8, 'p'); assert.equal(r.classFrom, 'interval'); }
    else { assert.equal(r.test.p, null); assert.equal(r.classFrom, 'rank_test'); }
    // engine-fix-2 (29 Nov 2026): with no ties and both classes under 50 the P is the exact Mann-Whitney one (R wilcox.test);
    // the reference's normal P is then kept as pNormal
    nearP(r.rankTest.method === 'mann_whitney_exact' ? r.rankTest.pNormal : r.rankTest.p, c.rank_p, 1e-8, 'rank p');
    // curve: scikit-learn runs from (0, 0) to (1, 1), the engine from (1, 1) to (0, 0)
    assert.equal(r.curve.fpr.length, c.fpr.length);
    const k = c.fpr.length;
    for (let i = 0; i < k; i++) { near(r.curve.fpr[k - 1 - i], c.fpr[i], 1e-12, `fpr ${i}`); near(r.curve.sensitivity[k - 1 - i], c.tpr[i], 1e-12, `tpr ${i}`); }
    near(r.youden.j, c.youden, 1e-12, 'Youden J');
  });
  test(`reference ${name}: cut-off tables, exact intervals, likelihood ratios`, () => {
    for (const q of c.cutoffs) {
      const r = A.roc(G(c.pos, c.neg), { positive: 'ill', direction: c.direction, cutoff: q.cutoff }), k = r.cutoff, what = `${name} cut-off ${q.cutoff}`;
      assert.deepEqual(k.table, { tp: q.tp, fn: q.fn, fp: q.fp, tn: q.tn }, what);
      for (const [mine, ref] of [[k.sensitivity, q.sensitivity], [k.specificity, q.specificity], [k.ppv, q.ppv], [k.npv, q.npv]]) {
        if (ref === null) { assert.equal(mine.estimate, null, what); assert.equal(mine.ci, null, what); continue; }
        near(mine.estimate, ref.estimate, 1e-12, what); near(mine.ci[0], ref.lo, 1e-8, what + ' lower'); near(mine.ci[1], ref.hi, 1e-8, what + ' upper');
      }
      for (const [mine, ref] of [[k.lrPositive, q.lr_positive], [k.lrNegative, q.lr_negative]]) {
        if (ref === null) { assert.equal(mine.ci, null, what); assert.equal(mine.reason, 'zero_cell', what); continue; }
        nearP(mine.estimate, ref.estimate, 1e-10, what + ' LR'); nearP(mine.ci[0], ref.lo, 1e-8, what + ' LR lower'); nearP(mine.ci[1], ref.hi, 1e-8, what + ' LR upper');
      }
    }
  });
}

test('R pROC 1.18.5: DeLong SE of the stored superiority cases (controls a, cases b, direction "<")', () => {
  let checked = 0;
  for (const [name, c] of Object.entries(PROC)) {
    if (name === 'all_equal') continue;   // every score the same: refused here (pROC: AUC 0.5, SE 0), tested below
    const r = A.roc(G(c.b, c.a), { positive: 'ill' });
    near(r.effect.estimate, c.estimate, 1e-10, name + ' auc');
    if (c.se_delong === null) { assert.equal(r.effect.se, 0, name); assert.ok(r.warnings.includes('delong_se_zero_interval_has_no_width'), name); }   // the R script stores no SE at AUC 0 or 1
    else { near(r.effect.se, c.se_delong, 1e-8, name + ' se'); checked++; }
  }
  assert.ok(checked >= 5);
});

test('R pROC: rocAuc.1 of the reference-values file (AUC 0.8783333, SE 0.05631377, interval 0.7679604 to 0.9887063)', () => {
  const c = REF.cases.rocAuc1_15_20, r = A.roc(G(c.pos, c.neg), { positive: 'ill' });
  near(r.effect.estimate, 0.8783333, 5e-8, 'auc'); near(r.effect.se, 0.05631377, 5e-9, 'se');
  near(r.effect.ci[0], 0.7679604, 5e-8, 'lower'); near(r.effect.ci[1], 0.9887063, 5e-8, 'upper');
});

test('diagnostic.1 of the reference-values file (TP 45, FN 5, FP 12, TN 88): R binom.test intervals', () => {
  const c = REF.cases.diagnostic1_table, k = A.roc(G(c.pos, c.neg), { positive: 'ill', cutoff: 1 }).cutoff;
  assert.deepEqual(k.table, { tp: 45, fn: 5, fp: 12, tn: 88 });
  near(k.sensitivity.ci[0], 0.7818646335657977, 1e-10, 'sens lower'); near(k.sensitivity.ci[1], 0.9667249064109775, 1e-10, 'sens upper');
  near(k.specificity.ci[0], 0.7997643163800312, 1e-10, 'spec lower'); near(k.specificity.ci[1], 0.9364310974388407, 1e-10, 'spec upper');
  near(k.ppv.ci[0], 0.6611299420734731, 1e-10, 'ppv lower'); near(k.ppv.ci[1], 0.8862097756836405, 1e-10, 'ppv upper');
  near(k.npv.ci[0], 0.8789800168859031, 1e-10, 'npv lower'); near(k.npv.ci[1], 0.9823150001939213, 1e-10, 'npv upper');
  near(k.lrPositive.estimate, 7.5, 1e-12, 'LR+'); near(k.lrNegative.estimate, 0.1136364, 5e-8, 'LR-');
  assert.equal(k.predictiveValuesAt, 'sample_prevalence'); near(k.prevalence, 50 / 150, 1e-15, 'prevalence');
});

// ---------- invariants ----------
const INV = ['no_ties_30_40', 'ties_five_point_25_35', 'below_half_ties_12_15', 'unbalanced_rounded_200_1000', 'small_2_3'];
test('invariant: AUC(score) = 1 - AUC(-score), same SE; direction "lower" is the negated score', () => {
  for (const name of INV) {
    const c = REF.cases[name], r = A.roc(G(c.pos, c.neg), { positive: 'ill' });
    const neg = A.roc(G(c.pos.map(v => -v), c.neg.map(v => -v)), { positive: 'ill' }), low = A.roc(G(c.pos, c.neg), { positive: 'ill', direction: 'lower' });
    near(neg.effect.estimate, 1 - r.effect.estimate, 1e-13, name); near(neg.effect.se, r.effect.se, 1e-13, name + ' se');
    assert.equal(low.effect.estimate, neg.effect.estimate, name); assert.equal(low.effect.se, neg.effect.se, name);
    assert.deepEqual(low.curve.sensitivity, neg.curve.sensitivity, name); assert.deepEqual(low.curve.thresholds, neg.curve.thresholds.map(t => -t), name);
  }
});
test('invariant: naming the other level positive gives 1 - AUC and the same SE', () => {
  for (const name of INV) {
    const c = REF.cases[name], r = A.roc(G(c.pos, c.neg), { positive: 'ill' }), o = A.roc(G(c.pos, c.neg), { positive: 'well' });
    near(o.effect.estimate, 1 - r.effect.estimate, 1e-13, name); near(o.effect.se, r.effect.se, 1e-13, name + ' se');
    assert.equal(o.negative, 'ill'); assert.deepEqual([o.counts.positive, o.counts.negative], [c.neg.length, c.pos.length]);
  }
});
test('invariant: an increasing transform of the score changes nothing but the thresholds', () => {
  for (const name of INV) {
    const c = REF.cases[name], r = A.roc(G(c.pos, c.neg), { positive: 'ill' });
    for (const f of [v => Math.exp(v), v => v * v * v, v => 3 * v - 7, v => Math.atan(v)]) {
      const t = A.roc(G(c.pos.map(f), c.neg.map(f)), { positive: 'ill' });
      assert.equal(t.effect.estimate, r.effect.estimate, name); assert.equal(t.effect.se, r.effect.se, name);
      assert.deepEqual(t.curve.sensitivity, r.curve.sensitivity, name); assert.deepEqual(t.curve.fpr, r.curve.fpr, name);
      assert.equal(t.test.p, r.test.p, name); assert.equal(t.rankTest.p, r.rankTest.p, name); assert.equal(t.youden.j, r.youden.j, name);
    }
  }
});
test('invariant: AUC = Mann-Whitney U / (n positive x n negative), the probability of superiority of the engine id mannwhitney', () => {
  for (const name of INV) {
    const c = REF.cases[name], r = A.roc(G(c.pos, c.neg), { positive: 'ill' });
    const mw = A.mannwhitney([{ name: 'well', values: c.neg }, { name: 'ill', values: c.pos }]), mn = c.pos.length * c.neg.length;
    near(r.effect.u / mn, r.effect.estimate, 1e-15, name);
    near(mw.superiority.estimate, r.effect.estimate, 1e-12, name + ' superiority');
    assert.ok([r.effect.u, mn - r.effect.u].some(u => Math.abs(u - mw.test.value) < 1e-9), name + ' U');
  }
});
test('invariant: the order of the units does not matter; the curve is monotone from (1, 1) to (0, 0); its trapezoid area is the AUC', () => {
  for (const name of INV) {
    const c = REF.cases[name], g = G(c.pos, c.neg), r = A.roc(g, { positive: 'ill' });
    const idx = g[0].values.map((_, i) => i).sort((i, j) => ((i * 7919) % 101) - ((j * 7919) % 101) || j - i);
    const sh = A.roc(g.map(q => ({ name: q.name, values: idx.map(i => q.values[i]) })), { positive: 'ill' });
    assert.equal(sh.effect.estimate, r.effect.estimate); near(sh.effect.se, r.effect.se, 1e-13, name); assert.deepEqual(sh.curve, r.curve);
    const { sensitivity: s, fpr: f, thresholds: t } = r.curve, k = s.length;
    assert.deepEqual([s[0], f[0], s[k - 1], f[k - 1], t[0], t[k - 1]], [1, 1, 0, 0, -Infinity, Infinity]);
    let area = 0;
    for (let i = 1; i < k; i++) { assert.ok(s[i] <= s[i - 1] && f[i] <= f[i - 1] && t[i] > t[i - 1], name); area += (f[i - 1] - f[i]) * (s[i] + s[i - 1]) / 2; }
    near(area, r.effect.estimate, 1e-12, name + ' area');
    // each point is the 2 x 2 table at its threshold
    for (const i of [1, k >> 1, k - 2]) { const q = A.roc(g, { positive: 'ill', cutoff: t[i] }).cutoff;
      assert.equal(q.sensitivity.estimate, s[i], name); near(q.specificity.estimate, 1 - f[i], 1e-15, name); }
  }
});

// ---------- edge cases ----------
test('perfect separation: AUC 1, SE 0, no Wald test, a warning; the class comes from the rank test', () => {
  const c = REF.cases.perfect_separation_5_6, r = A.roc(G(c.pos, c.neg), { positive: 'ill', cutoff: 6.5 });
  assert.equal(r.effect.estimate, 1); assert.equal(r.effect.se, 0); assert.deepEqual(r.effect.ci, [1, 1]);
  assert.equal(r.test.p, null); assert.equal(r.test.value, null); assert.equal(r.test.reason, 'se_zero');
  assert.deepEqual(r.warnings, ['delong_se_zero_interval_has_no_width']);
  assert.equal(r.classFrom, 'rank_test'); assert.equal(r.resultClass, 'C0_difference'); assert.ok(r.rankTest.p < 0.05);
  // no false positive and no false negative: both ratios have an empty cell, no interval
  assert.deepEqual(r.cutoff.table, { tp: 5, fn: 0, fp: 0, tn: 6 });
  assert.equal(r.cutoff.lrPositive.estimate, null); assert.equal(r.cutoff.lrPositive.infinite, true); assert.equal(r.cutoff.lrPositive.ci, null);
  assert.equal(r.cutoff.lrNegative.estimate, 0); assert.equal(r.cutoff.lrNegative.ci, null);
  assert.deepEqual(r.cutoff.sensitivity.ci.map(v => +v.toFixed(6)), [0.478176, 1]);   // 1 - upper root of p^5 = 0.025: 0.025^(1/5) = 0.478176
  // the reverse: AUC 0
  const z = A.roc(G(c.neg, c.pos), { positive: 'ill' });
  assert.equal(z.effect.estimate, 0); assert.deepEqual(z.effect.ci, [0, 0]); assert.equal(z.test.p, null);
});
test('a cut-off outside the scores: nobody or everybody tests positive, predictive value without units is null', () => {
  const c = REF.cases.small_2_3, hi = A.roc(G(c.pos, c.neg), { positive: 'ill', cutoff: 99 }).cutoff, lo = A.roc(G(c.pos, c.neg), { positive: 'ill', cutoff: -99 }).cutoff;
  assert.deepEqual(hi.table, { tp: 0, fn: 2, fp: 0, tn: 3 }); assert.equal(hi.ppv.estimate, null); assert.equal(hi.ppv.reason, 'no_units'); assert.equal(hi.lrPositive.estimate, null); assert.equal(hi.lrPositive.infinite, undefined);
  assert.deepEqual(lo.table, { tp: 2, fn: 0, fp: 3, tn: 0 }); assert.equal(lo.npv.estimate, null); assert.equal(lo.lrNegative.estimate, null); near(lo.lrPositive.estimate, 1, 1e-15, 'LR+');
});
test('one unit in a class: AUC and rank test, no SE and no interval, said so', () => {
  const c = REF.cases.one_positive_1_6, r = A.roc(G(c.pos, c.neg), { positive: 'ill' });
  near(r.effect.estimate, c.auc, 1e-10, 'auc'); assert.ok(Number.isNaN(r.effect.se)); assert.ok(r.effect.ci.every(Number.isNaN));
  assert.equal(r.intervalReason, 'interval_needs_2_units_per_class'); assert.equal(r.test.reason, 'no_se'); assert.equal(r.resultClass, 'C0_inconclusive');
});
test('one class empty, positive level not present, more than two levels, no units', () => {
  const s = { name: 'score', values: [1, 2, 3, 4] };
  const one = A.roc([s, { name: 'o', values: ['ill', 'ill', 'ill', 'ill'] }], { positive: 'ill' });
  assert.equal(one.ok, false); assert.equal(one.reason, 'a_class_is_empty'); assert.equal(one.empty, 'negative'); assert.equal(one.resultClass, 'C7'); assert.equal(one.counts.positive, 4);
  const absent = A.roc([s, { name: 'o', values: ['ill', 'well', 'ill', 'well'] }], { positive: 'sick' });
  assert.equal(absent.reason, 'positive_level_not_present');
  const absent1 = A.roc([s, { name: 'o', values: ['well', 'well', 'well', 'well'] }], { positive: 'ill' });
  assert.equal(absent1.reason, 'positive_level_not_present');
  const typed = A.roc([s, { name: 'o', values: [1, 0, 1, 0] }], { positive: '1' });   // the text '1' is not the number 1: no guess
  assert.equal(typed.reason, 'positive_level_not_present');
  const three = A.roc([s, { name: 'o', values: ['ill', 'well', 'unsure', 'well'] }], { positive: 'ill' });
  assert.equal(three.reason, 'outcome_needs_two_levels'); assert.equal(three.levels, 3);
  const none = A.roc([{ name: 'score', values: [] }, { name: 'o', values: [] }], { positive: 'ill' });
  assert.equal(none.reason, 'a_class_is_empty'); assert.equal(none.empty, 'both');
  // a class that is empty only after the missing values leave
  const gone = A.roc([{ name: 'score', values: [1, 2, null, null] }, { name: 'o', values: ['ill', 'ill', 'well', 'well'] }], { positive: 'ill' });
  assert.equal(gone.reason, 'a_class_is_empty'); assert.equal(gone.counts.lostPairs, 2);
});
test('missing values leave and are counted; the result is that of the complete units', () => {
  const full = A.roc(G([0.9, 0.8, 0.6, 0.55], [0.7, 0.5, 0.4, 0.3]), { positive: 'ill', cutoff: 0.6 });
  const r = A.roc([{ name: 'score', values: [0.9, null, 0.8, 0.6, 0.55, NaN, 0.7, 0.5, '', 0.4, 0.3, undefined, 5] },
    { name: 'outcome', values: ['ill', 'ill', 'ill', 'ill', 'ill', 'well', 'well', 'well', 'well', 'well', 'well', null, ''] }], { positive: 'ill', cutoff: 0.6 });
  assert.deepEqual(r.effect, full.effect); assert.deepEqual(r.curve, full.curve); assert.deepEqual(r.cutoff, full.cutoff);
  assert.deepEqual([r.counts.pairs, r.counts.lostPairs, r.counts.lostScore, r.counts.lostOutcome, r.counts.positive, r.counts.negative], [8, 5, 4, 2, 4, 4]);
  assert.equal(full.counts.lostPairs, 0);
});
test('constant score: refused (no spread)', () => {
  const r = A.roc(G([2, 2, 2], [2, 2, 2, 2]), { positive: 'ill' });
  assert.equal(r.ok, false); assert.equal(r.reason, 'a_group_has_no_spread'); assert.deepEqual([r.counts.positive, r.counts.negative], [3, 4]);
});
test('constant score within each class, different between: perfect separation', () => {
  const r = A.roc(G([3, 3, 3], [1, 1, 1, 1]), { positive: 'ill' });
  assert.equal(r.effect.estimate, 1); assert.equal(r.effect.se, 0); assert.deepEqual(r.curve.thresholds, [-Infinity, 2, Infinity]);
});
test('bad input and options are refused', () => {
  const g = G([2, 3, 4], [1, 2, 3]);
  assert.equal(A.roc(g, { positive: null }).reason, 'positive_level_not_given');
  assert.equal(A.roc(g, { positive: '' }).reason, 'positive_level_not_given');
  assert.equal(A.roc(g, { positive: { a: 1 } }).reason, 'bad_positive_level');
  assert.equal(A.roc(g, { positive: 'ill', direction: 'auto' }).reason, 'bad_direction');
  assert.equal(A.roc(g, { positive: 'ill', cutoff: '2' }).reason, 'bad_cutoff');
  assert.equal(A.roc(g, { positive: 'ill', cutoff: Infinity }).reason, 'bad_cutoff');
  assert.equal(A.roc([g[0]], { positive: 'ill' }).reason, 'wrong_number_of_groups');
  assert.equal(A.roc([g[0], { name: 'o', values: ['ill'] }], { positive: 'ill' }).reason, 'unaligned_pairs');
  assert.equal(A.roc([{ name: 's', values: [1, 'high', 3, 4, 5, 6] }, g[1]], { positive: 'ill' }).reason, 'values_not_numbers');
  assert.equal(A.roc([{ name: 's', values: [1, Infinity, 3, 4, 5, 6] }, g[1]], { positive: 'ill' }).reason, 'values_not_numbers');
  assert.equal(A.roc([g[0], { name: 'o', values: ['ill', 'ill', 'ill', {}, 'well', 'well'] }], { positive: 'ill' }).reason, 'values_not_categories');
  assert.equal(A.roc(g, { positive: 'ill', missing: { counts: [1, 2], reason: 'unrelated' } }).reason, 'bad_missing_counts');
  assert.equal(A.roc(null, { positive: 'ill' }).reason, 'wrong_number_of_groups');
});
test('outcome levels may be numbers or true and false', () => {
  const s = { name: 'score', values: [0.9, 0.8, 0.6, 0.55, 0.7, 0.5, 0.4, 0.3] }, want = A.roc(G([0.9, 0.8, 0.6, 0.55], [0.7, 0.5, 0.4, 0.3]), { positive: 'ill' }).effect;
  const num = A.roc([s, { name: 'o', values: [1, 1, 1, 1, 0, 0, 0, 0] }], { positive: 1 });
  assert.deepEqual(num.effect, want); assert.equal(num.negative, 0);
  const zero = A.roc([s, { name: 'o', values: [0, 0, 0, 0, 1, 1, 1, 1] }], { positive: 0 });   // 0 is a level, not a missing option
  assert.deepEqual(zero.effect, want);
  const bool = A.roc([s, { name: 'o', values: [true, true, true, true, false, false, false, false] }], { positive: true });
  assert.deepEqual(bool.effect, want);
  const f = A.roc([s, { name: 'o', values: [false, false, false, false, true, true, true, true] }], { positive: false });
  assert.deepEqual(f.effect, want);
});
test('direction "lower" with a cut-off: positive when the score is at most the cut-off', () => {
  // positive 1 2 3 5, negative 4 6 7 8, cut-off 4: TP 3 (1 2 3), FN 1 (5), FP 1 (4), TN 3
  const r = A.roc(G([1, 2, 3, 5], [4, 6, 7, 8]), { positive: 'ill', direction: 'lower', cutoff: 4 });
  assert.deepEqual(r.cutoff.table, { tp: 3, fn: 1, fp: 1, tn: 3 }); assert.equal(r.cutoff.rule, 'positive_when_score_at_most_cutoff');
  assert.equal(r.effect.estimate, 15 / 16); assert.equal(r.curve.rule, 'positive_when_score_at_most_threshold');
  assert.deepEqual(r.curve.thresholds, [Infinity, 7.5, 6.5, 5.5, 4.5, 3.5, 2.5, 1.5, -Infinity]);
  assert.deepEqual(r.youden.at, [{ threshold: 3.5, sensitivity: 0.75, specificity: 1 }, { threshold: 5.5, sensitivity: 1, specificity: 0.75 }].reverse());
  assert.equal(A.roc(G([1, 2, 3, 5], [4, 6, 7, 8]), { positive: 'ill' }).effect.estimate, 1 / 16);   // the direction is never chosen from the data
});
test('neighbouring scores one floating-point step apart still get a threshold that separates them', () => {
  const a = 1, b = 1 + Number.EPSILON, r = A.roc(G([b, 3], [a, 0]), { positive: 'ill' });
  assert.equal(r.effect.estimate, 1);
  assert.deepEqual(r.curve.thresholds, [-Infinity, 0.5, b, 2, Infinity]);
  assert.deepEqual(r.curve.sensitivity, [1, 1, 1, 0.5, 0]); assert.deepEqual(r.curve.fpr, [1, 0.5, 0, 0, 0]);
});
test('sesoi: the class is read from the interval around 0.5', () => {
  const c = REF.cases.no_ties_30_40;   // AUC 0.757, interval about 0.641 to 0.872
  assert.equal(A.roc(G(c.pos, c.neg), { positive: 'ill' }).resultClass, 'C0_difference');
  assert.equal(A.roc(G(c.pos, c.neg), { positive: 'ill', sesoi: 0.1 }).resultClass, 'C1');
  assert.equal(A.roc(G(c.pos, c.neg), { positive: 'ill', sesoi: 0.2 }).resultClass, 'C2');
  const b = REF.cases.below_half_20_25;   // AUC 0.396, interval holds 0.5
  assert.equal(A.roc(G(b.pos, b.neg), { positive: 'ill' }).resultClass, 'C0_inconclusive');
});
test('150 000 units: runs, and matches the direct count on a tied score', () => {
  const pos = [], neg = [];
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 60000; i++) pos.push(Math.floor(rnd() * 50) + 5);
  for (let i = 0; i < 90000; i++) neg.push(Math.floor(rnd() * 50));
  const r = A.roc(G(pos, neg), { positive: 'ill', cutoff: 27 });
  const cp = new Array(60).fill(0), cn = new Array(60).fill(0); pos.forEach(v => cp[v]++); neg.forEach(v => cn[v]++);
  let u = 0, below = 0; for (let v = 0; v < 60; v++) { u += cp[v] * (below + cn[v] / 2); below += cn[v]; }
  assert.equal(r.effect.u, u); near(r.effect.estimate, u / (60000 * 90000), 1e-14, 'auc');
  assert.equal(r.curve.thresholds.length, 56); assert.ok(r.effect.se > 0 && r.effect.se < 0.01);
  assert.equal(r.cutoff.table.tp + r.cutoff.table.fn, 60000);
});
test('review finding: the threshold between two very large scores does not overflow', () => {
  // 1e308 + 1.5e308 is beyond the largest number: the midpoint must still be 1.25e308
  const r = A.roc(G([1.5e308, 3], [1e308, 0]), { positive: 'ill' });
  assert.deepEqual(r.curve.thresholds, [-Infinity, 1.5, 5e307, 1.25e308, Infinity]);
  assert.deepEqual(r.curve.sensitivity, [1, 1, 0.5, 0.5, 0]); assert.deepEqual(r.curve.fpr, [1, 0.5, 0.5, 0, 0]);
  const low = A.roc(G([-1.5e308, -3], [-1e308, 0]), { positive: 'ill', direction: 'lower' });
  assert.deepEqual(low.curve.thresholds, [Infinity, -1.5, -5e307, -1.25e308, -Infinity]);
  // opposite signs, both very large: the difference overflows, the sum does not
  const wide = A.roc(G([1.5e308], [-1.5e308]), { positive: 'ill' });
  assert.deepEqual(wide.curve.thresholds, [-Infinity, 0, Infinity]);
  assert.ok(r.youden.at.every(p => Number.isFinite(p.threshold)));
});
