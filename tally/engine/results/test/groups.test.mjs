// tally/engine/results/groups.mjs against R 4.3.3 with MASS (refs-nbreg-limit.json, make_refs_nbreg_limit.R), SciPy 1.18.1 and statsmodels 0.15.0 (refs-groups.json, made by
// make_refs_groups.py; the data are invented), the stored case G1.kruskalDunn.2 (SciPy, scikit-posthocs, R) and the GLM refs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, createGroups, NB_THETA_LOW } from './../groups.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import * as ranksMod from '../../ranks/index.mjs';

const here = p => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('refs-groups.json')));
const STORED = new Map(JSON.parse(readFileSync(here('../../../docs/research/2026-11-followup/reference-values.json'))).cases.map(c => [c.id, c]));
const G = await load();
const near = (got, want, rel = 1e-9, what = '') => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const named = a => a.map((values, i) => ({ name: 'ABCDEFG'[i], values }));

test('kruskal with ties: stored G1.kruskalDunn.2 (H, P, Dunn z, raw P, Holm; z sign flipped: later group minus earlier)', () => {
  const c = STORED.get('G1.kruskalDunn.2'), e = c.expect, r = G.kruskal(named(c.args[0]));
  assert.equal(r.ok, true);
  near(r.test.value, e.H, 1e-12, 'H'); near(r.test.p, e.p, 1e-10, 'p'); assert.equal(r.test.df, 2); assert.equal(r.test.ties, true);
  const by = (a, b) => r.follow.pairs.find(q => q.a === a && q.b === b);
  for (const [a, b, k] of [[0, 1, '12'], [0, 2, '13'], [1, 2, '23']]) {
    const q = by(a, b); near(q.z, -e['z' + k], 1e-10, 'z' + k); near(q.p, e['dunn.p' + k], 1e-10, 'p' + k); near(q.pHolm, e['dunn.holm' + k], 1e-10, 'holm' + k);
  }
  assert.equal(by(0, 2).pHolmShown, '0.014'); assert.equal(r.test.shown, '0.017');
  assert.equal(r.follow.adjustment, 'holm_monotone'); assert.equal(r.follow.size, 3);
});

test('kruskal without ties, 4 groups of unequal size: Dunn all pairs and against a control, epsilon squared, Mann-Whitney sensitivity', () => {
  const k = REF.kruskal4, r = G.kruskal(named(k.groups));
  near(r.test.value, k.H, 1e-10, 'H'); near(r.test.p, k.p, 1e-10, 'p'); near(r.effect.estimate, k.epsilon2, 1e-12, 'epsilon2');
  assert.equal(r.effect.kind, 'epsilon_squared'); assert.equal(r.follow.pairs.length, 6);
  k.dunnAll.forEach((d, n) => { const q = r.follow.pairs[n]; assert.deepEqual([q.a, q.b], [d.i, d.j]); near(q.z, d.z, 1e-10, 'z'); near(q.p, d.p, 1e-10, 'p'); near(q.pHolm, d.holm, 1e-10, 'holm'); near(q.meanRankDifference, d.rankDiff, 1e-10, 'rank diff'); });
  const c = G.kruskal(named(k.groups), { control: 0 });
  assert.equal(c.follow.family, 'against_control'); assert.equal(c.follow.pairs.length, 3);
  k.dunnControl.forEach((d, n) => { const q = c.follow.pairs[n]; near(q.z, d.z, 1e-10); near(q.pHolm, d.holm, 1e-10, 'holm control'); });
  assert.equal(G.kruskal(named(k.groups), { control: 'B' }).follow.pairs[0].a, 1);
  k.mw.forEach((m, n) => { near(r.sensitivity.result.pairs[n].p, m.p, 1e-9, 'mw p'); near(r.sensitivity.result.pairs[n].pHolm, m.holm, 1e-9, 'mw holm'); near(r.follow.pairs[n].superiority.estimate, m.ps, 1e-12, 'ps'); });
  assert.equal(r.sensitivity.id, 'pairwise_mann_whitney_holm'); assert.equal(r.sensitivity.information, true);
});

test('kruskal: Holm stays monotone and keeps the family size; refusals', () => {
  assert.deepEqual(G.holm([0.01, 0.04, 0.03], 3).map(x => +x.toFixed(10)), [0.03, 0.06, 0.06]);
  assert.deepEqual(G.holm([0.01], 3), [0.03]);
  assert.equal(G.kruskal(named([[1, 2], [3, 4]])).reason, 'wrong_number_of_groups');
  assert.equal(G.kruskal(named([[1, 2], [3, 4], []])).reason, 'empty_group');
  assert.equal(G.kruskal(named([[1, 1], [1, 1], [1]])).reason, 'no_spread');
  assert.equal(G.kruskal(named([[1, 2], [3, 'x'], [5]])).reason, 'values_not_numbers');
  assert.equal(G.kruskal(named([[1, 2], [3, 4], [5, 6]]), { control: 9 }).reason, 'control_not_a_group');
  const r = G.kruskal(named([[1, 2, 3], [4, 5, 6], [7, 8, 9]]));
  assert.equal(r.checks[0].outcome, 'chi_squared_rough'); assert.equal(r.checks[0].switchesTest, false);
  assert.equal(r.counts.total, 9);
});

