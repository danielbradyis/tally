// modelavg.mjs (batch 5, row 18.21) against R 4.3.3 (lm, logLik, AIC), MuMIn 1.47.5 model.avg and statsmodels 0.15.0:
// tally/docs/jobs/batch5/refs-batch5.json, both cases of item 18.21, to 1e-8 relative (absolute only where the reference is exactly 0).
// Where the tools differ: the unconditional SE is the Burnham and Anderson 2004 form (MuMIn "Std. Error"), not Burnham and Anderson
// 2002 eq 4.9 (asserted to differ below); statsmodels' AIC leaves out the residual SD (2 lower), the weights agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, aicOf, aiccOf, weightsOf, gaussLogLik, INTERCEPT } from '../modelavg.mjs';

const REFS = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch5/refs-batch5.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '18.21');
const N3 = REFS.find(c => c.id === '18.21.avg.nested3'), TIED = REFS.find(c => c.id === '18.21.avg.tied');
const M = await load();
const TOL = 1e-8;
let worst = 0;
const close = (got, want, what) => {
  assert.equal(typeof got, 'number', what + ': got ' + got);
  const d = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);   // true relative error, also below 1 (review 1, row 13); absolute only when the reference is exactly 0
  worst = Math.max(worst, d);
  assert.ok(d <= TOL, `${what}: got ${got}, want ${want}`);
};
const closeAll = (got, want, what) => { assert.equal(got.length, want.length, what + ': length'); want.forEach((w, i) => close(got[i], w, `${what}[${i}]`)); };
const noNaN = r => assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), 'NaN or Infinity in the result');
const DATA = { x1: N3.inputs.x1, x2: N3.inputs.x2, x3: N3.inputs.x3, y: N3.inputs.y };
const NESTED = { data: DATA, response: 'y', models: [{ name: 'm1', terms: ['x1'] }, { name: 'm2', terms: ['x1', 'x2'] }, { name: 'm3', terms: ['x1', 'x2', 'x3'] }] };
const TERMS = [INTERCEPT, 'x1', 'x2', 'x3'];

test('the reference file has the two cases of item 18.21', () => { assert.deepEqual(REFS.map(c => c.id), ['18.21.avg.nested3', '18.21.avg.tied']); });

