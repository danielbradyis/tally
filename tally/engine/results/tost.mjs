// Tally engine, results (tost): equivalence by two one-sided tests (TA-G1-20).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Schuirmann (1987) and Welch (1947).
// Same conventions as results.mjs (welch): plain objects of numbers and keys, no visible words;
// P to 2 significant figures (pDisplay); Shapiro-Wilk on residuals as information only (TA-R-5).
//
//   const T = await load();
//   T.tost(input, { design, log, margins, alpha, welch, value })
//
// design 'two_groups' (default): input [{name, values}, {name, values}], independent; Welch t by
//   default, Student (welch: false) only for reference cases (TA-G1-1). Effect group 2 minus group 1.
// design 'paired': the same input, aligned by unit (values[i] of both groups is unit i); one-sample t
//   on the differences group 2 minus group 1.
// design 'one_sample': input [{name, values}] or a list; one-sample t against `value` (m0).
// log: true analyses natural logs; the effect is then the ratio (group 2 to group 1, or mean to m0),
//   margins are ratios (0 < L < 1 < U), and the estimate, interval and margins are back-transformed.
// margins [L, U] and alpha come from the sealed plan (catalogue row 4.1). No margins: not run
//   (reason 'no-sealed-margin'). alpha is the one-sided level, 0.025 by default (95% interval);
//   0.05 gives the 90% interval of bioequivalence. alpha outside (0, 0.5) is refused.
// P(TOST) is the larger of the two one-sided P; `decision` is 'equivalent' exactly when P(TOST) < alpha,
// which is when the 1 - 2 alpha interval lies inside the margins; otherwise 'not_shown_to_be_equivalent'.
// The screen's words: "equivalent within the margins L to U" / "not shown to be equivalent within the
// margins L to U"; never "no difference", "the same" or "equal".
// Refusals {ok: false, analysis: 'tost', reason}: no-sealed-margin, margins_not_numbers,
// margins_not_ordered, ratio_margin_not_positive, margins_exclude_null, bad_alpha, bad_design,
// wrong_number_of_groups, missing_values (null, undefined or NaN: refused, never dropped, TA-G1-15),
// values_not_numbers, log_needs_positive_values, no_fixed_value, log_needs_positive_fixed_value,
// unaligned_pairs, fewer_than_2_units, fewer_than_2_pairs, zero-variance (standard error 0: all values,
// or all differences, identical; a spread below 1e-13 of the largest |value| counts as identical, so
// values near 1e6 with a genuine spread under about 1e-7 are refused too).
// test.value is the t of the side that sets P(TOST) (test.side); test.lower and test.upper give both.
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { pDisplay, WITHIN_PER_GROUP, WITHIN_SMALL } from './results.mjs';
import { oneSampleRule, pooledRule } from './normrule.mjs';

const DEFAULT_ALPHA = 0.025;
const DESIGNS = ['two_groups', 'paired', 'one_sample'];
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (reason, extra = {}) => ({ ok: false, analysis: 'tost', reason, ...extra });
// A spread this small next to the data's own size is rounding, not variation (2.2 - 2 is not 0.2 in binary64).
const ROUNDING = 1e-13;
const flat = (lists, sd) => { let big = 0; for (const l of lists) for (let i = 0; i < l.length; i++) { const v = Math.abs(l[i]); if (v > big) big = v; } return !(sd > ROUNDING * big); };   // a loop: a spread call overflows the stack on long columns
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));

