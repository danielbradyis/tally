// Cox additions (NOTES-COX-2.md) against R 4.3.3, survival 3.5.8 and coxphf 1.13.4: case weights and
// offsets, Firth's penalised likelihood with profile limits, the robust score test, Harrell's C and
// its SE, martingale / deviance / score / Schoenfeld / dfbeta(s) residuals, baseline and predicted
// curves, and a profile whose refit fails. Reference numbers: test/cox2-r.json, made by test/cox2-r.R
// from data simulated there (stored in the JSON). Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('cox2-r.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
// every element within abs + rel |R value|
const near = (label, got, want, rel = 1e-8, abs = 1e-10) => {
  const g = [got].flat(3), w = [want].flat(3);
  assert.equal(g.length, w.length, `${label}: ${g.length} values, R has ${w.length}`);
  g.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - w[i]) <= abs + rel * Math.abs(w[i]), `${label}[${i}]: got ${v}, R ${w[i]}`));
};
const cols = (rows, ...keys) => Object.fromEntries(keys.map((k) => [k, rows.map((r) => r[k])]));

const d1 = cols(R.syn1.data, 'time', 'event', 'st', 'cl', 'w', 'o', 'x1', 'x2');
const syn1 = (extra = {}) => ({ time: d1.time, event: d1.event, strata: d1.st, weights: d1.w, offset: d1.o, x: { x1: d1.x1, x2: d1.x2 }, ...extra });
const d2 = cols(R.syn2.data, 'id', 'start', 'stop', 'event', 'x', 'z');
const syn2 = (extra = {}) => ({ start: d2.start, stop: d2.stop, event: d2.event, x: { x: d2.x, z: d2.z }, ...extra });

// the outputs every case shares
function checkFit(label, f, r, profile, zero) {
  assert.equal(f.ok, true, label);
  near(`${label} coef`, f.coefficients, r.coef);
  near(`${label} model SE`, f.se, r.se);
  near(`${label} log partial likelihood (null, fitted)`, [f.logLikNull, f.logLik], r.loglik, 1e-12);
  near(`${label} score test`, f.tests.score.statistic, r.score, 1e-9);
  near(`${label} Wald test`, f.tests.wald.statistic, r.wald, 1e-8);
  near(`${label} martingale`, sv.residuals(f, { type: 'martingale' }), r.mart);
  near(`${label} deviance`, sv.residuals(f, { type: 'deviance' }), r.dev);
  near(`${label} score residuals`, sv.residuals(f, { type: 'score' }), r.scoreres);
  near(`${label} dfbeta`, sv.residuals(f, { type: 'dfbeta' }), r.dfbeta);
  near(`${label} dfbetas`, sv.residuals(f, { type: 'dfbetas' }), r.dfbetas);
  const sc = sv.residuals(f, { type: 'schoenfeld' });
  const ord = sc.time.map((_, k) => k).sort((a, b) => sc.stratum[a] - sc.stratum[b] || sc.time[a] - sc.time[b] || sc.row[a] - sc.row[b]);
  near(`${label} Schoenfeld times`, ord.map((k) => sc.time[k]), r.sch_time, 0, 0);
  near(`${label} Schoenfeld`, ord.map((k) => sc.residuals[k]), r.sch);
  const c = sv.concordance(f);
  near(`${label} concordance`, c.concordance, r.concordance, 1e-12);
  near(`${label} concordance SE`, c.se, r.concordance_se, 1e-9);
  near(`${label} concordant, discordant, tied predictor`, [c.concordant, c.discordant, c.tiedPredictor], r.concordance_count, 1e-12);
  const sf = sv.survfit(f, profile), sf0 = sv.survfit(f, zero);
  assert.equal(sf.variance, 'model');
  sf.curves.forEach((cv, s) => {
    const rc = r.curve[s];
    near(`${label} curve ${s} time`, cv.time, rc.time, 0, 0);
    near(`${label} curve ${s} at risk`, cv.atRisk, rc.n_risk, 1e-12);
    near(`${label} curve ${s} events`, cv.nEvents, rc.n_event, 1e-12);
    near(`${label} curve ${s} cumulative hazard`, cv.cumhaz, rc.cumhaz);
    near(`${label} curve ${s} survival`, cv.survival, rc.surv);
    near(`${label} curve ${s} SE of H`, cv.se, rc.se);
    near(`${label} curve ${s} lower`, cv.lower, rc.lower);
    near(`${label} curve ${s} upper`, cv.upper, rc.upper);
    near(`${label} curve ${s} at zero`, sf0.curves[s].cumhaz, r.curve0[s].cumhaz);
    near(`${label} curve ${s} baseline`, cv.baseline, r.curve0[s].cumhaz);
  });
}

