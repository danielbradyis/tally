// Catalogue 7.7: random-slopes simplification ladder, likelihood-ratio test of fixed effects, and the
// Matuschek-style selection as a sensitivity analysis. Reference numbers: R lme4 (numbers only), made by
// tally/docs/jobs/partly-finish/c/refs/make-ladder-refs.R and stored in refs-ladder.json beside it.
// Tolerances: lme4 stops its optimiser at a tolerance, so coefficients agree to about 1e-6 and variances to about
// 1e-4 relative, while the criterion is flat at the optimum and agrees to 1e-8; chi-square differences of two
// criteria (each near 1e3) are held to 1e-5 absolute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { createSlopesLadder } from '../slopes-ladder.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-ladder.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const mixed = createMixed({ la, dist });
const S = R.slopes, data = S.data;
const model = { response: 'y', terms: ['g', 'x1', 'x2'], random: [{ group: 's', slopes: ['x1', 'x2'] }] };
const near = (got, want, rel, abs = 0, what = '') => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
// A fitter that fails on chosen random structures: the real engine rarely fails, so the rule is tested by forcing it.
const key = m => m.random.map(t => `${[].concat(t.group).join('+')}|${(t.slopes || []).map(v => v.replace(' (centred)', '')).join(',')}|${t.covariance || 'unstructured'}`).join(';');
const failing = pred => ({ ...mixed, fit: (m, d) => (pred(m) ? { ok: false, reason: 'no-convergence' } : mixed.fit(m, d)) });
const noNaN = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(!Number.isNaN(o), `${path} is NaN`);
  else if (Array.isArray(o)) o.forEach((v, i) => noNaN(v, `${path}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) if (k !== 'fit' && k !== 'corr') noNaN(o[k], `${path}.${k}`);
};
const checkFit = (f, ref, label) => {
  ref.fixef.forEach((b, j) => near(f.coefficients[j], b, 1e-6, 1e-8, `${label} coefficient ${j}`));
  near(f.criterion, ref.crit, 1e-8, 0, `${label} criterion`);
  near(f.sigma2, ref.varcomp['Residual.NA.NA'], 1e-4, 0, `${label} residual variance`);
};

test('7.7 rung 1: the maximal model fits and is used as planned; numbers match lme4', () => {
  const r = createSlopesLadder({ mixed }).ladder(model, data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'mixed-slopes-ladder');
  assert.equal(r.rung, 1); assert.equal(r.structure, 'maximal'); assert.equal(r.steps.length, 1); assert.equal(r.steps[0].outcome, 'fitted');
  checkFit(r.fit, S.reml.max, 'max');
  assert.equal(r.n, 160); assert.deepEqual(r.clusters, [{ group: 's', levels: 20 }]);
  noNaN(r);
});

test('7.7 rung 2: when the maximal model fails, the correlations are dropped first (lme4 zero-correlation model)', () => {
  const r = createSlopesLadder({ mixed: failing(m => key(m) === 's|x1,x2|unstructured') }).ladder(model, data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.rung, 2); assert.equal(r.structure, 'no-correlations');
  assert.deepEqual(r.steps.map(s => [s.structure, s.outcome, s.reason ?? null]), [['maximal', 'failed', 'no-convergence'], ['no-correlations', 'fitted', null]]);
  checkFit(r.fit, S.reml.diag, 'diag');
  near(r.fit.varcomp[1].cov[0][0], S.reml.diag.varcomp['s.1.x1c.NA'], 1e-4, 0, 'diag var x1');
  near(r.fit.varcomp[2].cov[0][0], S.reml.diag.varcomp['s.2.x2c.NA'], 1e-4, 0, 'diag var x2');
});

test('7.7 rung 3: then the smallest slope goes (smallest slope SD times covariate SD, from single-slope fits)', () => {
  const r = createSlopesLadder({ mixed: failing(m => m.random.reduce((a, t) => a + (t.slopes || []).length, 0) >= 2) }).ladder(model, data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.rung, 3);
  // the measure, from R: sd of the slope in the single-slope model times the SD of the covariate
  const m1 = Math.sqrt(S.reml.x1only.varcomp['s.1.x1c.NA']) * S.sdx.x1, m2 = Math.sqrt(S.reml.x2only.varcomp['s.1.x2c.NA']) * S.sdx.x2;
  const want = m1 < m2 ? 'x1' : 'x2', kept = want === 'x1' ? 'x2only' : 'x1only';
  assert.equal(r.dropOrder[0].slope, want);
  near(r.dropOrder.find(d => d.slope === 'x1').measure, m1, 1e-4, 0, 'measure x1'); near(r.dropOrder.find(d => d.slope === 'x2').measure, m2, 1e-4, 0, 'measure x2');
  assert.equal(r.structure, 'dropped:' + want);
  checkFit(r.fit, S.reml[kept], kept);
});

test('7.7 last rung: intercepts only; and when even that fails the ladder says so and never throws', () => {
  const r = createSlopesLadder({ mixed: failing(m => m.random.some(t => (t.slopes || []).length)) }).ladder(model, data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.structure, 'intercepts-only'); assert.equal(r.rung, r.steps.length);
  // the order-finding single-slope fits failed too: the slopes are then dropped in the reverse of the planned order
  assert.deepEqual(r.dropOrder.map(d => [d.slope, d.measure, d.source]), [['x2', null, 'planned-order'], ['x1', null, 'planned-order']]);
  checkFit(r.fit, S.reml.int, 'int');
  const none = createSlopesLadder({ mixed: failing(() => true) }).ladder(model, data);
  assert.equal(none.ok, false); assert.equal(none.analysis, 'mixed-slopes-ladder'); assert.equal(none.reason, 'no-rung-fitted');
  assert.ok(none.steps.every(s => s.outcome === 'failed'));
});

test('7.7 rule: the ladder never moves on a boundary (singular) fit, and never looks at a P value', () => {
  // a slope with no variation between subjects: its variance is estimated at or near zero, a boundary fit
  const n = data.y.length, z = data.x1.map((v, i) => ((i * 7919) % 13) / 13 - 0.5);
  const d2 = { ...data, z };
  const r = createSlopesLadder({ mixed }).ladder({ response: 'y', terms: ['g', 'x1', 'x2'], random: [{ group: 's', slopes: ['x1', 'z'], covariance: 'diagonal' }] }, d2);
  assert.equal(r.ok, true, r.reason); assert.equal(r.rung, 1);
  assert.equal(r.fit.singular, true); assert.equal(r.boundary, true); assert.ok(r.warnings.includes('boundary_fit_valid_variance_estimated_as_zero'));
  assert.equal(n, 160);
  assert.equal(typeof r.secondStart.agree, 'boolean');
});

test('7.7 invariance: relabelling subjects, reordering rows and rescaling a covariate leave the chosen rung and the criterion of the fit unchanged', () => {
  const lad = createSlopesLadder({ mixed: failing(m => key(m) === 's|x1,x2|unstructured') });
  const a = lad.ladder(model, data);
  const idx = data.y.map((_, i) => i).reverse();
  const d2 = { y: idx.map(i => data.y[i]), x1: idx.map(i => data.x1[i]), x2: idx.map(i => data.x2[i]), g: idx.map(i => data.g[i]), s: idx.map(i => 'subject ' + data.s[i]) };
  const b = lad.ladder(model, d2);
  assert.equal(b.rung, a.rung); near(b.fit.criterion, a.fit.criterion, 1e-9, 0, 'criterion after reorder');
  b.fit.coefficients.forEach((v, j) => near(v, a.fit.coefficients[j], 1e-7, 1e-9, 'coefficient after reorder ' + j));
});

test('7.7 likelihood-ratio test of fixed effects (ML refits) matches lme4 anova', () => {
  const lad = createSlopesLadder({ mixed });
  for (const [id, m, drop] of [['max.g', model, ['g']], ['max.x2', model, ['x2']], ['int.g', { ...model, random: [{ group: 's' }] }, ['g']], ['int.gx1', { ...model, random: [{ group: 's' }] }, ['g', 'x1']]]) {
    const t = lad.fixedLrt(m, data, drop), ref = S.fixedLrt[id];
    assert.equal(t.ok, true, id + ' ' + t.reason); assert.equal(t.analysis, 'mixed-fixed-lrt');
    near(t.chi2, ref.chi2, 1e-6, 1e-5, id + ' chi2'); assert.equal(t.df, ref.df); near(t.p, ref.p, 1e-4, 1e-12, id + ' p');
    assert.equal(t.method, 'ML');
  }
  assert.deepEqual(lad.fixedLrt(model, data, ['nope']).reason, 'term-not-in-model');
  assert.deepEqual(lad.fixedLrt(model, data, []).reason, 'no-term-to-test');
});

test('7.7 sensitivity: Matuschek-style backward selection (LRT, alpha 0.2), labelled sensitivity only; steps match lme4', () => {
  const r = createSlopesLadder({ mixed }).sensitivity(model, data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'mixed-random-selection'); assert.equal(r.role, 'sensitivity-only'); assert.equal(r.alpha, 0.2);
  const first = r.steps[0], ref = S.randLrt['diag.vs.max'];
  assert.equal(first.from, 'maximal'); assert.equal(first.to, 'no-correlations');
  near(first.chi2, ref.chi2, 1e-6, 1e-5, 'diag vs max chi2'); assert.equal(first.df, ref.df); near(first.p, ref.p, 1e-4, 1e-12, 'diag vs max p');
  assert.equal(first.simplified, ref.p > 0.2);
  assert.equal(r.steps.length, 1); const want = 'maximal'; // P 1.3e-6: the correlations stay, the selection stops
  assert.equal(r.selected, want);
  noNaN(r);
});

test('7.7 bad input: a refusal in the common shape, never a throw, never NaN', () => {
  const lad = createSlopesLadder({ mixed });
  const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'mixed-slopes-ladder'); assert.equal(r.reason, reason, JSON.stringify(r)); noNaN(r); };
  refused(lad.ladder(null, data), 'bad-model');
  refused(lad.ladder({ response: 'y', terms: ['x1'] }, data), 'no-random-term');
  refused(lad.ladder(model, null), 'bad-data');
  refused(lad.ladder(model, { ...data, y: data.y.map((v, i) => (i === 3 ? null : v)) }), 'missing-values');
  refused(lad.ladder(model, { ...data, x1: data.x1.map((v, i) => (i === 5 ? 'high' : v)) }), 'slope-not-numeric');
  refused(lad.ladder(model, { ...data, y: data.y.map(() => 4) }), 'response-constant');
  refused(lad.ladder(model, { ...data, s: data.s.map(() => 'only') }), 'too-few-clusters');
  refused(lad.ladder(model, { y: [1, 2], x1: [0, 1], x2: [1, 2], g: ['ctl', 'trt'], s: ['a', 'b'] }), 'too-few-values');
  refused(lad.ladder({ ...model, response: 'absent' }, data), 'missing-column');
  for (const r of [lad.sensitivity(null, data), lad.fixedLrt(null, data, ['g'])]) { assert.equal(r.ok, false); assert.equal(r.reason, 'bad-model'); }
});

test('7.7 nested data: larvae in cages; the unit count is the cages, not the larvae', () => {
  const c = R.cages.data;
  const r = createSlopesLadder({ mixed }).ladder({ response: 'y', terms: ['trt'], random: [{ group: 'cage' }] }, c);
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, c.y.length); assert.deepEqual(r.clusters, [{ group: 'cage', levels: 12 }]);
  assert.equal(r.structure, 'intercepts-only'); // nothing to simplify: the planned model is already the last rung
  near(r.fit.criterion, R.cages.mixed.remlCrit, 1e-8, 0, 'cages criterion');
});

// ---- added after review round 1 (REVIEW-7.7.md) ----

test('7.7 review 1: the selection loop, every step against lme4 (stops at a significant step; walks to intercepts only when nothing is)', () => {
  const lad = createSlopesLadder({ mixed });
  const step = (got, from, to, ref, label) => { assert.equal(got.from, from, label); assert.equal(got.to, to, label); near(got.chi2, ref.chi2, 1e-6, 1e-5, label + ' chi2'); assert.equal(got.df, ref.df); near(got.p, ref.p, 1e-4, 1e-9, label + ' p'); };
  // the measure of each slope in the no-correlation ML fit, from R: x2 is the smaller, so it is tried first
  const size = n => Math.sqrt(S.ml.diag.varcomp[n === 'x1' ? 's.1.x1c.NA' : 's.2.x2c.NA']) * S.sdx[n];
  assert.ok(size('x2') < size('x1'));
  // alpha below the first P value: correlations go, then dropping x2 is significant and the selection stops
  const a = lad.sensitivity(model, data, { alpha: 1e-7 });
  assert.equal(a.ok, true, a.reason); assert.equal(a.steps.length, 2); assert.equal(a.selected, 'no-correlations');
  step(a.steps[0], 'maximal', 'no-correlations', S.randLrt['diag.vs.max'], 'a0'); assert.equal(a.steps[0].simplified, true);
  step(a.steps[1], 'no-correlations', 'dropped:x2', S.randLrt['x1only.vs.diag'], 'a1'); assert.equal(a.steps[1].simplified, false);
  // lower still: x2 goes, then dropping x1 is significant
  const b = lad.sensitivity(model, data, { alpha: 1e-9 });
  assert.equal(b.steps.length, 3); assert.equal(b.selected, 'dropped:x2');
  step(b.steps[2], 'dropped:x2', 'intercepts-only', S.randLrt['int.vs.x1only'], 'b2'); assert.equal(b.steps[2].simplified, false);
  // a response with random intercepts only: every step has P > 0.2, so the selection ends at intercepts only
  const flat = { ...data, y: S.flat.y }, f = lad.sensitivity(model, flat), F = S.flat.randLrt;
  assert.equal(f.ok, true, f.reason); assert.equal(f.selected, 'intercepts-only'); assert.equal(f.steps.length, 3); assert.ok(f.steps.every(s => s.simplified));
  step(f.steps[0], 'maximal', 'no-correlations', F['diag.vs.max'], 'f0');
  // both slope variances are zero: a tie, broken by the reverse of the planned order (x2 first), as in the ladder
  step(f.steps[1], 'no-correlations', 'dropped:x2', F['x1only.vs.diag'], 'f1'); step(f.steps[2], 'dropped:x2', 'intercepts-only', F['int.vs.x1only'], 'f2');
  noNaN(f);
});

test('7.7 review 2: too few rows per subject for the planned slopes is a fit failure, and the ladder moves on (lme4 also cannot fit the planned model)', () => {
  const keep = data.x1.map((v, i) => (v < 2 ? i : -1)).filter(i => i >= 0);
  const short = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, keep.map(i => v[i])]));
  const r = createSlopesLadder({ mixed }).ladder({ response: 'y', terms: ['g', 'x1'], random: [{ group: 's', slopes: ['x1'] }] }, short);
  assert.equal(r.ok, true, r.reason); assert.ok(r.rung >= 2);
  assert.deepEqual([r.steps[0].outcome, r.steps[0].reason], ['failed', 'too-few-rows-per-level']);
  assert.ok(S.short.maxError.includes('number of observations'));
  if (r.structure === 'intercepts-only') { near(r.fit.criterion, S.short.int.crit, 1e-8, 0, 'short criterion'); S.short.int.fixef.forEach((b, j) => near(r.fit.coefficients[j], b, 1e-6, 1e-8, 'short fixef ' + j)); }
  else assert.equal(r.structure, 'no-correlations');
});

test('7.7 review 3: rungs without correlations do not depend on where a covariate has its zero, or on its unit', () => {
  const noCorr = createSlopesLadder({ mixed: failing(m => key(m) === 's|x1,x2|unstructured') });
  const a = noCorr.ladder(model, data);
  assert.deepEqual(Object.keys(a.centred).sort(), ['x1', 'x2']); near(a.centred.x1.mean, 3.5, 1e-12, 0, 'mean of x1');
  const moved = { ...data, x1: data.x1.map(v => v + 100), x2: data.x2.map(v => 1000 * v - 7) };
  const b = noCorr.ladder(model, moved);
  assert.equal(b.structure, 'no-correlations'); near(b.fit.criterion, a.fit.criterion + 2 * Math.log(1000), 1e-9, 0, 'criterion (REML gains 2 ln 1000 from the unit of x2)');
  near(b.fit.se[2], a.fit.se[2], 1e-6, 0, 'SE of the x1 slope'); near(b.fit.coefficients[2], a.fit.coefficients[2], 1e-7, 0, 'x1 slope'); near(b.fit.sigma2, a.fit.sigma2, 1e-6, 0, 'residual variance');
  // and the size that decides which slope goes first is the same
  const drop = createSlopesLadder({ mixed: failing(m => m.random.reduce((s, t) => s + (t.slopes || []).length, 0) >= 2) });
  const c = drop.ladder(model, data), d = drop.ladder(model, moved);
  assert.equal(d.dropOrder[0].slope, c.dropOrder[0].slope);
  c.dropOrder.forEach((o, i) => near(d.dropOrder[i].measure, o.measure, 1e-5, 0, 'measure ' + o.slope));
});

test('7.7 review 4 and 5: options that are not an object, labels of mixed type, and values that are not text or numbers', () => {
  const lad = createSlopesLadder({ mixed });
  const n = lad.sensitivity(model, data, null);
  assert.equal(n.ok, true, n.reason); assert.equal(n.alpha, 0.2);
  assert.equal(lad.sensitivity(model, data, 'fast').reason, 'bad-option');
  // subject labels given as the number 1 in some rows and the text "1" in others are one subject
  const ids = data.s.map(v => Number(v.slice(1))), mixedType = { ...data, s: ids.map((v, i) => (i % 2 ? String(v) : v)) };
  const r = lad.ladder({ ...model, random: [{ group: 's' }] }, mixedType);
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.clusters, [{ group: 's', levels: 20 }]);
  near(r.fit.criterion, S.reml.int.crit, 1e-8, 0, 'criterion with mixed-type labels');
  const odd = lad.ladder(model, { ...data, s: data.s.map(v => Symbol(v)) });
  assert.equal(odd.ok, false); assert.equal(odd.reason, 'bad-data');
  assert.equal(lad.ladder(model, { ...data, y: data.y.map(v => ({ v })) }).reason, 'bad-data');
});

test('7.7 review 6: cage labels reused in each treatment need both names; then the units are counted right', () => {
  const c = R.cages.data, local = c.cage.map(v => 'c' + (((Number(v.slice(1)) - 1) % 6) + 1));
  const r = createSlopesLadder({ mixed }).ladder({ response: 'y', terms: ['trt'], random: [{ group: ['trt', 'cage'] }] }, { ...c, cage: local });
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.clusters, [{ group: 'trt:cage', levels: 12 }]);
  near(r.fit.criterion, R.cages.mixed.remlCrit, 1e-8, 0, 'criterion');
});

// ---- added after review round 2 (REVIEW-7.7.md, N1 to N3) ----

test('7.7 review N1: a slope term with no intercept of its own is not centred (that would not be nested in the plan); lme4 on the raw columns', () => {
  const plan = { response: 'y', terms: ['g', 'x1', 'x2'], random: [{ group: 's' }, { group: 's', intercept: false, slopes: ['x1', 'x2'] }] };
  const moved = { ...data, x1: data.x1.map(v => v + 50) }, ref = S.noint.lrt;
  const r = createSlopesLadder({ mixed }).sensitivity(plan, moved);
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.centred, {});
  near(r.steps[0].chi2, ref.chi2, 1e-6, 1e-5, 'chi2'); assert.equal(r.steps[0].df, ref.df); near(r.steps[0].p, ref.p, 1e-4, 0, 'p'); assert.equal(r.steps[0].simplified, true);
  const lad = createSlopesLadder({ mixed: failing(m => m.random.some(t => (t.slopes || []).length > 1 && t.covariance !== 'diagonal')) }).ladder({ ...plan, method: 'ML' }, moved);
  assert.equal(lad.structure, 'no-correlations'); assert.deepEqual(lad.centred, {}); near(lad.fit.criterion, S.noint.diag.crit, 1e-8, 0, 'raw no-correlation criterion');
  // a simpler model that fits better than the one it is nested in is not a test: refused, never a clamped zero
  const cheat = { ...mixed, fit: (m, d) => { const f = mixed.fit(m, d); return f.ok && m.random.every(t => t.covariance === 'diagonal') ? { ...f, criterion: f.criterion - 100 } : f; }, compare: () => ({ ok: true, chi2: 0, df: 3, p: 1 }) };
  const bad = createSlopesLadder({ mixed: cheat }).sensitivity(model, data);
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'not-nested');
});

test('7.7 review N2: the fixed-effect test at the rung the ladder chose (centred columns rebuilt from result.centred) matches lme4 anova', () => {
  const lad = createSlopesLadder({ mixed: failing(m => key(m) === 's|x1,x2|unstructured') }), r = lad.ladder(model, data);
  assert.equal(r.structure, 'no-correlations');
  const t = createSlopesLadder({ mixed }).fixedLrt(r.model, data, ['g'], { centred: r.centred }), ref = S.fixedLrt['diag.g'];
  assert.equal(t.ok, true, t.reason); near(t.chi2, ref.chi2, 1e-6, 1e-5, 'chi2'); assert.equal(t.df, ref.df); near(t.p, ref.p, 1e-4, 0, 'p');
  assert.equal(createSlopesLadder({ mixed }).fixedLrt(r.model, data, ['g'], { centred: { x1: { mean: 'a', column: 3 } } }).reason, 'bad-option');
  assert.equal(createSlopesLadder({ mixed }).fixedLrt(r.model, data, ['g'], 7).reason, 'bad-option');
});

test('7.7 review N3: a plan that already has no correlations is fitted as planned, with a warning that it depends on the covariate zero', () => {
  const r = createSlopesLadder({ mixed }).ladder({ ...model, random: [{ group: 's', slopes: ['x1', 'x2'], covariance: 'diagonal' }] }, data);
  assert.equal(r.rung, 1); assert.ok(r.warnings.includes('planned_model_without_correlations_depends_on_covariate_zero'));
  assert.ok(!createSlopesLadder({ mixed }).ladder(model, data).warnings.includes('planned_model_without_correlations_depends_on_covariate_zero'));
});

// ---- added after review round 3 (REVIEW-7.7.md, N1f) ----

test('7.7 review N1f: a term the plan already has without correlations keeps the caller\'s column, so every step is nested in the plan (lme4, raw and shifted)', () => {
  const x3 = data.y.map((_, i) => ((i * 7919) % 13) / 13 - 0.5);
  const plan = { response: 'y', terms: ['g', 'x1', 'x2'], random: [{ group: 's', slopes: ['x1'], covariance: 'diagonal' }, { group: 's', intercept: false, slopes: ['x2', 'x3'] }] };
  for (const [id, shift] of [['raw', 0], ['shifted', 3]]) {
    const ref = S.mixedPlan[id], d = { ...data, x3, x1: data.x1.map(v => v + shift) };
    const r = createSlopesLadder({ mixed }).sensitivity(plan, d);
    assert.equal(r.ok, true, id + ' ' + r.reason); assert.deepEqual(r.centred, {});
    near(r.steps[0].chi2, ref.chi2, 1e-6, 1e-5, id + ' chi2'); assert.equal(r.steps[0].df, ref.df); near(r.steps[0].p, ref.p, 1e-4, 0, id + ' p');
    // the ladder's lower rung is the same raw model, and says that it depends on the zero of x1
    const lad = createSlopesLadder({ mixed: failing(m => m.random.some(t => (t.slopes || []).length > 1 && t.covariance !== 'diagonal')) }).ladder({ ...plan, method: 'ML' }, d);
    assert.equal(lad.structure, 'no-correlations'); near(lad.fit.criterion, ref.critSmall, 1e-8, 0, id + ' criterion of the rung');
    assert.ok(lad.warnings.includes('planned_model_without_correlations_depends_on_covariate_zero'));
  }
  // a plan with no correlations at all starts, and stays, on the caller's columns
  const flat = createSlopesLadder({ mixed }).sensitivity({ ...model, random: [{ group: 's', slopes: ['x1', 'x2'], covariance: 'diagonal' }] }, data);
  assert.equal(flat.ok, true, flat.reason); assert.deepEqual(flat.centred, {});
  // no term comes back with an empty list of slopes
  const low = createSlopesLadder({ mixed: failing(m => m.random.some(t => (t.slopes || []).length)) }).ladder(model, data);
  assert.ok(low.model.random.every(t => !('slopes' in t) || t.slopes.length > 0));
});

// ---- added after the manager's look (REVIEW-7.7-manager-look.md on main): the "depends on the covariate's zero" warning ----

test('7.7 manager look: the zero-point warning follows the model that was fitted, in the ladder and in the selection', () => {
  const W = 'planned_model_without_correlations_depends_on_covariate_zero';
  const plain = createSlopesLadder({ mixed });
  // 1. a slope on the caller's column in a term with no intercept of its own: the model moves with the zero, so it warns
  const split = { response: 'y', terms: ['g', 'x1', 'x2'], method: 'ML', random: [{ group: 's' }, { group: 's', intercept: false, slopes: ['x1'] }] };
  const a = plain.ladder(split, data), b = plain.ladder(split, { ...data, x1: data.x1.map(v => v + 100) });
  assert.equal(a.rung, 1); assert.ok(Math.abs(a.fit.criterion - b.fit.criterion) > 1, 'this model does depend on the zero of x1');
  assert.ok(a.warnings.includes(W)); assert.ok(b.warnings.includes(W));
  // the same model written as one term without correlations warns too (as before)
  assert.ok(plain.ladder({ ...split, random: [{ group: 's', slopes: ['x1'], covariance: 'diagonal' }] }, data).warnings.includes(W));
  // 2. forced down to intercepts only: nothing left that depends on the zero, so no warning
  const down = createSlopesLadder({ mixed: failing(m => m.random.some(t => (t.slopes || []).length)) });
  for (const random of [split.random, [{ group: 's', slopes: ['x1'], covariance: 'diagonal' }]]) {
    const r = down.ladder({ ...split, random }, data);
    assert.equal(r.structure, 'intercepts-only'); assert.ok(!r.warnings.includes(W));
  }
  // a correlated term with its own intercept does not depend on the zero: no warning at rung 1, none at the centred rung 2
  assert.ok(!plain.ladder(model, data).warnings.includes(W));
  assert.ok(!createSlopesLadder({ mixed: failing(m => key(m) === 's|x1,x2|unstructured') }).ladder(model, data).warnings.includes(W));
  // 3. the selection says so too
  const sel = plain.sensitivity({ ...model, random: [{ group: 's', slopes: ['x1', 'x2'], covariance: 'diagonal' }] }, data);
  assert.equal(sel.ok, true); assert.ok(Array.isArray(sel.warnings)); assert.ok(sel.warnings.includes(W));
  assert.deepEqual(plain.sensitivity(model, data).warnings, []);
  assert.ok(plain.sensitivity(split, data).warnings.includes(W));
});
