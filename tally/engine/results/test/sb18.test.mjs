// Statistics batch 18 (9 Dec 2026): extreme vertices, mixture-process designs and fit, response traces and dynamic Taguchi
// designs (3.14), A-, I- and G-optimal designs (3.21), 2m + 1-run definitive screening designs by exchange (3.25), conjoint
// part-worths (3.29). References: refs-sb18.json, made by make_refs_sb18.py (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0,
// patsy 1.0.3) and the primary papers; data: tally/docs/jobs/stats-batch-18-2026-12-09/data-sb18.json. Tolerances per test.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb18.json', import.meta.url), 'utf8'));
const D = JSON.parse(readFileSync(new URL('../../../docs/jobs/stats-batch-18-2026-12-09/data-sb18.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((w, i) => near(got[i], w, tol, what + ' ' + i)); };
// the engine's answers saved before the references (the inputs of the searched designs, and the designs to reproduce)
const E = JSON.parse(readFileSync(new URL('../../../docs/jobs/stats-batch-18-2026-12-09/engine-answers-sb18.json', import.meta.url), 'utf8'));
const A = await load();
// rows in a fixed order that rounding cannot change (keys rounded to 1e-9)
const byKey = rows => rows.map(r => [r.map(v => Math.round(v * 1e9)).join(','), r]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(x => x[1]);

// 3.14 extreme vertices: closed forms, 1e-12. Vertices against a general vertex enumeration (every set of q - 1 bounds
// solved), face counts and centroids against the face lattice; the flare vertices as published (McLean and Anderson 1966;
// Cornell 2002 ch. 4): 8 vertices, 12 edges, 6 faces.
test('3.14 extreme_vertices_design: vertices, face counts and centroids equal an independent enumeration; the flare region as published', () => {
  D.ev.forEach((c, k) => {
    const r = A.extreme_vertices_design(c), ref = REF.ev[k];
    assert.equal(r.ok, true, `case ${k} ${r.reason}`);
    assert.deepEqual(r.faces, ref.faces, `case ${k} faces`);
    const V = byKey(r.points.filter(p => p.type === 'vertex').map(p => p.proportions)), RV = byKey(ref.vertices);
    assert.equal(V.length, RV.length);
    V.forEach((v, i) => nearAll(v, RV[i], 1e-12, `case ${k} vertex ${i}`));
    const cs = r.points.filter(p => p.type === 'face_centroid');
    assert.equal(cs.length, ref.centroids.length, `case ${k} centroids`);
    for (let dd = 1; dd <= (c.faceCentroids || 0); dd++) {
      const g = byKey(cs.filter(p => p.dimension === dd).map(p => p.proportions)), w = byKey(ref.centroids.filter(p => p.dimension === dd).map(p => p.proportions));
      assert.equal(g.length, w.length, `case ${k} dimension ${dd}`);
      g.forEach((p, i) => nearAll(p, w[i], 1e-12, `case ${k} centroid ${dd} ${i}`));
    }
    const oc = r.points.filter(p => p.type === 'overall_centroid');
    if (c.overallCentroid === false) assert.equal(oc.length, 0); else nearAll(oc[0].proportions, ref.overall, 1e-12, `case ${k} overall`);
    for (const p of r.proportions) { near(p.reduce((s, v) => s + v, 0), 1, 1e-12, 'sum'); p.forEach((v, i) => assert.ok(v >= c.lower[i] - 1e-12 && v <= c.upper[i] + 1e-12, 'bounds')); }
  });
  const fl = A.extreme_vertices_design(D.ev[0]);
  assert.equal(fl.vertices, 8); assert.deepEqual(fl.faces, { 0: 8, 1: 12, 2: 6 });
  const V = fl.points.filter(p => p.type === 'vertex').map(p => p.proportions);
  for (const w of REF.flarePublished) assert.ok(V.some(v => v.every((x, i) => Math.abs(x - w[i]) < 1e-12)), 'published vertex ' + w);
  nearAll(A.extreme_vertices_design({ lower: [0.1, 0.2, 0.3], upper: [0.6, 0.7, 0.4] }).impliedUpper, [0.5, 0.6, 0.4], 1e-12, 'implied bounds');
  // decimal constants that differ only by rounding are refused, never given numbers (zerotest.mjs)
  assert.equal(A.extreme_vertices_design({ lower: [0.3 - 0.2, 0.1, 0.1], upper: [0.1, 0.5, 0.5] }).reason, 'bound_range_zero');
  assert.equal(A.extreme_vertices_design({ lower: [0.5, 0.3, 0.2], upper: [0.9, 0.9, 0.9] }).reason, 'lower_bounds_sum_to_one_or_more');
  assert.equal(A.extreme_vertices_design({ lower: [0, 0, 0], upper: [0.3, 0.3, 0.4] }).reason, 'upper_bounds_sum_to_one_or_less');
  assert.equal(A.extreme_vertices_design({ lower: [0, 0], upper: [1, NaN] }).reason, 'bad_bounds');
});

// 3.14 mixture-process design (crossing) and fit: statsmodels OLS 1e-9 (coefficients, se, P 1e-8, RSS, model and lack-of-fit F).
test('3.14 mixture_process_design crosses every blend with every process setting; mixture_process_fit equals statsmodels OLS', () => {
  const d = A.mixture_process_design(D.mpDesign);
  assert.equal(d.ok, true); assert.equal(d.runs, 28); assert.equal(d.processCombinations, 4);
  assert.deepEqual(d.process.z1.slice(0, 4), [-1, -1, 1, 1]); assert.deepEqual(d.process.z2.slice(0, 4), [-1, 1, -1, 1]);
  assert.deepEqual(d.mixture.A.slice(0, 5), [1, 1, 1, 1, 0]);
  for (const [key, opt] of [['mpFit', {}], ['mpFitInt', { mixtureModel: 'linear', processModel: 'interaction' }]]) {
    const r = A.mixture_process_fit(D.mp, opt), ref = REF[key];
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.coefficients.map(c => c.name), ref.names);
    r.coefficients.forEach((c, i) => { near(c.estimate, ref.coef[i], 1e-9, key + ' coef ' + c.name); near(c.se, ref.se[i], 1e-9, key + ' se'); near(c.p, ref.p[i], 1e-8, key + ' P'); });
    near(r.anova[1].ss, ref.rss, 1e-9, key + ' rss'); near(r.anova[0].F, ref.modelF, 1e-9, key + ' model F'); near(r.rSquared, ref.r2, 1e-9, key + ' R2');
    const lof = r.anova.find(a => a.source === 'lack_of_fit');
    if (ref.lofF === null) assert.equal(lof, undefined); else near(lof.F, ref.lofF, 1e-9, key + ' lack of fit F');
  }
  const z0 = { ...D.mp, z: { z1: D.mp.z.z1.map(v => (v < 0 ? 0.1 : 0.3 - 0.2)), z2: D.mp.z.z2 } };
  assert.equal(A.mixture_process_fit(z0).reason, 'process_variable_constant');
  assert.equal(A.mixture_process_design({ ...D.mpDesign, process: { z: [0.1, 0.3 - 0.2] } }).reason, 'levels_differ_only_by_rounding');
});

// 3.14 response trace: Cornell (2002) Table 2.3 (yarn elongation) and the flare region; statsmodels fit, the deviation range by
// linear programming (HiGHS), predictions 1e-9; deviations 1e-9 (LP vertex against the engine's closed-form range).
test('3.14 mixture_response_trace: Cox and Piepel directions equal the Python reference', () => {
  for (const [key, inp, opt] of [['traceCox', D.yarn, {}], ['tracePiepel', D.yarn, { direction: 'piepel', reference: [0.2, 0.3, 0.5], points: 11 }], ['traceFlare', D.flareTrace, { model: 'linear', points: 9 }]]) {
    const r = A.mixture_response_trace(inp, opt), ref = REF[key];
    assert.equal(r.ok, true, r.reason);
    nearAll(r.reference, ref.reference, 1e-12, key + ' reference');
    nearAll(r.coefficients.map(c => c.estimate), ref.coef, 1e-9, key + ' coef');
    r.traces.forEach((t, i) => { nearAll(t.deviation, ref.traces[i].deviation, 1e-9, key + ' deviation ' + i); nearAll(t.predicted, ref.traces[i].predicted, 1e-9, key + ' predicted ' + i);
      for (const b of t.blends) near(b.reduce((s, v) => s + v, 0), 1, 1e-12, 'blend sums to 1'); });
  }
  // along the Cox direction the other components keep their ratios
  const t = A.mixture_response_trace(D.yarn, { reference: [0.2, 0.3, 0.5] }).traces[0];
  for (const b of t.blends) if (b[2] > 1e-9) near(b[1] / b[2], 0.6, 1e-12, 'Cox ratio');
  assert.equal(A.mixture_response_trace(D.yarn, { reference: [0.2, 0.3, 0.4] }).reason, 'bad_reference');
  assert.equal(A.mixture_response_trace({ x: D.yarn.x, y: D.yarn.y.map(() => 0.1 + 0.2) }).reason, 'y_constant');
});

// 3.14 dynamic Taguchi: Taguchi, Chowdhury and Wu (2005) formulas coded in Python; per-run beta, V_e, SN, S 1e-10; tables 1e-10.
test('3.14 dynamic_taguchi: per-run beta, V_e, SN ratios and response tables equal the Python reference', () => {
  for (const [key, opt] of [['dyn', {}], ['dynRef', { model: 'linear_equation' }]]) {
    const r = A.dynamic_taguchi(D.dyn, opt), ref = REF[key];
    assert.equal(r.ok, true, r.reason);
    r.perRun.forEach((u, i) => { for (const f of ['beta', 'vE', 'sn', 'sensitivity', 'snPlain']) near(u[f], ref.perRun[i][f], 1e-10, `${key} run ${i} ${f}`); });
    for (const t of ['sn', 'beta', 'sensitivity']) r.responseTables[t].forEach((row, j) => { nearAll(row.means, ref.tables[t][j].means, 1e-10, `${key} ${t} ${row.factor}`); near(row.delta, ref.tables[t][j].delta, 1e-10, 'delta'); });
  }
  // exactly proportional data: the error is only rounding, so SN is null with its reason, never a number from noise
  const exact = A.dynamic_taguchi({ factors: { A: [1, 2] }, signal: [0.1, 0.2, 0.3], y: [[0.1 * 1.1, 0.2 * 1.1, 0.3 * 1.1], [0.2, 0.4, 0.6]] });
  assert.equal(exact.ok, true); assert.equal(exact.perRun[0].sn, null); assert.equal(exact.perRun[0].reason, 'no_error_variation'); assert.equal(exact.responseTables.sn, null);
  assert.equal(A.dynamic_taguchi({ ...D.dyn, signal: [0.1, 0.3 - 0.2, 0.3, 0.1, 0.2, 0.3] }).reason, 'levels_differ_only_by_rounding');
  assert.equal(A.dynamic_taguchi({ ...D.dyn, signal: [1, 2] }).reason, 'y_needs_one_list_per_run');
});

// 3.21 A-, I-, G-optimal: the engine's criterion values against NumPy (1e-9); the exhaustive optimum over every multiset of
// candidates where it can be listed (1e-9; up to 593,775 multisets); no single swap improves (NumPy, every row x candidate).
// Kiefer and Wolfowitz (1960): for quadratic regression with 3 runs the G-optimal design has G-efficiency 100%.
test('3.21 optimal_design: criteria equal NumPy, the exhaustive optimum is reached, no single swap improves; reproducible by seed', () => {
  // job stats-g3-s3 fix round 1: I is now the region I-criterion (the average over the factors' box), so refs-sb18.json's I
  // (the candidate average) no longer applies; the region I and the I-optimal exhaustive optima come from refs-g3s3-ivalue.json
  // (make_refs_g3s3_ivalue.py). An I-optimal design that reaches the exhaustive optimum needs no other check.
  const IV = JSON.parse(readFileSync(new URL('./refs-g3s3-ivalue.json', import.meta.url), 'utf8')).sb18;
  for (const ref of REF.opt) {
    const inp = E.opt.find(o => o.name === ref.name && o.criterion === ref.criterion).input;
    const r = A.optimal_design({ ...inp, criterion: ref.criterion }), iv = IV.find(o => o.name === ref.name && o.criterion === ref.criterion);
    assert.equal(r.ok, true, r.reason); assert.equal(r.iBasis, 'region');
    if (ref.criterion === 'I') {
      if (iv.exhaustiveOptimum !== undefined) near(r.value, iv.exhaustiveOptimum, 1e-9, `${ref.name} I optimum`);
      near(r.iValue, r.value, 1e-12, 'I value');
      continue;
    }
    near(r.aValue, ref.A, 1e-9, `${ref.name} ${ref.criterion} A`); near(r.iValue, iv.I, 1e-9, 'I'); near(r.gMax, ref.G, 1e-9, 'G');
    near(r.logDetXtX, ref.logdet, 1e-9, 'logdet'); near(r.dEfficiency, ref.dEff, 1e-9, 'D eff'); near(r.gEfficiency, ref.gEff, 1e-9, 'G eff');
    assert.equal(ref.swapsThatImprove, 0, `${ref.name} ${ref.criterion} not a local optimum`);
    if (ref.exhaustiveOptimum !== undefined) near(r.value, ref.exhaustiveOptimum, 1e-9, `${ref.name} ${ref.criterion} optimum`);
  }
  const g3 = A.optimal_design({ criterion: 'G', factors: { A: [-1, -0.5, 0, 0.5, 1] }, runs: 3 });
  assert.deepEqual(g3.design, [[-1], [0], [1]]); near(g3.gEfficiency, 100, 1e-9, 'Kiefer-Wolfowitz');
  const a = A.optimal_design({ criterion: 'I', factors: { A: [-1, 0, 1], B: [-1, 0, 1], C: [-1, 0, 1] }, runs: 14, starts: 20 });
  const b = A.optimal_design({ criterion: 'I', factors: { A: [-1, 0, 1], B: [-1, 0, 1], C: [-1, 0, 1] }, runs: 14, starts: 20 });
  assert.deepEqual(a.rowIndex, b.rowIndex); assert.equal(a.seed, 1);
  assert.equal(A.optimal_design({ factors: { A: [-1, 0, 1] } }).reason, 'criterion_needed');
  assert.equal(A.optimal_design({ criterion: 'E', factors: { A: [-1, 0, 1] } }).reason, 'bad_criterion');
  assert.equal(A.optimal_design({ criterion: 'A', factors: { A: [0.1, 0.3 - 0.2, 1] }, model: 'linear' }).reason, 'levels_differ_only_by_rounding');
  assert.equal(A.optimal_design({ criterion: 'A', factors: { A: [-1, 1] }, model: 'linear', runs: 1 }).reason, 'too_few_runs');
});

// 3.25 definitive screening by exchange: the fold-over structure exactly; |det C| equals the exhaustive maximum for c = 3, 4,
// 5 (NumPy over all 2^(c(c-1)) matrices); the conference bound (c - 1)^c reached for c = 4, 6, 8, 10; criteria recomputed by
// NumPy 1e-9. minimum_runs keeps the exact Paley construction where one exists (c = 10).
test('3.25 definitive_screening_design method exchange: 2m + 1 runs, fold-over, exhaustive optimum for m <= 5, bound reached for m = 4 to 10 even', () => {
  E.dsd.forEach((d, k) => {
    const opt = { m: d.m, method: d.method, ...(d.fakeFactors ? { fakeFactors: d.fakeFactors, seed: 5 } : {}) };
    const r = A.definitive_screening_design(opt), ref = REF.dsd[k];
    assert.equal(r.ok, true, r.reason);
    // fix round 1: where a Paley matrix of order c exists the exchange returns it (no search); elsewhere the saved design
    if (r.construction === 'paley') assert.deepEqual(r.design, A.definitive_screening_design({ m: d.m }).design, 'Paley');
    else assert.deepEqual(r.design, d.result.design, 'reproducible by seed');
    const c = d.m + (d.fakeFactors || 0), X = r.design, m = d.m;
    assert.equal(X.length, 2 * (r.method === 'conference' ? r.conferenceOrder : c) + 1);
    const h = (X.length - 1) / 2;
    for (let i = 0; i < h; i++) { assert.deepEqual(X[h + i], X[i].map(v => (v === 0 ? 0 : -v))); if (i < m) assert.equal(X[i][i], 0); }
    assert.ok(X[2 * h].every(v => v === 0));
    // main effects orthogonal to every quadratic and two-factor interaction column (fold-over)
    for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) for (let e = b; e < m; e++) assert.equal(X.reduce((s, row) => s + row[a] * row[b] * row[e], 0), 0);
    if (r.construction === 'paley') { near(r.logDetCtC, ref.bound, 1e-9, `m ${d.m} Paley at the bound`); assert.equal(r.maxAbsCorrelation, 0); }
    else { near(r.logDetCtC, ref.logDetCtC, 1e-9, `m ${d.m} logdet`); near(r.dEfficiency, ref.dEff, 1e-9, 'D eff'); near(r.maxAbsCorrelation, ref.maxAbsCorr, 1e-9, 'max corr'); }
    assert.ok(r.logDetCtC <= ref.bound + 1e-9, 'above the Hadamard bound');
    if (d.method === 'exchange' && [3, 4, 5].includes(d.m) && !d.fakeFactors) near(r.logDetCtC, 2 * Math.log(REF.dsdMaxDet[d.m]), 1e-9, `m ${d.m} exhaustive optimum`);
    if (d.method === 'exchange' && [4, 6, 8, 10].includes(d.m)) { near(r.logDetCtC, ref.bound, 1e-9, `m ${d.m} conference bound`); assert.equal(r.mainEffectsOrthogonal, true); }
  });
  const exact = A.definitive_screening_design({ m: 10, method: 'minimum_runs' });
  assert.equal(exact.method, 'conference'); assert.equal(exact.runs, 21); assert.deepEqual(exact.design, A.definitive_screening_design({ m: 10 }).design);
  assert.equal(A.definitive_screening_design({ m: 11, method: 'minimum_runs' }).runs, 23);
  assert.equal(A.definitive_screening_design({ m: 7 }).runs, 17);   // the default construction is unchanged
  assert.equal(A.definitive_screening_design({ m: 6, seed: 3 }).reason, 'seed_and_starts_are_for_the_exchange');
  assert.equal(A.definitive_screening_design({ m: 6, method: 'best' }).reason, 'bad_method');
});

// 3.29 conjoint: statsmodels OLS with patsy Sum (effects) coding; part-worths and se 1e-9, importances 1e-9, mean of the
// respondents' importances 1e-9 (Orme 2010).
test('3.29 conjoint: part-worths, standard errors and importances equal statsmodels with effects coding', () => {
  for (const [key, inp, opt] of [['cj', D.cj, {}], ['cjOne', { ratings: D.cj.ratings.slice(0, 18), attributes: Object.fromEntries(Object.entries(D.cj.attributes).map(([k, v]) => [k, v.slice(0, 18)])) }, { level: 0.9 }]]) {
    const r = A.conjoint(inp, opt), ref = REF[key];
    assert.equal(r.ok, true, r.reason);
    r.partWorths.forEach((w, i) => { assert.equal(w.attribute, ref.partWorths[i].attribute); assert.equal(w.level, ref.partWorths[i].level);
      near(w.estimate, ref.partWorths[i].estimate, 1e-9, `${key} ${w.attribute} ${w.level}`); near(w.se, ref.partWorths[i].se, 1e-9, 'se'); });
    nearAll(r.importance.map(x => x.importance), ref.importance, 1e-9, key + ' importance');
    near(r.rSquared, ref.r2, 1e-9, 'R2'); assert.equal(r.residualDf, ref.df);
    if (ref.meanImportance) { nearAll(r.meanImportance.map(x => x.importance), ref.meanImportance, 1e-9, 'mean importance');
      r.respondents.forEach((p, i) => nearAll(p.importance.map(x => x.importance), ref.respondentImportance[i], 1e-9, 'respondent ' + i)); }
  }
  const cst = A.conjoint({ ratings: D.cj.ratings.slice(0, 18).map(() => 0.1 + 0.2), attributes: Object.fromEntries(Object.entries(D.cj.attributes).map(([k, v]) => [k, v.slice(0, 18)])) });
  assert.equal(cst.reason, 'ratings_constant');
  assert.equal(A.conjoint({ ratings: [1, 2, 3, 4], attributes: { a: [0.1, 0.3 - 0.2, 0.5, 0.5] } }).reason, 'levels_differ_only_by_rounding');
  // an exact fit keeps its part-worths, with no standard errors
  const ex = A.conjoint({ ratings: [5, 3, 4, 2], attributes: { a: ['x', 'x', 'y', 'y'], b: ['p', 'q', 'p', 'q'] } });
  assert.equal(ex.ok, true); assert.equal(ex.seReason, 'no_residual_variation'); assert.equal(ex.partWorths[0].se, null); near(ex.partWorths[0].estimate, 0.5, 1e-12, 'exact');
});

// fix round 1 (science review, 9 Dec 2026): a candidate list is not a set of levels, so rounding in the coordinates is
// never refused; the flare points feed the optimal-design searches end to end; extreme vertices are snapped to 1e-12
// (0.055, not 0.05499999999999999); data columns (process settings) are not refused for near ties; near-identical blends
// share pure error.
test('3.14 and 3.21 fix round 1: the flare workflow runs end to end; snapped points; data columns are not level lists', () => {
  const ev = A.extreme_vertices_design({ lower: [0.4, 0.1, 0.1, 0.03], upper: [0.6, 0.5, 0.5, 0.08], faceCentroids: 2 });
  assert.equal(ev.runs, 27);
  for (const p of ev.proportions) for (const v of p) assert.equal(v, Math.round(v * 1e12) / 1e12, 'snapped ' + v);
  assert.ok(ev.proportions.some(p => p[3] === 0.055));
  const candidates = Object.fromEntries(['x1', 'x2', 'x3', 'x4'].map((n, i) => [n, ev.proportions.map(p => p[i])]));
  // a mixture has no intercept of its own: with the intercept always in, the linear Scheffe model is the intercept and q - 1
  // components (the same model space, so the same I- and G-criteria); the four-component linear model is refused as singular
  assert.equal(A.optimal_design({ criterion: 'I', candidates, model: 'linear', runs: 10 }).reason, 'candidates_do_not_support_model');
  const od = A.optimal_design({ criterion: 'I', candidates, terms: ['x1', 'x2', 'x3'], runs: 10 });
  assert.equal(od.ok, true, od.reason); assert.equal(od.runs, 10);
  // candidates with coordinates that differ only by rounding are accepted (no level list), both searches
  const raw = { x1: [0.4, 0.5, 0.6, 0.5], x2: [0.055, 0.05499999999999999, 0.2, 0.3] };
  assert.equal(A.optimal_design({ criterion: 'A', candidates: raw, model: 'linear', runs: 4 }).ok, true);
  assert.equal(A.d_optimal_design({ candidates: raw, model: 'linear', runs: 4 }).ok, true);
  // a process column in the data with a near tie is data, not a level list: fitted, and the rows share pure error
  const z = D.mp.z.z1.map(v => (v < 0 ? 0.055 : 0.2));
  z[0] = 0.05499999999999999;
  const f1 = A.mixture_process_fit({ x: D.mp.x, z: { z1: z, z2: D.mp.z.z2 }, y: D.mp.y });
  const f2 = A.mixture_process_fit({ x: D.mp.x, z: { z1: D.mp.z.z1.map(v => (v < 0 ? 0.055 : 0.2)), z2: D.mp.z.z2 }, y: D.mp.y });
  assert.equal(f1.ok, true, f1.reason);
  const pe = r => r.anova.find(a => a.source === 'pure_error');
  assert.equal(pe(f1).df, pe(f2).df); near(pe(f1).ss, pe(f2).ss, 1e-9, 'pure error');
  // the default trace reference says where it came from
  assert.equal(A.mixture_response_trace(D.yarn).referenceSource, 'mean_of_distinct_blends');
  assert.equal(A.mixture_response_trace(D.yarn, { reference: [0.2, 0.3, 0.5] }).referenceSource, 'given');
});

// fix round 1: the exchange uses the exact Paley construction wherever one of order c exists, and says whether the design is
// proven optimal (Paley, the conference bound, or the exhaustive maxima 2, 9 and 22 of |det C| for c = 3, 4, 5).
test('3.25 fix round 1: Paley inside the exchange, optimality stated', () => {
  for (const m of [4, 6, 8, 10, 12, 14]) {
    const r = A.definitive_screening_design({ m, method: 'exchange' });
    assert.deepEqual(r.design, A.definitive_screening_design({ m }).design, 'Paley for m ' + m);
    assert.equal(r.optimality, 'proven'); assert.equal(r.construction, 'paley');
  }
  for (const m of [3, 5]) assert.equal(A.definitive_screening_design({ m, method: 'exchange' }).optimality, 'proven');
  for (const m of [7, 9, 22]) { const r = A.definitive_screening_design({ m, method: 'exchange' }); assert.equal(r.optimality, 'best found, not proven'); assert.equal(r.construction, 'coordinate_exchange'); }
});

// fix round 1: Taguchi's linear equation is named linear_equation (y - y_bar = beta (M - M_bar)); the reference-point
// proportional equation is not built, so reference_point is refused.
test('3.14 fix round 1: dynamic_taguchi model linear_equation; reference_point refused', () => {
  const r = A.dynamic_taguchi(D.dyn, { model: 'linear_equation' });
  assert.equal(r.ok, true); assert.equal(r.model, 'linear_equation');
  r.perRun.forEach((u, i) => near(u.sn, REF.dynRef.perRun[i].sn, 1e-10, 'run ' + i));
  assert.equal(A.dynamic_taguchi(D.dyn, { model: 'reference_point' }).reason, 'bad_model');
});

// fix round 1, code review (work caps): every allowed input finishes in seconds and too large an input is refused at once.
const quick = (f, ms, what) => { const t = Date.now(), r = f(); assert.ok(Date.now() - t < ms, `${what}: ${Date.now() - t} ms`); return r; };
test('batch 18 work caps: conjoint, mixture-process fit, trace, dynamic Taguchi, optimal design, DSD exchange, crossing', () => {
  // conjoint: respondents capped (500 and n / 2), and n p^2 above 2e8 refused
  const lv = Array.from({ length: 1200 }, (_, i) => (i % 2 ? 'a' : 'b'));
  assert.equal(quick(() => A.conjoint({ ratings: lv.map((_, i) => i % 7), attributes: { x: lv }, respondent: lv.map((_, i) => Math.floor(i / 2)) }), 2000, 'conjoint R').reason, 'too_many_respondents');
  const n = 40000, attrs = {};
  for (let a = 0; a < 20; a++) attrs['a' + a] = Array.from({ length: n }, (_, i) => 'L' + ((i + a) % 20));
  assert.equal(quick(() => A.conjoint({ ratings: Array.from({ length: n }, (_, i) => i % 9), attributes: attrs, respondent: Array.from({ length: n }, (_, i) => i % 100) }), 3000, 'conjoint work').reason, 'too_much_work');
  // mixture-process fit and trace: terms capped at 150 before X is built
  const q = 12, rows = 400, x = {};
  for (let j = 0; j < q; j++) x['c' + j] = Array.from({ length: rows }, (_, i) => (i % q === j ? 1 : 0));
  const y = Array.from({ length: rows }, (_, i) => (i * 37) % 11);
  assert.equal(quick(() => A.mixture_process_fit({ x, z: { z: y.map((_, i) => (i % 2 ? 1 : -1)) }, y }, { mixtureModel: 'special_cubic' }), 2000, 'mp fit').reason, 'too_many_terms');
  assert.equal(quick(() => A.mixture_response_trace({ x, y }, { model: 'cubic' }), 2000, 'trace').reason, 'too_many_terms');
  // dynamic Taguchi: at most 50 levels per factor; 50,000 runs tabulated quickly
  const dyn = k => ({ factors: { A: Array.from({ length: k }, (_, i) => 'L' + (i % 50)) }, signal: [1, 2, 3], y: Array.from({ length: k }, (_, i) => [1 + (i % 3) / 10, 2.1, 3 - (i % 5) / 10]) });
  assert.equal(quick(() => A.dynamic_taguchi(dyn(50000)), 3000, 'dynamic 50000').ok, true);
  assert.equal(A.dynamic_taguchi({ factors: { A: Array.from({ length: 60 }, (_, i) => i) }, signal: [1, 2, 3], y: Array.from({ length: 60 }, () => [1.1, 2, 3.2]) }).reason, 'too_many_levels');
  // optimal design: the worst allowed A search (100 x 100 grid, quadratic, 500 runs, 10 starts) stops at the cap in seconds
  const lv100 = Array.from({ length: 100 }, (_, i) => -1 + i / 49.5);
  const big = quick(() => A.optimal_design({ criterion: 'A', factors: { A: lv100, B: lv100 }, runs: 500 }), 5000, 'optimal worst case');
  assert.equal(big.ok, true, big.reason);
  assert.equal(A.optimal_design({ criterion: 'A', factors: { 'A:B': [-1, 1] }, model: 'linear' }).reason, 'bad_name');
  // DSD exchange: starts x (kicks + 1) x c^3 at most 5e7; the default starts shrink to fit
  assert.equal(quick(() => A.definitive_screening_design({ m: 46, method: 'exchange', starts: 100 }), 1000, 'dsd refuse').reason, 'too_much_work');
  const d = quick(() => A.definitive_screening_design({ m: 47, fakeFactors: 10, method: 'exchange' }), 6000, 'dsd 57 columns');
  assert.equal(d.ok, true, d.reason); assert.ok(d.starts >= 1 && d.starts <= 10);
  // crossing: blends x process combinations counted before anything is built
  const mixture = { A: Array.from({ length: 2000 }, (_, i) => (i % 2 ? 1 : 0)), B: Array.from({ length: 2000 }, (_, i) => (i % 2 ? 0 : 1)) };
  const process = Object.fromEntries(Array.from({ length: 6 }, (_, k) => ['z' + k, Array.from({ length: 10 }, (_, i) => i)]));
  assert.equal(quick(() => A.mixture_process_design({ mixture, process }), 1000, 'crossing').reason, 'too_many_runs');
});
