// Robust (sandwich) covariance for the linear-model core: heteroskedasticity-consistent
// HC0 to HC4 and cluster-robust CR0, CR1, CR2, with robust SEs, t, df, p and Wald tests.
// Clean-room, from the formulas of the cited papers; checked against R numbers only.
//
// With B = (X'X)^-1, residuals e, leverages h_i = x_i' B x_i, n rows and k = rank:
//   V = B M B,  M = sum_i w_i x_i x_i'
//   HC0  w = e^2                       White 1980
//   HC1  w = e^2 n / (n - k)           MacKinnon and White 1985
//   HC2  w = e^2 / (1 - h)             MacKinnon and White 1985
//   HC3  w = e^2 / (1 - h)^2           MacKinnon and White 1985 (jackknife form); Long and Ervin 2000
//   HC4  w = e^2 / (1 - h)^d, d = min(4, n h / k)          Cribari-Neto 2004
// Clusters g = 1..G with rows X_g, residuals e_g:
//   V = c B (sum_g X_g' A_g e_g e_g' A_g X_g) B
//   CR0  A = I, c = 1                                      Liang and Zeger 1986
//   CR1  A = I, c = G/(G - 1) x (N - 1)/(N - k)            TA-G9-1; Cameron and Miller 2015
//   CR2  A_g = (I - H_gg)^(-1/2), symmetric, generalised inverse where I - H_gg is singular;
//        c = 1                 Bell and McCaffrey 2002; Pustejovsky and Tipton 2018 (identity
//                              working covariance, which is what ordinary least squares assumes)
// Reference distribution:
//   HC:        t on n - k, F on (q, n - k).
//   CR0, CR1:  t on G - 1, F = W / q on (q, G - 1)         Cameron and Miller 2015
//   CR2:       t on the Satterthwaite df of Bell and McCaffrey 2002; for q > 1 the
//              Hotelling T-squared approximation of Pustejovsky and Tipton 2018 ("HTZ"):
//              F = (eta - q + 1) / (eta q) W on (q, eta - q + 1).
// Rules decided 18 November 2026 (pipeline/tally-v1/QUESTIONS.md, "few-cluster intervals"):
//   fewer than 5 clusters: no cluster-robust P (SEs are still given); a joint test of more
//   than G - 1 coefficients is refused; below 50 clusters the reported inference for a
//   linear model is the wild cluster bootstrap of TA-G9-10, which belongs to the resampling
//   engine (step 5) and is NOT built here: see `bootstrap` in the result (the hook).
// No visible words here: reasons are codes for the words file.
import { createAbsorb } from './absorb.mjs';
import { createLm, designMatrix, RANK_TOL } from './lm.mjs';

export const HC_TYPES = ['HC0', 'HC1', 'HC2', 'HC3', 'HC4'];
export const CR_TYPES = ['CR0', 'CR1', 'CR2'];
export const DEFAULT_HC = 'HC3';  // MASTER_SPEC names HC1 and HC3 and no default; Long and Ervin 2000 advise HC3
export const DEFAULT_CR = 'CR1';  // TA-G9-1 and the decision of 18 November ("CR1 on t(G-1) only")
export const MIN_CLUSTERS_FOR_P = 5;
export const BOOTSTRAP_BELOW = 50; // TA-G9-10
export const LEVERAGE_ONE_TOL = 1e-10; // 1 - h at or below this counts as leverage one
const EIGEN_TOL = 1e-10; // eigenvalues of I - H_gg (between 0 and 1) at or below this are taken as 0

const bad = message => { throw new TypeError('robust: ' + message); };
const zeros = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
const mul = (A, Bm) => A.map(row => Bm[0].map((_, j) => row.reduce((s, v, l) => s + v * Bm[l][j], 0)));
const tr = A => A[0].map((_, j) => A.map(row => row[j]));
const mv = (A, v) => A.map(row => row.reduce((s, a, j) => s + a * v[j], 0));
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const sym = A => A.map((row, i) => row.map((v, j) => (v + A[j][i]) / 2));

