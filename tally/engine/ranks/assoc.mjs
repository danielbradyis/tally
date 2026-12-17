// Ordinal association: Kendall's tau-b, Goodman-Kruskal gamma, Somers' d, each with an interval.
// Formulas: Agresti (2010) "Analysis of ordinal categorical data", 2nd ed., sections 7.1 and 7.2 (concordant and
// discordant pairs, delta-method standard errors ASE1 and ASE0, as in Brown and Benedetti 1977); Kendall and
// Gibbons (1990) "Rank correlation methods", chapter 4 (variance of S with ties). Clean-room from the formulas.
// Test of no association (shared by the three measures, which share the numerator S = C - D): R's
// cor.test(method = 'kendall') rule extended to ties: below 50 pairs the exact distribution of S (with ties, the
// conditional permutation distribution given both tie patterns, tiedS.mjs), otherwise the normal approximation
// with the tie-corrected variance of S (no continuity correction). See kendallSTest.
// Intervals: estimate +- z * ASE1, cut to [-1, 1].
import { checkNumbers, fail, isCount, hasDist, dist } from './core.mjs';
import { tiedSDist, tailsS, tiedSMonteCarlo } from './tiedS.mjs';

// Distribution of Kendall's S for n untied pairs: S = n(n-1)/2 - 2 * inversions, and the inversion counts
// of a random permutation (Mahonian numbers) build up one item at a time (prefix sums, O(n^3)).
// Returns probabilities of inversion counts 0 .. n(n-1)/2.
export function inversionDist(n) {
  if (!(Number.isInteger(n) && n >= 1)) fail('bad_size');
  if (n > 1000) fail('too_large_for_exact');
  const top = n * (n - 1) / 2;
  let p = new Float64Array(top + 1);
  p[0] = 1;
  let width = 1; // support 0 .. width - 1 after i items
  for (let i = 2; i <= n; i++) {
    const next = new Float64Array(top + 1), nw = width + i - 1;
    let run = 0; // sum of p[s - i + 1 .. s]
    for (let s = 0; s < nw; s++) {
      if (s < width) run += p[s];
      if (s - i >= 0) run -= p[s - i];
      next[s] = run / i;
    }
    // the distribution is symmetric: the upper half is copied from the lower, where the running sum has only lost
    // small terms (in the upper tail it is a tiny difference of large sums and came out negative: p -5.8e-18 at n 25)
    for (let s = nw - 1; 2 * s > nw - 1; s--) next[s] = next[nw - 1 - s];
    p = next; width = nw;
  }
  return p;
}

// Exact two-sided P for S with n untied pairs: twice the smaller tail, capped at 1.
export function kendallExactP(S, n) {
  const p = inversionDist(n), top = n * (n - 1) / 2, inv = (top - S) / 2;
  let lo = 0, hi = 0; // P(S <= observed) = P(inv >= ...), P(S >= observed) = P(inv <= ...)
  for (let i = 0; i <= top; i++) { if (i >= inv - 1e-9) lo += p[i]; if (i <= inv + 1e-9) hi += p[i]; }
  return { pLess: Math.min(1, lo), pGreater: Math.min(1, hi), p: Math.min(1, 2 * Math.min(lo, hi)) };
}

// Variance of S under independence with ties (Kendall and Gibbons 1990, eq. 4.3); t and u are the tie
// group sizes of the two variables.
export function varS(n, t, u) {
  const s = (a, f) => a.reduce((acc, x) => acc + f(x), 0);
  const v0 = n * (n - 1) * (2 * n + 5);
  const vt = s(t, (x) => x * (x - 1) * (2 * x + 5)), vu = s(u, (x) => x * (x - 1) * (2 * x + 5));
  const t1 = s(t, (x) => x * (x - 1)), u1 = s(u, (x) => x * (x - 1));
  const t2 = s(t, (x) => x * (x - 1) * (x - 2)), u2 = s(u, (x) => x * (x - 1) * (x - 2));
  return (v0 - vt - vu) / 18 + (n > 1 ? t1 * u1 / (2 * n * (n - 1)) : 0) + (n > 2 ? t2 * u2 / (9 * n * (n - 1) * (n - 2)) : 0);
}

