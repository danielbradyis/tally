// Statistics batch 14 (8 Dec 2026): stability statistics (3.26), dispersion effects (3.27), Williams' trend test (5.15),
// GAM (8.21), synthetic control (9.5), survey estimation (9.9). References: refs-sb14.json, made by make_refs_sb14.py
// (NumPy 2.5, SciPy 1.18.1) from the papers, independently of the JS. Tolerances are stated per test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb14.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const A = await load();
const lcg = n => { const a = []; let s = 1; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; a.push(s / 2147483647); } return a; };

// 3.26: every statistic 1e-9 relative (NumPy lstsq and SVD, SciPy t and F).
test('3.26 stability statistics equal an independent NumPy reference', () => {
  const R = REF.stability;
  for (const [geno, env, y, ref] of [[R.geno, R.env, R.y, R.ref], [R.geno2, R.env2, R.y2, R.ref2]]) {
    const g = A.stability_statistics({ genotype: geno, environment: env, y });
    assert.equal(g.ok, true, g.reason);
    g.genotypes.forEach((x, i) => {
      const w = ref.genotypes[i];
      near(x.mean, w.mean, 1e-9, 'mean'); near(x.slope, w.slope, 1e-9, 'slope'); near(x.interceptOnEnvironmentMean, w.intercept, 1e-9, 'intercept');
      near(x.r2, w.r2, 1e-9, 'r2'); near(x.seSlope, w.se, 1e-9, 'se'); near(x.tSlopeIs1, w.t, 1e-9, 't'); near(x.pSlopeIs1, w.p, 1e-9, 'p');
      near(x.devMs, w.devms, 1e-9, 'devMs'); near(x.ecovalence, w.W, 1e-9, 'W'); near(x.shukla, w.shukla, 1e-9, 'shukla');
      near(Math.abs(x.ipca1), w.ipca1abs, 1e-8, 'ipca1'); near(Math.abs(x.ipca2), w.ipca2abs, 1e-8, 'ipca2'); near(x.asv, w.asv, 1e-8, 'asv');
      if (w.s2d === null) { assert.equal(x.s2d, null); assert.equal(x.s2dReason, 'no_replicates'); }
      else { near(x.s2d, w.s2d, 1e-9, 's2d'); near(x.devF, w.F, 1e-9, 'F'); near(x.devP, w.Fp, 1e-9, 'Fp'); }
    });
    nearAll(g.ipca.map(v => v.ss), ref.ss, 1e-9, 'ipca ss');
  }
  const s = { genotype: ['a', 'a', 'b', 'b', 'c', 'c'], environment: [1, 2, 1, 2, 1, 2], y: [1, 2, 3, 4, 5, 7] };
  assert.equal(A.stability_statistics(s).reason, 'too_few_environments');
  assert.equal(A.stability_statistics({ genotype: ['a', 'b', 'c', 'a', 'b'], environment: [1, 1, 1, 2, 2], y: [1, 2, 3, 4, 5] }).reason, 'too_few_environments');
  assert.equal(A.stability_statistics({ genotype: ['__proto__'], environment: [1], y: [1] }).reason, 'bad_label');
  const R0 = REF.stability, cut = R0.geno2.length - 1;
  assert.equal(A.stability_statistics({ genotype: R0.geno2.slice(0, cut), environment: R0.env2.slice(0, cut), y: R0.y2.slice(0, cut) }).reason, 'missing_cells');
  assert.equal(A.stability_statistics({ genotype: R0.geno2, environment: R0.env2, y: R0.y2 }, { x: 1 }).reason, 'option_not_taken');
  // the cap: 2,000 genotypes x 50 environments x 10 rows = 1,000,000 rows, under 5 s
  const u = lcg(1e6), geno = [], env = [], y = [];
  for (let i = 0; i < 1e6; i++) { geno.push('g' + (Math.floor(i / 500))); env.push(Math.floor(i / 10) % 50); y.push(u[i] + (Math.floor(i / 10) % 50)); }
  const t = Date.now(), b = A.stability_statistics({ genotype: geno, environment: env, y });
  assert.equal(b.ok, true, b.reason); assert.ok(Date.now() - t < 5000, 'under 5 s at the cap: ' + (Date.now() - t));
});

