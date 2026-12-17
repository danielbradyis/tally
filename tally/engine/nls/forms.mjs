// Named curve forms, catalogue 8.27: the everyday curves beyond the dose-response and growth models of models.mjs.
// MIT, Copyright (c) 2026 Daniel Brady. Each form is a fixed function with its analytic derivatives, in the same
// shape as a models.mjs entry; nothing is parsed or evaluated from text (no eval, no new Function). The fitting is
// the existing nonlinear least squares (nls.mjs); this file adds only the forms, their starting values and the
// checks of the data.
//
//   LINE       y = a + b x                               straight line
//   QUAD       y = a + b x + c x^2                       quadratic
//   CUBIC      y = a + b x + c x^2 + d x^3               cubic
//   LOGX       y = a + b ln(x)                           logarithmic, x > 0
//   POWER      y = a x^b                                 power law (allometric), x > 0
//   INVERSE    y = a + b / x                             inverse, x not 0
//   HILL       y = Vmax x^n / (K^n + x^n)                Hill equation with slope n (Hill 1910, J Physiol 40:iv), x >= 0
//   EXP2       y = a1 exp(-k1 x) + a2 exp(-k2 x) + c     two-phase exponential, fast phase first (k1 > k2 > 0)
//   GAUSS      y = A exp(-(x - m)^2 / (2 s^2))           Gaussian (bell) curve, s > 0
//   ARRHENIUS  y = A exp(-Ea / (R x))                    Arrhenius (1889), x = absolute temperature in kelvin,
//                                                        Ea in J/mol, R = 8.314462618 J/(mol K) (exact, SI 2019)
// Statistics batch 4 (8 Dec 2026; catalogue 10.8, 10.6, 10.18), the same shape:
//   LORENTZ    y = A / (1 + ((x - m) / w)^2)              Lorentzian (Cauchy) peak, w = half width at half height > 0
//   BOLTZMANN  y = bottom + (top - bottom) / (1 + exp((V50 - x) / slope))   Boltzmann sigmoid, given with slope > 0
//   SEGLINE    y = y0 + s1 (x - x0) for x < x0, y0 + s2 (x - x0) for x >= x0   segmental line, one breakpoint x0
//              (the breakpoint is searched over every gap between measured x: segmentProfile below)
//   SINE       y = base + A sin(2 pi x / P + phi)         sine wave with baseline; A > 0, period P > 0, -pi < phi <= pi
//   SINEDAMP   y = base + A exp(-k x) sin(2 pi x / P + phi)   damped sine wave with baseline
//   LQ         y = exp(-(alpha x + beta x^2))             linear-quadratic radiation survival, x = dose >= 0
//   VONB       y = Linf (1 - exp(-K (x - t0)))            von Bertalanffy (1938) growth, K > 0
//   BINDTOTAL  y = Bmax x / (Kd + x) + NS x               one-site total binding (specific + nonspecific), x >= 0
//   COMPETE1   y = bottom + (top - bottom) / (1 + 10^(x - logIC50))   one-site competition, x = log10 concentration
// Sine starts come from a least-squares periodogram (periodogram below); one-site specific binding, association and
// dissociation are the models.mjs curves MM, RISE and EXP3 (named for binding by ../results/curves4.mjs).
// All are fitted by least squares on y as measured (not on a transformed scale), so a power law or an Arrhenius
// curve here is the nonlinear fit, as R's nls gives, and not the straight line through the logarithms.
//
// The five forms that are linear in their parameters (LINE, QUAD, CUBIC, LOGX, INVERSE) are solved in closed form:
// ordinary least squares on the centred and scaled regressor u = (g(x) - mean) / SD, g(x) = x, ln x or 1 / x, and the
// estimates and their covariance carried back exactly to the form's own parameters. So a quadratic through calendar
// years or a cubic through kelvin temperatures fits as well as one through 0..10 (an iterative fit on the raw x is
// refused there as ill-conditioned). Their limits are exact t limits. Weights, fixed values, bounds and starts are
// not offered on this route (reason option-not-available). The other five go to nls.fit.
// EXP2 takes x as measured from the start (time zero): amplitudes are the values at x = 0, so x far from zero
// (calendar years) is refused by the fitter. ARRHENIUS needs kelvin: values below 200 carry a warning.
//
//   const forms = createForms({ nls, dist });     // nls = createNls({ la, ...dist }); dist (tInv) for the t limits
//   forms.list()                                  [{ form, equation, parameters }] : these and the models.mjs curves
//   forms.fit(form, x, y, options)                { ok: true, analysis: 'curve-form', form, equation, estimates, se,
//                                                   rss, df, sigma, n, fit } ; fit is the nls result (profile limits:
//                                                   nls.profile(fit, name)). options go to nls.fit unchanged.
// Bad input gives { ok: false, analysis: 'curve-form', reason }; nothing here throws or returns NaN.
//
// Registration: nls.fit only accepts models that are in the MODELS table of models.mjs, so on import this file adds
// its forms to that table under their own names (it refuses to replace a name already there). The lasting home
// of these entries is models.mjs itself.

import { MODELS, PLATEAU } from './models.mjs';

export const GAS_CONSTANT = 8.314462618; // J / (mol K)
const ANALYSIS = 'curve-form';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });

