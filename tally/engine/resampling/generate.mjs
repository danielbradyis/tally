// Simulated data generators, catalogue 26.5: normal, log-normal (moment match), Poisson, negative binomial, binomial,
// ordinal, Weibull. Batch D of "finish the partly done statistics" (25 Nov 2026). MIT, Copyright (c) 2026 Daniel Brady.
// Clean-room, written from the textbook definitions named below; tested in test/generate.test.mjs against SciPy inverse
// CDFs and the stored parameter cases C26.5.* (SciPy and R). For planning: dummy data for a design, input to power by
// simulation (power.mjs). Information only: generated values are never mixed with measured data by this file.
// Nested and repeated data, correlated outcomes and censored survival times (26 Nov 2026) are in generatenested.mjs,
// generatecorrelated.mjs and generatesurvival.mjs; this file is unchanged by them. They draw from streams 1000 upward
// of the seed (generatestreams.mjs: 1000 correlated, 1100 yes/no, 2000 survival, 4000 repeated, 6000 nested), so with
// one seed their values are unrelated to those of generate (stream 0 unless given) and generateGroups (streams 0 to
// 999); a call of generate with a stream of 1000 or more can meet them (conventions.streams says the general rule).
//
//   const G = await load();             // or createGenerate({ dist }) with the loaded distributions module
//   G.generate({ dist, parameters, n, seed, stream })     one group of n values
//   G.generateGroups([{ name, n, dist, parameters }], { seed })   several groups, each on its own stream
//   G.quantiles(dist, parameters, u)     the inverse CDF at given probabilities (what generate applies to its uniforms)
//   G.lognormalParams({ mean, sd })  G.negBinParams({ mean, size })  G.weibullParams({ mean, sd })
//   G.ordinalParams({ pControl, oddsRatio })
//
// Method: inversion. Every value is Q(u), Q the inverse CDF and u one 53-bit uniform from the seeded generator of
// rng.mjs (xoshiro128** 1.1), in order (Devroye 1986, Non-Uniform Random Variate Generation, ch. 2). So value i depends
// only on the seed, the stream and i: asking for more values never changes the earlier ones, and a group on its own
// stream never changes when another group does. u = 0 (1 chance in 2^53) is taken as 2^-54.
//   normal      { mean, sd }                 mean + sd z(u)
//   lognormal   { mean, sd } of the values, matched by moments: sigma^2 = ln(1 + sd^2/mean^2), mu = ln(mean) - sigma^2/2
//               (Johnson, Kotz and Balakrishnan 1994, Continuous Univariate Distributions 1, ch. 14); or { mu, sigma }
//               of the logs. exp(mu + sigma z(u))
//   poisson     { mean }                     smallest k with P(X <= k) >= u
//   negbin      { mean, size }               variance mean + mean^2/size; prob = size/(size + mean); smallest k as above
//   binomial    { trials, p }                smallest k as above
//   weibull     { shape, scale }, or { mean, sd }: the shape k solves Gamma(1 + 2/k)/Gamma(1 + 1/k)^2 - 1 = (sd/mean)^2,
//               scale = mean/Gamma(1 + 1/k). scale (-ln(1 - u))^(1/shape)
//   ordinal     { probabilities } of categories 1..K, or { pControl, oddsRatio }: proportional odds, every cumulative
//               probability of the control moved by -ln(OR) on the logit scale (McCullagh 1980, J R Stat Soc B 42:109);
//               the smallest category whose cumulative probability is >= u
// The count distributions use the CDFs of the distributions module (Boost.Math in WebAssembly) and whole-number steps,
// so the same seed gives the same counts in every engine; so do normal values. Log-normal and Weibull values go through
// Math.exp, Math.log1p and Math.pow, whose last digit may differ between JavaScript engines (conventions.sameEverywhere).
// Review round 1 (25 Nov 2026, REVIEW-26.5.md): a Weibull shape outside 0.05 to 1000 is refused (the stated SD was
//   wrong above about 1e6 and values underflowed to 0 below about 0.02); counts are searched from a Cornish-Fisher
//   guess by doubling and halving (the module's own quantile took 0.8 ms a call at mean 1e9) and on the upper tail
//   above u = 0.5; at most 1000 groups and 1,000,000 values in all; unknown parameters are refused; a control
//   category of probability 0 stays 0 under proportional odds; conventions.streams.
// Refusals { ok: false, analysis, reason }; nothing here throws on bad input or returns NaN or Infinity.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { createRng, GENERATOR } from './rng.mjs';