export function createRobust({ la, dist } = {}) {
  if (!la) bad('needs the linear algebra module (la)');
  const lm = createLm({ la, dist }), absorb = createAbsorb({ la, dist });
  const pT = (t, df) => (dist && Number.isFinite(t) && df > 0 ? dist.tTwoSided(t, df) : NaN);
  const pF = (f, d1, d2) => (dist && Number.isFinite(f) && d1 > 0 && d2 > 0 ? dist.fSf(f, d1, d2) : NaN);

  // Symmetric power of a symmetric positive semi-definite matrix; zero eigenvalues stay zero.
  // Eigenvalues at or below tol x scale count as zero (scale: 1, or the largest eigenvalue when omitted).
  function symPower(A, power, tol, scale) {
    const { values, vectors } = la.eigSym(sym(A)), m = A.length, out = zeros(m, m);
    const floor = tol * (scale ?? Math.max(...values.map(Math.abs)));
    for (let a = 0; a < m; a++) {
      if (!(values[a] > floor)) continue;
      const f = Math.pow(values[a], power);
      for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) out[i][j] += f * vectors[i][a] * vectors[j][a];
    }
    return out;
  }
  // Solves S x = b for symmetric positive definite S (Cholesky); null when S is not.
  function spdSolve(S, b) {
    const c = la.cholesky(sym(S));
    if (!c.ok) return null;
    const L = c.L, m = b.length, z = new Array(m), x = new Array(m);
    for (let i = 0; i < m; i++) if (!(L[i][i] * L[i][i] > 1e-12 * S[i][i])) return null; // singular to working accuracy
    for (let i = 0; i < m; i++) { let s = b[i]; for (let j = 0; j < i; j++) s -= L[i][j] * z[j]; z[i] = s / L[i][i]; }
    for (let i = m - 1; i >= 0; i--) { let s = z[i]; for (let j = i + 1; j < m; j++) s -= L[j][i] * x[j]; x[i] = s / L[i][i]; }
    return x;
  }

  // The parts every estimator needs, on the estimable (kept) columns only.
  function parts(fit) {
    if (!fit || !fit.model || !fit.unscaledCov) bad('expected a fit from lm.fit');
    const kept = fit.coefficients.map((b, j) => (Number.isFinite(b) ? j : -1)).filter(j => j >= 0);
    if (fit.within) {
      // Fixed effects absorbed (absorb.mjs): the weighted, demeaned columns on the used rows; by
      // Frisch-Waugh-Lovell B, the residuals and every cluster score are those of the dummy fit.
      const d = { terms: fit.terms, assign: fit.assign, intercept: false, factors: fit.factors, within: true };
      const X = fit.usedRows.map((_, i) => kept.map(j => fit.within.X[j][i]));
      const B = kept.map(j => kept.map(l => fit.unscaledCov[j][l]));
      const sw = i => (fit.weights ? Math.sqrt(fit.weights[i]) : 1);
      // Leverage of the dummy fit: that of the fixed-effect dummies plus that of the demeaned
      // columns (H = P_D + P_X~); NaN when the projector is not available (HC2 to HC4 refused then).
      const pr = fit.within.projector ? fit.within.projector() : { available: false, reason: 'leverage-too-large' };
      const h = X.map((x, i) => (pr.available ? pr.h[i] + dot(x, mv(B, x)) : NaN));
      // kFull: the rank of the dummy fit (the k of HC1, HC4 and the residual df).
      return { d, kept, X, B, T: X.map(x => mv(B, x)), h, pr, kFull: fit.rank, e: fit.usedRows.map(i => fit.residuals[i] * sw(i)), n: fit.nUsed, k: kept.length, beta: kept.map(j => fit.coefficients[j]) };
    }
    const d = designMatrix(fit.model, fit.data);
    // Weighted fits: work on the rows with weight above 0, each times the square root of its
    // weight (so the residual is sqrt(w) e and the leverage is w x'(X'WX)^-1 x, as in R).
    const sw = i => (fit.weights ? Math.sqrt(fit.weights[i]) : 1);
    const X = fit.usedRows.map(i => kept.map(j => d.X[i][j] * sw(i)));
    const B = kept.map(j => kept.map(l => fit.unscaledCov[j][l]));
    // T: row i is (X'X)^-1 x_i, the rows every sandwich is summed from (V = sum of weighted T_i T_i', or of cluster
    // sums of T_i e_i). With a column on a large offset lm.fit has refitted the kept columns centred (fit.centring):
    // the leverage x'(X'X)^-1 x and T are then formed there, where no digits are lost, and T moved back (A Bc xc).
    const cen = fit.centring && fit.centring.columns.length === kept.length && fit.centring.columns.every((j, a) => j === kept[a]) ? fit.centring : null;
    let h, T, centred = null;
    if (cen) {
      const k = kept.length, Tc = fit.usedRows.map(i => { const s = sw(i), xc = kept.map((j, a) => (a === 0 ? s : (d.X[i][j] - cen.means[a]) * s)); return { xc, t: mv(cen.unscaledCov, xc) }; });
      h = Tc.map(r => dot(r.xc, r.t));
      T = Tc.map(r => { let s = r.t[0]; for (let a = 1; a < k; a++) s -= cen.means[a] * r.t[a]; return [s, ...r.t.slice(1)]; });
      // CR2 forms its cluster blocks x_i'(X'X)^-1 x_j and its df moments on the centred columns too (Xc, Bc, tc = Bc xc).
      centred = { Xc: Tc.map(r => r.xc), tc: Tc.map(r => r.t), Bc: cen.unscaledCov, means: cen.means };
    } else { T = X.map(x => mv(B, x)); h = X.map((x, i) => dot(x, T[i])); }
    return { d, kept, X, B, T, h, centred, e: fit.usedRows.map(i => fit.residuals[i] * sw(i)), n: fit.nUsed, k: kept.length, beta: kept.map(j => fit.coefficients[j]) };
  }
  // Kept-column matrix back to all p columns, NaN where aliased.
  function widen(fit, kept, V) {
    const out = Array.from({ length: fit.p }, () => new Array(fit.p).fill(NaN));
    kept.forEach((j, a) => kept.forEach((l, b) => { out[j][l] = V ? V[a][b] : NaN; }));
    return out;
  }
  // One string key per used row (positions among the rows with weight above 0).
  function clusterKeys(fit, cluster) {
    let ids = typeof cluster === 'string' ? fit.data[cluster] : cluster;
    // After missing: 'drop', an array given for the original rows follows the kept rows.
    if (typeof cluster !== 'string' && fit.missing && ids && ids.length === fit.missing.nOriginal && ids.length !== fit.n) ids = fit.missing.rows.map(i => ids[i]);
    if (ids == null || ids.length !== fit.n) bad('cluster must name a data column or give one value per row');
    return fit.usedRows.map(row => {
      const v = ids[row];
      if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) bad('a cluster value is missing in row ' + (row + 1));
      return String(v); // 1 and "1" are one cluster (a file import can mix them)
    });
  }
  const groupsOf = keys => {
    const groups = new Map();
    keys.forEach((key, pos) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(pos); });
    return Array.from(groups.values());
  };
  const clusterGroups = (fit, cluster) => groupsOf(clusterKeys(fit, cluster));

  /**
   * Robust covariance of the coefficients.
   * options: { type: 'HC0'..'HC4' | 'CR0' | 'CR1' | 'CR2', cluster: column name | array }.
   * Default type: HC3 without clusters, CR1 with clusters.
   * Returns { type, kind: 'hc' | 'cluster', cov (p by p, NaN for aliased columns), defined,
   *   reason, leverage, leverageOne (row indices), nClusters, clusterSizes, dfDefault,
   *   bootstrap }. When `defined` is false every entry of cov is NaN and `reason` says why.
   */
  function vcov(fit, options = {}) {
    if (options.cluster != null && options.clusters != null) bad('give cluster (one-way) or clusters (multiway), not both');
    const clustered = options.cluster != null || options.clusters != null;
    const type = options.type ?? (clustered ? DEFAULT_CR : DEFAULT_HC);
    if (!HC_TYPES.includes(type) && !CR_TYPES.includes(type)) bad('unknown type "' + type + '"');
    if (CR_TYPES.includes(type) && !clustered) bad(type + ' needs a cluster');
    // CR2 with case weights: clubSandwich's default for a weighted lm (weights not taken as inverse
    // variances; working covariance the identity on the original scale), built below in `cr2Weighted`.
    if (HC_TYPES.includes(type) && clustered) bad(type + ' does not take a cluster; use CR0, CR1 or CR2');
    // A fit from absorb.mjs carries its fixed effects; naming others is an error.
    const carried = fit && fit.absorption ? fit.absorption.fixedEffects : null;
    if (carried) {
      if (options.fixedEffects != null && (options.fixedEffects.length !== carried.length || options.fixedEffects.some((l, i) => l !== carried[i]))) bad('fixedEffects differ from those the fit absorbed');
      options = { ...options, fixedEffects: carried };
    }
    // Absorbed fits take every type, as the dummy fit (lm-7); CR2 with case weights is refused there.
    if (fit && fit.within && type === 'CR2' && fit.weights) bad('CR2 with case weights is not offered with absorbed fixed effects (fit with method: \'dummies\')');
    if (!(fit && fit.within) && options.fixedEffects != null && options.fixedEffects.length > 0 && type !== 'CR0' && type !== 'CR1') bad('fixedEffects (TA-G9-2) is for CR0 and CR1');
    const P = parts(fit), { X, B, T, h, e, n, k, kept } = P;
    if (fit.within && !fit.absorption.converged) return { type, kind: clustered ? 'cluster' : 'hc', defined: false, reason: 'not-converged', P, leverage: null, leverageOne: [], nClusters: null, bootstrap: null, cov: widen(fit, kept, null) };
    const leverageOne = h.map((v, i) => (1 - v <= LEVERAGE_ONE_TOL ? i : -1)).filter(i => i >= 0);
    const base = { type, leverage: h, leverageOne, nClusters: null, clusterSizes: null, bootstrap: null, P };
    const undefinedResult = (reason, more) => ({ ...base, ...more, defined: false, reason, cov: widen(fit, kept, null) });

    if (!clustered) {
      // Absorbed fits: k is the rank of the dummy fit (fixed effects counted), as sandwich on it
      // and fixest 'hetero' (HC1 = n / (n - K), every absorbed mean in K).
      const kd = P.kFull ?? k;
      let out = { ...base, kind: 'hc', dfDefault: n - kd };
      if (fit.within) {
        const fe = feWithin(fit, P, [], 'full');
        out = { ...out, ...fe.report };
        if (fe.refuse) return undefinedResult('collinear-with-fixed-effects', out);
        if (P.pr && !P.pr.available && ['HC2', 'HC3', 'HC4'].includes(type)) return undefinedResult('leverage-not-available', out);
      }
      if (!(n - kd > 0)) return undefinedResult('no-residual-df', out);
      // 1 - h = 0 puts 0 / 0 in the weight (the residual there is 0 too): HC2, HC3, HC4 undefined.
      if (leverageOne.length > 0 && ['HC2', 'HC3', 'HC4'].includes(type)) return undefinedResult('leverage-one', out);
      const w = e.map((r, i) => {
        const r2 = r * r, g = 1 - h[i];
        if (type === 'HC0') return r2;
        if (type === 'HC1') return r2 * n / (n - kd);
        if (type === 'HC2') return r2 / g;
        if (type === 'HC3') return r2 / (g * g);
        return r2 / Math.pow(g, Math.min(4, n * h[i] / kd)); // HC4
      });
      const M = zeros(k, k);
      for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) M[a][b] += w[i] * T[i][a] * T[i][b];
      return { ...out, defined: true, reason: null, cov: widen(fit, kept, sym(M)) };
    }

    if (options.clusters != null) return multiway(fit, P, options, type, base, undefinedResult);
    const groups = clusterGroups(fit, options.cluster), G = groups.length;
    const out = {
      ...base, kind: 'cluster', nClusters: G, clusterSizes: groups.map(g => g.length), dfDefault: type === 'CR2' ? null : G - 1,
      // HOOK (TA-G9-10): below 50 clusters the P value and interval a linear model reports come
      // from the wild cluster restricted bootstrap. That is the resampling engine's job (step 5);
      // nothing here computes it. `due` tells the caller to ask that engine.
      bootstrap: { rule: 'TA-G9-10', due: G < BOOTSTRAP_BELOW, built: false },
    };
    if (G < 2) return undefinedResult('one-cluster', out);
    const M = zeros(k, k), cr2 = [];
    const cw = type === 'CR2' && fit.weights ? cr2Weighted(fit, P, groups) : null;
    if (cw && cw.bs) { // centred columns: each cluster term arrives already as (X'WX)^-1 s_g
      cw.bs.forEach(s => { for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) M[a][b] += s[a] * s[b]; });
      return { ...out, cr2: cw.cr2, cr2Weighted: true, cr2Omega: cw.omega, defined: true, reason: null, cov: widen(fit, kept, sym(M)) };
    }
    if (cw) {
      cw.s.forEach(s => { for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) M[a][b] += s[a] * s[b]; });
      return { ...out, cr2: cw.cr2, cr2Weighted: true, cr2Omega: cw.omega, defined: true, reason: null, cov: widen(fit, kept, sym(mul(mul(B, M), B))) };
    }
    if (type === 'CR2' && fit.within && !P.pr.available) return undefinedResult('leverage-not-available', out);
    const pr = type === 'CR2' && fit.within ? P.pr : null;
    const cc = P.centred; // a column on a large offset: X_g B X_h' and the df moments from the centred columns
    for (const rows of groups) {
      const Xg = rows.map(i => X[i]), eg = rows.map(i => e[i]);
      let adjusted = eg;
      if (type === 'CR2') {
        const XgB = cc ? rows.map(i => P.T[i]) : mul(Xg, B), Hgg = cc ? rows.map(i => rows.map(j => dot(cc.tc[i], cc.Xc[j]))) : mul(XgB, tr(Xg));
        // Absorbed: the dummy fit's H_gg adds the fixed-effect projection.
        if (pr) rows.forEach((i, x) => rows.forEach((j, y) => { Hgg[x][y] += pr.pair(i, j); }));
        const A = symPower(Hgg.map((row, i) => row.map((v, j) => (i === j ? 1 : 0) - v)), -0.5, EIGEN_TOL, 1);
        adjusted = mv(A, eg);
        // Kept for the Satterthwaite df: with T = A X_g B, S = T'T and R = X_g' T.
        const T = mul(A, XgB);
        // Centred: R = Xc_g' T goes with Bc in cr2Moments ((R_g C)' B (R_h C) is the same number in either form).
        const item = { S: mul(tr(T), T), R: mul(tr(cc ? rows.map(i => cc.Xc[i]) : Xg), T) };
        if (pr) {
          // u' P_D,gh u for u = T c, from P_D = U U': per level of F1 the sums of
          // sqrt(w_i / W1) T_i, and the dense part sum of U_dense,i T_i' (LR by k).
          const lev = new Map(), N = Array.from({ length: pr.LR }, () => new Array(k).fill(0));
          rows.forEach((i, x) => {
            const l = pr.level(i), f = pr.levelWeight(i);
            if (!lev.has(l)) lev.set(l, new Array(k).fill(0));
            const m = lev.get(l); for (let b = 0; b < k; b++) m[b] += f * T[x][b];
            const u = pr.dense(i); for (let c = 0; c < pr.LR; c++) if (u[c] !== 0) for (let b = 0; b < k; b++) N[c][b] += u[c] * T[x][b];
          });
          item.lev = lev; item.N = N;
        }
        cr2.push(item);
      }
      const s = mv(tr(rows.map(i => T[i])), adjusted);
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) M[a][b] += s[a] * s[b];
    }
    const fe = feInfo(fit, P, [clusterKeys(fit, options.cluster)], options), K = fe.K;
    if (fe.refuse) return undefinedResult('collinear-with-fixed-effects', { ...out, ...fe.report });
    const c = type === 'CR1' ? (G / (G - 1)) * ((n - 1) / (n - K)) : 1;
    if (type === 'CR1' && !(n - K > 0)) return undefinedResult('no-residual-df', out);
    return { ...out, ...fe.report, cr2, cr2Within: pr != null, defined: true, reason: null, cov: widen(fit, kept, fe.blank(sym(M).map(r => r.map(v => v * c)))) };
  }

  // TA-G9-2: fixed effects named in options.fixedEffects (factor main effects of the model) are
  // treated as absorbed means. Their columns and the intercept are not reported (cov NaN, as
  // fixest, where they are not coefficients). K for the CR1 factor (N - 1)/(N - K): kCount
  // 'nested' (default) leaves out the columns of a fixed effect whose every level lies inside one
  // cluster (of some dimension); 'full' counts every column (the LSDV count). Checked against
  // fixest fixef.K = "nested" and "full".
  function feInfo(fit, P, keysList, options) {
    const fe = options.fixedEffects ?? [], kCount = options.kCount ?? 'nested', { d, kept, k } = P;
    if (!Array.isArray(fe)) bad('fixedEffects must list term labels');
    if (kCount !== 'nested' && kCount !== 'full') bad("kCount must be 'nested' or 'full'");
    const nestedTerms = [], absorbed = [];
    let nestedDof = 0;
    if (fit.within) return feWithin(fit, P, keysList, kCount);
    if (fe.length > 0 && d.intercept && kept.includes(0)) absorbed.push(0);
    for (const label of fe) {
      const term = d.terms.find(t => t.label === label);
      if (!term) bad('fixedEffects names "' + label + '", which is not a term of the model');
      if (term.vars.length !== 1 || !d.factors || !d.factors[term.vars[0]]) bad('fixed effect "' + label + '" must be a factor main effect');
      absorbed.push(...term.columns.filter(j => kept.includes(j)));
      const col = fit.data[term.vars[0]], vals = fit.usedRows.map(r => String(col[r]));
      const nestedIn = keysList.findIndex(kk => {
        const seen = new Map();
        return vals.every((v, i) => (seen.has(v) ? seen.get(v) === kk[i] : (seen.set(v, kk[i]), true)));
      });
      if (nestedIn >= 0) { nestedTerms.push({ term: label, clusterDimension: nestedIn }); nestedDof += new Set(vals).size - 1; }
    }
    // A regressor in the span of the absorbed columns (constant within a fixed effect, say) is not
    // identified once the means are absorbed: it takes the place of an aliased dummy and its
    // estimate depends on term order. It is reported as absorbed too (fixest drops it).
    // Test: Gram-Schmidt residual of the column on all fixed-effect columns (twice, for
    // stability), relative to its length, at or below the lm rank tolerance.
    const collinear = [], jointly = [];
    let rank = 0;
    if (fe.length > 0) {
      // Basis of every fixed-effect column of the design (aliased ones too) and the intercept,
      // on the used rows times the square root of the weight.
      const sw = i => (fit.weights ? Math.sqrt(fit.weights[i]) : 1);
      const colOf = j => fit.usedRows.map(i => d.X[i][j] * sw(i));
      const feCols = [...(d.intercept ? [0] : []), ...fe.flatMap(label => d.terms.find(t => t.label === label).columns)];
      const basis = [];
      // Seeded with the (weighted) constant: the absorbed means always span it, with or without
      // an intercept column, so a non-fixed-effect factor that took the intercept's place is caught.
      if (!d.intercept) { const one = fit.usedRows.map(sw), len = Math.sqrt(dot(one, one)); basis.push(one.map(x => x / len)); }
      const reduce = v => { for (let pass = 0; pass < 2; pass++) for (const q of basis) { const c = dot(q, v); v = v.map((x, i) => x - c * q[i]); } return v; };
      for (const j of feCols) {
        const v0 = colOf(j), n0 = Math.sqrt(dot(v0, v0)), v = reduce(v0), len = Math.sqrt(dot(v, v));
        if (len > RANK_TOL * n0) basis.push(v.map(x => x / len));
      }
      rank = basis.length;
      // A column in the span of the means alone is absorbed (its place is an aliased dummy; the
      // other estimates are unchanged). Then the remaining columns in order: one in the span of
      // the means and the columns before it makes those estimates unidentified once the means are
      // absorbed (their LSDV values depend on which dummy lm dropped), so the fit is refused,
      // naming the columns (fixest drops one and refits; here the caller removes it).
      const others = kept.filter(j => !absorbed.includes(j));
      for (const j of others) {
        const v0 = colOf(j), n0 = Math.sqrt(dot(v0, v0)), v = reduce(v0);
        if (n0 > 0 && Math.sqrt(dot(v, v)) <= RANK_TOL * n0) collinear.push(j);
      }
      for (const j of others) {
        if (collinear.includes(j)) continue;
        const v0 = colOf(j), n0 = Math.sqrt(dot(v0, v0)), v = reduce(v0), len = Math.sqrt(dot(v, v));
        if (n0 > 0 && len <= RANK_TOL * n0) jointly.push(j);
        else if (len > 0) basis.push(v.map(x => x / len));
      }
    }
    // K as fixest's fixef.K = "nested": the reported coefficients plus the degrees of freedom of
    // the absorbed means (the rank of all their columns with the intercept), less L - 1 for each fixed effect with L
    // levels nested in a cluster, and never below the reported coefficients + 1. The rank counts
    // only estimable columns (a disconnected two-way design has fewer than fixest's sum of L - 1;
    // a deliberate departure, the count of means really absorbed). Without an intercept the
    // first factor has L columns, so the same rank results whatever the term order.
    const reported = k - absorbed.length - collinear.length, absorbedDof = rank;
    const K = kCount === 'nested' && fe.length > 0 ? Math.max(reported + absorbedDof - nestedDof, reported + 1) : k;
    const all = [...absorbed, ...collinear];
    const absorbedKept = all.map(j => kept.indexOf(j));
    const blank = V => (absorbedKept.length === 0 ? V : V.map((row, a) => row.map((v, b) => (absorbedKept.includes(a) || absorbedKept.includes(b) ? NaN : v))));
    const report = fe.length === 0 ? { K, kCount, absorbed: [], collinearWithFixedEffects: [], fixedEffectsNested: [], convention: null } : {
      K, kCount, absorbed: all, collinearWithFixedEffects: collinear.map(j => fit.names[j]), fixedEffectsNested: nestedTerms,
      convention: kCount === 'nested' ? 'fixed effects nested in a cluster are not counted in K (TA-G9-2)' : 'every absorbed mean counted in K (LSDV count)',
    };
    if (jointly.length > 0) {
      report.collinearJointly = jointly.map(j => fit.names[j]);
      const firstFe = Math.min(...fe.map(l => d.terms.findIndex(t => t.label === l)));
      if (factorFirst(d.intercept, jointly.map(j => d.terms[d.assign[j]]), d.factors, firstFe, t => d.terms.indexOf(t))) report.reasonDetail = 'enter-factor-after-fixed-effects';
    }
    return { K, absorbedKept, blank, report, refuse: jointly.length > 0 };
  }
  // Refusal hint: with no intercept, a factor main effect entered before the fixed effects takes
  // the constant's place (one indicator per level), which the fixed effects also span; entered
  // after them it is coded by contrasts and identified.
  function factorFirst(intercept, jointTerms, factors, firstFe, position) {
    return !intercept && jointTerms.some(t => t.vars ? t.vars.length === 1 && factors && factors[t.vars[0]] && position(t) < firstFe
      : !t.label.includes(':') && factors && factors[t.label] && position(t) < firstFe);
  }
  // feInfo for a fit whose fixed effects were absorbed (absorb.mjs): no fixed-effect columns;
  // the rank of the fixed-effect dummies and the collinear columns come with the fit.
  function feWithin(fit, P, keysList, kCount) {
    const a = fit.absorption, nestedTerms = [];
    let nestedDof = 0;
    a.fixedEffects.forEach((label, q) => {
      const col = fit.data[label], vals = fit.usedRows.map(r => String(col[r]));
      const nestedIn = keysList.findIndex(kk => {
        const seen = new Map();
        return vals.every((v, i) => (seen.has(v) ? seen.get(v) === kk[i] : (seen.set(v, kk[i]), true)));
      });
      if (nestedIn >= 0) { nestedTerms.push({ term: label, clusterDimension: nestedIn }); nestedDof += a.levels[q] - 1; }
    });
    const reported = P.k;
    const K = kCount === 'nested' ? Math.max(reported + a.rank - nestedDof, reported + 1) : reported + a.rank;
    const report = {
      K, kCount, absorbed: a.collinear.slice(), collinearWithFixedEffects: a.collinear.map(j => fit.names[j]), fixedEffectsNested: nestedTerms,
      convention: kCount === 'nested' ? 'fixed effects nested in a cluster are not counted in K (TA-G9-2)' : 'every absorbed mean counted in K (LSDV count)',
      absorption: { method: 'within', algorithm: a.algorithm, iterations: a.iterations, converged: a.converged, tol: a.tol, rank: a.rank, rankExact: a.rankExact },
    };
    if (a.jointly.length > 0) {
      report.collinearJointly = a.jointly.map(j => fit.names[j]);
      const firstFe = Math.min(...a.fixedEffects.map(l => fit.model.terms.indexOf(l)));
      if (factorFirst(fit.model.intercept !== false, a.jointly.map(j => fit.terms[fit.assign[j]]), fit.factors, firstFe, t => fit.model.terms.indexOf(t.label))) report.reasonDetail = 'enter-factor-after-fixed-effects';
    }
    return { K, absorbedKept: [], blank: V => V, report, refuse: a.jointly.length > 0 };
  }

  // Multiway clustering (Cameron, Gelbach and Miller 2011, eq. 2.13 and its d-way form):
  // V = sum over the non-empty subsets S of the cluster dimensions of (-1)^(|S| + 1) c_S B M_S B,
  // M_S the CR0 meat with clusters the intersections of the dimensions in S.
  //   CR0: c_S = 1.
  //   CR1: c_S = G_S/(G_S - 1) x (N - 1)/(N - K); with adjust 'min', G_min/(G_min - 1) for every S
  //        (G_min the fewest clusters of one dimension; fixest's cluster.df = "min").
  //   multi0: the last term (all dimensions) is the plain HC0 covariance, one row per cluster, with
  //        no small-sample factor (Ma 2014, for one observation per intersection; R sandwich multi0 = TRUE).
  //   K: every kept column, except (TA-G9-2, fixedEffects given) the columns of a fixed-effect
  //        factor whose levels each lie inside one cluster of some dimension; the intercept stays
  //        counted (one mean; K = 3 for x1 + x2 | unit + time as fixest fixef.K = "nested").
  //        kCount: 'full' counts every column (fixest fixef.K = "full"). See feInfo.
  //   V not positive semi-definite: with fix (default true) its negative eigenvalues are set to 0
  //        (Cameron, Gelbach and Miller 2011, section 2.3; R sandwich fix = TRUE), and flagged.
  //   Inference: t on G_min - 1, F(q, G_min - 1) (Cameron, Gelbach and Miller 2011; fixest t.df = "min").
  function multiway(fit, P, options, type, base, undefinedResult) {
    if (type !== 'CR0' && type !== 'CR1') bad('multiway clustering takes CR0 or CR1');
    const dims = options.clusters;
    if (!Array.isArray(dims) || dims.length < 2) bad('clusters must list at least two cluster columns or arrays');
    if (dims.length > 4) bad('at most four cluster dimensions');
    const adjust = options.adjust ?? 'each', fix = options.fix ?? true, multi0 = options.multi0 === true;
    if (adjust !== 'each' && adjust !== 'min') bad("adjust must be 'each' or 'min'");
    const { e, n, k, kept } = P, X = P.T; // the sandwich is summed from the rows (X'X)^-1 x_i (see parts)
    const keys = dims.map(c => clusterKeys(fit, c));
    const Gs = keys.map(kk => new Set(kk).size), Gmin = Math.min(...Gs);
    const fe = feInfo(fit, P, keys, options), K = fe.K;
    const out = {
      ...base, kind: 'cluster', multiway: true, nClusters: Gmin, clusterSizes: null, dfDefault: Gmin - 1,
      dimensions: keys.map((kk, i) => ({ nClusters: Gs[i], clusterSizes: groupsOf(kk).map(g => g.length) })),
      adjust, multi0, ...fe.report,
      // The wild cluster bootstrap (TA-G9-10) is one-way; nothing multiway is built.
      bootstrap: { rule: 'TA-G9-10', due: Gmin < BOOTSTRAP_BELOW, built: false, multiway: true },
    };
    if (Gmin < 2) return undefinedResult('one-cluster', out);
    if (fe.refuse) return undefinedResult('collinear-with-fixed-effects', out);
    if (type === 'CR1' && !(n - K > 0)) return undefinedResult('no-residual-df', out);
    const d0 = dims.length, total = zeros(k, k), terms = [];
    for (let mask = 1; mask < 1 << d0; mask++) {
      const members = [...Array(d0).keys()].filter(i => mask & (1 << i)), last = members.length === d0;
      const sign = members.length % 2 === 1 ? 1 : -1;
      const M = zeros(k, k);
      let G;
      if (last && multi0) {
        G = n;
        for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) M[a][b] += e[i] * e[i] * X[i][a] * X[i][b];
      } else {
        const groups = groupsOf(keys[0].map((_, i) => members.map(m => keys[m][i]).join('\u0001')));
        G = groups.length;
        for (const rows of groups) {
          const s = new Array(k).fill(0);
          for (const i of rows) for (let a = 0; a < k; a++) s[a] += X[i][a] * e[i];
          for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) M[a][b] += s[a] * s[b];
        }
      }
      let c = 1;
      if (type === 'CR1') {
        const g = adjust === 'min' ? Gmin : G;
        c = last && multi0 ? 1 : (g / (g - 1)) * (n - 1) / (n - K);
      }
      terms.push({ dimensions: members, nClusters: G, sign, factor: c });
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) total[a][b] += sign * c * M[a][b];
    }
    let V = sym(total);
    // The positive semi-definite check and fix act on the reported block: with fixedEffects, the
    // coefficients other than the absorbed means (as fixest, where those means are not coefficients).
    const keep = [...Array(k).keys()].filter(a => !fe.absorbedKept.includes(a)), m = keep.length;
    const Vb = keep.map(a => keep.map(b => V[a][b]));
    const { values, vectors } = m > 0 ? la.eigSym(Vb) : { values: [0], vectors: [] }, top = Math.max(...values.map(Math.abs));
    const minEigen = Math.min(...values), nonPsd = minEigen < -1e-12 * top;
    if (nonPsd && fix) {
      const F = zeros(m, m);
      values.forEach((lam, a) => { if (lam > 0) for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) F[i][j] += lam * vectors[i][a] * vectors[j][a]; });
      keep.forEach((a, i) => keep.forEach((b, j) => { V[a][b] = F[i][j]; }));
    }
    V = fe.blank(V);
    return { ...out, terms, nonPsd, minEigen, fixed: nonPsd && fix, defined: true, reason: null, cov: widen(fit, kept, V) };
  }

  // CR2 under case weights W, working covariance Phi = I on the original scale (clubSandwich's
  // default when weights are given; Pustejovsky and Tipton 2018, eq. 5 with Phi = I): with
  // M = (X'WX)^-1, Q = I - X M X' W and Q_g its rows of cluster g, A_g = (Q_g Q_g')^(-1/2) and the
  // cluster term is X_g' W_g A_g e_g (e on the original scale). Without weights this is the CR2 above.
  // For the df it keeps, per cluster, F_g = Q_g' A_g W_g X_g (n by k): the contrast c gives the
  // vector F_g M c, and P_gh = (F_g M C)' (F_h M C) (Bell and McCaffrey 2002 under Phi = I).
  function cr2Weighted(fit, P, groups) {
    const { d, kept, B } = P, rows = fit.usedRows, n = rows.length, k = kept.length;
    const w = rows.map(i => fit.weights[i]), X = rows.map(i => kept.map(j => d.X[i][j]));
    const e = rows.map(i => fit.residuals[i]);
    if (P.centred) {
      // A column on a large offset: x_i' M x_c and M x_i from the centred columns (M = A Bc A'), where no digits are
      // lost. Returns the cluster terms as M s_g (bs), F_g M (FB) and omega, all through TU_i = M x_i.
      const { Bc, means } = P.centred;
      const xc = rows.map(i => kept.map((j, a) => (a === 0 ? 1 : d.X[i][j] - means[a]))), tc = xc.map(x => mv(Bc, x));
      const TU = tc.map(t => { let z = t[0]; for (let a = 1; a < k; a++) z -= means[a] * t[a]; return [z, ...t.slice(1)]; });
      const Qrow = i => xc.map((xr, c) => (i === c ? 1 : 0) - dot(tc[i], xr) * w[c]);
      const bs = [], cr2 = [], omega = zeros(k, k);
      for (const g of groups) {
        const Qg = g.map(Qrow), A = symPower(Qg.map(a => Qg.map(b => dot(a, b))), -0.5, EIGEN_TOL);
        const AWXB = mul(A, g.map(i => TU[i].map(v => v * w[i]))); // A_g W_g X_g M, n_g by k
        bs.push(mv(tr(AWXB), g.map(i => e[i])));
        cr2.push({ FB: mul(tr(Qg), AWXB) });
      }
      TU.forEach((t, i) => { for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) omega[a][b] += w[i] * w[i] * t[a] * t[b]; });
      return { bs, cr2, omega: sym(omega) };
    }
    const XB = mul(X, B); // n by k
    const Qrow = i => X.map((xr, c) => (i === c ? 1 : 0) - dot(XB[i], xr) * w[c]); // row i of Q
    const s = [], cr2 = [];
    for (const g of groups) {
      const Qg = g.map(Qrow);
      const Gg = Qg.map(a => Qg.map(b => dot(a, b)));
      const A = symPower(Gg, -0.5, EIGEN_TOL);
      const AWX = mul(A, g.map(i => X[i].map(v => v * w[i]))); // n_g by k
      s.push(mv(tr(AWX), g.map(i => e[i]))); // X_g' W_g A_g e_g (A symmetric)
      cr2.push({ F: mul(tr(Qg), AWX) }); // n by k
    }
    // The working covariance of the estimate under Phi = I, M X'W^2 X M (HTZ standardises by it).
    const XW = X.map((r, i) => r.map(v => v * w[i])), XWB = mul(XW, B);
    return { s, cr2, omega: sym(mul(tr(XWB), XWB)) };
  }

  // Bell-McCaffrey moments for the k by q matrix C (columns are contrasts on kept columns):
  // P_gh = [g = h] C' S_g C - (R_g C)' B (R_h C), the covariance of the cluster terms under
  // the working model. Returns sums over g, h of trace(P)^2 and trace(P P), and sum_g trace(P_gg).
  function cr2Moments(v, C) {
    const { cr2, P } = v, B = P.centred && !v.cr2Weighted ? P.centred.Bc : P.B, G = cr2.length, q = C[0].length;
    if (v.cr2Weighted) {
      const Z = cr2.map(c => (c.FB ? mul(c.FB, C) : mul(c.F, mul(B, C)))); // n by q
      let sumTraceSq = 0, sumTraceProd = 0, sumTrace = 0;
      for (let g = 0; g < G; g++) for (let hh = 0; hh < G; hh++) {
        const Pgh = mul(tr(Z[g]), Z[hh]);
        let trace = 0, prod = 0;
        for (let a = 0; a < q; a++) { trace += Pgh[a][a]; for (let b = 0; b < q; b++) prod += Pgh[a][b] * Pgh[b][a]; }
        sumTraceSq += trace * trace; sumTraceProd += prod;
        if (g === hh) sumTrace += trace;
      }
      return { sumTraceSq, sumTraceProd, sumTrace };
    }
    const W = cr2.map(c => mul(c.R, C)), BW = W.map(w => mul(B, w));
    const own = cr2.map(c => mul(mul(tr(C), c.S), C));
    // Absorbed fits: the fixed-effect part of H_gh, per level of F1 (only levels both clusters
    // touch) and the dense part.
    const levC = v.cr2Within ? cr2.map(c => new Map([...c.lev].map(([l, m]) => [l, mv(tr(C), m)]))) : null;
    const NC = v.cr2Within ? cr2.map(c => (c.N.length ? mul(c.N, C) : [])) : null;
    const feTerm = (g, hh) => {
      const out = Array.from({ length: q }, () => new Array(q).fill(0));
      const [sm, lg] = levC[g].size <= levC[hh].size ? [levC[g], levC[hh]] : [levC[hh], levC[g]];
      for (const [l, mS] of sm) {
        const mL = lg.get(l); if (!mL) continue;
        const mg = levC[g].get(l), mh = levC[hh].get(l);
        for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) out[s][t] += mg[s] * mh[t];
      }
      const Ng = NC[g], Nh = NC[hh];
      for (let c = 0; c < Ng.length; c++) for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) out[s][t] += Ng[c][s] * Nh[c][t];
      return out;
    };
    let sumTraceSq = 0, sumTraceProd = 0, sumTrace = 0;
    for (let g = 0; g < G; g++) for (let hh = 0; hh < G; hh++) {
      const fT = levC ? feTerm(g, hh) : null;
      const Pgh = mul(tr(W[g]), BW[hh]).map((row, s) => row.map((x, t) => (g === hh ? own[g][s][t] : 0) - x - (fT ? fT[s][t] : 0)));
      let trace = 0, prod = 0;
      for (let s = 0; s < q; s++) { trace += Pgh[s][s]; for (let t = 0; t < q; t++) prod += Pgh[s][t] * Pgh[t][s]; }
      sumTraceSq += trace * trace; sumTraceProd += prod;
      if (g === hh) sumTrace += trace;
    }
    return { sumTraceSq, sumTraceProd, sumTrace };
  }
  // Satterthwaite df of one contrast (on kept columns): (sum_g P_gg)^2 / sum_gh P_gh^2.
  function satterthwaite(v, contrast) {
    const m = cr2Moments(v, contrast.map(x => [x]));
    return m.sumTrace * m.sumTrace / m.sumTraceProd;
  }
  // Why a cluster-robust P is withheld, or null.
  function pRefusal(v, q) {
    if (v.kind !== 'cluster') return null;
    if (v.nClusters < MIN_CLUSTERS_FOR_P) return 'fewer-than-5-clusters';
    if (q > v.nClusters - 1) return 'more-constraints-than-clusters-minus-1';
    return null;
  }

  /**
   * Coefficient table with robust errors. options as for vcov, plus level (default 0.95;
   * intervals need dist.tInv). Returns { type, kind, defined, reason, nClusters, bootstrap,
   * rows: [{ name, estimate, se, t, df, p, pAvailable, pReason, lower, upper }], row(name) }.
   */
  function coefficients(fit, options = {}) {
    const v = vcov(fit, options), level = options.level ?? 0.95;
    const refusal = v.defined ? pRefusal(v, 1) : v.reason;
    const rows = fit.names.map((name, j) => {
      const estimate = fit.coefficients[j], a = (v.absorbed ?? []).includes(j) ? -1 : v.P.kept.indexOf(j);
      const se = v.defined && a >= 0 ? Math.sqrt(v.cov[j][j]) : NaN, t = estimate / se;
      let df = NaN;
      if (v.defined && a >= 0) df = v.type === 'CR2' ? satterthwaite(v, v.P.kept.map((_, b) => +(b === a))) : v.dfDefault;
      const pAvailable = refusal == null && a >= 0;
      const p = pAvailable ? pT(t, df) : NaN;
      const half = pAvailable && dist && dist.tInv && df > 0 ? dist.tInv(1 - (1 - level) / 2, df) * se : NaN;
      const why = (v.absorbed ?? []).includes(j) ? 'absorbed' : 'aliased';
      return { name, estimate, se, t, df, p, pAvailable, pReason: pAvailable ? null : (a < 0 ? why : refusal), lower: estimate - half, upper: estimate + half };
    });
    // HOOK filled (TA-G9-10): when the rule says due and the caller passes options.wildCluster
    // (createWildCluster from ../resampling/wildcluster.mjs; injected so lm does not import it),
    // each row gets row.bootstrap = { p, lower, upper, seed, draws, ... } and bootstrap.built is true.
    // The Wald p, lower and upper stay as they were; the caller reports the bootstrap ones when due.
    let bootstrap = v.bootstrap;
    if (bootstrap && bootstrap.due && options.wildCluster && v.defined && !v.multiway) {
      bootstrap = { ...bootstrap, built: true, seed: options.seed ?? 1, draws: options.draws ?? null };
      for (const r of rows) {
        r.bootstrap = null;
        if (!r.pAvailable) continue;
        try {
          const o = options.wildCluster.test(fit, { param: r.name, cluster: options.cluster, seed: bootstrap.seed, draws: options.draws, level });
          r.bootstrap = { p: o.p, mcSe: o.mcSe, lower: o.interval?.lower ?? NaN, upper: o.interval?.upper ?? NaN, intervalReason: o.interval?.reason ?? null,
            seed: o.seed, draws: o.draws, weights: o.weights, enumerated: o.enumerated, warning: o.warning ?? null, reason: null };
        } catch (e) { r.bootstrap = { p: NaN, lower: NaN, upper: NaN, reason: String(e.message) }; }
      }
      const used = rows.find(r => r.bootstrap && r.bootstrap.draws != null); // enumerations use no seed: null then
      bootstrap.seed = used ? used.bootstrap.seed : null; bootstrap.draws = used ? used.bootstrap.draws : null;
    }
    return { type: v.type, kind: v.kind, defined: v.defined, reason: v.reason, nClusters: v.nClusters, leverageOne: v.leverageOne,
      bootstrap, cov: v.cov, rows, row: name => rows.find(r => r.name === name) };
  }

  // Wald test of L beta = 0 with L on the kept columns (q by k), from an existing vcov.
  function waldKept(v, L) {
    const q = L.length, { kept, B, beta } = v.P;
    const out = { q, W: NaN, F: NaN, df1: q, df2: NaN, p: NaN, pAvailable: false, pReason: null, method: null };
    if (!v.defined) return { ...out, pReason: v.reason };
    const V = kept.map(j => kept.map(l => v.cov[j][l]));
    // Zero weights skipped, so absorbed (NaN) entries of V never enter.
    const S = L.map(r => L.map(t => { let z = 0; r.forEach((x, a) => { if (x !== 0) t.forEach((y, b) => { if (y !== 0) z += x * V[a][b] * y; }); }); return z; }));
    const Lb = mv(L, beta);
    const x = spdSolve(S, Lb);
    // With G clusters L V L' has rank G - 1 at most, so the cluster reason comes first.
    if (!x) return { ...out, pReason: pRefusal(v, q) ?? 'hypotheses-dependent' };
    const W = dot(Lb, x);
    let F = W / q, df2, method;
    if (v.kind === 'hc') { df2 = v.dfDefault; method = 'F'; }
    else if (v.type !== 'CR2') { df2 = v.nClusters - 1; method = 'F-clusters-minus-1'; }
    else {
      // HTZ: with Omega = L B L', C = L' Omega^(-1/2); eta = q (q + 1) / sum over s, t of Var(D_st).
      const C = mul(tr(L), symPower(mul(mul(L, v.cr2Omega ?? B), tr(L)), -0.5, 1e-14)); // Omega = L B L' (unweighted)
      const m = cr2Moments(v, C), eta = q * (q + 1) / (m.sumTraceSq + m.sumTraceProd);
      df2 = eta - q + 1; method = 'HTZ';
      F = df2 > 0 ? (df2 / (eta * q)) * W : NaN;
    }
    const refusal = pRefusal(v, q) ?? (df2 > 0 ? null : 'no-denominator-df');
    return { ...out, W, F, df2, method, pAvailable: refusal == null, pReason: refusal, p: refusal == null ? pF(F, q, df2) : NaN };
  }

  /**
   * Wald test of the linear hypotheses L beta = 0. `hypotheses` is an array of rows, each with
   * one weight per coefficient (the order of fit.names); an aliased coefficient must have
   * weight 0. Returns { q, W, F, df1, df2, p, pAvailable, pReason, method, type, bootstrap }.
   */
  function wald(fit, hypotheses, options = {}) {
    if (!Array.isArray(hypotheses) || hypotheses.length === 0) bad('expected at least one hypothesis row');
    const v = vcov(fit, options);
    const L = hypotheses.map(row => {
      if (row == null || row.length !== fit.p) bad('each hypothesis needs one weight per coefficient');
      row.forEach((w, j) => {
        if (typeof w !== 'number' || !Number.isFinite(w)) bad('hypothesis weights must be finite numbers');
        if (w !== 0 && !v.P.kept.includes(j)) bad('a hypothesis uses the aliased coefficient ' + fit.names[j]);
        if (w !== 0 && (v.absorbed ?? []).includes(j)) bad('a hypothesis uses the absorbed fixed-effect coefficient ' + fit.names[j]);
      });
      return v.P.kept.map(j => row[j]);
    });
    return { ...waldKept(v, L), type: v.type, nClusters: v.nClusters, bootstrap: v.bootstrap };
  }

  // True when every variable of term a occurs in term b at least as often, and b is larger.
  function inside(a, b) {
    if (a.vars.length >= b.vars.length) return false;
    const left = b.vars.slice();
    for (const x of a.vars) { const i = left.indexOf(x); if (i < 0) return false; left.splice(i, 1); }
    return true;
  }

  /**
   * Wald tests of the model's terms with a robust covariance (the robust counterpart of
   * lm.anova). type 2: W(the term and every term containing it are zero) - W(the terms
   * containing it are zero), computed as one Wald test of the term's coefficients made
   * conjugate, in the robust covariance V, to those of the terms containing it:
   * L = L_T - L_T V H' (H V H')^-1 H (Fox and Weisberg's convention in R car, checked there;
   * with the classical covariance it is exactly the Type II F). type 3: the term's coefficients are
   * zero in the sum-to-zero coding (refitted so). options: { type: 2 | 3, robust: 'HC3' ...,
   * cluster }. Returns { type, robust, rows: [{ term, df,
   * F, df2, p, pAvailable, pReason, method }], row(label) }.
   */
  function anova(fit, options = {}) {
    const type = options.type ?? 2;
    if (type !== 2 && type !== 3) bad('type must be 2 or 3');
    const cluster = typeof options.cluster === 'string' ? fit.data[options.cluster] : options.cluster;
    // Type 3 on an absorbed fit: the same absorption refitted in the sum-to-zero coding; only the
    // other terms are tested (the fixed effects are not coefficients there).
    // A fit from absorb.fit (either method) is refitted by it, so the absorbed fixed effects carry over.
    const used = type !== 3 ? fit : fit.absorption ? absorb.refit(fit, { contrasts: 'sum' }) : lm.fit({ ...fit.model, contrasts: 'sum' }, fit.data);
    const multi = { kCount: options.kCount, fixedEffects: options.fixedEffects,
      ...(options.clusters == null ? {} : { clusters: options.clusters.map(c => (typeof c === 'string' ? fit.data[c] : c)), adjust: options.adjust, multi0: options.multi0, fix: options.fix }) };
    const v = vcov(used, { type: options.robust, cluster, ...multi });
    const { d, kept } = v.P, at = new Map(kept.map((j, a) => [j, a]));
    const rows = d.terms.map(term => {
      const mine = term.columns.filter(j => at.has(j)).map(j => at.get(j));
      const none = { term: term.label, df: mine.length, F: NaN, df2: NaN, p: NaN, pAvailable: false, pReason: 'aliased', method: null };
      if (mine.length === 0) return none;
      if (term.columns.some(j => (v.absorbed ?? []).includes(j))) return { ...none, pReason: 'absorbed' };
      let L = mine.map(a => kept.map((_, b) => +(a === b)));
      if (type === 2 && v.defined) {
        const higher = [].concat(...d.terms.filter(u => inside(term, u)).map(u => u.columns)).filter(j => at.has(j)).map(j => at.get(j));
        if (higher.length > 0) {
          // Absorbed fixed-effect columns (cov NaN) are not in L or H: 0 there, so 0 x NaN never enters.
          const V = kept.map(j => kept.map(l => (Number.isFinite(v.cov[j][l]) ? v.cov[j][l] : 0)));
          const H = higher.map(a => kept.map((_, b) => +(a === b))), HV = mul(H, V), S = mul(HV, tr(H));
          L = L.map(row => {
            const x = spdSolve(S, mv(HV, row));
            return x ? row.map((w, b) => w - x.reduce((sum, xv, r) => sum + xv * H[r][b], 0)) : row.map(() => NaN);
          });
          if (L.some(row => row.some(Number.isNaN))) return { ...none, pReason: 'hypotheses-dependent' };
        }
      }
      const w = waldKept(v, L);
      return { term: term.label, df: w.q, F: w.F, df2: w.df2, p: w.p, pAvailable: w.pAvailable, pReason: w.pReason, method: w.method };
    });
    return { type, robust: v.type, defined: v.defined, reason: v.reason, nClusters: v.nClusters, bootstrap: v.bootstrap, rows, row: label => rows.find(r => r.term === label) };
  }

  return { vcov, coefficients, wald, anova };
}
