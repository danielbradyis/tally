// Tally engine, results: ridge, lasso and elastic net for a numeric outcome (catalogue row 8.17), with a lambda path and
// K-fold cross-validated lambda (minimum and one standard error).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Friedman, Hastie and Tibshirani (2010) J Stat Softw 33(1)
// (coordinate descent with covariance updates, the lambda path, the CV summary) and Hastie, Tibshirani and Friedman (2009)
// chapter 3; formulas only.
// Objective (predictors centred and scaled to unit spread with divisor n, as glmnet's standardize; outcome centred):
//   (1 / 2n) sum (y_i - b0 - x_i . beta)^2 + lambda [ (1 - alpha) / 2 |beta|^2 + alpha |beta|_1 ]
// the objective of scikit-learn's ElasticNet(alpha = lambda, l1_ratio = alpha) on the scaled predictors (Lasso at alpha = 1,
// Ridge(alpha = n lambda) at alpha = 0). Coefficients are reported on the original scale (beta_j / s_j, intercept to match).
// alpha > 0: cyclic coordinate descent with covariance updates and an active set, warm-started down the path, to a change
// below 1e-7 of the outcome's spread in a full sweep; then the exact solution on the active set with its signs (a linear
// system), kept when the optimality conditions hold for every coefficient; otherwise again after descent to 1e-10, and then
// coordinate descent goes on until no
// coefficient moves more than 1e-13 of the outcome's spread in a full sweep. alpha = 0: (G + lambda I)^-1 c directly.
// Path: lambda_max = max_j |x_j . y| / (n max(alpha, 0.001)) (the smallest lambda with every coefficient 0 when alpha > 0),
// nLambda values evenly spaced on the log scale down to lambdaMinRatio lambda_max; or the lambdas given.
// Cross-validation (only when folds or foldIds is given): each fold's training rows are scaled afresh and fitted down the
// same path; cvm = squared error over all held-out rows / n, cvsd = sqrt(fold-size-weighted variance of fold mean squared
// errors / (K - 1)) (glmnet); lambdaMin = the largest lambda with the smallest cvm, lambda1se = the largest lambda with cvm
// at most cvm(lambdaMin) + cvsd(lambdaMin).
//   createPenalised({ makeRng }).penalised({ y, x: { name: list } }, { alpha, lambda, nLambda, lambdaMinRatio, folds, foldIds, seed })
//   alpha 0..1 (default 1, lasso); lambda a number >= 0 or a list of up to 200; nLambda 2..200 (default 100);
//   lambdaMinRatio in (0, 1) (default 1e-4 when n > p, else 0.01); folds 2..20 with seed (whole number 0 to 2^32 - 1), or
//   foldIds (whole numbers 1..20, one per row, each fold used).
// Result: names, n, alpha, path [{ lambda, intercept, coefficients, nonzero }], and with CV: cv { K, seed, cvm, cvsd,
// lambdaMin, lambda1se, atMin, at1se } (atMin and at1se: { lambda, intercept, coefficients: { name: value } }).
// Refusals { ok: false, analysis: 'penalised_regression', reason }: input_missing, (column reasons with column), too_few_rows
// (n < 3 or a training fold < 3), constant_column (with column; also constant_in_fold), bad_alpha, bad_lambda, bad_n_lambda,
// bad_lambda_min_ratio, bad_folds, bad_fold_ids, seed_needed, bad_seed, too_large (more than 100 predictors, n p above 1e6,
// or the path work above the cap), no_spread (y constant).
import { refuse, isList, maxOf } from './sbkit.mjs';
import { namedColumns, column, foldsOf, cvSummary } from './regkit.mjs';

const ID = 'penalised_regression', MAXP = 100, WORK = 1.5e9;