test('weights, offset, strata, tied times: Efron and Breslow against coxph (robust = FALSE)', () => {
  for (const ties of ['efron', 'breslow']) {
    const f = sv.cox(syn1(), { ties });
    assert.equal(f.weighted, true); assert.equal(f.offset, true);
    checkFit('syn1 ' + ties, f, R.syn1[ties], { x: { x1: 0.5, x2: 1 }, offset: 0.2 }, { x: { x1: 0, x2: 0 }, offset: 0 });
  }
});
test('(start, stop] rows: residuals, concordance and curves against coxph', () => {
  checkFit('syn2', sv.cox(syn2()), R.syn2.efron, { x: { x: -0.3, z: 1 } }, { x: { x: 0, z: 0 } });
});
test('cluster-robust variance and robust score test with weights and offset', () => {
  const C = R.syn1.cluster, f = sv.cox(syn1({ cluster: d1.cl }));
  near('weighted robust SE', f.cluster.se, C.robust_se);
  near('robust Wald', f.cluster.wald.statistic, C.robust_wald, 1e-9);
  // R's rscore leaves the offset out; the reference is u'(S'S)^-1 u from R's score residuals at beta = 0
  near('robust score test with offset', f.cluster.score.statistic, C.rscore_offset_by_residuals, 1e-9);
  assert.equal(f.cluster.score.df, 2); assert.equal(f.cluster.score.information, true);
  const g = sv.cox(syn1({ cluster: d1.cl, offset: undefined }));
  near('no offset: coef', g.coefficients, C.noofs_coef);
  near('no offset: robust SE', g.cluster.se, C.noofs_robust_se);
  near('no offset: robust score test = coxph rscore', g.cluster.score.statistic, C.noofs_rscore, 1e-9);
  const u = sv.cox(syn1({ cluster: d1.cl, offset: undefined, weights: undefined }));
  near('unweighted robust score test', u.cluster.score.statistic, R.syn1.unweighted_cluster.rscore, 1e-9);
  near('unweighted robust SE', u.cluster.se, R.syn1.unweighted_cluster.robust_se);
  const s2 = sv.cox(syn2({ cluster: d2.id }));
  near('(start, stop] robust SE', s2.cluster.se, R.syn2.cluster.robust_se);
  near('(start, stop] robust score test', s2.cluster.score.statistic, R.syn2.cluster.rscore, 1e-9);
});
test('profile limits with weights and offset (R: offset refits, uniroot)', () => {
  const [q] = sv.profile(sv.cox(syn1()), { which: ['x1'] });
  near('profile limits x1', [q.lower, q.upper], R.syn1.profile_x1, 1e-8);
});

test('Firth (coxphf): estimates, variance, penalised LR, profile limits and P', () => {
  const d3 = cols(R.firth.data, 'time', 'event', 'x', 'z');
  const cases = { z: { z: d3.z }, xz: { x: d3.x, z: d3.z }, x_only: { x: d3.x } };
  for (const [key, x] of Object.entries(cases)) {
    const r = R.firth[key], f = sv.cox({ time: d3.time, event: d3.event, x }, { firth: true });
    assert.equal(f.ok, true, key); assert.equal(f.ties, 'breslow'); assert.equal(f.inference, 'firth-profile');
    near(`${key} coef`, f.coefficients, r.coef, 1e-8);
    near(`${key} variance`, f.cov, r.var, 1e-7);
    near(`${key} penalised log-likelihood ratio`, f.tests.lr.statistic, 2 * (r.loglik[1] - r.loglik[0]), 1e-9);
    near(`${key} penalised log-likelihoods (null, fitted)`, [f.logLikNull, f.logLik], r.loglik, 1e-10);
    near(`${key} profile lower (HR)`, f.lower, r.lower, 1e-7);
    near(`${key} profile upper (HR)`, f.upper, r.upper, 1e-7);
    near(`${key} penalised LR P`, f.p, r.prob, 1e-6, 1e-15);
    near(`${key} Wald P (information)`, f.wald.p, r.wald_prob, 1e-7, 1e-15);
    assert.equal(f.tests.score, null); assert.equal(f.tests.wald, null);
  }
  // without Firth the same data have no finite maximum, and the refusal points to Firth
  const plain = sv.cox({ time: d3.time, event: d3.event, x: cases.z }, { ties: 'breslow' });
  assert.equal(plain.ok, false); assert.equal(plain.reason, 'monotone-likelihood'); assert.equal(plain.alternative, 'firth');
  assert.ok(R.firth.coxph_z < -15, 'coxph diverges on the same data');
});
test('Firth refuses what coxphf cannot check', () => {
  const d = { time: [1, 2, 3, 4], event: [1, 1, 0, 1], x: { a: [0, 1, 0, 1] } };
  assert.throws(() => sv.cox(d, { firth: true, ties: 'efron' }), TypeError);
  assert.throws(() => sv.cox({ ...d, weights: [1, 1, 2, 1] }, { firth: true }), TypeError);
  assert.throws(() => sv.cox({ ...d, strata: [1, 1, 2, 2] }, { firth: true }), TypeError);
  const f = sv.cox(d, { firth: true });
  for (const call of [() => sv.zph(f), () => sv.residuals(f), () => sv.survfit(f, { x: { a: 0 } })]) assert.throws(call, TypeError);
});