test('splitsex: Welch on the holder means and on the female-minus-male differences; one-sex holders counted out', () => {
  const s = REF.splitsex, r = G.splitsex({ sides: ['control', 'treated'], rows: s.rows });
  assert.equal(r.ok, true); assert.deepEqual(r.sexLevels, ['F', 'M']); assert.equal(r.counts.holdersLeftOut, s.left); assert.deepEqual(r.counts.holdersByGroup, s.holders);
  for (const [got, want] of [[r.main, s.main], [r.interaction, s.interaction]]) {
    near(got.effect.estimate, want.diff, 1e-9, 'diff'); near(got.test.value, want.t, 1e-9, 't'); near(got.test.df, want.df, 1e-9, 'df'); near(got.test.p, want.p, 1e-9, 'p');
    near(got.effect.ci[0], want.ci[0], 1e-9, 'lo'); near(got.effect.ci[1], want.ci[1], 1e-9, 'hi');
  }
  assert.equal(r.interactionNote.provisional, true);
  // sex order: the female level is first whichever row comes first
  const flip = G.splitsex({ sides: ['control', 'treated'], rows: s.rows.slice().reverse() });
  near(flip.interaction.effect.estimate, s.interaction.diff, 1e-9, 'order');
});

test('splitsex: refusals', () => {
  const ok = [{ side: 'a', holder: 'h1', sex: 'F', value: 1 }];
  assert.equal(G.splitsex({ sides: ['a', 'b'], rows: [...ok, { side: 'a', holder: 'h1', sex: 'M', value: 2 }, { side: 'a', holder: 'h2', sex: 'X', value: 2 }, { side: 'a', holder: 'h2', sex: 'F', value: 2 }] }).reason, 'sex_not_two_levels');
  assert.equal(G.splitsex({ sides: ['a', 'b'], rows: [{ side: 'a', holder: 'h1', sex: 'F', value: 1 }, { side: 'a', holder: 'h1', sex: 'M', value: 2 }] }).reason, 'fewer_than_2_holders_with_both_sexes');
  assert.equal(G.splitsex({ sides: ['a', 'b'], rows: [{ side: 'a', holder: '', sex: 'F', value: 1 }] }).reason, 'missing_holder_or_sex');
  assert.equal(G.splitsex({ sides: ['a', 'b'], rows: [{ side: 'z', holder: 'h', sex: 'F', value: 1 }] }).reason, 'side_not_valid');
  assert.equal(G.splitsex({ sides: ['a', 'b'], rows: [{ side: 'a', holder: 'h', sex: 'F', value: NaN }] }).reason, 'values_not_numbers');
});

// The P and the limits of nbreg are on the Pearson-scaled F route (NOTES.md, "nbreg: size at small samples, step 2"; R
// reference refs-nbreg-size.json below). The older references still check the estimates, theta, the standard errors and
// the likelihood-ratio statistic itself (test.lr, test.lrDf).
const nbIn = c => ({ sides: c.side.some(s => s === 2) ? ['a', 'b', 'c'] : ['a', 'b'], y: c.y, exposure: c.exposure, side: c.side, covariates: { cover: c.cover } });
for (const key of ['nb3', 'nb2']) test(`nbreg ${key}: rate ratios, profile intervals, alpha, LR P, SE conventions, Pearson ratio, quasi-Poisson (statsmodels, SciPy)`, () => {
  const c = REF[key], r = G.nbreg(nbIn(c)), K = c.ratios.length + 1;
  assert.equal(r.ok, true, r.reason); assert.equal(r.family, 'negative_binomial');
  near(r.dispersion.alpha, c.alpha, 1e-5, 'alpha'); near(r.dispersion.theta, c.theta, 1e-5, 'theta');
  near(r.test.lr, c.lr, 2e-5, 'LR'); assert.equal(r.test.lrDf, K - 1); assert.equal(r.test.statistic, 'F');
  c.ratios.forEach((w, i) => {
    const g = r.effect.ratios[i];
    near(g.estimate, w.rr, 1e-5, 'rr'); assert.ok(g.ci[0] <= w.ci[0] * (1 + 1e-9) && g.ci[1] >= w.ci[1] * (1 - 1e-9), 'never narrower than the chi-squared profile interval');
    near(g.seConditional, w.seCond, 1e-5, 'se cond'); near(g.seJoint, w.seJoint, 1e-5, 'se joint');
    assert.equal(g.method, 'profile_likelihood'); assert.ok(g.waldCi[0] > 0);
  });
  near(r.checks.find(x => x.id === 'overdispersion').value, c.pearsonPoisson, 1e-8, 'pearson');
  assert.equal(r.sensitivity.id, 'quasi_poisson'); near(r.sensitivity.result.dispersion, c.qp.phi, 1e-8, 'phi'); assert.equal(r.sensitivity.result.df, c.qp.df);
  near(r.sensitivity.result.p, c.qp.p, 1e-6, 'qp F p');
  c.qp.ratios.forEach((w, i) => { const g = r.sensitivity.result.ratios[i]; near(g.estimate, w.rr, 1e-6); near(g.ci[0], w.ci[0], 1e-5, 'qp lo'); near(g.ci[1], w.ci[1], 1e-5, 'qp hi'); });
  assert.equal(r.counts.total, c.y.length); assert.equal(r.groups.reduce((s, g) => s + g.totalCount, 0), c.y.reduce((s, v) => s + v, 0));
  assert.equal(r.checks.every(x => x.switchesTest === false), true);
  if (K > 2) { assert.ok(r.effect.ratios.every(g => g.pHolm >= g.p)); }
});