// 3.27: Box-Meyer F*, residual sums and ln s effects 1e-9 relative (NumPy lstsq).
test('3.27 dispersion effects: Box-Meyer and ln s effects equal an independent NumPy reference', () => {
  const R = REF.dispersion;
  const g = A.dispersion_effects({ design: R.design, y: R.y }, { location: R.location, dispersion: R.terms });
  assert.equal(g.ok, true, g.reason);
  nearAll(g.residuals, R.residuals, 1e-9, 'residuals'); nearAll(g.coefficients, R.coef, 1e-9, 'coef');
  g.effects.forEach((x, i) => { near(x.fStar, R.boxMeyer[i].fStar, 1e-9, x.term); near(x.ssPlus, R.boxMeyer[i].ssPlus, 1e-9, x.term + ' ss+'); });
  assert.equal(g.residualDf, 12);
  nearAll(A.dispersion_effects({ design: R.design, y: R.y }).effects.map(x => x.fStar), R.defaultF, 1e-9, 'default');
  const r = A.dispersion_effects({ design: R.design3, y: R.reps, names: ['A', 'B', 'C'] }, { dispersion: ['A', 'B', 'C', 'A:B'] });
  assert.equal(r.ok, true, r.reason);
  nearAll(r.lnS, R.lnS, 1e-12, 'ln s'); nearAll(r.effects.map(x => x.effect), R.effects, 1e-12, 'effects');
  // refusals
  assert.equal(A.dispersion_effects({ design: R.design, y: R.y }, { location: ['A', 'Z'] }).reason, 'bad_term');
  assert.equal(A.dispersion_effects({ design: R.design, y: R.y }, { dispersion: ['A:A'] }).reason, 'bad_term');
  assert.equal(A.dispersion_effects({ design: R.design, y: R.y, names: ['a', 'b', 'c', 'd', '__proto__'] }).reason, 'bad_names');
  assert.equal(A.dispersion_effects({ design: [[1, 1], [1, -1], [1, 1], [1, -1]], y: [1, 2, 3, 4] }).reason, 'term_one_level');
  assert.equal(A.dispersion_effects({ design: [[1, 1], [1, -1], [-1, 1], [-1, -1]], y: [1, 2, 3, 4] }, { location: ['A', 'B', 'A:B'] }).reason, 'location_saturated');
  assert.equal(A.dispersion_effects({ design: [[1, 2], [1, -1]], y: [1, 2] }).reason, 'bad_design');
  assert.equal(A.dispersion_effects({ design: R.design3, y: R.reps.map(v => v.slice(0, 1)) }).reason, 'too_few_replicates');
  // the cap: 100,000 runs, 20 factors, default terms, under 5 s
  const u = lcg(2e6), D = [], y = [];
  for (let i = 0; i < 1e5; i++) { D.push(Array.from({ length: 20 }, (_, j) => (u[i * 20 + j] < 0.5 ? -1 : 1))); y.push(u[(i * 7) % 2e6]); }
  const t = Date.now(), b = A.dispersion_effects({ design: D, y });
  assert.equal(b.ok, true, b.reason); assert.ok(Date.now() - t < 5000, 'under 5 s: ' + (Date.now() - t));
  const many = 'ABCDEFGHIJKLMNOPQRST'.split('').concat(['A:B', 'A:C', 'A:D']);
  assert.equal(A.dispersion_effects({ design: D, y }, { location: many }).reason, 'too_large');
});

