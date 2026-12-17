// Tally distance-based tests: PERMANOVA (one or more factors and covariates, sequential or
// marginal sums of squares, permutations within strata), PERMDISP (homogeneity of
// multivariate dispersions, the check that goes with PERMANOVA), the Mantel test, and the
// distance matrices they take (Euclidean, Bray-Curtis). Plain JavaScript, no page.
//
// Written from formulas only (no code read from any package; vegan is GPL, its numbers are
// used in the tests, never its code):
//   Anderson (2001) Austral Ecol 26:32 and McArdle and Anderson (2001) Ecology 82:290
//     (PERMANOVA: pseudo-F from the Gower-centred matrix G = -1/2 J D^2 J, SS = tr(H G)).
//   Gower (1966) Biometrika 53:325 (the centred matrix); Legendre and Legendre (2012)
//     Numerical Ecology, 3rd ed., 10.5 (Mantel), 11.3 (PERMANOVA by RDA on G).
//   Anderson (2006) Biometrics 62:245; Anderson, Ellingsen and McArdle (2006) Ecol Lett 9:683
//     (PERMDISP: distances to group centroids in the principal-coordinate space, one-way ANOVA,
//     residuals permuted).
//   Mantel (1967) Cancer Res 27:209.
//   Monte Carlo P = (count + 1) / (B + 1): Davison and Hinkley (1997) 4.2; Phipson and Smyth
//     (2010) Stat Appl Genet Mol Biol 9:39.
//
// Usage: const dt = createDistanceTests({ la, dist });   // dist: { fSf } from ../lm/boost-dist.mjs
// Every random draw is from ../resampling/rng.mjs (seeded xoshiro128**): the same seed gives
// the same permutations, so the same P, in every engine. Bad input is refused with a TypeError
// that starts 'distance: '.
//
// Permutations. A permutation p (0-based) rearranges the observations: the permuted distance
// matrix is D*[i][j] = D[p[i]][p[j]], the design fixed. This is the scheme of vegan adonis2
// (2.6.4), checked by giving both programs the same permutations: for every term, sequential or
// marginal, the rows of G are permuted and the denominator is the residual of the full model.
// strata: one label per observation; observations are then permuted only within their stratum.

import { designMatrix, RANK_TOL } from '../lm/lm.mjs';
import { createRng, GENERATOR } from '../resampling/rng.mjs';

const bad = message => { throw new TypeError('distance: ' + message); };
export const PERM_DEFAULT = 9999; // TA-G11-3 and TA-G11-10 (decided 19 November 2026)
export const PERM_MAX = 1000000;
export const N_MAX = 1448; // objects (an n by n matrix within 2^21 entries, as ../linalg)
// A permuted statistic counts as "as extreme" when it is within this much of the observed one
// (relative to max(|observed|, 1)): rounding in the last digit must not move the count.
export const TIE_TOL = 1e-9;

// ---------------------------------------------------------------- input checks
function distanceInput(D, what) {
  if (!Array.isArray(D) || D.length < 3) bad(what + ': a square distance matrix of at least 3 objects is needed');
  const n = D.length;
  if (n > N_MAX) bad(what + ': at most ' + N_MAX + ' objects');
  let big = 0;
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(D[i]) || D[i].length !== n) bad(what + ': the distance matrix must be square');
    for (let j = 0; j < n; j++) {
      const v = D[i][j];
      if (typeof v !== 'number' || !Number.isFinite(v)) bad(what + ': distances must be finite numbers (row ' + (i + 1) + ')');
      if (v < 0) bad(what + ': a distance is negative (row ' + (i + 1) + ')');
      big = Math.max(big, v);
    }
  }
  const tol = 1e-12 * Math.max(big, 1e-300);
  for (let i = 0; i < n; i++) {
    if (D[i][i] > tol) bad(what + ': the diagonal of a distance matrix must be 0');
    for (let j = 0; j < i; j++) if (Math.abs(D[i][j] - D[j][i]) > tol) bad(what + ': the distance matrix is not symmetric (rows ' + (j + 1) + ' and ' + (i + 1) + ')');
  }
  if (!(big > 0)) bad(what + ': every distance is 0');
  return n;
}

