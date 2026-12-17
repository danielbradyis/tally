// Out-of-trend detection, catalogue 22.21: the three PhRMA methods (Bar 2003 style; the PhRMA source itself is
// not read, so levels are plan facts with provisional defaults and the output says which method ran).
//   regressionChart: line fitted to the historical (time, value) pairs; a new point is out of trend when it falls outside
//                    the two-sided prediction interval of one new value at its time (level default 0.95).
//   timePoint:       historical values at one time point (other batches); two-sided normal tolerance interval
//                    mean +/- k s, k by Howe 1969: k = z_((1+P)/2) sqrt(nu (1 + 1/n) / chi2_(1-g, nu)), nu = n - 1,
//                    coverage P (default 0.99), confidence g (default 0.95). An approximation: named in the result.
//   slopeChart:      slope of each historical batch (at least 3 points each, at least 3 batches); a new batch slope is
//                    out of trend when outside mean slope +/- t_(1-a/2, m-1) s (1 + 1/m)^(1/2).
// Fits are closed-form simple regression; a small series needs no linear-algebra module. Bad input gives { error }.
export function createTrend({ dist }) {
  const err = code => ({ error: code });
  const sum = a => a.reduce((s, v) => s + v, 0), mean = a => sum(a) / a.length;
  const fin = a => Array.isArray(a) && a.every(Number.isFinite);
  const tq = (p, df) => dist.t_quantile(p, df);

  function line(t, y) {
    const n = t.length, tb = mean(t), yb = mean(y);
    const sxx = sum(t.map(v => (v - tb) ** 2));
    if (!(sxx > 0)) return null;
    const slope = sum(t.map((v, i) => (v - tb) * (y[i] - yb))) / sxx, intercept = yb - slope * tb;
    const rss = sum(t.map((v, i) => (y[i] - intercept - slope * v) ** 2));
    return { n, tbar: tb, sxx, slope, intercept, rss, df: n - 2, s: n > 2 ? Math.sqrt(rss / (n - 2)) : NaN };
  }

  function regressionChart(time, y, newTime, newY, options = {}) {
    const { level = 0.95 } = options;
    if (!fin(time) || !fin(y) || time.length !== y.length || time.length < 4 || !fin(newTime) || !fin(newY) || newTime.length !== newY.length || newTime.length === 0 || !(level > 0 && level < 1)) return err('input_invalid');
    const f = line(time, y);
    if (!f) return err('time_constant');
    const t = tq(1 - (1 - level) / 2, f.df);
    const points = newTime.map((x0, i) => {
      const fit = f.intercept + f.slope * x0, w = t * f.s * Math.sqrt(1 + 1 / f.n + (x0 - f.tbar) ** 2 / f.sxx);
      return { time: x0, value: newY[i], fit, lo: fit - w, hi: fit + w, outOfTrend: newY[i] < fit - w || newY[i] > fit + w };
    });
    return { method: 'regression_control_chart', level, fit: f, tCrit: t, points };
  }

  function timePoint(history, newValues, options = {}) {
    const { coverage = 0.99, confidence = 0.95 } = options;
    if (!fin(history) || history.length < 3 || !fin(newValues) || newValues.length === 0 || !(coverage > 0 && coverage < 1) || !(confidence > 0 && confidence < 1)) return err('input_invalid');
    const n = history.length, nu = n - 1, m = mean(history), s = Math.sqrt(sum(history.map(v => (v - m) ** 2)) / nu);
    const z = dist.norm_quantile((1 + coverage) / 2), k = z * Math.sqrt((nu * (1 + 1 / n)) / dist.chi2_quantile(1 - confidence, nu));
    const lo = m - k * s, hi = m + k * s;
    return { method: 'tolerance_interval_by_time_point', kMethod: 'Howe 1969 approximation', coverage, confidence, n, mean: m, sd: s, k, lo, hi,
      points: newValues.map(v => ({ value: v, outOfTrend: v < lo || v > hi })) };
  }

  function slopeChart(batches, newBatch, options = {}) {
    const { level = 0.95 } = options;
    const okB = b => b && fin(b.time) && fin(b.y) && b.time.length === b.y.length && b.time.length >= 3;
    if (!Array.isArray(batches) || batches.length < 3 || !batches.every(okB) || !okB(newBatch) || !(level > 0 && level < 1)) return err('input_invalid');
    const fits = batches.map(b => line(b.time, b.y)), nf = line(newBatch.time, newBatch.y);
    if (fits.some(f => !f) || !nf) return err('time_constant');
    const sl = fits.map(f => f.slope), m = sl.length, mu = mean(sl), s = Math.sqrt(sum(sl.map(v => (v - mu) ** 2)) / (m - 1));
    const t = tq(1 - (1 - level) / 2, m - 1), w = t * s * Math.sqrt(1 + 1 / m);
    return { method: 'slope_control_chart', level, slopes: sl, meanSlope: mu, sd: s, tCrit: t, lo: mu - w, hi: mu + w, newSlope: nf.slope, outOfTrend: nf.slope < mu - w || nf.slope > mu + w };
  }
  return { regressionChart, timePoint, slopeChart };
}
