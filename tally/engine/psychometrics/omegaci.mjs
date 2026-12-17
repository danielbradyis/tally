// A bootstrap confidence interval for McDonald's omega, STATS-LIST row 15.3. MIT, Copyright (c) 2026 Daniel Brady.
// Written from the published method (Kelley and Pornprasertmanit 2016, Psychological Methods 21:69, who recommend
// the bias-corrected and accelerated bootstrap for omega; Efron 1987, J Am Stat Assoc 82:171; Davison and Hinkley
// 1997, Bootstrap Methods and their Application, chapter 5):
//   The statistic is the omega of reliability.mjs (one common factor by maximum likelihood on the Pearson
//   correlations of the complete rows; omega = (sum l)^2 / ((sum l)^2 + sum t)), on the items' own scale and
//   standardised. Respondents (complete rows) are drawn with replacement, as many as there are, `resamples` times
//   with Tally's seeded generator (engine/resampling/rng.mjs: each resample is n draws of below(n)); omega is
//   fitted afresh on every resample. The limits come from engine/resampling/bootstrap.mjs:
//     percentile  the (B + 1) a/2-th and (B + 1)(1 - a/2)-th ordered resample values;
//     bca         the same at levels moved by the bias correction z0 = PhiInv(share of resamples below the
//                 estimate) and the acceleration from the delete-one-respondent jackknife.
//   A resample on which omega cannot be fitted (an item without variation, a singular correlation matrix, no
//   convergence) is left out and counted; when more than 5% are left out the interval is refused.
// The interval is labelled as a bootstrap interval with its number of resamples and seed: it changes in its last
// digits with the seed. Its reference is weak: no second program draws the same resamples, so the check is the same
// bootstrap worked a second way (NOTES.md of job partly-b3-psychometrics).
// createOmegaInterval({ boot, createRng, workLimit }): boot = createBootstrap({ dist }) of engine/resampling/bootstrap.mjs,
// createRng of engine/resampling/rng.mjs; workLimit (fits x items cubed, 4e7) bounds the work. omegaInterval(rows, options): options of common.mjs readTable, and
// resamples (2000; 100 to 20000), seed (1), level (0.95), method ('bca' or 'percentile').
// Refusals { ok: false, analysis, reason }: those of readTable, and bootstrap_missing, generator_missing,
// bad_resamples, bad_seed, bad_level, bad_method, too_few_items_for_factor_model, too_many_items,
// too_few_complete_rows, item_without_variation, correlation_matrix_singular, not_converged, eigen_failed,
// too_much_work_lower_the_resamples, too_much_work_use_the_percentile_method, too_many_failed_resamples, interval_not_available, numbers_out_of_range.
// Nothing here throws or returns NaN or Infinity.
import { refuse, readTable, completeRows, covariance, correlation, allFinite } from './common.mjs';
import { mlFactor, MAX_ITEMS } from './mlfactor.mjs';

const A = 'omega_interval';
const CONVENTIONS = Object.freeze({
  interval: 'a bootstrap interval: respondents are drawn again with replacement and omega is fitted afresh each time; bca (bias-corrected and accelerated, Kelley and Pornprasertmanit 2016) is the default, percentile is given beside it',
  random: 'the limits depend on the seed in their last digits; the seed, the generator and the number of resamples are reported so the interval can be repeated',
  work: 'the number of resamples is bounded by the size of the table; when the default 2000 is too many it is lowered and the number used is reported',
  bound: 'resamplesAtLowerBound counts the resamples in which an item\'s error variance sat on its floor of 0.005; above one in ten a warning is given, because the fit then has several local best answers and the limits are less sure',
  failed: 'a resample on which the one-factor model cannot be fitted is left out and counted in resamplesFailed; more than 5% refuses the interval',
  reference: 'weak independent reference: no second program draws the same resamples, so the limits were checked against the same bootstrap worked a second way (Python, same draws), not against another program\'s own interval',
  omega: 'omega is for the plain sum of the items on their own scale; omegaStandardized is for the sum after every item is given standard deviation 1; both are the one-factor omega of mcdonald_omega',
  missing: 'complete rows only: a respondent with any unanswered item is left out and counted in rowsDropped',
  units: 'one row per respondent, and a respondent is the unit that is drawn again; several rows for one respondent are refused',
});
const WORK_LIMIT = 4e7; // fits x items^3; a fit takes about 4 microseconds per items^3, so about three minutes at most (20 items: 5000 fits)
const MANY_AT_BOUND = 0.1;
const MAX_FAILED = 0.05;

// omega (own scale, standardised) of complete rows, or an error code; the arithmetic of reliability.mjs
export function omegaOf(c) {
  const { S, unit } = covariance(c);
  const R = correlation(S);
  if (!R) return { error: 'item_without_variation' };
  const fit = mlFactor(R, 1);
  if (fit.error) return { error: fit.error };
  if (!fit.converged) return { error: 'not_converged' };
  const sd = S.map((row, i) => Math.sqrt(row[i]) * unit), big = Math.max(...sd), std = fit.loadings.map(row => row[0]);
  const ratio = (l, e) => { const top = l.reduce((s, v) => s + v, 0) ** 2; return top / (top + e.reduce((s, v) => s + v, 0)); };
  const omega = ratio(std.map((l, i) => l * (sd[i] / big)), fit.uniquenesses.map((u, i) => u * (sd[i] / big) ** 2)), omegaStandardized = ratio(std, fit.uniquenesses);
  if (!Number.isFinite(omega) || !Number.isFinite(omegaStandardized)) return { error: 'numbers_out_of_range' };
  return { omega, omegaStandardized, atBound: fit.atBound.length > 0 };
}

