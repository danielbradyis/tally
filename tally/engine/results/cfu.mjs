// Tally engine, results: colony-forming units from plate counts of a dilution series, and optical density to cell
// number by a calibration line (catalogue row 11.5).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the FDA Bacteriological Analytical Manual chapter 3 (Aerobic
// Plate Count; Maturin and Peeler, 2001 revision) and ISO 7218 (the weighted mean over two successive dilutions,
// N = sum C / (V (n1 + 0.1 n2) d)), and Draper and Smith (1998) Applied Regression Analysis section 3.2 (inverse
// prediction; also Eisenhart 1939).
//
// cfuCount({ plates: [{ dilution, count, volume }] } or the list, { range, volume, level })
//   dilution: the fraction of the original sample in the plated liquid (0.01 for a 1:100 dilution), above 0, at most 1.
//   count: colonies, a whole number, or 'tntc' (too many to count). volume: mL plated (per plate, else the option
//   volume, default 1). range: the countable range, [25, 250] by default (FDA BAM), [30, 300] or any [low, high] of
//   whole numbers.
//   A dilution is used when any of its plates is within the range; every counted plate of a used dilution is used.
//   CFU per mL (or g) N = sum C / sum (V_i d_i) over the plates used: for a tenfold series with n1 plates at the lower
//   dilution d and n2 at the next this is ISO 7218's sum C / (V (n1 + 0.1 n2) d), and with one dilution the mean count
//   over V d. It is the maximum-likelihood estimate when counts are Poisson.
//   No dilution in range: the dilution whose mean count lies nearest the range (on the log scale) is used and the
//   result is flagged estimated_below_range or estimated_above_range (BAM's estimated count). Every count 0: cfu null,
//   lessThan = 1 / (V d) of the least diluted plate. A 'tntc' plate of a used dilution is left out (tntc_left_out).
//   interval: exact Poisson limits for sum C (chi-square quantiles) over sum (V_i d_i), level 0.95 by default.
//   reported: N to two significant figures (BAM's rounding).
// odCalibration({ x, y, unknowns }, { level, scale })
//   x: the cell numbers (or concentrations) of the standards, y: their optical densities. The line y = a + b u is fitted
//   by least squares, u = x (scale 'linear', default) or log10 x ('log'). Each unknown (a number, or { name, values }
//   with m replicate readings whose mean y0 is used) is read back: u0 = (y0 - a) / b, with the inverse prediction
//   interval of all u where (y0 - a - b u)^2 <= t^2 s^2 (1/m + 1/n + (u - mean u)^2 / Suu), t on n - 2 df; with
//   g = t^2 s^2 / (b^2 Suu) >= 1 the set is unbounded and the interval is null (interval_unbounded). The log scale is
//   turned back by 10^u. Flags: outside_standards (estimate outside the standards' range), below_zero.
// Work: up to 10,000 plates; 100,000 standards and 10,000 unknowns of up to 100,000 readings in all.
// Reference: test/refs-sb12.json (the FDA BAM chapter 3 worked example; hand-worked ISO 7218 sums; SciPy chi2 and t
// quantiles; the inverse prediction interval as the roots of its quadratic by NumPy).
// Refusals { ok: false, analysis, reason }: plates_missing, bad_plate (index), too_large, bad_range, bad_volume,
// bad_level, all_too_many_to_count; values_missing and the like, lengths_differ, too_few_values, no_spread, bad_scale,
// values_not_positive, bad_unknown (index), slope_zero.
import { refuse, numbers, plain, isList, fin, minOf, maxOf } from './sbkit.mjs';

const sig2 = v => { if (v === 0) return 0; const e = Math.floor(Math.log10(Math.abs(v))) - 1, p = 10 ** e; return Math.round(v / p) * p; };

