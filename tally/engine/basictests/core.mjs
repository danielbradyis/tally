// Tally engine, basictests (shared helpers). MIT, Copyright (c) 2026 Daniel Brady.
// Refusals never throw: every public function returns { ok: false, test, reason } on bad input.
// A sample is a list of numbers, or { values, holders } where holders names the subject (animal, plate, patient)
// each value came from. Blank entries (null, undefined, '') are missing: dropped and counted (nMissing), and their
// holders with them. NaN, Infinity or a non-number is refused (not_a_number), never dropped silently.
// Experimental units (TALLY-RULES 4): these tests assume independent values. A holder named twice in one sample is
// refused (repeated_units: average per subject first, or use a model for repeated measures); a holder found in both
// samples is refused (same_unit_in_both_groups: the samples are paired).
// a finite input can still overflow (1e200 squared): any variance, mean or SE that is not finite refuses the test
export const TOO_LARGE = 'values_too_large';
// below the smallest normal double, numbers lose precision (and squares near 1e-160 do): refused as values_too_small
export const TOO_SMALL = 'values_too_small';
export const SMALLEST = 2.2250738585072014e-308;
export const subnormal = v => v !== 0 && Math.abs(v) < SMALLEST;
export const maxAbs = (...lists) => { let m = 0; for (const l of lists) for (const v of l) m = Math.max(m, Math.abs(v)); return m; };
// for a result that is NaN or infinite: underflow when every input is below 1 in size, otherwise overflow
export const sizeReason = (...lists) => (maxAbs(...lists) < 1 ? TOO_SMALL : TOO_LARGE);
// spread of a sample: null when usable; no_spread when every value is the same; too small or too large otherwise
export function spreadReason(v, x, none = 'no_spread') {
  if (!fin(v)) return TOO_LARGE;
  if (v === 0) return x.every(u => u === x[0]) ? none : TOO_SMALL;
  // spread that is only rounding on decimal constants (0.3 - 0.2 beside 0.1) counts as none (batch 16 review): SD at most
  // 1e-12 of the largest |value| (the SD form of zerotest.mjs; it keeps a real relative spread of 1e-12 and above)
  let big = 0; for (const u of x) if (Math.abs(u) > big) big = Math.abs(u);
  if (Math.sqrt(v) <= 1e-12 * big) return none;
  return v < SMALLEST ? TOO_SMALL : null;
}
// last check before any ok result: every value finite, interval ends finite or the intended limit of a one-sided bound
export function resultOk(values, ci, alternative, low, high) {
  if (!values.every(fin)) return false;
  if (!ci) return true;
  return (alternative === 'less' ? ci[0] === low : fin(ci[0])) && (alternative === 'greater' ? ci[1] === high : fin(ci[1]));
}
export const fin = v => typeof v === 'number' && Number.isFinite(v);
export const refuse = (test, reason, extra = {}) => ({ ok: false, test, reason, ...extra });
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);

export function readSample(input) {
  let values = input, holders;
  if (input && typeof input === 'object' && !isList(input)) {
    // only values and holders: a misspelt holders would otherwise drop the unit check (register-blocks10 review round 1)
    for (const k of Object.keys(input)) if (k !== 'values' && k !== 'holders') return { reason: 'unknown_field', field: String(k).slice(0, 200) };
    ({ values, holders } = input);
  }
  if (!isList(values)) return { reason: 'not_a_list' };
  if (holders !== undefined && holders !== null && (!isList(holders) || holders.length !== values.length)) return { reason: 'holders_length_differs' };
  const x = [], h = [];
  let nMissing = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || v === undefined || v === '') { nMissing++; continue; }
    if (!fin(v)) return { reason: 'not_a_number' };
    if (subnormal(v)) return { reason: TOO_SMALL };
    x.push(v);
    if (holders) h.push(holders[i]);
  }
  if (holders) {
    const seen = new Set();
    for (const id of h) { if (seen.has(id)) return { reason: 'repeated_units' }; seen.add(id); }
  }
  return { x, holders: holders ? h : null, nMissing };
}
// the unknown key of a refused sample record, for the refusal
export const fieldOf = s => (s.field !== undefined ? { field: s.field } : {});
export function sharedHolder(a, b) {
  if (!a.holders || !b.holders) return false;
  const s = new Set(a.holders);
  return b.holders.some(id => s.has(id));
}
export const ALTERNATIVES = ['two-sided', 'less', 'greater'];
// { alternative, level } or { reason }. level: confidence level in (0, 1), default 0.95.
// options that are not a plain object (null, a number, text, a list) count as no options
export const optionsOf = o => (o !== null && typeof o === 'object' && !isList(o) ? o : {});
export function readOptions(o) {
  o = optionsOf(o);
  const alternative = o.alternative === undefined ? 'two-sided' : o.alternative;
  const level = o.level === undefined ? 0.95 : o.level;
  if (!ALTERNATIVES.includes(alternative)) return { reason: 'bad_alternative' };
  if (!fin(level) || level <= 0 || level >= 1) return { reason: 'bad_level' };
  return { alternative, level };
}
export const allEqual = x => { for (let i = 1; i < x.length; i++) if (x[i] !== x[0]) return false; return true; };
export const mean = x => { let s = 0; for (const v of x) s += v; return s / x.length; };
// sample variance, divisor n - 1, two passes; deviations divided by the largest one first, so squares neither underflow
// nor overflow unless the variance itself does (then 0, a subnormal or Infinity: see spreadReason)
export function variance(x) {
  // every value the same: no spread, exactly (the mean of [.1, .1, .1] is 0.10000000000000002, so deviations are not 0)
  if (allEqual(x)) return 0;
  const m = mean(x);
  let M = 0;
  for (const v of x) M = Math.max(M, Math.abs(v - m));
  if (M === 0) return 0;
  if (!fin(M)) return Infinity;
  let s = 0;
  for (const v of x) { const u = (v - m) / M; s += u * u; }
  return M * (M * s / (x.length - 1));
}
// P value from a statistic with lower and upper tails (cdf, sf) for the chosen alternative; two-sided = 2 min, at most 1
export const pOf = (alternative, lower, upper) =>
  alternative === 'less' ? lower : alternative === 'greater' ? upper : Math.min(1, 2 * Math.min(lower, upper));
