// Statistics batch 22 (9 Dec 2026): linear IV GMM (9.15), adjustment sets from causal statements (9.17), user-defined
// equations (10.9), curves by Poisson likelihood (10.24), robust curve fits with ROUT (10.11).
// References: refs-sb22.json, made by make_refs_sb22.py (NumPy, SciPy, statsmodels, linearmodels 7.1, networkx 3.7) from the
// published formulas and documented libraries, on tally/docs/jobs/stats-batch-22-2026-12-09/data-sb22.json. The engine's
// answers were saved there first (engine-answers-sb22.json, commit f71fbbf06) before any reference was written.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { parseEquation } from '../../nls/expr.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb22.json', import.meta.url), 'utf8'));
const FIX = JSON.parse(readFileSync(new URL('./refs-sb22fix.json', import.meta.url), 'utf8'));   // fix round 1, make_refs_sb22fix.py
const D = JSON.parse(readFileSync(new URL('../../../docs/jobs/stats-batch-22-2026-12-09/data-sb22.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.abs(want), `${what}: ${got} vs ${want}`);
const A = await load();
const timed = f => { const t = Date.now(); const r = f(); return [r, Date.now() - t]; };
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };

// ---------------------------------------------------------------- 9.15
test('9.15 GMM: one step (2SLS) and two step with robust SEs, Hansen J and first-stage F equal linearmodels IVGMM', () => {
  for (const k of ['gmmA', 'gmmB', 'gmmC']) {
    const r = A.iv_gmm(D[k]), w = REF.gmm[k];
    assert.equal(r.ok, true, `${k}: ${r.reason}`);
    for (const [step, ws] of [['oneStep', w.one], ['twoStep', w.two]]) r[step].coefficients.forEach((c, j) => {
      near(c.estimate, ws.b[j], 1e-9, `${k} ${step} b${j}`); rel(c.se, ws.se[j], 1e-7, `${k} ${step} se${j}`);
    });
    if (w.J === null) assert.equal(r.hansenJ, null);
    else { rel(r.hansenJ.statistic, w.J, 1e-7, k + ' J'); near(r.hansenJ.p, w.Jp, 1e-8, k + ' J p'); assert.equal(r.hansenJ.df, w.Jdf); }
    r.firstStage.forEach((f, j) => { rel(f.partialF, w.firstStage[j].F, 1e-9, k + ' F'); near(f.rSquared, w.firstStage[j].r2, 1e-10, k + ' R2'); });
  }
  // d2 does not depend on z2 (make_data.mjs): a weak instrument
  const weak = A.iv_gmm({ y: D.gmmA.y, endogenous: { d2: D.gmmA.endogenous.d2 }, instruments: { z2: D.gmmA.instruments.z2 } });
  assert.ok(weak.firstStage[0].partialF < 10 && weak.warnings.includes('weak_instruments'));
  assert.ok(A.iv_gmm(D.gmmB).warnings.includes('exactly_identified_no_j_test'));
});
test('9.15 GMM: other units and a large mean give the same answer carried over exactly (and agree with linearmodels to 1e-6)', () => {
  const a = A.iv_gmm(D.gmmA), u = A.iv_gmm(D.gmmAunits), w = REF.gmm.gmmAunits;
  assert.equal(u.ok, true, u.reason);
  for (const step of ['oneStep', 'twoStep']) {
    const ca = a[step].coefficients, cu = u[step].coefficients;
    near(cu[0].estimate, ca[0].estimate + 1e6, 1e-12, step + ' intercept');
    rel(cu[1].estimate, ca[1].estimate / 1000, 1e-8, step + ' w'); rel(cu[1].se, ca[1].se / 1000, 1e-8, step + ' se w');
    for (const j of [2, 3]) { rel(cu[j].estimate, ca[j].estimate, 1e-8, step + ' d' + j); rel(cu[j].se, ca[j].se, 1e-8, step + ' se d' + j); }
    const ws = step === 'oneStep' ? w.one : w.two;
    cu.forEach((c, j) => { near(c.estimate, ws.b[j], 1e-6, 'linearmodels units b' + j); rel(c.se, ws.se[j], 1e-5, 'linearmodels units se' + j); });
  }
  rel(u.hansenJ.statistic, a.hansenJ.statistic, 1e-7, 'J invariant');
});
test('9.15 GMM: refusals, and the slowest allowed case (200000 rows x 5 moments) is timed', () => {
  const g = D.gmmA;
  assert.equal(A.iv_gmm({ ...g, instruments: { z1: g.instruments.z1 } }).reason, 'under_identified');
  assert.equal(A.iv_gmm({ ...g, instruments: { ...g.instruments, z5: g.instruments.z1.map(v => 2 * v) } }).reason, 'collinear');
  assert.equal(A.iv_gmm({ ...g, instruments: { ...g.instruments, k: g.y.map((_, i) => (i % 2 ? 0.1 : 0.3 - 0.2)) } }).reason, 'constant_column');
  assert.equal(A.iv_gmm({ ...g, y: g.y.map(() => 5) }).reason, 'y_constant');
  const yd = g.y.map((_, i) => 1 + 0.5 * g.exogenous.w[i] + 2 * g.endogenous.d1[i] - g.endogenous.d2[i]);
  assert.equal(A.iv_gmm({ ...g, y: yd }).reason, 'perfect_fit');
  assert.equal(A.iv_gmm({ ...g, instruments: { ...g.instruments, w: g.exogenous.w } }).reason, 'name_repeated');
  assert.equal(A.iv_gmm({ y: Array(250001).fill(1), endogenous: { d: [1] }, instruments: { z: [1] } }).reason, 'too_large');
  const n = 200000, z = {}, w = {};
  for (let j = 0; j < 2; j++) { z['z' + j] = Array.from({ length: n }, rnd); w['w' + j] = Array.from({ length: n }, rnd); }
  const d = Array.from({ length: n }, (_, i) => z.z0[i] + z.z1[i] + rnd()), y = d.map(v => 2 * v + rnd());
  const [r, ms] = timed(() => A.iv_gmm({ y, endogenous: { d }, instruments: z, exogenous: w }));
  assert.equal(r.ok, true); assert.ok(ms < 3000, `200000 rows took ${ms} ms`);
  console.log(`# 9.15 slowest allowed case: ${ms} ms`);
});

// ---------------------------------------------------------------- 9.17
test('9.17 adjustment sets: every minimal sufficient set, mediators, descendants and the paths equal networkx brute force (86 graphs)', () => {
  D.dag.forEach((c, i) => {
    const r = A.adjustment_sets(c), w = REF.dag[i];
    assert.equal(r.ok, true, `graph ${i}: ${r.reason}`);
    assert.deepEqual(r.sets, w.sets, `graph ${i} sets`);
    assert.deepEqual(r.mediators, w.mediators, `graph ${i} mediators`);
    assert.deepEqual(r.descendantsOfExposure, w.descendants, `graph ${i} descendants`);
    if (w.checked) {
      assert.deepEqual(r.checked.set, w.checked.set, `graph ${i} checked set`);
      assert.equal(r.checked.sufficient, w.checked.sufficient, `graph ${i} sufficient`);
      if (r.paths) {
        const got = r.paths.map(p => ({ text: p.text, kind: p.kind, open: p.open, blockedBy: [...p.blockedBy].sort() })).sort((a, b) => (a.text < b.text ? -1 : 1));
        assert.deepEqual(got, w.checked.paths, `graph ${i} paths`);
      }
    } else assert.equal(r.checked, null);
  });
});
test('9.17 adjustment sets: named examples (M-bias, latent confounder, collider, mediator) and refusals', () => {
  const m = A.adjustment_sets(D.dag[2]);
  assert.deepEqual(m.sets, [[]]); assert.equal(m.checked.sufficient, false); assert.deepEqual(m.colliders, ['M']);
  assert.deepEqual(m.checked.openPaths, ['X <- A -> M <- B -> Y']);
  const u = A.adjustment_sets(D.dag[4]);
  assert.deepEqual(u.sets, []); assert.equal(u.noSetExists, true); assert.ok(u.warnings.includes('no_adjustment_set'));
  const s = A.adjustment_sets(D.dag[0]);
  assert.deepEqual(s.sets, []); assert.deepEqual(s.mediators, ['Tar']);   // Genes unmeasured: no set closes Smoking <- Genes -> Cancer
  assert.deepEqual(A.adjustment_sets(D.dag[1]).sets, [['Age', 'Genes']]);   // Genes measured
  const d = A.adjustment_sets(D.dag[5]);
  assert.deepEqual(d.checked.descendantsOfExposure, ['D']); assert.equal(d.checked.sufficient, false);
  const R = (input, why) => assert.equal(A.adjustment_sets(input).reason, why, why);
  R({ arrows: ['A -> B', 'B -> C', 'C -> A'], exposure: 'A', outcome: 'C' }, 'not_acyclic');
  assert.deepEqual(A.adjustment_sets({ arrows: ['A -> B -> C -> A'], exposure: 'A', outcome: 'B' }).cycle.length, 4);
  R({ arrows: ['A -> A'], exposure: 'A', outcome: 'B' }, 'self_arrow');
  R({ arrows: ['A => B'], exposure: 'A', outcome: 'B' }, 'bad_arrow');
  R({ arrows: ['__proto__ -> B'], exposure: 'B', outcome: '__proto__' }, 'bad_name');
  R({ arrows: ['constructor -> B'], exposure: 'B', outcome: 'constructor' }, 'bad_name');
  R({ arrows: ['A -> B'], exposure: 'A', outcome: 'Z' }, 'unknown_name');
  R({ arrows: ['A -> B'], exposure: 'A', outcome: 'A' }, 'exposure_is_outcome');
  R({ arrows: ['A -> B', 'U -> A', 'U -> B'], exposure: 'A', outcome: 'B', latent: ['U'], adjust: ['U'] }, 'adjust_latent');
  R({ arrows: Array.from({ length: 401 }, (_, i) => 'a' + (i % 30) + ' -> b' + (i % 29)), exposure: 'a1', outcome: 'b1' }, 'too_large');
  R({ arrows: Array.from({ length: 61 }, (_, i) => 'n' + i + ' -> n' + (i + 1)), exposure: 'n0', outcome: 'n1' }, 'too_large');
  // the names are compared after NFC normalisation: a composed and a decomposed e-acute are one name
  assert.deepEqual(A.adjustment_sets({ arrows: ['café -> X', 'café -> Y', 'X -> Y'], exposure: 'X', outcome: 'Y' }).sets, [['café']]);
});
test('9.17 adjustment sets: work caps refuse or stop; the slowest allowed cases are timed', () => {
  const chains = L => { const a = []; for (let i = 0; i < L; i++) a.push(['a' + i, 'X'], ['a' + i, 'b' + i], ['b' + i, 'Y']); return a; };
  let [r, ms] = timed(() => A.adjustment_sets({ arrows: chains(8), exposure: 'X', outcome: 'Y' }));
  assert.equal(r.sets.length, 256); assert.ok(ms < 3000, ms); console.log(`# 9.17 256 sets: ${ms} ms`);
  [r, ms] = timed(() => A.adjustment_sets({ arrows: chains(29), exposure: 'X', outcome: 'Y' }));
  assert.equal(r.reason, 'too_much_work'); assert.ok(ms < 3000, ms); console.log(`# 9.17 work cap refusal: ${ms} ms`);
  const arrows = []; for (let i = 0; i < 60; i++) for (let j = i + 1; j < 60 && arrows.length < 400; j += 1 + (i + j) % 4) arrows.push(['n' + i, 'n' + j]);
  [r, ms] = timed(() => A.adjustment_sets({ arrows, exposure: 'n5', outcome: 'n55' }));
  assert.equal(r.ok, true); assert.ok(r.warnings.includes('too_many_paths_not_listed')); assert.equal(r.paths, null); assert.ok(ms < 3000, ms); console.log(`# 9.17 400 arrows: ${ms} ms`);
  console.log(`# 9.17 slowest allowed case: ${ms} ms`);
});

// ---------------------------------------------------------------- 10.9
test('10.9 user equations: estimates, SEs, intervals and RSS equal scipy curve_fit', () => {
  for (const k of ['ueA', 'ueB', 'ueC', 'ueD']) {
    const { starts, ...data } = D[k], r = A.user_equation_fit(data, { starts }), w = REF.ue[k];
    assert.equal(r.ok, true, `${k}: ${r.reason}`);
    assert.deepEqual(r.parameters, w.names);
    w.names.forEach((nm, j) => {
      near(r.estimates[nm], w.b[j], 1e-7, `${k} ${nm}`); rel(r.se[nm], w.se[j], 1e-6, `${k} se ${nm}`);
      near(r.intervals[nm][0], w.lo[j], 1e-6, `${k} lo ${nm}`); near(r.intervals[nm][1], w.hi[j], 1e-6, `${k} hi ${nm}`);
    });
    rel(r.rss, w.rss, 1e-9, k + ' rss'); assert.equal(r.df, w.df); near(r.rSquared, w.r2, 1e-10, k + ' R2');
  }
});
test('10.9 user equations: hostile and malformed text is refused with a code, never run', () => {
  const x = D.ueA.x, y = D.ueA.y, R = (equation, why, starts = { a: 1 }) => assert.equal(A.user_equation_fit({ equation, x, y }, { starts }).reason, why, JSON.stringify(equation).slice(0, 60));
  R('__proto__ * x', 'bad_name'); R('constructor * x', 'bad_name'); R('a * x + toString', 'bad_name'); R('_a * x', 'bad_name');
  R('a * х', 'bad_character');   // Cyrillic small ha, looks like x
  R('a * x１', 'bad_character'); R('a * x​', 'bad_character'); R('a * x', 'bad_character'); R('a.constructor', 'bad_character');
  R('a * x; process.exit()', 'bad_character'); R('a`x`', 'bad_character'); R('a["x"]', 'bad_character');
  R('eval(a)', 'unknown_function'); R('Function(a)', 'unknown_function'); R('require(a)', 'unknown_function'); R('x(a)', 'unknown_function');
  R('(' .repeat(45) + 'a * x' + ')'.repeat(45), 'too_deep'); R('-'.repeat(60) + 'a', 'too_deep');
  R('a * x + '.repeat(200) + 'a', 'too_long'); R('a*x+'.repeat(150) + 'a', 'too_many_tokens');
  R('a' + 'b'.repeat(45) + ' * x', 'name_too_long');
  R('1e999 * a', 'bad_number'); R('a ** x', 'unexpected_token'); R('a b', 'missing_operator'); R('2x * a', 'missing_operator');
  R('(a)(x)', 'missing_operator'); R('a * x)', 'unbalanced_brackets'); R('(a * x', 'unbalanced_brackets'); R('a *', 'unexpected_end');
  R('exp(a, x)', 'wrong_argument_count'); R('sqrt * a', 'function_needs_brackets'); R('y = a = x', 'bad_equals'); R('z = a * x', 'bad_equals');
  R('3 * x', 'no_parameters'); R('', 'equation_missing'); R(42, 'equation_missing');
  R('p0+p1+p2+p3+p4+p5+p6+p7+p8+p9+p10*x', 'too_many_parameters');
  R('a * x', 'start_missing', {}); R('a * x', 'start_not_used', { a: 1, b: 2 }); R('a * x', 'bad_start', { a: Infinity });
  assert.equal(A.user_equation_fit({ equation: 'a * x', x, y }, { starts: JSON.parse('{"a":1,"__proto__":2}') }).reason, 'start_not_used');
  R('a * log(x - 100)', 'not_defined_at_start');
  R('a + 0 * b * x', 'not_identifiable', { a: 1, b: 1 });
  assert.equal(A.user_equation_fit({ equation: 'a * x', x, y: y.map(() => 0.1).map((v, i) => (i % 2 ? v : 0.3 - 0.2)) }, { starts: { a: 1 } }).reason, 'y_constant');
  assert.equal(A.user_equation_fit({ equation: 'a + b * x', x, y: x.map(v => 2 + 3 * v) }, { starts: { a: 1, b: 1 } }).reason, 'exact_fit');
  // large mean, small spread is accepted (and fitted)
  const big = A.user_equation_fit({ equation: 'a + b * x', x, y: x.map((v, i) => 1e6 + 0.001 * v + 0.0001 * (i % 3)) }, { starts: { a: 1e6, b: 0 } });
  assert.equal(big.ok, true, big.reason); near(big.estimates.b, 0.001, 1e-3, 'large-mean slope');
  // parse depth: 40 brackets is allowed
  assert.equal(parseEquation('('.repeat(38) + 'a * x' + ')'.repeat(38)).ok, true);
});
test('10.9 user equations: the slowest allowed fit (5000 rows, the work cap, the full trial-point budget) stays under 3 s', () => {
  // noise fitted by a + b exp(c x) from c = 1: no optimum in reach, so the fit uses its whole budget of 400 trial points
  let s9 = 9; const r9 = () => { s9 = (s9 * 16807) % 2147483647; return s9 / 2147483647 - 0.5; };
  const n = 5000, x = Array.from({ length: n }, (_, i) => i / 500), y = x.map(() => r9());
  const [r, ms] = timed(() => A.user_equation_fit({ equation: 'y = a + b*exp(c*x) + 0*sin(x)*cos(x)*tan(x/9)*abs(x)*sqrt(x+1)*exp(x)*a', x, y }, { starts: { a: 0, b: 1, c: 1 } }));
  assert.equal(typeof r.ok, 'boolean'); assert.ok(ms < 3000, `${ms} ms`);
  assert.equal(A.user_equation_fit({ equation: 'a*x + 0*sin(x)*cos(x)*tan(x)*abs(x)*sqrt(x)*exp(x)*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a', x, y }, { starts: { a: 1 } }).reason, 'too_large');
  console.log(`# 10.9 slowest allowed case: ${ms} ms`);
});

// ---------------------------------------------------------------- 10.24
test('10.24 Poisson curves: estimates, SEs, quasi SEs, deviance, Pearson X2 and log-likelihood equal the reference', () => {
  for (const k of ['poA', 'poB', 'poC']) {
    const r = A.curve_poisson(D[k]), w = REF.po[k];
    assert.equal(r.ok, true, `${k}: ${r.reason}`);
    r.coefficients.forEach((c, j) => {
      near(c.estimate, w.b[j], 1e-6, `${k} b${j}`); rel(c.se, w.se[j], 1e-5, `${k} se${j}`); rel(c.quasi.se, w.seQuasi[j], 1e-5, `${k} quasi se${j}`);
    });
    near(r.deviance, w.deviance, 1e-7, k + ' deviance'); near(r.pearson, w.pearson, 1e-6, k + ' X2'); assert.equal(r.df, w.df);
    near(r.logLik, w.logLik, 1e-8, k + ' logLik'); near(r.devianceP, w.devianceP, 1e-6, k + ' P'); near(r.pearsonP, w.pearsonP, 1e-6, k + ' X2 P');
  }
  const e = A.curve_poisson(D.poB), g = REF.po.poB_glm;   // the exponential with exposure is a log-linear GLM
  near(e.estimates.a, g.a, 1e-8, 'GLM a'); near(e.estimates.k, g.k, 1e-8, 'GLM k');
  rel(e.coefficients[0].se, g.seA, 1e-6, 'GLM se a'); rel(e.coefficients[1].se, g.seK, 1e-6, 'GLM se k'); near(e.deviance, g.deviance, 1e-8, 'GLM deviance');
  const over = A.curve_poisson({ form: 'MM', x: [1, 2, 5, 10, 20, 50, 100, 200, 1, 2, 5, 10, 20, 50, 100, 200], y: [2, 9, 6, 30, 22, 61, 38, 70, 6, 3, 19, 14, 47, 31, 66, 41] });
  assert.equal(over.ok, true, over.reason); assert.ok(over.pearsonP < 0.05 && over.warnings.includes('overdispersion_use_quasi'));
});
test('10.24 Poisson curves: refusals, and the slowest allowed case is timed', () => {
  const R = (q, why) => assert.equal(A.curve_poisson(q).reason, why, why);
  R({ ...D.poA, y: D.poA.y.map((v, i) => (i ? v : 1.5)) }, 'counts_not_whole');
  R({ ...D.poA, y: D.poA.y.map((v, i) => (i ? v : -1)) }, 'counts_not_whole');
  R({ ...D.poA, y: D.poA.y.map(() => 0) }, 'all_zero');
  R({ ...D.poA, y: D.poA.y.map(() => 7) }, 'y_constant');
  R({ ...D.poB, exposure: D.poB.exposure.map((v, i) => (i ? v : 0)) }, 'bad_exposure');
  R({ ...D.poA, form: 'SINE' }, 'form_not_offered'); R({ ...D.poA, form: '__proto__' }, 'unknown_form'); R({ ...D.poA, form: 'constructor' }, 'unknown_form');
  R({ form: 'LINE', x: [0, 1, 2, 3, 4, 5], y: [9, 6, 4, 2, 1, 0] }, 'mean_not_positive');
  R({ ...D.poA, x: Array(2001).fill(1), y: Array(2001).fill(1) }, 'too_large');
  const n = 2000, x = Array.from({ length: n }, (_, i) => 0.01 * Math.pow(10, 5 * i / n));
  let s = 5; const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const pois = m => { let L = Math.exp(-m), k = 0, p = 1; do { k++; p *= u(); } while (p > L); return k - 1; };
  const y = x.map(v => pois(3 + 95 / (1 + Math.pow(v / 10, -1.1))));
  const [r, ms] = timed(() => A.curve_poisson({ form: 'LL5', x, y }));
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 3000, `${ms} ms`);
  console.log(`# 10.24 slowest allowed case: ${ms} ms`);
});

// ---------------------------------------------------------------- 10.11
test('10.11 robust fit: Lorentzian estimates, RSDR, ROUT flags and the refit without outliers equal the reference', () => {
  // Fix round 1 (9 Dec 2026): the engine now fits in centred and scaled units and stops at the rounding floor. roA and roC
  // estimates and RSDR are checked against the 40- and 50-digit mpmath optimum (make_refs_sb22fix.py) to 1e-9: scipy stops
  // short on both (roA c 1.3e-8 from the optimum, roC slope 8.5e-8 in round 0's notes); roB against scipy to 1e-8 as before.
  for (const k of ['roA', 'roB', 'roC']) {
    const r = A.curve_robust(D[k]), w = REF.ro[k], m = k === 'roB' ? w : { b: k === 'roC' ? [FIX.roC.a, FIX.roC.b] : FIX.roA.b, rsdr: FIX[k].rsdr };
    const tb = k === 'roB' ? 1e-8 : 1e-9;
    assert.equal(r.ok, true, `${k}: ${r.reason}`);
    r.parameters.forEach((nm, j) => { rel(r.robust.estimates[nm], m.b[j], tb, `${k} robust ${nm}`); });
    rel(r.robust.rsdr, m.rsdr, tb, k + ' RSDR');
    assert.deepEqual(r.outliers.flagged, w.flagged, k + ' flagged');
    r.outliers.p.forEach((p, i) => near(p, w.p[i], 1e-5, `${k} P${i}`));
    r.parameters.forEach((nm, j) => { near(r.fitWithoutOutliers.estimates[nm], w.clean[j], 1e-7, `${k} clean ${nm}`); rel(r.fitWithoutOutliers.se[nm], w.cleanSe[j], 1e-5, `${k} clean se ${nm}`); });
  }
});
test('10.11 robust fit: refusals, and the slowest allowed case is timed', () => {
  const R = (q, o, why) => assert.equal(A.curve_robust(q, o).reason, why, why);
  R({ ...D.roA, y: D.roA.y.map((_, i) => (i % 2 ? 0.1 : 0.3 - 0.2)) }, {}, 'y_constant');
  R(D.roA, { q: 0.6 }, 'bad_q'); R(D.roA, { level: 2 }, 'bad_level'); R({ ...D.roA, form: 'SEGLINE' }, {}, 'form_not_offered');
  const x = Array.from({ length: 20 }, (_, i) => i), y = x.map(v => 2 + 3 * v);
  y[3] += 5; y[11] -= 4;   // more than 68% of the residuals are exactly zero
  R({ form: 'LINE', x, y }, {}, 'robust_spread_zero');
  const n = 2000, xs = Array.from({ length: n }, (_, i) => 0.01 * Math.pow(10, 5 * i / n));
  let s = 5; const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const ys = xs.map(v => 3 + 95 / (1 + Math.pow(v / 10, -1.1)) + 3 * (u() - 0.5) + (u() < 0.05 ? 40 : 0));
  const [r, ms] = timed(() => A.curve_robust({ form: 'LL5', x: xs, y: ys }));
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 3000, `${ms} ms`);
  console.log(`# 10.11 slowest allowed case: ${ms} ms`);
});

