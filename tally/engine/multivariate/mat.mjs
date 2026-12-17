// MAT layer: the matrix operations the multivariate methods share, on Tally's linear algebra
// (faer in WebAssembly, ../linalg). Plain JavaScript, no dependency, no page.
// Matrices are arrays of rows. Written from formulas only: Golub and Van Loan (2013) Matrix
// Computations, section 8.7.2 (the symmetric-definite generalised eigenproblem by Cholesky).
//
// Usage: const mat = createMat(la);   // la: await loadLinalg(...)
// Every function refuses bad input with a TypeError that starts 'mat: '.

const bad = message => { throw new TypeError('mat: ' + message); };

/** Checks a data matrix (rows of finite numbers, equal length). Returns [n, p]. */
export function shape(M, what = 'matrix') {
  if (!Array.isArray(M) || M.length === 0) bad(what + ': expected a non-empty array of rows');
  const p = M[0] == null ? 0 : M[0].length;
  if (!(p >= 1)) bad(what + ': rows must not be empty');
  for (let i = 0; i < M.length; i++) {
    const r = M[i];
    if (r == null || r.length !== p) bad(what + ': rows differ in length (row ' + (i + 1) + ')');
    for (let j = 0; j < p; j++) if (typeof r[j] !== 'number' || !Number.isFinite(r[j])) bad(what + ': every entry must be a finite number (row ' + (i + 1) + ')');
  }
  return [M.length, p];
}

export const zeros = (n, p) => Array.from({ length: n }, () => new Array(p).fill(0));
export const transpose = A => A[0].map((_, j) => A.map(r => r[j]));
/** A B. */
export function mul(A, B) {
  const n = A.length, k = B.length, p = B[0].length;
  if (A[0].length !== k) bad('mul: sizes do not match');
  const C = zeros(n, p);
  for (let i = 0; i < n; i++) for (let l = 0; l < k; l++) {
    const a = A[i][l];
    if (a !== 0) for (let j = 0; j < p; j++) C[i][j] += a * B[l][j];
  }
  return C;
}
/** A' B (A' A when B is left out; then exactly symmetric). */
export function crossprod(A, B) {
  const p = A[0].length;
  if (B === undefined) {
    const C = zeros(p, p);
    for (const r of A) for (let i = 0; i < p; i++) { const a = r[i]; if (a !== 0) for (let j = i; j < p; j++) C[i][j] += a * r[j]; }
    for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) C[i][j] = C[j][i];
    return C;
  }
  if (B.length !== A.length) bad('crossprod: sizes do not match');
  const q = B[0].length, C = zeros(p, q);
  for (let r = 0; r < A.length; r++) for (let i = 0; i < p; i++) { const a = A[r][i]; if (a !== 0) for (let j = 0; j < q; j++) C[i][j] += a * B[r][j]; }
  return C;
}
export function colMeans(M) {
  const n = M.length, p = M[0].length, m = new Array(p).fill(0);
  for (const r of M) for (let j = 0; j < p; j++) m[j] += r[j];
  return m.map(v => v / n);
}
/** Rows minus `centre` (the column means when left out). */
export function centred(M, centre = colMeans(M)) { return M.map(r => r.map((v, j) => v - centre[j])); }
/** Sums of squares and cross-products about the column means. */
export const sscp = M => crossprod(centred(M));
/** Sample covariance (divisor n - 1). */
export function cov(M) {
  const n = M.length;
  if (n < 2) bad('cov: at least two rows are needed');
  return sscp(M).map(r => r.map(v => v / (n - 1)));
}
const symmetrise = A => A.map((r, i) => r.map((v, j) => (j === i ? v : (v + A[j][i]) / 2)));

// Sign rule used everywhere in this folder: a vector is flipped so that its entry of largest
// absolute value is positive (the first such entry when two tie within 1e-12 relative).
export function signOf(v) {
  let big = 0, at = -1;
  for (let i = 0; i < v.length; i++) { const a = Math.abs(v[i]); if (a > big * (1 + 1e-12)) { big = a; at = i; } }
  return at >= 0 && v[at] < 0 ? -1 : 1;
}
/** Applies the sign rule to each column of V (in place on a copy); returns { V, signs }. */
export function fixSigns(V) {
  const k = V[0].length, signs = [];
  for (let j = 0; j < k; j++) signs.push(signOf(V.map(r => r[j])));
  return { V: V.map(r => r.map((v, j) => v * signs[j])), signs };
}

