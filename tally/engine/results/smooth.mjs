// Tally engine, results: nonparametric smooths (catalogue row 8.22): LOWESS and natural cubic regression splines.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Cleveland (1979) J Am Stat Assoc 74:829-836 and Hastie, Tibshirani and
// Friedman (2009) section 5.2.1 (the natural spline basis); formulas only.
// LOWESS: x sorted; each point's neighbourhood is its k = floor(frac n) nearest x (as statsmodels' lowess), radius h the largest
//   distance in it; tricube weights (1 - (d/h)^3)^3 times the robustness weights; a weighted straight line gives the fitted
//   value. After each pass the robustness weights are the bisquare B(e / (6 median |e|)); `it` passes of that (delta 0: every
//   point fitted). A neighbourhood whose x do not vary gives its weighted mean; one with all weight 0 gives the point's own y.
// Natural cubic regression spline: K knots (default 4, at the quantiles 0, 1/(K-1), ..., 1 of x, quantile rule 7), the basis
//   1, x, d_k(x) - d_{K-1}(x) with d_k(x) = ((x - t_k)+^3 - (x - t_K)+^3) / (t_K - t_k), x scaled to [0, 1] first; ordinary least
//   squares. Cubic between the knots, straight beyond the outer ones.
// Reference: test/refs-sb6.json (statsmodels 0.15 lowess; SciPy CubicSpline natural cardinal basis and NumPy lstsq).
//   createSmooth().lowess({ x, y }, { frac, it }) · createSmooth().naturalSpline({ x, y }, { df, knots })
// Refusals { ok: false, analysis, reason }: (numbers() reasons, column x or y), lengths_differ, too_few_values (below 3; spline
// below K + 1), no_spread_x, bad_frac (0 < frac <= 1), span_too_small (k below 2), bad_it (whole number 0 to 10), too_large (a work
// cap so a call stays under about 5 s), bad_df (whole number 3 to 20), bad_knots, knots_not_distinct, rank_deficient.
import { refuse, numbers, plain, fin, minOf, maxOf, leastSquares } from './sbkit.mjs';

const MAX_WORK = 5e7, GRID = 101;
function xy(id, q) {
  const x = numbers(q.x), y = numbers(q.y);
  if (x.reason) return { no: refuse(id, x.reason, { column: 'x' }) };
  if (y.reason) return { no: refuse(id, y.reason, { column: 'y' }) };
  if (x.values.length !== y.values.length) return { no: refuse(id, 'lengths_differ') };
  if (x.values.length < 3) return { no: refuse(id, 'too_few_values', { min: 3 }) };
  if (!(maxOf(x.values) > minOf(x.values))) return { no: refuse(id, 'no_spread_x') };
  return { x: x.values, y: y.values };
}
const quantile7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, s.length - 1); return s[lo] + (h - lo) * (s[hi] - s[lo]); };

