// Tally multivariate methods on the MAT layer (./mat.mjs): principal components, MANOVA with
// the four statistics, Hotelling's T-squared, linear discriminant analysis, classical
// multidimensional scaling and hierarchical clustering. Plain JavaScript, no page, no dependency.
//
// Written from formulas only (no code read from any package):
//   Mardia, Kent and Bibby (1979) Multivariate Analysis: ch. 3.6 (T-squared), 8 (components),
//     11 and 12 (discriminant, MANOVA), 13 (clustering), 14 (scaling).
//   Rencher (2002) Methods of Multivariate Analysis, 2nd ed.: ch. 5, 6.1 (the four statistics
//     and their F forms), 8, 9, 12.
//   Johnson and Wichern (2007) Applied Multivariate Statistical Analysis, 6th ed.: ch. 5, 6, 8, 11, 12.
//   Rao (1951) for the F form of Wilks' lambda; Pillai (1955) and Pillai and Samson (1959) for the
//     trace statistics; McKeon (1974) for the second F form of the Hotelling-Lawley trace.
//   Gower (1966) and Torgerson (1952) for classical scaling; Lance and Williams (1967) for the
//     clustering update; Ward (1963); Murtagh and Legendre (2014) for Ward on distances.
//
// Usage: const mv = createMultivariate({ la, dist });   // dist: { fSf } from ../lm/boost-dist.mjs
// Without `dist` every p is NaN. Bad input is refused with a TypeError that starts 'multivariate: '.
// Sign rule for every eigenvector, loading and discriminant vector: the entry of largest
// absolute value is positive (./mat.mjs, signOf).

import { designMatrix, RANK_TOL } from '../lm/lm.mjs';
import { createMat, shape, zeros, transpose, mul, crossprod, colMeans, centred, fixSigns, accuracyWarning, tiedGroups, ACCURACY_FACTOR, UNIT_ROUNDOFF } from './mat.mjs';

const bad = message => { throw new TypeError('multivariate: ' + message); };
export const HCLUST_MAX = 2000; // observations; the plain algorithm is cubic in time
export const MAX_ELEMENTS = 2 ** 21; // per matrix, the limit of ../linalg (so classical scaling takes at most 1448 objects)
export const HCLUST_METHODS = Object.freeze(['ward', 'average', 'complete', 'single']);

function dataMatrix(X, what) {
  let size;
  try { size = shape(X, what); } catch (e) { return bad(e.message.replace(/^mat: /, '')); }
  if (size[0] * size[1] > MAX_ELEMENTS && what !== 'hclust' && what !== 'euclidean') bad(what + ': the matrix is too large (at most ' + MAX_ELEMENTS + ' entries)');
  return size;
}
// A symmetric matrix of distances: finite, not negative, zero diagonal.
function distances(D, what) {
  const [n, p] = dataMatrix(D, what);
  if (n !== p) bad(what + ': the distance matrix must be square');
  let big = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) big = Math.max(big, Math.abs(D[i][j]));
  for (let i = 0; i < n; i++) {
    if (Math.abs(D[i][i]) > 1e-10 * big) bad(what + ': the diagonal of a distance matrix must be zero');
    for (let j = 0; j < i; j++) {
      if (D[i][j] < 0 || D[j][i] < 0) bad(what + ': distances must not be negative');
      if (Math.abs(D[i][j] - D[j][i]) > 1e-10 * big) bad(what + ': the distance matrix is not symmetric');
    }
  }
  return n;
}
/** Euclidean distances between the rows of X, as a full matrix. */
export function euclidean(X) {
  const [n, p] = dataMatrix(X, 'euclidean');
  const D = zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    let s = 0;
    for (let k = 0; k < p; k++) { const d = X[i][k] - X[j][k]; s += d * d; }
    D[i][j] = D[j][i] = Math.sqrt(s);
  }
  return D;
}

