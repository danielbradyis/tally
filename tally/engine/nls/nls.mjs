// Tally nonlinear least squares (TA-E-5). Clean-room from the formulas in Moré 1978 (scaled
// Levenberg-Marquardt), Nielsen 1999 (damping update), Bates and Watts 1988 and Seber and Wild
// 1989 (Gauss-Newton covariance, profile t), Brent 1973 (root-finding).
// Usage: const nls = createNls({ la, tInv, fInv, fSf }); la from ../linalg/linalg.mjs, tInv, fInv and fSf from ./boost-dist.mjs (loadDist; fSf only for testParameter).
//
// Fitting. Residuals r = sqrt(w) (y - f). Each step solves, by the linalg QR,
//   min || [J D^-1; sqrt(lambda) I] s + [r; 0] ||,  step = D^-1 s,
// with D_j the largest norm of column j of J seen so far (Moré's scaling). lambda starts at 1e-3;
// after an accepted step lambda *= max(1/3, 1 - (2 rho - 1)^3) with rho the gain ratio, after a
// rejected one lambda *= nu, nu *= 2. Stops (converged) on any of:
//   gradient: max_j |J_j' r| / (|J_j| |r|) <= 1e-10, or RSS = 0;
//   step:     |D step| <= 1e-12 (|D u| + 1e-12), and the gradient measure <= 1e-6 (else it fails);
//   RSS:      an accepted step lowers RSS by <= 1e-15 RSS.
// Fails (no estimate, only the reason) after 500 iterations, at lambda > 1e20, or on a
// non-finite start.
// Bounds are by TRANSFORMATION, not projection: a parameter with a lower bound L is fitted as
// L + exp(u), with an upper bound U as U - exp(u), with both as L + (U - L)/(1 + exp(-u)).
// Positive parameters (EC50, Km, rates) are lower-bounded at 0, so they are fitted on the log scale.
// Covariance: Gauss-Newton s^2 (J'J)^-1 only, J on the natural scale at the solution, by QR of
// the unit-norm columns. Wald intervals are information; the reported interval is profile().
import { MODELS, INHIBITION, PLATEAU, edModel, edOfE, ratioModel, sharedRatioModel } from './models.mjs';
import { addConstraints } from './constrain.mjs';
import { addMore } from './more.mjs';

export const STATE = { VALUE: 'value', OPEN: 'open', NOT_COMPUTED: 'notComputed' };  // 'open' = not bounded by the data
const EPS = 2 ** -52;
const DEF = { maxIter: 500, gtol: 1e-10, gtolLoose: 1e-6, xtol: 1e-12, ftol: 1e-15, lambda0: 1e-3, lambdaMax: 1e20 };

function transform(lo, hi) {
  const L = Number.isFinite(lo), U = Number.isFinite(hi);
  if (L && U) return { toNat: u => lo + (hi - lo) / (1 + Math.exp(-u)), toInt: t => Math.log((t - lo) / (hi - t)), d: (u, t) => (t - lo) * (hi - t) / (hi - lo), lo, hi };
  if (L) return { toNat: u => lo + Math.exp(u), toInt: t => Math.log(t - lo), d: (u, t) => t - lo, lo, hi: Infinity };
  if (U) return { toNat: u => hi - Math.exp(u), toInt: t => Math.log(hi - t), d: (u, t) => -(hi - t), lo: -Infinity, hi };
  return { toNat: u => u, toInt: t => t, d: () => 1, lo: -Infinity, hi: Infinity };
}

// Brent's method on [a, b] with f(a), f(b) of opposite sign; NaN if f turns non-finite.
function brent(f, a, b, fa, fb, tol) {
  let c = a, fc = fa, d = b - a, e = d;
  for (let it = 0; it < 200; it++) {
    if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = e = b - a; }
    if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const tol1 = 2 * EPS * Math.abs(b) + 0.5 * tol, xm = 0.5 * (c - b);
    if (Math.abs(xm) <= tol1 || fb === 0) return b;
    if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
      const s = fb / fa;
      let p, q;
      if (a === c) { p = 2 * xm * s; q = 1 - s; }
      else { const qq = fa / fc, r = fb / fc; p = s * (2 * xm * qq * (qq - r) - (b - a) * (r - 1)); q = (qq - 1) * (r - 1) * (s - 1); }
      if (p > 0) q = -q;
      p = Math.abs(p);
      if (2 * p < Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = xm; e = d; }
    } else { d = xm; e = d; }
    a = b; fa = fb;
    b += Math.abs(d) > tol1 ? d : (xm > 0 ? tol1 : -tol1);
    fb = f(b);
    if (!Number.isFinite(fb)) return NaN;
  }
  return NaN;
}

/**
 * Fieller (1954) limits of a ratio R = a / b of two estimates with variances va, vb and covariance cab; t the
 * two-sided t quantile on the df of the variance estimate. g = t^2 vb / b^2;
 * limits = [R - g cab/vb +- (t/b) sqrt(va - 2 R cab + R^2 vb - g (va - cab^2/vb))] / (1 - g).
 * g >= 1 (b not distinguishable from 0): the set is not a bounded interval, both limits 'open'.
 * Used by edRatio (below) and by the parallel-line and slope-ratio assays (../lm/assay.mjs).
 */
export function fiellerRatio({ a, b, R = a / b, va, vb, cab, t }) {
  const g = t * t * vb / (b * b);
  const open = { state: STATE.OPEN, value: null };
  if (!(g < 1)) return { lo: open, hi: open, g };
  const disc = va - 2 * R * cab + R * R * vb - (g > 0 ? g * (va - cab * cab / vb) : 0); // vb = 0 (a denominator known exactly): g = 0, no 0 / 0
  if (!(disc >= 0)) return { lo: open, hi: open, g };   // guard only: cannot happen for g < 1 and a positive semi-definite covariance
  const c = R - (g > 0 ? g * cab / vb : 0), h = (t / Math.abs(b)) * Math.sqrt(disc);
  return { lo: { state: STATE.VALUE, value: (c - h) / (1 - g) }, hi: { state: STATE.VALUE, value: (c + h) / (1 - g) }, g };
}

