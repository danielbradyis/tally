// Tally engine, results: Gaussian fit to a histogram (catalogue row 1.20). Information only, beside the distribution fit
// report (distfit.mjs): a bell curve laid over the bars, as many lab programs draw.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the least-squares equations (Bates and Watts 1988, Nonlinear
// Regression Analysis and Its Applications, ch. 2; Levenberg 1944, Marquardt 1963).
//
// histogramGauss({ centres, counts } or { values, edges }, {})
//   centres and counts: one bin per entry, counts 0 or more; values and edges: the values are counted into the bins
//   [edges[j], edges[j+1]) (the last bin closed), centres the bin midpoints; values outside every bin are left out
//   (nOutside).
//   Model count(x) = amplitude exp(-(x - mean)^2 / (2 sd^2)), fitted by unweighted least squares to the counts at the bin
//   centres (Levenberg-Marquardt from the count-weighted mean and SD and the largest count; at most 500 steps; stops when
//   the residual sum of squares changes by less than 1e-15 relative and the step is below 1e-12 relative). Standard errors:
//   the square roots of the diagonal of s^2 (J'J)^-1, s^2 = RSS / (bins - 3) (as scipy.optimize.curve_fit with
//   absolute_sigma false). sd is reported positive.
//   Output: bins, amplitude, mean, sd, se { amplitude, mean, sd }, rss, df, fitted (the curve at each centre), iterations.
// Work: 4 to 10,000 bins and up to 1,000,000 values (too_few_bins, too_large).
// Refusals { ok: false, analysis: 'histogram_gauss', reason }: input_missing, lengths_differ, bad_counts (negative or not a
//   finite number), bad_centres (not finite or not increasing), bad_edges, values_not_numbers, too_few_bins, too_large,
//   no_counts (every count 0), no_spread (one bin holds every count), flat_counts (every bin
//   the same non-zero count, or a fitted sd above 100 times the span of the centres), not_converged, singular_fit (also a
//   standard error of 0 while residual scatter is left).
// Reference: test/refs-sb16.json (scipy.optimize.curve_fit, method 'lm', tight tolerances).
import { refuse, plain, isList, fin } from './sbkit.mjs';

const ID = 'histogram_gauss';

function inv3(M) {
  const [a, b, c] = M[0], [d, e, f] = M[1], [g, h, i] = M[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 0) || !fin(det)) return null;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}

