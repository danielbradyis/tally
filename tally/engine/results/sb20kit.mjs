// Tally engine, results: shared reading of label columns for statistics batch 20 (glmm.mjs, onfarm.mjs, designcheck.mjs).
// MIT, Copyright (c) 2026 Daniel Brady.
//   labels(v, n): a list of labels (strings or finite numbers, none blank) -> { codes: Int32Array, levels: [string], counts }
//     or { reason }: values_missing, lengths_differ, missing_values, bad_label (not a string or number, or longer than 200),
//     labels_tie_by_rounding (two number labels equal up to rounding, as 0.1 and 0.3 - 0.2; zerotest.mjs nearTies).
//     Levels are sorted as units.mjs sortLevels (number labels by value).
import { isList, fin } from './sbkit.mjs';
import { nearTies } from './zerotest.mjs';
import { sortLevels } from './units.mjs';

export const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
export function labels(v, n = null) {
  if (!isList(v)) return { reason: 'values_missing' };
  const a = Array.from(v);
  if (n !== null && a.length !== n) return { reason: 'lengths_differ' };
  if (a.some(blank)) return { reason: 'missing_values' };
  if (a.some(x => !(typeof x === 'string' && x.length <= 200) && !fin(x))) return { reason: 'bad_label' };
  const nums = [...new Set(a.filter(x => typeof x === 'number'))];
  if (nums.length > 1 && nearTies(nums)) return { reason: 'labels_tie_by_rounding' };
  const keys = a.map(String);
  if (new Set(a.map(x => typeof x + ':' + x)).size !== new Set(keys).size) return { reason: 'labels_tie_by_rounding' };   // 1 and '1'
  const levels = sortLevels([...new Set(keys)]), at = new Map(levels.map((l, i) => [l, i]));
  const codes = Int32Array.from(keys, k => at.get(k)), counts = new Int32Array(levels.length);
  for (const c of codes) counts[c]++;
  return { codes, levels, counts };
}

// A reason from engine/mixed or the GLMM fitter, given as the batch 20 module's own code: the refusal reason
// (df_not_available, variance_not_identified, hessian_not_positive_definite, else model_not_fitted) and the engine's reason
// in snake case (engineReason), so no engine code with hyphens reaches a result.
const OWN = { 'no-df': 'df_not_available', 'df-not-finite-or-not-positive': 'df_not_available', 'random-term-not-identified': 'variance_not_identified',
  'hessian_not_positive_definite': 'hessian_not_positive_definite', 'hessian-not-positive': 'hessian_not_positive_definite' };
export function engineRefusal(r) {
  const s = typeof r === 'string' ? r : 'unknown';
  return { reason: Object.prototype.hasOwnProperty.call(OWN, s) ? OWN[s] : 'model_not_fitted', engineReason: s.replace(/-/g, '_') };
}
