// Catalogue 7.10: the fallback ladder for clustered data, ending in the cluster summary (7.1). Reference numbers:
// R lme4 and lm (numbers only), tally/docs/jobs/partly-finish/c/refs/make-ladder-refs.R -> refs-ladder.json.
// Tolerances: the cluster summary is closed-form least squares, so R and Tally agree to rounding (1e-10 relative);
// the mixed-model rungs as in slopes-ladder.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createMixed } from '../mixed.mjs';
import { createFallback } from '../fallback.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-ladder.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const mixed = createMixed({ la, dist }), lm = createLm({ la, dist });
const C = R.cages, data = C.data, S = R.slopes;
const model = { response: 'y', terms: ['trt'], random: [{ group: 'cage' }] };
const near = (got, want, rel, abs = 0, what = '') => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const failing = pred => ({ ...mixed, fit: (m, d) => (pred(m) ? { ok: false, reason: 'no-convergence' } : mixed.fit(m, d)) });
const noNaN = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(!Number.isNaN(o), `${path} is NaN`);
  else if (Array.isArray(o)) o.forEach((v, i) => noNaN(v, `${path}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) if (k !== 'fit' && k !== 'corr') noNaN(o[k], `${path}.${k}`);
};
const sameTable = (got, ref, label, rel = 1e-10) => {
  ref.coef.forEach((v, j) => { near(got.coefficients[j], v, rel, 0, `${label} coef ${j}`); near(got.se[j], ref.se[j], rel, 0, `${label} se ${j}`); near(got.t[j], ref.t[j], rel, 0, `${label} t ${j}`); near(got.p[j], ref.p[j], 1e-8, 0, `${label} p ${j}`); });
  assert.equal(got.dfResidual, ref.df);
};

test('7.10 step 1: the planned model fits and is the result (lme4)', () => {
  const r = createFallback({ mixed, lm, dist }).fallback(model, data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'mixed-fallback-ladder'); assert.equal(r.step, 'planned'); assert.equal(r.rung, 1);
  near(r.fit.criterion, C.mixed.remlCrit, 1e-8, 0, 'criterion'); C.mixed.fixef.forEach((b, j) => near(r.fit.coefficients[j], b, 1e-6, 0, 'fixef ' + j));
  assert.equal(r.n, data.y.length); assert.deepEqual(r.clusters, [{ group: 'cage', levels: 12 }]);
  noNaN(r);
});

test('7.10 step 2: planned model fails; slopes and correlations removed, cluster intercept kept (lme4)', () => {
  const m = { response: 'y', terms: ['g', 'x1', 'x2'], random: [{ group: 's', slopes: ['x1', 'x2'] }] };
  const r = createFallback({ mixed: failing(mm => mm.random.some(t => (t.slopes || []).length)), lm, dist }).fallback(m, S.data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.step, 'intercepts-only'); assert.equal(r.rung, 2);
  assert.deepEqual(r.steps.map(s => [s.step, s.outcome, s.reason ?? null]), [['planned', 'failed', 'no-convergence'], ['intercepts-only', 'fitted', null]]);
  near(r.fit.criterion, S.reml.int.crit, 1e-8, 0, 'criterion');
  assert.ok(r.warnings.includes('planned_model_not_fitted_fallback_used'));
  // "stepwise": the finer ladder of 7.7 sits between the planned model and intercepts only
  const fine = createFallback({ mixed: failing(mm => mm.random.some(t => (t.slopes || []).length > 1 && t.covariance !== 'diagonal')), lm, dist }).fallback(m, S.data, { simplify: 'stepwise' });
  assert.equal(fine.ok, true, fine.reason); assert.equal(fine.step, 'simplified'); assert.equal(fine.structure, 'no-correlations');
  near(fine.fit.criterion, S.reml.diag.crit, 1e-8, 0, 'stepwise criterion');
});

test('7.10 step 3: every mixed model fails; the cluster summary always computes (R lm on cage means; size weights only on request)', () => {
  const eq = createFallback({ mixed: failing(() => true), lm, dist }).fallback(model, data);
  assert.equal(eq.ok, true, eq.reason); assert.equal(eq.summary.weights, 'equal'); sameTable(eq.summary, C.unweighted, 'default equal weights'); assert.equal(eq.summary.unweighted, undefined);
  const r = createFallback({ mixed: failing(() => true), lm, dist }).fallback(model, data, { weights: 'size' });
  assert.ok(r.summary.warnings.includes('size_weights_valid_only_if_clusters_do_not_differ_beyond_their_members'));
  assert.equal(r.ok, true, r.reason); assert.equal(r.step, 'cluster-summary'); assert.equal(r.rung, 2); // no slopes: the plan has two steps
  assert.deepEqual(r.steps.map(s => [s.step, s.outcome]), [['planned', 'failed'], ['cluster-summary', 'computed']]);
  const s = r.summary;
  assert.equal(s.analysis, 'cluster-summary'); assert.equal(s.n, 12); assert.equal(s.nValues, data.y.length); assert.equal(s.weights, 'size');
  sameTable(s, C.weighted, 'weighted'); near(s.sigma, C.weighted.sigma, 1e-10, 0, 'sigma');
  sameTable(s.unweighted, C.unweighted, 'unweighted');
  // the unweighted summary of two groups is the equal-variance t test on the cage means
  near(Math.abs(s.unweighted.t[1]), Math.abs(C.ttest.t), 1e-10, 0, 't test'); near(s.unweighted.p[1], C.ttest.p, 1e-8, 0, 't test p');
  noNaN(r);
});

test('7.1 cluster summary: three treatments, one-way ANOVA on cage means (R anova(lm))', () => {
  const fb = createFallback({ mixed, lm, dist }), d3 = { ...data, trt: C.three.trt };
  const w = fb.clusterSummary(model, d3, { weights: 'size' }), u = fb.clusterSummary(model, d3);
  assert.equal(w.ok, true, w.reason); assert.equal(u.ok, true, u.reason);
  for (const [got, ref, label] of [[w, C.three.weighted, 'weighted'], [u, C.three.unweighted, 'equal']]) {
    const row = got.anova.find(a => a.term === 'trt');
    near(row.F, ref.F, 1e-10, 0, label + ' F'); assert.equal(row.df, ref.df1); assert.equal(got.dfResidual, ref.df2); near(row.p, ref.p, 1e-8, 0, label + ' p');
  }
  assert.equal(u.weights, 'equal'); assert.equal(u.unweighted, undefined);
});

test('7.1 nested data: the unit is the cage; larvae never count as units, and equal cage sizes need no weights', () => {
  const fb = createFallback({ mixed, lm, dist });
  const s = fb.clusterSummary(model, data, { weights: 'size' });
  assert.equal(s.n, 12); assert.equal(s.dfResidual, 10); assert.deepEqual(s.sizes, { min: 3, max: 6, equal: false });
  assert.deepEqual(s.data.n, C.means.n);
  s.data.y.forEach((v, i) => near(v, C.means.y[C.means.cage.indexOf(s.data.cage[i])], 1e-12, 0, 'cage mean ' + i));
  // doubling every larva doubles every cage size: the cage means, the weights' ratios and so every number stay the same
  const twice = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.concat(v)]));
  const t = fb.clusterSummary(model, twice, { weights: 'size' });
  assert.equal(t.n, 12); assert.equal(t.dfResidual, 10);
  t.coefficients.forEach((v, j) => { near(v, s.coefficients[j], 1e-12, 0, 'coef'); near(t.se[j], s.se[j], 1e-10, 0, 'se'); });
  // balanced: weighted and unweighted are one analysis
  const keep = []; const seen = {}; data.cage.forEach((c, i) => { seen[c] = (seen[c] || 0) + 1; if (seen[c] <= 3) keep.push(i); });
  const bal = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, keep.map(i => v[i])]));
  const b = fb.clusterSummary(model, bal, { weights: 'size' });
  assert.equal(b.ok, true); assert.equal(b.weights, 'equal'); assert.equal(b.sizes.equal, true); assert.equal(b.unweighted, undefined);
});

test('7.10 the last step cannot compute: said plainly, with the reason', () => {
  const fb = createFallback({ mixed: failing(() => true), lm, dist });
  // a predictor that varies inside the cluster cannot be analysed on one value per cluster
  const m = { response: 'y', terms: ['g', 'x1'], random: [{ group: 's' }] };
  const r = fb.fallback(m, S.data);
  assert.equal(r.ok, false); assert.equal(r.analysis, 'mixed-fallback-ladder'); assert.equal(r.reason, 'predictor-varies-within-cluster'); assert.deepEqual(r.columns, ['x1']);
  assert.equal(r.steps.at(-1).step, 'cluster-summary'); assert.equal(r.steps.at(-1).outcome, 'not-possible');
  // one cage per treatment: no residual degrees of freedom
  const idx = data.cage.map((c, i) => (c === 'c01' || c === 'c07' ? i : -1)).filter(i => i >= 0);
  const two = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, idx.map(i => v[i])]));
  const t = fb.clusterSummary(model, two);
  assert.equal(t.ok, false); assert.equal(t.analysis, 'cluster-summary'); assert.equal(t.reason, 'too-few-clusters');
  // crossed grouping: which factor is the unit must be said
  const x = fb.fallback({ response: 'y', terms: [], random: [{ group: 'cage' }, { group: 'trt' }] }, data);
  assert.equal(x.ok, false); assert.equal(x.reason, 'cluster-not-named'); assert.equal(x.steps.at(-1).outcome, 'not-possible');
});

test('7.10 rule: a boundary fit is valid and stays at step 1; the second optimiser start is a diagnostic, never a gate', () => {
  // cage effects removed: the cage variance is estimated at zero
  const flat = { ...data, y: data.y.map((v, i) => 20 + ((i * 37) % 11) / 3 + (data.trt[i] === 'B' ? 1 : 0)) };
  const r = createFallback({ mixed, lm, dist }).fallback(model, flat);
  assert.equal(r.ok, true, r.reason); assert.equal(r.step, 'planned');
  assert.equal(r.fit.singular, true); assert.equal(r.boundary, true); assert.ok(r.warnings.includes('boundary_fit_valid_variance_estimated_as_zero'));
  assert.equal(typeof r.secondStart.agree, 'boolean');
  // starts that disagree: reported, the step is not left
  const wobble = { ...mixed, fit: (m, d) => { const f = mixed.fit(m, d); return f.ok ? { ...f, convergence: { ...f.convergence, startsAgree: false } } : f; } };
  const w = createFallback({ mixed: wobble, lm, dist }).fallback(model, data);
  assert.equal(w.step, 'planned'); assert.equal(w.secondStart.agree, false); assert.ok(w.warnings.includes('optimiser_starts_disagree'));
});

test('7.10 bad input: a refusal in the common shape, never a throw, never NaN', () => {
  const fb = createFallback({ mixed, lm, dist });
  const refused = (r, reason, analysis = 'mixed-fallback-ladder') => { assert.equal(r.ok, false); assert.equal(r.analysis, analysis); assert.equal(r.reason, reason, JSON.stringify(r).slice(0, 300)); noNaN(r); };
  refused(fb.fallback(null, data), 'bad-model');
  refused(fb.fallback(model, undefined), 'bad-data');
  refused(fb.fallback(model, { ...data, y: data.y.map((v, i) => (i === 2 ? NaN : v)) }), 'missing-values');
  refused(fb.fallback(model, { ...data, y: data.y.map(v => String(v)) }), 'response-not-numeric');
  refused(fb.fallback(model, { ...data, y: data.y.map(() => 7) }), 'response-constant');
  refused(fb.fallback(model, { ...data, cage: data.cage.map(() => 'one') }), 'too-few-clusters');
  refused(fb.fallback(model, data, { simplify: 'by-p-value' }), 'bad-option');
  refused(fb.fallback(model, data, { cluster: 'absent' }), 'missing-column');
  refused(fb.clusterSummary(model, data, { weights: 'optimal' }), 'bad-option', 'cluster-summary');
  refused(fb.clusterSummary(null, data), 'bad-model', 'cluster-summary');
  refused(fb.clusterSummary(model, { y: [1, 2, 3], trt: ['A', 'B', 'A'], cage: ['a', 'b', 'c'] }), 'too-few-values', 'cluster-summary');
});

// ---- added after review round 1 (REVIEW-7.10.md) ----
const W = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/sim-cluster-weights.json'), 'utf8'));

test('7.1 review 2: why equal weights are the default: the stored simulation (R) shows size weights do not hold the 5% error rate', () => {
  const band = 4 * W.monteCarloSE;
  for (const icc of ['icc0.05', 'icc0.2', 'icc0.5']) { assert.ok(W.typeIError[icc].size > 0.05 + band, icc + ' size'); assert.ok(W.typeIError[icc].equal <= 0.05 + band, icc + ' equal'); }
  assert.ok(W.typeIError.icc0.equal <= 0.05 + band);
});

test('7.1 review 1: a cluster named by two columns keeps the treatment that is one of them; the cluster itself as a fixed term is refused', () => {
  const fb = createFallback({ mixed, lm, dist }), local = data.cage.map(v => 'k' + (((Number(v.slice(1)) - 1) % 6) + 1)), d2 = { ...data, cage: local };
  const m2 = { response: 'y', terms: ['trt'], random: [{ group: ['trt', 'cage'] }] };
  const s = fb.clusterSummary(m2, d2);
  assert.equal(s.ok, true, s.reason); assert.equal(s.n, 12); assert.deepEqual(s.names, ['(Intercept)', 'trtB']);
  sameTable(s, C.unweighted, 'two-column cluster'); assert.equal(s.anova.length, 1);
  sameTable(fb.clusterSummary(model, d2, { cluster: ['trt', 'cage'] }), C.unweighted, 'cluster option');
  // one column of a two-column cluster is an ordinary predictor (here the reused label, 6 levels): kept and shown, never dropped
  const lab = fb.clusterSummary({ ...m2, terms: ['trt', 'cage'] }, d2);
  assert.equal(lab.ok, true, lab.reason); assert.equal(lab.names.length, 7); assert.equal(lab.dfResidual, 5); assert.deepEqual(lab.anova.map(a => a.term), ['trt', 'cage']);
  // the two together are the cluster itself
  const r = fb.clusterSummary({ ...m2, terms: ['trt', 'trt:cage'] }, d2);
  assert.equal(r.ok, false); assert.equal(r.reason, 'cluster-is-a-fixed-term');
  assert.equal(fb.clusterSummary({ ...model, terms: ['trt', 'cage'] }, data).reason, 'cluster-is-a-fixed-term');
});

test('7.10 review 3 and 4: options that are not an object; a very large number of clusters', () => {
  const fb = createFallback({ mixed, lm, dist });
  assert.equal(fb.clusterSummary(model, data, null).ok, true); assert.equal(fb.fallback(model, data, null).ok, true);
  assert.equal(fb.clusterSummary(model, data, 3).reason, 'bad-option'); assert.equal(fb.fallback(model, data, 'x').reason, 'bad-option');
  const k = 130000, big = { y: [], trt: [], cage: [] };
  for (let i = 0; i < k; i++) for (let j = 0; j < 2; j++) { big.y.push(((i * 7 + j * 3) % 11) + (i % 2)); big.trt.push(i % 2 ? 'B' : 'A'); big.cage.push(i); }
  const s = fb.clusterSummary(model, big);
  assert.equal(s.ok, true, s.reason); assert.equal(s.n, k); assert.equal(s.dfResidual, k - 2); noNaN(s);
});

test('7.1 review 5: a response far from zero keeps its digits (the same data plus 1e9 gives the same table, intercept moved by 1e9)', () => {
  const fb = createFallback({ mixed, lm, dist }), far = { ...data, y: data.y.map(v => v + 1e9) };
  for (const [opt, ref] of [[{}, C.unweighted], [{ weights: 'size' }, C.weighted]]) {
    const s = fb.clusterSummary(model, far, opt);
    assert.equal(s.ok, true, s.reason);
    near(s.coefficients[0], ref.coef[0] + 1e9, 1e-15, 1e-6, 'intercept'); near(s.coefficients[1], ref.coef[1], 1e-6, 0, 'slope'); near(s.se[1], ref.se[1], 1e-6, 0, 'se'); near(s.t[1], ref.t[1], 1e-6, 0, 't');
    near(s.se[0], ref.se[0], 1e-6, 0, 'se intercept'); near(s.t[0], (ref.coef[0] + 1e9) / ref.se[0], 1e-6, 0, 't intercept');
    near(s.anova[0].F, ref.t[1] ** 2, 1e-6, 0, 'F is t squared'); near(s.sigma, ref.sigma, 1e-6, 0, 'sigma');
  }
});

test('7.1 review 6 and 8: a perfect fit and equal cluster means are refused by name; an intercept-only summary of two clusters computes', () => {
  const fb = createFallback({ mixed, lm, dist });
  const perfect = fb.clusterSummary(model, { ...data, y: data.trt.map(t => (t === 'B' ? 2 : 1)) });
  assert.equal(perfect.ok, false); assert.equal(perfect.reason, 'no-residual-variation'); noNaN(perfect);
  const cnt = {}; const same = { ...data, y: data.cage.map(c => { cnt[c] = (cnt[c] || 0) + 1; return cnt[c] % 2 ? 4 : 6; }) };
  const sizes2 = Object.fromEntries(Object.entries(same).map(([k2, v]) => [k2, v.filter((_, i) => { const c = data.cage[i]; return data.cage.slice(0, i + 1).filter(z => z === c).length <= 2; })]));
  assert.equal(fb.clusterSummary(model, sizes2).reason, 'no-variation-between-clusters');
  const two = fb.clusterSummary({ response: 'y', terms: [], random: [{ group: 'cage' }] }, { y: [1, 2, 3, 5, 6, 7], cage: ['a', 'a', 'a', 'b', 'b', 'b'] });
  assert.equal(two.ok, true, two.reason); assert.equal(two.n, 2); assert.equal(two.dfResidual, 1); near(two.coefficients[0], 4, 1e-12, 0, 'mean of two cluster means'); near(two.se[0], 2, 1e-12, 0, 'se');
});

test('7.10 review 10: when the fit gives no convergence record the second start is unknown, not "agrees"', () => {
  const bare = { ...mixed, fit: (m, d) => { const f = mixed.fit(m, d); if (!f.ok) return f; const { convergence, ...rest } = f; return rest; } };
  assert.equal(createFallback({ mixed: bare, lm, dist }).fallback(model, data).secondStart.agree, null);
});
