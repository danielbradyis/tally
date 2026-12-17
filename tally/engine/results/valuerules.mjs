// Tally engine, results: impossible-value rules (catalogue row 1.14). Rules set before the data are seen (minimum,
// maximum, allowed values, whole numbers, allowed characters) are applied to columns; values that break a rule are
// flagged with their row numbers. Nothing is removed or changed: the data stay as they are.
// MIT, Copyright (c) 2026 Daniel Brady.
//
// impossibleValues({ columns: [{ name, values }], rules: [{ column, name, min, max, allowed, integer, characters }] },
//                  { missing, listMax })
//   Each rule names one column and at least one check:
//     min, max      the value must be a number at or above min, at or below max (else below_min, above_max; a value that
//                   is not a number gives not_a_number)
//     integer       true: the value must be a whole number (not_integer; not_a_number for a non-number)
//     allowed       a list of numbers or texts: the value must be one of them, compared exactly (1 and '1' differ)
//                   (not_allowed)
//     characters    a text: every character of the value (written as text) must be among its characters
//                   (bad_characters); no patterns, only the characters themselves
//   A value that is not a number, text or true/false is flagged bad_value. Missing values (null, undefined, NaN, '') are skipped (missing 'skip', default) or flagged as missing ('flag').
//   Per rule: { rule (its name, else its position from 1), column, count (rows flagged), flags: [{ row (from 1), value,
//   checks }] } (value null where it is not a finite number, text or true/false), at most listMax flags listed (default 10,000; 1 to 100,000), truncated true when more were found.
//   flaggedRows: how many different rows any rule flagged.
//   outcome (option, batch 16): a column name or a list of names hidden from the rules (outcome-blind checking): those
//   columns are never read (not even their length), and a rule that names one is refused (rule_reads_outcome). hidden: how
//   many columns were hidden.
// Work: up to 1,000 rules, 1,000,000 rows and 10,000,000 rule x row checks (too_large).
//
// sealValueRules({ rules, outcome }) -> Promise of { ok, rules (the rules in canonical form), outcome (names, or []),
//   canonical (RFC 8785 JSON text of { outcome (sorted), rules (in the order given), version }), sha256 (hex of its UTF-8 bytes) } (batch 16): the
//   fingerprint the plan records before the data are seen, in the canonical form of tally/seal/seal.mjs (canonicalText; copied below, checked equal). Each rule keeps
//   only the keys impossibleValues reads, checked the same way (no columns yet, so no unknown_column). Keys with the value
//   undefined are dropped. version: 1. Refusals as impossibleValues (rules_missing, bad_rule, too_large) and bad_outcome.
// Reference: test/refs-sb12.json (Python, written from this description).
// Refusals { ok: false, analysis: 'impossible_values', reason }: columns_missing, bad_column (index), bad_name (index),
// name_repeated (index), lengths_differ, rules_missing, bad_rule (index, and check), unknown_column (index), too_large,
// bad_missing, bad_list_max, bad_outcome, rule_reads_outcome (index).
import { refuse, plain, isList } from './sbkit.mjs';

const ID = 'impossible_values';
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const goodName = v => ((typeof v === 'string' && v.length > 0 && v.length <= 1000) || Number.isFinite(v)) && v !== '__proto__';

