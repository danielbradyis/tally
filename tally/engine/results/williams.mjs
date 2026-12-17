// Tally engine, results: Williams' and Shirley-Williams trend tests against a control across ordered doses (catalogue row 5.15).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Williams (1971) Biometrics 27:103 and (1972) Biometrics 28:519
// (the maximum-likelihood dose means under a monotone order, amalgamated as max over u of the weighted mean of doses u..i,
// the control left out; t-bar_i = (M_i - X_0) / (s sqrt(1/r_i + 1/r_0)), s^2 the pooled within-group mean square of all
// groups; step down from the top dose) and Shirley (1977) Biometrics 33:386 (the same on the ranks of the control and doses
// 1..i, re-ranked at each step, against the Williams distribution with infinite df).
//
// williamsTrend({ groups: [{ name, values }] } or the list, { direction, level, B, seed })
// shirleyWilliams(same input, same options)
//   Group 1 is the control, then the doses in increasing order (2 to 21 groups). direction 'increase' (default) or
//   'decrease' (the values are negated), stated in the plan, never chosen from the data. level: the one-sided level of
//   each step (default 0.05; 0.001 to 0.2).
//   Critical values and P values come from the Williams null distribution for this design (the group sizes and df) by
//   seeded simulation: B draws (default 100,000; 1,000 to 1,000,000) of normal group means and a chi-square variance (none
//   for Shirley-Williams, whose reference is the infinite-df distribution), seed default 1 (any whole number 0 to
//   2^32 - 1; the seed is returned). This reproduces Williams' tables where they apply (test: df infinite, equal sizes) and
//   covers the unequal sizes his 1972 approximation handles. P is (hits + 1) / (B + 1) with its Monte Carlo SE.
//   Steps run from the top dose down and stop at the first step not significant; each step reports amalgamated means (or
//   mean ranks), the statistic, the critical value and P. lowestEffectDose: the lowest dose found significant (null when none).
// Work: up to 1,000,000 values; B x (k^2 + 8) at most 2e8 and, for Shirley-Williams, k x values at most 4e6 (too_large).
// Reference: test/refs-sb14.json (make_refs_sb14.py: scikit-learn isotonic regression, NumPy simulation) and Williams'
// table for infinite df.
// Refusals { ok: false, analysis, reason }: groups_missing, too_few_groups, too_many_groups, bad_group (index), bad_name,
// name_repeated, too_few_values (group), missing_values, values_not_numbers, values_too_large, no_error_df, no_spread,
// too_large, bad_direction, bad_level, bad_B, bad_seed.
import { refuse, isList, plain, fin, MAX_SIZE, ranks } from './sbkit.mjs';
import { ssIsZero } from './zerotest.mjs';
import { makeRng } from '../ranks/core.mjs';

