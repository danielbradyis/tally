// Data for the screens of job stats-g3-s3 (10 Dec 2026): one sheet per design, each from the engine's own reference files (NumPy, SciPy and
// statsmodels; Cornell 2002 Table 2.3), so the node and page tests are held against the referenced numbers, never the engine's output.
//   cornell  3.14 Scheffe quadratic mixture model, three components (Cornell 2002 Table 2.3, the yarn elongation data): engine/results/test/refs-sb15.json
//            cornell; its Cox response trace: refs-sb18.json traceCox (the same data as data-sb18.json yarn)
//   robust   3.14 robust parameter design, 3 control factors in 8 runs, 4 results each: refs-sb15.json robust
//   dopt     3.21 D-optimal, two factors at 3 settings, quadratic model, 8 runs: refs-sb15.json dopt[2] (the exhaustive optimum of log det X'X);
//            A, I and G on the same candidates: refs-sb18.json opt q2n8 (engine-answers-sb18.json gives the same input); the I value is the
//            region I-criterion since fix round 1: refs-g3s3-ivalue.json sb18 q2n8 (the A and G designs' I; the I design's exhaustive optimum)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const S15 = json('../engine/results/test/refs-sb15.json'), S18 = json('../engine/results/test/refs-sb18.json'), IV = json('../engine/results/test/refs-g3s3-ivalue.json');
const regionI = c => { const q = IV.sb18.find(o => o.name === 'q2n8' && o.criterion === c); return c === 'I' ? q.exhaustiveOptimum : q.I; };
/* the I design's A, G and D are not referenced (its rows changed with the region criterion): null, and its I value is the exhaustive optimum */
export const REF = { cornell: S15.cornell, trace: S18.traceCox, robust: S15.robust, dopt: S15.dopt[2], ivalue: IV,
  opt: Object.fromEntries(S18.opt.filter(o => o.name === 'q2n8').map(o => [o.criterion, o.criterion === 'I' ? { I: regionI('I'), A: null, G: null, dEff: null } : Object.assign({}, o, { I: regionI(o.criterion) })])) };
const LONG = { layout: 'long', differs: 'given', together: false };
/* three components of a yarn, as shares of 1 (pct: as percentages), a run code and the measurement */
export const COMPONENTS = ['Polyethylene', 'Polystyrene', 'Polypropylene'];
export function mixSheet({ pct = false, badRow = -1 } = {}) {
  const x = REF.cornell.x, keys = ['A', 'B', 'C'], n = REF.cornell.y.length, codes = Array.from({ length: n }, (_, i) => 'R' + String(i + 1).padStart(2, '0'));
  const cell = (k, i) => { let v = x[k][i]; if (i === badRow && k === 'A') v = v * 0.9; return String(pct ? Number((v * 100).toPrecision(12)) : v); };
  const cols = [{ name: 'Run', cells: codes }].concat(COMPONENTS.map((name, j) => ({ name, cells: Array.from({ length: n }, (_, i) => cell(keys[j], i)) })), [{ name: 'Elongation (mm)', cells: REF.cornell.y.map(String) }]);
  const roles = [{ role: 'id' }].concat(COMPONENTS.map(() => ({ role: 'none' })), [{ role: 'measure', unit: 'mm' }]);
  return { id: 'mixture_fit', cols, roles, sheet: Object.assign({}, LONG), factors: COMPONENTS.slice(), measure: 'Elongation' };
}
/* the control factors in their columns, then the four results of each run; no measurement column is labelled */
export const RPD_FACTORS = ['Temperature', 'Time', 'Speed'], RPD_RESULTS = ['Strength 1', 'Strength 2', 'Strength 3', 'Strength 4'];
export function robustSheet({ only = 4 } = {}) {
  const f = REF.robust.factors, keys = ['temp', 'time', 'speed'];
  const cols = RPD_FACTORS.map((name, j) => ({ name, cells: f[keys[j]].map(String) })).concat(RPD_RESULTS.slice(0, only).map((name, k) => ({ name, cells: REF.robust.y.map(r => String(r[k])) })));
  return { id: 'robust_parameter_design', cols, roles: cols.map(() => ({ role: 'none' })), sheet: Object.assign({}, LONG), factors: RPD_FACTORS.slice(), responses: RPD_RESULTS.slice(0, only) };
}
/* each factor's settings listed down its own column (-1, 0, 1 once coded); no measurement column */
export const OPT_FACTORS = ['Temperature (°C)', 'Time (h)'];
export function optSheet() {
  const cols = [{ name: OPT_FACTORS[0], cells: ['20', '30', '40'] }, { name: OPT_FACTORS[1], cells: ['1', '2', '3'] }];
  return { id: 'd_optimal_design', cols, roles: cols.map(() => ({ role: 'none' })), sheet: Object.assign({}, LONG), factors: OPT_FACTORS.slice() };
}
/* four significant figures, a real minus sign: as families/mixture.js writes every number */
export const sig = (v, k = 4) => { if (!Number.isFinite(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace('-', '−'); };
