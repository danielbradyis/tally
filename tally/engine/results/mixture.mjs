// Tally engine, results: mixture designs and Scheffe mixture models (catalogue row 3.14 a), and robust parameter design by
// mean and log-variance models with Taguchi signal-to-noise ratios on request (3.14 b).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Scheffe (1958, 1963) JRSS B (lattices, the
// canonical polynomials, the centroid design); Cornell (2002) Experiments with Mixtures, 3rd ed., chapters 2 and 4
// (pseudo-components, ANOVA of mixture models); Montgomery, Design and Analysis of Experiments, ch. 12 (robust design:
// mean and log-variance models; signal-to-noise ratios as Taguchi defined them). No code from mixexp or any package.
//
//   mixture_design(input): { q (2 to 12 components), design: 'lattice' (default) | 'centroid', degree (m of the {q, m}
//     lattice, 1 to 6, default 2), centroid (add the overall centroid to a lattice, default false), lower (lower bounds,
//     one per component, each >= 0, sum < 1; default none), names }
//     -> points (pseudo-components when lower is given) and proportions (real proportions x = L + (1 - sum L) z), runs.
//   mixture_fit(input, options): { x: { name: proportions }, y }; options model 'linear' | 'quadratic' (default) |
//     'special_cubic' | 'cubic', level. Rows must sum to 1 (to 1e-6). Scheffe polynomial without intercept; ANOVA about
//     the mean (model df p - 1), lack of fit against pure error when rows are repeated.
//   robust_parameter_design(input, options): { factors: { name: settings per inner-array run }, y: one list per run (the
//     outer-array or repeated responses, at least 2 each, equal length) }; options snr: 'none' (default) | 'larger' |
//     'smaller' | 'nominal', level. Per run: mean, variance, ln variance; main-effect models of the mean and of ln s^2.
//     A fit that leaves only rounding (zerotest.mjs) is refused, or its model is null, as no_residual_variation; the SN
//     model is null with snrReason 'all_responses_zero' (smaller) when a run is all zeros.
// Refusals { ok: false, analysis, reason }: see each function.
import { refuse, plain, isList, fin, sum } from './sbkit.mjs';
import { isConstant, ssIsZero, rssIsZero, sumSquares } from './zerotest.mjs';
import { ols, fRow, pureError, intIn, namesOk, numericColumns } from './doekit.mjs';

const MAX_POINTS = 5000;
const choose = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };

