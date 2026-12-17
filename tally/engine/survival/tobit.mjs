// Tobit: linear regression for an outcome recorded only inside limits (catalogue 8.24), for example values below a
// detection limit recorded as the limit. MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Tobin 1958 (Econometrica 26:24): y* = x'b + e, e ~ N(0, s^2); the recorded y is y* inside (left, right), the limit
//     outside. Log-likelihood: inside  -log s + log phi((y - x'b)/s);  at the left limit  log Phi((left - x'b)/s);
//     at the right limit  log Phi((x'b - right)/s).  Both limits at once: Rosett and Nelson 1975 (Econometrica 43:141).
//   Olsen 1978 (Econometrica 46:1211): with d = b/s and g = 1/s the log-likelihood is concave, so Newton's method with
//     step halving goes to the one maximum. The maximum is found in (d, g); results are given for b and s.
//   Standard errors: inverse of the observed information in (b, log s) at the maximum; SE(s) = s * SE(log s) (delta method).
// The interval-censored model in interval.mjs is not used or changed (its optimiser is not exported).
// Units and offsets: the fit is worked out on a centred, rescaled copy of the data (outcome and limits minus the mean of
//   the values inside the limits, each predictor minus its mean, each divided by a power of two near its largest
//   deviation) and put back into the data's own units at the end, so that an outcome or predictor that is very large,
//   very small or far from zero (a date as a serial number) gives the same fit as any other unit would.
//
//   const t = createTobit({ dist });                       // dist = await loadDist() (engine/lm/boost-dist.mjs)
//   t.tobit(y, { dose: [...], age: [...] }, { left: 0, right: null, level: 0.95, unit: [...] })
// Bad input gives { error: code }; nothing returns NaN or Infinity.

const CONVENTIONS = Object.freeze({
  censoringRule: 'a value at or below the left limit counts as below it; a value at or above the right limit counts as above it',
  coefficients: 'effects on the underlying (uncensored) outcome, not on the recorded one',
  sigma: 'maximum likelihood scale (with nothing censored: square root of residual sum of squares / n, not / (n - p))',
  units_of_measurement: 'fitted on centred and rescaled values, reported in the units of the data; the answer does not depend on the unit or the zero point',
  standardErrors: 'from the observed information in (coefficients, log sigma); seSigma = sigma x seLogSigma; tests and limits use the normal distribution',
  nullModel: 'logLikNull is the same model with the intercept only; the overall test is the likelihood-ratio test against it',
  aic: '-2 log-likelihood + 2 (number of coefficients + 1 for sigma)',
  units: 'every row must come from a different experimental unit; several rows per unit are refused',
});
const err = (code, extra = {}) => ({ error: code, ...extra });
const isMissing = e => e === null || e === undefined || e === '' || (typeof e === 'number' && Number.isNaN(e));
const isNum = e => typeof e === 'number' && Number.isFinite(e);
const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);

// Centre and rescale: z = (value / 2^k0 - m0) / 2^k1, so value = 2^(k0 + k1) (z + m0 / 2^k1). 2^k0 is a power of two near
// the largest absolute value (dividing by it is exact and keeps the sum for the mean in range), m0 the mean over the
// positions `meanOver`, 2^k1 a power of two near the largest absolute deviation.
const expOf = values => { let big = 0; for (const e of values) big = Math.max(big, Math.abs(e)); return big > 0 ? Math.max(-1074, Math.min(1023, Math.floor(Math.log2(big)))) : 0; };
// v x 2^e without leaving the range on the way (2^e itself may be out of range when v x 2^e is not)
function timesPow2(v, e) {
  while (e > 1000) { v *= 2 ** 1000; e -= 1000; }
  while (e < -1000) { v *= 2 ** -1000; e += 1000; }
  return v * 2 ** e;
}
function standardise(values, meanOver) {
  let k0 = expOf(values);
  let big = 0; for (const v of values) { const a = Math.abs(v); if (a > big) big = a; } // a loop: Math.max(...values) overflows the call stack on long columns
  if (2 ** k0 > big) k0--; // Math.log2 may round up at a power of two
  const w = values.map(e => timesPow2(e, -k0));
  let m0 = 0; for (const j of meanOver) m0 += w[j];
  m0 /= meanOver.length;
  const d = w.map(e => e - m0), k1 = expOf(d);
  return { z: d.map(e => timesPow2(e, -k1)), exp: k0 + k1, shift: timesPow2(m0, -k1) }; // value = 2^exp (z + shift)
}