test('nbreg: a Poisson fit when alpha has no finite maximum; refusals; a group with only zeros', () => {
  const side = [0, 0, 0, 0, 1, 1, 1, 1], y = [4, 5, 4, 5, 8, 9, 8, 9], ex = Array(8).fill(1);
  const p = G.nbreg({ sides: ['a', 'b'], y, exposure: ex, side });
  assert.equal(p.ok, true); assert.equal(p.family, 'poisson'); assert.equal(p.dispersion.alpha, 0);
  assert.equal(p.checks.find(x => x.id === 'alpha_at_zero').outcome, 'poisson_fitted');
  near(p.effect.ratios[0].estimate, (34 / 4) / (18 / 4), 1e-8, 'rate ratio of totals');
  assert.equal(G.nbreg({ sides: ['a', 'b'], y: [1.5, 2], exposure: [1, 1], side: [0, 1] }).reason, 'values_not_counts');
  assert.equal(G.nbreg({ sides: ['a', 'b'], y: [1, 2], exposure: [0, 1], side: [0, 1] }).reason, 'exposure_not_positive');
  assert.equal(G.nbreg({ sides: ['a', 'b'], y: [1, 2], exposure: [1, 1], side: [0, 2] }).reason, 'side_not_valid');
  assert.equal(G.nbreg({ sides: ['a', 'b'], y: [1, 2, 3], exposure: [1, 1, 1], side: [0, 0, 0] }).reason, 'empty_group');
  assert.equal(G.nbreg({ sides: ['a', 'b'], y: [1, 2], exposure: [1], side: [0, 1] }).reason, 'columns_differ_in_length');
  assert.equal(G.nbreg({ sides: ['a', 'b'], y: [1, 2], exposure: [1, 1], side: [0, 1] }).reason, 'no_residual_df');
  assert.equal(p.dispersion.theta, null); assert.equal(p.dispersion.thetaInfinite, true); assert.equal(p.dispersion.poissonPathCiChecked, true);
  assert.equal(G.kruskal([{ name: 'A', values: [1, 2] }, { name: 'A', values: [3, 4] }, { name: 'C', values: [5, 6] }], { control: 'A' }).reason, 'duplicate_group_names');
  const z = G.nbreg({ sides: ['a', 'b'], y: [0, 0, 0, 0, 3, 5, 2, 9], exposure: Array(8).fill(1), side: [0, 0, 0, 0, 1, 1, 1, 1] });
  assert.equal(z.ok, false); assert.ok(typeof z.reason === 'string'); assert.deepEqual(z.counts.totalCount, [0, 19]);
});

test('kruskal: when the Mann-Whitney sensitivity cannot run, the output says so and has no sameClass', async () => {
  const real = await ranksMod.load(), stub = { ...real, mannWhitney: (x, y, o) => { if (stub.armed) throw new Error('boom'); return real.mannWhitney(x, y, o); } };
  const g = createGroups({ dist: await loadDist(), ranks: stub, glm: null, R: { medianOf: a => a[0] } });
  stub.armed = true;
  const r = g.kruskal(named(REF.kruskal4.groups));
  assert.equal(r.ok, true); assert.equal(r.sensitivity.id, null); assert.equal(r.sensitivity.reason, 'mann_whitney_failed'); assert.equal(r.sensitivity.detail, 'boom'); assert.equal('sameClass' in r.sensitivity, false);
});

// Extreme counts: once threw at glm.mjs:305 (first-step halving); now fits. References: statsmodels 0.15.0
// NegativeBinomial (Newton from the group means, converged; profile interval by refitting with the side coefficient
// fixed as an offset). R MASS::glm.nb 7.3 cannot fit this case (theta.ml runs to 5.7e11 with warnings; with
// init.theta = 0.224 it stops on NaN), so R is not a reference here. The likelihood is flat to 1e-5 near alpha = 4.4645
// because the log-gamma terms are about 4e10, so alpha is checked to 1e-4 relative.
// R 4.3.3 (make_refs_nbreg_limit.R): each model's likelihood maximised over theta, Poisson as the limit at infinity.
const LIM = JSON.parse(readFileSync(here('refs-nbreg-limit.json')));
for (const key of Object.keys(LIM)) test(`nbreg ${key}: theta without a finite maximum, model by model (R, 1e-6)`, () => {
  const c = LIM[key], K = c.df + 1;
  const r = G.nbreg({ sides: 'abc'.slice(0, K).split(''), y: c.y, exposure: c.exposure, side: c.side, ...(c.cov ? { covariates: { x: c.cov } } : {}) });
  assert.equal(r.ok, true);
  assert.equal(r.family, c.fullLimit ? 'poisson' : 'negative_binomial'); assert.equal(r.dispersion.thetaInfinite, c.fullLimit);
  assert.equal(r.test.smallerModel, c.smallLimit ? 'poisson' : 'negative_binomial');
  assert.equal(!!r.checks.find(x => x.id === 'alpha_at_zero'), c.fullLimit); // the Poisson limit is always stated
  if (!c.fullLimit) near(r.dispersion.theta, c.fullTheta, 1e-6, 'theta');
  if (!c.smallLimit) near(r.test.smallerTheta, c.smallTheta, 1e-6, 'smaller theta'); else assert.equal(r.test.smallerTheta, null);
  near(r.test.lr, c.lr, 1e-6, 'LR'); assert.equal(r.test.lrDf, c.df);
  c.ratios.forEach((q, i) => {
    const g = r.effect.ratios[i];
    near(g.estimate, q.estimate, 1e-6, 'ratio'); near(g.value * r.test.scale, q.lr, 1e-6, 'LR of the side (the F times the scale)');
  });
});