export function createMixture({ dist }) {
  function mixtureDesign(input) {
    const ID = 'mixture_design', q0 = plain(input) ? input : {};
    const q = intIn(q0.q, 2, 12, undefined);
    if (q === undefined) return refuse(ID, 'q_needed');
    if (q === null) return refuse(ID, 'bad_q');
    const design = q0.design === undefined ? 'lattice' : q0.design;
    if (design !== 'lattice' && design !== 'centroid') return refuse(ID, 'bad_design');
    const m = intIn(q0.degree, 1, 6, 2);
    if (m === null) return refuse(ID, 'bad_degree');
    if (q0.centroid !== undefined && typeof q0.centroid !== 'boolean') return refuse(ID, 'bad_centroid');
    const names = namesOk(q0.names, q, 'x');
    if (!names) return refuse(ID, 'bad_names');
    let lower = null;
    if (q0.lower !== undefined) {
      if (!isList(q0.lower) || q0.lower.length !== q || Array.from(q0.lower).some(v => !fin(v) || v < 0)) return refuse(ID, 'bad_lower');
      lower = Array.from(q0.lower);
      if (!(sum(lower) < 1 - 1e-9)) return refuse(ID, 'lower_bounds_sum_to_one_or_more');
    }
    const count = design === 'lattice' ? choose(q + m - 1, m) : 2 ** q - 1;
    if (count > MAX_POINTS) return refuse(ID, 'too_many_points', { max: MAX_POINTS });
    const pts = [];
    if (design === 'lattice') {
      const rec = (i, left, cur) => { if (i === q - 1) { pts.push([...cur, left / m]); return; } for (let a = left; a >= 0; a--) { cur.push(a / m); rec(i + 1, left - a, cur); cur.pop(); } };
      rec(0, m, []);
      if (q0.centroid === true && !pts.some(p => p.every(v => Math.abs(v - 1 / q) < 1e-12))) pts.push(new Array(q).fill(1 / q));
    } else {
      // by subset size, then in order of the components
      for (let s = 1; s <= q; s++) {
        const rec = (start, cur) => { if (cur.length === s) { const p = new Array(q).fill(0); for (const i of cur) p[i] = 1 / s; pts.push(p); return; }
          for (let i = start; i < q; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); } };
        rec(0, []);
      }
    }
    const L = lower ? sum(lower) : 0, props = lower ? pts.map(z => z.map((v, i) => lower[i] + (1 - L) * v)) : pts.map(z => z.slice());
    return { ok: true, analysis: ID, design, q, degree: design === 'lattice' ? m : null, names, runs: pts.length,
      pseudoComponents: lower !== null, lower, points: pts, proportions: props };
  }

  const MODELS = ['linear', 'quadratic', 'special_cubic', 'cubic'];
  function termsOf(q, names, model) {
    const t = names.map((n, i) => ({ name: n, f: r => r[i] }));
    if (model === 'linear') return t;
    for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) t.push({ name: names[i] + ':' + names[j], f: r => r[i] * r[j] });
    if (model === 'cubic') for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) t.push({ name: names[i] + ':' + names[j] + ':(' + names[i] + '-' + names[j] + ')', f: r => r[i] * r[j] * (r[i] - r[j]) });
    if (model === 'special_cubic' || model === 'cubic') for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) for (let k = j + 1; k < q; k++)
      t.push({ name: names[i] + ':' + names[j] + ':' + names[k], f: r => r[i] * r[j] * r[k] });
    return t;
  }
  function mixtureFit(input, options = {}) {
    const ID = 'mixture_fit', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const model = o.model === undefined ? 'quadratic' : o.model, level = o.level === undefined ? 0.95 : o.level;
    if (!MODELS.includes(model)) return refuse(ID, 'bad_model');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const C = numericColumns(q0.x, 'x', 12);
    if (C.reason) return refuse(ID, C.reason, { column: C.column });
    const q = C.names.length;
    if (q < 2) return refuse(ID, 'too_few_components');
    if (!isList(q0.y)) return refuse(ID, 'y_missing');
    const y = Array.from(q0.y);
    if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return refuse(ID, 'values_not_numbers', { column: 'y' });
    if (y.length !== C.n) return refuse(ID, 'lengths_differ');
    if (y.length > 100000) return refuse(ID, 'too_many_rows', { max: 100000 });
    const rows = y.map((_, i) => C.cols.map(c => c[i]));
    if (rows.some(r => r.some(v => v < -1e-9) || Math.abs(sum(r) - 1) > 1e-6)) return refuse(ID, 'rows_not_proportions');
    const terms = termsOf(q, C.names, model), n = y.length, p = terms.length;
    if (n <= p) return refuse(ID, 'too_few_runs', { needed: p + 1 });
    const X = rows.map(r => terms.map(t => t.f(r)));
    const f = ols(X, y, terms.map(t => t.name), dist, level);
    if (!f) return refuse(ID, 'design_does_not_support_model');
    const ym = sum(y) / n; let sst = 0; for (const v of y) sst += (v - ym) ** 2;
    if (rssIsZero(f.rss, sst, sumSquares(y))) return refuse(ID, 'no_residual_variation');   // relative test (zerotest.mjs)
    const ssm = sst - f.rss, mse = f.sigma2;
    const anova = [fRow('model', ssm, p - 1, mse, f.df, dist), { source: 'residual', df: f.df, ss: f.rss, ms: mse }];
    const pe = pureError(rows, y);
    if (pe.df > 0 && f.df - pe.df > 0) {
      const lof = f.rss - pe.ss, mpe = pe.ss / pe.df;
      anova.push(fRow('lack_of_fit', lof, f.df - pe.df, mpe, pe.df, dist), { source: 'pure_error', df: pe.df, ss: pe.ss, ms: mpe });
    }
    anova.push({ source: 'total', df: n - 1, ss: sst });
    return { ok: true, analysis: ID, model, n, p, components: C.names, coefficients: f.table, anova,
      rSquared: sst > 0 ? 1 - f.rss / sst : null, adjRSquared: sst > 0 ? 1 - (f.rss / f.df) / (sst / (n - 1)) : null, sigma: Math.sqrt(mse),
      fitted: f.fitted, residuals: f.residuals };
  }

  const SNR = ['none', 'larger', 'smaller', 'nominal'];
  function robustParameterDesign(input, options = {}) {
    const ID = 'robust_parameter_design', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const snr = o.snr === undefined ? 'none' : o.snr, level = o.level === undefined ? 0.95 : o.level;
    if (!SNR.includes(snr)) return refuse(ID, 'bad_snr');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const C = numericColumns(q0.factors, 'factors', 30);
    if (C.reason) return refuse(ID, C.reason, { column: C.column });
    if (!isList(q0.y) || q0.y.length !== C.n) return refuse(ID, 'y_needs_one_list_per_run');
    const Y = Array.from(q0.y, r => (isList(r) ? Array.from(r) : null));
    if (Y.some(r => r === null)) return refuse(ID, 'y_needs_one_list_per_run');
    const r = Y[0].length;
    if (r < 2) return refuse(ID, 'too_few_responses_per_run', { min: 2 });
    if (Y.some(a => a.length !== r)) return refuse(ID, 'responses_per_run_differ');
    if (Y.some(a => a.some(v => !fin(v) || Math.abs(v) > 1e75))) return refuse(ID, 'values_not_numbers', { column: 'y' });
    if (C.n * r > 200000) return refuse(ID, 'too_many_values', { max: 200000 });
    const n = C.n, k = C.names.length;
    if (n <= k + 1) return refuse(ID, 'too_few_runs', { needed: k + 2 });
    // relative test (zerotest.mjs): a run whose spread is only rounding has none
    const runs = Y.map(a => { const m = sum(a) / r; let s = 0; for (const v of a) s += (v - m) ** 2; const v2 = isConstant(a) || ssIsZero(s, a) ? 0 : s / (r - 1);
      const row = { mean: m, variance: v2, lnVariance: v2 > 0 ? Math.log(v2) : null };
      if (snr === 'larger') row.snr = a.every(v => v !== 0) ? -10 * Math.log10(sum(a.map(v => 1 / (v * v))) / r) : null;
      if (snr === 'smaller') row.snr = -10 * Math.log10(sum(a.map(v => v * v)) / r);
      if (snr === 'nominal') row.snr = v2 > 0 ? 10 * Math.log10(m * m / v2) : null;
      if (row.snr !== undefined && !fin(row.snr)) row.snr = null;
      return row; });
    const X = Array.from({ length: n }, (_, i) => [1, ...C.cols.map(c => c[i])]), names = ['(Intercept)', ...C.names];
    const fm = ols(X, runs.map(u => u.mean), names, dist, level);
    if (!fm) return refuse(ID, 'factors_confounded');
    const tssOf = v => { const m = sum(v) / v.length; let s = 0; for (const x of v) s += (x - m) ** 2; return s; };
    if (rssIsZero(fm.rss, tssOf(runs.map(u => u.mean)), sumSquares(runs.map(u => u.mean)))) return refuse(ID, 'no_residual_variation');
    const out = { ok: true, analysis: ID, runs: n, responsesPerRun: r, factors: C.names, perRun: runs, meanModel: { coefficients: fm.table, sigma: Math.sqrt(fm.sigma2), df: fm.df } };
    if (runs.every(u => u.lnVariance !== null)) {
      const fv = ols(X, runs.map(u => u.lnVariance), names, dist, level);
      if (rssIsZero(fv.rss, tssOf(runs.map(u => u.lnVariance)), sumSquares(runs.map(u => u.lnVariance)))) { out.lnVarianceModel = null; out.lnVarianceReason = 'no_residual_variation'; }
      else out.lnVarianceModel = { coefficients: fv.table, sigma: Math.sqrt(fv.sigma2), df: fv.df };
    } else { out.lnVarianceModel = null; out.lnVarianceReason = 'a_run_has_no_spread'; }
    if (snr !== 'none') {
      if (runs.every(u => u.snr !== null && fin(u.snr))) {
        const sv = runs.map(u => u.snr), fs = ols(X, sv, names, dist, level);
        if (rssIsZero(fs.rss, tssOf(sv), sumSquares(sv))) { out.snrModel = null; out.snrReason = 'no_residual_variation'; }
        else out.snrModel = { kind: snr, coefficients: fs.table, sigma: Math.sqrt(fs.sigma2), df: fs.df };
      } else { out.snrModel = null; out.snrReason = snr === 'larger' ? 'a_response_is_zero' : snr === 'smaller' ? 'all_responses_zero' : 'a_run_has_no_spread'; }
    }
    return out;
  }
  return { mixtureDesign, mixtureFit, robustParameterDesign };
}
