// Interval for the difference of two paired proportions, catalogue 13.13 (the same units judged yes or no twice).
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Table: a = yes both times, b = yes on the second occasion only, c = yes on the first only, d = no both times,
//   n = a + b + c + d. Difference = share(second) - share(first) = (b - c) / n (the convention of mcnemar in
//   engine/results/tables.mjs).
//   Newcombe 1998 (Stat Med 17:2635), method 10, "square and add": the Wilson score limits (l1, u1) of
//   p1 = (a + b) / n and (l2, u2) of p2 = (a + c) / n, joined with the correlation phi of the 2 x 2 table,
//     lower = D - sqrt((p1 - l1)^2 - 2 phi (p1 - l1)(u2 - p2) + (u2 - p2)^2)
//     upper = D + sqrt((u1 - p1)^2 - 2 phi (u1 - p1)(p2 - l2) + (p2 - l2)^2)
//   phi = (ad - bc - n/2 if ad - bc > n/2; 0 if 0 <= ad - bc <= n/2; ad - bc if negative) / sqrt of the product of
//   the four margins (0 when a margin is empty).
//   Tango 1998 (Stat Med 17:891), score interval: the values D0 at which
//     z(D0) = (b - c - n D0) / sqrt(n (2 q + D0 (1 - D0)))
//   equals -/+ the normal quantile, where q is the maximum-likelihood share of the "first only" cell under D0:
//     q = (sqrt(B^2 - 4 A C) - B) / (2 A),  A = 2n,  B = -b - c + (2n - b + c) D0,  C = -c D0 (1 - D0).
//   z falls as D0 rises, so each limit is found by bisection.
//   Bonett and Price 2012 (J Educ Behav Stat 37:17), adjusted Wald: p12 = (b + 1) / (n + 2), p21 = (c + 1) / (n + 2),
//     (p12 - p21) -/+ z sqrt((p12 + p21 - (p12 - p21)^2) / (n + 2)), kept inside -1..1. Centred on the adjusted
//   difference, not on (b - c) / n.
// Which one by rule: Newcombe, the interval mcnemar already reports, among the methods recommended by Fagerland,
// Lydersen and Laake 2014 (Stat Med 33:2850: Newcombe, Tango and Bonett-Price have coverage close to the stated level; the plain Wald
// interval does not and is not offered). The other two are given beside it and on request.
// createPairedProportions({ dist }): dist is engine/distributions/module/tally_dist.mjs (loaded).
// Bad input gives { ok: false, analysis, reason }; nothing here throws on data or returns NaN.

export const PAIRED_DIFFERENCE_METHODS = Object.freeze(['newcombe', 'tango', 'bonett_price']);
const ANALYSIS = 'paired_proportion_difference';
const CONVENTIONS = Object.freeze({
  difference: 'share of yes on the second occasion minus share on the first, (b - c) / n',
  rule: 'Newcombe 1998 method 10 is the interval given by rule; Tango 1998 and Bonett-Price 2012 are given beside it',
  bonettPrice: 'centred on the adjusted difference (b - c) / (n + 2)',
  units: 'every pair must come from a different experimental unit; several pairs per unit are refused; unit names are compared as text without surrounding spaces (1 and "1" are one unit, "a" and "A" are two)',
});
const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
const isCount = v => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
const lost = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
// A unit is named by text, a number or true/false. Names are compared as text without the spaces around them, so 1
// and '1', or 'A' and 'A ', are one unit; capital and small letters are different names.
const isUnitName = u => typeof u === 'string' || typeof u === 'boolean' || (typeof u === 'number' && Number.isFinite(u));
const clamp = v => Math.max(-1, Math.min(1, v));
const root = v => Math.sqrt(Math.max(0, v));

function wilson(x, n, z) {
  const p = x / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}
