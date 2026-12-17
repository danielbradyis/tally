// Statistics batch 9 (8 Dec 2026, population ecology). References: refs-sb9.json, made by make_refs_sb9.py (NumPy, SciPy,
// statsmodels; each likelihood written there from the paper, never from Tally's code).
// 18.11: lambda, stable stage distribution, reproductive values, sensitivities and elasticities equal numpy.linalg.eig
//   (1e-10); sensitivities equal finite differences of numpy's eigenvalue (1e-6); a Leslie lambda equals the Euler-Lotka root
//   (1e-12); the teasel matrix (Caswell 2001) lambda 2.3219; the bootstrap interval of individuals equals a NumPy bootstrap
//   of the same design to Monte Carlo error (0.01 absolute, 20000 resamples each).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb9.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`));
const nearMat = (got, want, tol, what) => want.forEach((r, i) => nearAll(got[i], r, tol, `${what} row ${i}`));
const A = await load();

test('18.11 matrix population models equal numpy.linalg.eig, finite differences and the Euler-Lotka equation', () => {
  for (const k of ['teasel', 'random', 'leslie']) {
    const R = REF.matrix[k], g = A.matrix_population({ matrix: R.A });
    assert.equal(g.ok, true, JSON.stringify(g));
    near(g.lambda, R.lambda, 1e-10, k + ' lambda');
    nearAll(g.stableStageDistribution, R.w, 1e-10, k + ' w'); nearAll(g.reproductiveValue, R.v, 1e-9, k + ' v');
    nearMat(g.sensitivity, R.S, 1e-9, k + ' S'); nearMat(g.elasticity, R.E, 1e-9, k + ' E'); nearMat(g.sensitivity, R.Sfd, 1e-6, k + ' S fd');
    near(g.elasticitySum, 1, 1e-12, k + ' sum E');
    g.structuralZeros.forEach(([i, j]) => assert.equal(R.A[i - 1][j - 1], 0));
  }
  near(A.matrix_population(REF.matrix.leslie.A).lambda, REF.matrix.leslie.eulerLotka, 1e-12, 'Euler-Lotka');
  assert.equal(A.matrix_population(REF.matrix.leslie.A).form, 'leslie');
  assert.equal(Math.round(A.matrix_population(REF.matrix.teasel.A).lambda * 1e4) / 1e4, 2.3219);
  // an imprimitive Leslie matrix (only the last age breeds): lambda = (5 * 0.5 * 0.4)^(1/3) = 1
  near(A.matrix_population([[0, 0, 5], [0.5, 0, 0], [0, 0.4, 0]]).lambda, 1, 1e-12, 'imprimitive');
  const I = REF.matrix.individuals, q = { individuals: I.rows, stages: I.stages };
  const g = A.matrix_population(q, { seed: 7, B: 20000 });
  assert.equal(g.ok, true, JSON.stringify(g));
  nearMat(g.matrix, I.A, 1e-12, 'individual matrix'); near(g.lambda, I.lambda, 1e-10, 'individual lambda');
  nearAll(g.interval.lambda, I.ci95, 0.01, 'bootstrap interval');
  assert.deepEqual(A.matrix_population(q, { seed: 7, B: 500 }).interval, A.matrix_population(q, { seed: 7, B: 500 }).interval);
  assert.equal(A.matrix_population([[1, 2]]).reason, 'not_square');
  assert.equal(A.matrix_population([[1, -2], [0, 1]]).reason, 'negative_value');
  assert.equal(A.matrix_population([[0, 0], [0, 0]]).reason, 'lambda_zero');
  assert.equal(A.matrix_population({ matrix: [[1]], stages: ['__proto__'] }).reason, 'bad_name');
  assert.equal(A.matrix_population({ matrix: [[1]] }, { seed: 1 }).reason, 'interval_needs_individuals');
  assert.equal(A.matrix_population(q, { seed: -1 }).reason, 'bad_seed');
  assert.equal(A.matrix_population(q, { seed: 1, B: 5 }).reason, 'bad_B');
  assert.equal(A.matrix_population(q, { level: 2 }).reason, 'bad_level');
  assert.equal(A.matrix_population(q, { bogus: 1 }).reason, 'option_not_taken');
  assert.equal(A.matrix_population({ individuals: [{ stage: 'x', fate: 'dead' }], stages: ['seedling'] }).reason, 'unknown_stage');
  assert.equal(A.matrix_population(Array.from({ length: 101 }, () => new Array(101).fill(0.01))).reason, 'too_large');
  // worst case at the caps: 100 stages; a bootstrap at its work cap
  let t0 = Date.now();
  assert.equal(A.matrix_population(Array.from({ length: 100 }, (_, i) => Array.from({ length: 100 }, (_, j) => (i + j) % 7 ? 0.01 : 0))).ok, true);
  assert.ok(Date.now() - t0 < 5000, 'time 100 stages');
  const many = Array.from({ length: 30000 }, (_, i) => ({ stage: I.stages[i % 3], fate: I.stages[(i * 7) % 3], offspring: i % 3 === 2 ? 2 : 0 }));
  t0 = Date.now();
  const big = A.matrix_population({ individuals: many, stages: I.stages }, { seed: 3, B: 3000 });
  assert.equal(big.ok, true, JSON.stringify(big).slice(0, 200)); assert.ok(Date.now() - t0 < 5000, 'time bootstrap ' + (Date.now() - t0));
});

