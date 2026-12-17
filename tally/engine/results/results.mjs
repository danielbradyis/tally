// Tally engine, results: the numbers behind one result screen, one function per analysis.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Every function returns a plain object of numbers, arrays and keys; no visible words (the
// screen's words file turns keys and reason codes into sentences). Interface: README.md.
//
//   const R = await load();             // loads Boost (distributions), the studentised range, ranks, stats.js
//   R.welch(groups, options)            // two independent groups (TA-G1-1)
//   R.welchAnova(groups, options)       // three or more groups, Holm on pairwise Welch t (TA-G1-3)
//   R.mannWhitney(groups, options)      // two independent groups, ranks (TA-G1-1)
//   R.pDisplay(p), R.resultClass(...), R.family(results)
//
// groups: [{ name, values }] with ONE value per experimental unit, or with the unit of every value named (`holders`,
// below at unitDoor: several values of one unit are refused, or averaged on request). The effect is always group 2 minus group 1 (group 1 is the comparison,
// as in the tester's analyse.js), or group 2 to group 1 on the log scale.
import { ssIsZero } from './zerotest.mjs';
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { load as loadMvt } from '../distributions/module/tally_mvt.mjs';
import * as ranks from '../ranks/index.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { createLm } from '../lm/lm.mjs';
import { createEmm } from '../lm/emm.mjs';
import { loadDist as loadLmDist } from '../lm/boost-dist.mjs';
import { createNls } from '../nls/nls.mjs';
import { loadDist as loadNlsDist } from '../nls/boost-dist.mjs';
import { createGlm } from '../glm/glm.mjs';
import { kolmogorovSf } from '../nls/pb.mjs';
import { createModels } from './models.mjs';
import { superiorityInterval } from './superiority.mjs';
import { tippingSearch, namesFor } from './tipping.mjs';

import { createNct } from './nct.mjs';
import { holdersOf, rowUnits, unitRows } from './units.mjs';
const ALPHA = 0.05, LEVEL = 0.95, P_FLOOR = 1e-15;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
export { sortLevels } from './units.mjs';
// Largest and smallest of a list by a loop: Math.max(...list) overflows the call stack above about 125 000 values.
export const maxOf = a => { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
export const minOf = a => { let m = Infinity; for (let i = 0; i < a.length; i++) if (a[i] < m) m = a[i]; return m; };   // here, not in units.mjs: the page build joins the modules and a second top-level maxOf there collides
// Within-group standardised residuals are tested for shape only when every one of the k groups has at least 4k values: residualCheck.
export const WITHIN_PER_GROUP = 4, WITHIN_SMALL = 'too_few_per_group_for_shape';
// Values that are all the same have variance exactly 0 (R var(c(.1, .1, .1)) is 0): the mean of equal values can round
// away from them, which left a spread near 1e-34 and a t near 1e16 instead of the no-spread refusal.
const allEqual = a => { for (let i = 1; i < a.length; i++) if (a[i] !== a[0]) return false; return true; };
const variance = a => { if (allEqual(a)) return a.length > 1 ? 0 : NaN; const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });

// ---- The experimental unit of the group doors (job group-doors-units, 26 Nov 2026; Daniel, 26 Nov: the statistics follow
// the unit the user names). Every door that takes groups = [{ name, values }] reads the unit of each value first:
//   `holders` (or `holder`) in each group: one label per value (a cage, a plot, an animal); or
//   `holders` (or `holder`) in the options: a list with one such list per group, or one list for all values in group order.
// The same column given in both places must agree. A unit belongs to one group: labels are kept apart by group, and when a
// label is used in two groups the result carries the warning SHARED_NAMES (the two are counted as two units).
// groupUnits(analysis, groups, options) ->
//   null             the groups are not lists of numbers: the analysis refuses them itself;
//   { refusal }      the unit cannot be applied (never dropped): holder_key_misspelt, holder_and_holders_differ,
//                    holders_length_differs, holder_missing, holders_missing_for_a_group (some groups without it),
//                    bad_duplicates, or units_repeated (several values in a unit: units, rows, instead 'average', message;
//                    the default, as the doors of models.mjs and the GLM doors: values of one unit are not independent, Hurlbert 1984);
//   { groups, units, warnings }   the groups to analyse (one value per unit; with options.duplicates 'average' the unit
//                    means, in the order the units first appear), units { stated, n, rows, averaged? } (n the number of
//                    units, null when none was named) and the warnings of units.mjs (NO_UNIT when no unit was named, AVERAGED).
// unitDoor(analysis, fn) is fn with that applied: a result (ok) gains `units` and `warnings` (after the analysis's own).
// For a log analysis the unit mean is taken on the measured scale, then the log (as models.mjs).
// The result then says so: `unitMeans` 'unit_mean_on_measured_scale_then_natural_log' (the arithmetic mean of a unit's values
// as measured, then its natural log; the mean of the logs, a geometric mean per unit, gives another answer). The field is
// present only when rows were averaged (units.averaged) for a log analysis, from a door that takes logs: unitDoor(analysis, fn, true).
// ksTwo gives the no-unit warning as every other door does (job unit-polish, 26 Nov 2026; Daniel, 26 Nov: "Yes, go ahead with
// the three fixes"): the quiet mode it had is gone.
export const UNIT_MEANS_LOG = 'unit_mean_on_measured_scale_then_natural_log';
export const SHARED_NAMES = 'unit_names_shared_between_groups_counted_as_separate_units';
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export function groupUnits(analysis, groups, options) {
  const o = isRec(options) ? options : {};
  if (!Array.isArray(groups) || groups.some(g => !isRec(g) || !Array.isArray(g.values) || !g.values.every(v => typeof v === 'number' && Number.isFinite(v)))) return null;
  const no = (reason, extra) => ({ refusal: refuse(analysis, reason, extra) });
  const q = holdersOf(o); if (q.reason) return no(q.reason);
  const sizes = groups.map(g => g.values.length), rows = sum(sizes);
  let given = groups.map(() => undefined);
  if (q.holders !== undefined) {
    const h = isList(q.holders) ? Array.from(q.holders) : null;
    if (h && h.length === groups.length && h.every(isList)) given = h;
    else if (h && h.length === rows && !h.some(isList)) { let at = 0; given = sizes.map(n => h.slice(at, at += n)); }
    else return no('holders_length_differs');
  }
  const read = groups.map((g, i) => rowUnits(sizes[i], null, g, { holders: given[i] }));
  const bad = read.find(r => r.reason); if (bad) return no(bad.reason);
  const stated = read.some(r => r.units !== undefined);
  // a group without values has no unit to name
  if (stated && read.some((r, i) => r.units === undefined && sizes[i] > 0)) return no('holders_missing_for_a_group');
  const parts = groups.map((g, i) => unitRows(stated ? read[i].units || [] : undefined, o.duplicates, [{ values: g.values, how: 'mean' }]));
  const other = parts.find(p => p.reason && p.reason !== 'units_repeated'); if (other) return no(other.reason);
  if (parts.some(p => p.reason)) { const n = sum(parts.map((p, i) => (p.reason ? p.units : sizes[i])));
    return no('units_repeated', { units: n, rows, instead: 'average', message: 'The ' + rows + ' values come from only ' + n + ' units, so some values share a unit and are not independent. Use one value per unit, or ask for the unit means (duplicates "average").' }); }
  const warnings = [...new Set(parts.flatMap(p => p.warnings))], seen = new Set();
  if (stated && read.some(r => { const mine = new Set((r.units || []).map(u => String(u).trim())), twice = [...mine].some(u => seen.has(u)); mine.forEach(u => seen.add(u)); return twice; })) warnings.push(SHARED_NAMES);
  return { groups: groups.map((g, i) => ({ ...Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'holder' && k !== 'holders')), values: parts[i].cols[0] })),
    units: { stated, n: stated ? sum(parts.map(p => p.units.n)) : null, rows, ...(parts.some(p => p.units.averaged) ? { averaged: true } : {}) }, warnings };
}
export const unitDoor = (analysis, fn, takesLog = false) => (groups, options) => {
  const U = groupUnits(typeof analysis === 'function' ? analysis(options) : analysis, groups, options);
  if (!U) return fn(groups, options);
  if (U.refusal) return U.refusal;
  const r = fn(U.groups, options);
  // a log analysis on unit means says how each unit mean was formed: only when rows were averaged, and only from a door that
  // takes logs (takesLog: `log` is no option of ksTwo, mannWhitney or kruskal and changes nothing there; job unit-polish, 26 Nov 2026)
  const means = takesLog && U.units.averaged && isRec(options) && options.log ? { unitMeans: UNIT_MEANS_LOG } : {};
  return r && r.ok === true ? { ...r, units: U.units, ...means, warnings: [...(Array.isArray(r.warnings) ? r.warnings : []), ...U.warnings] } : r;
};

