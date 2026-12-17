// Tally engine, results (crossval): k-fold cross-validation with GIVEN folds for a linear and a
// logistic model, the calibration curve and the ROC curve with its area (catalogue row 29.4;
// batch 6, 25 November 2026). MIT, Copyright (c) 2026 Daniel Brady.
//
// Written from the published mathematics (no program was consulted):
//   Stone M (1974) Cross-validatory choice and assessment of statistical predictions. J R Stat
//     Soc B 36: 111-147; Hastie T, Tibshirani R, Friedman J (2009) The Elements of Statistical
//     Learning, 2nd ed., section 7.10 (each fold is predicted by the model fitted to the others).
//   McCullagh P, Nelder JA (1989) Generalized Linear Models, 2nd ed., section 2.5 (logistic
//     regression by iteratively reweighted least squares).
//   Brier GW (1950) Mon Weather Rev 78: 1-3 (the mean squared error of a probability).
//   Hanley JA, McNeil BJ (1982) The meaning and use of the area under a receiver operating
//     characteristic (ROC) curve. Radiology 143: 29-36 (the area is the chance that a positive
//     scores above a negative, ties counting one half: the Mann-Whitney statistic / (n1 n0)).
//   DeGroot MH, Fienberg SE (1983) The comparison and evaluation of forecasters. The Statistician
//     32: 12-22 (calibration: observed share of positives against the mean predicted probability).
//
// Where tools differ (docs/jobs/batch6/REFS-NOTES.md), the choice made here:
//   error over folds   BOTH are returned and named: pooled (sum of the out-of-fold errors / n)
//                      and the plain mean of the folds' own errors. They differ when folds
//                      differ in size. The pooled one is the main value.
//   ROC                thresholds are the distinct scores, largest first; the curve starts at
//                      (0, 0); "positive" means score >= threshold; tied scores make one sloped
//                      step, so the trapezoid area counts ties one half (= Mann-Whitney).
//   calibration        equal-width bins on [0, 1] (5 by default), lower edge inclusive, the last
//                      bin also holds 1; empty bins are left out. A value exactly on an inner
//                      edge (0.2 with 5 bins) is in the bin ABOVE the edge here; scikit-learn's
//                      calibration_curve puts it in the bin below (fresh review, 25 Nov 2026:
//                      at the edges every bin differed, away from them equal to 1e-10).
//   class rule         predicted class 1 when the probability is >= 0.5.
//   one class only     refused (scikit-learn returns nan with a warning).
//
// THE UNIT. Rows of one experimental unit (animals in a cage, plants in a plot, repeated readings
// of one animal) must sit in ONE fold; otherwise a model is tested on rows whose unit-mates it
// was trained on, and the error looks better than it is. With options.unit (a label for each
// row) a unit split between folds is refused by name, and the result counts the units. The folds
// are never made here: they are given, so the design decides them before the data are seen.
//
// A training set that cannot fit every coefficient (too few rows, or columns that repeat each
// other), or that separates the two classes perfectly, is flagged: that fold has no predictions,
// the pooled values are null, and the warning names it. No error is reported from made-up
// predictions.
//
// Least squares is ../linalg's pivoted QR (rank tolerance 1e-7 on unit-length columns, as ../lm).

const bad = m => { throw new Error('crossval: ' + m); };
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

export const CROSSVAL_RANK_TOL = 1e-7; // as ../lm/lm.mjs RANK_TOL
export const CROSSVAL_MODELS = Object.freeze(['linear', 'logistic']);
export const CALIBRATION_BINS_DEFAULT = 5;
const IRLS_MAX = 100, IRLS_TOL = 1e-13, EDGE = 1e-12;

function labelCodes(g, n, name) {
  if (!Array.isArray(g) || g.length !== n) bad('one ' + name + ' label for each row is needed');
  // a label is read by its trimmed text: the number 1 and the text "1", and "A" and "A ", are one label
  const at = new Map(), levels = [];
  const code = g.map((u, i) => {
    const key = isMissing(u) || (typeof u === 'number' && !Number.isFinite(u)) ? '' : String(u).trim();
    if (key === '') bad('the ' + name + ' label of row ' + (i + 1) + ' is missing');
    if (!at.has(key)) { at.set(key, levels.length); levels.push(typeof u === 'number' ? u : key); }
    return at.get(key);
  });
  return { code, levels, k: levels.length };
}

