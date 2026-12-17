// Tally survival engine, part C2a: Cox model with a shared gamma or log-normal frailty by cluster
// (catalogue row 12.14; SETTLED.md point 6). Plain JavaScript on the linear algebra module (Cholesky) and the
// distributions adapter. Written from Therneau and Grambsch (2000, Modeling Survival Data, ch. 9),
// Therneau, Grambsch and Pankratz (2003, J Comput Graph Stat 12:156) and Klein (1992, Biometrics
// 48:795). No code from R survival (LGPL), frailtyEM or coxme: their numbers are used in tests only.
//
//   const fr = createFrailty({ la, dist });
//   fr.fit(data, { ties, level, thetaMax, solver, profile, distribution, method })   // { ok: true, ... } or { ok: false, reason }
//
// distribution 'gamma' (default; the method below) or 'gaussian' (log-normal frailty, w_g ~ N(0, theta);
// method 'reml' (R coxph default), 'aic' (R) or 'ml' (coxme's Laplace ML): `fitGaussian`).
//
// data: as `sv.cox` (time or stop, event, start, strata, x), `cluster` (required) and `weights`
// (optional case weights, finite and above 0: frequency weights, a row of weight k counts as k
// identical rows; d_g is the weighted event count, non-whole counts through lgamma, warning
// 'weights-not-whole'. R's coxph(weights =) + frailty gives other numbers; NOTES-FRAILTY-2.md).
//
// Method (each part tested):
// - Frailty z_g ~ Gamma(mean 1, variance theta) shared by the rows of cluster g; w_g = log z_g.
//   For a fixed theta (nu = 1/theta) the coefficients and the w_g maximise the penalised partial
//   likelihood PL(beta, w) - nu * sum_g (exp(w_g) - w_g) (the log-gamma penalty), by joint Newton-
//   Raphson with step halving. At its maximum exp(w_g) = (nu + d_g) / (nu + A_g), the EM fixed point
//   of Klein (1992), with A_g the cluster's expected deaths at w = 0.
// - Outer search: theta maximises the integrated (marginal) log-likelihood, profiled over the
//   baseline hazard (Therneau, Grambsch and Pankratz 2003), written so that it equals the plain Cox
//   log partial likelihood at theta = 0:
//     IL(theta) = PL(beta, w) + sum_g [ d_g - d_g w_g - (nu + d_g) log(1 + theta A_g)
//                                       + sum_{k < d_g} log(1 + k theta) ].
//   With Breslow ties this is the exact marginal likelihood (up to a constant); with Efron the Efron
//   partial likelihood takes its place, as R coxph does. Grid over log theta, then golden-section
//   search to 1e-7 on log theta.
// - Boundary: when no theta > 0 beats the plain Cox fit, theta is 0 (`boundary: true`), the
//   coefficients are the Cox ones and the likelihood-ratio statistic is 0. The test of theta = 0 is
//   2 (IL(theta) - PL_cox) against the half-and-half mixture of chi-squared 0 and 1 (Self and Liang
//   1987): p = 0.5 P(chi2_1 > statistic), and 1 at the boundary.
// - Standard errors, conditional on theta (as R): `se` from the inverse of the full penalised
//   information over (beta, w); `seSparse` with the off-diagonal w-w entries dropped first, as R
//   coxph does for more than 5 clusters (`sparse`, information only); `se2` = sqrt diag of
//   H^-1 I H^-1 (I the unpenalised information), as R's se2 with sparse = FALSE; `se2Sparse` the
//   same on the sparse matrices, Hs^-1 (Hs - P) Hs^-1 with P the frailty penalty diagonal, as
//   R's default printed se2 (survival coxpenal.df: var2 = C - B' P B).
// - Solver: 'dense' (the full (p + G) information, Newton) up to 200 clusters; above, 'sparse': the
//   exact Newton step by conjugate gradients on exact products with the penalised information
//   (`hessVec`, O(n p) each), preconditioned by the sparse matrix (w-w off-diagonal dropped, R's
//   default) solved by the Schur complement on the beta block (`sparseSolver`); cost linear in the
//   cluster count, the same numbers as 'dense' (1e-10; with non-whole
//   weighted counts theta has no slope refinement and agrees to about 1e-7). Full-information `se`/`se2` come from CG
//   solves too. Theta: golden section, then the secant method on the exact slope d IL / d log theta
//   (`ilSlope`, implicit differentiation). Timings: NOTES.md, "Frailty part 3".
// - `thetaInterval`: profile-likelihood limits for theta (chi-squared 1 df cut on IL; lower 0 when
//   the Cox likelihood is above the cut); `includesZero` from the boundary mixture cut (below). `df`, `logLikR`, `aicR`, `testR`: R's degrees of freedom
//   (with options.terms = { label: [columns] } one df per term, df.terms, as R for a factor: trace(var[J,J]^-1 var2[J,J])),
//   logLik, AIC and printed likelihood-ratio test for a penalised Cox fit.
// Reasons: 'no-events', 'rank-lost', 'monotone-likelihood', 'not-converged', 'too-few-clusters'
// (below 5), 'too-many-clusters' (above 5,000; gaussian 'ml' above 500), 'theta-unbounded' (still
// rising at thetaMax).
// Warnings: 'few-clusters' (below 10: theta is poorly estimated and the coefficient intervals are
// conditional on it), 'weights-not-whole', 'se-cg-loose' (sparse: a full-information SE solve stopped
// at a relative residual between 1e-13 and 1e-8).

import { createSurvival } from './survival.mjs';

const bad = (m) => { throw new TypeError('frailty: ' + m); };
const MAXIT = 100, STEP_TOL = 1e-10, MIN_CLUSTERS = 5, FEW_CLUSTERS = 10, MAX_DENSE = 200, MAX_CLUSTERS = 5000, MAX_ML = 500;
const GRID = [1e-4, 1e-3, 0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100];
const zeros = (p) => new Array(p).fill(0);
const zeros2 = (p) => Array.from({ length: p }, () => new Array(p).fill(0));

// log Gamma(x) for x > 0: Lanczos approximation (g = 7, n = 9; Press et al., Numerical Recipes,
// 3rd ed., sec. 6.1, coefficients of Godfrey), relative error about 1e-15; reflection not needed.
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1; let a = LANCZOS[0]; const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