test('nbreg: the Poisson limit of the full model no longer makes the smaller model Poisson (the overstated LR)', () => {
  const c = LIM.lim2, r = G.nbreg({ sides: ['a', 'b'], y: c.y, exposure: c.exposure, side: c.side });
  const lrBothPoisson = 2 * c.y.reduce((s, v, i) => { // Poisson deviance of the one-rate model minus that of the two-rate model
    const tot = k => c.y.filter((_, j) => k == null || c.side[j] === k).reduce((a, b) => a + b, 0) / c.exposure.filter((_, j) => k == null || c.side[j] === k).reduce((a, b) => a + b, 0);
    return s + v * Math.log(tot(c.side[i]) / tot(null));
  }, 0);
  assert.ok(lrBothPoisson > r.test.lr + 1, `${lrBothPoisson} against ${r.test.lr}`);
  near(r.test.p, r.effect.ratios[0].p, 1e-9, 'two sides: the side P is the model P');
});

test('nbreg: the df of the model test is the rank difference when a covariate already spans a side', async () => {
  const side = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2], x = side.map(v => (v === 2 ? 1 : 0));
  const r = G.nbreg({ sides: ['a', 'b', 'c'], y: [3, 9, 1, 12, 7, 20, 2, 15, 30, 4, 50, 9], exposure: Array(12).fill(1), side, covariates: { x } });
  assert.equal(r.ok, true); assert.equal(r.test.lrDf, 1); assert.deepEqual(r.test.df, [1, 8]); near((await loadDist()).chi2Sf(r.test.lr, 1), 0.34337516258615586, 1e-9, 'the LR on 1 df, as before');
  near(r.test.pParts.commonTheta, (await loadDist()).fSf(r.test.lr / r.test.scale, 1, 8), 1e-12, 'P on F(1, 8): 9 residual df less 1 for theta');
  assert.deepEqual(r.test.thetaBySide.df, [1, 6], 'by side: the same rank difference; the aliased covariate left out, 12 - 3 - 3 df'); assert.equal(r.test.p, Math.max(r.test.pParts.commonTheta, r.test.thetaBySide.p));
});

test('nbreg: extreme counts (1e9 beside single digits) fit and match statsmodels', () => {
  const r = G.nbreg({ sides: ['a', 'b'], y: [1e9, 2e9, 3, 4, 5, 6], exposure: Array(6).fill(1), side: [0, 0, 0, 1, 1, 1] });
  assert.equal(r.ok, true); assert.equal(r.family, 'negative_binomial');
  const e = r.effect.ratios[0];
  near(e.estimate / (5 / (1e9 + 1)), 1, 1e-8, 'rate ratio = ratio of group means');
  near(r.dispersion.alpha / 4.46444603, 1, 1e-4, 'alpha (statsmodels 4.46444603)');
  near(e.seJoint / 1.74440936, 1, 1e-6, 'se of log ratio (statsmodels 1.74440936)');
  assert.equal(r.testReason, 'overdispersion_extreme'); // alpha 4.46: withheld, the fit itself still checked
  near(r.lr.value / 12.45518867, 1, 1e-6, 'LR vs intercept-only NB (statsmodels 12.45518867)');
  assert.equal(e.ci, null);
});