// Unit roundoff and the accuracy Tally promises for these methods (relative to the largest
// eigenvalue, so the four statistics; a tiny eigenvalue's own relative error is not promised):
// a result whose estimated error, ACCURACY_FACTOR * kappa * unit roundoff, exceeds TARGET carries
// the warning 'near_collinear_accuracy'. kappa is an estimate (a lower bound) of the condition.
export const UNIT_ROUNDOFF = 2 ** -53;
export const TARGET_ACCURACY = 1e-8;
// 20: the largest error seen against 60-digit references (set 8, correlations to 1 - 5e-15)
// was about 12 kappa u, for a small eigenvalue; the four statistics stayed within 4 kappa u.
export const ACCURACY_FACTOR = 20;
export const accuracyWarning = kappa => ACCURACY_FACTOR * kappa * UNIT_ROUNDOFF > TARGET_ACCURACY;
/** { accuracy: { kappa, estimatedError }, warnings } with 'near_collinear_accuracy' added when warned. */
export const accuracyReport = (kappa, warnings = []) => ({
  accuracy: { kappa, estimatedError: ACCURACY_FACTOR * kappa * UNIT_ROUNDOFF },
  warnings: accuracyWarning(kappa) ? warnings.concat(['near_collinear_accuracy']) : warnings,
});
/**
 * Groups of tied eigenvalues among `values` (descending): consecutive values within TIE_TOL of the
 * largest |value|. Their vectors span a subspace, but the sign and rotation inside it are not
 * identified. Returns arrays of 0-based indices, each of length 2 or more.
 */
export const TIE_TOL = 1e-7;
export function tiedGroups(values) {
  const top = Math.max(...values.map(Math.abs)), out = [];
  if (!(top > 0)) return values.length > 1 ? [values.map((_, i) => i)] : [];
  let run = [0];
  for (let i = 1; i <= values.length; i++) {
    if (i < values.length && Math.abs(values[i - 1] - values[i]) <= TIE_TOL * top) run.push(i);
    else { if (run.length > 1) out.push(run); run = [i]; }
  }
  return out;
}