// sums over the rows of each fold of x x', x, x y, y, y^2 on pre-centred data -> per fold, and the total
export function foldSums(X, y, fold, K, p) {
  const mk = () => ({ n: 0, xx: new Float64Array(p * p), x: new Float64Array(p), xy: new Float64Array(p), y: 0, yy: 0 });
  const F = Array.from({ length: K }, mk), T = mk();
  for (let i = 0; i < y.length; i++) {
    const s = F[fold ? fold[i] : 0] || T, r = X[i], v = y[i];
    s.n++; s.y += v; s.yy += v * v;
    for (let j = 0; j < p; j++) { const a = r[j]; s.x[j] += a; s.xy[j] += a * v; const o = j * p; for (let k = j; k < p; k++) s.xx[o + k] += a * r[k]; }
  }
  const add = (a, b, sg) => { a.n += sg * b.n; a.y += sg * b.y; a.yy += sg * b.yy; for (let j = 0; j < p; j++) { a.x[j] += sg * b.x[j]; a.xy[j] += sg * b.xy[j]; } for (let j = 0; j < p * p; j++) a.xx[j] += sg * b.xx[j]; };
  if (fold) for (const f of F) add(T, f, 1);
  return { F, T, add, mk };
}
// scaled problem from sums: G (p x p, unit diagonal), c, means, sds
export function scaled(S, p) {
  const n = S.n, m = Array.from(S.x, v => v / n), ym = S.y / n, sd = new Float64Array(p), G = new Float64Array(p * p), c = new Float64Array(p);
  for (let j = 0; j < p; j++) sd[j] = Math.sqrt(Math.max(0, S.xx[j * p + j] / n - m[j] * m[j]));
  for (let j = 0; j < p; j++) for (let k = j; k < p; k++) { const v = (S.xx[j * p + k] / n - m[j] * m[k]) / (sd[j] * sd[k]); G[j * p + k] = v; G[k * p + j] = v; }
  for (let j = 0; j < p; j++) { G[j * p + j] = 1; c[j] = (S.xy[j] / n - m[j] * ym) / sd[j]; }
  return { n, m, ym, sd, G, c, yvar: Math.max(0, S.yy / n - ym * ym) };
}
function chol(A, p) {   // in place lower Cholesky of a p x p Float64Array; false if not positive definite
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
    let s = A[i * p + j]; for (let k = 0; k < j; k++) s -= A[i * p + k] * A[j * p + k];
    if (i === j) { if (!(s > 0)) return false; A[i * p + i] = Math.sqrt(s); } else A[i * p + j] = s / A[j * p + j];
  }
  return true;
}
// the path of standardised coefficients; work counter shared
function path(P, p, lambdas, alpha, tol, budget) {
  const out = [];
  if (alpha === 0) {
    for (const lam of lambdas) {
      const A = new Float64Array(P.G); for (let j = 0; j < p; j++) A[j * p + j] += lam;
      if (!chol(A, p)) return null;
      const z = new Float64Array(p);
      for (let i = 0; i < p; i++) { let s = P.c[i]; for (let k = 0; k < i; k++) s -= A[i * p + k] * z[k]; z[i] = s / A[i * p + i]; }
      for (let i = p - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < p; k++) s -= A[k * p + i] * z[k]; z[i] = s / A[i * p + i]; }
      out.push(z); budget.used += p * p * p / 3 + p * p;
    }
    return out;
  }
  const beta = new Float64Array(p), r = new Float64Array(P.c);   // r_j = c_j - (G beta)_j
  const update = (j, lam) => {
    const old = beta[j], z = r[j] + old, t = lam * alpha;
    const nw = (z > t ? z - t : z < -t ? z + t : 0) / (1 + lam * (1 - alpha));
    if (nw === old) return 0;
    const d = nw - old, o = j * p; beta[j] = nw;
    for (let k = 0; k < p; k++) r[k] -= P.G[o + k] * d;
    budget.used += p;
    return Math.abs(d);
  };
  // sweepTo(lam, eps, maxRounds): full sweep then active-set sweeps until still; stops (returning 'paused') after maxRounds
  // full sweeps so the exact polish can be tried between rounds (code review of batch 11: slow descent on correlated x)
  const sweepTo = (lam, eps, maxRounds = Infinity) => {
    for (let round = 0; ; round++) {
      if (round >= maxRounds) return 'paused';
      let maxd = 0;
      for (let j = 0; j < p; j++) maxd = Math.max(maxd, update(j, lam));
      budget.used += p;
      if (maxd < eps) return true;
      // active set: sweep the nonzero coefficients until still, then a full sweep again
      for (let inner = 0; inner < 10; inner++) {   // bounded, so the exact polish is tried between rounds
        let md = 0;
        for (let j = 0; j < p; j++) if (beta[j] !== 0) md = Math.max(md, update(j, lam));
        budget.used += p;
        if (md < eps || budget.used > WORK) break;
      }
      if (budget.used > WORK) return false;
    }
  };
  // polish: on the active set with its signs the solution solves (G_AA + lambda (1 - alpha) I) b = c_A - lambda alpha sign;
  // kept only when the signs hold and every inactive coefficient meets |r_j| <= lambda alpha (the optimality conditions)
  const polish = lam => {
    const A = []; for (let j = 0; j < p; j++) if (beta[j] !== 0) A.push(j);
    const a = A.length; if (!a) return true;
    const M = new Float64Array(a * a), z = new Float64Array(a);
    for (let i = 0; i < a; i++) { for (let k = 0; k < a; k++) M[i * a + k] = P.G[A[i] * p + A[k]]; M[i * a + i] += lam * (1 - alpha); z[i] = P.c[A[i]] - lam * alpha * Math.sign(beta[A[i]]); }
    budget.used += a * a * a / 3 + a * p;
    if (!chol(M, a)) return false;
    for (let i = 0; i < a; i++) { let t = z[i]; for (let k = 0; k < i; k++) t -= M[i * a + k] * z[k]; z[i] = t / M[i * a + i]; }
    for (let i = a - 1; i >= 0; i--) { let t = z[i]; for (let k = i + 1; k < a; k++) t -= M[k * a + i] * z[k]; z[i] = t / M[i * a + i]; }
    for (let i = 0; i < a; i++) if (Math.sign(z[i]) !== Math.sign(beta[A[i]])) return false;
    const rr = new Float64Array(P.c);
    for (let j = 0; j < p; j++) { let t = 0; for (let i = 0; i < a; i++) t += P.G[j * p + A[i]] * z[i]; rr[j] -= t; }
    for (let j = 0; j < p; j++) if (beta[j] === 0 && Math.abs(rr[j]) > lam * alpha * (1 + 1e-9) + 1e-14 * tol) return false;
    for (let i = 0; i < a; i++) beta[A[i]] = z[i];
    r.set(rr);
    return true;
  };
  // per lambda: descent in rounds of 2 full sweeps, trying the exact active-set solution (polish) after each round; the
  // polish holds only when the signs and every optimality condition hold, so an accepted solution is exact. Without it, the
  // descent must move no coefficient by more than 1e-8 of the outcome's SD in a sweep (code review of batch 11)
  for (const lam of lambdas) {
    let done = false;
    for (let k = 0; k < 5000 && !done; k++) {
      const s = sweepTo(lam, tol * 1e5, 2);
      if (s === false) return null;
      if (polish(lam) || s === true) done = true;
    }
    if (!done) return null;
    out.push(Float64Array.from(beta));
  }
  return out;
}

