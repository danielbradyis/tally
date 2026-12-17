// Tally engine: plot data (19 November 2026). Plain functions that return the numbers a graph needs.
// No visible words: reasons are codes. MIT, Copyright (c) 2026 Daniel Brady. No eval, no new dependency.
// Distributions: Boost.Math in WebAssembly (../distributions/module/tally_dist.mjs).
//   const P = await load();   P.shareIntervals(...)   P.scatterFit(...)   P.blandAltman(...)   P.timeSummary(...)   P.holderSummary(...)   P.survivalCurve(...)   P.cumulativeIncidence(...)
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';
import { createSurvival } from '../survival/survival.mjs';
import { createCompetingRisks } from '../survival/cif.mjs';

export class PlotDataError extends Error {
  constructor(code, detail) { super(detail ? `${code}: ${detail}` : code); this.code = code; }
}
const fail = (code, detail) => { throw new PlotDataError(code, detail); };

const finiteList = (v, what) => {
  if (!Array.isArray(v) && !ArrayBuffer.isView(v)) fail('not-a-list', what);
  const a = Array.from(v);
  for (const x of a) if (typeof x !== 'number' || !Number.isFinite(x)) fail('value-not-finite', what);
  return a;
};
const levelOf = (o) => {
  const l = o && o.level !== undefined ? o.level : 0.95;
  if (typeof l !== 'number' || !(l > 0 && l < 1)) fail('level-out-of-range', String(l));
  return l;
};
const sum = (a) => { let s = 0, c = 0; for (const x of a) { const y = x - c, t = s + y; c = (t - s) - y; s = t; } return s; }; // Kahan
const mean = (a) => sum(a) / a.length;
const ss = (a, m) => sum(a.map((x) => (x - m) * (x - m)));

