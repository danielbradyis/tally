// GLM core against R 4.3.3 (glm, MASS glm.nb and confint, logistf, brglm2): refs-r.json is made
// by make_refs_glm.R on synthetic seeded data (numbers only, no code taken). Run: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm, lgamma } from '../glm.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('refs-r.json'), 'utf8'));
const refs = new Map(R.cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const glm = createGlm({ la, dist });

const close = (got, want, rel, abs) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
function misses(label, got, want, rel, abs, out = []) {
  if (Array.isArray(want)) { assert.equal(got.length, want.length, label + ': length'); want.forEach((w, i) => misses(label + '[' + i + ']', got[i], w, rel, abs, out)); }
  else if (!close(got, want, rel, abs)) out.push(`${label}: got ${got}, expected ${want}`);
  return out;
}
const fitOf = (id) => { const c = refs.get(id); const f = glm.fit(c.model, c.data); assert.equal(f.ok, true, id + ': ' + f.reason); return [c, f]; };
const KEYS = ['coefficients', 'se', 'deviance', 'nullDeviance', 'dfResidual', 'pearsonChi2', 'logLik', 'aic', 'dispersion', 'theta', 'penalizedLogLik'];

test('R glm, glm.nb, logistf, brglm2: estimates, SEs, deviances, likelihoods, AIC, residuals', () => {
  let values = 0;
  for (const [id, c] of refs) {
    const [, f] = fitOf(id), bad = [], { rel, abs } = c.tol;
    for (const k of KEYS) if (k in c.expect) { misses(k, f[k], c.expect[k], k === 'theta' ? c.tol.relTheta : rel, abs, bad); values += [].concat(c.expect[k]).length; }
    // Wald p: relative error grows as z^2 times that of z (p ~ 4e-35 at z = 12.4 moves 2e-7 for 1e-9 in z), so 1e-6 below 1e-20
    if (c.expect.p && !c.model.firth) { c.expect.p.forEach((w, j) => misses('p[' + j + ']', f.pValues[j], w, w < 1e-20 ? 1e-6 : Math.max(rel, 1e-7), 1e-300, bad)); values += c.expect.p.length; }
    for (const [k, g] of [['fitted', f.fitted], ['residualsDeviance', f.residuals.deviance], ['residualsPearson', f.residuals.pearson], ['leverage', f.leverage]])
      if (c.expect[k]) { misses(k, g, c.expect[k], 1e-7, 1e-9, bad); values += c.expect[k].length; }
    if (c.expect.seTheta) misses('seTheta', f.seTheta, c.expect.seTheta, 1e-7, 0, bad);
    if (c.expect.thetaPolished) misses('theta vs theta.ml run to 1e-13', f.theta, c.expect.thetaPolished, c.tol.relTheta, 0, bad);
    if (c.expect.seJoint) misses('seJoint', f.seJoint, c.expect.seJoint, c.tol.relSeJoint, 0, bad);
    if (c.expect.brglm2) { misses('brglm2 coefficients', f.coefficients, c.expect.brglm2.coefficients, 1e-7, 1e-9, bad); misses('brglm2 se', f.se, c.expect.brglm2.se, 1e-7, 1e-9, bad); }
    if (c.expect.logistf) { // logistf's own PL limits and p where it converged (its upper limits under separation did not)
      const rows = glm.profile(f), L = c.expect.logistf;
      rows.forEach((r, j) => { misses('logistf lower ' + r.name, r.lower, L.lower[j], 1e-6, 1e-8, bad); misses('logistf p ' + r.name, r.lr.p, L.p[j], 1e-6, 1e-300, bad);
        if (!id.endsWith('separated')) misses('logistf upper ' + r.name, r.upper, L.upper[j], 1e-6, 1e-8, bad); });
    }
    assert.deepEqual(bad, [], id);
  }
  assert.ok(refs.size === 13 && values > 1300, 'cases ' + refs.size + ', values ' + values);
});

test('R: profile-likelihood limits and likelihood-ratio tests (uniroot on R refits; logistf for Firth)', () => {
  let n = 0;
  for (const [id, c] of refs) {
    if (!c.expect.profile) continue;
    const [, f] = fitOf(id), rows = glm.profile(f), bad = [];
    rows.forEach((r, j) => {
      misses('limits ' + r.name, [r.lower, r.upper], c.expect.profile[j], c.tol.relProfile, 1e-9, bad);
      assert.ok(!r.lowerOpen && !r.upperOpen, id + ' ' + r.name);
      if (c.expect.lr) misses('lr ' + r.name, r.lr.statistic, c.expect.lr[j], c.tol.relP || 1e-7, 1e-9, bad);
      if (c.expect.lrP) misses('lr p ' + r.name, r.lr.p, c.expect.lrP[j], c.tol.relP || 1e-7, 1e-300, bad);
      n += 2;
    });
    assert.deepEqual(bad, [], id);
  }
  assert.ok(n >= 50, 'limits checked: ' + n);
});

test('R: MASS confint (grid profile, spline interpolated) agrees to its own accuracy', () => {
  for (const [id, c] of refs) {
    const mass = c.expect.confintMASS || c.expect.confintMASSThetaFixed;
    if (!mass) continue;
    // MASS's limits for glm.nb hold theta fixed, so they sit inside ours; MASS uses the normal
    // cutoff for quasi families, ours (and SETTLED point 3) the t cutoff on the residual df.
    const want = c.expect.confintMASSThetaFixed ? null : c.expect.profileNormalCutoff || c.expect.profile;
    if (want) assert.deepEqual(misses(id + ' MASS', mass, want, c.tol.relMASS, 1e-6), [], id);
    if (c.expect.confintMASSThetaFixed) c.expect.profile.forEach((lim, j) => assert.ok(lim[0] < mass[j][0] && mass[j][1] < lim[1], id + ' theta-fixed limits lie inside'));
  }
});

test('logistf var is the augmented-data information (X\'W(1+h)X)^-1, not Heinze and Schemper\'s (X\'WX)^-1', () => {
  // engine se = brglm2 = (X'WX)^-1 (checked above); logistf 1.26.1 weights each row by w(1 + h): reproduce its numbers from the engine's fit
  for (const id of ['r.firth.logit.binary', 'r.firth.logit.separated']) {
    const [c, f] = fitOf(id), X = c.model.terms.map(t => c.data[t]), n = c.data.y.length, k = X.length + 1;
    const rows = Array.from({ length: n }, (_, i) => { const p = f.fitted[i], r = Math.sqrt(p * (1 - p) * (1 + f.leverage[i])); return [1, ...X.map(col => col[i])].map(v => v * r); });
    const inv = la.lstsq(rows, new Array(n).fill(0)).xtxInv;
    assert.equal(inv.length, k);
    assert.deepEqual(misses(id, inv.map((r, j) => Math.sqrt(r[j])), c.expect.logistf.se, 1e-7, 1e-10), [], id);
    assert.ok(c.expect.logistf.se.every((s, j) => s < f.se[j] * 0.97), id + ': logistf SEs are smaller');
  }
});

test('R: nested-model tests (anova LRT, anova F, logistf terms.fit)', () => {
  for (const id of ['r.logit.binary', 'r.quasipoisson.offset', 'r.firth.logit.binary', 'r.gamma.log', 'r.gamma.inverse.weights', 'r.invgauss.inverseSquared', 'r.invgauss.log.weights']) {
    const [c, f] = fitOf(id), x = c.expect.compare;
    const terms = x.dropTerms ? c.model.terms.filter(t => !x.dropTerms.includes(t)) : x.keepTerms;
    const r = glm.compare(glm.fit({ ...c.model, terms }, c.data), f);
    if (x.F !== undefined) assert.deepEqual(misses(id, [r.statistic, r.df1, r.df2, r.p], [x.F, x.df1, x.df2, x.p], 1e-7, 1e-12), [], id);
    else assert.deepEqual(misses(id, [r.difference, r.df, r.p], [x.difference, x.df, x.p], 1e-7, 1e-12), [], id);
  }
});

test('R: gamma and inverse Gaussian AIC, R convention reproduced from the engine fit by the stated conversion', () => {
  // Engine (statsmodels): logLik at the Pearson dispersion phi with shape w / phi, AIC = -2 logLik + 2 rank (checked
  // above against the same quantity evaluated in R). R: logLik at phiR = deviance / sum(w), and for gamma shape 1 / phiR
  // with each row's log density times w (R's Gamma()$aic); AIC = -2 logLik + 2 (rank + 1).
  const ids = ['r.gamma.log', 'r.gamma.inverse.weights', 'r.invgauss.inverseSquared', 'r.invgauss.log.weights'];
  for (const id of ids) {
    const [c, f] = fitOf(id), x = c.expect, y = c.data.y, w = c.data.w || y.map(() => 1), bad = [];
    assert.equal(f.aicConvention, 'statsmodels', id);
    misses('aic = -2 logLik + 2 rank', f.aic, -2 * f.logLik + 2 * f.rank, 1e-12, 0, bad);
    const sw = w.reduce((a, b) => a + b, 0), phiR = f.deviance / sw;
    let ll = 0;
    y.forEach((yi, i) => {
      const mu = f.fitted[i];
      ll += c.model.family === 'gamma'
        ? w[i] * ((1 / phiR) * Math.log(yi / (mu * phiR)) - yi / (mu * phiR) - Math.log(yi) - lgamma(1 / phiR))
        : w[i] * (-0.5 * Math.log(2 * Math.PI * phiR * yi ** 3) - (yi - mu) ** 2 / (2 * phiR * yi * mu * mu));
    });
    misses('dispersionR', phiR, x.dispersionR, 1e-8, 0, bad);
    misses('logLikR', ll, x.logLikR, 1e-8, 1e-10, bad);
    misses('aicR', -2 * ll + 2 * (f.rank + 1), x.aicR, 1e-8, 1e-10, bad);
    assert.equal(f.rank, x.rank, id);
    assert.deepEqual(bad, [], id);
    assert.ok(Math.abs(f.aic - x.aicR) > 1, id + ': the two conventions differ');
  }
});

test('validation(): every key an R case checks is validated, for exactly the configurations checked', () => {
  const unv = id => { const [, f] = fitOf(id); return f.unvalidated || []; };
  // every R case: no key the case checks is listed as unvalidated
  const keyOf = { p: 'pValues', residualsDeviance: 'residuals', residualsPearson: 'residuals' };
  for (const [id, c] of refs) {
    const u = unv(id);
    for (const k of Object.keys(c.expect)) assert.ok(!u.includes(keyOf[k] || k), id + ': ' + (keyOf[k] || k) + ' is R-checked but unvalidated');
  }
  const want = {
    'r.logit.binary': [], 'r.probit.grouped': ['residuals', 'leverage'], 'r.cloglog.grouped': ['residuals', 'leverage'],
    'r.poisson.offset.weights': [], 'r.quasipoisson.offset': ['residuals', 'leverage', 'fitted'],
    'r.negbin.offset': ['residuals', 'leverage', 'fitted'],
    'r.firth.logit.binary': ['residuals', 'leverage', 'fitted', 'deviance', 'nullDeviance', 'pearsonChi2', 'pValues', 'logLik', 'aic'],
    'r.gamma.log': [], 'r.gamma.inverse.weights': [], 'r.invgauss.inverseSquared': [], 'r.invgauss.log.weights': [],
  };
  for (const [id, u] of Object.entries(want)) assert.deepEqual(unv(id).slice().sort(), u.slice().sort(), id);
  // configurations no case checks stay unvalidated
  const c = refs.get('r.quasipoisson.offset'), q = refs.get('r.probit.grouped');
  const nbFixed = glm.fit({ ...c.model, family: 'negativeBinomial', dispersion: undefined, theta: 2 }, c.data);
  assert.deepEqual(nbFixed.unvalidated.slice().sort(), ['aic', 'fitted', 'leverage', 'nullDeviance', 'pValues', 'residuals'], 'fixed theta');
  const qb = glm.fit({ ...q.model, dispersion: 'estimate' }, q.data);
  assert.equal(qb.validated, 'selfOnly');
  assert.deepEqual(qb.unvalidated.slice().sort(), ['aic', 'deviance', 'fitted', 'leverage', 'nullDeviance', 'pearsonChi2', 'residuals'], 'quasi-binomial probit');
});