export function impossibleValues(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const miss = o.missing === undefined ? 'skip' : o.missing;
  if (miss !== 'skip' && miss !== 'flag') return refuse(ID, 'bad_missing');
  const listMax = o.listMax === undefined ? 1e4 : o.listMax;
  if (!Number.isInteger(listMax) || listMax < 1 || listMax > 1e5) return refuse(ID, 'bad_list_max');
  const hide = outcomeNames(o.outcome);
  if (!hide) return refuse(ID, 'bad_outcome');
  if (!isList(q.columns) || !q.columns.length) return refuse(ID, 'columns_missing');
  if (q.columns.length > 1e4) return refuse(ID, 'too_large');
  const cols = new Map(), seen = new Set();
  let n = null, hidden = 0;
  for (const [i, c] of Array.from(q.columns).entries()) {
    if (!plain(c)) return refuse(ID, 'bad_column', { index: i });
    if (!goodName(c.name)) return refuse(ID, 'bad_name', { index: i });
    if (seen.has(String(c.name))) return refuse(ID, 'name_repeated', { index: i });
    seen.add(String(c.name));
    if (hide.has(String(c.name))) { hidden++; continue; }   // outcome-blind: its values are never read
    if (!isList(c.values)) return refuse(ID, 'bad_column', { index: i });
    if (n === null) n = c.values.length; else if (c.values.length !== n) return refuse(ID, 'lengths_differ');
    cols.set(String(c.name), c.values);
  }
  if (!isList(q.rules) || !q.rules.length) return refuse(ID, 'rules_missing');
  if (q.rules.length > 1000 || n > 1e6 || n * q.rules.length > 1e7) return refuse(ID, 'too_large');
  const rules = [];
  for (const [i, r] of Array.from(q.rules).entries()) {
    const bad = check => refuse(ID, 'bad_rule', { index: i, check });
    if (!plain(r)) return bad('rule');
    if (!goodName(r.column)) return bad('column');
    if (hide.has(String(r.column))) return refuse(ID, 'rule_reads_outcome', { index: i });
    if (!cols.has(String(r.column))) return refuse(ID, 'unknown_column', { index: i });
    if (r.name !== undefined && !goodName(r.name)) return bad('name');
    const R = { rule: r.name === undefined ? i + 1 : r.name, column: r.column, values: cols.get(String(r.column)) };
    if (r.min !== undefined) { if (!Number.isFinite(r.min)) return bad('min'); R.min = r.min; }
    if (r.max !== undefined) { if (!Number.isFinite(r.max)) return bad('max'); R.max = r.max; }
    if (R.min !== undefined && R.max !== undefined && R.min > R.max) return bad('max');
    if (r.integer !== undefined) { if (typeof r.integer !== 'boolean') return bad('integer'); R.integer = r.integer; }
    if (r.allowed !== undefined) {
      if (!isList(r.allowed) || !r.allowed.length || r.allowed.length > 1e5) return bad('allowed');
      const num = new Set(), str = new Set();
      for (const v of r.allowed) { if (Number.isFinite(v)) num.add(v); else if (typeof v === 'string' && v.length <= 1000) str.add(v); else return bad('allowed'); }
      R.allowed = { num, str };
    }
    if (r.characters !== undefined) {
      if (typeof r.characters !== 'string' || !r.characters.length || r.characters.length > 1e4) return bad('characters');
      const set = new Set(Array.from(r.characters)), bmp = [...set].every(c => c.length === 1 && !(c.charCodeAt(0) >= 0xd800 && c.charCodeAt(0) <= 0xdfff));
      if (bmp) {   // a table by character code: the fast path
        const T = new Uint8Array(65536); for (const c of set) T[c.charCodeAt(0)] = 1;
        R.characters = w => { for (let k = 0; k < w.length; k++) if (!T[w.charCodeAt(k)]) return false; return true; };
      } else R.characters = w => { for (const c of w) if (!set.has(c)) return false; return true; };
    }
    if (R.min === undefined && R.max === undefined && !R.integer && !R.allowed && !R.characters) return bad('no_check');
    rules.push(R);
  }
  const rowsHit = new Uint8Array(n), out = [];
  const NAMES = ['missing', 'bad_value', 'not_a_number', 'below_min', 'above_max', 'not_integer', 'not_allowed', 'bad_characters'];
  for (const R of rules) {
    const flags = [], V = R.values, numeric = R.min !== undefined || R.max !== undefined || R.integer;
    const lo = R.min === undefined ? -Infinity : R.min, hi = R.max === undefined ? Infinity : R.max;
    let count = 0;
    for (let row = 0; row < n; row++) {
      const v = V[row], t = typeof v;
      let m = 0;   // one bit per check, in the order of NAMES
      if (isMissing(v)) { if (miss === 'flag') m = 1; }
      else if (t !== 'number' && t !== 'string' && t !== 'boolean') m = 2;
      else {
        if (numeric) {
          if (t !== 'number') m |= 4;
          else { if (v < lo) m |= 8; if (v > hi) m |= 16; if (R.integer && !Number.isInteger(v)) m |= 32; }
        }
        if (R.allowed && !(t === 'number' ? R.allowed.num.has(v) : t === 'string' && R.allowed.str.has(v))) m |= 64;
        if (R.characters && !R.characters(String(v))) m |= 128;
      }
      if (m) {
        count++; rowsHit[row] = 1;
        if (flags.length < listMax) flags.push({ row: row + 1, value: t === 'number' ? (Number.isFinite(v) ? v : null) : t === 'string' || t === 'boolean' ? v : null,
          checks: NAMES.filter((_, b) => m & (1 << b)) });
      }
    }
    out.push({ rule: R.rule, column: R.column, count, flags, truncated: count > flags.length });
  }
  return { ok: true, analysis: ID, rows: n, rules: out, flaggedRows: rowsHit.reduce((a, b) => a + b, 0), removed: 0, hidden, warnings: [] };
}

