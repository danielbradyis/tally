// Tally engine, results: tests of a square table of paired categories (catalogue row 13.9): Bowker's test of symmetry
// and the Stuart-Maxwell test of marginal homogeneity. The same two raters, or before and after on one scale.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Bowker (1948) JASA 43:572-574 and Stuart (1955) Biometrika
// 42:412-416, Maxwell (1970) Br J Psychiatry 116:651-655 (formulas only):
//   Bowker: X2 = sum over i < j of (n_ij - n_ji)^2 / (n_ij + n_ji); df = k(k - 1) / 2 (pairs with n_ij + n_ji = 0 add 0
//     and still count in df, as R mcnemar.test and statsmodels SquareTable.symmetry). For k = 2 this is McNemar's test
//     without continuity correction.
//   Stuart-Maxwell: d_i = n_i. - n_.i (i = 1 .. k - 1), V_ii = n_i. + n_.i - 2 n_ii, V_ij = -(n_ij + n_ji);
//     X2 = d' V^-1 d, df = k - 1 (statsmodels SquareTable.homogeneity, method 'stuart_maxwell'). V singular -> refused.
//   G13-E1: categories with no movement (all off-diagonal counts in their row and column 0) are dropped first; df = kept - 1;
//   fields stuartMaxwellDropped and stuartMaxwellCategories appear only then; reason fewer_than_2_categories_with_movement.
// Reference: test/refs-sb1.json (statsmodels).
//   createSymmetry({ dist }).symmetry(table)      table: k x k counts (rows: first rating), or { table }
// Refusals { ok: false, analysis: 'symmetry', reason }: table_missing, table_not_square, fewer_than_2_categories,
// counts_not_whole_numbers (finite, 0 or more, whole), no_pairs_off_the_diagonal.
// stuartMaxwell is null with stuartMaxwellReason 'margins_covariance_singular' when V cannot be inverted.
import { refuse, plain, isList } from './sbkit.mjs';

const ID = 'symmetry';
function solve(A, b) {   // Gaussian elimination with partial pivoting; null when singular
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  let scale = 1;
  for (const r of A) for (const v of r) if (Math.abs(v) > scale) scale = Math.abs(v);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) <= 1e-12 * scale) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}
export function createSymmetry({ dist }) {
  function symmetry(input) {
    const t = plain(input) ? input.table : input;
    if (!isList(t) || !t.length) return refuse(ID, 'table_missing');
    const k = t.length;
    if (!t.every(r => isList(r) && r.length === k)) return refuse(ID, 'table_not_square');
    if (k < 2) return refuse(ID, 'fewer_than_2_categories');
    const n = t.map(r => Array.from(r));
    if (!n.flat().every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && Number.isInteger(v) && v < 2 ** 53)) return refuse(ID, 'counts_not_whole_numbers');
    let off = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) off += n[i][j];
    if (off === 0) return refuse(ID, 'no_pairs_off_the_diagonal');
    let x2 = 0;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const s = n[i][j] + n[j][i]; if (s > 0) x2 += (n[i][j] - n[j][i]) ** 2 / s; }
    const dfB = k * (k - 1) / 2;
    const bowker = { statistic: x2, df: dfB, p: dist.chi2Sf(x2, dfB) };
    const row = n.map(r => r.reduce((a, b) => a + b, 0)), col = n[0].map((_, j) => n.reduce((a, r) => a + r[j], 0));
    // categories with no movement in or out are left out of the covariance (G13-E1, B; DECISIONS.md): their rows of V are zero
    const keep = [], dropped = [];
    for (let i = 0; i < k; i++) { let mv = 0; for (let j = 0; j < k; j++) if (j !== i) mv += n[i][j] + n[j][i]; (mv > 0 ? keep : dropped).push(i); }
    const kk = keep.length;
    let stuartMaxwell = null, stuartMaxwellReason;
    if (kk < 2) stuartMaxwellReason = 'fewer_than_2_categories_with_movement';
    else {
      const rr = keep.map(i => row[i]), cc = keep.map(j => col[j]);
      const d = rr.slice(0, kk - 1).map((v, i) => v - cc[i]);
      const V = d.map((_, i) => d.map((__, j) => (i === j ? rr[i] + cc[i] - 2 * n[keep[i]][keep[i]] : -(n[keep[i]][keep[j]] + n[keep[j]][keep[i]]))));
      const w = solve(V, d);
      if (w) { const s = d.reduce((a, v, i) => a + v * w[i], 0); stuartMaxwell = { statistic: s, df: kk - 1, p: dist.chi2Sf(s, kk - 1) }; } else stuartMaxwellReason = 'margins_covariance_singular';
    }
    return { ok: true, analysis: ID, categories: k, n: row.reduce((a, b) => a + b, 0), rowTotals: row, columnTotals: col, bowker, stuartMaxwell,
      ...(stuartMaxwellReason ? { stuartMaxwellReason } : {}),
      ...(dropped.length ? { stuartMaxwellDropped: dropped, stuartMaxwellCategories: kk } : {}) };
  }
  return { symmetry };
}