// ---------------------------------------------------------------- reference cases
test('18.21.avg.nested3: log-likelihood, parameter count, AIC, AICc, differences and weights of three straight-line models', () => {
  const e = N3.expect, r = M.averageLinear(NESTED);
  assert.equal(r.ok, true); noNaN(r);
  assert.equal(r.criterion, 'aicc'); assert.equal(r.n, 12); assert.equal(r.rowsUsed, 12); assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.models.map(m => m.name), ['m1', 'm2', 'm3']); assert.deepEqual(r.models.map(m => m.k), e.k_parameters);
  closeAll(r.models.map(m => m.logLik), e.logLik, 'logLik'); closeAll(r.models.map(m => m.aic), e.AIC, 'AIC'); closeAll(r.models.map(m => m.aicc), e.AICc, 'AICc');
  closeAll(r.models.map(m => m.delta), e.delta_AICc, 'delta AICc'); closeAll(r.models.map(m => m.weight), e.weight_AICc_plain, 'weight AICc');
  closeAll(r.models.map(m => m.aicc), e.MuMIn_AICc, 'MuMIn AICc'); closeAll(r.models.map(m => m.delta), e.MuMIn_delta, 'MuMIn delta');
  closeAll(r.models.map(m => m.weight), e.MuMIn_weight, 'MuMIn weight'); closeAll(r.models.map(m => m.logLik), e.MuMIn_logLik, 'MuMIn logLik'); assert.deepEqual(r.models.map(m => m.k), e.MuMIn_df);
  assert.equal(r.best, 'm1'); assert.deepEqual(r.ranking, ['m1', 'm2', 'm3']);
  const py = N3.python;
  closeAll(r.models.map(m => m.logLik), py.logLik, 'logLik python'); closeAll(r.models.map(m => m.aic), py.AIC, 'AIC python'); closeAll(r.models.map(m => m.aicc), py.AICc, 'AICc python');
  closeAll(r.models.map(m => m.weight), py.weight_AICc, 'weight python');
  // statsmodels leaves the residual SD out of k: every AIC is exactly 2 lower, so the differences are the same
  r.models.forEach((m, i) => close(m.aic - 2, py.statsmodels_aic_raw[i], 'statsmodels aic'));
  // the coefficients and standard errors of each model
  r.models.forEach(m => { for (const k of Object.keys(e.coefficients_of_models[m.name])) { close(m.coefficients[k], e.coefficients_of_models[m.name][k], `${m.name} ${k}`); close(m.se[k], e.se_of_models[m.name][k], `${m.name} se ${k}`); }
    assert.deepEqual(Object.keys(m.coefficients), Object.keys(e.coefficients_of_models[m.name])); });
});
test('18.21.avg.nested3: the AIC form (differences and weights)', () => {
  const e = N3.expect, r = M.averageLinear(NESTED, { criterion: 'aic' });
  assert.equal(r.criterion, 'aic'); noNaN(r);
  closeAll(r.models.map(m => m.delta), e.delta_AIC, 'delta AIC'); closeAll(r.models.map(m => m.weight), e.weight_AIC_plain, 'weight AIC');
});
test('18.21.avg.nested3: averaged estimates, full and conditional, with the unconditional and the adjusted standard error', () => {
  const e = N3.expect, py = N3.python, r = M.averageLinear(NESTED);
  assert.deepEqual(r.terms, TERMS); assert.equal(r.intervalFrom, 'adjusted_se');
  assert.equal(r.conventions.se, 'burnham_anderson_2004_root_of_weighted_variance_plus_squared_difference');   // review 1, row 7: the form is B and A 2004, not Buckland 1997
  for (const [kind, ref] of [['full', e.avg_full], ['conditional', e.avg_conditional]]) r[kind].forEach(t => {
    close(t.estimate, ref[t.term].estimate, `${kind} ${t.term}`); close(t.se, ref[t.term].se, `${kind} se ${t.term}`); close(t.adjustedSe, ref[t.term].adjusted_se, `${kind} adjusted ${t.term}`);
    close(t.estimate, py[`avg_${kind}_estimate_${t.term}`], `${kind} python ${t.term}`);
    close(t.se, py[`avg_${kind}_se_Buckland_vs_MuMIn_StdError_${t.term}`], `${kind} se python ${t.term}`);
    close(t.adjustedSe, py[`avg_${kind}_adjusted_se_vs_MuMIn_AdjustedSE_${t.term}`], `${kind} adjusted python ${t.term}`);
    // the older Burnham and Anderson 2002 eq 4.9 form is never larger, and is not what is returned where it differs
    const ba = py[`BA2002_eq4_9_se_${kind}_${t.term}`];
    assert.ok(t.se >= ba - 1e-12, `${kind} ${t.term} against eq 4.9`);
  });
  assert.ok(r.full.find(t => t.term === 'x2').se > 2 * py.BA2002_eq4_9_se_full_x2);
  for (const k of ['x1', 'x2', 'x3']) close(r.full.find(t => t.term === k).sumOfWeights, e.sum_weights[k], 'sum of weights ' + k);
});
test('18.21.avg.nested3: the same answer from summary numbers (modelAverage) as from the rows', () => {
  const a = M.averageLinear(NESTED);
  const b = M.modelAverage(a.models.map(m => ({ name: m.name, logLik: m.logLik, k: m.k, n: m.n, coefficients: m.coefficients, se: m.se, dfResidual: m.dfResidual })));
  assert.equal(b.ok, true); assert.deepEqual(b.full, a.full); assert.deepEqual(b.conditional, a.conditional);
  // without the residual degrees of freedom: no adjusted SE, the interval is from the plain SE and says so
  const c = M.modelAverage(a.models.map(m => ({ name: m.name, logLik: m.logLik, k: m.k, n: m.n, coefficients: m.coefficients, se: m.se }))); noNaN(c);
  assert.equal(c.intervalFrom, 'se'); assert.ok(c.full.every(t => t.adjustedSe === null));
  c.full.forEach((t, i) => { assert.equal(t.se, a.full[i].se); assert.ok(Math.abs((t.upper - t.lower) / 2 - 1.959963984540054 * t.se) < 1e-9); });
});
test('18.21.avg.tied: two models with the same fit share the weight equally (with a warning); averaging the same model twice is refused, as MuMIn refuses', () => {
  const e = TIED.expect, data = { x1: TIED.inputs.x1, y: TIED.inputs.y };
  const fits = M.averageLinear({ data, response: 'y', models: [['x1'], []] });
  assert.equal(fits.ok, true); assert.deepEqual(fits.models.map(m => m.name), ['y ~ x1', 'y ~ 1']);
  const [a, b] = fits.models, r = M.akaikeWeights([a, a, b].map((m, i) => ({ name: 'm' + (i + 1), logLik: m.logLik, k: m.k, n: m.n })));
  assert.equal(r.ok, true); noNaN(r);
  closeAll(r.models.map(m => m.aicc), e.AICc, 'AICc tied'); closeAll(r.models.map(m => m.weight), e.weight_AICc_plain, 'weight tied'); closeAll(r.models.map(m => m.weight), TIED.python.weight_AICc, 'weight tied python');
  assert.equal(r.models[0].weight, r.models[1].weight); assert.deepEqual(r.warnings, ['two_models_have_the_same_fit_check_they_differ']); assert.equal(r.best, 'm1');
  assert.ok(/not unique/.test(e.MuMIn_weight));
  const twice = M.averageLinear({ data, response: 'y', models: [['x1'], ['x1'], []] });
  assert.equal(twice.ok, false); assert.equal(twice.reason, 'same_model_listed_twice');
});
test('largest difference from the reference (item 18.21)', t => { t.diagnostic('max relative difference 18.21: ' + worst.toExponential(2)); assert.ok(worst <= TOL); });