const N_MAX = 1000000, GROUPS_MAX = 1000, U_MIN = 2 ** -54, U_MAX = 1 - 2 ** -53, TWO32 = 4294967296;
// The module's Poisson and binomial CDFs take time in proportion to the SD of the count (163 microseconds a call at a
// Poisson mean of 1e9), so the work of a request is n times that SD; above WORK_MAX (about 10 s) it is refused.
const WORK_MAX = 1e9;
const SHAPE_MIN = 0.05, SHAPE_MAX = 1000;   // Weibull shapes for which the stated mean and SD hold to 1e-8 and no value underflows to 0
const ALLOWED = new Map([['normal', ['mean', 'sd']], ['lognormal', ['mean', 'sd', 'mu', 'sigma']], ['poisson', ['mean']], ['negbin', ['mean', 'size']],
  ['binomial', ['trials', 'p']], ['weibull', ['shape', 'scale', 'mean', 'sd']], ['ordinal', ['probabilities', 'pControl', 'oddsRatio']]]);
const CONVENTIONS = Object.freeze({
  method: 'inverse CDF of one seeded uniform per value, in order',
  unit: 'one value per experimental unit; nested or repeated measurements are not generated here',
  sameEverywhere: 'normal values, counts and categories are the same in every engine; log-normal and Weibull values may differ in the last digit',
  use: 'for planning and simulation only',
  streams: 'two calls with the same seed and stream use the same uniforms, so their values move together; for groups that must be independent use generateGroups, or give each call its own stream',
  limits: 'at most 1,000,000 values in a call and 1000 groups; Weibull shape 0.05 to 1000; a parameter the distribution does not have is refused; Poisson and binomial: the number of values times the SD of the count may not exceed 1e9 (it would take minutes); under proportional odds a control cumulative probability within 1e-12 of 0 or 1 is taken as 0 or 1',
});
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const pos = v => isNum(v) && v > 0;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null;
const label = v => {
  if (isNum(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC').replace(/[​-‍⁠﻿­]/g, '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};

// ln Gamma(x), x > 0: Lanczos approximation (g = 7, 9 coefficients; Lanczos 1964, SIAM J Numer Anal B 1:86).
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const y = x - 1; let a = LANCZOS[0]; const t = y + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (y + i);
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

export function createGenerate({ dist }) {
  const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
  const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });
  const z = u => dist.norm_quantile(u);

  // Smallest whole k in [0, max] with P(X <= k) >= u. Below u = 0.5 the test is cdf(k) >= u; above it the same event
  // is tested on the upper tail, sf(k) <= 1 - u (1 - u is exact there), so the far upper tail is not lost in 1 - cdf.
  // The search starts at a guess (mean + sd z + skewness term, a Cornish-Fisher value), widens by doubling steps until
  // the answer is bracketed, then halves: a few dozen CDF calls whatever the guess.
  function smallest(cdf, sf, u, guess, max) {
    const reached = u <= 0.5 ? k => cdf(k) >= u : k => sf(k) <= 1 - u;
    const k = isNum(guess) ? Math.min(max, Math.max(0, Math.floor(guess))) : 0;
    let lo, hi, step = 1;
    if (reached(k)) { hi = k; lo = k - 1; while (lo >= 0 && reached(lo)) { hi = lo; lo = hi - step; step *= 2; } if (lo < 0) lo = -1; }
    else { lo = k; hi = Math.min(max, k + 1); while (hi < max && !reached(hi)) { lo = hi; hi = Math.min(max, lo + step); step *= 2; } }
    while (hi - lo > 1) { const mid = lo + Math.floor((hi - lo) / 2); if (reached(mid)) hi = mid; else lo = mid; }
    return hi;
  }
  const guess = (mean, sd, skewness, u) => { const x = z(u); return mean + sd * x + sd * skewness * (x * x - 1) / 6; };

  function lognormalParams(a) {
    if (!a || typeof a !== 'object' || !pos(a.mean) || !pos(a.sd)) return fail('bad_parameters');
    const s2 = Math.log1p((a.sd / a.mean) * (a.sd / a.mean)), mu = Math.log(a.mean) - s2 / 2, sigma = Math.sqrt(s2);
    const meanBack = Math.exp(mu + s2 / 2), sdBack = meanBack * Math.sqrt(Math.expm1(s2));
    if (![mu, sigma, meanBack, sdBack].every(isNum) || !(sigma > 0)) return fail('value_out_of_range');
    return { ok: true, mu, sigma, median: Math.exp(mu), geometricSd: Math.exp(sigma), meanBack, sdBack };
  }
  function negBinParams(a) {
    if (!a || typeof a !== 'object' || !pos(a.mean) || !pos(a.size)) return fail('bad_parameters');
    const prob = a.size / (a.size + a.mean);
    if (!(prob >= 1e-3) || a.size > 1e5) return fail('bad_parameters', { detail: 'size must be at most 100000 and size/(size + mean) at least 0.001' });
    const variance = a.mean + a.mean * a.mean / a.size;
    // 1 - prob as mean / (size + mean), never as the subtraction (which loses every digit when the mean is far below
    // the size: mean 5e-12, size 1e5 gave prob 1 and a mean of 0 back)
    const q = a.mean / (a.size + a.mean);
    return { ok: true, prob, variance, dispersionAlpha: 1 / a.size, p0: Math.exp(a.size * Math.log1p(-q)), meanBack: a.size * q / prob, varBack: a.size * q / (prob * prob) };
  }
  function weibullMoments(shape, scale) {
    const g1 = lgamma(1 + 1 / shape), g2 = lgamma(1 + 2 / shape), mean = scale * Math.exp(g1);
    return { mean, sd: mean * Math.sqrt(Math.max(0, Math.expm1(g2 - 2 * g1))) };
  }
  function weibullParams(a) {
    if (!a || typeof a !== 'object' || !pos(a.mean) || !pos(a.sd)) return fail('bad_parameters');
    const target = Math.log1p((a.sd / a.mean) * (a.sd / a.mean)), f = c => lgamma(1 + 2 / c) - 2 * lgamma(1 + 1 / c) - target;   // decreasing in c
    let lo = Math.log(SHAPE_MIN), hi = Math.log(SHAPE_MAX);
    if (!isNum(target) || !(f(Math.exp(lo)) > 0) || !(f(Math.exp(hi)) < 0)) return fail('cv_outside_range', { detail: 'sd/mean must give a shape between 0.05 and 1000' });
    for (let i = 0; i < 200 && hi - lo > 1e-15; i++) { const mid = (lo + hi) / 2; if (f(Math.exp(mid)) > 0) lo = mid; else hi = mid; }
    const shape = Math.exp((lo + hi) / 2), scale = a.mean / Math.exp(lgamma(1 + 1 / shape)), m = weibullMoments(shape, scale);
    if (![shape, scale, m.mean, m.sd].every(isNum) || !(scale > 0)) return fail('value_out_of_range');
    return { ok: true, shape, scale, median: scale * Math.LN2 ** (1 / shape), meanBack: m.mean, sdBack: m.sd };
  }
  function checkProbabilities(p) {
    if (!Array.isArray(p) || p.length < 2 || !p.every(v => isNum(v) && v >= 0)) return 'bad_parameters';
    let s = 0; for (const v of p) s += v;
    return Math.abs(s - 1) <= 1e-9 ? null : 'probabilities_do_not_sum_to_1';
  }
  function ordinalParams(a) {
    if (!a || typeof a !== 'object') return fail('bad_parameters');
    const bad = checkProbabilities(a.pControl); if (bad) return fail(bad);
    if (!pos(a.oddsRatio)) return fail('bad_parameters');
    const pc = a.pControl, K = pc.length, cumT = [], lor = Math.log(a.oddsRatio);
    let c = 0;
    for (let j = 0; j < K - 1; j++) {   // cumulative P(Y <= j) moved by -ln(OR) on the logit scale; 0 and 1 stay
      c += pc[j];
      // a cumulative probability that is 0 or 1 but for rounding stays 0 or 1; a genuine probability below 1e-12 is taken as 0 too (conventions.limits)
      const cc = c <= 1e-12 ? 0 : c >= 1 - 1e-12 ? 1 : c;
      cumT.push(cc === 0 ? 0 : cc === 1 ? 1 : 1 / (1 + Math.exp(-(Math.log(cc / (1 - cc)) - lor))));
    }
    cumT.push(1);
    const pTreated = cumT.map((v, j) => Math.max(0, v - (j ? cumT[j - 1] : 0)));
    let ps = 0, below = 0;
    for (let j = 0; j < K; j++) { ps += pTreated[j] * (below + 0.5 * pc[j]); below += pc[j]; }
    if (!pTreated.every(isNum) || !isNum(ps)) return fail('value_out_of_range');
    return { ok: true, pTreated, probSuperiority: ps };
  }

  // each resolver gives { ok, parameters, expected: { mean, sd }, q(u) } or { ok: false, reason }
  const RESOLVE = new Map([
    ['normal', p => (isNum(p.mean) && pos(p.sd) ? { ok: true, parameters: { mean: p.mean, sd: p.sd }, expected: { mean: p.mean, sd: p.sd }, q: u => p.mean + p.sd * z(u) } : fail('bad_parameters'))],
    ['lognormal', p => {
      const byMoments = own(p, 'mean') || own(p, 'sd'), byLogs = own(p, 'mu') || own(p, 'sigma');
      if (byMoments && byLogs) return fail('parameters_given_twice');
      let mu, sigma;
      if (byLogs) { if (!isNum(p.mu) || !pos(p.sigma)) return fail('bad_parameters'); mu = p.mu; sigma = p.sigma; }
      else { const r = lognormalParams(p); if (!r.ok) return r; mu = r.mu; sigma = r.sigma; }
      const mean = Math.exp(mu + sigma * sigma / 2);
      return { ok: true, parameters: { mu, sigma }, expected: { mean, sd: mean * Math.sqrt(Math.expm1(sigma * sigma)) }, q: u => Math.exp(mu + sigma * z(u)) };
    }],
    ['poisson', p => (pos(p.mean) && p.mean <= 1e9 ? { ok: true, cost: Math.sqrt(p.mean), parameters: { mean: p.mean }, expected: { mean: p.mean, sd: Math.sqrt(p.mean) },
      q: u => smallest(k => dist.pois_cdf(k, p.mean), k => dist.pois_sf(k, p.mean), u, guess(p.mean, Math.sqrt(p.mean), 1 / Math.sqrt(p.mean), u), Number.MAX_SAFE_INTEGER) } : fail('bad_parameters'))],
    ['negbin', p => {
      const r = negBinParams(p); if (!r.ok) return r;
      return { ok: true, parameters: { mean: p.mean, size: p.size, prob: r.prob }, expected: { mean: p.mean, sd: Math.sqrt(r.variance) },
        q: u => smallest(k => dist.nbinom_cdf(k, p.size, r.prob), k => dist.nbinom_sf(k, p.size, r.prob), u,
          guess(p.mean, Math.sqrt(r.variance), (2 - r.prob) / Math.sqrt(p.size * (1 - r.prob)), u), Number.MAX_SAFE_INTEGER) };
    }],
    ['binomial', p => {
      if (!Number.isInteger(p.trials) || p.trials < 1 || p.trials > 1e9 || !isNum(p.p) || p.p < 0 || p.p > 1) return fail('bad_parameters');
      const expected = { mean: p.trials * p.p, sd: Math.sqrt(p.trials * p.p * (1 - p.p)) }, parameters = { trials: p.trials, p: p.p };
      if (p.p === 0 || p.p === 1) return { ok: true, parameters, expected, q: () => (p.p === 0 ? 0 : p.trials) };
      return { ok: true, cost: expected.sd, parameters, expected, q: u => smallest(k => dist.binom_cdf(k, p.trials, p.p), k => dist.binom_sf(k, p.trials, p.p), u,
        guess(expected.mean, expected.sd, (1 - 2 * p.p) / expected.sd, u), p.trials) };
    }],
    ['weibull', p => {
      const byMoments = own(p, 'mean') || own(p, 'sd'), byShape = own(p, 'shape') || own(p, 'scale');
      if (byMoments && byShape) return fail('parameters_given_twice');
      let shape, scale;
      if (byShape) {
        if (!pos(p.shape) || !pos(p.scale)) return fail('bad_parameters');
        if (p.shape < SHAPE_MIN || p.shape > SHAPE_MAX) return fail('shape_outside_range', { detail: { allowed: [SHAPE_MIN, SHAPE_MAX] } });
        shape = p.shape; scale = p.scale;
      }
      else { const r = weibullParams(p); if (!r.ok) return r; shape = r.shape; scale = r.scale; }
      return { ok: true, parameters: { shape, scale }, expected: weibullMoments(shape, scale), q: u => scale * (-Math.log1p(-u)) ** (1 / shape) };
    }],
    ['ordinal', p => {
      const direct = own(p, 'probabilities'), byOdds = own(p, 'pControl') || own(p, 'oddsRatio');
      if (direct && byOdds) return fail('parameters_given_twice');
      let pr;
      if (direct) { const bad = checkProbabilities(p.probabilities); if (bad) return fail(bad); pr = p.probabilities.slice(); }
      else { const r = ordinalParams(p); if (!r.ok) return r; pr = r.pTreated; }
      const K = pr.length, cum = []; let c = 0, mean = 0, v = 0, lastPositive = 0;
      pr.forEach((x, j) => { c += x; cum.push(c); mean += (j + 1) * x; if (x > 0) lastPositive = j; });
      pr.forEach((x, j) => { v += (j + 1 - mean) ** 2 * x; });
      return { ok: true, parameters: { probabilities: pr }, expected: { mean, sd: Math.sqrt(v) },
        q: u => { for (let j = 0; j < K; j++) if (pr[j] > 0 && cum[j] >= u) return j + 1; return lastPositive + 1; } };
    }],
  ]);

  function resolve(distName, parameters) {
    if (typeof distName !== 'string' || !RESOLVE.has(distName)) return fail('unknown_distribution');
    if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) return fail('parameters_missing');
    for (const key of Object.keys(parameters)) if (!ALLOWED.get(distName).includes(key)) return fail('unknown_parameter', { detail: { parameter: key, allowed: ALLOWED.get(distName) } });
    const r = RESOLVE.get(distName)(parameters);
    if (!r.ok) return r;
    // the whole range the generator can reach must be finite numbers
    if (!isNum(r.expected.mean) || !isNum(r.expected.sd) || !isNum(r.q(U_MIN)) || !isNum(r.q(U_MAX))) return fail('value_out_of_range');
    return r;
  }
  const work = (r, n) => (r.cost > 0 ? n * r.cost : 0);
  const tooSlow = (A, r, extra = {}) => refuse(A, 'too_slow', { detail: { largestN: Math.max(1, Math.floor(WORK_MAX / r.cost)), ...extra } });

  function quantiles(distName, parameters, u) {
    const A = 'generate', r = resolve(distName, parameters);
    if (!r.ok) return refuse(A, r.reason, r.detail ? { detail: r.detail } : {});
    if (!Array.isArray(u)) return refuse(A, 'probabilities_missing');
    if (work(r, u.length) > WORK_MAX) return tooSlow(A, r);
    const values = new Array(u.length);
    for (let i = 0; i < u.length; i++) {
      if (!isNum(u[i]) || u[i] < 0 || u[i] >= 1) return refuse(A, 'probability_outside_0_1', { detail: { row: i + 1 } });
      const v = r.q(u[i] > 0 ? u[i] : U_MIN);
      if (!isNum(v)) return refuse(A, 'value_out_of_range');
      values[i] = v;
    }
    return { ok: true, analysis: A, dist: distName, parameters: r.parameters, expected: r.expected, values };
  }

  function generate(input) {
    const A = 'generate';
    if (!input || typeof input !== 'object') return refuse(A, 'input_missing');
    if (typeof input.dist !== 'string' || !RESOLVE.has(input.dist)) return refuse(A, 'unknown_distribution');
    const n = input.n, seed = input.seed, stream = input.stream === undefined || input.stream === null ? 0 : input.stream;
    if (!Number.isInteger(n) || n < 1 || n > N_MAX) return refuse(A, 'bad_n', { detail: { allowed: [1, N_MAX] } });
    if (!Number.isInteger(seed) || seed < 0 || seed >= TWO32) return refuse(A, 'bad_seed');
    if (!Number.isInteger(stream) || stream < 0 || stream > 65535) return refuse(A, 'bad_stream');
    const r = resolve(input.dist, input.parameters);
    if (!r.ok) return refuse(A, r.reason, r.detail ? { detail: r.detail } : {});
    if (work(r, n) > WORK_MAX) return tooSlow(A, r);
    const rng = createRng(seed, stream), values = new Array(n);
    for (let i = 0; i < n; i++) {
      const u = rng.uniform(), v = r.q(u > 0 ? u : U_MIN);
      if (!isNum(v)) return refuse(A, 'value_out_of_range');
      values[i] = v;
    }
    return { ok: true, analysis: A, dist: input.dist, parameters: r.parameters, expected: r.expected, n, seed, stream, generator: GENERATOR, method: 'inverse_cdf', values, conventions: CONVENTIONS };
  }

  function generateGroups(groups, options) {
    const A = 'generate_groups';
    if (!Array.isArray(groups) || !groups.length) return refuse(A, 'groups_missing');
    if (groups.length > GROUPS_MAX) return refuse(A, 'too_many_groups', { detail: { allowed: GROUPS_MAX } });
    const names = new Set(), labelled = [];
    for (const g of groups) {
      if (!g || typeof g !== 'object') return refuse(A, 'bad_group');
      const name = label(g.name);
      if (name === null) return refuse(A, 'group_without_name');
      if (names.has(name)) return refuse(A, 'group_named_twice', { detail: { group: name } });
      names.add(name); labelled.push(name);
    }
    const seed = options && typeof options === 'object' ? options.seed : undefined;
    if (!Number.isInteger(seed) || seed < 0 || seed >= TWO32) return refuse(A, 'bad_seed');
    let planned = 0;
    for (const g of groups) if (Number.isInteger(g.n) && g.n > 0) planned += g.n;
    if (planned > N_MAX) return refuse(A, 'total_n_too_large', { detail: { allowed: N_MAX } });
    let totalWork = 0;   // the work limit counts every group together
    for (const g of groups) { const r = Number.isInteger(g.n) && g.n > 0 ? resolve(g.dist, g.parameters) : null; if (r && r.ok) totalWork += work(r, g.n); }
    if (totalWork > WORK_MAX) return refuse(A, 'too_slow', { detail: { work: totalWork, allowed: WORK_MAX } });
    const out = [];
    let total = 0;
    for (let i = 0; i < groups.length; i++) {
      const r = generate({ dist: groups[i].dist, parameters: groups[i].parameters, n: groups[i].n, seed, stream: i });
      if (!r.ok) return refuse(A, r.reason, { detail: { group: labelled[i], ...(r.detail ? { inner: r.detail } : {}) } });
      total += r.n;
      out.push({ name: labelled[i], n: r.n, stream: i, dist: r.dist, parameters: r.parameters, expected: r.expected, values: r.values });
    }
    return { ok: true, analysis: A, unit: 'one_value_per_experimental_unit', n: total, seed, generator: GENERATOR, method: 'inverse_cdf', groups: out, conventions: CONVENTIONS };
  }

  // an input object that throws when it is read (a getter, a proxy) is a refusal like any other bad input
  const safe = (f, onThrow) => (...args) => { try { return f(...args); } catch { return onThrow(); } };   // a new refusal object each time
  const badGen = () => refuse('generate', 'bad_input'), badPar = () => fail('bad_input');
  return { generate: safe(generate, badGen), generateGroups: safe(generateGroups, () => refuse('generate_groups', 'bad_input')), quantiles: safe(quantiles, badGen),
    lognormalParams: safe(lognormalParams, badPar), negBinParams: safe(negBinParams, badPar), weibullParams: safe(weibullParams, badPar), ordinalParams: safe(ordinalParams, badPar) };
}

let cached = null;
export function load() {
  if (!cached) cached = loadDist().then(dist => createGenerate({ dist }));
  return cached;
}