// Least-squares line v = a + b u (closed form, centred), for starting values.
function line(u, v) {
  const n = u.length;
  if (n < 2) return null;
  const mu = u.reduce((s, t) => s + t, 0) / n, mv = v.reduce((s, t) => s + t, 0) / n;
  let suu = 0, suv = 0;
  for (let i = 0; i < n; i++) { suu += (u[i] - mu) * (u[i] - mu); suv += (u[i] - mu) * (v[i] - mv); }
  if (!(suu > 0)) return null;
  const b = suv / suu, a = mv - b * mu;
  return Number.isFinite(a) && Number.isFinite(b) ? { a, b } : null;
}
function look(x, y) {
  const idx = x.map((_, i) => i).sort((i, j) => x[i] - x[j]);
  let ymin = Infinity, ymax = -Infinity, iMax = 0, iMin = 0;
  y.forEach((v, i) => { if (v < ymin) { ymin = v; iMin = i; } if (v > ymax) { ymax = v; iMax = i; } });
  const xs = idx.map(i => x[i]), ys = idx.map(i => y[i]);
  return { xs, ys, ymin, ymax, iMax, iMin, span: (ymax - ymin) || Math.abs(ymax) || 1, xspan: (xs[xs.length - 1] - xs[0]) || 1, n: x.length };
}
const pick = (x, y, keep) => { const u = [], v = []; for (let i = 0; i < x.length; i++) if (keep(x[i], y[i])) { u.push(x[i]); v.push(y[i]); } return [u, v]; };

// ---- helpers of the batch 4 forms (8 Dec 2026) ----
// a 3 x 3 linear system by Gaussian elimination with partial pivoting; null when singular
function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-13 * (Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2])))) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < 3; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  const z = [0, 0, 0];
  for (let i = 2; i >= 0; i--) { let s = M[i][3]; for (let k = i + 1; k < 3; k++) s -= M[i][k] * z[k]; z[i] = s / M[i][i]; }
  return z.every(Number.isFinite) ? z : null;
}
// least squares of y on three columns given as functions of x -> { coef, rss } or null
function ols3(x, y, cols) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0], u = [0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    for (let j = 0; j < 3; j++) u[j] = cols[j](x[i]);
    for (let j = 0; j < 3; j++) { b[j] += u[j] * y[i]; for (let k = 0; k < 3; k++) A[j][k] += u[j] * u[k]; }
  }
  const coef = solve3(A, b);
  if (!coef) return null;
  let rss = 0;
  for (let i = 0; i < x.length; i++) { const e = y[i] - coef[0] * cols[0](x[i]) - coef[1] * cols[1](x[i]) - coef[2] * cols[2](x[i]); rss += e * e; }
  return { coef, rss };
}
const wrapPhase = p => { const r = p - 2 * Math.PI * Math.floor((p + Math.PI) / (2 * Math.PI)); return r <= -Math.PI ? r + 2 * Math.PI : r; };
// starts for a single peak or dip (height, centre, width), the width as `factor` times the SD of the peak
function peakStarts(widthName, factor) {
  return (x, y) => {
    const s = look(x, y), dip = Math.abs(s.ymin) > Math.abs(s.ymax), A = dip ? s.ymin : s.ymax, m = x[dip ? s.iMin : s.iMax];
    let sw = 0, swx = 0, sww = 0;
    for (let i = 0; i < x.length; i++) { const w = Math.max(0, y[i] / A); sw += w; swx += w * x[i]; }
    const mean = sw > 0 ? swx / sw : m;
    for (let i = 0; i < x.length; i++) { const w = Math.max(0, y[i] / A); sww += w * (x[i] - mean) * (x[i] - mean); }
    const sd = sw > 0 && sww > 0 ? Math.sqrt(sww / sw) : s.xspan / 6, out = [];
    for (const c of [m, mean]) for (const f of [1, 0.5, 0.25, 2]) out.push({ A, m: c, [widthName]: sd * f * factor });
    out.push({ A, m, [widthName]: factor * s.xspan / 6 });
    return out;
  };
}
// Sine starts: least squares of y on 1, sin(2 pi f x), cos(2 pi f x) over a grid of frequencies from half a cycle over the
// range of x up to the Nyquist frequency of the closest x (at most n cycles over the range, and at most 5000 grid points);
// the four best local minima.
function periodogram(x, y) {
  const s = look(x, y), lv = [...new Set(s.xs)];
  let dmin = Infinity;
  for (let i = 1; i < lv.length; i++) dmin = Math.min(dmin, lv[i] - lv[i - 1]);
  // the grid step is 1 / 50 cycle over the range; with many points the grid is shortened at the high end (at most about
  // 2e7 point evaluations), so long periods are always searched
  const fmin = 0.5 / s.xspan, step = 0.02 / s.xspan, room = Math.max(200, Math.min(5000, Math.floor(2e7 / s.n)));
  const fmax = Math.min(0.5 / dmin, s.n / s.xspan, fmin + room * step);
  if (!(fmax > fmin)) return [];
  const grid = [];
  const x0 = s.xs[0] + s.xspan / 2;
  for (let f = fmin; f <= fmax * (1 + 1e-12); f += step) {
    const w = 2 * Math.PI * f, r = ols3(x, y, [() => 1, v => Math.sin(w * (v - x0)), v => Math.cos(w * (v - x0))]);
    grid.push(r ? { f, r } : null);
  }
  const mins = [];
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i]) continue;
    const L = i > 0 && grid[i - 1] ? grid[i - 1].r.rss : Infinity, R = i + 1 < grid.length && grid[i + 1] ? grid[i + 1].r.rss : Infinity;
    if (grid[i].r.rss <= L && grid[i].r.rss <= R) mins.push(grid[i]);
  }
  mins.sort((a, b) => a.r.rss - b.r.rss);
  return mins.slice(0, 4).map(({ f, r }) => {
    const [base, b, c] = r.coef, w = 2 * Math.PI * f;
    // b sin(w (x - x0)) + c cos(w (x - x0)) = A sin(w x + phi), A = hypot(b, c), phi = atan2(c, b) - w x0
    return { base, A: Math.hypot(b, c), P: 1 / f, phi: wrapPhase(Math.atan2(c, b) - w * x0) };
  }).filter(v => Number.isFinite(v.A) && v.A > 0 && Number.isFinite(v.phi));
}
// Segmental line with one breakpoint: for a given breakpoint the fit is linear (y on 1, min(x - x0, 0), max(x - x0, 0)),
// so the breakpoint is searched over every gap between measured x (at least two levels on each side), the best eight gaps
// by three trial points each refined by golden section; the fitter then polishes. Refused: tooFewLevels (fewer than 4
// different x), noBreakpoint (no breakpoint fits better than one straight line), joinAtMeasuredX (the best breakpoint is on
// a measured x, where the sum of squares has a corner and no standard error is defined; detail.joinPoint).
export function segmentProfile(x, y) {
  const lv = [...new Set(x)].sort((p, q) => p - q), K = lv.length, n = x.length;
  if (K < 4) return { status: 'refused', reason: 'tooFewLevels', detail: { levels: K } };
  const lo = lv[0], span = lv[K - 1] - lo, t = x.map(v => (v - lo) / span), tl = lv.map(v => (v - lo) / span);
  const at = c => ols3(t, y, [() => 1, v => Math.min(v - c, 0), v => Math.max(v - c, 0)]);
  const exact = c => { const r = at(c); return r ? r.rss : Infinity; };
  // running sums over the points up to each level (t scaled to 0..1, w = y - mean): they only NOMINATE the breakpoint
  // (one pass, then constant time per trial point); the numbers returned are worked out again from the points
  const order = x.map((_, i) => i).sort((p, q) => x[p] - x[q]), my = y.reduce((a, v) => a + v, 0) / n;
  const cN = new Array(K), c1 = new Array(K), c2 = new Array(K), cW = new Array(K), cTW = new Array(K);
  let WW = 0;
  { let a = 0, s1 = 0, s2 = 0, sw = 0, stw = 0;
    for (let j = 0; j < K; j++) {
      while (a < n && x[order[a]] === lv[j]) { const tt = tl[j], w = y[order[a]] - my; s1 += tt; s2 += tt * tt; sw += w; stw += tt * w; WW += w * w; a++; }
      cN[j] = a; c1[j] = s1; c2[j] = s2; cW[j] = sw; cTW[j] = stw;
    } }
  const T1 = c1[K - 1], T2 = c2[K - 1], TW = cTW[K - 1], St = T2 - T1 * T1 / n;
  // y on 1, t and u = min(t - c, 0) (the same fit as on 1, min(t - c, 0), max(t - c, 0)); level j the last one below c
  const fast = (c, j) => {
    const nL = cN[j], su = c1[j] - c * nL, suu = c2[j] - 2 * c * c1[j] + c * c * nL, stu = c2[j] - c * c1[j], suw = cTW[j] - c * cW[j];
    const Su = suu - su * su / n, Stu = stu - T1 * su / n, det = St * Su - Stu * Stu;
    if (!(det > 1e-14 * St * Su)) return Infinity;
    return WW - (Su * TW * TW - 2 * Stu * TW * suw + St * suw * suw) / det;
  };
  const straight = line(t, y);
  let srss = 0;
  if (straight) for (let i = 0; i < n; i++) srss += (y[i] - straight.a - straight.b * t[i]) ** 2;
  const gaps = [];
  for (let j = 1; j <= K - 3; j++) {
    const a = tl[j], b = tl[j + 1];
    gaps.push({ j, a, b, rss: Math.min(fast(a + (b - a) / 4, j), fast(a + (b - a) / 2, j), fast(a + 3 * (b - a) / 4, j)) });
  }
  gaps.sort((p, q) => p.rss - q.rss);
  const G = (Math.sqrt(5) - 1) / 2;
  let best = null;
  for (const { j, a, b } of gaps.slice(0, 8)) {
    let l = a, h = b, p1 = h - G * (h - l), p2 = l + G * (h - l), g1 = fast(p1, j), g2 = fast(p2, j);
    for (let it = 0; it < 200 && h - l > 1e-13; it++) {
      if (g1 <= g2) { h = p2; p2 = p1; g2 = g1; p1 = h - G * (h - l); g1 = fast(p1, j); } else { l = p1; p1 = p2; g1 = g2; p2 = l + G * (h - l); g2 = fast(p2, j); }
    }
    const c = (l + h) / 2, v = exact(c);
    if (!best || v < best.rss) best = { c, rss: v, edge: c - a < 1e-7 || b - c < 1e-7 };
  }
  const corners = [];
  for (let j = 2; j <= K - 3; j++) corners.push({ c: tl[j], rss: fast(tl[j], j) });
  corners.sort((p, q) => p.rss - q.rss);
  let corner = null;
  for (const { c } of corners.slice(0, 8)) { const v = exact(c); if (!corner || v < corner.rss) corner = { c, rss: v }; }
  if (!best || !(best.rss < srss * (1 - 1e-12))) return { status: 'refused', reason: 'noBreakpoint', detail: { rssStraightLine: srss } };
  if (best.edge || (corner && corner.rss <= best.rss)) return { status: 'refused', reason: 'joinAtMeasuredX', detail: { joinPoint: lo + span * (best.edge ? best.c : corner.c) } };
  const r = at(best.c), x0 = lo + span * best.c;
  return { status: 'ok', start: { y0: r.coef[0], s1: r.coef[1] / span, s2: r.coef[2] / span, x0 }, rss: r.rss, levels: K };
}