// statsmodels 0.15.0, SciPy 1.18.1 (make_refs_nbreg_low.py): a fitted theta under NB_THETA_LOW, the route at theta's lower limit.
const LOW = JSON.parse(readFileSync(here('refs-nbreg-low.json'))), dist0 = await loadDist();
for (const key of Object.keys(LOW).filter(k => k !== 'versions')) test(`nbreg ${key}: fitted theta under 1, test and limits at theta's lower limit (statsmodels, 1e-6)`, () => {
  const c = LOW[key], K = c.df + 1, rel = (a, b, m) => near(a / b, 1, 1e-6, m);
  const r = G.nbreg({ sides: 'abc'.slice(0, K).split(''), y: c.y, exposure: c.exposure, side: c.side, ...(c.cov ? { covariates: { x: c.cov } } : {}) });
  assert.equal(r.ok, true, r.reason); assert.equal(r.family, 'negative_binomial'); assert.ok(r.dispersion.theta < NB_THETA_LOW);
  rel(r.dispersion.theta, c.theta, 'theta'); rel(r.dispersion.seTheta, c.seTheta, 'se of theta'); rel(r.dispersion.thetaLower, c.thetaLow, 'lower limit'); rel(r.dispersion.seLogTheta, c.seTheta / c.theta, 'se of log theta');
  assert.equal(r.test.thetaBasis, 'lower_limit'); assert.equal(r.test.thetaUsed, r.dispersion.thetaLower); assert.equal(r.test.smallerTheta, r.dispersion.thetaLower);
  assert.deepEqual(r.test.df, [c.df, c.referenceDf]); rel(r.test.lr, c.lr, 'LR'); rel(r.test.scale, c.scale, 'scale'); rel(r.test.value, c.f, 'F'); rel(r.test.pParts.commonTheta, c.p, 'P');
  c.ratios.forEach((q, i) => { const g = r.effect.ratios[i], gc = g.ciParts.commonTheta;
    rel(g.estimate, q.estimate, 'ratio ' + i); rel(g.value, q.f, 'side F'); rel(g.pParts.commonTheta, q.p, 'side P'); rel(gc[0], q.ci[0], 'lower'); rel(gc[1], q.ci[1], 'upper'); rel(g.waldCi[0], q.waldCi[0], 'Wald lower'); rel(g.waldCi[1], q.waldCi[1], 'Wald upper');
    assert.ok((g.ci[0] > 1 || g.ci[1] < 1) === (g.p < 0.05), 'the interval and the P agree');
    if (K > 2) { assert.ok(g.pHolm >= q.pHolm * (1 - 1e-6), 'Holm on the larger P'); assert.equal(g.resultClass, 'C0_inconclusive'); } else assert.equal('pHolm' in g, false);
    rel(g.waldCi[1] / g.estimate, Math.exp(dist0.tInv(0.975, c.referenceDf) * Math.sqrt(c.scale) * g.seUsed), 'Wald limits are made from seUsed'); assert.ok(g.seUsed > g.seConditional, 'the se at the lower limit is the larger'); });
  if (key === 'lowreject') { assert.ok(r.test.p < 0.01 && r.effect.ratios[0].ci[0] > 1); assert.equal(r.resultClass, r.effect.ratios[0].resultClass); assert.notEqual(r.resultClass, 'C0_inconclusive'); assert.notEqual(r.resultClass, 'C7'); }
  assert.equal('testReason' in r, false); assert.equal(typeof r.sensitivity.sameClass, 'boolean');
});

test('nbreg: a quasi-Poisson limit that cannot be found leaves the sensitivity ratio without an interval and sameClass null', () => {
  const y = [0, 0, 7, 9, 15, 359, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5], side = y.map((_, i) => (i < 10 ? 0 : 1));
  const exposure = [1.691, 4.397, 3.288, 4.92, 2.55, 4.458, 2.961, 4.979, 2.585, 4.553, 1.328, 2.412, 1.989, 1.018, 3.387, 4.088, 0.887, 2.328, 4.789, 1.946];
  const x = [1.94, 0, 1.96, -1.84, -1.51, -1.87, 1.32, -1.13, -1, -0.84, -0.81, -1.46, 1.94, -1.08, -0.34, 0.03, -1.22, -0.73, 0.71, 1.55];
  const r = G.nbreg({ sides: ['a', 'b'], y, exposure, side, covariates: { x } });
  assert.equal(r.ok, true, r.reason); const q = r.sensitivity.result.ratios[0];
  assert.equal(q.ci, null); assert.equal(q.ciReason, 'interval_not_computed'); assert.equal(r.sensitivity.sameClass, null);
  assert.ok(!JSON.stringify(r).includes('NaN') && Object.values(r.effect.ratios[0]).every(v => !(typeof v === 'number' && Number.isNaN(v))), 'no NaN in the result');
});

// R 4.3.3 (make_refs_nbreg_size.R): the route written out from its definition.
const SIZE = JSON.parse(readFileSync(here('refs-nbreg-size.json')));
for (const key of Object.keys(SIZE)) test(`nbreg ${key}: Pearson-scaled F, its P, profile and Wald limits on the reference df (R, 1e-6)`, () => {
  const c = SIZE[key], K = c.df + 1;
  const r = G.nbreg({ sides: 'abc'.slice(0, K).split(''), y: c.y, exposure: c.exposure, side: c.side, ...(c.cov ? { covariates: { x: c.cov } } : {}) });
  assert.equal(r.ok, true, r.reason); assert.equal(r.family, c.fullLimit ? 'poisson' : 'negative_binomial');
  if (!c.fullLimit && c.fullTheta < NB_THETA_LOW) { // small theta: the test is made at theta's lower limit (refs-nbreg-low.json); theta and the estimates are still R's
    assert.equal(key, 'heavy'); assert.equal(r.test.thetaBasis, 'lower_limit'); near(r.dispersion.theta, c.fullTheta, 1e-6, 'theta');
    c.ratios.forEach((q, i) => near(r.effect.ratios[i].estimate, q.estimate, 1e-6, 'ratio'));
    return;
  }
  assert.equal(r.test.thetaBasis, c.fullLimit ? null : 'estimate'); assert.equal(r.test.thetaUsed, c.fullLimit ? null : r.dispersion.theta); assert.equal(r.dispersion.thetaLower, null);
  assert.equal(r.test.statistic, 'F'); assert.equal(r.test.method, 'likelihood_ratio_f_pearson_scaled'); assert.deepEqual(r.test.df, [c.df, c.referenceDf]); assert.equal(r.test.referenceDf, c.referenceDf); assert.equal(r.test.thetaCounted, !c.fullLimit);
  near(r.test.lr, c.lr, 1e-6, 'LR'); near(r.dispersion.pearsonRatio, c.pearsonRatio, 1e-6, 'Pearson ratio'); near(r.test.scale, c.scale, 1e-6, 'scale');
  near(r.test.value, c.f, 1e-6, 'F'); near(r.test.pParts.commonTheta, c.p, 1e-6, 'P');
  c.ratios.forEach((q, i) => {
    const g = r.effect.ratios[i], gc = g.ciParts.commonTheta;
    near(g.estimate, q.estimate, 1e-6, 'ratio'); near(gc[0], q.ci[0], 1e-6, 'lower'); near(gc[1], q.ci[1], 1e-6, 'upper');
    near(g.value, q.f, 1e-6, 'F of the side'); near(g.pParts.commonTheta, q.p, 1e-6, 'P of the side'); assert.deepEqual(g.df, [1, c.referenceDf]);
    near(g.waldCi[0], q.waldCi[0], 1e-6, 'Wald lower'); near(g.waldCi[1], q.waldCi[1], 1e-6, 'Wald upper');
  });
  assert.ok(r.test.p >= c.pChi2, 'never below the chi-squared P');
  if (key === 'stalled2') assert.ok(r.dispersion.thetaSearchBounded > 0, 'the bounded search on log theta ran'); // otherwise the case tests nothing new
});

