// Tally discriminant classification beyond ./multivariate.mjs lda: quadratic discriminant
// analysis and leave-one-out (cross-validated) classification for the linear and quadratic rules.
// Plain JavaScript, no page, no dependency.
//
// Written from formulas only (no code read from any package):
//   Johnson and Wichern (2007) Applied Multivariate Statistical Analysis, 6th ed.: 11.3 (quadratic
//     rule with unequal covariance matrices), 11.4 (Lachenbruch's holdout, leave-one-out).
//   Lachenbruch and Mickey (1968) Technometrics 10, 1-11 (the holdout error estimate).
//   McLachlan (1992) Discriminant Analysis and Statistical Pattern Recognition, 3.3 and 10.2.
//
// Usage: const cl = createClassify({ la });
//   cl.qda(X, groups, { priors }) -> { levels, counts, priors, means, covariances, logDet, predict(Z),
//     accuracy, warnings }
//   cl.crossValidate(X, groups, { method: 'lda' | 'qda', priors, covariance })
//     -> { classes, posterior, confusion, correct, errorRate, levels, accuracy, warnings }
// Covariances enter only through the pivoted QR factor of the centred data (mat.covFactor; set 9,
// 19 Nov 2026): log-determinants from its diagonal, Mahalanobis distances by triangular solves, so
// accuracy follows the condition of the data, not its square. warnings: 'near_collinear_accuracy'
// when the estimated error (20 kappa u, kappa the largest over the factors used) passes 1e-8.
// Priors default to the group proportions of the full data and stay fixed while each row is held
// out (as the textbooks and MASS). Bad input is refused with a TypeError that starts 'classify: '.

import { createMat, shape, zeros, accuracyReport } from './mat.mjs';
import { MAX_ELEMENTS } from './multivariate.mjs';

const bad = message => { throw new TypeError('classify: ' + message); };

function dataMatrix(X, what) {
  let size;
  try { size = shape(X, what); } catch (e) { return bad(e.message.replace(/^mat: /, '')); }
  if (size[0] * size[1] > MAX_ELEMENTS) bad(what + ': the matrix is too large (at most ' + MAX_ELEMENTS + ' entries)');
  return size;
}

// Group labels to codes 0..g-1, levels sorted (numbers numerically, text by code point), as lda.
function groupCodes(groups, n, what) {
  if (!groups || groups.length !== n) bad(what + ': one group label per row is needed');
  for (const u of groups) if (u == null || (typeof u === 'number' && !Number.isFinite(u))) bad(what + ': a group label is missing');
  const set = Array.from(new Set(groups));
  const numeric = set.every(u => typeof u === 'number');
  if (!numeric && set.some(u => typeof u === 'number')) bad(what + ': group labels must be all numbers or all text, not a mixture');
  const levels = numeric ? set.sort((a, b) => a - b) : set.map(String).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const index = new Map(levels.map((l, i) => [l, i]));
  const code = Array.from(groups, u => index.get(numeric ? u : String(u)));
  if (levels.length < 2) bad(what + ': at least two groups are needed');
  return { levels, code, g: levels.length };
}

function priorsOf(options, levels, counts, n, what) {
  if (options.priors == null) return counts.map(c => c / n);
  const priors = levels.map(l => options.priors[l]);
  if (!priors.every(u => typeof u === 'number' && u > 0 && u < 1) || Math.abs(priors.reduce((s, u) => s + u, 0) - 1) > 1e-9) bad(what + ': priors must give each group a probability above 0, summing to 1');
  return priors;
}

// Normalised posteriors from log scores (largest subtracted first, so no overflow).
function softmax(sc) {
  const top = Math.max(...sc), w = sc.map(u => Math.exp(u - top)), tot = w.reduce((s, u) => s + u, 0);
  return w.map(u => u / tot);
}

