// Exploratory factor analysis, catalogue 15.4. MIT, Copyright (c) 2026 Daniel Brady.
// Written from the published mathematics, on the Pearson correlations of the rows with every item answered:
//   Number of factors: parallel analysis (Horn 1965, Psychometrika 30:179): the eigenvalues of the correlation matrix
//       are compared, largest first, with the 95th percentile (Glorfeld 1995, Educ Psychol Meas 55:377) of the same
//       eigenvalues from data with no factors at all; factors are kept until one fails. The no-factor data are
//       either normal random numbers of the same size (Horn; their covariance matrix is drawn directly, see
//       parallelOf) or the data themselves with every item shuffled on
//       its own (Buja and Eyuboglu 1992, Multivariate Behav Res 27:509). The eigenvalue-above-1 rule is not offered.
//   Extraction: maximum likelihood (mlfactor.mjs; Joreskog 1967) or principal axis (iterated: communalities on
//       the diagonal, started at the squared multiple correlations, repeated until they stop changing; Harman 1976,
//       Modern Factor Analysis, chapter 8).
//   Rotation: oblimin (oblique, the default), varimax, promax or none (rotation.mjs).
//   Fit (maximum likelihood only): chi-square = (n - 1 - (2p + 5)/6 - 2m/3) * minimum (Bartlett 1950), on
//       ((p - m)^2 - p - m)/2 degrees of freedom.
//   Adequacy, as information: Kaiser-Meyer-Olkin measure (Kaiser 1974, Psychometrika 39:31) overall and by item,
//       sum r^2 / (sum r^2 + sum a^2) over pairs of items, a the partial correlations from the inverse matrix;
//       Bartlett's test of sphericity (Bartlett 1950), chi-square = -(n - 1 - (2p + 5)/6) ln|R| on p(p - 1)/2.
// createFactorAnalysis({ dist, createRng }): dist is the loaded distributions module; createRng the seeded generator
// of engine/resampling/rng.mjs (needed for parallel analysis only).
// Refusals { ok: false, analysis, reason }: those of common.mjs readTable, and distributions_missing,
// generator_missing, too_few_items, too_many_items, too_few_complete_rows, item_without_variation,
// correlation_matrix_singular, bad_factor_count, too_many_factors, bad_extraction, bad_rotation, bad_simulations,
// bad_percentile, bad_seed, bad_method, too_much_work_lower_the_simulations,
// table_too_large_for_permutation_use_the_normal_method, no_factor_found, not_converged, heywood_case_principal_axis,
// rotation_not_converged, rotation_failed, eigen_failed, numbers_out_of_range. Nothing here throws or returns NaN.
import { refuse, readTable, completeRows, covariance, correlation, eigSym, invertSpd, allFinite } from './common.mjs';
import { mlFactor, MAX_ITEMS } from './mlfactor.mjs';
import { varimax, oblimin, promax } from './rotation.mjs';