// Solve A x = b and give A^-1 for a symmetric positive definite A (Cholesky); null if it is not.
function spd(A) {
  const n = A.length, L = A.map(r => r.slice());
  for (let j = 0; j < n; j++) {
    let d = L[j][j];
    for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 1e-14 * Math.abs(A[j][j])) || !Number.isFinite(d)) return null;
    d = Math.sqrt(d); L[j][j] = d;
    for (let i = j + 1; i < n; i++) { let s = L[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / d; }
  }
  const solve = b => {
    const x = b.slice();
    for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= L[i][k] * x[k]; x[i] /= L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= L[k][i] * x[k]; x[i] /= L[i][i]; }
    return x;
  };
  return { solve, inverse: () => { const cols = A.map((_, j) => solve(A.map((__, i) => (i === j ? 1 : 0)))); return A.map((_, i) => cols.map(c => c[i])); } };
}

export function createTobit({ dist } = {}) {
  if (!dist || typeof dist.normSf !== 'function' || typeof dist.chi2Sf !== 'function' || typeof dist.normInv !== 'function') throw new Error('createTobit needs the distributions adapter: createTobit({ dist: await loadDist() })');

  // phi(a) / Phi(a) and log Phi(a), safe far in the lower tail (continued fraction of the normal tail, Laplace).
  function tail(a) {
    if (a > -30) {
      const P = dist.normSf(-a), lp = Math.log(P);
      return { lambda: Math.exp(-0.5 * a * a - LOG_SQRT_2PI - lp), logP: lp };
    }
    const t = -a;
    let f = t;
    for (let k = 60; k >= 1; k--) f = t + k / f; // Phi(a) = phi(a) / (t + 1/(t + 2/(t + ...)))
    return { lambda: f, logP: -0.5 * a * a - LOG_SQRT_2PI - Math.log(f) };
  }

  // Maximum of the log-likelihood for design rows X (n x p), values c (y or the limit), kind (0 inside, -1 left, 1 right).
  function maximise(X, c, kind) {
    const n = X.length, p = X[0].length, m = p + 1;
    // start: least squares of the recorded values, ML scale
    const XtX = Array.from({ length: p }, () => new Array(p).fill(0)), Xty = new Array(p).fill(0);
    for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) { Xty[a] += X[i][a] * c[i]; for (let b = 0; b < p; b++) XtX[a][b] += X[i][a] * X[i][b]; }
    const ch = spd(XtX);
    if (!ch) return null;
    const b0 = ch.solve(Xty);
    let rss = 0;
    for (let i = 0; i < n; i++) { let e = c[i]; for (let a = 0; a < p; a++) e -= X[i][a] * b0[a]; rss += e * e; }
    let s0 = Math.sqrt(rss / n);
    if (!(s0 > 0)) { let mx = 0; for (const v of c) mx = Math.max(mx, Math.abs(v)); s0 = Math.max(mx, 1) * 1e-3; }
    let th = [...b0.map(v => v / s0), 1 / s0]; // (d, g)
    const evaluate = (t, wantDerivs) => {
      const g = t[p];
      let ll = 0;
      const grad = wantDerivs ? new Array(m).fill(0) : null, H = wantDerivs ? Array.from({ length: m }, () => new Array(m).fill(0)) : null;
      for (let i = 0; i < n; i++) {
        let eta = 0; for (let a = 0; a < p; a++) eta += X[i][a] * t[a];
        // each row adds w1 * (sx x, sc c) to the gradient and -w2 * (sx x, sc c)(sx x, sc c)' to the Hessian
        let w1, w2, sx, sc;
        if (kind[i] === 0) { const u = g * c[i] - eta; ll += Math.log(g) - 0.5 * u * u - LOG_SQRT_2PI; w1 = u; w2 = 1; sx = 1; sc = -1; }
        else { const a = kind[i] < 0 ? g * c[i] - eta : eta - g * c[i], tl = tail(a); ll += tl.logP; w1 = tl.lambda; w2 = tl.lambda * (a + tl.lambda); sx = kind[i] < 0 ? -1 : 1; sc = -sx; }
        if (!wantDerivs) continue;
        const v = new Array(m);
        for (let a = 0; a < p; a++) v[a] = sx * X[i][a];
        v[p] = sc * c[i];
        for (let a = 0; a < m; a++) { grad[a] += w1 * v[a]; for (let b = 0; b <= a; b++) H[a][b] += w2 * v[a] * v[b]; }
        if (kind[i] === 0) { grad[p] += 1 / g; H[p][p] += 1 / (g * g); }
      }
      if (wantDerivs) for (let a = 0; a < m; a++) for (let b = 0; b < a; b++) H[b][a] = H[a][b];
      return { ll, grad, negH: H };
    };
    let cur = evaluate(th, true), iterations = 0, settled = false;
    if (!Number.isFinite(cur.ll)) return null;
    for (; iterations < 200; iterations++) {
      const f = spd(cur.negH);
      if (!f) return null;
      const step = f.solve(cur.grad);
      const decrement = step.reduce((s, v, a) => s + v * cur.grad[a], 0); // twice the gain a full step promises
      if (decrement < 1e-22) { settled = true; break; }
      let scale = 1, next = null, nt = null;
      for (let h = 0; h < 60; h++, scale /= 2) {
        nt = th.map((v, a) => v + scale * step[a]);
        if (nt[p] > 0) { const e = evaluate(nt, false); if (Number.isFinite(e.ll) && e.ll >= cur.ll - 1e-14 * Math.abs(cur.ll)) { next = e; break; } }
      }
      if (!next) { settled = decrement < 1e-12; break; }
      th = nt; cur = evaluate(th, true);
      if (!(th[p] < 1e150)) return null;
    }
    if (!settled) return { failed: true };
    const g = th[p], sigma = 1 / g, beta = th.slice(0, p).map(v => v / g);
    // information in (b, log s): J' (-H) J with d = b g, g = exp(-log s): dd/db = g I, dd/dlogs = -d, dg/dlogs = -g
    const J = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let a = 0; a < p; a++) { J[a][a] = g; J[a][p] = -th[a]; }
    J[p][p] = -g;
    const info = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) { let s = 0; for (let k = 0; k < m; k++) for (let l = 0; l < m; l++) s += J[k][a] * cur.negH[k][l] * J[l][b]; info[a][b] = s; }
    const fi = spd(info);
    if (!fi) return null;
    return { beta, sigma, logLik: cur.ll, cov: fi.inverse(), iterations };
  }

  function tobit(y, X, options = {}) {
    const { left = null, right = null, level = 0.95, unit } = options || {};
    const hasL = left !== null && left !== undefined, hasR = right !== null && right !== undefined;
    if ((hasL && !isNum(left)) || (hasR && !isNum(right))) return err('limits_must_be_numbers');
    if (hasL && hasR && !(left < right)) return err('left_limit_must_be_below_right_limit');
    if (!(typeof level === 'number' && level > 0 && level < 1)) return err('level_must_be_between_0_and_1');
    if (!Array.isArray(y)) return err('outcome_must_be_a_list_of_numbers');
    const Xo = X === undefined || X === null ? {} : X;
    if (typeof Xo !== 'object') return err('predictors_must_be_lists_of_numbers');
    const names = Array.isArray(Xo) ? Xo.map((_, i) => 'x' + (i + 1)) : Object.keys(Xo), cols = Array.isArray(Xo) ? Xo : Object.values(Xo);
    if (!cols.every(c => Array.isArray(c) && c.length === y.length)) return err('predictors_must_be_as_long_as_the_outcome');
    if (unit !== undefined && (!Array.isArray(unit) || unit.length !== y.length)) return err('unit_list_must_match_the_values');
    const keep = [];
    let missing = 0;
    for (let i = 0; i < y.length; i++) {
      const row = [y[i], ...cols.map(c => c[i])];
      if (row.some(isMissing)) { missing++; continue; }
      if (!row.every(isNum)) return err('values_must_be_numbers');
      if (unit !== undefined && (isMissing(unit[i]) || String(unit[i]).trim() === '')) return err('unit_missing_for_a_value');
      keep.push(i);
    }
    const n = keep.length, k = names.length, p = k + 1;
    // unit labels are compared as trimmed text: 1, "1" and " 1 " are one unit
    if (unit !== undefined) { const s = new Set(keep.map(i => String(unit[i]).trim())); if (s.size < n) return err('several_values_per_unit_values_are_not_independent', { values: n, units: s.size }); }
    if (n === 0) return err('no_complete_rows');
    const kind = keep.map(i => (hasL && y[i] <= left ? -1 : hasR && y[i] >= right ? 1 : 0));
    const c = keep.map((i, j) => (kind[j] < 0 ? left : kind[j] > 0 ? right : y[i]));
    const nLeft = kind.filter(v => v < 0).length, nRight = kind.filter(v => v > 0).length, nIn = n - nLeft - nRight;
    const counts = { n, nLeftCensored: nLeft, nRightCensored: nRight, nUncensored: nIn };
    if (nIn === 0) return err('every_value_is_at_a_limit_nothing_to_estimate_from', counts);
    if (nLeft + nRight === 0 && nIn < p + 1) return err('too_few_values_inside_the_limits', { ...counts, needed: p + 1 });
    // predictors: no variation, or a repeat of earlier ones (Gram-Schmidt on the centred columns), refused by name;
    // checked on all rows and on the rows inside the limits (which carry most of the information on the slopes and
    // sigma). A repeat among the inside rows only is not refused: the values at a limit can still tell the predictors
    // apart (survreg fits such data), so it is a warning, and the fit is refused only if its information matrix is
    // singular (maximise gives null).
    // Worked on the centred, rescaled columns, so that a predictor in a very large or very small unit is judged the same.
    const allPos = keep.map((_, j) => j), insidePos = allPos.filter(j => kind[j] === 0);
    const xs = cols.map(col => standardise(keep.map(i => col[i]), allPos));
    const ys = standardise(c, insidePos);
    let repeatInside = false;
    for (const [rowsHere, where] of [[allPos, 'all'], [insidePos, 'inside']]) {
      const basis = [];
      for (let j = 0; j < k; j++) {
        const raw = rowsHere.map(q => cols[j][keep[q]]), std = rowsHere.map(q => xs[j].z[q]);
        const mean = std.reduce((s, v) => s + v, 0) / std.length;
        let v = std.map(e => e - mean);
        const norm0 = Math.sqrt(v.reduce((s, e) => s + e * e, 0));
        if (raw.every(e => e === raw[0]) || !(norm0 > 0)) return err(where === 'all' ? 'predictor_has_no_variation' : 'predictor_has_no_variation_among_values_inside_the_limits', { predictor: names[j] });
        v = v.map(e => e / norm0);
        for (let pass = 0; pass < 2; pass++) for (const q of basis) { let d = 0; for (let i = 0; i < v.length; i++) d += q[i] * v[i]; for (let i = 0; i < v.length; i++) v[i] -= d * q[i]; }
        const leftOver = Math.sqrt(v.reduce((s, e) => s + e * e, 0));
        if (!(leftOver > 1e-8)) {
          if (where === 'all') return err('predictors_repeat_each_other', { predictor: names[j], repeats: names.slice(0, j) });
          repeatInside = true; continue; // left out of the basis, so that later columns are judged against the rest
        }
        basis.push(v.map(e => e / leftOver));
      }
    }
    // A perfect fit of the values inside the limits has no finite maximum (sigma goes to 0), unless a value at a limit
    // contradicts it: a left-censored row whose fitted value is above the limit (or a right-censored row whose fitted
    // value is below it) has probability going to 0 as sigma does, so the maximum is finite and the model is fitted,
    // as survreg fits it (docs/jobs/engine-review-2026-11-29/verify-out-edge2/tobit.R).
    const design = allPos.map(q => [1, ...xs.map(x => x.z[q])]), cz = ys.z;
    {
      const Xi = design.filter((_, j) => kind[j] === 0), yi = cz.filter((_, j) => kind[j] === 0);
      const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
      for (let i = 0; i < Xi.length; i++) for (let a = 0; a < p; a++) { b[a] += Xi[i][a] * yi[i]; for (let d = 0; d < p; d++) A[a][d] += Xi[i][a] * Xi[i][d]; }
      const f = spd(A);
      if (f) {
        const be = f.solve(b), my = yi.reduce((s, v) => s + v, 0) / yi.length;
        let rss = 0, tss = 0;
        for (let i = 0; i < Xi.length; i++) { let e = yi[i]; for (let a = 0; a < p; a++) e -= Xi[i][a] * be[a]; rss += e * e; tss += (yi[i] - my) ** 2; }
        if (!(rss > 1e-20 * tss)) {
          let contradicted = false;
          for (let j = 0; j < design.length && !contradicted; j++) {
            if (kind[j] === 0) continue;
            let fitted = 0; for (let a = 0; a < p; a++) fitted += design[j][a] * be[a];
            const tol = 1e-9 * Math.max(1, Math.abs(cz[j]));
            if (kind[j] < 0 ? fitted > cz[j] + tol : fitted < cz[j] - tol) contradicted = true;
          }
          if (!contradicted) return err(tss > 0 ? 'values_inside_the_limits_fit_exactly_no_spread_to_estimate' : 'values_inside_the_limits_are_all_equal');
        }
      }
    }
    const fit = maximise(design, cz, kind);
    if (!fit) return err(repeatInside ? 'predictors_repeat_each_other_among_values_inside_the_limits' : 'model_could_not_be_fitted', counts);
    if (fit.failed) return err(repeatInside ? 'predictors_repeat_each_other_among_values_inside_the_limits' : 'fitting_did_not_settle', counts);
    const nul = k > 0 ? maximise(design.map(() => [1]), cz, kind) : fit;
    // Back into the units of the data. With y = 2^Ey (y' + sy) and x_j = 2^Ej (x_j' + r_j):
    //   slope_j = 2^(Ey - Ej) b_j',  intercept = 2^Ey (b_0' + sy - sum b_j' r_j),  sigma = 2^Ey sigma',
    //   log-likelihood = log-likelihood' - (values inside the limits) x Ey log 2.
    // The covariance goes the same way: first the linear step for the intercept (still in powers-of-two units), then
    // the powers of two, applied last so that nothing leaves the range on the way.
    const m = p + 1, Ey = ys.exp, scaleExp = [Ey, ...xs.map(x => Ey - x.exp), 0], r = xs.map(x => x.shift);
    const est = fit.beta.slice();
    est[0] += ys.shift; for (let j = 0; j < k; j++) est[0] -= fit.beta[j + 1] * r[j];
    const M = Array.from({ length: m }, (_, a) => Array.from({ length: m }, (__, b) => (a === b ? 1 : a === 0 && b >= 1 && b <= k ? -r[b - 1] : 0)));
    const MC = M.map(row => fit.cov.map((_, b) => row.reduce((s, v, l) => s + v * fit.cov[l][b], 0)));
    const C = MC.map(row => M.map(mrow => row.reduce((s, v, l) => s + v * mrow[l], 0)));
    const shown = (value, e) => { const out = timesPow2(value, e); return Number.isFinite(out) && (out !== 0 || value === 0) ? out : null; };
    const zq = dist.normInv(1 - (1 - level) / 2);
    const termNames = ['(Intercept)', ...names];
    const coefficients = termNames.map((term, a) => {
      const se0 = Math.sqrt(C[a][a]), z = est[a] / se0, e = scaleExp[a];
      return { term, estimate: shown(est[a], e), se: shown(se0, e), z, p: 2 * dist.normSf(Math.abs(z)), lower: shown(est[a] - zq * se0, e), upper: shown(est[a] + zq * se0, e) };
    });
    const seLogSigma = Math.sqrt(fit.cov[p][p]);
    const sigma = shown(fit.sigma, Ey), seSigma = shown(fit.sigma * seLogSigma, Ey);
    if (sigma === null || seSigma === null || coefficients.some(co => co.estimate === null || co.se === null || co.lower === null || co.upper === null)) return err('result_too_large_or_too_small_to_show', counts);
    const logUnit = nIn * Ey * Math.LN2, logLik = fit.logLik - logUnit;
    const warnings = [];
    let vcov = C.map((row, a) => row.map((v, b) => shown(v, scaleExp[a] + scaleExp[b])));
    if (vcov.some(row => row.some(v => v === null))) { vcov = null; warnings.push('covariance_table_too_large_or_too_small_to_show'); }
    if (missing > 0) warnings.push('rows_with_missing_values_left_out');
    if (unit === undefined) warnings.push('assumes_each_row_is_a_separate_unit');
    if (nLeft + nRight === 0) warnings.push('nothing_censored_same_as_ordinary_regression');
    if ((nLeft + nRight) / n > 0.5) warnings.push('more_than_half_the_values_are_at_a_limit');
    if (repeatInside) warnings.push('predictors_repeat_each_other_among_values_inside_the_limits_told_apart_only_by_values_at_a_limit');
    let overall = null, logLikNull = null;
    if (nul && !nul.failed) {
      logLikNull = nul.logLik - logUnit;
      if (k > 0) { const chi2 = Math.max(0, 2 * (fit.logLik - nul.logLik)); overall = { chi2, df: k, p: dist.chi2Sf(chi2, k) }; }
    } else warnings.push('intercept_only_model_could_not_be_fitted');
    const out = {
      method: 'tobit_censored_regression', ...counts, units: n, missing, left: hasL ? left : null, right: hasR ? right : null, level,
      coefficients, sigma, seLogSigma, seSigma,
      logLik, aic: -2 * logLik + 2 * (p + 1), parameters: p + 1, logLikNull, overall,
      vcov, vcovNames: [...termNames, 'log(sigma)'], iterations: fit.iterations, warnings, conventions: CONVENTIONS,
    };
    const finite = o => (typeof o === 'number' ? Number.isFinite(o) : o && typeof o === 'object' ? Object.values(o).every(finite) : true);
    return finite(out) ? out : err('model_could_not_be_fitted', counts);
  }
  return { tobit };
}