export function createMat(la) {
  if (!la || typeof la.cholesky !== 'function') bad('the linear algebra module is needed');

  // Solves L Z = B (lower triangular L), B as rows.
  function forward(L, B) {
    const n = L.length, q = B[0].length, Z = zeros(n, q);
    for (let i = 0; i < n; i++) for (let c = 0; c < q; c++) {
      let s = B[i][c];
      for (let k = 0; k < i; k++) s -= L[i][k] * Z[k][c];
      Z[i][c] = s / L[i][i];
    }
    return Z;
  }
  // Solves L' Z = B.
  function backward(L, B) {
    const n = L.length, q = B[0].length, Z = zeros(n, q);
    for (let i = n - 1; i >= 0; i--) for (let c = 0; c < q; c++) {
      let s = B[i][c];
      for (let k = i + 1; k < n; k++) s -= L[k][i] * Z[k][c];
      Z[i][c] = s / L[i][i];
    }
    return Z;
  }
  // Cholesky factor of a symmetric matrix, or null when it is not positive definite to
  // working precision. The test runs on the matrix scaled to a unit diagonal (the correlation
  // form), so it does not depend on the units of the columns: null when a diagonal entry of
  // that factor is below 1e-7 (the rank tolerance of ../lm).
  function chol(A) {
    const S = symmetrise(A), n = S.length, d = new Array(n);
    for (let i = 0; i < n; i++) { if (!(S[i][i] > 0)) return null; d[i] = Math.sqrt(S[i][i]); }
    const c = la.cholesky(S.map((r, i) => r.map((v, j) => (j === i ? 1 : v / (d[i] * d[j])))));
    if (!c.ok) return null;
    for (let i = 0; i < n; i++) if (!(c.L[i][i] > 1e-7)) return null;
    return c.L.map((r, i) => r.map(v => v * d[i]));
  }
  /** Solves A Z = B for symmetric positive definite A; null when A is not positive definite. */
  function solveSpd(A, B) {
    const L = chol(A);
    return L ? backward(L, forward(L, B)) : null;
  }
  /**
   * Generalised symmetric eigenproblem A v = lambda B v, A symmetric, B symmetric positive
   * definite. Returns { values (descending), vectors (column j with v' B v = 1, sign rule
   * applied) }, or null when B is not positive definite.
   */
  function eigGen(A, B) {
    const L = chol(B);
    if (!L) return null;
    const C = symmetrise(transpose(forward(L, transpose(forward(L, symmetrise(A)))))); // L^-1 A L^-T
    const e = la.eigSym(C), n = C.length;
    const order = Array.from({ length: n }, (_, j) => n - 1 - j);
    const Y = e.vectors.map(r => order.map(j => r[j]));
    return { values: order.map(j => e.values[j]), vectors: fixSigns(backward(L, Y)).V };
  }
  /** Symmetric eigen, values descending, sign rule applied. */
  function eigDesc(A) {
    const e = la.eigSym(symmetrise(A)), n = A.length;
    const order = Array.from({ length: n }, (_, j) => n - 1 - j);
    return { values: order.map(j => e.values[j]), vectors: fixSigns(e.vectors.map(r => order.map(j => r[j]))).V };
  }
  /**
   * Triangular factor of a data matrix X (n by p, n >= p) without forming X'X: column-pivoted QR
   * on unit-length columns (Golub and Van Loan 2013, 5.4.2), X P = Q R, so X'X = P R' R P'.
   * Returns { R (p by p, upper triangular, in the units of X), pivot, kappa }, or null when a
   * column is zero or n < p. kappa: max over min of |diagonal| of the unit-column factor, an
   * estimate of its condition number (1 / sqrt(1 - r^2) for two columns with correlation r).
   */
  function dataFactor(X) {
    const n = X.length, p = X[0].length;
    if (n < p) return null;
    const c = new Array(p).fill(0);
    for (const r of X) for (let j = 0; j < p; j++) c[j] += r[j] * r[j];
    for (let j = 0; j < p; j++) { if (!(c[j] > 0)) return null; c[j] = Math.sqrt(c[j]); }
    const f = la.qr(X.map(r => r.map((v, j) => v / c[j])));
    const pivot = f.pivot, R = f.R.map(r => r.map((v, j) => v * c[pivot[j]]));
    let big = 0, small = Infinity;
    for (let j = 0; j < p; j++) { const d = Math.abs(f.R[j][j]); big = Math.max(big, d); small = Math.min(small, d); }
    return { R, pivot, kappa: small > 0 ? big / small : Infinity };
  }
  /**
   * A matrix with the same cross-product as Z (Z' Z) but at most p rows: Z itself when it has
   * no more rows than columns, otherwise the triangular factor of its QR decomposition with the
   * pivot undone. Used to hand a hypothesis matrix H = Z' Z on without forming H.
   */
  function rootOf(Z) {
    const n = Z.length, p = Z[0].length;
    if (n <= p) return Z.map(r => r.slice());
    const c = new Array(p).fill(0);
    for (const r of Z) for (let j = 0; j < p; j++) c[j] += r[j] * r[j];
    for (let j = 0; j < p; j++) c[j] = c[j] > 0 ? Math.sqrt(c[j]) : 1;
    const f = la.qr(Z.map(r => r.map((v, j) => v / c[j]))), out = zeros(p, p);
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) out[i][f.pivot[j]] = f.R[i][j] * c[f.pivot[j]];
    return out;
  }
  // Rows of Z times the inverse of the factor: Z P R^-1 (solves R' w = row for each row).
  function whiten(Z, F) {
    const { R, pivot } = F, p = R.length;
    return Z.map(z => {
      const w = new Array(p);
      for (let j = 0; j < p; j++) { let s = z[pivot[j]]; for (let k = 0; k < j; k++) s -= R[k][j] * w[k]; w[j] = s / R[j][j]; }
      return w;
    });
  }
  // P R^-1 v for each column of V (p by k): the vectors back in the units of the data.
  function unwhiten(V, F) {
    const { R, pivot } = F, p = R.length, k = V[0].length, A = zeros(p, k);
    for (let c = 0; c < k; c++) {
      const a = new Array(p);
      for (let j = p - 1; j >= 0; j--) { let s = V[j][c]; for (let l = j + 1; l < p; l++) s -= R[j][l] * a[l]; a[j] = s / R[j][j]; }
      for (let j = 0; j < p; j++) A[pivot[j]][c] = a[j];
    }
    return A;
  }
  /**
   * The generalised eigenproblem H v = lambda E v from data factors, H = Z' Z (Z m by p, any m)
   * and E = X' X given as dataFactor(X): the eigenvalues are the squared singular values of
   * Z P R^-1 (the generalised SVD route; Golub and Van Loan 2013, 8.7.4), so neither H nor E is
   * inverted. Accuracy follows the condition of the data (about kappa times the unit roundoff),
   * where the Cholesky route on cross-products follows its square. Returns { values (p,
   * descending, zeros past min(m, p)), vectors (v' E v = 1, sign rule) }.
   */
  function eigGenData(Z, F) {
    const p = F.R.length, d = la.svd(whiten(Z, F)), k = d.s.length;
    const values = d.s.map(s => s * s).concat(new Array(p - k).fill(0));
    return { values, vectors: fixSigns(unwhiten(d.V, F)).V };
  }
  /**
   * Factor of the covariance C'C / div from the centred rows C, without forming C'C:
   * dataFactor(C / sqrt(div)), so S = P R' R P'. Null as dataFactor.
   */
  function covFactor(C, div) {
    const s = 1 / Math.sqrt(div);
    return dataFactor(C.map(r => r.map(v => v * s)));
  }
  /** ln|S| from its factor: 2 sum ln|R_jj|. */
  const logDetOf = F => F.R.reduce((t, r, j) => t + 2 * Math.log(Math.abs(r[j])), 0);
  /** d' S^-1 d from the factor of S: |R^-T P' d|^2, a triangular solve (S is never inverted). */
  const mahalanobis = (F, d) => whiten([d], F)[0].reduce((t, u) => t + u * u, 0);
  return Object.freeze({ chol, forward, backward, solveSpd, eigGen, eigDesc, dataFactor, whiten, eigGenData, rootOf, covFactor, logDetOf, mahalanobis, svd: A => la.svd(A) });
}