// 18.8: phi(.) p(.) and phi(t) p(t) estimates equal a SciPy maximisation of the m-array likelihood written from Lebreton et al.
//   (1992) (1e-6) and, for phi(t) p(t), the Jolly-Seber closed forms (1e-6); standard errors equal a Richardson finite-difference
//   Hessian (1e-4 relative); log-likelihoods 1e-8. Lincoln-Petersen equals Chapman (1951) and Seber (1970) (1e-12).
test('18.8 Cormack-Jolly-Seber equals SciPy and the Jolly-Seber estimators; Lincoln-Petersen equals Chapman and Seber', () => {
  for (const key of ['cjs', 'cjs2']) {
    const R = REF[key], g = A.cormack_jolly_seber({ histories: R.histories, frequencies: R.frequencies });
    assert.equal(g.ok, true, JSON.stringify(g));
    assert.deepEqual(g.mArray, R.m);
    for (const [i, md] of [[0, 'constant'], [1, 'time']]) {
      const G = g.models[i], W = R[md];
      nearAll(G.parameters.map(p => p.estimate), W.est, 1e-6, key + ' ' + md + ' est');
      nearAll(G.parameters.map(p => p.se), W.se, 1e-4, key + ' ' + md + ' se');
      near(G.logLik, W.logLik, 1e-8, key + ' ' + md + ' logLik');
      assert.ok(G.convergence.agree >= 2);
    }
    const T = g.models[1].parameters, k = R.k;
    nearAll(T.slice(0, k - 2).map(p => p.estimate), R.jsPhi, 1e-6, key + ' JS phi');
    nearAll(T.slice(k - 1).map(p => p.estimate), R.jsP, 1e-6, key + ' JS p');
  }
  for (const L of REF.lp) {
    const g = A.lincoln_petersen({ n1: L.n1, n2: L.n2, m2: L.m2 });
    near(g.estimate, L.N, 1e-12, 'LP N'); near(g.variance, L.var, 1e-12, 'LP var'); nearAll(g.interval, L.ci, 1e-9, 'LP ci');
  }
  assert.equal(A.lincoln_petersen({ n1: 10, n2: 5, m2: 6 }).reason, 'bad_counts');
  assert.equal(A.lincoln_petersen({ n1: 10, n2: 5.5, m2: 1 }).reason, 'counts_not_whole_numbers');
  assert.equal(A.cormack_jolly_seber(['101', '10']).reason, 'histories_differ_in_length');
  assert.equal(A.cormack_jolly_seber(['1021']).reason, 'bad_history');
  assert.equal(A.cormack_jolly_seber(['11']).reason, 'too_few_occasions');
  assert.equal(A.cormack_jolly_seber(['100', '010']).reason, 'no_recaptures');
  assert.equal(A.cormack_jolly_seber(['110'], { model: 'x' }).reason, 'bad_model');
  assert.equal(A.cormack_jolly_seber({ histories: ['110'], frequencies: [-1] }).reason, 'bad_frequency');
  assert.equal(A.cormack_jolly_seber(['1'.repeat(41)]).reason, 'too_large');
  // worst case at the cap: 40 occasions, phi(t) p(t) with 77 parameters
  const H = [], F = [];
  for (let t = 0; t < 39; t++) for (let r = 0; r < 12; r++) { let h = '0'.repeat(t) + '1'; for (let j = t + 1; j < 40; j++) h += (r * 7 + j * 3 + t) % 5 < 2 && j - t < 6 ? '1' : '0'; H.push(h); F.push(1 + (r % 3)); }
  const t0 = Date.now(), big = A.cormack_jolly_seber({ histories: H, frequencies: F });
  assert.ok(big.ok === true || big.reason === 'not_converged', JSON.stringify(big).slice(0, 300)); assert.ok(Date.now() - t0 < 5000, 'time 40 occasions ' + (Date.now() - t0));
});

