// Tally engine, results: area under one curve with its standard error and peaks, smoothing and derivatives (catalogue
// row 10.13). Interpolation from a standard curve, also named in the row, is ./plate8.mjs (standard_curve_interpolation).
// Per-subject areas compared between groups are ./auc.mjs (row 7.2), whose trapezoid is reused here.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only.
//
// curveArea({ x, y } | { x, replicates } | { x, y, sem } | { x, y, sd, n }, { baseline, minHeight, level })
//   x strictly increasing. y the mean at each x (from the replicates when given). netArea = the linear trapezoid of
//   y - baseline (baseline 0 by default; area below it counts negative). Its standard error (Gagnon and Peterson 1998,
//   J Pharmacokinet Biopharm 26:87-102, as GraphPad Prism describes): Var = sum c_i^2 SEM_i^2, c_i the trapezoid weight
//   of point i ((x_(i+1) - x_(i-1)) / 2, half the end gap at either end); interval netArea -/+ z SE (normal z).
//   Peaks: each run of the curve above the baseline, its ends where the straight line between two points crosses the
//   baseline; per peak start, end, x and height of its highest point (above the baseline) and its area. A peak lower
//   than minHeight (above the baseline; default 0, all kept) is left out of the list and of totalPeakArea; the rule is
//   to be fixed before the data are seen.
// curveSmooth({ x, y }, { neighbours }): the moving average of each point with `neighbours` points either side (default
//   2), fewer at the ends where there are fewer.
// curveDerivative({ x, y }, { order }): dy/dx by central differences (y_(i+1) - y_(i-1)) / (x_(i+1) - x_(i-1)) inside,
//   one-sided differences at the two ends; order 2 applies the same rule to the first derivative.
// Reference: test/refs-sb8.json (NumPy, written from the formulas).
// Refusals { ok: false, analysis, reason }: x_missing, y_missing, lengths_differ, x_not_increasing, too_few_points,
// too_many_points, give_one_of_y_or_replicates, bad_replicates (index), bad_sem, bad_sd_n, bad_baseline, bad_min_height,
// bad_level, bad_neighbours, bad_order.
import { refuse, numbers, plain, isList, fin, mean, sum } from './sbkit.mjs';
import { trapezoid } from './auc.mjs';

const MAX_POINTS = 1e6;

function xy(ID, q, needY = true) {
  const X = numbers(q.x);
  if (X.reason) return { no: refuse(ID, 'x_missing', { why: X.reason }) };
  const x = X.values;
  if (x.length > MAX_POINTS) return { no: refuse(ID, 'too_many_points', { limit: MAX_POINTS }) };
  if (x.length < 2) return { no: refuse(ID, 'too_few_points') };
  for (let i = 1; i < x.length; i++) if (!(x[i] > x[i - 1])) return { no: refuse(ID, 'x_not_increasing', { index: i }) };
  if (!needY) return { x };
  const Y = numbers(q.y);
  if (Y.reason) return { no: refuse(ID, 'y_missing', { why: Y.reason }) };
  if (Y.values.length !== x.length) return { no: refuse(ID, 'lengths_differ') };
  return { x, y: Y.values };
}

export function createCurveCalc({ dist }) { return { curveArea: (input, options) => curveArea(dist, input, options), curveSmooth, curveDerivative }; }

