// Tally engine, results: curves fitted by Poisson likelihood (catalogue row 10.24) and by robust nonlinear regression
// (row 10.11); statistics batch 22, 9 Dec 2026. MIT, Copyright (c) 2026 Daniel Brady. The curve forms are the existing
// named forms of ../nls/models.mjs and ../nls/forms.mjs (their own functions and derivatives); the starting values are the
// existing least-squares fit (forms.fit); the fitting loop is ../nls/scoring.mjs. Formulas only, from McCullagh and Nelder
// (1989) Generalized Linear Models ch. 6 and 9 (Poisson likelihood, deviance, Pearson X^2, quasi-likelihood dispersion),
// Jennrich and Moore (1975) and Green (1984) (maximum likelihood for nonlinear means by iteratively reweighted least
// squares), Motulsky and Brown (2006) BMC Bioinformatics 7:123 (robust fit and ROUT).
//
// curvePoisson({ form, x, y, exposure }, { level })   row 10.24
//   y: counts (whole numbers >= 0); exposure (optional, > 0): the mean is exposure x f(x, theta) (time or volume counted).
//   Maximises the Poisson log-likelihood sum (y ln mu - mu - ln y!) by Fisher scoring; the answer solves J' (y - mu) / mu = 0.
//   SEs from the inverse of the expected information J' diag(1 / mu) J; z tests and normal intervals. Quasi-Poisson: the
//   dispersion phi = X^2 / (n - p) (Pearson), SEs times sqrt(phi) (the estimates are the same). Goodness of fit: deviance
//   D = 2 sum (y ln(y / mu) - (y - mu)) and X^2 = sum (y - mu)^2 / mu, each against chi-square on n - p df. Warning
//   overdispersion when the Pearson P is below 0.05 (use the quasi SEs then).
// curveRobust({ form, x, y }, { q, level })   row 10.11
//   Robust fit (the paper's equations 1 and 8): theta minimises sum ln(1 + (r_i / RSDR)^2) (Lorentzian, that is Cauchy, loss),
//   RSDR = P68 x N / (N - K), P68 the 68.27th percentile of |r_i| (linear between order statistics, as rout.mjs), K the
//   number of parameters. Adaptive, as rout.mjs: from the least-squares fit RSDR is computed, theta refitted with RSDR fixed,
//   and the two repeat until RSDR changes by at most 1e-12 of itself (at most 100 rounds). No SEs for the robust fit itself
//   (as Prism: the robust fit gives the curve, not its precision). Then ROUT (q, default 0.01) flags outliers on the robust
//   residuals (rout.mjs routFlag, df N - K), and the curve is refitted by least squares to the values not flagged (forms.fit,
//   started from the robust estimates), with SEs and t intervals (the fit to report). Flags only: the data are not changed.
// Forms: every named form except SEGLINE, SINE and SINEDAMP (a breakpoint search or a periodogram start, not a smooth start).
// Parameters the form keeps positive (EC50, rates) must stay positive; a step out of that range is not taken.
// Units: the fitting loop is scaled to unit diagonal and stops at the rounding floor of its residuals (scoring.mjs). The
// robust fit is made in centred and scaled x and y where the form allows (AFFINE below; the curve is carried back exactly),
// so a large mean or other units in x or y give the same curve, RSDR (times the y scale) and flags (fix round 1, 9 Dec 2026).
// Work: at most 2000 rows; at most 200 scoring steps and 1000 trial points per fit; robust at most 100 rounds sharing one
// budget of min(4000, 2e6 / rows) trial points (not_converged when it runs out); the self-starts at most 1.6e6
// row-iterations (start below).
// Refusals { ok: false, analysis, reason }: data_missing, form_missing, unknown_form, form_not_offered, values reasons with
//   field, lengths_differ, counts_not_whole (Poisson), all_zero, bad_exposure, bad_level, bad_q, too_few_values, too_large,
//   fit_failed (the least-squares start, with detail), mean_not_positive (the curve gives a mean <= 0 at the start), not_converged,
//   not_identifiable, robust_spread_zero (RSDR at most 1e-12 of the largest |y|), y_constant (up to rounding), exact_fit,
//   too_much_work (the self-starts used their work cap, START_WORK, before any converged).
import { MODELS } from '../nls/models.mjs';
import { scoringFit } from '../nls/scoring.mjs';
import { routFlag } from './rout.mjs';
import { refuse, plain, numbers, lgamma } from './sbkit.mjs';
import { nearConstant, rssIsZero, sumSquares } from './zerotest.mjs';

