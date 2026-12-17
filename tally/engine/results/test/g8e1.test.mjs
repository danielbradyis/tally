// Job g8-e1 (14 Dec 2026): the G8-S1 doors lm_robust, lm_weighted, vif, events_per_predictor, firth_logistic, multinomial_logistic and glm_family
// (catalogue rows 8.2, 8.3, 8.5, 8.7, 8.9, 8.12). The engine is run live on docs/jobs/g8-e1/datasets.json and compared with
// reference.json (statsmodels 0.15.0, SciPy 1.18.1 and formulas, made by reference.py), and with the stored engine-answers.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META } from '../index.mjs';

const J = new URL('../../../docs/jobs/g8-e1/', import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, J), 'utf8'));
const D = read('datasets.json'), R = read('reference.json'), S = read('engine-answers.json');
const A = await load();
const rel = (a, b) => (a === null || b === null ? (a === b ? 0 : Infinity) : Math.abs(a - b) / Math.max(Math.abs(b), 1e-12));
const near = (got, want, tol, what) => assert.ok(rel(got, want) <= tol, `${what}: ${got} vs ${want} (rel ${rel(got, want)})`);
const lmIn = { y: D.lm.y, x: D.lm.x };
const live = {
  ...Object.fromEntries(['HC0', 'HC1', 'HC2', 'HC3'].map(t => ['robust_' + t, A.lm_robust(lmIn, { type: t })])),
  ...Object.fromEntries(['CR0', 'CR1', 'CR2'].map(t => ['cluster_' + t, A.lm_robust({ ...lmIn, cluster: D.lm.cluster }, { type: t })])),
  weighted: A.lm_weighted({ ...lmIn, weights: D.lm.weights }), vif: A.vif(D.vif), epp: A.events_per_predictor(D.epp), firth: A.firth_logistic(D.firth),
  firthSep: A.firth_logistic(D.firthSep), multi: A.multinomial_logistic(D.multi, { reference: 'low' }),
  binomial: A.glm_family(D.binom, { family: 'binomial' }), quasibinomial: A.glm_family(D.binom, { family: 'quasibinomial' }),
  gamma: A.glm_family(D.gam, { family: 'gamma' }), gammaInverse: A.glm_family(D.gam, { family: 'gamma', link: 'inverse' }),
  inversegaussian: A.glm_family(D.ig, { family: 'inversegaussian' }), inversegaussianLog: A.glm_family(D.ig, { family: 'inversegaussian', link: 'log' }),
};

test('the seven ids are registered', () => {
  for (const id of ['lm_robust', 'lm_weighted', 'vif', 'events_per_predictor', 'firth_logistic', 'multinomial_logistic', 'glm_family']) {
    assert.ok(id in META, id); assert.equal(typeof A[id], 'function', id);
  }
});
test('live engine equals the stored engine-answers.json (answers committed before the reference)', () => {
  for (const [k, v] of Object.entries(live)) { assert.equal(v.ok, true, k + JSON.stringify(v).slice(0, 200)); assert.deepEqual(JSON.parse(JSON.stringify(v)), S[k], k); }
});
const coefs = (set, e, r, map, tol) => e.forEach((c, i) => { assert.equal(c.name, r[i].name); for (const [ek, rk] of map) if (rk in r[i]) near(c[ek], r[i][rk], tol, `${set} ${c.name} ${ek}`); });
const std = [['estimate', 'estimate'], ['se', 'se'], ['p', 'p'], ['lower', 'lower'], ['upper', 'upper']];

