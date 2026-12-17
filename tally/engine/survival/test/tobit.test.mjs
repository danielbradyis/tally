// Tobit censored regression (catalogue 8.24): every case of item 8.24 in docs/jobs/batch6/refs-batch6.json
// (R survival::survreg 3.5.8 dist gaussian, AER::tobit 1.2.12, and an independent Python maximum likelihood; see
// REFS-NOTES.md) to 1e-8 true relative error, plus rules that always hold, refusals and the unit check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createTobit } from '../tobit.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '8.24');
const dist = await loadDist();
const T = createTobit({ dist });
const REL = 1e-8;
let compared = 0, worst = 0;
const seenCases = new Set();
const near = (got, want, label, rel = REL) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const d = Math.abs(got - want) / Math.abs(want);
  if (rel === REL) worst = Math.max(worst, d);
  assert.ok(d <= rel, `${label}: got ${got}, expected ${want}, relative difference ${d}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const byId = id => refs.find(c => c.id === id);
const run = c => T.tobit(c.inputs.data.y, { x1: c.inputs.data.x1, x2: c.inputs.data.x2 }, { left: c.inputs.left, right: c.inputs.right });

for (const c of refs.filter(r => !r.expect.refused)) {
  test('reference: ' + c.id, () => {
    seenCases.add(c.id);
    const r = run(c), e = c.expect;
    assert.equal(r.error, undefined, JSON.stringify(r));
    noBadNumbers(r);
    assert.equal(r.n, e.n); assert.equal(r.nLeftCensored, e.n_left_censored); assert.equal(r.nRightCensored, e.n_right_censored); assert.equal(r.nUncensored, e.n_uncensored);
    assert.deepEqual(r.coefficients.map(k => k.term), Object.keys(e.coef));
    r.coefficients.forEach((k, i) => {
      near(k.estimate, e.coef[k.term], 'coefficient ' + k.term); near(k.se, e.se[k.term], 'se ' + k.term);
      near(k.estimate, e.AER_tobit_coef[i], 'AER coefficient ' + k.term);
      // the independent Python maximum likelihood agrees with survreg to about 1e-7 (REFS-NOTES.md): its own stopping rule
      near(k.estimate, c.python.coef[i], 'Python coefficient ' + k.term, 1e-6); near(k.se, c.python.se[i], 'Python se ' + k.term, 1e-6);
    });
    near(r.sigma, e.sigma, 'sigma'); near(r.seLogSigma, e.se_log_sigma, 'se of log sigma'); near(r.seSigma, e.se_sigma_delta, 'se of sigma');
    near(r.logLik, e.loglik, 'log-likelihood'); near(r.logLik, e.AER_tobit_loglik, 'AER log-likelihood'); near(r.aic, e.aic, 'AIC');
    near(r.logLikNull, e.loglik_null_intercept_only, 'intercept-only log-likelihood');
    if (e.lm_coef) { r.coefficients.forEach((k, i) => near(k.estimate, e.lm_coef[i], 'lm coefficient')); near(r.sigma, e.sigma_ml_rss_over_n, 'sqrt(RSS / n)'); }
    near(r.overall.chi2, 2 * (e.loglik - e.loglik_null_intercept_only), 'likelihood-ratio chi-square');
    assert.equal(r.overall.df, 2);
    for (const k of ['censoringRule', 'sigma', 'standardErrors', 'coefficients', 'units']) assert.equal(typeof r.conventions[k], 'string');
  });
}

test('refusal: every value at the limit', () => {
  const c = byId('8.24.tobit.allcensored'); seenCases.add(c.id);
  assert.equal(c.expect.refused, true);
  const d = c.inputs.data;
  assert.deepEqual(T.tobit(d.y, { x1: d.x1, x2: d.x2 }, { left: c.inputs.left }), { error: 'every_value_is_at_a_limit_nothing_to_estimate_from', n: 12, nLeftCensored: 12, nRightCensored: 0, nUncensored: 0 });
  assert.equal(T.tobit([5, 5, 5, 0, 0, 0], { x: [1, 2, 3, 4, 5, 6] }, { left: 0, right: 5 }).error, 'every_value_is_at_a_limit_nothing_to_estimate_from');
});

test('every reference case of item 8.24 was asserted', () => {
  assert.equal(refs.length, 6);
  assert.deepEqual([...seenCases].sort(), refs.map(r => r.id).sort());
  console.log(`tobit: ${compared} numbers compared, largest relative difference ${worst.toExponential(2)}`);
});

test('the censoring rule: a value at the limit is censored, one just inside is not', () => {
  const c = byId('8.24.tobit.ties'), y = c.inputs.data.y;
  assert.ok(y.includes(0.01));
  const r = run(c);
  assert.equal(r.nLeftCensored, y.filter(v => v <= 0).length);
  assert.ok(r.conventions.censoringRule.includes('at or below'));
});

// plain least squares by the normal equations, written out here
function ols(y, cols) {
  const n = y.length, X = y.map((_, i) => [1, ...cols.map(c => c[i])]), p = X[0].length;
  const A = Array.from({ length: p }, (_, a) => [...Array.from({ length: p }, (__, b) => X.reduce((s, r) => s + r[a] * r[b], 0)), ...Array.from({ length: p }, (__, b) => (a === b ? 1 : 0))]);
  for (let c = 0; c < p; c++) { let q = c; for (let i = c + 1; i < p; i++) if (Math.abs(A[i][c]) > Math.abs(A[q][c])) q = i; [A[q], A[c]] = [A[c], A[q]]; const d = A[c][c]; for (let k = 0; k < 2 * p; k++) A[c][k] /= d; for (let i = 0; i < p; i++) if (i !== c) { const f = A[i][c]; for (let k = 0; k < 2 * p; k++) A[i][k] -= f * A[c][k]; } }
  const inv = A.map(r => r.slice(p)), Xty = Array.from({ length: p }, (_, a) => X.reduce((s, r, i) => s + r[a] * y[i], 0));
  const beta = inv.map(r => r.reduce((s, v, j) => s + v * Xty[j], 0)), rss = X.reduce((s, r, i) => s + (y[i] - r.reduce((t, v, j) => t + v * beta[j], 0)) ** 2, 0);
  return { beta, rss, inv, n, p };
}

test('rule: nothing censored equals least squares with the maximum likelihood scale', () => {
  const x = [1.2, 3.4, 2.2, 5.9, 4.1, 0.3, 6.6, 2.9, 3.8, 5.0, 1.9, 4.7], w = [0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0];
  const y = x.map((v, i) => 2 + 0.8 * v - 1.5 * w[i] + [0.3, -0.2, 0.5, -0.6, 0.1, 0.4, -0.3, 0.2, -0.5, 0.6, -0.1, -0.4][i]);
  const o = ols(y, [x, w]), s2 = o.rss / o.n;
  for (const limits of [{}, { left: -1000, right: 1000 }, { left: Math.min(...y) - 1e-9 }, { right: Math.max(...y) + 1e-9 }]) {
    const r = T.tobit(y, { x, w }, limits);
    assert.equal(r.nUncensored, 12);
    assert.ok(r.warnings.includes('nothing_censored_same_as_ordinary_regression'));
    r.coefficients.forEach((k, i) => { near(k.estimate, o.beta[i], 'OLS coefficient', 1e-10); near(k.se, Math.sqrt(s2 * o.inv[i][i]), 'OLS se with ML scale', 1e-10); });
    near(r.sigma, Math.sqrt(s2), 'sqrt(RSS / n)', 1e-10);
    assert.ok(Math.abs(r.sigma - Math.sqrt(o.rss / (o.n - o.p))) > 0.01, 'not the n - p scale');
    near(r.seLogSigma, 1 / Math.sqrt(2 * o.n), '1 / sqrt(2 n)', 1e-10);
    near(r.logLik, -o.n / 2 * (Math.log(2 * Math.PI * s2) + 1), 'closed-form log-likelihood', 1e-12);
  }
});

test('rule: the estimates are a maximum of an independently written log-likelihood, and the standard errors match its curvature', () => {
  const c = byId('8.24.tobit.both'), d = c.inputs.data, r = run(c), L = c.inputs.left, R = c.inputs.right;
  const Phi = z => dist.normSf(-z);
  const ll = th => {
    const s = Math.exp(th[3]); let t = 0;
    for (let i = 0; i < d.y.length; i++) {
      const mu = th[0] + th[1] * d.x1[i] + th[2] * d.x2[i];
      if (d.y[i] <= L) t += Math.log(Phi((L - mu) / s)); else if (d.y[i] >= R) t += Math.log(Phi((mu - R) / s));
      else t += -Math.log(s) - 0.5 * Math.log(2 * Math.PI) - 0.5 * ((d.y[i] - mu) / s) ** 2;
    }
    return t;
  };
  const at = [...r.coefficients.map(k => k.estimate), Math.log(r.sigma)], top = ll(at);
  assert.ok(Math.abs(top - r.logLik) < 1e-10);
  const h = 1e-4, H = at.map(() => at.map(() => 0));
  for (let a = 0; a < 4; a++) {
    const up = at.slice(), dn = at.slice(); up[a] += h; dn[a] -= h;
    assert.ok(ll(up) < top && ll(dn) < top, 'lower on both sides of parameter ' + a);
    assert.ok(Math.abs(ll(up) - ll(dn)) / (2 * h) < 1e-6, 'slope 0 at parameter ' + a);
    for (let b = 0; b < 4; b++) { const pp = at.slice(), pm = at.slice(), mp = at.slice(), mm = at.slice(); pp[a] += h; pp[b] += h; pm[a] += h; pm[b] -= h; mp[a] -= h; mp[b] += h; mm[a] -= h; mm[b] -= h; H[a][b] = -(ll(pp) - ll(pm) - ll(mp) + ll(mm)) / (4 * h * h); }
  }
  // information times the reported covariance matrix is the identity
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { let s = 0; for (let k = 0; k < 4; k++) s += H[a][k] * r.vcov[k][b]; assert.ok(Math.abs(s - (a === b ? 1 : 0)) < 1e-4, `information x covariance [${a}][${b}] = ${s}`); }
  assert.deepEqual(r.vcovNames, ['(Intercept)', 'x1', 'x2', 'log(sigma)']);
});

test('rules: change of unit, mirror image, and less censoring means the same model', () => {
  const c = byId('8.24.tobit.left0'), d = c.inputs.data, r = run(c);
  // y -> 10 + 4 y with the limit moved the same way
  const s = T.tobit(d.y.map(v => 10 + 4 * v), { x1: d.x1, x2: d.x2 }, { left: 10 });
  near(s.coefficients[0].estimate, 10 + 4 * r.coefficients[0].estimate, 'intercept after rescaling', 1e-9);
  near(s.coefficients[1].estimate, 4 * r.coefficients[1].estimate, 'slope after rescaling', 1e-9);
  near(s.sigma, 4 * r.sigma, 'sigma after rescaling', 1e-9); near(s.seLogSigma, r.seLogSigma, 'se log sigma after rescaling', 1e-8);
  near(s.coefficients[1].z, r.coefficients[1].z, 'z after rescaling', 1e-8);
  // -y censored on the right at -left is the mirror image
  const m = T.tobit(d.y.map(v => -v), { x1: d.x1, x2: d.x2 }, { right: 0 });
  assert.equal(m.nRightCensored, r.nLeftCensored);
  m.coefficients.forEach((k, i) => { near(k.estimate, -r.coefficients[i].estimate, 'mirror coefficient', 1e-9); near(k.se, r.coefficients[i].se, 'mirror se', 1e-8); });
  near(m.logLik, r.logLik, 'mirror log-likelihood', 1e-11);
  // predictors re-expressed: x1 in other units changes its slope only
  const u = T.tobit(d.y, { x1: d.x1.map(v => 100 * v + 3), x2: d.x2 }, { left: 0 });
  near(u.coefficients[1].estimate, r.coefficients[1].estimate / 100, 'slope in other units', 1e-8); near(u.logLik, r.logLik, 'same log-likelihood', 1e-11);
  // p values and limits belong together
  r.coefficients.forEach(k => { assert.ok(k.p >= 0 && k.p <= 1); assert.equal(k.lower < 0 && k.upper > 0, k.p > 0.05); });
  const wide = T.tobit(d.y, { x1: d.x1, x2: d.x2 }, { left: 0, level: 0.99 });
  assert.ok(wide.coefficients[1].upper - wide.coefficients[1].lower > r.coefficients[1].upper - r.coefficients[1].lower);
});

test('experimental units: repeated units are refused, n counts units', () => {
  const y = [0, 0, 1.2, 0.8, 2.5, 2.9, 0, 0.4, 3.1, 3.3, 1.9, 2.2], x = [1, 1, 2, 2, 4, 4, 1.5, 1.5, 5, 5, 3, 3];
  const mouse = ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'e', 'e', 'f', 'f'];
  assert.deepEqual(T.tobit(y, { x }, { left: 0, unit: mouse }), { error: 'several_values_per_unit_values_are_not_independent', values: 12, units: 6 });
  const ok = T.tobit(y, { x }, { left: 0, unit: y.map((_, i) => i) });
  assert.equal(ok.n, 12); assert.equal(ok.units, 12); assert.ok(!ok.warnings.includes('assumes_each_row_is_a_separate_unit'));
  assert.ok(T.tobit(y, { x }, { left: 0 }).warnings.includes('assumes_each_row_is_a_separate_unit'));
  assert.equal(T.tobit(y, { x }, { left: 0, unit: ['a'] }).error, 'unit_list_must_match_the_values');
});

test('refusals, bad input and edges: named, never NaN or Infinity', () => {
  const y = [0, 0, 1.2, 0.8, 2.5, 2.9, 0, 0.4, 3.1, 3.3, 1.9, 2.2], x = [1, 1.1, 2, 2.2, 4, 4.3, 1.5, 1.4, 5, 5.2, 3, 3.1];
  assert.equal(T.tobit('y', { x }).error, 'outcome_must_be_a_list_of_numbers');
  assert.equal(T.tobit(y, { x: x.slice(1) }).error, 'predictors_must_be_as_long_as_the_outcome');
  assert.equal(T.tobit(y, { x }, { left: 'zero' }).error, 'limits_must_be_numbers');
  assert.equal(T.tobit(y, { x }, { left: 3, right: 1 }).error, 'left_limit_must_be_below_right_limit');
  assert.equal(T.tobit(y, { x }, { left: 1, right: 1 }).error, 'left_limit_must_be_below_right_limit');
  assert.equal(T.tobit(y, { x }, { level: 1 }).error, 'level_must_be_between_0_and_1');
  assert.equal(T.tobit(y.map((v, i) => (i === 2 ? 'low' : v)), { x }).error, 'values_must_be_numbers');
  assert.equal(T.tobit(y.map(() => null), { x }).error, 'no_complete_rows');
  assert.deepEqual(T.tobit(y, { x, twice: x.map(v => 2 * v + 1) }, { left: 0 }), { error: 'predictors_repeat_each_other', predictor: 'twice', repeats: ['x'] });
  assert.deepEqual(T.tobit(y, { x, flat: x.map(() => 2) }, { left: 0 }), { error: 'predictor_has_no_variation', predictor: 'flat' });
  // too few values inside the limits for the number of parameters
  const few = T.tobit([0, 0, 0, 0, 0, 1.2, 0.7], { x: [1, 2, 3, 1, 2, 5, 4] }, { left: 0 });
  // engine-fix-3b: was refused too_few_values_inside_the_limits; a value at the limit contradicts the exact line through the 2 values inside, so the maximum is finite (survreg: -1.90267794666, 0.62914527428, scale 0.06561129839, logLik 2.00942695003)
  assert.equal(few.error, undefined); assert.ok(Math.abs(few.coefficients[0].estimate + 1.90267794666) < 1e-7 && Math.abs(few.coefficients[1].estimate - 0.62914527428) < 1e-7 && Math.abs(few.sigma - 0.06561129839) < 1e-7, JSON.stringify(few).slice(0, 300));
  assert.equal(T.tobit([1.2, 0.7], { x: [5, 4] }).error, 'too_few_values_inside_the_limits'); // nothing censored: still refused
  // a predictor that does not vary among the values inside the limits
  assert.equal(T.tobit([0, 0, 0, 1.2, 0.7, 0.9, 1.5], { g: [0, 0, 0, 1, 1, 1, 1] }, { left: 0 }).error, 'predictor_has_no_variation_among_values_inside_the_limits');
  // values inside the limits on an exact line: sigma would go to 0
  assert.equal(T.tobit([0, 0, 2, 3, 4, 5], { x: [0, -1, 2, 3, 4, 5] }, { left: 0 }).error, 'values_inside_the_limits_fit_exactly_no_spread_to_estimate');
  // engine-fix-3b: was refused values_inside_the_limits_are_all_equal; the values at the limit contradict a flat line at 2 (survreg: 0.02067022, 0.51690014, scale 0.58340257)
  { const f = T.tobit([0, 0, 2, 2, 2, 2], { x: [0, -1, 2, 3, 5, 4] }, { left: 0 }); assert.ok(Math.abs(f.coefficients[0].estimate - 0.02067022) < 1e-6 && Math.abs(f.coefficients[1].estimate - 0.51690014) < 1e-6 && Math.abs(f.sigma - 0.58340257) < 1e-6, JSON.stringify(f).slice(0, 300)); }
  assert.equal(T.tobit([2, 2, 2, 2], {}, { left: 0 }).error, 'values_inside_the_limits_are_all_equal'); // nothing censored: still refused
  // missing values are left out and counted
  const gap = T.tobit([...y, null, 2], { x: [...x, 3, NaN] }, { left: 0 }), full = T.tobit(y, { x }, { left: 0 });
  assert.equal(gap.n, 12); assert.equal(gap.missing, 2); assert.ok(gap.warnings.includes('rows_with_missing_values_left_out'));
  assert.equal(gap.logLik, full.logLik);
  noBadNumbers(full);
  // no predictors: the intercept-only model, no overall test
  const only = T.tobit(y, {}, { left: 0 });
  noBadNumbers(only); assert.equal(only.overall, null); assert.equal(only.coefficients.length, 1); assert.equal(only.logLikNull, only.logLik);
  // heavy censoring is flagged
  const heavy = T.tobit([0, 0, 0, 0, 0, 0, 0, 1.2, 0.7, 2.1, 1.4], { x: [1, 2, 1.5, 0.5, 2.5, 1, 2, 5, 4, 6, 4.5] }, { left: 0 });
  if (!heavy.error) { noBadNumbers(heavy); assert.ok(heavy.warnings.includes('more_than_half_the_values_are_at_a_limit')); }
  else assert.equal(typeof heavy.error, 'string');
  // censored rows far beyond the limit (far normal tail): still finite
  const far = T.tobit([0, 0, 0, 1.0, 2.1, 2.9, 4.2, 5.0, 6.1], { x: [-400, -300, -1, 1, 2, 3, 4, 5, 6] }, { left: 0 });
  assert.equal(far.error, undefined); noBadNumbers(far);
  near(far.coefficients[1].estimate, 1, 'slope with far censored rows', 0.1);
});

// ---- fix round b (REVIEW-b row 10): predictors that repeat each other only among the values inside the limits ----
// docs/jobs/batch6/refs-batch6-fix-b-tobit.json: R survival 3.5.8 survreg gives a finite fit.
const refsFixB = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6-fix-b-tobit.json', import.meta.url), 'utf8')).cases;
const WARN_REPEAT = 'predictors_repeat_each_other_among_values_inside_the_limits_told_apart_only_by_values_at_a_limit';
test('reference: 8.24.tobit.repeat.inside.only (a warning and the fit, not a refusal)', () => {
  const c = refsFixB.find(k => k.id === '8.24.tobit.repeat.inside.only'), e = c.expect, r = run(c);
  assert.equal(r.error, undefined, JSON.stringify(r));
  noBadNumbers(r);
  assert.ok(r.warnings.includes(WARN_REPEAT), r.warnings.join(' '));
  r.coefficients.forEach((k, a) => { near(k.estimate, e.coef[a], k.term); near(k.se, e.se[a], k.term + ' se'); });
  near(r.sigma, e.sigma, 'sigma'); near(r.seLogSigma, e.se_log_sigma, 'se log sigma');
  near(r.logLik, e.logLik, 'logLik'); near(r.logLikNull, e.logLik_null, 'logLik null');
  assert.equal(r.n, e.n); assert.equal(r.nLeftCensored, e.n_left_censored); assert.equal(r.nUncensored, e.n_uncensored);
});
test('predictors that repeat each other on every row are still refused, and so is a fit the values at the limit cannot settle', () => {
  const c = refsFixB[0].inputs.data;
  const all = T.tobit(c.y, { x1: c.x1, x2: c.x1.map(v => 2 * v) }, { left: 0 });
  assert.equal(all.error, 'predictors_repeat_each_other'); assert.equal(all.predictor, 'x2');
  // without the repeat among the inside rows there is no warning
  const plain = T.tobit(c.y, { x1: c.x1, x2: c.x2.map((v, i) => v + ((i * 7) % 5) / 10) }, { left: 0 });
  assert.equal(plain.error, undefined); assert.ok(!plain.warnings.includes(WARN_REPEAT));
});

// ---- fix round b (REVIEW-b row 11): unit labels are compared as trimmed text ----
test('experimental units: the labels 1, "1" and " 1 " are one unit', () => {
  const y = [0, 0, 1.2, 0.7, 2.9, 1.5, 3.1, 2.2], x = [0.1, 0.4, 1, 0.8, 2.5, 1.4, 3, 2.1];
  const ok = T.tobit(y, { x }, { left: 0, unit: [1, '2', ' 3', 4, 5, 6, 7, 'eight'] });
  assert.equal(ok.error, undefined); assert.equal(ok.units, 8);
  for (const unit of [[1, '1', 3, 4, 5, 6, 7, 8], ['a', 'b', 'c', 'd', 'e', 'f', 'g', ' a ']]) {
    assert.deepEqual(T.tobit(y, { x }, { left: 0, unit }), { error: 'several_values_per_unit_values_are_not_independent', values: 8, units: 7 });
  }
  assert.equal(T.tobit(y, { x }, { left: 0, unit: [1, 2, 3, 4, 5, 6, 7, '  '] }).error, 'unit_missing_for_a_value');
});

// ---- second fix round b (REVIEW-fix-b row 4): any unit and any offset of the outcome and of the predictors ----
const refFixB2 = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6-fix-b2-tobit.json', import.meta.url), 'utf8')).cases[0];
const fitB2 = (fy = v => v, fx = v => v) => {
  const d = refFixB2.inputs.data;
  return T.tobit(d.y.map(fy), { x1: d.x1.map(fx), x2: d.x2 }, { left: fy(refFixB2.inputs.left), right: fy(refFixB2.inputs.right) });
};
const nearB2 = (got, want, label, rel = 1e-10) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const d = Math.abs(got - want) / Math.abs(want);
  assert.ok(d <= rel, `${label}: got ${got}, expected ${want}, relative difference ${d}`);
};
// sameFit(r, base, { a, b, s, o }): r is the fit of (a + b y) on (o + s x1), x2, given the fit `base` of y on x1, x2
const sameFitB2 = (r, base, { a = 0, b = 1, s = 1, o = 0 }, label) => {
  assert.equal(r.error, undefined, label + ': ' + JSON.stringify(r).slice(0, 200));
  for (const key of ['n', 'nLeftCensored', 'nRightCensored', 'nUncensored']) assert.equal(r[key], base[key], label + ' ' + key);
  const [i0, s1, s2] = base.coefficients, [i, c1, c2] = r.coefficients;
  nearB2(c1.estimate, s1.estimate * b / s, label + ' slope x1'); nearB2(c1.se, s1.se * b / s, label + ' se x1'); nearB2(c1.z, s1.z, label + ' z x1'); nearB2(c1.p, s1.p, label + ' p x1', 1e-8);
  nearB2(c2.estimate, s2.estimate * b, label + ' slope x2'); nearB2(c2.se, s2.se * b, label + ' se x2');
  nearB2(c1.lower, s1.lower * b / s, label + ' lower x1'); nearB2(c2.upper, s2.upper * b, label + ' upper x2');
  nearB2(i.estimate, a + b * (i0.estimate - s1.estimate * o / s), label + ' intercept');
  if (o === 0) nearB2(i.se, i0.se * b, label + ' se intercept');
  nearB2(r.sigma, base.sigma * b, label + ' sigma'); nearB2(r.seLogSigma, base.seLogSigma, label + ' se log sigma'); nearB2(r.seSigma, base.seSigma * b, label + ' se sigma');
  nearB2(r.logLik, base.logLik - base.nUncensored * Math.log(b), label + ' logLik'); nearB2(r.logLikNull, base.logLikNull - base.nUncensored * Math.log(b), label + ' logLik null');
  nearB2(r.aic, -2 * (base.logLik - base.nUncensored * Math.log(b)) + 2 * base.parameters, label + ' aic');
  nearB2(r.overall.chi2, base.overall.chi2, label + ' overall chi2'); assert.equal(r.overall.df, base.overall.df);
};
test('reference: fixb2.8.24.tobit.dyadic.base (limits on both sides, survreg)', () => {
  const r = fitB2(), e = refFixB2.expect;
  assert.equal(r.error, undefined, JSON.stringify(r));
  noBadNumbers(r);
  r.coefficients.forEach((k, a) => { near(k.estimate, e.coef[a], k.term); near(k.se, e.se[a], k.term + ' se'); });
  near(r.sigma, e.sigma, 'sigma'); near(r.seLogSigma, e.se_log_sigma, 'se log sigma');
  near(r.logLik, e.logLik, 'logLik'); near(r.logLikNull, e.logLik_null, 'logLik null');
  assert.equal(r.n, e.n); assert.equal(r.nLeftCensored, e.n_left_censored); assert.equal(r.nRightCensored, e.n_right_censored); assert.equal(r.nUncensored, e.n_uncensored);
});
for (const b of [1e250, 1e-250, 1e200, 1e-150, 1e-200]) {
  test(`outcome in another unit (y x ${b}): the same fit in that unit, never a false refusal`, () => {
    sameFitB2(fitB2(v => v * b), fitB2(), { b }, 'y x ' + b);
  });
}
for (const a of [1e4, 1e5, 1e6, -1e6]) {
  test(`outcome with an offset (y + ${a}, limits moved with it): the same fit, intercept moved`, () => {
    const r = fitB2(v => v + a);
    sameFitB2(r, fitB2(), { a }, 'y + ' + a);
    noBadNumbers(r);
  });
}
for (const s of [1e200, 1e-200]) {
  test(`predictor in another unit (x x ${s}): slope and its standard error in that unit, the rest unchanged`, () => {
    sameFitB2(fitB2(v => v, v => v * s), fitB2(), { s }, 'x x ' + s);
  });
}
test('predictor with an offset (x + 1e6): same slopes, intercept moved', () => {
  sameFitB2(fitB2(v => v, v => v + 1e6), fitB2(), { o: 1e6 }, 'x + 1e6');
});
test('outcome and predictor both far from 1 (y x 1e-150 + offset in x): still the same fit', () => {
  sameFitB2(fitB2(v => v * 2 ** -500, v => v * 2 ** 300 + 2 ** 320), fitB2(), { b: 2 ** -500, s: 2 ** 300, o: 2 ** 320 }, 'both');
});
test('covariance table: in the units of the data, and left out by name when its entries cannot be written as numbers', () => {
  const base = fitB2(), shifted = fitB2(v => v * 1024 + 1e6), big = fitB2(v => v * 1e250);
  assert.ok(!base.warnings.includes('covariance_table_too_large_or_too_small_to_show'));
  base.vcov.forEach((row, a) => row.forEach((v, b) => nearB2(shifted.vcov[a][b], v * (a < 3 ? 1024 : 1) * (b < 3 ? 1024 : 1), `vcov ${a} ${b}`, 1e-9)));
  base.coefficients.forEach((co, a) => nearB2(Math.sqrt(base.vcov[a][a]), co.se, 'se from vcov ' + a));
  // variances of order 1e500 are not numbers: the table is left out and said so; the standard errors are still given
  assert.equal(big.vcov, null); assert.ok(big.warnings.includes('covariance_table_too_large_or_too_small_to_show'));
  // a slope too small to write (1e-200 / 1e200) is refused by name, never shown as 0
  assert.equal(fitB2(v => v * 1e-200, v => v * 1e200).error, 'result_too_large_or_too_small_to_show');
});