// TA-R-9: exact P to 2 significant figures; below 1e-15 shown as the floor. `shown` holds digits only.
export function pDisplay(p) {
  if (!Number.isFinite(p)) return { p, shown: null, belowFloor: false };
  if (p < P_FLOOR) return { p, shown: '1e-15', belowFloor: true };
  const s = p >= 1 ? '1.0' : p.toPrecision(2);
  return { p, shown: s, belowFloor: false };
}

// Policy 4.2: the class from where the interval lies against the null and the sealed SESOI.
// kind 'difference': null 0, bounds -sesoi..+sesoi. kind 'ratio': null 1, bounds 1/sesoi..sesoi (sesoi > 1).
// excludesNull overrides the interval's own answer (policy 4.4: the Holm-adjusted p decides it).
export function resultClass(ci, kind, sesoi, excludesNull) {
  const [lo, hi] = ci, nul = kind === 'ratio' ? 1 : 0;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 'not_computable';
  const ex = excludesNull === undefined ? (lo > nul || hi < nul) : excludesNull;
  const has = sesoi != null && Number.isFinite(sesoi) && (kind === 'ratio' ? sesoi > 1 : sesoi > 0);
  if (!has) return ex ? 'C0_difference' : 'C0_inconclusive';
  const dn = kind === 'ratio' ? 1 / sesoi : -sesoi, up = sesoi;
  if (ex) {
    if (lo >= up || hi <= dn) return 'C1';
    if (lo > dn && hi < up) return 'C3';
    return 'C2';
  }
  return lo > dn && hi < up ? 'C5' : 'C4';
}
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);

