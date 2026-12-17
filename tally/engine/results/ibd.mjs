// Tally engine, results: isolation by distance (catalogue row 19.7; statistics batch 10, 8 Dec 2026). Plain JavaScript.
// MIT, Copyright (c) 2026 Daniel Brady.
//
//   isolationByDistance({ genotypes, population, populations, distances | coordinates },
//                       { dimension, B, level, seed, mantel, permutations, ploidy })
//
// Rousset F (1997) Genetic differentiation and estimation of gene flow from F-statistics under isolation by distance.
// Genetics 145: 1219-1228: the pairwise FST / (1 - FST) is regressed on the log of distance (two-dimensional habitat,
// dimension 2, the default) or on distance (one-dimensional, dimension 1) by ordinary least squares; the slope estimates
// 1 / (4 pi D sigma^2) in 2D and 1 / (4 D sigma^2) in 1D. The interval for the slope is a percentile bootstrap over loci
// (B resamples of the loci with replacement, each recomputing every pairwise FST as a ratio of sums, then the slope); the
// regression's own standard error is not given (the pairs are not independent). Pairwise FST comes from ./popgen.mjs (fst,
// row 19.4) run on the rows of each pair of populations: Weir and Cockerham's theta for diploid genotypes (per-locus a, b, c;
// FST = sum a / sum (a + b + c)), Hudson's ratio of sums for haploid data (ploidy 1). An estimate below 0 is kept as it is.
// The Mantel test (Pearson r between the transformed FST and the distance term over pairs, the populations permuted in the
// distance matrix, one-sided P = (count of permuted r >= observed r, + 1) / (permutations + 1), every arrangement when
// k! <= permutations + 1) is given only with options.mantel true, and is labelled weak (Guillot and Rousset 2013). Partial
// Mantel tests are not offered.
//
// Input. genotypes: rows of 0, 1, 2 copies (0, 1 with ploidy 1), null for missing; population: one name per row; populations:
// the names in the order of the distance matrix (each must have rows; every row's population must be listed); distances:
// k x k, symmetric, zero diagonal, finite, not negative (positive off the diagonal for dimension 2); or coordinates: k rows
// of 1 or 2 numbers (Euclidean distance). Options: dimension 1 or 2 (default 2), B (bootstrap resamples, default 1000, 100 to
// 10000), level (default 0.95), seed (required, whole number 0 to 2^32 - 1), mantel (boolean, default false), permutations
// (default 999, 99 to 99999), ploidy 1 or 2 (default 2).
// Refusals: genotypes_missing, bad_genotypes, bad_genotype, too_few_loci, bad_population, population_not_listed,
// population_without_rows, bad_populations, duplicate_populations, too_few_populations, distances_missing, bad_distances,
// bad_coordinates, distance_not_positive, bad_dimension, bad_B, bad_level, seed_needed, bad_seed, bad_mantel,
// bad_permutations, bad_ploidy, fst_failed, fst_not_defined, fst_one, too_large.
import { refuse, plain, isList, fin, leastSquares } from './sbkit.mjs';
import { readGenotypes, readNames, readSeed, readWhole, permutations } from './sb10kit.mjs';
import { fst as popgenFst } from './popgen.mjs';
import { makeRng } from '../ranks/core.mjs';

const ID = 'isolation_by_distance';
const MAX_POPS = 200, MAX_FST_WORK = 1.5e7, MAX_BOOT_WORK = 1e9, MAX_MANTEL_WORK = 4e7;
const pearson = (x, y) => {
  const n = x.length; let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
};
const slopeOf = (x, y) => {
  const n = x.length; let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n;
  let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  return sxx > 0 ? sxy / sxx : null;
};
const quantile = (s, q) => { const h = (s.length - 1) * q, lo = Math.floor(h), hi = Math.ceil(h); return s[lo] + (h - lo) * (s[hi] - s[lo]); };