// 5.15: t-bar and isotonic means 1e-9 (scikit-learn PAVA); critical values 0.02 and P values 4 Monte Carlo SE (NumPy
// simulation, 1,000,000 draws, against Tally's 100,000); Williams (1971) table 1 for infinite df 0.015.
test("5.15 Williams' and Shirley-Williams tests equal an independent reference and Williams' table", () => {
  const R = REF.williams, pTol = p => 4 * Math.sqrt(p * (1 - p) / 1e5) + 1e-4;
  const g = A.williams_trend(R.groups);
  assert.equal(g.ok, true, g.reason);
  nearAll(g.isotonicMeans, R.iso, 1e-9, 'isotonic'); near(g.s, R.s, 1e-12, 's'); assert.equal(g.df, R.df);
  assert.equal(g.steps.length, 4); assert.equal(g.lowestEffectDose, 'dose 2'); assert.equal(g.seed, 1);
  g.steps.forEach((st, j) => { const i = 3 - j;
    near(st.statistic, R.tbar[i], 1e-9, 'tbar'); assert.ok(Math.abs(st.critical - R.crit[i]) < 0.02, `crit ${st.critical} ${R.crit[i]}`);
    assert.ok(Math.abs(st.p - R.p[i]) < pTol(R.p[i]), `p ${st.p} ${R.p[i]}`); });
  const s = A.shirley_williams({ groups: R.groups.map((values, i) => ({ name: 'g' + i, values })) });
  assert.equal(s.ok, true, s.reason);
  s.steps.forEach((st, j) => { const i = 3 - j;
    near(st.statistic, R.shirley[i], 1e-9, 'shirley'); assert.ok(Math.abs(st.critical - R.critS[i]) < 0.02, `critS ${st.critical}`);
    assert.ok(Math.abs(st.p - R.pS[i]) < pTol(R.pS[i]), `pS ${st.p} ${R.pS[i]}`); });
  // Williams' table, df infinite, equal sizes: the Shirley-Williams reference distribution
  const eq = Array.from({ length: 6 }, (_, j) => lcg(10).map(v => v + (j === 5 ? 9 : 0) + j * 0.001));
  const t = A.shirley_williams(eq, { B: 400000, seed: 7 });
  assert.ok(Math.abs(t.steps[0].critical - R.table05[4]) < 0.015, 'table k=5 ' + t.steps[0].critical);
  R.table05.forEach((c, i) => { const w = A.shirley_williams(eq.slice(0, i + 2), { B: 400000, seed: 9 }); assert.ok(Math.abs(w.steps[0].critical - c) < 0.015, `table k=${i + 1}: ${w.steps[0].critical}`); });
  // direction, determinism, refusals
  const dec = A.williams_trend(R.groups.map(v => v.map(x => -x)), { direction: 'decrease' });
  near(dec.steps[0].statistic, g.steps[0].statistic, 1e-12, 'decrease');
  assert.deepEqual(A.williams_trend(R.groups, { seed: 5 }).steps, A.williams_trend(R.groups, { seed: 5 }).steps);
  assert.equal(A.williams_trend([[1, 2], [3]], { B: 1000 }).ok, true);
  assert.equal(A.williams_trend([[1], [2]]).reason, 'no_error_df');
  assert.equal(A.williams_trend(R.groups, { direction: 'up' }).reason, 'bad_direction');
  assert.equal(A.williams_trend(R.groups, { seed: -1 }).reason, 'bad_seed');
  assert.equal(A.williams_trend(R.groups, { B: 10 }).reason, 'bad_B');
  assert.equal(A.williams_trend(R.groups, { level: 0.5 }).reason, 'bad_level');
  assert.equal(A.williams_trend([{ name: '__proto__', values: [1, 2] }, [1, 3]]).reason, 'bad_name');
  // the caps: 21 groups at the largest B allowed; Shirley-Williams at its value cap
  const big = Array.from({ length: 21 }, (_, j) => lcg(50).map(v => v + j * 0.01));
  assert.equal(A.williams_trend(big, { B: 1e6 }).reason, 'too_large');
  for (const seed of [1, 2]) {
    const t0 = Date.now(), w = A.williams_trend(big, { B: 480000, seed });
    assert.equal(w.ok, true, w.reason); assert.ok(Date.now() - t0 < 5000, 'williams under 5 s: ' + (Date.now() - t0));
  }
  const sbig = Array.from({ length: 21 }, (_, j) => lcg(9500).map(v => v + j * 0.01));
  const t1 = Date.now(), w2 = A.shirley_williams(sbig, { B: 480000 });
  assert.equal(w2.ok, true, w2.reason); assert.ok(Date.now() - t1 < 5000, 'shirley under 5 s: ' + (Date.now() - t1));
});