function newcombe(a, b, c, d, z) {
  const n = a + b + c + d, p1 = (a + b) / n, p2 = (a + c) / n, [l1, u1] = wilson(a + b, n, z), [l2, u2] = wilson(a + c, n, z), D = (b - c) / n;
  // the four margins as shares, so that very large counts cannot overflow
  const margins = ((a + b) / n) * ((c + d) / n) * ((a + c) / n) * ((b + d) / n);
  const cross = (a / n) * d - (b / n) * c; // (ad - bc) / n
  const corrected = cross > 0.5 ? cross - 0.5 : cross >= 0 ? 0 : cross;
  const phi = margins > 0 ? corrected / (n * Math.sqrt(margins)) : 0;
  return [clamp(Math.min(D, D - root((p1 - l1) ** 2 - 2 * phi * (p1 - l1) * (u2 - p2) + (u2 - p2) ** 2))),
    clamp(Math.max(D, D + root((u1 - p1) ** 2 - 2 * phi * (u1 - p1) * (p2 - l2) + (p2 - l2) ** 2)))];
}
// Tango's score statistic at the hypothesised difference D0, in shares (pb = b / n, pc = c / n) times sqrt(n)
function tangoScore(pb, pc, n, D0) {
  const B = -pb - pc + (2 - pb + pc) * D0, C = -pc * D0 * (1 - D0);
  const disc = Math.sqrt(Math.max(0, B * B - 8 * C));
  const q = B > 0 ? (disc + B > 0 ? -2 * C / (disc + B) : 0) : (disc - B) / 4; // the first form avoids subtracting two nearly equal numbers
  const num = pb - pc - D0, v = 2 * q + D0 * (1 - D0);
  if (!(v > 0)) return num > 0 ? Infinity : num < 0 ? -Infinity : 0;
  return Math.sqrt(n) * num / Math.sqrt(v);
}
function tango(b, c, n, z) {
  const pb = b / n, pc = c / n, D = pb - pc;
  // the score falls as D0 rises: lower limit where it equals +z, upper limit where it equals -z
  const solve = (lo, hi, target) => {
    for (let i = 0; i < 200 && hi - lo > 1e-16; i++) {
      const mid = (lo + hi) / 2;
      if (mid === lo || mid === hi) break;
      if (tangoScore(pb, pc, n, mid) > target) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const lower = tangoScore(pb, pc, n, -1) <= z ? -1 : solve(-1, D, z);
  const upper = tangoScore(pb, pc, n, 1) >= -z ? 1 : solve(D, 1, -z);
  return [clamp(Math.min(lower, D)), clamp(Math.max(upper, D))];
}
function bonettPrice(b, c, n, z) {
  const p12 = (b + 1) / (n + 2), p21 = (c + 1) / (n + 2), centre = p12 - p21, se = Math.sqrt((p12 + p21 - centre * centre) / (n + 2));
  return { centre, se, ci: [clamp(centre - z * se), clamp(centre + z * se)] };
}

export function createPairedProportions({ dist } = {}) {
  if (!dist) throw new Error('createPairedProportions needs the distributions module: createPairedProportions({ dist })');

  // table = { bothYes, yesOnlySecond, yesOnlyFirst, bothNo }; options: level (0.95), method (which interval leads)
  function difference(table, options) {
    if (options !== undefined && options !== null && (typeof options !== 'object' || Array.isArray(options))) return refuse('bad_options');
    const opt = options || {};
    if (!table || typeof table !== 'object' || Array.isArray(table)) return refuse('counts_must_be_whole_numbers');
    const a = table.bothYes, b = table.yesOnlySecond, c = table.yesOnlyFirst, d = table.bothNo;
    if (![a, b, c, d].every(isCount)) return refuse('counts_must_be_whole_numbers');
    const n = a + b + c + d;
    if (!isCount(n)) return refuse('counts_must_be_whole_numbers');
    if (n === 0) return refuse('no_pairs');
    const level = opt.level === undefined || opt.level === null ? 0.95 : opt.level;
    if (typeof level !== 'number' || !(level > 0 && level < 1)) return refuse('bad_level');
    const method = opt.method === undefined || opt.method === null ? 'newcombe' : opt.method;
    if (!PAIRED_DIFFERENCE_METHODS.includes(method)) return refuse('unknown_method', { known: [...PAIRED_DIFFERENCE_METHODS] });
    const z = dist.norm_isf((1 - level) / 2);
    if (!Number.isFinite(z)) return refuse('bad_level');
    const D = (b - c) / n, bp = bonettPrice(b, c, n, z);
    const intervals = {
      newcombe: { ci: newcombe(a, b, c, d, z), method: 'newcombe_1998_method_10' },
      tango: { ci: tango(b, c, n, z), method: 'tango_1998_score' },
      bonett_price: { ci: bp.ci, centre: bp.centre, se: bp.se, method: 'bonett_price_2012_adjusted_wald' },
    };
    const warnings = [];
    if (b + c === 0) warnings.push('no_pair_changed');
    if (method === 'bonett_price' && (D < bp.ci[0] || D > bp.ci[1])) warnings.push('difference_outside_the_bonett_price_interval');
    return { ok: true, analysis: ANALYSIS, table: { bothYes: a, yesOnlySecond: b, yesOnlyFirst: c, bothNo: d }, n,
      shares: { first: (a + c) / n, second: (a + b) / n }, difference: D, level,
      effect: { kind: 'difference', measure: 'share_difference', estimate: D, ci: intervals[method].ci, level, method, byRule: method === 'newcombe',
        ...(method === 'bonett_price' ? { centre: bp.centre } : {}) },
      intervals, warnings, conventions: CONVENTIONS };
  }

  // two columns of yes/no on the same rows ('yes', true or 1; 'no', false or 0); options.units names each row's unit
  function fromPairs(first, second, options) {
    if (options !== undefined && options !== null && (typeof options !== 'object' || Array.isArray(options))) return refuse('bad_options');
    const opt = options || {};
    if (!Array.isArray(first) || !Array.isArray(second)) return refuse('values_not_yes_no');
    if (first.length !== second.length) return refuse('columns_differ_in_length');
    const N = first.length;
    let anyUnits = false;
    if (opt.units !== undefined && opt.units !== null) {
      if (!Array.isArray(opt.units) || opt.units.length !== N) return refuse('unit_list_must_match_the_pairs');
      if (opt.units.some(lost)) return refuse('missing_values', { where: 'units' });
      if (!opt.units.every(isUnitName)) return refuse('bad_unit_list');
      const distinct = new Set(opt.units.map(u => String(u).trim()));
      if (distinct.size !== N) return refuse('several_pairs_per_unit_pairs_are_not_independent', { pairs: N, units: distinct.size });
      anyUnits = true;
    }
    const yes = (v) => { const t = typeof v === 'string' ? v.trim() : v; return t === 'yes' || t === true || t === 1 ? 1 : t === 'no' || t === false || t === 0 ? 0 : -1; };
    let missing = 0;
    for (let i = 0; i < N; i++) if (lost(first[i]) || lost(second[i])) missing++;
    if (missing) return refuse('missing_values', { rows: missing });
    const t = { bothYes: 0, yesOnlySecond: 0, yesOnlyFirst: 0, bothNo: 0 };
    for (let i = 0; i < N; i++) {
      const f = yes(first[i]), s = yes(second[i]);
      if (f < 0 || s < 0) return refuse('values_not_yes_no');
      if (f && s) t.bothYes++; else if (s) t.yesOnlySecond++; else if (f) t.yesOnlyFirst++; else t.bothNo++;
    }
    const r = difference(t, opt);
    if (r.ok && !anyUnits) r.warnings.push('assumes_each_pair_is_a_separate_unit');
    return r;
  }

  return Object.freeze({ difference, fromPairs, methods: PAIRED_DIFFERENCE_METHODS, conventions: CONVENTIONS });
}
