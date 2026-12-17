// Out-of-specification (OOS) and out-of-trend (OOT) checks for stability results, catalogue 22.21.
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published methods:
//   PhRMA CMC Statistics and Stability Expert Teams 2003, "Identification of out-of-trend stability results",
//   Pharm Technol 27(4):38-52: the regression control chart and by-time-point methods (slope chart: qc/trend.mjs);
//   Torbovska and Trajkovic 2013, Pharm Technol 37(6), comparing them; ICH Q1E (2003) section B.2 and appendix A:
//   ordinary least squares, poolability of batches tested at the 0.25 level; FDA 2006, Investigating OOS test results:
//   every individual result is judged and reported, never averaged with retests.
// A new result is out of trend when it lies outside the two-sided OLS prediction interval for one new result,
//   fit +/- t_(1-a/2, df) s sqrt(1 + leverage), built from:
//   withinBatch   the batch's own earlier time points (one line; at least 4 earlier time points);
//   pooled        historical batches: model 'common_line' (one line through all of them; qc/trend.mjs regressionChart)
//                 or 'common_slope' (one slope, an intercept per batch; the new batch's earlier results set its intercept);
//                 ICH Q1E poolability tests (slopes, then intercepts) are reported beside it, never used to switch model;
//   byTimePoint   the historical batches' results at the same time point (intercept-only OLS: mean +/- t s sqrt(1 + 1/n)),
//                 optionally as change from each batch's first time point; interval 'tolerance' uses trend.timePoint.
// Experimental unit: one batch at one time point. Several results from one batch at one time point are averaged
// (warning 'replicates_averaged') or, with replicates: 'refuse', refused. They are never counted as separate time points.
// createOot({ dist }): dist is the loaded distributions module. Refusals are { ok: false, analysis, reason }.
import { createTrend } from './trend.mjs';

const CONVENTIONS = Object.freeze({
  interval: 'two-sided OLS prediction interval for one new result (as statsmodels get_prediction obs_ci, R predict interval = "prediction")',
  flag: 'out of trend when strictly below the lower or above the upper limit; a result on a limit is within trend',
  units: 'one batch at one time point is one experimental unit; several results there are averaged (or refused with replicates: "refuse")',
  noScatter: 'when the earlier results lie exactly on a line (residual SD zero) no interval exists: outOfTrend is null with reason no_scatter',
  poolability: 'ICH Q1E: slopes tested first, then intercepts, each at 0.25, F tests on the residual mean square of the separate-lines model; reported only, the model asked for is the model used',
});
const OOS_CONVENTIONS = Object.freeze({
  limits: 'a result equal to a limit is within specification',
  individual: 'every individual result is judged; results are never averaged (FDA 2006)',
  distance: 'how far the result lies beyond the limit it breaks, in the units of the result; with decimals given, rounded to that many decimals',
  rounding: 'with decimals given, each result is first rounded half away from zero to that many decimals (USP General Notices 7.20) and the rounded value is compared',
});

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isName = u => typeof u === 'string' || typeof u === 'boolean' || isNum(u);
const key = u => String(u).trim();
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const isLevel = p => isNum(p) && p > 0 && p < 1;