export function histogramGauss(input) {
  if (!plain(input)) return refuse(ID, 'input_missing');
  let x, y, nOutside = 0;
  if (isList(input.centres) || isList(input.counts)) {
    if (!isList(input.centres) || !isList(input.counts)) return refuse(ID, 'input_missing');
    if (input.centres.length !== input.counts.length) return refuse(ID, 'lengths_differ');
    if (input.centres.length > 1e4) return refuse(ID, 'too_large');
    x = Array.from(input.centres); y = Array.from(input.counts);
    if (x.some(v => !fin(v) || Math.abs(v) > 1e150)) return refuse(ID, 'bad_centres');
    for (let j = 1; j < x.length; j++) if (!(x[j] > x[j - 1])) return refuse(ID, 'bad_centres');
  } else if (isList(input.values) && isList(input.edges)) {
    const e = Array.from(input.edges);
    if (e.length > 10001) return refuse(ID, 'too_large');
    if (e.length < 2 || e.some(v => !fin(v) || Math.abs(v) > 1e150)) return refuse(ID, 'bad_edges');
    for (let j = 1; j < e.length; j++) if (!(e[j] > e[j - 1])) return refuse(ID, 'bad_edges');
    if (input.values.length > 1e6) return refuse(ID, 'too_large');
    const v = Array.from(input.values);
    if (v.some(u => !fin(u))) return refuse(ID, 'values_not_numbers');
    const m = e.length - 1;
    y = new Array(m).fill(0); x = e.slice(0, m).map((u, j) => (u + e[j + 1]) / 2);
    for (const u of v) {
      if (u < e[0] || u > e[m]) { nOutside++; continue; }
      let lo = 0, hi = m - 1;   // the bin j with e[j] <= u < e[j+1]
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (e[mid] <= u) lo = mid; else hi = mid - 1; }
      y[lo]++;
    }
  } else return refuse(ID, 'input_missing');
  const m = x.length;
  if (y.some(v => !fin(v) || v < 0 || v > 1e150)) return refuse(ID, 'bad_counts');
  if (m < 4) return refuse(ID, 'too_few_bins');
  let tot = 0, mx = 0; for (const v of y) { tot += v; if (v > mx) mx = v; }
  if (!(tot > 0)) return refuse(ID, 'no_counts');
  if (y.filter(v => v > 0).length < 2) return refuse(ID, 'no_spread');
  if (y.every(v => v > 0 && v === y[0])) return refuse(ID, 'flat_counts');   // a flat histogram has no bell to fit
  let mu = 0; for (let j = 0; j < m; j++) mu += y[j] * x[j]; mu /= tot;
  let vr = 0; for (let j = 0; j < m; j++) vr += y[j] * (x[j] - mu) ** 2; vr /= tot;
  let p = [mx, mu, Math.sqrt(vr)];
  const model = (q, t) => q[0] * Math.exp(-((t - q[1]) ** 2) / (2 * q[2] * q[2]));
  const rssOf = q => { let s = 0; for (let j = 0; j < m; j++) s += (y[j] - model(q, x[j])) ** 2; return s; };
  const jac = q => x.map(t => { const z = (t - q[1]) / q[2], g = Math.exp(-z * z / 2); return [g, q[0] * g * z / q[2], q[0] * g * z * z / q[2]]; });
  let rss = rssOf(p), lam = 1e-3, it = 0, conv = false;
  for (; it < 500 && !conv; it++) {
    const J = jac(p), JtJ = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
    for (let j = 0; j < m; j++) { const r = y[j] - model(p, x[j]); for (let a = 0; a < 3; a++) { g[a] += J[j][a] * r; for (let b = 0; b < 3; b++) JtJ[a][b] += J[j][a] * J[j][b]; } }
    let accepted = false;
    for (let tries = 0; tries < 60 && !accepted; tries++) {
      const M = JtJ.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lam) : v))), Mi = inv3(M);
      if (!Mi) { lam *= 10; continue; }
      const d = Mi.map(row => row[0] * g[0] + row[1] * g[1] + row[2] * g[2]), q = p.map((v, a) => v + d[a]);
      const rq = q[2] !== 0 ? rssOf(q) : Infinity;
      if (fin(rq) && rq <= rss) {
        const small = d.every((v, a) => Math.abs(v) <= 1e-12 * (Math.abs(p[a]) + Math.abs(p[2])));
        conv = (rss - rq <= 1e-15 * rss && small) || rq === 0;
        p = q; rss = rq; lam = Math.max(lam / 10, 1e-15); accepted = true;
      } else lam *= 10;
    }
    if (!accepted) { conv = true; break; }   // no step lowers the sum of squares: a minimum to working precision
  }
  if (!conv) return refuse(ID, 'not_converged');
  p[2] = Math.abs(p[2]);
  const J = jac(p), JtJ = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let j = 0; j < m; j++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) JtJ[a][b] += J[j][a] * J[j][b];
  const C = inv3(JtJ);
  if (!C) return refuse(ID, 'singular_fit');
  const df = m - 3, s2 = rss / df, se = C.map((row, a) => Math.sqrt(Math.max(0, row[a] * s2)));
  // a bell far wider than the bins (the fit ran off along a flat top), or a standard error of 0 with residual scatter left
  if (p[2] > 100 * (x[m - 1] - x[0])) return refuse(ID, 'flat_counts');
  if (rss > 0 && se.some(v => !(v > 0))) return refuse(ID, 'singular_fit');
  return { ok: true, analysis: ID, bins: m, nOutside, amplitude: p[0], mean: p[1], sd: p[2], se: { amplitude: se[0], mean: se[1], sd: se[2] },
    rss, df, fitted: x.map(t => model(p, t)), iterations: it, warnings: [] };
}