// 9.9: estimates, SEs, intervals and deff 1e-10 relative (NumPy from the formulas); estimates and SEs also equal samplics 0.6
// TaylorEstimator 1e-10 (stratified clusters, with and without the fpc; proportions).
test('9.9 survey estimation equals an independent NumPy reference and samplics', () => {
  const R = REF.survey, d = { y: R.y, weights: R.w, strata: R.strata, clusters: R.clusters };
  const chk = (g, w, what) => { assert.equal(g.ok, true, g.reason); for (const k of ['estimate', 'se', 'lower', 'upper', 'deff']) near(g[k], w[k === 'estimate' ? 'est' : k], 1e-10, what + ' ' + k); assert.equal(g.df, w.df); };
  for (const kind of ['mean', 'total']) {
    const g = A.survey_estimate(d, { estimate: kind }), f = A.survey_estimate({ ...d, fpc: R.fpc }, { estimate: kind });
    chk(g, R.ref[kind], kind); chk(f, R.ref[kind + 'Fpc'], kind + ' fpc');
    near(g.se, R.samplics[kind].se, 1e-10, 'samplics ' + kind); near(f.se, R.samplics[kind + 'Fpc'].se, 1e-10, 'samplics fpc ' + kind);
  }
  const p = A.survey_estimate({ ...d, y: R.cat }, { estimate: 'proportion' });
  assert.equal(p.ok, true, p.reason);
  p.categories.forEach(c => { chk({ ok: true, ...c, df: p.df }, R.ref.prop[['a', 'b', 'c'].indexOf(c.category)], 'prop ' + c.category); near(c.se, R.samplics.prop.se[c.category], 1e-10, 'samplics prop'); });
  chk(A.survey_estimate({ y: R.y, weights: R.w }), R.ref.srs, 'srs');
  const L = R.lonely;
  const la = A.survey_estimate({ y: L.y, weights: L.w, strata: L.strata, clusters: L.clusters });
  chk(la, R.ref.lonelyAdjust, 'lonely adjust'); assert.deepEqual(la.lonelyStrata, ['s4']);
  chk(A.survey_estimate({ y: L.y, weights: L.w, strata: L.strata, clusters: L.clusters }, { lonely: 'remove' }), R.ref.lonelyRemove, 'lonely remove');
  assert.equal(A.survey_estimate({ y: L.y, weights: L.w, strata: L.strata, clusters: L.clusters }, { lonely: 'refuse' }).reason, 'lonely_psu');
  // refusals
  assert.equal(A.survey_estimate({ y: [1, 2, 3], weights: [1, 0, 1] }).reason, 'bad_weights');
  assert.equal(A.survey_estimate({ y: [1, 2, 3], strata: ['a', 'b'] }).reason, 'lengths_differ');
  assert.equal(A.survey_estimate({ y: [1, 2, 3], strata: ['a', '__proto__', 'a'] }).reason, 'bad_label');
  assert.equal(A.survey_estimate({ y: [1, 2, 3], fpc: [2, 2, 2] }).reason, 'fpc_too_small');
  assert.equal(A.survey_estimate({ y: [1, 2, 3], fpc: [9, 8, 9] }).reason, 'fpc_differs');
  assert.equal(A.survey_estimate({ y: [1, 2, 3], clusters: [1, 1, 1] }).reason, 'too_few_psus');
  assert.equal(A.survey_estimate({ y: [1, 2] }, { estimate: 'median' }).reason, 'bad_estimate');
  assert.equal(A.survey_estimate({ y: [1, 1, 1] }).ok, true);
  // the cap: 1,000,000 rows, 1,000 strata, 20,000 clusters, proportions of 20 categories
  const u = lcg(1e6), y = [], st = [], cl = [], cat = [];
  for (let i = 0; i < 1e6; i++) { y.push(u[i]); st.push(i % 1000); cl.push(Math.floor(i / 50)); cat.push('k' + (i % 20)); }
  for (const [yy, est] of [[y, 'mean'], [cat, 'proportion']]) {
    const t = Date.now(), g = A.survey_estimate({ y: yy, strata: st, clusters: cl, weights: u.map(v => 1 + v) }, { estimate: est });
    assert.equal(g.ok, true, g.reason); assert.ok(Date.now() - t < 5000, est + ' under 5 s: ' + (Date.now() - t));
  }
});

