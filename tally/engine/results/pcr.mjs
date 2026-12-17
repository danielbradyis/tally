// Tally engine, results: principal component regression (catalogue row 8.19).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Jolliffe (2002) Principal Component Analysis, chapter 8, and Hastie,
// Tibshirani and Friedman (2009) section 3.5.1; formulas only.
// The predictors are centred and scaled to unit spread (divisor n, as scikit-learn's StandardScaler); the components are
// the eigenvectors v_j of their correlation matrix R (eigenvalues l_1 >= l_2 >= ..., cyclic Jacobi rotations until every
// off-diagonal element is below 1e-15 of the matrix's size). The outcome is regressed on the first k component scores by least
// squares; the scores are uncorrelated, so gamma_j = v_j . c / l_j with c = Z'(y - mean y) / n, and the coefficients on the
// scaled predictors are sum_j gamma_j v_j, mapped back to the original scale (beta_j / s_j, intercept to match). Equal to
// scikit-learn's StandardScaler, PCA(k) and LinearRegression in a pipeline.
// k is given (components) or chosen by K-fold cross-validation (folds with seed, or foldIds): each fold's training rows are
// scaled and decomposed afresh, and k = 1 .. kMax (default min(p, smallest training fold - 2, 50)) is scored by the squared
// error over all held-out rows / n (cvm, with glmnet's cvsd); the k with the smallest cvm is chosen (the smaller k on a tie).
//   createPcr({ makeRng }).pcr({ y, x: { name: list } }, { components, folds, foldIds, seed, maxComponents })
// Result: names, n, components (k), chosenBy ('given' | 'cross_validation'), varianceExplained (every component, proportion of
// the total), intercept, coefficients [{ name, estimate }], rSquared, and with CV: cv { K, seed, k: [1..kMax], cvm, cvsd }.
// The warning tied_eigenvalues is given when l_k and l_(k+1) agree to 1e-8 (the k-component fit is then not unique).
// Refusals { ok: false, analysis: 'pc_regression', reason }: input_missing, (column reasons with column), too_few_rows,
// constant_column (also constant_in_fold), no_spread, components_needed (neither components nor folds), bad_components,
// bad_max_components, bad_folds, bad_fold_ids, seed_needed, bad_seed, too_large (more than 100 predictors or n p above 1e6).
import { refuse, isList } from './sbkit.mjs';
import { namedColumns, column, foldsOf, cvSummary } from './regkit.mjs';
import { foldSums, scaled } from './penalised.mjs';

const ID = 'pc_regression', MAXP = 100;

// eigen-decomposition of a symmetric p x p Float64Array by cyclic Jacobi -> { values (descending), vectors (columns, p x p rows) }
export function jacobiEigen(G, p) {
  const A = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => G[i * p + j]));
  const V = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => (i === j ? 1 : 0)));
  let norm = 0; for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) norm += A[i][j] * A[i][j];
  norm = Math.sqrt(norm);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < p; i++) for (let j = i + 1; j < p; j++) off += A[i][j] * A[i][j];
    if (Math.sqrt(off) <= 1e-15 * norm) break;
    for (let a = 0; a < p - 1; a++) for (let b = a + 1; b < p; b++) {
      if (Math.abs(A[a][b]) < 1e-300) continue;
      const th = (A[b][b] - A[a][a]) / (2 * A[a][b]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < p; k++) { const x = A[k][a], y = A[k][b]; A[k][a] = c * x - s * y; A[k][b] = s * x + c * y; }
      for (let k = 0; k < p; k++) { const x = A[a][k], y = A[b][k]; A[a][k] = c * x - s * y; A[b][k] = s * x + c * y; }
      for (let k = 0; k < p; k++) { const x = V[k][a], y = V[k][b]; V[k][a] = c * x - s * y; V[k][b] = s * x + c * y; }
    }
  }
  const order = Array.from({ length: p }, (_, i) => i).sort((i, j) => A[j][j] - A[i][i]);
  return { values: order.map(i => A[i][i]), vectors: order.map(i => V.map(r => r[i])) };
}
// standardised coefficients for k = 1..kMax from scaled sums: cumulative sums of gamma_j v_j
function coefsUpTo(S, p, kMax) {
  const E = jacobiEigen(S.G, p), out = [], b = new Float64Array(p);
  for (let k = 0; k < kMax; k++) {
    const v = E.vectors[k], l = E.values[k];
    let vc = 0; for (let j = 0; j < p; j++) vc += v[j] * S.c[j];
    const g = l > 1e-12 * E.values[0] ? vc / l : 0;
    for (let j = 0; j < p; j++) b[j] += g * v[j];
    out.push(Float64Array.from(b));
  }
  return { coefs: out, E };
}

