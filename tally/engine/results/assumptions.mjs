// Tally engine, results: assumption report (catalogue row 1.11). Gathers the normality and equal-spread checks the engine
// has already run into one list of items, each with an outcome name. Numbers and codes only: the words are the page's.
// Wording rule for the page (scope page, row 1.11): an outcome is never worded as the data "being normal" or a test
// "showing" that an assumption holds; no_departure means only that the check found no departure at the chosen alpha.
// MIT, Copyright (c) 2026 Daniel Brady.
//
// assumptionReport({ normality: [{ name, result }], spread }, { alpha })
//   normality: one entry per group; result is a Shapiro-Wilk result as the engine makes it, either the check object of a
//     test result (method 'shapiro_wilk', statistic 'W', value, p, outcome, n) or the Stats.shapiroWilk object (W, p, n,
//     state); a result that is missing, not ok, or whose outcome is not_run or not_computable gives outcome not_run.
//   spread: one result of levene, brown_forsythe_spread, bartlett (test: { value, p, method }) or bartlett_box (f:
//     { statistic, p }).
//   Each item: { check: 'normality' or 'equal_spread', group (name; null for spread), method, statistic, p, n, outcome,
//     reason }. outcome: 'departure' when p < alpha, 'no_departure' when p >= alpha, 'not_run' otherwise, with reason:
//     the result's own reason, 'too_few_to_judge' (a normality check on fewer than 12 values, or with no n, the engine's
//     rule in normrule.mjs), 'p_not_given' (no finite P, as above 5,000 values) or 'no_result'. statistic and p are null when
//     not run.
//   alpha: default 0.05; 0 < alpha <= 0.5.
//   Output: alpha, items (normality first, in the order given, then spread), counts { departure, no_departure, not_run }.
// Refusals { ok: false, analysis: 'assumption_report', reason }: input_missing, nothing_to_report, bad_normality (index),
//   too_large (more than 1,000 groups), bad_alpha.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { ONE_SAMPLE_MIN, TOO_FEW } from './normrule.mjs';

const ID = 'assumption_report';
const notRun = (base, reason) => ({ ...base, statistic: null, p: null, outcome: 'not_run', reason });

function normalityItem(name, r, alpha) {
  const base = { check: 'normality', group: name, method: 'shapiro_wilk', n: plain(r) && fin(r.n) ? r.n : null };
  if (!plain(r)) return notRun(base, 'no_result');
  if (r.ok === false) return notRun(base, typeof r.reason === 'string' ? r.reason : typeof r.status === 'string' ? r.status : 'no_result');
  if (r.outcome === 'not_run' || r.outcome === 'not_computable') return notRun(base, typeof r.reason === 'string' ? r.reason : r.outcome);
  if (base.n === null || base.n < ONE_SAMPLE_MIN) return notRun(base, TOO_FEW);   // no n: the size rule cannot be checked
  const W = fin(r.W) ? r.W : r.statistic === 'W' && fin(r.value) ? r.value : null;
  if (r.pSuppressed || !fin(r.p) || W === null) return notRun(base, 'p_not_given');
  return { ...base, statistic: W, p: r.p, outcome: r.p < alpha ? 'departure' : 'no_departure', reason: null };
}

function spreadItem(r, alpha) {
  const base = { check: 'equal_spread', group: null, method: null, n: null };
  if (!plain(r)) return notRun(base, 'no_result');
  const t = plain(r.test) ? r.test : plain(r.f) ? r.f : null;
  base.method = t && typeof t.method === 'string' ? t.method : typeof r.analysis === 'string' ? r.analysis : null;
  if (r.ok === false) return notRun(base, typeof r.reason === 'string' ? r.reason : 'no_result');
  if (!t) return notRun(base, 'no_result');
  const stat = fin(t.value) ? t.value : fin(t.statistic) ? t.statistic : null;
  if (stat === null || !fin(t.p)) return notRun(base, 'p_not_given');
  return { ...base, statistic: stat, p: t.p, outcome: t.p < alpha ? 'departure' : 'no_departure', reason: null };
}

export function assumptionReport(input, options = {}) {
  const o = plain(options) ? options : {};
  const alpha = o.alpha === undefined ? 0.05 : o.alpha;
  if (!fin(alpha) || !(alpha > 0 && alpha <= 0.5)) return refuse(ID, 'bad_alpha');
  if (!plain(input)) return refuse(ID, 'input_missing');
  const norm = input.normality === undefined || input.normality === null ? [] : input.normality;
  if (!isList(norm)) return refuse(ID, 'bad_normality', { index: null });
  if (norm.length > 1000) return refuse(ID, 'too_large');
  const hasSpread = input.spread !== undefined && input.spread !== null;
  if (!norm.length && !hasSpread) return refuse(ID, 'nothing_to_report');
  const items = [];
  for (const [i, e] of Array.from(norm).entries()) {
    if (!plain(e)) return refuse(ID, 'bad_normality', { index: i });
    const name = e.name === undefined ? i + 1 : e.name;
    if (!((typeof name === 'string' && name.length <= 1000) || fin(name))) return refuse(ID, 'bad_normality', { index: i });
    items.push(normalityItem(name, e.result, alpha));
  }
  if (hasSpread) items.push(spreadItem(input.spread, alpha));
  const counts = { departure: 0, no_departure: 0, not_run: 0 };
  for (const it of items) counts[it.outcome]++;
  return { ok: true, analysis: ID, alpha, items, counts, warnings: [] };
}
