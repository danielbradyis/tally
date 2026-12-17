// Tally engine, results: the descriptive "Table 1" by group (catalogue row 1.22), with no tests of baseline balance
// (CONSORT 2010 item 15: significance tests of baseline differences are not reported in randomised trials).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the definitions. Per group and overall:
//   a numeric variable: n, missing, mean (SD, n - 1), median, quartiles (R type 7, NumPy's default: linear between order
//     statistics at h = (n - 1) p), minimum and maximum
//   a categorical variable (any string or boolean value, or named in options.categorical): count and percent of the
//     non-missing values per level (levels in order of first appearance), and missing
// Missing: null, undefined, NaN or '' (counted, never imputed).
// Reference: test/refs-sb3.json (NumPy and pandas).
//   table1({ group: list, variables: { name: list } }, { categorical: [names] })   group optional (overall only)
// Refusals { ok: false, analysis: 'table_1', reason }: variables_missing, lengths_differ, too_many_groups (above 100),
// too_many_levels (above 200 in one variable), group_missing_values, value_not_number_or_text.
import { refuse, plain, isList, mean, sd, sorted } from './sbkit.mjs';

const ID = 'table_1';
const missing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h); return s[lo] + (h - lo) * ((s[Math.min(lo + 1, s.length - 1)]) - s[lo]); };
function numeric(a) {
  const x = a.filter(v => !missing(v)), miss = a.length - x.length;
  if (!x.length) return { kind: 'numeric', n: 0, missing: miss };
  const s = sorted(x);
  return { kind: 'numeric', n: x.length, missing: miss, mean: mean(x), sd: x.length > 1 ? sd(x) : null, median: q7(s, 0.5), q1: q7(s, 0.25), q3: q7(s, 0.75), min: s[0], max: s[s.length - 1] };
}
function categorical(a, levels) {
  const x = a.filter(v => !missing(v)), n = x.length;
  return { kind: 'categorical', n, missing: a.length - n, levels: levels.map(l => { const c = x.filter(v => String(v) === l).length; return { level: l, count: c, percent: n ? 100 * c / n : null }; }) };
}
export function table1(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const V = plain(q.variables) ? q.variables : null;
  if (!V || !Object.keys(V).length || Object.keys(V).length > 500) return refuse(ID, 'variables_missing');
  const names = Object.keys(V), len = isList(V[names[0]]) ? V[names[0]].length : -1;
  for (const k of names) if (!isList(V[k]) || V[k].length !== len) return refuse(ID, 'lengths_differ', { variable: k });
  const g = q.group === undefined ? null : q.group;
  if (g !== null && (!isList(g) || g.length !== len)) return refuse(ID, 'lengths_differ', { variable: 'group' });
  if (g !== null && Array.from(g).some(missing)) return refuse(ID, 'group_missing_values');
  const cat = new Set(isList(o.categorical) ? Array.from(o.categorical).map(String) : []);
  const groups = g === null ? [] : [...new Set(Array.from(g, String))];
  if (groups.length > 100) return refuse(ID, 'too_many_groups');
  const idx = new Map(groups.map(gr => [gr, []]));
  if (g !== null) for (let i = 0; i < len; i++) idx.get(String(g[i])).push(i);
  const vars = [];
  for (const k of names) {
    const a = Array.from(V[k]);
    if (a.some(v => !missing(v) && !(typeof v === 'number' && Number.isFinite(v)) && typeof v !== 'string' && typeof v !== 'boolean')) return refuse(ID, 'value_not_number_or_text', { variable: k });
    const isCat = cat.has(k) || a.some(v => typeof v === 'string' && v !== '' || typeof v === 'boolean');
    const levels = isCat ? [...new Set(a.filter(v => !missing(v)).map(String))] : null;
    if (levels && levels.length > 200) return refuse(ID, 'too_many_levels', { variable: k });
    const one = arr => (isCat ? categorical(arr, levels) : numeric(arr.map(v => (typeof v === 'number' ? v : NaN))));
    vars.push({ name: k, overall: one(a), byGroup: groups.map(gr => ({ group: gr, ...one(idx.get(gr).map(i => a[i])) })) });
  }
  return { ok: true, analysis: ID, n: len, groups: groups.map(gr => ({ group: gr, n: idx.get(gr).length })), variables: vars, tests: 'none_by_design' };
}
