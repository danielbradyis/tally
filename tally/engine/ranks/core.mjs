// Tally engine, ranks: the exact core. Clean-room from the formulas (Streitberg and Roehmel 1986,
// shift algorithm; Hollander, Wolfe and Chicken 2014, chapters 3 and 4). No dependency.
// Two-sided rule on every path (pipeline/tally-v1/QUESTIONS.md, 18 November 2026): twice the smaller
// one-sided P, capped at 1.

export class RanksError extends RangeError {
  constructor(code) { super(code); this.code = code; }
}
export const fail = (code) => { throw new RanksError(code); };

export function checkNumbers(a, code = 'bad_input') {
  if (!Array.isArray(a) && !ArrayBuffer.isView(a)) fail(code);
  for (let i = 0; i < a.length; i++) if (typeof a[i] !== 'number' || !Number.isFinite(a[i])) fail(code);
  return a;
}
export const isCount = (v) => Number.isInteger(v) && v >= 0;

// ---- log factorial: exact sums below 256, Stirling's series above (next term below 1e-20) ----
const LF = new Float64Array(256);
for (let i = 2; i < 256; i++) LF[i] = LF[i - 1] + Math.log(i);
const HALF_LOG_2PI = 0.5 * Math.log(2 * Math.PI);
export function logFactorial(n) {
  if (n < 256) return LF[n];
  const i2 = 1 / (n * n);
  return (n + 0.5) * Math.log(n) - n + HALF_LOG_2PI + (1 / 12 - (1 / 360 - i2 / 1260) * i2) / n;
}

// ---- seeded generator: xoshiro128** seeded by splitmix32 (both public-domain algorithms, written
// from their published recurrences). Same seed, same stream, on every machine. ----
export function makeRng(seed = 1) {
  let z = (Number.isInteger(seed) ? seed : 1) >>> 0;
  const sm = () => {
    z = (z + 0x9e3779b9) >>> 0;
    let t = z ^ (z >>> 16); t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15; t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
  let a = sm(), b = sm(), c = sm(), d = sm();
  const u32 = () => {
    const x = Math.imul(b, 5);
    const r = Math.imul((x << 7) | (x >>> 25), 9) >>> 0;
    const t = b << 9;
    c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = (d << 11) | (d >>> 21);
    return r;
  };
  const uniform = () => ((u32() >>> 5) * 67108864 + (u32() >>> 6)) / 9007199254740992; // 53 bits, [0, 1)
  return { u32, uniform, below: (n) => Math.floor(uniform() * n) };
}

// Monte Carlo P from b hits in B draws: (b + 1) / (B + 1) (Davison and Hinkley 1997, section 4.2.5),
// with its standard error and a 99% Wilson interval for the true P.
const Z99 = 2.5758293035489004;
export function mcP(hits, B) {
  const p = (hits + 1) / (B + 1);
  const ph = hits / B, z2 = Z99 * Z99;
  const mid = (ph + z2 / (2 * B)) / (1 + z2 / B);
  const half = Z99 * Math.sqrt(ph * (1 - ph) / B + z2 / (4 * B * B)) / (1 + z2 / B);
  return { p, mcse: Math.sqrt(p * (1 - p) / B), ci99: [Math.max(0, mid - half), Math.min(1, mid + half)] };
}
export function mcTwoSided(hitsLow, hitsHigh, B) {
  const lo = mcP(hitsLow, B), hi = mcP(hitsHigh, B);
  const s = lo.p <= hi.p ? lo : hi;
  return {
    pLess: lo.p, pGreater: hi.p, p: Math.min(1, 2 * s.p), mcse: 2 * s.mcse,
    ci99: [Math.min(1, 2 * s.ci99[0]), Math.min(1, 2 * s.ci99[1])],
  };
}

// ---- midranks ----
// Returns { ranks, ties: sizes of tied groups (> 1), tied: boolean }.
export function midranks(values) {
  const n = values.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => values[i] - values[j]);
  const ranks = new Float64Array(n);
  const ties = [];
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && values[idx[j + 1]] === values[idx[i]]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[idx[k]] = r;
    if (j > i) ties.push(j - i + 1);
    i = j + 1;
  }
  return { ranks, ties, tied: ties.length > 0 };
}

const gcd = (a, b) => { while (b) { [a, b] = [b, a % b]; } return a; };

