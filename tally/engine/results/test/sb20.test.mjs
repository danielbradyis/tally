// Statistics batch 20 (9 Dec 2026): generalised linear mixed models (7.13), MAIHDA (7.16), on-farm trials (7.20), the
// multi-factor-as-one-way warning (3.5) and the by-unit averaging check (7.17).
// References: refs-sb20.json, made by make_refs_sb20.py (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0) from the published
// formulas, on tally/docs/jobs/stats-batch-20-2026-12-09/data-sb20.json. The engine's answers were saved there first
// (engine-answers-sb20.json, commit 41b24a2db) before any reference was written. Tolerances (proposal-A, mixed models):
// estimates 1e-4 relative, SEs 1e-3 relative, log-likelihoods 1e-6 absolute where the brief asks it.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb20.json', import.meta.url), 'utf8'));
const D = JSON.parse(readFileSync(new URL('../../../docs/jobs/stats-batch-20-2026-12-09/data-sb20.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.abs(want), `${what}: ${got} vs ${want}`);
const abs = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);
const A = await load();
const timed = f => { const t = Date.now(); const r = f(); return [r, Date.now() - t]; };

function sameFit(r, w, what, { ll = 1e-6, est = 1e-4, se = 1e-3, sd = 1e-4 } = {}) {
  assert.equal(r.ok, true, `${what}: ${r.reason}`);
  abs(r.logLik, w.logLik, ll, what + ' logLik');
  r.fixed.forEach((f, j) => { near(f.estimate, w.beta[j], est, `${what} b${j}`); rel(f.se, w.se[j], se, `${what} se${j}`); });
  r.varcomp.forEach((v, k) => {
    if (Array.isArray(w.sd[k])) { rel(v.sd[0], w.sd[k][0], sd, what + ' sd0'); rel(v.sd[1], w.sd[k][1], sd, what + ' sd1'); near(v.correlation, w.sd[k][2], est * 10, what + ' corr'); }
    else rel(v.sd, w.sd[k], sd, `${what} sd${k}`);
  });
  if (w.theta !== undefined) rel(r.theta, w.theta, sd * 10, what + ' theta');
  assert.equal(r.parameters, w.k);
  abs(r.aic, -2 * w.logLik + 2 * w.k, 2 * ll, what + ' AIC');
}

// 7.13: adaptive Gauss-Hermite with 25 nodes against the exact marginal likelihood (scipy quad per cluster, maximised by BFGS);
// Laplace against Laplace from the formula (dense joint mode over all random effects, scipy densities).
test('7.13 glmm: AGQ 25 equals the exact marginal likelihood (quad) and Laplace equals the Laplace formula, poisson, binomial, negative binomial', () => {
  for (const [key, family] of [['pois', 'poisson'], ['binom', 'binomial'], ['negbin', 'negative_binomial']]) {
    sameFit(A.glmm(D[key], { family, nAGQ: 25 }), REF.glmm[key].exact, key + ' agq25');
    sameFit(A.glmm(D[key], { family }), REF.glmm[key].laplace, key + ' laplace');
  }
});
test('7.13 glmm: crossed, nested and random-slope models equal the Laplace formula', () => {
  for (const key of ['crossed', 'nested', 'slope']) sameFit(A.glmm(D[key]), REF.glmm[key].laplace, key);
  const r = A.glmm(D.slope);
  assert.ok(r.varcomp[0].correlation > -1 && r.varcomp[0].correlation < 1);
  assert.equal(A.glmm(D.nested).groups[1].levels, 24);
});
test('7.13 glmm: a variance at zero gives the GLM (statsmodels) and is flagged singular', () => {
  const r = A.glmm(D.zero), w = REF.glmm.zero;
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.convergence.singular, true); assert.equal(r.varcomp[0].variance, 0); assert.equal(r.varcomp[0].zero, true);
  assert.ok(w.laplaceSdMax < 1e-4, 'the reference maximum is at sd 0');
  abs(r.logLik, w.glm.logLik, 1e-8, 'logLik'); abs(r.logLik, w.laplaceAtMax, 1e-8, 'Laplace at its bounded maximum');
  r.fixed.forEach((f, j) => { near(f.estimate, w.glm.beta[j], 1e-6, 'b' + j); rel(f.se, w.glm.se[j], 1e-4, 'se' + j); });
});
test('7.13 glmm: Wald rows, overdispersion check and convergence flags', () => {
  const r = A.glmm(D.pois);
  for (const f of r.fixed) {
    near(f.z, f.estimate / f.se, 1e-12, 'z'); near(f.ci[0], f.estimate - 1.959963984540054 * f.se, 1e-9, 'lower');
    near(f.ratio, Math.exp(f.estimate), 1e-12, 'ratio');
  }
  const o = r.overdispersion;
  assert.equal(o.df, D.pois.y.length - 3); near(o.ratio, o.pearsonChi2 / o.df, 1e-12, 'ratio');
  assert.ok(o.p > 0 && o.p < 1);
  assert.equal(r.convergence.converged, true); assert.equal(r.convergence.hessianPositive, true); assert.ok(r.convergence.gradientMax < 1e-3);
  assert.equal(A.glmm(D.binom, { family: 'binomial' }).overdispersion, undefined);
  // the AGQ log-likelihood rises to the exact one as nodes are added, and nAGQ 1 is Laplace
  const l1 = A.glmm(D.pois, { nAGQ: 1 }).logLik, l9 = A.glmm(D.pois, { nAGQ: 9 }).logLik;
  abs(l9, REF.glmm.pois.exact.logLik, 1e-4, 'nAGQ 9');
  assert.ok(Math.abs(l1 - REF.glmm.pois.exact.logLik) > Math.abs(l9 - REF.glmm.pois.exact.logLik));
});
test('7.13 glmm: bad input fails safely with a reason code', () => {
  const base = { y: [1, 2, 0, 3, 1, 2, 4, 2, 1], groups: { g: ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c'] } };
  assert.equal(A.glmm(base).ok, true);
  const r = (input, opt) => A.glmm(input, opt).reason;
  assert.equal(r({ ...base, y: [1, 2, NaN, 3, 1, 2, 4, 2, 1] }), 'missing_values');
  assert.equal(r({ ...base, y: [1, 2, Infinity, 3, 1, 2, 4, 2, 1] }), 'values_not_numbers');
  assert.equal(r({ ...base, y: [] }), 'values_missing');
  assert.equal(r({ ...base, y: [1, 2, 3] }), 'lengths_differ');
  assert.equal(r({ ...base, y: [1, 2, 0.5, 3, 1, 2, 4, 2, 1] }), 'counts_not_whole');
  assert.equal(r({ ...base, y: [0, 0, 0, 0, 0, 0, 0, 0, 0] }), 'all_zero_counts');
  assert.equal(r({ ...base, groups: { g: ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'd'] } }), 'group_with_one_row');
  assert.equal(r({ ...base, groups: { g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b'] } }), 'too_few_levels');
  assert.equal(r({ ...base, x: { v: [0.1, 0.3 - 0.2, 0.1, 0.1, 0.3 - 0.2, 0.1, 0.1, 0.1, 0.3 - 0.2] } }), 'constant_column');
  assert.equal(r({ ...base, groups: { g: [0.1, 0.1, 0.1, 0.3 - 0.2, 0.3 - 0.2, 0.3 - 0.2, 2, 2, 2] } }), 'labels_tie_by_rounding');
  assert.equal(r(base, { family: 'gaussian' }), 'bad_family');
  assert.equal(r(base, { nAGQ: 26 }), 'bad_nagq');
  assert.equal(r({ ...base, groups: { g: base.groups.g, h: ['x', 'y', 'z', 'x', 'y', 'z', 'x', 'y', 'z'] } }, { nAGQ: 5 }), 'agq_needs_one_random_intercept');
  assert.equal(r({ ...base, slope: 'nope' }), 'bad_slope');
  assert.equal(r(base, { family: 'binomial' }), 'successes_above_trials');
  // perfect separation: x splits the outcome exactly
  const sep = { y: [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 1], x: { x: [1, 2, 3, 7, 8, 9, 1, 2, 8, 9, 3, 7] }, groups: { g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c'] } };
  assert.equal(r(sep, { family: 'binomial' }), 'perfect_separation');
  assert.equal(r({ ...sep, y: sep.y.map(() => 1) }, { family: 'binomial' }), 'no_variation');
  // a factor level with every count zero
  assert.equal(r({ ...base, factors: { f: ['p', 'q', 'r', 'p', 'q', 'r', 'p', 'q', 'r'] }, y: [0, 2, 1, 0, 3, 2, 0, 1, 4] }), 'level_all_zero');
  for (const bad of [null, 5, 'x', [], { y: 'x' }]) assert.equal(A.glmm(bad).ok, false);
});
test('7.13 glmm: the work cap refuses before fitting and the slowest allowed case runs in under 3 s', () => {
  let z = 5; const u = () => { z = (Math.imul(z, 1103515245) + 12345) >>> 0; return z / 4294967296; };
  const nrm = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
  const pois = mu => { const L = Math.exp(-mu); let k = 0, p = 1; do { k++; p *= u(); } while (p > L); return k - 1; };
  const make = (J, nj, p) => { const y = [], g = [], x = {}; for (let k = 0; k < p; k++) x['x' + k] = [];
    for (let j = 0; j < J; j++) { const b = 0.5 * nrm(); for (let i = 0; i < nj; i++) { let e = 0.3 + b; for (let k = 0; k < p; k++) { const v = nrm(); x['x' + k].push(v); e += 0.1 * v; } y.push(pois(Math.exp(e))); g.push('g' + j); } }
    return { y, x, groups: { g } }; };
  const big = make(400, 50, 6);
  const [r1, t1] = timed(() => A.glmm(big));
  assert.equal(r1.reason, 'too_much_work'); assert.ok(t1 < 1000, `refused in ${t1} ms`);
  assert.equal(A.glmm(make(200, 50, 4), { nAGQ: 25 }).reason, 'too_much_work');
  const [r2, t2] = timed(() => A.glmm(make(175, 50, 6)));   // 8750 rows, 175 clusters, 7 fixed columns: just under the cap
  assert.equal(r2.ok, true, r2.reason);
  assert.ok(t2 < 3000, `slowest allowed glmm took ${t2} ms`);
  console.log(`# slowest allowed glmm: ${t2} ms`);
});

// 7.16 MAIHDA
function sameMaihda(r, w, what, binary) {
  assert.equal(r.ok, true, r.reason);
  for (const m of ['null', 'main']) {
    const e = r.models[m], f = w[m];
    e.fixed.forEach((x, j) => { near(x.estimate, f.beta[j], 1e-4, `${what} ${m} b${j}`); rel(x.se, f.se[j], 1e-3, `${what} ${m} se${j}`); });
    rel(e.stratumVariance, f.s2u, 1e-4, `${what} ${m} s2u`); rel(e.vpc, f.vpc, 1e-4, `${what} ${m} vpc`);
    if (binary) abs(e.logLik, f.logLik, 1e-6, `${what} ${m} logLik`); else abs(e.logLik, f.logLik, 1e-6, `${what} ${m} REML logLik`);
    e.strata.forEach((s, j) => {
      near(s.predicted, f.rows[j].predicted, 1e-4, `${what} ${m} pred${j}`); rel(s.se, f.rows[j].se, 1e-3, `${what} ${m} se${j}`);
      rel(s.stratumEffectSe, f.rows[j].effectSe, 1e-3, `${what} ${m} effect se${j}`);
    });
    if (binary) abs(e.auc, f.auc, 1e-12, `${what} ${m} AUC`);
  }
  rel(r.pcv, w.pcv, 1e-3, what + ' PCV');
}
test('7.16 maihda: continuous outcome equals statsmodels MixedLM (REML) and the mixed-model equations', () => {
  const r = A.maihda(D.maihdaCont);
  sameMaihda(r, REF.maihda.cont, 'cont', false);
  assert.equal(r.outcome, 'continuous'); assert.equal(r.strata, 18);
  near(r.models.null.vpc, r.models.null.stratumVariance / (r.models.null.stratumVariance + r.models.null.residualVariance), 1e-12, 'vpc');
});
test('7.16 maihda: binary outcome equals the Laplace formula, latent VPC with pi^2/3, and AUC (scipy)', () => {
  const r = A.maihda(D.maihdaBin);
  sameMaihda(r, REF.maihda.bin, 'bin', true);
  assert.equal(r.outcome, 'binary'); assert.equal(r.vpcScale, 'latent_pi2_over_3');
  const s = r.models.null.strata[0];
  near(s.probability, 1 / (1 + Math.exp(-s.predicted)), 1e-12, 'probability');
});
test('7.16 maihda: refusals and work cap', () => {
  const y = [1.2, 2.3, 3.1, 2.2, 1.9, 2.8, 3.3, 2.4, 2.0], a = ['p', 'p', 'p', 'q', 'q', 'q', 'p', 'q', 'p'], b = ['u', 'v', 'w', 'u', 'v', 'w', 'u', 'v', 'w'];
  assert.equal(A.maihda({ y, strata: { a, b } }).ok, true);
  assert.equal(A.maihda({ y: y.map(() => 0.1), strata: { a, b } }).reason, 'no_spread');
  assert.equal(A.maihda({ y: y.map((v, i) => (i % 2 ? 0.1 : 0.3 - 0.2)), strata: { a, b } }).reason, 'no_spread');
  assert.equal(A.maihda({ y, strata: { a, b } }, { outcome: 'binary' }).reason, 'outcome_not_binary');
  assert.equal(A.maihda({ y }).reason, 'strata_needed');
  assert.equal(A.maihda({ y: [], strata: { a: [] } }).reason, 'values_missing');
  assert.equal(A.maihda({ y, strata: { a: a.map(() => 'p') } }).reason, 'constant_column');
  assert.equal(A.maihda({ y, strata: { a } }).reason, 'too_few_strata');
  assert.equal(A.maihda({ y: [...y.slice(0, 8), NaN], strata: { a, b } }).reason, 'missing_values');
  let z = 3; const u = () => { z = (Math.imul(z, 1103515245) + 12345) >>> 0; return z / 4294967296; };
  const n = 7000, s = { a: [], b: [], c: [] }, yy = [];
  for (let i = 0; i < n; i++) { s.a.push('a' + Math.floor(u() * 5)); s.b.push('b' + Math.floor(u() * 6)); s.c.push('c' + Math.floor(u() * 4)); yy.push(u() < 0.4 ? 1 : 0); }
  assert.equal(A.maihda({ y: yy, strata: s }).reason, 'too_much_work');
  const m = 2000;
  const [r, t] = timed(() => A.maihda({ y: yy.slice(0, m), strata: { a: s.a.slice(0, m), b: s.b.slice(0, m), c: s.c.slice(0, m) } }));
  assert.equal(r.ok, true, r.reason); assert.ok(t < 3000, `binary MAIHDA took ${t} ms`);
  console.log(`# binary maihda, 2000 rows, 120 strata: ${t} ms`);
});

// 7.20 on-farm trials
test('7.20 on_farm_trial: replicated farms equal statsmodels MixedLM with a treatment-by-farm component (REML)', () => {
  const r = A.on_farm_trial(D.farmRep, { control: 'control' }), w = REF.onfarm.rep;
  assert.equal(r.ok, true, r.reason); assert.equal(r.model, 'farm_and_treatment_by_farm_random');
  rel(r.variances.farm, w.s2f, 1e-4, 's2f'); rel(r.variances.treatmentByFarm, w.s2tf, 1e-4, 's2tf'); rel(r.variances.residual, w.s2e, 1e-4, 's2e');
  r.effects.forEach((e, k) => {
    const f = w.effects[k];
    assert.equal(e.treatment, f.treatment);
    near(e.estimate, f.estimate, 1e-4, 'd'); rel(e.se, f.se, 1e-3, 'se'); abs(e.df, f.df, 1e-6, 'df');
    near(e.ci[0], f.ci[0], 1e-3, 'lower'); near(e.predictionInterval[0], f.pi[0], 1e-3, 'PI lower'); near(e.predictionInterval[1], f.pi[1], 1e-3, 'PI upper');
    near(e.probabilityPositive, f.plug, 1e-3, 'plug-in probability'); near(e.predictiveProbability, f.predictive, 1e-3, 'predictive probability');
    e.farms.forEach((x, j) => near(x.predicted, f.farms[j].predicted, 1e-4, 'farm effect ' + j));
  });
});
test('7.20 on_farm_trial: one plot per farm and treatment equals the paired analysis of farm differences', () => {
  const r = A.on_farm_trial(D.farmPair, { control: 'standard' }), w = REF.onfarm.pair, e = r.effects[0];
  assert.equal(r.ok, true, r.reason); assert.equal(r.heterogeneity, 'includes_plot_error');
  near(e.estimate, w.estimate, 1e-8, 'd'); rel(e.se, w.se, 1e-6, 'se'); abs(e.df, w.df, 1e-6, 'df'); rel(e.p, w.p, 1e-6, 'P');
  near(e.predictionInterval[0], w.pi[0], 1e-6, 'PI lower'); near(e.predictionInterval[1], w.pi[1], 1e-6, 'PI upper');
  near(e.probabilityPositive, w.plug, 1e-6, 'plug-in'); near(e.predictiveProbability, w.predictive, 1e-6, 'predictive');
  const order = [...new Set(D.farmPair.farm)];   // the reference lists farms in order of appearance
  e.farms.forEach(x => near(x.observed, w.observed[order.indexOf(x.farm)], 1e-10, 'observed difference ' + x.farm));
  const lower = A.on_farm_trial(D.farmPair, { control: 'standard', better: 'lower' }).effects[0];
  near(lower.predictiveProbability, 1 - w.predictive, 1e-6, 'lower is better');
});
test('7.20 on_farm_trial: refusals and work cap', () => {
  const q = { y: [5.1, 5.9, 4.2, 4.8, 6.0, 6.9], treatment: ['c', 't', 'c', 't', 'c', 't'], farm: ['a', 'a', 'b', 'b', 'c', 'c'] };
  assert.equal(A.on_farm_trial(q).ok, true);
  assert.equal(A.on_farm_trial({ ...q, farm: ['a', 'a', 'b', 'b', 'c', 'd'] }).reason, 'farm_with_one_row');
  assert.equal(A.on_farm_trial({ ...q, farm: ['a', 'a', 'a', 'b', 'b', 'b'] }).reason, 'too_few_farms');
  assert.equal(A.on_farm_trial({ ...q, y: q.y.map(() => 0.3 - 0.2) }).reason, 'no_spread');
  assert.equal(A.on_farm_trial({ ...q, y: q.y.map((v, i) => (i % 2 ? 0.1 : 0.3 - 0.2)) }).reason, 'no_spread');
  assert.equal(A.on_farm_trial({ ...q, y: [5.1, 5.9, 4.2, NaN, 6.0, 6.9] }).reason, 'missing_values');
  assert.equal(A.on_farm_trial({ ...q, y: [5.1, 5.9, 4.2, Infinity, 6.0, 6.9] }).reason, 'values_not_numbers');
  assert.equal(A.on_farm_trial(q, { control: 'z' }).reason, 'bad_control');
  assert.equal(A.on_farm_trial({ y: [], treatment: [], farm: [] }).reason, 'values_missing');
  assert.equal(A.on_farm_trial({ ...q, treatment: q.treatment.map(() => 'c') }).reason, 'too_few_treatments');
  let z = 5; const u = () => { z = (Math.imul(z, 1103515245) + 12345) >>> 0; return z / 4294967296; };
  const make = nf => { const y = [], treatment = [], farm = []; for (let f = 0; f < nf; f++) { const bf = u(); for (let t = 0; t < 3; t++) { const bt = 0.3 * u(); for (let k = 0; k < 2; k++) { y.push(5 + t * 0.2 + bf + bt + 0.3 * u()); treatment.push('t' + t); farm.push('f' + f); } } } return { y, treatment, farm }; };
  assert.equal(A.on_farm_trial(make(140)).reason, 'too_much_work');
  const [r, t] = timed(() => A.on_farm_trial(make(124)));
  assert.equal(r.ok, true, r.reason); assert.ok(t < 3000, `on-farm took ${t} ms`);
  console.log(`# slowest allowed on_farm_trial (124 farms, 3 treatments, 2 plots): ${t} ms`);
});

// 3.5: clear, ambiguous and negative cases
test('3.5 one_way_factorial_check: crossed labels, an unwritten level, a second factor column, and negatives', () => {
  const c = g => A.one_way_factorial_check(g);
  let r = c(['WT-ctrl', 'WT-drug', 'KO-ctrl', 'KO-drug']);
  assert.equal(r.warning, 'multi_factor_as_one_way'); assert.equal(r.crossing, 'full');
  assert.deepEqual(r.factors.map(f => f.levels), [['KO', 'WT'], ['ctrl', 'drug']]);
  r = c({ groups: ['WT_0mg', 'WT_5mg', 'WT_10mg', 'KO_0mg', 'KO_5mg'] });
  assert.equal(r.warning, 'multi_factor_as_one_way'); assert.equal(r.crossing, 'partial');
  assert.equal(c(['male 24h', 'male 48h', 'female 24h', 'female 48h', 'male 24h']).warning, 'multi_factor_as_one_way');
  // ambiguous
  assert.equal(c(['WT', 'KO', 'WT-drug', 'KO-drug']).warning, 'possible_multi_factor');
  assert.equal(c(['IL-6', 'IL-10', 'TNF-a']).warning, 'possible_multi_factor');
  // negative
  for (const g of [['control', 'drugA', 'drugB'], ['drug-A', 'drug-B', 'drug-C'], ['day 1', 'day 2', 'day 3'], [1, 2, 3], ['a']]) assert.equal(c(g).warning, null, String(g));
  // a second factor column: crossed, aliased, covariate
  r = c({ groups: ['WT', 'WT', 'KO', 'KO', 'WT', 'KO'], columns: { drug: ['no', 'yes', 'no', 'yes', 'yes', 'no'], cage: [1, 1, 2, 2, 1, 2], weight: [20.1, 21.3, 19.8, 22.4, 20.7, 21.9] } });
  assert.equal(r.warning, 'second_factor_column');
  assert.deepEqual(r.columns.map(x => x.status), ['second_factor_column', 'aliased_with_group', 'varies_within_group_not_crossed']);
  r = c({ groups: Array.from({ length: 24 }, (_, i) => (i < 12 ? 'A' : 'B')), columns: { dose: Array.from({ length: 24 }, (_, i) => i * 0.37) } });
  assert.equal(r.warning, null); assert.equal(r.columns[0].status, 'covariate_column');
  // bad input
  assert.equal(c([]).ok, true);
  assert.equal(c(['a', null]).reason, 'missing_values');
  assert.equal(c([0.1, 0.3 - 0.2]).reason, 'labels_tie_by_rounding');
  assert.equal(c({ groups: ['a', 'b'], columns: { x: ['u'] } }).reason, 'lengths_differ');
  assert.equal(c(5).reason, 'values_missing');
});

// 7.17: by-unit averaging
test('7.17 unit_averaging_check: refusals for rows used as independent and for averaging over a within-unit factor; warnings and counts', () => {
  const v = (q, o) => A.unit_averaging_check(q, o);
  const unit = ['m1', 'm1', 'm1', 'm2', 'm2', 'm2', 'm3', 'm3', 'm3', 'm4', 'm4', 'm4'], group = ['a', 'a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b', 'b'];
  let r = v({ unit, group });
  assert.equal(r.ok, false); assert.equal(r.reason, 'repeated_rows_treated_as_independent'); assert.equal(r.unitsWithRepeats, 4);
  assert.deepEqual(r.summary, { units: 4, rows: 12, min: 3, median: 3, max: 3 });
  r = v({ unit, group }, { plan: 'average' });
  assert.equal(r.ok, true); assert.equal(r.code, 'averaging_valid'); assert.deepEqual(r.perUnit[0], { unit: 'm1', rows: 3, groups: ['a'] });
  r = v({ unit: unit.slice(0, 11), group: group.slice(0, 11) }, { plan: 'average' });
  assert.equal(r.code, 'averaging_unequal_counts'); assert.equal(r.summary.min, 2);
  r = v({ unit, group, within: { time: [1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3] } }, { plan: 'average' });
  assert.deepEqual(r.warnings, ['averaging_discards_within_unit_variable']); assert.deepEqual(r.discarded, ['time']);
  r = v({ unit, group: ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'b'] }, { plan: 'average' });
  assert.equal(r.reason, 'averaging_across_within_unit_factor'); assert.equal(r.unitsWithSeveralGroups, 4);
  assert.equal(v({ unit: ['a', 'b', 'c'], group: ['x', 'y', 'x'] }).code, 'one_row_per_unit');
  assert.equal(v({ unit, group }, { plan: 'mean' }).reason, 'bad_plan');
  assert.equal(v({ unit: ['a', null] }).reason, 'missing_values');
  assert.equal(v({ unit, group: ['a'] }).reason, 'lengths_differ');
  assert.equal(v({}).reason, 'values_missing');
  const big = Array.from({ length: 200000 }, (_, i) => 'u' + (i >> 1));
  const [rb, t] = timed(() => v({ unit: big, group: big.map((_, i) => (i % 4 < 2 ? 'a' : 'b')) }, { plan: 'average' }));
  assert.equal(rb.code, 'averaging_valid'); assert.equal(rb.perUnit.length, 1000); assert.equal(rb.listed, false); assert.ok(t < 3000, `${t} ms`);
});

// Fix round 1 (9 Dec 2026): review findings of batch 20.
function slopeData(n, J, slopeSd, nb, seed) {
  let z = seed; const u = () => { z = (Math.imul(z, 1103515245) + 12345) >>> 0; return z / 4294967296; };
  const nrm = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
  const pois = mu => { if (mu > 30) return Math.max(0, Math.round(mu + Math.sqrt(mu) * nrm())); const L = Math.exp(-mu); let k = 0, p = 1; do { k++; p *= u(); } while (p > L); return k - 1; };
  const gam2 = () => (-Math.log(u() + 1e-12) - Math.log(u() + 1e-12)) / 2;
  const b0 = [], b1 = []; for (let j = 0; j < J; j++) { b0.push(0.4 * nrm()); b1.push(slopeSd * nrm()); }
  const y = [], g = [], x = [];
  for (let i = 0; i < n; i++) { const j = i % J, v = nrm(); y.push(pois(Math.exp(0.5 + 0.3 * v + b0[j] + b1[j] * v) * (nb ? gam2() : 1))); g.push('g' + j); x.push(v); }
  return { y, x: { x }, groups: { g }, slope: 'x' };
}
test('fix 1: glmm random slope and negative binomial work is weighted; the reviewed slow cases are refused at once, the largest allowed run in under 3 s', () => {
  for (const [n, J, sd, fam, seed] of [[2000, 700, 0.4, 'negative_binomial', 1], [1200, 600, 0.4, 'negative_binomial', 2], [2000, 700, 0, 'negative_binomial', 3], [2000, 700, 0.4, 'poisson', 4]]) {
    const d = slopeData(n, J, sd, fam === 'negative_binomial', seed);
    const [r, t] = timed(() => A.glmm(d, { family: fam }));
    assert.equal(r.reason, 'too_much_work', `${fam} ${n}/${J}`); assert.ok(t < 200, `${fam} ${n}/${J} refused in ${t} ms`);
  }
  for (const [n, J, sd, fam, seed] of [[1000, 285, 0.4, 'poisson', 5], [1000, 285, 0, 'poisson', 6], [1000, 145, 0.4, 'negative_binomial', 7], [1000, 145, 0, 'negative_binomial', 8]]) {
    const d = slopeData(n, J, sd, fam === 'negative_binomial', seed);
    const [r, t] = timed(() => A.glmm(d, { family: fam }));
    assert.ok(r.ok || r.reason === 'slope_variance_singular', `${fam} ${n}/${J}: ${r.reason}`);
    assert.ok(t < 3000, `${fam} slope ${n}/${J} took ${t} ms`);
    console.log(`# glmm slope ${fam} ${n} rows ${J} clusters slope sd ${sd}: ${r.ok ? 'fitted' : r.reason} in ${t} ms`);
  }
});
test('fix 1: binary MAIHDA with 10 x 10 strata runs at ordinary sizes in under 3 s and refuses larger ones', () => {
  const make = n => { let z = 11; const u = () => { z = (Math.imul(z, 1103515245) + 12345) >>> 0; return z / 4294967296; };
    const s = { a: [], b: [] }, y = [];
    for (let i = 0; i < n; i++) { const a = Math.floor(u() * 10); s.a.push('a' + a); s.b.push('b' + Math.floor(u() * 10)); y.push(u() < 0.25 + 0.03 * a ? 1 : 0); }
    return { y, strata: s }; };
  const [r, t] = timed(() => A.maihda(make(2500)));
  assert.equal(r.ok, true, r.reason); assert.ok(t < 3000, `binary MAIHDA 2500 rows took ${t} ms`);
  console.log(`# binary maihda, 2500 rows, 100 strata: ${t} ms`);
  assert.equal(A.maihda(make(1800)).ok, true);
  assert.equal(A.maihda(make(4000)).reason, 'too_much_work');
});
test('fix 1: engine reasons reach results as the module codes, without hyphens', async () => {
  const { engineRefusal } = await import('../sb20kit.mjs');
  assert.deepEqual(engineRefusal('no-df'), { reason: 'df_not_available', engineReason: 'no_df' });
  assert.deepEqual(engineRefusal('random-term-not-identified'), { reason: 'variance_not_identified', engineReason: 'random_term_not_identified' });
  assert.deepEqual(engineRefusal('hessian_not_positive_definite'), { reason: 'hessian_not_positive_definite', engineReason: 'hessian_not_positive_definite' });
  assert.deepEqual(engineRefusal('no-convergence'), { reason: 'model_not_fitted', engineReason: 'no_convergence' });
});
test('fix 1: on-farm shrunken farm effects are looked up by level, not by the label "farm:treatment"', () => {
  let z = 3; const u = () => { z = (Math.imul(z, 1103515245) + 12345) >>> 0; return z / 4294967296; };
  const y = [], farm = [], treatment = [];
  for (const f of ['a', 'a:b', 'q', 'r']) for (const t of ['c', 'b:c']) { const bt = 3 * u(); for (let k = 0; k < 2; k++) { y.push(5 + bt + u()); farm.push(f); treatment.push(t); } }
  const r1 = A.on_farm_trial({ y, treatment, farm }), r2 = A.on_farm_trial({ y, treatment: treatment.map(s => s.replace(':', '_')), farm: farm.map(s => s.replace(':', '_')) });
  assert.equal(r1.ok, true, r1.reason); assert.equal(r2.ok, true, r2.reason);
  const p1 = r1.effects[0].farms.map(x => x.predicted), p2 = r2.effects[0].farms.map(x => x.predicted);
  assert.equal(new Set(p1.map(v => v.toFixed(6))).size, 4, 'farm effects differ: ' + p1);
  p1.forEach((v, j) => abs(v, p2[j], 1e-9, 'farm effect ' + j));
  assert.equal(r1.effects[0].predictive_df, 'kr_of_mean_contrast_approximate');
  assert.equal(A.on_farm_trial(D.farmPair, { control: 'standard' }).effects[0].predictive_df, null);
});
test('fix 1: one_way_factorial_check keeps numbers with units, dates and clock times whole', () => {
  const c = g => A.one_way_factorial_check(g).warning;
  for (const g of [['1.0 mM', '1.5 mM', '2.0 mM', '2.5 mM'], ['10:00', '10:30', '11:00', '11:30'], ['2024-01-05', '2024-01-12', '2024-02-05', '2024-02-12'],
    ['1 h', '2 h', '1 d', '2 d'], ['0.5', '1.0', '1.5', '2.0'], ['day-1', 'day-2'], ['high-dose', 'low-dose'], ['Mary-Jane'], ['A1', 'A2', 'B1', 'B2']]) assert.equal(c(g), null, String(g));
  assert.equal(c(['WT-drug', 'WT-ctrl', 'KO-drug', 'KO-ctrl']), 'multi_factor_as_one_way');
  assert.equal(c(['WT 1 h', 'WT 2 h', 'KO 1 h', 'KO 2 h']), 'multi_factor_as_one_way');
  assert.equal(c({ groups: ['1.0 mM', '1.0 mM', '2.0 mM', '2.0 mM'], columns: { drug: ['no', 'yes', 'no', 'yes'] } }), 'second_factor_column');
});
test('fix 1: the design checks refuse above 2e5 rows before any work and run in under 3 s at the cap', () => {
  const N = 200000, units = Array.from({ length: N }, (_, i) => 'u' + i), grp = units.map((_, i) => (i % 2 ? 'a' : 'b'));
  let [r, t] = timed(() => A.unit_averaging_check({ unit: units, group: grp }, { plan: 'average' }));
  assert.equal(r.code, 'one_row_per_unit'); assert.ok(t < 3000, `unit_averaging_check at the cap took ${t} ms`);
  console.log(`# unit_averaging_check, 2e5 distinct units: ${t} ms`);
  [r, t] = timed(() => A.unit_averaging_check({ unit: [...units, 'x'], group: [...grp, 'a'] }));
  assert.equal(r.reason, 'too_large'); assert.ok(t < 200, `refused in ${t} ms`);
  [r, t] = timed(() => A.one_way_factorial_check(units.map(s => s + '-' + (s.length % 3) + 'x')));
  assert.equal(r.ok, true); assert.ok(t < 3000, `one_way_factorial_check at the cap took ${t} ms`);
  console.log(`# one_way_factorial_check, 2e5 distinct labels: ${t} ms`);
  assert.equal(A.one_way_factorial_check([...units, 'x']).reason, 'too_large');
  assert.equal(A.unit_averaging_check({ unit: [] }).reason, 'values_missing');
});
test('manager fix (round 2 science): every date form and compound durations stay whole; true crossings still warn', () => {
  const c = g => A.one_way_factorial_check(g).warning;
  for (const g of [['05/01/2024', '12/01/2024', '05/02/2024', '12/02/2024'], ['2024/01/05', '2024/01/12', '2024/02/05', '2024/02/12'],
    ['05-01-2024', '12-01-2024', '05-02-2024', '12-02-2024'], ['05.01.2024', '12.01.2024', '05.02.2024', '12.02.2024'],
    ['5-Jan-2024', '12-Jan-2024', '5-Feb-2024', '12-Feb-2024'], ['Jan 5', 'Jan 12', 'Feb 5', 'Feb 12'],
    ['5 January 2024', '12 January 2024', '5 February 2024', '12 February 2024'],
    ['1 h 30 min', '1 h 0 min', '2 h 30 min', '2 h 0 min']]) assert.equal(c(g), null, String(g));
  assert.equal(c(['WT-drug', 'WT-ctrl', 'KO-drug', 'KO-ctrl']), 'multi_factor_as_one_way');
  assert.equal(c(['Male 1 h', 'Male 2 h', 'Female 1 h', 'Female 2 h']), 'multi_factor_as_one_way');
  assert.equal(c(['WT 10 mM', 'WT 20 mM', 'KO 10 mM', 'KO 20 mM']), 'multi_factor_as_one_way');
  // no catastrophic backtracking on long digit and separator runs at the row cap
  const long = Array.from({ length: 2000 }, (_, i) => '1:2.3/4-'.repeat(500) + i);
  const t0 = performance.now(); A.one_way_factorial_check(long); assert.ok(performance.now() - t0 < 3000);
});
test('safety fix (round 3): dose plus time labels warn again; only durations in descending time units stay whole', () => {
  const c = g => A.one_way_factorial_check(g).warning;
  for (const g of [['10 mg 2 h', '10 mg 4 h', '20 mg 2 h', '20 mg 4 h'], ['10 µM 24 h', '10 µM 48 h', '20 µM 24 h', '20 µM 48 h'],
    ['5 Gy 1 h', '5 Gy 2 h', '10 Gy 1 h', '10 Gy 2 h'], ['37 °C 30 min', '37 °C 60 min', '42 °C 30 min', '42 °C 60 min']]) assert.equal(c(g), 'multi_factor_as_one_way', String(g));
  for (const g of [['1 h 30 min', '1 h 0 min', '2 h 30 min', '2 h 0 min'], ['2 d 4 h', '2 d 8 h', '3 d 4 h', '3 d 8 h'],
    ['5 min 30 s', '5 min 10 s', '6 min 30 s', '6 min 10 s']]) assert.equal(c(g), null, String(g));
});
test('safety fix (round 3): one_way_factorial_check caps its work (parts, pairs of varying positions, labels of two lengths)', () => {
  const N = 200000, L = 'abcdefghijklmnopqrst', run = g => timed(() => A.one_way_factorial_check(Array.from({ length: N }, (_, i) => g(i))));
  let [r, t] = run(i => (i + ' ' + 'Jan 1 '.repeat(40)).slice(0, 199) + 'x');
  assert.equal(r.reason, 'too_much_work'); assert.ok(t < 3000, `month-day labels took ${t} ms`);
  [r, t] = run(i => Array.from({ length: 40 }, (_, j) => L[j % 20] + (j >= 20 ? 'z' : '') + ((i >> (j % 17)) & 1)).join(' '));
  assert.equal(r.reason, 'too_much_work'); assert.ok(t < 3000, `40-part labels took ${t} ms`);
  // slowest allowed: 20 parts (4e6 in all), 10 varying positions (45 pairs x 2e5 levels = 9e6)
  [r, t] = run(i => Array.from({ length: 20 }, (_, j) => L[j] + (j < 10 ? Math.floor(i / 7 ** j) % 7 : '')).join(' '));
  assert.equal(r.ok, true, r.reason); assert.ok(t < 3000, `slowest allowed pairs took ${t} ms`);
  console.log(`# one_way_factorial_check, 45 pairs x 2e5 levels: ${t} ms`);
  [r, t] = run(i => (i % 2 ? 'p' + i + ' ' : '') + Array.from({ length: 10 }, (_, j) => L[j] + (Math.floor(i / 7 ** j) % 7)).join(' '));
  assert.equal(r.ok, true, r.reason); assert.ok(t < 3000, `labels of two lengths took ${t} ms`);  // over the pair cap (66 pairs x 2e5) and the two-length cap (20 x (1e5 + 1e5 x 19)), under the parts cap
  [r, t] = run(i => Array.from({ length: 20 }, (_, j) => L[j] + (j < 12 ? Math.floor(i / 3 ** j) % 3 : '')).join(' '));
  assert.equal(r.reason, 'too_much_work'); assert.ok(t < 3000, `66 pairs took ${t} ms`);
  [r, t] = run(i => (i % 2 ? 'p' + i + ' ' : '') + Array.from({ length: 19 }, (_, j) => L[j] + (Math.floor(i / 7 ** (j % 10)) % 7)).join(' '));
  assert.equal(r.reason, 'too_much_work'); assert.ok(t < 3000, `long labels of two lengths took ${t} ms`);
});