// Contingency table (rows and columns in their order) from paired values.
function tableFrom(x, y) {
  checkNumbers(x); checkNumbers(y);
  if (x.length !== y.length) fail('bad_input');
  const xs = [...new Set(x)].sort((a, b) => a - b), ys = [...new Set(y)].sort((a, b) => a - b);
  const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
  const t = xs.map(() => new Array(ys.length).fill(0));
  for (let i = 0; i < x.length; i++) t[xi.get(x[i])][yi.get(y[i])]++;
  return t;
}

// Row and column label of every item of a table (for Monte Carlo).
function labelsOf(table) {
  const x = [], y = [];
  table.forEach((row, i) => row.forEach((f, j) => { for (let k = 0; k < f; k++) { x.push(i); y.push(j); } }));
  return { x, y, R: table.length, C: table[0].length };
}

// Test of S = 0 given both margins (in value order). method:
//  'auto': fewer than 50 pairs: exact (Mahonian without ties, the conditional permutation distribution with
//    ties) while the exact work fits its budget, else Monte Carlo, else normal; 50 or more: normal (R's cor.test
//    rule without ties; with ties R has no exact path and uses the normal approximation at every n);
//  'exact': exact at any n within the budget, else too_large_for_exact; 'montecarlo': B permutations;
//  'normal': tie-corrected variance of S; with correct = true a continuity correction of 1 (Mann-Kendall).
// options: { method, B = 100000, seed = 1, budget = 2e8, correct = false }
export function kendallSTest(S, n, rowT, colT, tied, options, labels) {
  const { method = 'auto', B = 100000, seed = 1, budget = 2e8, correct = false } = options;
  if (!['auto', 'exact', 'montecarlo', 'normal'].includes(method)) fail('bad_method');
  if (method === 'exact' || (method === 'auto' && n < 50)) {
    if (!tied) return { method: 'exact', S, ...kendallExactP(S, n) };
    const d = tiedSDist(rowT, colT, budget);
    if (d) return { method: 'exact', S, conditional: true, ...tailsS(d, S) };
    if (method === 'exact') fail('too_large_for_exact');
  }
  if (method === 'montecarlo' || (method === 'auto' && n < 50)) {
    const L = labels();
    const mc = tiedSMonteCarlo(L.x, L.y, L.R, L.C, S, B, seed);
    if (mc) return { method: 'montecarlo', S, ...mc };
    if (method === 'montecarlo') fail('too_large');
  }
  const tiesOf = (tot) => tot.filter((v) => v > 1);
  const v = varS(n, tiesOf(rowT), tiesOf(colT));
  const cc = correct && S !== 0 ? Math.sign(S) : 0;
  const zz = v > 0 ? (S - cc) / Math.sqrt(v) : NaN;
  const test = { method: 'normal', S, varS: v, z: zz, corrected: !!correct, p: NaN, pLess: NaN, pGreater: NaN };
  if (hasDist() && v > 0) {
    const Dd = dist(), k = correct ? 1 : 0;
    test.p = Math.min(1, 2 * Dd.norm_sf(Math.abs(zz)));
    test.pLess = Dd.norm_cdf((S + k) / Math.sqrt(v)); test.pGreater = Dd.norm_sf((S - k) / Math.sqrt(v));
  }
  return test;
}