function binary(y, what) {
  y.forEach((v, i) => { if (v !== 0 && v !== 1) bad(what + ': the outcome of row ' + (i + 1) + ' is ' + JSON.stringify(v) + '; it must be 0 or 1'); });
}

// ---------------------------------------------------------------- ROC
/**
 * ROC curve and its area. score: one number for each row (larger = more likely positive);
 * y: 0 or 1. Rows with a missing score or outcome are left out and counted.
 * Returns { n, positives, negatives, rowsLeftOut, thresholds (distinct scores, largest first),
 * fpr, tpr (one more point than thresholds: the curve starts at (0, 0)), auc (trapezoid),
 * aucMannWhitney (counted pair by pair, ties one half: the same number, kept as a check),
 * conventions, warnings }. Refused when only one class is present.
 */
export function rocCurve(score, y) {
  if (!Array.isArray(score) || !Array.isArray(y) || score.length !== y.length) bad('roc: one score and one outcome for each row are needed');
  const s = [], t = [];
  let rowsLeftOut = 0;
  score.forEach((v, i) => {
    if (isMissing(v) || isMissing(y[i])) { rowsLeftOut++; return; }
    if (typeof v !== 'number' || !Number.isFinite(v)) bad('roc: the score of row ' + (i + 1) + ' is not a finite number');
    s.push(v); t.push(y[i]);
  });
  binary(t, 'roc');
  const n = s.length, pos = t.reduce((a, b) => a + b, 0), neg = n - pos;
  if (!pos || !neg) bad('roc: every outcome is ' + (pos ? 1 : 0) + (n ? '' : ' missing') + '; a ROC curve and its area need both classes');
  const order = s.map((_, i) => i).sort((a, b) => s[b] - s[a]);
  const thresholds = [], fpr = [0], tpr = [0];
  let tp = 0, fp = 0, auc = 0;
  for (let a = 0; a < n;) {
    let b = a;
    const tp0 = tp, fp0 = fp;
    while (b < n && s[order[b]] === s[order[a]]) { if (t[order[b]] === 1) tp++; else fp++; b++; }
    thresholds.push(s[order[a]]); fpr.push(fp / neg); tpr.push(tp / pos);
    auc += (fp - fp0) * (tp + tp0) / 2;
    a = b;
  }
  auc /= pos * neg;
  let u = 0;
  for (let i = 0; i < n; i++) if (t[i] === 1) for (let j = 0; j < n; j++) if (t[j] === 0) u += s[i] > s[j] ? 1 : s[i] === s[j] ? 0.5 : 0;
  return {
    n, positives: pos, negatives: neg, rowsLeftOut, thresholds, fpr, tpr, auc, aucMannWhitney: u / (pos * neg),
    conventions: {
      thresholds: 'the distinct scores, largest first; positive means score >= threshold; the curve starts at (0, 0) and ends at (1, 1)',
      ties: 'tied scores make one sloped step, so ties count one half; the trapezoid area equals the Mann-Whitney statistic / (positives x negatives)',
      oneClass: 'refused: with one class the true or the false positive rate is 0/0',
    },
    warnings: rowsLeftOut ? ['rows_with_missing_values_left_out'] : [],
  };
}

// ---------------------------------------------------------------- calibration
/**
 * Calibration curve: predicted probabilities in equal-width bins against the observed share of 1s.
 * options.bins: whole number from 2 to 100 (default 5).
 * Returns { n, bins, rowsLeftOut, curve: [{ bin (1-based), lower, upper, n, meanPredicted, fractionPositive }]
 * (empty bins left out), emptyBins, conventions, warnings }.
 */
