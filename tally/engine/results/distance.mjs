// Tally engine, results: conventional distance sampling (catalogue row 18.9): half-normal and hazard-rate detection functions
// for line and point transects, density with its delta-method variance.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Buckland, Anderson, Burnham, Laake, Borchers and Thomas (2001)
// Introduction to Distance Sampling, chapter 3 (sections 3.3 to 3.6); formulas only.
//   Detection: half-normal g(x) = exp(-x^2 / (2 s^2)); hazard-rate g(x) = 1 - exp(-(x / s)^-b), b = 1 + exp(eta) > 1.
//   Line transects: f(x) = g(x) / mu, mu = int_0^w g (effective strip half-width); point transects: f(r) = r g(r) / nu,
//   nu = int_0^w r g(r) dr (effective detection radius rho = sqrt(2 nu)). Half-normal integrals in closed form (normal tail
//   from the distribution module); hazard-rate by 40-panel 20-point Gauss-Legendre (relative error far below 1e-10).
//   Maximum likelihood in log s (and eta) by BFGS from several starts (./mlkit.mjs; convergence stated in the result);
//   covariance from the finite-difference Hessian.
//   Density: lines D = n / (2 L mu); points D = n / (2 pi T nu) (T the number of point visits). Variance (Buckland et al.
//   2001, eq. 3.68): cv(D)^2 = cv(n)^2 + cv(mu)^2, var(mu) by the delta method (gradient by central differences);
//   var(n) between transects (eq. 3.78, for lines and points alike with effort l_k): L / (K - 1) sum l_k (n_k / l_k - n / L)^2;
//   without transects, var(n) = n (Poisson, a warning says so). Interval: log-normal (eq. 3.71) with t on Satterthwaite
//   degrees of freedom (eq. 3.75): df = cv(D)^4 / (cv(n)^4 / (K - 1) + cv(mu)^4 / (n - q)).
//   Truncation: distances beyond w are left out (their number is returned); w defaults to the largest distance.
// createDistance({ dist }).distanceSampling({ distances, transect, transects, effort }, { design, key, w, level })
//   design 'line' (default) or 'point'; key 'half-normal' (default), 'hazard-rate' or 'both' (both fitted, AIC reported,
//   neither chosen); transects: [{ name, effort }] (line length or point visits) with transect: one name per distance;
//   or effort: the total line length or number of point visits.
// Not built: adjustment terms, clusters, covariates in the detection function, fit tests (chi-square, Kolmogorov-Smirnov,
// Cramer-von Mises) and the bootstrap by transect (catalogue row 18.9).
// Refusals { ok: false, analysis: 'distance_sampling', reason }: distances_missing, missing_values, values_not_numbers,
// negative_distance, values_too_large, too_large (more than 5e4 distances or 1e4 transects), too_few_distances (fewer than
// 5 within w), effort_needed, bad_effort, transect_length_differs, unknown_transect, duplicate_transect, bad_name, bad_design,
// bad_key, bad_w, bad_level, not_converged.
import { refuse, isList, fin, plain } from './sbkit.mjs';
import { minimise, covariance, CONVERGENCE } from './mlkit.mjs';

const ID = 'distance_sampling', MAX_N = 5e4, MAX_T = 1e4, MAX_VALUE = 1e9;
const missing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));

