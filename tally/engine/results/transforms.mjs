// Tally engine, results: row and column summaries, normalising and transforms (catalogue row 1.6), and the pharmacology
// linearising plots, for display only (never for fitting: a curve is fitted on the measured scale by engine/nls).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the definitions (Motulsky, Intuitive Biostatistics; Prism's
// "Normalize", "Remove baseline", "Transform" and "Fraction of total" analyses as features only; no wording or code).
//   summaries({ columns: { name: list } })       per row: mean, SD, n, sum; per column: the same
//   fractionOfTotal(..., { of: 'column' | 'row' | 'grand' })   each value / its column, row or grand total
//   normalise(..., { zero, hundred })            100 (y - zero) / (hundred - zero); zero and hundred given, or 'min' / 'max'
//                                                (the column's own smallest and largest; default), or 'first' / 'last' value
//   removeBaseline(..., { baseline })            y - baseline: a number, 'first' (each column's first value) or a column name
//   transform(..., { fn })                       log10, ln, log2, logit (values in (0, 1)), reciprocal, sqrt, square, exp10
//   linearise({ x, y }, { plot, ymax })          scatchard: (B, B/F) from x = free, y = bound; lineweaver_burk: (1/S, 1/v);
//                                                eadie_hofstee: (v/S, v); hanes_woolf: (S, S/v); hill: (log10 x, log10(y/(ymax-y)))
// A value a transform cannot take (log of 0 or below, 1/0, logit outside (0, 1)) is null with its row in `skipped`.
// Reference: test/refs-sb3.json (NumPy).
// Refusals { ok: false, analysis, reason }: columns_missing, column_lengths_differ, (numbers() reasons with column),
// bad_of, bad_zero_or_hundred, zero_equals_hundred, bad_baseline, bad_fn, bad_plot, ymax_needed, x_y_lengths_differ.
import { refuse, numbers, plain, isList, mean, sd, sum, minOf, maxOf } from './sbkit.mjs';

function cols(id, input) {
  const q = plain(input) ? input : {}, c = plain(q.columns) ? q.columns : null;
  if (!c || !Object.keys(c).length || Object.keys(c).length > 1000) return { bad: refuse(id, 'columns_missing') };
  const out = {};
  let len = null;
  for (const k of Object.keys(c)) {
    if (k === '__proto__') return { bad: refuse(id, 'bad_column_name') };
    const v = numbers(c[k]);
    if (v.reason) return { bad: refuse(id, v.reason, { column: k }) };
    if (len !== null && v.values.length !== len) return { bad: refuse(id, 'column_lengths_differ', { column: k }) };
    len = v.values.length; out[k] = v.values;
  }
  return { cols: out, names: Object.keys(out), len };
}
const stat = a => ({ n: a.length, sum: sum(a), mean: mean(a), sd: a.length > 1 ? sd(a) : null });
const fin = v => (Number.isFinite(v) ? v : null);