export function createSmooth() {
  function lowess(input, options = {}) {
    const ID = 'lowess', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const frac = o.frac === undefined ? 2 / 3 : o.frac, it = o.it === undefined ? 3 : o.it;
    if (!(fin(frac) && frac > 0 && frac <= 1)) return refuse(ID, 'bad_frac');
    if (!(Number.isInteger(it) && it >= 0 && it <= 10)) return refuse(ID, 'bad_it');
    const d = xy(ID, q); if (d.no) return d.no;
    const n = d.x.length, k = Math.floor(frac * n + 1e-10);
    if (k < 2) return refuse(ID, 'span_too_small');
    if (n * k * (it + 1) > MAX_WORK) return refuse(ID, 'too_large');
    const order = d.x.map((_, i) => i).sort((a, b) => d.x[a] - d.x[b] || a - b), x = order.map(i => d.x[i]), y = order.map(i => d.y[i]);
    const fit = new Array(n), rw = new Array(n).fill(1), w = new Array(n);
    let passes = 0;
    for (let pass = 0; pass <= it; pass++) {
      let L = 0;
      for (let i = 0; i < n; i++) {
        while (L + k < n && x[i] - x[L] > x[L + k] - x[i]) L++;
        const R = L + k, h = Math.max(x[i] - x[L], x[R - 1] - x[i]);
        let sw = 0, sx = 0;
        for (let j = L; j < R; j++) {
          const u = h > 0 ? Math.abs(x[j] - x[i]) / h : 0, t = u < 1 ? (1 - u * u * u) ** 3 : 0;
          w[j] = t * rw[j]; sw += w[j]; sx += w[j] * x[j];
        }
        if (!(sw > 0)) { fit[i] = y[i]; continue; }
        const xb = sx / sw;
        let sxx = 0, sxy = 0, sy = 0;
        for (let j = L; j < R; j++) { const dx = x[j] - xb; sxx += w[j] * dx * dx; sxy += w[j] * dx * y[j]; sy += w[j] * y[j]; }
        const range = x[R - 1] - x[L];
        fit[i] = sy / sw + (sxx > 1e-24 * (range * range * sw) && sxx > 0 ? (sxy / sxx) * (x[i] - xb) : 0);
      }
      passes = pass + 1;
      if (pass === it) break;
      const ae = y.map((v, i) => Math.abs(v - fit[i])), s = ae.slice().sort((a, b) => a - b), m = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
      let ys = 0; for (const v of y) if (Math.abs(v) > ys) ys = Math.abs(v);
      if (!(6 * m > 1e-10 * Math.max(ys, 1e-300))) break;   // the fit reproduces the data to rounding: further passes would weight noise (science review of batch 6)
      for (let i = 0; i < n; i++) { const u = ae[i] / (6 * m); rw[i] = u < 1 ? (1 - u * u) ** 2 : 0; }
    }
    const fitted = new Array(n); order.forEach((oi, r) => { fitted[oi] = fit[r]; });
    return { ok: true, analysis: ID, n, frac, it, neighbours: k, passes, x, smoothed: fit, fitted, robustnessWeights: rw.slice() };
  }

  function naturalSpline(input, options = {}) {
    const ID = 'natural_spline', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    if (o.df !== undefined && o.knots !== undefined) return refuse(ID, 'bad_knots');
    if (o.df !== undefined && !(Number.isInteger(o.df) && o.df >= 3 && o.df <= 20)) return refuse(ID, 'bad_df');
    const d = xy(ID, q); if (d.no) return d.no;
    const n = d.x.length;
    if (n > 2e5) return refuse(ID, 'too_large');
    let t;
    if (o.knots !== undefined) {
      const kn = numbers(o.knots);
      if (kn.reason || kn.values.length < 3 || kn.values.length > 20) return refuse(ID, 'bad_knots');
      t = kn.values;
      for (let i = 1; i < t.length; i++) if (!(t[i] > t[i - 1])) return refuse(ID, 'knots_not_distinct');
    } else {
      const K = o.df === undefined ? 4 : o.df, s = d.x.slice().sort((a, b) => a - b);
      t = Array.from({ length: K }, (_, i) => quantile7(s, i / (K - 1)));
      for (let i = 1; i < K; i++) if (!(t[i] > t[i - 1])) return refuse(ID, 'knots_not_distinct');
    }
    const K = t.length;
    if (n < K + 1) return refuse(ID, 'too_few_values', { min: K + 1 });
    const lo = Math.min(t[0], minOf(d.x)), span = Math.max(t[K - 1], maxOf(d.x)) - lo, z = v => (v - lo) / span, tz = t.map(z);
    const dk = (v, k) => { const a = Math.max(0, v - tz[k]), b = Math.max(0, v - tz[K - 1]); return (a * a * a - b * b * b) / (tz[K - 1] - tz[k]); };
    const basis = xv => { const v = z(xv), last = dk(v, K - 2), r = [1, v]; for (let k = 0; k < K - 2; k++) r.push(dk(v, k) - last); return r; };
    const X = d.x.map(basis);
    const f = leastSquares(X, d.y, 1e-10);
    if (f.rank < K) return refuse(ID, 'rank_deficient');
    const ls = f.coef;
    const fitted = X.map(r => r.reduce((s, v, j) => s + v * ls[j], 0));
    let rss = 0; for (let i = 0; i < n; i++) rss += (d.y[i] - fitted[i]) ** 2;
    const xmin = minOf(d.x), xmax = maxOf(d.x), gx = Array.from({ length: GRID }, (_, i) => xmin + (xmax - xmin) * i / (GRID - 1));
    return { ok: true, analysis: ID, n, knots: t, df: K, dfResidual: n - K, rss, sigma: n > K ? Math.sqrt(rss / (n - K)) : null, fitted,
      curve: { x: gx, y: gx.map(v => basis(v).reduce((s, b, j) => s + b * ls[j], 0)) } };
  }
  return { lowess, naturalSpline };
}
