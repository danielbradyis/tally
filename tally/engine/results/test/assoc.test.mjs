// Tests for assoc.mjs. References: SciPy 1.18.1 (pearsonr with its Fisher-z interval, spearmanr, norm, t),
// statsmodels 0.15.0 (inter_rater.cohens_kappa, wt None / 'linear' / 'quadratic'), full enumeration of 8! orderings
// for an exact Spearman P (Python itertools), and 17 synthetic paired readings for Bland-Altman (make_refs_blandaltman.py, seed
// 20261119, SciPy 1.18.1), in place of the Bland and Altman (1986, Lancet i:307-310) peak flow readings (unlicensed data;
// DATA-AUDIT.md row 2). The method follows that paper (cited only; its readings and its mean 2.1, SD 38.8 are not inputs).
// The script that made the numbers is quoted in tally/docs/log.md (19 November 2026, results assoc).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../assoc.mjs';

const A = await load();
const close = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want}`);
const G = (a, b) => [{ name: 'first', values: a }, { name: 'second', values: b }];

const X = [2.1, 3.4, 1.9, 5.6, 4.4, 3.3, 6.1, 2.8, 4.9, 5.2, 3.9, 4.1];
const Y = [1.8, 3.9, 2.5, 5.1, 4.9, 2.9, 6.6, 3.3, 4.2, 5.8, 3.5, 4.6];

test('pearson matches SciPy pearsonr (r, exact t P, Fisher-z interval)', () => {
  const r = A.pearson(G(X, Y));
  assert.equal(r.ok, true);
  close(r.effect.estimate, 0.928777032275613, 1e-13, 'r');
  close(r.test.p, 1.2796390378109601e-05, 1e-15, 'p');
  close(r.effect.ci[0], 0.7599478817600892, 1e-12, 'lo');
  close(r.effect.ci[1], 0.9802038721480818, 1e-12, 'hi');
  assert.equal(r.test.shown, '0.000013');
  assert.equal(r.test.df, 10);
  assert.equal(r.resultClass, 'C0_difference');
  assert.equal(A.pearson(G(X, Y), { sesoi: 0.5 }).resultClass, 'C1');
  assert.equal(r.checks[0].id, 'residual_shape');
  assert.equal(r.sensitivity.id, 'spearman');
  assert.equal(r.sensitivity.sameClass, true);
});

test('pearson agrees with stats.js pearson', () => {
  const s = globalThis.Stats.pearson(X, Y), r = A.pearson(G(X, Y));
  close(r.effect.estimate, s.r, 1e-14, 'r'); close(r.test.p, s.p, 1e-10, 'p');
  close(r.effect.ci[0], s.ci[0], 1e-6, 'lo'); close(r.effect.ci[1], s.ci[1], 1e-6, 'hi');
});

test('spearman: rho from SciPy, Bonett-Wright interval, P from stats.js exact table', () => {
  const r = A.spearman(G(X, Y));
  close(r.effect.estimate, 0.9510489510489512, 1e-13, 'rho');
  close(r.effect.ci[0], 0.783873177356576, 1e-12, 'lo');
  close(r.effect.ci[1], 0.9896623372646706, 1e-12, 'hi');
  assert.equal(r.test.method, 'exact');
  close(r.test.p, globalThis.Stats.spearman(X, Y).p, 0, 'p');
  assert.equal(r.resultClass, 'C0_difference');
});

test('spearman below 10 pairs: exact P from full enumeration, no interval, class from P', () => {
  const a = [1.2, 2.3, 0.8, 3.9, 2.9, 3.1, 4.4, 1.7], b = [0.9, 2.8, 1.1, 3.3, 2.1, 3.8, 4.0, 2.5];
  const r = A.spearman(G(a, b), { sesoi: 0.3 });
  close(r.effect.estimate, 0.880952380952381, 1e-13, 'rho');
  close(r.test.p, 0.007242063492063492, 1e-12, 'exact p (8! orderings)');
  assert.ok(Number.isNaN(r.effect.ci[0]));
  assert.equal(r.intervalReason, 'interval_needs_10_pairs');
  assert.equal(r.resultClass, 'C0_difference');
});

test('spearman with ties marks them and uses the tied method', () => {
  const r = A.spearman(G([1, 2, 2, 3, 4, 4, 5], [2, 1, 3, 3, 5, 4, 5]));
  assert.equal(r.checks[0].outcome, 'ties_present');
  assert.equal(r.test.method, 'exact_permutation_with_ties');
});

// Bland-Altman, synthetic readings (make_refs_blandaltman.py): differences second minus first.
const FIRST = [236, 317, 445, 264, 337, 435, 687, 516, 372, 636, 208, 339, 615, 245, 510, 541, 215];
const SECOND = [226, 330, 476, 293, 351, 390, 676, 543, 325, 636, 192, 330, 663, 261, 533, 562, 145];
test('blandaltman matches SciPy (mean, SD, t interval for the bias, normal-quantile limits, one-sample t)', () => {
  const r = A.blandAltman(G(FIRST, SECOND));
  assert.equal(r.ok, true);
  close(r.effect.estimate, 0.8235294117647058, 1e-12, 'bias');
  close(r.limits.sd, 31.72781763318596, 1e-10, 'sd');
  close(r.effect.ci[0], -15.48940914489442, 1e-9, 'bias lo'); close(r.effect.ci[1], 17.136467968423833, 1e-9, 'bias hi');
  close(r.limits.lower.estimate, -61.36185045733464, 1e-9, 'lower'); close(r.limits.upper.estimate, 63.008909280864046, 1e-9, 'upper');
  close(r.limits.se, 13.418620879907134, 1e-9, 'se of a limit');
  close(r.test.p, 0.9161038441544201, 1e-10, 'one-sample t p');
  assert.equal(r.resultClass, 'C0_inconclusive');
  assert.equal(A.blandAltman(G(FIRST, SECOND), { sesoi: 50 }).limitsWithinSesoi, false);
  assert.equal(A.blandAltman(G(FIRST, SECOND), { sesoi: 200 }).limitsWithinSesoi, true);
  assert.equal(r.sensitivity.id, 'log_scale');
  assert.deepEqual(r.checks.map(c => c.id), ['difference_shape', 'proportional_bias']);
});

test('blandaltman agrees with stats.js blandAltman', () => {
  const s = globalThis.Stats.blandAltman(FIRST, SECOND), r = A.blandAltman(G(FIRST, SECOND));
  close(r.effect.estimate, s.bias, 1e-12, 'bias'); close(r.limits.sd, s.sd, 1e-10, 'sd');
});

// Two raters, 30 units, four ordered categories. Table [[4,1,0,0],[1,7,1,0],[0,1,8,2],[0,0,2,3]].
const R1 = [0, 1, 2, 2, 1, 0, 3, 2, 1, 1, 2, 3, 0, 2, 1, 3, 2, 2, 1, 0, 3, 1, 2, 2, 0, 1, 3, 2, 1, 2];
const R2 = [0, 1, 2, 1, 1, 1, 3, 2, 2, 1, 2, 2, 0, 2, 1, 3, 3, 2, 1, 0, 2, 1, 2, 3, 0, 0, 3, 2, 1, 2];
const SM = { // statsmodels cohens_kappa: kappa, std_kappa, std_kappa0, pvalue_two_sided, kappa_low, kappa_upp
  none: [0.6296296296296297, 0.11242614769116095, 0.10973947616592845, 9.608745753969095e-09, 0.4092784292343732, 0.8499808300248861],
  linear: [0.7468354430379747, 0.07940057495003562, 0.12497574049338356, 2.2890293212471797e-09, 0.5912131757841316, 0.9024577102918178],
  quadratic: [0.8543689320388349, 0.04927611132344523, 0.1825741858350553, 2.8747528487154155e-06, 0.7577895285466959, 0.9509483355309739],
};
const checkKappa = (r, ref, what) => {
  close(r.effect.estimate, ref[0], 1e-13, `${what} kappa`); close(r.effect.se, ref[1], 1e-13, `${what} se`);
  close(r.test.se0, ref[2], 1e-13, `${what} se0`); close(r.test.p, ref[3], 1e-15, `${what} p`);
  close(r.effect.ci[0], ref[4], 1e-6, `${what} lo`); close(r.effect.ci[1], ref[5], 1e-6, `${what} hi`); // statsmodels uses z = 1.959964
};
test('kappa matches statsmodels cohens_kappa (Fleiss-Cohen-Everitt SEs) and stats.js', () => {
  const r = A.kappa(G(R1, R2));
  checkKappa(r, SM.none, 'unweighted');
  assert.deepEqual(r.table.counts, [[4, 1, 0, 0], [1, 7, 1, 0], [0, 1, 8, 2], [0, 0, 2, 3]]);
  const s = globalThis.Stats.cohenKappa(r.table.counts);
  close(r.effect.estimate, s.kappa, 1e-14, 'stats.js kappa'); close(r.effect.se, s.se, 1e-14, 'stats.js se');
  assert.equal(r.resultClass, 'C0_difference');
  assert.equal(A.kappa(G(R1.map(String), R2.map(String))).effect.estimate, r.effect.estimate);
});
test('wkappa linear and quadratic match statsmodels; linear matches stats.js; the other weights are the sensitivity', () => {
  const l = A.wkappa(G(R1, R2)), q = A.wkappa(G(R1, R2), { weights: 'quadratic' });
  checkKappa(l, SM.linear, 'linear'); checkKappa(q, SM.quadratic, 'quadratic');
  const s = globalThis.Stats.cohenKappa(l.table.counts, { weights: 'linear', scores: [0, 1, 2, 3] });
  close(l.effect.estimate, s.kappa, 1e-14, 'stats.js linear'); close(l.effect.se, s.se, 1e-14, 'stats.js linear se');
  assert.equal(l.sensitivity.id, 'quadratic_weights'); close(l.sensitivity.result.effect.estimate, SM.quadratic[0], 1e-13, 'sens');
  assert.equal(q.sensitivity.id, 'linear_weights');
});
test('kappa edge cases follow stats.js', () => {
  assert.equal(A.kappa(G(['a', 'a', 'a'], ['a', 'a', 'a'])).reason, 'expected_agreement_is_1');
  const one = A.kappa(G(['a', 'a', 'a', 'a'], ['a', 'b', 'a', 'b']));
  assert.equal(one.reason, 'one_rater_used_one_category'); assert.equal(one.effect.estimate, 0); assert.equal(one.resultClass, 'not_computable');
  assert.equal(A.wkappa(G(R1, R2), { weights: 'cubic' }).reason, 'bad_weights');
  assert.equal(A.wkappa(G(['x'], ['y'])).reason, 'values_not_numbers');
  assert.equal(A.wkappa(G([2, 2, 2], [2, 2, 2])).reason, 'expected_agreement_is_1');
});

test('lost pairs leave and are counted; refusals', () => {
  const r = A.pearson(G([...X, null, 3], [...Y, 2, undefined]));
  assert.equal(r.counts.pairs, 12); assert.equal(r.counts.lostPairs, 2);
  close(r.effect.estimate, 0.928777032275613, 1e-13, 'r unchanged');
  assert.equal(A.pearson([{ name: 'a', values: X }]).reason, 'wrong_number_of_groups');
  assert.equal(A.pearson(G([1, 2], [1, 2, 3])).reason, 'unaligned_pairs');
  assert.equal(A.pearson(G([1, 2], [3, 4])).reason, 'fewer_than_3_pairs');
  assert.equal(A.pearson(G([1, 1, 1, 1], [1, 2, 3, 4])).reason, 'a_group_has_no_spread');
  assert.equal(A.blandAltman(G([1, 2, 3], [2, 3, 4])).reason, 'no_spread');
  assert.equal(A.spearman(G(X, Y), { missing: { counts: [1, 2], reason: 'unrelated' } }).reason, 'bad_missing_counts');
});

test('spearman n = 10: exact P against full enumeration of 10! orderings (independent of stats.js)', () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], y = [2, 1, 4, 3, 6, 5, 8, 7, 10, 9];
  const r = A.spearman(G(x, y));
  close(r.effect.estimate, 0.9393939393939394, 1e-13, 'rho');
  close(r.test.p, 0.00020557760141, 1e-13, 'exact p (10! orderings, Python)');
  close(r.effect.ci[0], 0.687675376417027, 1e-12, 'BW lo'); close(r.effect.ci[1], 0.989501506000619, 1e-12, 'BW hi');
});

test('large input (200,000 pairs) does not overflow the stack', () => {
  const n = 200000, x = Array.from({ length: n }, (_, i) => i), y = x.map((v, i) => v + ((i * 7919) % 13));
  assert.equal(A.pearson(G(x, y)).ok, true);
  assert.equal(A.blandAltman(G(x, y)).ok, true);
  const s = x.map(v => v % 5), t = y.map(v => v % 5);
  assert.equal(A.wkappa(G(s, t)).ok, true);
});

// icc and regression: refs-icc.json from make_refs_icc.R (R 4.3.3; irr 0.85 icc, psych 2.6.9 ICC, both GPL and used as
// references only; lm and confint). Three seeded datasets (seeds 20261119-21): 12 units x 2 methods, 20 x 3, 9 x 4 with
// one cell missing (irr drops the unit, as icc). Estimates 1e-8, intervals 1e-6. The ICC(A,k) interval follows psych
// (Spearman-Brown step of the A,1 bounds); irr puts the average coefficient into Satterthwaite's v, so its A,k bounds differ.
const RI = JSON.parse((await import('node:fs')).readFileSync(new URL('./refs-icc.json', import.meta.url), 'utf8'));
const colsOf = d => d.map((v, j) => ({ name: `m${j}`, values: v }));
for (const [name, c] of Object.entries(RI)) {
  test(`icc ${name} matches irr::icc and psych::ICC (all four forms, F tests, intervals)`, () => {
    const r = A.icc(colsOf(c.data));
    assert.equal(r.ok, true);
    const forms = [['agreement_single', c.irr.A1, c.psych.ICC2], ['agreement_average', c.irr.Ak, c.psych.ICC2k],
      ['consistency_single', c.irr.C1, c.psych.ICC3], ['consistency_average', c.irr.Ck, c.psych.ICC3k]];
    for (const [f, ir, ps] of forms) {
      const g = r.forms[f];
      close(g.estimate, ir[0], 1e-8, `${f} irr`); close(g.estimate, ps[0], 1e-8, `${f} psych`);
      close(g.ci[0], ps[1], 1e-6, `${f} lo psych`); close(g.ci[1], ps[2], 1e-6, `${f} hi psych`);
      if (f !== 'agreement_average') { close(g.ci[0], ir[1], 1e-6, `${f} lo irr`); close(g.ci[1], ir[2], 1e-6, `${f} hi irr`); }
      close(g.test.value, ps[3], 1e-8 * ps[3], `${f} F`); assert.deepEqual(g.test.df, [ps[4], ps[5]]);
      close(g.test.p, ps[6], 1e-10, `${f} p`);
    }
    assert.equal(r.effect.estimate, r.forms.agreement_single.estimate);
    assert.equal(r.counts.units, c.iccUnits); assert.equal(r.counts.lostUnits, c.data[0].length - c.iccUnits);
    assert.equal(r.checks[1].id, 'rater_effect');
    assert.equal(r.sensitivity.reason, 'none_named_for_icc');
  });
  test(`regression ${name} matches lm and confint`, () => {
    const r = A.regression(colsOf(c.data.slice(0, 2)));
    assert.equal(r.ok, true);
    close(r.intercept.estimate, c.lm.coef[0], 1e-8, 'intercept'); close(r.effect.estimate, c.lm.coef[1], 1e-8, 'slope');
    close(r.intercept.ci[0], c.lm.ciIntercept[0], 1e-6, 'int lo'); close(r.intercept.ci[1], c.lm.ciIntercept[1], 1e-6, 'int hi');
    close(r.effect.ci[0], c.lm.ciSlope[0], 1e-6, 'slope lo'); close(r.effect.ci[1], c.lm.ciSlope[1], 1e-6, 'slope hi');
    close(r.standardised.estimate, c.lm.r2, 1e-8, 'r2'); close(r.test.value, c.lm.t, 1e-8 * Math.abs(c.lm.t), 't');
    close(r.test.p, c.lm.p, Math.max(1e-14, 1e-8 * c.lm.p), 'p');
    if (c.lmLog) {
      const L = A.regression(colsOf(c.data.slice(0, 2)), { log: 'both' });
      close(L.intercept.estimate, c.lmLog.coef[0], 1e-8, 'log intercept'); close(L.effect.estimate, c.lmLog.coef[1], 1e-8, 'log slope');
      close(L.effect.ci[0], c.lmLog.ciSlope[0], 1e-6, 'log lo'); close(L.effect.ci[1], c.lmLog.ciSlope[1], 1e-6, 'log hi');
      close(L.intercept.ci[0], c.lmLog.ciIntercept[0], 1e-6, 'log int lo'); close(L.standardised.estimate, c.lmLog.r2, 1e-8, 'log r2');
      assert.equal(L.effect.method, 'least_squares_slope_log_log');
    }
  });
}

test('icc reproduces Shrout and Fleiss (1979) Table 4 estimates', () => {
  const sf = [[9, 6, 8, 7, 10, 6], [2, 1, 4, 1, 5, 2], [5, 3, 6, 2, 6, 4], [8, 2, 8, 6, 9, 7]];
  const r = A.icc(colsOf(sf));
  close(r.forms.agreement_single.estimate, 0.29, 0.005, 'ICC(2,1)'); close(r.forms.consistency_single.estimate, 0.71, 0.005, 'ICC(3,1)');
  close(r.forms.agreement_average.estimate, 0.62, 0.005, 'ICC(2,4)'); close(r.forms.consistency_average.estimate, 0.91, 0.005, 'ICC(3,4)');
});

test('icc and regression refusals and edge cases', () => {
  assert.equal(A.icc([{ name: 'a', values: [1, 2] }]).reason, 'wrong_number_of_groups');
  assert.equal(A.icc(G([1, 2, 3], [1, 2])).reason, 'unaligned_pairs');
  const few = A.icc(G([1, 2, null, 4], [1, 3, 3, NaN]));
  assert.equal(few.reason, 'fewer_than_3_units'); assert.equal(few.resultClass, 'C7'); assert.equal(few.counts.lostUnits, 2);
  assert.equal(A.icc(G([2, 2, 2], [2, 2, 2])).reason, 'no_spread');
  assert.equal(A.icc(G([1, 'x', 3], [1, 2, 3])).reason, 'values_not_numbers');
  const perfect = A.icc(G([1, 2, 3, 4], [2, 3, 4, 5]));   // residual mean square 0: estimates, no interval
  assert.equal(perfect.ok, true); assert.equal(perfect.resultClass, 'not_computable'); assert.equal(perfect.intervalReason, 'no_residual_variation');
  close(perfect.forms.consistency_single.estimate, 1, 1e-12, 'C1');
  assert.equal(A.regression(G([1, 2], [1, 2])).reason, 'fewer_than_3_pairs');
  assert.equal(A.regression(G([1, 2, 3], [4, 4, 4])).reason, 'a_group_has_no_spread');
  assert.equal(A.regression(G([1, 2, 3], [1, 3, 2]), { log: true }).reason, 'bad_log');
  assert.equal(A.regression(G([0, 2, 3], [1, 3, 2]), { log: 'both' }).reason, 'log_needs_positive_values');
  const r = A.regression(G(X, Y));
  assert.equal(r.checks[1].id, 'ols_ignores_error_in_first_measure'); assert.equal(r.sensitivity.id, 'spearman');
  close(r.standardised.estimate, 0.928777032275613 ** 2, 1e-12, 'R^2 = Pearson r^2');
});

test('icc edge cases from the science review: Spearman-Brown pole, A,1 near 1, a negative ICC', () => {
  const pole = A.icc([[8, 0.1, 1.9, 5.8, 7.1], [0.1, 3.8, 8.9, 5.2, 1], [6.1, 9.6, 3.2, 9, 0.2]].map((v, j) => ({ name: `r${j}`, values: v })));
  const ak = pole.forms.agreement_average;
  assert.ok(pole.forms.agreement_single.ci[0] < -0.5);
  assert.ok(Number.isNaN(ak.ci[0])); assert.ok(ak.ci[1] < 1);
  assert.equal(ak.note, 'lower_bound_below_minus_1_over_k_minus_1');
  const ten = Array.from({ length: 10 }, (_, i) => i + 1), near = A.icc(G(ten, [...ten.slice(0, 9), 10 + 1e-6]));
  assert.ok(near.effect.ci[0] > 0.9999999 && near.effect.ci[1] <= 1, `near 1: ${near.effect.ci}`);
  const at1 = A.icc(G(ten, [...ten.slice(0, 9), 10 + 1e-12]));
  assert.ok(Number.isFinite(at1.effect.ci[0]) || at1.intervalReason, 'NaN interval always carries a reason');
  // 10 units x 2 with opposite trends: an A,1 below 0, against irr::icc (R 4.3.3, irr 0.85; values typed from its output)
  const neg = A.icc(colsOf([[3.1, 5.2, 4.4, 6.0, 2.2, 4.9, 5.5, 3.8, 4.1, 5.0], [4.9, 3.0, 4.1, 3.3, 5.6, 4.0, 3.5, 5.1, 4.4, 3.9]]));
  close(neg.effect.estimate, -1.0527970653740337, 1e-8, 'neg A,1'); close(neg.test.p, 0.99985016770284751, 1e-10, 'neg p');
  close(neg.effect.ci[0], -1.1850636171777325, 1e-6, 'neg lo'); close(neg.effect.ci[1], -0.63940480851621162, 1e-6, 'neg hi');
});

test('icc A,k interval equals McGraw-Wong Table 7 average bounds with v from ICC(A,1) (independent of psych)', () => {
  // FL recovered from the A,1 lower bound L = n(MSR - FL MSE) / (FL D + n MSR); then Table 7's average lower bound
  const c = RI.twoMethods, r = A.icc(colsOf(c.data)), { msUnits: R, msRaters: C, msResidual: E } = r.anova, n = c.data[0].length, k = 2;
  const L = r.forms.agreement_single.ci[0], D = k * C + (k * n - k - n) * E, FL = n * R * (1 - L) / (L * D + n * E);
  close(r.forms.agreement_average.ci[0], n * (R - FL * E) / (FL * (C - E) + n * R), 1e-12, 'A,k lower by Table 7');
});
