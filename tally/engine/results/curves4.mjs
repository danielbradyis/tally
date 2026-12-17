// Tally engine, results: statistics batch 4 (8 Dec 2026), curves. MIT, Copyright (c) 2026 Daniel Brady.
// The fitting is the existing nonlinear least squares (../nls/nls.mjs) through the named forms (../nls/forms.mjs); this
// file names the binding parameters, works out the derived quantities and adds the closed-form Schild regression and the
// two checks of a fitted curve. Intervals are Wald t intervals (estimate +- t SE on the residual df), as Prism reports;
// profile limits stay available from nls.profile on the fit.
//
//   binding_saturation   (10.6)  { x: concentrations >= 0, y }; option model 'specific' (default; Bmax x / (Kd + x), the
//                                 models.mjs MM curve) or 'total' (+ NS x, the BINDTOTAL form); option level.
//   binding_competitive  (10.6)  { x: log10 competitor concentrations, y, radioligand, kd } (radioligand and kd optional,
//                                 together): one site, Hill slope -1 (COMPETE1); Ki by Cheng and Prusoff (1973),
//                                 Ki = IC50 / (1 + [L] / Kd), [L] and Kd taken as known (their own error not carried).
//   binding_association  (10.6)  { x: times >= 0, y, ligand, koff } (ligand and koff optional, together):
//                                 Y = Ymax (1 - exp(-kob t)) (the RISE curve); kon = (kob - koff) / [L], Kd = koff / kon
//                                 (SE of Kd by the delta method from kob; koff and [L] taken as known).
//   binding_dissociation (10.6)  { x: times >= 0, y }: Y = (Y0 - NS) exp(-koff t) + NS (the EXP3 curve c + a exp(k t),
//                                 koff = -k, NS = c, Y0 = a + c); half-life ln 2 / koff.
//   schild               (10.7)  { antagonist: concentrations > 0, doseRatio } or { antagonist, ec50, control } (dose
//                                 ratio = ec50 / control EC50): least squares of log10(DR - 1) on log10[B] (Arunlakshana
//                                 and Schild 1959); pA2 = intercept / slope, the t test of slope 1, and pKB with the
//                                 slope held at 1 (mean of log10(DR - 1) - log10[B]); option level.
//   von_bertalanffy      (10.18) { x: ages, y: lengths }: the VONB form; option level.
//   curve_residual_tests (10.11) { form, x, y }: the curve fitted by forms.fit, then (information only) the runs test of
//                                 the signs of the residuals in the order of x (Wald and Wolfowitz 1940; exact P of so few
//                                 runs or fewer, residuals of exactly 0 left out) and the replicates test (lack of fit
//                                 against pure error when some x are repeated: F = (SSlof / (k - p)) / (SSpe / (n - k)),
//                                 k distinct x, p parameters).
// Never throws; a refusal is { ok: false, analysis, reason }; no NaN or Infinity in a success.
import { MODELS, PLATEAU } from '../nls/models.mjs';
import { runsP } from './moses.mjs';
import { refuse, fin, plain, numbers, allFinite, MAX_SIZE } from './sbkit.mjs';

const LEVEL = o => (o.level === undefined ? 0.95 : o.level);
const goodLevel = v => fin(v) && v > 0 && v < 1;
const noCurve = (analysis, r) => refuse(analysis, 'fit_failed', { detail: String(r.reason || 'failed') + (r.detail !== undefined ? ': ' + String(typeof r.detail === 'object' ? JSON.stringify(r.detail) : r.detail).slice(0, 200) : '') });