export function createPenalised({ makeRng }) {
  function penalised(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' ? options : {};
    if (!q || q.y === undefined) return refuse(ID, 'input_missing');
    const alpha = o.alpha === undefined ? 1 : o.alpha;
    if (!(typeof alpha === 'number' && alpha >= 0 && alpha <= 1)) return refuse(ID, 'bad_alpha');
    const Y = column(q.y, 'y');
    if (Y.reason) return refuse(ID, Y.reason, { column: Y.column });
    const n = Y.values.length;
    const C = namedColumns(q.x, { n, maxCols: MAXP });
    if (C.reason) return refuse(ID, C.reason === 'too_many_columns' ? 'too_large' : C.reason, { column: C.column });
    const p = C.names.length;
    if (n < 3) return refuse(ID, 'too_few_rows');
    if (n * p > 1e6) return refuse(ID, 'too_large');
    let lambdas = null;
    if (o.lambda !== undefined) {
      const L = typeof o.lambda === 'number' ? [o.lambda] : isList(o.lambda) ? Array.from(o.lambda) : null;
      if (!L || !L.length || L.length > 200 || L.some(v => !(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e300))) return refuse(ID, 'bad_lambda');
      if (alpha === 0 && L.some(v => v === 0) && n <= p) return refuse(ID, 'bad_lambda');
      lambdas = [...L].sort((a, b) => b - a);
    }
    const nL = o.nLambda === undefined ? 100 : o.nLambda;
    if (!(Number.isInteger(nL) && nL >= 2 && nL <= 200)) return refuse(ID, 'bad_n_lambda');
    const ratio = o.lambdaMinRatio === undefined ? (n > p ? 1e-4 : 0.01) : o.lambdaMinRatio;
    if (!(typeof ratio === 'number' && ratio > 0 && ratio < 1)) return refuse(ID, 'bad_lambda_min_ratio');
    const wantCv = o.folds !== undefined || o.foldIds !== undefined;
    if (!wantCv && o.seed !== undefined) return refuse(ID, 'bad_folds');
    let FD = null;
    if (wantCv) { FD = foldsOf(o, n, makeRng); if (FD.reason) return refuse(ID, FD.reason); }
    // pre-centre and pre-scale by the full data (precision of the sums); the fits re-scale exactly from the sums
    const mx = C.cols.map(c => c.reduce((s, v) => s + v, 0) / n), sx = C.cols.map((c, j) => Math.sqrt(c.reduce((s, v) => s + (v - mx[j]) ** 2, 0) / n));
    for (let j = 0; j < p; j++) if (!(sx[j] > 1e-12 * (1 + Math.abs(mx[j])))) return refuse(ID, 'constant_column', { column: C.names[j] });
    const ymean = Y.values.reduce((s, v) => s + v, 0) / n, ysd = Math.sqrt(Y.values.reduce((s, v) => s + (v - ymean) ** 2, 0) / n);
    if (!(ysd > 0)) return refuse(ID, 'no_spread');
    const X = Array.from({ length: n }, (_, i) => C.cols.map((c, j) => (c[i] - mx[j]) / sx[j])), y = Y.values.map(v => v - ymean);
    const K = FD ? FD.K : 0, sums = foldSums(X, y, FD ? FD.fold : null, K, p);
    const full = scaled(sums.T, p);
    const lmax = maxOf(Array.from(full.c, Math.abs)) / Math.max(alpha, 0.001);
    if (!lambdas) {
      const hi = lmax, lo = hi * ratio;
      lambdas = Array.from({ length: nL }, (_, l) => Math.exp(Math.log(hi) + (Math.log(lo) - Math.log(hi)) * l / (nL - 1)));
      if (!(hi > 0)) lambdas = lambdas.map(() => 0);
    }
    const lamS = lambdas, L = lambdas.length;
    if ((K + 1) * L * p * p * (alpha === 0 ? p / 3 + 1 : 30) > WORK * 2) return refuse(ID, 'too_large');
    const budget = { used: n * p * p / 2 }, tol = 1e-13 * ysd;
    const toOrig = (S, b) => {   // standardised b of a fit with scaled sums S -> original intercept and coefficients
      const coef = new Array(p); let b0 = S.ym + ymean;
      for (let j = 0; j < p; j++) { coef[j] = b[j] / S.sd[j] / sx[j]; b0 -= coef[j] * (S.m[j] * sx[j] + mx[j]); }
      return { intercept: b0, coefficients: coef };
    };
    const fp = path(full, p, lamS, alpha, tol, budget);
    if (!fp) return refuse(ID, budget.used > WORK ? 'too_large' : 'no_solution');
    const res = fp.map((b, l) => { const t = toOrig(full, b); return { lambda: lambdas[l], ...t, nonzero: Array.from(b).filter(v => v !== 0).length }; });
    const out = { ok: true, analysis: ID, n, names: C.names, alpha, objective: 'glmnet_gaussian_standardised', path: res };
    if (FD) {
      const sse = [], sizes = [];
      for (let k = 0; k < K; k++) {
        const tr = sums.mk(); sums.add(tr, sums.T, 1); sums.add(tr, sums.F[k], -1);
        if (tr.n < 3) return refuse(ID, 'too_few_rows');
        const S = scaled(tr, p);
        for (let j = 0; j < p; j++) if (!(S.sd[j] > 1e-10)) return refuse(ID, 'constant_in_fold', { column: C.names[j], fold: k + 1 });
        const kp = path(S, p, lamS, alpha, tol, budget);
        if (!kp) return refuse(ID, budget.used > WORK ? 'too_large' : 'no_solution');
        const e = new Array(L).fill(0);
        const co = kp.map(b => { const t = toOrig(S, b); return t; });
        for (let i = 0; i < n; i++) if (FD.fold[i] === k) {
          for (let l = 0; l < L; l++) { let pr = co[l].intercept; const c = co[l].coefficients; for (let j = 0; j < p; j++) pr += c[j] * C.cols[j][i]; e[l] += (Y.values[i] - pr) ** 2; }
        }
        budget.used += sums.F[k].n * L * p;
        sse.push(e); sizes.push(sums.F[k].n);
      }
      const { cvm, cvsd } = cvSummary(sse, sizes);
      let iMin = 0; for (let l = 1; l < L; l++) if (cvm[l] < cvm[iMin]) iMin = l;
      let i1 = iMin; for (let l = 0; l < L; l++) if (cvm[l] <= cvm[iMin] + cvsd[iMin]) { i1 = l; break; }
      const at = l => ({ lambda: lambdas[l], intercept: res[l].intercept, coefficients: Object.fromEntries(C.names.map((nm, j) => [nm, res[l].coefficients[j]])) });
      out.cv = { K, seed: FD.seed, ...(FD.seed === null ? { foldsGiven: true } : {}), cvm, cvsd, lambdaMin: lambdas[iMin], lambda1se: lambdas[i1], atMin: at(iMin), at1se: at(i1) };
    }
    return out;
  }
  return { penalised };
}