const CONVENTIONS = Object.freeze({
  correlations: 'Pearson correlations of complete rows (a respondent with any unanswered item is left out)',
  factors: 'when the number of factors is not given it comes from parallel analysis; the eigenvalue-above-1 rule is never used',
  extraction: 'maximum likelihood keeps uniquenesses at or above 0.005 and starts its search from three places, with more starts (one per item, up to 30 items) when a start ends on the bound or the starts disagree; principal axis is refused when a communality reaches 1',
  rotation: 'oblimin is direct quartimin without Kaiser normalisation; varimax and promax (power 4) use Kaiser normalisation; set normalize to change either',
  order: 'factors are ordered by their sum of squared loadings, each turned so that its loadings sum to a positive number',
  variance: 'after an orthogonal rotation (or none) each factor has its own share of the variance; after an oblique rotation the factors overlap, so only the sum of squared loadings per factor and the total share of all factors together are given',
  warnings: 'loading_above_one or factor_correlation_near_one mark an improper solution (usually too many factors); few_respondents_per_item marks fewer than 5 respondents per item (a rule of thumb: Gorsuch 1983; what is enough depends on the communalities, MacCallum et al. 1999)',
  rotationStarts: 'every rotation is run from five fixed starting turns and the best is kept',
  loadings: 'after an oblique rotation the loadings are pattern coefficients; structure holds the item-factor correlations',
  fit: 'the chi-square test assumes roughly normal answers and is only approximate for few-category items',
  units: 'one row per respondent; several rows for one respondent are refused',
});
const PARALLEL_CONVENTIONS = Object.freeze({
  rule: 'factors are kept, largest eigenvalue first, while the observed eigenvalue is above the stated percentile of the no-factor eigenvalues; the first failure stops the count',
  eigenvalues: 'eigenvalues of the correlation matrix itself (principal components), not of a reduced matrix',
  work: 'the number of simulations is bounded by the size of the table; when the default 1000 is too many it is lowered and the number used is reported',
  random: 'the result depends on the seed in its last digits; the seed and the number of simulations are reported so it can be repeated',
});
const WORK_LIMIT = 1.5e8; // about ten seconds of parallel analysis on an ordinary computer
const EXTRACTIONS = ['maximum-likelihood', 'principal-axis'], ROTATIONS = ['oblimin', 'varimax', 'promax', 'none'];