// 18.24: M0, Mt and Mb abundance, standard errors and Chao (1987) intervals equal a SciPy maximisation of the Otis et al. (1978)
//   likelihoods with a Richardson finite-difference Hessian (N 1e-7, SE 1e-4, interval 1e-4 relative); M0 and Mt N equal the
//   root of the digamma score by brentq (1e-9). Selection gradients equal statsmodels OLS (1e-10).
test('18.24 closed-population models equal SciPy and the score equation; selection gradients equal statsmodels', () => {
  for (const key of ['closed', 'closedB']) {
    const R = REF[key], g = A.closed_capture({ histories: R.histories, frequencies: R.frequencies });
    assert.equal(g.ok, true, JSON.stringify(g));
    for (const f of g.models) {
      const W = R[f.model];
      near(f.N, W.N, 1e-7, key + ' ' + f.model + ' N'); near(f.se, W.se, 1e-4, key + ' ' + f.model + ' se');
      nearAll(f.interval, W.ci, 1e-4, key + ' ' + f.model + ' ci'); near(f.logLik, W.logLik, 1e-9, key + ' ' + f.model + ' logLik');
      nearAll(f.probabilities.map(p => p.estimate), W.p, 1e-6, key + ' ' + f.model + ' p');
      if (W.Nscore) near(f.N, W.Nscore, 1e-9, key + ' ' + f.model + ' score root');
    }
  }
  assert.equal(A.closed_capture(['100', '010', '001'], { models: ['M0', 'Mt'] }).reason, 'estimate_not_bounded');
  assert.equal(A.closed_capture(['100', '010', '001']).models[0].reason, 'estimate_not_bounded');
  assert.equal(A.closed_capture(['110', '000']).reason, 'history_never_caught');
  assert.equal(A.closed_capture(['110'], { models: ['Mh'] }).reason, 'bad_models');
  assert.equal(A.closed_capture(['1', '1']).reason, 'too_few_occasions');
  const all = A.closed_capture(['11', '11', '11']);
  assert.equal(all.models[0].N, 3); assert.deepEqual(all.models[0].warnings, ['estimate_at_boundary']);
  const S = REF.selection, s = A.selection_gradients({ fitness: S.fitness, traits: S.traits });
  assert.equal(s.ok, true, JSON.stringify(s));
  nearAll(s.beta.map(b => b.estimate), S.beta, 1e-10, 'beta'); nearAll(s.beta.map(b => b.se), S.betaSe, 1e-10, 'beta se');
  nearAll(s.gamma.map(b => b.estimate), S.gamma, 1e-10, 'gamma'); nearAll(s.gamma.map(b => b.se), S.gammaSe, 1e-10, 'gamma se');
  assert.equal(A.selection_gradients({ fitness: [-1, ...S.fitness.slice(1)], traits: S.traits }).reason, 'negative_fitness');
  assert.equal(A.selection_gradients({ fitness: S.fitness, traits: S.traits, names: ['a', 'b', '__proto__'] }).reason, 'bad_name');
  assert.equal(A.selection_gradients({ fitness: S.fitness, traits: S.traits }, { quadratic: 'yes' }).reason, 'bad_quadratic');
  // worst cases at the caps
  const H = [], F = [];
  for (let i = 0; i < 200000; i++) { let h = ''; for (let j = 0; j < 40; j++) h += (i * 31 + j * 17) % 11 < 2 ? '1' : '0'; H.push(h.includes('1') ? h : '1' + h.slice(1)); F.push(1 + (i % 5)); }
  let t0 = Date.now(); const big = A.closed_capture({ histories: H, frequencies: F });
  assert.equal(big.ok, true, JSON.stringify(big).slice(0, 300)); assert.ok(Date.now() - t0 < 5000, 'time closed ' + (Date.now() - t0));
  let x = 7; const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const n = Math.floor(1e6 / 66), fit = Array.from({ length: n }, (_, i) => 1 + (i % 7)), tr = Array.from({ length: n }, (_, i) => Array.from({ length: 10 }, () => rnd()));
  t0 = Date.now(); const bg = A.selection_gradients({ fitness: fit, traits: tr });
  assert.equal(bg.ok, true, JSON.stringify(bg).slice(0, 300)); assert.ok(Date.now() - t0 < 5000, 'time gradients ' + (Date.now() - t0));
});