export function summaries(input) {
  const ID = 'row_column_summaries', C = cols(ID, input);
  if (C.bad) return C.bad;
  const rows = Array.from({ length: C.len }, (_, i) => stat(C.names.map(k => C.cols[k][i])));
  return { ok: true, analysis: ID, rows, columns: Object.fromEntries(C.names.map(k => [k, stat(C.cols[k])])) };
}
export function fractionOfTotal(input, options = {}) {
  const ID = 'fraction_of_total', C = cols(ID, input), o = plain(options) ? options : {}, of = o.of === undefined ? 'column' : o.of;
  if (C.bad) return C.bad;
  if (!['column', 'row', 'grand'].includes(of)) return refuse(ID, 'bad_of');
  const grand = sum(C.names.map(k => sum(C.cols[k]))), rowT = Array.from({ length: C.len }, (_, i) => sum(C.names.map(k => C.cols[k][i])));
  const out = {};
  for (const k of C.names) { const t = sum(C.cols[k]); out[k] = C.cols[k].map((v, i) => fin(v / (of === 'column' ? t : of === 'row' ? rowT[i] : grand))); }
  return { ok: true, analysis: ID, of, columns: out };
}
export function normalise(input, options = {}) {
  const ID = 'normalise_columns', C = cols(ID, input), o = plain(options) ? options : {};
  if (C.bad) return C.bad;
  const pick = (spec, a, dflt) => { const s = spec === undefined ? dflt : spec;
    if (typeof s === 'number' && Number.isFinite(s)) return s;
    return s === 'min' ? minOf(a) : s === 'max' ? maxOf(a) : s === 'first' ? a[0] : s === 'last' ? a[a.length - 1] : undefined; };
  const out = {}, ref = {};
  for (const k of C.names) {
    const a = C.cols[k], z = pick(o.zero, a, 'min'), h = pick(o.hundred, a, 'max');
    if (z === undefined || h === undefined) return refuse(ID, 'bad_zero_or_hundred');
    if (z === h) return refuse(ID, 'zero_equals_hundred', { column: k });
    out[k] = a.map(v => fin(100 * (v - z) / (h - z))); ref[k] = { zero: z, hundred: h };
  }
  return { ok: true, analysis: ID, columns: out, references: ref };
}
export function removeBaseline(input, options = {}) {
  const ID = 'remove_baseline', C = cols(ID, input), o = plain(options) ? options : {}, b = o.baseline === undefined ? 'first' : o.baseline;
  if (C.bad) return C.bad;
  if (!(typeof b === 'number' && Number.isFinite(b)) && b !== 'first' && !(typeof b === 'string' && Object.prototype.hasOwnProperty.call(C.cols, b))) return refuse(ID, 'bad_baseline');
  const out = {};
  for (const k of C.names) {
    if (typeof b === 'string' && b !== 'first' && k === b) continue;
    out[k] = C.cols[k].map((v, i) => v - (typeof b === 'number' ? b : b === 'first' ? C.cols[k][0] : C.cols[b][i]));
  }
  return { ok: true, analysis: ID, baseline: b, columns: out };
}
const FN = { log10: v => (v > 0 ? Math.log10(v) : null), ln: v => (v > 0 ? Math.log(v) : null), log2: v => (v > 0 ? Math.log2(v) : null),
  logit: v => (v > 0 && v < 1 ? Math.log(v / (1 - v)) : null), reciprocal: v => (v !== 0 ? 1 / v : null), sqrt: v => (v >= 0 ? Math.sqrt(v) : null),
  square: v => v * v, exp10: v => 10 ** v };
export function transform(input, options = {}) {
  const ID = 'transform_columns', C = cols(ID, input), o = plain(options) ? options : {};
  if (C.bad) return C.bad;
  if (!Object.prototype.hasOwnProperty.call(FN, o.fn)) return refuse(ID, 'bad_fn');
  const out = {}, skipped = {};
  for (const k of C.names) {
    out[k] = C.cols[k].map(v => fin(FN[o.fn](v)));
    const s = out[k].map((v, i) => (v === null ? i : -1)).filter(i => i >= 0);
    if (s.length) skipped[k] = s;
  }
  return { ok: true, analysis: ID, fn: o.fn, columns: out, skipped };
}
export function linearise(input, options = {}) {
  const ID = 'linearise', q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const P = ['scatchard', 'lineweaver_burk', 'eadie_hofstee', 'hanes_woolf', 'hill'];
  if (!P.includes(o.plot)) return refuse(ID, 'bad_plot');
  const X = numbers(q.x), Y = numbers(q.y);
  if (X.reason) return refuse(ID, X.reason, { column: 'x' });
  if (Y.reason) return refuse(ID, Y.reason, { column: 'y' });
  if (X.values.length !== Y.values.length) return refuse(ID, 'x_y_lengths_differ');
  if (o.plot === 'hill' && !(typeof o.ymax === 'number' && Number.isFinite(o.ymax))) return refuse(ID, 'ymax_needed');
  const f = { scatchard: (x, y) => [y, y / x], lineweaver_burk: (x, y) => [1 / x, 1 / y], eadie_hofstee: (x, y) => [y / x, y],
    hanes_woolf: (x, y) => [x, x / y], hill: (x, y) => [x > 0 ? Math.log10(x) : NaN, y > 0 && y < o.ymax ? Math.log10(y / (o.ymax - y)) : NaN] }[o.plot];
  const pts = X.values.map((x, i) => f(x, Y.values[i])).map(([a, b]) => [fin(a), fin(b)]);
  const skipped = pts.map((p, i) => (p[0] === null || p[1] === null ? i : -1)).filter(i => i >= 0);
  return { ok: true, analysis: ID, plot: o.plot, x: pts.map(p => p[0]), y: pts.map(p => p[1]), skipped, displayOnly: true };
}
