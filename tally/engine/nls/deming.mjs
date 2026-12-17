// Errors-in-both-variables straight lines for method comparison (nls-6): Deming, weighted Deming and York.
// Clean-room from the published formulas; no eval, no new dependency.
//   const dm = createDeming({ tInv, chi2Sf }); // both from ./boost-dist.mjs (loadDist); chi2Sf optional (York pFit)
//   dm.deming(x, y, { errorRatio = 1, level = 0.95 })
//   dm.wdeming(x, y, { errorRatio = 1, level = 0.95, control: { tol = 1e-12, maxIter = 100 } })
//   dm.york(x, y, sx, sy, { r = 0, level = 0.95, control: { tol = 1e-12, maxIter = 200 } })
// x is the reference method, y the test method. errorRatio is Var(error in x) / Var(error in y)
// (R mcr's error.ratio); 1 gives orthogonal regression.
//
// Method
// - Deming (Deming 1943; Linnet 1990): with lambda = errorRatio, Sxx, Syy, Sxy the centred sums,
//   Sxy at rounding level (|r| <= 64 n eps) is refused as noSlope (also York).
//   slope b = (lambda Syy - Sxx + sqrt((Sxx - lambda Syy)^2 + 4 lambda Sxy^2)) / (2 lambda Sxy), intercept ybar - b xbar.
//   Analytic SEs (Strike 1991, as R mcr's "analytical" Deming): with r^2 = Sxy^2 / (Sxx Syy),
//   se(b) = |b| sqrt((1 - r^2) / (r^2 (n - 2))), se(a) = se(b) sqrt(sum x^2 / n). They do not use lambda
//   (approximate; the jackknife is the method R mcr and deming default to).
// - Weighted Deming (Linnet 1993, constant CV): weights 1/m^2, m = (xhat + lambda yhat) / (1 + lambda), the
//   lambda-weighted mean of the estimated true values xhat = x + lambda b d / (1 + lambda b^2), yhat = a + b xhat,
//   d = y - a - b x (as R mcr WDeming; m is the plain mean when lambda = 1). Started from the Deming line,
//   the weighted Deming line recomputed until the slope and intercept change by less than tol.
// - York (York, Evensen, Martinez Lopez, De Basabe Delgado 2004, Am J Phys 72:367): per-point standard errors
//   sx, sy and error correlation r; the iteration of their section III, the slope SE sqrt(1 / sum W u^2) and the
//   intercept SE sqrt(1 / sum W + xbar^2 var(b)) from the adjusted points (errors taken as known, absolute).
//   Also mswd = S / (n - 2), S = sum W (Y - a - b X)^2, and the SEs scaled by sqrt(mswd) (information).
//   pFit = P(chi^2_(n-2) >= S), the chi-square probability of fit (information: small values mean scatter beyond the
//   stated errors, values near 1 suggest overstated errors; York 1969 and Wendt and Carl 1991 judge S against n - 2). null when chi2Sf was not given.
// - Jackknife (all three; skipped above n = 20,000 for Deming and 2,000 for the iterative fits, reason tooManyForJackknife): leave-one-out estimates, SE = sqrt((n - 1) / n sum (theta_(i) - mean)^2) (Quenouille-Tukey,
//   as R mcr and deming).
// - Intervals: estimate +- t(1 - (1 - level) / 2, n - 2) SE for Deming and weighted Deming (analytic and jackknife);
//   York with absolute (known) errors uses the normal quantile; its jackknife interval uses t(n - 2).
// Results: { status: 'ok', method, n, estimates: { intercept, slope }, se, ci, jackknife: { se, ci, mean }, ... }
// or { status: 'failed', reason } (never a throw for bad data).

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const pOrNull = v => (isNum(v) && v >= 0 && v <= 1 ? v : null);
const fail = reason => Object.freeze({ status: 'failed', reason });
// Options are read as own keys only (an inherited key is ignored, as in the rest of the engine).
const own = (o, k, dflt) => (Object.hasOwn(o, k) ? o[k] : dflt);

