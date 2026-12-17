// Statistics batch 23 (9 Dec 2026): synthetic control with covariates and predictor weights (9.5), regression
// discontinuity refusals (9.6; its automatic bandwidth removed 10 Dec 2026), survey domains, replicate weights
// and regression (9.9), diagnostic accuracy and the inconclusive range (13.12), smoothed calibration and bootstrap
// validation (13.15).
// References: refs-sb23.json, made by make_refs_sb23.py (NumPy, SciPy, statsmodels, scikit-learn; samplics 0.6
// compared only) from the published formulas, on tally/docs/jobs/stats-batch-23-2026-12-09/data-sb23.json.
// The engine's answers were saved there first (engine-answers-sb23.json, commit 3de821c2d) before any reference was written.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb23.json', import.meta.url), 'utf8'));
const D = JSON.parse(readFileSync(new URL('../../../docs/jobs/stats-batch-23-2026-12-09/data-sb23.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.abs(want), `${what}: ${got} vs ${want}`);
const A = await load();
const timed = f => { const t = Date.now(); const r = f(); return [r, Date.now() - t]; };
let seed = 23;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// ---------------------------------------------------------------- 9.5
test('9.5 synthetic control: W at the engine\'s V is the exact inner optimum; the nested search reaches the best V SciPy finds', () => {
  const r = A.synthetic_control(D.scA), w = REF.sc.scA;
  assert.equal(r.ok, true, r.reason);
  r.weights.forEach((x, i) => near(x.weight, w.weightsAtEngineV[i], 1e-6, 'W ' + x.unit));
  assert.ok(r.preRmspe <= w.bestPreRmspe * (1 + 1e-3), `pre-RMSPE ${r.preRmspe} vs SciPy best ${w.bestPreRmspe}`);
  near(r.predictorWeights.reduce((s, v) => s + v.weight, 0), 1, 1e-12, 'V sums to 1');
  // placebo fits: within 5% of SciPy's best of 30 starts (main fits above: 1e-3). Fix round 1: the near-vertex optima of
  // regions F, G and I (a predictor weight near 1e-8) are valid V, not a ridge artefact; the next test holds every placebo
  // fit to a global reference at 1e-3.
  r.placebo.ratios.slice(1).forEach((p, i) => assert.ok(p.preRmspe <= w.placebo[i].bestPreRmspe * 1.05, `placebo ${p.unit}: ${p.preRmspe} vs ${w.placebo[i].bestPreRmspe}`));
  assert.equal(r.placebo.rank, r.placebo.ratios.filter(p => p.ratio >= r.ratio).length);   // ties against the treated unit (fix round 3)
  const { outcomePredictors, ...dB } = D.scB, b = A.synthetic_control(dB, { outcomePredictors, placebo: false });
  assert.equal(b.ok, true, b.reason);
  b.weights.forEach((x, i) => near(x.weight, REF.sc.scB.weightsAtEngineV[i], 1e-6, 'scB W ' + x.unit));
  assert.ok(b.preRmspe <= REF.sc.scB.bestPreRmspe * (1 + 1e-3), `scB ${b.preRmspe} vs ${REF.sc.scB.bestPreRmspe}`);
});
test('9.5 synthetic control placebos: every fit reaches the global reference at 1e-3; ratios and rank the same in other units', () => {
  const FIX = JSON.parse(readFileSync(new URL('./refs-sb23fix.json', import.meta.url), 'utf8')), got = {};
  for (const k of ['scA', 'scAunits', 'scB']) {
    const { outcomePredictors, ...d } = D[k], r = A.synthetic_control(d, outcomePredictors ? { outcomePredictors } : {}), w = FIX[k];
    assert.equal(r.ok, true, r.reason); got[k] = r;
    rel(r.preRmspe, w.main.preRmspe, 1e-3, `${k} main pre-RMSPE`); rel(r.ratio, w.main.ratio, 1e-3, `${k} main ratio`);
    assert.equal(r.placebo.ratios.length, w.placebo.length + 1);
    r.placebo.ratios.slice(1).forEach((p, i) => { assert.equal(p.unit, w.placebo[i].unit);
      rel(p.preRmspe, w.placebo[i].preRmspe, 1e-3, `${k} placebo ${p.unit} pre-RMSPE`); rel(p.ratio, w.placebo[i].ratio, 1e-3, `${k} placebo ${p.unit} ratio`); });
    assert.equal(r.placebo.rank, w.rank, k + ' rank'); near(r.placebo.p, w.p, 1e-12, k + ' P');
    // rank counts the units whose ratio is at least the treated unit's (ties against the treated unit, as ADH)
    assert.equal(r.placebo.rank, r.placebo.ratios.filter(p => p.ratio >= r.ratio).length);
  }
  got.scA.placebo.ratios.forEach((p, i) => rel(got.scAunits.placebo.ratios[i].ratio, p.ratio, 1e-4, 'units: ratio ' + p.unit));
  assert.equal(got.scAunits.placebo.rank, got.scA.placebo.rank);
});
// fix round 3 (science review round 2): case23 (sc-case23-sb23.json) in five unit systems; placebo unit 3 must reach the
// global optimum (pre-RMSPE 0.105996, ratio 1.10094: the review's 3,000-start search and make_refs_sb23fix.py) in every one
const C23 = JSON.parse(readFileSync(new URL('./sc-case23-sb23.json', import.meta.url), 'utf8')).base;
const inUnits = (d, a, b) => ({ ...d, covariates: Object.fromEntries(Object.entries(d.covariates).map(([k, c]) => [k, c.map(v => a * v + b)])) });
test('9.5 synthetic control: case23 placebo unit 3 reaches the global optimum in every unit system', () => {
  for (const [a, b] of [[1, 0], [1.8, 32], [1e5, 0], [1e5, -3e4], [1e-6, 5]]) {
    const r = A.synthetic_control(inUnits(C23, a, b)), p = r.placebo.ratios[2];
    assert.equal(p.unit, 'unit 3');
    rel(p.preRmspe, 0.105996, 1e-3, `x${a} + ${b}: unit 3 pre-RMSPE`); rel(p.ratio, 1.10094, 1e-3, `x${a} + ${b}: unit 3 ratio`);
  }
});
test('9.5 synthetic control: covariates in other units give the same V, W and gaps; refusals; slowest allowed case timed', () => {
  const a = A.synthetic_control(D.scA), u = A.synthetic_control(D.scAunits);
  // V itself is not identified where the pre-period fit is flat in V (here V moves by about 1e-4 between the two runs while
  // W moves by under 1e-8): W, the fit and the gaps are compared
  a.weights.forEach((p, i) => near(u.weights[i].weight, p.weight, 1e-7, 'W ' + p.unit));
  a.gap.forEach((v, t) => near(u.gap[t], v, 1e-6, 'gap ' + t));
  near(u.preRmspe, a.preRmspe, 1e-9, 'pre-RMSPE');
  const g = D.scA;
  assert.equal(A.synthetic_control({ ...g, covariates: { ...g.covariates, flat: g.units.map((_, i) => (i % 2 ? 0.1 : 0.3 - 0.2)) } }).reason, 'constant_covariate');
  assert.equal(A.synthetic_control({ ...g, covariates: { income: g.covariates.income.map((v, i) => (i === 3 ? null : v)) } }).reason, 'covariate_missing');
  assert.equal(A.synthetic_control(g, { outcomePredictors: [99] }).reason, 'bad_outcome_predictors');
  assert.equal(A.synthetic_control({ ...g, covariates: [1, 2] }).reason, 'bad_covariates');
  // the large-mean, small-spread covariate is kept
  assert.equal(A.synthetic_control({ ...g, covariates: { big: g.units.map((_, i) => 1e6 + 0.001 * i) } }, { placebo: false }).ok, true);
  const mk = (N, K) => { const f = Array.from({ length: N }, () => [rnd() - 0.5, rnd() - 0.5]);
    return { outcomes: f.map(h => Array.from({ length: 30 }, (_, t) => 10 + h[0] * t * 0.3 + h[1] * Math.sin(t) + 0.3 * rnd())), treated: 'unit 1', prePeriods: 25,
      covariates: Object.fromEntries(Array.from({ length: K }, (_, k) => ['c' + k, f.map(h => h[k % 2] * (k + 1) + 0.2 * rnd())])) }; };
  // fix round 3: the cap (2e8, unchanged) counts the random V and the scans too, so 14 units with 5 predictors and 20 with
  // 2 are the largest (fix round 1: 12 with 8 and 23 with 2); each must take under 3 s alone
  assert.equal(A.synthetic_control(mk(15, 4)).reason, 'too_large');
  assert.equal(A.synthetic_control(mk(21, 1)).reason, 'too_large');
  const [r, ms] = timed(() => A.synthetic_control(mk(14, 4)));   // 14 units, 5 predictors, placebo: the largest allowed
  assert.equal(r.ok, true, r.reason);
  assert.ok(ms < 3000, `slowest allowed synthetic control took ${ms} ms`);
  const [r2, ms2] = timed(() => A.synthetic_control(mk(20, 1)));   // 20 units, 2 predictors, placebo: the largest allowed
  assert.equal(r2.ok, true, r2.reason);
  assert.ok(ms2 < 3000, `slowest allowed synthetic control (20 units) took ${ms2} ms`);
  console.log(`# 9.5 slowest allowed (placebo): 14 units, 5 predictors ${ms} ms; 20 units, 2 predictors ${ms2} ms`);
});

// ---------------------------------------------------------------- 9.6
// The automatic bandwidth was removed on 10 Dec 2026 (licence audit); only the user-bandwidth path of batch 11 remains.
test('9.6 RD: a word as the bandwidth is refused (automatic bandwidth not built); the user bandwidth path unchanged', () => {
  const x = Array.from({ length: 41 }, (_, i) => -1 + i / 20), y = x.map((v, i) => v + 0.5 * (v >= 0.1) + 0.1 * Math.sin(7 * i));
  for (const bw of ['mserd', 'mse']) assert.equal(A.regression_discontinuity({ x, y }, { bandwidth: bw }).reason, 'bandwidth_choice_not_built');
  assert.equal(A.regression_discontinuity({ x, y }, { cutoff: 0.1, bandwidth: 0.3 }).bandwidthChosenBy, 'user');
  for (let i = 0; i < 4e5; i++) rnd();   // the draws the removed timing case took, so the later random data stay as before
});

// ---------------------------------------------------------------- 9.9
const des = S => ({ weights: S.w, strata: S.strata, clusters: S.clusters });
test('9.9 survey domains: whole-design linearisation equals NumPy and samplics; subsetting would give a different SE', () => {
  const a = D.svA, w = REF.sv;
  const f = A.survey_estimate({ y: a.y, ...des(a), fpc: a.fpc });
  near(f.estimate, w.meanFpc.estimate, 1e-12, 'mean'); rel(f.se, w.meanFpc.se, 1e-10, 'se fpc');
  const m = A.survey_estimate({ y: a.y, ...des(a), domain: a.dom });
  assert.equal(m.df, w.dfA);
  m.domains.forEach((d, i) => { assert.equal(d.domain, w.domMean[i].domain); near(d.estimate, w.domMean[i].estimate, 1e-12, 'dom mean'); rel(d.se, w.domMean[i].se, 1e-10, 'dom se');
    if (w.samplicsDomMean[d.domain] !== undefined) rel(d.se, w.samplicsDomMean[d.domain], 1e-8, 'samplics dom se'); });
  // a domain that leaves out whole PSUs (PSUs P2 to P4 of every stratum): subsetting would drop them and the strata's spread
  const pd = A.survey_estimate({ y: a.y, ...des(a), domain: a.clusters.map(c => (c === 'P0' || c === 'P1' ? 'first two PSUs' : 'rest')) });
  rel(pd.domains[0].se, w.domPsu.se, 1e-10, 'PSU domain se'); near(pd.domains[0].estimate, w.domPsu.estimate, 1e-12, 'PSU domain mean');
  assert.ok(Math.abs(pd.domains[0].se - w.domPsu.subsetSe) > 0.01 * w.domPsu.se, `domain SE ${pd.domains[0].se} differs from the subset SE ${w.domPsu.subsetSe}`);
  const t = A.survey_estimate({ y: a.y, ...des(a), domain: a.dom }, { estimate: 'total' });
  t.domains.forEach((d, i) => { near(d.estimate, w.domTotal[i].estimate, 1e-12, 'dom total'); rel(d.se, w.domTotal[i].se, 1e-10, 'dom total se'); });
  const p = A.survey_estimate({ y: a.cat, ...des(a), domain: a.dom }, { estimate: 'proportion' });
  p.domains.forEach((d, i) => d.categories.forEach((c, j) => { near(c.estimate, w.domProp[i].categories[j].estimate, 1e-12, 'dom prop'); rel(c.se, w.domProp[i].categories[j].se, 1e-10, 'dom prop se'); }));
});
test('9.9 survey replicate weights: JKn, BRR, Fay, JK1 means, totals, proportions and domains equal NumPy (and samplics)', () => {
  const a = D.svA, b = D.svB, c = D.svC, w = REF.sv;
  const j = A.survey_estimate({ y: a.y, weights: a.w, replicates: a.jknReplicates, replicateStrata: a.jknStrata }, { replicateType: 'jkn' });
  near(j.estimate, w.jknMean.estimate, 1e-12, 'jkn mean'); rel(j.se, w.jknMean.se, 1e-10, 'jkn se'); assert.equal(j.df, w.jknMean.df);
  const jd = A.survey_estimate({ y: a.y, weights: a.w, domain: a.dom, replicates: a.jknReplicates, replicateStrata: a.jknStrata }, { replicateType: 'jkn' });
  jd.domains.forEach((d, i) => { near(d.estimate, w.jknDomMean[i].estimate, 1e-12, 'jkn dom'); rel(d.se, w.jknDomMean[i].se, 1e-10, 'jkn dom se'); });
  const br = A.survey_estimate({ y: b.y, weights: b.w, replicates: b.brrReplicates }, { replicateType: 'brr' });
  rel(br.se, w.brrMean.se, 1e-10, 'brr se'); assert.equal(br.df, w.brrMean.df);
  const fy = A.survey_estimate({ y: b.y, weights: b.w, replicates: b.fayReplicates }, { replicateType: 'fay', rho: 0.5 });
  rel(fy.se, w.fayMean.se, 1e-10, 'fay se'); if (typeof w.samplicsFay === 'number') rel(fy.se, w.samplicsFay, 1e-8, 'samplics fay');
  const bt = A.survey_estimate({ y: b.y, weights: b.w, replicates: b.brrReplicates }, { replicateType: 'brr', estimate: 'total' });
  rel(bt.se, w.brrTotal.se, 1e-10, 'brr total se'); rel(bt.se, w.brrTotalTaylor, 1e-9, 'brr total = Taylor (2 PSUs per stratum, full-orthogonal)');
  const fp = A.survey_estimate({ y: b.cat, weights: b.w, replicates: b.fayReplicates }, { replicateType: 'fay', rho: 0.5, estimate: 'proportion' });
  fp.categories.forEach((x, i) => { near(x.estimate, w.fayProp[i].estimate, 1e-12, 'fay prop'); rel(x.se, w.fayProp[i].se, 1e-10, 'fay prop se'); });
  const k1 = A.survey_estimate({ y: c.y, weights: c.w, replicates: c.jk1Replicates }, { replicateType: 'jk1' });
  rel(k1.se, w.jk1Mean.se, 1e-10, 'jk1 se'); if (typeof w.samplicsJk1 === 'number') rel(k1.se, w.samplicsJk1, 1e-8, 'samplics jk1');
  const kd = A.survey_estimate({ y: c.y, weights: c.w, domain: c.dom, replicates: c.jk1Replicates }, { replicateType: 'jk1' });
  kd.domains.forEach((d, i) => rel(d.se, w.jk1DomMean[i].se, 1e-10, 'jk1 dom se'));
});
test('9.9 survey regression: linear and logistic, linearisation and replicates, equal statsmodels fits with NumPy variances', () => {
  const a = D.svA, b = D.svB, c = D.svC, w = REF.sv;
  const chk = (r, ref, what) => { assert.equal(r.ok, true, `${what}: ${r.reason}`); assert.equal(r.df, ref.df, what + ' df');
    r.coefficients.forEach((x, j) => { near(x.estimate, ref.b[j], 1e-8, `${what} b${j}`); rel(x.se, ref.se[j], 1e-7, `${what} se${j}`); near(x.p, ref.p[j], 1e-8, `${what} p${j}`); }); };
  chk(A.survey_regression({ y: a.y, x: { x1: a.x1, x2: a.x2 }, ...des(a) }), w.lin, 'linear');
  chk(A.survey_regression({ y: a.y, x: { x1: a.x1, x2: a.x2 }, ...des(a), fpc: a.fpc }), w.linFpc, 'linear fpc');
  chk(A.survey_regression({ y: a.yb, x: { x1: a.x1, x2: a.x2 }, ...des(a) }, { model: 'logistic' }), w.logit, 'logistic');
  chk(A.survey_regression({ y: a.y, x: { x1: a.x1, x2: a.x2 }, weights: a.w, replicates: a.jknReplicates, replicateStrata: a.jknStrata }, { replicateType: 'jkn' }), w.linJkn, 'linear jkn');
  chk(A.survey_regression({ y: b.yb, x: { x1: b.x1, x2: b.x2 }, weights: b.w, replicates: b.fayReplicates }, { replicateType: 'fay', rho: 0.5, model: 'logistic' }), w.fayLogit, 'logistic fay');
  chk(A.survey_regression({ y: c.y, x: { x1: c.x1 }, weights: c.w, replicates: c.jk1Replicates }, { replicateType: 'jk1' }), w.jk1Lin, 'linear jk1');
});
test('9.9 survey: units, refusals and the slowest allowed cases timed', () => {
  const a = D.svA, base = A.survey_regression({ y: a.y, x: { x1: a.x1, x2: a.x2 }, ...des(a) });
  const u = A.survey_regression({ y: a.y.map(v => 1e6 + v), x: { x1: a.x1.map(v => 1e4 + 1000 * v), x2: a.x2 }, ...des(a) });
  rel(u.coefficients[1].estimate, base.coefficients[1].estimate / 1000, 1e-8, 'slope in other units'); rel(u.coefficients[1].se, base.coefficients[1].se / 1000, 1e-8, 'se in other units');
  const lg = A.survey_regression({ y: a.yb, x: { x1: a.x1, x2: a.x2 }, ...des(a) }, { model: 'logistic' });
  const lu = A.survey_regression({ y: a.yb, x: { x1: a.x1.map(v => 5e5 + 0.001 * v), x2: a.x2 }, ...des(a) }, { model: 'logistic' });
  rel(lu.coefficients[1].estimate, lg.coefficients[1].estimate * 1000, 1e-7, 'logistic slope, large mean small spread');
  assert.equal(A.survey_regression({ y: a.y, x: { k: a.y.map((_, i) => (i % 2 ? 0.1 : 0.3 - 0.2)) }, ...des(a) }).reason, 'constant_column');
  assert.equal(A.survey_regression({ y: a.y, x: { x1: a.x1, x3: a.x1.map(v => 2 * v) }, ...des(a) }).reason, 'collinear');
  assert.equal(A.survey_regression({ y: a.x1.map(v => 1 + 2 * v), x: { x1: a.x1 }, ...des(a) }).reason, 'perfect_fit');
  assert.equal(A.survey_regression({ y: a.x1.map(v => (v > 0 ? 1 : 0)), x: { x1: a.x1 }, ...des(a) }, { model: 'logistic' }).reason, 'separation');
  assert.equal(A.survey_regression({ y: a.y, x: { x1: a.x1 }, ...des(a) }, { model: 'logistic' }).reason, 'y_not_0_or_1');
  assert.equal(A.survey_estimate({ y: a.y, weights: a.w, strata: a.strata, replicates: a.jknReplicates }, { replicateType: 'jkn' }).reason, 'replicates_with_design');
  assert.equal(A.survey_estimate({ y: a.y, weights: a.w, replicates: a.jknReplicates }, { replicateType: 'jkn' }).reason, 'bad_replicate_strata');
  assert.equal(A.survey_estimate({ y: a.y, weights: a.w, replicates: a.jknReplicates }, { replicateType: 'fay', rho: 1 }).reason, 'bad_rho');
  assert.equal(A.survey_estimate({ y: a.y, weights: a.w, replicates: a.jknReplicates }).reason, 'bad_replicate_type');
  assert.equal(A.survey_estimate({ y: a.y, ...des(a), domain: a.dom.map((v, i) => (i ? v : '__proto__')) }).reason, 'bad_domain');
  // slowest allowed: survey estimate with 5e7 replicate-row work (500 replicates x 100000 rows); regression 2e8 work
  const n = 1e5, y = Array.from({ length: n }, () => rnd()), wv = y.map(() => 1 + rnd()), reps = Array.from({ length: 500 }, () => wv.map(v => v * (0.5 + rnd())));
  assert.equal(A.survey_estimate({ y: [...y, 1], weights: [...wv, 1], replicates: reps.map(r => [...r, 1]) }, { replicateType: 'jk1' }).reason, 'too_large');
  const [r, ms] = timed(() => A.survey_estimate({ y, weights: wv, replicates: reps }, { replicateType: 'jk1' }));
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 6000, `500 replicates x 100000 rows took ${ms} ms`);
  const nr = 20000, xr = Array.from({ length: nr }, () => rnd()), yr = xr.map(v => (rnd() < 0.3 + 0.4 * v ? 1 : 0)), wr = xr.map(() => 1 + rnd());
  const repr = Array.from({ length: 137 }, () => wr.map(v => v * (0.5 + rnd())));   // 20000 rows x 3^2 x 138 fits x 8 = 1.99e8, at the cap
  const [g, ms2] = timed(() => A.survey_regression({ y: yr, x: { a: xr, b: xr.map(v => v * v) }, weights: wr, replicates: repr }, { replicateType: 'jk1', model: 'logistic' }));
  assert.equal(g.ok, true, g.reason); assert.ok(ms2 < 6000, `logistic with replicates took ${ms2} ms`);
  console.log(`# 9.9 slowest allowed: replicates ${ms} ms; logistic with 137 replicates x 20000 rows ${ms2} ms`);
});
test('9.9 survey regression: the once-only work rows x (columns + 1) <= 6e6; the slowest allowed linear fits timed', () => {
  const n = 1e6, cols = p => Object.fromEntries(Array.from({ length: p }, (_, j) => ['x' + j, Float64Array.from({ length: n }, () => rnd())]));
  const x = cols(4), y = Float64Array.from(x.x0, v => v + rnd()), w = Float64Array.from({ length: n }, () => 1 + rnd());
  const strata = Array.from({ length: n }, (_, i) => i % 20), clusters = Array.from({ length: n }, (_, i) => Math.floor(i / 50));
  assert.equal(A.survey_regression({ y, x: { ...x, x4: x.x0.map(v => v * v) }, weights: w, strata, clusters }).reason, 'too_large');   // 1e6 x (6 + 1)
  const m = 428571, cut = a => a.subarray(0, m), x12 = Object.fromEntries(Array.from({ length: 12 }, (_, j) => ['x' + j, j < 4 ? cut(x['x' + j]) : cut(x['x' + (j % 4)]).map(v => Math.sin(7 * v * (j + 1)))]));
  assert.equal(A.survey_regression({ y: cut(y), x: { ...x12, x12: cut(y).map(v => v * 0 + 1) } }).reason, 'too_large');   // 428,571 x (14 + 1)
  const [r, ms] = timed(() => A.survey_regression({ y, x, weights: w, strata, clusters }));   // 1e6 x (5 + 1): at the cap
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 3000, `1e6 rows, 4 predictors took ${ms} ms`);
  const [r2, ms2] = timed(() => A.survey_regression({ y: cut(y), x: x12 }));   // 428,571 x (13 + 1), no design
  assert.equal(r2.ok, true, r2.reason); assert.ok(ms2 < 3000, `428,571 rows, 12 predictors took ${ms2} ms`);
  console.log(`# 9.9 slowest allowed linear: 1e6 rows x 4 predictors ${ms} ms; 428,571 rows x 12 predictors ${ms2} ms`);
});

// ---------------------------------------------------------------- 13.12
test('13.12 diagnostic accuracy: Wilson and exact intervals equal statsmodels; LRs, DOR and predictive values at a prevalence equal the formulas', () => {
  D.daTables.forEach((t, i) => {
    const w = REF.da[i], g = A.diagnostic_accuracy(t), e = A.diagnostic_accuracy(t, { interval: 'exact', prevalence: 0.05 });
    assert.equal(g.ok, true, g.reason);
    for (const [r, key] of [[g, 'wilson'], [e, 'exact']]) for (const nm of Object.keys(w[key])) r[nm].interval.forEach((v, j) => near(v, w[key][nm][j], 1e-9, `${i} ${key} ${nm}`));
    for (const [nm, ref] of [['lrPositive', w.lrPositive], ['lrNegative', w.lrNegative], ['diagnosticOddsRatio', w.dor]]) {
      if (ref === null) assert.equal(g[nm].interval, null, `${i} ${nm} no interval`); else g[nm].interval.forEach((v, j) => rel(v, ref[j], 1e-10, `${i} ${nm}`));
    }
    near(e.atPrevalence.ppv.estimate, w.ppvBayes, 1e-12, i + ' ppv Bayes');
    if (w.atPrev) { near(e.atPrevalence.ppv.interval[0], w.atPrev.ppv[1], 1e-10, i + ' ppv lo'); near(e.atPrevalence.ppv.interval[1], w.atPrev.ppv[2], 1e-10, i + ' ppv hi');
      near(e.atPrevalence.npv.estimate, w.atPrev.npv[0], 1e-12, i + ' npv'); near(e.atPrevalence.npv.interval[0], w.atPrev.npv[1], 1e-10, i + ' npv lo'); }
    else assert.ok(e.atPrevalence.ppv.interval === null || e.atPrevalence.npv.interval === null);
  });
  assert.equal(A.diagnostic_accuracy({ tp: 1.5, fp: 1, fn: 1, tn: 1 }).reason, 'bad_count');
  assert.equal(A.diagnostic_accuracy({ tp: 0, fp: 1, fn: 0, tn: 1 }).reason, 'no_condition');
  assert.equal(A.diagnostic_accuracy({ tp: 1, fp: 1, fn: 1, tn: 1 }, { prevalence: 1 }).reason, 'bad_prevalence');
  assert.equal(A.diagnostic_accuracy({ tp: 1, fp: 1, fn: 1 }).reason, 'counts_missing');
});
test('13.12 predictive values at a prevalence: no interval when Se, 1 - Se, Sp or 1 - Sp is zero; PPV null when Se = 0 and Sp = 1', () => {
  for (const interval of ['wilson', 'exact']) for (const level of [0.8, 0.95, 0.99]) {
    const at = t => A.diagnostic_accuracy(t, { interval, level, prevalence: 0.1 }).atPrevalence, tag = `${interval} ${level}`;
    let r = at({ tp: 0, fp: 0, fn: 5, tn: 5 });   // Se 0, Sp 1
    assert.equal(r.ppv.estimate, null, tag); assert.equal(r.ppv.interval, null, tag); assert.equal(r.ppv.reason, 'not_defined', tag);
    near(r.npv.estimate, 0.9, 1e-12, tag); assert.equal(r.npv.interval, null, tag); assert.equal(r.npv.reason, 'zero_cell', tag);
    r = at({ tp: 5, fp: 5, fn: 0, tn: 0 });   // Se 1, Sp 0
    near(r.ppv.estimate, 0.1, 1e-12, tag); assert.equal(r.ppv.interval, null, tag); assert.equal(r.ppv.reason, 'zero_cell', tag);
    assert.equal(r.npv.estimate, null, tag); assert.equal(r.npv.interval, null, tag);
    r = at({ tp: 5, fp: 0, fn: 5, tn: 5 });   // Se 0.5, Sp 1: NPV must not drop the uncertainty in Sp
    assert.equal(r.ppv.estimate, 1, tag); assert.equal(r.ppv.interval, null, tag);
    near(r.npv.estimate, 0.9 / 0.95, 1e-12, tag); assert.equal(r.npv.interval, null, tag); assert.equal(r.npv.reason, 'zero_cell', tag);
  }
});
test('13.12 inconclusive range equals the brute-force two-graph ROC; Hanley and McNeil AUC 0.893 with DeLong SE', () => {
  [0.8, 0.9, 0.95].forEach((v, i) => {
    const r = A.inconclusive_range(D.irA, { positive: 'disease', validity: v }), w = REF.ir.A[i];
    assert.equal(r.ok, true, r.reason);
    assert.equal(r.lower, w.lower); assert.equal(r.upper, w.upper); assert.equal(r.overlap, w.overlap);
    for (const z of ['below', 'inconclusive', 'above']) assert.deepEqual([r.counts[z].withCondition, r.counts[z].withoutCondition], w.counts[z], `${v} ${z}`);
    near(r.shareInconclusive, w.shareInconclusive, 1e-12, 'share');
  });
  const b = A.inconclusive_range(D.irB, { positive: 'disease', direction: 'lower', validity: 0.85 }), wb = REF.ir.B;
  assert.equal(b.lower, wb.lower); assert.equal(b.upper, wb.upper);
  for (const z of ['below', 'inconclusive', 'above']) assert.deepEqual([b.counts[z].withCondition, b.counts[z].withoutCondition], wb.counts[z], `lower ${z}`);
  assert.equal(A.inconclusive_range(D.irA, { validity: 0.9 }).reason, 'positive_needed');
  assert.equal(A.inconclusive_range({ score: D.irA.score, outcome: D.irA.outcome.map(() => 'healthy') }, { positive: 'disease' }).reason, 'one_outcome_only');
  assert.equal(A.inconclusive_range(D.irA, { positive: 'disease', validity: 1 }).reason, 'bad_validity');
  const n = 1e6, s = Array.from({ length: n }, () => rnd()), o = s.map(v => (rnd() < v ? 1 : 0));
  const [r, ms] = timed(() => A.inconclusive_range({ score: s, outcome: o }, { positive: 1 }));
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 6000, `1e6 rows took ${ms} ms`);
  console.log(`# 13.12 slowest allowed (inconclusive range, 1e6 rows): ${ms} ms`);
  const h = D.hanley, roc = A.roc([{ name: 'rating', values: [...h.abnormal, ...h.normal] }, { name: 'outcome', values: [...h.abnormal.map(() => 1), ...h.normal.map(() => 0)] }], { positive: 1 });
  near(roc.effect.estimate, REF.hanley.auc, 1e-12, 'AUC'); near(roc.effect.estimate, REF.hanley.aucPublished, 5e-4, 'published 0.893');
  rel(roc.effect.se, REF.hanley.seDeLong, 1e-10, 'DeLong SE');
});