export function createFactorAnalysis({ dist, createRng } = {}) {
  // the table, its complete rows and their correlation matrix, or a refusal
  function prepare(A, rows, options) {
    const t = readTable(rows, options);
    if (t.error) return { stop: refuse(A, t.error, t.extra) };
    const p = t.k, c = completeRows(t.x), n = c.length;
    if (p < 3) return { stop: refuse(A, 'too_few_items') };
    if (p > MAX_ITEMS) return { stop: refuse(A, 'too_many_items') };
    if (n < p + 2) return { stop: refuse(A, 'too_few_complete_rows', { rowsGiven: t.x.length, complete: n, needed: p + 2 }) };
    const cov = covariance(c), R = correlation(cov.S);
    if (!R) return { stop: refuse(A, 'item_without_variation') };
    const Rinv = invertSpd(R);
    if (!Rinv) return { stop: refuse(A, 'correlation_matrix_singular') };
    const eig = eigSym(R);
    if (!eig) return { stop: refuse(A, 'eigen_failed') };
    return { t, c, n, p, R, Rinv, eig, dev: cov.dev, base: { n, p, units: t.units === null ? null : n, rowsGiven: t.x.length, rowsDropped: t.x.length - n, reversed: t.reversed } };
  }

  function adequacyOf(d) {
    const { R, Rinv, n, p, eig } = d;
    let r2 = 0, a2 = 0;
    const items = R.map((row, i) => {
      let ri = 0, ai = 0;
      for (let j = 0; j < p; j++) if (j !== i) { const a = -Rinv[i][j] / Math.sqrt(Rinv[i][i] * Rinv[j][j]); ri += row[j] * row[j]; ai += a * a; }
      r2 += ri; a2 += ai;
      return ri + ai > 0 ? ri / (ri + ai) : null;
    });
    const logDet = eig.values.reduce((s, v) => s + Math.log(v), 0), df = p * (p - 1) / 2;
    const chi2 = Math.max(0, -(n - 1 - (2 * p + 5) / 6) * logDet);
    return { kmo: { overall: r2 + a2 > 0 ? r2 / (r2 + a2) : null, items }, bartlett: { chi2, df, p: dist.chi2_sf(chi2, df) } };
  }

  function adequacy(rows, options = {}) {
    const A = 'factor_adequacy';
    if (!dist || typeof dist.chi2_sf !== 'function') return refuse(A, 'distributions_missing');
    const d = prepare(A, rows, options);
    if (d.stop) return d.stop;
    const out = { ok: true, analysis: A, ...d.base, ...adequacyOf(d), warnings: [] };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  // quantile by linear interpolation between order statistics (Hyndman and Fan 1996, type 7)
  const quantile = (sorted, q) => { const h = (sorted.length - 1) * q, lo = Math.floor(h), hi = Math.min(sorted.length - 1, lo + 1); return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]); };

  function parallelOf(A, d, options) {
    const simulations = options.simulations === undefined ? 1000 : options.simulations;
    const percentile = options.percentile === undefined ? 0.95 : options.percentile;
    const seed = options.seed === undefined ? 1 : options.seed;
    const method = options.method === undefined ? 'normal' : options.method;
    if (!Number.isInteger(simulations) || simulations < 100 || simulations > 100000) return { stop: refuse(A, 'bad_simulations') };
    if (!(typeof percentile === 'number' && percentile > 0 && percentile < 1)) return { stop: refuse(A, 'bad_percentile') };
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return { stop: refuse(A, 'bad_seed') };
    if (method !== 'normal' && method !== 'permutation') return { stop: refuse(A, 'bad_method') };
    if (typeof createRng !== 'function') return { stop: refuse(A, 'generator_missing') };
    if (method === 'normal' && (!dist || typeof dist.norm_quantile !== 'function')) return { stop: refuse(A, 'distributions_missing') };
    const { n, p } = d;
    // the work is bounded: eigenvalues of a p x p matrix per simulation (and, when shuffling, the correlations of n rows)
    const perSimulation = p * p * p + (method === 'permutation' ? n * p * p : 0), allowed = Math.floor(WORK_LIMIT / perSimulation);
    let count = simulations, reduced = false;
    if (allowed < 100) return { stop: refuse(A, method === 'permutation' ? 'table_too_large_for_permutation_use_the_normal_method' : 'too_much_work_lower_the_simulations', { largestAllowed: allowed }) };
    if (count > allowed) {
      if (options.simulations !== undefined) return { stop: refuse(A, 'too_much_work_lower_the_simulations', { simulations: count, largestAllowed: Math.max(allowed, 0) }) };
      count = allowed; reduced = true;
    }
    const rng = createRng(seed), z = () => dist.norm_quantile(Math.min(1 - 1e-16, Math.max(1e-16, rng.uniform())));
    // chi-square deviate: inverse chi-square of a uniform; beyond 10,000 degrees of freedom (the module's range)
    // the Wilson-Hilferty 1931 cube, there exact to about seven digits
    const chi2 = df => (df <= 1e4 ? dist.chi2_quantile(Math.min(1 - 1e-16, Math.max(1e-16, rng.uniform())), df) : df * (1 - 2 / (9 * df) + z() * Math.sqrt(2 / (9 * df))) ** 3);
    const sims = Array.from({ length: p }, () => new Array(count));
    const columns = method === 'permutation' ? Array.from({ length: p }, (_, j) => d.dev.map(row => row[j])) : null;
    for (let s = 0; s < count; s++) {
      let R;
      if (method === 'normal') {
        // the covariance matrix of n rows of p independent normal items, drawn directly (Bartlett 1933; Anderson
        // 2003, An Introduction to Multivariate Statistical Analysis, theorem 7.2.1): W = L L' with L lower
        // triangular, L_ii^2 chi-square on n - 1 - i degrees of freedom (i from 0), L_ij standard normal below
        // the diagonal. The same distribution as simulating the n x p table, at a cost that does not grow with n.
        const L = Array.from({ length: p }, (_, i) => Array.from({ length: i + 1 }, (__, j) => (i === j ? Math.sqrt(chi2(n - 1 - i)) : z())));
        const W = L.map((li, i) => L.map((lj, j) => { let t = 0; for (let q = 0; q <= Math.min(i, j); q++) t += li[q] * lj[q]; return t; }));
        R = W.map((row, i) => row.map((v, j) => (i === j ? 1 : v / Math.sqrt(W[i][i] * W[j][j]))));
      } else {
        for (const col of columns) rng.shuffle(col);
        R = correlation(covariance(Array.from({ length: n }, (_, i) => columns.map(col => col[i]))).S);
      }
      const e = R && eigSym(R);
      if (!e) return { stop: refuse(A, 'eigen_failed') };
      for (let j = 0; j < p; j++) sims[j][s] = e.values[j];
    }
    const thresholds = [], means = [];
    for (const col of sims) { means.push(col.reduce((a, v) => a + v, 0) / count); col.sort((a, b) => a - b); thresholds.push(quantile(col, percentile)); }
    let nFactors = 0;
    while (nFactors < p && d.eig.values[nFactors] > thresholds[nFactors]) nFactors++;
    return { nFactors, eigenvalues: d.eig.values.slice(), thresholds, means, percentile, simulations: count, simulationsReduced: reduced, seed, method, generator: rng.generator ?? null, conventions: PARALLEL_CONVENTIONS };
  }

  function parallel(rows, options = {}) {
    const A = 'parallel_analysis';
    const d = prepare(A, rows, options);
    if (d.stop) return d.stop;
    const r = parallelOf(A, d, options);
    if (r.stop) return r.stop;
    const out = { ok: true, analysis: A, ...d.base, ...r, warnings: [...(r.nFactors === 0 ? ['no_factor_found'] : []), ...(r.simulationsReduced ? ['simulations_reduced_to_bound_the_work'] : [])] };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  // principal axis: communalities h on the diagonal until they stop changing
  function principalAxis(R, Rinv, m) {
    const p = R.length;
    let h = Rinv.map((row, i) => 1 - 1 / row[i]), loadings = null;
    for (let it = 0; it < 10000; it++) {
      const e = eigSym(R.map((row, i) => row.map((v, j) => (i === j ? h[i] : v))));
      if (!e) return { error: 'eigen_failed' };
      loadings = R.map((_, i) => Array.from({ length: m }, (__, q) => e.vectors[i][q] * Math.sqrt(Math.max(e.values[q], 0))));
      const next = loadings.map(row => row.reduce((s, v) => s + v * v, 0));
      if (next.some(v => v >= 1)) return { error: 'heywood_case_principal_axis' };
      let change = 0;
      for (let i = 0; i < p; i++) change = Math.max(change, Math.abs(next[i] - h[i]));
      h = next;
      if (change < 1e-10) return { loadings, communalities: h, iterations: it + 1 };
    }
    return { error: 'not_converged' };
  }

  // columns by variance explained (largest first), each with a positive sum; phi follows
  function tidy(L, phi) {
    const m = L[0].length, ss = Array.from({ length: m }, (_, j) => L.reduce((s, row) => s + row[j] * row[j], 0));
    const order = ss.map((_, j) => j).sort((a, b) => ss[b] - ss[a]);
    const sign = order.map(j => (L.reduce((s, row) => s + row[j], 0) < 0 ? -1 : 1));
    return { loadings: L.map(row => order.map((j, q) => row[j] * sign[q])), phi: phi ? order.map((a, i) => order.map((b, j) => (i === j ? 1 : phi[a][b] * sign[i] * sign[j]))) : null };
  }

  function analyse(rows, options = {}) {
    const A = 'factor_analysis';
    if (!dist || typeof dist.chi2_sf !== 'function') return refuse(A, 'distributions_missing');
    const d = prepare(A, rows, options);
    if (d.stop) return d.stop;
    const { n, p, R, Rinv } = d;
    const extraction = options.extraction === undefined ? 'maximum-likelihood' : options.extraction;
    const rotation = options.rotation === undefined ? 'oblimin' : options.rotation;
    if (!EXTRACTIONS.includes(extraction)) return refuse(A, 'bad_extraction');
    if (!ROTATIONS.includes(rotation)) return refuse(A, 'bad_rotation');
    let m = options.nFactors, par = null;
    const earlyWarnings = [];
    if (m === undefined) {
      par = parallelOf(A, d, options.parallel && typeof options.parallel === 'object' ? options.parallel : {});
      if (par.stop) return par.stop;
      m = par.nFactors;
      if (m === 0) return refuse(A, 'no_factor_found', { eigenvalues: par.eigenvalues, thresholds: par.thresholds });
      if (par.simulationsReduced) earlyWarnings.push('simulations_reduced_to_bound_the_work');
    } else if (!Number.isInteger(m) || m < 1) return refuse(A, 'bad_factor_count');
    const df = ((p - m) * (p - m) - p - m) / 2;
    if (m >= p || df < 0) return refuse(A, 'too_many_factors', { nFactors: m, items: p, fromParallelAnalysis: par !== null });
    const warnings = earlyWarnings;
    let unrotated, uniquenesses, fit = null, atBound = [];
    if (extraction === 'maximum-likelihood') {
      const f = mlFactor(R, m);
      if (f.error) return refuse(A, f.error);
      if (!f.converged) return refuse(A, 'not_converged');
      unrotated = f.loadings; uniquenesses = f.uniquenesses.slice(); atBound = f.atBound;
      if (atBound.length > 0) warnings.push('uniqueness_at_lower_bound');
      const chi2 = df > 0 ? Math.max(0, (n - 1 - (2 * p + 5) / 6 - 2 * m / 3) * f.objective) : null;
      fit = { objective: f.objective, chi2, df, p: df > 0 ? dist.chi2_sf(chi2, df) : null };
    } else {
      const f = principalAxis(R, Rinv, m);
      if (f.error) return refuse(A, f.error);
      unrotated = f.loadings; uniquenesses = f.communalities.map(h => 1 - h);
    }
    const normalize = options.normalize === undefined ? rotation !== 'oblimin' : options.normalize === true;
    let rot = { loadings: unrotated, phi: null, converged: true };
    if (m > 1 && rotation !== 'none') {
      rot = rotation === 'varimax' ? varimax(unrotated, { normalize }) : rotation === 'oblimin' ? oblimin(unrotated, { normalize }) : promax(unrotated, { normalize });
      if (rot.error) return refuse(A, rot.error);
      if (!rot.converged) return refuse(A, 'rotation_not_converged');
    }
    const oblique = m > 1 && (rotation === 'oblimin' || rotation === 'promax');
    const { loadings, phi } = tidy(rot.loadings, oblique ? rot.phi : null);
    const structure = phi ? loadings.map(row => row.map((_, j) => row.reduce((s, v, q) => s + v * phi[q][j], 0))) : null;
    const communalities = uniquenesses.map(u => 1 - u);
    const ss = Array.from({ length: m }, (_, j) => loadings.reduce((s, row) => s + row[j] * row[j], 0));
    const totalCommunality = communalities.reduce((s, v) => s + v, 0);
    let running = 0;
    if (loadings.some(row => row.some(v => Math.abs(v) > 1))) warnings.push('loading_above_one');
    if (phi && phi.some((row, i) => row.some((v, j) => i !== j && Math.abs(v) > 0.95))) warnings.push('factor_correlation_near_one');
    if (n < 5 * p) warnings.push('few_respondents_per_item');
    const out = { ok: true, analysis: A, ...d.base, nFactors: m, nFactorsFrom: par ? 'parallel_analysis' : 'given', extraction, rotation: m > 1 ? rotation : 'none', normalize: m > 1 && rotation !== 'none' ? normalize : null,
      loadings, structure, factorCorrelations: phi, communalities, uniquenesses,
      variance: { sumSquaredLoadings: ss, proportion: phi ? null : ss.map(v => v / p), cumulative: phi ? null : ss.map(v => (running += v / p)), totalCommunality, totalProportion: totalCommunality / p },
      fit, itemsAtLowerBound: atBound, eigenvalues: d.eig.values.slice(), parallel: par, ...adequacyOf(d), conventions: CONVENTIONS, warnings };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  return Object.freeze({ analyse, parallel, adequacy });
}