export function createFrailty({ la, dist } = {}) {
  const sv = createSurvival({ la, dist });
  const zOf = (level) => { if (!(level > 0 && level < 1)) bad('level must be between 0 and 1'); return dist.normInv(1 - (1 - level) / 2); };

  function spdInverse(A) {
    const p = A.length;
    for (const row of A) for (const v of row) if (!Number.isFinite(v)) return null;
    const sym = A.map((row, i) => row.map((v, j) => (v + A[j][i]) / 2));
    let c; try { c = la.cholesky(sym); } catch { return null; }
    if (!c.ok) return null;
    const L = c.L, inv = zeros2(p);
    for (let col = 0; col < p; col++) {
      const y = zeros(p);
      for (let i = 0; i < p; i++) { let s = i === col ? 1 : 0; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
      for (let i = p - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < p; k++) s -= L[k][i] * inv[k][col]; inv[i][col] = s / L[i][i]; }
    }
    return inv;
  }
  const gammaPd = (w, nu) => w.map((v) => nu * Math.exp(v));   // the gamma penalty's curvature
  const mulVec = (M, u) => M.map((row) => row.reduce((s, v, b) => s + v * u[b], 0));

  // The problem: rows, columns, cluster index per row, the sweep of each stratum (latest time first).
  function prepare(data, ties) {
    const stop = data.time ?? data.stop, n = stop.length, start = data.start ?? null;
    const event = data.event.map((e) => (e === 1 || e === true ? 1 : 0));
    const wt = data.weights ? Float64Array.from(data.weights) : new Float64Array(n).fill(1);
    const names = Object.keys(data.x), p = names.length;
    const X = Array.from({ length: n }, (_, i) => names.map((nm) => data.x[nm][i]));
    const levels = new Map(), cl = new Int32Array(n);
    data.cluster.forEach((k, i) => { if (!levels.has(k)) levels.set(k, levels.size); cl[i] = levels.get(k); });
    const G = levels.size, d = zeros(G);
    for (let i = 0; i < n; i++) if (event[i]) d[cl[i]] += wt[i];
    const sd = names.map((_, a) => { let m = 0, s = 0; for (const r of X) m += r[a]; m /= n; for (const r of X) s += (r[a] - m) ** 2; return Math.sqrt(s / Math.max(1, n - 1)) || 1; });
    const strata = new Map();
    for (let i = 0; i < n; i++) { const k = data.strata ? data.strata[i] : 0; if (!strata.has(k)) strata.set(k, []); strata.get(k).push(i); }
    const plans = [];
    for (const rows of strata.values()) {
      const byStop = rows.slice().sort((a, b) => stop[b] - stop[a]);
      const byStart = start ? rows.slice().sort((a, b) => start[b] - start[a]) : [];
      const times = [...new Set(rows.filter((i) => event[i]).map((i) => stop[i]))].sort((a, b) => b - a);
      let ia = 0, ir = 0; const steps = [];
      for (const t of times) {
        const add = [], remove = [], deaths = [];
        while (ia < byStop.length && stop[byStop[ia]] >= t) { const i = byStop[ia++]; add.push(i); if (stop[i] === t && event[i]) deaths.push(i); }
        while (ir < byStart.length && start[byStart[ir]] >= t) remove.push(byStart[ir++]);
        steps.push({ add, remove, deaths });
      }
      plans.push(steps);
    }
    return { n, p, G, X, cl, d, wt, sd, names, plans, efron: ties === 'efron', levels: [...levels.keys()], weighted: !!data.weights };
  }

  // Unpenalised log partial likelihood, score and information over (beta, w): q = p + G columns,
  // the last G being cluster indicators (kept as per-cluster sums, never as an n x G matrix). Case
  // weights as R coxph: each row's risk-set contribution and its death count are weighted; at a tied
  // time the Efron denominators use the weighted death sums, and each of the dd death terms carries
  // the mean death weight (so with Efron ties a weighted fit is R's coxph(weights =) form, not the fit on the rows
  // written out: NOTES-FRAILTY-2.md; the result says so in `weightedTies`). mode 'dense': the full q x q information `I`; mode 'sparse': only the
  // beta-beta block `A`, the w-beta block `B` (G rows of p) and the w diagonal `Dg` (the w-w
  // off-diagonal entries dropped), cost linear in G per death time.
  function evaluate(S, beta, w, mode = 'dense') {
    if (mode !== 'dense') return evaluateSparse(S, beta, w);
    const { n, p, G, X, cl, plans, efron, wt } = S, q = p + G, dense = true;
    const r = new Float64Array(n), eta = new Float64Array(n);
    for (let i = 0; i < n; i++) { let e = w[cl[i]]; for (let a = 0; a < p; a++) e += X[i][a] * beta[a]; eta[i] = e; r[i] = Math.exp(e); if (!Number.isFinite(r[i])) return { valid: false }; }
    let ll = 0; const U = zeros(q);
    const I = dense ? zeros2(q) : null, A = dense ? null : zeros2(p), B = dense ? null : zeros2(G).map(() => null), Dg = dense ? null : zeros(G);
    if (!dense) for (let g = 0; g < G; g++) B[g] = zeros(p);
    for (const steps of plans) {
      let S0 = 0; const S1 = zeros(p), S2 = zeros2(p), C0 = zeros(G), C1 = zeros2(G).map(() => zeros(p));
      const acc = (sign, i) => {
        const v = sign * wt[i] * r[i], x = X[i], g = cl[i]; S0 += v; C0[g] += v;
        for (let a = 0; a < p; a++) { S1[a] += v * x[a]; C1[g][a] += v * x[a]; for (let b = 0; b <= a; b++) S2[a][b] += v * x[a] * x[b]; }
      };
      for (const st of steps) {
        for (const i of st.add) acc(1, i);
        for (const i of st.remove) acc(-1, i);
        const dd = st.deaths.length;
        let D0 = 0, wsum = 0; const D1 = zeros(p), D2 = zeros2(p), E0 = new Map(), E1 = new Map();
        for (const i of st.deaths) {
          const x = X[i], g = cl[i], wi = wt[i], v = wi * r[i]; D0 += v; wsum += wi; ll += wi * eta[i]; U[p + g] += wi;
          if (!E0.has(g)) { E0.set(g, 0); E1.set(g, zeros(p)); }
          E0.set(g, E0.get(g) + v);
          for (let a = 0; a < p; a++) { U[a] += wi * x[a]; D1[a] += v * x[a]; E1.get(g)[a] += v * x[a]; for (let b = 0; b <= a; b++) D2[a][b] += v * x[a] * x[b]; }
        }
        const mw = wsum / dd;
        for (let k = 0; k < dd; k++) {
          const f = efron ? k / dd : 0, phi = S0 - f * D0;
          if (!(phi > 0) || !Number.isFinite(phi)) return { valid: false };
          ll -= mw * Math.log(phi);
          const m = zeros(q);
          for (let a = 0; a < p; a++) m[a] = (S1[a] - f * D1[a]) / phi;
          for (let g = 0; g < G; g++) m[p + g] = (C0[g] - f * (E0.get(g) ?? 0)) / phi;
          for (let a = 0; a < q; a++) U[a] -= mw * m[a];
          const T = dense ? I : A;
          for (let a = 0; a < p; a++) for (let b = 0; b <= a; b++) T[a][b] += mw * ((S2[a][b] - f * D2[a][b]) / phi - m[a] * m[b]);
          for (let g = 0; g < G; g++) {
            const mg = m[p + g]; if (mg === 0) continue;
            const e1 = E1.get(g), row = dense ? I[p + g] : B[g];
            for (let a = 0; a < p; a++) row[a] += mw * ((C1[g][a] - f * (e1 ? e1[a] : 0)) / phi - mg * m[a]);
            if (dense) { row[p + g] += mw * mg; for (let h = 0; h <= g; h++) row[p + h] -= mw * mg * m[p + h]; }
            else Dg[g] += mw * (mg - mg * mg);
          }
        }
      }
    }
    if (dense) for (let a = 0; a < q; a++) for (let b = 0; b < a; b++) I[b][a] = I[a][b];
    else for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) A[b][a] = A[a][b];
    return { valid: Number.isFinite(ll), ll, U, I, A, B, Dg, r };
  }

  // The sparse form of `evaluate` in O(n p + deaths (p^2 + p * clusters with a death at that time)):
  // a cluster's terms at a death step depend on it only through its risk sums c0 = C0_g and c1 = C1_g,
  // which change only when its rows enter or leave, so its w-score, w diagonal and w-beta entries
  // are running totals T1 = sum mw / phi, T2 = sum mw / phi^2, Tm = sum mw m / phi taken between its
  // changes (flushed then and at the end of the stratum). Clusters with a death at the step get the
  // Efron correction (c0 - f e0 in place of c0) explicitly.
  function evaluateSparse(S, beta, w) {
    const { n, p, G, X, cl, plans, efron, wt } = S;
    const r = new Float64Array(n), eta = new Float64Array(n);
    for (let i = 0; i < n; i++) { let e = w[cl[i]]; for (let a = 0; a < p; a++) e += X[i][a] * beta[a]; eta[i] = e; r[i] = Math.exp(e); if (!Number.isFinite(r[i])) return { valid: false }; }
    let ll = 0; const U = zeros(p + G), A = zeros2(p), B = Array.from({ length: G }, () => zeros(p)), Dg = zeros(G);
    for (const steps of plans) {
      let S0 = 0, T1 = 0, T2 = 0; const S1 = zeros(p), S2 = zeros2(p), Tm = zeros(p);
      const C0 = new Float64Array(G), C1 = Array.from({ length: G }, () => zeros(p));
      const s1 = new Float64Array(G), s2 = new Float64Array(G), sm = Array.from({ length: G }, () => zeros(p));
      const flush = (g) => {
        const c0 = C0[g], c1 = C1[g], d1 = T1 - s1[g], d2 = T2 - s2[g], bg = B[g], smg = sm[g];
        if (c0 !== 0) {
          U[p + g] -= c0 * d1; Dg[g] += c0 * d1 - c0 * c0 * d2;
          for (let a = 0; a < p; a++) bg[a] += c1[a] * d1 - c0 * (Tm[a] - smg[a]);
        }
        s1[g] = T1; s2[g] = T2; for (let a = 0; a < p; a++) smg[a] = Tm[a];
      };
      const acc = (sign, i) => {
        const g = cl[i]; flush(g);
        const v = sign * wt[i] * r[i], x = X[i]; S0 += v; C0[g] += v;
        for (let a = 0; a < p; a++) { S1[a] += v * x[a]; C1[g][a] += v * x[a]; for (let b = 0; b <= a; b++) S2[a][b] += v * x[a] * x[b]; }
      };
      for (const st of steps) {
        for (const i of st.add) acc(1, i);
        for (const i of st.remove) acc(-1, i);
        const dd = st.deaths.length;
        let D0 = 0, wsum = 0; const D1 = zeros(p), D2 = zeros2(p), E0 = new Map(), E1 = new Map();
        for (const i of st.deaths) {
          const x = X[i], g = cl[i], wi = wt[i], v = wi * r[i]; D0 += v; wsum += wi; ll += wi * eta[i]; U[p + g] += wi;
          if (!E0.has(g)) { E0.set(g, 0); E1.set(g, zeros(p)); }
          E0.set(g, E0.get(g) + v);
          for (let a = 0; a < p; a++) { U[a] += wi * x[a]; D1[a] += v * x[a]; E1.get(g)[a] += v * x[a]; for (let b = 0; b <= a; b++) D2[a][b] += v * x[a] * x[b]; }
        }
        const mw = wsum / dd, m = zeros(p), FM = zeros(p);
        let F1 = 0, F2 = 0, F3 = 0;
        for (let k = 0; k < dd; k++) {
          const f = efron ? k / dd : 0, phi = S0 - f * D0;
          if (!(phi > 0) || !Number.isFinite(phi)) return { valid: false };
          ll -= mw * Math.log(phi);
          for (let a = 0; a < p; a++) m[a] = (S1[a] - f * D1[a]) / phi;
          for (let a = 0; a < p; a++) { U[a] -= mw * m[a]; for (let b = 0; b <= a; b++) A[a][b] += mw * ((S2[a][b] - f * D2[a][b]) / phi - m[a] * m[b]); }
          T1 += mw / phi; T2 += mw / (phi * phi);
          for (let a = 0; a < p; a++) { Tm[a] += mw * m[a] / phi; FM[a] += mw * f * m[a] / phi; }
          F1 += mw * f / phi; F2 += mw * f / (phi * phi); F3 += mw * f * f / (phi * phi);
        }
        // Efron: the clusters with a death here use c0 - f e0 and c1 - f e1 in term k; (true - generic)
        // summed over k: with t0 - c0 = -f e0, the w-score gains e0 F1, the w diagonal
        // -e0 F1 + 2 e0 c0 F2 - e0^2 F3, the w-beta row -e1 F1 + e0 FM (sums of mw f / phi, mw f / phi^2,
        // mw f^2 / phi^2, mw f m / phi over the dd terms), so the cost is linear in dd
        if (F1 !== 0) for (const [g, e0] of E0) {
          const c0 = C0[g], e1 = E1.get(g), bg = B[g];
          U[p + g] += e0 * F1;
          Dg[g] += -e0 * F1 + 2 * e0 * c0 * F2 - e0 * e0 * F3;
          for (let a = 0; a < p; a++) bg[a] += -e1[a] * F1 + e0 * FM[a];
        }
      }
      for (let g = 0; g < G; g++) flush(g);
    }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) A[b][a] = A[a][b];
    return { valid: Number.isFinite(ll), ll, U, A, B, Dg, r };
  }

  // The exact penalised information times a vector, (I + P) v, without forming I, in O(n p + deaths p
  // + G): with u_i = x_i' v_beta + v_w[g_i] (the change in row i's linear predictor), each death term
  // adds mw [ sum_R r z u / phi - m (sum_R r u / phi) ] (Efron: R's sums less f times the death sums).
  // The beta part uses running sums; a cluster's part depends on it only through C0_g and CU_g =
  // sum_{R, g} r u, so it is a running total (T1 = sum mw / phi, TU = sum mw Mu / phi) flushed when the
  // cluster's rows enter or leave, as in evaluateSparse; clusters with a death get the Efron correction.
  function hessVec(S, ev, pd, v) {
    const { n, p, G, X, cl, plans, efron, wt } = S, r = ev.r;
    const u = new Float64Array(n);
    for (let i = 0; i < n; i++) { let e = v[p + cl[i]]; for (let a = 0; a < p; a++) e += X[i][a] * v[a]; u[i] = e; }
    const out = zeros(p + G);
    for (const steps of plans) {
      let S0 = 0, Su = 0, T1 = 0, TU = 0; const S1 = zeros(p), SXU = zeros(p);
      const C0 = new Float64Array(G), CU = new Float64Array(G), s1 = new Float64Array(G), su = new Float64Array(G);
      const flush = (g) => { out[p + g] += CU[g] * (T1 - s1[g]) - C0[g] * (TU - su[g]); s1[g] = T1; su[g] = TU; };
      const acc = (sign, i) => {
        const g = cl[i]; flush(g);
        const vv = sign * wt[i] * r[i], vu = vv * u[i], x = X[i];
        S0 += vv; Su += vu; C0[g] += vv; CU[g] += vu;
        for (let a = 0; a < p; a++) { S1[a] += vv * x[a]; SXU[a] += vu * x[a]; }
      };
      for (const st of steps) {
        for (const i of st.add) acc(1, i);
        for (const i of st.remove) acc(-1, i);
        const dd = st.deaths.length;
        let D0 = 0, Du = 0, wsum = 0; const D1 = zeros(p), DXU = zeros(p), E0 = new Map(), EU = new Map();
        for (const i of st.deaths) {
          const x = X[i], g = cl[i], vv = wt[i] * r[i], vu = vv * u[i]; D0 += vv; Du += vu; wsum += wt[i];
          E0.set(g, (E0.get(g) ?? 0) + vv); EU.set(g, (EU.get(g) ?? 0) + vu);
          for (let a = 0; a < p; a++) { D1[a] += vv * x[a]; DXU[a] += vu * x[a]; }
        }
        const mw = wsum / dd;
        let F1 = 0, FU = 0;   // Efron: sum_k mw f / phi and sum_k mw f Mu / phi, for the death clusters
        for (let k = 0; k < dd; k++) {
          const f = efron ? k / dd : 0, phi = S0 - f * D0, Mu = (Su - f * Du) / phi;
          for (let a = 0; a < p; a++) out[a] += mw * ((SXU[a] - f * DXU[a]) / phi - (S1[a] - f * D1[a]) / phi * Mu);
          T1 += mw / phi; TU += mw * Mu / phi;
          F1 += mw * f / phi; FU += mw * f * Mu / phi;
        }
        if (F1 !== 0) for (const [g, e0] of E0) out[p + g] += e0 * FU - EU.get(g) * F1;
      }
      for (let g = 0; g < G; g++) flush(g);
    }
    if (pd) for (let k = 0; k < G; k++) out[p + k] += pd[k] * v[p + k];
    return out;
  }

  // Solve the exact penalised system (I + P) s = g by conjugate gradients preconditioned with the
  // sparse matrix Hs (w-w off-diagonal dropped; solved by the Schur complement, O(G p^2)). Each
  // iteration costs one hessVec; Hs is close to I + P, so few are needed. Stops at a relative residual
  // of 1e-13; null when the curvature is not positive or it has not reached 1e-8 in 200 iterations.
  function pcg(S, ev, pd, g, precond) {
    const q = g.length, dot = (a, b) => { let s = 0; for (let k = 0; k < q; k++) s += a[k] * b[k]; return s; };
    const gn = Math.sqrt(dot(g, g));
    if (gn === 0) return { x: zeros(q), iterations: 0 };
    const x = zeros(q), res = g.slice();
    let z = precond(res), d = z.slice(), rz = dot(res, z), rel = 1;
    for (let it = 1; it <= 200; it++) {
      const Hd = hessVec(S, ev, pd, d), dHd = dot(d, Hd);
      if (!(dHd > 0) || !Number.isFinite(dHd)) return null;
      const al = rz / dHd;
      for (let k = 0; k < q; k++) { x[k] += al * d[k]; res[k] -= al * Hd[k]; }
      rel = Math.sqrt(dot(res, res)) / gn;
      if (rel <= 1e-13) return { x, iterations: it };
      z = precond(res);
      const rz2 = dot(res, z), be = rz2 / rz; rz = rz2;
      for (let k = 0; k < q; k++) d[k] = z[k] + be * d[k];
    }
    return rel <= 1e-8 ? { x, iterations: 200 } : null;
  }

  // Newton step for the penalised problem: dense (full inverse) or sparse (Schur complement on the
  // beta block with the w block diagonal: cost O(G p^2 + p^3)). Returns null when not positive definite.
  function solveStep(S, ev, pd, g, mode) {
    const { p, G } = S;
    if (mode === 'dense') {
      const H = ev.I.map((row) => row.slice());
      for (let k = 0; k < G; k++) H[p + k][p + k] += pd[k];
      const Hi = spdInverse(H);
      return Hi ? mulVec(Hi, g) : null;
    }
    const pre = sparseSolver(S, ev, pd);
    if (!pre) return null;
    const cg = pcg(S, ev, pd, g, pre);
    return cg ? cg.x : pre(g);   // exact Newton step; the sparse step if CG fails
  }
  // x = Hs^-1 g by the Schur complement on the beta block, the w block diagonal: cost O(G p^2 + p^3)
  function sparseSolver(S, ev, pd) {
    const { p, G } = S, sc = schur(S, ev, pd);
    if (!sc) return null;
    const { Dk, Sci } = sc;
    return (g) => {
      const rhs = g.slice(0, p);
      for (let k = 0; k < G; k++) { const t = g[p + k] / Dk[k]; for (let a = 0; a < p; a++) rhs[a] -= ev.B[k][a] * t; }
      const sb = mulVec(Sci, rhs), out = sb.slice();
      for (let k = 0; k < G; k++) { let t = g[p + k]; for (let a = 0; a < p; a++) t -= ev.B[k][a] * sb[a]; out.push(t / Dk[k]); }
      return out;
    };
  }
  // Sparse penalised information Hs = [[A, B'], [B, D]], D diagonal: D, and the inverse of the
  // Schur complement A - B' D^-1 B (the beta-beta block of Hs^-1).
  function schur(S, ev, pd) {
    const { p, G } = S, Dk = zeros(G), Sc = ev.A.map((row) => row.slice());
    for (let k = 0; k < G; k++) {
      Dk[k] = ev.Dg[k] + pd[k];
      if (!(Dk[k] > 0) || !Number.isFinite(Dk[k])) return null;
      const bk = ev.B[k];
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Sc[a][b] -= bk[a] * bk[b] / Dk[k];
    }
    const Sci = spdInverse(Sc);
    return Sci ? { Dk, Sci } : null;
  }

  // The penalised fit for a fixed theta, from a starting (beta, w).
  // Integrated log-likelihood; A_g = expected deaths of cluster g at w = 0. sum_{k < d} log(1 + k theta)
  // = lgamma(nu + d) - lgamma(nu) + d log theta, used in that form when a weighted d is not whole.
  // lgamma(nu + d) - lgamma(nu) - d log nu; for nu > 100 by the Stirling difference (terms to
  // 1/nu^3; the next is below 1e-13), since the plain difference of two large lgammas loses digits
  function gammaTerm(nu, d) {
    if (nu <= 100) return lgamma(nu + d) - lgamma(nu) - d * Math.log(nu);
    const m = nu + d;
    return (m - 0.5) * Math.log1p(d / nu) - d + (1 / m - 1 / nu) / 12 - (1 / m ** 3 - 1 / nu ** 3) / 360;
  }
  function integrated(S, ev, w, theta) {
    const { p, G } = S, nu = 1 / theta;
    let il = ev.ll;
    for (let k = 0; k < G; k++) {
      const dk = S.d[k], A = (dk - ev.U[p + k]) * Math.exp(-w[k]);
      let s = dk - dk * w[k] - (nu + dk) * Math.log1p(theta * A);
      if (Number.isInteger(dk)) for (let j = 1; j < dk; j++) s += Math.log1p(j * theta);
      else s += gammaTerm(nu, dk);
      il += s;
    }
    return il;
  }

  // (I + P)^-1 g: dense inverse, or preconditioned CG (sparse mode); null when that fails
  function solveFull(S, ev, pd, g, mode) {
    const { p, G } = S;
    if (mode === 'dense') {
      const H = ev.I.map((row) => row.slice());
      for (let k = 0; k < G; k++) H[p + k][p + k] += pd[k];
      const Hi = spdInverse(H);
      return Hi ? mulVec(Hi, g) : null;
    }
    const pre = sparseSolver(S, ev, pd), cg = pre && pcg(S, ev, pd, g, pre);
    return cg ? cg.x : null;
  }

  // d IL / d theta at a penalised fit (all d_g whole), exactly, by implicit differentiation:
  // the fit solves U - nu (e^w - 1) = 0, so (I + P) dx/dtheta = nu^2 (e^w - 1) on the w entries.
  // With A_g = (d_g - U_wg) e^-w_g, grad A_g = e^-w_g I_(g,.) - A_g e_g, so the gradient of IL over x
  // is U - d - I v + c A (w entries; c_g = (nu + d_g) theta / (1 + theta A_g), v_g = c_g e^-w_g), one
  // product with I; the direct part is sum_g [nu^2 log(1 + theta A_g) - c_g A_g / theta + sum_{k<d_g}
  // k / (1 + k theta)]. Checked against differences of IL over refitted thetas.
  function ilSlope(S, fitr, mode) {
    const { p, G } = S, { ev, w, theta, nu } = fitr;
    const rhs = zeros(p + G);
    for (let k = 0; k < G; k++) rhs[p + k] = nu * nu * Math.expm1(w[k]);
    const dx = solveFull(S, ev, gammaPd(w, nu), rhs, mode);
    if (!dx) return NaN;
    const v = zeros(p + G), Ag = zeros(G), c = zeros(G);
    let direct = 0;
    for (let k = 0; k < G; k++) {
      const dk = S.d[k];
      Ag[k] = (dk - ev.U[p + k]) * Math.exp(-w[k]); c[k] = (nu + dk) * theta / (1 + theta * Ag[k]); v[p + k] = c[k] * Math.exp(-w[k]);
      direct += nu * nu * Math.log1p(theta * Ag[k]) - c[k] * Ag[k] / theta;
      for (let j = 1; j < dk; j++) direct += j / (1 + j * theta);
    }
    const Iv = mode === 'dense' ? mulVec(ev.I, v) : hessVec(S, ev, null, v);
    let slope = direct;
    for (let a = 0; a < p + G; a++) {
      let gr = ev.U[a] - Iv[a];
      if (a >= p) { const k = a - p; gr += -S.d[k] + c[k] * Ag[k]; }
      slope += gr * dx[a];
    }
    return slope;
  }

  // family 'gamma': penalty nu sum (e^w - w - 1); 'gaussian' (log-normal frailty): sum w^2 / (2 theta),
  // the normal log-density of w up to a constant (Therneau, Grambsch and Pankratz 2003, sec. 3).
  function penalised(S, theta, beta0, w0, mode = 'dense', family = 'gamma') {
    const { p, G } = S, q = p + G, nu = 1 / theta, gauss = family === 'gaussian';
    const pen = gauss ? (w) => w.reduce((s, v) => s + v * v, 0) * nu / 2 : (w) => w.reduce((s, v) => s + Math.expm1(v) - v, 0) * nu;
    const value = (ev, w) => ev.ll - pen(w);
    let b = beta0.slice(), w = w0.slice(), ev = evaluate(S, b, w, mode);
    if (!ev.valid) return { ok: false, reason: 'not-converged' };
    // the sparse mode takes the exact Newton step by conjugate gradients; should CG fail it falls back
    // to the sparse step (w-w off-diagonal dropped, linear convergence), so it is allowed more iterations
    const maxit = mode === 'dense' ? MAXIT : 4 * MAXIT;
    for (let iter = 1; iter <= maxit; iter++) {
      const g = ev.U.slice();
      for (let k = 0; k < G; k++) g[p + k] -= gauss ? nu * w[k] : nu * Math.expm1(w[k]);
      const step = solveStep(S, ev, gauss ? new Array(G).fill(nu) : gammaPd(w, nu), g, mode);
      if (!step) return { ok: false, reason: iter === 1 ? 'rank-lost' : 'monotone-likelihood' };
      const cur = value(ev, w);
      let nb, nw, ev2 = null;
      let halved = 0;
      for (let h = 0; h <= 30; h++, halved++) {
        nb = b.map((v, a) => v + step[a]); nw = w.map((v, k) => v + step[p + k]);
        ev2 = evaluate(S, nb, nw, mode);
        if (ev2.valid && value(ev2, nw) >= cur - 1e-12 * (Math.abs(cur) + 1)) break;
        for (let a = 0; a < q; a++) step[a] /= 2;
        ev2 = null;
      }
      if (!ev2) return { ok: false, reason: 'not-converged' };
      const moved = Math.max(0, ...b.map((_, a) => Math.abs(step[a]) * S.sd[a]), ...w.map((_, k) => Math.abs(step[p + k])));
      b = nb; w = nw; ev = ev2;
      if (moved <= STEP_TOL && halved === 0) { // converged only on a full Newton step
        // integrated log-likelihood; A_g = expected deaths of cluster g at w = 0
        return { ok: true, beta: b, w, ev, theta, nu, il: gauss ? null : integrated(S, ev, w, theta), iterations: iter };
      }
    }
    return { ok: false, reason: 'not-converged' };
  }

  // Weighted Cox fit (theta = 0) on the frailty problem's own sums, w = 0: used when case weights are
  // given (survival.mjs `cox` has none). Newton with step halving, as `penalised`.
  function coxWeighted(S) {
    const { p, G } = S, w0 = zeros(G);
    let b = zeros(p), ev = evaluate(S, b, w0, 'sparse');
    if (!ev.valid) return { ok: false, reason: 'not-converged' };
    for (let iter = 1; iter <= MAXIT; iter++) {
      const Ai = spdInverse(ev.A);
      if (!Ai) return { ok: false, reason: iter === 1 ? 'rank-lost' : 'monotone-likelihood' };
      const step = mulVec(Ai, ev.U.slice(0, p));
      let nb, ev2 = null, halved = 0;
      for (let h = 0; h <= 30; h++, halved++) {
        nb = b.map((v, a) => v + step[a]); ev2 = evaluate(S, nb, w0, 'sparse');
        if (ev2.valid && ev2.ll >= ev.ll - 1e-12 * (Math.abs(ev.ll) + 1)) break;
        for (let a = 0; a < p; a++) step[a] /= 2;
        ev2 = null;
      }
      if (!ev2) return { ok: false, reason: 'not-converged' };
      const moved = Math.max(...step.map((v, a) => Math.abs(v) * S.sd[a]));
      b = nb; ev = ev2;
      if (moved <= STEP_TOL && halved === 0) {
        const V = spdInverse(ev.A);
        if (!V) return { ok: false, reason: 'rank-lost' };
        return { ok: true, coefficients: b, se: V.map((row, a) => Math.sqrt(row[a])), logLik: ev.ll };
      }
    }
    return { ok: false, reason: 'not-converged' };
  }

  // The sparse parts of the penalised information at a fit (from the dense I when the fit was dense).
  function sparseParts(S, ev) {
    if (ev.A) return ev;
    const { p, G } = S;
    return { A: ev.I.slice(0, p).map((row) => row.slice(0, p)), B: ev.I.slice(p).map((row) => row.slice(0, p)), Dg: ev.I.slice(p).map((row, k) => row[p + k]) };
  }

  // The df object R reports. With options.terms (a term of several columns, e.g. a factor given as dummies) each term
  // has one df and the total is the sum over terms, the columns in no term and the frailty.
  function dfReport(S, ps, dfCoef, dfFrailty, dense) {
    if (!S.terms) { const total = dfCoef.reduce((t, v) => t + v, 0) + dfFrailty; return { coefficients: dfCoef, frailty: dfFrailty, total }; }
    const inTerm = new Set(S.terms.flatMap((t) => t.cols));
    const terms = S.terms.map((t) => ({ term: t.term, columns: t.cols.map((c) => S.names[c]), df: t.cols.length === 1 ? dfCoef[t.cols[0]] : ps.termDf(t.cols, dense) }));
    const total = terms.reduce((t, v) => t + v.df, 0) + dfCoef.reduce((t, v, a) => t + (inTerm.has(a) ? 0 : v), 0) + dfFrailty;
    return { coefficients: dfCoef, terms, frailty: dfFrailty, total };
  }

  // SEs and R's df at a penalised fit with penalty curvature `pen` (diagonal over the clusters); null
  // when a matrix is not positive definite. `trH` = sum_k (Hs^-1)_kk, the sparse trace over the w block.
  function penalisedSE(S, result, pen, mode, warnings) {
    const { p, G } = S;
    // sparse inverse Hs^-1 (R's default for more than 5 clusters) by the Schur complement: beta block
    // Sci; w-beta block Wb[k] = -Sci B_k / D_k; w-w block D^-1 + D^-1 B Sci B' D^-1
    const sp = sparseParts(S, result.ev), sc = schur(S, sp, pen);
    if (!sc) return null;
    const { Dk, Sci } = sc;
    const SB = sp.B.map((bk) => mulVec(Sci, bk));             // Sci B_k
    const Wb = SB.map((v, k) => v.map((x) => -x / Dk[k]));
    const seSparse = [], se2Sparse = [];
    for (let a = 0; a < p; a++) {
      seSparse.push(Math.sqrt(Sci[a][a]));
      // (Hs^-1 (Hs - P) Hs^-1)_aa = (Hs^-1)_aa - sum_k P_k (Hs^-1)_{k,a}^2
      let v2 = Sci[a][a];
      for (let k = 0; k < G; k++) v2 -= pen[k] * Wb[k][a] ** 2;
      se2Sparse.push(Math.sqrt(v2));
    }
    // R's degrees of freedom (survival 3.5 coxpenal.df with sparse frailty; matched to R's printed df):
    // per coefficient var2_aa / var_aa, var = Hs^-1 and var2 = Hs^-1 (Hs - P) Hs^-1; the frailty term
    // the trace of Hs^-1 (Hs - P) over the w columns, sum_k (1 - P_k (Hs^-1)_kk), with
    // (Hs^-1)_kk = 1 / D_k + B_k' Sci B_k / D_k^2
    let dfCoef = seSparse.map((v, a) => (se2Sparse[a] / v) ** 2);
    let dfFrailty = 0;
    for (let k = 0; k < G; k++) dfFrailty += 1 - pen[k] * (1 / Dk[k] + sp.B[k].reduce((s, v, a) => s + v * SB[k][a], 0) / (Dk[k] * Dk[k]));
    let dfTotal = dfCoef.reduce((s, v) => s + v, 0) + dfFrailty;
    let se = null, se2 = null, HiKept = null;
    if (mode === 'dense') {
      const H = result.ev.I.map((row) => row.slice());
      for (let k = 0; k < G; k++) H[p + k][p + k] += pen[k];
      const Hi = spdInverse(H);
      if (!Hi) return null;
      HiKept = Hi;
      se = []; se2 = [];
      for (let a = 0; a < p; a++) {
        se.push(Math.sqrt(Hi[a][a]));
        const h = Hi[a], Ih = mulVec(result.ev.I, h);   // (H^-1 I H^-1)_aa
        se2.push(Math.sqrt(h.reduce((s, v, k) => s + v * Ih[k], 0)));
      }
      // 5 clusters or fewer: R's coxph treats the frailty as dense (frailty()'s sparse = nclass > 5), so its df come
      // from the full inverse: se2^2 / se^2 per coefficient, G - sum_k P_k (H^-1)_kk for the frailty
      // (verify-out-edge2/frailty-g5.R)
      if (G <= 5) {
        dfCoef = se.map((v, a) => (se2[a] / v) ** 2);
        dfFrailty = 0; for (let k = 0; k < G; k++) dfFrailty += 1 - pen[k] * Hi[p + k][p + k];
        dfTotal = dfCoef.reduce((s, v) => s + v, 0) + dfFrailty;
      }
    } else {
      // full information without forming it: x = (I + P)^-1 e_a by preconditioned CG; se_a^2 = x_a,
      // se2_a^2 = x' I x = x' (I + P) x - x' P x = x_a - sum_k P_k x_k^2
      const pre = sparseSolver(S, sp, pen);
      se = []; se2 = [];
      let seLoose = false;
      for (let a = 0; a < p && se; a++) {
        const e = zeros(p + G); e[a] = 1;
        const cg = pre && pcg(S, result.ev, pen, e, pre);
        if (!cg) { se = null; se2 = null; break; }
        if (cg.iterations >= 200) seLoose = true;   // CG stopped at a residual between 1e-13 and 1e-8
        let v2 = cg.x[a];
        for (let k = 0; k < G; k++) v2 -= pen[k] * cg.x[p + k] ** 2;
        se.push(Math.sqrt(cg.x[a])); se2.push(Math.sqrt(v2));
      }
      if (seLoose) warnings.push('se-cg-loose');
    }
    const trH = dfFrailtyTrace(S, sp, SB, Dk);
    // R's df of a term of several columns J (a factor given as dummies; coxpenal.df): trace(var[J,J]^-1 var2[J,J]),
    // from the full inverse when `dense` (5 clusters or fewer, as above), else from the sparse one. One column: var2 / var.
    const termDf = (J, dense) => {
      const full = dense && HiKept, IH = full ? J.map((a) => mulVec(result.ev.I, HiKept[a])) : null;
      const V = J.map((a) => J.map((b) => (full ? HiKept[a][b] : Sci[a][b])));
      const V2 = J.map((a, x) => J.map((b, y) => {
        if (full) return HiKept[a].reduce((t, v, k) => t + v * IH[y][k], 0);
        let v = Sci[a][b]; for (let k = 0; k < G; k++) v -= pen[k] * Wb[k][a] * Wb[k][b]; return v;
      }));
      const Vi = spdInverse(V);
      return Vi ? J.reduce((t, _, x) => t + J.reduce((u, __, y) => u + Vi[x][y] * V2[y][x], 0), 0) : NaN;
    };
    return { se, se2, seSparse, se2Sparse, dfCoef, dfFrailty, dfTotal, trH, termDf };
  }
  const dfFrailtyTrace = (S, sp, SB, Dk) => { let t = 0; for (let k = 0; k < S.G; k++) t += 1 / Dk[k] + sp.B[k].reduce((s, v, a) => s + v * SB[k][a], 0) / (Dk[k] * Dk[k]); return t; };

  // Log-normal frailty: w_g ~ N(0, theta), the penalty sum_g w_g^2 / (2 theta) (R survival
  // frailty(x, distribution = 'gaussian')). For a fixed theta the fit is the penalised partial likelihood
  // as for gamma; theta is chosen by
  // - 'reml' (R's default): theta = (sum_g w_g^2 + trH) / G, trH the trace of the w block of the inverse
  //   penalised information (McGilchrist 1993; Therneau, Grambsch and Pankratz 2003, sec. 3.2), the
  //   sparse inverse Hs^-1 for more than 5 clusters and the full one otherwise, as R. Root of
  //   g(theta) = (sum w^2 + trH) / (G theta) - 1 by bracketing on the grid (the first sign change from
  //   + to -) and the Illinois method on log theta; g <= 0 already at theta = 1e-4 gives theta = 0.
  // - 'aic': theta maximises PL(beta, w) - df_frailty (R's criterion, the `aic` column of its history;
  //   df_frailty = G - trH / theta).
  // - 'ml' (coxme's default): theta maximises the Laplace approximation of the integrated partial
  //   likelihood, PL(beta, w) - w'w / (2 theta) - 1/2 log det(theta I_ww + 1), I_ww the unpenalised
  //   information over the w (full, dense; built column by column with hessVec in the sparse mode),
  //   at most MAX_ML clusters (500 of 3 rows: 13 s measured; 1,000: 49 s). Its value is `logLikIntegrated`;
  //   the test of theta = 0 is as for gamma, on this likelihood; no profile limits yet (`thetaInterval` null).
  // - 'fixed' (option `theta`): no search, as R frailty(theta =) and coxme(vfixed =).
  // 'aic' and 'ml': grid, golden section to 1e-6 on log theta, then the secant method on a five-point
  // central-difference slope (h = 5e-3) to a step below 1e-11, kept inside the bracket and when the criterion
  // does not fall (else golden section on to 1e-9).
  function fitGaussian(S, cox, base, { mode, method, level, z, thetaMax, theta: thetaFixed }) {
    // 5 clusters or fewer: R's non-sparse trace and df need the full matrix, so the dense solver
    // whatever was asked (at most p + 5 columns)
    if (S.G <= 5) mode = 'dense';
    const { p, G } = S, L0 = cox.logLik, fullTrace = G <= 5;
    if (method === 'ml' && G > MAX_ML) return { ok: false, reason: 'too-many-clusters', ...base };
    const ssq = (w) => w.reduce((s, v) => s + v * v, 0);
    const measure = (r) => {
      const pd = new Array(G).fill(r.nu), sp = sparseParts(S, r.ev), sc = schur(S, sp, pd);
      if (!sc) return false;
      let trH;
      if (fullTrace) {
        const H = r.ev.I.map((row) => row.slice());
        for (let k = 0; k < G; k++) H[p + k][p + k] += r.nu;
        const Hi = spdInverse(H); if (!Hi) return false;
        trH = 0; for (let k = 0; k < G; k++) trH += Hi[p + k][p + k];
      } else trH = dfFrailtyTrace(S, sp, sp.B.map((bk) => mulVec(sc.Sci, bk)), sc.Dk);
      r.trH = trH; r.dfFrailty = G - trH * r.nu;
      if (method === 'reml' || method === 'fixed') r.crit = (ssq(r.w) + trH) / (G * r.theta) - 1;
      else if (method === 'aic') r.crit = r.ev.ll - r.dfFrailty;
      else {
        const Iww = zeros2(G);
        if (mode === 'dense') for (let k = 0; k < G; k++) for (let h = 0; h < G; h++) Iww[k][h] = r.ev.I[p + k][p + h];
        else for (let k = 0; k < G; k++) { const e = zeros(p + G); e[p + k] = 1; const col = hessVec(S, r.ev, null, e); for (let h = 0; h < G; h++) Iww[h][k] = col[p + h]; }
        const M = Iww.map((row, k) => row.map((v, h) => (r.theta * (v + Iww[h][k])) / 2 + (k === h ? 1 : 0)));
        let c; try { c = la.cholesky(M); } catch { return false; }
        if (!c.ok) return false;
        let ld = 0; for (let k = 0; k < G; k++) ld += 2 * Math.log(c.L[k][k]);
        r.crit = r.il = r.ev.ll - ssq(r.w) * r.nu / 2 - ld / 2;
      }
      return Number.isFinite(r.crit);
    };
    const cache = new Map();
    let warm = { beta: cox.coefficients, w: zeros(G) };
    const at = (s) => {
      if (cache.has(s)) return cache.get(s);
      let r = penalised(S, Math.exp(s), warm.beta, warm.w, mode, 'gaussian');
      if (!r.ok) r = penalised(S, Math.exp(s), cox.coefficients, zeros(G), mode, 'gaussian');
      if (r.ok && !measure(r)) r = { ok: false, reason: 'rank-lost' };
      cache.set(s, r);
      if (r.ok) warm = r;
      return r;
    };
    const grid = method === 'fixed' ? [] : GRID.filter((t) => t < thetaMax).concat([thetaMax]).map(Math.log);
    const vals = [];
    let failed = null;
    for (const s of grid) { const r = at(s); if (!r.ok) { failed = r.reason; break; } vals.push(r.crit); }
    if (failed && vals.length < 2) return { ok: false, reason: failed, ...base };
    if (failed) grid.length = vals.length;
    let result = null;
    if (method === 'fixed') {
      result = penalised(S, thetaFixed, cox.coefficients, zeros(G), mode, 'gaussian');   // theta exactly as given
      if (result.ok && !measure(result)) result = { ok: false, reason: 'rank-lost' };
      if (!result.ok) return { ok: false, reason: result.reason, ...base };
    } else if (method === 'reml') {
      const k = vals.findIndex((v) => v <= 0);
      if (k === -1) return { ok: false, reason: failed ?? 'theta-unbounded', ...base };
      if (k > 0) {
        let a = grid[k - 1], fa = vals[k - 1], b = grid[k], fb = vals[k], side = 0, rb = at(b);
        if (fb === 0) result = rb;
        for (let it = 0; it < 200 && !result; it++) {
          const c = (a * fb - b * fa) / (fb - fa), rc = at(c);
          if (!rc.ok) return { ok: false, reason: rc.reason, ...base };
          const fc = rc.crit;
          if (Math.abs(fc) <= 1e-13 || Math.abs(b - a) <= 1e-12) { result = rc; break; }
          if (fc * fb < 0) { a = b; fa = fb; side = 0; } else { if (side === -1) fa /= 2; side = -1; }
          b = c; fb = fc; rb = rc;
        }
        if (!result) return { ok: false, reason: 'not-converged', ...base };
      }
    } else {
      let best = 0; vals.forEach((v, k) => { if (v > vals[best]) best = k; });
      if (best === grid.length - 1) return { ok: false, reason: failed ?? 'theta-unbounded', ...base };
      if (!(best === 0 && vals[0] <= L0)) {
        let a = best === 0 ? Math.log(1e-9) : grid[best - 1], c = grid[best + 1];
        const gr = (Math.sqrt(5) - 1) / 2;
        let x1 = c - gr * (c - a), x2 = a + gr * (c - a), f1 = at(x1), f2 = at(x2), failure = null;
        const goldenTo = (tol) => {
          while (c - a > tol) {
            if (!f1.ok || !f2.ok) { failure = (f1.ok ? f2 : f1).reason; return; }
            if (f1.crit >= f2.crit) { c = x2; x2 = x1; f2 = f1; x1 = c - gr * (c - a); f1 = at(x1); }
            else { a = x1; x1 = x2; f1 = f2; x2 = a + gr * (c - a); f2 = at(x2); }
          }
        };
        goldenTo(1e-6);
        if (failure) return { ok: false, reason: failure, ...base };
        result = f1.crit >= f2.crit ? f1 : f2;
        if (!result.ok) return { ok: false, reason: result.reason, ...base };
        // five-point central difference: truncation h^4 f^(5) / 30, rounding about 1e-13 |f| / h
        const h = 5e-3, slope = (s) => {
          const f = [-2, -1, 1, 2].map((k) => at(s + k * h));
          return f.every((r) => r.ok) ? (f[0].crit - 8 * f[1].crit + 8 * f[2].crit - f[3].crit) / (12 * h) : NaN;
        };
        let s0 = Math.log(result.theta), g0 = slope(s0), s1 = s0 + 1e-5, g1 = slope(s1), refined = null;
        for (let it = 0; it < 30 && Number.isFinite(g0) && Number.isFinite(g1) && g1 !== g0; it++) {
          const s2 = s1 - g1 * (s1 - s0) / (g1 - g0);
          if (!(s2 > a - 1e-6 && s2 < c + 1e-6)) break;
          s0 = s1; g0 = g1; s1 = s2; g1 = slope(s2);
          if (Math.abs(s1 - s0) < 1e-11) { const r2 = at(s1); if (r2.ok) refined = r2; break; }
        }
        if (refined && refined.crit >= result.crit - 1e-12 * Math.abs(result.crit)) result = refined;
        else {
          goldenTo(1e-9);
          if (failure) return { ok: false, reason: failure, ...base };
          result = f1.crit >= f2.crit ? f1 : f2;
          if (!result.ok) return { ok: false, reason: result.reason, ...base };
        }
        if (method === 'ml' && result.crit <= L0) result = null;
        if (method === 'aic' && result.crit <= L0) result = null;   // theta = 0: PL = Cox, df_frailty = 0
      }
    }
    const warnings = G < FEW_CLUSTERS ? ['few-clusters'] : [];
    if (S.weighted && !S.wt.every(Number.isInteger)) warnings.push('weights-not-whole');
    const methodName = { reml: 'REML (R coxph frailty gaussian default)', aic: 'AIC (R coxph frailty gaussian, method aic)', ml: 'Laplace ML (coxme default)', fixed: 'fixed theta (R theta =, coxme vfixed)' }[method];
    const ml = method === 'ml';
    const testML = (il) => { const stat = Math.max(0, 2 * (il - L0)); return { statistic: stat, df: 1, p: stat > 0 ? 0.5 * dist.chi2Sf(stat, 1) : 1, mixture: 'half chi2(0) + half chi2(1)' }; };
    if (!result) {
      return {
        ok: true, ...base, method: methodName, level, warnings, boundary: true, theta: 0, frailty: zeros(G), solver: mode, thetaInterval: null,
        coefficients: cox.coefficients, hr: cox.hr, se: cox.se, seSparse: cox.se, se2: cox.se, se2Sparse: cox.se,
        z: cox.z, p: cox.p, lower: cox.lower, upper: cox.upper,
        logLikIntegrated: ml ? L0 : null, logLikCox: L0, logLikPenalised: L0,
        test: ml ? testML(L0) : null,
      };
    }
    const pen = new Array(G).fill(result.nu);
    const ps = penalisedSE(S, result, pen, mode, warnings);
    if (!ps) return { ok: false, reason: 'rank-lost', ...base };
    const { se, se2, seSparse, se2Sparse } = ps;
    let { dfCoef, dfFrailty, dfTotal } = ps;
    if (fullTrace) {
      // 5 clusters or fewer: R's non-sparse df, from the full inverse (matched to R): coefficients
      // var2_aa / var_aa, frailty G - trH / theta with trH the trace of the full inverse's w block
      dfCoef = se.map((v, a) => (se2[a] / v) ** 2); dfFrailty = G - result.trH * result.nu;
      dfTotal = dfCoef.reduce((t, v) => t + v, 0) + dfFrailty;
    }
    const dfR = dfReport(S, ps, dfCoef, dfFrailty, fullTrace && mode === 'dense');
    if (S.terms) dfTotal = dfR.total;
    const seUsed = se ?? seSparse, beta = result.beta, ll = result.ev.ll;
    const llNull = evaluate(S, zeros(p), zeros(G), 'sparse').ll, lrR = 2 * (ll - llNull);
    return {
      ok: true, ...base, method: methodName, level, warnings, boundary: false, theta: result.theta, frailty: result.w, solver: mode, thetaInterval: null,
      coefficients: beta, hr: beta.map(Math.exp), se, seSparse, se2, se2Sparse, seUsed: se ? 'full' : 'sparse',
      z: beta.map((b, a) => b / seUsed[a]), p: beta.map((b, a) => 2 * dist.normSf(Math.abs(b / seUsed[a]))),
      lower: beta.map((b, a) => Math.exp(b - z * seUsed[a])), upper: beta.map((b, a) => Math.exp(b + z * seUsed[a])),
      logLikIntegrated: ml ? result.il : null, logLikCox: L0, logLikPenalised: ll - ssq(result.w) * result.nu / 2,
      test: ml ? testML(result.il) : null, trace: { value: result.trH, form: fullTrace ? 'full' : 'sparse' },
      df: S.terms ? dfR : { coefficients: dfCoef, frailty: dfFrailty, total: dfTotal },
      logLikR: ll, aicR: -2 * ll + 2 * dfTotal,
      testR: { statistic: lrR, df: dfTotal, p: dist.chi2Sf(lrR, dfTotal), note: 'R print.coxph.penal likelihood-ratio test; not the test of theta = 0' },
      iterations: result.iterations,
    };
  }

  function fit(data, { ties = 'efron', level = 0.95, thetaMax = 1e4, solver = 'auto', profile = true, distribution = 'gamma', method, theta, terms } = {}) {
    if (!data || typeof data !== 'object') bad('data must be an object of columns');
    if (!Array.isArray(data.cluster)) bad('cluster is missing');
    if (!data.x || Object.keys(data.x).length === 0) bad('x needs at least one column');
    if (!(Number.isFinite(thetaMax) && thetaMax >= 0.01)) bad('thetaMax must be a finite number of at least 0.01');
    if (!['auto', 'dense', 'sparse'].includes(solver)) bad("solver must be 'auto', 'dense' or 'sparse'");
    if (!['gamma', 'gaussian'].includes(distribution)) bad("distribution must be 'gamma' or 'gaussian'");
    if (distribution === 'gamma' && method != null) bad('method applies to the gaussian distribution only');
    if (distribution === 'gamma' && theta != null) bad('a fixed theta applies to the gaussian distribution only');
    if (distribution === 'gaussian') {
      method ??= theta != null ? 'fixed' : 'reml';
      if (!['reml', 'aic', 'ml', 'fixed'].includes(method)) bad("method must be 'reml', 'aic', 'ml' or 'fixed'");
      if ((method === 'fixed') !== (theta != null)) bad("a fixed theta goes with method 'fixed'");
      if (theta != null && !(Number.isFinite(theta) && theta > 0)) bad('theta must be a finite number above 0');
    }
    const z = zOf(level);
    const { cluster, weights, ...rest } = data;
    const cox0 = sv.cox(rest, { ties, level });  // checks the rows (TypeError on bad input) and gives theta = 0
    const n = (data.time ?? data.stop).length;
    if (cluster.length !== n) bad('cluster must have one value per row');
    for (const v of cluster) if (v == null || (typeof v === 'number' && Number.isNaN(v))) bad('cluster has a missing value');
    if (weights != null) {
      if (!Array.isArray(weights) || weights.length !== n) bad('weights must have one value per row');
      for (const v of weights) if (!(typeof v === 'number' && Number.isFinite(v) && v > 0)) bad('weights must be finite numbers above 0');
    }
    const S = prepare(data, ties);
    if (terms != null) {
      // terms: { label: [names of the columns of x that make up one term] }, e.g. the dummies of one factor
      if (typeof terms !== 'object' || Array.isArray(terms)) bad('terms must be an object of column-name lists');
      const seen = new Set();
      S.terms = Object.entries(terms).map(([term, cols]) => {
        if (!Array.isArray(cols) || cols.length === 0) bad('terms.' + term + ' must list at least one column of x');
        return { term, cols: cols.map((nm) => { const a = S.names.indexOf(nm); if (a < 0 || seen.has(a)) bad('terms.' + term + ': "' + nm + '" is not a column of x, or is in two terms'); seen.add(a); return a; }) };
      });
    }
    const base = { ties, distribution, n: S.n, nEvents: S.d.reduce((s, v) => s + v, 0), G: S.G, names: S.names, clusters: S.levels, weighted: S.weighted, weightedTies: S.weighted && S.efron ? 'efron-mean-death-weight' : null };
    if (!cox0.ok) return { ok: false, reason: cox0.reason, columns: cox0.columns ?? null, diverging: cox0.diverging ?? null, ...base };
    if (S.G < MIN_CLUSTERS) return { ok: false, reason: 'too-few-clusters', ...base };
    if (S.G > MAX_CLUSTERS) return { ok: false, reason: 'too-many-clusters', ...base };
    const mode = solver === 'auto' ? (S.G > MAX_DENSE ? 'sparse' : 'dense') : solver;
    let cox = cox0;
    if (S.weighted) {
      const cw = coxWeighted(S);
      if (!cw.ok) return { ok: false, reason: cw.reason, ...base };
      const b = cw.coefficients;
      cox = { coefficients: b, se: cw.se, logLik: cw.logLik, hr: b.map(Math.exp), z: b.map((v, a) => v / cw.se[a]),
        p: b.map((v, a) => 2 * dist.normSf(Math.abs(v / cw.se[a]))),
        lower: b.map((v, a) => Math.exp(v - z * cw.se[a])), upper: b.map((v, a) => Math.exp(v + z * cw.se[a])) };
    }
    const L0 = cox.logLik;
    if (distribution === 'gaussian') return fitGaussian(S, cox, { ...base, distribution, method }, { mode, method, level, z, thetaMax, theta });

    // outer search over log theta, warm-starting each inner fit from the nearest one before it
    const cache = new Map();
    let warm = { beta: cox.coefficients, w: zeros(S.G) };
    const at = (s) => {
      if (cache.has(s)) return cache.get(s);
      let r = penalised(S, Math.exp(s), warm.beta, warm.w, mode);
      if (!r.ok) r = penalised(S, Math.exp(s), cox.coefficients, zeros(S.G), mode);
      cache.set(s, r);
      if (r.ok) warm = r;
      return r;
    };
    const grid = GRID.filter((t) => t < thetaMax).concat([thetaMax]).map(Math.log);
    const vals = [];
    // an inner fit that fails at a large theta ends the grid there; a failure at the first point refuses
    let failed = null;
    for (const s of grid) { const r = at(s); if (!r.ok) { failed = r.reason; break; } vals.push(r.il); }
    if (failed && vals.length < 2) return { ok: false, reason: failed, ...base };
    if (failed) grid.length = vals.length;
    let best = 0; vals.forEach((v, k) => { if (v > vals[best]) best = k; });
    if (best === grid.length - 1) return { ok: false, reason: failed ?? 'theta-unbounded', ...base };
    let result;
    if (best === 0 && vals[0] <= L0) {
      result = null; // boundary: no theta > 0 beats the Cox fit
    } else {
      // golden-section on [left, right] around the best grid point (left of the first is log 1e-9)
      let a = best === 0 ? Math.log(1e-9) : grid[best - 1], c = grid[best + 1];
      const gr = (Math.sqrt(5) - 1) / 2;
      let x1 = c - gr * (c - a), x2 = a + gr * (c - a), f1 = at(x1), f2 = at(x2), failure = null;
      const goldenTo = (tol) => {
        while (c - a > tol) {
          if (!f1.ok || !f2.ok) { failure = (f1.ok ? f2 : f1).reason; return; }
          if (f1.il >= f2.il) { c = x2; x2 = x1; f2 = f1; x1 = c - gr * (c - a); f1 = at(x1); }
          else { a = x1; x1 = x2; f1 = f2; x2 = a + gr * (c - a); f2 = at(x2); }
        }
      };
      // the golden section alone resolves theta only to about 1e-7 (IL is flat at its top); with whole
      // counts it stops at a bracket of 1e-3 and the secant method on the exact slope d IL / d log theta
      // finishes to |step| < 1e-12, kept only inside the bracket and when IL does not fall; otherwise
      // (or with non-whole weighted counts) the golden section goes on to 1e-7
      const refine = S.d.every(Number.isInteger);
      goldenTo(refine ? 1e-3 : 1e-7);
      if (failure) return { ok: false, reason: failure, ...base };
      result = f1.il >= f2.il ? f1 : f2;
      if (!result.ok) return { ok: false, reason: result.reason, ...base };
      let refined = null;
      if (refine) {
        const slope = (r) => r.theta * ilSlope(S, r, mode);
        let s0 = Math.log(result.theta), g0 = slope(result), s1 = s0 + 1e-5, r1 = at(s1), g1 = r1.ok ? slope(r1) : NaN;
        for (let it = 0; it < 20 && Number.isFinite(g0) && Number.isFinite(g1) && g1 !== g0; it++) {
          const s2 = s1 - g1 * (s1 - s0) / (g1 - g0);
          if (!(s2 > a - 1e-6 && s2 < c + 1e-6)) break;
          const r2 = at(s2); if (!r2.ok) break;
          s0 = s1; g0 = g1; s1 = s2; g1 = slope(r2);
          if (Math.abs(s1 - s0) < 1e-12) { refined = r2; break; }
        }
        if (refined && !(refined.il >= result.il - 1e-12 * Math.abs(result.il))) refined = null;
      }
      if (refined) result = refined;
      else if (refine) {
        goldenTo(1e-7);
        if (failure) return { ok: false, reason: failure, ...base };
        result = f1.il >= f2.il ? f1 : f2;
        if (!result.ok) return { ok: false, reason: result.reason, ...base };
      }
      if (result.il <= L0) result = null;
    }

    // Profile-likelihood limits for theta: the thetas with 2 (IL_max - IL(theta)) <= chi2_1(level)
    // (= z^2). IL(0) is the Cox log partial likelihood, so the lower limit is 0 when that is above the
    // cut. Each side: bracket, then the Illinois (modified regula falsi) method on log theta, to IL within
    // 1e-10 of the cut or a bracket of 1e-9.
    // The upper limit is null when IL is still above the cut at thetaMax.
    const thetaInterval = profile ? profileLimits(result ? result.il : L0, result ? Math.log(result.theta) : null) : null;
    // theta = 0 lies on the boundary, where the likelihood-ratio statistic is the half-and-half mixture
    // of chi-squared 0 and 1 (Self and Liang 1987; the `test` below). Inverting that test, 0 is in the
    // set only when 2 (IL_max - IL(0)) <= the mixture's cut, chi2_1 at 1 - 2 (1 - level) = z_level^2
    // (2.706 at 95 %), so the set agrees with `test` at 1 - level. Between that cut and chi2_1(level)
    // (3.841) `lower` is 0 but 0 itself is excluded: the set is (0, upper], `includesZero: false`.
    if (thetaInterval) {
      const stat0 = Math.max(0, 2 * ((result ? result.il : L0) - L0)), zc = level > 0.5 ? dist.normInv(level) ** 2 : 0;
      Object.assign(thetaInterval, { includesZero: stat0 <= zc, zeroStatistic: stat0, zeroCut: zc });
    }
    function profileLimits(top, sHat) {
      const cut = top - z * z / 2, f = (s) => { const r = at(s); return r.ok ? r.il - cut : NaN; };
      const root = (a, fa, b, fb) => {
        let side = 0;
        for (let it = 0; it < 200 && Math.abs(b - a) > 1e-9; it++) {
          const c = (a * fb - b * fa) / (fb - fa), fc = f(c);
          if (!Number.isFinite(fc)) return null;
          if (Math.abs(fc) <= 1e-10) return c;   // IL within 1e-10 of the cut
          if (fc * fb < 0) { a = b; fa = fb; side = 0; }
          else { fa = side === -1 ? fa / 2 : fa; side = -1; }
          b = c; fb = fc;
        }
        // the bracket is below 1e-9 on log theta (IL itself is resolved to about 1e-10 by the inner fits,
        // more loosely at many clusters): the end nearer the cut; else 200 steps without either: null
        if (Math.abs(b - a) <= 1e-9) return Math.abs(fa) <= Math.abs(fb) ? a : b;
        return null;   // the caller reports 'not-converged'
      };
      const out = { level, lower: 0, upper: null, method: 'profile likelihood, chi-squared 1 df', reason: null };
      let s0 = sHat ?? Math.log(GRID[0]), f0 = sHat == null ? f(s0) : z * z / 2;
      if (sHat == null && !(f0 > 0)) { // boundary and IL already below the cut at the first grid point
        let lo = Math.log(1e-9), flo = f(lo);
        if (!(flo > 0)) return { ...out, upper: 0 };
        const r = root(lo, flo, s0, f0); return { ...out, upper: r == null ? null : Math.exp(r), reason: r == null ? 'not-converged' : null };
      }
      if (sHat != null && L0 < cut) {
        // below theta-hat: step down by factors of 10 until IL drops below the cut (IL(0) = L0 < cut)
        let s = s0, fs = f0, lo = null, flo;
        for (let k = 0; k < 12; k++) { const t = s - Math.log(10); const ft = f(t); if (!Number.isFinite(ft)) break; if (ft < 0) { lo = t; flo = ft; break; } s = t; fs = ft; }
        if (lo == null) { out.lower = null; out.reason = 'lower-not-found'; }
        else { const r = root(lo, flo, s, fs); out.lower = r == null ? null : Math.exp(r); if (r == null) out.reason = 'not-converged'; }
      }
      // above theta-hat: double until IL drops below the cut, up to thetaMax
      let s = s0, fs = f0, hi = null, fhi;
      while (s < Math.log(thetaMax)) {
        const t = Math.min(s + Math.LN2, Math.log(thetaMax)), ft = f(t);
        if (!Number.isFinite(ft)) break;
        if (ft < 0) { hi = t; fhi = ft; break; }
        s = t; fs = ft;
      }
      if (hi == null) return { ...out, reason: out.reason ?? 'upper-not-found' };
      const r = root(s, fs, hi, fhi);
      return { ...out, upper: r == null ? null : Math.exp(r), reason: r == null ? 'not-converged' : out.reason };
    }

    const warnings = S.G < FEW_CLUSTERS ? ['few-clusters'] : [];
    // non-whole weights: the frequency definition is extended through lgamma (a convention, not replication)
    if (S.weighted && !S.wt.every(Number.isInteger)) warnings.push('weights-not-whole');
    if (!result) {
      return {
        ok: true, ...base, level, warnings, boundary: true, theta: 0, frailty: zeros(S.G), solver: mode, thetaInterval,
        coefficients: cox.coefficients, hr: cox.hr, se: cox.se, seSparse: cox.se, se2: cox.se, se2Sparse: cox.se,
        z: cox.z, p: cox.p, lower: cox.lower, upper: cox.upper,
        logLikIntegrated: L0, logLikCox: L0, logLikPenalised: L0,
        test: { statistic: 0, df: 1, p: 1, mixture: 'half chi2(0) + half chi2(1)' },
      };
    }
    const { p, G } = S, nu = result.nu, pen = result.w.map((v) => nu * Math.exp(v));
    const ps = penalisedSE(S, result, pen, mode, warnings);
    if (!ps) return { ok: false, reason: 'rank-lost', ...base };
    const { se, se2, seSparse, se2Sparse, dfCoef, dfFrailty } = ps;
    const dfR = dfReport(S, ps, dfCoef, dfFrailty, G <= 5 && mode === 'dense'), dfTotal = S.terms ? dfR.total : ps.dfTotal;
    const seUsed = se ?? seSparse;
    const beta = result.beta, stat = Math.max(0, 2 * (result.il - L0));
    const ll = result.ev.ll, llNull = evaluate(S, zeros(p), zeros(G), 'sparse').ll, lrR = 2 * (ll - llNull);
    return {
      ok: true, ...base, level, warnings, boundary: false, theta: result.theta, frailty: result.w, solver: mode, thetaInterval,
      coefficients: beta, hr: beta.map(Math.exp), se, seSparse, se2, se2Sparse, seUsed: se ? 'full' : 'sparse',
      z: beta.map((b, a) => b / seUsed[a]), p: beta.map((b, a) => 2 * dist.normSf(Math.abs(b / seUsed[a]))),
      lower: beta.map((b, a) => Math.exp(b - z * seUsed[a])), upper: beta.map((b, a) => Math.exp(b + z * seUsed[a])),
      logLikIntegrated: result.il, logLikCox: L0, logLikPenalised: ll - nu * result.w.reduce((s, v) => s + Math.expm1(v) - v, 0),
      test: { statistic: stat, df: 1, p: stat > 0 ? 0.5 * dist.chi2Sf(stat, 1) : 1, mixture: 'half chi2(0) + half chi2(1)' },
      // R's reporting (survival 3.5): logLik() is the partial likelihood at the penalised fit without
      // the penalty, with df the sum of the df; AIC = -2 logLik + 2 df; its printed likelihood-ratio
      // test compares that logLik with the null model (beta = 0, w = 0) on the same df
      df: S.terms ? dfR : { coefficients: dfCoef, frailty: dfFrailty, total: dfTotal },
      logLikR: ll, aicR: -2 * ll + 2 * dfTotal,
      testR: { statistic: lrR, df: dfTotal, p: dist.chi2Sf(lrR, dfTotal), note: 'R print.coxph.penal likelihood-ratio test; not the test of theta = 0' },
      iterations: result.iterations,
    };
  }
  return { fit, _internal: { prepare, evaluate, penalised, lgamma, gammaTerm, hessVec: (S, ev, w, nu, v) => hessVec(S, ev, gammaPd(w, nu), v), ilSlope } };
}
