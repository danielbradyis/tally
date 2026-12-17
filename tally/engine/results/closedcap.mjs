// Tally engine, results: closed-population capture models M0, Mt and Mb, and phenotypic selection gradients (catalogue row 18.24).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Otis, Burnham, White and Anderson (1978) Wildlife Monographs 62
// (the likelihoods), Chao (1987) Biometrics 43:783-791 (the log-normal interval), Lande and Arnold (1983) Evolution
// 37:1210-1226 and Stinchcombe, Agrawal, Hohenlohe, Arnold and Blows (2008) Evolution 62:2435-2440 (quadratic gradients
// doubled); formulas only.
//
// Closed capture. t occasions, M distinct animals caught, n_j caught at occasion j, n. = sum n_j, M_j animals caught before
//   occasion j, M. = sum M_j, m. = n. - M recaptures. With N treated as continuous (log-gamma), the log-likelihood without
//   the constant for the counts of each history (the same in all three models) is
//     M0: log N!/(N - M)! + n. log p + (t N - n.) log(1 - p)
//     Mt: log N!/(N - M)! + sum_j [ n_j log p_j + (N - n_j) log(1 - p_j) ]
//     Mb: log N!/(N - M)! + M log p + (t N - M. - M) log(1 - p) + m. log c + (M. - m.) log(1 - c)   (p first capture, c recapture)
//   For fixed N the probabilities have closed forms (p = n./(tN), p_j = n_j/N, p = M/(tN - M.), c = m./M.), so N is found by
//   bisection (to 1e-12 relative) on the profile score psi(N + 1) - psi(N - M + 1) + t log(1 - p) (M0, Mb) or
//   + sum_j log(1 - p_j) (Mt), which is the exact derivative of the profile log-likelihood. When the score is not positive
//   at N = M the estimate is M (at the boundary; no standard error). When it is still positive at N = 1e6 M (Mb with
//   few recaptures, or no recaptures at all) the estimate is not bounded: that model is returned as { N: null, reason:
//   'estimate_not_bounded' }, and when every model asked for is so, the call is refused (estimate_not_bounded).
//   Standard errors: the inverse of the analytic observed information in (N, p ...) at the estimate. Interval for N:
//   Chao (1987), f0 = N - M, C = exp(z sqrt(log(1 + Var(N) / f0^2))), (M + f0 / C, M + f0 C).
//   createClosedCapture({ dist }).closedCapture({ histories, frequencies }, { models, level })
//   models: a list from 'M0', 'Mt', 'Mb' (default all three).
// Selection gradients. Relative fitness w = W / mean(W); traits standardised to mean 0 and standard deviation 1 (n - 1);
//   beta: coefficients of w on the traits (ordinary least squares); gamma: from w on the traits, their squares and their
//   products, gamma_ii = 2 x the coefficient of z_i^2 (Stinchcombe et al. 2008) and gamma_ij the coefficient of z_i z_j.
//   Standard errors are the least-squares ones (doubled for gamma_ii); fitness is seldom normal, so they are approximate.
//   createClosedCapture().selectionGradients({ fitness, traits, names }, { quadratic, standardise })
//   traits: one row per individual, one column per trait.
// Refusals { ok: false, analysis, reason }: as markrecap.mjs readHistories, and history_never_caught, too_few_occasions (2),
// bad_models, bad_level, estimate_not_bounded; gradients: fitness_missing, traits_missing, lengths_differ, missing_values,
// values_not_numbers, values_too_large, negative_fitness, no_fitness, too_few_individuals, no_spread, too_large
// (more than 10 traits, or n x columns over 1e6), bad_name, collinear, bad_quadratic, bad_standardise.
import { refuse, isList, fin, plain, lgamma, leastSquares } from './sbkit.mjs';
import { readNames } from './ecokit.mjs';
import { invertSpd } from './mlkit.mjs';
import { readHistories } from './markrecap.mjs';
import { digamma, trigamma } from '../glm/glm.mjs';

