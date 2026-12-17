// Tally engine, results: prediction model performance pack (catalogue row 13.15): discrimination and calibration of
// predicted risks against observed binary outcomes.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from DeLong, DeLong and Clarke-Pearson (1988) Biometrics 44:837-845
// (the c-statistic's variance, by the placement values of Sun and Xu 2014), Brier (1950), Cox (1958) and Van Calster et al.
// (2016) J Clin Epidemiol 74:167-176 (calibration in the large and the calibration slope), Steyerberg (2019) chapter 15;
// formulas only.
//   c-statistic: the probability that a random event has a higher risk than a random non-event (ties count one half), with
//   DeLong's standard error and a normal interval on the c scale (pROC's default), clipped to [0, 1].
//   Brier score mean (p - y)^2, and the scaled Brier 1 - Brier / (ybar (1 - ybar)).
//   Calibration in the large: the intercept a of logit P(y) = a + offset(logit p) (0 when calibrated in the large), with its
//   interval; observed / expected = sum y / sum p.
//   Calibration slope: b of logit P(y) = a + b logit p (1 when the spread of the risks is right; below 1: too extreme).
//   Both logistic fits by Newton-Raphson written here (two parameters; the GLM took 30 s at 1e6 rows), Wald intervals. Groups for a calibration plot: the rows sorted by risk
//   and cut into `groups` (default 10, or the number of rows when fewer) of near-equal size (rows with equal risk kept together), each with n, mean
//   predicted risk and observed proportion.
//   createPredPerf({ dist }).predictionPerformance({ outcome, risk }, { level, groups })
// smoothCalibration (statistics batch 23, 9 Dec 2026; option knots 3, 4 (default) or 5): a logistic regression of the
//   outcome on a restricted cubic spline of logit risk (Harrell's basis, knots at his default quantiles of logit risk:
//   3 knots .10 .50 .90, 4 .05 .35 .65 .95, 5 .05 .275 .5 .725 .95, type-7 quantiles) gives each row's calibrated risk;
//   ICI = mean |calibrated - predicted|, E50 its median, E90 its 90th percentile, Emax its largest (Austin and Steyerberg
//   2019 Stat Med 38:4051; the spline curve of Austin, Harrell and van Klaveren 2020 Stat Med 39:2714 in place of loess,
//   which has no unique definition across programs); 50 points of the curve between the smallest and largest risk. When
//   the knots are not distinct or the fit separates: { reason } (too_few_distinct_risks_for_knots, separation,
//   not_converged, collinear) in place of the numbers; the rest of the result stands.
// createPredValidation({ makeRng }).predictionValidation({ outcome, predictors: { name: list } }, { B, seed })   (batch 23)
//   Bootstrap internal validation (Harrell, Lee and Mark 1996 Stat Med 15:361; Harrell 2015 section 5.3.5; Steyerberg
//   2019 ch. 17): the model is a logistic regression on every predictor given (no selection; columns standardised
//   inside). Apparent performance on the rows; then B resamples (default 200, 20 to 2000) of n rows drawn with
//   replacement by rng.below(n) from the seeded generator (seed default 1; xoshiro128**, ../resampling/rng.mjs), the model
//   refitted on each, its performance on the resample minus its performance on the original rows = that resample's
//   optimism; corrected = apparent - mean optimism. Measures: C statistic (ties one half), calibration slope and
//   intercept (logistic recalibration logit P(y) = a + b lp, fitted jointly), Brier score. A resample with one outcome
//   only, or whose fit separates (a standardised coefficient beyond 30) or fails, is left out and counted (failed);
//   fewer than B / 2 used refuses (bootstrap_fits_failed). Work cap before any fit: B x rows x (10 columns^2 + 400) <= 4e8
//   (too_large). Refusals { ok: false, analysis: 'prediction_validation', reason }: input_missing, (column reasons with
//   column), outcome_not_0_or_1, one_outcome_only, too_few_events (rows below 10 x (predictors + 1) or fewer than 5 of
//   either outcome), constant_column (column), collinear, separation, not_converged, bad_B, bad_seed, too_large,
//   bootstrap_fits_failed. Reference: test/refs-sb23.json (the generator written again in Python from Blackman and Vigna's
//   description, statsmodels Logit and GLM, scikit-learn roc_auc_score).
// Refusals { ok: false, analysis: 'prediction_performance', reason }: input_missing, (column reasons with column),
// lengths_differ, outcome_not_0_or_1, risk_not_probability (each risk strictly between 0 and 1), one_outcome_only (no
// events or no non-events), bad_level, bad_knots, bad_groups (whole number 2 to 100, at most the rows), too_large (more than 1e6 rows),
// fit_not_converged (with part), separation (with part).
import { refuse, isList } from './sbkit.mjs';
import { column, levelOf, goodLevel, namedColumns, invert } from './regkit.mjs';
import { nearConstant } from './zerotest.mjs';
import { createRng, GENERATOR } from '../resampling/rng.mjs';

