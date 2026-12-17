// Intervals on overall effect sizes (effectci.mjs; anova, twoway, chisq). References: test/make_refs_effectci.py, output in
// test/refs-effectci.json: SciPy 1.18.1 ncf / ncx2 with brentq, and an mpmath 1.4.1 Poisson-mixture series (50 digits,
// independent of Boost). R is not installed here. Worked examples: the table in
// tally/docs/research/2026-11-22 effect-size intervals.md (k = 3: 0 to 0.62, 0.08 to 0.73, 0 to 0.49). All data invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { etaSquaredInterval, cramersVInterval } from '../effectci.mjs';
import { load as loadBasic } from '../basic.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-effectci.json', import.meta.url)));
const B = await loadBoost(), Basic = await loadBasic();
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
// lambda against both references; the limit on eta squared against SciPy
const checkF = (r, w, what) => {
  w.lambda.forEach((l, i) => { near(r.lambda[i], l, 1e-7, `${what} lambda[${i}] scipy`); near(r.lambda[i], w.lambda_mpmath[i], 1e-7, `${what} lambda[${i}] mpmath`); });
  w.ci.forEach((c, i) => near(r.ci[i], c, 1e-8, `${what} ci[${i}]`));
  assert.equal(r.truncatedAtZero, w.truncated, `${what} truncated`); assert.equal(r.level, 0.95);
};
// Independent route for the conversion (not the code's formula): Cohen's f^2 = lambda / N (Cohen 1988, Statistical Power
// Analysis, 2nd ed., section 8.3; Steiger 2004 eq. 12), then eta^2 = f^2 / (1 + f^2) (Cohen 1988 eq. 8.2.22).
const viaCohen = (r, N, what) => r.lambda.forEach((l, i) => { const f2 = l / N; near(r.ci[i], f2 / (1 + f2), 1e-12, `${what} ci[${i}] via f^2`); });
const inside = (pt, ci, what) => assert.ok(ci[0] - 1e-12 <= pt && pt <= ci[1] + 1e-12, `${what}: point ${pt} outside [${ci}]`);

test('eta squared interval: the research file worked examples (k = 3) and the references', () => {
  const want = [[0, 0.62], [0.08, 0.73], [0, 0.49]];
  REF.worked.forEach((w, i) => {
    const r = etaSquaredInterval(B, w.F, w.df[0], w.df[1]);
    checkF(r, w, `worked ${i}`); r.ci.forEach((c, j) => assert.equal(Math.round(c * 100) / 100, want[i][j]));
  });
  assert.equal(etaSquaredInterval(B, 0, 2, 12).ci.join(), '0,0');
  assert.equal(etaSquaredInterval(B, 1e7, 2, 12).reason, 'noncentrality_beyond_domain');
});

test('anova: omega squared point with the 95% interval on population eta squared', () => {
  const w = REF.anova, r = Basic.anova(Object.entries(w.data).map(([name, values]) => ({ name, values })));
  near(r.test.value, w.F, 1e-10, 'F');
  checkF(r.variance, w, 'anova'); assert.equal(r.variance.of, 'population_eta_squared'); assert.equal(r.variance.method, 'noncentral_f_inversion');
  assert.ok(!('reason' in r.variance));
  viaCohen(r.variance, Object.values(w.data).flat().length, 'anova'); inside(r.variance.omegaSquared, r.variance.ci, 'anova omega');
  assert.ok(!r.variance.clampedAtZero); assert.equal(r.variance.omegaSquared, r.variance.omegaSquaredRaw);
  // A negative omega squared is reported as 0, flagged, raw value kept
  const z = Basic.anova([{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [1.1, 2, 3] }, { name: 'c', values: [1, 2.1, 3] }]).variance;
  assert.ok(z.omegaSquaredRaw < 0); assert.equal(z.omegaSquared, 0); assert.equal(z.clampedAtZero, true); inside(z.omegaSquared, z.ci, 'clamped omega');
});