test('nbreg: the F route is used at every size; a deliberate error (the chi-squared P or cutoff) is caught', async () => {
  const dist = await loadDist(), c = SIZE.three, r = G.nbreg({ sides: ['a', 'b'], y: c.y, exposure: c.exposure, side: c.side });
  // the P the chi-squared reference would give is far from the one given, and from the reference
  const wrong = dist.chi2Sf(r.test.lr, 1);
  assert.ok(Math.abs(wrong - c.p) > 0.1 && Math.abs(r.test.pParts.commonTheta - c.p) < 1e-6 * c.p, `chi-squared ${wrong} against ${c.p}`);
  // a P from F without the scale is wrong too
  assert.ok(Math.abs(dist.fSf(r.test.lr, 1, 3) - c.p) > 0.02);
  // and so is the residual df without the 1 taken off for theta (the rule before the independent checks)
  assert.deepEqual(r.test.df, [1, 3]); assert.ok(Math.abs(dist.fSf(r.test.lr / Math.max(1, r.dispersion.pearsonRatio), 1, 4) - c.p) > 0.02);
  // the interval is the set of ratios the same F does not reject: at each limit the scaled statistic equals t squared
  const t2 = dist.tInv(0.975, 3) ** 2, g = r.effect.ratios[0];
  for (const b of g.ciParts.commonTheta) {
    const at = G.nbreg({ sides: ['a', 'b'], y: c.y, exposure: c.exposure.map((e, i) => (c.side[i] === 1 ? e * b : e)), side: c.side });
    near(at.test.lr / r.test.scale, t2, 1e-5, 'LR at the limit over the scale of the fit = t squared');
  }
  assert.ok((g.ci[0] > 1 || g.ci[1] < 1) === (g.p < 0.05), 'the interval and the P agree');
  assert.equal(r.resultClass, 'C0_inconclusive'); assert.equal('unadjusted' in r, false); assert.equal('testReason' in r, false);
  // 30 a side with overdispersion: still the same route
  let seed = 7; const u = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const y2 = Array.from({ length: 60 }, (_, i) => Math.floor((i < 30 ? 2 : 5) * (0.2 + 4 * u() * u())));
  const w = G.nbreg({ sides: ['a', 'b'], y: y2, exposure: Array(60).fill(1), side: y2.map((_, i) => (i < 30 ? 0 : 1)) });
  assert.equal(w.family, 'negative_binomial'); assert.deepEqual(w.test.df, [1, 57]); assert.ok(w.test.p < 0.05 && w.effect.ratios[0].ci[0] > 1);
});

test('nbreg at two a side: the model with a theta per side has no residual df, so no P and no interval; the estimate stays (NOTES.md, step 4)', () => {
  const r = G.nbreg({ sides: ['a', 'b'], y: [3, 3, 9, 6], exposure: [0.904, 0.762, 0.69, 1.423], side: [0, 0, 1, 1] });
  assert.equal(r.ok, true, r.reason); const g = r.effect.ratios[0];
  assert.equal(r.test, null); assert.equal(r.testReason, 'theta_by_side_not_fitted'); assert.equal(g.reason, 'theta_by_side_not_fitted');
  assert.equal(g.ci, null); assert.equal(g.p, null); assert.ok(g.estimate > 0); assert.equal(r.resultClass, 'C7'); assert.equal(r.sensitivity.result, null);
});