// ---------------------------------------------------------------- fix round 1 (9 Dec 2026): science review findings
test('9.15 / 9.7 weak instruments with two endogenous columns: Cragg-Donald below Stock-Yogo warns although each partial F is large', () => {
  const W = FIX.weak, q = { y: W.y, endogenous: { e1: W.e1, e2: W.e2 }, instruments: { z1: W.z1, z2: W.z2 } };
  for (const f of ['iv_gmm', 'iv_2sls']) {
    for (const [qq, want] of [[q, W.cd], [{ ...q, exogenous: { w: W.w } }, W.cdW]]) {
      const r = A[f](qq);
      assert.equal(r.ok, true, `${f}: ${r.reason}`);
      assert.ok(r.firstStage.every(s => s.partialF > 100), f + ' partial F large');
      rel(r.craggDonald.statistic, want, 1e-8, f + ' Cragg-Donald');
      assert.equal(r.craggDonald.stockYogoSize10, 7.03);
      assert.ok(r.warnings.includes('weak_instruments'), f + ' warns');
    }
  }
  // strong instruments: no warning; three endogenous columns: no tabulated value, so no reassurance
  const e2s = W.z2.map((v, i) => v - W.z1[i] + 0.5 * W.e2[i]);
  const strong = A.iv_gmm({ y: W.y, endogenous: { e1: W.e1, e2: e2s }, instruments: { z1: W.z1, z2: W.z2 } });
  assert.ok(strong.craggDonald.statistic > 7.03 && !strong.warnings.some(c => c.startsWith('weak')), JSON.stringify(strong.craggDonald));
  const z3 = W.w.map((v, i) => v + W.e1[i] - W.z1[i] - W.z2[i]);
  const three = A.iv_2sls({ y: W.y, endogenous: { e1: W.e1, e2: e2s, e3: z3.map((v, i) => v + 0.3 * W.y[i]) }, instruments: { z1: W.z1, z2: W.z2, z3 } });
  assert.equal(three.ok, true, three.reason);
  assert.ok(three.craggDonald.stockYogoSize10 === null && three.warnings.includes('weak_instrument_test_not_tabulated'), three.warnings.join());
  assert.equal(A.iv_gmm({ y: W.y, endogenous: { e1: W.e1 }, instruments: { z1: W.z1 } }).craggDonald, null);
});
test('10.11 robust fit: a change of units in x or y gives the same fitted curve and flags (1e-7), and roC the mpmath slope (1e-9)', () => {
  // x shifts only where the form allows them: LL4 is on log x (x scaled instead); EXP3 at x + 1e3 or more carries a
  // = 40 exp(348) and its least-squares start (forms.fit) does not fit, so x + 100 there
  const cases = { roA: [['y', v => v + 1e6], ['y', v => v * 1e-6], ['x', v => v * 1e3]],
    roB: [['y', v => v + 1e6], ['y', v => v * 1e-6], ['x', v => v + 100], ['x', v => v * 1e3]],
    roC: [['y', v => v + 1e6], ['y', v => v * 1e-6], ['x', v => v + 1e6], ['x', v => v + 1e8], ['x', v => v * 1e3], ['x', v => v - 1991.5]] };
  for (const [k, list] of Object.entries(cases)) {
    const d = D[k], base = A.curve_robust(d), fit = base.robust.residuals.map((r, i) => d.y[i] - r);
    for (const [ax, t] of list) {
      const q = { ...d, [ax]: d[ax].map(t) }, r = A.curve_robust(q);
      assert.equal(r.ok, true, `${k} ${ax} ${t}: ${r.reason}`);
      // the curve at the data: y units carried back by the same change (the residuals scale with y, not shift)
      const s = ax === 'y' ? t(1) - t(0) : 1;
      r.robust.residuals.forEach((e, i) => { const want = ax === 'y' ? t(fit[i]) : fit[i]; rel(q.y[i] - e, want, 1e-7, `${k} ${ax} ${t} fit ${i}`); });
      rel(r.robust.rsdr, base.robust.rsdr * s, 1e-7, `${k} ${ax} ${t} RSDR`);
      assert.deepEqual(r.outliers.flagged, base.outliers.flagged, `${k} ${ax} ${t} flags`);
    }
  }
  rel(A.curve_robust(D.roC).robust.estimates.b, FIX.roC.b, 1e-9, 'roC slope against mpmath');
});
test('10.11 / 10.24 work caps: LL5 on 2000 rows of heavy-tailed values, noise or many outliers ends within 3 s (fix round 2)', () => {
  // before the caps: 14 to 27 s in the self-starts (noise, Cauchy errors) and 3.9 s in the robust rounds
  const n = 2000, xs = Array.from({ length: n }, (_, i) => 0.01 * Math.pow(10, 5 * i / n));
  let s = 5; const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const curve = v => 3 + 95 / (1 + Math.pow(v / 10, -1.1));
  const cases = { cauchy: xs.map(v => curve(v) + 3 * Math.tan(Math.PI * (u() - 0.5))), cauchy10: xs.map(v => curve(v) + 10 * Math.tan(Math.PI * (u() - 0.5))),
    noise: xs.map(() => u()), outliers40: xs.map(v => curve(v) + 3 * (u() - 0.5) + (u() < 0.4 ? 200 * u() : 0)) };
  for (const [k, ys] of Object.entries(cases)) for (const f of ['curve_robust', 'curve_poisson']) {
    const yy = f === 'curve_poisson' ? ys.map(v => Math.max(0, Math.round(Math.abs(v)))) : ys;
    const [r, ms] = timed(() => A[f]({ form: 'LL5', x: xs, y: yy }));
    assert.ok(r.ok || ['too_much_work', 'fit_failed', 'not_converged'].includes(r.reason), `${k} ${f}: ${r.reason}`);
    assert.ok(ms < 3000, `${k} ${f}: ${ms} ms`);
    console.log(`# ${k} ${f}: ${r.ok ? 'ok' : r.reason} ${ms} ms`);
  }
});
