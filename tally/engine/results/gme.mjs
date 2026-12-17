// Tally engine, results: generalised maximum-entropy (GME) linear regression (catalogue row 8.35, second part; on request).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Golan, Judge and Miller (1996) Maximum Entropy Econometrics, ch. 6
// (the GME linear model, its dual and the asymptotic variance), and Pukelsheim (1994) Am Stat 48:88-91 (the three-sigma rule for
// the error support); formulas only.
//   y = X beta + e (X with an intercept first). beta_k = sum_m z_km p_km, e_i = sum_j v_j w_ij, probabilities p, w chosen to
//   maximise -sum p ln p - sum w ln w subject to the n data equations. Supports: z_k = c_k (-1, ..., 1) with M equally spaced
//   points (M = 3 or 5), c_k the half-width stated in the plan for each coefficient (option support, by column name and
//   'intercept'); v = s k (-1, 0, 1), s the SD of y (n - 1), k = 3 (three-sigma rule; option errorSigma).
//   Solved by the dual (Golan et al. 6.3): minimise over lambda in R^n  lambda'y + sum_k ln sum_m exp(-z_km x_k'lambda)
//   + sum_i ln sum_j exp(-v_j lambda_i); p_km is proportional to exp(-z_km x_k'lambda), w_ij to exp(-v_j lambda_i). Newton steps,
//   the Hessian X diag(var_k) X' + diag(var_i) inverted by the Woodbury identity, step halving.
//   Variance (Golan et al. 6.5): Var(beta) = (sigma2 / psi^2) (X'X)^-1, sigma2 = mean(lambda_i^2),
//   psi = mean over i of 1 / var_i (var_i the variance of the error support under w_i). Wald z and normal limits.
//   Normalised entropy S_k = -sum_m p_km ln p_km / ln M (1: no information beyond the support), S = mean of S_k, R* = 1 - S.
// Input { y, x: { name: numbers } }. Options: support { name: c, intercept: c } (required, every column and the intercept;
//   c > 0); points 3 | 5 (default 5); errorSigma (1 to 10, default 3); level (0.5, 1), default 0.95.
//   Supports chosen from the data (cross-validation, as GCEstim) are not built: the plan states them.
// Refusals { ok: false, analysis: 'gme_regression', reason }: numbers() reasons (with column), lengths_differ, bad_column_name,
//   too_many_columns (above 30), too_few_rows (below columns + 4), no_spread (y or a column constant, with column),
//   aliased_columns, support_needed (with column), bad_support, bad_points, bad_error_sigma, bad_level, too_large (before any
//   work: rows x (columns + 1)^2 above 5e6, or rows x (columns + 4) x 6 above the evaluation budget 8e6, i.e. room for fewer
//   than about 6 evaluations of the dual; one column: above about 266 000 rows), too_much_work (the evaluation budget ran out
//   during the fit, at most 25 Newton steps), not_converged_near_support_end (stopped with a coefficient or an error near
//   the end of its support), not_converged, support_too_wide_for_precision (with term).
// Precision bound: a fit is refused when the rounding error of a coefficient may exceed 1e-4 of its natural scale,
//   sd(y) / sd(x_k) (sd(y) for the intercept), not 1e-4 of the estimate itself; the bound adds the worst cases, so it is
//   conservative (the accepted answers were within 4.2e-5 of scale on 293 checked fits).
// Warning precision_limited_by_wide_support: the gradient could only be brought to its rounding floor (fix 1), above
//   1e-5 x sd(y) x sqrt(n); the estimates then carry about that error divided by the size of the columns.
import { refuse, numbers, plain, mean, sd } from './sbkit.mjs';
import { nearConstant } from './zerotest.mjs';
import { spdInverse, chol, cholSolve, guard, badLabel } from './sb21kit.mjs';