export function createCfu({ boost, dist }) {
  function cfuCount(input, options = {}) {
    const ID = 'cfu_count', o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const range = o.range === undefined ? [25, 250] : o.range;
    if (!isList(range) || range.length !== 2 || !range.every(v => Number.isInteger(v) && v >= 1 && v <= 1e6) || !(range[0] < range[1])) return refuse(ID, 'bad_range');
    const V0 = o.volume === undefined ? 1 : o.volume;
    if (!(fin(V0) && V0 > 0 && V0 <= 1e6)) return refuse(ID, 'bad_volume');
    const P = isList(input) ? input : plain(input) ? input.plates : undefined;
    if (!isList(P) || !P.length) return refuse(ID, 'plates_missing');
    if (P.length > 1e4) return refuse(ID, 'too_large');
    const [lo, hi] = range, byDil = new Map();
    for (const [i, p] of Array.from(P).entries()) {
      if (!plain(p) || !(fin(p.dilution) && p.dilution > 0 && p.dilution <= 1 && p.dilution >= 1e-30)
        || !((Number.isInteger(p.count) && p.count >= 0 && p.count <= 1e9) || p.count === 'tntc')
        || !(p.volume === undefined || (fin(p.volume) && p.volume > 0 && p.volume <= 1e6))) return refuse(ID, 'bad_plate', { index: i });
      if (!byDil.has(p.dilution)) byDil.set(p.dilution, []);
      byDil.get(p.dilution).push({ c: p.count, v: p.volume === undefined ? V0 : p.volume });
    }
    const dils = [...byDil.entries()].map(([d, ps]) => {
      const counted = ps.filter(p => p.c !== 'tntc');
      return { d, ps, counted, tntc: ps.length - counted.length, inRange: counted.some(p => p.c >= lo && p.c <= hi),
        mean: counted.length ? counted.reduce((s, p) => s + p.c, 0) / counted.length : null };
    }).sort((a, b) => b.d - a.d);   // least diluted first
    if (dils.every(D => !D.counted.length)) return refuse(ID, 'all_too_many_to_count');
    const warnings = [];
    let used = dils.filter(D => D.inRange), how = 'in_range';
    if (!used.length) {
      const withCounts = dils.filter(D => D.counted.length);
      if (withCounts.every(D => D.mean === 0)) {
        const D = dils[0].counted.length ? dils[0] : withCounts[0], vmax = maxOf(D.counted.map(p => p.v));
        return { ok: true, analysis: ID, cfu: null, lessThan: 1 / (vmax * D.d), method: 'all_zero', range, dilutionsUsed: [D.d], warnings: ['all_counts_zero'] };
      }
      const dist2 = D => (D.mean <= 0 ? Infinity : D.mean < lo ? Math.log(lo / D.mean) : Math.log(D.mean / hi));
      const best = withCounts.reduce((a, b) => (dist2(b) < dist2(a) ? b : a));
      used = [best]; how = best.mean < lo ? 'estimated_below_range' : 'estimated_above_range';
      warnings.push(how);
    }
    let C = 0, W = 0, plates = 0;
    for (const D of used) { for (const p of D.counted) { C += p.c; W += p.v * D.d; plates++; } if (D.tntc) warnings.push('tntc_left_out'); }
    const N = C / W, a = 1 - level;
    const lower = C === 0 ? 0 : boost.chi2_quantile(a / 2, 2 * C) / 2, upper = boost.chi2_quantile(1 - a / 2, 2 * C + 2) / 2;
    return { ok: true, analysis: ID, cfu: N, reported: sig2(N), interval: [lower / W, upper / W], level, method: how, range,
      dilutionsUsed: used.map(D => D.d), platesUsed: plates, colonies: C, platedAmount: W, warnings: [...new Set(warnings)] };
  }

  function odCalibration(input, options = {}) {
    const ID = 'od_calibration', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const scale = o.scale === undefined ? 'linear' : o.scale;
    if (scale !== 'linear' && scale !== 'log') return refuse(ID, 'bad_scale');
    const X = numbers(q.x, { min: 3 }), Y = numbers(q.y, { min: 3 });
    if (X.reason) return refuse(ID, X.reason, { field: 'x' });
    if (Y.reason) return refuse(ID, Y.reason, { field: 'y' });
    if (X.values.length !== Y.values.length) return refuse(ID, 'lengths_differ');
    if (X.values.length > 1e5) return refuse(ID, 'too_large');
    if (scale === 'log' && X.values.some(v => !(v > 0))) return refuse(ID, 'values_not_positive', { field: 'x' });
    const u = scale === 'log' ? X.values.map(Math.log10) : X.values, y = Y.values, n = u.length;
    let mu = 0, my = 0; for (let i = 0; i < n; i++) { mu += u[i]; my += y[i]; } mu /= n; my /= n;
    let suu = 0, suy = 0, syy = 0; for (let i = 0; i < n; i++) { suu += (u[i] - mu) ** 2; suy += (u[i] - mu) * (y[i] - my); syy += (y[i] - my) ** 2; }
    if (!(suu > 0)) return refuse(ID, 'no_spread', { field: 'x' });
    const b = suy / suu, a = my - b * mu;
    let rss = 0; for (let i = 0; i < n; i++) rss += (y[i] - a - b * u[i]) ** 2;
    if (!(Math.abs(b) > 0) || Math.abs(b) * Math.sqrt(suu) <= 1e-12 * Math.sqrt(syy + rss)) return refuse(ID, 'slope_zero');
    const df = n - 2, s = Math.sqrt(rss / df), t = dist.tInv(1 - (1 - level) / 2, df);
    const U = q.unknowns === undefined ? [] : q.unknowns;
    if (!isList(U)) return refuse(ID, 'bad_unknown', { index: 0 });
    if (U.length > 1e4) return refuse(ID, 'too_large');
    let total = 0;
    const xr = [minOf(X.values), maxOf(X.values)];
    const back = v => (scale === 'log' ? 10 ** v : v);
    const out = [];
    for (const [i, w] of Array.from(U).entries()) {
      const vals = fin(w) ? [w] : plain(w) ? numbers(w.values).values : null;
      if (!vals || (plain(w) && w.name !== undefined && !(typeof w.name === 'string' || fin(w.name)))) return refuse(ID, 'bad_unknown', { index: i });
      total += vals.length;
      if (total > 1e5) return refuse(ID, 'too_large');
      const m = vals.length, y0 = vals.reduce((p, v) => p + v, 0) / m, u0 = (y0 - a) / b;
      const g = t * t * s * s / (b * b * suu);
      let interval = null;
      const flags = [];
      if (g < 1) {
        const half = (t * s / Math.abs(b)) * Math.sqrt((u0 - mu) ** 2 / suu + (1 - g) * (1 / m + 1 / n));
        const c = mu + (u0 - mu) / (1 - g);
        interval = [back(c - half / (1 - g)), back(c + half / (1 - g))];
      } else flags.push('interval_unbounded');
      const est = back(u0);
      if (est < xr[0] || est > xr[1]) flags.push('outside_standards');
      if (est < 0) flags.push('below_zero');
      out.push({ ...(plain(w) && w.name !== undefined ? { name: w.name } : {}), m, meanResponse: y0, estimate: est, interval, flags });
    }
    return { ok: true, analysis: ID, scale, n, intercept: a, slope: b, residualSd: s, df, rSquared: 1 - rss / syy, level, unknowns: out, warnings: [] };
  }
  return { cfuCount, odCalibration };
}