// All three measures from an r x c table of counts (rows and columns ordered).
// options: { conf = 0.95, method = 'auto' | 'exact' | 'montecarlo' | 'normal', B, seed, budget } (kendallSTest)
export function ordinalAssociation(table, options = {}) {
  const { conf = 0.95 } = options;
  if (!(conf > 0 && conf < 1)) fail('bad_confidence');
  if (!Array.isArray(table) || table.length < 1 || !Array.isArray(table[0])) fail('bad_table');
  const R = table.length, C = table[0].length;
  for (const row of table) { if (!Array.isArray(row) || row.length !== C) fail('bad_table'); for (const v of row) if (!isCount(v)) fail('counts_not_whole'); }
  // cumulative sums for "strictly above and left" etc. (2-D prefix sums)
  const P = Array.from({ length: R + 1 }, () => new Float64Array(C + 1));
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) P[i + 1][j + 1] = table[i][j] + P[i][j + 1] + P[i + 1][j] - P[i][j];
  const box = (r0, r1, c0, c1) => (r1 <= r0 || c1 <= c0 ? 0 : P[r1][c1] - P[r0][c1] - P[r1][c0] + P[r0][c0]); // rows r0..r1-1
  const rowT = table.map((r) => r.reduce((a, b) => a + b, 0)), colT = Array.from({ length: C }, (_, j) => table.reduce((a, r) => a + r[j], 0));
  const n = rowT.reduce((a, b) => a + b, 0);
  if (n < 2) fail('no_information');
  const A = [], D = []; // A_ij concordant with cell ij, D_ij discordant
  let Pc = 0, Qd = 0;
  for (let i = 0; i < R; i++) {
    A.push(new Float64Array(C)); D.push(new Float64Array(C));
    for (let j = 0; j < C; j++) {
      A[i][j] = box(0, i, 0, j) + box(i + 1, R, j + 1, C);
      D[i][j] = box(0, i, j + 1, C) + box(i + 1, R, 0, j);
      Pc += table[i][j] * A[i][j]; Qd += table[i][j] * D[i][j];
    }
  }
  const S = (Pc - Qd) / 2, concordant = Pc / 2, discordant = Qd / 2;
  const wr = n * n - rowT.reduce((a, v) => a + v * v, 0), wc = n * n - colT.reduce((a, v) => a + v * v, 0), w = Math.sqrt(wr * wc);
  let sumD2 = 0, gS = 0, tS = 0, dCR = 0, dRC = 0;
  const gamma = Pc + Qd > 0 ? (Pc - Qd) / (Pc + Qd) : NaN, tauB = w > 0 ? (Pc - Qd) / w : NaN;
  const dCgR = wr > 0 ? (Pc - Qd) / wr : NaN, dRgC = wc > 0 ? (Pc - Qd) / wc : NaN;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const f = table[i][j]; if (!f) continue;
    const d = A[i][j] - D[i][j];
    sumD2 += f * d * d;
    gS += f * (Qd * A[i][j] - Pc * D[i][j]) ** 2;
    tS += f * (2 * w * d + tauB * (rowT[i] * wc + colT[j] * wr)) ** 2;
    dCR += f * (wr * d - (Pc - Qd) * (n - rowT[i])) ** 2;
    dRC += f * (wc * d - (Pc - Qd) * (n - colT[j])) ** 2;
  }
  const null2 = Math.max(0, sumD2 - (Pc - Qd) ** 2 / n);
  const ase = {
    gamma: [4 / (Pc + Qd) ** 2 * Math.sqrt(gS), 2 / (Pc + Qd) * Math.sqrt(null2)],
    tauB: [Math.sqrt(Math.max(0, tS - n ** 3 * tauB ** 2 * (wr + wc) ** 2)) / (w * w), 2 / w * Math.sqrt(null2)],
    somersD_colGivenRow: [2 / (wr * wr) * Math.sqrt(dCR), 2 / wr * Math.sqrt(null2)],
    somersD_rowGivenCol: [2 / (wc * wc) * Math.sqrt(dRC), 2 / wc * Math.sqrt(null2)],
  };
  const z = hasDist() ? dist().norm_isf((1 - conf) / 2) : NaN;
  const measure = (est, [a1, a0]) => ({
    estimate: est, ase1: a1, ase0: a0,
    ci: [Math.max(-1, est - z * a1), Math.min(1, est + z * a1)],
  });
  // test of S = 0
  const tied = rowT.some((v) => v > 1) || colT.some((v) => v > 1);
  const test = kendallSTest(S, n, rowT, colT, tied, options, () => labelsOf(table));
  return {
    n, concordant, discordant, S, conf,
    tauB: measure(tauB, ase.tauB), gamma: measure(gamma, ase.gamma),
    somersD: { colGivenRow: measure(dCgR, ase.somersD_colGivenRow), rowGivenCol: measure(dRgC, ase.somersD_rowGivenCol) },
    test,
  };
}

// Kendall's tau-b from paired values (x the row variable, y the column variable); same output.
export function kendallTauB(x, y, options = {}) {
  return ordinalAssociation(tableFrom(x, y), options);
}
