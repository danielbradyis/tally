// Statistics batch 21 (9 Dec 2026): natural response rate in probit/logit dose-response (8.31), ordinal models with a scale
// component (8.33), distance correlation and GME regression (8.35), the interaction with its interval (9.13), parallel and
// first-stage moderated mediation (8.23).
// References: refs-sb21.json, made by make_refs_sb21.py (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0) from the published
// formulas, on tally/docs/jobs/stats-batch-21-2026-12-09/data-sb21.json. The engine's answers were saved there first
// (engine-answers-sb21.json, commit 360a1b838) before any reference was written.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { dcorPermStats } from '../dcor.mjs';
import { bootMediationPlus } from '../mediation.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb21.json', import.meta.url), 'utf8'));
const D = JSON.parse(readFileSync(new URL('../../../docs/jobs/stats-batch-21-2026-12-09/data-sb21.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.abs(want), `${what}: ${got} vs ${want}`);
const A = await load();
const timed = f => { const t = Date.now(); const r = f(); return [r, Date.now() - t]; };

// ---------------------------------------------------------------- 8.31
function sameNatural(r, w, what, { est = 1e-6, se = 1e-5 } = {}) {
  assert.equal(r.ok, true, `${what}: ${r.reason}`);
  near(r.intercept.estimate, w.theta[0], est, what + ' a'); near(r.slope.estimate, w.theta[1], est, what + ' b');
  rel(r.intercept.se, w.se[0], se, what + ' se a'); rel(r.slope.se, w.se[1], se, what + ' se b');
  if (w.theta.length === 3) { near(r.natural.estimate, w.theta[2], est, what + ' C'); rel(r.natural.se, w.se[2], se, what + ' se C'); }
  near(r.logLik, w.logLik, 1e-8, what + ' logLik');
  near(r.goodness.chi2, w.chi2, 1e-5, what + ' chi2'); assert.equal(r.goodness.df, w.df);
  r.ed.forEach((e, i) => {
    const v = w.ed[i];
    near(e.x, v.x, est, what + ' x' + v.p); rel(e.se, v.se, se, what + ' se x' + v.p);
    near(e.delta[0], v.delta[0], 1e-5, what + ' delta lo'); near(e.delta[1], v.delta[1], 1e-5, what + ' delta hi');
    assert.equal(e.fiducial.open, false);
    near(e.fiducial.lower, v.fiducial[0], 1e-5, what + ' fiducial lo'); near(e.fiducial.upper, v.fiducial[1], 1e-5, what + ' fiducial hi');
  });
}
test('8.31 natural response: C estimated jointly (probit, logit), C fixed, EDp with delta and fiducial limits equal the reference', () => {
  sameNatural(A.natural_response(D.nrA, { p: [10, 50, 90] }), REF.nr.A, 'A');
  sameNatural(A.natural_response(D.nrA, { link: 'logit', p: [50] }), REF.nr.Alogit, 'A logit');
  sameNatural(A.natural_response(D.nrA, { natural: 0.1, p: [50] }), REF.nr.Afixed, 'A fixed');
  sameNatural(A.natural_response(D.nrB, { link: 'logit', scale: 'ln', p: [50, 90] }), REF.nr.B, 'B');
  const r = A.natural_response(D.nrA, { p: [50] });
  near(r.ed[0].dose, 10 ** r.ed[0].x, 1e-12, 'dose'); near(r.ed[0].fiducialDose[0], 10 ** r.ed[0].fiducial.lower, 1e-12, 'fiducial dose');
});
test('8.31 natural response: C fixed at 0 equals the binomial GLM (statsmodels); C at the boundary is refitted at 0 and flagged', () => {
  const z = A.natural_response(D.nrB, { link: 'logit', scale: 'ln', natural: 0 }), g = REF.nr.Bzero.glm;
  near(z.intercept.estimate, g.a, 1e-6, 'a'); near(z.slope.estimate, g.b, 1e-6, 'b'); rel(z.intercept.se, g.se[0], 1e-5, 'se a'); rel(z.slope.se, g.se[1], 1e-5, 'se b');
  const c = A.natural_response(D.nrC, { p: [50] }), w = REF.nr.C;
  assert.equal(w.boundary, true, 'the reference maximum is at C = 0');
  assert.equal(c.natural.atBoundary, true); assert.equal(c.natural.estimate, 0); assert.equal(c.natural.se, null);
  assert.ok(c.warnings.includes('natural_response_at_boundary'));
  near(c.intercept.estimate, w.glm.a, 1e-6, 'C a'); near(c.slope.estimate, w.glm.b, 1e-6, 'C b'); rel(c.slope.se, w.glm.se[1], 1e-5, 'C se b');
  sameNatural(c, w, 'C');
});
test('8.31 natural response: the heterogeneity factor scales the covariance and uses t (Finney 4.6)', () => {
  sameNatural(A.natural_response(D.nrD, { p: [50] }), REF.nr.D, 'D');
  const h = A.natural_response(D.nrD, { p: [50], heterogeneity: true });
  near(h.heterogeneity.factor, REF.nr.Dhet.factor, 1e-5, 'factor');
  sameNatural(h, REF.nr.Dhet, 'D het');
});
test('8.31 natural response: refusals', () => {
  const d = D.nrA, no = (r, why) => { assert.equal(r.ok, false); assert.equal(r.reason, why, r.reason); };
  no(A.natural_response({ ...d, dose: [0, 1, 2, NaN, 8, 16, 32, 64, 128] }), 'missing_values');
  no(A.natural_response({ ...d, dose: [0, 1, 2, Infinity, 8, 16, 32, 64, 128] }), 'values_not_numbers');
  no(A.natural_response({ ...d, responders: d.n.map(() => 0) }), 'no_spread');
  no(A.natural_response({ ...d, responders: d.n.map(v => v + 1) }), 'bad_responders');
  no(A.natural_response({ ...d, dose: [0, 0.1, 0.3 - 0.2, 4, 8, 16, 32, 64, 128] }), 'doses_tie_by_rounding');
  no(A.natural_response({ dose: [0, 1, 2], n: [10, 10, 10], responders: [1, 3, 8] }), 'too_few_doses');
  no(A.natural_response(d, { natural: 0 }), 'control_responses_with_zero_natural');
  no(A.natural_response(d, { p: [0] }), 'bad_p');
  no(A.natural_response(d, { natural: 1 }), 'bad_natural');
  no(A.natural_response({ dose: [], n: [], responders: [] }), 'too_few_values');
});

// ---------------------------------------------------------------- 8.33
function sameOrd(r, w, what) {
  assert.equal(r.ok, true, `${what}: ${r.reason}`);
  const est = [...w.theta, ...w.beta, ...w.gamma], got = [...r.thresholds, ...r.location, ...r.scale];
  got.forEach((g, i) => { near(g.estimate, est[i], 1e-5, `${what} est${i}`); rel(g.se, w.se[i], 1e-4, `${what} se${i}`); });
  near(r.logLik, w.logLik, 1e-7, what + ' logLik'); near(r.scaleTest.logLikLocationOnly, w.logLikLocation, 1e-7, what + ' logLik location');
  near(r.scaleTest.statistic, w.lr, 1e-6, what + ' LR'); assert.equal(r.scaleTest.df, w.lrDf); near(r.scaleTest.p, w.lrP, 1e-6, what + ' LR p');
  // the location-only fit also against statsmodels OrderedModel
  r.locationOnly.location.forEach((l, j) => { near(l.estimate, w.orderedModel.beta[j], 1e-5, what + ' OM beta'); rel(l.se, w.orderedModel.bse[j], 1e-3, what + ' OM se'); });
  r.locationOnly.thresholds.forEach((t, j) => near(t, w.orderedModel.theta[j], 1e-5, what + ' OM theta'));
  near(r.scaleTest.logLikLocationOnly, w.orderedModel.logLik, 1e-6, what + ' OM logLik');
}
test('8.33 ordinal scale: location-scale cumulative link (logit, probit) equals the likelihood maximised by SciPy; location part by OrderedModel', () => {
  sameOrd(A.ordinal_scale(D.osA.data, { levels: D.osA.levels }), REF.os.A, 'A');
  sameOrd(A.ordinal_scale(D.osA.data, { levels: D.osA.levels, link: 'probit' }), REF.os.Aprobit, 'A probit');
  sameOrd(A.ordinal_scale(D.osB.data, { link: 'probit' }), REF.os.B, 'B');
  sameOrd(A.ordinal_scale(D.osC.data), REF.os.C, 'C');
  const r = A.ordinal_scale(D.osA.data, { levels: D.osA.levels });
  near(r.scale[0].ratio, Math.exp(r.scale[0].estimate), 1e-12, 'ratio');
});
test('8.33 ordinal scale: refusals', () => {
  const d = D.osA.data, lv = D.osA.levels, no = (r, why) => { assert.equal(r.ok, false); assert.equal(r.reason, why, r.reason); };
  no(A.ordinal_scale(d), 'levels_needed');
  no(A.ordinal_scale(d, { levels: [...lv, 'extra'] }), 'empty_category');
  no(A.ordinal_scale({ ...d, scale: ['nope'] }, { levels: lv }), 'scale_not_a_column');
  no(A.ordinal_scale({ ...d, scale: [] }, { levels: lv }), 'scale_needed');
  no(A.ordinal_scale({ ...d, x: { x: d.x.x.map(() => 1) } }, { levels: lv }), 'no_spread');
  no(A.ordinal_scale({ ...d, x: JSON.parse('{"__proto__":[1,2]}') }, { levels: lv }), 'bad_column_name');
  no(A.ordinal_scale({ ...d, x: { x: d.x.x.map((v, i) => (i ? v : NaN)) } }, { levels: lv }), 'missing_values');
  no(A.ordinal_scale({ ...d, x: { x: d.x.x, x2: d.x.x.map(v => 2 * v) } }, { levels: lv }), 'aliased_columns');
  // complete separation: the score rises exactly with x
  const xs = Array.from({ length: 30 }, (_, i) => i), ys = xs.map(v => (v < 10 ? 1 : v < 20 ? 2 : 3)), gs = xs.map(v => (v % 2 ? 'a' : 'b'));
  const s = A.ordinal_scale({ y: ys, x: { x: xs }, factors: { g: gs }, scale: ['g'] });
  assert.equal(s.ok, false); assert.ok(['separation', 'not_converged', 'information_singular'].includes(s.reason), s.reason);
});

// ---------------------------------------------------------------- 8.35
test('8.35 distance correlation: dCor, dCov, bias-corrected R* and its t test equal the formulas (NumPy)', () => {
  for (const k of ['dcA', 'dcB', 'dcC']) {
    const r = A.distance_correlation(D[k], { seed: 21, permutations: 999 }), w = REF.dc[k];
    assert.equal(r.ok, true, r.reason);
    near(r.dcor, w.dcor, 1e-12, k + ' dcor'); near(r.dcov, w.dcov, 1e-12, k + ' dcov'); near(r.dvarX, w.dvarX, 1e-12, k + ' dvarX');
    near(r.biasCorrected.dcov2, w.dcov2u, 1e-12, k + ' dcov2u'); near(r.biasCorrected.dcor, w.rstar, 1e-12, k + ' R*');
    near(r.biasCorrected.tTest.t, w.t, 1e-10, k + ' t'); near(r.biasCorrected.tTest.p, w.tP, 1e-9, k + ' tP');
    near(r.permutation.statistic, w.T, 1e-12, k + ' T');
    // permutation statistics for NumPy permutations, exactly
    dcorPermStats(D[k], w.perms).forEach((v, i) => near(v, w.permStats[i], 1e-11, k + ' perm' + i));
    // the seeded P against a NumPy permutation P with 20000 (dcA 5000) permutations: within 3 Monte Carlo SEs plus 1/1000
    const se = Math.sqrt(w.permP * (1 - w.permP) / 999) + Math.sqrt(w.permP * (1 - w.permP) / 5000);
    assert.ok(Math.abs(r.permutation.p - w.permP) <= 3 * se + 0.001, `${k} perm p ${r.permutation.p} vs ${w.permP}`);
  }
});
test('8.35 distance correlation: refusals and the work cap (slowest allowed case timed)', () => {
  const no = (r, why) => { assert.equal(r.ok, false); assert.equal(r.reason, why, r.reason); };
  no(A.distance_correlation(D.dcA), 'seed_needed');
  no(A.distance_correlation({ x: D.dcA.x, y: D.dcA.y.map(() => 0.1) }, { seed: 1 }), 'no_spread');
  no(A.distance_correlation({ x: D.dcA.x, y: D.dcA.y.slice(1) }, { seed: 1 }), 'lengths_differ');
  no(A.distance_correlation({ x: Array(2001).fill(0).map((_, i) => i), y: Array(2001).fill(0).map((_, i) => i % 7) }, { seed: 1 }), 'too_large');
  no(A.distance_correlation({ x: Array(2000).fill(0).map((_, i) => i), y: Array(2000).fill(0).map((_, i) => i % 7) }, { seed: 1, permutations: 999 }), 'too_much_work');
  no(A.distance_correlation({ x: JSON.parse('{"__proto__":[1,2,3,4,5]}'), y: [1, 2, 3, 4, 5] }, { permutations: 0 }), 'bad_column_name');
  // slowest allowed: (B + 1) n^2 = 3e8 (n 1732, 99 permutations)
  const n = 1732, x = Array.from({ length: n }, (_, i) => Math.sin(i)), y = x.map((v, i) => v * v + Math.cos(3 * i));
  const [r, ms] = timed(() => A.distance_correlation({ x, y }, { seed: 1, permutations: 99 }));
  assert.equal(r.ok, true, r.reason);
  assert.ok(ms < 3500, `slowest allowed distance correlation took ${ms} ms`);
});
test('8.35 GME regression: the dual solution equals the dual by SciPy and the primal by SLSQP; variance by Golan et al. 6.5', () => {
  for (const [k, pts] of [['A', 5], ['B', 3]]) {
    const r = A.gme_regression(D['gme' + k].data, { support: D['gme' + k].support, points: pts }), w = REF.gme[k];
    assert.equal(r.ok, true, r.reason);
    r.coefficients.forEach((c, j) => {
      near(c.estimate, w.beta[j], 1e-7, k + ' beta' + j); rel(c.se, w.se[j], 1e-5, k + ' se' + j); near(c.entropy, w.entropy[j], 1e-7, k + ' entropy' + j);
      near(c.estimate, w.primal.beta[j], 1e-4, k + ' primal beta' + j); rel(c.se, w.primal.se[j], 1e-3, k + ' primal se' + j);
    });
    near(r.normalisedEntropy, w.S, 1e-7, k + ' S');
  }
});
test('8.35 GME regression: refusals and the work cap', () => {
  const d = D.gmeA, no = (r, why) => { assert.equal(r.ok, false); assert.equal(r.reason, why, r.reason); };
  no(A.gme_regression(d.data), 'support_needed');
  no(A.gme_regression(d.data, { support: { intercept: 10, x1: 5 } }), 'support_needed');
  no(A.gme_regression(d.data, { support: { ...d.support, x2: -1 } }), 'bad_support');
  no(A.gme_regression(d.data, { support: d.support, points: 4 }), 'bad_points');
  no(A.gme_regression({ ...d.data, y: d.data.y.map(() => 2) }, { support: d.support }), 'no_spread');
  no(A.gme_regression({ ...d.data, x: { x1: d.data.x.x1, x2: d.data.x.x1 } }, { support: d.support }), 'aliased_columns');
  no(A.gme_regression({ ...d.data, x: JSON.parse('{"__proto__":[1,2,3]}') }, { support: d.support }), 'bad_column_name');
  // slowest allowed: rows x (columns + 1)^2 = 5e6 with 30 columns (n = 5e6 / 31^2)
  const N = Math.floor(5e6 / 31 / 31), cols = {}, sup = { intercept: 5 };
  for (let j = 0; j < 30; j++) { cols['c' + j] = Array.from({ length: N }, (_, i) => Math.sin(i * (j + 1) * 0.37)); sup['c' + j] = 3; }
  const y = Array.from({ length: N }, (_, i) => cols.c0[i] - 0.5 * cols.c1[i] + Math.cos(i * 1.7));
  const [r, ms] = timed(() => A.gme_regression({ y, x: cols }, { support: sup }));
  assert.equal(r.ok, true, r.reason);
  assert.ok(ms < 3500, `slowest allowed GME took ${ms} ms`);
  no(A.gme_regression({ y: [...y, 1], x: Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, [...v, 0]])) }, { support: sup }), 'too_large');
});