export function createNls({ la, tInv, fInv, fSf }) {
  if (!la || typeof la.lstsq !== 'function' || typeof tInv !== 'function' || typeof fInv !== 'function') throw new TypeError('createNls: needs { la, tInv, fInv }');

  // The problem: data, model, transforms, and which parameters are free.
  function problem(model, x, y, w, fixed, bounds) {
    const p = model.names.length, n = x.length;
    const tr = model.names.map(nm => {
      const b = (bounds && Object.hasOwn(bounds, nm) && bounds[nm]) || {};
      const lo = b.lower ?? (model.positive.includes(nm) ? 0 : -Infinity);
      return transform(lo, b.upper ?? Infinity);
    });
    const free = [];
    model.names.forEach((nm, j) => { if (!(fixed && Object.hasOwn(fixed, nm))) free.push(j); });
    const sw = w ? w.map(Math.sqrt) : null, g = new Array(p);
    // Residuals and their Jacobian at natural parameters th; internal = on the fitted (u) scale.
    function at(th, internal) {
      const m = free.length, r = new Array(n), J = Array.from({ length: n }, () => new Array(m));
      const sc = free.map(j => (internal ? tr[j].d(0, th[j]) : 1));
      let S = 0;
      for (let i = 0; i < n; i++) {
        const f = model.f(x[i], th, g), s = sw ? sw[i] : 1;
        if (!Number.isFinite(f)) return null;
        r[i] = s * (y[i] - f); S += r[i] * r[i];
        for (let k = 0; k < m; k++) {
          const v = -s * g[free[k]] * sc[k];
          if (!Number.isFinite(v)) return null;
          J[i][k] = v;
        }
      }
      return Number.isFinite(S) ? { r, J, S } : null;
    }
    let yy = 0;
    for (let i = 0; i < n; i++) yy += (w ? w[i] : 1) * y[i] * y[i];
    return { model, x, y, w, fixed: fixed || {}, bounds, p, n, tr, free, at, yy };
  }

  // Levenberg-Marquardt from natural start th0 (fixed entries already set). -> { ok, reason, th, S, iter }
  function lm(pb, th0, opt) {
    const o = { ...DEF, ...opt }, { free, tr, n } = pb, m = free.length;
    let th = th0.slice();
    for (const j of free) if (!(th[j] > tr[j].lo && th[j] < tr[j].hi)) return { ok: false, reason: 'startOutsideBounds' };
    let cur = pb.at(th, true);
    if (!cur) return { ok: false, reason: 'startNotFinite' };
    if (m === 0) return { ok: true, th, S: cur.S, iter: 0 };
    let u = free.map(j => tr[j].toInt(th[j]));
    const D = new Array(m).fill(0);
    let lambda = o.lambda0, nu = 2;
    for (let iter = 1; iter <= o.maxIter; iter++) {
      const { r, J, S } = cur;
      let gcos = 0;
      for (let k = 0; k < m; k++) {
        let nn = 0, gk = 0;
        for (let i = 0; i < n; i++) { nn += J[i][k] * J[i][k]; gk += J[i][k] * r[i]; }
        nn = Math.sqrt(nn);
        D[k] = Math.max(D[k], nn);
        if (nn > 0 && S > 0) gcos = Math.max(gcos, Math.abs(gk) / (nn * Math.sqrt(S)));
      }
      if (S === 0 || gcos <= o.gtol) return { ok: true, th, S, iter };
      const dk = D.map(v => v || 1), sl = Math.sqrt(lambda);
      const A = [], rhs = [];
      for (let i = 0; i < n; i++) { A.push(J[i].map((v, k) => v / dk[k])); rhs.push(-r[i]); }
      for (let k = 0; k < m; k++) { const row = new Array(m).fill(0); row[k] = sl; A.push(row); rhs.push(0); }
      const step = la.lstsq(A, rhs).coefficients.map((v, k) => v / dk[k]);
      let trial = null, uNew = null, thNew = null;
      if (step.every(Number.isFinite)) {
        let sn = 0, un = 0;
        for (let k = 0; k < m; k++) { sn += (dk[k] * step[k]) ** 2; un += (dk[k] * u[k]) ** 2; }
        // A vanishing step ends the run: converged only if the gradient is small too (1e-6),
        // or the fit is exact (RSS <= 1e-24 sum w y^2, where the gradient measure is rounding noise).
        if (Math.sqrt(sn) <= o.xtol * (Math.sqrt(un) + o.xtol)) return gcos <= o.gtolLoose || S <= 1e-24 * pb.yy ? { ok: true, th, S, iter } : { ok: false, reason: 'noProgress', iter, th, S };
        uNew = u.map((v, k) => v + step[k]);
        thNew = th.slice();
        free.forEach((j, k) => { thNew[j] = tr[j].toNat(uNew[k]); });
        if (free.every(j => thNew[j] > tr[j].lo && thNew[j] < tr[j].hi)) trial = pb.at(thNew, true);
      }
      if (trial && trial.S < S) {
        let lin = 0;
        for (let i = 0; i < n; i++) { let v = r[i]; for (let k = 0; k < m; k++) v += J[i][k] * step[k]; lin += v * v; }
        const pred = S - lin, rho = pred > 0 ? (S - trial.S) / pred : 1;
        const drop = S - trial.S;
        u = uNew; th = thNew; cur = trial;
        lambda *= Math.max(1 / 3, 1 - (2 * rho - 1) ** 3); nu = 2;
        if (drop <= o.ftol * S) return { ok: true, th, S: cur.S, iter };
      } else {
        lambda *= nu; nu *= 2;
        if (lambda > o.lambdaMax) return { ok: false, reason: 'noProgress', iter, th, S: cur.S };
      }
    }
    return { ok: false, reason: 'iterationLimit', iter: o.maxIter, th, S: cur.S };
  }

  const twoSided = (level, df) => tInv(1 - (1 - level) / 2, df);
  const f1 = (level, df) => fInv(level, 1, df); // F(1, df) quantile: the profile cutoff

  // validated 'reference' only where a reference case covers the fit: a reference model, unweighted, no
  // parameter fixed by the user, and no bound active at the solution (within 1e-6 relative of the bound;
  // a slack bound gives the unbounded answer). Weighted, fixed and binding-bound fits are 'selfOnly'.
  // tolerance scale for a bound: the largest positive dose for a dose parameter (doses may be molar), else 1
  function boundScale(pb, k) { if (!pb.model.dose.includes(k)) return 1; let m = 0; for (const v of pb.x) if (v > m) m = v; return m > 0 ? m : 1; }
  function referenceCovered(pb, th) {
    const scale = k => boundScale(pb, k);
    if (!pb.model.reference || pb.w || Object.keys(pb.fixed).length) return false;
    if (pb.bounds) for (const k of Object.keys(pb.bounds)) {
      const j = pb.model.names.indexOf(k), b = pb.bounds[k], v = th[j];
      for (const L of [b.lower, b.upper]) if (L != null && Math.abs(v - L) <= 1e-6 * Math.max(Math.abs(L), scale(k))) return false;
    }
    return true;
  }

  // The one identifiability rule (status 'boundary', reason 'notIdentifiable'; estimates and SEs kept for
  // display, ed, edRatio and profile refuse it). Either
  //   runaway: a dose parameter beyond 3 decades of the positive doses (the profile search bound), or
  //   singular: the information nearly singular, max_j [(J'J)^-1]_jj > 1e10 with unit-norm columns of J
  //     (the variance inflation factor; reference fits reach 7e4, flat fits 1e18).
  const VIF_MAX = 1e10;
  function notIdentifiable(pb, th, vif) {
    let pmin = Infinity, pmax = -Infinity;
    for (const v of pb.x) if (v > 0) { if (v < pmin) pmin = v; if (v > pmax) pmax = v; }
    // an EDp beyond the doses is extrapolation (ed gives extrapolated: true), not a runaway fit
    const run = pb.model.edOf ? [] : pb.model.dose.filter(nm => { const v = th[pb.model.names.indexOf(nm)]; return pmax > 0 && (v > 1000 * pmax || v < pmin / 1000); });
    const big = Math.max(...vif);
    if (run.length) return { kind: 'runaway', parameters: run };
    if (!(big <= VIF_MAX)) return { kind: 'singular', vif: big };
    return null;
  }

  // Estimates, Gauss-Newton covariance and the Wald information at a converged solution.
  function summarise(pb, th, S, level, extra) {
    const { model, free, n } = pb, m = free.length, df = n - m;
    const out = { status: 'ok', reason: null, validated: referenceCovered(pb, th) ? 'reference' : 'selfOnly', model, n, p: m, df, rss: S, names: model.names.slice(), estimates: {}, fixed: { ...pb.fixed }, level, ...extra };
    model.names.forEach((nm, j) => { out.estimates[nm] = th[j]; });
    Object.defineProperty(out, 'pb', { value: pb });       // kept for profile(), not listed
    Object.defineProperty(out, 'theta', { value: th.slice() });
    if (df <= 0 || m === 0) return { status: 'failed', reason: 'noResidualDf', model, n, p: m };
    const { r, J } = pb.at(th, false);
    const norm = free.map((_, k) => Math.sqrt(J.reduce((s, row) => s + row[k] * row[k], 0)));
    if (norm.some(v => !(v > 0))) return { status: 'failed', reason: 'rankDeficient', model, n, p: m };
    const q = la.lstsq(J.map(row => row.map((v, k) => v / norm[k])), r.map(v => -v), { tol: 1e-10 });
    if (q.rank < m) return { status: 'failed', reason: 'rankDeficient', model, n, p: m };
    const s2 = S / df, tc = twoSided(level, df);
    out.sigma = Math.sqrt(s2);
    out.cov = free.map((_, a) => free.map((__, b) => s2 * q.xtxInv[a][b] / (norm[a] * norm[b])));
    out.covNames = free.map(j => model.names[j]);
    out.se = {}; out.wald = {};
    free.forEach((j, k) => {
      const nm = model.names[j], est = th[j], se = Math.sqrt(out.cov[k][k]);
      out.se[nm] = se;
      out.wald[nm] = { lo: est - tc * se, hi: est + tc * se, t: est / se };
      if (est > 0) { out.wald[nm].logLo = est * Math.exp(-tc * se / est); out.wald[nm].logHi = est * Math.exp(tc * se / est); out.wald[nm].logSe = se / est; }
    });
    const why = notIdentifiable(pb, th, free.map((_, k) => q.xtxInv[k][k]));
    if (why) { out.status = 'boundary'; out.reason = 'notIdentifiable'; out.identifiability = why; out.validated = 'selfOnly'; }
    return out;
  }

  const plain = o => o !== null && typeof o === 'object' && !Array.isArray(o);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  // control: only the known settings, each a finite number > 0. Used by fit, profile and (through fit) ed.
  function badControl(c) {
    if (c == null) return false;
    if (!plain(c)) return true;
    for (const k of Object.keys(c)) if (!Object.hasOwn(DEF, k) || !fin(c[k]) || !(c[k] > 0)) return true;
    return false;
  }
  function checkData(model, x, y, o) {
    const num = a => Array.isArray(a) && a.every(fin);
    if (!num(x) || !num(y) || x.length !== y.length || x.length === 0) return 'badData';
    if (model.xNonNegative && x.some(v => v < 0)) return 'badData';
    const w = o.weights;
    if (w != null && (!num(w) || w.length !== x.length || w.some(v => !(v > 0)))) return 'badWeights';
    if (o.fixed != null) {
      if (!plain(o.fixed)) return 'badOptions';
      for (const k of Object.keys(o.fixed)) if (!model.names.includes(k) || !fin(o.fixed[k])) return 'badOptions';
    }
    if (o.bounds != null) {
      if (!plain(o.bounds)) return 'badBounds';
      for (const k of Object.keys(o.bounds)) {
        const b = o.bounds[k];
        if (!model.names.includes(k) || !plain(b)) return 'badBounds';
        if ((b.lower != null && !fin(b.lower)) || (b.upper != null && !fin(b.upper)) || (b.lower != null && b.upper != null && !(b.lower < b.upper))) return 'badBounds';
      }
    }
    if (o.starts != null) {
      if (!Array.isArray(o.starts)) return 'badOptions';
      for (let i = 0; i < o.starts.length; i++) if (!plain(o.starts[i])) return 'badOptions';   // an index loop: holes count
    }
    if (badControl(o.control)) return 'badOptions';
    return null;
  }

  // Self-starts outside a user's bound are moved just inside it (1% of the range, or of max(|bound|,
  // distance, scale) for a one-sided bound), so a bound never fails a fit only because of a start.
  function inside(pb, th) {
    for (const j of pb.free) {
      const { lo, hi } = pb.tr[j], v = th[j];
      if (v > lo && v < hi) continue;
      const nm = pb.model.names[j];
      if (Number.isFinite(lo) && Number.isFinite(hi)) th[j] = v <= lo ? lo + 0.01 * (hi - lo) : hi - 0.01 * (hi - lo);
      else if (v <= lo) th[j] = lo + 0.01 * Math.max(Math.abs(lo), lo - v, boundScale(pb, nm));
      else th[j] = hi - 0.01 * Math.max(Math.abs(hi), v - hi, boundScale(pb, nm));
    }
  }
  // User bounds that the point th presses against: within 1e-4 of max(|bound|, scale). The transformed
  // fit approaches a binding bound only asymptotically, so such a point is checked by atBound.
  const HUG = 1e-4;
  function hugs(pb, th) {
    const out = [];
    if (pb.bounds) for (const k of Object.keys(pb.bounds)) {
      const j = pb.model.names.indexOf(k), b = pb.bounds[k];
      if (!pb.free.includes(j)) continue;
      // a range narrower than twice the test distance can press both sides: the nearer one is taken
      let pick = null;
      for (const [side, L] of [['lower', b.lower], ['upper', b.upper]]) {
        const dist = L == null ? Infinity : Math.abs(th[j] - L);
        if (dist <= HUG * Math.max(Math.abs(L), boundScale(pb, k)) && (!pick || dist < pick.dist)) pick = { parameter: k, side, bound: L, dist };
      }
      if (pick) out.push({ parameter: pick.parameter, side: pick.side, bound: pick.bound });
    }
    return out;
  }
  // A binding bound (decision of 19 November 2026, QUESTIONS.md, "NLS binding bound"): the parameters
  // pressed against their bounds are fixed at the bounds and the rest refitted; if the Kuhn-Tucker sign
  // condition holds there (the RSS would fall only by crossing each bound, within 1e-6 relative), the
  // answer is that fit with status 'boundary', reason 'atBound', atBound: [{ parameter, side, bound }].
  // Its SEs are conditional on the bound (the bounded parameter has none); ed, edRatio and profile
  // refuse it. If the condition fails, null: the bounded fit stands as it is.
  // Every free parameter on a bound: nothing is left to fit; the RSS at that corner, df = n, no SEs.
  function corner(model, pb, fixed, level) {
    const th = model.names.map(nm => fixed[nm]), sub = problem(model, pb.x, pb.y, pb.w, fixed, undefined), a = sub.at(th, false);
    if (!a) return { status: 'failed', reason: 'startNotFinite' };
    const g = { status: 'ok', reason: null, model, n: pb.n, p: 0, df: pb.n, rss: a.S, sigma: Math.sqrt(a.S / pb.n), names: model.names.slice(), estimates: {}, level, se: {}, wald: {}, cov: [], covNames: [] };
    model.names.forEach((nm, j) => { g.estimates[nm] = th[j]; });
    Object.defineProperty(g, 'pb', { value: sub });
    Object.defineProperty(g, 'theta', { value: th });
    return g;
  }
  function atBound(model, pb, th, S, level, options, runs, caution) {
    const at = hugs(pb, th);
    const fixed = { ...pb.fixed }, bounds = {};
    for (const a of at) fixed[a.parameter] = a.bound;
    for (const k of Object.keys(pb.bounds)) if (!Object.hasOwn(fixed, k)) bounds[k] = pb.bounds[k];
    const start = {};
    model.names.forEach((nm, j) => { start[nm] = th[j]; });
    const allHeld = pb.free.every(j => Object.hasOwn(fixed, model.names[j]));
    const g = allHeld ? corner(model, pb, fixed, level) : fit(model, pb.x, pb.y, { weights: pb.w || undefined, fixed, bounds: Object.keys(bounds).length ? bounds : undefined, starts: [start], level, control: options.control });
    // the refit on the bound failed: no estimate, but the reason names the bound (never a silent hugging fit)
    if (!g.pb || (g.status !== 'ok' && g.reason !== 'atBound')) return { status: 'failed', reason: 'atBoundRefitFailed', refitReason: g.reason || null, atBound: at, runs };
    if (!(g.rss <= S * (1 + 1e-6) + 1e-12 * pb.yy)) return null;      // the refit must be no worse than the bounded run
    // Kuhn-Tucker: dRSS/dtheta at the refit, scaled by max(|bound|, scale)/RSS; >= -1e-6 at a lower bound, <= 1e-6 at an upper one
    const q = new Array(model.names.length), grad = new Array(model.names.length).fill(0);
    for (let i = 0; i < pb.n; i++) {
      const f = model.f(pb.x[i], g.theta, q), w = pb.w ? pb.w[i] : 1;
      for (let j = 0; j < grad.length; j++) grad[j] += -2 * w * (pb.y[i] - f) * q[j];
    }
    const rs = g.rss > 0 ? g.rss : 1;
    for (const a of at) {
      const j = model.names.indexOf(a.parameter), s = grad[j] * Math.max(Math.abs(a.bound), boundScale(pb, a.parameter)) / rs;
      if (!(a.side === 'lower' ? s >= -1e-6 : s <= 1e-6)) return null;
    }
    g.status = 'boundary'; g.reason = 'atBound'; g.validated = 'selfOnly';
    g.atBound = [...at, ...(g.atBound || [])];
    g.fixed = { ...pb.fixed };
    g.runs = runs; if (caution) g.caution = caution;
    delete g.alternative;
    return g;
  }

  /**
   * fit(model, x, y, { weights, starts, fixed, bounds, level }) -> the result (validated:
   * 'reference' = checked against R, 'selfOnly' = not yet validated against another tool), or
   * { status: 'failed', reason }. model: a name in MODELS. starts: array of { name: value } sets
   * (default: the model's own); every set is fitted and the lowest RSS wins. caution is
   * 'severalMinima' when two converged runs end more than 1e-6 apart in relative RSS.
   * The lowest RSS is the least-squares answer and is always the one reported, never a branch
   * chosen by sign (decision of 18 November 2026, QUESTIONS.md, "5PL several minima"). With
   * severalMinima, alternative is the lowest of the other minima as a full fit of its own, plus
   * deltaRss, rssMin (the reported RSS) and indistinguishable: true when its RSS is within the
   * level's region, RSS <= rssMin (1 + F(level; 1, df)/df), the profile cutoff. The confidence region
   * then has a piece round each fit: profile() of either gives that piece's limits (cutoff from
   * rssMin) and says otherPiece. To ask for one branch, pass a bound (for 5PL, b > 0).
   */
  function fit(modelName, x, y, options) {
    if (options == null) options = {};
    if (!plain(options)) return { status: 'failed', reason: 'badOptions' };
    if (options.constraints != null) return constrained(modelName, x, y, options);
    const model = typeof modelName === 'string' ? (Object.hasOwn(MODELS, modelName) ? MODELS[modelName] : Object.hasOwn(PLATEAU, modelName) ? PLATEAU[modelName] : null) : modelName;
    if (!model || !Array.isArray(model.names) || typeof model.f !== 'function') return { status: 'failed', reason: 'unknownModel' };
    if (typeof modelName !== 'string' && !Object.values(MODELS).includes(model) && !Object.values(MODELS).includes(model.edOf) && !Object.values(MODELS).includes(model.ratioOf) && !Object.values(MODELS).includes(model.sharedOf) && !Object.values(MODELS).includes(model.constrainedOf) && !Object.values(INHIBITION).includes(model.inhibitionOf) && !Object.values(PLATEAU).includes(model)) return { status: 'failed', reason: 'unknownModel' };
    const bad = checkData(model, x, y, options);
    if (bad) return { status: 'failed', reason: bad };
    const level = options.level ?? 0.95;
    if (!(fin(level) && level > 0 && level < 1)) return { status: 'failed', reason: 'badLevel' };
    const userStarts = !!(options.starts && options.starts.length);
    // a model's own refusal of the data (the plateau models: no plateau in the data), unless the caller gives starts, weights, fixed values or bounds
    if (typeof model.check === 'function' && !userStarts && !options.weights && !options.fixed && !options.bounds) { const why = model.check(x, y); if (why) return { status: 'failed', reason: why.reason, detail: why.detail }; }
    const pb = problem(model, x, y, options.weights || null, options.fixed, options.bounds);
    const sets = userStarts ? options.starts : model.starts(x, y);
    const runs = [], ends = [], fails = [];
    let best = null;
    for (const s of sets) {
      const th0 = model.names.map(nm => (Object.hasOwn(pb.fixed, nm) ? pb.fixed[nm] : Object.hasOwn(s, nm) ? s[nm] : NaN));
      if (!th0.every(fin)) { runs.push({ ok: false, reason: 'badStart' }); continue; }
      if (!userStarts) inside(pb, th0);
      const res = lm(pb, th0, options.control);
      runs.push({ ok: res.ok, reason: res.reason || null, rss: res.ok ? res.S : null, iterations: res.iter });
      if (res.ok) ends.push(res); else if (res.th) fails.push(res);
      if (res.ok && (!best || res.S < best.S)) best = res;
    }
    if (!best) {
      // a run that failed while running into a bound: the answer may be on the bound (atBound below)
      let near = null;
      for (const r of fails) if (hugs(pb, r.th).length && (!near || r.S < near.S)) near = r;
      const at = near && atBound(model, pb, near.th, near.S, level, options, runs);
      if (at && at.status === 'boundary') return at;     // otherwise the runs' own failure reason (never a bound claimed from a failed refit)
      return { status: 'failed', reason: runs.length ? (runs.find(r => r.reason === 'iterationLimit') ? 'notConverged' : runs[0].reason) : 'noStart', runs };
    }
    const scale = best.S > 0 ? best.S : 1;
    const caution = runs.some(r => r.ok && (r.rss - best.S) / scale > 1e-6) ? 'severalMinima' : null;
    const th = model.canonical && !Object.keys(pb.fixed).length && !pb.bounds ? model.canonical(best.th) : best.th;
    if (hugs(pb, th).length) { const at = atBound(model, pb, th, best.S, level, options, runs, caution); if (at) return at; }
    // a run that stopped while running into a bound below the best interior RSS: the bound answer wins
    let lower = null;
    for (const r of fails) if (r.S < best.S && hugs(pb, r.th).length && (!lower || r.S < lower.S)) lower = r;
    if (lower) { const at = atBound(model, pb, lower.th, lower.S, level, options, runs, 'severalMinima'); if (at && at.status === 'boundary' && at.rss < best.S) return at; }
    const out = summarise(pb, th, best.S, level, { caution, iterations: best.iter });
    out.runs = runs;
    if (caution && out.status === 'ok') {
      let alt = null;
      for (const r of ends) if ((r.S - best.S) / scale > 1e-6 && (!alt || r.S < alt.S)) alt = r;
      const ath = model.canonical && !Object.keys(pb.fixed).length && !pb.bounds ? model.canonical(alt.th) : alt.th;
      const cut = best.S * (1 + f1(level, out.df) / out.df);
      const a = summarise(pb, ath, alt.S, level, { iterations: alt.iter, rssMin: best.S, deltaRss: alt.S - best.S, indistinguishable: alt.S <= cut });
      out.alternative = a.status === 'ok' ? a : { status: 'failed', reason: a.reason, rss: alt.S, rssMin: best.S, deltaRss: alt.S - best.S, indistinguishable: alt.S <= cut };
    }
    return out;
  }

  /**
   * profile(fit, name, { level }) -> { lo, hi, cutoffRss }, each limit { state, value }.
   * The limit is where the profile RSS (name held, the rest refitted, warm-started) reaches
   * RSS (1 + F(1, df; level)/df), found by Brent. state 'open' = "not bounded by the data":
   * no crossing up to the search bound, which is 3 decades beyond the positive doses for a dose
   * parameter, otherwise 1,000 x max(|estimate|, SE) either side; a bound that reaches the
   * parameter's own boundary stops at 1e-6 of the distance from the estimate to it.
   * The walk outwards doubles its step; after a failed refit it halves the step and grows by 1.25.
   * state 'notComputed' = refits kept failing (12 retries), or one found a lower RSS than the fit.
   * The cutoff uses the lowest RSS (f.rssMin on an alternative fit, else f.rss). otherPiece: true
   * when the region has another piece (an indistinguishable alternative minimum), so these limits
   * describe only the piece round this fit; the other piece comes from profile(f.alternative).
   */
  function profile(f, name, options) {
    if (!plain(options)) options = {};
    const nc = { state: STATE.NOT_COMPUTED, value: null };
    if (!f || f.status !== 'ok' || !f.pb || !f.se || typeof name !== 'string' || !Object.hasOwn(f.se, name)) return { lo: nc, hi: nc, cutoffRss: null };
    if (badControl(options.control) || (options.level != null && !(fin(options.level) && options.level > 0 && options.level < 1))) return { lo: nc, hi: nc, cutoffRss: null };
    const level = options.level ?? f.level, pb = f.pb, model = pb.model, j = model.names.indexOf(name);
    const est = f.theta[j], se = f.se[name], tr = pb.tr[j];
    const rssMin = Number.isFinite(f.rssMin) && f.rssMin > 0 && f.rssMin <= f.rss ? f.rssMin : f.rss;
    const cutoff = rssMin * (1 + f1(level, f.df) / f.df);
    const otherPiece = rssMin < f.rss ? f.rss < cutoff : !!(f.alternative && f.alternative.rss <= cutoff);
    if (f.rss >= cutoff) return { lo: nc, hi: nc, cutoffRss: cutoff, otherPiece };
    let lo, hi;
    let pmin = Infinity, pmax = -Infinity;
    for (const v of pb.x) if (v > 0) { if (v < pmin) pmin = v; if (v > pmax) pmax = v; }
    if (model.dose.includes(name) && pmax > 0) { lo = Math.min(pmin, est) / 1000; hi = Math.max(pmax, est) * 1000; }
    else { const span = 1000 * Math.max(Math.abs(est), se); lo = est - span; hi = est + span; }
    if (lo <= tr.lo) lo = tr.lo + 1e-6 * (est - tr.lo);
    if (hi >= tr.hi) hi = tr.hi - 1e-6 * (tr.hi - est);
    const u0 = tr.toInt(est), seU = se / Math.abs(tr.d(u0, est));
    const side = (dir, bound) => {
      const uEnd = tr.toInt(bound), seen = [{ v: u0, th: f.theta }];
      const sub = problem(model, pb.x, pb.y, pb.w, { ...pb.fixed, [name]: est }, pb.bounds);
      let failed = false;
      const g = v => {
        let near = seen[0];
        for (const s of seen) if (Math.abs(s.v - v) < Math.abs(near.v - v)) near = s;
        const th0 = near.th.slice();
        th0[j] = tr.toNat(v);
        const res = lm(sub, th0, options.control);
        if (!res.ok || res.S < f.rss * (1 - 1e-9)) { failed = true; return NaN; }
        seen.push({ v, th: res.th });
        return res.S - cutoff;
      };
      let h = 0.5 * twoSided(level, f.df) * (Number.isFinite(seU) && seU > 0 ? seU : 0.1 * Math.max(1, Math.abs(u0)));
      let a = u0, fa = f.rss - cutoff, grow = 2, retries = 0;
      for (let k = 0; k < 400; k++) {
        let b = a + dir * h, last = false;
        if ((b - uEnd) * dir >= 0) { b = uEnd; last = true; }
        const fb = g(b);
        if (failed) {                      // a refit failed: come back with a shorter, slower walk
          if (++retries > 12) return nc;
          failed = false; h /= 2; grow = 1.25;
          continue;
        }
        if (fb > 0) {
          const root = brent(g, a, b, fa, fb, 1e-13 * Math.max(1, Math.abs(b)));
          return failed || !Number.isFinite(root) ? nc : { state: STATE.VALUE, value: tr.toNat(root) };
        }
        if (last) return { state: STATE.OPEN, value: null };
        a = b; fa = fb; h *= grow;
      }
      return nc;
    };
    return { lo: side(-1, lo), hi: side(1, hi), cutoffRss: cutoff, otherPiece };
  }

  /**
   * ed(fit, p, { level }) for LL4, LL3 and LL5 fits: the dose giving p percent of the change, made a
   * parameter by refitting (edModel) and profiled. countedFrom says which asymptote p is counted
   * from ('d' when b > 0, 'c' when b < 0). se and wald (natural and log scale) are the
   * delta-method information line; profile is the reported interval. p must be a number
   * (text such as '50' is a programming error: TypeError); a number outside (0, 100) fails.
   */
  function ed(f, p, options) {
    if (typeof p !== 'number') throw new TypeError('ed: p must be a number');
    if (!plain(options)) options = {};
    if (!f || f.status !== 'ok' || !f.pb) return { status: 'failed', reason: f && f.status === 'boundary' ? f.reason : 'noFit' };
    const pb = f.pb, model = edModel(pb.model, p);
    if (!model || Object.keys(pb.fixed).length || (pb.bounds && Object.hasOwn(pb.bounds, 'e'))) return { status: 'failed', reason: 'notAvailable' };  // a bound on e is not a bound on EDp
    const f2 = fit(model, pb.x, pb.y, { weights: pb.w || undefined, starts: [edStart(f, p)], bounds: pb.bounds, level: options.level ?? f.level, control: options.control });
    if (f2.status !== 'ok' || !f2.se) return { status: 'failed', reason: f2.reason || 'noFit' };
    let lo = Infinity, hi = -Infinity;
    for (const v of pb.x) if (v > 0) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const extrapolated = !(f2.estimates.ED >= lo && f2.estimates.ED <= hi);   // outside the positive doses, either side
    return { status: 'ok', p, countedFrom: f.theta[0] > 0 ? 'd' : 'c', extrapolated, estimate: f2.estimates.ED, se: f2.se.ED, wald: f2.wald.ED, profile: profile(f2, 'ED', options), fit: f2 };
  }
  // Start for an EDp refit: the fit's own estimates with e replaced by its EDp.
  function edStart(f, p) {
    const names = f.pb.model.names, th = f.theta, iF = names.indexOf('f'), start = {};
    names.forEach((nm, k) => { start[nm === 'e' ? 'ED' : nm] = nm === 'e' ? edOfE(p, th[0], th[k], iF < 0 ? 1 : th[iF]) : th[k]; });
    return start;
  }

  /**
   * edRatio(fit1, fit2, p, { level }) -> the ratio R = EDp(curve 1) / EDp(curve 2) (relative potency,
   * as drc's EDcomp), from a joint refit of both curves with R as a parameter (ratioModel): the
   * pooled residual variance on n1 + n2 - p1 - p2 df, delta-method se and Wald (information), and
   * the profile of R (the reported interval; F(1, df) cutoff on the joint RSS). Both fits must be
   * of the same model (LL4, LL3 or LL5), with no fixed parameter and no bound on e, both weighted or
   * neither. countedFrom1/2 as in ed(): with slopes of opposite sign the two EDp count from different asymptotes. p as in ed(),
   * or two numbers [p1, p2]: R = EDp1(curve 1) / EDp2(curve 2) (drc EDcomp with percVec c(p1, p2)).
   */
  function percents(p, who) {
    if (typeof p === 'number') return [p, p];
    if (Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number') return [p[0], p[1]];
    throw new TypeError(`${who}: p must be a number or two numbers`);
  }
  function edRatio(f1, f2, p, options) {
    const [pA, pB] = percents(p, 'edRatio');
    if (!plain(options)) options = {};
    if (!f1 || f1.status !== 'ok' || !f1.pb || !f2 || f2.status !== 'ok' || !f2.pb) return { status: 'failed', reason: f1 && f1.status === 'boundary' ? f1.reason : f2 && f2.status === 'boundary' ? f2.reason : 'noFit' };
    const a = f1.pb, b = f2.pb;
    if (!plain(a.fixed) || !plain(b.fixed) || !Array.isArray(f1.theta) || !Array.isArray(f2.theta) || ![a.x, a.y, b.x, b.y].every(Array.isArray)) return { status: 'failed', reason: 'noFit' };
    if (!a.w !== !b.w) return { status: 'failed', reason: 'mixedWeights' };   // one pooled variance needs one weighting
    if (a.model !== b.model) return { status: 'failed', reason: 'differentModels' };
    const model = ratioModel(a.model, pA, a.x, b.x, pB);
    if (!model || Object.keys(a.fixed).length || Object.keys(b.fixed).length) return { status: 'failed', reason: 'notAvailable' };
    const bounds = {};
    for (const [pb, sfx] of [[a, '.1'], [b, '.2']]) if (pb.bounds) for (const k of Object.keys(pb.bounds)) {
      if (k === 'e') return { status: 'failed', reason: 'notAvailable' };
      bounds[k + sfx] = pb.bounds[k];
    }
    const s1 = edStart(f1, pA), s2 = edStart(f2, pB), start = {};
    for (const k of Object.keys(s1)) start[k === 'ED' ? 'ED.1' : k + '.1'] = s1[k];
    for (const k of Object.keys(s2)) start[k === 'ED' ? 'R' : k + '.2'] = k === 'ED' ? s1.ED / s2.ED : s2[k];
    const y = a.y.concat(b.y), x = y.map((_, i) => i);
    const w = a.w ? a.w.concat(b.w) : undefined;
    const fr = fit(model, x, y, { weights: w, starts: [start], bounds: Object.keys(bounds).length ? bounds : undefined, level: options.level ?? f1.level, control: options.control });
    if (fr.status !== 'ok' || !fr.se) return { status: 'failed', reason: fr.reason || 'noFit' };
    const R = fr.estimates.R, ed1 = fr.estimates['ED.1'];
    return { status: 'ok', p, countedFrom1: f1.theta[0] > 0 ? 'd' : 'c', countedFrom2: f2.theta[0] > 0 ? 'd' : 'c', estimate: R, se: fr.se.R, wald: fr.wald.R, df: fr.df, ed1, ed2: ed1 / R, profile: profile(fr, 'R', options), fieller: fieller(fr), fit: fr };
  }

  /**
   * edRatioShared(sharedFit, p, { curves, level, control }) -> R = EDp1(curve i) / EDp2(curve j) from a
   * fitShared() result (drc EDcomp on a pmodels fit): the shared fit reparametrised with R as a
   * parameter (sharedRatioModel) and refitted from the shared estimates; same RSS, df and residual
   * variance as the shared fit. curves: two 1-based curve numbers (default [1, 2]); p as in edRatio.
   * Gives estimate, se, wald (information), df, ed1, ed2, countedFrom1/2, profile (the reported
   * interval), fieller (information), fit. Refusals: noFit (or the fit's boundary reason),
   * notAvailable (model not LL4, LL3 or LL5), eShared (e common to the curves), badCurves.
   */
  function edRatioShared(fs, p, options) {
    const [pA, pB] = percents(p, 'edRatioShared');
    if (!plain(options)) options = {};
    if (!fs || fs.status !== 'ok' || !fs.pb) return { status: 'failed', reason: fs && fs.status === 'boundary' ? fs.reason : 'noFit' };
    const sm = fs.pb.model, base = sm.sharedOf;
    if (!base || !Array.isArray(sm.xs) || !Array.isArray(sm.at) || !Array.isArray(sm.shared) || !plain(fs.pb.fixed) || !Array.isArray(fs.theta) || !Array.isArray(sm.names) || !Array.isArray(fs.pb.x) || !Array.isArray(fs.pb.y) || sm.at.length !== sm.groups || sm.xs.length !== sm.groups || ![MODELS.LL4, MODELS.LL3, MODELS.LL5].includes(base) || Object.keys(fs.pb.fixed).length || fs.pb.bounds) return { status: 'failed', reason: 'notAvailable' };
    if (sm.shared.includes('e')) return { status: 'failed', reason: 'eShared' };
    const cv = options.curves ?? [1, 2];
    if (!Array.isArray(cv) || cv.length !== 2 || !cv.every(c => Number.isInteger(c) && c >= 1 && c <= sm.groups) || cv[0] === cv[1]) return { status: 'failed', reason: 'badCurves' };
    const ci = cv[0] - 1, cj = cv[1] - 1;
    if (!(pA > 0 && pA < 100 && pB > 0 && pB < 100)) return { status: 'failed', reason: 'notAvailable' };
    const model = sharedRatioModel(base, sm.xs, sm.shared, ci, cj, pA, pB);
    if (!model) return { status: 'failed', reason: 'notAvailable' };
    const iB = base.names.indexOf('b'), iEe = base.names.indexOf('e'), iF = base.names.indexOf('f');
    const nat = gi => sm.at[gi].map(pos => fs.theta[pos]);
    const edOf = (gi, pp) => { const t = nat(gi); return edOfE(pp, t[iB], t[iEe], iF < 0 ? 1 : t[iF]); };
    const start = {};
    sm.names.forEach((nm, j) => { start[nm] = fs.theta[j]; });
    for (let gi = 0; gi < sm.groups; gi++) start[model.names[sm.at[gi][iEe]]] = edOf(gi, gi === cj ? pB : pA);
    const e1 = edOf(ci, pA), e2 = edOf(cj, pB);
    start[model.edName] = e1; start.R = e1 / e2;
    const fr = fit(model, fs.pb.x, fs.pb.y, { weights: fs.pb.w || undefined, starts: [start], level: options.level ?? fs.level, control: options.control });
    if (fr.status !== 'ok' || !fr.se) return { status: 'failed', reason: fr.reason || 'noFit' };
    const R = fr.estimates.R, ed1 = fr.estimates[model.edName];
    return { status: 'ok', p, curves: cv.slice(), countedFrom1: nat(ci)[iB] > 0 ? 'd' : 'c', countedFrom2: nat(cj)[iB] > 0 ? 'd' : 'c', estimate: R, se: fr.se.R, wald: fr.wald.R, df: fr.df, ed1, ed2: ed1 / R, profile: profile(fr, 'R', options), fieller: fieller(fr, model.edName), fit: fr };
  }
  // Fieller limits for R = a/b, a = ED1, b = ED2 = ED1/R (Fieller 1954; drc EDcomp interval = 'fieller'),
  // from the Gauss-Newton covariance of (ED.1, R) carried to (a, b) by the delta method (exact for
  // a reparametrisation of the same fit). With t the two-sided t quantile on the joint df and
  // g = t^2 vb / b^2: limits = [R - g cab/vb +- (t/b) sqrt(va - 2 R cab + R^2 vb - g (va - cab^2/vb))] / (1 - g).
  // g >= 1 (ED2 not distinguishable from 0): the set is not a bounded interval (either the line outside
  // two points or the whole line; not told apart here), both limits 'open'.
  // Information beside the profile limits (the reported interval).
  function fieller(fr, edName = 'ED.1') {
    const i = fr.covNames.indexOf(edName), k = fr.covNames.indexOf('R'), V = fr.cov;
    const a = fr.estimates[edName], R = fr.estimates.R, b = a / R;
    const va = V[i][i], vR = V[k][k], vaR = V[i][k];
    const vb = va / (R * R) - 2 * vaR * a / R ** 3 + vR * a * a / R ** 4, cab = va / R - vaR * a / (R * R);
    return fiellerRatio({ a, b, R, va, vb, cab, t: twoSided(fr.level, fr.df) });
  }

  /**
   * testParameter(fit, name, value, { level, control }): is the fitted parameter different from a value the user states
   * (row 10.25; for example EC50 against a published 3.5, a slope against 1, a bottom against 0)?
   *   wald     t = (estimate - value) / SE on the residual df, two-sided p; `log` (estimate and value both > 0) is the
   *            same on the log scale, t = ln(estimate / value) / (SE / estimate). Information, as the Wald interval.
   *   profile  the test the profile interval inverts (Bates and Watts 1988, profile t; Seber and Wild 1989, section 5.2;
   *            the extra sum-of-squares F test of Motulsky and Christopoulos 2004 for "a parameter against a hypothetical
   *            value"): the curve is refitted with the parameter held at the value, F = (RSS0 - RSS) / (RSS / df) on 1 and
   *            df, tau = sign(estimate - value) sqrt(F), p = P(F(1, df) > F). RSS is the lowest RSS, as in profile().
   *            state 'notComputed' with a reason when the refit fails (then the Wald line is what is reported).
   *   interval, inside   profile(fit, name, { level }) and whether the value lies inside it (null when a limit on the
   *            value's side was not computed). inside is true exactly when the profile p is above 1 - level.
   *   reported 'profile' or 'wald', and p and differs (p < 1 - level) from that line.
   * Failed (status 'failed'): noFit (the fit is not ok), unknownParameter (not a fitted parameter of this fit: a fixed one
   * has nothing to test), badValue (not a finite number), valueOutsideRange (the parameter cannot take the value: an EC50
   * of 0 or below, or a value outside the bounds given to the fit; `range` says which), badOptions, notAvailable (no fSf).
   */
  function testParameter(f, name, value, options) {
    if (options == null) options = {};
    if (!plain(options) || badControl(options.control) || (options.level != null && !(fin(options.level) && options.level > 0 && options.level < 1))) return { status: 'failed', reason: 'badOptions' };
    if (typeof fSf !== 'function') return { status: 'failed', reason: 'notAvailable' };
    if (!f || f.status !== 'ok' || !f.pb || !f.se) return { status: 'failed', reason: f && f.status === 'boundary' ? f.reason : 'noFit' };
    if (typeof name !== 'string' || !Object.hasOwn(f.se, name)) return { status: 'failed', reason: 'unknownParameter' };
    if (!fin(value)) return { status: 'failed', reason: 'badValue' };
    const pb = f.pb, model = pb.model, j = model.names.indexOf(name), tr = pb.tr[j], est = f.theta[j], se = f.se[name], df = f.df, level = options.level ?? f.level;
    if (!(value > tr.lo && value < tr.hi)) return { status: 'failed', reason: 'valueOutsideRange', parameter: name, value, range: { lower: tr.lo, upper: tr.hi } };
    const pOf = t => (Number.isFinite(t) ? fSf(t * t, 1, df) : null), tc = twoSided(level, df);
    const t = (est - value) / se, wald = { t, p: pOf(t), lo: est - tc * se, hi: est + tc * se };
    if (est > 0 && value > 0) { const tl = Math.log(est / value) / (se / est); wald.log = { t: tl, p: pOf(tl) }; }
    // the refit with the parameter held at the value: from the fitted values, and by steps from the estimate (each from the
    // one before, as profile() walks); the lower RSS of the two
    const rssMin = Number.isFinite(f.rssMin) && f.rssMin > 0 && f.rssMin <= f.rss ? f.rssMin : f.rss;
    const held = v => problem(model, pb.x, pb.y, pb.w, { ...pb.fixed, [name]: v }, pb.bounds);
    const at = (v, from) => { const th0 = from.slice(); th0[j] = v; const r = lm(held(v), th0, options.control); return r.ok && Number.isFinite(r.S) ? r : null; };
    let best = at(value, f.theta);
    { const u0 = tr.toInt(est), u1 = tr.toInt(value), K = 8; let th = f.theta, ok = true;
      for (let k = 1; k <= K && ok; k++) { const r = at(k === K ? value : tr.toNat(u0 + (u1 - u0) * k / K), th); if (r) { th = r.th; if (k === K && (!best || r.S < best.S)) best = r; } else ok = false; } }
    let profileTest;
    if (!best) profileTest = { state: STATE.NOT_COMPUTED, reason: 'refitFailed' };
    else if (best.S < f.rss * (1 - 1e-9)) profileTest = { state: STATE.NOT_COMPUTED, reason: 'refitBelowFit', rss0: best.S };   // the fit given was not the lowest
    else if (!(rssMin > 0)) profileTest = { state: STATE.NOT_COMPUTED, reason: 'exactFit', rss0: best.S };
    else { const F = Math.max(0, (best.S - rssMin) / (rssMin / df)); profileTest = { state: STATE.VALUE, F, tau: Math.sign(est - value) * Math.sqrt(F), df1: 1, df2: df, p: fSf(F, 1, df), rss0: best.S, rss: rssMin }; }
    const interval = profile(f, name, { level, control: options.control });
    const side = value < est ? interval.lo : interval.hi, inRange = value < est ? value >= side.value : value <= side.value;
    const inside = value === est ? true : side.state === STATE.VALUE ? inRange : side.state === STATE.OPEN ? true : null;
    const reported = profileTest.state === STATE.VALUE ? 'profile' : 'wald', p = reported === 'profile' ? profileTest.p : wald.p;
    return { status: 'ok', parameter: name, value, estimate: est, se, df, level, wald, profile: profileTest, interval, inside, reported, p, differs: p === null ? null : p < 1 - level };
  }

  const constrained = addConstraints({ fit, la });
  return { fit, profile, ed, edRatio, edRatioShared, testParameter, ...addMore({ fit, la, tInv, fSf }), models: Object.keys(MODELS), inhibitionModels: Object.keys(INHIBITION) };
}
