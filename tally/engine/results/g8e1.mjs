// Tally engine, results: the G8-S1 front doors (catalogue rows 8.2, 8.3, 8.5, 8.7, 8.9, 8.12) over the existing modules.
// MIT, Copyright (c) 2026 Daniel Brady. Keys, numbers and reason codes only; no visible words.
//
//   lm_robust            8.2   linear model with heteroscedasticity-consistent (HC0 to HC4) or cluster-robust (CR0 to CR2) errors   engine/lm/robust.mjs
//   lm_weighted          8.3   weighted least squares                                                                              engine/lm/lm.mjs
//   vif                  8.5   variance inflation factor and tolerance of each predictor                                           engine/lm/lm.mjs
//   events_per_predictor 8.5   events per candidate predictor parameter for a yes or no outcome
//   firth_logistic       8.7   Firth penalised-likelihood logistic regression, profile penalised-likelihood limits and LR tests    engine/glm/glm.mjs
//   multinomial_logistic 8.9   plain baseline-category multinomial logit, relative risk ratios                                     engine/ordinal/ordinal.mjs
//   glm_family           8.12  binomial or quasi-binomial shares (successes of trials), Gamma and inverse Gaussian GLM             engine/glm/glm.mjs
//
// Input of every id: { y (or outcome), x: { name: list } } plus the field named in the entry. A predictor list of numbers is a
// number column; a list holding any text is a factor (treatment coding, first level in code-unit order the reference).
// Refusals { ok: false, analysis, reason } with codes: input_missing, columns_missing, bad_name, columns_differ_in_length,
// not_numbers, missing_values, too_many_columns, too_few_rows, bad_option, outcome_not_0_or_1, outcome_constant, aliased_terms,
// separation, fit_failed, too_few_clusters_for_p (cluster-robust inference needs five clusters), and each module's own reason.
import { refuse, isList, fin } from './sbkit.mjs';
import { createLm } from '../lm/lm.mjs';
import { createRobust } from '../lm/robust.mjs';
import { createGlm } from '../glm/glm.mjs';
import { createOrdinal } from '../ordinal/ordinal.mjs';

const MAXN = 100000, MAXCOLS = 50, Y = '__y';