// 9.5: weights 1e-7 absolute (exact: the KKT equations on every support, checked by SciPy SLSQP); gap, RMSPEs and
// placebo ratios 1e-7 relative; rank and P exact.
test('9.5 synthetic control equals an exact support-enumeration reference', () => {
  const R = REF.synth, d = { units: R.units, outcomes: R.outcomes, treated: 'T', prePeriods: R.T0 };
  const g = A.synthetic_control(d);
  assert.equal(g.ok, true, g.reason);
  g.weights.forEach((x, i) => assert.ok(Math.abs(x.weight - R.w[i]) < 1e-7, `w ${i}: ${x.weight} vs ${R.w[i]}`));
  nearAll(g.gap, R.gap, 1e-7, 'gap'); near(g.preRmspe, R.pre, 1e-7, 'pre'); near(g.postRmspe, R.post, 1e-7, 'post');
  nearAll(g.placebo.ratios.map(r => r.ratio), R.ratios, 1e-7, 'ratios');
  assert.equal(g.placebo.rank, R.rank); near(g.placebo.p, R.p, 1e-12, 'p');
  // invariant to shifting and scaling every unit together
  const s = A.synthetic_control({ ...d, outcomes: R.outcomes.map(r => r.map(v => 1e6 + 1e3 * v)) });
  s.weights.forEach((x, i) => assert.ok(Math.abs(x.weight - R.w[i]) < 1e-7, 'scaled w'));
  assert.equal(A.synthetic_control(d, { placebo: false }).placebo, undefined);
  // refusals
  assert.equal(A.synthetic_control({ ...d, treated: 'X' }).reason, 'treated_missing');
  assert.equal(A.synthetic_control({ ...d, prePeriods: 30 }).reason, 'too_few_post_periods');
  assert.equal(A.synthetic_control({ ...d, prePeriods: 1 }).reason, 'bad_pre_periods');
  assert.equal(A.synthetic_control({ ...d, units: R.units.map((u, i) => (i === 3 ? '__proto__' : u)) }).reason, 'bad_units');
  assert.equal(A.synthetic_control(d, { placebo: 1 }).reason, 'bad_placebo');
  assert.equal(A.synthetic_control({ outcomes: [[1, 2, 3], [2, 3, 4]], treated: 'unit 1', prePeriods: 2 }).reason, 'too_few_units');
  // the cap: 100 units, 5,000 periods (4,000 before), random walks and near-collinear donors, under 5 s
  for (const mix of [0, 1]) {
    const u = lcg(100 * 5000), Y = [];
    for (let i = 0; i < 100; i++) { let x = 0; Y.push(Array.from({ length: 5000 }, (_, t) => (x += u[i * 5000 + t] - 0.5) + (mix ? Math.sin(t / 50) * 10 : 0))); }
    const t0 = Date.now(), b = A.synthetic_control({ outcomes: Y, treated: 'unit 1', prePeriods: 4000 });
    assert.equal(b.ok, true, b.reason); assert.ok(Date.now() - t0 < 5000, 'under 5 s: ' + (Date.now() - t0));
  }
});