// ---------------------------------------------------------------- 9.13
test('9.13 interaction: each group\'s effect, the difference and the joint test equal statsmodels (OLS and Logit)', () => {
  for (const [k, opt] of [['A', { reference: 'placebo' }], ['B', { outcome: 'binary' }]]) {
    const r = A.interaction_interval(D['ia' + k].data, opt), w = REF.ia[k];
    assert.equal(r.ok, true, r.reason);
    r.effects.forEach((e, i) => { near(e.estimate, w.effects[i].estimate, 1e-7, k + ' eff'); rel(e.se, w.effects[i].se, 1e-6, k + ' se'); near(e.p, w.effects[i].p, 1e-7, k + ' p');
      near(e.ci[0], w.effects[i].ci[0], 1e-6, k + ' lo'); near(e.ci[1], w.effects[i].ci[1], 1e-6, k + ' hi'); });
    r.differences.forEach((e, i) => { near(e.estimate, w.differences[i].estimate, 1e-7, k + ' diff'); rel(e.se, w.differences[i].se, 1e-6, k + ' diff se'); near(e.p, w.differences[i].p, 1e-7, k + ' diff p'); });
    near(r.interaction.F ?? r.interaction.chi2, w.joint.stat, 1e-6, k + ' joint'); near(r.interaction.p, w.joint.p, 1e-7, k + ' joint p');
  }
});
test('9.13 interaction: simple slopes and Johnson-Neyman values for a continuous moderator (linear and logistic, link scale)', () => {
  for (const [k, opt] of [['C', { at: [2, 5, 8] }], ['D', { outcome: 'binary' }]]) {
    const r = A.interaction_interval(D['ia' + k].data, opt), w = REF.ia[k];
    assert.equal(r.ok, true, r.reason);
    r.slopes.forEach((s, i) => { near(s.at, w.slopes[i].at, 1e-12, k + ' at'); near(s.estimate, w.slopes[i].estimate, 1e-7, k + ' slope'); rel(s.se, w.slopes[i].se, 1e-6, k + ' se'); near(s.p, w.slopes[i].p, 1e-7, k + ' p'); });
    near(r.interaction.estimate, w.interaction.estimate, 1e-7, k + ' b3'); rel(r.interaction.se, w.interaction.se, 1e-6, k + ' se b3');
    assert.equal(w.roots.length, 2, k + ' two reference roots');
    near(r.johnsonNeyman.lower, w.roots[0], 1e-6, k + ' JN lower'); near(r.johnsonNeyman.upper, w.roots[1], 1e-6, k + ' JN upper');
    near(r.critical, w.critical, 1e-10, k + ' critical');
  }
});
test('9.13 interaction: "one group only" is flagged when the joint test is not significant; refusals', () => {
  // made so that one group's interval excludes 0 and the other's includes it, with no clear interaction
  const y = [], x = [], g = [];
  for (let i = 0; i < 80; i++) { const t = i % 2, gr = i < 40 ? 'a' : 'b'; x.push(t); g.push(gr); y.push(t * (gr === 'a' ? 0.8 : 0.35) + Math.sin(i * 12.9898) * 0.9); }
  const r = A.interaction_interval({ y, x, group: g });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.separateVerdictsDiffer, true); assert.ok(r.interaction.p > 0.05, 'joint p ' + r.interaction.p); assert.deepEqual(r.warnings, ['one_group_only_not_an_interaction']);
  const no = (q, why, o) => { const s = A.interaction_interval(q, o); assert.equal(s.ok, false); assert.equal(s.reason, why, s.reason); };
  no({ y, x }, 'modifier_needed');
  no({ y, x, group: g, moderator: y }, 'modifier_needed');
  no({ y: y.map(() => 3), x, group: g }, 'no_spread');
  no({ y, x: x.map((v, i) => (i < 40 ? 1 : v)), group: g }, 'x_constant_in_group');
  no({ y, x, group: g.map((v, i) => (i === 3 ? '' : v)) }, 'missing_values');
  no({ y, x, group: g.map((v, i) => (i % 2 ? 0.1 : 0.3 - 0.2)) }, 'labels_tie_by_rounding');
  no({ y: x.map((v, i) => (g[i] === 'a' ? v : 1 - v)), x, group: g }, 'perfect_fit');
  no({ y: x, x, group: g }, 'separation', { outcome: 'binary' });
  no({ y, x, group: g }, 'y_not_binary', { outcome: 'binary' });
  no({ y, x, moderator: y.map(() => 2) }, 'no_spread');
});