// 18.10: coefficients equal a SciPy maximisation of the MacKenzie et al. (2002) likelihood written in make_refs_sb9.py (on the
//   covariates as given; Tally centres and scales inside and maps back) (1e-5), standard errors a Richardson Hessian (1e-4
//   relative), log-likelihood 1e-8.
test('18.10 single-season occupancy equals SciPy, constant and with covariates', () => {
  const O = REF.occupancy, q = { detections: O.Y, siteCovariates: { elev: O.elev, forest: O.forest }, surveyCovariates: { date: O.date } };
  const c = A.occupancy(q);
  assert.equal(c.ok, true, JSON.stringify(c));
  nearAll([c.psi[0].estimate, c.p[0].estimate], O.constant.est, 1e-5, 'constant'); nearAll([c.psi[0].se, c.p[0].se], O.constant.se, 1e-4, 'constant se');
  near(c.logLik, O.constant.logLik, 1e-8, 'constant logLik'); nearAll([c.psiProbability.estimate, c.psiProbability.se], O.constant.psiReal, 1e-4, 'psi real');
  const g = A.occupancy(q, { psi: ['elev', 'forest'], p: ['date', 'forest'] });
  assert.equal(g.ok, true, JSON.stringify(g));
  const est = [...g.psi, ...g.p];
  nearAll(est.map(x => x.estimate), O.covariates.est, 1e-5, 'covariates'); nearAll(est.map(x => x.se), O.covariates.se, 1e-4, 'covariates se');
  near(g.logLik, O.covariates.logLik, 1e-8, 'covariates logLik');
  assert.equal(A.occupancy([[0, 0], [0, 0]]).reason, 'no_detections');
  assert.equal(A.occupancy([[0, 2]]).reason, 'bad_detection');
  assert.equal(A.occupancy(q, { psi: ['date'] }).reason, 'unknown_covariate');
  assert.equal(A.occupancy(q, { psi: ['__proto__'] }).reason, 'bad_name');
  assert.equal(A.occupancy({ ...q, siteCovariates: { elev: O.elev.slice(1) } }, { psi: ['elev'] }).reason, 'covariate_length_differs');
  assert.equal(A.occupancy(q, { level: 0 }).reason, 'bad_level');
  assert.equal(A.occupancy(Array.from({ length: 25001 }, () => [0, 1, 0, 0])).reason, 'too_large');
  // worst case at the cap: 1.8e4 cells with ten covariates on each part (work 3.96e5)
  let x = 11; const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const S = 4500, Y = Array.from({ length: S }, () => Array.from({ length: 4 }, () => (rnd() < 0.3 ? 1 : 0)));
  const sc = Object.fromEntries(Array.from({ length: 10 }, (_, k) => ['s' + k, Array.from({ length: S }, () => rnd())]));
  const t0 = Date.now(), big = A.occupancy({ detections: Y, siteCovariates: sc }, { psi: Object.keys(sc), p: Object.keys(sc) });
  assert.ok(big.ok === true || big.reason === 'not_converged', JSON.stringify(big).slice(0, 300)); assert.ok(Date.now() - t0 < 5000, 'time occupancy ' + (Date.now() - t0));
});