// rows [{ batch, time, value }] -> Map batch -> [{ time, value (mean), n }] sorted by time, or a refusal reason
function collect(rows, replicates, needBatch) {
  if (!Array.isArray(rows) || rows.length === 0) return { reason: 'no_results' };
  if (replicates !== 'average' && replicates !== 'refuse') return { reason: 'replicates_option_invalid' };
  const batches = new Map();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || typeof r !== 'object') return { reason: 'row_invalid', row: i };
    if (!isNum(r.time)) return { reason: 'time_invalid', row: i };
    if (!isNum(r.value)) return { reason: 'value_invalid', row: i };
    const b = r.batch === undefined && !needBatch ? '' : r.batch;
    if (!isName(b) || (needBatch && key(b) === '')) return { reason: 'batch_invalid', row: i };
    const k = key(b);
    if (!batches.has(k)) batches.set(k, new Map());
    const times = batches.get(k);
    if (!times.has(r.time)) times.set(r.time, []);
    times.get(r.time).push(r.value);
  }
  let averaged = 0, unequal = false, sizes = new Set();
  const out = new Map();
  for (const [b, times] of batches) {
    const pts = [...times].sort((x, y) => x[0] - y[0]).map(([time, vals]) => {
      if (vals.length > 1) averaged++;
      sizes.add(vals.length);
      return { time, value: vals.length > 1 ? mean(vals) : vals[0], n: vals.length };
    });
    out.set(b, pts);
  }
  if (averaged > 0 && replicates === 'refuse') return { reason: 'replicates_at_one_time_point' };
  if (sizes.size > 1) unequal = true;
  const warnings = [];
  if (averaged > 0) warnings.push({ code: 'replicates_averaged', timePoints: averaged });
  if (averaged > 0 && unequal) warnings.push({ code: 'unequal_replicates' });
  return { batches: out, warnings };
}

// simple-regression sums for one batch's points
function sums(pts) {
  const n = pts.length, tb = mean(pts.map(p => p.time)), yb = mean(pts.map(p => p.value));
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { const dt = p.time - tb, dy = p.value - yb; sxx += dt * dt; sxy += dt * dy; syy += dy * dy; }
  return { n, tb, yb, sxx, sxy, syy };
}

