// tally/engine/results/basic.mjs: tests against SciPy 1.18.1 and statsmodels 0.15.0 (test/make_refs_basic.py, output in
// test/refs-basic.json; R is not installed here). All inputs are invented examples, not measured data; the 9:3:3:1 counts are a
// seeded multinomial draw (seed 20261119, n 556) in place of Mendel's counts (pipeline/tally-v1/QUESTIONS.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../basic.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-basic.json', import.meta.url)));
const B = await load(), D = REF.data;
const near = (got, want, rel = 1e-9, what = '') => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearP = (got, want, rel, what = 'p') => assert.ok(Math.abs(got - want) <= rel * want, `${what}: ${got} vs ${want}`);   // P values: relative
const nearAll = (got, want, rel, what) => want.forEach((w, i) => near(got[i], w, rel, `${what}[${i}]`));
const CONTRACT = ['ok', 'analysis', 'scale', 'groups', 'effect', 'test', 'resultClass', 'checks', 'sensitivity', 'counts'];
const hasContract = (r, skip = []) => CONTRACT.filter(k => !skip.includes(k)).forEach(k => assert.ok(k in r, 'missing ' + k));

test('student against SciPy ttest_ind(equal_var=True): difference, t, df, P, interval, Hedges g; Welch as the fixed sensitivity', () => {
  const r = B.student([{ name: 'a', values: D.two.a }, { name: 'b', values: D.two.b }]), S = REF.student;
  hasContract(r); assert.equal(r.analysis, 'student'); assert.equal(r.effect.of.join(), '1,0');
  near(r.effect.estimate, S.diff); nearAll(r.effect.ci, S.ci, 1e-9, 'ci'); near(r.test.value, S.t); assert.equal(r.test.df, S.df);
  nearP(r.test.p, S.p, 1e-8); assert.equal(r.test.shown, S.p.toPrecision(2));
  near(r.standardised.estimate, S.g); nearAll(r.standardised.ci, S.gci, 1e-7, 'g ci');
  assert.equal(r.resultClass, 'C0_difference'); assert.equal(r.checks[0].switchesTest, false);
  assert.equal(r.sensitivity.id, 'welch_t'); near(r.sensitivity.result.test.p, S.welch.p, 1e-8); nearAll(r.sensitivity.result.effect.ci, S.welch.ci, 1e-9, 'welch ci');
  assert.equal(r.sensitivity.sameClass, true);
  assert.equal(B.student([{ name: 'a', values: [1, 2] }, { name: 'b', values: [3] }]).reason, 'fewer_than_2_units');
  assert.equal(B.student([{ name: 'a', values: [1, 2] }]).reason, 'wrong_number_of_groups');
  assert.equal(B.student([{ name: 'a', values: D.two.a }, { name: 'b', values: D.two.b }], { sesoi: 10 }).resultClass, 'C2');
});

test('anova against SciPy f_oneway and tukey_hsd, and statsmodels pairwise_tukeyhsd: F, P, Tukey-Kramer P and intervals', () => {
  const r = B.anova(['A', 'B', 'C'].map(n => ({ name: n, values: D.three[n] }))), A = REF.anova;
  hasContract(r, ['resultClass']); assert.ok(r.effect.pairs.every(q => 'resultClass' in q)); near(r.test.value, A.F); near(r.test.p, A.p, 1e-8); assert.deepEqual(r.test.df, A.df);
  A.pairs.forEach((w, i) => {
    const q = r.effect.pairs[i]; assert.deepEqual(q.of, w.of);
    near(q.estimate, w.diff); nearP(q.p, w.p, 1e-6, 'tukey p'); nearP(q.p, A.statsmodels_p[i], 1e-6, 'statsmodels p'); nearAll(q.ci, w.ci, 1e-7, 'tukey ci');
  });
  near(r.variance.etaSquared, A.eta2); near(r.variance.omegaSquared, A.omega2);
  assert.equal(r.effect.pairs[0].resultClass, 'C0_difference'); assert.equal(r.effect.pairs[1].resultClass, 'C0_inconclusive');
  assert.equal(r.sensitivity.id, 'welch_anova_games_howell'); near(r.sensitivity.result.test.value, A.welchF, 1e-9); near(r.sensitivity.result.test.p, A.welchP, 1e-7);
  assert.equal(B.anova([{ name: 'a', values: [1, 2] }, { name: 'b', values: [3, 4] }]).reason, 'wrong_number_of_groups');
  const left = B.anova([{ name: 'a', values: D.three.A }, { name: 'b', values: [] }, { name: 'c', values: D.three.C }]);
  assert.deepEqual(left.leftOut, [1]); assert.equal(left.effect.pairs[0].reason, 'group_left_out');
});

test('onesample against SciPy ttest_1samp: difference from the value, t, P, interval, standardised difference', () => {
  const r = B.onesample([{ name: 'x', values: D.one }], { value: 100 }), O = REF.onesample;
  hasContract(r); near(r.effect.estimate, O.diff); nearAll(r.effect.ci, O.ci.map(v => v - 100), 1e-9, 'ci'); near(r.test.value, O.t); assert.equal(r.test.df, O.df);
  near(r.test.p, O.p, 1e-8); near(r.standardised.estimate, O.d); nearAll(r.standardised.ci, O.dci, 1e-7, 'd ci');
  assert.equal(r.sensitivity.id, null); assert.equal(B.onesample(D.one, { fixed: 100 }).test.p, r.test.p);
  assert.equal(B.onesample(D.one, {}).reason, 'no_fixed_value');
});