function readGroups(id, input) {
  const list = isList(input) ? input : plain(input) ? input.groups : undefined;
  if (!isList(list)) return refuse(id, 'groups_missing');
  if (list.length < 2) return refuse(id, 'too_few_groups', { min: 2 });
  if (list.length > 21) return refuse(id, 'too_many_groups', { max: 21 });
  const names = [], vals = [], seen = new Set();
  let total = 0;
  for (let g = 0; g < list.length; g++) {
    const it = list[g], v = isList(it) ? it : plain(it) ? it.values : undefined;
    if (!isList(v)) return refuse(id, 'bad_group', { index: g });
    const name = plain(it) && it.name !== undefined && it.name !== null ? it.name : (g === 0 ? 'control' : 'dose ' + g);
    if (typeof name !== 'string' || !name.length || name === '__proto__') return refuse(id, 'bad_name', { index: g });
    if (seen.has(name)) return refuse(id, 'name_repeated', { name });
    seen.add(name);
    total += v.length;
    if (total > 1e6) return refuse(id, 'too_large');
    if (v.length < 1) return refuse(id, 'too_few_values', { group: name });
    for (const x of v) {
      if (x === null || x === undefined || (typeof x === 'number' && Number.isNaN(x))) return refuse(id, 'missing_values', { group: name });
      if (!fin(x)) return refuse(id, 'values_not_numbers', { group: name });
      if (Math.abs(x) > MAX_SIZE) return refuse(id, 'values_too_large', { group: name });
    }
    names.push(name); vals.push(Array.from(v));
  }
  return { names, vals, total };
}
function readOptions(id, o, k) {
  const direction = o.direction ?? 'increase';
  if (direction !== 'increase' && direction !== 'decrease') return refuse(id, 'bad_direction');
  const level = o.level ?? 0.05;
  if (!fin(level) || level < 0.001 || level > 0.2) return refuse(id, 'bad_level', { min: 0.001, max: 0.2 });
  const B = o.B ?? 100000;
  if (!Number.isInteger(B) || B < 1000 || B > 1e6) return refuse(id, 'bad_B', { min: 1000, max: 1e6 });
  const seed = o.seed ?? 1;
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return refuse(id, 'bad_seed');
  if (B * (k * k + 8) > 2e8) return refuse(id, 'too_large');
  return { direction, level, B, seed };
}
// amalgamated top-dose mean: max over u in 1..i of the r-weighted mean of m[u..i]
function topMean(m, r, i) {
  let best = -Infinity, s = 0, w = 0;
  for (let u = i; u >= 1; u--) { s += r[u] * m[u]; w += r[u]; const v = s / w; if (v > best) best = v; }
  return best;
}
// the null: per step i (1..k) the simulated statistics, sorted
function simulate(r, df, B, seed) {
  const k = r.length - 1, rng = makeRng(seed), out = Array.from({ length: k }, () => new Float64Array(B));
  let spare = null;
  const normal = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u; do u = rng.uniform(); while (u === 0);
    const rad = Math.sqrt(-2 * Math.log(u)), th = 2 * Math.PI * rng.uniform();
    spare = rad * Math.sin(th); return rad * Math.cos(th);
  };
  // chi-square(df) / df by Marsaglia and Tsang (2000) gamma(df / 2, 2 / df)
  const a = df / 2, boost = a < 1, aa = boost ? a + 1 : a, d = aa - 1 / 3, c = 1 / Math.sqrt(9 * d);
  const chi = () => {
    for (;;) {
      let x, v;
      do { x = normal(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v; const u = rng.uniform();
      if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) {
        let g = d * v;
        if (boost) { let w; do w = rng.uniform(); while (w === 0); g *= Math.pow(w, 1 / a); }
        return g / a;
      }
    }
  };
  const m = new Float64Array(k + 1), sr = Float64Array.from(r, x => 1 / Math.sqrt(x));
  for (let b = 0; b < B; b++) {
    for (let j = 0; j <= k; j++) m[j] = normal() * sr[j];
    const s = df === Infinity ? 1 : Math.sqrt(chi());
    for (let i = 1; i <= k; i++) out[i - 1][b] = (topMean(m, r, i) - m[0]) / (s * Math.sqrt(1 / r[i] + 1 / r[0]));
  }
  for (const a2 of out) a2.sort();
  return out;
}
const quantile = (s, p) => { const h = (s.length - 1) * p, i = Math.floor(h); return i + 1 < s.length ? s[i] + (h - i) * (s[i + 1] - s[i]) : s[i]; };
// hits at or above x in a sorted array
const above = (s, x) => { let lo = 0, hi = s.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (s[mid] < x) lo = mid + 1; else hi = mid; } return s.length - lo; };

function stepDown(stats, nulls, level, B, names, extra) {
  const steps = [];
  let lowest = null;
  for (let i = stats.length; i >= 1; i--) {
    const t = stats[i - 1], nul = nulls[i - 1], crit = quantile(nul, 1 - level), hits = above(nul, t), p = (hits + 1) / (B + 1);
    const significant = t > crit;
    steps.push({ dose: names[i], statistic: t, critical: crit, p, pMcse: Math.sqrt(p * (1 - p) / B), significant, ...extra(i) });
    if (!significant) break;
    lowest = names[i];
  }
  return { steps, lowestEffectDose: lowest };
}

