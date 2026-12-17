// Tally engine, results (summary): tests from summary numbers (catalogue 2.16): each group's mean, SD and n, as printed
// in a paper, instead of the values. MIT, Copyright (c) 2026 Daniel Brady.
// Student's t, Welch's t, the one-sample t, one-way ANOVA (Tukey-Kramer pairs) and Welch's ANOVA (Welch pairs, Holm).
// The formulas are those of the raw-data routes: results.mjs welchMoments and hedgesGMoments, basic.mjs studentMoments,
// onesampleMoments and anovaMoments are called by both routes. Welch's ANOVA F (Welch 1951) is written here a second
// time, because the raw-data route's is in the page's stats.js (Stats.welchAnova takes lists of values);
// test/summary.test.mjs holds the two equal to 1e-10 on the same data.
//
//   const S = await load();
//   S.summarystudent(groups, options)   groups: [{ name, mean, sd, n }, { ... }]   (or `sem` in place of `sd`)
//   S.summarywelch(groups, options)     as above
//   S.summaryonesample(groups, options) one group; options.value: the fixed value
//   S.summaryanova(groups, options)     three or more groups
//   S.summarywelchanova(groups, options)  three or more groups; options.control: index of the control group
//
// options.n must be 'independent_units' (required): the caller states that every n is the number of independent
// experimental units (animals, cages, cultures: what the design randomised), not the number of measurements. A summary
// cannot show which it is; with measurements counted as units every P here is too small. Without it: refused.
// Spread: `sd` is a standard deviation unless options.spread is 'sem', or the group gives `sem` instead of `sd`; an SEM is
// converted (SD = SEM x sqrt(n)) only on that word, never guessed, and the result then warns 'spread_given_as_sem_converted_to_sd'.
//
// Result: the fields of the raw-data route of the same test (groups, effect, standardised, test, resultClass, counts),
// the difference group 2 minus group 1 (`effect.of` [1, 0]), plus source 'summary_numbers',
// notes ['assumptions_not_checkable_from_summaries', 'rounded_summaries_limit_precision', 'n_taken_as_number_of_independent_units']
// (normality and outliers cannot be looked at; means and SDs rounded for print move t and P, typically in the third
// figure for 2 decimals), warnings, and checks [{ id: 'residual_shape', outcome: 'not_checkable_from_summaries' }].
// Refusals { ok: false, analysis, reason }: n_not_stated_as_independent_units, wrong_number_of_groups, bad_spread_kind,
// values_not_numbers (a mean or spread that is not a finite number), sd_and_sem_both_given, no_spread_given, negative_sd,
// n_not_whole_number (also 0 or below), fewer_than_2_units (n = 1), no_spread (every SD 0), a_group_has_no_spread
// (Welch's ANOVA with an SD of 0: its weight n / SD^2 is not finite; R gives NaN), no_fixed_value, bad_control.
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { load as loadResults, pDisplay, resultClass } from './results.mjs';
import { load as loadBasic } from './basic.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
const sum = a => a.reduce((s, v) => s + v, 0);
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const NOTES = ['assumptions_not_checkable_from_summaries', 'rounded_summaries_limit_precision', 'n_taken_as_number_of_independent_units'];
const NOT_CHECKABLE = { id: 'residual_shape', outcome: 'not_checkable_from_summaries', switchesTest: false };