const ID = 'prediction_performance';
// midranks of a list (1-based)
function midranks(a) {
  const idx = Array.from(a.keys()).sort((i, j) => a[i] - a[j]), r = new Float64Array(a.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && a[idx[j + 1]] === a[idx[i]]) j++; for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2 + 1; i = j + 1; }
  return r;
}

export function createPredPerf({ dist }) {
  function predictionPerformance(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' ? options : {};
    if (!q || q.outcome === undefined || q.risk === undefined) return refuse(ID, 'input_missing');
    const level = levelOf(o);
    if (!goodLevel(level)) return refuse(ID, 'bad_level');
    const Y = column(q.outcome, 'outcome');
    if (Y.reason) return refuse(ID, Y.reason, { column: 'outcome' });
    const n = Y.values.length;
    if (n > 1e6) return refuse(ID, 'too_large');
    const P = column(q.risk, 'risk', n);
    if (P.reason) return refuse(ID, P.reason, { column: 'risk' });
    const y = Y.values, p = P.values;
    if (y.some(v => v !== 0 && v !== 1)) return refuse(ID, 'outcome_not_0_or_1');
    if (p.some(v => !(v > 0 && v < 1))) return refuse(ID, 'risk_not_probability');
    const knots = o.knots === undefined ? 4 : o.knots;
    if (![3, 4, 5].includes(knots)) return refuse(ID, 'bad_knots');
    const G = o.groups === undefined ? Math.min(10, n) : o.groups;   // default never more groups than rows (science review of batch 11)
    if (!(Number.isInteger(G) && G >= 2 && G <= 100 && G <= n)) return refuse(ID, 'bad_groups');
    let m = 0; for (const v of y) m += v;
    const nn = n - m;
    if (m === 0 || nn === 0) return refuse(ID, 'one_outcome_only');
    const z = -dist.normInv((1 - level) / 2);
    // c-statistic and DeLong's variance from placement values
    const all = midranks(p), cases = [], ctrls = [];
    for (let i = 0; i < n; i++) (y[i] ? cases : ctrls).push(i);
    const rc = midranks(cases.map(i => p[i])), rn = midranks(ctrls.map(i => p[i]));
    const V10 = cases.map((i, a) => (all[i] - rc[a]) / nn), V01 = ctrls.map((i, a) => 1 - (all[i] - rn[a]) / m);
    let c = 0; for (const v of V10) c += v; c /= m;
    const svar = (a, mu) => { let s = 0; for (const v of a) s += (v - mu) ** 2; return a.length > 1 ? s / (a.length - 1) : 0; };
    const seC = Math.sqrt(svar(V10, c) / m + svar(V01, c) / nn);
    // Brier
    let brier = 0, ybar = m / n, sp = 0;
    for (let i = 0; i < n; i++) { brier += (p[i] - y[i]) ** 2; sp += p[i]; }
    brier /= n;
    // logistic recalibration: Newton-Raphson from 0 (the log-likelihood is concave), converged when the Newton decrement is
    // below 1e-20, at most 50 steps; a coefficient beyond 50 in size is refused as separation
    const lp = p.map(v => Math.log(v / (1 - v)));
    const fit = (slope, part) => {
      const k = slope ? 2 : 1; let b = [0, 0];
      for (let it = 0; it < 50; it++) {
        let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
        for (let i = 0; i < n; i++) {
          const eta = slope ? b[0] + b[1] * lp[i] : b[0] + lp[i], mu = 1 / (1 + Math.exp(-eta)), w = mu * (1 - mu), r = y[i] - mu;
          g0 += r; h00 += w; if (slope) { g1 += r * lp[i]; h01 += w * lp[i]; h11 += w * lp[i] * lp[i]; }
        }
        let s0, s1 = 0, V;
        if (slope) { const det = h00 * h11 - h01 * h01; if (!(det > 0)) return { no: refuse(ID, 'separation', { part }) };
          V = [[h11 / det, -h01 / det], [-h01 / det, h00 / det]]; s0 = V[0][0] * g0 + V[0][1] * g1; s1 = V[1][0] * g0 + V[1][1] * g1; }
        else { if (!(h00 > 0)) return { no: refuse(ID, 'separation', { part }) }; V = [[1 / h00]]; s0 = g0 / h00; }
        if (s0 * g0 + s1 * g1 < 1e-20) return { b: b.slice(0, k), V };
        b = [b[0] + s0, b[1] + s1];
        if (!b.every(v => Number.isFinite(v) && Math.abs(v) <= 50)) return { no: refuse(ID, 'separation', { part }) };
      }
      return { no: refuse(ID, 'fit_not_converged', { part }) };
    };
    const A = fit(false, 'calibration_in_the_large');
    if (A.no) return A.no;
    // with every risk equal the slope is not defined: c, Brier and calibration-in-the-large are still given (science review)
    const allEqual = p.every(v => v === p[0]);
    const S = allEqual ? null : fit(true, 'calibration_slope');
    if (S && S.no) return S.no;
    const est = (f, j) => { const b = f.b[j], se = Math.sqrt(f.V[j][j]); return { estimate: b, se, interval: [b - z * se, b + z * se] }; };
    // calibration groups (equal risks kept in one group)
    const order = Array.from(p.keys()).sort((i, j) => p[i] - p[j]), groups = [];
    for (let s = 0, g = 1; s < n; g++) {
      let e = Math.max(s + 1, Math.round(g * n / G));
      while (e < n && p[order[e]] === p[order[e - 1]]) e++;
      let sumP = 0, sumY = 0; for (let k = s; k < e; k++) { sumP += p[order[k]]; sumY += y[order[k]]; }
      groups.push({ n: e - s, meanRisk: sumP / (e - s), observed: sumY / (e - s) });
      s = e;
    }
    return { ok: true, analysis: ID, n, events: m, level,
      cStatistic: { estimate: c, se: seC, interval: [Math.max(0, c - z * seC), Math.min(1, c + z * seC)], method: 'DeLong' },
      brier: { score: brier, scaled: 1 - brier / (ybar * (1 - ybar)) },
      calibrationInTheLarge: { ...est(A, 0), observedExpected: m / sp },
      calibrationSlope: S ? { ...est(S, 1), intercept: S.b[0] } : { estimate: null, reason: 'every_risk_equal' },
      groups, smoothCalibration: smoothCalibration(p, y, knots), warnings: [] };
  }
  return { predictionPerformance };
}