test('8.2 HC0 to HC3 equal statsmodels OLS cov_type HC0 to HC3 (t on n - k)', () => {
  for (const t of ['HC0', 'HC1', 'HC2', 'HC3']) { const k = 'robust_' + t; coefs(k, live[k].coefficients, R[k].coefficients, [...std, ['t', 'stat']], 1e-7); near(live[k].r2, R[k].r2, 1e-9, 'r2'); }
});
test('8.2 CR0 and CR1 equal statsmodels cluster, CR2 equals the Bell-McCaffrey formula (t on G - 1, CR2 on Satterthwaite df)', () => {
  for (const t of ['CR0', 'CR1', 'CR2']) { const k = 'cluster_' + t; coefs(k, live[k].coefficients, R[k].coefficients, [...std, ['t', 'stat'], ['df', 'df']], 1e-6); assert.equal(live[k].nClusters, 8); }
});
test('8.2 refusals: type for the wrong kind, too few clusters give SEs without a P, unknown option', () => {
  assert.equal(A.lm_robust(lmIn, { type: 'CR1' }).reason, 'bad_option');
  assert.equal(A.lm_robust({ ...lmIn, cluster: D.lm.cluster }, { type: 'HC3' }).reason, 'bad_option');
  const few = A.lm_robust({ ...lmIn, cluster: D.lm.cluster.map((c, i) => 'c' + (i % 3)) });
  assert.equal(few.ok, true); assert.ok(few.coefficients.every(c => c.p === null && Number.isFinite(c.se)));
  assert.equal(A.lm_robust(lmIn, { level: 2 }).reason, 'bad_option');
  assert.equal(A.lm_robust(lmIn, { nope: 1 }).reason, 'option_not_taken');
  assert.equal(A.lm_robust({ y: [1, 2, 3, 4], x: { a: [1, 2, 3, 4], b: [2, 4, 6, 8] } }).reason, 'aliased_terms');
  assert.equal(A.lm_robust({ y: [1, 2, 'a', 4], x: { a: [1, 2, 3, 4] } }).reason, 'not_numbers');
  assert.equal(A.lm_robust({ y: D.lm.y, x: { ...D.lm.x, [':']: D.lm.y } }).reason, 'bad_name');
});
test('8.3 weighted least squares equals statsmodels WLS, overall F included', () => {
  const w = live.weighted; coefs('wls', w.coefficients, R.weighted.coefficients, [...std, ['t', 'stat']], 1e-8);
  near(w.sigma, R.weighted.sigma, 1e-9, 'sigma'); near(w.r2, R.weighted.r2, 1e-9, 'r2'); near(w.overall.F, R.weighted.overall.F, 1e-8, 'F'); near(w.overall.p, R.weighted.overall.p, 1e-7, 'F p');
  assert.equal(A.lm_weighted(lmIn).reason, 'columns_missing');
  assert.equal(A.lm_weighted({ ...lmIn, weights: D.lm.weights.map(() => -1) }).reason, 'bad_weights');
});
test('8.5 VIF equals statsmodels variance_inflation_factor and 1 / (1 - R squared); events per predictor by hand', () => {
  live.vif.rows.forEach((r, i) => { near(r.vif, R.vif.rows[i].vif, 1e-9, r.term); near(r.tolerance, R.vif.rows[i].tolerance, 1e-9, r.term + ' tol'); assert.ok(r.vif >= 1); });
  for (const k of ['events', 'nonEvents', 'parameters', 'eventsPerParameter']) near(live.epp[k], R.epp[k], 1e-12, k);
  assert.equal(live.epp.parameters, 4);   // a, g (3 levels = 2), c
  assert.equal(A.vif({ x: { a: [1, 2, 3, 4, 5], b: [2, 4, 6, 8, 10] } }).reason, 'aliased_terms');
  assert.equal(A.vif({ x: { a: [1, 2, 3, 4, 5] } }).reason, 'two_predictors_needed');
  assert.equal(A.vif({ x: { a: [1, 2, 3, 4, 5], b: ['u', 'v', 'u', 'v', 'u'] } }).reason, 'not_numbers');
  assert.equal(A.events_per_predictor({ outcome: [0, 0, 0, 0], x: { a: [1, 2, 3, 4] } }).reason, 'outcome_constant');
  assert.equal(A.events_per_predictor({ outcome: [0, 1, 2, 0], x: { a: [1, 2, 3, 4] } }).reason, 'outcome_not_0_or_1');
});
test('8.7 Firth: estimates, SEs, Wald P, profile penalised-likelihood limits and LR P equal the Heinze and Schemper formulas', () => {
  const m = [['estimate', 'estimate'], ['se', 'se'], ['z', 'stat'], ['pWald', 'p'], ['lower', 'lower'], ['upper', 'upper'], ['pLr', 'pLr'], ['lrChi2', 'lrChi2']];
  coefs('firth', live.firth.coefficients, R.firth.coefficients, m, 1e-6); near(live.firth.penalizedLogLik, R.firth.penalizedLogLik, 1e-9, 'pll'); near(live.firth.logLik, R.firth.logLik, 1e-9, 'll');
  assert.equal(live.firth.separated, false); assert.equal(live.firthSep.separated, true);
  // the separated set: every quantity equals the reference except the profile limits, which the door withholds (null, with a reason)
  // because glm.profile can settle on a local maximum of the penalised likelihood there. No exception to the 1e-6 match for what is given.
  const wanted = ['estimate', 'se', 'z', 'pWald', 'pLr', 'lrChi2'], mm = m.filter(([ek]) => wanted.includes(ek));
  coefs('firthSep', live.firthSep.coefficients, R.firthSep.coefficients, mm, 1e-6);
  live.firthSep.coefficients.forEach(c => { for (const k of ['lower', 'upper', 'oddsRatioLower', 'oddsRatioUpper']) assert.equal(c[k], null, 'separated: ' + k + ' withheld'); });
  assert.equal(live.firthSep.profileLimitsReason, 'separated'); assert.equal(live.firth.profileLimitsReason, undefined);
  near(live.firthSep.penalizedLogLik, R.firthSep.penalizedLogLik, 1e-9, 'sep pll'); near(live.firthSep.logLik, R.firthSep.logLik, 1e-9, 'sep ll');
  assert.equal(A.firth_logistic({ y: [0, 1, 2, 1], x: { a: [1, 2, 3, 4] } }).reason, 'outcome_not_0_or_1');
  assert.equal(A.firth_logistic({ y: [1, 1, 1, 1], x: { a: [1, 2, 3, 4] } }).reason, 'outcome_constant');
});
test('8.9 multinomial logit equals statsmodels MNLogit (coefficients, SEs, z, P, Wald limits, log-likelihood, AIC)', () => {
  live.multi.rows.forEach((e, i) => { const r = R.multi.rows[i]; assert.equal(e.outcome, r.outcome); assert.equal(e.name, r.name);
    for (const [a, b] of [['estimate', 'estimate'], ['se', 'se'], ['z', 'stat'], ['p', 'p'], ['lower', 'lower'], ['upper', 'upper']]) near(e[a], r[b], 1e-6, `${e.outcome}:${e.name} ${a}`);
    near(e.relativeRiskRatio, Math.exp(r.estimate), 1e-6, 'rrr'); });
  near(live.multi.logLik, R.multi.logLik, 1e-9, 'll'); near(live.multi.aic, R.multi.aic, 1e-9, 'aic'); near(live.multi.logLikNull, R.multi.llnull, 1e-9, 'null');
  assert.equal(live.multi.reference, 'low'); assert.deepEqual(live.multi.categories, ['high', 'low', 'mid']);
  assert.equal(A.multinomial_logistic({ y: ['a', 'b', 'a', 'b', 'a', 'b'], x: { x: [1, 2, 3, 4, 5, 6] } }).reason, 'three_categories_needed');
  assert.equal(A.multinomial_logistic(D.multi, { reference: 'zzz' }).reason, 'bad_option');
});
test('8.12 binomial, quasi-binomial, Gamma and inverse Gaussian equal statsmodels GLM (inverse Gaussian with inverse-squared link: SciPy deviance route)', () => {
  for (const k of ['binomial', 'quasibinomial', 'gamma', 'gammaInverse', 'inversegaussian', 'inversegaussianLog']) {
    const e = live[k]; coefs(k, e.coefficients, R[k].coefficients, [...std, [e.statisticType, 'stat']], 1e-6);
    for (const q of ['dispersion', 'deviance', 'nullDeviance', 'dfResidual']) near(e[q], R[k][q], 1e-6, k + ' ' + q);
    if (R[k].logLik !== null) { near(e.logLik, R[k].logLik, 1e-6, k + ' logLik'); near(e.aic, R[k].aic, 1e-6, k + ' aic'); }
  }
  assert.equal(live.binomial.statisticType, 'z'); assert.equal(live.quasibinomial.statisticType, 't'); assert.equal(live.quasibinomial.logLik, null);
  assert.ok(live.quasibinomial.dispersion > 1);
  assert.equal(A.glm_family(D.binom, { family: 'nope' }).reason, 'bad_option');
  assert.equal(A.glm_family(D.gam, { family: 'gamma', link: 'logit' }).reason, 'bad_option');
  assert.equal(A.glm_family({ ...D.binom, y: D.binom.y.map(v => v + 100) }, { family: 'binomial' }).reason, 'bad_counts');
  assert.equal(A.glm_family({ y: [1, 0, 2, 3], x: { a: [1, 2, 3, 4] } }, { family: 'gamma' }).reason, 'outcome_not_positive');
  assert.equal(A.glm_family(D.gam).reason, 'bad_option');   // the family must be named
});