export function createSummary({ B, R, Basic }) {
  // -> { err } or { g: [{ name, mean, sd, n }], warnings }
  function read(an, groups, o, min, max) {
    if (!o || o.n !== 'independent_units') return { err: refuse(an, 'n_not_stated_as_independent_units') };
    if (!Array.isArray(groups) || groups.length < min || groups.length > max || groups.some(g => g === null || typeof g !== 'object')) return { err: refuse(an, 'wrong_number_of_groups') };
    if (o.spread !== undefined && o.spread !== null && o.spread !== 'sd' && o.spread !== 'sem') return { err: refuse(an, 'bad_spread_kind') };
    const out = []; let sem = false;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i], hasSd = g.sd !== undefined && g.sd !== null, hasSem = g.sem !== undefined && g.sem !== null;
      if (hasSd && hasSem) return { err: refuse(an, 'sd_and_sem_both_given', { group: i }) };
      if (!hasSd && !hasSem) return { err: refuse(an, 'no_spread_given', { group: i }) };
      const s = hasSd ? g.sd : g.sem, isSem = hasSem || o.spread === 'sem';
      if (!isNum(g.mean) || !isNum(s)) return { err: refuse(an, 'values_not_numbers', { group: i }) };
      if (s < 0) return { err: refuse(an, 'negative_sd', { group: i }) };
      if (!Number.isInteger(g.n) || g.n < 1) return { err: refuse(an, 'n_not_whole_number', { group: i }) };
      if (g.n < 2) return { err: refuse(an, 'fewer_than_2_units', { resultClass: 'C7', group: i }) };
      sem = sem || isSem;
      out.push({ name: g.name ?? 'group ' + (i + 1), n: g.n, mean: g.mean, sd: isSem ? s * Math.sqrt(g.n) : s, ...(isSem ? { sem: s } : {}) });
    }
    return { g: out, warnings: sem ? ['spread_given_as_sem_converted_to_sd'] : [] };
  }
  const tail = (q, extra = {}) => ({ source: 'summary_numbers', notes: NOTES.slice(), warnings: q.warnings, checks: [NOT_CHECKABLE, ...(extra.checks || [])],
    counts: { byGroup: q.g.map(g => g.n), total: sum(q.g.map(g => g.n)), unit: 'independent_units_as_stated' } });
  const v = g => g.sd * g.sd;
  function welchBlock(a, b, sesoi) {
    const w = R.welchMoments(a.mean, v(a), a.n, b.mean, v(b), b.n);
    const effect = { kind: 'difference', estimate: w.diff, ci: w.ci, level: LEVEL, of: [1, 0], method: 'welch_t' };
    return { effect, test: { statistic: 't', value: w.t, df: w.df, se: w.se, sided: 'two', alpha: ALPHA, ...pDisplay(w.p) }, resultClass: resultClass(effect.ci, 'difference', sesoi) };
  }

  function summarywelch(groups, options = {}) {
    const an = 'summarywelch', q = read(an, groups, options, 2, 2); if (q.err) return q.err;
    const [a, b] = q.g;
    if (!(v(a) + v(b) > 0)) return refuse(an, 'no_spread', { counts: tail(q).counts });
    const w = welchBlock(a, b, options.sesoi);
    return { ok: true, analysis: an, scale: 'raw', groups: q.g, effect: w.effect, standardised: R.hedgesGMoments(a.mean, v(a), a.n, b.mean, v(b), b.n), test: w.test, resultClass: w.resultClass,
      sensitivity: { id: null, reason: 'not_available_from_summaries' }, ...tail(q) };
  }

  function summarystudent(groups, options = {}) {
    const an = 'summarystudent', q = read(an, groups, options, 2, 2); if (q.err) return q.err;
    const [a, b] = q.g, sm = Basic.studentMoments(a.mean, v(a), a.n, b.mean, v(b), b.n);
    if (!sm) return refuse(an, 'no_spread', { counts: tail(q).counts });
    const cls = resultClass(sm.effect.ci, 'difference', options.sesoi), w = welchBlock(a, b, options.sesoi), lo = Math.min(v(a), v(b)), hi = Math.max(v(a), v(b));
    return { ok: true, analysis: an, scale: 'raw', groups: q.g, effect: sm.effect, standardised: sm.standardised,
      test: { statistic: 't', value: sm.t, df: sm.df, se: sm.se, sided: 'two', alpha: ALPHA, ...pDisplay(sm.p) }, pooledSd: Math.sqrt(sm.sp2), resultClass: cls,
      sensitivity: { id: 'welch_t', basis: 'unequal_spread', result: w, sameClass: broad(w.resultClass) === broad(cls) },
      ...tail(q, { checks: [{ id: 'spread_ratio', statistic: 'larger_sd_over_smaller', value: lo > 0 ? Math.sqrt(hi / lo) : null, threshold: 2, outcome: hi > 4 * lo ? 'above_threshold' : 'at_or_below_threshold', switchesTest: false }] }) };
  }

  function summaryonesample(groups, options = {}) {
    const an = 'summaryonesample', q = read(an, groups, options, 1, 1); if (q.err) return q.err;
    const mu = options.value !== undefined ? options.value : options.fixed !== undefined ? options.fixed : options.mu, g = q.g[0];
    if (!isNum(mu)) return refuse(an, 'no_fixed_value');
    if (!(g.sd > 0)) return refuse(an, 'no_spread', { counts: tail(q).counts });
    const m = Basic.onesampleMoments(g.mean, g.sd, g.n, mu, mu, false);
    return { ok: true, analysis: an, scale: 'raw', groups: q.g, effect: m.effect, standardised: m.standardised,
      test: { statistic: 't', value: m.t, df: m.df, se: m.se, sided: 'two', alpha: ALPHA, ...pDisplay(m.p) }, resultClass: resultClass(m.effect.ci, 'difference', options.sesoi),
      sensitivity: { id: null, reason: 'none_named_for_complete_data' }, ...tail(q) };
  }

  // Welch (1951): weights n / s^2. -> { F, df1, df2, p }
  function welchF(g) {
    const k = g.length, w = g.map(x => x.n / v(x)), W = sum(w), mw = sum(w.map((wi, i) => wi * g[i].mean)) / W;
    const A = sum(w.map((wi, i) => wi * (g[i].mean - mw) * (g[i].mean - mw))) / (k - 1);
    const L = sum(w.map((wi, i) => (1 - wi / W) * (1 - wi / W) / (g[i].n - 1)));
    const F = A / (1 + 2 * (k - 2) / (k * k - 1) * L), df1 = k - 1, df2 = (k * k - 1) / (3 * L);
    return { F, df1, df2, p: B.f_sf(F, df1, df2) };
  }
  const welchTest = g => { const om = welchF(g); return { statistic: 'F', value: om.F, df: [om.df1, om.df2], sided: 'two', alpha: ALPHA, ...pDisplay(om.p) }; };

  function summaryanova(groups, options = {}) {
    const an = 'summaryanova', q = read(an, groups, options, 3, Infinity); if (q.err) return q.err;
    const g = q.g, ns = g.map(x => x.n), N = sum(ns), grand = sum(g.map(x => x.n * x.mean)) / N;
    const ssB = sum(g.map(x => x.n * (x.mean - grand) ** 2)), ssW = sum(g.map(x => (x.n - 1) * v(x)));
    if (!(ssW > 0)) return refuse(an, 'no_spread', { counts: tail(q).counts });
    const t = Basic.anovaMoments(ns, g.map(x => x.mean), g.map((_, i) => i), ssB, ssW, options.sesoi);
    const zero = g.some(x => !(x.sd > 0));
    return { ok: true, analysis: an, scale: 'raw', groups: g, leftOut: [], test: t.test, effect: t.effect, variance: t.variance, ss: { between: ssB, within: ssW }, grandMean: grand,
      sensitivity: zero ? { id: 'welch_anova', basis: 'unequal_spread', result: null, reason: 'a_group_has_no_spread' } : { id: 'welch_anova', basis: 'unequal_spread', result: { test: welchTest(g) } },
      ...tail(q) };
  }

  function summarywelchanova(groups, options = {}) {
    const an = 'summarywelchanova', q = read(an, groups, options, 3, Infinity); if (q.err) return q.err;
    const g = q.g, k = g.length, ctl = options.control === undefined || options.control === null ? null : options.control;
    if (ctl !== null && !(Number.isInteger(ctl) && ctl >= 0 && ctl < k)) return refuse(an, 'bad_control');
    if (g.some(x => !(x.sd > 0))) return refuse(an, 'a_group_has_no_spread', { counts: tail(q).counts });
    const planned = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { if (ctl === null) planned.push([i, j]); else if (i === ctl || j === ctl) planned.push(i === ctl ? [i, j] : [j, i]); }
    const m = planned.length;
    const pairs = planned.map(([i, j]) => {
      const w = R.welchMoments(g[i].mean, v(g[i]), g[i].n, g[j].mean, v(g[j]), g[j].n), wb = R.welchMoments(g[i].mean, v(g[i]), g[i].n, g[j].mean, v(g[j]), g[j].n, 1 - ALPHA / m);
      return { of: [j, i], estimate: w.diff, ci: w.ci, simultaneousCi: wb.ci, simultaneous: 'bonferroni', t: w.t, df: w.df, p: w.p, standardised: R.hedgesGMoments(g[i].mean, v(g[i]), g[i].n, g[j].mean, v(g[j]), g[j].n) };   /* the pair's Hedges' g, as the raw-data route (5 Dec 2026) */
    });
    const adj = R.holm(pairs.map(x => x.p), m);
    pairs.forEach((x, n) => {
      Object.assign(x, pDisplay(x.p), { pHolm: adj[n], pHolmShown: pDisplay(adj[n]).shown });
      x.resultClass = resultClass(x.ci, 'difference', options.sesoi, adj[n] < ALPHA);
      x.rangeNotAdjustedNote = (x.ci[0] > 0 || x.ci[1] < 0) && !(adj[n] < ALPHA);
    });
    return { ok: true, analysis: an, scale: 'raw', groups: g, leftOut: [], test: welchTest(g),
      effect: { kind: 'difference', level: LEVEL, family: { adjustment: 'holm', size: m, of: ctl === null ? 'all_pairs' : 'each_against_control', control: ctl }, pairs },
      sensitivity: { id: null, reason: 'not_available_from_summaries' }, ...tail(q) };
  }

  return { summarystudent, summarywelch, summaryonesample, summaryanova, summarywelchanova,
    ANALYSES: ['summarystudent', 'summarywelch', 'summaryonesample', 'summaryanova', 'summarywelchanova'] };
}

let pending = null;
// load({ linalgBytes, distBytes }): in a browser pass the bytes, as the other parts take them.
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const [B, R, Basic] = await Promise.all([loadBoost(options.distBytes), loadResults(options), loadBasic(options)]);
    return createSummary({ B, R, Basic });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