export function createClassify({ la } = {}) {
  if (!la) bad('the linear algebra module is needed');
  const mat = createMat(la);

  // Group sums and cross-products about the group means, for the rows where keep(i) is true.
  function groupStats(X, code, g, p, skip) {
    const counts = new Array(g).fill(0), means = zeros(g, p);
    for (let i = 0; i < X.length; i++) if (i !== skip) { counts[code[i]]++; for (let j = 0; j < p; j++) means[code[i]][j] += X[i][j]; }
    means.forEach((r, c) => { for (let j = 0; j < p; j++) r[j] /= counts[c]; });
    const W = Array.from({ length: g }, () => zeros(p, p)), C = Array.from({ length: g }, () => []);
    for (let i = 0; i < X.length; i++) {
      if (i === skip) continue;
      const c = code[i], d = X[i].map((u, j) => u - means[c][j]), M = W[c];
      C[c].push(d);
      for (let a = 0; a < p; a++) for (let b = 0; b <= a; b++) M[a][b] += d[a] * d[b];
    }
    for (const M of W) for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) M[b][a] = M[a][b];
    return { counts, means, W, C };
  }

  // Quadratic rule for each group: log prior - log|S_k| / 2 - (x - mu_k)' S_k^-1 (x - mu_k) / 2,
  // S_k = C_k' C_k / div_k from the group's centred rows C_k. The singularity gate is the Cholesky
  // of S_k in correlation form (as before set 9, conservative); the numbers come from the QR factor.
  function quadraticRule(means, covs, Cs, divs, priors, what) {
    const parts = covs.map((S, c) => {
      const F = mat.chol(S) ? mat.covFactor(Cs[c], divs[c]) : null;
      if (!F) bad(what + ': the covariance matrix of group ' + (c + 1) + ' is singular (too few rows in the group, or a column is constant or a combination of the others in it)');
      return { F, logDet: mat.logDetOf(F) };
    });
    const score = x => parts.map(({ F, logDet }, c) => Math.log(priors[c]) - logDet / 2 - mat.mahalanobis(F, x.map((u, j) => u - means[c][j])) / 2);
    return { score, logDet: parts.map(u => u.logDet), kappa: Math.max(...parts.map(u => u.F.kappa)) };
  }

  // Linear rule with the pooled covariance S = C' C / div (C the within-group centred rows):
  // log prior_k - (x - mu_k)' S^-1 (x - mu_k) / 2. This differs from the linear form
  // mu_k' S^-1 x - mu_k' S^-1 mu_k / 2 + log prior_k by x' S^-1 x / 2, the same for every group,
  // so the posteriors are the same; the distance form needs only triangular solves.
  function linearRule(means, S, C, div, priors, what) {
    const F = mat.chol(S) ? mat.covFactor(C, div) : null;
    if (!F) bad(what + ': the pooled covariance matrix is singular (a column is constant within groups or a combination of the others)');
    return { score: x => means.map((mu, c) => Math.log(priors[c]) - mat.mahalanobis(F, x.map((u, j) => u - mu[j])) / 2), kappa: F.kappa };
  }

  /**
   * Quadratic discriminant analysis. X: n by p; groups: one label per row; options.priors:
   * { label: probability } (default: the group proportions). Each group has its own covariance
   * matrix (divisor n_k - 1, as MASS::qda 'moment'); every group needs more than p rows.
   * Returns { n, p, levels, counts, priors, means, covariances, logDet, predict(Z) ->
   * { classes, posterior }, accuracy, warnings }. The first group in level order wins a tie.
   */
  function qda(X, groups, options = {}) {
    const [n, p] = dataMatrix(X, 'qda');
    const { levels, code, g } = groupCodes(groups, n, 'qda');
    const { counts, means, W, C } = groupStats(X, code, g, p, -1);
    counts.forEach((c, k) => { if (c <= p) bad('qda: group "' + levels[k] + '" has ' + c + ' rows; more than ' + p + ' (the number of columns) are needed'); });
    const priors = priorsOf(options, levels, counts, n, 'qda');
    const covariances = W.map((M, c) => M.map(r => r.map(u => u / (counts[c] - 1))));
    const rule = quadraticRule(means, covariances, C, counts.map(c => c - 1), priors, 'qda');
    function predict(Z) {
      const [, pz] = dataMatrix(Z, 'qda predict');
      if (pz !== p) bad('qda predict: expected ' + p + ' columns');
      const posterior = Z.map(x => softmax(rule.score(x)));
      return { classes: posterior.map(r => levels[r.indexOf(Math.max(...r))]), posterior };
    }
    return { n, p, levels, counts, priors, means, covariances, logDet: rule.logDet, predict, ...accuracyReport(rule.kappa) };
  }

  /**
   * Leave-one-out classification (Lachenbruch's holdout): each row is classified by the rule
   * fitted to the other n - 1 rows (means and covariances refitted; priors fixed at the full-data
   * values or options.priors). options.method: 'lda' (default; pooled covariance, divisor
   * n - 1 - g, or 'ml' divisor n - 1 with options.covariance: 'ml') or 'qda'.
   * Returns { method, levels, classes, posterior (n by g), confusion (g by g: rows the true group,
   * columns the assigned one), correct, errorRate, accuracy, warnings (kappa the largest over
   * the n refits) }.
   */
  function crossValidate(X, groups, options = {}) {
    const method = options.method ?? 'lda';
    if (!['lda', 'qda'].includes(method)) bad('crossValidate: method must be "lda" or "qda"');
    const covariance = options.covariance ?? 'pooled';
    if (!['pooled', 'ml'].includes(covariance)) bad('crossValidate: covariance must be "pooled" or "ml"');
    if (method === 'qda' && options.covariance != null) bad('crossValidate: covariance applies to "lda" only');
    const [n, p] = dataMatrix(X, 'crossValidate');
    const { levels, code, g } = groupCodes(groups, n, 'crossValidate');
    const full = groupStats(X, code, g, p, -1);
    const priors = priorsOf(options, levels, full.counts, n, 'crossValidate');
    full.counts.forEach((c, k) => {
      if (c < 2) bad('crossValidate: group "' + levels[k] + '" has one row, so holding it out leaves the group empty');
      if (method === 'qda' && c - 1 <= p) bad('crossValidate: group "' + levels[k] + '" has ' + c + ' rows; with one held out, more than ' + p + ' (the number of columns) are needed');
    });
    if (method === 'lda' && n - 1 - g < p) bad('crossValidate: too few rows for this many columns and groups');
    const posterior = [], classes = [], confusion = zeros(g, g);
    let kappa = 0;
    for (let i = 0; i < n; i++) {
      const s = groupStats(X, code, g, p, i);
      let rule;
      if (method === 'qda') rule = quadraticRule(s.means, s.W.map((M, c) => M.map(r => r.map(u => u / (s.counts[c] - 1)))), s.C, s.counts.map(c => c - 1), priors, 'crossValidate (row ' + (i + 1) + ' held out)');
      else {
        const div = covariance === 'ml' ? n - 1 : n - 1 - g;
        const S = s.W.reduce((acc, M) => acc.map((r, a) => r.map((u, b) => u + M[a][b])), zeros(p, p)).map(r => r.map(u => u / div));
        rule = linearRule(s.means, S, [].concat(...s.C), div, priors, 'crossValidate (row ' + (i + 1) + ' held out)');
      }
      kappa = Math.max(kappa, rule.kappa);
      const post = softmax(rule.score(X[i])), k = post.indexOf(Math.max(...post));
      posterior.push(post); classes.push(levels[k]); confusion[code[i]][k]++;
    }
    const correct = confusion.reduce((s, r, c) => s + r[c], 0);
    return { method, levels, classes, posterior, confusion, correct, errorRate: 1 - correct / n, ...accuracyReport(kappa) };
  }

  return Object.freeze({ qda, crossValidate });
}