// ---- batch 23 (9 Dec 2026): smoothed calibration curve and bootstrap internal validation ----
// Harrell's restricted cubic spline basis (Harrell 2015, Regression Modeling Strategies, 2nd ed., section 2.4.5): x and,
// for j = 1 .. k - 2, (x - t_j)+^3 - (x - t_{k-1})+^3 (t_k - t_j) / (t_k - t_{k-1}) + (x - t_k)+^3 (t_{k-1} - t_j) /
// (t_k - t_{k-1}), each divided by (t_k - t_1)^2 (a change of scale only; fitted values do not depend on it).
export function rcsBasis(x, t) {
  const k = t.length, out = [x], tk = t[k - 1], tk1 = t[k - 2], sc = (tk - t[0]) ** 2, cube = v => (v > 0 ? v * v * v : 0);
  for (let j = 0; j < k - 2; j++) out.push((cube(x - t[j]) - cube(x - tk1) * (tk - t[j]) / (tk - tk1) + cube(x - tk) * (tk1 - t[j]) / (tk - tk1)) / sc);
  return out;
}
const KNOT_Q = { 3: [0.1, 0.5, 0.9], 4: [0.05, 0.35, 0.65, 0.95], 5: [0.05, 0.275, 0.5, 0.725, 0.95] };
const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, s.length - 1); return s[lo] + (h - lo) * (s[hi] - s[lo]); };
// logistic regression of y on the columns of rows(i, x) (or a row-major Float64Array; with an intercept column) by Newton
// from 0, weights 1; -> { b } or { reason }
export function logisticFit(n, k, rows, y, maxIt = 50, bound = 30) {
  const b = new Float64Array(k), x = new Float64Array(k);
  for (let it = 0; it < maxIt; it++) {
    const M = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0);
    if (rows instanceof Float64Array) {   // a row-major n x k matrix: the same sums without a call per row
      const H = new Float64Array(k * k), G = new Float64Array(k);
      for (let i = 0, o = 0; i < n; i++, o += k) { let eta = 0; for (let a = 0; a < k; a++) eta += b[a] * rows[o + a];
        const mu = 1 / (1 + Math.exp(-eta)), v = mu * (1 - mu), r = y[i] - mu;
        for (let a = 0; a < k; a++) { const xa = rows[o + a]; G[a] += xa * r; const va = v * xa; for (let c = a; c < k; c++) H[a * k + c] += va * rows[o + c]; } }
      for (let a = 0; a < k; a++) { g[a] = G[a]; for (let c = a; c < k; c++) M[a][c] = H[a * k + c]; }
    } else for (let i = 0; i < n; i++) { rows(i, x); let eta = 0; for (let a = 0; a < k; a++) eta += b[a] * x[a];
      const mu = 1 / (1 + Math.exp(-eta)), v = mu * (1 - mu);
      for (let a = 0; a < k; a++) { g[a] += x[a] * (y[i] - mu); for (let c = a; c < k; c++) M[a][c] += v * x[a] * x[c]; } }
    for (let a = 0; a < k; a++) for (let c = 0; c < a; c++) M[a][c] = M[c][a];
    const A = invert(M, 1e-12); if (!A) return { reason: it ? 'separation' : 'collinear' };
    let dec = 0; for (let a = 0; a < k; a++) { let s = 0; for (let c = 0; c < k; c++) s += A[a][c] * g[c]; dec += s * g[a]; b[a] += s; }
    if (!b.every(v => Number.isFinite(v) && Math.abs(v) <= bound)) return { reason: 'separation' };
    if (dec < 1e-20 * n) return { b };
  }
  return { reason: 'not_converged' };
}
// smoothed calibration (Austin and Steyerberg 2019 Stat Med 38:4051, ICI, E50, E90, Emax; the curve by a logistic fit of y
// on a restricted cubic spline of logit p, Austin, Harrell and van Klaveren 2020): -> object or { reason }
export function smoothCalibration(p, y, knots) {
  const n = p.length, lp = Float64Array.from(p, v => Math.log(v / (1 - v))), s = Float64Array.from(lp).sort();
  const t = KNOT_Q[knots].map(q => q7(s, q));
  for (let j = 1; j < t.length; j++) if (!(t[j] - t[j - 1] > 1e-12 * Math.max(1, Math.abs(t[j])))) return { reason: 'too_few_distinct_risks_for_knots' };
  // the basis on a standardised logit (centre and SD of lp), so the Newton steps are well scaled; fitted values are unchanged
  let m = 0; for (const v of lp) m += v / n; let sd = 0; for (const v of lp) sd += (v - m) ** 2; sd = Math.sqrt(sd / (n - 1));
  const ts = t.map(v => (v - m) / sd), k = knots;   // intercept + x + (knots - 2) = knots columns
  const Bm = new Float64Array(n * k);   // the basis, formed once (intercept first)
  const tk = ts[k - 1], tk1 = ts[k - 2], sc = (tk - ts[0]) ** 2, cube = v => (v > 0 ? v * v * v : 0);   // rcsBasis written out (no lists)
  for (let i = 0; i < n; i++) {
    const x = (lp[i] - m) / sd, o = i * k, a1 = cube(x - tk1), a2 = cube(x - tk); Bm[o] = 1; Bm[o + 1] = x;
    for (let j = 0; j < k - 2; j++) Bm[o + j + 2] = (cube(x - ts[j]) - a1 * (tk - ts[j]) / (tk - tk1) + a2 * (tk1 - ts[j]) / (tk - tk1)) / sc;
  }
  const rows = (i, x) => { for (let a = 0; a < k; a++) x[a] = Bm[i * k + a]; };
  const F = logisticFit(n, k, Bm, y);
  if (F.reason) return { reason: F.reason };
  const x = new Float64Array(k), pc = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < n; i++) { rows(i, x); let eta = 0; for (let a = 0; a < k; a++) eta += F.b[a] * x[a]; pc[i] = 1 / (1 + Math.exp(-eta)); d[i] = Math.abs(pc[i] - p[i]); }
  const ds = Float64Array.from(d).sort();
  let ici = 0; for (const v of d) ici += v / n;
  const curve = []; const lo = s[0], hi = s[n - 1];
  for (let g = 0; g < 50; g++) { const l = lo + (hi - lo) * g / 49, r = rcsBasis((l - m) / sd, ts); let eta = F.b[0]; for (let j = 0; j < r.length; j++) eta += F.b[j + 1] * r[j];
    curve.push({ predicted: 1 / (1 + Math.exp(-l)), observed: 1 / (1 + Math.exp(-eta)) }); }
  return { method: 'logistic regression on a restricted cubic spline of logit risk', knots, knotRisks: t.map(v => 1 / (1 + Math.exp(-v))),
    ici, e50: q7(ds, 0.5), e90: q7(ds, 0.9), emax: ds[n - 1], curve };
}
// C statistic (ties one half) from midranks
function cStat(p, y) {
  const r = midranks(p); let m = 0, sr = 0; for (let i = 0; i < y.length; i++) if (y[i]) { m++; sr += r[i]; }
  const nn = y.length - m; return (sr - m * (m + 1) / 2) / (m * nn);
}
// recalibration slope and intercept: logit P(y) = a + b lp
function recal(lp, y) {
  const F = logisticFit(y.length, 2, (i, x) => { x[0] = 1; x[1] = lp[i]; }, y, 50, 1e6);
  return F.reason ? null : { intercept: F.b[0], slope: F.b[1] };
}
function perf(lp, y) {
  const n = y.length, p = Float64Array.from(lp, v => 1 / (1 + Math.exp(-v)));
  let brier = 0; for (let i = 0; i < n; i++) brier += (p[i] - y[i]) ** 2;
  const rc = recal(lp, y); if (!rc) return null;
  return { c: cStat(p, y), slope: rc.slope, intercept: rc.intercept, brier: brier / n };
}

