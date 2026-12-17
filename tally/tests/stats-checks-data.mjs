// Data for the checks family's page tests (job stats-g1-s2, 9 Dec 2026): one sheet per test, as tests/wire-three-page.mjs openResult takes them
// (columns, the right panel's labels, the question flow's choice). The numbers come from a fixed generator, so every run sees the same sheet.
// MIT License, Copyright (c) 2026 Daniel Brady.
const lcg = seed => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const normals = (n, seed) => { const u = lcg(seed), out = []; while (out.length < n) { const a = u() || 1e-9, b = u(); out.push(Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b)); } return out; };
const ids = (n, p) => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const r2 = v => String(Math.round(v * 100) / 100);

export const WEIGHTS = normals(24, 11).map(z => 20 + 1.3 * z).map(r2);
export function oneVarianceCase() {
  return { id: 'one_variance', order: [], cols: [{ name: 'Mouse', cells: ids(24, 'M') }, { name: 'Weight (g)', cells: WEIGHTS }],
    roles: [{ role: 'id' }, { role: 'measure', unit: 'g' }], choice: { claimedSd: 1 }, claimed: 1 };
}
export function distributionCase() {
  return { id: 'distribution_fit', order: [], cols: [{ name: 'Mouse', cells: ids(24, 'M') }, { name: 'Weight (g)', cells: WEIGHTS }], roles: [{ role: 'id' }, { role: 'measure', unit: 'g' }], choice: {} };
}
const Z = normals(90, 5);
export const MARDIA = { names: ['Height (cm)', 'Weight (g)', 'Length (mm)'], rows: Array.from({ length: 30 }, (_, i) => { const a = Z[i * 3], b = 0.6 * a + 0.8 * Z[i * 3 + 1], c = 0.3 * a + 0.5 * b + 0.7 * Z[i * 3 + 2]; return [r2(10 + 2 * a), r2(30 + 4 * b), r2(100 + 8 * c)]; }) };
export function mardiaCase() {
  const n = MARDIA.rows.length;
  return { id: 'mardia', order: [], cols: [{ name: 'Mouse', cells: ids(n, 'M') }, ...MARDIA.names.map((nm, j) => ({ name: nm, cells: MARDIA.rows.map(r => r[j]) }))],
    roles: [{ role: 'id' }, { role: 'measure', unit: 'cm' }, { role: 'measure', unit: 'g' }, { role: 'measure', unit: 'mm' }], choice: {} };
}
const Y = normals(72, 9);
export const BOXM = { names: ['Height (cm)', 'Weight (g)'], groups: Array.from({ length: 24 }, (_, i) => (i < 12 ? 'Control' : 'Treated')),
  rows: Array.from({ length: 24 }, (_, i) => { const t = i >= 12, a = Y[i * 2], b = (t ? 0.8 : 0.2) * a + (t ? 1.6 : 0.7) * Y[i * 2 + 1]; return [r2(10 + (t ? 3 : 2) * a), r2(30 + (t ? 6 : 3) * b)]; }) };
export function boxMCase() {
  const n = BOXM.rows.length;
  return { id: 'box_m', order: ['Control', 'Treated'], cols: [{ name: 'Mouse', cells: ids(n, 'M') }, { name: 'Group', cells: BOXM.groups.slice() }, ...BOXM.names.map((nm, j) => ({ name: nm, cells: BOXM.rows.map(r => r[j]) }))],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'cm' }, { role: 'measure', unit: 'g' }], choice: {} };
}
const W = normals(27, 3);
export const BARTLETT = { groups: ['A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'B', 'C', 'C', 'C', 'C', 'C', 'C', 'C', 'C', 'C'], values: W.map((z, i) => r2(20 + (i < 9 ? 1 : i < 18 ? 2 : 4) * z)) };
export function bartlettCase() {
  const n = BARTLETT.values.length;
  return { id: 'bartlett_box', order: ['A', 'B', 'C'], cols: [{ name: 'Mouse', cells: ids(n, 'M') }, { name: 'Group', cells: BARTLETT.groups.slice() }, { name: 'Weight (g)', cells: BARTLETT.values.slice() }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'g' }], choice: {} };
}
/* the reference sheet of engine/results/test/refs-sb12.json (distfit: scipy.stats.anderson, A2* 0.9373 and P 0.01398 for the normal) as one column */
import { readFileSync } from 'node:fs';
export const DISTFIT_REF = JSON.parse(readFileSync(new URL('../engine/results/test/refs-sb12.json', import.meta.url), 'utf8')).distfit;
export function distfitRefCase() {
  const x = DISTFIT_REF.x.map(String);
  return { id: 'distribution_fit', order: [], cols: [{ name: 'Mouse', cells: ids(x.length, 'M') }, { name: 'Weight (g)', cells: x }], roles: [{ role: 'id' }, { role: 'measure', unit: 'g' }], choice: {} };
}
export const CASES = { one_variance: oneVarianceCase, distribution_fit: distributionCase, mardia: mardiaCase, box_m: boxMCase, bartlett_box: bartlettCase };