test('nbreg when a fit at the lower limit of theta fails: no P and no interval anywhere, the estimate stays; a very small theta alone does not withhold', () => {
  const r = G.nbreg({ sides: ['a', 'b'], y: [1e9, 2e9, 3, 4, 5, 6], exposure: Array(6).fill(1), side: [0, 0, 0, 1, 1, 1] });
  assert.equal(r.ok, true, r.reason); assert.equal(r.family, 'negative_binomial'); assert.ok(r.dispersion.theta < NB_THETA_LOW && r.dispersion.thetaLower > 0, 'theta ' + r.dispersion.theta);
  assert.equal(r.test, null); assert.equal(r.testReason, 'overdispersion_extreme'); assert.deepEqual(r.cautions, [{ id: 'overdispersion_extreme', on: 'test' }]); assert.equal(r.resultClass, 'C7');
  const g = r.effect.ratios[0];
  for (const k of ['ci', 'open', 'waldCi', 'statistic', 'value', 'df', 'p', 'pShown']) assert.equal(g[k], null, k);
  assert.equal(g.reason, 'overdispersion_extreme'); assert.ok(g.estimate > 0 && g.seConditional > 0); assert.equal(r.effect.ci, null);
  assert.ok(r.lr.value >= 0 && !('p' in r.lr));
  // the quasi-Poisson sensitivity is withheld with it: no P or interval anywhere in the result
  assert.deepEqual(r.sensitivity, { id: 'quasi_poisson', basis: 'ta_g11_1', result: null, reason: 'overdispersion_extreme', sameClass: null });
  const leaks = []; (function walk(v, path) { if (v && typeof v === 'object') for (const [k, w] of Object.entries(v)) { if (/^(p|pShown|pHolm|pHolmShown|shown|ci|waldCi)$/.test(k) && w != null) leaks.push(path + '.' + k); walk(w, path + '.' + k); } })(r, 'r');
  assert.deepEqual(leaks, [], 'no P or interval left in a withheld result');
  // three sides: the Holm fields are null too
  const r3 = G.nbreg({ sides: ['a', 'b', 'c'], y: [1e9, 2e9, 3, 4, 5, 6, 7, 3e9, 2], exposure: Array(9).fill(1), side: [0, 0, 0, 1, 1, 1, 2, 2, 2] });
  assert.equal(r3.ok, true, r3.reason); assert.equal(r3.test, null); assert.equal(r3.testReason, 'overdispersion_extreme'); assert.equal(r3.effect.ratios.length, 2);
  for (const q of r3.effect.ratios) { for (const k of ['ci', 'p', 'pShown', 'pHolm', 'pHolmShown', 'statistic', 'df']) assert.equal(q[k], null, k); assert.equal(q.resultClass, 'C7'); assert.ok(q.estimate > 0); }
  assert.equal(r3.sensitivity.result, null); assert.equal(r3.sensitivity.reason, 'overdispersion_extreme');
  // a fitted theta of 0.097 (was withheld by a floor on theta): given, at theta's lower limit, with a wide interval
  const side = Array.from({ length: 20 }, (_, i) => (i < 10 ? 0 : 1)), ex = Array(20).fill(1);
  const y = [0, 0, 1, 0, 40, 0, 2, 0, 0, 95, 0, 3, 0, 150, 0, 0, 1, 0, 60, 0], w = G.nbreg({ sides: ['a', 'b'], y, exposure: ex, side });
  assert.ok(w.dispersion.theta < 0.1 && w.dispersion.thetaLower < w.dispersion.theta); assert.equal(w.test.thetaBasis, 'lower_limit');
  assert.ok(w.test.p > 0.5 && w.effect.ratios[0].ci[0] < 0.2 && w.effect.ratios[0].ci[1] > 5 && w.sensitivity.result.p > 0); assert.equal('testReason' in w, false);
});

test('nbreg on the Poisson limit: the quasi-Poisson dispersion is not allowed below 1', async () => {
  const dist = await loadDist(), y = [4, 5, 4, 5, 8, 9, 8, 9], side = [0, 0, 0, 0, 1, 1, 1, 1];
  const big = { sides: ['a', 'b'], y: Array(10).fill(y).flat(), exposure: Array(80).fill(1), side: Array(10).fill(side).flat() }, p = G.nbreg(big);
  assert.equal(p.family, 'poisson'); assert.deepEqual(p.counts.byGroup, [40, 40]); assert.equal(p.test.scale, 1); assert.deepEqual(p.test.df, [1, 78]);
  assert.deepEqual(p.cautions, [{ id: 'overdispersion_not_estimable', on: 'test' }]); assert.equal('cautions' in G.nbreg(nbIn(REF.nb2)), false);
  const q = p.sensitivity.result;
  assert.equal(q.dispersion, 1); assert.equal(q.dispersionFloor, 1); assert.ok(q.dispersionUnfloored < 0.1, 'the Pearson estimate was far below 1');
  // with the dispersion at 1 the quasi-Poisson F is the Poisson deviance difference: the two-rate against the one-rate model
  const dev = 2 * (40 * (4.5 * Math.log(4.5 / 6.5) + 8.5 * Math.log(8.5 / 6.5)));
  assert.ok(Math.abs(dist.fSf(dev, 1, 78) - q.p) < 1e-12, 'F = deviance difference / 1 on (1, 78)');
  near(p.test.p, q.p, 1e-9, 'here the main test and the floored sensitivity are the same F');
  // deliberate error: the unfloored dispersion would give a far smaller P; the test must tell the two apart
  assert.ok(dist.fSf(dev / q.dispersionUnfloored, 1, 78) < q.p / 1e6, 'an unfloored F would not pass as the floored one');
  const nb = G.nbreg(nbIn(REF.nb2)); assert.equal(nb.sensitivity.result.dispersionFloor, null);
});