export const FORMS = {
  LINE: {
    reference: true, names: ['a', 'b'], positive: [], dose: [],
    f(x, [a, b], g) { g[0] = 1; g[1] = x; return a + b * x; },
    starts(x, y) { const l = line(x, y) || { a: y[0], b: 0 }; return [{ a: l.a, b: l.b }]; },
  },
  QUAD: {
    reference: true, names: ['a', 'b', 'c'], positive: [], dose: [],
    f(x, [a, b, c], g) { g[0] = 1; g[1] = x; g[2] = x * x; return a + x * (b + x * c); },
    starts(x, y) { const l = line(x, y) || { a: y[0], b: 0 }; return [{ a: l.a, b: l.b, c: 0 }]; },
  },
  CUBIC: {
    reference: true, names: ['a', 'b', 'c', 'd'], positive: [], dose: [],
    f(x, [a, b, c, d], g) { g[0] = 1; g[1] = x; g[2] = x * x; g[3] = x * x * x; return a + x * (b + x * (c + x * d)); },
    starts(x, y) { const l = line(x, y) || { a: y[0], b: 0 }; return [{ a: l.a, b: l.b, c: 0, d: 0 }]; },
  },
  LOGX: {
    reference: true, names: ['a', 'b'], positive: [], dose: [], domain: 'positive',
    f(x, [a, b], g) { const L = Math.log(x); g[0] = 1; g[1] = L; return a + b * L; },
    starts(x, y) { const l = line(x.map(Math.log), y) || { a: y[0], b: 0 }; return [{ a: l.a, b: l.b }]; },
  },
  POWER: {
    reference: true, names: ['a', 'b'], positive: [], dose: [], domain: 'positive',
    f(x, [a, b], g) { const L = Math.log(x), P = Math.exp(b * L); g[0] = P; g[1] = a * P * L; return a * P; },
    // the line through the logarithms (of -y when the curve is negative) gives the start; least squares on y follows
    starts(x, y) {
      const s = look(x, y), sign = Math.abs(s.ymin) > Math.abs(s.ymax) ? -1 : 1, out = [];
      const [u, v] = pick(x, y, (_, yy) => sign * yy > 0), l = line(u.map(Math.log), v.map(t => Math.log(sign * t)));
      if (l) out.push({ a: sign * Math.exp(l.a), b: l.b });
      const big = sign > 0 ? s.ymax : s.ymin, xm = s.xs[s.xs.length - 1];
      for (const b of [1, 0.5, 2, -1]) out.push({ a: big / xm ** b, b });
      return out;
    },
  },
  INVERSE: {
    reference: true, names: ['a', 'b'], positive: [], dose: [], domain: 'nonzero',
    f(x, [a, b], g) { g[0] = 1; g[1] = 1 / x; return a + b / x; },
    starts(x, y) { const l = line(x.map(v => 1 / v), y) || { a: y[0], b: 0 }; return [{ a: l.a, b: l.b }]; },
  },
  HILL: {
    reference: true, names: ['Vmax', 'K', 'n'], positive: ['K', 'n'], dose: ['K'], xNonNegative: true, domain: 'nonNegative',
    f(x, [V, K, n], g) {
      if (x === 0) { g[0] = 0; g[1] = 0; g[2] = 0; return 0; }
      const L = Math.log(x) - Math.log(K), t = n * L, h = t >= 0 ? 1 / (1 + Math.exp(-t)) : Math.exp(t) / (1 + Math.exp(t)), q = h * (1 - h);
      g[0] = h; g[1] = -V * q * n / K; g[2] = V * q * L;
      return V * h;
    },
    starts(x, y) {
      const s = look(x, y), pos = [...new Set(s.xs.filter(v => v > 0))], out = [];
      const top = Math.abs(s.ymin) > Math.abs(s.ymax) ? s.ymin : s.ymax;
      const at = q => pos[Math.min(pos.length - 1, Math.floor(q * pos.length))];
      for (const n of [1, 2, 4]) for (const K of pos.length ? [...new Set([at(0.25), at(0.5), at(0.75)])] : [1]) out.push({ Vmax: 1.1 * top, K, n });
      return out;
    },
  },
  EXP2: {
    reference: true, names: ['a1', 'k1', 'a2', 'k2', 'c'], positive: ['k1', 'k2'], dose: [],
    f(x, [a1, k1, a2, k2, c], g) {
      const E1 = Math.exp(-k1 * x), E2 = Math.exp(-k2 * x);
      g[0] = E1; g[1] = -a1 * x * E1; g[2] = E2; g[3] = -a2 * x * E2; g[4] = 1;
      return a1 * E1 + a2 * E2 + c;
    },
    // the two phases can be written in either order: the fast one is reported first
    canonical(th) { return th[1] >= th[3] ? th : [th[2], th[3], th[0], th[1], th[4]]; },
    // Curve peeling: the slow phase from the logarithm of the late points above the plateau, the fast phase from
    // what is left of the early points; then a small grid of rate pairs.
    starts(x, y) {
      const s = look(x, y), out = [], n = s.n, falling = s.ys[0] >= s.ys[n - 1], sg = falling ? 1 : -1;
      const end = s.ys.slice(-Math.max(1, Math.round(n / 8))).reduce((a, v) => a + v, 0) / Math.max(1, Math.round(n / 8));
      const amp = s.ys[0] - end;
      for (const c of [end - sg * 0.02 * s.span, end - sg * 0.1 * s.span]) {
        const half = Math.floor(n / 2), late = [[], []], early = [[], []];
        for (let i = half; i < n; i++) if (sg * (s.ys[i] - c) > 0) { late[0].push(s.xs[i]); late[1].push(Math.log(sg * (s.ys[i] - c))); }
        const slow = line(late[0], late[1]);
        if (!slow || !(slow.b < 0)) continue;
        const a2 = sg * Math.exp(slow.a), k2 = -slow.b;
        for (let i = 0; i < half; i++) { const r = sg * (s.ys[i] - c - a2 * Math.exp(-k2 * s.xs[i])); if (r > 0) { early[0].push(s.xs[i]); early[1].push(Math.log(r)); } }
        const fast = line(early[0], early[1]);
        if (fast && -fast.b > k2) out.push({ a1: sg * Math.exp(fast.a), k1: -fast.b, a2, k2, c });
        out.push({ a1: amp - a2, k1: 5 * k2, a2, k2, c });
      }
      for (const k2 of [0.5, 2]) for (const m of [4, 15]) out.push({ a1: amp / 2, k1: m * k2 / s.xspan, a2: amp / 2, k2: k2 / s.xspan, c: end });
      // amplitudes of opposite sign (a rise then a fall, or the reverse): the turning point sets the size
      const far = Math.abs(s.ymax - end) >= Math.abs(s.ymin - end) ? s.ymax : s.ymin, A = 2 * (far - end);
      if (A !== 0) for (const k2 of [1, 3]) for (const m of [5, 12]) out.push({ a1: -A, k1: m * k2 / s.xspan, a2: A, k2: k2 / s.xspan, c: end });
      return out;
    },
  },
  GAUSS: {
    reference: true, names: ['A', 'm', 's'], positive: ['s'], dose: [],
    f(x, [A, m, sd], g) {
      const z = (x - m) / sd, E = Math.exp(-0.5 * z * z);
      g[0] = E; g[1] = A * E * z / sd; g[2] = A * E * z * z / sd;
      return A * E;
    },
    starts(x, y) {
      const s = look(x, y), dip = Math.abs(s.ymin) > Math.abs(s.ymax), A = dip ? s.ymin : s.ymax, m = x[dip ? s.iMin : s.iMax];
      let sw = 0, swx = 0, sww = 0;
      for (let i = 0; i < x.length; i++) { const w = Math.max(0, y[i] / A); sw += w; swx += w * x[i]; }
      const mean = sw > 0 ? swx / sw : m;
      for (let i = 0; i < x.length; i++) { const w = Math.max(0, y[i] / A); sww += w * (x[i] - mean) * (x[i] - mean); }
      const sd = sw > 0 && sww > 0 ? Math.sqrt(sww / sw) : s.xspan / 6, out = [];
      for (const c of [m, mean]) for (const f of [1, 0.5, 2]) out.push({ A, m: c, s: sd * f });
      out.push({ A, m, s: s.xspan / 6 });
      return out;
    },
  },
  ARRHENIUS: {
    reference: true, names: ['A', 'Ea'], positive: ['A'], dose: [], domain: 'positive',
    f(x, [A, Ea], g) { const E = Math.exp(-Ea / (GAS_CONSTANT * x)); g[0] = E; g[1] = -A * E / (GAS_CONSTANT * x); return A * E; },
    // the classical line of ln(rate) against 1 / T gives the start; least squares on the rate follows
    starts(x, y) {
      const [u, v] = pick(x, y, (_, yy) => yy > 0), l = line(u.map(t => 1 / t), v.map(Math.log)), out = [];
      if (l && Number.isFinite(Math.exp(l.a))) out.push({ A: Math.exp(l.a), Ea: -l.b * GAS_CONSTANT });
      let top = 0; for (const v of y) if (Math.abs(v) > top) top = Math.abs(v); top = top || 1;
      out.push({ A: top, Ea: 0 });
      return out;
    },
  },
  // ---- statistics batch 4 (8 Dec 2026): catalogue 10.8, 10.6, 10.18 ----
  LORENTZ: {
    reference: true, names: ['A', 'm', 'w'], positive: ['w'], dose: [],
    f(x, [A, m, w], g) {
      const z = (x - m) / w, D = 1 + z * z, q = 2 * A * z / (w * D * D);
      g[0] = 1 / D; g[1] = q; g[2] = q * z;
      return A / D;
    },
    starts: peakStarts('w', 1.1774),   // half width at half height = 1.1774 SD of a bell of the same height
  },
  BOLTZMANN: {
    reference: true, names: ['bottom', 'top', 'V50', 'slope'], positive: [], dose: [],
    f(x, [bot, top, V, s], g) {
      const t = (V - x) / s, h = t >= 0 ? Math.exp(-t) / (1 + Math.exp(-t)) : 1 / (1 + Math.exp(t)), q = h * (1 - h), d = top - bot;
      g[0] = 1 - h; g[1] = h; g[2] = -d * q / s; g[3] = d * q * t / s;
      return bot + d * h;
    },
    // (bottom, top, V50, slope) and (top, bottom, V50, -slope) are the same curve: the answer is given with slope > 0,
    // so top is the plateau at large x
    canonical: ([bot, top, V, s]) => (s < 0 ? [top, bot, V, -s] : [bot, top, V, s]),
    starts(x, y) {
      const s = look(x, y), k = Math.max(1, Math.round(s.n / 6));
      const lo = s.ys.slice(0, k).reduce((a, v) => a + v, 0) / k, hi = s.ys.slice(-k).reduce((a, v) => a + v, 0) / k, mid = (lo + hi) / 2;
      let V = s.xs[0] + s.xspan / 2;
      for (let i = 1; i < s.n; i++) if ((s.ys[i - 1] - mid) * (s.ys[i] - mid) <= 0 && s.ys[i] !== s.ys[i - 1]) { V = s.xs[i - 1] + (s.xs[i] - s.xs[i - 1]) * (mid - s.ys[i - 1]) / (s.ys[i] - s.ys[i - 1]); break; }
      const out = [];
      for (const f of [0.05, 0.15, 0.4]) out.push({ bottom: lo, top: hi, V50: V, slope: f * s.xspan });
      out.push({ bottom: lo, top: hi, V50: s.xs[0] + s.xspan / 2, slope: 0.1 * s.xspan });
      return out;
    },
  },
  SEGLINE: {
    reference: true, names: ['y0', 's1', 's2', 'x0'], positive: [], dose: [],
    f(x, [y0, s1, s2, x0], g) {
      const d = x - x0;
      g[0] = 1;
      if (d < 0) { g[1] = d; g[2] = 0; g[3] = -s1; return y0 + s1 * d; }
      g[1] = 0; g[2] = d; g[3] = -s2; return y0 + s2 * d;
    },
    check(x, y) { const p = segmentProfile(x, y); return p.status === 'ok' ? null : { reason: p.reason, detail: p.detail }; },
    starts(x, y) { const p = segmentProfile(x, y); return p.status === 'ok' ? [p.start] : []; },
  },
  SINE: {
    reference: true, names: ['base', 'A', 'P', 'phi'], positive: ['P'], dose: [],
    f(x, [b, A, P, phi], g) {
      const th = 2 * Math.PI * x / P + phi, S = Math.sin(th), C = Math.cos(th);
      g[0] = 1; g[1] = S; g[2] = -A * C * 2 * Math.PI * x / (P * P); g[3] = A * C;
      return b + A * S;
    },
    // (A, phi) and (-A, phi + pi) are the same curve: the answer is given with A > 0 and -pi < phi <= pi
    canonical: ([b, A, P, phi]) => (A < 0 ? [b, -A, P, wrapPhase(phi + Math.PI)] : [b, A, P, wrapPhase(phi)]),
    starts(x, y) { return periodogram(x, y).map(s => ({ base: s.base, A: s.A, P: s.P, phi: s.phi })); },
  },
  SINEDAMP: {
    reference: true, names: ['base', 'A', 'k', 'P', 'phi'], positive: ['P'], dose: [],
    f(x, [b, A, k, P, phi], g) {
      const th = 2 * Math.PI * x / P + phi, S = Math.sin(th), C = Math.cos(th), E = Math.exp(-k * x);
      g[0] = 1; g[1] = E * S; g[2] = -A * x * E * S; g[3] = -A * E * C * 2 * Math.PI * x / (P * P); g[4] = A * E * C;
      return b + A * E * S;
    },
    canonical: ([b, A, k, P, phi]) => (A < 0 ? [b, -A, k, P, wrapPhase(phi + Math.PI)] : [b, A, k, P, wrapPhase(phi)]),
    starts(x, y) {
      const s = look(x, y), out = [];
      for (const p of periodogram(x, y)) for (const k of [0, 1 / s.xspan, 3 / s.xspan]) {
        const A = p.A * Math.exp(k * (s.xs[0] + s.xspan / 2));
        if (Number.isFinite(A)) out.push({ base: p.base, A, k, P: p.P, phi: p.phi });
      }
      return out;
    },
  },
  LQ: {
    reference: true, names: ['alpha', 'beta'], positive: [], dose: [], domain: 'nonNegative',
    f(x, [al, be], g) { const S = Math.exp(-(al * x + be * x * x)); g[0] = -x * S; g[1] = -x * x * S; return S; },
    // the line through the logarithms gives the start: -ln S = alpha D + beta D^2 (least squares through the origin)
    starts(x, y) {
      let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < x.length; i++) if (y[i] > 0) { const u = x[i], v = -Math.log(y[i]); a11 += u * u; a12 += u ** 3; a22 += u ** 4; b1 += u * v; b2 += u * u * v; }
      const det = a11 * a22 - a12 * a12, out = [];
      if (det > 0) { const al = (b1 * a22 - b2 * a12) / det, be = (a11 * b2 - a12 * b1) / det; if (Number.isFinite(al) && Number.isFinite(be)) out.push({ alpha: al, beta: be }); }
      if (a11 > 0) out.push({ alpha: b1 / a11, beta: 0 });
      out.push({ alpha: 0.1, beta: 0.01 });
      return out;
    },
  },
  VONB: {
    reference: true, names: ['Linf', 'K', 't0'], positive: ['K'], dose: [],
    f(x, [L, K, t0], g) { const E = Math.exp(-K * (x - t0)); g[0] = 1 - E; g[1] = L * (x - t0) * E; g[2] = -L * K * E; return L * (1 - E); },
    // for a given Linf, ln(1 - L / Linf) = K t0 - K t is a straight line in t
    starts(x, y) {
      const s = look(x, y), top = Math.abs(s.ymin) > Math.abs(s.ymax) ? s.ymin : s.ymax, out = [];
      for (const f of [1.02, 1.1, 1.3, 2]) {
        const L = f * top, [u, v] = pick(x, y, (_, yy) => yy / L < 1), l = line(u, v.map(t => Math.log(1 - t / L)));
        if (l && l.b < 0 && Number.isFinite(l.a / -l.b)) out.push({ Linf: L, K: -l.b, t0: l.a / -l.b });
      }
      out.push({ Linf: 1.1 * top, K: 1 / s.xspan, t0: s.xs[0] - s.xspan / 10 });
      return out;
    },
  },
  // one-site total binding (specific plus nonspecific in proportion to the ligand), Prism's "one site, total"
  BINDTOTAL: {
    reference: true, names: ['Bmax', 'Kd', 'NS'], positive: ['Kd'], dose: ['Kd'], domain: 'nonNegative',
    f(x, [B, K, N], g) { const s = K + x; g[0] = x / s; g[1] = -B * x / (s * s); g[2] = x; return B * x / s + N * x; },
    // the nonspecific slope from the upper half of the concentrations, the rest saturable
    starts(x, y) {
      const s = look(x, y), half = Math.floor(s.n / 2), l = line(s.xs.slice(half), s.ys.slice(half)), out = [];
      const pos = [...new Set(s.xs.filter(v => v > 0))], at = q => pos[Math.min(pos.length - 1, Math.floor(q * pos.length))];
      for (const N of [l && l.b > 0 ? l.b : 0, 0]) {
        let B = -Infinity;
        for (let i = half; i < s.n; i++) B = Math.max(B, s.ys[i] - N * s.xs[i]);
        for (const K of pos.length ? [...new Set([at(0.15), at(0.35), at(0.6)])] : [1]) out.push({ Bmax: Number.isFinite(B) && B > 0 ? 1.1 * B : s.ymax, Kd: K, NS: N });
      }
      return out;
    },
  },
  // one-site competitive binding on x = log10 of the competitor concentration, Hill slope -1 (Prism's "one site, fit logIC50")
  COMPETE1: {
    reference: true, names: ['bottom', 'top', 'logIC50'], positive: [], dose: [],
    f(x, [bot, top, L], g) {
      const t = Math.LN10 * (x - L), h = t >= 0 ? Math.exp(-t) / (1 + Math.exp(-t)) : 1 / (1 + Math.exp(t)), q = h * (1 - h);
      g[0] = 1 - h; g[1] = h; g[2] = (top - bot) * q * Math.LN10;
      return bot + (top - bot) * h;
    },
    starts(x, y) {
      const s = look(x, y), k = Math.max(1, Math.round(s.n / 6));
      const hi = s.ys.slice(0, k).reduce((a, v) => a + v, 0) / k, lo = s.ys.slice(-k).reduce((a, v) => a + v, 0) / k;
      return [0.25, 0.5, 0.75].map(q => ({ bottom: lo, top: hi, logIC50: s.xs[0] + q * s.xspan }));
    },
  },
};