test('twoway: partial omega squared and the 95% interval on population partial eta squared per term (Type III)', async () => {
  const { load: loadResults } = await import('../results.mjs');
  const R = await loadResults(), w = REF.twoway;
  const r = R.twoWay(w.data, { response: 'y', factor: 'genotype', by: 'sex', control: 'c' });
  assert.ok(r.ok, r.reason); assert.equal(r.test.type, 3);
  for (const [term, t] of Object.entries(w.terms)) {
    const row = r.test.rows.find(q => q.term === term); near(row.F, t.F, 1e-9, term + ' F');
    const e = row.effectSize; assert.equal(e.kind, 'partial_omega_squared'); assert.equal(e.of, 'population_partial_eta_squared');
    near(e.estimate, t.partial_omega2, 1e-9, term + ' omega'); near(e.estimateRaw, t.partial_omega2_raw, 1e-9, term + ' omega raw');
    checkF(e, t, term); viaCohen(e, w.data.y.length, term); inside(e.estimate, e.ci, term + ' omega');
    assert.equal(!!e.clampedAtZero, t.partial_omega2_raw < 0);
  }
  assert.ok(r.test.rows.some(q => q.effectSize.truncatedAtZero) && r.test.rows.some(q => !q.effectSize.truncatedAtZero));
});

test('chisq: bias-corrected Cramer V (Bergsma 2013) with the 95% noncentral chi-square interval, lambda convention', async () => {
  const { load: loadTables } = await import('../tables.mjs');
  const T = await loadTables();
  const groupsOf = (tbl, labels) => tbl.map((row, i) => ({ name: 'g' + i, values: row.flatMap((k, j) => Array(k).fill(labels[j])) }));
  for (const [key, labels] of [['r3', ['a', 'b', 'c']], ['weak', ['a', 'b', 'c']], ['bin', ['yes', 'no']], ['huge', ['yes', 'no']]]) {
    const w = REF.chisq[key], r = T.chisq(groupsOf(w.table, labels)), s = r.standardised;
    near(r.test.value, w.chi2, 1e-10, key + ' chi2'); near(s.uncorrected, w.V, 1e-12, key + ' V'); near(s.estimate, w.Vcorrected, 1e-12, key + ' V corrected');
    assert.equal(s.correction, 'bergsma_2013'); assert.equal(r.checks[0].outcome, 'ok');
    if (w.beyond) { assert.equal(s.ci, null); assert.equal(s.reason, 'noncentrality_beyond_domain'); continue; }
    w.lambda.forEach((l, i) => { near(s.lambda[i], l, 1e-7, `${key} lambda[${i}] scipy`); near(s.lambda[i], w.lambda_mpmath[i], 1e-7, `${key} lambda[${i}] mpmath`); });
    w.ci.forEach((c, i) => near(s.ci[i], c, 1e-8, `${key} ci[${i}]`));
    assert.equal(s.truncatedAtZero, w.truncated); assert.equal(s.level, 0.95); assert.equal(s.conversion, 'lambda');
    inside(s.estimate, s.ci, key + ' V corrected');
  }
  assert.equal(REF.chisq.weak.truncated, true);
  // Cochran's rule broken: point only
  const small = T.chisq(groupsOf([[3, 0, 1], [0, 3, 1]], ['a', 'b', 'c'])).standardised;
  assert.equal(small.ci, null); assert.equal(small.reason, 'expected_counts'); assert.ok(Number.isFinite(small.estimate));
});

// families-r-2 F1: a perfect 2 x 2 table (10/0, 0/10; X2 = 20) gave [0.56174, 1.43826]; V cannot exceed 1 (R effectsize: [0.56174, 1]).
test('Cramer V interval stays within 0 and 1', () => {
  const r = cramersVInterval(B, 20, 1, 20, 2);
  assert.ok(r.ci, 'interval shown');
  near(r.ci[0], 0.56174, 1e-4, 'lower');
  assert.equal(r.ci[1], 1);
  assert.ok(r.ci.every(x => x >= 0 && x <= 1));
});