function labelsInput(g, n, what, name) {
  if (!g || g.length !== n) bad(what + ': one ' + name + ' label per object is needed');
  const out = Array.from(g, (u, i) => {
    if (u == null || u === '' || (typeof u === 'number' && !Number.isFinite(u))) bad(what + ': a ' + name + ' label is missing (object ' + (i + 1) + ')');
    return typeof u === 'number' ? 'n' + u : 's' + String(u);
  });
  const levels = Array.from(new Set(out));
  const index = new Map(levels.map((l, i) => [l, i]));
  return { code: out.map(u => index.get(u)), k: levels.length, levels: levels.map(l => (l[0] === 'n' ? Number(l.slice(1)) : l.slice(1))) };
}

function countInput(B) {
  if (!Number.isInteger(B) || B < 1 || B > PERM_MAX) bad('permutations must be a whole number from 1 to ' + PERM_MAX);
  return B;
}

// ---------------------------------------------------------------- permutations
/**
 * The permutations a test will use: `B` index arrays (0-based) from the seeded generator,
 * each a Fisher-Yates shuffle (within strata when given). Exported so a result can be
 * reproduced, and handed to another program, exactly.
 */
export function permutations(n, B, seed, strata = null) {
  if (!Number.isInteger(n) || n < 2) bad('permutations: n must be a whole number of at least 2');
  countInput(B);
  const rng = createRng(seed);
  const blocks = [];
  if (strata == null) blocks.push(Array.from({ length: n }, (_, i) => i));
  else {
    const s = labelsInput(strata, n, 'permutations', 'stratum');
    for (let b = 0; b < s.k; b++) blocks.push([]);
    s.code.forEach((b, i) => blocks[b].push(i));
  }
  const out = new Array(B);
  for (let b = 0; b < B; b++) {
    const p = new Int32Array(n);
    for (const block of blocks) {
      const moved = rng.shuffle(block.slice());
      block.forEach((pos, k) => { p[pos] = moved[k]; });
    }
    out[b] = p;
  }
  return out;
}

// The permutations to use: supplied (options.permutationMatrix, checked) or drawn from the seed.
export function permutationSet(n, options, what) {
  if (options.permutationMatrix != null) {
    const M = options.permutationMatrix;
    if (!Array.isArray(M) || M.length < 1 || M.length > PERM_MAX) bad(what + ': permutationMatrix must be a list of 1 to ' + PERM_MAX + ' permutations');
    const seen = new Uint8Array(n);
    const s = options.strata != null ? labelsInput(options.strata, n, what, 'stratum') : null;
    const rows = M.map((p, b) => {
      if (!p || p.length !== n) bad(what + ': permutation ' + (b + 1) + ' must have ' + n + ' entries');
      seen.fill(0);
      for (let i = 0; i < n; i++) {
        const v = p[i];
        if (!Number.isInteger(v) || v < 0 || v >= n || seen[v]) bad(what + ': permutation ' + (b + 1) + ' is not a rearrangement of 0 to ' + (n - 1));
        seen[v] = 1;
      }
      if (s) {
        for (let i = 0; i < n; i++) if (s.code[p[i]] !== s.code[i]) bad(what + ': permutation ' + (b + 1) + ' moves an object out of its stratum');
      }
      return Int32Array.from(p);
    });
    return { perms: rows, seed: null, source: 'supplied' };
  }
  const B = countInput(options.permutations ?? PERM_DEFAULT);
  const seed = options.seed ?? 1;
  return { perms: permutations(n, B, seed, options.strata ?? null), seed, source: 'seeded' };
}