// ---- shift algorithm, two-sample form ----
// Exact distribution of the sum of a uniformly chosen subset of size m of whole-number scores.
// Returns { offset, step, p } (the sum takes values offset + step * i with probability p[i]),
// or null when the work would pass `limit` (basic operations) or the counts overflow.
export function subsetSumDist(scores, m, limit = 2e8) {
  const N = scores.length;
  if (!isCount(m) || m > N) fail('bad_size');
  for (const s of scores) if (!Number.isInteger(s)) fail('scores_not_whole');
  let total = 0;
  for (const s of scores) total += s;
  if (m > N - m) { // the complement is smaller: sum(subset) = total - sum(complement)
    const d = subsetSumDist(scores, N - m, limit);
    return d && { offset: total - (d.offset + d.step * (d.p.length - 1)), step: d.step, p: d.p.slice().reverse() };
  }
  if (m === 0) return { offset: 0, step: 1, p: Float64Array.of(1) };
  let min = Infinity;
  for (const s of scores) if (s < min) min = s;
  let g = 0;
  for (const s of scores) g = gcd(g, s - min);
  if (g === 0) return { offset: m * min, step: 1, p: Float64Array.of(1) }; // all scores equal
  const a = Array.from(scores, (s) => (s - min) / g).sort((x, y) => x - y);
  let S = 0;
  for (let i = N - m; i < N; i++) S += a[i]; // largest possible sum
  const width = S + 1;
  if (N * m * width > limit || (m + 1) * width > 6e7) return null;
  const c = new Float64Array((m + 1) * width); // c[k * width + s] = subsets of size k with sum s
  c[0] = 1;
  for (let i = 0; i < N; i++) {
    const ai = a[i], hi = S - ai;
    for (let k = Math.min(i + 1, m); k >= 1; k--) { // sizes downwards, so item i is used once
      const from = (k - 1) * width, to = k * width + ai;
      for (let s = 0; s <= hi; s++) { const v = c[from + s]; if (v !== 0) c[to + s] += v; }
    }
  }
  let low = 0; // smallest possible sum: the support is low .. S, with no empty ends
  for (let i = 0; i < m; i++) low += a[i];
  const p = c.slice(m * width + low, (m + 1) * width);
  let sum = 0;
  for (let s = 0; s < p.length; s++) sum += p[s];
  if (!Number.isFinite(sum) || !(sum > 0)) return null;
  for (let s = 0; s < p.length; s++) p[s] /= sum;
  return { offset: m * min + g * low, step: g, p };
}

// ---- shift algorithm, one-sample form ----
// Exact distribution of the sum of whole-number scores, each kept with probability one half.
export function signSumDist(scores, limit = 2e8) {
  let g = 0, total = 0;
  for (const s of scores) { if (!isCount(s)) fail('scores_not_whole'); g = gcd(g, s); total += s; }
  if (g === 0) return { offset: 0, step: 1, p: Float64Array.of(1) };
  const width = total / g + 1;
  if (scores.length * width > limit) return null;
  const p = new Float64Array(width);
  p[0] = 1;
  let top = 0;
  for (const s of scores) {
    const a = s / g;
    if (a === 0) continue; // a zero score adds 0 with either sign: the distribution is unchanged (it was halved)
    for (let v = top; v >= 0; v--) { const h = 0.5 * p[v]; p[v + a] += h; p[v] = h; }
    top += a;
  }
  return { offset: 0, step: g, p };
}

// Size guard for every Monte Carlo path: draws * work per draw. Above it (about 2 s) the caller gives the
// normal approximation when there is one, or refuses with 'too_large'; nothing runs without a limit.
export const MC_LIMIT = 2e8;
export const mcTooLarge = (work, B) => !(Number.isInteger(B) && B >= 1) ? fail('bad_draws') : work * B > MC_LIMIT;
export const normalOrRefuse = (out) => (out.normal ? { ...out, method: 'normal', p: out.normal.p, pLess: out.normal.pLess, pGreater: out.normal.pGreater } : fail('too_large'));

// Convolution of two distributions with the same step.
export function convolve(d1, d2) {
  if (d1.step !== d2.step) fail('step_mismatch');
  const p = new Float64Array(d1.p.length + d2.p.length - 1);
  for (let i = 0; i < d1.p.length; i++) {
    const v = d1.p[i];
    if (v !== 0) for (let j = 0; j < d2.p.length; j++) p[i + j] += v * d2.p[j];
  }
  return { offset: d1.offset + d2.offset, step: d1.step, p };
}

// Tails of a distribution at an observed value (a value off the lattice counts the points on each side).
export function tails(d, value) {
  const pos = (value - d.offset) / d.step;
  const near = Math.round(pos);
  const on = Math.abs(pos - near) < 1e-9;
  const lowEnd = on ? near : Math.floor(pos), highStart = on ? near : Math.ceil(pos);
  let pLess = 0, pGreater = 0;
  for (let i = 0; i <= lowEnd && i < d.p.length; i++) pLess += d.p[i];
  for (let i = Math.max(0, highStart); i < d.p.length; i++) pGreater += d.p[i];
  pLess = Math.min(1, pLess); pGreater = Math.min(1, pGreater);
  return { pLess, pGreater, p: Math.min(1, 2 * Math.min(pLess, pGreater)), pPoint: on && near >= 0 && near < d.p.length ? d.p[near] : 0 };
}

// Cumulative probabilities P(X <= offset + step * i).
export function cdf(d) {
  const c = new Float64Array(d.p.length);
  let s = 0;
  for (let i = 0; i < c.length; i++) { s += d.p[i]; c[i] = s; }
  return c;
}

// The distributions module (Boost.Math in WebAssembly), loaded once; only the large-sample P values need it.
let DIST = null, pending = null;
export function loadDist(source) {
  if (!pending) {
    pending = import('../distributions/module/tally_dist.mjs').then((m) => m.load(source))
      .then((d) => { DIST = d; return d; }, (e) => { pending = null; throw e; });
  }
  return pending;
}
export const dist = () => DIST || fail('distributions_not_loaded');
export const hasDist = () => DIST !== null;