export function createCurves4({ forms, dist }) {
  const tq = (level, df) => dist.tInv(1 - (1 - level) / 2, df);
  // x and y as two lists of the same length, each value a finite number
  function xy(analysis, q, more = {}) {
    if (!plain(q)) return { bad: refuse(analysis, 'data_missing') };
    const X = numbers(q.x), Y = numbers(q.y);
    if (X.reason) return { bad: refuse(analysis, X.reason, { field: 'x' }) };
    if (Y.reason) return { bad: refuse(analysis, Y.reason, { field: 'y' }) };
    if (X.values.length !== Y.values.length) return { bad: refuse(analysis, 'lengths_differ') };
    if (more.nonNegative && X.values.some(v => v < 0)) return { bad: refuse(analysis, 'x_negative') };
    return { x: X.values, y: Y.values };
  }
  function options(analysis, opt, allowed) {
    if (opt != null && !plain(opt)) return { bad: refuse(analysis, 'bad_option') };
    const o = opt || {};
    for (const k of Object.keys(o)) if (!allowed.includes(k)) return { bad: refuse(analysis, 'option_not_taken', { option: k }) };
    if (!goodLevel(LEVEL(o))) return { bad: refuse(analysis, 'bad_option', { option: 'level' }) };
    return { o, level: LEVEL(o) };
  }
  // fit one form, rename its parameters; -> { r, est, se, cov (by new name), intervals } or { bad }
  function fitNamed(analysis, form, x, y, level, rename = {}) {
    const r = forms.fit(form, x, y, { level });
    if (!r.ok) return { bad: noCurve(analysis, r) };
    const nm = k => rename[k] || k, est = {}, se = {}, intervals = {}, t = tq(level, r.df);
    for (const k of r.parameters) { est[nm(k)] = r.estimates[k]; se[nm(k)] = r.se[k]; intervals[nm(k)] = { lower: r.estimates[k] - t * r.se[k], upper: r.estimates[k] + t * r.se[k] }; }
    const covNames = (r.fit && r.fit.covNames) || r.parameters, C = (r.fit && r.fit.cov) || r.cov;
    const cov = (a, b) => C[covNames.indexOf(a)][covNames.indexOf(b)];
    return { r, est, se, intervals, t, cov };
  }
  const base = (analysis, f, level, extra) => ({ ok: true, analysis, ...extra, estimates: f.est, se: f.se, intervals: f.intervals, level,
    n: f.r.n, df: f.r.df, rss: f.r.rss, sigma: f.r.sigma, equation: f.r.equation, warnings: f.r.warnings.slice() });
  const finish = res => { const bad = []; const walk = (v, p) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(p); else if (Array.isArray(v)) v.forEach((u, i) => walk(u, p + '.' + i)); else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], p + '.' + k); }; walk(res, 'result');
    return bad.length ? refuse(res.analysis, 'estimate_not_finite', { at: bad[0] }) : res; };
  const known = (analysis, q, a, b) => {   // two optional positive numbers given together
    const has = k => q[k] !== undefined && q[k] !== null;
    if (!has(a) && !has(b)) return { none: true };
    if (!has(a) || !has(b)) return { bad: refuse(analysis, a + '_and_' + b + '_needed') };
    for (const k of [a, b]) if (!fin(q[k]) || !(q[k] > 0) || q[k] > MAX_SIZE) return { bad: refuse(analysis, 'bad_value', { field: k }) };
    return { [a]: q[a], [b]: q[b] };
  };

  function bindingSaturation(q, opt) {
    const A = 'binding_saturation', O = options(A, opt, ['model', 'level']);
    if (O.bad) return O.bad;
    const model = O.o.model === undefined ? 'specific' : O.o.model;
    if (model !== 'specific' && model !== 'total') return refuse(A, 'bad_option', { option: 'model' });
    const d = xy(A, q, { nonNegative: true });
    if (d.bad) return d.bad;
    const f = model === 'specific' ? fitNamed(A, 'MM', d.x, d.y, O.level, { Vm: 'Bmax', K: 'Kd' }) : fitNamed(A, 'BINDTOTAL', d.x, d.y, O.level);
    if (f.bad) return f.bad;
    return finish({ ...base(A, f, O.level, { model }), equation: model === 'specific' ? 'y = Bmax x / (Kd + x)' : f.r.equation });
  }

  function bindingCompetitive(q, opt) {
    const A = 'binding_competitive', O = options(A, opt, ['level']);
    if (O.bad) return O.bad;
    const d = xy(A, q);
    if (d.bad) return d.bad;
    const K = known(A, q, 'radioligand', 'kd');
    if (K.bad) return K.bad;
    const f = fitNamed(A, 'COMPETE1', d.x, d.y, O.level);
    if (f.bad) return f.bad;
    const L = f.est.logIC50, iv = f.intervals.logIC50, out = { ...base(A, f, O.level, {}), IC50: 10 ** L, IC50Interval: { lower: 10 ** iv.lower, upper: 10 ** iv.upper } };
    if (K.none) Object.assign(out, { logKi: null, Ki: null, KiInterval: null });
    else {
      const shift = Math.log10(1 + K.radioligand / K.kd), lk = L - shift;
      Object.assign(out, { logKi: lk, seLogKi: f.se.logIC50, logKiInterval: { lower: iv.lower - shift, upper: iv.upper - shift }, Ki: 10 ** lk,
        KiInterval: { lower: 10 ** (iv.lower - shift), upper: 10 ** (iv.upper - shift) }, radioligand: K.radioligand, kd: K.kd });
    }
    return finish(out);
  }

  function bindingAssociation(q, opt) {
    const A = 'binding_association', O = options(A, opt, ['level']);
    if (O.bad) return O.bad;
    const d = xy(A, q, { nonNegative: true });
    if (d.bad) return d.bad;
    const K = known(A, q, 'ligand', 'koff');
    if (K.bad) return K.bad;
    const f = fitNamed(A, 'RISE', d.x, d.y, O.level, { A: 'Ymax', k: 'kob' });
    if (f.bad) return f.bad;
    const kob = f.est.kob, s = f.se.kob, out = { ...base(A, f, O.level, {}), equation: 'y = Ymax (1 - exp(-kob x))', halfTime: Math.LN2 / kob, seHalfTime: Math.LN2 * s / (kob * kob) };
    if (K.none) Object.assign(out, { kon: null, kd: null });
    else if (!(kob > K.koff)) { Object.assign(out, { kon: null, kd: null, ligand: K.ligand, koff: K.koff }); out.warnings.push('kob_not_above_koff'); }
    else {
      const kon = (kob - K.koff) / K.ligand, kd = K.koff / kon;
      Object.assign(out, { kon, seKon: s / K.ligand, kd, seKd: K.koff * K.ligand * s / ((kob - K.koff) ** 2), ligand: K.ligand, koff: K.koff });
    }
    return finish(out);
  }

  function bindingDissociation(q, opt) {
    const A = 'binding_dissociation', O = options(A, opt, ['level']);
    if (O.bad) return O.bad;
    const d = xy(A, q, { nonNegative: true });
    if (d.bad) return d.bad;
    const f = fitNamed(A, 'EXP3', d.x, d.y, O.level);
    if (f.bad) return f.bad;
    const { a, k, c } = f.est;
    if (!(k < 0) || !(a > 0)) return refuse(A, 'not_decaying', { k, amplitude: a });   // a falling curve only: koff > 0 and Y0 above NS
    const koff = -k, sk = f.se.k, Y0 = a + c, sY0 = Math.sqrt(Math.max(0, f.se.a ** 2 + f.se.c ** 2 + 2 * f.cov('a', 'c'))), t = f.t;
    const est = { Y0, NS: c, koff }, se = { Y0: sY0, NS: f.se.c, koff: sk };
    const intervals = Object.fromEntries(Object.keys(est).map(n => [n, { lower: est[n] - t * se[n], upper: est[n] + t * se[n] }]));
    return finish({ ...base(A, f, O.level, {}), equation: 'y = (Y0 - NS) exp(-koff x) + NS', estimates: est, se, intervals, halfLife: Math.LN2 / koff, seHalfLife: Math.LN2 * sk / (koff * koff) });
  }

  function vonBertalanffy(q, opt) {
    const A = 'von_bertalanffy', O = options(A, opt, ['level']);
    if (O.bad) return O.bad;
    const d = xy(A, q);
    if (d.bad) return d.bad;
    const f = fitNamed(A, 'VONB', d.x, d.y, O.level);
    if (f.bad) return f.bad;
    return finish(base(A, f, O.level, {}));
  }

  function schild(q, opt) {
    const A = 'schild', O = options(A, opt, ['level']);
    if (O.bad) return O.bad;
    if (!plain(q)) return refuse(A, 'data_missing');
    const B = numbers(q.antagonist, { min: 3 });
    if (B.reason) return refuse(A, B.reason, { field: 'antagonist' });
    let dr;
    if (q.doseRatio !== undefined) {
      if (q.ec50 !== undefined || q.control !== undefined) return refuse(A, 'dose_ratio_or_ec50_not_both');
      const D = numbers(q.doseRatio);
      if (D.reason) return refuse(A, D.reason, { field: 'doseRatio' });
      dr = D.values;
    } else {
      const E = numbers(q.ec50);
      if (E.reason) return refuse(A, E.reason, { field: 'ec50' });
      if (!fin(q.control) || !(q.control > 0) || q.control > MAX_SIZE) return refuse(A, 'bad_value', { field: 'control' });
      if (E.values.some(v => !(v > 0))) return refuse(A, 'ec50_not_positive');
      dr = E.values.map(v => v / q.control);
    }
    const b = B.values;
    if (dr.length !== b.length) return refuse(A, 'lengths_differ');
    if (b.some(v => !(v > 0))) return refuse(A, 'antagonist_not_positive');
    const row = dr.findIndex(v => !(v > 1));
    if (row >= 0) return refuse(A, 'dose_ratio_not_above_1', { row });
    const x = b.map(Math.log10), y = dr.map(v => Math.log10(v - 1)), n = x.length;
    if (!allFinite(y)) return refuse(A, 'dose_ratio_too_close_to_1');
    if (new Set(x).size < 2) return refuse(A, 'antagonist_constant');
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
    mx /= n; my /= n;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
    const slope = sxy / sxx, icpt = my - slope * mx, df = n - 2;
    let rss = 0;
    for (let i = 0; i < n; i++) rss += (y[i] - icpt - slope * x[i]) ** 2;
    const s2 = rss / df, seS = Math.sqrt(s2 / sxx), seI = Math.sqrt(s2 * (1 / n + mx * mx / sxx)), t = tq(O.level, df);
    const tOne = seS > 0 ? (slope - 1) / seS : null, pOne = tOne === null ? null : dist.fSf(tOne * tOne, 1, df);
    // slope held at 1: log10(DR - 1) = log10[B] + pKB, pKB = mean of the differences
    const dlt = y.map((v, i) => v - x[i]), pKB = dlt.reduce((s, v) => s + v, 0) / n;
    const sdD = n > 1 ? Math.sqrt(dlt.reduce((s, v) => s + (v - pKB) ** 2, 0) / (n - 1)) : 0, seP = sdD / Math.sqrt(n), t1 = tq(O.level, n - 1);
    const warnings = [];
    if (pOne !== null && pOne < 1 - O.level) warnings.push('slope_differs_from_1');
    return finish({ ok: true, analysis: A, n, df, level: O.level, slope, seSlope: seS, slopeInterval: { lower: slope - t * seS, upper: slope + t * seS },
      intercept: icpt, seIntercept: seI, pA2: slope !== 0 ? icpt / slope : null, KB: slope !== 0 ? 10 ** (-icpt / slope) : null,
      slopeOneTest: { t: tOne, df, p: pOne }, pKB, sePKB: seP, pKBInterval: { lower: pKB - t1 * seP, upper: pKB + t1 * seP }, rss,
      points: x.map((v, i) => ({ logAntagonist: v, logDoseRatioMinus1: y[i] })), warnings });
  }

  function curveResidualTests(q, opt) {
    const A = 'curve_residual_tests', O = options(A, opt, ['level']);
    if (O.bad) return O.bad;
    if (!plain(q)) return refuse(A, 'data_missing');
    if (typeof q.form !== 'string') return refuse(A, 'form_missing');
    const d = xy(A, q);
    if (d.bad) return d.bad;
    const r = forms.fit(q.form, d.x, d.y, { level: O.level });
    if (!r.ok) return r.reason === 'unknown-form' ? refuse(A, 'unknown_form') : noCurve(A, r);
    const model = Object.hasOwn(MODELS, q.form) ? MODELS[q.form] : PLATEAU[q.form], th = r.parameters.map(k => r.estimates[k]), g = new Array(th.length);
    const res = d.x.map((v, i) => d.y[i] - model.f(v, th, g));
    if (!allFinite(res)) return refuse(A, 'estimate_not_finite');
    // runs of the signs in the order of x (ties keep the order given)
    const order = d.x.map((_, i) => i).sort((i, j) => d.x[i] - d.x[j] || i - j), signs = [];
    for (const i of order) if (res[i] !== 0) signs.push(res[i] > 0 ? 1 : -1);
    const pos = signs.filter(s => s > 0).length, neg = signs.length - pos;
    let runs = null;
    if (pos > 0 && neg > 0) {
      let R = 1;
      for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) R++;
      runs = { runs: R, positive: pos, negative: neg, zero: res.length - signs.length, expected: 1 + 2 * pos * neg / (pos + neg), p: runsP(R, pos, neg) };
    }
    // replicates test
    const groups = new Map();
    d.x.forEach((v, i) => { if (!groups.has(v)) groups.set(v, []); groups.get(v).push(d.y[i]); });
    const k = groups.size, n = d.x.length, p = r.parameters.length;
    let replicates = null, ssPe = 0;
    for (const ys of groups.values()) { const m = ys.reduce((s, v) => s + v, 0) / ys.length; for (const v of ys) ssPe += (v - m) ** 2; }
    const dfPe = n - k, dfLof = k - p;
    if (dfPe >= 1 && dfLof >= 1 && ssPe > 0) {
      const ssLof = Math.max(0, r.rss - ssPe), F = (ssLof / dfLof) / (ssPe / dfPe);
      replicates = { ssLackOfFit: ssLof, dfLackOfFit: dfLof, ssPureError: ssPe, dfPureError: dfPe, F, p: dist.fSf(F, dfLof, dfPe) };
    }
    const warnings = r.warnings.slice();
    if (!runs) warnings.push('runs_test_needs_both_signs');
    if (!replicates) warnings.push(dfPe < 1 ? 'replicates_test_needs_repeated_x' : dfLof < 1 ? 'replicates_test_needs_more_x_than_parameters' : 'replicates_test_no_pure_error');
    return finish({ ok: true, analysis: A, form: q.form, equation: r.equation, estimates: r.estimates, se: r.se, n: r.n, df: r.df, rss: r.rss, level: O.level,
      residuals: res, runs, replicates, information: true, warnings });
  }

  return Object.freeze({ bindingSaturation, bindingCompetitive, bindingAssociation, bindingDissociation, vonBertalanffy, schild, curveResidualTests });
}