export function createMultivariate({ la, dist } = {}) {
  if (!la) bad('the linear algebra module is needed');
  const mat = createMat(la);
  const fSf = (F, d1, d2) => (dist && d1 > 0 && d2 > 0 && Number.isFinite(F) ? dist.fSf(F, d1, d2) : NaN);
  const fTest = (F, df1, df2, exact) => ({ F: df1 > 0 && df2 > 0 ? F : NaN, df1, df2, p: fSf(F, df1, df2), exact });
  // Accuracy report from the data factor's condition estimate: { accuracy: { kappa,
  // estimatedError }, warnings }, with 'near_collinear_accuracy' when the estimate passes 1e-8.
  const accuracy = (kappa, warnings = []) => ({
    accuracy: { kappa, estimatedError: ACCURACY_FACTOR * kappa * UNIT_ROUNDOFF },
    warnings: accuracyWarning(kappa) ? warnings.concat(['near_collinear_accuracy']) : warnings,
  });

  /**
   * Principal components of the rows of X (n by p). options.scale: false (covariance, the
   * default) or true (correlation: each column divided by its standard deviation, divisor n - 1).
   * Returns { n, p, k, centre, scale, variances (eigenvalues, divisor n - 1), sdev, proportion,
   * cumulative, totalVariance, loadings (p by k, unit-length columns), scores (n by k), tied,
   * warnings }, with k = min(n - 1, p). tied: groups of axes (0-based) whose variances are equal
   * within 1e-7 of the largest (mat.tiedGroups); their loadings span the right subspace but
   * their sign and rotation are not identified, so warnings holds 'tied_eigenvalues'.
   * Ties chain (each gap within 1e-7), and trailing near-zero variances of rank-deficient
   * columns count as tied too. Computed by the singular value decomposition of the centred data.
   */
  function pca(X, options = {}) {
    const [n, p] = dataMatrix(X, 'pca');
    if (n < 2) bad('pca: at least two rows are needed');
    const centre = colMeans(X);
    let Z = centred(X, centre), scale = null;
    if (options.scale) {
      scale = new Array(p).fill(0);
      for (const r of Z) for (let j = 0; j < p; j++) scale[j] += r[j] * r[j];
      scale = scale.map(v => Math.sqrt(v / (n - 1)));
      const size = new Array(p).fill(0); // largest |value| of each column: the test is relative to the column's own size
      for (const r of X) for (let j = 0; j < p; j++) size[j] = Math.max(size[j], Math.abs(r[j]));
      for (let j = 0; j < p; j++) if (!(scale[j] > 1e-12 * size[j])) bad('pca: column ' + (j + 1) + ' is constant, so it has no correlation');
      Z = Z.map(r => r.map((v, j) => v / scale[j]));
    }
    const k = Math.min(n - 1, p), d = mat.svd(Z);
    const { V, signs } = fixSigns(d.V.map(r => r.slice(0, k)));
    const variances = d.s.slice(0, k).map(s => s * s / (n - 1));
    let total = 0;
    for (const r of Z) for (const v of r) total += v * v;
    total /= n - 1;
    let run = 0;
    const proportion = variances.map(v => (total > 0 ? v / total : NaN));
    return {
      n, p, k, centre, scale, variances, sdev: variances.map(Math.sqrt), proportion,
      cumulative: proportion.map(v => (run += v)), totalVariance: total, loadings: V,
      scores: d.U.map(r => signs.map((s, j) => r[j] * d.s[j] * s)),
      tied: tiedGroups(variances), warnings: tiedGroups(variances).length ? ['tied_eigenvalues'] : [],
    };
  }

  // d' S^-1 d with S = C'C / v, C the centred data (rows): v |R^-T P' d|^2 from the QR factor of
  // C, so S is never inverted; or a refusal when S is singular. Returns { value, factor }.
  function quadratic(S, C, v, d, what) {
    const factor = mat.chol(S) ? mat.dataFactor(C) : null;
    if (!factor) bad(what + ': the covariance matrix is singular (too few rows, or a column is a combination of the others)');
    const w = mat.whiten([d], factor)[0];
    return { value: v * w.reduce((s, u) => s + u * u, 0), factor };
  }
  /**
   * One-sample Hotelling T-squared: H0 mean vector = mu (zeros when left out).
   * T2 = n (xbar - mu)' S^-1 (xbar - mu); F = (n - p) T2 / (p (n - 1)) on p and n - p df (exact).
   */
  function hotellingOne(X, mu) {
    const [n, p] = dataMatrix(X, 'hotellingOne');
    if (mu === undefined) mu = new Array(p).fill(0);
    if (!Array.isArray(mu) || mu.length !== p || !mu.every(Number.isFinite)) bad('hotellingOne: mu must hold one finite number per column');
    if (n <= p) bad('hotellingOne: more rows than columns are needed');
    const mean = colMeans(X), C = centred(X, mean), S = crossprod(C).map(r => r.map(v => v / (n - 1)));
    const q = quadratic(S, C, n - 1, mean.map((v, j) => v - mu[j]), 'hotellingOne'), T2 = n * q.value;
    return { n, p, mean, T2, ...fTest((n - p) * T2 / (p * (n - 1)), p, n - p, true), ...accuracy(q.factor.kappa) };
  }
  /**
   * Two-sample Hotelling T-squared with the pooled covariance (equal covariance matrices
   * assumed). T2 = n1 n2 / (n1 + n2) D2, D2 the squared Mahalanobis distance between the means;
   * F = (n1 + n2 - p - 1) T2 / (p (n1 + n2 - 2)) on p and n1 + n2 - p - 1 df (exact).
   */
  function hotellingTwo(X1, X2) {
    const [n1, p] = dataMatrix(X1, 'hotellingTwo'), [n2, p2] = dataMatrix(X2, 'hotellingTwo');
    if (p !== p2) bad('hotellingTwo: the two samples differ in their number of columns');
    const v = n1 + n2 - 2;
    if (v < p) bad('hotellingTwo: too few rows for this many columns');
    const m1 = colMeans(X1), m2 = colMeans(X2);
    const C = centred(X1, m1).concat(centred(X2, m2)), W = crossprod(C);
    const S = W.map(r => r.map(u => u / v));
    const q = quadratic(S, C, v, m1.map((u, j) => u - m2[j]), 'hotellingTwo'), D2 = q.value;
    const T2 = n1 * n2 / (n1 + n2) * D2;
    return { n1, n2, p, mean1: m1, mean2: m2, pooled: S, D2, T2, ...fTest((v - p + 1) * T2 / (p * v), p, v - p + 1, true), ...accuracy(q.factor.kappa) };
  }

  // The four statistics from the eigenvalues of E^-1 H. p responses, q hypothesis df, v error df.
  function fourStatistics(lambda, p, q, v, hlForm) {
    const s = Math.min(p, q), m = (Math.abs(p - q) - 1) / 2, nn = (v - p - 1) / 2;
    let wilks = 1, pillai = 0, hl = 0;
    for (const l of lambda) { wilks /= 1 + l; pillai += l / (1 + l); hl += l; }
    const roy = lambda[0];
    // Wilks: Rao's F, exact when min(p, q) is 1 or 2.
    const t = p * p + q * q - 5 > 0 ? Math.sqrt((p * p * q * q - 4) / (p * p + q * q - 5)) : 1;
    const w = v + q - (p + q + 1) / 2, wd2 = w * t - (p * q - 2) / 2, root = Math.pow(wilks, 1 / t);
    const out = { s, m, n: nn };
    out.wilks = { value: wilks, ...fTest((1 - root) / root * wd2 / (p * q), p * q, wd2, s <= 2) };
    // Pillai's trace.
    const d1 = s * (2 * m + s + 1), pd2 = s * (2 * nn + s + 1);
    out.pillai = { value: pillai, ...fTest((2 * nn + s + 1) / (2 * m + s + 1) * pillai / (s - pillai), d1, pd2, s === 1) };
    // Hotelling-Lawley trace: Pillai and Samson's form (default), or McKeon's.
    if (hlForm === 'mckeon' && nn > 1) {
      const b = (p + 2 * nn) * (q + 2 * nn) / (2 * (2 * nn + 1) * (nn - 1));
      const d2 = 4 + (p * q + 2) / (b - 1), c = (d2 - 2) / (2 * nn);
      out.hotellingLawley = { value: hl, form: 'mckeon', ...fTest(hl / c * d2 / (p * q), p * q, d2, s === 1) };
    } else {
      out.hotellingLawley = { value: hl, form: 'pillai-samson', ...fTest(2 * (s * nn + 1) * hl / (s * s * (2 * m + s + 1)), d1, 2 * (s * nn + 1), s === 1) };
    }
    // Roy's largest root: F is an upper bound, so its p is a lower bound, unless s = 1.
    const r = Math.max(p, q);
    out.roy = { value: roy, ...fTest(roy * (v - r + q) / r, r, v - r + q, s === 1), bound: s === 1 ? 'exact' : 'upper' };
    return out;
  }

  // True when every variable of term a occurs in b at least as often, and b is larger (as ../lm).
  function inside(a, b) {
    if (a.vars.length >= b.vars.length) return false;
    const left = b.vars.slice();
    for (const u of a.vars) { const i = left.indexOf(u); if (i < 0) return false; left.splice(i, 1); }
    return true;
  }
  /**
   * MANOVA on the linear-model design matrix. model: { responses: [names], terms, intercept,
   * contrasts, factors } as in ../lm (no weights); data: { name: array }.
   * options.type: 1 (each term after those before it), 2 (default: after every term that does
   * not contain it) or 3 (after all others, sum-to-zero coding), by reductions in the residual
   * SSCP matrix. options.hotellingLawley: 'pillai-samson' (default) or 'mckeon'.
   * Returns { type, n, p, responses, rows: [{ term, df, H, eigenvalues, s, m, n, wilks, pillai,
   * hotellingLawley, roy, reduced }], residual: { df, E }, row(label) }. Each statistic is
   * { value, F, df1, df2, p, exact }; Roy's F is an upper bound when s > 1 (bound: 'upper').
   * hRoot: a matrix Z with H = Z'Z (at most p rows); residual.factor: the QR factor of the
   * residuals (mat.dataFactor), residual.residuals: the residuals (n by p); accuracy and
   * warnings as for lda ('near_collinear_accuracy' when the estimated error passes 1e-8;
   * 'aliased_term' when a row is reduced, so a type 3 main effect with df 0 is never silent).
   * reduced: true when the term has fewer df than columns (aliased columns or empty cells);
   * with df 0 the statistics are null. With empty cells, type 3 here is the literal reduction
   * and can give a main effect df 0, where SAS reports its own type III hypothesis.
   */
  function manova(model, data, options = {}) {
    if (model == null || data == null) bad('manova: a model and data are needed');
    const type = options.type ?? 2, hlForm = options.hotellingLawley ?? 'pillai-samson';
    if (![1, 2, 3].includes(type)) bad('manova: type must be 1, 2 or 3');
    if (!['pillai-samson', 'mckeon'].includes(hlForm)) bad('manova: hotellingLawley must be "pillai-samson" or "mckeon"');
    if (model.weights != null) bad('manova: weights are not supported');
    const responses = model.responses;
    if (!Array.isArray(responses) || responses.length === 0) bad('manova: responses must be a list of column names');
    if (new Set(responses).size !== responses.length) bad('manova: a response is named twice');
    let d;
    try {
      d = designMatrix({ ...model, response: responses[0], ...(type === 3 ? { contrasts: 'sum' } : {}) }, data);
    } catch (e) { return bad('manova: ' + e.message.replace(/^lm: /, '')); }
    const n = d.n, p = responses.length;
    const Y = responses.map(name => {
      const col = data[name];
      if (!col || col.length !== n) bad('manova: the response "' + name + '" is missing or differs in length');
      for (let i = 0; i < n; i++) if (typeof col[i] !== 'number' || !Number.isFinite(col[i])) bad('manova: the response "' + name + '" must be finite numbers (row ' + (i + 1) + ')');
      return Array.from(col);
    });
    const scale = new Array(d.p).fill(0);
    for (const r of d.X) for (let j = 0; j < d.p; j++) scale[j] += r[j] * r[j];
    const Xs = d.X.map(r => r.map((u, j) => u / (scale[j] > 0 ? Math.sqrt(scale[j]) : 1)));
    const base = d.intercept ? [0] : [];
    const cache = new Map();
    // Residual SSCP and rank of the model holding the columns of the listed terms.
    const reduce = list => {
      const cols = base.concat(...list.map(t => t.columns)).sort((a, b) => a - b), key = cols.join(',');
      if (!cache.has(key)) {
        let rank = 0, R = Y;
        if (cols.length > 0) {
          const Xc = Xs.map(r => cols.map(j => r[j]));
          R = Y.map(y => { const f = la.lstsq(Xc, y, { tol: RANK_TOL }); rank = f.rank; return f.residuals; });
        }
        const Rr = transpose(R); // residuals as rows (n by p)
        cache.set(key, { rank, R: Rr, E: crossprod(Rr) });
      }
      return cache.get(key);
    };
    const full = reduce(d.terms), v = n - full.rank;
    if (v < p) bad('manova: too few rows: the error degrees of freedom (' + v + ') are below the number of responses (' + p + ')');
    if (!mat.chol(full.E)) bad('manova: the residual matrix is singular (a response is a combination of the others, or fits exactly)');
    // E = R'R from the QR factor of the residuals themselves, and H = D'D with D the change in the
    // residuals (nested fits, so D is orthogonal to the larger fit's residuals): no cross-product
    // is inverted or differenced, so nearly collinear responses keep their accuracy.
    const factor = mat.dataFactor(full.R);
    if (!factor) bad('manova: the residual matrix is singular (a response is a combination of the others, or fits exactly)');
    const rows = d.terms.map((term, i) => {
      let without, withTerm;
      if (type === 1) { without = d.terms.slice(0, i); withTerm = d.terms.slice(0, i + 1); }
      else if (type === 2) { without = d.terms.filter(u => u !== term && !inside(term, u)); withTerm = without.concat([term]); }
      else { without = d.terms.filter(u => u !== term); withTerm = d.terms; }
      const a = reduce(without), b = reduce(withTerm), q = b.rank - a.rank;
      const D = a.R.map((r, j) => r.map((u, k) => u - b.R[j][k])), H = crossprod(D);
      // reduced: the term has fewer df than columns (aliased columns, or empty cells); with df 0 it cannot be tested.
      const reduced = q < term.columns.length;
      if (q <= 0) return { term: term.label, df: 0, reduced, H, eigenvalues: [], wilks: null, pillai: null, hotellingLawley: null, roy: null };
      const eigenvalues = mat.eigGenData(D, factor).values.slice(0, Math.min(p, q));
      return { term: term.label, df: q, reduced, H, hRoot: mat.rootOf(D), eigenvalues, ...fourStatistics(eigenvalues, p, q, v, hlForm) };
    });
    const typeConvention = type === 1 ? 'type 1: each term after those before it (sequential, as R manova())'
      : type === 2 ? 'type 2: each term after every term that does not contain it (as car::Manova; R manova() is sequential, type 1)'
        : 'type 3: each term after all others, on sum contrasts (as car::Manova type 3)';
    return { type, typeConvention, n, p, responses: responses.slice(), rows, residual: { df: v, E: full.E, factor, residuals: full.R }, ...accuracy(factor.kappa, rows.some(r => r.reduced) ? ['aliased_term'] : []), row: label => rows.find(r => r.term === label) };
  }

  /**
   * Linear discriminant analysis. X: n by p; groups: one label per row; options.priors:
   * { label: probability } (default: the group proportions).
   * The discriminant vectors solve B a = lambda W a (B and W the between and within SSCP) and
   * are scaled so that a' S a = 1, S = W / (n - g) the pooled covariance. options.axes: 'groups'
   * (default; B weighted by group sizes, Fisher's canonical variates as Rao, Rencher, SPSS and SAS:
   * the axes do not depend on the priors) or 'priors' (B weighted by the priors about their weighted
   * mean, as MASS::lda; the same as 'groups' when the priors are the group proportions). tied, warnings ('tied_eigenvalues',
   * 'near_collinear_accuracy') and accuracy as for pca and manova. Returns { n, p, levels, counts, priors, means, grandMean, pooled, k, eigenvalues,
   * proportion, canonicalCorrelations, scaling (p by k), scores (n by k, centred at the grand
   * mean), predict(Xnew) -> { classes, posterior (rows by group), scores } }, k = min(p, g - 1).
   * Classification is by the linear rule with the priors and the pooled covariance S
   * (options.covariance: 'pooled', the default, as the textbooks and R's MASS; or 'ml', the
   * divisor n in place of n - g, as scikit-learn; this changes the posteriors only).
   */
  function lda(X, groups, options = {}) {
    const [n, p] = dataMatrix(X, 'lda');
    if (!groups || groups.length !== n) bad('lda: one group label per row is needed');
    for (const g of groups) if (g == null || (typeof g === 'number' && !Number.isFinite(g))) bad('lda: a group label is missing');
    const set = Array.from(new Set(groups));
    if (set.some(u => typeof u === 'number') && !set.every(u => typeof u === 'number')) bad('lda: group labels must be all numbers or all text, not a mixture');
    const levels = set.every(u => typeof u === 'number') ? set.sort((a, b) => a - b) : set.map(String).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const g = levels.length, index = new Map(levels.map((l, i) => [typeof l === 'number' ? l : String(l), i]));
    const code = Array.from(groups, u => index.get(typeof u === 'number' && typeof levels[0] === 'number' ? u : String(u)));
    if (g < 2) bad('lda: at least two groups are needed');
    if (n - g < p) bad('lda: too few rows for this many columns and groups');
    const counts = new Array(g).fill(0), means = zeros(g, p);
    code.forEach((c, i) => { counts[c]++; for (let j = 0; j < p; j++) means[c][j] += X[i][j]; });
    means.forEach((r, c) => { for (let j = 0; j < p; j++) r[j] /= counts[c]; });
    let priors = counts.map(c => c / n);
    if (options.priors != null) {
      priors = levels.map(l => options.priors[l]);
      if (!priors.every(u => typeof u === 'number' && u > 0 && u < 1) || Math.abs(priors.reduce((s, u) => s + u, 0) - 1) > 1e-9) bad('lda: priors must give each group a probability above 0, summing to 1');
    }
    const covariance = options.covariance ?? 'pooled';
    if (!['pooled', 'ml'].includes(covariance)) bad('lda: covariance must be "pooled" or "ml"');
    const grandMean = colMeans(X);
    const Xw = X.map((r, i) => r.map((u, j) => u - means[code[i]][j])), W = crossprod(Xw);
    const axes = options.axes ?? 'groups';
    if (!['groups', 'priors'].includes(axes)) bad('lda: axes must be "groups" or "priors"');
    // Between-group scatter weighted by the group sizes (Fisher's canonical variates), or by the priors (as MASS::lda).
    const centre = axes === 'priors' ? grandMean.map((_, j) => means.reduce((s, r, c) => s + priors[c] * r[j], 0)) : grandMean;
    const weight = axes === 'priors' ? priors.map(u => u * n) : counts;
    const Zb = means.map((r, c) => r.map((u, j) => Math.sqrt(weight[c]) * (u - centre[j]))); // B = Zb' Zb
    const pooled = W.map(r => r.map(u => u / (n - g)));
    // B a = lambda W a from the data: the QR factor of the within-group deviations and Zb (no W^-1).
    const factor = mat.chol(W) ? mat.dataFactor(Xw) : null, e = factor && mat.eigGenData(Zb, factor);
    if (!e) bad('lda: the within-group covariance matrix is singular (a column is constant within groups or a combination of the others)');
    const k = Math.min(p, g - 1), root = Math.sqrt(n - g);
    const eigenvalues = e.values.slice(0, k).map(l => Math.max(l, 0));
    const scaling = e.vectors.map(r => r.slice(0, k).map(u => u * root)); // a' W a = 1 becomes a' S a = 1
    const sum = eigenvalues.reduce((s, u) => s + u, 0);
    const project = Z => mul(centred(Z, grandMean), scaling);
    // Linear rule: -(x - mu_k)' S^-1 (x - mu_k) / 2 + ln prior_k (equal, up to a term common to
    // every group, to mu_k' S^-1 x - mu_k' S^-1 mu_k / 2 + ln prior_k), computed in whitened
    // coordinates w = sqrt(n - g) R^-T P' x, so S is never inverted.
    const ruleScale = covariance === 'ml' ? n / (n - g) : 1;
    const white = Z => mat.whiten(Z, factor).map(r => r.map(u => u * Math.sqrt((n - g) * ruleScale)));
    const meansW = white(means), logPrior = priors.map(Math.log);
    function predict(Z) {
      const [, pz] = dataMatrix(Z, 'lda predict');
      if (pz !== p) bad('lda predict: expected ' + p + ' columns');
      const posterior = white(Z).map(x => {
        const sc = meansW.map((m, c) => logPrior[c] - m.reduce((s, u, j) => s + (x[j] - u) * (x[j] - u), 0) / 2);
        const top = Math.max(...sc), w = sc.map(u => Math.exp(u - top)), tot = w.reduce((s, u) => s + u, 0);
        return w.map(u => u / tot);
      });
      // The first group in level order wins a tie.
      const classes = posterior.map(r => levels[r.indexOf(Math.max(...r))]);
      return { classes, posterior, scores: project(Z) };
    }
    return {
      n, p, levels, counts, priors, means, grandMean, pooled, k, eigenvalues,
      axes, proportion: eigenvalues.map(u => (sum > 0 ? u / sum : NaN)), tied: tiedGroups(eigenvalues),
      canonicalCorrelations: eigenvalues.map(u => Math.sqrt(u / (1 + u))),
      scaling, scores: project(X), predict, ...accuracy(factor.kappa, tiedGroups(eigenvalues).length ? ['tied_eigenvalues'] : []),
    };
  }

  /**
   * Classical (metric) multidimensional scaling of a distance matrix D (principal coordinates).
   * B = -1/2 J D^2 J, J the centring matrix; coordinates = eigenvectors times the square roots of
   * the positive eigenvalues. options.k: dimensions wanted (default 2, as R cmdscale since 29 Nov 2026, or 1 when only
   * one eigenvalue is positive; at most the positive eigenvalues, those above 1e-9 of the largest). Returns { n, k, eigenvalues (all n, descending), points
   * (n by k), gof: [sum of the k kept / sum of |eigenvalues|, sum kept / sum of the positive ones],
   * tied, warnings (as for pca: tied axes among the k kept) }.
   */
  function cmdscale(D, options = {}) {
    const n = distances(D, 'cmdscale');
    if (n < 2) bad('cmdscale: at least two objects are needed');
    const A = D.map(r => r.map(u => -u * u / 2));
    const rm = A.map(r => r.reduce((s, u) => s + u, 0) / n), gm = rm.reduce((s, u) => s + u, 0) / n;
    const e = mat.eigDesc(A.map((r, i) => r.map((u, j) => u - rm[i] - rm[j] + gm)));
    if (!(e.values[0] > 0)) bad('cmdscale: every distance is zero, so there is nothing to scale');
    const positive = e.values.filter(l => l > 1e-9 * e.values[0]).length;
    let k = Math.min(2, positive);
    if (options.k !== undefined) {
      if (!Number.isInteger(options.k) || options.k < 1) bad('cmdscale: k must be a whole number of at least 1');
      if (options.k > positive) bad('cmdscale: only ' + positive + ' dimensions have a positive eigenvalue');
      k = options.k;
    }
    const roots = e.values.slice(0, k).map(Math.sqrt);
    const kept = e.values.slice(0, k).reduce((s, u) => s + u, 0);
    const tied = tiedGroups(e.values.slice(0, k));
    return {
      n, k, eigenvalues: e.values, points: e.vectors.map(r => roots.map((s, j) => r[j] * s)),
      tied, warnings: tied.length ? ['tied_eigenvalues'] : [],
      gof: [kept / e.values.reduce((s, u) => s + Math.abs(u), 0), kept / e.values.reduce((s, u) => s + Math.max(u, 0), 0)],
    };
  }

  /**
   * Agglomerative hierarchical clustering of a distance matrix D. method: 'ward' (Ward's
   * minimum variance on the distances: the update runs on squared distances and heights are
   * their square roots, so on Euclidean distances it is Ward's method), 'average' (UPGMA) or
   * 'complete' (the default, as R hclust since 29 Nov 2026; before that 'average') or 'single' (nearest neighbour). Tie rule: when several pairs of clusters share the smallest distance (exactly
   * equal as stored), the pair holding the lowest-numbered observation is merged; if still
   * tied, the pair whose other cluster holds the lowest-numbered observation.
   * Returns { n, method, merges: [{ a, b, height, size }], order, cut(k) }. Cluster ids:
   * 0 to n - 1 are the observations; step t (from 0) makes cluster n + t; a holds the
   * lower-numbered observation. order: the leaves left to right, a before b.
   * cut(k): group numbers 1 to k, numbered by first appearance in observation order.
   */
  function hclust(D, method = 'complete') {
    const n = distances(D, 'hclust');
    if (!HCLUST_METHODS.includes(method)) bad('hclust: method must be "ward", "average", "complete" or "single"');
    if (n < 2) bad('hclust: at least two objects are needed');
    if (n > HCLUST_MAX) bad('hclust: at most ' + HCLUST_MAX + ' objects');
    const ward = method === 'ward', d = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const u = (D[i][j] + D[j][i]) / 2; d[i * n + j] = ward ? u * u : u; }
    const active = Array.from({ length: n }, (_, i) => i); // slots in use, ascending; a slot's number is its lowest observation
    const id = active.slice(), size = new Array(n).fill(1), merges = [];
    for (let step = 0; step < n - 1; step++) {
      let best = Infinity, bi = -1, bj = -1;
      for (let x = 0; x < active.length; x++) {
        const i = active[x], row = i * n;
        for (let y = x + 1; y < active.length; y++) { const u = d[row + active[y]]; if (u < best) { best = u; bi = i; bj = active[y]; } }
      }
      const ni = size[bi], nj = size[bj];
      for (const k of active) {
        if (k === bi || k === bj) continue;
        const dik = d[bi * n + k], djk = d[bj * n + k];
        let u;
        if (method === 'complete') u = Math.max(dik, djk);
        else if (method === 'single') u = Math.min(dik, djk);
        else if (method === 'average') u = (ni * dik + nj * djk) / (ni + nj);
        else { const nk = size[k]; u = ((ni + nk) * dik + (nj + nk) * djk - nk * best) / (ni + nj + nk); }
        d[bi * n + k] = d[k * n + bi] = u;
      }
      merges.push({ a: id[bi], b: id[bj], height: ward ? Math.sqrt(Math.max(best, 0)) : best, size: ni + nj });
      id[bi] = n + step; size[bi] = ni + nj;
      active.splice(active.indexOf(bj), 1);
    }
    const leaves = c => { // iterative, so a long chain cannot overflow the stack
      const out = [], stack = [c];
      while (stack.length) { const u = stack.pop(); if (u < n) out.push(u); else { const mg = merges[u - n]; stack.push(mg.b, mg.a); } }
      return out;
    };
    function cut(k) {
      if (!Number.isInteger(k) || k < 1 || k > n) bad('hclust cut: k must be a whole number from 1 to ' + n);
      const parent = Array.from({ length: n }, (_, i) => i);
      const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
      const rep = new Array(2 * n - 1); // an observation of each cluster
      for (let i = 0; i < n; i++) rep[i] = i;
      for (let t = 0; t < n - k; t++) { const ra = find(rep[merges[t].a]), rb = find(rep[merges[t].b]); parent[rb] = ra; rep[n + t] = ra; }
      const label = new Map();
      return parent.map((_, i) => { const r = find(i); if (!label.has(r)) label.set(r, label.size + 1); return label.get(r); });
    }
    return { n, method, merges, order: leaves(2 * n - 2), cut };
  }

  return Object.freeze({ pca, hotellingOne, hotellingTwo, manova, lda, cmdscale, hclust, euclidean, mat, fourStatistics });
}