test('a profile refit that fails gives NaN and the failed flag, never an open side (R fails the same refit)', () => {
  const F = R.failed_refit, d = cols(F.data, 'time', 'event', 'x0', 'x1');
  assert.match(F.r_refit, /did not converge/);
  const f = sv.cox({ time: d.time, event: d.event, x: { x0: d.x0, x1: d.x1 } });
  near('fit', f.coefficients, F.coef, 1e-8);
  const [q] = sv.profile(f, { which: ['x0'] });
  assert.equal(q.upperFailed, true); assert.equal(q.upperOpen, false);
  assert.ok(Number.isNaN(q.upper) && Number.isNaN(q.hrUpper));
  assert.equal(q.lowerFailed, false);
  // the refit at R's trial value, done directly with the offset: refused, as in R
  const g = sv.cox({ time: d.time, event: d.event, offset: d.x0.map((v) => v * F.b), x: { x1: d.x1 } });
  assert.equal(g.ok, false); assert.equal(g.reason, 'not-converged');
});

test('input checks: weights, offset, survfit profile, zph with weights, overflow', () => {
  const d = { time: [1, 2, 3, 4, 5], event: [1, 1, 0, 1, 1], x: { a: [0, 1, 0, 1, 1] } };
  assert.throws(() => sv.cox({ ...d, weights: [1, 0, 1, 1, 1] }), TypeError);
  assert.throws(() => sv.cox({ ...d, weights: [1, 1, 1] }), TypeError);
  assert.throws(() => sv.cox({ ...d, offset: [0, NaN, 0, 0, 0] }), TypeError);
  const f = sv.cox({ ...d, offset: [0, 0.1, 0, 0, 0] });
  assert.throws(() => sv.survfit(f), TypeError);
  assert.throws(() => sv.survfit(f, { x: { a: 1 } }), TypeError); // offset needed
  assert.throws(() => sv.survfit(sv.cox(d), { x: { a: 1 }, offset: 5 }), TypeError); // no offset in the model
  assert.equal(sv.cox({ ...d, weights: [1, 2, 1, 1, 1] }).weightsNonInteger, false);
  assert.equal(sv.cox({ ...d, weights: [1, 2.5, 1, 1, 1] }).weightsNonInteger, true);
  assert.throws(() => sv.residuals(f, { type: 'pearson' }), TypeError);
  assert.equal(sv.zph(sv.cox({ ...d, weights: [1, 2, 1, 1, 1] })).weighted, true); // part Cox-3: zph with weights is R-checked (cox3-r.test.mjs)
  const o = sv.cox({ ...d, offset: [0, 800, 0, 0, 0] });
  assert.equal(o.ok, false); assert.equal(o.reason, 'overflow');
});

test('Kaplan-Meier median and its limits at an exact 0.5 stretch follow R (midpoint when the curve drops later)', () => {
  for (const [k, c] of R.km_median.entries()) {
    const groups = sv.km({ time: c.time, event: c.event, group: c.group }).groups;
    groups.forEach((g, j) => {
      const want = [c.median, c.lcl, c.ucl].map((v) => [v].flat()[j]).map((v) => (v == null || v === 'NA' ? null : v));
      assert.deepEqual([g.median, g.medianLower, g.medianUpper], want, `set ${k} group ${g.group}`);
    });
  }
  assert.equal(R.km_median[0].median, 5.5); assert.equal(R.km_median[3].median, 6); // midpoints
  assert.equal(R.km_median[2].median, 2); // the stretch runs to the end: its start
});
