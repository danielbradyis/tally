// The adversarial invariant suite: shared parts (environment, seeded generators, mutations, an independent counting model, runners).
// Everything here is deterministic: every random choice comes from mulberry32 with a fixed seed, printed in each failure message.
// MIT License, Copyright (c) 2026 Daniel Brady.
import path from 'node:path';
import { createRequire } from 'node:module';
import { load } from '../../engine/results/index.mjs';
import { reportContext, WEB } from '../result-registry-render.mjs';

const require = createRequire(import.meta.url);
globalThis.TALLY_T = globalThis.TALLY_T || { tr: s => s };
export { WEB };
export const H = require(path.join(WEB, 'handover.js'));
export const F = (() => {
  const fs = require('node:fs'), dir = path.join(WEB, 'families'), R = require(path.join(dir, 'registry.js'));
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js') && x !== 'registry.js').sort()) require(path.join(dir, f));
  return R;
})();
export const A = await load();

/* ---------------- seeded numbers ---------------- */
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const seedOf = (...parts) => { let h = 2166136261; for (const c of parts.join('|')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const rint = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
export const pick = (rng, xs) => xs[Math.floor(rng() * xs.length)];
export const gauss = rng => { let u = 0, v = 0; while (u === 0) u = rng(); while (v === 0) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
export const clone = x => JSON.parse(JSON.stringify(x));

/* ---------------- cell reading (the suite's own, independent of handover.js) ---------------- */
const MISS = /^\s*(na|n\/a|#n\/a|nd|n\.d\.|blq|bloq|nan|null|missing|lod|loq|<\s*lod|<\s*loq|<\s*\d+(?:[.,]\d+)?|\.|-|—|–)\s*$/i;
export const isBlank = v => v === undefined || v === null || String(v).trim() === '' || MISS.test(String(v));
export const isRaw = v => v === undefined || v === null || String(v).trim() === '';
const NUMRE = /^\s*[-+]?(\d+([.,]\d*)?|[.,]\d+)(e[-+]?\d+)?\s*$/i, YN = /^\s*(yes|no|y|n|1|0|true|false)\s*$/i;
export const isNum = v => !isBlank(v) && NUMRE.test(String(v));
export const isYN = v => !isBlank(v) && YN.test(String(v));
export const norm = v => String(v == null ? '' : v).normalize('NFC').trim().replace(/\s+/g, ' ');

/* ---------------- scenarios ----------------
   sc = { id, chosen, cols: [{ name, cells }], roles: [role or { role, ... }], sheet, marks: [{ row, col, text }], order, outcomes: [column indexes],
          idx: { id, group, holder, measures, extra }, model, valueKind: 'num' | 'yn', subj, notes } */
export const GN = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
const f2 = (v, d = 2) => v.toFixed(d);
const roleOf = r => (typeof r === 'string' ? r : r.role);
export function labelsOf(sc) { return { cols: sc.roles.map(r => (typeof r === 'string' ? { role: r } : Object.assign({}, r))), sheet: Object.assign({ layout: 'long', together: false }, sc.sheet, { left: sc.marks.map(m => ({ row: m.row, col: m.col, why: 'left_out', text: m.text })) }) }; }
export const nRows = sc => Math.max(0, ...sc.cols.map(c => c.cells.length));
const base = (o) => Object.assign({ marks: [], notes: [], valueKind: 'num', subj: ['mouse', 'mice'] }, o);
function valuesFor(rng, n, mean, sd, dec = 2) { return Array.from({ length: n }, () => f2(mean + sd * gauss(rng), dec)); }
function sizesOf(o, k, dflt = 6) { return o.sizes ? o.sizes.slice(0, k).concat(Array(Math.max(0, k - o.sizes.length)).fill(o.sizes[o.sizes.length - 1])) : Array(k).fill(o.n === undefined ? dflt : o.n); }

/* independent groups, long: ID, Group, outcome(s) */
function groupsLong(id, k) {
  return (rng, o = {}) => {
    const sizes = sizesOf(o, k), outs = o.outcomes || 1, ids = [], grp = [], vals = Array.from({ length: outs }, () => []);
    sizes.forEach((n, g) => { for (let i = 0; i < n; i++) { ids.push('M' + String(ids.length + 1).padStart(2, '0')); grp.push(GN[g]); for (let q = 0; q < outs; q++) vals[q].push(valuesFor(rng, 1, (q ? 5 : 20) + (q ? 1 : 3) * g, q ? 0.8 : 1.5)[0]); } });
    const names = ['Weight (g)', 'Length (cm)', 'Girth (mm)'];
    return base({ id, chosen: { id, factors: 'one' }, cols: [{ name: 'Mouse', cells: ids }, { name: 'Group', cells: grp }, ...vals.map((v, q) => ({ name: names[q], cells: v }))],
      roles: ['id', 'given', ...vals.map(() => 'measure')], sheet: { layout: 'long', together: false }, order: GN.slice(0, k), idx: { id: 0, group: 1, holder: -1, measures: vals.map((_, q) => 2 + q) }, model: 'rows', kind: 'groups', k });
  };
}
/* the same groups, one column each side by side (apart) */
export function toApart(sc) {
  const j = sc.idx.measures[0], names = sc.order, cols = names.map(n => ({ name: n, cells: sc.cols[j].cells.filter((_, r) => norm(sc.cols[sc.idx.group].cells[r]) === n) }));
  return Object.assign(clone(sc), { cols, roles: names.map(() => 'measure'), sheet: { layout: 'wide', differs: 'given', together: false }, marks: [], idx: { id: -1, group: -1, holder: -1, measures: names.map((_, i) => i) }, model: 'apart', outcomes0: undefined });
}
/* cages: the unit is the cage (several larvae to a cage, unequal sizes) */
function nested(id) {
  return (rng, o = {}) => {
    const k = 2, ids = [], grp = [], cage = [], val = [], cageCount = o.cages || [4, 5];
    for (let g = 0; g < k; g++) for (let c = 0; c < cageCount[g]; c++) { const size = o.cageSize ? o.cageSize : rint(rng, 1, 6); for (let i = 0; i < size; i++) { ids.push('L' + (ids.length + 1)); grp.push(GN[g]); cage.push(GN[g] + 'C' + (c + 1)); val.push(f2(100 + 12 * g + 3 * c + 4 * gauss(rng), 1)); } }
    return base({ id, chosen: { id, factors: 'one' }, cols: [{ name: 'Larva', cells: ids }, { name: 'Diet', cells: grp }, { name: 'Cage', cells: cage }, { name: 'Mass (mg)', cells: val }], roles: ['id', 'given', 'holder', 'measure'],
      sheet: { layout: 'long', together: true, reached: 'holder' }, order: GN.slice(0, k), idx: { id: 0, group: 1, holder: 2, measures: [3] }, model: 'holder', keyCol: 2, kind: 'groups', k, subj: ['larva', 'larvae'] });
  };
}
/* technical replicates: 72 IDs x 3 wells, the ID the unit */
function replicates(id) {
  return (rng, o = {}) => {
    const k = 3, per = o.ids || 24, wells = o.wells || 3, ids = [], grp = [], val = [];
    for (let g = 0; g < k; g++) for (let i = 0; i < per; i++) { const m = 50 + 6 * g + 5 * gauss(rng); for (let w = 0; w < wells; w++) { ids.push('S' + String(g * per + i + 1).padStart(3, '0')); grp.push(GN[g]); val.push(f2(m + gauss(rng), 2)); } }
    return base({ id, chosen: { id, factors: 'one' }, cols: [{ name: 'Sample', cells: ids }, { name: 'Group', cells: grp }, { name: 'Signal (RFU)', cells: val }], roles: ['id', 'given', 'measure'],
      sheet: { layout: 'long', together: false, readings: 'several' }, order: GN.slice(0, k), idx: { id: 0, group: 1, holder: -1, measures: [2] }, model: 'holder', keyCol: 0, kind: 'groups', k, subj: ['sample', 'samples'] });
  };
}
/* one column against a value */
function oneSample(id) {
  return (rng, o = {}) => {
    const n = o.n === undefined ? 10 : o.n, ids = Array.from({ length: n }, (_, i) => 'M' + String(i + 1).padStart(2, '0'));
    return base({ id, chosen: { id, factors: 'one', k: 1, fixed: 25, name: id }, cols: [{ name: 'Mouse', cells: ids }, { name: 'Weight (g)', cells: valuesFor(rng, n, 26, 2) }], roles: ['id', 'measure'],
      sheet: { layout: 'long', together: false }, order: ['Weight (g)'], idx: { id: 0, group: -1, holder: -1, measures: [1] }, model: 'rows', kind: 'one', k: 1 });
  };
}
/* paired or repeated, wide: ID then one column per condition */
function pairedWide(id, conds, o2 = {}) {
  return (rng, o = {}) => {
    const n = o.n === undefined ? 12 : o.n, ids = Array.from({ length: n }, (_, i) => 'M' + String(i + 1).padStart(2, '0')), base0 = Array.from({ length: n }, () => 10 + 2 * gauss(rng));
    const cols = [{ name: 'Mouse', cells: ids }, ...conds.map((c, q) => ({ name: c, cells: base0.map(b => (o2.yn ? (rng() < 0.4 + 0.2 * q ? 'yes' : 'no') : f2(b + 1.5 * q + gauss(rng), 2))) }))];
    return base({ id, chosen: Object.assign({ id, factors: 'one' }, o2.chosen), cols, roles: ['id', ...conds.map(() => (o2.yn ? { role: 'measure', sort: 'yesno' } : 'measure'))],
      sheet: { layout: 'wide', paired: true, together: false }, order: conds.slice(), idx: { id: 0, group: -1, holder: -1, measures: conds.map((_, q) => 1 + q) }, model: 'pairedwide', kind: 'paired', k: conds.length, valueKind: o2.yn ? 'yn' : 'num' });
  };
}
/* two measurements of each unit (a correlation) */
function aligned(id, o2 = {}) {
  return (rng, o = {}) => {
    const n = o.n === undefined ? 14 : o.n, ids = Array.from({ length: n }, (_, i) => 'M' + String(i + 1).padStart(2, '0')), x = Array.from({ length: n }, () => 10 + 3 * gauss(rng));
    return base({ id, chosen: Object.assign({ id, factors: 'one' }, o2.chosen), cols: [{ name: 'Mouse', cells: ids }, { name: 'Dose (mg)', cells: x.map(v => f2(v, 2)) }, { name: 'Weight (g)', cells: x.map(v => f2(20 + 0.8 * v + 2 * gauss(rng), 2)) }],
      roles: ['id', 'measure', 'measure'], sheet: { layout: 'long', differs: 'what', together: false }, order: [], idx: { id: 0, group: -1, holder: -1, measures: [1, 2] }, model: 'pairedwide', kind: 'variables', k: 2 });
  };
}
/* mixed between-within: ID, sex, day, weight (long, each ID on every day) */
function mixed(id) {
  return (rng, o = {}) => {
    const n = o.n === undefined ? 8 : o.n, days = 4, ids = [], sex = [], day = [], val = [];
    for (let g = 0; g < 2; g++) for (let i = 0; i < n; i++) { const m = 30 + 4 * g + 2 * gauss(rng); for (let d = 0; d < days; d++) { ids.push('S' + String(g * n + i + 1).padStart(2, '0')); sex.push(g ? 'Male' : 'Female'); day.push('Day ' + (d + 1)); val.push(f2(m + 2 * d + gauss(rng), 1)); } }
    return base({ id, chosen: { id, factors: 'one', k: 2 }, cols: [{ name: 'Mouse', cells: ids }, { name: 'Sex', cells: sex }, { name: 'Day', cells: day }, { name: 'Weight (mg)', cells: val }], roles: ['id', 'kind', 'date', 'measure'],
      sheet: { layout: 'long', readings: 'one', together: false }, order: ['Female', 'Male'], idx: { id: 0, group: 1, holder: -1, measures: [3], extra: [2] }, model: 'longrep', days, kind: 'repeated', k: 2 });
  };
}
/* two factors */
function twoWay(id) {
  return (rng, o = {}) => {
    const n = o.n === undefined ? 5 : o.n, ids = [], a = [], b = [], val = [];
    for (let g = 0; g < 2; g++) for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) { ids.push('M' + String(ids.length + 1).padStart(2, '0')); a.push(g ? 'Drug' : 'Control'); b.push(s ? 'Male' : 'Female'); val.push(f2(25 + 3 * g + 2 * s + 1.2 * g * s + 1.5 * gauss(rng), 2)); }
    return base({ id, chosen: { id, factors: 'two' }, cols: [{ name: 'Mouse', cells: ids }, { name: 'Group', cells: a }, { name: 'Sex', cells: b }, { name: 'Mass (g)', cells: val }], roles: ['id', 'given', 'kind', 'measure'],
      sheet: { layout: 'long', together: false }, order: ['Control', 'Drug'], idx: { id: 0, group: 1, holder: -1, measures: [3], extra: [2] }, model: 'rows', kind: 'factors', k: 2 });
  };
}
/* a table: group and a yes or no answer */
function tableYN(id) {
  return (rng, o = {}) => {
    const sizes = sizesOf(o, 2, 12), ids = [], grp = [], val = [];
    sizes.forEach((n, g) => { for (let i = 0; i < n; i++) { ids.push('E' + String(ids.length + 1).padStart(2, '0')); grp.push(GN[g]); val.push(rng() < (g ? 0.7 : 0.3) ? 'yes' : 'no'); } });
    return base({ id, chosen: { id }, cols: [{ name: 'Egg', cells: ids }, { name: 'Clutch', cells: grp }, { name: 'Hatched', cells: val }], roles: ['id', 'given', { role: 'measure', sort: 'yesno' }],
      sheet: { layout: 'long', together: false }, order: ['A', 'B'], idx: { id: 0, group: 1, holder: -1, measures: [2] }, model: 'rows', kind: 'table', k: 2, valueKind: 'yn', subj: ['egg', 'eggs'] });
  };
}
/* survival: ID, group, time, event */
function survival(id) {
  return (rng, o = {}) => {
    const sizes = sizesOf(o, 2, 12), ids = [], grp = [], time = [], ev = [];
    sizes.forEach((n, g) => { for (let i = 0; i < n; i++) { ids.push('S' + String(ids.length + 1).padStart(2, '0')); grp.push(GN[g]); time.push(String(1 + Math.floor(-Math.log(1 - rng()) * (g ? 8 : 14)))); ev.push(rng() < 0.7 ? 'yes' : 'no'); } });
    return base({ id, chosen: { id, factors: 'one' }, cols: [{ name: 'Patient', cells: ids }, { name: 'Treatment', cells: grp }, { name: 'Remission (weeks)', cells: time }, { name: 'Relapsed', cells: ev }], roles: ['id', 'given', { role: 'measure', sort: 'time' }, 'event'],
      sheet: { layout: 'long', differs: 'what', together: false }, order: ['A', 'B'], idx: { id: 0, group: 1, holder: -1, measures: [2], extra: [3] }, model: 'rows', kind: 'variables', k: 2, subj: ['patient', 'patients'], strictCells: true });
  };
}
/* a four-parameter curve: ID, dose, response */
function curve(id) {
  return (rng, o = {}) => {
    const doses = [0.1, 0.3, 1, 3, 10, 30, 100], reps = o.reps || 2, ids = [], dose = [], val = [];
    for (const d of doses) for (let r = 0; r < reps; r++) { ids.push('W' + String(ids.length + 1).padStart(2, '0')); dose.push(String(d)); val.push(f2(2 + 52 * Math.pow(d, 1.2) / (Math.pow(d, 1.2) + Math.pow(12, 1.2)) + 1.2 * gauss(rng), 1)); }
    return base({ id, chosen: { id, factors: 'one' }, cols: [{ name: 'Well', cells: ids }, { name: 'Dose (nM)', cells: dose }, { name: 'Response (%)', cells: val }], roles: ['id', 'given', 'measure'],
      sheet: { layout: 'long', differs: 'what', together: false }, order: [], idx: { id: 0, group: 1, holder: -1, measures: [2] }, model: 'rows', kind: 'variables', k: 2 });
  };
}
function regression(id) {
  return (rng, o = {}) => {
    const n = o.n === undefined ? 14 : o.n, ids = Array.from({ length: n }, (_, i) => 'M' + String(i + 1).padStart(2, '0')), x = Array.from({ length: n }, () => 10 + 3 * gauss(rng));
    return base({ id, chosen: { id, factors: 'one', k: 1, modelPredictors: ['Dose (mg)'] }, cols: [{ name: 'Mouse', cells: ids }, { name: 'Weight (g)', cells: x.map(v => f2(20 + 0.8 * v + 2 * gauss(rng), 2)) }, { name: 'Dose (mg)', cells: x.map(v => f2(v, 2)) }],
      roles: ['id', 'measure', 'none'], sheet: { layout: 'long', differs: 'what', together: false }, order: [], idx: { id: 0, group: -1, holder: -1, measures: [1], extra: [2] }, reads: [2], model: 'rows', kind: 'variables', k: 1 });
  };
}

/* Tier 1: the named tests (the one-sample t-test id is `onesample`) */
export const TIER1 = {
  welch: groupsLong('welch', 2), mannwhitney: groupsLong('mannwhitney', 2), welchanova: groupsLong('welchanova', 3), kruskal: groupsLong('kruskal', 3),
  nested: nested('welch'), replicates: replicates('welchanova'), onesample: oneSample('onesample'),
  pairedt: pairedWide('pairedt', ['Before', 'After']), wilcoxon: pairedWide('wilcoxon', ['Before', 'After']),
  rmanova: pairedWide('rmanova', ['Day 1', 'Day 2', 'Day 3']), friedman: pairedWide('friedman', ['Day 1', 'Day 2', 'Day 3']), mixedanova: mixed('mixedanova'), twoway: twoWay('twoway'),
  pearson: aligned('pearson'), spearman: aligned('spearman'), regression: regression('regression'),
  fisher: tableYN('fisher'), chisq: tableYN('chisq'), mcnemar: pairedWide('mcnemar', ['Morning', 'Evening'], { yn: true, chosen: {} }),
  kaplanmeier: survival('kaplanmeier'), fourpl: curve('fourpl'),
};
/* the other families, by input kind: a generic shape for Tiers 2 and 3 */
export function generic(id, kind, rng, o = {}) {
  const t = F.test(id);
  const mk = { groups: () => groupsLong(id, o.k || 3)(rng, o), paired: () => pairedWide(id, ['Before', 'After'])(rng, o), repeated: () => pairedWide(id, ['Day 1', 'Day 2', 'Day 3'])(rng, o), factors: () => twoWay(id)(rng, o),
    one: () => oneSample(id)(rng, o), table: () => tableYN(id)(rng, o), variables: () => aligned(id)(rng, o) }[kind || (t && t.input && t.input.kind) || 'groups'];
  const sc = mk();
  sc.id = id; sc.chosen = Object.assign({}, sc.chosen, { id, name: id });
  return sc;
}

/* ---------------- mutations ---------------- */
const SIZE_SETS = [[0, 5], [1, 5], [2, 6], [3, 3], [5, 5], [40, 40], [3, 11, 7], [2, 2, 2]];
export function setCell(sc, r, j, v) { while (sc.cols[j].cells.length <= r) sc.cols[j].cells.push(''); sc.cols[j].cells[r] = v; }
function validRows(sc) {
  const rows = []; for (let r = 0; r < nRows(sc); r++) { const m = sc.idx.measures; if (m.every(j => !isBlank(sc.cols[j].cells[r]))) rows.push(r); } return rows;
}
const mark = (sc, r, j, text = 'failed QC') => { sc.marks.push({ row: r, col: j, text }); };
export const EXCLUSIONS = ['markMeasure', 'markGroup', 'markId', 'markHolder', 'markRow', 'blankAndManualDifferent', 'blankAndManualSame'];
export function applyExclusion(sc, name, rng) {
  const out = clone(sc), rows = validRows(out), n = rows.length;
  if (!n) return out;
  const r = rows[rint(rng, 0, n - 1)], r2 = rows[(rows.indexOf(r) + 1 + rint(rng, 0, Math.max(0, n - 2))) % n] , I = out.idx, mj = pick(rng, I.measures);
  const labelled = out.cols.map((_, j) => j).filter(j => !I.measures.includes(j));
  switch (name) {
    case 'markMeasure': mark(out, r, mj); break;
    case 'markGroup': if (I.group < 0) return null; mark(out, r, I.group); break;
    case 'markId': if (I.id < 0) return null; mark(out, r, I.id); break;
    case 'markHolder': if (I.holder < 0) return null; mark(out, r, I.holder); break;
    case 'markRow': out.cols.forEach((_, j) => mark(out, r, j)); break;
    case 'blankAndManualDifferent': setCell(out, r, mj, ''); mark(out, r2, mj); break;
    case 'blankAndManualSame': setCell(out, r, mj, ''); mark(out, r, mj); break;
    default: throw new Error('no such exclusion ' + name);
  }
  out.mutation = name; out.markedRow = r; out.markedRow2 = r2;
  return out;
}
/* a pure data change that must not change any count: tokens for missing, European decimals, spaces, awkward IDs */
export function dataMutation(sc, name, rng) {
  const out = clone(sc), I = out.idx, rows = nRows(out);
  const each = (cols, fn) => { for (const j of cols) out.cols[j].cells = out.cols[j].cells.map((v, r) => fn(String(v), r, j)); };
  switch (name) {
    case 'euro': if (out.valueKind !== 'num') return null; each(I.measures, v => v.replace('.', ',')); break;
    case 'euroSmall': if (out.valueKind !== 'num') return null; each(I.measures, v => (isNum(v) ? (Number(v) / 8).toFixed(3).replace('.', ',') : v)); out.small = true; break;
    case 'spaces': each(I.measures, v => (v === '' ? v : '  ' + v + ' ')); each([I.group, I.holder].filter(j => j >= 0), v => ' ' + v + '  '); break;
    case 'awkwardIds': { if (I.id < 0 || out.model === 'holder' && I.id === out.keyCol && false) return null; const seen = new Map(); each([I.id], v => { if (!seen.has(v)) seen.set(v, ['SEPT9', '007', '08', '1E3', '0x1F', 'Mar-2', 'Jun 12', 'ID 7', 'a b', '00'][seen.size % 10] + '#' + seen.size); return seen.get(v); }); break; }
    case 'constant': { if (out.valueKind === 'yn') { for (const j of I.measures) out.cols[j].cells = out.cols[j].cells.map((v, r) => (r % 2 ? v : 'no')); break; } for (const j of I.measures) { const v = out.cols[j].cells.find(isNum) || '5.00'; out.cols[j].cells = out.cols[j].cells.map((x, r) => (r % 2 === 0 || I.group < 0 ? v : x)); } break; }
    case 'allConstant': for (const j of I.measures) out.cols[j].cells = out.cols[j].cells.map(() => (out.valueKind === 'yn' ? 'yes' : '7.50')); break;
    case 'ties': if (out.valueKind !== 'num') return null; each(I.measures, v => (isNum(v) ? String(Math.round(Number(v.replace(',', '.')) / 2) * 2) : v)); break;
    case 'outlier': if (out.valueKind !== 'num') return null; for (const j of I.measures) { const r = out.cols[j].cells.findIndex(isNum); if (r >= 0) out.cols[j].cells[r] = String(Number(out.cols[j].cells[r].replace(',', '.')) * 100); } break;
    case 'zeroCells': for (const j of I.measures) out.cols[j].cells = out.cols[j].cells.map((v, r) => (out.valueKind === 'yn' ? (I.group >= 0 ? (norm(out.cols[I.group].cells[r]) === out.order[0] ? 'no' : v) : 'no') : v)); break;
    case 'zeroEvents': if (I.extra && I.extra.length) { const e = I.extra[0]; out.cols[e].cells = out.cols[e].cells.map(() => 'no'); } else return null; break;
    case 'tokens': { const T = ['NA', '<LOD', 'ND']; let q = 0; for (const j of I.measures) for (let r = 0; r < out.cols[j].cells.length; r += 5) out.cols[j].cells[r] = T[q++ % 3]; break; }
    case 'whitespaceBlank': for (const j of I.measures) for (let r = 2; r < out.cols[j].cells.length; r += 6) out.cols[j].cells[r] = '   '; break;
    default: throw new Error('no such data mutation ' + name);
  }
  out.mutation = name; return out;
}
/* fuzz: random blanks, tokens, marks and size changes */
export function fuzz(sc, rng) {
  const out = clone(sc), n = nRows(out), I = out.idx, kinds = ['blank', 'NA', '<LOD', 'ND', 'mark', 'markOther', 'blankGroup', 'blankId', 'blankHolder', 'outlier', 'constant', 'ties', 'zeroRow'];
  const steps = rint(rng, 1, 4), said = [];
  for (let s = 0; s < steps && n; s++) {
    const kind = pick(rng, kinds), r = rint(rng, 0, n - 1), mj = pick(rng, I.measures);
    said.push(kind + '@' + r);
    if (kind === 'blank') setCell(out, r, mj, '');
    else if (kind === 'NA' || kind === '<LOD' || kind === 'ND') setCell(out, r, mj, out.valueKind === 'yn' || out.strictCells ? '' : kind);
    else if (kind === 'mark') mark(out, r, mj);
    else if (kind === 'markOther') mark(out, r, rint(rng, 0, out.cols.length - 1));
    else if (kind === 'blankGroup' && I.group >= 0) setCell(out, r, I.group, '');
    else if (kind === 'blankId' && I.id >= 0) setCell(out, r, I.id, '');
    else if (kind === 'blankHolder' && I.holder >= 0) setCell(out, r, I.holder, '');
    else if (kind === 'outlier' && out.valueKind === 'num' && isNum(out.cols[mj].cells[r])) setCell(out, r, mj, String(Number(String(out.cols[mj].cells[r]).replace(',', '.')) * 100));
    else if (kind === 'constant' && out.valueKind === 'num') { const v = out.cols[mj].cells.find(isNum) || '5.00'; out.cols[mj].cells = out.cols[mj].cells.map((x, q) => (q % 2 === 0 ? v : x)); }
    else if (kind === 'ties' && out.valueKind === 'num') out.cols[mj].cells = out.cols[mj].cells.map(x => (isNum(x) ? String(Math.round(Number(String(x).replace(',', '.')))) : x));
    else if (kind === 'zeroRow' && out.valueKind === 'num') setCell(out, r, mj, '0');
  }
  out.mutation = 'fuzz[' + said.join(',') + ']';
  return out;
}

/* ---------------- the independent counting model: what the ledger must say ----------------
   returns { entered, analysed } for the measure columns `ms` (an outcome, or every column of a within design) */
export function expectedCounts(sc, ms) {
  const I = sc.idx, N = nRows(sc), cell = (j, r) => (j >= 0 && sc.cols[j] ? sc.cols[j].cells[r] : undefined);
  const labelled = sc.roles.map((r, j) => (roleOf(r) !== 'none' && roleOf(r) !== 'measure' || (sc.reads || []).includes(j) ? j : -1)).filter(j => j >= 0);
  const doors = ['rows', 'holder'].includes(sc.model) && sc.kind === 'groups';
  const active = new Set(doors ? [I.group, I.id, I.holder].filter(j => j >= 0) : labelled);
  const marked = (r, cols) => sc.marks.some(m => m.row === r && (cols.includes(m.col) || active.has(m.col)));
  const okv = v => (sc.valueKind === 'yn' ? isYN(v) : isNum(v));
  if (sc.model === 'apart') {
    let e = 0, a = 0;
    for (const j of ms) for (let r = 0; r < N; r++) { const m = sc.marks.some(x => x.row === r && x.col === j), v = cell(j, r); if (isRaw(v) && !m) continue; e++; if (!m && okv(v)) a++; }
    return { entered: e, analysed: a };
  }
  if (sc.model === 'pairedwide') {
    let e = 0, a = 0;
    for (let r = 0; r < N; r++) {
      const vals = ms.map(j => cell(j, r)), m = marked(r, ms), idb = I.id >= 0 && isRaw(cell(I.id, r));
      if (vals.every(isRaw) && idb && !m) continue;
      e++;
      /* a side-by-side paired sheet: the row is the unit and the pair is the row, so an ID is a label only; a row with a blank ID and a full pair is analysed
         (handover.js pairedFamily; decided 16 Dec 2026, recorded in the ledger contract) */
      /* two variables of one unit on a long sheet (correlation, agreement): the ID is the unit, so a row with a blank ID is left out (handover.js rule 5a) */
      if (!m && (sc.sheet.layout === 'wide' || !idb) && vals.every(okv)) a++;
    }
    return { entered: e, analysed: a };
  }
  const j0 = ms[0], units = new Map();
  for (let r = 0; r < N; r++) {
    const v = cell(j0, r), m = marked(r, [j0]), named = [I.group, I.id, I.holder].some(j => j >= 0 && !isRaw(cell(j, r)));
    if (isRaw(v) && !named && !m) continue;
    const gb = I.group >= 0 && isRaw(cell(I.group, r)), ib = I.id >= 0 && isRaw(cell(I.id, r)) && !isRaw(v), hb = I.holder >= 0 && isRaw(cell(I.holder, r));
    const good = !m && !gb && !ib && !hb && okv(v) && (sc.model !== 'rows' || true);
    let key = 'row:' + r;
    if ((sc.model === 'holder' || sc.model === 'longrep') && sc.model !== 'rows') { const kc = sc.model === 'longrep' ? I.id : sc.keyCol; if (!isRaw(cell(kc, r))) key = norm(cell(kc, r)); }
    if (!units.has(key)) units.set(key, []); units.get(key).push(good);
  }
  let a = 0;
  for (const g of units.values()) if (sc.model === 'longrep' ? g.length === sc.days && g.every(Boolean) : g.some(Boolean)) a++;
  return { entered: units.size, analysed: a };
}

/* ---------------- running ---------------- */
export function buildOpts(sc, measureName) { const o = { order: sc.order.slice() }; if (measureName) o.measure = measureName; return o; }
/* the hand-over alone, one run per outcome (the hand-over reads one measure at a time); wide and aligned designs read every column at once */
export function runLedgers(sc) {
  const labels = labelsOf(sc), many = sc.model === 'pairedwide' || sc.model === 'apart', names = many ? [null] : sc.idx.measures.map(j => sc.cols[j].name), out = [];
  for (const nm of names) {
    let b; try { b = H.build({ cols: clone(sc.cols), labels, chosen: Object.assign({}, sc.chosen), options: buildOpts(sc, nm) }); } catch (e) { out.push({ name: nm, threw: String(e && e.stack || e) }); continue; }
    out.push({ name: nm, ms: many ? sc.idx.measures : [sc.idx.measures[names.indexOf(nm)]], b });
  }
  return out;
}
let rctxCache = null;
export function env() { return rctxCache || (rctxCache = reportContext(WEB)); }
export function reportX(rctx, sc) {
  const X = Object.assign({}, rctx.TallySheet);
  X.mark = (tb, r, j) => { const m = sc.marks.find(q => q.row === r && q.col === j); return m ? { kind: 'out', text: m.text } : null; };
  X.decimals = () => 2;
  return X;
}
const HOLD = { id: 'ID', given: 'Group', kind: 'Group', measure: 'Measurement', holder: 'Group', date: 'Group', event: 'Measurement' };
export async function runReport(sc, o = {}) {
  const rctx = env(), labels = labelsOf(sc), nr = nRows(sc);
  const t = { rows: nr, cols: sc.cols.map(c => ({ name: c.name, cells: Array.from({ length: nr }, (_, r) => (c.cells[r] === undefined ? '' : c.cells[r])) })), meta: { cols: sc.roles.map(r => ({ holds: HOLD[roleOf(r)] || '' })) } };
  rctx.TallyHandover = Object.assign({}, rctx.TallyHandover, { forSheet: () => labels });
  rctx.TallyPlan = { subj: () => ({ one: sc.subj[0], many: sc.subj[1] }), analysis: () => null };
  const p = { id: 'p', name: 'P', plan: { answers: Object.assign({ org: sc.subj[0] === 'larva' ? 'silkworm' : 'mouse', groups: sc.kind === 'one' ? [] : sc.order.slice() }, o.measure ? { measure: o.measure } : {}, sc.chosen.fixed !== undefined || sc.chosen.modelPredictors ? { flow: { choice: Object.assign({}, sc.chosen) } } : {}), sealed: null }, result: { ok: true, planned: { id: sc.id, test: sc.id, control: '' }, primary: { test: sc.id, result: { ok: true } } } };
  const X = reportX(rctx, sc);
  const c = await rctx.TallyReport.compute(t, p, A, rctx.TallyEngineAdapter, X);
  if (c.reason) return { refused: true, reason: String(c.reason), p, t };
  const W = rctx.TallyReportWriter, report = W.report(c.plan, c.results, c.data), si = W.si(c.plan, c.results, c.data), ar = W.arrive(c.plan, c.results, c.data);
  const d = { inputs: c, report, si };
  return { c, W, report, si, ar, d, p, t, rctx };
}

/* ---------------- collecting failures ---------------- */
export class Fails {
  constructor(cap = 20) { this.cap = cap; this.by = new Map(); this.runs = 0; this.refused = 0; this.ok = 0; this.reasons = new Map(); }
  add(inv, msg) { if (!this.by.has(inv)) this.by.set(inv, { n: 0, ex: [] }); const e = this.by.get(inv); e.n++; if (e.ex.length < this.cap) e.ex.push(msg); }
  count(inv) { return this.by.has(inv) ? this.by.get(inv).n : 0; }
  text(inv) { const e = this.by.get(inv); return e ? e.n + ' failure(s); first ' + e.ex.length + ':\n  ' + e.ex.join('\n  ') : ''; }
}
export const brief = (sc) => sc.id + ' ' + (sc.mutation || 'base') + (sc.seedNote ? ' ' + sc.seedNote : '');

/* ---------------- the sheet shape for any registered test, by its input kind (Tiers 2 and 3) ---------------- */
const YN_IDS = new Set(['cochranq', 'binomial', 'paired_proportion_difference', 'mcnemar', 'fisher', 'chisq', 'cmh', 'gcmh', 'vanelteren', 'vanelteren3']);
const CAT_IDS = new Set(['kappa', 'wkappa']);
const THREE = new Set(['anova', 'logwelchanova', 'welchanova', 'kruskal', 'nestedanova', 'brownforsythe', 'trend_contrasts', 'dunnett', 'scheffe', 'dunnettt3', 'tamhanet2', 'regwq', 'snk', 'duncan', 'gt2', 'williams_trend', 'shirley_williams', 'anom', 'hsu_mcb', 'compact_letters']);
const CF = new Set(['inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse']);
const CT = new Set(['ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson']);
const RC = new Set(['binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'operational_model', 'dose_biphasic', 'dose_bell']);
const PV = new Set(['holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q', 'co_primary', 'graphical_procedure']);
function pValues(id) {
  return (rng, o = {}) => {
    const n = o.n === undefined ? 10 : o.n, ids = Array.from({ length: n }, (_, i) => 'H' + (i + 1));
    return base({ id, chosen: { id, factors: 'one' }, cols: [{ name: 'Hypothesis', cells: ids }, { name: 'P value', cells: ids.map(() => (0.001 + 0.9 * rng()).toFixed(3)) }], roles: ['id', 'measure'], sheet: { layout: 'long', differs: 'what', together: false }, order: [], idx: { id: 0, group: -1, holder: -1, measures: [1] }, model: 'rows', kind: 'variables', k: 1, subj: ['test', 'tests'] });
  };
}
export function designFor(id) {
  const kind = (F.test(id) && F.test(id).input && F.test(id).input.kind) || 'groups';
  const keep = (sc, extra = {}) => { sc.id = id; sc.chosen = Object.assign({}, sc.chosen, { id, name: id, k: sc.k }, extra); return sc; };
  return (rng, o = {}) => {
    let sc;
    if (id === 'nestedt' || id === 'nestedanova') sc = nested(id)(rng, o);
    else if (['catslope', 'xover', 'logxover', 'xoverrank', 'crossover3', 'mainlandgart', 'crossovertime', 'splitsex'].includes(id)) sc = mixed(id)(rng, o);
    else if (PV.has(id)) sc = pValues(id)(rng, o);
    else if (CF.has(id) || CT.has(id) || RC.has(id)) { sc = aligned(id)(rng, o); Object.assign(sc.chosen, CF.has(id) ? { cfX: 'Dose (mg)', cfY: 'Weight (g)', cfZ: 'Dose (mg)' } : CT.has(id) ? { ctX: 'Dose (mg)', ctY: 'Weight (g)' } : { rcX: 'Dose (mg)', rcY: 'Weight (g)', rcXKind: 'conc' }); }
    else if (kind === 'groups') sc = groupsLong(id, THREE.has(id) ? 3 : 2)(rng, o);
    else if (kind === 'paired') sc = pairedWide(id, ['Before', 'After'], { yn: YN_IDS.has(id) })(rng, o);
    else if (kind === 'repeated') sc = pairedWide(id, ['Day 1', 'Day 2', 'Day 3'], { yn: YN_IDS.has(id) })(rng, o);
    else if (kind === 'factors') sc = twoWay(id)(rng, o);
    else if (kind === 'one') { sc = oneSample(id)(rng, o); sc.chosen.fixed = id === 'binomial' ? 0.5 : 25; sc.chosen.claimedSd = 2; sc.chosen.knownSd = 2; if (YN_IDS.has(id)) { sc.cols[1].cells = sc.cols[1].cells.map((_, i) => (i % 3 ? 'yes' : 'no')); sc.roles[1] = { role: 'measure', sort: 'yesno' }; sc.valueKind = 'yn'; } }
    else if (kind === 'table') { sc = tableYN(id)(rng, o); if (['cmh', 'gcmh', 'vanelteren', 'vanelteren3'].includes(id)) sc = withSource(sc); }
    else if (kind === 'variables') {
      if (['kaplanmeier', 'stratlogrank', 'icluster', 'coxinteraction', 'vialfrailty', 'cox3'].includes(id)) { sc = survival(id)(rng, o); if (id === 'stratlogrank') sc = withSource(sc); }
      else if (['ancova', 'additive', 'box_m', 'bartlett_box', 'clusteredcat', 'catslope', 'nbthreeway', 'ordinal3', 'logit3', 'nbtwoway', 'ordinal2', 'logit2'].includes(id)) sc = groupsCov(id)(rng, o);
      else if (CAT_IDS.has(id)) { sc = aligned(id)(rng, o); const cat = ['none', 'mild', 'severe']; for (const j of [1, 2]) sc.cols[j].cells = sc.cols[j].cells.map((_, i) => cat[(i * (j + 1) + j) % 3]); sc.valueKind = 'cat'; }
      else if (['fourpl'].includes(id)) sc = curve(id)(rng, o);
      else sc = aligned(id)(rng, o);
    } else sc = groupsLong(id, 2)(rng, o);
    if (YN_IDS.has(id) && kind === 'groups') { sc.valueKind = 'yn'; }
    return keep(sc);
  };
}
function withSource(sc) {
  const n = nRows(sc), cells = Array.from({ length: n }, (_, i) => 'B' + (1 + (i % 2)));
  sc.cols.push({ name: 'Batch', cells }); sc.roles.push('source'); sc.idx.extra = (sc.idx.extra || []).concat([sc.cols.length - 1]);
  return sc;
}
function groupsCov(id) {
  return (rng, o = {}) => {
    const sc = twoWay(id)(rng, o), n = nRows(sc), cov = Array.from({ length: n }, () => f2(5 + 2 * gauss(rng)));
    sc.cols.splice(3, 0, { name: 'Start (g)', cells: cov }); sc.roles.splice(3, 0, 'covariate'); sc.idx.measures = [4]; sc.idx.extra = [2, 3];
    sc.chosen.factors = id.endsWith('3') ? 'three' : 'one'; if (['ancova', 'additive'].includes(id)) sc.chosen.start = true;
    return sc;
  };
}
export const T1_IDS = new Set(['welch', 'mannwhitney', 'welchanova', 'kruskal', 'onesample', 'pairedt', 'wilcoxon', 'rmanova', 'friedman', 'mixedanova', 'twoway', 'pearson', 'spearman', 'regression', 'fisher', 'chisq', 'mcnemar', 'kaplanmeier', 'fourpl']);
export const tier2Ids = () => F.ids().filter(i => !F.of(i).listOnly && !T1_IDS.has(i));
export const tier3Ids = () => F.ids().filter(i => F.of(i).listOnly);