const isExtreme = (stat, obs, alternative = 'greater') => {
  const tol = TIE_TOL * Math.max(Math.abs(obs), 1);
  if (alternative === 'greater') return stat >= obs - tol;
  if (alternative === 'less') return stat <= obs + tol;
  return Math.abs(stat) >= Math.abs(obs) - tol;
};
const pValue = (count, B) => (count + 1) / (B + 1);
const describe = (set, strata) => ({ permutations: set.perms.length, seed: set.seed, source: set.source, generator: set.source === 'seeded' ? GENERATOR : null, strata: strata != null });

// ---------------------------------------------------------------- distances
/** Euclidean distances between the rows of X. */
export function euclideanDistances(X) {
  const n = X.length, D = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    let s = 0;
    for (let k = 0; k < X[i].length; k++) { const d = X[i][k] - X[j][k]; s += d * d; }
    D[i][j] = D[j][i] = Math.sqrt(s);
  }
  return D;
}
/** Bray-Curtis dissimilarity sum|x - y| / sum(x + y) between rows of counts (not negative). */
export function brayCurtis(X) {
  if (!Array.isArray(X) || X.length < 2) bad('brayCurtis: at least two rows are needed');
  const p = X[0]?.length;
  X.forEach((r, i) => {
    if (!Array.isArray(r) || r.length !== p) bad('brayCurtis: rows must have equal length');
    r.forEach(v => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) bad('brayCurtis: values must be finite and not negative (row ' + (i + 1) + ')'); });
    if (!r.some(v => v > 0)) bad('brayCurtis: row ' + (i + 1) + ' is all zero (the dissimilarity is undefined)');
  });
  const n = X.length, D = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    let a = 0, b = 0;
    for (let k = 0; k < p; k++) { a += Math.abs(X[i][k] - X[j][k]); b += X[i][k] + X[j][k]; }
    D[i][j] = D[j][i] = a / b;
  }
  return D;
}

// G = -1/2 J D^2 J (Gower's centred matrix), as flat rows of Float64Array.
function gower(D) {
  const n = D.length, A = Array.from({ length: n }, (_, i) => Float64Array.from(D[i], v => -0.5 * v * v));
  const rm = A.map(r => r.reduce((s, v) => s + v, 0) / n);
  const gm = rm.reduce((s, v) => s + v, 0) / n;
  return A.map((r, i) => r.map((v, j) => v - rm[i] - rm[j] + gm));
}