export const EQUATIONS = Object.freeze({
  LINE: 'y = a + b x', QUAD: 'y = a + b x + c x^2', CUBIC: 'y = a + b x + c x^2 + d x^3', LOGX: 'y = a + b ln(x)', POWER: 'y = a x^b', INVERSE: 'y = a + b / x',
  HILL: 'y = Vmax x^n / (K^n + x^n)', EXP2: 'y = a1 exp(-k1 x) + a2 exp(-k2 x) + c', GAUSS: 'y = A exp(-(x - m)^2 / (2 s^2))', ARRHENIUS: 'y = A exp(-Ea / (R x))',
  LORENTZ: 'y = A / (1 + ((x - m) / w)^2)', BOLTZMANN: 'y = bottom + (top - bottom) / (1 + exp((V50 - x) / slope))',
  SEGLINE: 'y = y0 + s1 (x - x0) for x < x0, y0 + s2 (x - x0) for x >= x0', SINE: 'y = base + A sin(2 pi x / P + phi)',
  SINEDAMP: 'y = base + A exp(-k x) sin(2 pi x / P + phi)', LQ: 'y = exp(-(alpha x + beta x^2))', VONB: 'y = Linf (1 - exp(-K (x - t0)))',
  BINDTOTAL: 'y = Bmax x / (Kd + x) + NS x', COMPETE1: 'y = bottom + (top - bottom) / (1 + 10^(x - logIC50))',
  // the curves of models.mjs, so that one list names every form
  LL4: 'y = c + (d - c) / (1 + (x / e)^b)', LL3: 'y = d / (1 + (x / e)^b)', LL5: 'y = c + (d - c) / (1 + (x / e)^b)^f', MM: 'y = Vm x / (K + x)',
  EXP: 'y = a exp(k x)', EXP3: 'y = c + a exp(k x)', RISE: 'y = A (1 - exp(-k x))', GOMPERTZ: 'y = A exp(-exp(-k (x - m)))', LOGISTIC: 'y = A / (1 + exp(-k (x - m)))',
  LINPLAT: 'y = a + b x up to x = c, then flat', QUADPLAT: 'y = a + b x + q x^2 up to its turning point, then flat',
});