// work: one Newton step costs about rows x (columns + 1)^2 (plus rows x points for the probabilities); at most MAX_IT steps
const ID = 'gme_regression', MAX_WORK = 5e6, MAX_IT = 25, EPS = Number.EPSILON, EVAL_BUDGET = 8e6;
// log of sum exp(-s z_m) with the probabilities and the first two moments of z under them
function softmax(z, s) {
  let mx = -Infinity; for (const v of z) mx = Math.max(mx, -s * v);
  let t = 0; const e = z.map(v => { const w = Math.exp(-s * v - mx); t += w; return w; });
  const p = e.map(w => w / t); let m1 = 0, m2 = 0; z.forEach((v, j) => { m1 += p[j] * v; m2 += p[j] * v * v; });
  return { lse: mx + Math.log(t), p, mean: m1, var: Math.max(m2 - m1 * m1, 0) };
}
export function createGme({ dist }) {
  function gme(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const M = o.points === undefined ? 5 : o.points, ks = o.errorSigma === undefined ? 3 : o.errorSigma, level = o.level === undefined ? 0.95 : o.level;
    if (M !== 3 && M !== 5) return refuse(ID, 'bad_points');
    if (!(typeof ks === 'number' && ks >= 1 && ks <= 10)) return refuse(ID, 'bad_error_sigma');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const yv = numbers(q.y); if (yv.reason) return refuse(ID, yv.reason, { column: 'y' });
    const y = yv.values, n = y.length;
    if (!plain(q.x)) return refuse(ID, 'values_missing', { column: 'x' });
    const names = Object.keys(q.x);
    if (names.length > 30) return refuse(ID, 'too_many_columns');
    const cols = [];
    for (const k of names) {
      if (badLabel(k) || k === 'intercept') return refuse(ID, 'bad_column_name');
      const v = numbers(q.x[k]); if (v.reason) return refuse(ID, v.reason, { column: k });
      if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: k });
      if (nearConstant(v.values)) return refuse(ID, 'no_spread', { column: k });
      cols.push(v.values);
    }
    const K = cols.length + 1, terms = ['intercept', ...names];
    if (n < K + 3) return refuse(ID, 'too_few_rows');
    if (nearConstant(y)) return refuse(ID, 'no_spread', { column: 'y' });
    if (n * K * K > MAX_WORK) return refuse(ID, 'too_large');
    // safety fix (round 3, 9 Dec 2026): refuse before any work when the evaluation budget leaves room for fewer than about
    // 6 evaluations of the dual (n 7e5, one column, support 10 was refused as not_converged after 1 s)
    if (n * (K + 3) * 6 > EVAL_BUDGET) return refuse(ID, 'too_large');
    if (!plain(o.support)) return refuse(ID, 'support_needed', { column: 'intercept' });
    for (const k of Object.keys(o.support)) if (!terms.includes(k)) return refuse(ID, 'bad_support', { column: String(k).slice(0, 80) });
    const c = [];
    for (const t of terms) {
      const v = o.support[t];
      if (v === undefined) return refuse(ID, 'support_needed', { column: t });
      if (!(typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e100)) return refuse(ID, 'bad_support', { column: t });
      c.push(v);
    }
    const X = Array.from({ length: n }, (_, i) => [1, ...cols.map(col => col[i])]);
    const XtX = Array.from({ length: K }, (_, a) => Array.from({ length: K }, (_, b) => { let s = 0; for (const r of X) s += r[a] * r[b]; return s; }));
    const XtXi = spdInverse(XtX);
    if (!XtXi) return refuse(ID, 'aliased_columns');
    const grid = Array.from({ length: M }, (_, m) => -1 + 2 * m / (M - 1));
    const Z = c.map(ck => grid.map(g => ck * g)), sy = sd(y), V = [-ks * sy, 0, ks * sy];
    // dual objective, gradient and the pieces of the Hessian at lambda
    const at = lam => {
      const s = new Array(K).fill(0);
      for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) s[k] += X[i][k] * lam[i];
      let obj = 0; for (let i = 0; i < n; i++) obj += lam[i] * y[i];
      const P = s.map((sk, k) => softmax(Z[k], sk)), W = lam.map(l => softmax(V, l));
      for (const pk of P) obj += pk.lse; for (const wi of W) obj += wi.lse;
      const beta = P.map(pk => pk.mean), g = new Float64Array(n);
      for (let i = 0; i < n; i++) { let f = 0; for (let k = 0; k < K; k++) f += X[i][k] * beta[k]; g[i] = y[i] - f - W[i].mean; }
      return { obj, g, P, W, beta };
    };
    let lam = new Array(n).fill(0), cur = at(lam), it = 0, conv = false, prev = Infinity, evalWork = 0, outOfBudget = false;
    const tol = 1e-11 * Math.max(sy, 1e-300) * Math.sqrt(n), gnOf = e => Math.sqrt(e.g.reduce((t, v) => t + v * v, 0));
    // rounding floor of the gradient (fix 1, 9 Dec 2026): beta_k = sum_m z_km p_km reacts to s_k = x_k'lambda with slope var_k,
    // which is about c_k^2 / 2 for a wide support, and s_k is a sum of n terms that cancel at the maximum; so beta_k carries
    // a rounding error of about eps (var_k sum_i |x_ik lambda_i| + c_k), and the gradient cannot fall far below the norm of
    // X times those errors. Newton converges quadratically down to that floor, then wanders on it: once the gradient is below
    // the floor and a step no longer lowers it, the fit has converged as far as double precision allows.
    const floorOf = e => {
      const eb = e.P.map((pk, k) => { let a = 0; for (let i = 0; i < n; i++) a += Math.abs(X[i][k] * lam[i]); return EPS * (pk.var * a + c[k]); });
      let t = 0; for (let i = 0; i < n; i++) { let f = EPS * (Math.abs(y[i]) + ks * sy); for (let k = 0; k < K; k++) f += Math.abs(X[i][k]) * eb[k]; t += f * f; }
      return Math.sqrt(t);
    };
    for (; it < MAX_IT; it++) {
      const gn = gnOf(cur);
      if (gn < tol || (gn < floorOf(cur) && gn >= prev)) { conv = true; break; }
      prev = gn;
      // Newton direction d = -H^-1 g, H = Wd + X D X'; Woodbury with the K x K matrix D^-1 + X' Wd^-1 X
      const wd = cur.W.map(w => w.var), D = cur.P.map(pk => pk.var);
      if (wd.some(v => !(v > 0)) || D.some(v => !(v > 0))) break;
      const S = Array.from({ length: K }, (_, a) => Array.from({ length: K }, (_, b) => (a === b ? 1 / D[a] : 0)));
      const r = new Array(K).fill(0);
      for (let i = 0; i < n; i++) { const xi = X[i], wi = 1 / wd[i], gi = cur.g[i] * wi; for (let a = 0; a < K; a++) { r[a] += xi[a] * gi; for (let b = 0; b <= a; b++) S[a][b] += xi[a] * xi[b] * wi; } }
      for (let a = 0; a < K; a++) for (let b = 0; b < a; b++) S[b][a] = S[a][b];
      const Ls = chol(S); if (!Ls) break;
      const u = cholSolve(Ls, r), d = new Array(n);
      for (let i = 0; i < n; i++) { let xu = 0; for (let a = 0; a < K; a++) xu += X[i][a] * u[a]; d[i] = -(cur.g[i] - xu) / wd[i]; }
      let t = 1, next = null;
      for (let h = 0; h < 60; h++, t /= 2) {
        // manager fix (round 2 code review): a budget on dual evaluations, so a fit that does not converge stops in about 2 s
        // (n 200000, one column, support 1e12 ran 57 s through 25 steps of 60 halvings each)
        evalWork += n * (K + 3); if (evalWork > EVAL_BUDGET) { outOfBudget = true; break; }
        const cand = lam.map((v, i) => v + t * d[i]), e = at(cand);
        if (Number.isFinite(e.obj) && e.obj <= cur.obj + 1e-14 * Math.abs(cur.obj)) { next = { cand, e }; break; }
      }
      if (!next) break;
      lam = next.cand; cur = next.e;
    }
    const gn = gnOf(cur);
    if (!conv && !(gn < 1e3 * tol) && !(gn < floorOf(cur))) {
      // Manager fix (round 2 science, 9 Dec 2026): a coefficient or error near the end of its support after the step cap does
      // not prove the support infeasible (the edge can still hold a finite maximum), so the refusal says only that the fit
      // stopped near the support's end.
      // safety fix (round 3): a fit stopped by the evaluation budget is too_much_work, never not_converged
      if (outOfBudget) return refuse(ID, 'too_much_work');
      const pinned = cur.beta.some((b, k) => Math.abs(b) > (1 - 1e-4) * c[k]) || cur.W.some(w => Math.abs(w.mean) > (1 - 1e-4) * ks * sy);
      return refuse(ID, pinned ? 'not_converged_near_support_end' : 'not_converged');
    }
    {
      // Manager fix (round 2 science): the rounding floor bounds each coefficient's error by eb_k (see floorOf); a fit whose
      // bound exceeds 1e-4 of the coefficient's natural scale (sd(y) / sd(x_k), sd(y) for a constant column) is refused,
      // never returned with only a warning (very wide supports gave coefficients 4.5e-3 to 1e8 off).
      const lamAbs = k => { let a = 0; for (let i = 0; i < n; i++) a += Math.abs(X[i][k] * lam[i]); return a; };
      for (let k = 0; k < K; k++) {
        const eb = EPS * (cur.P[k].var * lamAbs(k) + c[k]);
        const col = X.map(r => r[k]), mx = mean(col), sx = Math.sqrt(mean(col.map(v => (v - mx) ** 2)));
        const scale = sx > 0 ? sy / sx : sy;
        if (!(eb <= 1e-4 * scale)) return refuse(ID, 'support_too_wide_for_precision', { term: terms[k] });
      }
    }
    const sigma2 = mean(lam.map(l => l * l)), psi = mean(cur.W.map(w => 1 / w.var)), f = sigma2 / (psi * psi);
    const zc = dist.normInv(1 - (1 - level) / 2), lnM = Math.log(M);
    const coef = terms.map((t, k) => {
      const est = cur.beta[k], se = Math.sqrt(f * XtXi[k][k]), z = est / se;
      const ent = -cur.P[k].p.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0) / lnM;
      return { term: t, estimate: est, se, z, p: 2 * dist.normSf(Math.abs(z)), ci: [est - zc * se, est + zc * se], support: [-c[k], c[k]], probabilities: cur.P[k].p, entropy: ent };
    });
    const S = mean(coef.map(r => r.entropy)), resid = y.map((v, i) => v - X[i].reduce((s, x, k) => s + x * cur.beta[k], 0));
    return { ok: true, analysis: ID, n, level, points: M, errorSupport: V, coefficients: coef,
      normalisedEntropy: S, informationIndex: 1 - S, residualSd: sd(resid), iterations: it,
      warnings: ['supports_stated_in_plan', ...(gn > 1e6 * tol ? ['precision_limited_by_wide_support'] : [])] };
  }
  return { gme: guard(ID, gme) };
}