export function createDistanceTests({ la, dist } = {}) {
  if (!la || typeof la.svd !== 'function') bad('createDistanceTests needs the linear algebra module (loadLinalg)');
  const pF = (f, d1, d2) => (dist && d1 > 0 && d2 > 0 && Number.isFinite(f) ? dist.fSf(f, d1, d2) : NaN);

  // Orthonormal basis (n by rank, as columns of Float64Array) of the given model-matrix columns.
  function basis(X, cols) {
    if (cols.length === 0) return [];
    const n = X.length;
    const M = X.map(r => cols.map(j => r[j]));
    for (let c = 0; c < cols.length; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += M[i][c] * M[i][c];
      const f = s > 0 ? 1 / Math.sqrt(s) : 1;
      for (let i = 0; i < n; i++) M[i][c] *= f;
    }
    const { s, U } = la.svd(M), top = s[0] || 0, out = [];
    for (let c = 0; c < s.length; c++) if (s[c] > RANK_TOL * top) out.push(Float64Array.from(U, r => r[c]));
    return out;
  }
  // tr(Q Q' G*) with G*[i][j] = G[p[i]][p[j]] (p null: G itself).
  function traceHG(Q, G, p) {
    const n = G.length;
    let t = 0;
    for (const q of Q) {
      for (let i = 0; i < n; i++) {
        const gi = G[p ? p[i] : i];
        let s = 0;
        if (p) for (let j = 0; j < n; j++) s += gi[p[j]] * q[j];
        else for (let j = 0; j < n; j++) s += gi[j] * q[j];
        t += q[i] * s;
      }
    }
    return t;
  }
  // tr(Q Q' G*) for every basis in `list` at once, G*[i][j] = G[p[i]][p[j]]. Uses
  // q' G* q = v' G v with v[p[i]] = q[i], so G is read row by row in order (no scattered
  // access), each row is read once for all the basis columns, four at a time, and only the
  // upper triangle is used (G is symmetric).
  function tracesPermuted(list, G, p) {
    const n = G.length, vecs = [], owner = [];
    list.forEach((Q, b) => Q.forEach(q => {
      const v = new Float64Array(n);
      for (let i = 0; i < n; i++) v[p[i]] = q[i];
      vecs.push(v); owner.push(b);
    }));
    const K = vecs.length, acc = new Float64Array(K);
    for (let a = 0; a < n; a++) {
      const ga = G[a];
      let k = 0;
      for (; k + 3 < K; k += 4) {
        const v0 = vecs[k], v1 = vecs[k + 1], v2 = vecs[k + 2], v3 = vecs[k + 3];
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
        for (let j = a + 1; j < n; j++) { const g = ga[j]; s0 += g * v0[j]; s1 += g * v1[j]; s2 += g * v2[j]; s3 += g * v3[j]; }
        const d = ga[a];
        acc[k] += v0[a] * (2 * s0 + d * v0[a]); acc[k + 1] += v1[a] * (2 * s1 + d * v1[a]);
        acc[k + 2] += v2[a] * (2 * s2 + d * v2[a]); acc[k + 3] += v3[a] * (2 * s3 + d * v3[a]);
      }
      for (; k < K; k++) {
        const v = vecs[k];
        let s0 = 0;
        for (let j = a + 1; j < n; j++) s0 += ga[j] * v[j];
        acc[k] += v[a] * (2 * s0 + ga[a] * v[a]);
      }
    }
    const out = new Map(list.map(Q => [Q, 0]));
    for (let k = 0; k < K; k++) { const Q = list[owner[k]]; out.set(Q, out.get(Q) + acc[k]); }
    return out;
  }

  /**
   * PERMANOVA. D: n by n distances; model: { terms: ['A', 'B', 'A:B', 'x'], factors? } as in
   * ../lm (a column of text, or one declared in `factors`, is a factor); data: { name: column }.
   * options: by 'terms' (default: sequential, type I, as vegan adonis2 by = "terms"), 'margin'
   * (each term after all the others, as adonis2 by = "margin": only terms not contained in
   * another term are tested, so with A:B in the model only A:B is) or 'overall' (the whole
   * model); permutations (default 9,999), seed (default 1), strata, permutationMatrix.
   * Returns { n, by, rows: [{ term, df, ss, r2, F, p, pF }], residual { df, ss, r2 },
   * total { df, ss }, permutations, seed, source, generator, strata, row(label) }.
   * p is the permutation P; pF the F-distribution P (exact only for Euclidean distances with
   * normal errors; given for comparison, not the result).
   */
  function permanova(D, model, data, options = {}) {
    const n = distanceInput(D, 'permanova');
    if (model == null || data == null) bad('permanova: a model and data are needed');
    const by = options.by ?? 'terms';
    if (!['terms', 'margin', 'overall'].includes(by)) bad('permanova: by must be "terms", "margin" or "overall"');
    if (!Array.isArray(model.terms) || model.terms.length === 0) bad('permanova: model.terms must list at least one term');
    if (model.weights != null) bad('permanova: weights are not supported');
    const name = '\u0000response';
    let d;
    try { d = designMatrix({ ...model, intercept: true, response: name }, { ...data, [name]: new Array(n).fill(0) }); }
    catch (e) { return bad('permanova: ' + e.message.replace(/^lm: /, '')); }
    if (d.n !== n) bad('permanova: the data have ' + d.n + ' rows and the distance matrix ' + n + ' objects');
    const G = gower(D);
    let total = 0;
    for (let i = 0; i < n; i++) total += G[i][i];
    const terms = d.terms;
    const colsOf = list => [0].concat(...list.map(t => t.columns)).sort((a, b) => a - b);
    const full = basis(d.X, colsOf(terms)), dfRes = n - full.length;
    if (dfRes < 1) bad('permanova: no residual degrees of freedom (the model fits every object)');
    // Each tested row: the bases with and without the term.
    let tests;
    if (by === 'terms') tests = terms.map((t, i) => ({ term: t.label, a: basis(d.X, colsOf(terms.slice(0, i))), b: i === terms.length - 1 ? full : basis(d.X, colsOf(terms.slice(0, i + 1))) }));
    else if (by === 'margin') {
      const inside = (a, b) => a.vars.length < b.vars.length && a.vars.every(u => b.vars.includes(u));
      tests = terms.filter(t => !terms.some(u => u !== t && inside(t, u))).map(t => ({ term: t.label, a: basis(d.X, colsOf(terms.filter(u => u !== t))), b: full }));
    } else tests = [{ term: 'Model', a: basis(d.X, [0]), b: full }];
    // An exact fit: a residual sum of squares that is rounding error beside the total is 0. F is then infinite, and
    // a relabeling counts as "as extreme" only when it fits exactly too (as given, F was noise near 1e15 and the
    // comparison of two such numbers decided P).
    const EXACT = 1e-12, trFull = traceHG(full, G, null), exactFit = !(total - trFull > EXACT * total), ssRes = exactFit ? 0 : total - trFull;
    const rows = tests.map(t => {
      const df = t.b.length - t.a.length;
      const ss = traceHG(t.b, G, null) - traceHG(t.a, G, null);
      const F = df > 0 ? (ss / df) / (ssRes / dfRes) : NaN;
      return { term: t.term, df, ss, r2: ss / total, F, p: NaN, pF: pF(F, df, dfRes), reduced: df < 1, count: 0 };
    });
    const set = permutationSet(n, options, 'permanova');
    // Every distinct basis (the full model, nested sequential models) traced once per
    // permutation, all in one pass over G.
    const distinct = [...new Set([full].concat(...tests.map(t => [t.a, t.b])))];
    for (const p of set.perms) {
      const traces = tracesPermuted(distinct, G, p);
      const tr = Q => traces.get(Q);
      const res = total - tr(full) > EXACT * total ? total - tr(full) : 0;
      tests.forEach((t, k) => {
        const r = rows[k];
        if (!(r.df > 0)) return;
        const F = ((tr(t.b) - tr(t.a)) / r.df) / (res / dfRes);
        if (r.F === Infinity ? F === Infinity : isExtreme(F, r.F)) r.count++;
      });
    }
    const B = set.perms.length;
    for (const r of rows) { if (r.df > 0) r.p = pValue(r.count, B); delete r.count; }
    return {
      n, by, rows, residual: { df: dfRes, ss: ssRes, r2: ssRes / total }, total: { df: n - 1, ss: total },
      ...describe(set, options.strata), row: label => rows.find(r => r.term === label), ...(exactFit ? { exactFit: true } : {}),
    };
  }

  // One-way ANOVA F of z on groups (code 0..k-1).
  function oneWay(z, code, k) {
    const n = z.length, m = new Array(k).fill(0), c = new Array(k).fill(0);
    code.forEach((g, i) => { m[g] += z[i]; c[g]++; });
    for (let g = 0; g < k; g++) m[g] /= c[g];
    const grand = z.reduce((s, v) => s + v, 0) / n;
    let ssb = 0, ssw = 0;
    for (let g = 0; g < k; g++) ssb += c[g] * (m[g] - grand) ** 2;
    z.forEach((v, i) => { ssw += (v - m[code[i]]) ** 2; });
    return { F: (ssb / (k - 1)) / (ssw / (n - k)), ssb, ssw, means: m, counts: c };
  }

  // Squared distance of each object to its group centroid from G alone (no coordinates):
  // G_ii - 2 mean_j G_ij + mean_jk G_jk over the group (squared; the caller truncates and roots).
  function centroidDistances(G, members, code, n) {
    const inner = members.map(m => { let s = 0; for (const j of m) for (const k of m) s += G[j][k]; return s / (m.length * m.length); });
    const z = new Array(n);
    for (let i = 0; i < n; i++) {
      const m = members[code[i]];
      let s = 0;
      for (const j of m) s += G[i][j];
      z[i] = G[i][i] - 2 * s / m.length + inner[code[i]];
    }
    return z;
  }

  // Spatial median (the point minimising the sum of Euclidean distances) of the rows idx of X
  // on the columns cols: Weiszfeld's iteration with the Vardi and Zhang (2000, PNAS 97:1423)
  // step when the iterate lands on a data point; started at the centroid, stopped when a step
  // is below 1e-13 of the spread of the points (or after 100,000 steps).
  const unconverged = { count: 0 };
  function spatialMedian(X, idx, cols) {
    const d = cols.length, m = idx.length;
    if (!d) return [];
    const P = idx.map(i => cols.map(c => X[i][c]));
    let y = new Array(d).fill(0);
    P.forEach(r => r.forEach((v, j) => { y[j] += v / m; }));
    let spread = 0;
    P.forEach(r => r.forEach((v, j) => { spread += (v - y[j]) ** 2; }));
    spread = Math.sqrt(spread / m);
    if (!(spread > 0)) return y;
    const eps = 1e-14 * spread;
    for (let it = 0; it < 100000; it++) {
      const T = new Array(d).fill(0), R = new Array(d).fill(0);
      let wsum = 0, eta = 0;
      for (const r of P) {
        let s = 0;
        for (let j = 0; j < d; j++) s += (r[j] - y[j]) ** 2;
        const dist = Math.sqrt(s);
        if (dist <= eps) { eta++; continue; }
        wsum += 1 / dist;
        for (let j = 0; j < d; j++) { T[j] += r[j] / dist; R[j] += (r[j] - y[j]) / dist; }
      }
      if (wsum === 0) return y;
      let next;
      if (eta === 0) next = T.map(v => v / wsum);
      else {
        const rr = Math.sqrt(R.reduce((a, v) => a + v * v, 0));
        if (rr <= eta) return y; // the data point under the iterate is the median
        const g = eta / rr;
        next = T.map((v, j) => (1 - g) * v / wsum + g * y[j]);
      }
      let step = 0;
      for (let j = 0; j < d; j++) step += (next[j] - y[j]) ** 2;
      y = next;
      if (Math.sqrt(step) <= 1e-13 * spread) return y;
    }
    unconverged.count++;
    return y;
  }
  // Principal coordinates of G (vegan's axis rule), then each object's distance to its
  // group's spatial median: positive axes add, negative axes subtract (as the centroid form).
  function medianDistances(G, members, code, n) {
    const e = la.eigSym(G.map(r => Array.from(r)));
    const top = Math.max(...e.values), TOL = 1.4901161193847656e-8, keep = [];
    e.values.forEach((v, j) => { if (Math.abs(v) > Math.max(TOL, TOL * top)) keep.push(j); });
    const X = Array.from({ length: n }, (_, i) => keep.map(j => e.vectors[i][j] * Math.sqrt(Math.abs(e.values[j]))));
    const pos = [], neg = [];
    keep.forEach((j, a) => (e.values[j] > 0 ? pos : neg).push(a));
    const med = members.map(m => ({ p: spatialMedian(X, m, pos), q: spatialMedian(X, m, neg) }));
    return Array.from({ length: n }, (_, i) => {
      const c = med[code[i]];
      let sq = 0;
      pos.forEach((a, t) => { sq += (X[i][a] - c.p[t]) ** 2; });
      neg.forEach((a, t) => { sq -= (X[i][a] - c.q[t]) ** 2; });
      return sq;
    });
  }

  /**
   * PERMDISP: are the groups equally spread? D: n by n distances; groups: one label per object.
   * The distance of each object to its group centroid in the principal-coordinate space of D
   * (negative eigenvalues, from non-Euclidean distances, subtract: z^2 = (G_ii - 2 mean_j G_ij
   * + mean_jk G_jk) over the group, set to 0 when negative, as vegan betadisper type = "centroid"), then the one-way
   * ANOVA F of z. Permutation P: the residuals r = z - group mean are permuted and the F is
   * that of r[p] on the groups (r has no group effect, so r[p] is a draw under the null), as
   * vegan permutest.betadisper (checked with the same permutations). options: type 'median' (default, as vegan betadisper
   * since 29 Nov 2026; before that 'centroid') or 'centroid'. 'median': the distance to the group's spatial median instead, found in the
   * principal coordinates of D (axes with |eigenvalue| > 1.49e-8 times max(1, the largest)),
   * separately on the axes of positive and of negative eigenvalues, as vegan betadisper type =
   * "median" (vegan's optimiser stops early; Tally iterates to convergence); biasAdjust (multiply z by sqrt(n_g / (n_g - 1)),
   * default false), permutations, seed, strata, permutationMatrix.
   * Returns { n, type, negativeSquared (objects whose squared distance was negative and set to
   * 0, as vegan), medianConverged, groups, counts, distances (z), meanDistance (per group), F, df1, df2, pF, p,
   * permutations, seed, source, generator, strata }.
   */
  function permdisp(D, groups, options = {}) {
    const n = distanceInput(D, 'permdisp');
    const g = labelsInput(groups, n, 'permdisp', 'group');
    if (g.k < 2) bad('permdisp: at least two groups are needed');
    const counts = new Array(g.k).fill(0);
    g.code.forEach(c => counts[c]++);
    if (counts.some(c => c < 2)) bad('permdisp: every group needs at least two objects');
    if (n - g.k < 1) bad('permdisp: too few objects for this many groups');
    const type = options.type ?? 'median'; // vegan betadisper's default
    if (type !== 'centroid' && type !== 'median') bad('permdisp: type must be "centroid" or "median"');
    const G = gower(D);
    const members = Array.from({ length: g.k }, () => []);
    g.code.forEach((c, i) => members[c].push(i));
    unconverged.count = 0;
    const sq = type === 'median' ? medianDistances(G, members, g.code, n) : centroidDistances(G, members, g.code, n);
    // A negative squared distance (non-Euclidean D) is set to 0, as vegan; the count is reported.
    const negativeSquared = sq.filter(v => v < 0).length, z = sq.map(v => Math.sqrt(Math.max(v, 0)));
    if (options.biasAdjust) for (let i = 0; i < n; i++) { const m = members[g.code[i]].length; z[i] *= Math.sqrt(m / (m - 1)); }
    const obs = oneWay(z, g.code, g.k), df1 = g.k - 1, df2 = n - g.k;
    const resid = z.map((v, i) => v - obs.means[g.code[i]]);
    // No spread about the group means (every object as far from its centroid as the others of its group, e.g. groups
    // of two): F is x / 0 and permuting residuals of 0 tests nothing. No P is given (R warns of a perfect fit).
    if (!(obs.ssw > 1e-24 * z.reduce((t, v) => t + v * v, 0))) return {
      n, type, negativeSquared, medianConverged: unconverged.count === 0, groups: g.levels, counts, distances: z, meanDistance: obs.means, F: NaN, df1, df2,
      pF: NaN, p: NaN, defined: false, reason: 'no_spread_about_the_group_means', permutations: 0, seed: null, source: null, generator: null, strata: options.strata != null,
    };
    const set = permutationSet(n, options, 'permdisp');
    let count = 0;
    const zs = new Array(n);
    for (const p of set.perms) {
      for (let i = 0; i < n; i++) zs[i] = resid[p[i]];
      if (isExtreme(oneWay(zs, g.code, g.k).F, obs.F)) count++;
    }
    return {
      n, type, negativeSquared, medianConverged: unconverged.count === 0, groups: g.levels, counts, distances: z, meanDistance: obs.means, F: obs.F, df1, df2,
      pF: pF(obs.F, df1, df2), p: pValue(count, set.perms.length), defined: true, ...describe(set, options.strata),
    };
  }

  /**
   * Mantel test: the correlation between the entries below the diagonal of two distance
   * matrices of the same objects. options: method 'pearson' (default) or 'spearman' (ranks,
   * mid-ranks for ties), alternative 'greater' (default, as vegan mantel), 'less' or
   * 'two-sided', permutations, seed, strata, permutationMatrix. The objects of the first matrix
   * are permuted: D1*[i][j] = D1[p[i]][p[j]].
   * Returns { n, method, statistic (r), alternative, p, permutations, seed, source, generator, strata }.
   */
  function mantel(D1, D2, options = {}) {
    const n = distanceInput(D1, 'mantel');
    if (distanceInput(D2, 'mantel') !== n) bad('mantel: the two matrices must have the same number of objects');
    const method = options.method ?? 'pearson', alternative = options.alternative ?? 'greater';
    if (!['pearson', 'spearman'].includes(method)) bad('mantel: method must be "pearson" or "spearman"');
    if (!['greater', 'less', 'two-sided'].includes(alternative)) bad('mantel: alternative must be "greater", "less" or "two-sided"');
    const m = n * (n - 1) / 2;
    const lower = M => { const v = new Float64Array(m); let k = 0; for (let j = 0; j < n; j++) for (let i = j + 1; i < n; i++) v[k++] = M[i][j]; return v; };
    const rank = v => {
      const idx = Array.from(v.keys()).sort((a, b) => v[a] - v[b]), r = new Float64Array(v.length);
      for (let s = 0; s < idx.length;) {
        let e = s;
        while (e + 1 < idx.length && v[idx[e + 1]] === v[idx[s]]) e++;
        for (let k = s; k <= e; k++) r[idx[k]] = (s + e) / 2 + 1;
        s = e + 1;
      }
      return r;
    };
    // Values transformed to rank (Spearman) once; a permutation only rearranges them.
    const A = method === 'spearman' ? rank(lower(D1)) : lower(D1), Bv = method === 'spearman' ? rank(lower(D2)) : lower(D2);
    const centre = v => { const mu = v.reduce((s, u) => s + u, 0) / v.length; const c = v.map(u => u - mu); return { c, norm: Math.sqrt(c.reduce((s, u) => s + u * u, 0)) }; };
    const a = centre(A), b = centre(Bv);
    if (!(a.norm > 0) || !(b.norm > 0)) bad('mantel: a matrix has all its distances equal (the correlation is undefined)');
    // The first matrix as a full n by n array of centred (or ranked and centred) values.
    const M1 = Array.from({ length: n }, () => new Float64Array(n));
    { let k = 0; for (let j = 0; j < n; j++) for (let i = j + 1; i < n; i++) { M1[i][j] = M1[j][i] = a.c[k++]; } }
    let r = 0;
    for (let k = 0; k < m; k++) r += a.c[k] * b.c[k];
    r /= a.norm * b.norm;
    const set = permutationSet(n, options, 'mantel');
    let count = 0;
    for (const p of set.perms) {
      let s = 0, k = 0;
      for (let j = 0; j < n; j++) { const row = M1[p[j]]; for (let i = j + 1; i < n; i++) s += row[p[i]] * b.c[k++]; }
      if (isExtreme(s / (a.norm * b.norm), r, alternative)) count++;
    }
    return { n, method, statistic: r, alternative, p: pValue(count, set.perms.length), ...describe(set, options.strata) };
  }

  return { permanova, permdisp, mantel, permutations, euclideanDistances, brayCurtis };
}