test('logonesample against SciPy on the logs: ratio to the value, interval, P; raw scale as the fixed sensitivity (policy 9.2)', () => {
  const r = B.logonesample([{ name: 'x', values: D.onelog }], { value: 2 }), L = REF.logonesample;
  hasContract(r); assert.equal(r.effect.kind, 'ratio'); near(r.effect.estimate, L.ratio); nearAll(r.effect.ci, L.ci, 1e-9, 'ci'); near(r.test.p, L.p, 1e-8);
  assert.equal(r.sensitivity.id, 'raw_scale'); near(r.sensitivity.result.effect.estimate, L.raw.diff); near(r.sensitivity.result.test.p, L.raw.p, 1e-8);
  assert.equal(B.logonesample([1, 2, -1], { value: 2 }).reason, 'log_needs_positive_values');
  assert.equal(B.logonesample([1, 2, 3], { value: 0 }).reason, 'log_needs_positive_fixed_value');
});

test('wilcoxon1 against SciPy wilcoxon (exact) and an independent Hodges-Lehmann by enumeration; normal P with ties and zeros', () => {
  const r = B.wilcoxon1([{ name: 'x', values: D.w1 }], { value: 5 }), W = REF.wilcoxon1;
  hasContract(r); assert.equal(r.test.value, W.V); near(r.test.p, W.p, 1e-12); assert.equal(r.test.method, 'exact');
  near(r.effect.estimate, W.hl.estimate); nearAll(r.effect.ci, W.hl.ci, 1e-12, 'hl ci'); near(r.effect.achievedLevel, W.hl.achieved);
  near(r.effect.pseudomedian, 5 + W.hl.estimate);
  const t = B.wilcoxon1(D.w1ties, { value: 4 });
  assert.equal(t.test.zeros, 3); assert.equal(t.test.ties, true); nearP(t.test.normal.p, REF.wilcoxon1ties.pApprox, 1e-9); assert.equal(t.test.method, 'exact'); assert.equal(t.test.value, REF.wilcoxon1ties.V); nearP(t.test.p, REF.wilcoxon1ties.pExact, 1e-12, 'exact with ties');
  assert.equal(t.effect.method, 'hodges_lehmann_one_sample_approximate');
  assert.equal(B.wilcoxon1([4, 4], { value: 4 }).reason, 'all_values_equal_the_fixed_value');
});

test('binomial against SciPy binomtest: central exact P (twice the smaller one-sided P), minlike P (R convention), Clopper-Pearson and Wilson', () => {
  REF.binomial.forEach(c => {
    const r = B.binomial({ successes: c.k, trials: c.n }, { p0: c.p0 });
    hasContract(r); nearP(r.test.p, c.pCentral, 1e-10, `central p ${c.k}/${c.n}`); nearP(r.test.pMinlike, c.p, 1e-10, `minlike p ${c.k}/${c.n}`); nearAll(r.proportion.ci, c.cp, 1e-9, 'cp');
    nearAll(r.effect.ci, c.cp.map(v => v - c.p0), 1e-9, 'effect ci'); if (c.wilson) nearAll(r.proportion.wilson.ci, c.wilson, 1e-9, 'wilson');
  });
  assert.equal(B.binomial({ successes: 5, trials: 4 }, { p0: 0.5 }).reason, 'bad_counts');
  // P and class never disagree (the review's counter-example 4/30 against 0.3 included): n 5..60, 11 expected shares, every k.
  for (let n = 5; n <= 60; n++) for (const p0 of [0.05, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.75, 0.9, 0.95]) for (let k = 0; k <= n; k++) {
    const r = B.binomial({ successes: k, trials: n }, { p0 }), ex = r.proportion.ci[0] > p0 || r.proportion.ci[1] < p0;
    assert.equal(r.test.p < 0.05, ex, `${k}/${n} against ${p0}`);
  }
  assert.equal(B.binomial({ successes: 2, trials: 4 }, { p0: 1 }).reason, 'bad_expected_share');
});

test('chisqgof against SciPy chisquare, seeded 9:3:3:1 counts, an independent exact multinomial and the noncentral chi-square for w', () => {
  REF.chisqgof.forEach((c, i) => {
    const r = B.chisqgof({ counts: c.obs }, { expected: c.shares });
    hasContract(r); near(r.effect.estimate, c.w); nearAll(r.effect.ci, c.wci, 1e-7, 'w ci');
    const chi = r.test.method === 'chi_square' ? r.test : r.sensitivity.result;
    near(chi.value !== undefined && chi.statistic === 'chi2' ? chi.value : r.test.chi2, c.chi2); near(chi.p, c.p, 1e-9, 'chi p');
    if (c.exact !== null) { const ex = r.test.method === 'exact_multinomial' ? r.test : r.sensitivity.result; near(ex.p, c.exact, 1e-9, 'exact p'); }
    if (i === 0) { assert.deepEqual(c.obs, [317, 89, 111, 39]); assert.equal(r.test.method, 'chi_square'); assert.equal(r.resultClass, 'C0_inconclusive'); }
    else assert.equal(r.test.method, 'exact_multinomial');
  });
  assert.equal(B.chisqgof({ counts: [1, 2] }, { expected: [1] }).reason, 'bad_expected_shares');
  assert.equal(B.chisqgof({ counts: [0, 0] }, { expected: [1, 1] }).reason, 'no_units');
});