export function createOmegaInterval({ boot, createRng, workLimit = WORK_LIMIT } = {}) {
  function omegaInterval(rows, options = {}) {
    const t = readTable(rows, options);
    if (t.error) return refuse(A, t.error, t.extra);
    if (!boot || typeof boot.fromReplicates !== 'function' || typeof boot.intervals !== 'function') return refuse(A, 'bootstrap_missing');
    if (typeof createRng !== 'function') return refuse(A, 'generator_missing');
    let resamples = options.resamples === undefined ? 2000 : options.resamples;
    const seed = options.seed === undefined ? 1 : options.seed;
    const level = options.level === undefined ? 0.95 : options.level, method = options.method === undefined ? 'bca' : options.method;
    if (!Number.isInteger(resamples) || resamples < 100 || resamples > 20000) return refuse(A, 'bad_resamples');
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return refuse(A, 'bad_seed');
    if (!(typeof level === 'number' && level > 0 && level < 1)) return refuse(A, 'bad_level');
    if (method !== 'bca' && method !== 'percentile') return refuse(A, 'bad_method');
    const k = t.k, c = completeRows(t.x), n = c.length;
    if (k < 3) return refuse(A, 'too_few_items_for_factor_model');
    if (k > MAX_ITEMS) return refuse(A, 'too_many_items');
    if (n < k + 2) return refuse(A, 'too_few_complete_rows', { rowsGiven: t.x.length, complete: n, needed: k + 2 });
    // the work is bounded: one fit per resample and, for bca, one per respondent (the jackknife)
    const allowed = Math.floor(workLimit / (k * k * k)) - (method === 'bca' ? n : 0);
    let lowered = false;
    if (allowed < 100) return refuse(A, method === 'bca' ? 'too_much_work_use_the_percentile_method' : 'too_much_work_lower_the_resamples', { largestAllowed: Math.max(allowed, 0) });
    if (resamples > allowed) {
      if (options.resamples !== undefined) return refuse(A, 'too_much_work_lower_the_resamples', { resamples, largestAllowed: allowed });
      resamples = allowed; lowered = true;
    }
    const base = omegaOf(c);
    if (base.error) return refuse(A, base.error);
    const statistic = idx => { const r = omegaOf(Array.from(idx, i => c[i])); return r.error ? [NaN, NaN] : [r.omega, r.omegaStandardized]; };
    const rng = createRng(seed), raw = [], std = [];
    let failed = 0, atBound = 0;
    const pick = new Array(n);
    for (let b = 0; b < resamples; b++) {
      for (let i = 0; i < n; i++) pick[i] = c[rng.below(n)];
      const r = omegaOf(pick);
      if (r.error) { failed++; continue; }
      raw.push(r.omega); std.push(r.omegaStandardized);
      if (r.atBound) atBound++;
    }
    if (failed > MAX_FAILED * resamples) return refuse(A, 'too_many_failed_resamples', { resamples, resamplesFailed: failed });
    let ci;
    try {
      const b = boot.fromReplicates({ t0: [base.omega, base.omegaStandardized], t: [raw, std], n, statistic });
      ci = boot.intervals(b, { level, types: method === 'bca' ? ['percentile', 'bca'] : ['percentile'] });
    } catch (e) { return refuse(A, 'interval_not_available', { detail: String(e && e.message) }); }
    const warnings = [];
    const one = (e, name) => {
      const chosen = e[method];
      if (!chosen || chosen.reason || e.percentile.reason) return { stop: refuse(A, 'interval_not_available', { coefficient: name, method, detail: (chosen && chosen.reason) || e.percentile.reason }) };
      if (chosen.extreme && !warnings.includes('limit_on_the_most_extreme_resample_use_more_resamples')) warnings.push('limit_on_the_most_extreme_resample_use_more_resamples');
      const out = { estimate: e.estimate, lower: chosen.lower, upper: chosen.upper, standardError: e.se, bias: e.bias, percentile: { lower: e.percentile.lower, upper: e.percentile.upper } };
      if (method === 'bca') out.bca = { lower: e.bca.lower, upper: e.bca.upper, z0: e.bca.z0, acceleration: e.bca.acceleration };
      return out;
    };
    const o = one(ci[0], 'omega'); if (o.stop) return o.stop;
    const s = one(ci[1], 'omegaStandardized'); if (s.stop) return s.stop;
    const used = resamples - failed;
    if (lowered) warnings.push('resamples_lowered_to_bound_the_work');
    if (resamples < 1000) warnings.push('fewer_than_1000_resamples');
    if (failed > 0) warnings.push('some_resamples_could_not_be_fitted');
    if (base.atBound) warnings.push('uniqueness_at_lower_bound');
    // an item whose error variance is pushed to its floor in many resamples: the fit has several local best answers
    // there and the search does not always find the lowest, so the limits are less sure than their digits suggest
    if (atBound > MANY_AT_BOUND * used) warnings.push('uniqueness_at_lower_bound_in_many_resamples_limits_less_sure');
    const out = { ok: true, analysis: A, n, k, units: t.units === null ? null : n, rowsGiven: t.x.length, rowsDropped: t.x.length - n, reversed: t.reversed,
      kind: 'bootstrap', method, level, resamples, resamplesUsed: used, resamplesFailed: failed, resamplesAtLowerBound: atBound, seed, generator: rng.generator,
      label: `bootstrap ${method === 'bca' ? 'BCa' : 'percentile'} interval, ${used} resamples, seed ${seed} (weak reference: checked against the same bootstrap worked a second way)`,
      omega: o, omegaStandardized: s, conventions: CONVENTIONS, warnings };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }
  return Object.freeze({ omegaInterval });
}
