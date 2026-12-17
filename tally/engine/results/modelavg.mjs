// Tally engine, results (modelavg): Akaike weights and model-averaged estimates.
// Batch 5 (25 Nov 2026), catalogue row 18.21. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published
// formulas: Akaike (1974); Hurvich and Tsai (1989, the small-sample form AICc); Burnham and Anderson (2002, Model
// Selection and Multimodel Inference, sections 2.9, 4.2, 4.3); Buckland, Burnham and Augustin (1997, Biometrics
// 53:603). Every number is tested against R 4.3.3 (stats::lm, logLik, AIC), MuMIn 1.47.5 model.avg and statsmodels
// 0.15.0 (numbers only; MuMIn is GPL and its code was never read) in test/modelavg.test.mjs.
// nls/more.mjs holds no callable deltaAic (it is a field inside compareInhibition); the differences are computed here.
//
//   const M = await load();
//   M.akaikeWeights(models, { criterion })
//       models: [{ name, logLik, k, n }]   k counts EVERY fitted parameter (for a straight-line model: the
//       coefficients plus 1 for the residual SD, as R's logLik does); n = rows used, the same for every model.
//       Or [{ name, aic }]: values already computed (criterion 'as_given').
//   M.modelAverage(models, { criterion, level })
//       as above, each model also { coefficients: { term: estimate }, se: { term: SE }, dfResidual (optional) }.
//   M.averageLinear({ data: { column: [...] }, response, models: [{ name, terms: [...] }] }, { criterion, level })
//       fits each straight-line model by least squares (../lm/lm.mjs) on the same rows, then averages.
//
// criterion: 'aicc' (default) = AIC + 2k(k + 1)/(n - k - 1); 'aic' = -2 logLik + 2k. The result names the one used.
// delta = criterion - smallest; weight = exp(-delta/2) / sum; evidenceRatio = best weight / this weight.
// Averages, per term (B and A 2002 section 4.2; the two forms MuMIn calls full and subset):
//   full         over every model, a model without the term counting as estimate 0 with variance 0;
//   conditional  over the models that hold the term only, their weights rescaled to sum to 1.
//   se           the unconditional standard error sqrt(sum w (var + (b - average)^2)) (Burnham and Anderson 2004,
//                Sociol Methods Res 33:261, their revised form; not Buckland et al 1997, review 1 row 7; the
//                form Burnham and Anderson recommend since 2004, MuMIn's "Std. Error"). The older form
//                sum w sqrt(var + (b - average)^2) (B and A 2002 eq 4.9) is smaller and is NOT used; named in
//                `conventions.se`.
//   adjustedSe   the same with each model's variance times (t(df) / z)^2 at the stated level, df that model's
//                residual degrees of freedom (B and A 2002 eq 4.9 note; MuMIn's "Adjusted SE"); null when a
//                model gives no dfResidual.
//   lower, upper estimate -/+ z x adjustedSe (x se when there is no adjustedSe; `intervalFrom` says which).
//   sumOfWeights the summed weight of the models that hold the term.
// Refusals { ok: false, analysis, reason }: models_missing, model_not_an_object, loglik_missing, bad_parameter_count,
// bad_n, models_use_different_numbers_of_rows, bad_criterion, bad_level, too_few_rows_for_aicc (use 'aic' or
// smaller models), bad_aic, values_too_large, mixed_input_forms, coefficients_missing, se_missing, bad_df, data_missing,
// response_missing, column_missing, bad_terms, same_model_listed_twice (as MuMIn refuses), too_few_rows,
// model_has_redundant_terms, model_fits_exactly, model_not_fitted, holders_not_supported and holder_key_misspelt
// (averageLinear treats every row as an independent unit; rows that share a cage, plot or tank are refused when a
// holder column is named, under either spelling, in the input or the options: ./units.mjs).
// Warnings: one_model_nothing_to_average, two_models_have_the_same_fit_check_they_differ,
// rows_with_missing_values_left_out_of_every_model, terms_with_interactions_average_with_care (an averaged
// main effect means different things with and without its interaction). No result holds NaN or Infinity.
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist as loadLmDist } from '../lm/boost-dist.mjs';
import { loadDist as loadNlsDist } from '../nls/boost-dist.mjs';
import { createLm } from '../lm/lm.mjs';
import { holdersOf } from './units.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !isList(v);
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
export const INTERCEPT = '(Intercept)';