export function createResults({ B, mvt, Stats, lm, emm, nls, glm, dist }) {
  // Probability-of-superiority interval (superiority.mjs; default chosen in NOTES.md): ci, level, method only.
  const psInterval = (y, x) => { const r = superiorityInterval(y, x, { level: LEVEL }, { tInv: dist.tInv });
    return { ci: r.ci, level: r.level, method: r.method, ...(r.fallbackFrom ? { fallbackFrom: r.fallbackFrom } : {}), ...(r.ci && r.validation ? { validation: r.validation } : {}), ...(r.ci ? {} : { reason: r.reason }) }; };   // validation: superiority.mjs SIMULATION_ONLY, handed on so that a page can label the interval (job report-test, 29 Nov 2026)
  const tQ = (p, df) => B.t_quantile(p, df);
  const tP2 = (t, df) => Math.min(1, 2 * B.t_sf(Math.abs(t), df));
  const nct = createNct({ B, Stats });

  // Welch (1947) t on two lists: difference b - a, its interval, df.
  // From each group's mean, variance and n (the route from summary numbers, summary.mjs, uses the same lines).
  function welchMoments(ma, s2a, na, mb, s2b, nb, level = LEVEL) {
    const w = welchTest(ma, s2a, na, mb, s2b, nb), q = tQ(1 - (1 - level) / 2, w.df);
    return { diff: w.diff, se: w.se, df: w.df, t: w.t, p: w.p, ci: [w.diff - q * w.se, w.diff + q * w.se] };
  }
  // The test part of welchMoments alone (t, df, se, p; no interval): welchMoments and the lean entry below use these same lines.
  function welchTest(ma, s2a, na, mb, s2b, nb) {
    const va = s2a / na, vb = s2b / nb, se = Math.sqrt(va + vb);
    const df = (va + vb) ** 2 / (va * va / (na - 1) + vb * vb / (nb - 1));
    const diff = mb - ma, t = diff / se;
    return { diff, se, df, t, p: tP2(t, df) };
  }
  // Lean entry (job learn-engine, 2 Dec 2026): Welch's t, p, df and SE of two lists of finite numbers, for a page that runs thousands
  // of them (Learn's simulations). No effect size, checks or sensitivity; null where welch() refuses (fewer than 2 values, no spread).
  function welchLean(a, b) {
    if (a.length < 2 || b.length < 2 || !(variance(a) + variance(b) > 0)) return null;
    const w = welchTest(mean(a), variance(a), a.length, mean(b), variance(b), b.length);
    return { t: w.t, df: w.df, se: w.se, p: w.p };
  }
  const welchCore = (a, b, level = LEVEL) => welchMoments(mean(a), variance(a), a.length, mean(b), variance(b), b.length, level);

  // Hedges' g with its interval: d on the pooled SD, interval by inverting the noncentral t
  // (Steiger and Fouladi 1997), both multiplied by the exact small-sample factor J (Hedges 1981).
  const hedgesG = (a, b) => hedgesGMoments(mean(a), variance(a), a.length, mean(b), variance(b), b.length);
  function hedgesGMoments(ma, s2a, n1, mb, s2b, n2) {
    const df = n1 + n2 - 2;
    const sp = Math.sqrt(((n1 - 1) * s2a + (n2 - 1) * s2b) / df), k = Math.sqrt(1 / n1 + 1 / n2);
    const d = (mb - ma) / sp, t = d / k;
    const J = Math.exp(Stats.lnGamma(df / 2) - Math.log(Math.sqrt(df / 2)) - Stats.lnGamma((df - 1) / 2));
    // noncentral t inversion (nct.mjs): ci null with ciReason where the noncentral t cannot be computed, never a wrong interval
    const q = nct.interval(t, df, LEVEL), ci = q.limits ? { ci: [q.limits[0] * k * J, q.limits[1] * k * J] } : { ci: null, ciReason: q.ciReason };
    return { kind: 'hedges_g', estimate: d * J, ...ci, level: LEVEL, sd: 'pooled', method: 'nct_inversion', correction: 'exact_J' };
  }

  // TA-R-5: Shapiro-Wilk on the model's residuals (each value minus its group mean), as information
  // only; the draft of 7 November standardises them within each group so spread does not enter (these tests fit a
  // variance for each group). Dividing by a group's own SD bounds the residuals of a small group (two values always give
  // -0.707 and 0.707), so with small groups W did not depend on the data and normal data were rejected: 5 of 5 sets
  // of 10 groups of 3. The standardising itself stays: raw residuals reject up to 0.997 of normal data when the SDs
  // differ. The check runs only when every group has at least 4k values, k the number of groups; otherwise it is not
  // computable. From the R simulation in docs/jobs/engine-review-2026-11-29/verify-out-smallnorm/REPORT.md (324 cells,
  // 20,000 normal data sets each): the false rejection rate at 5% is about 0.062 at n = 2k for every k and is back
  // near 0.05 at n = 4k.
  function residualCheck(lists) {
    const res = [], on = 'residuals_standardised_within_group', need = WITHIN_PER_GROUP * lists.length;
    if (lists.length > 1 && lists.some(g => g.length < need)) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: WITHIN_SMALL, needsPerGroup: need, smallestGroup: minOf(lists.map(g => g.length)), n: sum(lists.map(g => g.length)), switchesTest: false };   // the result itself stands: only this check is not run
    for (const g of lists) { const m = mean(g), s = Math.sqrt(variance(g)); if (s > 0) for (const v of g) res.push((v - m) / s); }
    const sw = Stats.shapiroWilk(res);
    if (!sw.ok) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return { id: 'residual_shape', method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: res.length, switchesTest: false };
  }

  const describe = (g, log) => ({ name: g.name, n: g.values.length, mean: mean(g.values), sd: g.values.length > 1 ? Math.sqrt(variance(g.values)) : null, median: median(g.values),
    ...(log ? { geometricMean: Math.exp(mean(g.values.map(Math.log))) } : {}) });

  const badMissing = (m, k) => m && (!Array.isArray(m.counts) || m.counts.length !== k || m.counts.some(c => !Number.isInteger(c) || c < 0)
    || !['unrelated', 'possibly_related', 'died'].includes(m.reason));
  function checkGroups(name, groups, k, log) {
    if (!Array.isArray(groups) || (k === 2 ? groups.length !== 2 : groups.length < 3)) return refuse(name, 'wrong_number_of_groups');
    for (const g of groups) {
      if (!g || !Array.isArray(g.values) || g.values.some(v => typeof v !== 'number' || !Number.isFinite(v))) return refuse(name, 'values_not_numbers');
      if (log && g.values.some(v => v <= 0)) return refuse(name, 'log_needs_positive_values');
    }
    return null;
  }
  function checkOptions(name, groups, options) {
    if (badMissing(options.missing, groups.length)) return refuse(name, 'bad_missing_counts');
    if (options.planned && (!Array.isArray(options.planned) || options.planned.length !== groups.length)) return refuse(name, 'bad_planned_counts');
    return null;
  }
  const counts = (groups, opt) => ({ byGroup: groups.map(g => g.values.length), total: sum(groups.map(g => g.values.length)),
    ...(opt.planned ? { planned: opt.planned.slice() } : {}), ...(opt.missing ? { missing: opt.missing.counts.slice(), missingReason: opt.missing.reason } : {}) });

  // Policy 5.3: the shared search is tippingSearch in tipping.mjs (also used by paired.mjs).
  // 'toward' moves group i's fills up by s*delta and j's down (s = sign(mean_j - mean_i) || 1); 'apart' the reverse.

  // Policy 5.3 for two groups: each missing unit is filled with its group's mean shifted by delta against the
  // observed difference (the gap closes by 2*delta); the class is resultClass of the refitted Welch interval, as in
  // the main result. Reference: test/make_refs_tipping_two.R (R, dense grid).
  function tippingPoint(a, b, missing, kind, sesoi, primaryClass) {
    const [ma, mb] = missing, mA = mean(a), mB = mean(b), sign = Math.sign(mB - mA) || 1;
    const cls = (delta, dir) => {
      const sd = (dir === 'apart' ? -sign : sign) * delta;
      const A = a.concat(Array(ma).fill(mA + sd)), Bv = b.concat(Array(mb).fill(mB - sd));
      const ci = welchCore(A, Bv).ci;
      return kind === 'ratio' ? resultClass(ci.map(Math.exp), 'ratio', sesoi) : resultClass(ci, 'difference', sesoi);
    };
    const h = Math.max(1e-9, Math.abs(mB - mA) + Math.sqrt(variance(a) + variance(b)));
    return tippingSearch(cls, primaryClass, h, kind === 'ratio' ? 'natural_log' : 'measure', namesFor(0, 1, sign));
  }

  // Policy 5.2 worst-rank (Lachin 1999): units that died before measurement rank below every survivor.
  // The common value given to deaths: strictly beyond every survivor, also where adding 1 changes nothing (above 2^53).
  const beyond = (values, worse) => { const up = worse === 'high', e = up ? maxOf(values) : minOf(values), one = up ? e + 1 : e - 1; return one !== e ? one : up ? e + Math.abs(e) : e - Math.abs(e); };
  function worstRank(a, b, died, worse) {
    const all = a.concat(b), floor = beyond(all, worse);
    const A = a.concat(Array(died[0]).fill(floor)), Bv = b.concat(Array(died[1]).fill(floor));
    const m = ranks.mannWhitney(Bv, A);
    return { test: 'mann_whitney', U: m.statistic, p: m.p, method: m.method, n: [A.length, Bv.length], unvalidated: true };
  }

  /** Two independent groups, Welch's t (TA-G1-1). options: { log, sesoi, missing: { counts: [m1, m2], reason: 'unrelated'|'possibly_related'|'died', worse }, planned } */
  function welch(groups, options = {}) {
    const log = !!options.log, bad = checkGroups('welch', groups, 2, log) || checkOptions('welch', groups, options); if (bad) return bad;
    if (groups.some(g => g.values.length < 2)) return refuse('welch', 'fewer_than_2_units', { resultClass: 'C7', counts: counts(groups, options), groups: groups.map(g => describe(g, log)) });
    const [a, b] = groups.map(g => (log ? g.values.map(Math.log) : g.values));
    if (!(variance(a) + variance(b) > 0)) return refuse('welch', 'no_spread', { counts: counts(groups, options) });
    const w = welchCore(a, b), kind = log ? 'ratio' : 'difference';
    const effect = log ? { kind, estimate: Math.exp(w.diff), ci: w.ci.map(Math.exp), level: LEVEL, of: [1, 0], method: 'welch_t_on_natural_logs' }
      : { kind, estimate: w.diff, ci: w.ci, level: LEVEL, of: [1, 0], method: 'welch_t' };
    const cls = resultClass(effect.ci, kind, options.sesoi);
    const out = { ok: true, analysis: 'welch', scale: log ? 'log' : 'raw', groups: groups.map(g => describe(g, log)), effect,
      standardised: hedgesG(a, b), test: { statistic: 't', value: w.t, df: w.df, se: w.se, sided: 'two', alpha: ALPHA, ...pDisplay(w.p) },
      resultClass: cls, checks: [residualCheck([a, b])], counts: counts(groups, options) };
    out.sensitivity = sensitivityTwo(groups, options, out, a, b);
    return out;
  }

  // The one sensitivity analysis fixed in advance for two groups (policy 5.1 rule 5, 5.2 and 9.2).
  function sensitivityTwo(groups, options, primary, a, b) {
    const m = options.missing;
    if (m && m.reason === 'died') { const r = worstRank(groups[0].values, groups[1].values, m.counts, m.worse || 'low'); return { id: 'worst_rank', basis: 'policy_5_2', result: r }; }
    if (m && m.reason === 'possibly_related' && sum(m.counts) > 0) return { id: 'tipping_point', basis: 'policy_5_3', result: tippingPoint(a, b, m.counts, primary.effect.kind, options.sesoi, primary.resultClass) };
    if (options.log) {
      const raw = welch(groups.map(g => ({ name: g.name, values: g.values })), { sesoi: null });
      if (!raw.ok) return { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: 'raw_scale_not_computable', rawReason: raw.reason };
      const c = resultClass(raw.effect.ci, 'difference', null);
      return { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, test: raw.test, resultClass: c },
        sameClass: broad(c) === broad(resultClass(primary.effect.ci, 'ratio', null)) };
    }
    return { id: null, reason: m && m.reason === 'unrelated' ? 'unrelated_missing_counts_only' : 'none_named_for_complete_data' };
  }

  // Policy 5.3 for three or more groups (welchAnova, missing 'possibly_related'). Every kept group's missing units are
  // filled at its observed mean (delta 0). For each comparison [i, j] the result reports, group i's fills move to
  // mean_i + s*delta and group j's to mean_j - s*delta, s = sign(mean_j - mean_i) || 1 (against the observed difference;
  // the gap closes by 2*delta); other groups' fills stay at delta 0. At each delta every pairwise Welch t is refitted,
  // Holm runs over the planned family size m, and the class is resultClass(ci, kind, sesoi, pHolm < alpha), as in
  // the main result. Target, `not_computable` and search: tippingSearch. Reference: test/make_refs_tipping_multi.R.
  function tippingMulti(L, kept, planned, missing, kind, sesoi, m, primaryPairs) {
    const mu = L.map(v => mean(v)), tf = v => (kind === 'ratio' ? Math.exp(v) : v);
    const filled = shift => L.map((v, g) => (kept.includes(g) ? v.concat(Array(missing[g]).fill(mu[g] + (shift[g] || 0))) : v));
    const classes = data => {
      const fit = planned.map(([i, j]) => (kept.includes(i) && kept.includes(j) ? welchCore(data[i], data[j]) : null));
      const adj = holm(fit.map(f => (f ? f.p : NaN)), m);
      return fit.map((f, n) => (f ? resultClass(f.ci.map(tf), kind, sesoi, adj[n] < ALPHA) : null));
    };
    return planned.map(([i, j], n) => {
      if (!kept.includes(i) || !kept.includes(j)) return { of: [j, i], delta: null, reason: 'group_left_out' };
      if (!(missing[i] + missing[j] > 0)) return { of: [j, i], delta: null, reason: 'no_missing_units_in_this_comparison' };
      const s = Math.sign(mu[j] - mu[i]) || 1;
      const cls = (d, dir) => { const sd = (dir === 'apart' ? -s : s) * d, sh = []; sh[i] = sd; sh[j] = -sd; return classes(filled(sh))[n]; };
      const h = Math.max(1e-9, Math.abs(mu[j] - mu[i]) + Math.sqrt(variance(L[i]) + variance(L[j])));
      return { of: [j, i], ...tippingSearch(cls, primaryPairs[n].resultClass, h, kind === 'ratio' ? 'natural_log' : 'measure', namesFor(i, j, s)) };
    });
  }

  // Policy 5.3a worst-rank for deaths, three or more groups (welchAnova, missing 'died'; replaces Games-Howell there).
  // Every death takes one common worst value, below every survivor in every group (above when `worse` is 'high'), so
  // deaths tie. All units enter, including a group the primary left out (fewer than 2 survivors): its comparisons are
  // `sensitivityOnly`. Kruskal-Wallis over every group with at least one unit (tie-corrected H, chi-square on k - 1 df).
  // Each planned comparison [i, j]: Mann-Whitney on its own two groups (group j against i; ranks.mannWhitney, the exact
  // conditional P with ties where it can be computed), Holm over the planned family size m. A comparison in which every
  // unit died (or a group has no units) is 'not_testable' and keeps its Holm slot. `same` (policy 5.3a): the Holm verdict
  // at alpha and the direction (sign of U - n_i n_j / 2 against sign of the primary estimate minus the null) both agree
  // with the primary's. Every unit in the study dead: welchAnova refuses with C7, 'every_unit_died' (kept here as a
  // guard). Reference: test/make_refs_worst_rank_multi.R.
  function worstRankMulti(groups, died, worse, planned, m, primaryPairs, log) {
    const surv = groups.flatMap(g => g.values);
    if (!surv.length) return { resultClass: 'C7', reason: 'every_unit_died' };
    const wv = beyond(surv, worse);
    const U = groups.map((g, i) => g.values.concat(Array(died[i]).fill(wv)));
    // Kruskal and Wallis (1952), midranks, tie correction
    const used = U.map((u, i) => i).filter(i => U[i].length), all = used.flatMap(i => U[i]).sort((x, y) => x - y), N = all.length;
    const rank = new Map(); let tieSum = 0;
    for (let a = 0; a < N;) { let b = a; while (b + 1 < N && all[b + 1] === all[a]) b++; rank.set(all[a], (a + b) / 2 + 1); const t = b - a + 1; tieSum += t * t * t - t; a = b + 1; }
    const C = 1 - tieSum / (N * N * N - N), df = used.length - 1;
    const H = C > 0 && df > 0 ? (12 / (N * (N + 1)) * sum(used.map(i => { const r = sum(U[i].map(v => rank.get(v))); return r * r / U[i].length; })) - 3 * (N + 1)) / C : NaN;
    const kw = Number.isFinite(H) ? { statistic: 'H', value: H, df, ties: 'corrected', ...pDisplay(dist.chi2Sf(H, df)) } : { reason: 'not_testable' };
    const nul = log ? 1 : 0;
    const pairs = planned.map(([i, j], n) => {
      const base = { of: [j, i], n: [U[i].length, U[j].length], died: [died[i], died[j]], ...(primaryPairs[n].reason ? { sensitivityOnly: true } : {}) };
      if (!U[i].length || !U[j].length || (!groups[i].values.length && !groups[j].values.length)) return { ...base, reason: 'not_testable', p: NaN };
      const w = ranks.mannWhitney(U[j], U[i]);
      return { ...base, U: w.statistic, method: w.method, ties: w.ties, p: w.p, direction: Math.sign(w.statistic - U[i].length * U[j].length / 2) };
    });
    const adj = holm(pairs.map(q => q.p), m);
    pairs.forEach((q, n) => {
      if (q.reason) { delete q.p; return; }
      Object.assign(q, pDisplay(q.p), { pHolm: adj[n], pHolmShown: pDisplay(adj[n]).shown });
      const pp = primaryPairs[n];
      if (!q.sensitivityOnly) q.same = (adj[n] < ALPHA) === (pp.pHolm < ALPHA) && q.direction === Math.sign(pp.estimate - nul);
    });
    return { worse, worstValue: wv, kruskalWallis: kw, family: { adjustment: 'holm', size: m }, pairs };
  }

  /** Three or more independent groups: Welch's ANOVA, then Holm on pairwise Welch t (all pairs, or each
   *  against `control`), Bonferroni simultaneous intervals beside them; Games-Howell as the sealed
   *  sensitivity analysis (TA-G1-3, policy 4.4); with missing units 'possibly_related' the tipping point instead
   *  (policy 5.1 rule 5, 5.3), with units that 'died' the worst-rank analysis (policy 5.3a). options: { log, sesoi, control (index), planned, missing } */
  function welchAnova(groups, options = {}) {
    const log = !!options.log, bad = checkGroups('welch_anova', groups, 3, log) || checkOptions('welch_anova', groups, options); if (bad) return bad;
    const kept = groups.map((g, i) => i).filter(i => groups[i].values.length >= 2), left = groups.map((g, i) => i).filter(i => !kept.includes(i));
    // Policy 5.3a: every unit in the study died, descriptive only.
    if (options.missing && options.missing.reason === 'died' && groups.every(g => !g.values.length) && sum(options.missing.counts) > 0)
      return refuse('welch_anova', 'every_unit_died', { resultClass: 'C7', counts: counts(groups, options) });
    if (kept.length < 2) return refuse('welch_anova', 'fewer_than_2_groups_with_2_units', { resultClass: 'C7', counts: counts(groups, options) });
    const L = groups.map(g => (log ? g.values.map(Math.log) : g.values));
    if (kept.some(i => !(variance(L[i]) > 0))) return refuse('welch_anova', 'a_group_has_no_spread', { counts: counts(groups, options) });
    const om = Stats.welchAnova(kept.map(i => L[i]));
    // control: nothing (all pairs) or the index of a group; anything else is refused, never read as "all pairs"
    if (options.control !== undefined && options.control !== null && !(Number.isInteger(options.control) && options.control >= 0 && options.control < groups.length))
      return refuse('welch_anova', 'bad_control', { counts: counts(groups, options) });
    const ctl = Number.isInteger(options.control) ? options.control : null;
    // All pairs are listed only up to 10 groups (45 pairs): the Games-Howell table costs a studentised-range quantile and tail a pair
    // (0.1 to 0.2 s). Above that the table and the sensitivities built on it are left out with a reason; the test above is not (crash-fix-1).
    const omitted = ctl === null && groups.length > 10, planned = [];
    for (let i = 0; !omitted && i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      if (ctl === null) planned.push([i, j]); else if (i === ctl || j === ctl) planned.push(i === ctl ? [i, j] : [j, i]);
    }
    const m = planned.length, kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v);
    const pairs = planned.map(([i, j]) => {
      if (!kept.includes(i) || !kept.includes(j)) return { of: [j, i], reason: 'group_left_out', p: NaN };
      const w = welchCore(L[i], L[j]), wb = welchCore(L[i], L[j], 1 - ALPHA / m);
      /* the pair's Hedges' g (report-figures, 5 Dec 2026: every result shows its effect size, Q190): the two groups' own pooled SD, as the
         two-group welch() gives it; on log values for a test on log values. Its interval is for this pair alone (not adjusted). */
      return { of: [j, i], estimate: tf(w.diff), ci: w.ci.map(tf), simultaneousCi: wb.ci.map(tf), simultaneous: 'bonferroni', t: w.t, df: w.df, p: w.p, standardised: hedgesG(L[i], L[j]) };
    });
    const adj = holm(pairs.map(q => q.p), m);
    pairs.forEach((q, n) => {
      if (q.reason) return;
      Object.assign(q, pDisplay(q.p), { pHolm: adj[n], pHolmShown: pDisplay(adj[n]).shown });
      q.resultClass = resultClass(q.ci, kind, options.sesoi, adj[n] < ALPHA);
      q.rangeNotAdjustedNote = (q.ci[0] > (log ? 1 : 0) || q.ci[1] < (log ? 1 : 0)) && !(adj[n] < ALPHA);
    });
    // Games-Howell (Games and Howell 1976): studentised range on Welch's df, all pairs among the kept groups.
    // Computed only when it is the sensitivity (the studentised range quantile is the slow step).
    const k = kept.length, gamesHowell = () => { const gh = planned.filter(([i, j]) => kept.includes(i) && kept.includes(j)).map(([i, j]) => {
      const va = variance(L[i]) / L[i].length, vb = variance(L[j]) / L[j].length, se = Math.sqrt(va + vb);
      const df = (va + vb) ** 2 / (va * va / (L[i].length - 1) + vb * vb / (L[j].length - 1)), diff = mean(L[j]) - mean(L[i]);
      const q = Math.abs(diff) / (se / Math.SQRT2), crit = mvt.tukey_quantile(LEVEL, k, df) / Math.SQRT2;
      const ci = [diff - crit * se, diff + crit * se].map(tf);
      return { of: [j, i], estimate: tf(diff), ci, q, df, ...pDisplay(Math.min(1, mvt.tukey_sf(q, k, df))), resultClass: resultClass(ci, kind, options.sesoi) };
    });
    gh.forEach(g => { const p = pairs.find(q => q.of[0] === g.of[0] && q.of[1] === g.of[1]); g.sameClass = !!p && broad(p.resultClass) === broad(g.resultClass); });
      return gh; };
    const small = kept.some(i => L[i].length < 6);
    return { ok: true, analysis: 'welch_anova', scale: log ? 'log' : 'raw', groups: groups.map(g => describe(g, log)), leftOut: left,
      test: { statistic: 'F', value: om.F, df: [om.df1, om.df2], sided: 'two', alpha: ALPHA, ...pDisplay(om.p) },
      effect: { kind, level: LEVEL, family: { adjustment: 'holm', size: omitted ? groups.length * (groups.length - 1) / 2 : m, of: ctl === null ? 'all_pairs' : 'each_against_control', control: ctl, ...(omitted ? { listed: false, reason: 'pairs_not_listed_above_10_groups', groups: groups.length, pairCount: groups.length * (groups.length - 1) / 2 } : {}) }, pairs },
      checks: [residualCheck(kept.map(i => L[i])),
        { id: 'units_per_group', on: 'games_howell', statistic: 'smallest_n', value: Math.min(...kept.map(i => L[i].length)), threshold: 6, outcome: small ? 'caution_below_threshold' : 'at_or_above_threshold', switchesTest: false }],
      sensitivity: omitted ? { id: 'games_howell', basis: 'TA-G1-3', result: null, reason: 'pairs_not_listed_above_10_groups' }
        : options.missing && options.missing.reason === 'possibly_related' && sum(options.missing.counts) > 0
        ? { id: 'tipping_point', basis: 'policy_5_3', replaces: 'games_howell', result: { pairs: tippingMulti(L, kept, planned, options.missing.counts, kind, options.sesoi, m, pairs) } }
        : options.missing && options.missing.reason === 'died' && sum(options.missing.counts) > 0
          ? { id: 'worst_rank', basis: 'policy_5_3a', replaces: 'games_howell', result: worstRankMulti(groups, options.missing.counts, options.missing.worse === 'high' ? 'high' : 'low', planned, m, pairs, log) }
          : { id: 'games_howell', basis: 'TA-G1-3', result: { pairs: gamesHowell() } },
      counts: counts(groups, options) };
  }

  /** Every pair of three or more independent groups with unequal variances, one family: Dunnett's T3 (Dunnett 1980;
   *  options.method 'dunnett_t3', the default) or Tamhane's T2 (Tamhane 1979; 'tamhane_t2'). Each pair: Welch t and
   *  Welch-Satterthwaite df (fractional, never rounded), m = k (k - 1) / 2 pairs.
   *  T3: adjusted p = P(max of m independent |t| on a shared scale with that df >= |t|), the studentised maximum modulus
   *  (tally_mvt's maximum |t| with every correlation 0); interval estimate +- c se, c its 95% point. PMCMRplus::dunnettT3Test
   *  rounds the df to a whole number and so differs by up to about 0.006 in p.
   *  T2: adjusted p = 1 - (1 - p)^m (Sidak) on the Welch p; interval with the t point at (1 + 0.95^(1/m)) / 2.
   *  Each pair: of [j, i] (group j minus group i, or j to i on the log scale), estimate, se, t, df, p (adjusted),
   *  pUnadjusted, critical and ci (simultaneous). Refused, never dropped: a group with fewer than 2 values or no spread
   *  (a dropped group would change the family size m); more than 200 pairs. options: { method, log, sesoi } */
  function unequalPairs(groups, options = {}) {
    const method = options.method === undefined || options.method === null ? 'dunnett_t3' : options.method;
    if (method !== 'dunnett_t3' && method !== 'tamhane_t2') return refuse('dunnett_t3', 'bad_method');
    const log = !!options.log, bad = checkGroups(method, groups, 3, log); if (bad) return bad;
    const cnt = { byGroup: groups.map(g => g.values.length), total: sum(groups.map(g => g.values.length)) };
    if (groups.some(g => g.values.length < 2)) return refuse(method, 'fewer_than_2_per_group', { resultClass: 'C7', counts: cnt });
    const L = groups.map(g => (log ? g.values.map(Math.log) : g.values)), k = L.length, m = k * (k - 1) / 2;
    if (L.some(v => !(variance(v) > 0))) return refuse(method, 'a_group_has_no_spread', { counts: cnt });
    if (m > 200) return refuse(method, 'too_many_groups', { counts: cnt });
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), zeros = new Array(m).fill(0), pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const w = welchCore(L[i], L[j]), a = Math.abs(w.t);
      const pAdj = method === 'dunnett_t3' ? mvt.dunnett_sf(a, zeros, w.df, 2) : -Math.expm1(m * Math.log1p(-w.p));
      const critical = method === 'dunnett_t3' ? mvt.dunnett_quantile(LEVEL, zeros, w.df, 2) : tQ((1 + LEVEL ** (1 / m)) / 2, w.df);
      if (!Number.isFinite(pAdj) || !Number.isFinite(critical)) return refuse(method, 'not_computable', { counts: cnt });
      const ci = [w.diff - critical * w.se, w.diff + critical * w.se].map(tf);
      pairs.push({ of: [j, i], estimate: tf(w.diff), se: w.se, ci, t: w.t, df: w.df, critical, ...pDisplay(Math.min(1, Math.max(pAdj, w.p))), pUnadjusted: w.p,
        resultClass: resultClass(ci, kind, options.sesoi) });
    }
    return { ok: true, analysis: method, scale: log ? 'log' : 'raw', groups: groups.map(g => describe(g, log)),
      effect: { kind, level: LEVEL, family: { adjustment: method === 'dunnett_t3' ? 'studentised_maximum_modulus' : 'sidak', size: m, of: 'all_pairs', df: 'welch_fractional' }, pairs },
      checks: [residualCheck(L)], counts: cnt };
  }

  /** Brown and Forsythe (1974) test of equal means, two or more independent groups; only on request or as a sealed
   *  sensitivity analysis, never data-triggered (catalogue row 3.28). F* = sum n_i (m_i - m)^2 / sum (1 - n_i/N) s_i^2,
   *  m the mean of all values; df1 = k - 1; 1/df2 = sum c_i^2 / (n_i - 1), c_i = (1 - n_i/N) s_i^2 / sum (1 - n_j/N) s_j^2.
   *  (Not the spread test Stats.brownForsythe, the median Levene.) The groups, effect, checks, counts, sensitivity and
   *  every refusal are welchAnova's (3+ groups; a group with fewer than 2 units leaves the test) or welch's (2 groups,
   *  where F* is Welch's t squared on Welch's df); only `test` differs. options: as welchAnova or welch. */
  function brownForsythe(groups, options = {}) {
    const base = Array.isArray(groups) && groups.length === 2 ? welch(groups, options) : welchAnova(groups, options);
    if (!base.ok) return { ...base, analysis: 'brown_forsythe' };
    const L = groups.filter(g => g.values.length >= 2).map(g => (options.log ? g.values.map(Math.log) : g.values));
    const n = L.map(v => v.length), N = sum(n), grand = sum(L.map(sum)) / N;
    const w = L.map((v, i) => (1 - n[i] / N) * variance(v)), den = sum(w);
    const F = sum(L.map((v, i) => n[i] * (mean(v) - grand) ** 2)) / den, df1 = L.length - 1;
    const df2 = 1 / sum(w.map((wi, i) => (wi / den) ** 2 / (n[i] - 1)));
    if (!(den > 0) || !Number.isFinite(F) || !(df2 > 0)) return refuse('brown_forsythe', 'no_spread', { counts: base.counts });
    return { ...base, analysis: 'brown_forsythe',
      test: { statistic: 'F', method: 'brown_forsythe_1974', value: F, df: [df1, df2], sided: 'two', alpha: ALPHA, ...pDisplay(dist.fSf(F, df1, df2)) } };
  }

  // ---------- tests of equal spread (variances), two or more independent groups ----------
  // Shared input rule: every group needs 2 or more values (a group is never dropped silently: the answer is a refusal).
  function spreadInput(name, groups, options) {
    if (!Array.isArray(groups) || groups.length < 2) return refuse(name, 'wrong_number_of_groups');
    const log = !!options.log;
    for (const g of groups) {
      if (!g || !Array.isArray(g.values) || g.values.some(v => typeof v !== 'number' || !Number.isFinite(v))) return refuse(name, 'values_not_numbers');
      if (log && g.values.some(v => v <= 0)) return refuse(name, 'log_needs_positive_values');
    }
    const cnt = { byGroup: groups.map(g => g.values.length), total: sum(groups.map(g => g.values.length)) };
    if (groups.some(g => g.values.length < 2)) return refuse(name, 'fewer_than_2_per_group', { resultClass: 'C7', counts: cnt });
    return { log, L: groups.map(g => (log ? g.values.map(Math.log) : g.values)), counts: cnt };
  }
  const spreadGroups = (groups, L, log) => groups.map((g, i) => ({ ...describe(g, log), variance: variance(L[i]) }));

  /** Levene's test of equal spread (Levene 1960): one-way ANOVA F on z_ij = |y_ij - c_i|, df k - 1 and N - k.
   *  options.center 'mean' (default; c_i the group mean, R car::leveneTest(center = mean)) or 'median' (Brown and
   *  Forsythe 1974, the car default; the page's Stats.brownForsythe). options.log: on natural logs.
   *  Refused: fewer than 2 values in a group; no spread left to compare (every z equal within its group, as with
   *  2 values per group about the mean, where F would be a division by rounding error). */
  function levene(groups, options = {}) {
    const center = options.center === undefined || options.center === null ? 'mean' : options.center;
    if (center !== 'mean' && center !== 'median') return refuse('levene', 'bad_center');
    const q = spreadInput('levene', groups, options); if (q.ok === false) return q;
    const { L, log } = q, k = L.length, N = q.counts.total;
    const z = L.map(v => { const c = center === 'mean' ? mean(v) : median(v); return v.map(y => Math.abs(y - c)); });
    const zm = z.map(mean), grand = sum(z.map(sum)) / N;
    const ssB = sum(z.map((v, i) => v.length * (zm[i] - grand) ** 2)), ssW = sum(z.map((v, i) => sum(v.map(y => (y - zm[i]) ** 2))));
    let size = 0; for (const v of L) for (const y of v) if (Math.abs(y) > size) size = Math.abs(y);   // by loop: a spread of a data-sized array can overflow the stack
    const df1 = k - 1, df2 = N - k;
    if (!(df2 > 0) || !(ssW > N * (1e-12 * size) ** 2)) return refuse('levene', 'no_spread', { counts: q.counts });
    const F = (ssB / df1) / (ssW / df2);
    return { ok: true, analysis: 'levene', scale: log ? 'log' : 'raw', center, groups: spreadGroups(groups, L, log),
      test: { statistic: 'F', method: center === 'mean' ? 'levene_1960_mean' : 'brown_forsythe_1974_median', value: F, df: [df1, df2], sided: 'two', alpha: ALPHA, ...pDisplay(dist.fSf(F, df1, df2)) },
      counts: q.counts };
  }

  /** Bartlett's test of equal variances (Bartlett 1937), as R's bartlett.test: K2 = [(N - k) ln s2p - sum (n_i - 1) ln s2_i] / C,
   *  s2p the pooled variance, C = 1 + (sum 1/(n_i - 1) - 1/(N - k)) / (3 (k - 1)); chi-square on k - 1 df.
   *  Sensitive to non-normal values (the caller says so). Refused: fewer than 2 values in a group; a group with no spread (ln 0). */
  function bartlett(groups, options = {}) {
    const q = spreadInput('bartlett', groups, options); if (q.ok === false) return q;
    const { L, log } = q, k = L.length, N = q.counts.total, s2 = L.map(variance), f = L.map(v => v.length - 1), dfe = N - k;
    // no spread, or spread that is only rounding on decimal constants (batch 16 review; zerotest.mjs)
    if (s2.some((v, i) => !(v > 0) || ssIsZero(v * f[i], L[i]))) return refuse('bartlett', 'a_group_has_no_spread', { counts: q.counts });
    const pooled = sum(s2.map((v, i) => f[i] * v)) / dfe;
    const K2 = (dfe * Math.log(pooled) - sum(s2.map((v, i) => f[i] * Math.log(v)))) / (1 + (sum(f.map(v => 1 / v)) - 1 / dfe) / (3 * (k - 1)));
    if (!Number.isFinite(K2)) return refuse('bartlett', 'not_computable', { counts: q.counts });
    return { ok: true, analysis: 'bartlett', scale: log ? 'log' : 'raw', groups: spreadGroups(groups, L, log), pooledVariance: pooled,
      test: { statistic: 'K2', method: 'bartlett_1937', value: K2, df: k - 1, sided: 'two', alpha: ALPHA, ...pDisplay(dist.chi2Sf(Math.max(0, K2), k - 1)) },
      counts: q.counts };
  }

  /** Two-sample Kolmogorov-Smirnov test, two independent groups, two-sided; only on request (catalogue row 2.11).
   *  D = max |F1 - F2| over the pooled values (F the empirical distribution functions), kept as the whole number
   *  K = max |c1 n2 - c2 n1| (c the counts at or below a value), D = K / (n1 n2).
   *  p, method 'exact' (both groups of at most 10 000 units, the rule of SciPy ks_2samp method 'auto'): the share of
   *  the C(n1 + n2, n1) orderings of the pooled values whose D is at least the one observed, counted as paths on the
   *  n1 by n2 grid that reach |i n2 - j n1| >= K (each step taken with the probability of a random ordering, so no
   *  count overflows and a small p keeps its digits). It assumes no value is shared between the groups; with shared
   *  values it is still used, as SciPy does, and `warnings` holds 'ties_between_groups_p_conservative' (the true p
   *  is no larger). Ties inside one group change nothing.
   *  p, method 'asymptotic' (a group above 10 000 units, or on request): Kolmogorov's limit, kolmogorovSf(D sqrt(n1 n2
   *  / (n1 + n2))) of nls/pb.mjs, as R ks.test(exact = FALSE) and SciPy kstwobign.sf. (SciPy ks_2samp method 'asymp'
   *  uses kstwo.sf(D, round(n1 n2 / (n1 + n2))) instead; the two agree to about 1 / sqrt(n).)
   *  options: { method: 'auto' | 'exact' | 'asymptotic', planned, missing }. One unit per group is enough. */
  const KS_EXACT_MAX_N = 10000;
  // With values shared between the groups the exact P is the no-ties one (SciPy ks_2samp), an upper bound; R ks.test(exact = TRUE)
  // conditions on the tie pattern and gives a smaller P (1, 2, 2, 3, 3 v 1, 2, 3, 3, 4, 5, 6: R 0.242424, here 0.545455).
  const KS_TIES = 'exact_p_of_untied_values_upper_bound_not_r_conditional_on_ties';
  function ksTwo(groups, options = {}) {
    const bad = checkGroups('ks_two', groups, 2, false) || checkOptions('ks_two', groups, options); if (bad) return bad;
    const want = options.method === undefined ? 'auto' : options.method;
    if (!['auto', 'exact', 'asymptotic'].includes(want)) return refuse('ks_two', 'bad_method');
    const [a, b] = groups.map(g => Float64Array.from(g.values).sort()), n1 = a.length, n2 = b.length;
    if (!n1 || !n2) return refuse('ks_two', 'empty_group', { resultClass: 'C7', counts: counts(groups, options) });
    let i = 0, j = 0, K = 0, at = NaN, sign = 0, ties = false;
    while (i < n1 || j < n2) {
      const v = j >= n2 || (i < n1 && a[i] <= b[j]) ? a[i] : b[j], i0 = i, j0 = j;
      while (i < n1 && a[i] === v) i++;
      while (j < n2 && b[j] === v) j++;
      if (i > i0 && j > j0) ties = true;
      const d = i * n2 - j * n1;
      if (Math.abs(d) > K) { K = Math.abs(d); at = v; sign = Math.sign(d); }
    }
    const D = K / (n1 * n2), warnings = [];
    let method = want === 'asymptotic' || Math.max(n1, n2) > KS_EXACT_MAX_N ? 'asymptotic' : 'exact', p;
    if (want === 'exact' && method !== 'exact') warnings.push('exact_not_available_above_10000_units');
    if (method === 'exact') {
      p = ksExactP(n1, n2, K);
      if (ties) warnings.push('ties_between_groups_p_conservative');
    } else {
      p = K === 0 ? 1 : kolmogorovSf(D * Math.sqrt(n1 / (n1 + n2) * n2));
      if (ties) warnings.push('ties_between_groups');
    }
    return { ok: true, analysis: 'ks_two', scale: 'raw', groups: groups.map(g => describe(g, false)),
      test: { statistic: 'D', value: D, method, sided: 'two', alpha: ALPHA, n: [n1, n2], ties, location: at, sign, ...pDisplay(p) },
      ...(ties && method === 'exact' ? { tiesConvention: KS_TIES } : {}),
      ...(warnings.length ? { warnings } : {}), counts: counts(groups, options) };
  }
  // P(D >= K / (n1 n2)) for two samples without shared values. A random ordering is a path from (0, 0) to (n1, n2):
  // from (i, j) it takes a value of group 1 with probability (n1 - i) / (n1 + n2 - i - j). f[j] is the probability of
  // being at (i, j) without having reached |i n2 - j n1| >= K; whatever steps onto such a point is added to `out`.
  function ksExactP(n1, n2, K) {
    if (K <= 0) return 1;
    const N = n1 + n2, f = new Float64Array(n2 + 1);
    let out = 0;
    f[0] = 1;
    for (let i = 0; i <= n1; i++) {
      const lo = Math.max(0, Math.floor(((i - 1) * n2 - K) / n1)), hi = Math.min(n2, Math.ceil((i * n2 + K) / n1) + 1);
      let left = 0;
      for (let j = lo; j <= hi; j++) {
        if (i === 0 && j === 0) { left = 1; continue; }
        const rest = N - i - j + 1;
        const m = (i > 0 ? f[j] * (n1 - i + 1) : 0) / rest + (j > 0 ? left * (n2 - j + 1) : 0) / rest;
        if (Math.abs(i * n2 - j * n1) >= K) { out += m; f[j] = 0; left = 0; } else { f[j] = m; left = m; }
      }
    }
    return Math.min(1, out);
  }

  /** Two independent groups by ranks: Mann-Whitney (TA-G1-1) with the Hodges-Lehmann shift, the probability
   *  of superiority, and the mean difference with its Welch interval. options: { planned, missing } */
  function mannWhitney(groups, options = {}) {
    const bad = checkGroups('mann_whitney', groups, 2, false) || checkOptions('mann_whitney', groups, options); if (bad) return bad;
    const [a, b] = groups.map(g => g.values);
    if (!a.length || !b.length) return refuse('mann_whitney', 'empty_group', { resultClass: 'C7', counts: counts(groups, options) });
    const mw = ranks.mannWhitney(b, a), mn = a.length * b.length;
    // The Hodges-Lehmann shift sorts every pairwise difference (ranks/trend.mjs caps them at 2e7): beyond that it is withheld with a reason and the test stays.
    let hl; try { hl = ranks.hodgesLehmann(b, a); } catch (e) { if (!(e && e.code === 'too_large' || e && e.message === 'too_large')) throw e; hl = null; }
    const smallest = 2 / Math.exp(Stats.lnChoose(a.length + b.length, a.length));
    const mwPd = pDisplay(mw.p), mcAtFloor = mw.method === 'montecarlo' && mw.B > 0 && mw.p <= 2 / (mw.B + 1) + 1e-12;
    const out = { ok: true, analysis: 'mann_whitney', scale: 'raw', groups: groups.map(g => describe(g, false)),
      effect: hl ? { kind: 'shift', estimate: hl.estimate, ci: hl.ci, level: LEVEL, achievedLevel: hl.achievedConf, of: [1, 0], method: 'hodges_lehmann_' + hl.method }
        : { kind: 'shift', estimate: null, ci: null, level: LEVEL, of: [1, 0], reason: 'too_many_pairs_for_hodges_lehmann', limit: 2e7 },
      // No `unvalidated: ['ci']`: cross-check round 3, test/xcheck-ranks-tables.test.mjs "Hodges-Lehmann with ties, <id>: estimate and interval as R wilcox.test".
      superiority: { estimate: mw.statistic / mn, of: [1, 0], ties: 'count_half', ...psInterval(b, a) },
      test: { statistic: 'U', value: mw.statistic, method: mw.method, ties: mw.ties, sided: 'two', alpha: ALPHA, ...mwPd, ...(mcAtFloor ? { belowFloor: true } : {}) },
      resultClass: hl ? resultClass(hl.ci, 'difference', options.sesoi) : (mw.p < ALPHA ? 'C0_difference' : 'C0_inconclusive'),
      checks: [{ id: 'smallest_possible_p', statistic: 'p_min_two_sided_no_ties', value: Math.min(1, smallest), threshold: ALPHA, outcome: smallest >= ALPHA ? 'cannot_reach_alpha' : 'can_reach_alpha', switchesTest: false }],
      counts: counts(groups, options) };
    if (a.length >= 2 && b.length >= 2 && variance(a) + variance(b) > 0) { const w = welchCore(a, b); out.meanDifference = { estimate: w.diff, ci: w.ci, level: LEVEL, method: 'welch_t' }; }
    out.sensitivity = options.missing && options.missing.reason === 'died'
      ? { id: 'worst_rank', basis: 'policy_5_2', result: worstRank(a, b, options.missing.counts, options.missing.worse || 'low') }
      : { id: null, reason: 'counts_only' };
    return out;
  }

  // Holm (1979), step down, kept monotone. NaN entries get no adjusted p, but the family keeps its
  // planned size m (policy 4.4: a lost group does not shrink the family).
  function holm(p, size) {
    const idx = p.map((v, i) => i).filter(i => Number.isFinite(p[i])), out = p.map(() => NaN);
    const m = Math.max(idx.length, Number.isInteger(size) ? size : idx.length);
    let run = 0;
    idx.sort((x, y) => p[x] - p[y]).forEach((i, r) => { run = Math.max(run, Math.min(1, (m - r) * p[i])); out[i] = run; });
    return out;
  }

  /** Several results in one planned family (policy 4.4, TA-G1-4): Holm across their main P values. */
  function family(results) {
    const adj = holm(results.map(r => (r && r.ok ? r.test.p : NaN)), results.length);
    return { adjustment: 'holm', size: results.length, members: results.map((r, i) => ({ analysis: r && r.analysis, p: r && r.ok ? r.test.p : NaN, pHolm: adj[i], pHolmShown: pDisplay(adj[i]).shown })) };
  }

  const models = lm && emm && nls ? createModels({ lm, emm, nls, glm, Stats,
    h: { ALPHA, LEVEL, pDisplay, resultClass, broad, holm, welchCore, mean, variance, refuse, B, fSf: dist.fSf, tInv: dist.tInv, unitDoor } }) : {};
  // the doors read the unit of each value first (unitDoor, above); inside this file the analyses call each other without it
  const pairsName = o => (o && o.method === 'tamhane_t2' ? 'tamhane_t2' : 'dunnett_t3');
  return { welch: unitDoor('welch', welch, true), welchAnova: unitDoor('welch_anova', welchAnova, true), unequalPairs: unitDoor(pairsName, unequalPairs, true), brownForsythe: unitDoor('brown_forsythe', brownForsythe, true),
    levene: unitDoor('levene', levene, true), bartlett: unitDoor('bartlett', bartlett, true), ksTwo: unitDoor('ks_two', ksTwo), mannWhitney: unitDoor('mann_whitney', mannWhitney), family, holm, pDisplay, resultClass, welchMoments, welchLean, hedgesGMoments, ...models,
    ANALYSES: ['welch', 'welch_anova', 'mann_whitney', ...(models.twoWay ? ['two_way', 'each_control', 'dose_response'] : [])] };
}

// Loads every part once (Node or browser). stats.js is the page's classic script: in a browser it must
// already be on the page (globalThis.Stats); in Node it is imported for its side effect.
let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [B, mvt, la, dist, nd] = await Promise.all([loadBoost(options.distBytes), loadMvt(options.distBytes), loadLinalg(wasmSource), loadLmDist(options.distBytes), loadNlsDist(options.distBytes)]);
    await ranks.load(options.distBytes);
    if (!globalThis.Stats) await import('../../source/web/stats.js');
    const glm = createGlm({ la, dist }), lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt }), nls = createNls({ la, tInv: nd.tInv, fInv: nd.fInv });
    return createResults({ B, mvt, Stats: globalThis.Stats, lm, emm, nls, glm, dist });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