export function calibrationCurve(probability, y, options = {}) {
  if (!Array.isArray(probability) || !Array.isArray(y) || probability.length !== y.length) bad('calibration: one probability and one outcome for each row are needed');
  const bins = options.bins === undefined ? CALIBRATION_BINS_DEFAULT : options.bins;
  if (!Number.isInteger(bins) || bins < 2 || bins > 100) bad('calibration: bins must be a whole number from 2 to 100');
  const p = [], t = [];
  let rowsLeftOut = 0;
  probability.forEach((v, i) => {
    if (isMissing(v) || isMissing(y[i])) { rowsLeftOut++; return; }
    if (typeof v !== 'number' || !(v >= 0 && v <= 1)) bad('calibration: the probability of row ' + (i + 1) + ' is ' + JSON.stringify(v) + '; it must lie between 0 and 1');
    p.push(v); t.push(y[i]);
  });
  binary(t, 'calibration');
  if (!p.length) bad('calibration: no complete rows');
  const cnt = new Array(bins).fill(0), sp = new Array(bins).fill(0), sy = new Array(bins).fill(0);
  p.forEach((v, i) => {
    let k = Math.min(bins - 1, Math.floor(v * bins));
    while (k > 0 && v < k / bins) k--; // the lower edge k / bins is inclusive, as written
    while (k < bins - 1 && v >= (k + 1) / bins) k++;
    cnt[k]++; sp[k] += v; sy[k] += t[i];
  });
  const curve = [];
  for (let k = 0; k < bins; k++) if (cnt[k]) curve.push({ bin: k + 1, lower: k / bins, upper: (k + 1) / bins, n: cnt[k], meanPredicted: sp[k] / cnt[k], fractionPositive: sy[k] / cnt[k] });
  const warnings = rowsLeftOut ? ['rows_with_missing_values_left_out'] : [];
  if (curve.some(c => c.n < 5)) warnings.push('a_bin_holds_fewer_than_5_rows_its_share_is_rough');
  return {
    n: p.length, bins, rowsLeftOut, curve, emptyBins: bins - curve.length,
    conventions: {
      bins: bins + ' equal-width bins on [0, 1]; lower edge inclusive, the last bin also holds 1; empty bins left out',
      edges: 'a probability exactly on an inner bin edge is counted in the bin above it; scikit-learn (calibration_curve, strategy uniform) counts it in the bin below, so the two differ only for such values',
    },
    warnings,
  };
}

