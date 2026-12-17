// k-fold cross-validation with given folds, calibration and ROC (row 29.4, batch 6, 25 November
// 2026) against docs/jobs/batch6/refs-batch6.json: R lm and glm refitted fold by fold, boot::cv.glm
// at k = n, and the Python block (NumPy, scikit-learn). All 8 cases of item 29.4 are asserted.
// Tolerance 1e-8 true relative error throughout (absolute where the reference is exactly 0). The
// logistic fits are iterative in both reference tools (they stop at about 1e-9 of each other);
// here the fit runs to full convergence and still agrees with both within 1e-8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createCrossval, rocCurve, calibrationCurve } from '../crossval.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const C = createCrossval({ la });
const all = JSON.parse(readFileSync(here('../../../docs/jobs/batch6/refs-batch6.json'), 'utf8')).cases.filter(c => String(c.item) === '29.4');
const byId = id => all.find(c => c.id === id);
const worst = { v: 0 };
function close(got, want, what, tol = 1e-8) {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${what}: got ${got}, want ${want}`);
  const e = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  assert.ok(e <= tol, `${what}: got ${got}, want ${want}`);
  if (tol === 1e-8) worst.v = Math.max(worst.v, e);
}
const each = (got, want, what, tol) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((v, i) => close(got[i], v, `${what}[${i}]`, tol)); };
const clean = r => JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? assert.fail('not a finite number at ' + k) : v));
const linX = d => d.x1.map((v, i) => [v, d.x2[i]]);

test('the reference file holds 8 cases of 29.4 and all are used', () => { assert.equal(all.length, 8); });

for (const id of ['29.4.cv.lin.k4', '29.4.cv.lin.k3unequal', '29.4.cv.lin.loo']) {
  test(`${id}: out-of-fold predictions, each fold, pooled and mean-of-folds error`, () => {
    const c = byId(id), e = c.expect, py = c.python, d = c.inputs.data;
    const r = C.kfold(d.y, linX(d), c.inputs.fold);
    assert.equal(r.model, 'linear'); assert.equal(r.n, d.y.length); assert.equal(r.k, e.per_fold.length);
    each(r.predictions, e.pred_oof, 'predictions'); each(r.predictions, py.pred_oof, 'predictions, Python');
    r.perFold.forEach((f, i) => {
      const w = e.per_fold[i];
      assert.equal(f.fold, w.fold); assert.equal(f.n, w.n); assert.equal(f.trainingRank, 3); assert.equal(f.flagged, null);
      close(f.mse, w.mse, `fold ${w.fold} mse`); close(f.rmse, w.rmse, `fold ${w.fold} rmse`); close(f.mae, w.mae, `fold ${w.fold} mae`);
      close(f.mse, py.mse_per_fold[i], `fold ${w.fold} mse, Python`);
    });
    close(r.pooled.mse, e.mse_pooled, 'pooled mse'); close(r.pooled.rmse, e.rmse_pooled, 'pooled rmse'); close(r.pooled.mae, e.mae_pooled, 'pooled mae');
    close(r.meanOfFolds.mse, e.mse_mean_of_folds, 'mean of fold mse');
    close(r.pooled.mse, py.mse_pooled, 'pooled mse, Python'); close(r.pooled.mae, py.mae_pooled, 'pooled mae, Python');
    if (e.boot_cv_glm_delta1_loo !== undefined) close(r.pooled.mse, e.boot_cv_glm_delta1_loo, 'boot::cv.glm at k = n');
    const unequal = new Set(e.per_fold.map(f => f.n)).size > 1;
    assert.deepEqual(r.warnings, unequal ? ['folds_differ_in_size_pooled_and_mean_of_folds_differ'] : []);
    if (unequal) assert.ok(Math.abs(r.pooled.mse - r.meanOfFolds.mse) > 1e-3); else close(r.pooled.mse, r.meanOfFolds.mse, 'equal folds: the two agree', 1e-12);
    clean(r);
  });
}

test('29.4.cv.lin.rankdef: a training set of 2 rows for 3 coefficients is flagged; no error is reported from it', () => {
  const c = byId('29.4.cv.lin.rankdef'), e = c.expect, d = c.inputs.data;
  const r = C.kfold(d.y, linX(d), c.inputs.fold);
  const f1 = r.perFold[0];
  assert.equal(f1.fold, 1); assert.equal(f1.nTraining, 2);
  assert.equal(f1.trainingRank, e.training_rank_fold1); assert.equal(f1.trainingRank, c.python.training_rank_fold1);
  assert.equal(f1.flagged, 'training_rows_cannot_fit_every_coefficient');
  close(f1.coefficients[0], e.coef_fold1[0], 'intercept'); close(f1.coefficients[1], e.coef_fold1[1], 'x1'); assert.equal(f1.coefficients[2], e.coef_fold1[2]);
  assert.equal(f1.mse, null); assert.deepEqual(r.flaggedFolds, [1]);
  assert.deepEqual(r.predictions.slice(0, 4), [null, null, null, null]);
  assert.ok(r.predictions.slice(4).every(Number.isFinite) && Number.isFinite(r.perFold[1].mse));
  assert.deepEqual(r.pooled, { mse: null, rmse: null, mae: null }); assert.deepEqual(r.meanOfFolds, { mse: null, rmse: null, mae: null });
  assert.ok(r.warnings.includes('a_training_set_cannot_fit_every_coefficient_no_pooled_error'));
  clean(r);
});

for (const id of ['29.4.cv.logit.k4', '29.4.cv.logit.k6']) {
  test(`${id}: probabilities, error, log loss, Brier, calibration, ROC and AUC`, () => {
    const c = byId(id), e = c.expect, py = c.python, d = c.inputs.data;
    const r = C.kfold(d.y, d.x, c.inputs.fold, { model: 'logistic' });
    each(r.predictions, e.pred_oof, 'probabilities'); each(r.predictions, py.pred_oof, 'probabilities, Python');
    r.perFold.forEach((f, i) => {
      const w = e.per_fold[i];
      assert.equal(f.fold, w.fold); assert.equal(f.n, w.n); assert.equal(f.flagged, null);
      close(f.errorRate, w.error_rate, `fold ${w.fold} error`); close(f.logLoss, w.log_loss, `fold ${w.fold} log loss`); close(f.brier, w.brier, `fold ${w.fold} Brier`);
    });
    close(r.pooled.errorRate, e.error_rate_pooled, 'error'); close(r.pooled.logLoss, e.log_loss_pooled, 'log loss'); close(r.pooled.brier, e.brier_pooled, 'Brier');
    close(r.pooled.errorRate, py.error_rate_pooled, 'error, Python'); close(r.pooled.logLoss, py.log_loss_pooled, 'log loss, Python'); close(r.pooled.brier, py.brier_pooled, 'Brier, Python');
    assert.ok(e.classification_rule.endsWith('>= 0.5') && r.conventions.classRule.endsWith('>= 0.5'));
    const cal = r.calibration.curve, want = e.calibration_5_uniform_bins;
    assert.equal(cal.length, want.length);
    want.forEach((w, i) => { assert.equal(cal[i].bin, w.bin); assert.equal(cal[i].n, w.n); close(cal[i].lower, w.lower, 'bin lower', 1e-12); close(cal[i].meanPredicted, w.mean_pred, `bin ${w.bin} mean`); close(cal[i].fractionPositive, w.frac_pos, `bin ${w.bin} share`); });
    each(cal.map(u => u.fractionPositive), py.calib_frac_pos, 'calibration share, Python'); each(cal.map(u => u.meanPredicted), py.calib_mean_pred, 'calibration mean, Python');
    each(r.roc.thresholds, e.roc.thresholds, 'thresholds'); each(r.roc.fpr, e.roc.fpr, 'fpr'); each(r.roc.tpr, e.roc.tpr, 'tpr');
    each(r.roc.fpr, py.roc_fpr, 'fpr, Python'); each(r.roc.tpr, py.roc_tpr, 'tpr, Python');
    close(r.auc, e.auc_trapezoid, 'AUC'); close(r.roc.aucMannWhitney, e.auc_mannwhitney, 'AUC Mann-Whitney'); close(r.auc, py.auc, 'AUC, Python'); close(r.auc, py.auc_mannwhitney_scipy, 'AUC, SciPy');
    assert.deepEqual(e.glm_warnings, []); assert.deepEqual(r.flaggedFolds, []);
    clean(r);
  });
}

test('29.4.roc.ties: tied scores across the classes count one half', () => {
  const c = byId('29.4.roc.ties'), e = c.expect, r = rocCurve(c.inputs.score, c.inputs.y);
  each(r.thresholds, e.roc.thresholds, 'thresholds'); each(r.fpr, e.roc.fpr, 'fpr'); each(r.tpr, e.roc.tpr, 'tpr');
  each(r.fpr, c.python.roc_fpr, 'fpr, Python'); each(r.tpr, c.python.roc_tpr, 'tpr, Python');
  close(r.auc, e.auc_trapezoid, 'AUC'); close(r.aucMannWhitney, e.auc_mannwhitney, 'AUC Mann-Whitney'); close(r.auc, c.python.auc, 'AUC, Python');
  assert.equal(r.positives, 7); assert.equal(r.negatives, 7);
  assert.equal(C.rocCurve, rocCurve);
});

test('29.4.roc.oneclass: one class only is refused by name', () => {
  const c = byId('29.4.roc.oneclass');
  assert.throws(() => rocCurve(c.inputs.score, c.inputs.y), /every outcome is 0; a ROC curve and its area need both classes/);
  assert.throws(() => rocCurve([0.2, 0.9], [1, 1]), /every outcome is 1/);
  assert.throws(() => C.kfold([0, 0, 0, 0], [1, 2, 3, 4], [1, 1, 2, 2], { model: 'logistic' }), /every outcome is 0; a logistic model needs both classes/);
});

test('rules that always hold: ROC', () => {
  const c = byId('29.4.cv.logit.k4'), y = c.inputs.data.y, s = c.expect.pred_oof, r = rocCurve(s, y);
  close(r.auc, r.aucMannWhitney, 'trapezoid = Mann-Whitney', 1e-12);
  // any increasing change of the scores leaves the curve alone; reversing them turns the area into 1 - area
  const up = rocCurve(s.map(v => Math.log(v / (1 - v)) * 3 + 2), y);
  each(up.fpr, r.fpr, 'fpr after an increasing change', 1e-12); close(up.auc, r.auc, 'area', 1e-12);
  close(rocCurve(s.map(v => -v), y).auc, 1 - r.auc, 'reversed scores', 1e-12);
  close(rocCurve(s, y.map(v => 1 - v)).auc, 1 - r.auc, 'classes swapped', 1e-12);
  assert.equal(r.fpr[0], 0); assert.equal(r.tpr[0], 0); assert.equal(r.fpr.at(-1), 1); assert.equal(r.tpr.at(-1), 1);
  for (let i = 1; i < r.fpr.length; i++) assert.ok(r.fpr[i] >= r.fpr[i - 1] && r.tpr[i] >= r.tpr[i - 1]);
  assert.equal(rocCurve([3, 2, 1, 0], [1, 1, 0, 0]).auc, 1); assert.equal(rocCurve([1, 1, 1, 1], [1, 1, 0, 0]).auc, 0.5); assert.equal(rocCurve([0, 1, 2, 3], [1, 1, 0, 0]).auc, 0);
  const m = rocCurve([0.9, null, 0.2, 0.4, NaN], [1, 1, 0, null, 0]);
  assert.equal(m.n, 2); assert.equal(m.rowsLeftOut, 3); assert.deepEqual(m.warnings, ['rows_with_missing_values_left_out']);
});

test('rules that always hold: calibration', () => {
  const r = calibrationCurve([0, 0.2, 0.4, 0.6, 0.8, 1, 0.19999, 0.5], [0, 1, 0, 1, 1, 1, 0, 1]);
  // lower edge inclusive: 0.2 opens bin 2, 0.4 bin 3, 0.6 bin 4, 0.8 bin 5; 1 stays in the last bin
  assert.deepEqual(r.curve.map(b => b.n), [2, 1, 2, 1, 2]); assert.equal(r.emptyBins, 0);
  close(r.curve.reduce((s, b) => s + b.n * b.fractionPositive, 0), 5, 'the bins hold every positive', 1e-12);
  for (const b of r.curve) assert.ok(b.meanPredicted >= b.lower && b.meanPredicted <= b.upper && b.fractionPositive >= 0 && b.fractionPositive <= 1);
  const gap = calibrationCurve([0.05, 0.1, 0.95], [0, 0, 1], { bins: 10 });
  assert.deepEqual(gap.curve.map(b => b.bin), [1, 2, 10]); assert.equal(gap.emptyBins, 7);
  assert.ok(gap.warnings.includes('a_bin_holds_fewer_than_5_rows_its_share_is_rough'));
  assert.throws(() => calibrationCurve([0.2, 1.2], [0, 1]), /probability of row 2 is 1.2; it must lie between 0 and 1/);
  assert.throws(() => calibrationCurve([0.2, 0.3], [0, 2]), /outcome of row 2 is 2; it must be 0 or 1/);
  assert.throws(() => calibrationCurve([0.2, 0.3], [0, 1], { bins: 1 }), /bins must be a whole number from 2 to 100/);
  assert.throws(() => calibrationCurve([0.2], [0, 1]), /one probability and one outcome for each row/);
  assert.throws(() => calibrationCurve([null], [1]), /no complete rows/);
});

test('rules that always hold: cross-validation', () => {
  const c = byId('29.4.cv.lin.k3unequal'), d = c.inputs.data, X = linX(d), fold = c.inputs.fold, r = C.kfold(d.y, X, fold);
  // fold names and row order do not matter
  const named = C.kfold(d.y, X, fold.map(v => 'part ' + v));
  each(named.predictions, r.predictions, 'named folds', 1e-13);
  const idx = d.y.map((_, i) => i).reverse(), rev = C.kfold(idx.map(i => d.y[i]), idx.map(i => X[i]), idx.map(i => fold[i]));
  each(rev.predictions.slice().reverse(), r.predictions, 'reversed rows', 1e-10); close(rev.pooled.mse, r.pooled.mse, 'pooled mse', 1e-10);
  // rescaling a predictor, or shifting the outcome, does not change the errors
  const scaled = C.kfold(d.y.map(v => v + 100), X.map(x => [1000 * x[0] + 5, x[1]]), fold);
  close(scaled.pooled.mse, r.pooled.mse, 'rescaled', 1e-9); close(scaled.pooled.mae, r.pooled.mae, 'rescaled mae', 1e-9);
  // pooled mse is the mean of the squared out-of-fold errors; the pooled rmse its square root
  close(r.pooled.mse, d.y.reduce((s, v, i) => s + (v - r.predictions[i]) ** 2, 0) / d.y.length, 'pooled definition', 1e-13);
  close(r.pooled.rmse ** 2, r.pooled.mse, 'rmse', 1e-13);
  // an exact straight line is predicted exactly
  const line = C.kfold(X.map(x => 2 + 3 * x[0] - x[1]), X, fold);
  assert.ok(line.pooled.rmse < 1e-12);
  // a single predictor may be given as a plain column
  const one = C.kfold(d.y, d.x1, fold), same = C.kfold(d.y, d.x1.map(v => [v]), fold);
  assert.deepEqual(one.predictions, same.predictions); assert.equal(one.predictors, 1);
  // a row with a missing value is left out, counted, and predicted null
  const y2 = d.y.slice(); y2[3] = null; const X2 = X.map(x => x.slice()); X2[7][1] = NaN;
  const m = C.kfold(y2, X2, fold);
  assert.equal(m.n, 10); assert.equal(m.rowsLeftOut, 2); assert.equal(m.predictions[3], null); assert.equal(m.predictions[7], null);
  assert.ok(m.warnings.includes('rows_with_missing_values_left_out'));
  assert.deepEqual(m.perFold.map(f => f.n), [4, 3, 3]);
  clean(m);
});

test('the unit: animals in cages stay together; a cage split between folds is refused; n counts cages', () => {
  // 12 animals in 6 cages of 2; the given folds hold whole cages
  const c = byId('29.4.cv.lin.k4'), d = c.inputs.data, X = linX(d);
  const cage = d.y.map((_, i) => 'cage ' + (1 + Math.floor(i / 2))), whole = [1, 1, 2, 2, 3, 3, 1, 1, 2, 2, 3, 3];
  const r = C.kfold(d.y, X, whole, { unit: cage });
  assert.equal(r.units, 6); assert.equal(r.n, 12); assert.equal(r.k, 3);
  assert.ok(r.conventions.unit.includes('6 units'));
  close(r.pooled.mse, C.kfold(d.y, X, whole).pooled.mse, 'the same folds give the same error', 1e-15);
  // the stored folds (1,1,1,2,2,2,...) cut cages 2 and 5 in two
  assert.throws(() => C.kfold(d.y, X, c.inputs.fold, { unit: cage }), /unit "cage 2" is split between folds "1" and "2"; all rows of one unit must be in the same fold/);
  // plants in plots, logistic model: the same rule
  const g = byId('29.4.cv.logit.k6'), plot = g.inputs.data.y.map((_, i) => Math.floor(i / 4));
  const ok = C.kfold(g.inputs.data.y, g.inputs.data.x, g.inputs.fold, { model: 'logistic', unit: plot });
  assert.equal(ok.units, 6); close(ok.auc, g.expect.auc_trapezoid, 'AUC');
  assert.throws(() => C.kfold(g.inputs.data.y, g.inputs.data.x, byId('29.4.cv.logit.k4').inputs.fold, { model: 'logistic', unit: plot }), /unit "0" is split between folds/);
  // a row left out for a missing value still counts for the check (its unit must not straddle folds)
  const y2 = d.y.slice(); y2[2] = null;
  assert.throws(() => C.kfold(y2, X, c.inputs.fold, { unit: cage }), /unit "cage 2" is split/);
  assert.equal(C.kfold(d.y, X, whole).units, null);
  assert.ok(C.kfold(d.y, X, whole).conventions.unit.includes('every row is taken as its own independent unit'));
  assert.throws(() => C.kfold(d.y, X, whole, { unit: cage.slice(1) }), /one unit label for each row/);
});

test('logistic training sets that cannot be fitted are flagged by name: one class, perfect separation', () => {
  // fold b's training rows (fold a) are all 0
  const one = C.kfold([0, 0, 0, 0, 1, 1, 0, 1], [1, 2, 3, 4, 5, 6, 7, 8], ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'], { model: 'logistic' });
  assert.deepEqual(one.flaggedFolds, ['b']); assert.equal(one.perFold[1].flagged, 'training_rows_hold_one_class_only');
  assert.equal(one.pooled.logLoss, null); assert.equal(one.roc, null); assert.equal(one.auc, null); assert.equal(one.calibration, null);
  assert.ok(one.warnings.includes('a_training_set_holds_one_class_only_no_pooled_error'));
  // x separates y perfectly in every training set
  const x = [1, 2, 3, 4, 5, 6, 11, 12, 13, 14, 15, 16], y = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], fold = [1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3];
  const sep = C.kfold(y, x, fold, { model: 'logistic' });
  assert.deepEqual(sep.flaggedFolds, [1, 2, 3]); assert.equal(sep.perFold[0].flagged, 'training_rows_separate_the_classes_perfectly');
  assert.ok(sep.warnings.includes('a_training_set_separates_the_classes_perfectly_no_pooled_error'));
  assert.ok(sep.predictions.every(v => v === null));
  clean(one); clean(sep);
});

test('refusals, each with a plain message', () => {
  const c = byId('29.4.cv.lin.k4'), d = c.inputs.data, X = linX(d), fold = c.inputs.fold;
  assert.throws(() => C.kfold(d.y, X, fold, { model: 'poisson' }), /model must be "linear" or "logistic"/);
  assert.throws(() => C.kfold(d.y, X.slice(1), fold), /one row for each outcome \(12\)/);
  assert.throws(() => C.kfold(d.y, X, fold.slice(1)), /one fold label for each row/);
  assert.throws(() => C.kfold(d.y, X, fold.map((v, i) => (i === 4 ? null : v))), /fold label of row 5 is missing/);
  assert.throws(() => C.kfold(d.y, X, fold.map(() => 1)), /at least two folds are needed; there is 1/);
  assert.throws(() => C.kfold(d.y.map((v, i) => (i === 1 ? 'a' : v)), X, fold), /outcome of row 2 is not a finite number/);
  assert.throws(() => C.kfold(d.y, X.map((x, i) => (i === 1 ? [x[0], Infinity] : x)), fold), /row 2, predictor 2 is not a finite number/);
  assert.throws(() => C.kfold(d.y, X.map((x, i) => (i === 1 ? [x[0]] : x)), fold), /row 2 has 1 predictors/);
  assert.throws(() => C.kfold(d.y, X, fold, { model: 'logistic' }), /outcome of row 1 is 0.26; it must be 0 or 1/);
  assert.throws(() => C.kfold([], [], []), /must be a list of values/);
  assert.throws(() => createCrossval(), /linear algebra module/);
  assert.throws(() => rocCurve([1, 2], [0]), /one score and one outcome/);
  assert.throws(() => rocCurve([1, 'x'], [0, 1]), /score of row 2 is not a finite number/);
  // a predictor that repeats another is flagged in every fold, not fitted as if it were fine
  const dup = C.kfold(d.y, X.map(x => [x[0], x[1], x[0] + x[1]]), fold);
  assert.equal(dup.flaggedFolds.length, 4); assert.equal(dup.perFold[0].trainingRank, 3); assert.equal(dup.perFold[0].coefficients[3], null); assert.equal(dup.pooled.mse, null);
});

test('largest relative difference from the reference over all cases', () => {
  assert.ok(worst.v < 1e-8, String(worst.v));
  console.log('crossval: largest relative difference ' + worst.v.toExponential(2));
});

// Review round 1 (25 Nov 2026), row 1: the number 1 and the text "1", and "A" and "A ", are one label.
test('review R1: unit 1 and unit "1" are the same unit (split between folds is refused); fold 1 and fold "1" are the same fold', () => {
  const d = byId('29.4.cv.lin.k4').inputs.data, y = d.y.slice(0, 6), x = d.x1.slice(0, 6);
  assert.throws(() => C.kfold(y, x, [1, 1, 1, 2, 2, 2], { unit: [1, 2, 3, '1', 5, 6] }), /unit "1" is split between folds "1" and "2"; all rows of one unit must be in the same fold/);
  assert.throws(() => C.kfold(y, x, [1, 1, 1, 2, 2, 2], { unit: ['A', 'b', 'c', 'A ', 'e', 'f'] }), /unit "A" is split between folds/);
  const mixed = C.kfold(y, x, [1, '1', ' 1', 2, '2 ', '2'], { unit: [1, '1', 3, 4, '4 ', 6] }), plain = C.kfold(y, x, [1, 1, 1, 2, 2, 2]);
  assert.equal(mixed.k, 2); assert.equal(mixed.units, 4); assert.deepEqual(mixed.predictions, plain.predictions);
  assert.throws(() => C.kfold(y, x, [1, 1, ' ', 2, 2, 2]), /fold label of row 3 is missing/);
  assert.throws(() => C.kfold(y, x, [1, 1, 1, 2, 2, 2], { unit: [1, 2, '', 4, 5, 6] }), /unit label of row 3 is missing/);
});

// Review row 4 (25 Nov 2026): the bins were said to be "as scikit-learn", which holds only away
// from the bin edges. Tally's rule (lower edge inclusive) is kept; the claim is dropped and the
// difference is named. The scikit-learn side below is its documented rule written out here
// (a value goes to the first bin whose upper edge is not below it; the reviewer's fresh run found
// all five bins differing at the edges and agreement to 1e-10 away from them).
test('review row 4: calibration at the bin edges follows the stated rule, which is not scikit-learn\'s there', () => {
  const lowerInclusive = (v, bins) => { let k = 0; while (k < bins - 1 && v >= (k + 1) / bins) k++; return k + 1; };
  const upperInclusive = (v, bins) => { let k = 0; while (k < bins - 1 && v > (k + 1) / bins) k++; return k + 1; };
  const p = [0, 0.2, 0.4, 1], y = [0, 1, 0, 1];
  const r = calibrationCurve(p, y);
  assert.deepEqual(r.curve.map(c => c.bin), [1, 2, 3, 5]);
  assert.deepEqual(r.curve.map(c => c.n), [1, 1, 1, 1]);
  assert.deepEqual(r.curve.map(c => c.meanPredicted), [0, 0.2, 0.4, 1]);
  assert.deepEqual(r.curve.map(c => c.fractionPositive), [0, 1, 0, 1]);
  assert.deepEqual(p.map(v => lowerInclusive(v, 5)), [1, 2, 3, 5]);
  assert.deepEqual(p.map(v => upperInclusive(v, 5)), [1, 1, 2, 5], 'the other rule puts 0.2 and 0.4 one bin lower');
  // every inner edge of 4, 5 and 10 bins sits in the bin above it; 0 in the first and 1 in the last
  for (const bins of [4, 5, 10]) {
    const edges = Array.from({ length: bins + 1 }, (_, k) => k / bins);
    const e = calibrationCurve(edges, edges.map(() => 1), { bins });
    assert.deepEqual(e.curve.map(c => c.n), Array.from({ length: bins }, (_, k) => (k === bins - 1 ? 2 : 1)), bins + ' bins');
    e.curve.forEach((c, k) => assert.ok(c.lower <= c.meanPredicted && c.meanPredicted <= c.upper && c.bin === k + 1));
  }
  // away from the edges the two rules give the same bins
  const inside = [0.01, 0.19, 0.21, 0.39, 0.41, 0.59, 0.61, 0.79, 0.81, 0.99];
  assert.deepEqual(inside.map(v => lowerInclusive(v, 5)), inside.map(v => upperInclusive(v, 5)));
  assert.deepEqual(calibrationCurve(inside, inside.map(() => 0)).curve.map(c => c.n), [2, 2, 2, 2, 2]);
  // what the result says about itself
  assert.doesNotMatch(r.conventions.bins, /scikit/);
  assert.match(r.conventions.bins, /lower edge inclusive/);
  assert.match(r.conventions.edges, /scikit-learn/); assert.match(r.conventions.edges, /bin below/);
  const c = byId('29.4.cv.logit.k4'), k = C.kfold(c.inputs.data.y, c.inputs.data.x, c.inputs.fold, { model: 'logistic' });
  assert.match(k.calibration.conventions.edges, /bin below/);
});

// Review row 9 (25 Nov 2026): a predictor in very small units (x = 1e-300) was reported as
// "cannot fit every coefficient" (its squares underflowed to 0). Predictions do not depend on
// the unit of a predictor.
test('review row 9: a predictor in very small or very large units is fitted, with the same predictions', () => {
  const c = byId('29.4.cv.lin.k4'), d = c.inputs.data, base = C.kfold(d.y, linX(d), c.inputs.fold);
  for (const f of [1e-300, 1e-200, 1e200, 1e300]) {
    const r = C.kfold(d.y, linX(d).map(v => [v[0] * f, v[1]]), c.inputs.fold);
    assert.deepEqual(r.flaggedFolds, [], 'factor ' + f); assert.deepEqual(r.warnings, base.warnings);
    each(r.predictions, base.predictions, 'predictions, factor ' + f, 1e-9); each(r.predictions, c.expect.pred_oof, 'predictions against the reference, factor ' + f, 1e-8 * 1.0000001);
    close(r.pooled.mse, base.pooled.mse, 'pooled mse, factor ' + f, 1e-9);
    r.perFold.forEach((row, i) => { assert.equal(row.trainingRank, 3); close(row.coefficients[1] * f, base.perFold[i].coefficients[1], 'slope, factor ' + f, 1e-9); });
    clean(r);
  }
  const g = byId('29.4.cv.logit.k4'), lb = C.kfold(g.inputs.data.y, g.inputs.data.x, g.inputs.fold, { model: 'logistic' });
  const first = Array.isArray(g.inputs.data.x[0]) ? null : 0;
  const small = C.kfold(g.inputs.data.y, g.inputs.data.x.map(v => (first === 0 ? v * 1e-300 : [v[0] * 1e-300].concat(v.slice(1)))), g.inputs.fold, { model: 'logistic' });
  assert.deepEqual(small.flaggedFolds, lb.flaggedFolds); each(small.predictions, lb.predictions, 'logistic probabilities, x in units of 1e-300', 1e-8 * 1.0000001);
  // a column that really is all zero still gets no coefficient and is flagged
  const zero = C.kfold(d.y, linX(d).map(v => [0, v[1]]), c.inputs.fold);
  assert.equal(zero.perFold[0].flagged, 'training_rows_cannot_fit_every_coefficient'); assert.equal(zero.perFold[0].coefficients[1], null);
});