// 18.18: lambda, p, their standard errors and the log-likelihood equal a SciPy maximisation of the Royle (2004) likelihood
//   written with scipy.stats (1e-6; SEs 1e-4; log-likelihood 1e-8); raising K by 200 changes the log-likelihood by under 1e-10.
test('18.18 N-mixture equals SciPy', () => {
  const R = REF.nmix, g = A.n_mixture({ counts: R.counts });
  assert.equal(g.ok, true, JSON.stringify(g));
  assert.equal(g.K, R.K);
  near(g.lambda.estimate, R.lambda, 1e-6, 'lambda'); near(g.p.estimate, R.p, 1e-6, 'p');
  near(g.lambda.se, R.seLambda, 1e-4, 'se lambda'); near(g.p.se, R.seP, 1e-4, 'se p');
  near(g.logLik, R.logLik, 1e-8, 'logLik'); near(R.logLikK400, R.logLik, 1e-10, 'K sensitivity');
  near(A.n_mixture({ counts: R.counts }, { K: R.K + 200 }).logLik, R.logLikK400, 1e-8, 'K + 200');
  assert.equal(g.label, 'relative_abundance');
  assert.equal(A.n_mixture([[0, 0], [0, 0]]).reason, 'all_zero');
  assert.equal(A.n_mixture([[1, 2.5]]).reason, 'counts_not_whole_numbers');
  assert.equal(A.n_mixture([[5, 2]], { K: 3 }).reason, 'bad_K');
  assert.equal(A.n_mixture([[5, 2]], { K: 1.5 }).reason, 'bad_K');
  assert.equal(A.n_mixture(R.counts, { K: R.K - 195 }).reason, 'K_too_small');
  // near the work cap: 3000 sites, Poisson(30) animals, p 0.5, three visits (most sites distinct)
  let x = 5; const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pois = l => { let k = 0, p = Math.exp(-l), s = p; const u = rnd(); while (u > s) { k++; p *= l / k; s += p; } return k; };
  const bin = n => { let c = 0; for (let i = 0; i < n; i++) if (rnd() < 0.5) c++; return c; };
  const C = Array.from({ length: 3000 }, () => { const n = pois(30); return [bin(n), bin(n), bin(n)]; });
  const t0 = Date.now(), big = A.n_mixture(C);
  assert.equal(big.ok, true, JSON.stringify(big).slice(0, 300));
  assert.equal(A.n_mixture(C, { K: 1e5 }).reason, 'too_large');
  assert.ok(Date.now() - t0 < 5000, 'time n-mixture ' + (Date.now() - t0));
});