// ---------------------------------------------------------------- 8.23
test('8.23 mediation: parallel mediators, paths equal statsmodels OLS; bootstrap quantities on NumPy indexes exact; seeded intervals near a NumPy bootstrap', () => {
  const r = A.mediation_parallel(D.medA, { seed: 21, B: 5000 }), w = REF.med.A;
  assert.equal(r.ok, true, r.reason);
  r.a.forEach((a, k) => { near(a.estimate, w.paths.a[k][0], 1e-9, 'a' + k); rel(a.se, w.paths.a[k][1], 1e-8, 'se a' + k); });
  r.b.forEach((b, k) => { near(b.estimate, w.paths.b[k][0], 1e-9, 'b' + k); rel(b.se, w.paths.b[k][1], 1e-8, 'se b' + k); });
  near(r.direct.estimate, w.paths.direct[0], 1e-9, 'direct'); near(r.total.estimate, w.paths.total[0], 1e-9, 'total');
  const got = [...r.indirect, r.totalIndirect, ...r.contrasts];
  assert.equal(got.length, w.point.length);
  got.forEach((g, j) => {
    near(g.estimate, w.point[j], 1e-10, 'point' + j);
    const tol = 0.15 * w.bootSe[j];
    assert.ok(Math.abs(g.interval[0] - w.lo[j]) <= tol && Math.abs(g.interval[1] - w.hi[j]) <= tol, `interval ${j}: ${g.interval} vs ${w.lo[j]}, ${w.hi[j]}`);
  });
  const m = D.medA, cols = { x: m.x, m: Object.values(m.m), y: m.y, covariates: Object.values(m.covariates) };
  bootMediationPlus(cols, w.checkRows).forEach((v, i) => v.forEach((u, j) => near(u, w.checkValues[i][j], 1e-10, `boot ${i}.${j}`)));
});
test('8.23 mediation: first-stage moderated mediation, index a3 b and conditional indirect effects (Hayes 2015)', () => {
  for (const [k, opt] of [['B', { at: [0.5, 2, 3.5] }], ['C', {}]]) {
    const r = A.moderated_mediation(D['med' + k], { seed: 21, B: 5000, ...opt }), w = REF.med[k];
    assert.equal(r.ok, true, r.reason);
    r.a.forEach((a, j) => { for (const t of ['x', 'w', 'xw']) { near(a[t].estimate, w.paths.a[j][t][0], 1e-9, `${k} a${j}.${t}`); rel(a[t].se, w.paths.a[j][t][1], 1e-8, `${k} se a${j}.${t}`); } });
    r.b.forEach((b, j) => near(b.estimate, w.paths.b[j][0], 1e-9, `${k} b${j}`));
    r.at.forEach((v, j) => near(v, w.at[j], 1e-12, k + ' at'));
    const got = r.index.flatMap((ix, j) => [ix, ...r.conditional[j].effects]);
    got.forEach((g, j) => {
      near(g.estimate, w.point[j], 1e-10, `${k} point${j}`);
      const tol = 0.15 * w.bootSe[j];
      assert.ok(Math.abs(g.interval[0] - w.lo[j]) <= tol && Math.abs(g.interval[1] - w.hi[j]) <= tol, `${k} interval ${j}: ${g.interval} vs ${w.lo[j]}, ${w.hi[j]}`);
    });
    const m = D['med' + k], ms = Array.isArray(m.m) ? [m.m] : Object.values(m.m);
    bootMediationPlus({ x: m.x, w: m.w, m: ms, y: m.y, covariates: Object.values(m.covariates || {}) }, w.checkRows, r.at)
      .forEach((v, i) => v.forEach((u, j) => near(u, w.checkValues[i][j], 1e-10, `${k} boot ${i}.${j}`)));
  }
});
test('8.23 mediation: refusals and the work cap (slowest allowed case timed)', () => {
  const m = D.medA, no = (r, why) => { assert.equal(r.ok, false); assert.equal(r.reason, why, r.reason); };
  no(A.mediation_parallel(m, { B: 500 }), 'seed_needed');
  no(A.mediation_parallel({ ...m, m: { m1: m.m.m1 } }, { seed: 1 }), 'mediators_needed');
  no(A.mediation_parallel({ ...m, m: JSON.parse('{"__proto__":[1],"b":[2]}') }, { seed: 1 }), 'bad_mediator_name');
  no(A.mediation_parallel({ ...m, m: { m1: m.m.m1, m2: m.m.m1.map(() => 0.3) } }, { seed: 1 }), 'no_spread');
  no(A.moderated_mediation({ ...D.medB, w: D.medB.w.slice(1) }, { seed: 1 }), 'lengths_differ');
  no(A.moderated_mediation(D.medB, { seed: 1, at: [] }), 'bad_at');
  no(A.mediation_parallel({ x: m.x, m: { a: m.x.map(v => 2 * v + 1), b: m.m.m2 }, y: m.y }, { seed: 1, B: 200 }), 'perfect_fit');
  // slowest allowed: B x n x v^2 / 2 = 3e8; moderated with 2 mediators and 0 covariates: v = 2 + 3 + 2 = 7, B 20000, n 612
  const n = 612, x = Array.from({ length: n }, (_, i) => Math.sin(i * 1.3)), w = x.map((_, i) => Math.cos(i * 0.7)), a = x.map((v, i) => 0.5 * v + 0.2 * v * w[i] + Math.sin(i * 7.1));
  const b = x.map((v, i) => 0.3 * v + Math.cos(i * 5.3)), y = x.map((v, i) => 0.4 * a[i] + 0.3 * b[i] + Math.sin(i * 2.9));
  const [r, ms] = timed(() => A.moderated_mediation({ x, w, m: { a, b }, y }, { seed: 1, B: 20000 }));
  assert.equal(r.ok, true, r.reason);
  assert.ok(ms < 3500, `slowest allowed moderated mediation took ${ms} ms`);
  no(A.moderated_mediation({ x, w, m: { a, b }, y }, { seed: 1, B: 20100 }), 'too_large');
});
test('8.33 and 8.31 and 9.13: slowest allowed cases are timed', () => {
  // ordinal scale: rows x parameters^2 = 5e6 (20 parameters: 3 thresholds, 10 location, 7 scale; 12500 rows)
  const n = Math.floor(5e6 / 400), x = {}, names = [];
  for (let j = 0; j < 10; j++) { x['c' + j] = Array.from({ length: n }, (_, i) => Math.sin(i * (j + 1) * 0.37)); names.push('c' + j); }
  const y = Array.from({ length: n }, (_, i) => { const e = x.c0[i] - x.c1[i] + 2 * Math.sin(i * 3.1); return e < -1 ? 1 : e < 0 ? 2 : e < 1 ? 3 : 4; });
  const [r, ms] = timed(() => A.ordinal_scale({ y, x, scale: names.slice(0, 7) }));
  assert.equal(r.ok, true, r.reason);
  assert.ok(ms < 3500, `slowest allowed ordinal scale took ${ms} ms`);
  // natural response at its row cap (10000 rows)
  const [nr, ms1] = timed(() => A.natural_response({ dose: Array.from({ length: 10000 }, (_, i) => 1 + (i % 50)), n: Array(10000).fill(20),
    responders: Array.from({ length: 10000 }, (_, i) => Math.min(20, 1 + Math.floor((i % 50) * 0.4) + (i % 3))) }));
  assert.equal(nr.ok, true, nr.reason);
  assert.ok(ms1 < 3500, `natural response at the cap took ${ms1} ms`);
  // interaction, logistic (the slower fit) at rows x parameters^2 = 2e7: 20 groups (40 parameters), 12500 rows
  const N = 12500, yb = Array.from({ length: N }, (_, i) => (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 < 0.3 + 0.2 * (i % 2) ? 1 : 0);
  const [q, ms2] = timed(() => A.interaction_interval({ y: yb, x: Array.from({ length: N }, (_, i) => i % 2), group: Array.from({ length: N }, (_, i) => 'g' + (Math.floor(i / 2) % 20)) }, { outcome: 'binary' }));
  assert.equal(q.ok, true, q.reason);
  assert.ok(ms2 < 3500, `interaction at the cap took ${ms2} ms`);
  const big = A.interaction_interval({ y: [...yb, 1], x: Array.from({ length: N + 1 }, (_, i) => i % 2), group: Array.from({ length: N + 1 }, (_, i) => 'g' + (Math.floor(i / 2) % 20)) }, { outcome: 'binary' });
  assert.equal(big.reason, 'too_large');
});

// ---------------------------------------------------------------- fix round 1 (9 Dec 2026)
const no1 = (r, why, what) => { assert.equal(r.ok, false, `${what}: expected ${why}, got ok`); assert.equal(r.reason, why, what); };
const rnd = n => Array.from({ length: n }, (_, i) => (i % 2 ? 0.3 - 0.2 : 0.1));   // constant up to rounding
const big = a => a.map(v => 1e6 + v);                                              // large mean, small real spread
test('fix 1: a column constant up to rounding is refused as no_spread at every sibling; large mean with small spread accepted', () => {
  const dc = D.dcA, n = dc.x.length;
  no1(A.distance_correlation({ x: dc.x, y: rnd(n) }, { permutations: 0 }), 'no_spread', 'dcor y');
  no1(A.distance_correlation({ x: rnd(n), y: dc.y }, { permutations: 0 }), 'no_spread', 'dcor x');
  const dr = A.distance_correlation({ x: big(dc.x), y: big(dc.y) }, { permutations: 0 });
  assert.equal(dr.ok, true, dr.reason);
  near(dr.dcor, A.distance_correlation(dc, { permutations: 0 }).dcor, 1e-6, 'dcor shifted');
  const m = D.medA, k = m.x.length, opt = { seed: 1, B: 200 };
  no1(A.mediation_parallel({ ...m, x: rnd(k) }, opt), 'no_spread', 'parallel x');
  no1(A.mediation_parallel({ ...m, y: rnd(k) }, opt), 'no_spread', 'parallel y');
  no1(A.mediation_parallel({ ...m, m: { ...m.m, m2: rnd(k) } }, opt), 'no_spread', 'parallel m');
  no1(A.mediation_parallel({ ...m, covariates: { c: rnd(k) } }, opt), 'no_spread', 'parallel covariate');
  no1(A.mediation({ x: rnd(k), m: m.m.m1, y: m.y }, opt), 'no_spread', 'simple mediation x');
  no1(A.mediation({ x: m.x, m: m.m.m1, y: m.y, covariates: { c: rnd(k) } }, opt), 'no_spread', 'simple mediation covariate');
  const mb = D.medB, kb = mb.x.length;
  no1(A.moderated_mediation({ ...mb, w: rnd(kb) }, opt), 'no_spread', 'moderated w');
  no1(A.moderated_mediation({ ...mb, m: rnd(kb) }, opt), 'no_spread', 'moderated m');
  const pr = A.mediation_parallel({ ...m, x: big(m.x), y: big(m.y), m: Object.fromEntries(Object.entries(m.m).map(([a, v]) => [a, big(v)])) }, opt);
  assert.equal(pr.ok, true, pr.reason);
  const p0 = A.mediation_parallel(m, opt);
  rel(pr.a[0].estimate, p0.a[0].estimate, 1e-6, 'parallel shifted a');
  const g = D.gmeA, gk = g.data.y.length;
  no1(A.gme_regression({ ...g.data, y: rnd(gk) }, { support: g.support }), 'no_spread', 'gme y');
  no1(A.gme_regression({ ...g.data, x: { ...g.data.x, x2: rnd(gk) } }, { support: g.support }), 'no_spread', 'gme x');
  const ia = D.iaA.data, ik = ia.y.length;
  no1(A.interaction_interval({ ...ia, y: rnd(ik) }, { reference: 'placebo' }), 'no_spread', 'interaction y');
  no1(A.interaction_interval({ ...ia, x: rnd(ik) }, { reference: 'placebo' }), 'no_spread', 'interaction x');
  no1(A.interaction_interval({ ...ia, covariates: { age: rnd(ik) } }, { reference: 'placebo' }), 'no_spread', 'interaction covariate');
  const ic = D.iaC.data, ck = ic.y.length;
  no1(A.interaction_interval({ ...ic, moderator: rnd(ck) }), 'no_spread', 'interaction moderator');
  const ib = A.interaction_interval({ ...ia, y: big(ia.y) }, { reference: 'placebo' });
  assert.equal(ib.ok, true, ib.reason);
  near(ib.effects[0].estimate, A.interaction_interval(ia, { reference: 'placebo' }).effects[0].estimate, 1e-6, 'interaction shifted');
  const o = D.osB.data, ok = o.y.length;
  no1(A.ordinal_scale({ ...o, x: { ...o.x, x2: rnd(ok) } }, { link: 'probit' }), 'no_spread', 'ordinal x');
});
test('fix 1: ordinal scale does not depend on the units of the columns; a truly separated set is still refused', () => {
  const d = D.osB.data;
  const probs = (r, v) => {   // fitted P(Y <= j) for every row and threshold, logit link, from the estimates as reported
    const out = [];
    for (let i = 0; i < v.y.length; i++) {
      const eta = r.location.reduce((t, l) => t + l.estimate * v.x[l.term][i], 0), zeta = r.scale.reduce((t, g) => t + g.estimate * v.x[g.term][i], 0);
      for (const th of r.thresholds) out.push(1 / (1 + Math.exp(-(th.estimate - eta) / Math.exp(zeta))));
    }
    return out;
  };
  const r0 = A.ordinal_scale(d); assert.equal(r0.ok, true, r0.reason);
  const p0 = probs(r0, d);
  const variants = [['x2 + 200', { ...d, x: { ...d.x, x2: d.x.x2.map(v => v + 200) } }], ['x2 x 0.001', { ...d, x: { ...d.x, x2: d.x.x2.map(v => v * 0.001) } }],
    ['x1 + 5', { ...d, x: { ...d.x, x1: d.x.x1.map(v => v + 5) } }], ['x1 x 0.01', { ...d, x: { ...d.x, x1: d.x.x1.map(v => v * 0.01) } }]];
  for (const [what, v] of variants) {
    const r = A.ordinal_scale(v); assert.equal(r.ok, true, `${what}: ${r.reason}`);
    near(r.logLik, r0.logLik, 1e-8, what + ' logLik'); near(r.scaleTest.statistic, r0.scaleTest.statistic, 1e-6, what + ' LR');
    near(r.scaleTest.logLikLocationOnly, r0.scaleTest.logLikLocationOnly, 1e-8, what + ' logLik location');
    probs(r, v).forEach((q, i) => near(q, p0[i], 1e-7, `${what} P${i}`));
  }
  // coefficients transformed: x2 x 0.001 multiplies beta2 and its SE by 1000; x1 x 0.01 multiplies gamma by 100
  const rs = A.ordinal_scale(variants[1][1]);
  rel(rs.location[1].estimate, 1000 * r0.location[1].estimate, 1e-6, 'beta2'); rel(rs.location[1].se, 1000 * r0.location[1].se, 1e-5, 'se beta2');
  r0.thresholds.forEach((t, j) => near(rs.thresholds[j].estimate, t.estimate, 1e-6, 'theta'));
  const rg = A.ordinal_scale(variants[3][1]);
  rel(rg.scale[0].estimate, 100 * r0.scale[0].estimate, 1e-6, 'gamma'); rel(rg.scale[0].se, 100 * r0.scale[0].se, 1e-5, 'se gamma');
  rel(rg.location[0].se, 100 * r0.location[0].se, 1e-5, 'se beta1');
  // x2 + 200: beta and SEs unchanged, thresholds moved by 200 beta2
  const rh = A.ordinal_scale(variants[0][1]);
  rel(rh.location[1].estimate, r0.location[1].estimate, 1e-6, 'beta2 shifted'); rel(rh.location[1].se, r0.location[1].se, 1e-5, 'se beta2 shifted');
  r0.thresholds.forEach((t, j) => near(rh.thresholds[j].estimate, t.estimate + 200 * r0.location[1].estimate, 1e-6, 'theta shifted'));
  // truly separated: the score rises exactly with x (as given, and with x in thousands)
  const xs = Array.from({ length: 40 }, (_, i) => i), ys = xs.map(v => (v < 13 ? 1 : v < 26 ? 2 : 3)), zs = xs.map(v => Math.sin(v));
  for (const link of ['logit', 'probit']) for (const f of [1, 1000]) {
    const r = A.ordinal_scale({ y: ys, x: { x: xs.map(v => v * f), z: zs }, scale: ['z'] }, { link });
    assert.equal(r.ok, false, `${link} x${f}`); assert.equal(r.reason, 'separation', `${link} x${f}: ${r.reason}`);
  }
});
test('fix 1: GME with wide supports converges to its rounding floor; supports too narrow for the data refused as support_too_narrow', () => {
  const d = D.gmeA.data;
  const w = A.gme_regression(d, { support: { intercept: 2e4, x1: 1e4, x2: 1e4 } });
  assert.equal(w.ok, true, w.reason);
  [1.043074, 0.887025, -1.260278].forEach((v, k) => near(w.coefficients[k].estimate, v, 1e-6, 'wide ' + k));   // engine at 360a1b838
  assert.deepEqual(w.warnings, ['supports_stated_in_plan']);
  // manager fix (round 2 science): supports so wide that the rounding floor bounds a coefficient's error above 1e-4 of its
  // scale are refused (1e7 was 4.5e-3 off, 1e11 gave 5.8e6 with only a warning); a stall at the support's end is not proof of
  // infeasibility (0.28 holds a finite maximum), so that refusal says only where the fit stopped.
  for (const s of [1e6, 1e7, 1e11, 1e12]) {
    const h = A.gme_regression(d, { support: { intercept: s, x1: s, x2: s } });
    assert.ok(!h.ok && ['support_too_wide_for_precision', 'not_converged'].includes(h.reason), s + ': ' + (h.reason || 'ok'));
  }
  const m5 = A.gme_regression(d, { support: { intercept: 1e5, x1: 1e5, x2: 1e5 } });
  assert.equal(m5.ok, true, m5.reason);
  [1.043074, 0.887025, -1.260278].forEach((v, k) => near(m5.coefficients[k].estimate, v, 1e-5, '1e5 ' + k));   // mpmath 60-digit dual (review)
  no1(A.gme_regression(d, { support: { intercept: 0.1, x1: 0.1, x2: 0.1 } }), 'not_converged_near_support_end', 'narrow');
  no1(A.gme_regression(d, { support: { intercept: 0.28, x1: 0.28, x2: 0.28 } }), 'not_converged_near_support_end', 'edge');
  // slowest allowed with wide supports: rows x (columns + 1)^2 = 5e6 with 30 columns
  // (manager fix: supports 1e4 and 1e3, because 1e5 on the intercept is now refused by the precision bound; the time depends
  // on rows x columns, not on the support)
  const N = Math.floor(5e6 / 31 / 31), cols = {}, sup = { intercept: 1e4 };
  for (let j = 0; j < 30; j++) { cols['c' + j] = Array.from({ length: N }, (_, i) => Math.sin(i * (j + 1) * 0.37)); sup['c' + j] = 1e3; }
  const y = Array.from({ length: N }, (_, i) => cols.c0[i] - 0.5 * cols.c1[i] + Math.cos(i * 1.7));
  const [r, ms] = timed(() => A.gme_regression({ y, x: cols }, { support: sup }));
  assert.equal(r.ok, true, r.reason);
  assert.ok(ms < 3500, `slowest allowed wide-support GME took ${ms} ms`);
});
test('fix 1 polish: natural response g warnings and separation; mediation collinear mediators and mediators as a list', () => {
  const dose = [0, 1, 2, 4, 8, 16, 32], n = dose.map(() => 20);
  const weak = A.natural_response({ dose, n, responders: [3, 4, 2, 5, 3, 6, 5] });
  assert.equal(weak.ok, true, weak.reason); assert.ok(weak.ed[0].g >= 1);
  assert.ok(weak.warnings.includes('slope_not_significant')); assert.equal(weak.ed[0].deltaFlagged, true); assert.equal(weak.ed[0].fiducial.open, true);
  const mid = A.natural_response({ dose, n, responders: [3, 4, 4, 7, 8, 11, 14] });
  assert.equal(mid.ok, true, mid.reason); assert.ok(mid.ed[0].g > 0.1 && mid.ed[0].g < 1);
  assert.ok(mid.warnings.includes('g_large')); assert.equal(mid.ed[0].deltaFlagged, false);
  const strong = A.natural_response(D.nrA);
  assert.ok(!strong.warnings.includes('g_large') && !strong.warnings.includes('slope_not_significant')); assert.equal(strong.ed[0].deltaFlagged, false);
  for (const opt of [{}, { link: 'logit' }, { natural: 0 }]) {
    const r = A.natural_response({ dose: [1, 2, 4, 8, 16], n: [20, 20, 20, 20, 20], responders: [0, 0, 0, 20, 20] }, opt);
    no1(r, 'separation', 'natural separation ' + JSON.stringify(opt));
  }
  const m = D.medA, opt = { seed: 1, B: 200 };
  no1(A.mediation_parallel({ ...m, m: { m1: m.m.m1, m2: m.m.m1.map(v => 2 * v + 1) } }, opt), 'mediators_collinear', 'parallel collinear');
  no1(A.mediation_parallel({ ...m, m: { m1: m.m.m1, m2: m.m.m2, m3: m.m.m1.map((v, i) => v + m.m.m2[i]) } }, opt), 'mediators_collinear', 'parallel sum');
  const mb = D.medB;
  no1(A.moderated_mediation({ ...mb, m: { a: mb.m, b: mb.m.map(v => 3 * v - 1) } }, opt), 'mediators_collinear', 'moderated collinear');
  const named = A.mediation_parallel(m, opt), listed = A.mediation_parallel({ ...m, m: [m.m.m1, m.m.m2, m.m.m3] }, opt);
  assert.equal(listed.ok, true, listed.reason); assert.deepEqual(listed.mediators, ['m1', 'm2', 'm3']);
  assert.deepEqual(listed.indirect.map(r => r.estimate), named.indirect.map(r => r.estimate));
  assert.deepEqual(listed.totalIndirect.interval, named.totalIndirect.interval);
  no1(A.mediation_parallel({ ...m, m: [m.m.m1] }, opt), 'mediators_needed', 'one listed mediator');
});
test('manager fix (round 2 code review): a GME fit that cannot converge stops within the time budget', () => {
  const N = 200000, x = Array.from({ length: N }, (_, i) => Math.sin(i * 0.37)), y = x.map((v, i) => 2 * v + Math.cos(i * 1.7));
  const t0 = performance.now(), r = A.gme_regression({ y, x: { x } }, { support: { intercept: 1e12, x: 1e12 } });
  const ms = performance.now() - t0;
  assert.equal(r.ok, false, 'expected a refusal'); assert.ok(ms < 3000, ms + ' ms');
});
test('safety fix (round 3): GME refuses data too large for the evaluation budget before any work; a spent budget is too_much_work', () => {
  for (const N of [700000, 1000000]) {
    const x = Array.from({ length: N }, (_, i) => Math.sin(i * 0.37)), y = x.map((v, i) => 1 + v + Math.cos(i * 1.7));
    const [r, ms] = timed(() => A.gme_regression({ y, x: { x } }, { support: { intercept: 10, x: 10 } }));
    no1(r, 'too_large', 'gme n ' + N); assert.ok(ms < 1000, `too_large at n ${N} took ${ms} ms`);
  }
  // 30 columns, supports 1e12: the budget runs out during the step halving
  const N = 5000, cols = {}, sup = { intercept: 1e12 };
  for (let j = 0; j < 30; j++) { cols['c' + j] = Array.from({ length: N }, (_, i) => Math.sin(i * (j + 1) * 0.37 + j)); sup['c' + j] = 1e12; }
  const y = Array.from({ length: N }, (_, i) => 1 + cols.c0[i] - 0.5 * cols.c1[i] + Math.cos(i * 1.7));
  const [r, ms] = timed(() => A.gme_regression({ y, x: cols }, { support: sup }));
  no1(r, 'too_much_work', 'gme budget'); assert.ok(ms < 3000, `budget exhaustion took ${ms} ms`);
  // largest one-column data still allowed converges
  const M = Math.floor(8e6 / 5 / 6), x = Array.from({ length: M }, (_, i) => Math.sin(i * 0.37)), yy = x.map((v, i) => 1 + v + Math.cos(i * 1.7));
  const ok = A.gme_regression({ y: yy, x: { x } }, { support: { intercept: 10, x: 10 } });
  assert.equal(ok.ok, true, ok.reason);
});
