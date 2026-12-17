// Tally engine, rhythm: reading the caller's columns (shared by cosinor.mjs and circular.mjs).
// MIT, Copyright (c) 2026 Daniel Brady.
//
// A refusal is an Error whose `code` names the reason (for example 'fewer_than_4_time_points')
// and whose `refusal` is true; the message says it in plain words. Nothing is guessed: text in a
// number column is refused, never read as a number or dropped.

export function refuse(code, message) {
  const e = new Error('rhythm: ' + message);
  e.code = code;
  e.refusal = true;
  throw e;
}

// Missing: null, undefined, NaN, '' (or only spaces) and 'NA'.
export const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
  || (typeof v === 'string' && (v.trim() === '' || v.trim() === 'NA'));

// A finite number, or null when missing. Anything else (text, true/false, Infinity, an object) is refused.
export function readNumber(v, what, row) {
  if (isMissing(v)) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    refuse('not_a_number', 'the ' + what + ' in row ' + (row + 1) + ' is ' + show(v) + '; a number is needed');
  }
  return v;
}
const show = v => { try { return typeof v === 'number' ? String(v) : JSON.stringify(v) ?? String(v); } catch { return String(v); } };

export function readColumn(a, what) {
  if (!Array.isArray(a)) refuse('not_a_column', 'the ' + what + ' must be a list, one for each row');
  return a;
}

export function readPeriod(options) {
  const period = options.period === undefined ? 24 : options.period;
  if (typeof period !== 'number' || !Number.isFinite(period) || period <= 0) refuse('bad_period', 'the period must be a number above 0 (in the units of the times)');
  return period;
}

// Experimental units. A label is read by its trimmed text: the number 1 and the texts "1" and " 1 "
// are one unit. Returns the unit of each row as a code, and how many distinct units there are.
export function readUnits(labels, rows, nAll) {
  if (!Array.isArray(labels) || labels.length !== nAll) refuse('unit_labels_wrong_length', 'one unit label for each row is needed');
  const at = new Map(), levels = [], counts = [];
  const code = rows.map(i => {
    const u = labels[i];
    const key = isMissing(u) || (typeof u === 'number' && !Number.isFinite(u)) ? '' : String(u).trim();
    if (key === '') refuse('unit_label_missing', 'the unit label of row ' + (i + 1) + ' is missing');
    if (!at.has(key)) { at.set(key, levels.length); levels.push(key); counts.push(0); }
    counts[at.get(key)] += 1;
    return at.get(key);
  });
  return { code, levels, counts, count: levels.length, repeated: levels.filter((_, k) => counts[k] > 1) };
}

// Time as a fraction of the cycle in [0, 1): times one whole period apart are the same point.
export function cycleFraction(t, period) {
  const f = t / period - Math.floor(t / period);
  return f >= 1 ? 0 : f;
}

// How many distinct points of the cycle the times fall on (0 h and 24 h are one point at period 24).
export const SAME_TIME_TOL = 1e-9; // of one cycle
export function distinctTimePoints(times, period) {
  const f = times.map(t => cycleFraction(t, period)).sort((a, b) => a - b);
  if (!f.length) return 0;
  let k = 1;
  for (let i = 1; i < f.length; i++) if (f[i] - f[i - 1] > SAME_TIME_TOL) k += 1;
  if (k > 1 && f[0] + 1 - f[f.length - 1] <= SAME_TIME_TOL) k -= 1; // the last and the first meet across the end of the cycle
  return k;
}