function checkArrays(arrs) {
  const n = arrs[0]?.length;
  for (const a of arrs) {
    if (!Array.isArray(a) && !(ArrayBuffer.isView(a) && !(a instanceof DataView) && !(a instanceof BigInt64Array) && !(a instanceof BigUint64Array))) return { reason: 'badData' };
    if (a.length !== n) return { reason: 'lengthMismatch' };
    for (let i = 0; i < n; i++) if (!isNum(a[i])) return { reason: 'badData' };
  }
  if (!Number.isInteger(n)) return { reason: 'badData' };
  if (n < 3) return { reason: 'tooFewPoints' };
  if (n > 1e6) return { reason: 'tooManyPoints' };
  return { n };
}

function readLevel(opts) {
  const level = own(opts, 'level', 0.95);
  return isNum(level) && level > 0 && level < 1 ? level : NaN;
}

function readControl(opts, tol, maxIter) {
  const c = own(opts, 'control', undefined);
  if (c === undefined) return { tol, maxIter };
  if (c === null || typeof c !== 'object') return null;
  const t = Object.hasOwn(c, 'tol') ? c.tol : tol, m = Object.hasOwn(c, 'maxIter') ? c.maxIter : maxIter;
  if (!(isNum(t) && t > 0 && t < 1) || !(Number.isInteger(m) && m >= 1 && m <= 10000)) return null;
  return { tol: t, maxIter: m };
}

// Weighted centred sums; w null means all weights 1.
function sums(x, y, w, skip = -1) {
  let sw = 0, sx = 0, sy = 0;
  for (let i = 0; i < x.length; i++) if (i !== skip) { const wi = w ? w[i] : 1; sw += wi; sx += wi * x[i]; sy += wi * y[i]; }
  const xm = sx / sw, ym = sy / sw;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < x.length; i++) if (i !== skip) {
    const wi = w ? w[i] : 1, dx = x[i] - xm, dy = y[i] - ym;
    sxx += wi * dx * dx; syy += wi * dy * dy; sxy += wi * dx * dy;
  }
  return { sw, xm, ym, sxx, syy, sxy, n: skip >= 0 ? x.length - 1 : x.length };
}

// The Deming slope from centred sums, written to avoid cancellation (b = 2 lambda Sxy / (2 lambda Sxy b') form).
function demingSlope(s, lambda) {
  if (!(s.sxx > 0) || !(s.syy > 0)) return NaN;
  // Sxy at rounding level (no linear association) gives no slope, not a number decided by rounding noise.
  if (!(Math.abs(s.sxy) > 64 * s.n * Number.EPSILON * Math.sqrt(s.sxx * s.syy))) return NaN;
  const d = lambda * s.syy - s.sxx, root = Math.hypot(d, 2 * Math.sqrt(lambda) * s.sxy);
  // b = (d + root) / (2 lambda sxy); when d < 0 use the equivalent 2 sxy / (root - d) to keep precision.
  return d >= 0 ? (d + root) / (2 * lambda * s.sxy) : (2 * s.sxy) / (root - d);
}

function demingLine(x, y, lambda, skip = -1) {
  const s = sums(x, y, null, skip), b = demingSlope(s, lambda);
  return { s, slope: b, intercept: s.ym - b * s.xm };
}

// Leave-one-out refits cost n full fits: closed-form Deming up to 20,000 pairs, the iterative fits up to 2,000
// (method comparisons use tens to hundreds of pairs).
function jackknife(n, fitOne, maxN = 2000) {
  if (n > maxN) return { skipped: 'tooManyForJackknife' };
  const a = new Float64Array(n), b = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = fitOne(i);
    if (!r || !isNum(r.slope) || !isNum(r.intercept)) return null;
    a[i] = r.intercept; b[i] = r.slope;
  }
  const sd = v => {
    let m = 0; for (const t of v) m += t; m /= n;
    let ss = 0; for (const t of v) ss += (t - m) * (t - m);
    return { mean: m, se: Math.sqrt(((n - 1) / n) * ss) };
  };
  const ja = sd(a), jb = sd(b);
  return { mean: { intercept: ja.mean, slope: jb.mean }, se: { intercept: ja.se, slope: jb.se } };
}

