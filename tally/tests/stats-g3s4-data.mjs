// Sheets for the screens of job stats-g3-s4 (14 Dec 2026, row 3.14: mixture design, constrained mixture design, mixture-process design and model, dynamic
// parameter design), each from the reference datasets (docs/jobs/g3-s4/datasets.json; the answers they are held to are docs/jobs/g3-s4/reference-answers.json,
// worked out by numpy, scipy and statsmodels, never by the engine). MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const J = n => JSON.parse(readFileSync(new URL('../docs/jobs/g3-s4/' + n, import.meta.url), 'utf8'));
export const D = J('datasets.json'), RF = J('reference-answers.json');
const LONG = { layout: 'long', differs: 'given', together: false };
export const sig = (v, k = 4) => { if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace('-', '−'); };
/* the types, which read no column: any sheet will do, so the page has data to show beside the form */
export const notesSheet = () => ({ id: 'mixture_design', cols: [{ name: 'Run', cells: ['1', '2', '3'] }, { name: 'Note', cells: ['a', 'b', 'c'] }], roles: [{ role: 'none' }, { role: 'none' }], sheet: Object.assign({}, LONG) });
export const BOUNDS = 'Water, 0.1, 0.6\nOil, 0.1, 0.5\nSalt, 0.1, 0.4';
export function mpdSheet() {
  const d = D.mixture_process_design.six_blends_two_process, mn = Object.keys(d.mixture), pn = Object.keys(d.process), n = d.mixture[mn[0]].length, rows = Math.max(n, ...pn.map(p => d.process[p].length));
  const names = { A: 'Water', B: 'Oil', C: 'Salt' };
  const cols = mn.map(m => ({ name: names[m], cells: Array.from({ length: rows }, (_, i) => (i < n ? String(d.mixture[m][i]) : '')) })).concat(pn.map(p => ({ name: p === 'Temperature' ? 'Temperature (°C)' : p, cells: Array.from({ length: rows }, (_, i) => (i < d.process[p].length ? String(d.process[p][i]) : '')) })));
  return { id: 'mixture_process_design', cols, roles: cols.map(() => ({ role: 'none' })), sheet: Object.assign({}, LONG), comps: mn.map(m => names[m]), process: cols.slice(3).map(c => c.name) };
}
export function mpfSheet(key = 'quad_main_one') {
  const d = D.mixture_process_fit[key], names = { A: 'Water', B: 'Oil', C: 'Salt' }, zn = Object.keys(d.z);
  const cols = ['A', 'B', 'C'].map(n => ({ name: names[n], cells: d.x[n].map(String) })).concat(zn.map(n => ({ name: n === 'Z1' ? 'Temperature' : 'Time', cells: d.z[n].map(String) })), [{ name: 'Yield (g)', cells: d.y.map(String) }]);
  const roles = cols.map((_, i) => (i === cols.length - 1 ? { role: 'measure', unit: 'g' } : { role: 'none' }));
  return { id: 'mixture_process_fit', cols, roles, sheet: Object.assign({}, LONG), comps: ['Water', 'Oil', 'Salt'], process: zn.map(n => (n === 'Z1' ? 'Temperature' : 'Time')), model: d.mixtureModel, pmodel: d.processModel, key };
}
export const DYN_RESPONSES = ['Result 1', 'Result 2', 'Result 3', 'Result 4'];
export function dynSheet(key = 'l9_zero_point') {
  const d = D.dynamic_taguchi[key], fn = Object.keys(d.factors), names = { A: 'Pressure', B: 'Speed', C: 'Feed', D: 'Supplier' };
  const cols = fn.map(n => ({ name: names[n], cells: d.factors[n].map(String) })).concat(DYN_RESPONSES.map((n, i) => ({ name: n, cells: d.y.map(r => String(r[i])) })));
  return { id: 'dynamic_taguchi', cols, roles: cols.map(() => ({ role: 'none' })), sheet: Object.assign({}, LONG), factors: fn.map(n => names[n]), responses: DYN_RESPONSES.slice(), signals: d.signal.join(', '), model: d.model, key };
}