// Gauss-Legendre nodes and weights on [-1, 1] (Newton on the Legendre polynomial)
function gaussLegendre(m) {
  const x = [], w = [];
  for (let i = 1; i <= m; i++) {
    let z = Math.cos(Math.PI * (i - 0.25) / (m + 0.5)), dp = 0;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = z;
      for (let k = 2; k <= m; k++) { const p2 = ((2 * k - 1) * z * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = m * (z * p1 - p0) / (z * z - 1);
      const dz = p1 / dp; z -= dz; if (Math.abs(dz) < 1e-16) break;
    }
    x.push(z); w.push(2 / ((1 - z * z) * dp * dp));
  }
  return { x, w };
}
const GL = gaussLegendre(20), PANELS = 40;
const integrate = (f, a, b) => {
  let s = 0; const h = (b - a) / PANELS;
  for (let k = 0; k < PANELS; k++) { const c = a + (k + 0.5) * h; for (let i = 0; i < 20; i++) s += GL.w[i] * f(c + 0.5 * h * GL.x[i]); }
  return s * 0.5 * h;
};

export function createDistance({ dist }) {
  const KEYS = {
    'half-normal': {
      np: 1, names: ['log_sigma'],
      logg: (th, x) => { const s = Math.exp(th[0]); return -x * x / (2 * s * s); },
      line: (th, w) => { const s = Math.exp(th[0]); return s * Math.sqrt(2 * Math.PI) * (0.5 - dist.normSf(w / s)); },
      point: (th, w) => { const s = Math.exp(th[0]); return s * s * -Math.expm1(-w * w / (2 * s * s)); },
    },
    'hazard-rate': {
      np: 2, names: ['log_sigma', 'log_b_minus_1'],
      logg: (th, x) => { const s = Math.exp(th[0]), b = 1 + Math.exp(th[1]); return x === 0 ? 0 : Math.log(-Math.expm1(-Math.pow(x / s, -b))); },
      line: (th, w) => { const s = Math.exp(th[0]), b = 1 + Math.exp(th[1]); return integrate(x => (x === 0 ? 1 : -Math.expm1(-Math.pow(x / s, -b))), 0, w); },
      point: (th, w) => { const s = Math.exp(th[0]), b = 1 + Math.exp(th[1]); return integrate(x => (x === 0 ? 0 : x * -Math.expm1(-Math.pow(x / s, -b))), 0, w); },
    },
  };

  function distanceSampling(input, options = {}) {
    const q = plain(input) ? input : isList(input) ? { distances: input } : {}, o = plain(options) ? options : {};
    const design = o.design === undefined || o.design === null ? 'line' : o.design;
    if (design !== 'line' && design !== 'point') return refuse(ID, 'bad_design');
    const keyOpt = o.key === undefined || o.key === null ? 'half-normal' : o.key;
    if (!['half-normal', 'hazard-rate', 'both'].includes(keyOpt)) return refuse(ID, 'bad_key');
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || level <= 0 || level >= 1) return refuse(ID, 'bad_level');
    const X = q.distances;
    if (!isList(X) || !X.length) return refuse(ID, 'distances_missing');
    if (X.length > MAX_N) return refuse(ID, 'too_large', { distances: X.length, max: MAX_N });
    let xmax = 0;
    for (let i = 0; i < X.length; i++) {
      const v = X[i];
      if (missing(v)) return refuse(ID, 'missing_values', { row: i + 1 });
      if (!fin(v)) return refuse(ID, 'values_not_numbers', { row: i + 1 });
      if (v < 0) return refuse(ID, 'negative_distance', { row: i + 1 });
      if (v > MAX_VALUE) return refuse(ID, 'values_too_large', { row: i + 1 });
      if (v > xmax) xmax = v;
    }
    const w = o.w === undefined || o.w === null ? xmax : o.w;
    if (!fin(w) || w <= 0 || w > MAX_VALUE) return refuse(ID, 'bad_w');
    // effort: per transect, or in total
    let tIndex = null, effort = null, L;
    if (q.transects !== undefined && q.transects !== null) {
      const T = q.transects;
      if (!isList(T) || !T.length) return refuse(ID, 'bad_effort');
      if (T.length > MAX_T) return refuse(ID, 'too_large', { transects: T.length, max: MAX_T });
      const map = new Map(); effort = [];
      for (let k = 0; k < T.length; k++) {
        const t = T[k];
        if (!plain(t) || missing(t.name) || !fin(t.effort) || t.effort <= 0 || t.effort > 1e12) return refuse(ID, 'bad_effort', { row: k + 1 });
        const nm = String(t.name);
        if (nm === '__proto__') return refuse(ID, 'bad_name', { what: 'transects' });
        if (map.has(nm)) return refuse(ID, 'duplicate_transect', { transect: nm.slice(0, 100) });
        map.set(nm, k); effort.push(t.effort);
      }
      const lab = q.transect;
      if (!isList(lab) || lab.length !== X.length) return refuse(ID, 'transect_length_differs');
      tIndex = new Int32Array(X.length);
      for (let i = 0; i < X.length; i++) { const k = missing(lab[i]) ? undefined : map.get(String(lab[i])); if (k === undefined) return refuse(ID, 'unknown_transect', { row: i + 1 }); tIndex[i] = k; }
      L = effort.reduce((a, b) => a + b, 0);
      if (q.effort !== undefined && q.effort !== null) return refuse(ID, 'bad_effort');
    } else {
      if (q.effort === undefined || q.effort === null) return refuse(ID, 'effort_needed');
      if (!fin(q.effort) || q.effort <= 0 || q.effort > 1e12) return refuse(ID, 'bad_effort');
      L = q.effort;
    }
    const xs = [], nk = effort ? new Array(effort.length).fill(0) : null;
    for (let i = 0; i < X.length; i++) if (X[i] <= w) { xs.push(X[i]); if (nk) nk[tIndex[i]]++; }
    const n = xs.length, dropped = X.length - n;
    if (n < 5) return refuse(ID, 'too_few_distances', { min: 5 });
    const point = design === 'point';
    // a detection at the point (r = 0) is valid data; the fit does not use log r, so the log r terms are then left out of the
    // reported log-likelihood (logLikNote) (science review of batch 9)
    let sumLogR = 0, zeroR = false; if (point) for (const r of xs) { if (r > 0) sumLogR += Math.log(r); else zeroR = true; }
    // var(n)
    let varN, K = null;
    if (effort) {
      K = effort.length;
      if (K < 2) varN = null;
      else { let s = 0; for (let k = 0; k < K; k++) s += effort[k] * (nk[k] / effort[k] - n / L) ** 2; varN = L / (K - 1) * s; }
    }
    const poissonN = varN === null || varN === undefined;
    if (poissonN) varN = n;
    const z = -dist.normInv((1 - level) / 2), fits = [];
    for (const key of keyOpt === 'both' ? ['half-normal', 'hazard-rate'] : [keyOpt]) {
      const Kf = KEYS[key], area = point ? Kf.point : Kf.line;
      const nll = th => {
        if (!th.every(v => Math.abs(v) < 50)) return Infinity;
        const a = area(th, w); if (!(a > 0)) return Infinity;
        let s = 0; for (const x of xs) s += Kf.logg(th, x);
        const r = -(s - n * Math.log(a));
        return Number.isFinite(r) ? r : Infinity;
      };
      const ls = Math.log(w / 2);
      const starts = Kf.np === 1 ? [[ls], [Math.log(w / 5)], [Math.log(w)], [Math.log(w / 10)]] : [[ls, 0.7], [Math.log(w / 5), 0], [Math.log(w), 1.4], [Math.log(w / 10), -1]];
      const M = minimise(nll, starts);
      if (!M.converged) return refuse(ID, 'not_converged', { key, starts: M.starts });
      const V = covariance(nll, M.x), a = area(M.x, w);
      const ga = M.x.map((v, i) => { const h = 1e-5 * (1 + Math.abs(v)), up = M.x.slice(), dn = M.x.slice(); up[i] += h; dn[i] -= h; return (area(up, w) - area(dn, w)) / (2 * h); });
      const varA = V ? ga.reduce((s, gi, i) => s + ga.reduce((t, gj, j) => t + gi * gj * V[i][j], 0), 0) : null;
      const D = point ? n / (2 * Math.PI * L * a) : n / (2 * L * a);
      const cvN2 = varN / (n * n), cvA2 = varA === null ? null : varA / (a * a);
      let interval = null, df = null, se = null;
      if (cvA2 !== null) {
        const cv2 = cvN2 + cvA2; se = D * Math.sqrt(cv2);
        const den = (poissonN ? 0 : cvN2 * cvN2 / (K - 1)) + (n > Kf.np ? cvA2 * cvA2 / (n - Kf.np) : 0);
        df = den > 0 ? cv2 * cv2 / den : Infinity;
        const tq = Number.isFinite(df) && df < 1e7 ? dist.tInv(1 - (1 - level) / 2, df) : z;
        const C = Math.exp(tq * Math.sqrt(Math.log(1 + cv2)));
        interval = [D / C, D * C];
      }
      const logLik = -M.value - (point && !zeroR ? -sumLogR : 0);   // the log r_i terms belong to the point likelihood
      const parameters = Kf.names.map((nm, i) => ({ name: nm, estimate: M.x[i], se: V && V[i][i] > 0 ? Math.sqrt(V[i][i]) : null }));
      const sigma = Math.exp(M.x[0]), b = Kf.np === 2 ? 1 + Math.exp(M.x[1]) : null;
      fits.push({ key, parameters, sigma, ...(b !== null ? { shape: b } : {}), logLik, ...(zeroR ? { logLikNote: 'log r terms left out (a detection at distance 0)' } : {}), parametersCount: Kf.np, aic: -2 * logLik + 2 * Kf.np,
        ...(point ? { effectiveDetectionRadius: Math.sqrt(2 * a), detectionProbability: 2 * a / (w * w) } : { effectiveStripWidth: a, detectionProbability: a / w }),
        density: { estimate: D, se, cv: se === null ? null : se / D, interval, df: df === null ? null : Number.isFinite(df) ? df : null, cvEncounterRate: Math.sqrt(cvN2), cvDetection: cvA2 === null ? null : Math.sqrt(cvA2) },
        convergence: { ...M.starts, rule: CONVERGENCE }, warnings: V ? [] : ['standard_errors_unavailable'] });
    }
    return { ok: true, design, w, n, truncated: dropped, effort: L, transects: K, level,
      encounterRateVariance: poissonN ? 'poisson' : 'between_transects', models: fits,
      densityUnits: 'animals per unit of distance squared (the units of the distances and the line lengths must agree)',
      warnings: poissonN ? ['encounter_rate_variance_assumed_poisson'] : [] };
  }
  return { distanceSampling };
}