// 8.21: lambda 1e-5 relative (both optimisers stop on log lambda), edf, coefficients, SEs, fitted values and the smooth
// with its SEs 1e-6 relative; GCV score 1e-9 (a different basis for the same natural cubic spline space: NumPy and SciPy).
test('8.21 GAM equals an independent truncated-power natural-spline reference (REML and GCV)', () => {
  const R = REF.gam;
  const cases = [[{ y: R.y, x: R.x, linear: [{ name: 'z', values: R.z }] }, {}, R.reml], [{ y: R.y, x: R.x, linear: [{ name: 'z', values: R.z }] }, { method: 'GCV' }, R.gcv],
    [{ y: R.y, x: R.x }, { method: 'GCV', k: 6 }, R.gcv6]];
  for (const [inp, opt, w] of cases) {
    const g = A.gam(inp, opt);
    assert.equal(g.ok, true, g.reason);
    near(g.lambda, w.lam, 1e-5, 'lambda'); near(g.edf, w.edf, 1e-6, 'edf'); near(g.totalEdf, w.tau, 1e-6, 'tau'); near(g.scale, w.scale, 1e-6, 'scale');
    nearAll(g.coefficients.map(c => c.estimate), w.coef, 1e-6, 'coef'); nearAll(g.coefficients.map(c => c.se), w.se, 1e-6, 'se');
    nearAll(g.fitted, w.fitted, 1e-6, 'fitted'); nearAll(g.smooth.map(s => s.f), w.smooth, 1e-6, 'smooth'); nearAll(g.smooth.map(s => s.se), w.smoothSe, 1e-6, 'smooth se');
    if (w.gcv !== null) near(g.criterion, w.gcv, 1e-9, 'gcv');
  }
  // a straight line: lambda large, edf near 1
  const line = A.gam({ y: R.x.map((v, i) => 2 * v + 0.01 * Math.sin(i)), x: R.x });
  assert.equal(line.ok, true); assert.ok(line.edf < 1.5, 'line edf ' + line.edf);
  // small data: the default k never refuses
  assert.equal(A.gam({ y: [1, 3, 2, 5, 4], x: [1, 2, 3, 4, 5] }).ok, true);
  assert.equal(A.gam({ y: [1, 3, 2, 4], x: [1, 1, 2, 2] }).reason, 'too_few_distinct_x');
  assert.equal(A.gam({ y: R.y, x: R.x }, { k: 2 }).reason, 'bad_k');
  assert.equal(A.gam({ y: R.y, x: R.x }, { method: 'ML' }).reason, 'bad_method');
  assert.equal(A.gam({ y: R.y, x: R.x, linear: [{ name: '__proto__', values: R.z }] }).reason, 'bad_name');
  assert.equal(A.gam({ y: R.y, x: R.x, linear: [{ name: 'a', values: R.x }] }).reason, 'collinear');
  assert.equal(A.gam({ y: R.y, x: R.x, linear: [{ name: 'a', values: R.z.slice(1) }] }).reason, 'lengths_differ');
  // the cap: 1,000,000 rows at the default k (p = 10), and 80,000 rows at k = 50; under 5 s, at large n the fit is still exact
  const u = lcg(2e6), x = u.slice(0, 1e6).map(v => 10 * v), y = x.map((v, i) => Math.sin(v) + u[1e6 + i] - 0.5);
  for (const [nn, kk] of [[1e6, 10], [8e4, 50]]) {
    const t = Date.now(), b = A.gam({ y: y.slice(0, nn), x: x.slice(0, nn) }, { k: kk });
    assert.equal(b.ok, true, b.reason); assert.ok(Date.now() - t < 5000, `n ${nn} k ${kk} under 5 s: ` + (Date.now() - t));
    near(b.scale, 1 / 12, 0.02, 'scale at large n');
  }
  assert.equal(A.gam({ y, x }, { k: 20 }).reason, 'too_large');
});

// Review fix (9 Dec 2026): decimal data with no spread leave only rounding (about 1e-32 per value squared); every module
// must treat that as zero (zerotest.mjs), not print a statistic from noise.
test('decimal-constant data: rounding is not spread in any batch 14 module', () => {
  assert.equal(A.williams_trend([[0.1, 0.1, 0.1], [0.7, 0.7, 0.7], [0.3, 0.3, 0.3]]).reason, 'no_spread');
  const d = A.dispersion_effects({ design: [[1, 1], [1, -1], [-1, 1], [-1, -1]], y: [[0.1, 0.1, 0.1], [0.2, 0.25, 0.3], [0.4, 0.5, 0.6], [0.3, 0.35, 0.45]], names: ['A', 'B'] });
  assert.equal(d.reason, 'no_spread'); assert.equal(d.run, 0);
  assert.equal(A.gam({ y: [2, 2, 2, 2, 2, 2], x: [1, 2, 3, 4, 5, 6] }).reason, 'no_spread');
  assert.equal(A.gam({ y: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], x: [1, 2, 3, 4, 5, 6, 7, 8] }).reason, 'no_spread');
  { const x = Array.from({ length: 40 }, (_, i) => i / 4), y = x.map(v => 2 * v + 1);   // an exact straight line: no scale to estimate (science review round 2)
    for (const method of ['GCV', 'REML']) assert.equal(A.gam({ x, y }, { method }).reason, 'exact_fit', method); }
  const ge = { genotype: [], environment: [], y: [] };
  [0.1, 0.2, 0.3].forEach((a, i) => [0.1, 0.2, 0.3, 0.4].forEach((b, j) => { ge.genotype.push('g' + i); ge.environment.push('e' + j); ge.y.push(a + b); }));
  const s = A.stability_statistics(ge);
  assert.equal(s.ok, true, s.reason);
  for (const x of s.genotypes) {
    assert.equal(x.tSlopeIs1, null); assert.equal(x.pSlopeIs1, null); assert.equal(x.tReason, 'no_deviation_from_line');
    assert.equal(x.ecovalence, 0); assert.equal(x.ecovalenceShare, null); assert.equal(x.ecovalenceReason, 'no_interaction');
  }
  const sv = A.survey_estimate({ y: Array(7).fill(0.1), weights: [1, 2, 3, 1, 2, 3, 7] });
  assert.equal(sv.deff, null); assert.equal(sv.deffReason, 'y_does_not_vary');
  const base = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], d2 = [0.3, 0.1, 0.7, 0.2, 0.9, 0.4];
  const tr = base.map((v, t) => 0.5 * v + 0.5 * d2[t] + (t >= 4 ? 1 : 0));
  assert.equal(A.synthetic_control({ outcomes: [tr, base, d2, [0.5, 0.1, 0.2, 0.9, 0.3, 0.3]], treated: 'unit 1', prePeriods: 4 }).reason, 'no_pre_fit');
});