// 18.9: detection parameters, log-likelihood, effective strip width or radius, density, its standard error, Satterthwaite
//   degrees of freedom and log-normal interval equal a SciPy fit of the Buckland et al. (2001) likelihoods with
//   scipy.integrate.quad (parameters 1e-6, SEs and intervals 1e-4 relative); the untruncated half-normal sigma equals
//   sqrt(mean x^2) for lines and sqrt(mean r^2 / 2) for points (1e-8).
test('18.9 distance sampling equals SciPy and the closed half-normal estimates', () => {
  for (const [k, design] of [['dsLine', 'line'], ['dsPoint', 'point']]) {
    const R = REF[k], q = design === 'line' ? { distances: R.distances, transect: R.transect, transects: R.transects } : { distances: R.distances, effort: R.effort };
    const g = A.distance_sampling(q, { design, key: 'both', w: R.w });
    assert.equal(g.ok, true, JSON.stringify(g));
    for (const m of g.models) {
      const W = R[m.key], w = k + ' ' + m.key;
      nearAll(m.parameters.map(p => p.estimate), W.theta, 1e-6, w + ' theta'); nearAll(m.parameters.map(p => p.se), W.thetaSe, 1e-4, w + ' theta se');
      near(m.logLik, W.logLik, 1e-8, w + ' logLik');
      near(design === 'line' ? m.effectiveStripWidth : m.effectiveDetectionRadius ** 2 / 2, W.area, 1e-6, w + ' area');
      near(m.density.estimate, W.D, 1e-6, w + ' D'); near(m.density.se, W.se, 1e-4, w + ' se D');
      near(m.density.df, W.df, 1e-4, w + ' df'); nearAll(m.density.interval, W.ci, 1e-4, w + ' ci');
    }
  }
  const hl = A.distance_sampling({ distances: REF.dsLine.distances, effort: 1000 }, { w: 1e6 });
  near(hl.models[0].sigma, REF.dsHnClosed.line, 1e-8, 'closed line');
  const hp = A.distance_sampling({ distances: REF.dsPoint.distances, effort: 30 }, { design: 'point', w: 1e6 });
  near(hp.models[0].sigma, REF.dsHnClosed.point, 1e-8, 'closed point');
  assert.deepEqual(hl.warnings, ['encounter_rate_variance_assumed_poisson']);
  assert.equal(A.distance_sampling([1, 2, 3, 4, 5]).reason, 'effort_needed');
  assert.equal(A.distance_sampling({ distances: [1, -2, 3, 4, 5], effort: 1 }).reason, 'negative_distance');
  assert.equal(A.distance_sampling({ distances: [1, 2, 3, 4, 5], effort: 1 }, { key: 'uniform' }).reason, 'bad_key');
  assert.equal(A.distance_sampling({ distances: [1, 2, 3, 4, 5], effort: 1 }, { w: -1 }).reason, 'bad_w');
  assert.equal(A.distance_sampling({ distances: [1, 2, 3, 4, 5], effort: 1 }, { w: 2 }).reason, 'too_few_distances');
  assert.equal(A.distance_sampling({ distances: [1, 2, 3, 4, 5], transect: ['a', 'a', 'a', 'a', 'b'], transects: [{ name: 'a', effort: 1 }] }).reason, 'unknown_transect');
  assert.equal(A.distance_sampling({ distances: [1, 2, 3, 4, 5], transect: ['a', 'a', 'a', 'a', 'a'], transects: [{ name: '__proto__', effort: 1 }] }).reason, 'bad_name');
  assert.equal(A.distance_sampling({ distances: [0, 2, 3, 4, 5], effort: 1 }, { design: 'point' }).ok, true);   // a detection at the point is accepted since the science review
  // worst case at the cap: 5e4 distances, both keys
  let x = 3; const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const big = Array.from({ length: 5e4 }, () => 30 * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.abs(Math.cos(2 * Math.PI * rnd())));
  const t0 = Date.now(), r = A.distance_sampling({ distances: big, effort: 5e4 }, { key: 'both' });
  assert.ok(r.ok === true || r.reason === 'not_converged', JSON.stringify(r).slice(0, 300)); assert.ok(Date.now() - t0 < 5000, 'time distance ' + (Date.now() - t0));
});

test('batch 9 fix round (reviews): reducible matrices, a detection at the point, work counted with visits and power steps', () => {
  const r = A.matrix_population([[1.2, 0], [0, 1.2]]);
  assert.equal(r.ok, true); assert.equal(r.stableStageDistribution, null); assert.equal(r.reason, 'dominant_eigenvalue_repeated');
  const pr = A.matrix_population([[0, 1.5, 0], [0.5, 0, 0], [0, 0.8, 0.1]]);
  assert.equal(pr.ok, true); assert.ok(pr.stableStageDistribution); assert.deepEqual(pr.warnings, ['reducible_matrix']);
  const d = A.distance_sampling({ distances: [0, 1, 2, 3, 4, 5, 6, 2, 1], effort: 3 }, { design: 'point' });
  assert.equal(d.ok, true, d.reason);
  assert.equal(A.n_mixture({ counts: [Array.from({ length: 2000 }, (_, i) => i % 4)] }, { K: 1e5 }).reason, 'too_large');
});