// ---------------------------------------------------------------- pure pieces (also used by the tests)
/** AIC = -2 logLik + 2k. */
export const aicOf = (logLik, k) => -2 * logLik + 2 * k;
/** AICc = AIC + 2k(k + 1)/(n - k - 1); null when n - k - 1 is not above 0. */
export const aiccOf = (logLik, k, n) => (n - k - 1 > 0 ? aicOf(logLik, k) + 2 * k * (k + 1) / (n - k - 1) : null);
/** values -> { delta, weight }: delta from the smallest, weight exp(-delta/2) / sum. */
export function weightsOf(values) {
  const least = Math.min(...values), delta = values.map(v => v - least), e = delta.map(d => Math.exp(-d / 2)), s = e.reduce((a, b) => a + b, 0);
  return { delta, weight: e.map(v => v / s) };
}
/** Gaussian log-likelihood of a least-squares fit at its maximum: -n/2 (ln(2 pi) + ln(rss / n) + 1). */
export const gaussLogLik = (rss, n) => -n / 2 * (Math.log(2 * Math.PI) + Math.log(rss / n) + 1);

export function createModelAvg({ lm, tInv } = {}) {
  // models -> the ranked table or a refusal
  function table(an, models, o) {
    if (!isList(models) || !models.length) return refuse(an, 'models_missing');
    const list = Array.from(models);
    if (!list.every(isObj)) return refuse(an, 'model_not_an_object');
    const asGiven = list.map(m => m.aic !== undefined && m.aic !== null && (m.logLik === undefined || m.logLik === null));
    if (asGiven.some(Boolean) && !asGiven.every(Boolean)) return refuse(an, 'mixed_input_forms');
    let criterion = o.criterion === undefined || o.criterion === null ? (asGiven[0] ? 'as_given' : 'aicc') : o.criterion;
    if (asGiven[0]) { if (o.criterion !== undefined && o.criterion !== null && o.criterion !== 'as_given') return refuse(an, 'bad_criterion'); criterion = 'as_given'; }
    else if (criterion !== 'aic' && criterion !== 'aicc') return refuse(an, 'bad_criterion');
    const names = list.map((m, i) => (isMissing(m.name) ? 'model ' + (i + 1) : String(m.name)));
    const rows = [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i], extra = { model: names[i] };
      if (asGiven[0]) {
        if (!fin(m.aic)) return refuse(an, 'bad_aic', extra);
        rows.push({ name: names[i], logLik: null, k: null, n: null, aic: null, aicc: null, value: m.aic });
        continue;
      }
      if (!fin(m.logLik)) return refuse(an, 'loglik_missing', extra);
      if (!Number.isInteger(m.k) || m.k < 1) return refuse(an, 'bad_parameter_count', extra);
      const hasN = m.n !== undefined && m.n !== null;
      if (hasN && (!Number.isInteger(m.n) || m.n < 1)) return refuse(an, 'bad_n', extra);
      if (criterion === 'aicc' && !hasN) return refuse(an, 'bad_n', extra);
      const n = hasN ? m.n : null, aic = aicOf(m.logLik, m.k), aicc = n === null ? null : aiccOf(m.logLik, m.k, n);
      if (criterion === 'aicc' && aicc === null) return refuse(an, 'too_few_rows_for_aicc', { ...extra, n, k: m.k });
      rows.push({ name: names[i], logLik: m.logLik, k: m.k, n, aic, aicc, value: criterion === 'aicc' ? aicc : aic });
    }
    const ns = new Set(rows.map(r => r.n).filter(v => v !== null));
    if (ns.size > 1) return refuse(an, 'models_use_different_numbers_of_rows');
    if (!rows.every(r => fin(r.value)) || !fin(Math.max(...rows.map(r => r.value)) - Math.min(...rows.map(r => r.value)))) return refuse(an, 'values_too_large');
    const w = weightsOf(rows.map(r => r.value)), top = Math.max(...w.weight);
    rows.forEach((r, i) => { r.delta = w.delta[i]; r.weight = w.weight[i]; r.evidenceRatio = w.weight[i] > 0 ? top / w.weight[i] : null; });
    const warnings = [];
    if (rows.length === 1) warnings.push('one_model_nothing_to_average');
    const same = (a, b) => Math.abs(a.value - b.value) <= 1e-10 * Math.max(1, Math.abs(a.value)) && a.k === b.k;
    if (rows.some((a, i) => rows.some((b, j) => j < i && same(a, b)))) warnings.push('two_models_have_the_same_fit_check_they_differ');
    const order = rows.map((_, i) => i).sort((a, b) => rows[a].value - rows[b].value || a - b);
    return { criterion, rows, order, warnings, n: ns.size ? [...ns][0] : null };
  }
  const tableOut = t => ({ criterion: t.criterion,
    conventions: { criterion: t.criterion === 'aicc' ? 'aic_plus_2k_k_plus_1_over_n_minus_k_minus_1' : t.criterion === 'aic' ? 'minus_2_loglik_plus_2k' : 'values_as_given',
      k: 'every_fitted_parameter_counted_the_residual_sd_too', weight: 'exp_of_minus_half_delta_over_their_sum' },
    n: t.n, models: t.rows.map(({ value, ...r }) => ({ ...r, [t.criterion === 'as_given' ? 'given' : 'criterionValue']: value })),
    best: t.rows[t.order[0]].name, ranking: t.order.map(i => t.rows[i].name) });

  function akaikeWeights(models, options) {
    const an = 'akaikeweights', t = table(an, models, options || {});
    if (t.ok === false) return t;
    return { ok: true, analysis: an, unit: 'model', nModels: t.rows.length, ...tableOut(t), warnings: t.warnings };
  }

  function average(an, models, options) {
    const o = options || {}, t = table(an, models, o);
    if (t.ok === false) return t;
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || !(level > 0 && level < 1)) return refuse(an, 'bad_level');
    const list = Array.from(models), terms = [];
    let allDf = true;
    for (let i = 0; i < list.length; i++) {
      const m = list[i], extra = { model: t.rows[i].name };
      if (!isObj(m.coefficients) || !Object.keys(m.coefficients).length) return refuse(an, 'coefficients_missing', extra);
      if (!isObj(m.se)) return refuse(an, 'se_missing', extra);
      for (const k of Object.keys(m.coefficients)) {
        if (!fin(m.coefficients[k])) return refuse(an, 'coefficients_missing', { ...extra, term: k });
        if (!fin(m.se[k]) || m.se[k] < 0) return refuse(an, 'se_missing', { ...extra, term: k });
        if (!terms.includes(k)) terms.push(k);
      }
      if (m.dfResidual === undefined || m.dfResidual === null) allDf = false;
      else if (!fin(m.dfResidual) || !(m.dfResidual > 0)) return refuse(an, 'bad_df', extra);
    }
    const z = tInv(1 - (1 - level) / 2, Infinity);
    const infl = allDf ? list.map(m => (tInv(1 - (1 - level) / 2, m.dfResidual) / z) ** 2) : null;
    const w = t.rows.map(r => r.weight);
    const one = (term, kind) => {
      const has = list.map(m => Object.prototype.hasOwnProperty.call(m.coefficients, term));
      const sumW = w.reduce((s, v, i) => s + (has[i] ? v : 0), 0);
      // conditional: the holders' weights from their deltas re-based on the holders' smallest, so models whose weight
      // underflowed to 0 among all the models (delta above about 1490) still share out 1 between them, never 0 / 0
      let use = w;
      if (kind !== 'full') {
        const least = Math.min(...t.rows.filter((_, i) => has[i]).map(r => r.delta));
        const e = t.rows.map((r, i) => (has[i] ? Math.exp(-(r.delta - least) / 2) : 0)), sumE = e.reduce((s, v) => s + v, 0);
        use = e.map(v => v / sumE);
      }
      const b = list.map((m, i) => (has[i] ? m.coefficients[term] : 0)), v = list.map((m, i) => (has[i] ? m.se[term] ** 2 : 0));
      const est = use.reduce((s, u, i) => s + u * b[i], 0);
      const se = Math.sqrt(use.reduce((s, u, i) => s + u * (v[i] + (b[i] - est) ** 2), 0));
      const adj = infl ? Math.sqrt(use.reduce((s, u, i) => s + u * (v[i] * infl[i] + (b[i] - est) ** 2), 0)) : null;
      const half = z * (adj === null ? se : adj);
      return { term, estimate: est, se, adjustedSe: adj, lower: est - half, upper: est + half, sumOfWeights: sumW, nModels: has.filter(Boolean).length };
    };
    const warnings = t.warnings.slice();
    if (terms.some(k => k.includes(':'))) warnings.push('terms_with_interactions_average_with_care');
    return { ok: true, analysis: an, unit: 'model', nModels: list.length, ...tableOut(t), level,
      conventions: { ...tableOut(t).conventions, full: 'a_model_without_the_term_counts_as_0_with_variance_0', conditional: 'only_models_with_the_term_weights_rescaled_to_1',
        se: 'burnham_anderson_2004_root_of_weighted_variance_plus_squared_difference', adjustedSe: 'each_variance_times_t_over_z_squared_at_the_level',
        interval: 'estimate_plus_minus_z_times_' + (allDf ? 'adjusted_se' : 'se') },
      intervalFrom: allDf ? 'adjusted_se' : 'se', terms,
      full: terms.map(k => one(k, 'full')), conditional: terms.map(k => one(k, 'conditional')), warnings };
  }
  const modelAverage = (models, options) => average('modelaverage', models, options);

  function averageLinear(input, options) {
    const an = 'averagelinear';
    if (!isObj(input) || !isObj(input.data)) return refuse(an, 'data_missing');
    // rows must be independent units: a holder column (cage, plot, tank) cannot be used here, so it is refused, never ignored
    const hq = holdersOf(input, options);
    if (hq.reason) return refuse(an, hq.reason);
    if (hq.holders !== undefined) return refuse(an, 'holders_not_supported');
    const data = input.data, response = input.response;
    if (typeof response !== 'string' || !isList(data[response])) return refuse(an, 'response_missing');
    if (!isList(input.models) || !input.models.length) return refuse(an, 'models_missing');
    const specs = [], seen = new Map(), used = new Set([response]);
    for (let i = 0; i < input.models.length; i++) {
      const m = input.models[i], terms = isList(m) ? Array.from(m) : isObj(m) && isList(m.terms) ? Array.from(m.terms) : null;
      if (!terms || !terms.every(s => typeof s === 'string' && s.length)) return refuse(an, 'bad_terms', { model: i + 1 });
      const name = isObj(m) && !isMissing(m.name) ? String(m.name) : terms.length ? response + ' ~ ' + terms.join(' + ') : response + ' ~ 1';
      const key = terms.map(s => s.split(':').sort().join(':')).sort().join('|');
      if (new Set(terms).size !== terms.length) return refuse(an, 'bad_terms', { model: name });
      if (seen.has(key)) return refuse(an, 'same_model_listed_twice', { models: [seen.get(key), name] });
      seen.set(key, name);
      for (const s of terms) for (const c of s.split(':')) { if (!isList(data[c])) return refuse(an, 'column_missing', { column: c }); if (c === response) return refuse(an, 'bad_terms', { model: name }); used.add(c); }
      specs.push({ name, terms });
    }
    const n0 = data[response].length;
    for (const c of used) if (data[c].length !== n0) return refuse(an, 'column_missing', { column: c });
    // the same rows for every model: a row with a missing value in any column that any model uses leaves all of them
    const keep = [];
    for (let i = 0; i < n0; i++) if ([...used].every(c => !isMissing(data[c][i]))) keep.push(i);
    const cols = {};
    for (const c of used) cols[c] = keep.map(i => data[c][i]);
    if (cols[response].some(v => !fin(v))) return refuse(an, 'response_missing');
    const n = keep.length;
    if (n < 3) return refuse(an, 'too_few_rows', { rows: n });
    const fitted = [];
    for (const s of specs) {
      let f;
      try { f = lm.fit({ response, terms: s.terms }, cols); } catch (e) { return refuse(an, 'model_not_fitted', { model: s.name, detail: String(e && e.message).slice(0, 200) }); }
      if (f.aliased && f.aliased.length) return refuse(an, 'model_has_redundant_terms', { model: s.name });
      if (!(f.dfResidual > 0)) return refuse(an, 'too_few_rows', { model: s.name, rows: n });
      const tss = cols[response].reduce((a, v) => a + v * v, 0);
      if (!(f.rss > 1e-20 * Math.max(tss, Number.MIN_VALUE))) return refuse(an, 'model_fits_exactly', { model: s.name });
      const coefficients = {}, se = {};
      f.names.forEach((nm, j) => { coefficients[nm] = f.coefficients[j]; se[nm] = f.se[j]; });
      fitted.push({ name: s.name, logLik: gaussLogLik(f.rss, n), k: f.rank + 1, n, coefficients, se, dfResidual: f.dfResidual, terms: s.terms, rss: f.rss });
    }
    const r = average(an, fitted, options);
    if (r.ok === false) return r;
    r.unit = 'row'; r.response = response; r.rowsUsed = n; r.rowsLeftOut = n0 - n;
    r.models = r.models.map((m, i) => ({ ...m, terms: fitted[i].terms, rss: fitted[i].rss, dfResidual: fitted[i].dfResidual, coefficients: fitted[i].coefficients, se: fitted[i].se }));
    if (n0 > n) r.warnings.push('rows_with_missing_values_left_out_of_every_model');
    return r;
  }
  return Object.freeze({ akaikeWeights, modelAverage, averageLinear });
}

let pending = null;
/** load({ linalgBytes, distBytes }) -> { akaikeWeights, modelAverage, averageLinear }. */
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [la, dist, nd] = await Promise.all([loadLinalg(wasmSource), loadLmDist(options.distBytes), loadNlsDist(options.distBytes)]);
    return createModelAvg({ lm: createLm({ la, dist }), tInv: nd.tInv });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