for (const [name, form] of Object.entries(FORMS)) {
  if (Object.hasOwn(MODELS, name) && MODELS[name] !== form) throw new Error(`forms.mjs: models.mjs already has a model named ${name}`);
  MODELS[name] = form;
}

const DOMAIN = { positive: ['x-not-positive', v => v > 0], nonzero: ['x-zero', v => v !== 0], nonNegative: ['x-negative', v => v >= 0] };
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

// The forms that are linear in their parameters: degree of the polynomial in g(x).
const LINEAR = Object.freeze({ LINE: { deg: 1, g: v => v }, QUAD: { deg: 2, g: v => v }, CUBIC: { deg: 3, g: v => v }, LOGX: { deg: 1, g: Math.log }, INVERSE: { deg: 1, g: v => 1 / v } });
const choose = (n, k) => { let c = 1; for (let i = 0; i < k; i++) c = c * (n - i) / (i + 1); return c; };

// Ordinary least squares of y on 1, u, ..., u^deg with u = (g(x) - m) / s, carried back to the powers of g(x).
function linearFit(spec, x, y) {
  const n = x.length, k = spec.deg + 1, gx = x.map(spec.g);
  if (!gx.every(Number.isFinite)) return null;
  const g0 = gx[0], m = g0 + gx.reduce((a, v) => a + (v - g0), 0) / n, sd = Math.sqrt(gx.reduce((a, v) => a + (v - m) * (v - m), 0) / n);
  if (!(sd > 0)) return null;
  const U = gx.map(v => { const u = (v - m) / sd, row = [1]; for (let j = 1; j < k; j++) row.push(row[j - 1] * u); return row; });
  const A = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => U.reduce((a, r) => a + r[i] * r[j], 0)));
  // Cholesky of the cross-products (well conditioned: u has mean 0 and SD 1)
  const L = A.map(r => r.slice());
  for (let j = 0; j < k; j++) {
    let d = L[j][j]; for (let q = 0; q < j; q++) d -= L[j][q] * L[j][q];
    if (!(d > 1e-12 * A[j][j])) return null;
    L[j][j] = Math.sqrt(d);
    for (let i = j + 1; i < k; i++) { let t = L[i][j]; for (let q = 0; q < j; q++) t -= L[i][q] * L[j][q]; L[i][j] = t / L[j][j]; }
  }
  const solve = b => { const z = b.slice(); for (let i = 0; i < k; i++) { for (let q = 0; q < i; q++) z[i] -= L[i][q] * z[q]; z[i] /= L[i][i]; } for (let i = k - 1; i >= 0; i--) { for (let q = i + 1; q < k; q++) z[i] -= L[q][i] * z[q]; z[i] /= L[i][i]; } return z; };
  const ybar = y.reduce((a, v) => a + v, 0) / n, bu = solve(Array.from({ length: k }, (_, i) => U.reduce((a, r, t) => a + r[i] * (y[t] - ybar), 0)));
  bu[0] += ybar;
  let rss = 0; for (let t = 0; t < n; t++) { let e = y[t]; for (let j = 0; j < k; j++) e -= U[t][j] * bu[j]; rss += e * e; }
  const df = n - k, s2 = rss / df, inv = Array.from({ length: k }, (_, j) => solve(Array.from({ length: k }, (_, i) => (i === j ? 1 : 0))));
  // u^c = sum_r choose(c, r) g^r (-m)^(c - r) / sd^c : T[r][c]
  const T = Array.from({ length: k }, (_, r) => Array.from({ length: k }, (_, c) => (r <= c ? choose(c, r) * (-m) ** (c - r) / sd ** c : 0)));
  const beta = T.map(row => row.reduce((a, v, c) => a + v * bu[c], 0));
  const cov = T.map(ri => T.map(rj => { let a = 0; for (let c = 0; c < k; c++) for (let d = 0; d < k; d++) a += ri[c] * inv[d][c] * rj[d]; return a * s2; }));
  return { beta, cov, rss, df };
}