export function createG8e1({ la, dist }) {
  const lm = createLm({ la, dist }), rob = createRobust({ la, dist }), glm = createGlm({ la, dist }), ord = createOrdinal({ la, dist });
  const plain = v => v !== null && typeof v === 'object' && !isList(v);
  const goodLevel = l => typeof l === 'number' && l > 0.5 && l < 1;

  // x: { name: list } -> { data, terms, names } or a refusal reason. Numbers and text are both allowed.
  function readX(x, n, id, { allowEmpty = false } = {}) {
    if (x === undefined || x === null) return allowEmpty ? { data: {}, terms: [] } : { reason: 'columns_missing' };
    if (!plain(x)) return { reason: 'columns_missing' };
    const names = Object.keys(x);
    if (!names.length && !allowEmpty) return { reason: 'columns_missing' };
    if (names.length > MAXCOLS) return { reason: 'too_many_columns' };
    const data = {};
    for (const k of names) {
      if (k === '' || k === '__proto__' || k === Y || k.includes(':') || k.length > 200) return { reason: 'bad_name', column: k };
      const v = x[k];
      if (!isList(v)) return { reason: 'columns_missing', column: k };
      if (v.length !== n) return { reason: 'columns_differ_in_length', column: k };
      let text = false;
      for (const u of v) {
        if (u === null || u === undefined || u === '' || (typeof u === 'number' && Number.isNaN(u))) return { reason: 'missing_values', column: k };
        if (typeof u === 'string') text = true; else if (!fin(u)) return { reason: 'not_numbers', column: k };
      }
      data[k] = text ? Array.from(v, String) : Array.from(v);
    }
    return { data, terms: names };
  }
  // a plain numeric list (outcome, weights, trials)
  function numbersOf(v, column, { n = null } = {}) {
    if (!isList(v)) return { reason: 'columns_missing', column };
    if (n !== null && v.length !== n) return { reason: 'columns_differ_in_length', column };
    for (const u of v) if (!fin(u)) return { reason: u === null || u === undefined || Number.isNaN(u) ? 'missing_values' : 'not_numbers', column };
    return { values: Array.from(v) };
  }
  const no = (id, r) => refuse(id, r.reason, r.column ? { column: r.column } : {});
  const levelOf = (id, o) => { const l = o.level === undefined ? 0.95 : o.level; return goodLevel(l) ? { level: l } : { bad: refuse(id, 'bad_option', { option: 'level' }) }; };
  const safe = (id, f) => { try { return f(); } catch (e) { return refuse(id, 'fit_failed', { message: String(e && e.message || e).slice(0, 200) }); } };
  const tCrit = (level, df) => dist.tInv(1 - (1 - level) / 2, df), zCrit = level => -dist.normInv((1 - level) / 2);

  // ---------- 8.2 and 8.3: linear model, robust errors and weights
  function linearInput(id, input, o, { weights = false, cluster = false } = {}) {
    if (!plain(input)) return { fail: refuse(id, 'input_missing') };
    const yy = numbersOf(input.y, 'y'); if (yy.reason) return { fail: no(id, yy) };
    const n = yy.values.length;
    if (n < 3) return { fail: refuse(id, 'too_few_rows') };
    if (n > MAXN) return { fail: refuse(id, 'too_many_rows') };
    const xr = readX(input.x, n, id); if (xr.reason) return { fail: no(id, xr) };
    const data = { [Y]: yy.values, ...xr.data }, model = { response: Y, terms: xr.terms };
    let w = null, cl = null;
    if (weights) {
      const wr = numbersOf(input.weights, 'weights', { n }); if (wr.reason) return { fail: no(id, wr) };
      if (wr.values.some(v => v < 0) || !wr.values.some(v => v > 0)) return { fail: refuse(id, 'bad_weights') };
      w = wr.values; model.weights = w;
    } else if (input.weights !== undefined) return { fail: refuse(id, 'field_not_taken', { field: 'weights' }) };
    if (cluster && input.cluster !== undefined) {
      if (!isList(input.cluster) || input.cluster.length !== n) return { fail: refuse(id, 'columns_differ_in_length', { column: 'cluster' }) };
      if (input.cluster.some(v => v === null || v === undefined || v === '')) return { fail: refuse(id, 'missing_values', { column: 'cluster' }) };
      cl = Array.from(input.cluster, String);
    }
    return { data, model, n, w, cl, terms: xr.terms };
  }

  function lmRobust(input, o = {}) {
    const id = 'lm_robust', L = levelOf(id, o); if (L.bad) return L.bad;
    const q = linearInput(id, input, o, { cluster: true }); if (q.fail) return q.fail;
    const type = o.type ?? (q.cl ? 'CR1' : 'HC3');
    if (q.cl && !['CR0', 'CR1', 'CR2'].includes(type)) return refuse(id, 'bad_option', { option: 'type' });
    if (!q.cl && !['HC0', 'HC1', 'HC2', 'HC3', 'HC4'].includes(type)) return refuse(id, 'bad_option', { option: 'type' });
    return safe(id, () => {
      const fit = lm.fit(q.model, q.data);
      if (fit.aliased.length) return refuse(id, 'aliased_terms', { terms: fit.aliasedTerms });
      const rc = rob.coefficients(fit, { type, ...(q.cl ? { cluster: q.cl } : {}), level: L.level });
      if (!rc.defined) return refuse(id, 'robust_not_defined', { detail: rc.reason });
      const coefficients = fit.names.map((name, j) => {
        const r = rc.rows[j];
        return { name, estimate: fit.coefficients[j], se: r.se, t: r.t, df: r.df, p: r.pAvailable ? r.p : null, lower: r.pAvailable ? r.lower : null, upper: r.pAvailable ? r.upper : null,
          ...(r.pAvailable ? {} : { reason: r.pReason }), seClassical: fit.se[j], pClassical: fit.pValues[j] };
      });
      return { ok: true, analysis: id, type: rc.type, kind: rc.kind, level: L.level, n: fit.nUsed, rank: fit.rank, dfResidual: fit.dfResidual, sigma: fit.sigma, r2: fit.r2,
        nClusters: rc.nClusters ?? null, coefficients, bootstrap: rc.bootstrap ? { due: !!rc.bootstrap.due } : null,
        ...(rc.leverageOne && rc.leverageOne.length ? { warnings: ['leverage_one'] } : {}) };
    });
  }

  function lmWeighted(input, o = {}) {
    const id = 'lm_weighted', L = levelOf(id, o); if (L.bad) return L.bad;
    const q = linearInput(id, input, o, { weights: true }); if (q.fail) return q.fail;
    return safe(id, () => {
      const fit = lm.fit(q.model, q.data);
      if (fit.aliased.length) return refuse(id, 'aliased_terms', { terms: fit.aliasedTerms });
      if (!(fit.dfResidual > 0)) return refuse(id, 'too_few_rows');
      const tq = tCrit(L.level, fit.dfResidual);
      const coefficients = fit.names.map((name, j) => ({ name, estimate: fit.coefficients[j], se: fit.se[j], t: fit.t[j], df: fit.dfResidual, p: fit.pValues[j],
        lower: fit.coefficients[j] - tq * fit.se[j], upper: fit.coefficients[j] + tq * fit.se[j] }));
      const q1 = fit.rank - 1, F = q1 > 0 ? (fit.r2 / q1) / ((1 - fit.r2) / fit.dfResidual) : NaN;
      return { ok: true, analysis: id, level: L.level, n: fit.n, nUsed: fit.nUsed, rank: fit.rank, dfResidual: fit.dfResidual, sigma: fit.sigma, r2: fit.r2,
        ...(q1 > 0 ? { overall: { F, df1: q1, df2: fit.dfResidual, p: dist.fSf(F, q1, fit.dfResidual) } } : {}), coefficients };
    });
  }

  // ---------- 8.5: VIF and events per predictor
  function vif(input, o = {}) {
    const id = 'vif';
    if (!plain(input)) return refuse(id, 'input_missing');
    const xr0 = plain(input.x) ? Object.values(input.x)[0] : null;
    if (!isList(xr0)) return refuse(id, 'columns_missing');
    const n = xr0.length;
    if (n < 3) return refuse(id, 'too_few_rows');
    if (n > MAXN) return refuse(id, 'too_many_rows');
    const xr = readX(input.x, n, id); if (xr.reason) return no(id, xr);
    if (xr.terms.length < 2) return refuse(id, 'two_predictors_needed');
    for (const k of xr.terms) if (typeof xr.data[k][0] === 'string' || xr.data[k].some(v => typeof v === 'string')) return refuse(id, 'not_numbers', { column: k });
    return safe(id, () => {
      const data = { [Y]: Array.from({ length: n }, (_, i) => i), ...xr.data };   // the response plays no part in a VIF
      const fit = lm.fit({ response: Y, terms: xr.terms }, data);
      if (fit.aliased.length) return refuse(id, 'aliased_terms', { terms: fit.aliasedTerms });
      const rows = lm.vif(fit);
      return { ok: true, analysis: id, n, rows, max: rows.reduce((m, r) => (r.vif > m.vif ? r : m), rows[0]).term };
    });
  }

  function eventsPerPredictor(input, o = {}) {
    const id = 'events_per_predictor';
    if (!plain(input)) return refuse(id, 'input_missing');
    const yy = numbersOf(input.outcome, 'outcome'); if (yy.reason) return no(id, yy);
    const n = yy.values.length;
    if (n > MAXN) return refuse(id, 'too_many_rows');
    if (yy.values.some(v => v !== 0 && v !== 1)) return refuse(id, 'outcome_not_0_or_1');
    const xr = readX(input.x, n, id); if (xr.reason) return no(id, xr);
    return safe(id, () => {
      const events = yy.values.filter(v => v === 1).length, nonEvents = n - events;
      if (events === 0 || nonEvents === 0) return refuse(id, 'outcome_constant');
      // candidate parameters: every column of the design matrix except the intercept (a factor of k levels counts k - 1)
      const dm = lm.designMatrix({ response: Y, terms: xr.terms }, { [Y]: yy.values, ...xr.data });
      const parameters = dm.names.filter((nm, j) => dm.assign[j] >= 0).length;
      const limiting = Math.min(events, nonEvents);
      return { ok: true, analysis: id, n, events, nonEvents, limiting: events <= nonEvents ? 'events' : 'non_events', parameters, eventsPerParameter: limiting / parameters,
        terms: dm.terms.map(t => ({ term: t.label, parameters: t.columns.length })) };
    });
  }

  // ---------- 8.7: Firth logistic
  function firthLogistic(input, o = {}) {
    const id = 'firth_logistic', L = levelOf(id, o); if (L.bad) return L.bad;
    if (!plain(input)) return refuse(id, 'input_missing');
    const yy = numbersOf(input.y, 'y'); if (yy.reason) return no(id, yy);
    const n = yy.values.length;
    if (n < 3) return refuse(id, 'too_few_rows');
    if (n > 20000) return refuse(id, 'too_many_rows');
    if (yy.values.some(v => v !== 0 && v !== 1)) return refuse(id, 'outcome_not_0_or_1');
    if (!yy.values.includes(0) || !yy.values.includes(1)) return refuse(id, 'outcome_constant');
    const xr = readX(input.x, n, id); if (xr.reason) return no(id, xr);
    const data = { [Y]: yy.values, ...xr.data }, model = { response: Y, terms: xr.terms, family: 'binomial', link: 'logit' };
    return safe(id, () => {
      const f = glm.fit({ ...model, firth: true }, data);
      if (!f.ok) return refuse(id, f.reason === 'outcome-constant' ? 'outcome_constant' : 'fit_failed', { detail: f.reason });
      if (f.aliased.length) return refuse(id, 'aliased_terms', { terms: f.aliased.map(a => a.term) });
      const ml = glm.fit({ ...model, onSeparation: 'refuse' }, data);
      const separated = !ml.ok && ml.reason === 'separation';
      const prof = glm.profile(f, { level: L.level }); // under separation the limits are withheld: the profile penalised likelihood can have several local maxima (DECISIONS.md)
      const zq = zCrit(L.level);
      const coefficients = f.names.map((name, j) => {
        const pr = prof.find(r => r.name === name);
        const b = f.coefficients[j], se = f.se[j];
        return { name, estimate: b, se, z: f.statistic[j], pWald: f.pValues[j], waldLower: b - zq * se, waldUpper: b + zq * se,
          lower: pr && !separated ? pr.lower : (separated ? null : NaN), upper: pr && !separated ? pr.upper : (separated ? null : NaN), pLr: pr ? pr.lr.p : NaN, lrChi2: pr ? pr.lr.statistic : NaN,
          oddsRatio: Math.exp(b), oddsRatioLower: pr && !separated ? Math.exp(pr.lower) : (separated ? null : NaN), oddsRatioUpper: pr && !separated ? Math.exp(pr.upper) : (separated ? null : NaN) };
      });
      return { ok: true, analysis: id, method: 'firth', level: L.level, n: f.nUsed, events: yy.values.filter(v => v === 1).length, separated, converged: f.converged,
        logLik: f.logLik, penalizedLogLik: f.penalizedLogLik, coefficients, ...(separated ? { profileLimitsReason: 'separated' } : {}),
        ...(f.warnings && f.warnings.length ? { warnings: f.warnings } : {}) };
    });
  }

  // ---------- 8.9: plain multinomial logistic
  function multinomialLogistic(input, o = {}) {
    const id = 'multinomial_logistic', L = levelOf(id, o); if (L.bad) return L.bad;
    if (!plain(input)) return refuse(id, 'input_missing');
    if (!isList(input.y)) return refuse(id, 'columns_missing', { column: 'y' });
    const n = input.y.length;
    if (n < 6) return refuse(id, 'too_few_rows');
    if (n > MAXN) return refuse(id, 'too_many_rows');
    if (input.y.some(v => v === null || v === undefined || v === '' || (typeof v === 'number' && !fin(v)))) return refuse(id, 'missing_values', { column: 'y' });
    const y = Array.from(input.y, String), cats = [...new Set(y)].sort();
    if (cats.length < 3) return refuse(id, 'three_categories_needed');
    const xr = readX(input.x, n, id); if (xr.reason) return no(id, xr);
    const reference = o.reference === undefined ? cats[0] : String(o.reference);
    if (!cats.includes(reference)) return refuse(id, 'bad_option', { option: 'reference' });
    return safe(id, () => {
      const f = ord.multinomial({ response: Y, terms: xr.terms, levels: cats, reference }, { [Y]: y, ...xr.data });
      if (!f.ok) return refuse(id, f.reason === 'separation' ? 'separation' : f.reason === 'outcome-constant' || f.reason === 'empty-category' ? 'outcome_constant' : 'fit_failed', { detail: f.reason });
      if (f.aliased && f.aliased.length) return refuse(id, 'aliased_terms', { terms: f.aliased.map(a => a.term) });
      const zq = zCrit(L.level), rows = [];
      f.outcomes.forEach((cat, k) => f.names.forEach((name, j) => {
        const b = f.coefficients[k][j], se = f.se[k][j];
        rows.push({ outcome: String(cat), reference: String(f.reference), name, estimate: b, se, z: f.statistic[k][j], p: f.pValues[k][j],
          lower: b - zq * se, upper: b + zq * se, relativeRiskRatio: Math.exp(b), rrrLower: Math.exp(b - zq * se), rrrUpper: Math.exp(b + zq * se) });
      }));
      return { ok: true, analysis: id, level: L.level, n: f.n, categories: f.levels.map(String), reference: String(f.reference), counts: f.counts, rows,
        logLik: f.logLik, logLikNull: f.logLikNull, deviance: f.deviance, aic: f.aic, lrOverall: f.lrOverall, iterations: f.iterations };
    });
  }

  // ---------- 8.12: binomial, quasi-binomial, Gamma and inverse Gaussian
  const FAMILIES = { binomial: ['binomial', 'logit', false], quasibinomial: ['binomial', 'logit', true], gamma: ['gamma', 'log', true], inversegaussian: ['inverseGaussian', 'inverseSquared', true] };
  const LINKS = { binomial: ['logit', 'probit', 'cloglog'], quasibinomial: ['logit', 'probit', 'cloglog'], gamma: ['log', 'inverse'], inversegaussian: ['inverseSquared', 'log'] };
  function glmFamily(input, o = {}) {
    const id = 'glm_family', L = levelOf(id, o); if (L.bad) return L.bad;
    if (!plain(input)) return refuse(id, 'input_missing');
    const fam = o.family;
    if (typeof fam !== 'string' || !(fam in FAMILIES)) return refuse(id, 'bad_option', { option: 'family' });
    const link = o.link === undefined ? FAMILIES[fam][1] : o.link;
    if (!LINKS[fam].includes(link)) return refuse(id, 'bad_option', { option: 'link' });
    const yy = numbersOf(input.y, 'y'); if (yy.reason) return no(id, yy);
    const n = yy.values.length;
    if (n < 3) return refuse(id, 'too_few_rows');
    if (n > 20000) return refuse(id, 'too_many_rows');
    const xr = readX(input.x, n, id); if (xr.reason) return no(id, xr);
    const binom = fam === 'binomial' || fam === 'quasibinomial';
    let trials = null;
    if (binom) {
      if (input.trials !== undefined) {
        const tr = numbersOf(input.trials, 'trials', { n }); if (tr.reason) return no(id, tr);
        if (tr.values.some((t, i) => !(Number.isInteger(t) && t >= 1) || !Number.isInteger(yy.values[i]) || yy.values[i] < 0 || yy.values[i] > t)) return refuse(id, 'bad_counts');
        trials = tr.values;
      } else if (yy.values.some(v => v !== 0 && v !== 1)) return refuse(id, 'outcome_not_0_or_1');
    } else {
      if (input.trials !== undefined) return refuse(id, 'field_not_taken', { field: 'trials' });
      if (yy.values.some(v => !(v > 0))) return refuse(id, 'outcome_not_positive');
    }
    const data = { [Y]: yy.values, ...xr.data, ...(trials ? { __trials: trials } : {}) };
    const model = { response: Y, terms: xr.terms, family: FAMILIES[fam][0], link, ...(trials ? { trials: '__trials' } : {}), ...(FAMILIES[fam][2] ? { dispersion: 'estimate' } : {}) };
    return safe(id, () => {
      const f = glm.fit(model, data);
      if (!f.ok) return refuse(id, f.reason === 'outcome-constant' ? 'outcome_constant' : f.reason === 'separation' ? 'separation' : 'fit_failed', { detail: f.reason });
      if (f.aliased.length) return refuse(id, 'aliased_terms', { terms: f.aliased.map(a => a.term) });
      const est = f.dispersionEstimated, q = est ? tCrit(L.level, f.dfResidual) : zCrit(L.level), ratio = link === 'logit' || link === 'log';
      const coefficients = f.names.map((name, j) => {
        const b = f.coefficients[j], se = f.se[j];
        return { name, estimate: b, se, [est ? 't' : 'z']: f.statistic[j], p: f.pValues[j], lower: b - q * se, upper: b + q * se,
          ...(ratio ? { ratio: Math.exp(b), ratioLower: Math.exp(b - q * se), ratioUpper: Math.exp(b + q * se) } : {}) };
      });
      return { ok: true, analysis: id, family: fam, link, level: L.level, n: f.nUsed, statisticType: f.statisticType, dispersion: f.dispersion, dispersionEstimated: est,
        deviance: f.deviance, nullDeviance: f.nullDeviance, dfResidual: f.dfResidual, dfNull: f.dfNull, logLik: f.logLik, aic: f.aic, ratioIs: ratio ? (link === 'logit' ? 'odds_ratio' : 'ratio_of_means') : null,
        coefficients, ...(f.warnings && f.warnings.length ? { warnings: f.warnings } : {}) };
    });
  }

  return { lmRobust, lmWeighted, vif, eventsPerPredictor, firthLogistic, multinomialLogistic, glmFamily };
}