// Average ranks (ties share the mean rank), as SciPy's rankdata 'average'.
export function averageRanks(a) {
  const idx = a.map((v, i) => i).sort((i, j) => a[i] - a[j]);
  const r = new Array(a.length);
  for (let s = 0; s < idx.length;) {
    let e = s; while (e + 1 < idx.length && a[idx[e + 1]] === a[idx[s]]) e++;
    for (let k = s; k <= e; k++) r[idx[k]] = (s + e) / 2 + 1;
    s = e + 1;
  }
  return r;
}
// Quantile type 7 (Hyndman and Fan; as stats.js and R's default). `sorted` ascending.
export function quantile7(sorted, p) {
  const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

// load() also starts the survival engines (linear algebra in WebAssembly and the distributions adapter).
// `linalg`: bytes, URL or Response for tally_linalg.wasm (default: the copy beside the engine).
export async function load(source, { linalg } = {}) {
  const src = linalg ?? new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
  const [B, la, dist] = await Promise.all([loadBoost(source), loadLinalg(await wasmSource(src)), loadDist()]);
  return create(B, { survival: createSurvival({ la, dist }), competing: createCompetingRisks({ la, dist }) });
}
// In Node a file: URL cannot be fetched; read it instead.
async function wasmSource(src) {
  const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
  if (isNode && (src instanceof URL || typeof src === 'string') && String(src).startsWith('file:')) {
    const { readFile } = await import('node:fs/promises');
    return readFile(src instanceof URL ? src : new URL(src));
  }
  return src;
}

// Exact null distribution of Spearman's S = sum of squared rank differences, by counting all n! orders with a
// dynamic program over subsets (the set of y ranks already placed against x ranks 1..k), each subset holding the
// counts of its partial sum by value. Cost about 2^n times the range of S: n 15 about 0.2 s, once per n (cached).
// Counts are integers below n! < 2^53, so exact in doubles.
const EXACT_MAX = 15; // no ties
const EXACT_TIES_MAX = 12; // with ties: weights are data-specific (not cacheable by n) and about 4 times wider
// counts[v] = number of orders p of 0..n-1 with sum over k of w(k, p(k)) = v; w gives non-negative integers.
function orderCounts(n, w) {
  const N = 1 << n, lo = new Int32Array(N).fill(2 ** 30), hi = new Int32Array(N).fill(-1), pc = new Uint8Array(N);
  lo[0] = 0; hi[0] = 0;
  for (let m = 1; m < N; m++) pc[m] = pc[m >> 1] + (m & 1);
  for (let m = 0; m < N - 1; m++) { // bounds of each subset's partial sum (every subset precedes its supersets)
    const k = pc[m];
    for (let v = 0; v < n; v++) if (!(m & (1 << v))) {
      const d = w(k, v), m2 = m | (1 << v);
      if (lo[m] + d < lo[m2]) lo[m2] = lo[m] + d;
      if (hi[m] + d > hi[m2]) hi[m2] = hi[m] + d;
    }
  }
  const off = new Float64Array(N + 1);
  for (let m = 0; m < N; m++) off[m + 1] = off[m] + hi[m] - lo[m] + 1;
  const c = new Float64Array(off[N]); c[0] = 1;
  for (let m = 0; m < N - 1; m++) {
    const k = pc[m], o = off[m], len = hi[m] - lo[m] + 1;
    for (let v = 0; v < n; v++) if (!(m & (1 << v))) {
      const m2 = m | (1 << v), o2 = off[m2] + lo[m] + w(k, v) - lo[m2];
      for (let i = 0; i < len; i++) c[o2 + i] += c[o + i];
    }
  }
  const out = new Float64Array(hi[N - 1] + 1); out.set(c.subarray(off[N - 1], off[N]), lo[N - 1]); return out;
}
// Counts of S = sum (i - p(i))^2 over all orders p of 1..n, indexed by S (cached per n). Exported for the tests.
const countsCache = new Map();
export function spearmanCounts(n) {
  if (!Number.isInteger(n) || n < 1 || n > EXACT_MAX) fail('bad-n', `1 to ${EXACT_MAX}`);
  if (!countsCache.has(n)) countsCache.set(n, orderCounts(n, (k, v) => (k - v) * (k - v)));
  return countsCache.get(n);
}
// With ties: counts of sum (2 rx_i - 2 ry_p(i))^2 (doubled average ranks are integers), for the last data seen.
let tiedMemo = { key: '', c: null };
function tiedCounts(rx, ry) {
  const key = rx.join(',') + '|' + ry.join(',');
  if (tiedMemo.key !== key) tiedMemo = { key, c: orderCounts(rx.length, (k, v) => (2 * rx[k] - 2 * ry[v]) ** 2) };
  return tiedMemo.c;
}

export function create(B, { survival, competing } = {}) {
  if (!B || typeof B.t_quantile !== 'function') fail('needs-distributions', 'pass the result of the distributions load()');
  const tq = (p, df) => (df === Infinity ? B.norm_quantile(p) : B.t_quantile(p, df));
  const tTail2 = (t, df) => 2 * B.t_sf(Math.abs(t), df);

  // 1. Share with an interval per group. groups: [{ name, k, n }] (k yes out of n).
  //    method 'wilson' (default; Wilson 1927, score) or 'clopper-pearson' (exact, beta quantiles).
  function shareIntervals(groups, options = {}) {
    const level = levelOf(options), method = options.method || 'wilson', alpha = 1 - level;
    if (method !== 'wilson' && method !== 'clopper-pearson') fail('unknown-method', method);
    if (!Array.isArray(groups)) fail('not-a-list', 'groups');
    const z = B.norm_quantile(1 - alpha / 2);
    return groups.map((g) => {
      if (!g || typeof g !== 'object') fail('bad-group');
      const { k, n } = g;
      if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || n < 0 || k > n) fail('bad-counts', `${g.name}: ${k} of ${n}`);
      if (n === 0) return { name: g.name, k, n, share: null, lo: null, hi: null, method, level };
      const p = k / n;
      let lo, hi;
      if (method === 'wilson') {
        const d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
        lo = k === 0 ? 0 : Math.max(0, c - h); hi = k === n ? 1 : Math.min(1, c + h);
      } else {
        lo = k === 0 ? 0 : B.beta_quantile(alpha / 2, k, n - k + 1);
        hi = k === n ? 1 : B.beta_quantile(1 - alpha / 2, k + 1, n - k);
      }
      return { name: g.name, k, n, share: p, lo, hi, method, level };
    });
  }
  // Counts from raw values: true or 1 is a yes, false or 0 a no; anything else is refused.
  function countYes(values) {
    let k = 0;
    for (const v of values) { if (v === true || v === 1) k++; else if (v !== false && v !== 0) fail('not-yes-or-no', String(v)); }
    return { k, n: values.length };
  }

  // Simple regression of y on x with t quantile; shared by scatterFit and blandAltman.
  function ols(x, y, level) {
    const n = x.length, df = n - 2;
    if (y.length !== n) fail('lengths-differ');
    if (n < 3) fail('too-few-points', `${n}; at least 3`);
    const mx = mean(x), my = mean(y), sxx = ss(x, mx), syy = ss(y, my);
    if (!(sxx > 0)) fail('x-constant');
    const sxy = sum(x.map((v, i) => (v - mx) * (y[i] - my)));
    const slope = sxy / sxx, intercept = my - slope * mx;
    // summed from the residuals themselves: syy - slope sxy is a difference of two nearly equal numbers on a near-exact line
    const rss = sum(x.map((v, i) => (y[i] - my - slope * (v - mx)) ** 2)), sigma = Math.sqrt(rss / df);
    const seSlope = sigma / Math.sqrt(sxx), seIntercept = sigma * Math.sqrt(1 / n + mx * mx / sxx);
    const t = tq(1 - (1 - level) / 2, df);
    const tSlope = slope / seSlope;
    return { n, df, mx, my, sxx, syy, sxy, slope, intercept, sigma, seSlope, seIntercept, t,
      ciSlope: [slope - t * seSlope, slope + t * seSlope], ciIntercept: [intercept - t * seIntercept, intercept + t * seIntercept],
      pSlope: seSlope > 0 ? tTail2(tSlope, df) : (slope === 0 ? 1 : 0), r2: syy > 0 ? 1 - rss / syy : null };
  }
  const fisher = (r, n, se, level) => {
    if (n < 4 || !(Math.abs(r) < 1)) return null;
    const z = Math.atanh(r), w = B.norm_quantile(1 - (1 - level) / 2) * se;
    return [Math.tanh(z - w), Math.tanh(z + w)];
  };

  // 2. Scatter with the least-squares line, its confidence band and its prediction band, and Spearman.
  //    options: level, grid (number of x values, default 50, across the data), at (explicit x values),
  //    simultaneous (true: the confidence band is the Working-Hotelling band, whole-line coverage; default pointwise).
  //    The prediction band is always pointwise (a band for one new value).
  function scatterFit(xIn, yIn, options = {}) {
    const x = finiteList(xIn, 'x'), y = finiteList(yIn, 'y'), level = levelOf(options);
    const f = ols(x, y, level), n = f.n;
    let at = options.at ? finiteList(options.at, 'at') : null;
    if (!at) {
      const g = options.grid === undefined ? 50 : options.grid;
      if (!Number.isInteger(g) || g < 2) fail('bad-grid');
      let lo = Infinity, hi = -Infinity; for (const v of x) { if (v < lo) lo = v; if (v > hi) hi = v; }
      at = Array.from({ length: g }, (_, i) => lo + (hi - lo) * i / (g - 1));
    }
    const wh = options.simultaneous ? Math.sqrt(2 * B.f_quantile(level, 2, f.df)) : f.t;
    const band = at.map((x0) => {
      const fit = f.intercept + f.slope * x0, h = 1 / n + (x0 - f.mx) ** 2 / f.sxx;
      const c = wh * f.sigma * Math.sqrt(h), p = f.t * f.sigma * Math.sqrt(1 + h);
      return { x: x0, fit, ciLo: fit - c, ciHi: fit + c, piLo: fit - p, piHi: fit + p };
    });
    const r = f.syy > 0 ? f.sxy / Math.sqrt(f.sxx * f.syy) : NaN;
    const rx = averageRanks(x), ry = averageRanks(y), mrx = mean(rx), mry = mean(ry);
    const sxr = ss(rx, mrx), syr = ss(ry, mry);
    const rho = sxr > 0 && syr > 0 ? sum(rx.map((v, i) => (v - mrx) * (ry[i] - mry))) / Math.sqrt(sxr * syr) : NaN;
    const pT = Number.isNaN(rho) ? NaN : Math.abs(rho) === 1 ? 0 : tTail2(rho * Math.sqrt((n - 2) / (1 - rho * rho)), n - 2); // t approximation, as SciPy
    const sp = Number.isNaN(rho) ? { p: NaN, pMethod: null } : spearmanP(rx, ry, rho);
    const spearman = {
      rho, n, label: 'information', p: sp.p, pMethod: sp.pMethod, pT,
      ci: Number.isNaN(rho) ? null : fisher(rho, n, Math.sqrt((1 + rho * rho / 2) / (n - 3)), level), // Bonett and Wright 2000
    };
    return {
      level, n, df: f.df, intercept: f.intercept, slope: f.slope, sigma: f.sigma, r2: f.r2,
      seIntercept: f.seIntercept, seSlope: f.seSlope, ciIntercept: f.ciIntercept, ciSlope: f.ciSlope, pSlope: f.pSlope,
      pearson: { r, ci: fisher(r, n, 1 / Math.sqrt(n - 3), level) },
      spearman, bandKind: options.simultaneous ? 'working-hotelling' : 'pointwise', band,
    };
  }

  // Two-sided P for Spearman's rho, two times the smaller tail, capped at 1.
  //   n <= 15 without ties: the exact permutation distribution of S (all n! orders, counted; spearmanCounts).
  //   n <= 12 with ties: the exact permutation distribution over all n! orders of the tied average ranks, so P is
  //     conditional on the ties (R and SciPy give no exact P with ties; they use the t approximation). Both
  //     'exact-permutation'; the tail sums compare integers (S, or the doubled-rank sum), never rounded values.
  //   16 <= n < 1290, no ties: the Edgeworth series of Best and Roberts (1975, algorithm AS 89) for S, with the
  //     continuity step of 1 (S is even). 'edgeworth'. The series is not reliable in the far tail; where it
  //     reaches 0 (R then gives 0), the t approximation is used instead.
  //   |rho| = 1 without ties, any n: exactly 2/n! (only the order and its reverse; R's series gives more at n >= 10).
  //   Otherwise (n >= 1290, ties at n >= 13, or the series at 0): the t approximation (as SciPy). 't-approximation'.
  function spearmanP(rx, ry, rho) {
    const n = rx.length, ties = new Set(rx).size < n || new Set(ry).size < n;
    if (n <= (ties ? EXACT_TIES_MAX : EXACT_MAX)) {
      let c, q = 0;
      if (ties) { c = tiedCounts(rx, ry); for (let i = 0; i < n; i++) q += (2 * rx[i] - 2 * ry[i]) ** 2; } else {
        c = spearmanCounts(n); for (let i = 0; i < n; i++) q += (rx[i] - ry[i]) ** 2;
      }
      let lower = 0, upper = 0, total = 0;
      for (let v = 0; v < c.length; v++) { total += c[v]; if (v <= q) lower += c[v]; if (v >= q) upper += c[v]; }
      return { p: Math.min(1, 2 * Math.min(lower, upper) / total), pMethod: 'exact-permutation' };
    }
    if (!ties && Math.abs(rho) === 1) { // only the order itself (or its reverse) reaches S = 0 (or its maximum)
      let fact = 1; for (let i = 2; i <= n; i++) fact *= i;
      return { p: Math.min(1, 2 / fact), pMethod: 'exact-permutation' };
    }
    if (!ties && n < 1290) {
      const s = Math.round((n * n * n - n) * (1 - rho) / 6), mid = (n * n * n - n) / 6;
      const one = s > mid ? edgeworthUpper(s, n) : 1 - edgeworthUpper(s + 2, n); // P(S >= s) or P(S <= s)
      if (one > 0) return { p: Math.min(1, 2 * one), pMethod: 'edgeworth' };
    }
    const t = Math.abs(rho) === 1 ? Infinity : rho * Math.sqrt((n - 2) / (1 - rho * rho));
    return { p: Number.isFinite(t) ? tTail2(t, n - 2) : 0, pMethod: 't-approximation' };
  }
  // P(S >= s), Edgeworth series (Best and Roberts 1975, AS 89), s even.
  function edgeworthUpper(s, n) {
    const b = 1 / n, x = (6 * (s - 1) * b / (n * n - 1) - 1) * Math.sqrt(1 / b - 1), y = x * x;
    const u = x * b * (0.2274 + b * (0.2531 + 0.1745 * b) + y * (-0.0758 + b * (0.1033 + 0.3932 * b)
      - y * b * (0.0879 + 0.0151 * b - y * (0.0072 - 0.0831 * b + y * b * (0.0131 - 4.6e-4 * y)))));
    return Math.min(1, Math.max(0, u / Math.exp(y / 2) + B.norm_sf(x)));
  }

  // 3. Bland-Altman. a, b: the two methods on the same things. Difference a - b against the mean of the two.
  //    Limits: mean difference +- k s, k the normal quantile of the level (1.96 at 95%; Bland and Altman 1986, 1999);
  //    the interval of each limit uses the approximate standard error s sqrt(1/n + k^2/(2(n-1))) with t (n-1)
  //    (Bland and Altman 1999), or the exact interval (Carkeet 2015): sqrt(n)(limit - mean)/s follows a noncentral t
  //    with n - 1 df and noncentrality k sqrt(n), so the upper limit's interval is mean + s q/sqrt(n) at the two
  //    noncentral t quantiles, and the lower limit's is its mirror image.
  //    Proportional bias: the regression of the difference on the mean.
  //    options: level, log (true: work on natural logs and also return ratios, for differences that grow with size),
  //    limitInterval 'exact' (default) | 'approximate'. Past the noncentral t domain (noncentrality over 100, about
  //    n 2,600 at 95%) the exact interval falls back to the approximate one; limitIntervalMethod says which was used.
  function blandAltman(aIn, bIn, options = {}) {
    let a = finiteList(aIn, 'a'), b = finiteList(bIn, 'b'), level = levelOf(options);
    if (a.length !== b.length) fail('lengths-differ');
    const n = a.length;
    if (n < 3) fail('too-few-points', `${n}; at least 3`);
    if (options.log) {
      if (!a.every((v) => v > 0) || !b.every((v) => v > 0)) fail('log-needs-positive');
      a = a.map(Math.log); b = b.map(Math.log);
    }
    const d = a.map((v, i) => v - b[i]), m = a.map((v, i) => (v + b[i]) / 2);
    const md = mean(d), s = Math.sqrt(ss(d, md) / (n - 1)), df = n - 1;
    const k = B.norm_quantile(1 - (1 - level) / 2), t = tq(1 - (1 - level) / 2, df);
    const seMean = s / Math.sqrt(n), seLimit = s * Math.sqrt(1 / n + k * k / (2 * (n - 1)));
    const limLo = md - k * s, limHi = md + k * s;
    const want = options.limitInterval === undefined ? 'exact' : options.limitInterval;
    if (want !== 'exact' && want !== 'approximate') fail('unknown-method', String(want));
    let ciLowerLimit = [limLo - t * seLimit, limLo + t * seLimit], ciUpperLimit = [limHi - t * seLimit, limHi + t * seLimit];
    let limitIntervalMethod = 'approximate';
    if (want === 'exact') {
      const pq = 1 - (1 - level) / 2, nc = k * Math.sqrt(n), qLo = B.nct_quantile(1 - pq, df, nc), qHi = B.nct_quantile(pq, df, nc);
      if (Number.isFinite(qLo) && Number.isFinite(qHi)) {
        const w = s / Math.sqrt(n);
        ciUpperLimit = [md + w * qLo, md + w * qHi]; ciLowerLimit = [md - w * qHi, md - w * qLo];
        limitIntervalMethod = 'exact';
      }
    }
    const out = {
      level, n, df, log: !!options.log, points: m.map((v, i) => ({ mean: v, diff: d[i] })),
      meanDiff: md, sd: s, ciMeanDiff: [md - t * seMean, md + t * seMean], seMeanDiff: seMean,
      k, limits: [limLo, limHi], seLimit, limitIntervalMethod, ciLowerLimit, ciUpperLimit,
      proportionalBias: null,
    };
    try {
      const f = ols(m, d, level);
      out.proportionalBias = { slope: f.slope, intercept: f.intercept, seSlope: f.seSlope, ciSlope: f.ciSlope, p: f.pSlope, r2: f.r2, df: f.df };
    } catch (e) { if (!(e instanceof PlotDataError)) throw e; out.proportionalBias = { reason: e.code }; } // for example all means equal
    // Spread check (Bland and Altman 1999, section 3): residuals from the bias line d = b0 + b1 m, then the
    // regression of |residual| on m. A positive slope means the differences spread out as the mean rises.
    // scaleFlag (a code, null when the slope is not positive with P < 1 - level):
    //   'spread-rises-consider-log' (values all positive, log not asked), 'spread-rises-log-not-possible'
    //   (some value <= 0), 'spread-rises-on-log-scale' (log asked; regression limits may suit better).
    out.spreadTrend = null; out.scaleFlag = null;
    const pb = out.proportionalBias;
    let absR = null;
    if (pb.reason) out.spreadTrend = { reason: pb.reason };
    else {
      absR = d.map((v, i) => Math.abs(v - (pb.intercept + pb.slope * m[i])));
      // Residuals that are only rounding noise (a perfect line) carry no spread: refuse rather than flag noise.
      let scale = 0, maxR = 0; // purely relative, so data in any unit (1e-9 or 1e6) is treated alike
      for (let i = 0; i < n; i++) { scale = Math.max(scale, Math.abs(d[i]), Math.abs(m[i])); maxR = Math.max(maxR, absR[i]); }
      if (scale === 0 || maxR <= 1e-10 * scale) out.spreadTrend = { reason: 'no-spread' };
      else try {
        const g = ols(m, absR, level);
        out.spreadTrend = { slope: g.slope, intercept: g.intercept, seSlope: g.seSlope, ciSlope: g.ciSlope, p: g.pSlope, r2: g.r2, df: g.df, residuals: 'bias-line' };
        if (g.slope > 0 && g.pSlope < 1 - level) {
          out.scaleFlag = options.log ? 'spread-rises-on-log-scale'
            : (a.every((v, i) => v > 0 && b[i] > 0) ? 'spread-rises-consider-log' : 'spread-rises-log-not-possible');
        }
      } catch (e) { if (!(e instanceof PlotDataError)) throw e; out.spreadTrend = { reason: e.code }; }
    }
    // Regression-based limits (Bland and Altman 1999, section 3.3), only when asked: options.regressionLimits
    // true, or { grid } (number of means, default 50, across the data) or { at: [means] }. Bias b0 + b1 m;
    // SD sqrt(pi/2) (c0 + c1 m), from |residual| = c0 + c1 m (the mean absolute value of a normal residual is
    // SD sqrt(2/pi)); limits bias -+ k SD. Where the fitted SD is not positive the limits are null.
    // No intervals for these limits. On logs (log option) `at` and the grid are log means, and the rows also carry ratios.
    if (options.regressionLimits) {
      const st = out.spreadTrend;
      if (st.reason) out.regressionLimits = { reason: st.reason };
      else {
        const ro = options.regressionLimits === true ? {} : options.regressionLimits;
        if (!ro || typeof ro !== 'object' || Array.isArray(ro)) fail('bad-regression-limits');
        let at = ro.at ? finiteList(ro.at, 'at') : null;
        if (!at) {
          const gN = ro.grid === undefined ? 50 : ro.grid;
          if (!Number.isInteger(gN) || gN < 2) fail('bad-grid');
          let lo = Infinity, hi = -Infinity; for (const v of m) { if (v < lo) lo = v; if (v > hi) hi = v; }
          at = Array.from({ length: gN }, (_, i) => lo + (hi - lo) * i / (gN - 1));
        }
        const c = Math.sqrt(Math.PI / 2);
        const rows = at.map((x0) => {
          const bias = pb.intercept + pb.slope * x0, sdAt = c * (st.intercept + st.slope * x0);
          const r = sdAt > 0 ? { mean: x0, bias, sd: sdAt, lo: bias - k * sdAt, hi: bias + k * sdAt }
            : { mean: x0, bias, sd: sdAt, lo: null, hi: null, reason: 'sd-not-positive' };
          if (options.log) { r.ratio = Math.exp(bias); r.ratioLo = r.lo === null ? null : Math.exp(r.lo); r.ratioHi = r.hi === null ? null : Math.exp(r.hi); }
          return r;
        });
        out.regressionLimits = { method: 'bland-altman-1999', k, factor: k * c,
          bias: { intercept: pb.intercept, slope: pb.slope }, sd: { intercept: c * st.intercept, slope: c * st.slope }, rows };
      }
    }
    if (options.log) {
      const ex = Math.exp;
      out.ratio = { mean: ex(md), ci: out.ciMeanDiff.map(ex), limits: out.limits.map(ex),
        ciLowerLimit: out.ciLowerLimit.map(ex), ciUpperLimit: out.ciUpperLimit.map(ex) };
    }
    return out;
  }

  // 4. Mean (or median) with an interval at each time point. points: [{ time, values: [...] }], one group.
  //    options: average 'mean' (default) | 'median'; interval 'ci' (default: t interval of the mean, or the
  //    distribution-free order-statistic interval of the median) | 'sd' | 'quartiles' | 'none'; level.
  //    Each time point is treated on its own (the interval is not a within-person interval). A mean with
  //    quartiles, or a median with sd, is refused. The order-statistic interval is x(l) to x(n+1-l) with the
  //    largest l whose coverage 1 - 2 P(Bin(n, 1/2) <= l - 1) is at least the level; its true coverage is returned.
  function timeSummary(points, options = {}) {
    const level = levelOf(options), average = options.average || 'mean';
    const interval = options.interval || 'ci';
    if (average !== 'mean' && average !== 'median') fail('unknown-average', average);
    if (!['ci', 'sd', 'quartiles', 'none'].includes(interval)) fail('unknown-interval', interval);
    if ((average === 'mean' && interval === 'quartiles') || (average === 'median' && interval === 'sd')) fail('interval-not-allowed', `${average} with ${interval}`);
    if (!Array.isArray(points)) fail('not-a-list', 'points');
    return points.map((p) => {
      if (!p || typeof p !== 'object') fail('bad-point');
      const v = finiteList(p.values, 'values'), n = v.length;
      const row = { time: p.time, n, at: null, lo: null, hi: null, coverage: null, reason: null };
      if (n === 0) { row.reason = 'no-values'; return row; }
      if (average === 'mean') {
        const m = mean(v); row.at = m;
        if (interval === 'none') return row;
        if (n < 2) { row.reason = 'one-value'; return row; }
        const s = Math.sqrt(ss(v, m) / (n - 1));
        const h = interval === 'sd' ? s : tq(1 - (1 - level) / 2, n - 1) * s / Math.sqrt(n);
        row.lo = m - h; row.hi = m + h;
        return row;
      }
      const sorted = v.slice().sort((x, y) => x - y);
      row.at = quantile7(sorted, 0.5);
      if (interval === 'none') return row;
      if (interval === 'quartiles') { row.lo = quantile7(sorted, 0.25); row.hi = quantile7(sorted, 0.75); return row; }
      let l = 0;
      for (let c = Math.floor(n / 2); c >= 1; c--) { // c = l, the rank from the bottom; the largest l that still covers
        if (1 - 2 * B.binom_cdf(c - 1, n, 0.5) >= level - 1e-12) { l = c; break; }
      }
      if (l === 0) { row.reason = 'too-few-for-level'; return row; }
      row.lo = sorted[l - 1]; row.hi = sorted[n - l]; row.coverage = 1 - 2 * B.binom_cdf(l - 1, n, 0.5);
      return row;
    });
  }

  // 6. Holder-unit summary: one value per holder (biological replicate), then a t interval on those values.
  //    groups: [{ group, holders: [[values...], ...] }]. kind 'mean' (holder value = mean of its values) or
  //    'share' (holder value = share of 1s; values must be 0/1 or true/false). A zero-width interval (no spread)
  //    carries noSpread: true so the view does not show it as certainty. sd 'per-group' (default; that
  //    group's SD, df n - 1) or 'pooled' (SD pooled across groups, df N - k; assumes equal spread).
  //    Rule TF-N-1 (Daniel, 19 November): if any group has fewer than 3 holders, every group gets reason
  //    'too-few' and no interval. Share intervals are not clipped: past 0 or 1 they carry outsideRange: true.
  function holderSummary(groups, options = {}) {
    const level = levelOf(options), kind = options.kind || 'mean', sd = options.sd || 'per-group';
    if (kind !== 'mean' && kind !== 'share') fail('unknown-kind', kind);
    if (sd !== 'pooled' && sd !== 'per-group') fail('unknown-sd', sd);
    if (!Array.isArray(groups)) fail('not-a-list', 'groups');
    const rows = groups.map((g) => {
      if (!g || typeof g !== 'object' || !Array.isArray(g.holders)) fail('bad-group');
      const values = g.holders.map((h) => {
        if (kind === 'share') {
          if (!Array.isArray(h) && !ArrayBuffer.isView(h)) fail('not-a-list', 'holder');
          const { k, n } = countYes(Array.from(h));
          if (n === 0) fail('empty-holder', String(g.group));
          return k / n;
        }
        const v = finiteList(h, 'holder');
        if (v.length === 0) fail('empty-holder', String(g.group));
        return mean(v);
      });
      const n = values.length, at = n ? mean(values) : null;
      return { group: g.group, holderValues: values, n, at, lo: null, hi: null, df: null, ss: n ? ss(values, at) : 0 };
    });
    const method = sd === 'pooled' ? 't-pooled' : 't-per-group';
    const tooFew = rows.some((r) => r.n < 3);
    let pooledVar = null, pooledDf = null;
    if (!tooFew && sd === 'pooled' && rows.length) {
      pooledDf = sum(rows.map((r) => r.n)) - rows.length;
      pooledVar = sum(rows.map((r) => r.ss)) / pooledDf;
    }
    return rows.map(({ ss: groupSs, ...r }) => {
      const out = { ...r, method, level, reason: null, outsideRange: false, noSpread: false };
      if (tooFew) { out.reason = 'too-few'; return out; }
      const df = sd === 'pooled' ? pooledDf : r.n - 1, v = sd === 'pooled' ? pooledVar : groupSs / df;
      const h = tq(1 - (1 - level) / 2, df) * Math.sqrt(v / r.n);
      out.df = df; out.lo = r.at - h; out.hi = r.at + h; out.noSpread = !(h > 0); // zero width: all holders equal
      if (kind === 'share' && (out.lo < 0 || out.hi > 1)) out.outsideRange = true;
      return out;
    });
  }

  // 5. Survival curves. Kaplan-Meier from the survival engine (../survival/survival.mjs `km`): Greenwood
  //    variance, limits on the log(-log) scale (spec TA-G6-1, row T7). Cumulative incidence for competing
  //    risks from ../survival/cif.mjs `cuminc` (Aalen-Johansen; cuminc's delta-method variance; log(-log)
  //    limits). Both need the engines, which load() passes; create() without them gives
  //    { ok: false, reason: 'survival-engine-missing' }. Limits that do not exist (estimate 0 or 1) are null.
  const groupCol = (input, n) => {
    const g = input.group;
    if (g === undefined || g === null) return null;
    if (!Array.isArray(g) || g.length !== n) fail('lengths-differ', 'group');
    for (const v of g) if (!((typeof v === 'string') || (typeof v === 'number' && Number.isFinite(v)))) fail('missing-group');
    if (new Set(g.map((v) => typeof v)).size > 1) fail('bad-group', 'mixed-numbers-and-text'); // 1 and '1' would be two groups
    return g.slice();
  };
  const timesAt = (input) => {
    if (input.atRiskAt === undefined || input.atRiskAt === null) return null;
    const a = finiteList(input.atRiskAt, 'atRiskAt');
    if (a.some((v) => v < 0)) fail('negative-time', 'atRiskAt');
    return a;
  };
  const nul = (v) => (Number.isFinite(v) ? v : null);
  // At an estimate with no variance at its edge (S = 1 before any event, F = 0 before any event of the
  // cause) the limits equal the estimate, as R survfit gives; at S = 0 or F = 1 they are null (R: NA).
  const limS = (s, lo, hi) => (s === 1 ? { lo: 1, hi: 1 } : { lo: nul(lo), hi: nul(hi) });
  const limF = (f, lo, hi) => (f === 0 ? { lo: 0, hi: 0 } : { lo: nul(lo), hi: nul(hi) });

  // Median read from a step curve (Brookmeyer and Crowley for the limits): the first time the value is at
  // or below 0.5. Where it equals 0.5 exactly and drops later, the midpoint between that time and the time of
  // the drop (flatTo); a stretch running to the end gives its start, flatTo null. This is R survival's
  // print/summary of survfit (survmean `minmin`, survival 3.7-0 R/print.survfit.R lines 123-134) and the
  // survival engine's kmCurve; R's quantile.survfit differs only there (midpoint to the last time).
  // null when never reached.
  const halfStretch = (steps, key) => {
    const TOL = Math.sqrt(Number.EPSILON); // as R's sqrt(.Machine$double.eps)
    const k = steps.findIndex((r) => r[key] !== null && r[key] < 0.5 + TOL);
    if (k < 0) return { t: null, flatTo: null };
    const v = steps[k][key];
    if (Math.abs(v - 0.5) >= TOL) return { t: steps[k].t, flatTo: null };
    const j = steps.findIndex((r, i) => i > k && r[key] !== null && r[key] < v); // the next drop
    return j < 0 ? { t: steps[k].t, flatTo: null } : { t: (steps[k].t + steps[j].t) / 2, flatTo: steps[j].t };
  };
  const halfTime = (steps, key) => halfStretch(steps, key).t;

  // input: { time: number[] (>= 0), event: (0|1)[] (1 = the event, 0 = censored), group?: (string|number)[],
  //   level?: 0.95, atRiskAt?: number[] }. Per group (order of first appearance): steps
  //   [{ t, nRisk, nEvent, nCensor, s, lo, hi }] at every distinct time (the curve is 1, limits 1, from time 0 to the
  //   first step and holds each value until the next), censorMarks [{ t, s, n }] (ticks drawn at height s),
  //   atRisk [{ t, nRisk, s, lo, hi }] at atRiskAt (nRisk = number with time >= t), median { t, lo, hi }.
  function survivalCurve(input) {
    if (!input || typeof input !== 'object') fail('bad-input');
    const t = finiteList(input.time, 'time'), e = finiteList(input.event, 'event');
    if (t.length === 0) fail('no-rows');
    if (t.length !== e.length) fail('lengths-differ');
    if (t.some((v) => v < 0)) fail('negative-time');
    if (e.some((v) => v !== 0 && v !== 1)) fail('event-not-0-or-1');
    const group = groupCol(input, t.length), at = timesAt(input), level = levelOf(input);
    if (!survival || typeof survival.km !== 'function') return { ok: false, reason: 'survival-engine-missing' };
    const r = survival.km(group ? { time: t, event: e, group } : { time: t, event: e }, { level, at });
    const groups = r.groups.map((G) => {
      const steps = G.time.map((x, k) => ({ t: x, nRisk: G.atRisk[k], nEvent: G.nEvents[k], nCensor: G.nCensored[k], s: G.survival[k], ...limS(G.survival[k], G.lower[k], G.upper[k]) }));
      return {
        group: G.group, n: G.n, nEvent: G.events, steps,
        censorMarks: steps.filter((s) => s.nCensor > 0).map((s) => ({ t: s.t, s: s.s, n: s.nCensor })),
        atRisk: G.at ? G.at.map((a) => ({ t: a.time, nRisk: a.atRisk, s: a.survival, ...limS(a.survival, a.lower, a.upper) })) : null,
        median: { t: halfTime(steps, 's'), lo: halfTime(steps, 'lo'), hi: halfTime(steps, 'hi') },
        medianFlatTo: halfStretch(steps, 's').flatTo,
      };
    });
    return { ok: true, kind: 'kaplan-meier', level, interval: r.interval, variance: r.variance, groups };
  }

  // input: { time: number[] (>= 0), status: (number|string)[] (the censoring code, or the code of the
  //   event that happened), censored?: 0 (compared with ===: the string '0' is a cause unless censored is '0'),
  //   group?, level?, atRiskAt? }. One curve per group and cause: steps [{ t, nRisk, nEvent (this cause),
  //   nCompeting, nCensor, f, se, lo, hi }] at every distinct time of the group (0, limits 0, before the first event),
  //   censorMarks [{ t, f, n }], atRisk [{ t, nRisk, f, se, lo, hi }]. 'no-events' when no row has an event.
  function cumulativeIncidence(input) {
    if (!input || typeof input !== 'object') fail('bad-input');
    const t = finiteList(input.time, 'time');
    if (t.length === 0) fail('no-rows');
    if (t.some((v) => v < 0)) fail('negative-time');
    const st = input.status;
    if (!Array.isArray(st)) fail('not-a-list', 'status');
    if (st.length !== t.length) fail('lengths-differ', 'status');
    const okCode = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v !== '');
    if (!st.every(okCode)) fail('bad-status');
    if (new Set(st.map((v) => typeof v)).size > 1) fail('bad-status', 'mixed-numbers-and-text');
    const censored = input.censored === undefined ? 0 : input.censored;
    if (!okCode(censored) || typeof censored !== typeof st[0]) fail('bad-status', 'censored');
    const group = groupCol(input, t.length), at = timesAt(input), level = levelOf(input);
    if (!competing || typeof competing.cuminc !== 'function') return { ok: false, reason: 'survival-engine-missing' };
    const r = competing.cuminc(group ? { time: t, status: st, group } : { time: t, status: st }, { level, at, censored });
    if (!r.ok) return { ok: false, reason: r.reason };
    const code = (v) => (v === censored ? null : typeof r.causes[0] === 'number' ? v : String(v));
    const byGroup = new Map();
    for (let i = 0; i < t.length; i++) { const g = group ? group[i] : null; if (!byGroup.has(g)) byGroup.set(g, []); byGroup.get(g).push(i); }
    for (const rows of byGroup.values()) rows.sort((a, b) => t[a] - t[b]);
    const atRiskCount = (rows, x) => { let lo = 0, hi = rows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[rows[m]] < x) lo = m + 1; else hi = m; } return rows.length - lo; };
    const curves = r.curves.map((c) => {
      const rows = byGroup.get(c.group);
      const steps = [];
      let k = 0, left = rows.length, j = -1;
      while (k < rows.length) {
        const x = t[rows[k]], nRisk = left;
        let d1 = 0, d2 = 0, cens = 0;
        for (; k < rows.length && t[rows[k]] === x; k++, left--) { const s = code(st[rows[k]]); if (s === null) cens++; else if (s === c.cause) d1++; else d2++; }
        while (j + 1 < c.time.length && c.time[j + 1] <= x) j++;
        steps.push(j < 0 ? { t: x, nRisk, nEvent: d1, nCompeting: d2, nCensor: cens, f: 0, se: 0, lo: 0, hi: 0 }
          : { t: x, nRisk, nEvent: d1, nCompeting: d2, nCensor: cens, f: c.estimate[j], se: c.se[j], ...limF(c.estimate[j], c.lower[j], c.upper[j]) });
      }
      return {
        group: c.group, cause: c.cause, n: c.n, nEvent: c.events, steps,
        censorMarks: steps.filter((s) => s.nCensor > 0).map((s) => ({ t: s.t, f: s.f, n: s.nCensor })),
        atRisk: c.at ? c.at.map((a) => ({ t: a.time, nRisk: atRiskCount(rows, a.time), f: a.estimate, se: a.se, ...limF(a.estimate, a.lower, a.upper) })) : null,
      };
    });
    return { ok: true, kind: 'cumulative-incidence', level, interval: 'log-log', variance: 'delta-method-cuminc', censored, causes: r.causes, groups: r.groups, curves };
  }

  return Object.freeze({ shareIntervals, countYes, scatterFit, blandAltman, timeSummary, holderSummary, survivalCurve, cumulativeIncidence });
}
