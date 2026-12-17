// Hausman test of fixed against random effects for panel data (catalogue row 9.2), with the two estimators it compares.
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas; no code of R plm (GPL) or of any other
// package was read or ported: plm gave numbers only (docs/research/2026-11-16 R reference values/refs-step2.json, C9.2).
//   Hausman 1978 (Econometrica 46:1251): H = d' (V_FE - V_RE)^-1 d, d = b_FE - b_RE, chi-square on the number of
//     coefficients both estimators give (the regressors that vary within units).
//   Swamy and Arora 1972 (Econometrica 40:261): the variance components of the random-effects estimator from the
//     within and the between regression.
//   Wooldridge 2010, Econometric Analysis of Cross Section and Panel Data, 2nd ed., section 10.7.3: the difference of
//     the two covariance matrices need not be positive definite in a sample; basing both on one estimate of the
//     disturbance variance makes it so.
//
//   const panel = createPanel({ la, dist });      // la = await loadLinalg(...), dist = await loadDist()
//   panel.hausman(data, { unit: 'unit', response: 'y', regressors: ['x1', 'x2'], time: 'time' })
//   data: an object of equal-length columns. unit: the column that names the unit followed over time (the experimental
//   unit: an animal, a plot, a firm). time (optional): when given, two rows of one unit at one time are refused.
//   Unit and time labels are compared as trimmed text (1, '1' and ' 1 ' are one unit). Without `time` the note
//   'time-not-given' says that two rows of one unit at one time could not be looked for.
//   Returns { ok: true, rows, units, rowsPerUnit, balanced, dropped, fixed, random, hausman, notes } or
//   { ok: false, reason, detail }. Nothing returns NaN or Infinity. No visible words: reasons and notes are codes.
//
// What is computed
//   fixed (within): each column less its unit mean, least squares; sigma2 = RSS / (rows - units - Kw); Kw = regressors
//     that vary within units. A regressor constant within every unit cannot be estimated and is left out of `fixed`
//     and of the test (note 'time-invariant-regressors-not-compared'); it stays in `random`.
//   random (feasible GLS, Swamy-Arora): sigma2.idiosyncratic = the within sigma2; between regression of the unit
//     means on the unit means of every regressor (each unit once), RSS_b; sigma2.unit = RSS_b / (units - K - 1) -
//     sigma2.idiosyncratic / Tbar, Tbar the harmonic mean of the rows per unit (balanced: T, which is Swamy-Arora as
//     in plm 'swar'; unbalanced: the harmonic-mean form, as Python linearmodels (not checked against Stata); plm uses the Baltagi-Chang
//     1994 form there, which differs), set to 0 when negative (varianceAtZero); theta_i = 1 -
//     sqrt(sigma2.idiosyncratic / (T_i sigma2.unit + sigma2.idiosyncratic)); least squares of y - theta_i ybar_i on
//     (1 - theta_i) and x - theta_i xbar_i; covariance = that regression's residual variance (rows - K - 1 df) times
//     (X*'X*)^-1.
//   hausman: d and V_FE - V_RE over the Kw shared coefficients. Positive definite (smallest eigenvalue above 1e-10 of
//     the largest in size): statistic, df = Kw, p. Otherwise statistic and p are null, positiveDefinite false, reason
//     'difference-not-positive-definite'; quadraticForm is the raw value (it can be negative) and absoluteValue holds
//     what R plm phtest prints (the absolute value and its P), labelled, never used as the result.
//     When the two estimates are identical the statistic is 0 and p is 1 whatever the matrices are.
//   hausman.commonVariance: the same test with both covariance matrices on the random-effects residual variance
//     (Wooldridge above). The difference is then positive semi-definite by construction, so
//     this is the form to read when the classical one fails. Null only when that difference is singular.
//   Columns are centred on their overall means before the between and random-effects regressions and the intercept is
//     put back after, so a regressor or response far from zero loses no digits.

const EIG_TOL = 1e-10;
const WITHIN_TOL = 1e-12;   // a regressor with less than this share of its variation inside units is constant within units
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isMissing = v => v == null || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && !Number.isFinite(v));
const fail = (reason, detail) => (detail === undefined ? { ok: false, reason } : { ok: false, reason, detail });