// ---------------------------------------------------------------- rules that always hold
test('Akaike weights sum to 1, lie between 0 and 1, fall as the difference rises, and do not change when every value is shifted', () => {
  for (const criterion of ['aic', 'aicc']) {
    const r = M.averageLinear(NESTED, { criterion }), w = r.models.map(m => m.weight);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-14); assert.ok(w.every(v => v > 0 && v < 1));
    const byDelta = r.models.slice().sort((a, b) => a.delta - b.delta); for (let i = 1; i < byDelta.length; i++) assert.ok(byDelta[i].weight <= byDelta[i - 1].weight);
    assert.equal(Math.min(...r.models.map(m => m.delta)), 0); assert.equal(r.models.find(m => m.name === r.best).evidenceRatio, 1);
  }
  const a = weightsOf([10, 12, 15]), b = weightsOf([1010, 1012, 1015]);
  a.weight.forEach((v, i) => assert.ok(Math.abs(v - b.weight[i]) < 1e-14));
  const g = M.akaikeWeights([{ name: 'a', aic: 100 }, { name: 'b', aic: 102 }]);
  assert.equal(g.criterion, 'as_given'); assert.ok(Math.abs(g.models[1].weight - 1 / (1 + Math.E)) < 1e-15); assert.ok(Math.abs(g.models[1].evidenceRatio - Math.E) < 1e-12);
  // very large differences: no overflow, the weight is 0 and the ratio null, never Infinity
  const far = M.akaikeWeights([{ aic: 0 }, { aic: 5000 }]); noNaN(far); assert.equal(far.models[1].weight, 0); assert.equal(far.models[1].evidenceRatio, null); assert.deepEqual(far.models.map(m => m.name), ['model 1', 'model 2']);
});
test('the full average of a term in every model equals its conditional average; the full estimate is the conditional one times the summed weight', () => {
  const r = M.averageLinear(NESTED);
  r.full.forEach((t, i) => {
    const c = r.conditional[i];
    assert.ok(Math.abs(t.estimate - c.estimate * t.sumOfWeights) < 1e-12, t.term);
    if (t.nModels === 3) { assert.equal(t.estimate, c.estimate); assert.equal(t.se, c.se); }
    assert.ok(t.adjustedSe >= t.se && t.lower < t.estimate && t.upper > t.estimate);
  });
  // a term in one model only: its conditional average is that model's own estimate and standard error
  const x3 = r.conditional.find(t => t.term === 'x3'), m3 = r.models[2];
  assert.ok(Math.abs(x3.estimate - m3.coefficients.x3) < 1e-14 && Math.abs(x3.se - m3.se.x3) < 1e-14);
});
test('one model: weight 1, the average is that model, with a warning', () => {
  const r = M.averageLinear({ data: DATA, response: 'y', models: [['x1', 'x2']] }); noNaN(r);
  assert.equal(r.ok, true); assert.equal(r.models[0].weight, 1); assert.deepEqual(r.warnings, ['one_model_nothing_to_average']);
  r.full.forEach(t => { assert.ok(Math.abs(t.estimate - r.models[0].coefficients[t.term]) < 1e-14); assert.ok(Math.abs(t.se - r.models[0].se[t.term]) < 1e-14); });
});
test('the pure pieces: AIC, AICc and the log-likelihood by hand', () => {
  assert.equal(aicOf(-10, 3), 26); assert.equal(aiccOf(-10, 3, 12), 26 + 24 / 8); assert.equal(aiccOf(-10, 3, 4), null); assert.equal(aiccOf(-10, 3, 3), null);
  assert.ok(Math.abs(gaussLogLik(12, 12) - (-6 * (Math.log(2 * Math.PI) + 1))) < 1e-14);
  // AICc comes down to AIC as n grows
  assert.ok(Math.abs(aiccOf(-10, 3, 1e9) - 26) < 1e-6);
});