export function williamsTrend(input, options = {}) {
  const id = 'williams_trend', o = plain(options) ? options : {};
  const G = readGroups(id, input); if (!G.vals) return G;
  const k = G.vals.length - 1, O = readOptions(id, o, k); if (!O.B) return O;
  const sign = O.direction === 'decrease' ? -1 : 1;
  const r = G.vals.map(v => v.length), m = G.vals.map(v => { let s = 0; for (const x of v) s += x; return sign * s / v.length; });
  let ss = 0; G.vals.forEach((v, j) => { for (const x of v) ss += (sign * x - m[j]) ** 2; });
  const df = G.total - (k + 1);
  if (df < 1) return refuse(id, 'no_error_df');
  const s2 = ss / df;
  if (ssIsZero(ss, G.vals.flat())) return refuse(id, 'no_spread');   // relative test: decimal rounding is not spread
  const s = Math.sqrt(s2), stats = [], amal = [];
  for (let i = 1; i <= k; i++) { const M = topMean(m, r, i); amal.push(M); stats.push((M - m[0]) / (s * Math.sqrt(1 / r[i] + 1 / r[0]))); }
  const nulls = simulate(r, df, O.B, O.seed);
  // the full amalgamated (isotonic) means of doses 1..k: max over u <= i of min over v >= i
  const iso = [];
  for (let i = 1; i <= k; i++) {
    let best = -Infinity;
    for (let u = 1; u <= i; u++) { let lo = Infinity, sw = 0, sv = 0; for (let v = u; v <= k; v++) { sw += r[v]; sv += r[v] * m[v]; if (v >= i) lo = Math.min(lo, sv / sw); } best = Math.max(best, lo); }
    iso.push(sign * best);
  }
  const sd = stepDown(stats, nulls, O.level, O.B, G.names, i => ({ amalgamatedMean: sign * amal[i - 1] }));
  return { direction: O.direction, level: O.level, control: G.names[0], means: m.map(v => sign * v), n: r, isotonicMeans: iso,
    s, df, ...sd, B: O.B, seed: O.seed, method: 'Williams (1971, 1972); critical values and P by seeded simulation of the Williams distribution for these group sizes and df' };
}

export function shirleyWilliams(input, options = {}) {
  const id = 'shirley_williams', o = plain(options) ? options : {};
  const G = readGroups(id, input); if (!G.vals) return G;
  const k = G.vals.length - 1, O = readOptions(id, o, k); if (!O.B) return O;
  if (k * G.total > 4e6) return refuse(id, 'too_large');
  const sign = O.direction === 'decrease' ? -1 : 1, r = G.vals.map(v => v.length);
  const stats = [], info = [];
  for (let i = 1; i <= k; i++) {
    const pool = []; for (let j = 0; j <= i; j++) for (const x of G.vals[j]) pool.push(sign * x);
    const N = pool.length, rk = ranks(pool).ranks, mr = new Float64Array(i + 1);
    let at = 0, v = 0;
    for (let j = 0; j <= i; j++) { for (let q = 0; q < r[j]; q++) { mr[j] += rk[at] / r[j]; v += (rk[at] - (N + 1) / 2) ** 2; at++; } }
    v /= N - 1;
    if (!(v > 0)) return refuse(id, 'no_spread');
    const M = topMean(mr, r, i);
    stats.push((M - mr[0]) / Math.sqrt(v * (1 / r[i] + 1 / r[0])));
    info.push({ amalgamatedMeanRank: M, controlMeanRank: mr[0], rankVariance: v });
  }
  const nulls = simulate(r, Infinity, O.B, O.seed);
  const sd = stepDown(stats, nulls, O.level, O.B, G.names, i => info[i - 1]);
  return { direction: O.direction, level: O.level, control: G.names[0], n: r, ...sd, B: O.B, seed: O.seed,
    method: 'Shirley (1977): ranks of the control and doses 1..i at step i (mid-ranks; variance of the ranks); Williams distribution with infinite df by seeded simulation' };
}