const CC = 'closed_capture', SG = 'selection_gradients', MODELS = ['M0', 'Mt', 'Mb'];
const xlogy = (x, y) => (x === 0 ? 0 : x * Math.log(y));
// psi(N + 1) - psi(N - M + 1) and trigamma(N + 1) - trigamma(N - M + 1): by sums when M is small (no cancellation)
const dpsi = (N, M) => { if (M <= 2000) { let s = 0; for (let j = 0; j < M; j++) s += 1 / (N - j); return s; } return digamma(N + 1) - digamma(N - M + 1); };
const dtri = (N, M) => { if (M <= 2000) { let s = 0; for (let j = 0; j < M; j++) s -= 1 / ((N - j) * (N - j)); return s; } return trigamma(N + 1) - trigamma(N - M + 1); };

export function createClosedCapture({ dist } = {}) {
  function closedCapture(input, options = {}) {
    const q = plain(input) ? input : isList(input) ? { histories: input } : {}, o = plain(options) ? options : {};
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || level <= 0 || level >= 1) return refuse(CC, 'bad_level');
    const want = o.models === undefined || o.models === null ? MODELS : o.models;
    if (!isList(want) || !want.length || !Array.from(want).every(m => MODELS.includes(m)) || new Set(want).size !== want.length) return refuse(CC, 'bad_models');
    const D = readHistories(CC, q); if (D.ok === false) return D;
    const t = D.k;
    if (t < 2) return refuse(CC, 'too_few_occasions', { min: 2 });
    let M = 0, Mdot = 0;
    const first = new Array(t).fill(0);
    for (const [caps, f] of D.rows) {
      if (!f) continue;
      const j0 = caps.indexOf(1);
      if (j0 < 0) return refuse(CC, 'history_never_caught');
      M += f; first[j0] += f;
    }
    if (!M) return refuse(CC, 'no_animals');
    for (let j = 0, before = 0; j < t; j++) { Mdot += before; before += first[j]; }
    const n = D.n, ndot = n.reduce((s, x) => s + x, 0), mdot = ndot - M, z = -dist.normInv((1 - level) / 2);
    const lfact = N => lgamma(N + 1) - lgamma(N - M + 1);
    const spec = {
      M0: { probs: N => [ndot / (t * N)], ll: (N, [p]) => lfact(N) + xlogy(ndot, p) + xlogy(t * N - ndot, 1 - p), slope: (N, [p]) => t * Math.log1p(-p),
        info: (N, [p]) => [[-dtri(N, M), t / (1 - p)], [t / (1 - p), ndot / (p * p) + (t * N - ndot) / ((1 - p) ** 2)]], names: ['p'] },
      Mt: { probs: N => n.map(x => x / N), ll: (N, P) => lfact(N) + P.reduce((s, p, j) => s + xlogy(n[j], p) + xlogy(N - n[j], 1 - p), 0),
        slope: (N, P) => P.reduce((s, p) => s + Math.log1p(-p), 0),
        info: (N, P) => { const I = Array.from({ length: t + 1 }, () => new Array(t + 1).fill(0)); I[0][0] = -dtri(N, M);
          P.forEach((p, j) => { I[0][j + 1] = I[j + 1][0] = 1 / (1 - p); I[j + 1][j + 1] = n[j] / (p * p) + (N - n[j]) / ((1 - p) ** 2); }); return I; },
        names: Array.from({ length: t }, (_, j) => 'p' + (j + 1)) },
      Mb: { probs: N => [M / (t * N - Mdot)], ll: (N, [p]) => lfact(N) + xlogy(M, p) + xlogy(t * N - Mdot - M, 1 - p) + (Mdot ? xlogy(mdot, mdot / Mdot) + xlogy(Mdot - mdot, 1 - mdot / Mdot) : 0),
        slope: (N, [p]) => t * Math.log1p(-p),
        info: (N, [p]) => [[-dtri(N, M), t / (1 - p)], [t / (1 - p), M / (p * p) + (t * N - Mdot - M) / ((1 - p) ** 2)]], names: ['p'] },
    };
    const fits = [];
    for (const name of want) {
      const S = spec[name], score = N => dpsi(N, M) + S.slope(N, S.probs(N));
      const hiN = M * 1e6;
      let N, boundary = false;
      if (!(score(M) > 0)) { N = M; boundary = true; }
      else if (score(hiN) > 0) { fits.push({ model: name, N: null, reason: 'estimate_not_bounded' }); continue; }
      else {
        // bisection on log(N - M)
        let lo = Math.log(1e-12 * M), hi = Math.log(hiN - M);
        for (let it = 0; it < 200 && hi - lo > 1e-13; it++) { const mid = (lo + hi) / 2; if (score(M + Math.exp(mid)) > 0) lo = mid; else hi = mid; }
        N = M + Math.exp((lo + hi) / 2);
      }
      const P = S.probs(N), ll = S.ll(N, P);
      let se = null, interval = null, pse = P.map(() => null);
      if (!boundary) {
        const V = invertSpd(S.info(N, P));
        if (V && V[0][0] > 0) {
          se = Math.sqrt(V[0][0]); pse = P.map((_, j) => (V[j + 1][j + 1] > 0 ? Math.sqrt(V[j + 1][j + 1]) : null));
          const f0 = N - M, C = Math.exp(z * Math.sqrt(Math.log(1 + V[0][0] / (f0 * f0))));
          interval = [M + f0 / C, M + f0 * C];
        }
      }
      const K = name === 'Mt' ? t + 1 : name === 'Mb' ? 3 : 2;
      const probabilities = S.names.map((nm, j) => ({ name: nm, estimate: P[j], se: pse[j] }));
      if (name === 'Mb') probabilities.push({ name: 'c', estimate: Mdot ? mdot / Mdot : null, se: Mdot && mdot > 0 && mdot < Mdot ? Math.sqrt((mdot / Mdot) * (1 - mdot / Mdot) / Mdot) : null });
      fits.push({ model: name, N, se, interval, intervalMethod: 'log-normal (Chao 1987)', probabilities, logLik: ll, parametersCount: K, aic: -2 * ll + 2 * K,
        ...(boundary ? { warnings: ['estimate_at_boundary'] } : {}) });
    }
    if (fits.every(f => f.N === null)) return refuse(CC, 'estimate_not_bounded');
    return { ok: true, occasions: t, animals: M, caught: n, recaptures: mdot, level, models: fits,
      method: 'maximum likelihood with N continuous; the score in N solved by bisection (1e-12 relative)',
      logLikNote: 'log-likelihoods leave out the term for the counts of each history, the same for every model' };
  }

  function selectionGradients(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const quad = o.quadratic === undefined || o.quadratic === null ? true : o.quadratic, stdz = o.standardise === undefined || o.standardise === null ? true : o.standardise;
    if (typeof quad !== 'boolean') return refuse(SG, 'bad_quadratic');
    if (typeof stdz !== 'boolean') return refuse(SG, 'bad_standardise');
    const W = q.fitness, T = q.traits;
    if (!isList(W) || !W.length) return refuse(SG, 'fitness_missing');
    if (!isList(T) || !T.length) return refuse(SG, 'traits_missing');
    if (W.length !== T.length) return refuse(SG, 'lengths_differ');
    const n = W.length;
    if (!isList(T[0])) return refuse(SG, 'row_not_a_list');
    const k = T[0].length;
    if (!k) return refuse(SG, 'traits_missing');
    if (k > 10) return refuse(SG, 'too_large', { traits: k, max: 10 });
    const cols = 1 + k + (quad ? k * (k + 1) / 2 : 0);
    if (n * cols > 1e6) return refuse(SG, 'too_large', { cells: n * cols, max: 1e6 });
    if (n < cols + 2) return refuse(SG, 'too_few_individuals', { min: cols + 2 });
    const nm = readNames(SG, q.names, k, 'trait', 'names'); if (nm.ok === false) return nm;
    const Z = Array.from({ length: k }, () => new Float64Array(n)), w = new Float64Array(n);
    let sw = 0;
    for (let i = 0; i < n; i++) {
      const r = T[i], v = W[i];
      if (!isList(r) || r.length !== k) return refuse(SG, 'rows_differ_in_length', { row: i + 1 });
      for (const x of [v, ...r]) {
        if (x === null || x === undefined || Number.isNaN(x)) return refuse(SG, 'missing_values', { row: i + 1 });
        if (!fin(x)) return refuse(SG, 'values_not_numbers', { row: i + 1 });
        if (Math.abs(x) > 1e12) return refuse(SG, 'values_too_large', { row: i + 1 });
      }
      if (v < 0) return refuse(SG, 'negative_fitness', { row: i + 1 });
      w[i] = v; sw += v; for (let j = 0; j < k; j++) Z[j][i] = r[j];
    }
    if (!(sw > 0)) return refuse(SG, 'no_fitness');
    const mw = sw / n; for (let i = 0; i < n; i++) w[i] /= mw;
    const means = [], sds = [];
    for (let j = 0; j < k; j++) {
      let m = 0; for (const x of Z[j]) m += x; m /= n;
      let s = 0; for (const x of Z[j]) s += (x - m) ** 2; s = Math.sqrt(s / (n - 1));
      if (!(s > 0)) return refuse(SG, 'no_spread', { trait: nm.names[j] });
      means.push(m); sds.push(s);
      if (stdz) for (let i = 0; i < n; i++) Z[j][i] = (Z[j][i] - m) / s;
    }
    const ols = withQuad => {
      const pairs = []; if (withQuad) for (let a = 0; a < k; a++) for (let b = a; b < k; b++) pairs.push([a, b]);
      const X = new Array(n), y = Array.from(w);
      for (let i = 0; i < n; i++) { const r = [1]; for (let j = 0; j < k; j++) r.push(Z[j][i]); for (const [a, b] of pairs) r.push(Z[a][i] * Z[b][i]); X[i] = r; }
      const L = leastSquares(X, y);
      if (L.rank < X[0].length) return null;
      const p = X[0].length, XtX = Array.from({ length: p }, () => new Array(p).fill(0));
      for (const r of X) for (let a = 0; a < p; a++) { const ra = r[a]; for (let b = 0; b <= a; b++) XtX[a][b] += ra * r[b]; }
      for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) XtX[b][a] = XtX[a][b];
      const V = invertSpd(XtX); if (!V) return null;
      const s2 = L.rss / (n - p);
      return { coef: L.coef, se: V.map((r, i) => Math.sqrt(s2 * r[i])), pairs, df: n - p };
    };
    const lin = ols(false); if (!lin) return refuse(SG, 'collinear');
    const beta = nm.names.map((name, j) => ({ trait: name, estimate: lin.coef[j + 1], se: lin.se[j + 1] }));
    let gamma = null, betaFromQuadratic = null;
    if (quad) {
      const Q = ols(true); if (!Q) return refuse(SG, 'collinear');
      gamma = Q.pairs.map(([a, b], i) => { const f = a === b ? 2 : 1; return { traits: [nm.names[a], nm.names[b]], estimate: f * Q.coef[1 + k + i], se: f * Q.se[1 + k + i] }; });
      betaFromQuadratic = nm.names.map((name, j) => ({ trait: name, estimate: Q.coef[j + 1], se: Q.se[j + 1] }));
    }
    return { ok: true, n, traits: nm.names, standardised: stdz, traitMeans: means, traitSds: sds, meanFitness: mw, beta, gamma, linearInQuadraticModel: betaFromQuadratic,
      method: 'Lande and Arnold (1983): least squares of relative fitness on standardised traits; gamma_ii doubled (Stinchcombe et al. 2008)',
      warnings: ['standard_errors_assume_normal_residuals'] };
  }
  return { closedCapture, selectionGradients };
}
