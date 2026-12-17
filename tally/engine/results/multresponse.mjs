// Tally engine, results: multiple-response sets (catalogue row 1.17; questionnaire "tick all that apply").
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the definitions of response and case percentages for
// multiple-response tables (as described for SPSS MULT RESPONSE and jamovi's multiple-response frequencies; no code read).
//
// multipleResponse({ items } or { columns }, and optionally group, { counted, emptyCases })
//   Dichotomy coding: items [{ name, values }], one column per answer; a case gave that answer when its value equals
//   counted (default 1; a number or a text, compared exactly). The categories are the item names, in the order given.
//   Category coding: columns [{ name, values }], each column holding answer codes (numbers or texts); a case gave every
//   code found in any of its columns, each code once however many columns hold it. Categories sorted (numbers first,
//   ascending, then texts). Missing in either coding: null, undefined, NaN or ''.
//   Per category: responses (cases giving it), percentOfResponses (of all responses) and percentOfCases. The case base
//   is the cases with at least one response (emptyCases 'exclude', default, as SPSS) or every case ('include').
//   group: one more column; the same table within each group (byGroup, groups in sorted order); cases with a missing
//   group are left out of byGroup and counted in groupMissing.
// Work: up to 1,000,000 cases, 1,000 columns, 5,000,000 cells, 10,000 categories and 1,000,000 group x category cells
// (too_large).
// Reference: test/refs-sb12.json (counts by Python's collections.Counter).
// Refusals { ok: false, analysis: 'multiple_response', reason }: coding_missing (neither items nor columns, or both),
// bad_column (index), bad_name (index), name_repeated (index), lengths_differ, bad_value (column, row), bad_group (row),
// too_large, bad_counted, bad_empty_cases, no_responses.
import { refuse, plain, isList } from './sbkit.mjs';

const ID = 'multiple_response';
const missing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const okValue = v => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 1000);
const key = v => (typeof v === 'number' ? 'n:' + v : 's:' + v);
const order = (a, b) => (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === 'number' ? -1 : 1);

export function multipleResponse(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const counted = o.counted === undefined ? 1 : o.counted;
  if (!okValue(counted) || counted === '') return refuse(ID, 'bad_counted');
  const empty = o.emptyCases === undefined ? 'exclude' : o.emptyCases;
  if (empty !== 'exclude' && empty !== 'include') return refuse(ID, 'bad_empty_cases');
  const dich = q.items !== undefined;
  if (dich === (q.columns !== undefined)) return refuse(ID, 'coding_missing');
  const C = dich ? q.items : q.columns;
  if (!isList(C) || !C.length) return refuse(ID, 'coding_missing');
  if (C.length > 1000) return refuse(ID, 'too_large');
  const names = new Set(), cols = [];
  for (const [i, c] of Array.from(C).entries()) {
    if (!plain(c) || !isList(c.values)) return refuse(ID, 'bad_column', { index: i });
    const nm = c.name;
    if (!((typeof nm === 'string' && nm.length && nm.length <= 1000) || Number.isFinite(nm)) || nm === '__proto__') return refuse(ID, 'bad_name', { index: i });
    if (names.has(String(nm))) return refuse(ID, 'name_repeated', { index: i });
    names.add(String(nm)); cols.push({ name: nm, values: c.values });
  }
  const n = cols[0].values.length;
  if (cols.some(c => c.values.length !== n) || (q.group !== undefined && (!isList(q.group) || q.group.length !== n))) return refuse(ID, 'lengths_differ');
  if (n > 1e6 || n * cols.length > 5e6) return refuse(ID, 'too_large');
  for (const c of cols) for (let r = 0; r < n; r++) { const v = c.values[r]; if (!missing(v) && !okValue(v)) return refuse(ID, 'bad_value', { column: c.name, row: r + 1 }); }
  const G = q.group === undefined ? null : Array.from(q.group);
  if (G) for (let r = 0; r < n; r++) if (!missing(G[r]) && !okValue(G[r])) return refuse(ID, 'bad_group', { row: r + 1 });
  // each case's set of category keys
  const cats = new Map();   // key -> category label
  if (dich) for (const c of cols) cats.set(key(c.name), c.name);
  const answers = new Array(n);
  for (let r = 0; r < n; r++) {
    const s = new Set();
    for (const c of cols) {
      const v = c.values[r];
      if (missing(v)) continue;
      if (dich) { if (v === counted) s.add(key(c.name)); }
      else { const k = key(v); if (!cats.has(k)) { cats.set(k, v); if (cats.size > 1e4) return refuse(ID, 'too_large'); } s.add(k); }
    }
    answers[r] = s;
  }
  const catList = dich ? cols.map(c => key(c.name)) : [...cats.keys()].sort((a, b) => order(cats.get(a), cats.get(b)));
  const table = rows => {
    const counts = new Map(catList.map(k => [k, 0]));
    let responses = 0, withAny = 0;
    for (const r of rows) { const s = answers[r]; if (s.size) withAny++; for (const k of s) { counts.set(k, counts.get(k) + 1); responses++; } }
    const base = empty === 'exclude' ? withAny : rows.length;
    return { cases: rows.length, validCases: withAny, base, totalResponses: responses,
      categories: catList.map(k => ({ category: cats.get(k), responses: counts.get(k), percentOfResponses: responses ? 100 * counts.get(k) / responses : null,
        percentOfCases: base ? 100 * counts.get(k) / base : null })) };
  };
  const all = table([...Array(n).keys()]);
  if (!all.totalResponses) return refuse(ID, 'no_responses');
  const out = { ok: true, analysis: ID, coding: dich ? 'dichotomy' : 'category', emptyCases: empty, n, ...all, warnings: [] };
  if (G) {
    const by = new Map(); let gm = 0;
    for (let r = 0; r < n; r++) { if (missing(G[r])) { gm++; continue; } const k = key(G[r]); if (!by.has(k)) by.set(k, { group: G[r], rows: [] }); by.get(k).rows.push(r); }
    if (by.size * catList.length > 1e6) return refuse(ID, 'too_large');
    out.byGroup = [...by.values()].sort((a, b) => order(a.group, b.group)).map(g => ({ group: g.group, ...table(g.rows) }));
    out.groupMissing = gm;
  }
  return out;
}