// ---------------------------------------------------------------- 13.15
test('13.15 smoothed calibration: ICI, E50, E90, Emax and the curve equal a statsmodels spline fit (3, 4, 5 knots)', () => {
  for (const k of [3, 4, 5]) {
    const r = A.prediction_performance(D.ppA, { knots: k }).smoothCalibration, w = REF.smooth[String(k)];
    near(r.ici, w.ici, 1e-8, k + ' ICI'); near(r.e50, w.e50, 1e-8, k + ' E50'); near(r.e90, w.e90, 1e-8, k + ' E90'); near(r.emax, w.emax, 1e-8, k + ' Emax');
    near(r.curve[10].observed, w.curve10[0], 1e-8, k + ' curve 10'); near(r.curve[40].observed, w.curve10[1], 1e-8, k + ' curve 40');
  }
  assert.equal(A.prediction_performance(D.ppA, { knots: 6 }).reason, 'bad_knots');
  const few = A.prediction_performance({ outcome: [0, 1, 0, 1, 1, 0, 1, 0], risk: [0.2, 0.2, 0.2, 0.2, 0.7, 0.7, 0.7, 0.7] });
  assert.equal(few.ok, true); assert.ok(few.smoothCalibration.reason);
});
test('13.15 bootstrap validation: apparent, optimism and corrected equal the Python resamples of the same generator', () => {
  for (const k of ['pvA', 'pvB']) {
    const { B, seed: sd, ...d } = D[k], r = A.prediction_validation(d, { B, seed: sd }), w = REF.pv[k];
    assert.equal(r.ok, true, r.reason); assert.equal(r.used, w.used, k + ' used');
    r.model.coefficients.forEach((c, j) => near(c.estimate, w.coef[j], 1e-8, `${k} b${j}`));
    for (const [nm, key] of [['cStatistic', 'c'], ['calibrationSlope', 'slope'], ['calibrationIntercept', 'intercept'], ['brier', 'brier']]) {
      near(r[nm].apparent, w.apparent[key], 1e-8, `${k} apparent ${key}`); near(r[nm].optimism, w.optimism[key], 1e-7, `${k} optimism ${key}`);
    }
  }
});
test('13.15 validation: units, refusals and the slowest allowed case timed', () => {
  const { B, seed: sd, ...d } = D.pvA, a = A.prediction_validation(d, { B: 40, seed: 5 });
  const u = A.prediction_validation({ ...d, predictors: { ...d.predictors, x1: d.predictors.x1.map(v => 1e6 + 0.01 * v) } }, { B: 40, seed: 5 });
  near(u.cStatistic.corrected, a.cStatistic.corrected, 1e-9, 'C in other units'); near(u.calibrationSlope.optimism, a.calibrationSlope.optimism, 1e-7, 'slope optimism in other units');
  assert.equal(A.prediction_validation({ ...d, predictors: { k: d.outcome.map((_, i) => (i % 2 ? 0.1 : 0.3 - 0.2)) } }).reason, 'constant_column');
  assert.equal(A.prediction_validation(d, { B: 5 }).reason, 'bad_B');
  assert.equal(A.prediction_validation(d, { seed: -1 }).reason, 'bad_seed');
  assert.equal(A.prediction_validation({ ...d, predictors: { x: d.outcome.map(v => v + 0.01 * rnd()) } }).reason, 'separation');
  // work cap 4e8 (fix round 1: 6e8 let 68,000 rows at B 20 take 3.9 s): 4540 rows at B 200 and 45,450 rows at B 20 are the largest allowed
  const n = 4540, x = Array.from({ length: n }, () => rnd()), y = x.map(v => (rnd() < 0.2 + 0.5 * v ? 1 : 0));
  assert.equal(A.prediction_validation({ outcome: [...y, ...y.slice(0, 20)], predictors: { x: [...x, ...x.slice(0, 20)] } }).reason, 'too_large');
  const [r, ms] = timed(() => A.prediction_validation({ outcome: y, predictors: { x } }));
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 3000, `validation at the cap took ${ms} ms`);
  const n2 = 45450, x2 = Array.from({ length: n2 }, () => rnd()), y2 = x2.map(v => (rnd() < 0.2 + 0.5 * v ? 1 : 0));
  assert.equal(A.prediction_validation({ outcome: [...y2, ...y2.slice(0, 50)], predictors: { x: [...x2, ...x2.slice(0, 50)] } }, { B: 20 }).reason, 'too_large');
  const [r2, ms2] = timed(() => A.prediction_validation({ outcome: y2, predictors: { x: x2 } }, { B: 20 }));
  assert.equal(r2.ok, true, r2.reason); assert.ok(ms2 < 3000, `validation at the cap (B 20) took ${ms2} ms`);
  console.log(`# 13.15 slowest allowed: 4540 rows, 1 predictor, B 200: ${ms} ms; 45,450 rows, B 20: ${ms2} ms`);
});