function readDistances(k, q, dimension) {
  let D;
  if (q.distances !== undefined && q.distances !== null) {
    if (q.coordinates !== undefined) return refuse(ID, 'bad_distances', { why: 'distances_or_coordinates_not_both' });
    const M = q.distances;
    if (!isList(M) || M.length !== k) return refuse(ID, 'bad_distances', { needed: k });
    D = [];
    for (let i = 0; i < k; i++) {
      if (!isList(M[i]) || M[i].length !== k) return refuse(ID, 'bad_distances', { row: i + 1 });
      const r = Array.from(M[i]); if (!r.every(v => fin(v) && v >= 0 && v <= 1e100)) return refuse(ID, 'bad_distances', { row: i + 1 });
      D.push(r);
    }
    for (let i = 0; i < k; i++) { if (D[i][i] !== 0) return refuse(ID, 'bad_distances', { why: 'diagonal_not_zero' });
      for (let j = 0; j < i; j++) if (Math.abs(D[i][j] - D[j][i]) > 1e-12 * Math.max(1, D[i][j])) return refuse(ID, 'bad_distances', { why: 'not_symmetric' }); }
  } else if (q.coordinates !== undefined && q.coordinates !== null) {
    const C = q.coordinates;
    if (!isList(C) || C.length !== k) return refuse(ID, 'bad_coordinates', { needed: k });
    const d = isList(C[0]) ? C[0].length : 0;
    if (d !== 1 && d !== 2) return refuse(ID, 'bad_coordinates');
    for (const r of C) if (!isList(r) || r.length !== d || !Array.from(r).every(v => fin(v) && Math.abs(v) <= 1e100)) return refuse(ID, 'bad_coordinates');
    D = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => { let s = 0; for (let t = 0; t < d; t++) s += (C[i][t] - C[j][t]) ** 2; return Math.sqrt(s); }));
  } else return refuse(ID, 'distances_missing');
  if (dimension === 2) for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) if (!(D[i][j] > 0)) return refuse(ID, 'distance_not_positive', { pair: [i + 1, j + 1] });
  return { D };
}