function curveArea(dist, input, options = {}) {
  const ID = 'curve_area', q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const base = o.baseline === undefined ? 0 : o.baseline, minH = o.minHeight === undefined ? 0 : o.minHeight, level = o.level === undefined ? 0.95 : o.level;
  if (!fin(base) || Math.abs(base) > 1e75) return refuse(ID, 'bad_baseline');
  if (!(fin(minH) && minH >= 0)) return refuse(ID, 'bad_min_height');
  if (!(typeof level === 'number' && level >= 0.5 && level < 1)) return refuse(ID, 'bad_level');
  if (q.replicates !== undefined && (q.y !== undefined || q.sem !== undefined || q.sd !== undefined || q.n !== undefined)) return refuse(ID, 'give_one_of_y_or_replicates');
  let x, y, sem = null;
  if (q.replicates !== undefined) {
    const r = xy(ID, q, false);
    if (r.no) return r.no;
    x = r.x;
    if (!isList(q.replicates) || q.replicates.length !== x.length) return refuse(ID, 'lengths_differ');
    y = []; sem = [];
    let total = 0;
    for (let i = 0; i < x.length; i++) {
      const v = numbers(q.replicates[i]);
      if (v.reason) return refuse(ID, 'bad_replicates', { index: i, why: v.reason });
      total += v.values.length;
      if (total > MAX_POINTS) return refuse(ID, 'too_many_points', { limit: MAX_POINTS });
      const m = mean(v.values), n = v.values.length;
      y.push(m);
      if (sem && n >= 2) { let s = 0; for (const t of v.values) s += (t - m) * (t - m); sem.push(Math.sqrt(s / (n - 1) / n)); } else sem = null;
    }
  } else {
    const r = xy(ID, q);
    if (r.no) return r.no;
    ({ x, y } = r);
    if (q.sem !== undefined) {
      if (q.sd !== undefined || q.n !== undefined) return refuse(ID, 'bad_sem');
      const s = numbers(q.sem);
      if (s.reason || s.values.length !== x.length || s.values.some(v => v < 0)) return refuse(ID, 'bad_sem');
      sem = s.values;
    } else if (q.sd !== undefined || q.n !== undefined) {
      const s = numbers(q.sd), n = numbers(q.n);
      if (s.reason || n.reason || s.values.length !== x.length || n.values.length !== x.length || s.values.some(v => v < 0) || n.values.some(v => !Number.isInteger(v) || v < 1)) return refuse(ID, 'bad_sd_n');
      sem = s.values.map((v, i) => v / Math.sqrt(n.values[i]));
    }
  }
  const k = x.length, d = y.map(v => v - base);
  const netArea = trapezoid(x, d);
  let se = null, interval = null;
  if (sem) {
    let v = 0;
    for (let i = 0; i < k; i++) { const c = ((i < k - 1 ? x[i + 1] : x[i]) - (i > 0 ? x[i - 1] : x[i])) / 2; v += c * c * sem[i] * sem[i]; }
    se = Math.sqrt(v);
    const z = dist.normInv((1 + level) / 2);
    interval = [netArea - z * se, netArea + z * se];
  }
  // peaks: runs above the baseline
  const peaks = [];
  let cur = null;
  const close = end => { cur.end = end; if (cur.height >= minH && cur.height > 0) peaks.push(cur); cur = null; };
  for (let i = 0; i < k; i++) {
    if (d[i] > 0 && !cur) {
      const s = i === 0 ? x[0] : x[i - 1] + (x[i] - x[i - 1]) * (-d[i - 1]) / (d[i] - d[i - 1]);
      cur = { start: s, end: null, x: x[i], height: d[i], area: i === 0 ? 0 : (x[i] - s) * d[i] / 2 };
    } else if (d[i] > 0) {
      cur.area += (x[i] - x[i - 1]) * (d[i] + d[i - 1]) / 2;
      if (d[i] > cur.height) { cur.height = d[i]; cur.x = x[i]; }
    } else if (cur) {
      const e = x[i - 1] + (x[i] - x[i - 1]) * d[i - 1] / (d[i - 1] - d[i]);
      cur.area += (e - x[i - 1]) * d[i - 1] / 2;
      close(e);
    }
  }
  if (cur) close(x[k - 1]);
  return { ok: true, analysis: ID, points: k, baseline: base, netArea, se, level, interval, ...(sem ? {} : { seReason: 'no_spread_given' }),
    minHeight: minH, totalPeakArea: sum(peaks.map(p => p.area)), peaks };
}
function curveSmooth(input, options = {}) {
  const ID = 'curve_smooth', q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const k = o.neighbours === undefined ? 2 : o.neighbours;
  if (!(Number.isInteger(k) && k >= 1 && k <= 10000)) return refuse(ID, 'bad_neighbours');
  const r = xy(ID, q);
  if (r.no) return r.no;
  const { x, y } = r, n = y.length, out = new Array(n);
  let s = 0, lo = 0, hi = -1;   // running sum over y[lo..hi]
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - k), b = Math.min(n - 1, i + k);
    while (hi < b) s += y[++hi];
    while (lo < a) s -= y[lo++];
    out[i] = s / (b - a + 1);
  }
  // the running sum drifts by rounding; recompute exactly where the window is small enough to be cheap
  if (k <= 50) for (let i = 0; i < n; i++) { const a = Math.max(0, i - k), b = Math.min(n - 1, i + k); let t = 0; for (let j = a; j <= b; j++) t += y[j]; out[i] = t / (b - a + 1); }
  return { ok: true, analysis: ID, neighbours: k, x, smoothed: out };
}

function curveDerivative(input, options = {}) {
  const ID = 'curve_derivative', q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const order = o.order === undefined ? 1 : o.order;
  if (order !== 1 && order !== 2) return refuse(ID, 'bad_order');
  const r = xy(ID, q);
  if (r.no) return r.no;
  const { x } = r;
  if (x.length < order + 1) return refuse(ID, 'too_few_points');
  const diff = y => y.map((_, i) => {
    const a = i === 0 ? 0 : i - 1, b = i === y.length - 1 ? i : i + 1;
    return (y[b] - y[a]) / (x[b] - x[a]);
  });
  let dy = diff(r.y);
  if (order === 2) dy = diff(dy);
  return { ok: true, analysis: ID, order, x, derivative: dy };
}
