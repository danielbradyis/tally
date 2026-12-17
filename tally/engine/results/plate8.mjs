// Tally engine, results: plate normalisation and interpolation from a standard curve with LLOQ and ULOQ flags (catalogue
// row 11.1), and the B-score (row 11.3).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only.
//
// plateNormalise({ wells: [{ plate, value, role }] }, { summary })
//   role 'control' (the 100% signal: untreated or vehicle), 'blank' (the 0% signal; optional, 0 when a plate has none) or
//   'sample'. Per plate: percent = 100 (value - blank) / (control - blank), control and blank the mean (default) or
//   median (summary: 'median') of that plate's wells of the role. Every well gets its percent, controls included.
// standardCurve({ x, y, unknowns }, { model, level, lloq, uloq, responseError })
//   The standards are fitted by the four- or five-parameter log-logistic curve of ../nls (model 'LL4', default, or
//   'LL5'; y = c + (d - c) / (1 + exp(b (ln x - ln e)))^f). Each unknown (a number, or { name, values } with replicate
//   responses whose mean is used) is read back: ln x0 = ln e + ln(((d - c) / (y0 - c))^(1/f) - 1) / b. Its standard
//   error on ln x0 by the delta method: the gradient of ln x0 in the parameters (implicit differentiation of the curve)
//   with the fit's covariance, plus, unless responseError is false, (d ln x0 / d y0)^2 sigma^2 / m for the mean of m
//   replicate responses. Limits exp(ln x0 -/+ t se), t on the fit's residual df, so they stay positive.
//   Flags: outside_curve (the response is not between the two plateaus: no value), below_lloq and above_uloq (the
//   value is kept and flagged). LLOQ and ULOQ are the options when given, else the lowest and highest standard
//   concentration above 0 (limitsFrom says which).
// bScore({ wells: [{ plate, row, column, value }] }, { maxIterations, tolerance, scale })
//   Brideau et al. (2003) J Biomol Screen 8:634-647: per plate, Tukey's two-way median polish of the row x column grid
//   (rows first; at most maxIterations, default 10, sweeps; stops when the sum of absolute residuals changes by less than
//   tolerance, default 0.01, of itself, as Tukey's and R's medpolish), then B = residual / MAD of the plate's residuals,
//   MAD = median |r - median r| (scale 'mad', the paper's) or 1.4826 times it (scale 'mad_normal'). Empty wells are left
//   out of the medians.
// Reference: test/refs-sb8.json (NumPy closed forms and median polish; SciPy curve_fit with a numerical delta method).
// Refusals { ok: false, analysis, reason }: wells_missing, bad_well (index), too_many_wells, bad_plate, bad_summary,
// controls_missing (plate), controls_do_not_differ (plate); bad_standards, too_few_standards, too_many_values,
// unknowns_missing, bad_unknown (index), bad_model, bad_level, bad_limits, bad_response_error, fit_failed (why),
// curve_not_identifiable; well_repeated, plate_too_large, bad_iterations, bad_tolerance, bad_scale, no_spread (plate).
import { refuse, numbers, plain, isList, fin, mean, median, minOf, maxOf } from './sbkit.mjs';

const MAX_WELLS = 1e6, MAX_STANDARDS = 2000, MAX_UNKNOWNS = 1e5, MAX_SIDE = 256;
const badKey = v => !((typeof v === 'string' && v !== '' && v !== '__proto__') || fin(v));