export function createForms({ nls, dist } = {}) {
  if (!nls || typeof nls.fit !== 'function') throw new Error('createForms needs the fitter: createForms({ nls })');
  const modelOf = name => (typeof name !== 'string' ? null : Object.hasOwn(MODELS, name) ? MODELS[name] : Object.hasOwn(PLATEAU, name) ? PLATEAU[name] : null);

  const list = () => Object.keys(EQUATIONS).filter(k => modelOf(k)).map(form => ({ form, equation: EQUATIONS[form], parameters: modelOf(form).names.slice() }));

  function fit(form, x, y, options) {
    const model = modelOf(form);
    if (!model || !Object.hasOwn(EQUATIONS, form)) return refuse('unknown-form');
    if (options != null && (typeof options !== 'object' || Array.isArray(options))) return refuse('bad-option');
    if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return refuse('bad-data');
    for (const [name, a] of [['x', x], ['y', y]]) {
      const row = a.findIndex(isMissing);
      if (row >= 0) return refuse('missing-values', { column: name, row });
      const odd = a.findIndex(v => typeof v !== 'number' || !Number.isFinite(v));
      if (odd >= 0) return refuse('not-numeric', { column: name, row: odd });
    }
    const fixed = options && options.fixed && typeof options.fixed === 'object' ? Object.keys(options.fixed).length : 0, p = model.names.length - fixed, n = x.length;
    if (n <= p) return refuse('too-few-values', { n, parameters: p });
    // work cap (review of batch 4): the fit costs points x iterations x starts; the sine forms search a grid of periods
    const maxN = form === 'SINE' || form === 'SINEDAMP' ? 4000 : 20000;
    if (n > maxN) return refuse('too-many-values', { n, max: maxN });
    const distinct = new Set(x).size;
    if (distinct < 2) return refuse('x-constant');
    if (distinct < p) return refuse('too-few-x-values', { distinct, parameters: p });
    if (y.every(v => v === y[0])) return refuse('y-constant');
    const dom = model.domain ? DOMAIN[model.domain] : model.xNonNegative ? DOMAIN.nonNegative : null;
    if (dom) { const row = x.findIndex(v => !dom[1](v)); if (row >= 0) return refuse(dom[0], { row }); }
    const level = options && options.level != null ? options.level : 0.95;
    if (!(typeof level === 'number' && level > 0 && level < 1)) return refuse('bad-level');
    const warnings = [];
    if (Object.hasOwn(LINEAR, form)) {
      if (options && ['weights', 'fixed', 'bounds', 'starts', 'constraints'].some(k => options[k] != null)) return refuse('option-not-available', { route: 'linear-least-squares' });
      const l = linearFit(LINEAR[form], x, y);
      if (!l) return refuse('not-fitted', { detail: 'rankDeficient' });
      const estimates = {}, se = {}, intervals = {}, tq = dist && typeof dist.tInv === 'function' ? dist.tInv(1 - (1 - level) / 2, l.df) : null;
      model.names.forEach((name, j) => { estimates[name] = l.beta[j]; se[name] = Math.sqrt(l.cov[j][j]); if (tq !== null) intervals[name] = { lower: l.beta[j] - tq * se[name], upper: l.beta[j] + tq * se[name] }; });
      const sigma = Math.sqrt(l.rss / l.df), numbers = [...l.beta, ...Object.values(se), l.rss, sigma, ...Object.values(intervals).flatMap(v => [v.lower, v.upper])];
      if (!numbers.every(Number.isFinite)) return refuse('estimate-not-finite');
      return { ok: true, analysis: ANALYSIS, form, equation: EQUATIONS[form], parameters: model.names.slice(), method: 'linear-least-squares', validated: 'reference', n, df: l.df, rss: l.rss, sigma, estimates, se,
        cov: l.cov, intervals: tq === null ? null : intervals, intervalMethod: tq === null ? null : 't', level, warnings, fit: null };
    }
    if (form === 'ARRHENIUS' && x.some(v => v < 200)) warnings.push('arrhenius_needs_kelvin_values_look_like_celsius');
    let r;
    try { r = nls.fit(form, x, y, options == null ? {} : options); } catch (e) { return refuse('not-fitted', { detail: String(e && e.message || e) }); }
    if (!r || r.status !== 'ok') return refuse('not-fitted', { detail: (r && r.reason) || 'failed' });
    const estimates = {}, se = {};
    for (const name of model.names) { estimates[name] = r.estimates[name]; if (r.se && name in r.se) se[name] = r.se[name]; }
    const sigma = r.df > 0 ? Math.sqrt(r.rss / r.df) : null;
    const numbers = [...Object.values(estimates), ...Object.values(se), r.rss, ...(sigma === null ? [] : [sigma])];
    if (!numbers.every(Number.isFinite)) return refuse('estimate-not-finite');
    if (r.caution === 'severalMinima') warnings.push('several_minima');
    return { ok: true, analysis: ANALYSIS, form, equation: EQUATIONS[form], parameters: model.names.slice(), method: 'nonlinear-least-squares', validated: r.validated ?? null, n: r.n, df: r.df, rss: r.rss, sigma, estimates, se,
      intervals: null, intervalMethod: 'profile likelihood: nls.profile(fit, name)', level, warnings, fit: r };
  }

  return Object.freeze({ fit, list });
}