// the outcome option: undefined -> an empty set; a name or a list of up to 1,000 names -> their set; else null
function outcomeNames(v) {
  if (v === undefined || v === null) return new Set();
  const a = isList(v) ? Array.from(v) : [v];
  if (a.length > 1000 || !a.every(goodName)) return null;
  return new Set(a.map(String));
}

const SEAL_ID = 'seal_value_rules';
const RULE_KEYS = ['column', 'name', 'min', 'max', 'allowed', 'integer', 'characters'];
// Each rule checked as impossibleValues checks it (the same refusals), without columns; returns the rules with only their
// known keys, in canonical form, or a refusal.
function sealable(q) {
  if (!isList(q.rules) || !q.rules.length) return refuse(SEAL_ID, 'rules_missing');
  if (q.rules.length > 1000) return refuse(SEAL_ID, 'too_large');
  const hide = outcomeNames(q.outcome);
  if (!hide) return refuse(SEAL_ID, 'bad_outcome');
  const rules = [];
  for (const [i, r] of Array.from(q.rules).entries()) {
    if (!plain(r)) return refuse(SEAL_ID, 'bad_rule', { index: i, check: 'rule' });
    if (!goodName(r.column)) return refuse(SEAL_ID, 'bad_rule', { index: i, check: 'column' });
    if (hide.has(String(r.column))) return refuse(SEAL_ID, 'rule_reads_outcome', { index: i });
    const one = {};
    for (const k of RULE_KEYS) if (r[k] !== undefined) one[k] = k === 'allowed' && isList(r[k]) ? Array.from(r[k]) : r[k];
    rules.push(one);
  }
  // the rule checks of impossibleValues, on a stand-in column per named column (no data)
  const names = [...new Set(rules.map(r => String(r.column)))];
  const t = impossibleValues({ columns: names.map(name => ({ name, values: [] })), rules });
  if (!t.ok) return { ...t, analysis: SEAL_ID };
  return { rules, outcome: [...hide].sort() };
}

/* The canonical text of the sealed record, as tally/seal/seal.mjs canonicalText (RFC 8785: keys sorted by UTF-16 code unit,
   ECMAScript numbers, -0 as 0, JSON string escapes, unpaired surrogates refused). Kept here because the engine pack may import
   nothing outside the engine; test/sb16.test.mjs checks that both give the same text. null when the record cannot be sealed. */
function canonText(v) {
  if (v === null) return 'null';
  if (v === true || v === false) return String(v);
  if (typeof v === 'number') return Number.isFinite(v) ? (Object.is(v, -0) ? '0' : String(v)) : null;
  if (typeof v === 'string') {
    for (let i = 0; i < v.length; i++) {
      const c = v.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) { const n = v.charCodeAt(i + 1); if (!(n >= 0xdc00 && n <= 0xdfff)) return null; i++; }
      else if (c >= 0xdc00 && c <= 0xdfff) return null;
    }
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) { const out = []; for (let i = 0; i < v.length; i++) { const s = canonText(v[i]); if (s === null) return null; out.push(s); } return '[' + out.join(',') + ']'; }
  if (typeof v === 'object') {
    const out = [];
    for (const k of Object.keys(v).sort()) { const kk = canonText(k), s = canonText(v[k]); if (kk === null || s === null) return null; out.push(kk + ':' + s); }
    return '{' + out.join(',') + '}';
  }
  return null;
}

export async function sealValueRules(input) {
  const q = plain(input) ? input : {};
  const r = sealable(q);
  if (r.ok === false) return r;
  const canonical = canonText({ outcome: r.outcome, rules: r.rules, version: 1 });
  if (canonical === null) return { ok: false, analysis: SEAL_ID, reason: 'rules_not_sealable' };
  const subtle = globalThis.crypto && globalThis.crypto.subtle;   // absent on a plain http page
  if (!subtle) return { ok: false, analysis: SEAL_ID, reason: 'no_webcrypto' };
  const bytes = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(canonical)));
  let sha256 = ''; for (const b of bytes) sha256 += (b < 16 ? '0' : '') + b.toString(16);
  return { ok: true, analysis: SEAL_ID, rules: r.rules, outcome: r.outcome, canonical, sha256, warnings: [] };
}