export function createPlate8({ nls, dist }) {
  function plateNormalise(input, options = {}) {
    const ID = 'plate_normalise', o = plain(options) ? options : {}, q = plain(input) ? input : {};
    const summary = o.summary === undefined ? 'mean' : o.summary;
    if (summary !== 'mean' && summary !== 'median') return refuse(ID, 'bad_summary');
    if (!isList(q.wells) || !q.wells.length) return refuse(ID, 'wells_missing');
    if (q.wells.length > MAX_WELLS) return refuse(ID, 'too_many_wells', { limit: MAX_WELLS });
    const plates = new Map(), W = Array.from(q.wells);
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (!plain(w) || !fin(w.value) || !['control', 'blank', 'sample'].includes(w.role)) return refuse(ID, 'bad_well', { index: i });
      const p = w.plate === undefined ? 1 : w.plate;
      if (badKey(p)) return refuse(ID, 'bad_plate', { index: i });
      if (!plates.has(p)) plates.set(p, { control: [], blank: [] });
      if (w.role !== 'sample') plates.get(p)[w.role].push(w.value);
    }
    const S = summary === 'mean' ? mean : median, info = [];
    for (const [p, v] of plates) {
      if (!v.control.length) return refuse(ID, 'controls_missing', { plate: p });
      const c = S(v.control), b = v.blank.length ? S(v.blank) : 0;
      if (!(Math.abs(c - b) > 1e-12 * Math.max(Math.abs(c), Math.abs(b)))) return refuse(ID, 'controls_do_not_differ', { plate: p });
      v.c = c; v.b = b;
      info.push({ plate: p, control: c, blank: b, nControl: v.control.length, nBlank: v.blank.length, blankFrom: v.blank.length ? 'wells' : 'zero' });
    }
    const percent = W.map(w => { const v = plates.get(w.plate === undefined ? 1 : w.plate); return 100 * (w.value - v.b) / (v.c - v.b); });
    return { ok: true, analysis: ID, summary, plates: info, percent };
  }

  function standardCurve(input, options = {}) {
    const ID = 'standard_curve_interpolation', o = plain(options) ? options : {}, q = plain(input) ? input : {};
    const model = o.model === undefined ? 'LL4' : o.model;
    if (model !== 'LL4' && model !== 'LL5') return refuse(ID, 'bad_model');
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level >= 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const responseError = o.responseError === undefined ? true : o.responseError;
    if (typeof responseError !== 'boolean') return refuse(ID, 'bad_response_error');
    const X = numbers(q.x), Y = numbers(q.y);
    if (X.reason || Y.reason || X.values.length !== Y.values.length || X.values.some(v => v < 0)) return refuse(ID, 'bad_standards');
    const x = X.values, y = Y.values;
    if (x.length > MAX_STANDARDS) return refuse(ID, 'too_many_values', { limit: MAX_STANDARDS });
    const pos = x.filter(v => v > 0);
    if (new Set(x).size < (model === 'LL4' ? 5 : 6) || !pos.length) return refuse(ID, 'too_few_standards');
    for (const k of ['lloq', 'uloq']) if (o[k] !== undefined && !(fin(o[k]) && o[k] > 0)) return refuse(ID, 'bad_limits');
    const lloq = o.lloq === undefined ? minOf(pos) : o.lloq, uloq = o.uloq === undefined ? maxOf(pos) : o.uloq;
    if (!(lloq < uloq)) return refuse(ID, 'bad_limits');
    if (!isList(q.unknowns) || !q.unknowns.length) return refuse(ID, 'unknowns_missing');
    const U = Array.from(q.unknowns);
    if (U.length > MAX_UNKNOWNS) return refuse(ID, 'too_many_values', { limit: MAX_UNKNOWNS });
    const unk = [];
    let total = 0;
    for (let i = 0; i < U.length; i++) {
      const u = U[i];
      if (fin(u)) { unk.push({ name: String(i + 1), values: [u] }); total++; continue; }
      if (!plain(u) || (u.name !== undefined && typeof u.name !== 'string')) return refuse(ID, 'bad_unknown', { index: i });
      const v = numbers(u.values);
      if (v.reason) return refuse(ID, 'bad_unknown', { index: i, why: v.reason });
      total += v.values.length;
      if (total > 1e6) return refuse(ID, 'too_many_values', { limit: 1e6 });
      unk.push({ name: u.name === undefined ? String(i + 1) : u.name, values: v.values });
    }
    const f = nls.fit(model, x, y, { level });
    if (f.status === 'boundary') return refuse(ID, 'curve_not_identifiable');
    if (f.status !== 'ok') return refuse(ID, 'fit_failed', { why: f.reason });
    const th = f.theta, names = f.model.names, e = f.estimates.e, b = f.estimates.b, c = f.estimates.c, d = f.estimates.d;
    const ff = model === 'LL5' ? f.estimates.f : 1, ie = names.indexOf('e'), idx = f.covNames.map(nm => names.indexOf(nm));
    const t = dist.tInv((1 + level) / 2, f.df), g = new Array(names.length);
    const rows = unk.map(u => {
      const y0 = mean(u.values), m = u.values.length, base = { name: u.name, response: y0, replicates: m };
      const s = (y0 - c) / (d - c);
      if (!(s > 0 && s < 1)) return { ...base, estimate: null, flag: 'outside_curve' };
      const z = Math.pow(1 / s, 1 / ff) - 1;
      if (!(z > 0)) return { ...base, estimate: null, flag: 'outside_curve' };
      const lx = Math.log(e) + Math.log(z) / b, x0 = Math.exp(lx);
      if (!(x0 > 0) || !Number.isFinite(x0)) return { ...base, estimate: null, flag: 'outside_curve' };
      f.model.f(x0, th, g);
      const dfdl = -e * g[ie];   // d curve / d ln x
      if (!(Math.abs(dfdl) > 0)) return { ...base, estimate: null, flag: 'outside_curve' };
      const grad = idx.map(j => -g[j] / dfdl);
      let v = 0;
      for (let a = 0; a < idx.length; a++) for (let k = 0; k < idx.length; k++) v += grad[a] * f.cov[a][k] * grad[k];
      if (responseError) v += f.sigma * f.sigma / m / (dfdl * dfdl);
      const se = Math.sqrt(Math.max(0, v));
      const flag = x0 < lloq ? 'below_lloq' : x0 > uloq ? 'above_uloq' : null;
      return { ...base, estimate: x0, seLog: se, interval: [Math.exp(lx - t * se), Math.exp(lx + t * se)], flag };
    });
    const lim = v => (Number.isFinite(v) ? v : null);
    return { ok: true, analysis: ID, model, level, curve: { estimates: { ...f.estimates }, se: { ...f.se }, sigma: f.sigma, df: f.df, rss: f.rss, caution: f.caution || null },
      lloq, uloq, limitsFrom: o.lloq === undefined && o.uloq === undefined ? 'standards' : 'options', responseError,
      unknowns: rows.map(r => (r.interval ? { ...r, interval: r.interval.map(lim) } : r)) };
  }

  function bScore(input, options = {}) {
    const ID = 'b_score', o = plain(options) ? options : {}, q = plain(input) ? input : {};
    const maxIt = o.maxIterations === undefined ? 10 : o.maxIterations, tol = o.tolerance === undefined ? 0.01 : o.tolerance;
    if (!(Number.isInteger(maxIt) && maxIt >= 1 && maxIt <= 100)) return refuse(ID, 'bad_iterations');
    // work cap: wells x sweeps (each sweep sorts every row and column; code review of batch 8)
    if (isList(q.wells) && q.wells.length * maxIt > 5e6) return refuse(ID, 'too_large', { limit: 5e6 });
    if (!(fin(tol) && tol >= 0 && tol < 1)) return refuse(ID, 'bad_tolerance');
    const scale = o.scale === undefined ? 'mad' : o.scale;
    if (scale !== 'mad' && scale !== 'mad_normal') return refuse(ID, 'bad_scale');
    if (!isList(q.wells) || !q.wells.length) return refuse(ID, 'wells_missing');
    if (q.wells.length > MAX_WELLS) return refuse(ID, 'too_many_wells', { limit: MAX_WELLS });
    const W = Array.from(q.wells), plates = new Map();
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (!plain(w) || !fin(w.value) || !Number.isInteger(w.row) || !Number.isInteger(w.column) || w.row < 1 || w.column < 1) return refuse(ID, 'bad_well', { index: i });
      if (w.row > MAX_SIDE || w.column > MAX_SIDE) return refuse(ID, 'plate_too_large', { limit: MAX_SIDE });
      const p = w.plate === undefined ? 1 : w.plate;
      if (badKey(p)) return refuse(ID, 'bad_plate', { index: i });
      if (!plates.has(p)) plates.set(p, { idx: [], seen: new Set() });
      const P = plates.get(p), key = w.row * 1000 + w.column;
      if (P.seen.has(key)) return refuse(ID, 'well_repeated', { index: i });
      P.seen.add(key); P.idx.push(i);
    }
    const B = new Array(W.length), info = [], k = scale === 'mad' ? 1 : 1.4826;
    for (const [p, P] of plates) {
      const n = P.idx.length, R = P.idx.map(i => W[i].row - 1), C = P.idx.map(i => W[i].column - 1);
      const nr = maxOf(R) + 1, nc = maxOf(C) + 1, z = P.idx.map(i => W[i].value);
      const byRow = Array.from({ length: nr }, () => []), byCol = Array.from({ length: nc }, () => []);
      for (let j = 0; j < n; j++) { byRow[R[j]].push(j); byCol[C[j]].push(j); }
      const rEff = new Array(nr).fill(0), cEff = new Array(nc).fill(0);
      let overall = 0, old = 0, its = 0, converged = false;
      const medOr0 = a => (a.length ? median(a) : 0);
      for (let it = 1; it <= maxIt; it++) {
        its = it;
        for (let r = 0; r < nr; r++) { if (!byRow[r].length) continue; const d = median(byRow[r].map(j => z[j])); for (const j of byRow[r]) z[j] -= d; rEff[r] += d; }
        let d = medOr0(cEff); for (let c = 0; c < nc; c++) cEff[c] -= d; overall += d;
        for (let c = 0; c < nc; c++) { if (!byCol[c].length) continue; const e = median(byCol[c].map(j => z[j])); for (const j of byCol[c]) z[j] -= e; cEff[c] += e; }
        d = medOr0(rEff); for (let r = 0; r < nr; r++) rEff[r] -= d; overall += d;
        let s = 0; for (const v of z) s += Math.abs(v);
        converged = s === 0 || Math.abs(s - old) < tol * s;
        if (converged) break;
        old = s;
      }
      const mz = median(z), mad = k * median(z.map(v => Math.abs(v - mz)));
      if (!(mad > 0)) return refuse(ID, 'no_spread', { plate: p });
      P.idx.forEach((i, j) => { B[i] = z[j] / mad; });
      info.push({ plate: p, rows: nr, columns: nc, wells: n, overall, rowEffects: rEff, columnEffects: cEff, mad, iterations: its, converged });
    }
    return { ok: true, analysis: ID, scale, plates: info, bScore: B };
  }
  return { plateNormalise, standardCurve, bScore };
}