const interval = (est, se, q) => ({ lo: est - q * se, hi: est + q * se });
function intervals(est, se, q) {
  return { intercept: interval(est.intercept, se.intercept, q), slope: interval(est.slope, se.slope, q) };
}

export function createDeming({ tInv, chi2Sf } = {}) {
  if (typeof tInv !== 'function') throw new TypeError('createDeming needs tInv (from boost-dist.mjs loadDist)');
  if (chi2Sf !== undefined && typeof chi2Sf !== 'function') throw new TypeError('createDeming: chi2Sf must be a function');

  function prepare(x, y, opts, extra = []) {
    if (opts === null || typeof opts !== 'object') return { failed: fail('badOptions') };
    const chk = checkArrays([x, y, ...extra]);
    if (chk.reason) return { failed: fail(chk.reason) };
    const level = readLevel(opts);
    if (Number.isNaN(level)) return { failed: fail('badLevel') };
    return { n: chk.n, level };
  }

  function readRatio(opts) {
    const lambda = own(opts, 'errorRatio', 1);
    return isNum(lambda) && lambda > 0 && lambda < 1e12 && lambda > 1e-12 ? lambda : NaN;
  }

  function finish(method, n, level, est, se, jk, extra = {}, normalForAnalytic = false) {
    const qt = tInv(1 - (1 - level) / 2, n - 2), qa = normalForAnalytic ? tInv(1 - (1 - level) / 2, Infinity) : qt;
    const out = { status: 'ok', method, n, df: n - 2, level, estimates: est, ...extra };
    if (se) { out.se = se; out.ci = intervals(est, se, qa); }
    if (jk?.skipped) out.jackknife = { status: 'failed', reason: jk.skipped };
    else if (jk) out.jackknife = { se: jk.se, mean: jk.mean, ci: intervals(est, jk.se, qt) };
    else out.jackknife = { status: 'failed', reason: 'jackknifeFailed' };
    return out;
  }

  // Deming with a known error-variance ratio.
  function deming(x, y, opts = {}) {
    const p = prepare(x, y, opts);
    if (p.failed) return p.failed;
    const lambda = readRatio(opts);
    if (Number.isNaN(lambda)) return fail('badErrorRatio');
    const { n, level } = p;
    const L = demingLine(x, y, lambda);
    if (!isNum(L.slope)) return fail('noSlope');
    const est = { intercept: L.intercept, slope: L.slope };
    const se = demingAnalytic(L, n);
    const jk = jackknife(n, i => demingLine(x, y, lambda, i), 20000);
    return finish(lambda === 1 ? 'orthogonal' : 'deming', n, level, est, se, jk, { errorRatio: lambda });
  }

  // Linnet's weighted Deming (constant CV); x and y must be positive (weights from their size).
  function wdemingLine(x, y, lambda, ctl, skip = -1) {
    const n = x.length, w = new Float64Array(n);
    let L = demingLine(x, y, lambda, skip);
    if (!isNum(L.slope)) return null;
    let a = L.intercept, b = L.slope;
    for (let it = 1; it <= ctl.maxIter; it++) {
      for (let i = 0; i < n; i++) {
        if (i === skip) { w[i] = 0; continue; }
        const xh = (x[i] + lambda * b * (y[i] - a)) / (1 + lambda * b * b), yh = a + b * xh, m = (xh + lambda * yh) / (1 + lambda);
        if (!(m > 0)) return { failed: 'nonPositiveTrueValue' };
        w[i] = 1 / (m * m);
      }
      const s = sums(x, y, w), b2 = demingSlope(s, lambda), a2 = s.ym - b2 * s.xm;
      if (!isNum(b2)) return null;
      const done = Math.abs(b2 - b) <= ctl.tol * Math.max(1, Math.abs(b2)) && Math.abs(a2 - a) <= ctl.tol * Math.max(1, Math.abs(a2));
      a = a2; b = b2;
      if (done) return { intercept: a, slope: b, iterations: it, s };
    }
    return { failed: 'notConverged' };
  }

  function wdeming(x, y, opts = {}) {
    const p = prepare(x, y, opts);
    if (p.failed) return p.failed;
    const lambda = readRatio(opts);
    if (Number.isNaN(lambda)) return fail('badErrorRatio');
    const ctl = readControl(opts, 1e-12, 100);
    if (!ctl) return fail('badControl');
    const { n, level } = p;
    for (let i = 0; i < n; i++) if (!(x[i] > 0 && y[i] > 0)) return fail('nonPositiveData');
    const L = wdemingLine(x, y, lambda, ctl);
    if (!L) return fail('noSlope');
    if (L.failed) return fail(L.failed);
    const est = { intercept: L.intercept, slope: L.slope };
    const jk = jackknife(n, i => { const r = wdemingLine(x, y, lambda, ctl, i); return r && !r.failed ? r : null; });
    return finish('wdeming', n, level, est, null, jk, { errorRatio: lambda, iterations: L.iterations, seNote: 'jackknifeOnly' });
  }

  // York 2004. sx, sy: per-point standard errors (> 0); r: a number or an array, |r| < 1.
  function yorkLine(X, Y, sx, sy, rr, ctl, skip = -1) {
    const n = X.length;
    const wX = new Float64Array(n), wY = new Float64Array(n), al = new Float64Array(n), W = new Float64Array(n), be = new Float64Array(n);
    for (let i = 0; i < n; i++) { wX[i] = 1 / (sx[i] * sx[i]); wY[i] = 1 / (sy[i] * sy[i]); al[i] = Math.sqrt(wX[i] * wY[i]); }
    // Start: the ordinary least-squares slope of Y on X.
    let b;
    // Rounding-level Sxy (no linear association) gives no slope: b = 0 would be a fixed point of the iteration.
    { const s = sums(X, Y, null, skip); if (!(s.sxx > 0) || !(s.syy > 0) || !(Math.abs(s.sxy) > 64 * s.n * Number.EPSILON * Math.sqrt(s.sxx * s.syy))) return null; b = s.sxy / s.sxx; }
    let Xb = 0, Yb = 0;
    for (let it = 1; it <= ctl.maxIter; it++) {
      let sW = 0, sWX = 0, sWY = 0;
      for (let i = 0; i < n; i++) {
        if (i === skip) { W[i] = 0; continue; }
        const den = wX[i] + b * b * wY[i] - 2 * b * rr(i) * al[i];
        W[i] = (wX[i] * wY[i]) / den;
        sW += W[i]; sWX += W[i] * X[i]; sWY += W[i] * Y[i];
      }
      Xb = sWX / sW; Yb = sWY / sW;
      let num = 0, den = 0;
      for (let i = 0; i < n; i++) {
        if (i === skip) { be[i] = 0; continue; }
        const U = X[i] - Xb, V = Y[i] - Yb;
        be[i] = W[i] * (U / wY[i] + (b * V) / wX[i] - (b * U + V) * rr(i) / al[i]);
        num += W[i] * be[i] * V; den += W[i] * be[i] * U;
      }
      const b2 = num / den;
      if (!isNum(b2)) return null;
      const done = Math.abs(b2 - b) <= ctl.tol * Math.abs(b2); // relative to the slope itself: a slope of order 1e-12 stopped after one step
      b = b2;
      if (done) {
        // Recompute W, means and beta at the final slope for the SEs (York 2004, steps 6 and 7).
        sW = 0; sWX = 0; sWY = 0;
        for (let i = 0; i < n; i++) {
          if (i === skip) continue;
          W[i] = (wX[i] * wY[i]) / (wX[i] + b * b * wY[i] - 2 * b * rr(i) * al[i]);
          sW += W[i]; sWX += W[i] * X[i]; sWY += W[i] * Y[i];
        }
        Xb = sWX / sW; Yb = sWY / sW;
        let sWx = 0;
        for (let i = 0; i < n; i++) {
          if (i === skip) continue;
          const U = X[i] - Xb, V = Y[i] - Yb;
          be[i] = W[i] * (U / wY[i] + (b * V) / wX[i] - (b * U + V) * rr(i) / al[i]);
          sWx += W[i] * (Xb + be[i]);
        }
        const xbar = sWx / sW;
        let sWu2 = 0, S = 0;
        const a = Yb - b * Xb;
        for (let i = 0; i < n; i++) {
          if (i === skip) continue;
          const u = Xb + be[i] - xbar, e = Y[i] - a - b * X[i];
          sWu2 += W[i] * u * u; S += W[i] * e * e;
        }
        const vb = 1 / sWu2;
        return { intercept: a, slope: b, iterations: it, seSlope: Math.sqrt(vb), seIntercept: Math.sqrt(1 / sW + xbar * xbar * vb), S };
      }
    }
    return { failed: 'notConverged' };
  }

  function york(x, y, sx, sy, opts = {}) {
    const p = prepare(x, y, opts, [sx, sy]);
    if (p.failed) return p.failed;
    const { n, level } = p;
    for (let i = 0; i < n; i++) if (!(sx[i] > 0 && sy[i] > 0)) return fail('badErrors');
    const r = own(opts, 'r', 0);
    let rr;
    if (isNum(r)) { if (!(Math.abs(r) < 1)) return fail('badCorrelation'); rr = () => r; }
    else {
      const c = checkArrays([x, r]);
      if (c.reason) return fail('badCorrelation');
      for (let i = 0; i < n; i++) if (!(Math.abs(r[i]) < 1)) return fail('badCorrelation');
      rr = i => r[i];
    }
    const ctl = readControl(opts, 1e-12, 200);
    if (!ctl) return fail('badControl');
    const L = yorkLine(x, y, sx, sy, rr, ctl);
    if (!L) return fail('noSlope');
    if (L.failed) return fail(L.failed);
    const est = { intercept: L.intercept, slope: L.slope }, se = { intercept: L.seIntercept, slope: L.seSlope };
    if (!isNum(se.slope) || !isNum(se.intercept)) return fail('noSlope');
    const mswd = L.S / (n - 2), k = Math.sqrt(mswd);
    const jk = jackknife(n, i => { const q = yorkLine(x, y, sx, sy, rr, ctl, i); return q && !q.failed ? q : null; });
    const qt = tInv(1 - (1 - level) / 2, n - 2);
    const seScaled = { intercept: se.intercept * k, slope: se.slope * k };
    return finish('york', n, level, est, se, jk, {
      iterations: L.iterations, S: L.S, mswd, pFit: chi2Sf ? pOrNull(chi2Sf(L.S, n - 2)) : null,
      scaled: { se: seScaled, ci: intervals(est, seScaled, qt) },
    }, true);
  }

  return Object.freeze({ deming, wdeming, york });
}

// Strike's analytic SEs of the Deming line (R mcr "analytical").
function demingAnalytic(L, n) {
  const { sxx, syy, sxy, xm } = L.s, r2 = Math.min(1, (sxy * sxy) / (sxx * syy));   // exactly collinear data can round above 1
  if (!(r2 > 0) || n < 3) return null;
  const seb = Math.abs(L.slope) * Math.sqrt((1 - r2) / (r2 * (n - 2)));
  // sum x^2 / n = Sxx / n + xbar^2 (no second pass)
  return { intercept: seb * Math.sqrt(sxx / n + xm * xm), slope: seb };
}