test('groups.mjs has no static node:fs import (it must load in a browser)', () => {
  const src = readFileSync(new URL('../groups.mjs', import.meta.url), 'utf8');
  assert.equal(/^import[^\n]*['"]node:fs['"]/m.test(src), false);
});

// SciPy 1.14.1 and statsmodels 0.15.0 (make_refs_nbreg_sides.py): the test with a theta per side, written from its
// definition without Tally code (NOTES.md, "nbreg: theta by side, step 4"); the P given is the larger of the two tests
// and the interval the union of the two.
const SIDES = JSON.parse(readFileSync(here('refs-nbreg-sides.json')));
for (const key of Object.keys(SIDES).filter(k => k !== 'versions')) test(`nbreg ${key}: theta per side at its profile lower limit, larger P, union interval (SciPy, 1e-6)`, async () => {
  const c = SIDES[key], K = c.ratios.length + 1, rel = (a, b, m) => near(a / b, 1, 1e-6, m), dist = await loadDist();
  const r = G.nbreg({ sides: 'abc'.slice(0, K).split(''), y: c.y, exposure: c.exposure, side: c.side, ...(c.cov ? { covariates: { x: c.cov } } : {}) });
  assert.equal(r.ok, true, r.reason); assert.equal(r.test.thetaBasis, 'estimate'); rel(r.dispersion.theta, c.commonTheta, 'common theta');
  const t = r.test.thetaBySide; c.thetas.forEach((v, k) => rel(t.thetas[k], v, 'theta of side ' + k)); assert.deepEqual(r.dispersion.thetaBySide, t.thetas);
  assert.deepEqual(t.df, [K - 1, c.referenceDf]); rel(t.scale, c.scale, 'scale'); rel(t.lr, c.lr, 'LR'); rel(t.value, c.f, 'F'); rel(t.p, c.p, 'P');
  assert.equal(r.test.p, Math.max(r.test.pParts.commonTheta, t.p)); assert.equal(r.test.combination, 'larger_p_common_and_by_side');
  assert.ok(Math.abs(dist.fSf(t.value, K - 1, r.test.referenceDf) - c.p) > 1e-4 * c.p, 'the common reference df would give another P');
  c.ratios.forEach((q, i) => { const g = r.effect.ratios[i], b = g.ciParts.thetaBySide, a = g.ciParts.commonTheta;
    rel(g.thetaBySideEstimate, q.estimate, 'ratio by side'); rel(g.pParts.thetaBySide, q.p, 'side P'); rel(b[0], q.ci[0], 'lower'); rel(b[1], q.ci[1], 'upper');
    assert.equal(g.p, Math.max(g.pParts.commonTheta, g.pParts.thetaBySide)); assert.deepEqual(g.ci, [Math.min(a[0], b[0]), Math.max(a[1], b[1])]);
    assert.ok((g.ci[0] > 1 || g.ci[1] < 1) === (g.p < 0.05), 'the interval and the P agree'); });
});

test('nbreg: the side whose counts are more overdispersed no longer makes the P too small (theta 0.5 on 6 units, 3 on 20)', () => {
  // drawn with the generator of nbreg-size-sim.mjs (seed 424242): a true ratio of 1
  const y = [0, 2, 1, 0, 0, 0, 2, 6, 6, 8, 12, 2, 9, 2, 3, 8, 4, 2, 11, 3, 7, 1, 4, 3, 4, 2], side = y.map((_, i) => (i < 6 ? 0 : 1));
  const ex = [0.82, 0.55, 0.75, 1.45, 1.62, 1.25, 0.58, 2.64, 2.65, 2.72, 2.41, 1.81, 2.2, 2.78, 0.92, 2.98, 1.1, 1.82, 2.45, 0.92, 1.67, 2.44, 1.7, 1.6, 0.57, 1.01];
  const r = G.nbreg({ sides: ['a', 'b'], y, exposure: ex, side });
  assert.equal(r.ok, true, r.reason); const g = r.effect.ratios[0];
  assert.ok(r.test.thetaBySide.thetas[0] < r.test.thetaBySide.thetas[1], 'the small side has the smaller theta');
  assert.ok(g.pParts.commonTheta < 0.05 && g.p > 0.1 && g.p === g.pParts.thetaBySide && Math.abs(r.test.p - g.p) < 1e-12, 'common theta rejects; the P given does not');
  assert.ok(g.ciParts.commonTheta[0] > 1 && g.ci[0] < 1 && g.ci[1] > 1, 'and the interval given holds 1');
  assert.ok(g.ci[0] <= Math.min(...[g.ciParts.commonTheta[0], g.ciParts.thetaBySide[0]]) && (g.ci[0] > 1 || g.ci[1] < 1) === (g.p < 0.05));
});

test('nbreg theta by side with counts of 1e9: the per-side fit uses lgamma and digamma differences, so it stays fast (review of step 4)', () => {
  const t0 = Date.now(), r = G.nbreg({ sides: ['a', 'b'], y: [1e9, 2e9, 3, 4, 5, 6], exposure: Array(6).fill(1), side: [0, 0, 1, 1, 1, 1] });
  assert.ok(Date.now() - t0 < 5000, 'under 5 s (hours with a sum over the count)');
  assert.equal(r.ok, true, r.reason); assert.ok(r.test && r.test.thetaBySide && Number.isFinite(r.test.thetaBySide.p));
  assert.equal(r.test.p, Math.max(r.test.pParts.commonTheta, r.test.thetaBySide.p)); const g = r.effect.ratios[0];
  if (g.ci) assert.ok((g.ci[0] > 1 || g.ci[1] < 1) === (g.p < 0.05));
});