// ---------------------------------------------------------------- awkward input: a defined answer or a named reason
test('missing values: a row with a gap in any column a model uses leaves every model, with a warning', () => {
  const data = { x1: DATA.x1.slice(), x2: DATA.x2.slice(), x3: DATA.x3.slice(), y: DATA.y.slice() };
  data.x2[4] = null; data.y[9] = NaN;
  const r = M.averageLinear({ data, response: 'y', models: [['x1'], ['x1', 'x2']] }); noNaN(r);
  assert.equal(r.ok, true); assert.equal(r.rowsUsed, 10); assert.equal(r.rowsLeftOut, 2); assert.deepEqual(r.models.map(m => m.n), [10, 10]);
  assert.deepEqual(r.warnings, ['rows_with_missing_values_left_out_of_every_model']);
  const keep = DATA.y.map((_, i) => i).filter(i => i !== 4 && i !== 9), sub = Object.fromEntries(Object.entries(DATA).map(([k, v]) => [k, keep.map(i => v[i])]));
  assert.deepEqual(M.averageLinear({ data: sub, response: 'y', models: [['x1'], ['x1', 'x2']] }).full, r.full);
});
test('an interaction among the terms gives the warning; a group column is taken as groups', () => {
  const data = { ...DATA, g: DATA.y.map((_, i) => 'abc'[i % 3]) };
  const r = M.averageLinear({ data, response: 'y', models: [['x1', 'x2'], ['x1', 'x2', 'x1:x2'], ['x1', 'g']] }); noNaN(r);
  assert.equal(r.ok, true); assert.deepEqual(r.warnings, ['terms_with_interactions_average_with_care']);
  assert.equal(r.models[2].k, 5); assert.ok(Math.abs(r.models.reduce((s, m) => s + m.weight, 0) - 1) < 1e-14);
});
test('refusals carry a reason', () => {
  const why = (f, ...a) => { const r = M[f](...a); assert.equal(r.ok, false, f + ' ' + JSON.stringify(a)); assert.equal(r.analysis, f.toLowerCase()); noNaN(r); return r.reason; };
  const ok = { name: 'a', logLik: -10, k: 3, n: 12 };
  for (const f of ['akaikeWeights', 'modelAverage']) {
    assert.equal(why(f, null), 'models_missing'); assert.equal(why(f, []), 'models_missing'); assert.equal(why(f, [3]), 'model_not_an_object');
    assert.equal(why(f, [{ name: 'a', k: 3, n: 12 }]), 'loglik_missing'); assert.equal(why(f, [{ ...ok, logLik: NaN }]), 'loglik_missing');
    assert.equal(why(f, [{ ...ok, k: 0 }]), 'bad_parameter_count'); assert.equal(why(f, [{ ...ok, k: 2.5 }]), 'bad_parameter_count');
    assert.equal(why(f, [{ ...ok, n: undefined }]), 'bad_n'); assert.equal(why(f, [{ ...ok, n: -3 }]), 'bad_n');
    assert.equal(why(f, [ok, { ...ok, n: 11 }]), 'models_use_different_numbers_of_rows'); assert.equal(why(f, [ok], { criterion: 'bic' }), 'bad_criterion');
    assert.equal(why(f, [{ ...ok, n: 4 }]), 'too_few_rows_for_aicc'); assert.equal(why(f, [ok, { aic: 3 }]), 'mixed_input_forms'); assert.equal(why(f, [{ aic: 'x' }]), 'bad_aic');
    assert.equal(why(f, [{ aic: 3 }], { criterion: 'aicc' }), 'bad_criterion');
  }
  assert.equal(M.akaikeWeights([{ ...ok, n: 4 }], { criterion: 'aic' }).ok, true);   // too few rows for AICc, but AIC is defined
  const full = { ...ok, coefficients: { b: 1 }, se: { b: 0.1 }, dfResidual: 10 };
  assert.equal(why('modelAverage', [ok]), 'coefficients_missing'); assert.equal(why('modelAverage', [{ ...full, coefficients: { b: NaN } }]), 'coefficients_missing');
  assert.equal(why('modelAverage', [{ ...full, se: undefined }]), 'se_missing'); assert.equal(why('modelAverage', [{ ...full, se: { b: -1 } }]), 'se_missing'); assert.equal(why('modelAverage', [{ ...full, se: {} }]), 'se_missing');
  assert.equal(why('modelAverage', [{ ...full, dfResidual: 0 }]), 'bad_df'); assert.equal(why('modelAverage', [full], { level: 1 }), 'bad_level'); assert.equal(why('modelAverage', [full], { level: 'x' }), 'bad_level');
  const L = (models, extra = {}) => why('averageLinear', { data: DATA, response: 'y', models, ...extra });
  assert.equal(why('averageLinear', null), 'data_missing'); assert.equal(why('averageLinear', { response: 'y', models: [['x1']] }), 'data_missing');
  assert.equal(L([['x1']], { response: 'z' }), 'response_missing'); assert.equal(L([['x1']], { response: undefined }), 'response_missing');
  assert.equal(L(undefined), 'models_missing'); assert.equal(L([]), 'models_missing'); assert.equal(L([['x9']]), 'column_missing'); assert.equal(L([[3]]), 'bad_terms');
  assert.equal(L(['x1']), 'bad_terms'); assert.equal(L([['x1', 'x1']]), 'bad_terms'); assert.equal(L([['x1', 'y']]), 'bad_terms');
  assert.equal(L([['x1', 'x2'], ['x2', 'x1']]), 'same_model_listed_twice'); assert.equal(L([['x1:x2'], ['x2:x1']]), 'same_model_listed_twice');
  assert.equal(why('averageLinear', { data: { y: [1, 2, 3, 4], x: [1, 2, 3] }, response: 'y', models: [['x']] }), 'column_missing');
  assert.equal(why('averageLinear', { data: { y: [1, 2, null, null], x: [1, 2, 3, 4] }, response: 'y', models: [['x']] }), 'too_few_rows');
  assert.equal(why('averageLinear', { data: { y: [1, 'a', 3, 4], x: [1, 2, 3, 4] }, response: 'y', models: [['x']] }), 'response_missing');
  assert.equal(why('averageLinear', { data: { y: [1, 2, 3, 4, 5], x: [1, 2, 3, 4, 5] }, response: 'y', models: [['x']] }), 'model_fits_exactly');
  assert.equal(why('averageLinear', { data: { y: [1, 3, 2, 5, 4], x: [1, 2, 3, 4, 5], w: [2, 4, 6, 8, 10] }, response: 'y', models: [['x', 'w']] }), 'model_has_redundant_terms');
  assert.equal(why('averageLinear', { data: { y: [1, 3, 2, 5], x: [1, 2, 3, 4], w: [1, 0, 2, 5] }, response: 'y', models: [['x', 'w']] }), 'too_few_rows_for_aicc');
});
test('found by the batch 5 id test: a log-likelihood so large that AIC overflows is refused by name, never Infinity or NaN', () => {
  for (const f of ['akaikeWeights', 'modelAverage']) {
    const r = M[f]([{ logLik: 1e308, k: 1, n: 5, coefficients: { b: 1 }, se: { b: 1 } }, { logLik: -1e308, k: 1, n: 5, coefficients: { b: 1 }, se: { b: 1 } }]);
    assert.equal(r.ok, false); assert.equal(r.reason, 'values_too_large'); noNaN(r);
  }
  const big = M.akaikeWeights([{ aic: 1e308 }, { aic: -1e308 }]); assert.equal(big.ok, false); assert.equal(big.reason, 'values_too_large');
});
test('nested data (larvae in cages): a holder column is refused under either spelling, in the input or the options, never ignored', () => {
  // 4 cages of 3 larvae: the 12 rows are not 12 independent units, and this function cannot fit cages, so it must not answer
  const cages = DATA.y.map((_, i) => 'cage ' + (1 + Math.floor(i / 3))), spec = { data: DATA, response: 'y', models: [['x1'], ['x1', 'x2']] };
  for (const key of ['holder', 'holders']) for (const r of [M.averageLinear({ ...spec, [key]: cages }), M.averageLinear(spec, { [key]: cages })]) {
    assert.equal(r.ok, false, key); assert.equal(r.reason, 'holders_not_supported'); assert.equal(r.full, undefined); assert.equal(r.models, undefined);
  }
  for (const key of ['Holder', 'HOLDERS']) { const r = M.averageLinear({ ...spec, [key]: cages }); assert.equal(r.ok, false); assert.equal(r.reason, 'holder_key_misspelt'); }
  const plain = M.averageLinear(spec); assert.equal(plain.ok, true); assert.equal(plain.unit, 'row'); assert.equal(plain.n, 12);
});
