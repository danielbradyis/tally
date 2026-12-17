// Shared by the omega hierarchical and omega interval tests (rows 15.1 and 15.3, 26 Nov 2026).
// THURSTONE: the nine mental-ability correlations of Thurstone and Thurstone 1941 as given by Bechtoldt 1961
// (Psychometrika 26:405) and McDonald 1999 (Test Theory, chapter 6), n = 213; the worked example of
// Revelle, "Using R and the psych package to find omega" (23 March 2025), pages 4 to 5.
// exactRows(S, n, seed): n rows whose sample covariance matrix (divisor n - 1) is S to rounding: seeded uniform
// numbers are centred, made orthonormal (Gram-Schmidt, twice) and multiplied by the Cholesky factor of S.
import { createRng } from '../../resampling/rng.mjs';

export const THURSTONE = [
  [1.000, 0.828, 0.776, 0.439, 0.432, 0.447, 0.447, 0.541, 0.380],
  [0.828, 1.000, 0.779, 0.493, 0.464, 0.489, 0.432, 0.537, 0.358],
  [0.776, 0.779, 1.000, 0.460, 0.425, 0.443, 0.401, 0.534, 0.359],
  [0.439, 0.493, 0.460, 1.000, 0.674, 0.590, 0.381, 0.350, 0.424],
  [0.432, 0.464, 0.425, 0.674, 1.000, 0.541, 0.402, 0.367, 0.446],
  [0.447, 0.489, 0.443, 0.590, 0.541, 1.000, 0.288, 0.320, 0.325],
  [0.447, 0.432, 0.401, 0.381, 0.402, 0.288, 1.000, 0.555, 0.598],
  [0.541, 0.537, 0.534, 0.350, 0.367, 0.320, 0.555, 1.000, 0.452],
  [0.380, 0.358, 0.359, 0.424, 0.446, 0.325, 0.598, 0.452, 1.000],
];
export const THURSTONE_N = 213;

export function cholesky(S) {
  const p = S.length, L = S.map(() => new Array(p).fill(0));
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
    let s = S[i][j];
    for (let q = 0; q < j; q++) s -= L[i][q] * L[j][q];
    if (i === j) { if (!(s > 0)) throw new Error('not positive definite'); L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
  }
  return L;
}

export function exactRows(S, n, seed = 1) {
  const p = S.length, rng = createRng(seed), cols = [];
  for (let j = 0; j < p; j++) {
    let v = Array.from({ length: n }, () => rng.uniform() - 0.5);
    for (let pass = 0; pass < 2; pass++) {
      const m = v.reduce((s, x) => s + x, 0) / n; v = v.map(x => x - m);
      for (const c of cols) { const d = v.reduce((s, x, i) => s + x * c[i], 0); v = v.map((x, i) => x - d * c[i]); }
    }
    const len = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    cols.push(v.map(x => x / len));
  }
  const L = cholesky(S), root = Math.sqrt(n - 1);
  return Array.from({ length: n }, (_, i) => L.map(row => row.reduce((s, l, q) => s + l * cols[q][i] * root, 0)));
}