export function createTost({ B, Stats }) {
  const tQ = (p, df) => B.t_quantile(p, df);
  const tSf = (t, df) => B.t_sf(t, df); // P(T > t)

  const describe = (g, log) => ({ name: g.name, n: g.values.length, mean: mean(g.values), sd: g.values.length > 1 ? Math.sqrt(variance(g.values)) : NaN,
    median: median(g.values), ...(log ? { geometricMean: Math.exp(mean(g.values.map(Math.log))) } : {}) });

  // raw: value minus group mean on the measured scale (the pooled t fits one variance; R shapiro.test(residuals(lm(y ~ g)))).
  // Otherwise each group's residuals are divided by its own SD (Welch), and only when every group has 4k values (8 for two
  // groups): below that the check rejects normal data too often (results.mjs residualCheck;
  // docs/jobs/engine-review-2026-11-29/verify-out-smallnorm/REPORT.md).
  function residualCheck(lists, on, raw = false) {
    const res = [], need = WITHIN_PER_GROUP * lists.length;
    if (!raw && lists.length > 1 && lists.some(g => g.length < need)) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: WITHIN_SMALL, needsPerGroup: need, smallestGroup: Math.min(...lists.map(g => g.length)), n: sum(lists.map(g => g.length)), switchesTest: false };   // the result itself stands: only this check is not run
    for (const g of lists) { const m = mean(g), s = raw ? 1 : Math.sqrt(variance(g)); if (s > 0) for (const v of g) res.push((v - m) / s); }
    if (!Stats || !Stats.shapiroWilk) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: 'no_stats', switchesTest: false };
    const sw = Stats.shapiroWilk(res);
    if (!sw.ok) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return { id: 'residual_shape', method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: 0.05, outcome: sw.state, n: res.length, switchesTest: false };
  }

  function checkMargins(margins, log) {
    if (margins === undefined || margins === null) return 'no-sealed-margin';
    if (!Array.isArray(margins) || margins.length !== 2 || !margins.every(v => typeof v === 'number' && Number.isFinite(v))) return 'margins_not_numbers';
    const [L, U] = margins;
    if (!(L < U)) return 'margins_not_ordered';
    if (log && !(L > 0)) return 'ratio_margin_not_positive';
    const nul = log ? 1 : 0;
    if (!(L < nul && nul < U)) return 'margins_exclude_null';
    return null;
  }

  function checkValues(groups, log) {
    for (const g of groups) {
      if (!g || !(Array.isArray(g.values) || ArrayBuffer.isView(g.values))) return 'values_not_numbers';
      if (Array.from(g.values).some(isMissing)) return 'missing_values';
      if (Array.from(g.values).some(v => typeof v !== 'number' || !Number.isFinite(v))) return 'values_not_numbers';
      if (log && Array.from(g.values).some(v => v <= 0)) return 'log_needs_positive_values';
    }
    return null;
  }

  /** Equivalence by two one-sided t tests (Schuirmann 1987). See the header for input and options. */
  function tost(input, options = {}) {
    const design = options.design ?? 'two_groups', log = !!options.log, welch = options.welch ?? true;
    if (!DESIGNS.includes(design)) return refuse('bad_design');
    const mBad = checkMargins(options.margins, log); if (mBad) return refuse(mBad);
    const alpha = options.alpha ?? DEFAULT_ALPHA;
    if (!(typeof alpha === 'number' && alpha > 0 && alpha < 0.5)) return refuse('bad_alpha');

    let groups = input;
    if (design === 'one_sample' && (Array.isArray(input) || ArrayBuffer.isView(input)) && !(input.length && input[0] && !Array.isArray(input[0]) && !ArrayBuffer.isView(input[0]) && typeof input[0] === 'object' && 'values' in input[0])) groups = [{ name: 'values', values: input }];
    const k = design === 'one_sample' ? 1 : 2;
    if (!Array.isArray(groups) || groups.length !== k) return refuse('wrong_number_of_groups');
    groups = groups.map(g => (g && g.values ? { name: g.name, values: Array.from(g.values) } : g));
    const vBad = checkValues(groups, log); if (vBad) return refuse(vBad);
    const f = log ? Math.log : v => v, back = log ? Math.exp : v => v;
    const [L, U] = options.margins, lo = f(L), hi = f(U);
    const counts = { byGroup: groups.map(g => g.values.length), total: sum(groups.map(g => g.values.length)) };

    let est, se, df, method, of, extra = {}, check;
    if (design === 'two_groups') {
      if (groups.some(g => g.values.length < 2)) return refuse('fewer_than_2_units', { resultClass: 'C7', counts });
      const [a, b] = groups.map(g => g.values.map(f)), n1 = a.length, n2 = b.length, v1 = variance(a), v2 = variance(b);
      est = mean(b) - mean(a);
      if (welch) { const x = v1 / n1, y = v2 / n2; se = Math.sqrt(x + y); df = (x + y) ** 2 / (x * x / (n1 - 1) + y * y / (n2 - 1)); }
      else { df = n1 + n2 - 2; se = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / df * (1 / n1 + 1 / n2)); }
      method = (welch ? 'welch_t' : 'student_t') + (log ? '_on_natural_logs' : '');
      of = [1, 0]; check = () => pooledRule(welch ? 'residuals_standardised_within_group' : 'residuals_from_group_means', [a.length, b.length], a.length + b.length - 2) || (welch ? residualCheck([a, b], 'residuals_standardised_within_group') : residualCheck([a, b], 'residuals_from_group_means', true));
      if (flat([a], Math.sqrt(v1)) && flat([b], Math.sqrt(v2))) return refuse('zero-variance', { counts });
    } else if (design === 'paired') {
      if (groups[0].values.length !== groups[1].values.length) return refuse('unaligned_pairs', { counts });
      const n = groups[0].values.length;
      if (n < 2) return refuse('fewer_than_2_pairs', { resultClass: 'C7', counts });
      const d = groups[1].values.map((v, i) => f(v) - f(groups[0].values[i]));
      est = mean(d); se = Math.sqrt(variance(d) / n); df = n - 1;
      if (flat(groups.map(g => g.values.map(f)), Math.sqrt(variance(d)))) return refuse('zero-variance', { counts });
      method = 'paired_t' + (log ? '_on_natural_logs' : '');
      of = [1, 0]; extra = { pairs: n }; check = () => oneSampleRule('differences_standardised', d.length, 'pairs') || residualCheck([d], 'differences_standardised');
    } else {
      const m0 = options.value;
      if (typeof m0 !== 'number' || !Number.isFinite(m0)) return refuse('no_fixed_value');
      if (log && !(m0 > 0)) return refuse('log_needs_positive_fixed_value');
      const x = groups[0].values.map(f), n = x.length;
      if (n < 2) return refuse('fewer_than_2_units', { resultClass: 'C7', counts });
      est = mean(x) - f(m0); se = Math.sqrt(variance(x) / n); df = n - 1;
      if (flat([x], Math.sqrt(variance(x)))) return refuse('zero-variance', { counts });
      method = 'one_sample_t' + (log ? '_on_natural_logs' : '');
      of = ['mean', 'fixed_value']; extra = { fixedValue: m0 }; check = () => oneSampleRule('values_standardised', x.length) || residualCheck([x], 'values_standardised');
    }
    if (!(se > 0)) return refuse('zero-variance', { counts });

    // H0 lower: effect <= L, rejected for large t; H0 upper: effect >= U, rejected for small t.
    const tLower = (est - lo) / se, tUpper = (est - hi) / se;
    const pLower = tSf(tLower, df), pUpper = tSf(-tUpper, df), pTost = Math.max(pLower, pUpper);
    const q = tQ(1 - alpha, df), ciRaw = [est - q * se, est + q * se], level = 1 - 2 * alpha;
    const inside = ciRaw[0] > lo && ciRaw[1] < hi, equivalent = pTost < alpha;
    const kind = log ? 'ratio' : 'difference';
    return {
      ok: true, analysis: 'tost', design, scale: log ? 'log' : 'raw', groups: groups.map(g => describe(g, log)),
      effect: { kind, estimate: back(est), ci: ciRaw.map(back), level, of, method, ...extra },
      margins: { lower: L, upper: U, kind, source: 'sealed_plan' },
      test: {
        statistic: 't', value: pLower >= pUpper ? tLower : tUpper, side: pLower >= pUpper ? 'lower' : 'upper', df, se, sided: 'two_one_sided', alpha, ...pDisplay(pTost),
        lower: { value: tLower, margin: L, ...pDisplay(pLower) }, upper: { value: tUpper, margin: U, ...pDisplay(pUpper) },
      },
      decision: equivalent ? 'equivalent' : 'not_shown_to_be_equivalent', intervalInsideMargins: inside,
      resultClass: null, resultClassReason: 'tost_decision_replaces_policy_4_2_class',
      checks: [check()], sensitivity: { id: null, reason: 'none_named_for_tost' }, counts,
      ...(log ? { logScale: { estimate: est, ci: ciRaw, margins: [lo, hi] } } : {}),
    };
  }

  return { tost, ANALYSES: ['tost'] };
}

let pending = null;
// load({ distBytes }): in a browser under the app's policy (no fetch) pass the distributions bytes, as the other parts take them.
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const B = await loadBoost(options.distBytes);
    if (!globalThis.Stats) await import('../../source/web/stats.js');
    return createTost({ B, Stats: globalThis.Stats });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