export function createOot({ dist } = {}) {
  if (!dist) throw new Error('createOot needs the distributions module: createOot({ dist })');
  const trend = createTrend({ dist });
  const tq = (level, df) => dist.t_quantile(1 - (1 - level) / 2, df);
  // the residual SD is zero up to rounding: no interval can be judged
  // relative to the size of the values (no absolute floor: values of order 1e-13 have a real scatter of order 1e-14)
  const flat = (s, ys) => !(s > 1e-12 * ys.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  const judge = (value, fit, half) => ({ fit, lo: fit - half, hi: fit + half, outOfTrend: value < fit - half || value > fit + half });

  function oos(results, spec = {}) {
    const ANALYSIS = 'oos';
    const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
    const { lower = null, upper = null, decimals = null } = spec || {};
    if (lower !== null && !isNum(lower)) return refuse('lower_invalid');
    if (upper !== null && !isNum(upper)) return refuse('upper_invalid');
    if (lower === null && upper === null) return refuse('no_limits');
    if (lower !== null && upper !== null && !(lower < upper)) return refuse('limits_out_of_order');
    if (decimals !== null && !(Number.isInteger(decimals) && decimals >= 0 && decimals <= 10)) return refuse('decimals_invalid');
    if (!Array.isArray(results) || results.length === 0) return refuse('no_results');
    const round = v => {
      if (decimals === null) return v;
      const f = 10 ** decimals, a = Math.abs(v) * f;
      // the representation error of v (e.g. 1.005 stored as 1.00499...) must not turn a half into a down-rounding
      const r = Math.floor(a + 0.5 + 1e-12 * Math.max(1, a));
      return Math.sign(v) * r / f;
    };
    const items = [];
    for (let i = 0; i < results.length; i++) {
      const r = results[i], row = isNum(r) ? { value: r } : r;
      if (!row || typeof row !== 'object' || !isNum(row.value)) return refuse('value_invalid', { row: i });
      const compared = round(row.value);
      let limit = null, distance = null;
      if (lower !== null && compared < lower) { limit = 'lower'; distance = lower - compared; }
      else if (upper !== null && compared > upper) { limit = 'upper'; distance = compared - upper; }
      // the difference of two values held to `decimals` is itself held to `decimals` (105.1 - 105 is 0.1, not 0.0999...)
      if (distance !== null && decimals !== null) distance = Math.round(distance * 10 ** decimals) / 10 ** decimals;
      const item = { index: i, value: row.value, compared, outOfSpec: limit !== null, limit, limitValue: limit === 'lower' ? lower : limit === 'upper' ? upper : null, distance };
      if (row.batch !== undefined) item.batch = row.batch;
      if (row.time !== undefined) item.time = row.time;
      items.push(item);
    }
    return { ok: true, analysis: ANALYSIS, lower, upper, decimals, conventions: OOS_CONVENTIONS, results: items, nOutOfSpec: items.filter(x => x.outOfSpec).length };
  }

  // Each time point of one batch judged against the line through its own earlier time points.
  function withinBatch(rows, options = {}) {
    const ANALYSIS = 'oot_within_batch';
    const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
    const { level = 0.95, replicates = 'average', minEarlier = 4 } = options;
    if (!isLevel(level)) return refuse('level_invalid');
    if (!(Number.isInteger(minEarlier) && minEarlier >= 4)) return refuse('min_earlier_invalid');
    const c = collect(rows, replicates, false);
    if (c.reason) return refuse(c.reason, c.row !== undefined ? { row: c.row } : {});
    if (c.batches.size !== 1) return refuse('more_than_one_batch');
    const [batch, pts] = [...c.batches][0];
    if (pts.length <= minEarlier) return refuse('too_few_time_points', { timePoints: pts.length, needed: minEarlier + 1 });
    const points = pts.map((p, k) => {
      const base = { time: p.time, value: p.value, nResults: p.n, nEarlier: k };
      if (k < minEarlier) return { ...base, fit: null, lo: null, hi: null, outOfTrend: null, reason: 'too_few_earlier_time_points' };
      const e = pts.slice(0, k), g = trend.regressionChart(e.map(q => q.time), e.map(q => q.value), [p.time], [p.value], { level });
      if (flat(g.fit.s, e.map(q => q.value))) return { ...base, fit: g.points[0].fit, lo: null, hi: null, outOfTrend: null, reason: 'no_scatter' };
      const q = g.points[0];
      return { ...base, fit: q.fit, lo: q.lo, hi: q.hi, outOfTrend: q.outOfTrend, df: g.fit.df };
    });
    return { ok: true, analysis: ANALYSIS, method: 'regression_control_chart_within_batch', batch: batch === '' ? null : batch, level, conventions: CONVENTIONS, warnings: c.warnings, points };
  }

  // ICH Q1E poolability on the historical batches (closed-form analysis of covariance)
  function poolabilityOf(hist) {
    const S = hist.map(sums), N = sum(S.map(s => s.n)), B = S.length;
    const dfSep = N - 2 * B;
    if (B < 2 || dfSep < 1 || S.some(s => !(s.sxx > 0))) return null;
    const rssSep = sum(S.map(s => s.syy - s.sxy * s.sxy / s.sxx));
    const Sxx = sum(S.map(s => s.sxx)), Sxy = sum(S.map(s => s.sxy));
    const rssCs = sum(S.map(s => s.syy)) - Sxy * Sxy / Sxx;
    const all = sums(hist.flat());
    if (!(all.sxx > 0)) return null;
    const rssLine = all.syy - all.sxy * all.sxy / all.sxx;
    const ms = rssSep / dfSep;
    // every batch on an exact line: the residual sum of squares is rounding only (below 1e-12 of the summed squares
    // of the values) and no F can be formed from it (R warns "essentially perfect fit")
    const size = hist.flat().reduce((t, p) => t + p.value * p.value, 0), perfect = !(rssSep > 1e-12 * size);
    const test = (diff, df1) => {
      if (!(ms > 0) || perfect) return { F: null, df1, df2: dfSep, p: null };
      const F = Math.max(diff, 0) / df1 / ms;
      return { F, df1, df2: dfSep, p: dist.f_sf(F, df1, dfSep) };
    };
    const slopes = test(rssCs - rssSep, B - 1), intercepts = test(rssLine - rssCs, B - 1);
    const alpha = 0.25;
    const slopesEqual = slopes.p === null ? null : slopes.p >= alpha;
    const interceptsEqual = intercepts.p === null || slopesEqual !== true ? null : intercepts.p >= alpha;
    return { alpha, rssLine, rssCommonSlope: rssCs, rssSeparate: rssSep, slopes, intercepts, slopesEqual, interceptsEqual,
      supports: slopesEqual === false ? 'separate_lines' : interceptsEqual === false ? 'common_slope' : interceptsEqual === true ? 'common_line' : null };
  }

  // A new batch judged against historical batches.
  function pooled(rows, options = {}) {
    const ANALYSIS = 'oot_pooled';
    const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
    const { newBatch, level = 0.95, replicates = 'average', model = 'common_slope' } = options;
    if (!isLevel(level)) return refuse('level_invalid');
    if (model !== 'common_slope' && model !== 'common_line') return refuse('model_invalid');
    if (!isName(newBatch) || key(newBatch) === '') return refuse('new_batch_invalid');
    const c = collect(rows, replicates, true);
    if (c.reason) return refuse(c.reason, c.row !== undefined ? { row: c.row } : {});
    const nk = key(newBatch);
    if (!c.batches.has(nk)) return refuse('new_batch_not_found');
    const nb = c.batches.get(nk), histNames = [...c.batches.keys()].filter(b => b !== nk), hist = histNames.map(b => c.batches.get(b));
    if (hist.length < 3) return refuse('too_few_historical_batches', { batches: hist.length, needed: 3 });
    if (hist.some(h => h.length < 3)) return refuse('too_few_time_points_in_a_historical_batch', { needed: 3 });
    const pool = poolabilityOf(hist);
    if (!pool) return refuse('time_constant');
    const warnings = [...c.warnings];
    if (model === 'common_line' && pool.supports && pool.supports !== 'common_line') warnings.push({ code: 'batches_not_poolable', supports: pool.supports });
    if (model === 'common_slope' && pool.supports === 'separate_lines') warnings.push({ code: 'slopes_differ', supports: pool.supports });
    const histY = hist.flat().map(p => p.value);
    let points;
    if (model === 'common_line') {
      const all = hist.flat(), g = trend.regressionChart(all.map(p => p.time), all.map(p => p.value), nb.map(p => p.time), nb.map(p => p.value), { level });
      if (g.error) return refuse(g.error);
      const none = flat(g.fit.s, histY);
      points = nb.map((p, i) => none
        ? { time: p.time, value: p.value, nResults: p.n, fit: g.points[i].fit, lo: null, hi: null, outOfTrend: null, reason: 'no_scatter' }
        : { time: p.time, value: p.value, nResults: p.n, fit: g.points[i].fit, lo: g.points[i].lo, hi: g.points[i].hi, outOfTrend: g.points[i].outOfTrend, df: g.fit.df });
    } else {
      const H = hist.map(sums);
      points = nb.map((p, k) => {
        const base = { time: p.time, value: p.value, nResults: p.n, nEarlier: k };
        if (k < 1) return { ...base, fit: null, lo: null, hi: null, outOfTrend: null, reason: 'no_earlier_result_for_intercept' };
        const e = sums(nb.slice(0, k)), S = [...H, e];
        const Sxx = sum(S.map(s => s.sxx)), Sxy = sum(S.map(s => s.sxy)), N = sum(S.map(s => s.n)), df = N - S.length - 1;
        const slope = Sxy / Sxx, rss = sum(S.map(s => s.syy)) - slope * Sxy, s = Math.sqrt(Math.max(rss, 0) / df);
        const fit = e.yb + slope * (p.time - e.tb);
        if (flat(s, [...histY, ...nb.slice(0, k).map(q => q.value)])) return { ...base, fit, lo: null, hi: null, outOfTrend: null, reason: 'no_scatter' };
        const half = tq(level, df) * s * Math.sqrt(1 + 1 / e.n + (p.time - e.tb) ** 2 / Sxx);
        return { ...base, ...judge(p.value, fit, half), df };
      });
    }
    return { ok: true, analysis: ANALYSIS, method: 'regression_control_chart_' + model, newBatch, historicalBatches: histNames, level, poolability: pool, conventions: CONVENTIONS, warnings, points };
  }

  // A new batch's result at each time point judged against the historical batches' results at that time point.
  function byTimePoint(rows, options = {}) {
    const ANALYSIS = 'oot_by_time_point';
    const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
    const { newBatch, level = 0.95, replicates = 'average', fromInitial = false, interval = 'prediction', coverage = 0.99, confidence = 0.95 } = options;
    if (!isLevel(level)) return refuse('level_invalid');
    if (interval !== 'prediction' && interval !== 'tolerance') return refuse('interval_invalid');
    if (interval === 'tolerance' && !(isLevel(coverage) && isLevel(confidence))) return refuse('tolerance_options_invalid');
    if (typeof fromInitial !== 'boolean') return refuse('from_initial_invalid');
    if (!isName(newBatch) || key(newBatch) === '') return refuse('new_batch_invalid');
    const c = collect(rows, replicates, true);
    if (c.reason) return refuse(c.reason, c.row !== undefined ? { row: c.row } : {});
    const nk = key(newBatch);
    if (!c.batches.has(nk)) return refuse('new_batch_not_found');
    const nb = c.batches.get(nk), hist = [...c.batches].filter(([b]) => b !== nk).map(([, v]) => v);
    if (hist.length < 3) return refuse('too_few_historical_batches', { batches: hist.length, needed: 3 });
    const shift = pts => (fromInitial ? pts[0].value : 0);
    const t0 = nb[0].time;
    if (fromInitial && hist.some(h => h[0].time !== t0)) return refuse('initial_time_points_differ');
    const points = [];
    for (const [k, p] of nb.entries()) {
      if (fromInitial && k === 0) continue;
      const value = p.value - shift(nb);
      const vals = hist.map(h => { const q = h.find(x => x.time === p.time); return q ? q.value - shift(h) : null; }).filter(v => v !== null);
      const base = { time: p.time, value, nResults: p.n, nHistorical: vals.length };
      if (vals.length < 3) { points.push({ ...base, fit: null, lo: null, hi: null, outOfTrend: null, reason: 'too_few_historical_batches_at_time_point' }); continue; }
      const n = vals.length, m = mean(vals), s = Math.sqrt(sum(vals.map(v => (v - m) ** 2)) / (n - 1));
      if (flat(s, vals)) { points.push({ ...base, fit: m, lo: null, hi: null, outOfTrend: null, reason: 'no_scatter' }); continue; }
      if (interval === 'tolerance') {
        const g = trend.timePoint(vals, [value], { coverage, confidence });
        points.push({ ...base, fit: m, lo: g.lo, hi: g.hi, outOfTrend: g.points[0].outOfTrend, k: g.k, kMethod: g.kMethod });
      } else {
        points.push({ ...base, ...judge(value, m, tq(level, n - 1) * s * Math.sqrt(1 + 1 / n)), df: n - 1 });
      }
    }
    if (points.length === 0) return refuse('no_time_point_to_judge');
    return { ok: true, analysis: ANALYSIS, method: interval === 'tolerance' ? 'by_time_point_tolerance_interval_howe_1969' : 'by_time_point_prediction_interval',
      newBatch, fromInitial, level: interval === 'prediction' ? level : null, coverage: interval === 'tolerance' ? coverage : null, confidence: interval === 'tolerance' ? confidence : null,
      conventions: CONVENTIONS, warnings: c.warnings, points };
  }

  return { oos, withinBatch, pooled, byTimePoint };
}
export { CONVENTIONS as OOT_CONVENTIONS, OOS_CONVENTIONS };