export function createPanel({ la, dist } = {}) {
  if (!la || typeof la.lstsq !== 'function' || typeof la.eigSym !== 'function') throw new TypeError('hausman: needs the linear algebra module (la)');
  if (!dist || typeof dist.chi2Sf !== 'function') throw new TypeError('hausman: needs the distributions adapter (dist)');

  // The quadratic form d' D^-1 d with the positive-definite check. d: K numbers; D: K by K symmetric.
  function quadratic(d, D) {
    const k = d.length;
    const S = D.map((r, i) => r.map((v, j) => (v + D[j][i]) / 2));
    const e = la.eigSym(S), values = Array.from(e.values);
    const scale = Math.max(...values.map(Math.abs));
    const identical = d.every(v => v === 0);
    const positiveDefinite = scale > 0 && values[0] > EIG_TOL * scale;
    const invertible = scale > 0 && values.every(v => Math.abs(v) > 1e-12 * scale);
    let q = null;
    if (invertible) {
      q = 0;
      for (let j = 0; j < k; j++) { let s = 0; for (let i = 0; i < k; i++) s += e.vectors[i][j] * d[i]; q += s * s / values[j]; }
      if (!Number.isFinite(q)) q = null;
    }
    const out = { statistic: null, df: k, p: null, positiveDefinite, quadraticForm: identical ? 0 : q, eigenvalues: values };
    if (identical) return { ...out, statistic: 0, p: 1, note: 'estimates-identical' };
    if (positiveDefinite && q !== null) return { ...out, statistic: q, p: dist.chi2Sf(q, k) };
    return { ...out, reason: 'difference-not-positive-definite',
      absoluteValue: q === null ? null : { statistic: Math.abs(q), p: dist.chi2Sf(Math.abs(q), k), convention: 'R plm phtest prints the absolute value' } };
  }

  /** The Hausman contrast of any two estimators of the same coefficients: `consistent` (here fixed effects) against
   *  `efficient` (here random effects), each { coef: [..], vcov: [[..]] }. */
  function contrast(consistent, efficient) {
    const ok = e => e && Array.isArray(e.coef) && e.coef.length > 0 && e.coef.every(isNum) && Array.isArray(e.vcov) && e.vcov.length === e.coef.length &&
      e.vcov.every(r => Array.isArray(r) && r.length === e.coef.length && r.every(isNum));
    if (!ok(consistent) || !ok(efficient)) return fail('bad-estimator');
    const k = consistent.coef.length;
    if (efficient.coef.length !== k) return fail('estimators-differ-in-length');
    for (const e of [consistent, efficient]) for (let i = 0; i < k; i++) {
      if (!(e.vcov[i][i] >= 0)) return fail('negative-variance');
      for (let j = 0; j < i; j++) if (Math.abs(e.vcov[i][j] - e.vcov[j][i]) > 1e-8 * Math.sqrt(e.vcov[i][i] * e.vcov[j][j]) + 1e-300) return fail('covariance-not-symmetric');
    }
    const d = consistent.coef.map((v, i) => v - efficient.coef[i]);
    const D = consistent.vcov.map((r, i) => r.map((v, j) => v - efficient.vcov[i][j]));
    if (!d.every(isNum) || !D.every(r => r.every(isNum))) return fail('bad-estimator');
    return { ok: true, difference: d, ...quadratic(d, D) };
  }

  function hausman(data, options = {}) {
    const { unit, response, regressors, time } = options;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('bad-data');
    if (typeof unit !== 'string' || typeof response !== 'string' || !Array.isArray(regressors) || regressors.length === 0 || !regressors.every(r => typeof r === 'string')) return fail('bad-options');
    if (time !== undefined && typeof time !== 'string') return fail('bad-options');
    const names = [unit, response, ...regressors, ...(time === undefined ? [] : [time])];
    if (new Set([unit, response, ...regressors]).size !== 2 + regressors.length) return fail('column-named-twice');
    for (const c of names) if (!Array.isArray(data[c]) && !ArrayBuffer.isView(data[c])) return fail('column-not-found', c);
    const total = data[unit].length;
    for (const c of names) if (data[c].length !== total) return fail('columns-differ-in-length', c);
    for (const c of [response, ...regressors]) for (let i = 0; i < total; i++) if (!isMissing(data[c][i]) && typeof data[c][i] !== 'number') return fail('not-a-number', { column: c, row: i });

    // Rows with a missing response or regressor are left out and counted; a missing unit (or time) is refused.
    const keep = [];
    for (let i = 0; i < total; i++) {
      if (isMissing(data[unit][i])) return fail('missing-unit', { row: i });
      if (time !== undefined && isMissing(data[time][i])) return fail('missing-time', { row: i });
      if ([response, ...regressors].some(c => data[c][i] === Infinity || data[c][i] === -Infinity)) return fail('not-finite', { row: i }); // infinite is not missing: refused, never dropped
      if (!isMissing(data[response][i]) && regressors.every(r => !isMissing(data[r][i]))) keep.push(i);
    }
    const n = keep.length, K = regressors.length;
    const key = v => String(v).trim();
    const index = new Map(), g = new Array(n);
    keep.forEach((i, r) => { const k = key(data[unit][i]); if (!index.has(k)) index.set(k, index.size); g[r] = index.get(k); });
    const N = index.size;
    if (time !== undefined) {
      const seen = new Set();
      for (const i of keep) { const k = key(data[unit][i]) + '|' + key(data[time][i]); if (seen.has(k)) return fail('duplicate-unit-time', { row: i }); seen.add(k); }
    }
    if (N < 2) return fail('too-few-units', { units: N });
    const T = new Array(N).fill(0);
    for (const u of g) T[u]++;
    const Tmin = Math.min(...T), Tmax = Math.max(...T);
    if (Tmax < 2) return fail('one-row-per-unit');

    // Centred columns, their unit means and the within part.
    const centre = col => { let s = 0; for (const i of keep) s += data[col][i]; const m = s / n; return [keep.map(i => data[col][i] - m), m]; };
    const means = v => { const s = new Array(N).fill(0); v.forEach((x, r) => { s[g[r]] += x; }); return s.map((x, u) => x / T[u]); };
    const [y, cy] = centre(response), yb = means(y), yw = y.map((v, r) => v - yb[g[r]]);
    const X = [], Xb = [], Xw = [], cx = [], varies = [];
    for (const name of regressors) {
      const [x, m] = centre(name), b = means(x), w = x.map((v, r) => v - b[g[r]]);
      const tss = x.reduce((s, v) => s + v * v, 0), wss = w.reduce((s, v) => s + v * v, 0);
      if (!(tss > 0)) return fail('regressor-constant', name);
      X.push(x); Xb.push(b); Xw.push(w); cx.push(m); varies.push(wss > WITHIN_TOL * tss);
    }
    if (!(y.reduce((s, v) => s + v * v, 0) > 0)) return fail('response-constant');
    const tv = regressors.map((_, j) => j).filter(j => varies[j]), Kw = tv.length;
    if (Kw === 0) return fail('no-regressor-varies-within-units');
    const dfWithin = n - N - Kw, dfBetween = N - K - 1, dfRandom = n - K - 1;
    if (dfWithin < 1) return fail('too-few-rows', { rows: n, units: N });
    if (dfBetween < 1) return fail('too-few-units', { units: N, needed: K + 2 });

    // Fixed effects (within).
    const fw = la.lstsq(yw.map((_, r) => tv.map(j => Xw[j][r])), yw);
    if (fw.rank < Kw) return fail('regressors-collinear-within-units');
    const s2e = fw.rss / dfWithin;
    if (!(fw.rss > 1e-24 * yw.reduce((s, v) => s + v * v, 0))) return fail('no-residual-variation');   // an exact fit within units (rounding only)
    const bw = Array.from(fw.coefficients), Aw = fw.xtxInv.map(r => Array.from(r)), Vw = Aw.map(r => r.map(v => v * s2e));

    // Between regression on the unit means, each unit once.
    const fb = la.lstsq(yb.map((_, u) => [1, ...Xb.map(c => c[u])]), yb);
    if (fb.rank < K + 1) return fail('regressors-collinear-between-units');
    const Th = N / T.reduce((s, t) => s + 1 / t, 0);
    const rawUnit = fb.rss / dfBetween - s2e / Th, s2u = Math.max(0, rawUnit);
    const theta = T.map(t => 1 - Math.sqrt(s2e / (t * s2u + s2e)));

    // Random effects: least squares on the quasi-demeaned columns.
    const fr = la.lstsq(y.map((_, r) => [1 - theta[g[r]], ...X.map((x, j) => x[r] - theta[g[r]] * Xb[j][g[r]])]), y.map((v, r) => v - theta[g[r]] * yb[g[r]]));
    if (fr.rank < K + 1) return fail('regressors-collinear');
    const s2r = fr.rss / dfRandom;
    const bc = Array.from(fr.coefficients), Ar = fr.xtxInv.map(r => Array.from(r));
    // Back to the uncentred intercept: b0 = a + cy - sum(c_j b_j); covariance T A T' with T = [[1, -c'], [0, I]].
    const tr = M => { const P = M.map(r => r.slice()); for (let j = 0; j <= K; j++) for (let k = 0; k < K; k++) P[0][j] -= cx[k] * M[k + 1][j]; const Q = P.map(r => r.slice()); for (let i = 0; i <= K; i++) for (let k = 0; k < K; k++) Q[i][0] -= cx[k] * P[i][k + 1]; return Q; };
    const br = bc.slice(); br[0] = bc[0] + cy - cx.reduce((s, c, k) => s + c * bc[k + 1], 0);
    const ArU = tr(Ar), Vr = ArU.map(r => r.map(v => v * s2r));
    const se = V => V.map((r, i) => Math.sqrt(Math.max(0, r[i])));

    const sub = M => tv.map(i => tv.map(j => M[i + 1][j + 1]));
    const feEst = { coef: bw, vcov: Vw }, reEst = { coef: tv.map(j => br[j + 1]), vcov: sub(Vr) };
    const classical = contrast(feEst, reEst);
    const common = contrast({ coef: bw, vcov: Aw.map(r => r.map(v => v * s2r)) }, reEst);
    const strip = c => { const { ok, ...rest } = c; return rest; };
    const cv = strip(common);
    const hausmanOut = { ...strip(classical), names: tv.map(j => regressors[j]),
      commonVariance: cv.statistic === null ? null : { statistic: cv.statistic, df: cv.df, p: cv.p, basis: 'random-effects residual variance in both covariance matrices' } };

    const notes = [];
    if (time === undefined) notes.push('time-not-given');
    if (Kw < K) notes.push('time-invariant-regressors-not-compared');
    if (rawUnit <= 0) notes.push('unit-variance-estimated-at-zero');
    if (Tmin !== Tmax) notes.push('unbalanced-harmonic-mean-convention');
    if (hausmanOut.reason) notes.push('hausman-difference-not-positive-definite');
    const out = {
      ok: true, rows: n, units: N, rowsPerUnit: { min: Tmin, max: Tmax, harmonicMean: Th }, balanced: Tmin === Tmax,
      singletonUnits: T.filter(t => t === 1).length, dropped: total - n,
      fixed: { names: tv.map(j => regressors[j]), coef: bw, se: se(Vw), vcov: Vw, sigma2: s2e, df: dfWithin, timeInvariant: regressors.filter((_, j) => !varies[j]) },
      random: { names: ['(Intercept)', ...regressors], coef: br, se: se(Vr), vcov: Vr, df: dfRandom, residualVariance: s2r,
        sigma2: { idiosyncratic: s2e, unit: s2u }, varianceAtZero: rawUnit <= 0,
        theta: Tmin === Tmax ? theta[0] : null, thetaRange: { min: Math.min(...theta), max: Math.max(...theta) }, method: Tmin === Tmax ? 'swamy-arora' : 'swamy-arora-harmonic-mean' },
      hausman: hausmanOut, notes,
    };
    const finite = (o) => (typeof o === 'number' ? Number.isFinite(o) : o == null || typeof o !== 'object' ? true : Object.values(o).every(finite));
    return finite(out) ? out : fail('not-computable');
  }

  return { hausman, contrast };
}