// Science review (9 Dec 2026): the rounding test also needs a magnitude floor (zerotest.mjs). Binary storage error is
// about 1e-16 x |y|, so an exact fit on data with a large mean and a small spread leaves residuals far above 1e-20 x tss;
// before the floor these gave edf 1.5 to 8.4 from rounding alone.
test('8.21 GAM: exact fits on large-mean, small-spread data are refused; real small noise still fits', () => {
  const x = Array.from({ length: 30 }, (_, i) => i + 1);
  const gauss = n => { const u = lcg(2 * n); return Array.from({ length: n }, (_, i) => Math.sqrt(-2 * Math.log(u[2 * i])) * Math.cos(2 * Math.PI * u[2 * i + 1])); };
  const e = gauss(30);
  const typed = ['1000000.001', '1000000.002', '1000000.003', '1000000.004', '1000000.005', '1000000.006', '1000000.007', '1000000.008', '1000000.009', '1000000.010',
    '1000000.011', '1000000.012', '1000000.013', '1000000.014', '1000000.015', '1000000.016', '1000000.017', '1000000.018', '1000000.019', '1000000.020',
    '1000000.021', '1000000.022', '1000000.023', '1000000.024', '1000000.025', '1000000.026', '1000000.027', '1000000.028', '1000000.029', '1000000.030'].map(Number);
  const R = REF.gam, earlier = A.gam({ y: R.y, x: R.x });
  assert.equal(earlier.ok, true, earlier.reason);
  const exact = [['typed 1000000.001..030', typed, x], ['1e6 + 0.01x', x.map(v => 1e6 + 0.01 * v), x], ['1e-6 x', x.map(v => 1e-6 * v), x],
    ['negative line', x.map(v => -3 * v - 7), x], ['line + 1e-15 noise', x.map((v, i) => v + 1e-15 * e[i]), x],
    ['earlier GAM fitted values', earlier.fitted, R.x], ['1000.00001 i', x.map(v => 1000.00001 * v), x]];
  for (const method of ['GCV', 'REML']) {
    for (const [what, y, xx] of exact) { const g = A.gam({ y, x: xx }, { method }); assert.equal(g.reason, 'exact_fit', `${method} ${what}: edf ${g.edf}`); }
    for (const [what, y] of [['1e6 + x + SD 1e-3', x.map((v, i) => 1e6 + v + 1e-3 * e[i])], ['x + SD 1e-3', x.map((v, i) => v + 1e-3 * e[i])], ['x + SD 1e-6', x.map((v, i) => v + 1e-6 * e[i])]]) {
      const g = A.gam({ y, x }, { method }); assert.equal(g.ok, true, `${method} ${what}: ${g.reason}`); assert.ok(g.scale > 0, `${method} ${what} scale`);
    }
  }
});

// Science review (9 Dec 2026): magnitude floor in stability statistics: exactly additive data with a large mean.
test('3.26 stability statistics: additive large-mean, small-spread data have no interaction and no deviation', () => {
  const ge = { genotype: [], environment: [], y: [] };
  [0.001, 0.002, 0.003].forEach((a, i) => [0.001, 0.003, 0.004, 0.007].forEach((b, j) => { ge.genotype.push('g' + i); ge.environment.push('e' + j); ge.y.push(1e6 + a + b); }));
  const s = A.stability_statistics(ge);
  assert.equal(s.ok, true, s.reason);
  for (const x of s.genotypes) { assert.equal(x.tReason, 'no_deviation_from_line'); assert.equal(x.ecovalence, 0); assert.equal(x.ecovalenceReason, 'no_interaction'); }
});