// ---------------------------------------------------------------- k-fold
export function createCrossval({ la } = {}) {
  if (!la || typeof la.lstsq !== 'function') bad('the linear algebra module is needed');

  // Least squares of b on the columns of A, keeping the leftmost independent columns (a column
  // that repeats earlier ones gets no coefficient: null). Columns are scaled to unit length first.
  // Each column is divided by a power of two near its largest absolute value before its length is
  // taken, so that the squares of very small or very large values (1e-300, 1e200) neither vanish
  // nor overflow; a power of two changes no digit of an ordinary number.
  function leastSquares(A, b) {
    const n = A.length, p = A[0].length, norm = new Array(p).fill(0), scale = new Array(p).fill(0);
    for (const r of A) for (let j = 0; j < p; j++) scale[j] = Math.max(scale[j], Math.abs(r[j]));
    for (let j = 0; j < p; j++) if (scale[j] > 0) scale[j] = 2 ** Math.floor(Math.log2(scale[j]));
    for (const r of A) for (let j = 0; j < p; j++) if (scale[j] > 0) norm[j] += (r[j] / scale[j]) ** 2;
    const kept = [];
    for (let j = 0; j < p; j++) {
      norm[j] = Math.sqrt(norm[j]);
      if (!(norm[j] > 0) || kept.length >= n) continue;
      const trial = kept.concat([j]);
      if (la.qr(A.map(r => trial.map(c => r[c] / scale[c] / norm[c])), { tol: CROSSVAL_RANK_TOL }).rank === trial.length) kept.push(j);
    }
    const coefficients = new Array(p).fill(null);
    if (kept.length) {
      const f = la.lstsq(A.map(r => kept.map(c => r[c] / scale[c] / norm[c])), b, { tol: CROSSVAL_RANK_TOL });
      kept.forEach((c, i) => { coefficients[c] = f.coefficients[i] / norm[c] / scale[c]; });
    }
    return { rank: kept.length, coefficients };
  }
  const linearPredictor = (beta, x) => beta.reduce((s, b, j) => s + (b === null ? 0 : b * (j ? x[j - 1] : 1)), 0);

  // Logistic regression by iteratively reweighted least squares. Returns { rank, coefficients,
  // separated } (separated: no finite maximum-likelihood fit was reached).
  const DRIFT_EDGE = 1e-8, DRIFT_TOL = 1e-6;   // relative coefficient change still seen when the deviance has converged
  function logistic(X1, y) {
    const n = X1.length, p = X1[0].length;
    const lin = leastSquares(X1, y); // the rank of the design, and which columns are kept
    if (lin.rank < p) return { rank: lin.rank, coefficients: lin.coefficients, separated: false };
    let beta = new Array(p).fill(0), dev = Infinity;
    const deviance = bt => { let d = 0; for (let i = 0; i < n; i++) { const e = X1[i].reduce((s, v, j) => s + v * bt[j], 0); d += 2 * (Math.log1p(Math.exp(-Math.abs(e))) + Math.max(e, 0) - y[i] * e); } return d; };
    dev = deviance(beta);
    for (let it = 0; it < IRLS_MAX; it++) {
      const A = [], z = [];
      for (let i = 0; i < n; i++) {
        // m and 1 - m each from the small exponential, so that neither rounds to 0 while the other is 1: with m (1 - m)
        // from m alone, one far row fitted at 1 (linear predictor above 37) gave weight 0 and a fit with a finite
        // maximum (R glm: slope 1.219594) was called separated, in one coding of y only.
        const e = X1[i].reduce((s, v, j) => s + v * beta[j], 0), q = Math.exp(-Math.abs(e)), big = 1 / (1 + q), small = q / (1 + q);
        const m = e >= 0 ? big : small, w = big * small;
        if (!(w > 1e-300)) return { rank: p, coefficients: beta, separated: true };
        const sw = Math.sqrt(w), res = y[i] === 1 ? (e >= 0 ? small : big) : y[i] === 0 ? -m : y[i] - m;
        A.push(X1[i].map(v => v * sw)); z.push(sw * (e + res / w));
      }
      const f = leastSquares(A, z);
      if (f.rank < p) return { rank: p, coefficients: beta, separated: true };
      let next = f.coefficients, d = deviance(next);
      for (let h = 0; h < 30 && !(d <= dev * (1 + 1e-12)); h++) { next = next.map((v, j) => (v + beta[j]) / 2); d = deviance(next); }
      const change = Math.max(...next.map((v, j) => Math.abs(v - beta[j]) / (Math.abs(v) + 1)));
      beta = next; const before = dev; dev = d;
      if (change <= IRLS_TOL || Math.abs(before - dev) <= 1e-15 * (Math.abs(dev) + 1)) {
        const fitted = X1.map(r => 1 / (1 + Math.exp(-r.reduce((s, v, j) => s + v * beta[j], 0))));
        // The deviance has stopped falling while the coefficients are still moving: some rows are separated and a
        // coefficient is on its way to infinity (R glm stops at slope 19.57 with SE 5377 on such data; no finite fit).
        // Only with a row fitted at 0 or 1 (linear predictor beyond about 18): with x on a large offset the coefficients of an
        // ordinary fit jitter by more than DRIFT_TOL from rounding alone, and such a fit is not separated (round 1, item 7:
        // 5 of 59,560 simulated one-predictor fits with overlapping classes were flagged by the change alone, none with this).
        const drifting = change > DRIFT_TOL && fitted.some(m => m < DRIFT_EDGE || m > 1 - DRIFT_EDGE);
        const sep = drifting || fitted.every((m, i) => (y[i] === 1 ? m > 1 - EDGE : m < EDGE)) || dev < 1e-9;
        return { rank: p, coefficients: beta, separated: sep };
      }
    }
    return { rank: p, coefficients: beta, separated: true };
  }

  /**
   * k-fold cross-validation with given folds.
   * y: the outcome, one value for each row (numbers; 0 or 1 for the logistic model);
   * X: the predictors, one row for each row of y (an intercept is added; a bare column of numbers
   *    is read as one predictor); fold: the fold label of each row (given, never made here).
   * options: model ('linear' default, or 'logistic'); unit (a label for each row: a unit split
   * between folds is refused); bins (calibration bins, logistic only; default 5).
   * Rows with a missing outcome or predictor are left out and counted.
   * Returns, for both models: { model, n, rows, rowsLeftOut, k, folds, units, predictors,
   *   predictions (out-of-fold, in the order of the rows given; null for a row left out or in a
   *   flagged fold), perFold, pooled, meanOfFolds, flaggedFolds, conventions, warnings }.
   * linear:   perFold [{ fold, n, nTraining, trainingRank, coefficients, mse, rmse, mae }];
   *           pooled and meanOfFolds { mse, rmse, mae } (pooled rmse = sqrt of the pooled mse).
   * logistic: perFold [{ ..., errorRate, logLoss, brier }]; pooled and meanOfFolds
   *           { errorRate, logLoss, brier }; calibration (calibrationCurve of the out-of-fold
   *           probabilities) and roc (rocCurve of them), both null when a fold is flagged.
   */
  function kfold(y, X, fold, options = {}) {
    const model = options.model === undefined ? 'linear' : options.model;
    if (!CROSSVAL_MODELS.includes(model)) bad('model must be "linear" or "logistic"');
    if (!Array.isArray(y) || !y.length) bad('the outcome must be a list of values, one for each row');
    const N = y.length;
    if (!Array.isArray(X) || X.length !== N) bad('the predictors need one row for each outcome (' + N + ')');
    const rowsX = X.map(r => (Array.isArray(r) ? r : [r])), p = rowsX[0].length;
    if (!p) bad('at least one predictor is needed');
    const f = labelCodes(fold, N, 'fold');
    const u = options.unit === undefined ? null : labelCodes(options.unit, N, 'unit');
    const warnings = [], keep = [];
    rowsX.forEach((r, i) => {
      if (r.length !== p) bad('row ' + (i + 1) + ' has ' + r.length + ' predictors; every row needs ' + p);
      if (isMissing(y[i]) || r.some(isMissing)) return;
      if (typeof y[i] !== 'number' || !Number.isFinite(y[i])) bad('the outcome of row ' + (i + 1) + ' is not a finite number');
      r.forEach((v, j) => { if (typeof v !== 'number' || !Number.isFinite(v)) bad('row ' + (i + 1) + ', predictor ' + (j + 1) + ' is not a finite number'); });
      keep.push(i);
    });
    const n = keep.length, rowsLeftOut = N - n;
    if (rowsLeftOut) warnings.push('rows_with_missing_values_left_out');
    if (model === 'logistic') {
      binary(keep.map(i => y[i]), 'kfold');
      const ones = keep.reduce((s, i) => s + y[i], 0);
      if (!ones || ones === n) bad('every outcome is ' + (ones ? 1 : 0) + '; a logistic model needs both classes');
    }
    // the unit: all rows of one unit in one fold (checked on every row given, kept or not)
    let units = null;
    if (u) {
      const home = new Array(u.k).fill(-1);
      u.code.forEach((c, i) => {
        if (home[c] === -1) home[c] = f.code[i];
        else if (home[c] !== f.code[i]) bad('unit "' + u.levels[c] + '" is split between folds "' + f.levels[home[c]] + '" and "' + f.levels[f.code[i]] + '"; all rows of one unit must be in the same fold');
      });
      units = new Set(keep.map(i => u.code[i])).size;
    }
    const used = Array.from(new Set(keep.map(i => f.code[i]))).sort((a, b) => a - b), k = used.length;
    if (k < 2) bad('at least two folds are needed; there ' + (k === 1 ? 'is 1' : 'are none'));

    const predictions = new Array(N).fill(null), perFold = [], flaggedFolds = [];
    let rankFlag = false, sepFlag = false, classFlag = false;
    for (const fc of used) {
      const test = keep.filter(i => f.code[i] === fc), train = keep.filter(i => f.code[i] !== fc);
      const X1 = train.map(i => [1].concat(rowsX[i])), yt = train.map(i => y[i]);
      const row = { fold: f.levels[fc], n: test.length, nTraining: train.length };
      let fit, flagged = null;
      if (model === 'linear') {
        fit = leastSquares(X1, yt);
        if (fit.rank < p + 1) { flagged = 'training_rows_cannot_fit_every_coefficient'; rankFlag = true; }
      } else {
        const ones = yt.reduce((s, v) => s + v, 0);
        if (!ones || ones === yt.length) { fit = { rank: null, coefficients: new Array(p + 1).fill(null) }; flagged = 'training_rows_hold_one_class_only'; classFlag = true; }
        else {
          fit = logistic(X1, yt);
          if (fit.rank < p + 1) { flagged = 'training_rows_cannot_fit_every_coefficient'; rankFlag = true; }
          else if (fit.separated) { flagged = 'training_rows_separate_the_classes_perfectly'; sepFlag = true; fit.coefficients = fit.coefficients.map(() => null); }
        }
      }
      row.trainingRank = fit.rank; row.coefficients = fit.coefficients; row.flagged = flagged;
      if (flagged) {
        flaggedFolds.push(row.fold);
        Object.assign(row, model === 'linear' ? { mse: null, rmse: null, mae: null } : { errorRate: null, logLoss: null, brier: null });
      } else if (model === 'linear') {
        const err = test.map(i => { const v = linearPredictor(fit.coefficients, rowsX[i]); predictions[i] = v; return y[i] - v; });
        row.mse = mean(err.map(e => e * e)); row.rmse = Math.sqrt(row.mse); row.mae = mean(err.map(Math.abs));
      } else {
        const pr = test.map(i => { const v = 1 / (1 + Math.exp(-linearPredictor(fit.coefficients, rowsX[i]))); predictions[i] = v; return v; });
        row.errorRate = mean(test.map((i, t) => ((pr[t] >= 0.5 ? 1 : 0) !== y[i] ? 1 : 0)));
        // -log of the probability given to what happened, from the linear predictor so that it stays finite
        row.logLoss = mean(test.map(i => { const e = linearPredictor(fit.coefficients, rowsX[i]), s = y[i] === 1 ? -e : e; return Math.log1p(Math.exp(-Math.abs(s))) + Math.max(s, 0); }));
        row.brier = mean(test.map((i, t) => (pr[t] - y[i]) ** 2));
      }
      perFold.push(row);
    }
    if (rankFlag) warnings.push('a_training_set_cannot_fit_every_coefficient_no_pooled_error');
    if (classFlag) warnings.push('a_training_set_holds_one_class_only_no_pooled_error');
    if (sepFlag) warnings.push('a_training_set_separates_the_classes_perfectly_no_pooled_error');
    const ok = !flaggedFolds.length, sizes = perFold.map(r => r.n);
    if (sizes.some(s => s !== sizes[0])) warnings.push('folds_differ_in_size_pooled_and_mean_of_folds_differ');
    const keys = model === 'linear' ? ['mse', 'rmse', 'mae'] : ['errorRate', 'logLoss', 'brier'];
    let pooled = Object.fromEntries(keys.map(q => [q, null])), meanOfFolds = { ...pooled }, calibration = null, roc = null;
    if (ok) {
      const w = q => perFold.reduce((s, r) => s + r.n * r[q], 0) / n;
      if (model === 'linear') pooled = { mse: w('mse'), rmse: Math.sqrt(w('mse')), mae: w('mae') };
      else pooled = { errorRate: w('errorRate'), logLoss: w('logLoss'), brier: w('brier') };
      meanOfFolds = Object.fromEntries(keys.map(q => [q, mean(perFold.map(r => r[q]))]));
      if (model === 'logistic') {
        calibration = calibrationCurve(keep.map(i => predictions[i]), keep.map(i => y[i]), { bins: options.bins });
        roc = rocCurve(keep.map(i => predictions[i]), keep.map(i => y[i]));
      }
    } else if (model === 'logistic' && options.bins !== undefined && (!Number.isInteger(options.bins) || options.bins < 2 || options.bins > 100)) bad('calibration: bins must be a whole number from 2 to 100');
    const result = {
      model, n, rows: N, rowsLeftOut, k, folds: used.map(c => f.levels[c]), units, predictors: p,
      predictions, perFold, pooled, meanOfFolds, flaggedFolds,
    };
    if (model === 'logistic') { result.calibration = calibration; result.roc = roc; result.auc = roc ? roc.auc : null; }
    result.conventions = {
      folds: 'given by the caller and used as they are; each fold is predicted by the model fitted to all the other folds',
      unit: u ? 'unit labels given: every unit sits in one fold (checked); ' + units + ' units' : 'no unit labels given: every row is taken as its own independent unit',
      pooled: 'sum of the out-of-fold errors / n (the main value); pooled rmse is the square root of the pooled mse',
      meanOfFolds: 'the plain mean of the folds\' own values; differs from pooled when folds differ in size',
      model: model === 'linear' ? 'least squares with an intercept, refitted on the training folds' : 'logistic regression (logit link) with an intercept by iteratively reweighted least squares to full convergence, refitted on the training folds',
      flagged: 'a fold whose training rows cannot fit every coefficient' + (model === 'logistic' ? ', hold one class, or separate the classes perfectly' : '') + ' gets no predictions, and the pooled values are null',
      missing: 'rows with a missing outcome or predictor are left out',
    };
    if (model === 'logistic') {
      result.conventions.classRule = 'predicted class 1 when the probability is >= 0.5';
      result.conventions.logLoss = 'mean of -ln(probability given to the observed class), natural logarithm';
      result.conventions.brier = 'mean of (probability - outcome)^2';
    }
    result.warnings = warnings;
    return result;
  }

  return { kfold, rocCurve, calibrationCurve };
}