const POIS = 'curve_poisson', ROB = 'curve_robust';
const NOT_OFFERED = new Set(['SEGLINE', 'SINE', 'SINEDAMP']);
const LINEAR = new Set(['LINE', 'QUAD', 'CUBIC', 'LOGX', 'INVERSE']);   // forms.fit solves these in closed form
// rows; trial points per fit (Poisson); robust: trial points over all rounds, 4000 or fewer so that rows x trial points stay
// within 2e6 (1000 at 2000 rows, about 0.6 s); the self-starts: rows x iterations (START_WORK, about 1.8 s at most), at most
// START_ITER iterations per start when they are run one at a time
const MAX_N = 2000, EVALS = 1000, robEvals = n => Math.min(4000, Math.floor(2e6 / n)), START_WORK = 1.6e6, START_ITER = 150;

// Robust fits are made in centred and scaled units where the form allows: x = mx + sx u, y = my + sy v, and the form at
// (u, theta') is the form at (x, theta) with theta = AFFINE[form][2](theta', mx, sx, my, sy), exactly (the same map with
// (-mx / sx, 1 / sx, -my / sy, 1 / sy) goes back). Modes: x 'shift' (mean and SD), 'scale' (x kept >= 0 or on the log
// scale: mx = 0, sx = largest |x|), 'shift1' (mean only, sx = 1); y 'shift' (mean and SD) or 'scale' (my = 0, sy = largest
// |y|). Forms not listed are fitted in the units given.
const ex = Math.exp;
const AFFINE = {
  LINE: ['shift', 'shift', ([a, b], mx, sx, my, sy) => { const B = sy * b / sx; return [my + sy * a - B * mx, B]; }],
  EXP: ['shift', 'scale', ([a, k], mx, sx, my, sy) => { const K = k / sx; return [sy * a * ex(-K * mx), K]; }],
  EXP3: ['shift', 'shift', ([a, k, c], mx, sx, my, sy) => { const K = k / sx; return [sy * a * ex(-K * mx), K, my + sy * c]; }],
  EXP2: ['shift', 'shift', ([a1, k1, a2, k2, c], mx, sx, my, sy) => { const K1 = k1 / sx, K2 = k2 / sx; return [sy * a1 * ex(K1 * mx), K1, sy * a2 * ex(K2 * mx), K2, my + sy * c]; }],
  LL4: ['scale', 'shift', ([b, c, d, e], mx, sx, my, sy) => [b, my + sy * c, my + sy * d, sx * e]],
  LL5: ['scale', 'shift', ([b, c, d, e, f], mx, sx, my, sy) => [b, my + sy * c, my + sy * d, sx * e, f]],
  LL3: ['scale', 'scale', ([b, d, e], mx, sx, my, sy) => [b, sy * d, sx * e]],
  MM: ['scale', 'scale', ([V, K], mx, sx, my, sy) => [sy * V, sx * K]],
  HILL: ['scale', 'scale', ([V, K, h], mx, sx, my, sy) => [sy * V, sx * K, h]],
  RISE: ['scale', 'scale', ([A, k], mx, sx, my, sy) => [sy * A, k / sx]],
  POWER: ['scale', 'scale', ([a, b], mx, sx, my, sy) => [sy * a * Math.pow(sx, -b), b]],
  ARRHENIUS: ['scale', 'scale', ([A, E], mx, sx, my, sy) => [sy * A, sx * E]],
  INVERSE: ['scale', 'shift', ([a, b], mx, sx, my, sy) => [my + sy * a, sy * sx * b]],
  LOGX: ['scale', 'shift', ([a, b], mx, sx, my, sy) => [my + sy * a - sy * b * Math.log(sx), sy * b]],
  BINDTOTAL: ['scale', 'scale', ([B, K, N], mx, sx, my, sy) => [sy * B, sx * K, sy * N / sx]],
  GAUSS: ['shift', 'scale', ([A, m, w], mx, sx, my, sy) => [sy * A, mx + sx * m, sx * w]],
  LORENTZ: ['shift', 'scale', ([A, m, w], mx, sx, my, sy) => [sy * A, mx + sx * m, sx * w]],
  LOGISTIC: ['shift', 'scale', ([A, k, m], mx, sx, my, sy) => [sy * A, k / sx, mx + sx * m]],
  GOMPERTZ: ['shift', 'scale', ([A, k, m], mx, sx, my, sy) => [sy * A, k / sx, mx + sx * m]],
  VONB: ['shift', 'scale', ([L, K, t], mx, sx, my, sy) => [sy * L, K / sx, mx + sx * t]],
  BOLTZMANN: ['shift', 'shift', ([b, t, V, s], mx, sx, my, sy) => [my + sy * b, my + sy * t, mx + sx * V, sx * s]],
  COMPETE1: ['shift1', 'shift', ([b, t, L], mx, sx, my, sy) => [my + sy * b, my + sy * t, mx + L]],
};
// -> { m: [mx, sx, my, sy], toUser(theta'), toInner(theta) } (the identity for a form not listed or when the start does not
// carry over to finite values)
function affineFor(form, x, y, th0) {
  const id = { m: [0, 1, 0, 1], toUser: t => Array.from(t), toInner: t => Array.from(t) };
  if (!Object.hasOwn(AFFINE, form)) return id;
  const [xm, ym, T] = AFFINE[form], n = x.length;
  const ms = v => { let m = 0; for (const a of v) m += a; m /= n; let q = 0; for (const a of v) q += (a - m) * (a - m); return [m, Math.sqrt(q / n)]; };
  const big = v => { let b = 0; for (const a of v) b = Math.max(b, Math.abs(a)); return b; };
  const [mx, sx] = xm === 'shift' ? ms(x) : xm === 'shift1' ? [ms(x)[0], 1] : [0, big(x)];
  const [my, sy] = ym === 'shift' ? ms(y) : [0, big(y)];
  if (!(sx > 0 && sy > 0 && Number.isFinite(mx + sx + my + sy))) return id;
  const toUser = t => T(t, mx, sx, my, sy), toInner = t => T(t, -mx / sx, 1 / sx, -my / sy, 1 / sy);
  const t0 = toInner(th0);
  if (!t0.every(Number.isFinite) || !toUser(t0).every(Number.isFinite)) return id;
  return { m: [mx, sx, my, sy], toUser, toInner };
}