export function createPcr({ makeRng }) {
  function pcr(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' ? options : {};
    if (!q || q.y === undefined) return refuse(ID, 'input_missing');
    const Y = column(q.y, 'y');
    if (Y.reason) return refuse(ID, Y.reason, { column: Y.column });
    const n = Y.values.length;
    const C = namedColumns(q.x, { n, maxCols: MAXP });
    if (C.reason) return refuse(ID, C.reason === 'too_many_columns' ? 'too_large' : C.reason, { column: C.column });
    const p = C.names.length;
    if (n < 4) return refuse(ID, 'too_few_rows');
    if (n * p > 1e6) return refuse(ID, 'too_large');
    const wantCv = o.folds !== undefined || o.foldIds !== undefined;
    if (o.components === undefined && !wantCv) return refuse(ID, 'components_needed');
    if (!wantCv && o.seed !== undefined) return refuse(ID, 'bad_folds');
    const kCap = Math.min(p, n - 2);
    if (o.components !== undefined && !(Number.isInteger(o.components) && o.components >= 1 && o.components <= kCap)) return refuse(ID, 'bad_components', { max: kCap });
    if (o.maxComponents !== undefined && !(Number.isInteger(o.maxComponents) && o.maxComponents >= 1 && o.maxComponents <= p)) return refuse(ID, 'bad_max_components');
    let FD = null;
    if (wantCv) { FD = foldsOf(o, n, makeRng); if (FD.reason) return refuse(ID, FD.reason); }
    const mx = C.cols.map(c => c.reduce((s, v) => s + v, 0) / n), sx = C.cols.map((c, j) => Math.sqrt(c.reduce((s, v) => s + (v - mx[j]) ** 2, 0) / n));
    for (let j = 0; j < p; j++) if (!(sx[j] > 1e-12 * (1 + Math.abs(mx[j])))) return refuse(ID, 'constant_column', { column: C.names[j] });
    const ymean = Y.values.reduce((s, v) => s + v, 0) / n;
    if (!Y.values.some(v => v !== Y.values[0])) return refuse(ID, 'no_spread');
    const X = Array.from({ length: n }, (_, i) => C.cols.map((c, j) => (c[i] - mx[j]) / sx[j])), y = Y.values.map(v => v - ymean);
    const K = FD ? FD.K : 0, sums = foldSums(X, y, FD ? FD.fold : null, K, p), full = scaled(sums.T, p);
    const toOrig = (S, b) => {
      const coef = new Array(p); let b0 = S.ym + ymean;
      for (let j = 0; j < p; j++) { coef[j] = b[j] / S.sd[j] / sx[j]; b0 -= coef[j] * (S.m[j] * sx[j] + mx[j]); }
      return { intercept: b0, coefficients: coef };
    };
    let k = o.components, cv = null;
    if (FD) {
      let minTrain = Infinity; for (const f of sums.F) minTrain = Math.min(minTrain, n - f.n);
      const kMax = Math.min(o.maxComponents === undefined ? 50 : o.maxComponents, p, minTrain - 2);
      if (kMax < 1) return refuse(ID, 'too_few_rows');
      const sse = [], sizes = [];
      for (let f = 0; f < K; f++) {
        const tr = sums.mk(); sums.add(tr, sums.T, 1); sums.add(tr, sums.F[f], -1);
        const S = scaled(tr, p);
        for (let j = 0; j < p; j++) if (!(S.sd[j] > 1e-10)) return refuse(ID, 'constant_in_fold', { column: C.names[j], fold: f + 1 });
        const co = coefsUpTo(S, p, kMax).coefs.map(b => toOrig(S, b)), e = new Array(kMax).fill(0);
        for (let i = 0; i < n; i++) if (FD.fold[i] === f)
          for (let l = 0; l < kMax; l++) { let pr = co[l].intercept; const c = co[l].coefficients; for (let j = 0; j < p; j++) pr += c[j] * C.cols[j][i]; e[l] += (Y.values[i] - pr) ** 2; }
        sse.push(e); sizes.push(sums.F[f].n);
      }
      const { cvm, cvsd } = cvSummary(sse, sizes);
      let best = 0; for (let l = 1; l < kMax; l++) if (cvm[l] < cvm[best]) best = l;
      cv = { K, seed: FD.seed, ...(FD.seed === null ? { foldsGiven: true } : {}), k: Array.from({ length: kMax }, (_, l) => l + 1), cvm, cvsd };
      if (k === undefined) k = best + 1;
    }
    const { coefs, E } = coefsUpTo(full, p, k), t = toOrig(full, coefs[k - 1]);
    let rss = 0, tss = 0;
    for (let i = 0; i < n; i++) { let pr = t.intercept; for (let j = 0; j < p; j++) pr += t.coefficients[j] * C.cols[j][i]; rss += (Y.values[i] - pr) ** 2; tss += (Y.values[i] - ymean) ** 2; }
    const total = E.values.reduce((s, v) => s + v, 0), warnings = [];
    if (k < p && Math.abs(E.values[k - 1] - E.values[k]) <= 1e-8 * E.values[0]) warnings.push('tied_eigenvalues');
    return { ok: true, analysis: ID, n, names: C.names, components: k, chosenBy: o.components !== undefined ? 'given' : 'cross_validation',
      varianceExplained: E.values.map(v => Math.max(0, v) / total), intercept: t.intercept,
      coefficients: C.names.map((name, j) => ({ name, estimate: t.coefficients[j] })), rSquared: 1 - rss / tss, ...(cv ? { cv } : {}), warnings };
  }
  return { pcr };
}