export function isolationByDistance(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const dimension = o.dimension === undefined ? 2 : o.dimension;
  if (dimension !== 1 && dimension !== 2) return refuse(ID, 'bad_dimension');
  const ploidy = o.ploidy === undefined ? 2 : o.ploidy;
  if (ploidy !== 1 && ploidy !== 2) return refuse(ID, 'bad_ploidy');
  const Bq = readWhole(ID, o.B, 1000, 100, 10000, 'bad_B'); if (Bq.ok === false) return Bq;
  const level = o.level === undefined ? 0.95 : o.level;
  if (!fin(level) || level < 0.5 || level >= 1) return refuse(ID, 'bad_level');
  const sd = readSeed(ID, o.seed); if (sd.ok === false) return sd;
  const mantel = o.mantel === undefined ? false : o.mantel;
  if (typeof mantel !== 'boolean') return refuse(ID, 'bad_mantel');
  const Pq = readWhole(ID, o.permutations, 999, 99, 99999, 'bad_permutations'); if (Pq.ok === false) return Pq;
  if (!mantel && o.permutations !== undefined) return refuse(ID, 'bad_permutations', { why: 'permutations_need_mantel' });

  const g = readGenotypes(ID, q.genotypes, { ploidy, minRows: 4 }); if (g.ok === false) return g;
  const { G, n, m } = g;
  const nm = readNames(ID, q.populations, isList(q.populations) ? q.populations.length : -1, 'populations'); if (nm.ok === false) return nm;
  const pops = nm.names, k = pops.length;
  if (k < 3) return refuse(ID, 'too_few_populations', { min: 3 });
  if (k > MAX_POPS) return refuse(ID, 'too_large', { populations: k, max: MAX_POPS });
  const at = new Map(pops.map((p, i) => [p, i]));
  if (!isList(q.population) || q.population.length !== n) return refuse(ID, 'bad_population', { needed: n });
  const code = new Int32Array(n), rows = pops.map(() => []);
  for (let i = 0; i < n; i++) {
    const p = q.population[i];
    if (typeof p !== 'string') return refuse(ID, 'bad_population', { row: i + 1 });
    if (!at.has(p)) return refuse(ID, 'population_not_listed', { row: i + 1, population: p });
    code[i] = at.get(p); rows[code[i]].push(i);
  }
  const empty = rows.findIndex(r => !r.length); if (empty >= 0) return refuse(ID, 'population_without_rows', { population: pops[empty] });
  const dd = readDistances(k, q, dimension); if (dd.ok === false) return dd;
  const D = dd.D, P = k * (k - 1) / 2;
  if ((k - 1) * n * m > MAX_FST_WORK) return refuse(ID, 'too_large', { work: (k - 1) * n * m, max: MAX_FST_WORK });
  if ((Bq.value + 1) * P * m > MAX_BOOT_WORK) return refuse(ID, 'too_large', { work: (Bq.value + 1) * P * m, max: MAX_BOOT_WORK });
  if (mantel && (Pq.value + 1) * P > MAX_MANTEL_WORK) return refuse(ID, 'too_large', { work: (Pq.value + 1) * P, max: MAX_MANTEL_WORK });

  // per pair and locus: the numerator and denominator of FST (0 and 0 for a locus the estimator leaves out)
  const num = [], den = [], pairs = [], warnings = new Set();
  for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) {
    const idx = rows[a].concat(rows[b]);
    const sub = idx.map(i => Array.from(G[i], v => (Number.isNaN(v) ? null : v))), lab = idx.map(i => (code[i] === a ? 'a' : 'b'));
    let f;
    try { f = popgenFst(sub, lab, { ploidy }); } catch (e) { return refuse(ID, 'fst_failed', { pair: [pops[a], pops[b]], message: String(e && e.message || e).slice(0, 300) }); }
    const nu = new Float64Array(m), de = new Float64Array(m);
    if (ploidy === 2) { const w = f.weirCockerham; for (let l = 0; l < m; l++) if (w.a[l] !== null) { nu[l] = w.a[l]; de[l] = w.a[l] + w.b[l] + w.c[l]; } }
    else { const h = f.hudson; for (let l = 0; l < m; l++) if (h.numerator[l] !== null) { nu[l] = h.numerator[l]; de[l] = h.denominator[l]; } }
    let sn = 0, sdn = 0; for (let l = 0; l < m; l++) { sn += nu[l]; sdn += de[l]; }
    if (!(sdn > 0)) return refuse(ID, 'fst_not_defined', { pair: [pops[a], pops[b]] });
    const F = sn / sdn;
    if (F >= 1) return refuse(ID, 'fst_one', { pair: [pops[a], pops[b]] });
    if (F < 0) warnings.add('negative_pairwise_fst_kept');
    for (const w of f.warnings) if (/left_out|untyped/.test(w)) warnings.add('loci_left_out_in_some_pairs');
    num.push(nu); den.push(de);
    const d = D[a][b];
    pairs.push({ populations: [pops[a], pops[b]], distance: d, fst: F, fstRatio: F / (1 - F), x: dimension === 2 ? Math.log(d) : d, a, b });
  }
  const x = pairs.map(p => p.x), y = pairs.map(p => p.fstRatio);
  const fit = leastSquares(x.map(v => [1, v]), y);
  if (fit.rank < 2) return refuse(ID, 'bad_distances', { why: 'distances_all_equal' });
  const [intercept, slope] = fit.coef;

  // bootstrap over loci
  const rng = makeRng(sd.seed), B = Bq.value, w = new Float64Array(m), boot = [], yb = new Array(P);
  let skipped = 0;
  for (let r = 0; r < B; r++) {
    w.fill(0); for (let l = 0; l < m; l++) w[rng.below(m)]++;
    let ok = true;
    for (let t = 0; t < P && ok; t++) {
      const nu = num[t], de = den[t]; let sn = 0, sdn = 0;
      for (let l = 0; l < m; l++) if (w[l]) { sn += w[l] * nu[l]; sdn += w[l] * de[l]; }
      const F = sn / sdn; if (!(sdn > 0) || !(F < 1)) ok = false; else yb[t] = F / (1 - F);
    }
    const s = ok ? slopeOf(x, yb) : null;
    if (s === null) skipped++; else boot.push(s);
  }
  boot.sort((u, v) => u - v);
  const alpha = (1 - level) / 2;
  const interval = boot.length >= 0.9 * B ? [quantile(boot, alpha), quantile(boot, 1 - alpha)] : null;
  if (skipped) warnings.add('bootstrap_resamples_skipped_fst_not_defined');

  let mantelOut = null;
  if (mantel) {
    const r0 = pearson(x, y);
    if (r0 === null) mantelOut = { r: null, reason: 'no_variation' };
    else {
      const xm = new Float64Array(P); let hits = 0;
      const tol = 1e-12 * Math.max(1, Math.abs(r0));
      const run = permutations(k, Pq.value, sd.seed, p => {
        let t = 0; for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) { const d = D[p[a]][p[b]]; xm[t++] = dimension === 2 ? Math.log(d) : d; }
        const r = pearson(xm, y); if (r !== null && r >= r0 - tol) hits++;
      });
      mantelOut = { r: r0, p: hits / run.count, exact: run.exact, permutations: run.count - 1, alternative: 'greater', label: 'mantel_test_is_weak' };
    }
  }
  return {
    estimator: ploidy === 2 ? 'weir_cockerham_theta' : 'hudson', dimension, transform: 'fst_over_one_minus_fst',
    distanceTerm: dimension === 2 ? 'log_distance' : 'distance', populations: pops, loci: m, individuals: n,
    pairs: pairs.map(({ a, b, ...p }) => p), intercept, slope,
    interval, level, bootstrap: { B, used: boot.length, skipped, seed: sd.seed, method: 'percentile_over_loci' },
    mantel: mantelOut, warnings: [...warnings],
  };
}