export function createCurveLik({ forms, dist }) {
  const zq = level => -dist.normInv((1 - level) / 2);
  function common(id, q, o, allowed) {
    if (!plain(q)) return { bad: refuse(id, 'data_missing') };
    for (const k of Object.keys(o)) if (!allowed.includes(k)) return { bad: refuse(id, 'option_not_taken', { option: k }) };
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return { bad: refuse(id, 'bad_level') };
    if (typeof q.form !== 'string') return { bad: refuse(id, 'form_missing') };
    if (!Object.hasOwn(MODELS, q.form)) return { bad: refuse(id, 'unknown_form') };
    if (NOT_OFFERED.has(q.form)) return { bad: refuse(id, 'form_not_offered') };
    const X = numbers(q.x), Y = numbers(q.y);
    if (X.reason) return { bad: refuse(id, X.reason, { field: 'x' }) };
    if (Y.reason) return { bad: refuse(id, Y.reason, { field: 'y' }) };
    const x = X.values, y = Y.values, model = MODELS[q.form], p = model.names.length;
    if (y.length !== x.length) return { bad: refuse(id, 'lengths_differ') };
    if (x.length > MAX_N) return { bad: refuse(id, 'too_large') };
    if (x.length <= p + 1) return { bad: refuse(id, 'too_few_values', { n: x.length, parameters: p }) };
    const pos = model.names.map(nm => (model.positive || []).includes(nm));
    return { x, y, model, p, level, pos };
  }
  // least-squares start through forms.fit; -> { theta } or { bad }. Work cap (fix round 2, 9 Dec 2026): the self-starts cost
  // rows x iterations (up to 500 per start, 24 starts for LL5), 14 to 27 s on 2000 rows of noise. When the self-starts could
  // exceed START_WORK row-iterations they are run one at a time, each with at most the iterations left (a start that fails
  // is charged its whole allowance; a start outside a parameter's range is passed over), and the best (least RSS) is kept,
  // as forms.fit keeps it; too_much_work when the work runs out before any start converges. Within the cap the answer is
  // the one forms.fit gives with all the starts at once.
  function start(id, form, x, y, model) {
    const sets = LINEAR.has(form) || typeof model.starts !== 'function' ? [] : model.starts(x, y), n = x.length;
    if (sets.length * 500 * n <= START_WORK) {
      const r = forms.fit(form, x, y, {});
      if (!r.ok) return { bad: refuse(id, 'fit_failed', { detail: String(r.reason || 'failed').slice(0, 100) }) };
      return { theta: model.names.map(nm => r.estimates[nm]), ls: r };
    }
    const positive = model.positive || [];
    let left = Math.floor(START_WORK / n), best = null, why = 'failed', spent = false;
    for (const st of sets) {
      if (left < 1) { spent = true; break; }
      if (positive.some(nm => !(st[nm] > 0))) continue;
      const maxIter = Math.min(START_ITER, left), r = forms.fit(form, x, y, { starts: [st], control: { maxIter } });
      const run = r.ok && r.fit && r.fit.runs && r.fit.runs[0];
      if (r.ok) { left -= run && Number.isFinite(run.iterations) ? Math.max(1, run.iterations) : maxIter; if (!best || r.rss < best.rss) best = r; }
      else { left -= maxIter; why = r.reason || why; }
    }
    if (!best) return { bad: spent ? refuse(id, 'too_much_work') : refuse(id, 'fit_failed', { detail: String(why).slice(0, 100) }) };
    return { theta: model.names.map(nm => best.estimates[nm]), ls: best };
  }
  const canon = (model, th) => (typeof model.canonical === 'function' ? model.canonical(th) : th);

  function curvePoisson(input, options = {}) {
    try { return poisson(input, plain(options) ? options : {}); } catch (e) { return refuse(POIS, 'internal_error', { detail: String((e && e.message) || e).slice(0, 200) }); }
  }
  function poisson(q, o) {
    const C = common(POIS, q, o, ['level']);
    if (C.bad) return C.bad;
    const { x, y, model, p, level, pos } = C, n = x.length;
    if (y.some(v => v < 0 || !Number.isInteger(v))) return refuse(POIS, 'counts_not_whole');
    if (y.every(v => v === 0)) return refuse(POIS, 'all_zero');
    let t = null;
    if (q.exposure !== undefined) {
      const T = numbers(q.exposure);
      if (T.reason || T.values.length !== n || T.values.some(v => !(v > 0))) return refuse(POIS, 'bad_exposure');
      t = T.values;
    }
    const rate = t ? y.map((v, i) => v / t[i]) : y;
    if (nearConstant(rate)) return refuse(POIS, 'y_constant');
    const S = start(POIS, q.form, x, rate, model);
    if (S.bad) return S.bad;
    const g = new Array(p);
    const at = th => {
      for (let j = 0; j < p; j++) if (pos[j] && !(th[j] > 0)) return null;
      const J = new Array(n), r = new Float64Array(n), w = new Float64Array(n), mu = new Float64Array(n), sv = new Float64Array(n);
      let D = 0;
      for (let i = 0; i < n; i++) {
        const ti = t ? t[i] : 1, m = ti * model.f(x[i], th, g);
        if (!(m > 0) || !Number.isFinite(m)) return null;
        const row = new Float64Array(p);
        for (let j = 0; j < p; j++) { row[j] = ti * g[j]; if (!Number.isFinite(row[j])) return null; }
        J[i] = row; mu[i] = m; r[i] = y[i] - m; w[i] = 1 / m; sv[i] = y[i] + m;
        D += 2 * ((y[i] > 0 ? y[i] * Math.log(y[i] / m) : 0) - (y[i] - m));
      }
      return Number.isFinite(D) ? { Q: Math.max(D, 0), J, w, r, mu, s: sv } : null;
    };
    if (!at(Float64Array.from(S.theta))) return refuse(POIS, 'mean_not_positive');
    let F = scoringFit({ p, at, theta0: S.theta });
    if (!F.ok) return refuse(POIS, F.reason);
    // the form's canonical order of an answer with two equal forms (4PL with c <= d, ...): the same curve, so a fit from the
    // swapped values stops at once and its covariance is in the reported order
    const ct = canon(model, F.theta);
    if (ct.some((v, j) => v !== F.theta[j])) { F = scoringFit({ p, at, theta0: ct }); if (!F.ok) return refuse(POIS, F.reason); }
    const mu = F.last.mu, df = n - p;
    let X2 = 0, ll = 0;
    for (let i = 0; i < n; i++) { X2 += (y[i] - mu[i]) ** 2 / mu[i]; ll += y[i] * Math.log(mu[i]) - mu[i] - lgamma(y[i] + 1); }
    const phi = X2 / df, z = zq(level);
    const th = F.theta, est = Object.create(null), rows = [];
    model.names.forEach((nm, j) => {
      const b = th[j], se = Math.sqrt(F.Hinv[j][j]), seq = se * Math.sqrt(phi);
      est[nm] = b;
      rows.push({ name: nm, estimate: b, se, z: b / se, p: 2 * dist.normSf(Math.abs(b / se)), interval: [b - z * se, b + z * se],
        quasi: { se: seq, z: b / seq, p: 2 * dist.normSf(Math.abs(b / seq)), interval: [b - z * seq, b + z * seq] } });
    });
    const warnings = [];
    const pPearson = dist.chi2Sf(X2, df);
    if (pPearson < 0.05) warnings.push('overdispersion_use_quasi');
    return { ok: true, analysis: POIS, form: q.form, parameters: model.names.slice(), method: 'poisson_maximum_likelihood', n, df, level,
      coefficients: rows, estimates: { ...est }, logLik: ll, deviance: F.Q, devianceP: dist.chi2Sf(F.Q, df), pearson: X2, pearsonP: pPearson, dispersion: phi,
      exposure: !!t, fitted: Array.from(mu), iterations: F.iterations, warnings };
  }

  function curveRobust(input, options = {}) {
    try { return robust(input, plain(options) ? options : {}); } catch (e) { return refuse(ROB, 'internal_error', { detail: String((e && e.message) || e).slice(0, 200) }); }
  }
  function robust(q, o) {
    const C = common(ROB, q, o, ['level', 'q']);
    if (C.bad) return C.bad;
    const Q = o.q === undefined ? 0.01 : o.q;
    if (!(typeof Q === 'number' && Q > 0 && Q < 0.5)) return refuse(ROB, 'bad_q');
    const { x, y, model, p, level, pos } = C, n = x.length, K = p;
    if (nearConstant(y)) return refuse(ROB, 'y_constant');
    const S = start(ROB, q.form, x, y, model);
    if (S.bad) return S.bad;
    let big = 0; for (const v of y) big = Math.max(big, Math.abs(v));
    // the fit is made in centred and scaled units where the form allows (AFFINE above); u, v the data in those units
    const Af = affineFor(q.form, x, y, S.theta), [mx, sx, my, sy] = Af.m;
    const u = x.map(a => (a - mx) / sx), v = y.map(a => (a - my) / sy);
    const g = new Array(p), absr = new Float64Array(n);
    const rsdrOf = r => {
      for (let i = 0; i < n; i++) absr[i] = Math.abs(r[i]);
      const s = Float64Array.from(absr).sort(), h = 0.6827 * (n - 1), lo = Math.floor(h), f = h - lo;
      return (lo + 1 < n ? s[lo] + f * (s[lo + 1] - s[lo]) : s[lo]) * n / (n - K);
    };
    const fitAt = sc => th => {
      for (let j = 0; j < p; j++) if (pos[j] && !(th[j] > 0)) return null;
      const J = new Array(n), r = new Float64Array(n), w = new Float64Array(n), sv = new Float64Array(n);
      let Qv = 0;
      for (let i = 0; i < n; i++) {
        const fv = model.f(u[i], th, g);
        if (!Number.isFinite(fv)) return null;
        const row = Float64Array.from(g);
        if (row.some(c => !Number.isFinite(c))) return null;
        const ri = v[i] - fv, z = ri / sc;
        J[i] = row; r[i] = ri; w[i] = 1 / (1 + z * z); sv[i] = Math.abs(v[i]) + Math.abs(fv); Qv += Math.log1p(z * z);
      }
      return Number.isFinite(Qv) ? { Q: sc * sc * Qv, J, w, r, s: sv } : null;
    };
    const residIn = th => { const r = new Float64Array(n); for (let i = 0; i < n; i++) r[i] = v[i] - model.f(u[i], th, g); return r; };
    let thIn = Af.toInner(S.theta), sc = rsdrOf(residIn(thIn)), rounds = 0, done = false, F = null, budget = robEvals(n), rIn = null;
    for (; rounds < 100; rounds++) {
      if (!(sy * sc > 1e-12 * big)) return refuse(ROB, 'robust_spread_zero');
      if (budget <= 0) break;
      F = scoringFit({ p, at: fitAt(sc), theta0: thIn, maxEvals: budget });
      if (!F.ok) return refuse(ROB, F.reason);
      budget -= F.evals;
      thIn = F.theta; rIn = F.last.r;
      const sn = rsdrOf(rIn);
      if (Math.abs(sn - sc) <= 1e-12 * sc) { sc = sn; done = true; break; }
      sc = sn;
    }
    if (!done) return refuse(ROB, 'not_converged');
    // back to the user's units: the curve exactly, the residuals and RSDR times sy
    const th = Af.toUser(thIn);
    sc *= sy;
    if (!(sc > 1e-12 * big)) return refuse(ROB, 'robust_spread_zero');
    const r = Array.from(rIn, a => a * sy), abs = r.map(Math.abs), { p: pv, flag } = routFlag(abs, sc, n - K, Q, dist);
    if (pv.some(u => !Number.isFinite(u))) return refuse(ROB, 'not_converged');
    const flagged = [], kx = [], ky = [];
    for (let i = 0; i < n; i++) { if (flag[i]) flagged.push(i + 1); else { kx.push(x[i]); ky.push(y[i]); } }
    const warnings = [];
    let cleaned = null;
    if (kx.length > p + 1) {
      // started from the robust estimates (the forms solved in closed form take no start)
      const L = forms.fit(q.form, kx, ky, LINEAR.has(q.form) ? { level } : { level, starts: [Object.fromEntries(model.names.map((nm, j) => [nm, th[j]]))] });
      if (L.ok) {
        const tq = dist.tInv(1 - (1 - level) / 2, L.df), intervals = Object.create(null);
        for (const nm of model.names) intervals[nm] = [L.estimates[nm] - tq * L.se[nm], L.estimates[nm] + tq * L.se[nm]];
        let ym = 0; for (const v of ky) ym += v; ym /= ky.length;
        let tss = 0; for (const v of ky) tss += (v - ym) ** 2;
        if (rssIsZero(L.rss, tss, sumSquares(ky))) warnings.push('fit_without_outliers_exact');
        else cleaned = { n: L.n, df: L.df, rss: L.rss, sigma: L.sigma, estimates: { ...L.estimates }, se: { ...L.se }, intervals: { ...intervals }, intervalMethod: 'wald_t' };
      } else warnings.push('fit_without_outliers_failed');
    } else warnings.push('too_few_values_left_after_outliers');
    const ct = canon(model, th), est = Object.create(null);
    model.names.forEach((nm, j) => { est[nm] = ct[j]; });
    return { ok: true, analysis: ROB, form: q.form, parameters: model.names.slice(), method: 'robust_lorentzian', n, level,
      robust: { estimates: { ...est }, rsdr: sc, df: n - K, rounds: rounds + 1, residuals: Array.from(r), weights: Array.from(r, v => 1 / (1 + (v / sc) ** 2)) },
      outliers: { method: 'rout', q: Q, flagged, nFlagged: flagged.length, p: pv }, fitWithoutOutliers: cleaned, warnings };
  }
  return { curvePoisson, curveRobust };
}