export function createPredValidation({ makeRng = createRng } = {}) {
  const VID = 'prediction_validation';
  function predictionValidation(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' && !isList(options) ? options : {};
    if (!q || q.outcome === undefined || q.predictors === undefined) return refuse(VID, 'input_missing');
    const Y = column(q.outcome, 'outcome');
    if (Y.reason) return refuse(VID, Y.reason, { column: 'outcome' });
    const n = Y.values.length, y = Float64Array.from(Y.values);
    if (y.some(v => v !== 0 && v !== 1)) return refuse(VID, 'outcome_not_0_or_1');
    const X = namedColumns(q.predictors, { n, maxCols: 20, field: 'predictors' });
    if (X.reason) return refuse(VID, X.reason, { column: X.column });
    const B = o.B === undefined ? 200 : o.B;
    if (!(Number.isInteger(B) && B >= 20 && B <= 2000)) return refuse(VID, 'bad_B');
    const seed = o.seed === undefined ? 1 : o.seed;
    if (!(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295)) return refuse(VID, 'bad_seed');
    const k = X.names.length + 1;
    // work cap before any fit: B x rows x (columns^2 x 10 Newton steps + 400 for the two C statistics and recalibrations)
    if (B * n * (k * k * 10 + 400) > 4e8) return refuse(VID, 'too_large');
    let m = 0; for (const v of y) m += v;
    if (m < 2 || n - m < 2) return refuse(VID, 'one_outcome_only');
    if (n < 10 * k || Math.min(m, n - m) < 5) return refuse(VID, 'too_few_events', { min: 'rows >= 10 x (predictors + 1) and 5 of each outcome' });
    const ms = [], ss = [], Z = [];
    for (let j = 0; j < X.names.length; j++) {
      const c = X.cols[j]; if (nearConstant(c)) return refuse(VID, 'constant_column', { column: X.names[j] });
      let a = 0; for (const v of c) a += v / n; let v2 = 0; for (const v of c) v2 += (v - a) ** 2; const sd = Math.sqrt(v2 / (n - 1));
      ms.push(a); ss.push(sd); Z.push(Float64Array.from(c, v => (v - a) / sd));
    }
    const lpOf = (b, idx = null) => Float64Array.from({ length: n }, (_, i) => { const r = idx ? idx[i] : i; let e = b[0]; for (let j = 1; j < k; j++) e += b[j] * Z[j - 1][r]; return e; });
    const fitOn = idx => logisticFit(n, k, (i, x) => { const r = idx ? idx[i] : i; x[0] = 1; for (let j = 1; j < k; j++) x[j] = Z[j - 1][r]; }, idx ? Float64Array.from(idx, r => y[r]) : y);
    const F = fitOn(null);
    if (F.reason) return refuse(VID, F.reason);
    const app = perf(lpOf(F.b), y);
    if (!app) return refuse(VID, 'separation');
    const rng = makeRng(seed), keys = ['c', 'slope', 'intercept', 'brier'], opt = { c: 0, slope: 0, intercept: 0, brier: 0 };
    let used = 0, failed = 0;
    const idx = new Int32Array(n);
    for (let b = 0; b < B; b++) {
      for (let i = 0; i < n; i++) idx[i] = rng.below(n);
      let mb = 0; for (let i = 0; i < n; i++) mb += y[idx[i]];
      if (mb === 0 || mb === n) { failed++; continue; }
      const Fb = fitOn(idx);
      if (Fb.reason) { failed++; continue; }
      const yb = Float64Array.from(idx, r => y[r]);
      const pa = perf(lpOf(Fb.b, idx), yb), pt = perf(lpOf(Fb.b), y);
      if (!pa || !pt) { failed++; continue; }
      for (const key of keys) opt[key] += pa[key] - pt[key];
      used++;
    }
    if (used < B / 2) return refuse(VID, 'bootstrap_fits_failed', { failed, of: B });
    for (const key of keys) opt[key] /= used;
    const row = key => ({ apparent: app[key], optimism: opt[key], corrected: app[key] - opt[key] });
    const coef = ['(intercept)', ...X.names].map((term, j) => ({ term, estimate: j ? F.b[j] / ss[j - 1] : F.b[0] - F.b.slice(1).reduce((t, v, a) => t + v * ms[a] / ss[a], 0) }));
    return { ok: true, analysis: VID, n, events: m, B, seed, generator: GENERATOR, used, failed,
      model: { kind: 'logistic regression on every predictor (no selection)', coefficients: coef },
      cStatistic: row('c'), calibrationSlope: row('slope'), calibrationIntercept: row('intercept'), brier: row('brier'),
      method: 'Harrell (2015, section 5.3.5) bootstrap optimism: the model refitted on each resample; optimism = mean of (resample performance - performance of that fit on the original rows)',
      warnings: failed ? ['some_bootstrap_fits_failed'] : [] };
  }
  return { predictionValidation };
}
