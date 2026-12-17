// The three data sets of the wire-three job (5 Dec 2026), each the data of an engine test's own reference:
// ancova: G7.ancova.1 (R 4.3.3 car and emmeans; statsmodels for the contrasts, engine/results/test/ancova.test.mjs);
// additive: REF.additive of engine/results/test/ancova.test.mjs (statsmodels 0.15.0); cox3: refs-threefactor.json times[0]
// (R survival::coxph). Each as a datasheet: columns, the right panel's labels and the question flow's choice.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const refs2 = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'research', '2026-11-16 R reference values', 'refs-2.json'), 'utf8')).cases;
export const G7 = refs2.find(c => c.id === 'G7.ancova.1');
const src = fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'ancova.test.mjs'), 'utf8');
export const REF = JSON.parse(/^const REF = (\{.*\});$/m.exec(src)[1]);
export const COX = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-threefactor.json'), 'utf8')).times[0];
const ids = (n, p) => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const s = a => a.map(String);

export function ancovaCase() {
  const d = G7.args[0], n = d.y.length;
  return { id: 'ancova', order: ['A', 'B', 'C'],
    cols: [{ name: 'Mouse', cells: ids(n, 'M') }, { name: 'Group', cells: d.g.slice() }, { name: 'Start weight (g)', cells: s(d.x) }, { name: 'End weight (g)', cells: s(d.y) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'covariate', unit: 'g' }, { role: 'measure', unit: 'g' }],
    choice: { start: true } };
}
export function additiveCase() {
  const d = REF.additive.data, n = d.y.length;
  return { id: 'additive', order: ['A', 'B', 'C'],
    cols: [{ name: 'Mouse', cells: ids(n, 'M') }, { name: 'Group', cells: d.group.slice() }, { name: 'Sex', cells: d.sex.slice() }, { name: 'Batch', cells: d.batch.slice() },
      { name: 'Start weight (g)', cells: s(d.start) }, { name: 'End weight (g)', cells: s(d.y) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'given', compare: 'allow' }, { role: 'given', compare: 'allow' }, { role: 'covariate', unit: 'g' }, { role: 'measure', unit: 'g' }],
    choice: { blocks: true } };
}
export function cox3Case() {
  const d = COX.data, n = d.t.length;
  return { id: 'cox3', order: [COX.control, ...[...new Set(d.A)].filter(x => x !== COX.control)],
    cols: [{ name: 'Fly', cells: ids(n, 'F') }, { name: 'Treatment', cells: d.A.slice() }, { name: 'Sex', cells: d.B.slice() }, { name: 'Diet', cells: d.C.slice() },
      { name: 'Survival (days)', cells: s(d.t) }, { name: 'Died', cells: d.e.map(v => (v ? 'yes' : 'no')) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'given' }, { role: 'measure', sort: 'time', unit: 'days' }, { role: 'event', sort: 'yesno' }],
    choice: { f3: true, factors: 'two' } };
}
export const CASES = { ancova: ancovaCase, additive: additiveCase, cox3: cox3Case };

/* ANCOVA on nested data: each unit of G7.ancova.1 becomes a cage of two mice whose values average to the unit's own
   (y ± 0.4, start ± 0.6), so the cage means are G7's data and the result must be G7's, with n = 24 cages */
export function ancovaCagesCase() {
  const d = G7.args[0], n = d.y.length, cols = [[], [], [], [], []];
  for (let i = 0; i < n; i++) for (const sgn of [1, -1]) {
    cols[0].push('M' + String(2 * i + (sgn > 0 ? 1 : 2)).padStart(3, '0')); cols[1].push('C' + String(i + 1).padStart(2, '0')); cols[2].push(d.g[i]);
    cols[3].push(String(+(d.x[i] + 0.6 * sgn).toFixed(1))); cols[4].push(String(+(d.y[i] + 0.4 * sgn).toFixed(2)));
  }
  return { id: 'ancova', order: ['A', 'B', 'C'],
    cols: [{ name: 'Mouse', cells: cols[0] }, { name: 'Cage', cells: cols[1] }, { name: 'Group', cells: cols[2] }, { name: 'Start weight (g)', cells: cols[3] }, { name: 'End weight (g)', cells: cols[4] }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'covariate', unit: 'g' }, { role: 'measure', unit: 'g' }],
    sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' },
    choice: { start: true } };
}
/* ANCOVA with two groups: REF.ancovaLog's data on the original scale (its raw-scale analysis is the statsmodels reference REF.ancovaLog.raw) */
export function ancovaTwoCase() {
  const d = REF.ancovaLog.data, n = d.y.length;
  return { id: 'ancova', order: ['ctl', 'trt'],
    cols: [{ name: 'Mouse', cells: ids(n, 'M') }, { name: 'Group', cells: d.group.slice() }, { name: 'Start weight (g)', cells: s(d.x) }, { name: 'End weight (g)', cells: s(d.y) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'covariate', unit: 'g' }, { role: 'measure', unit: 'g' }],
    choice: { start: true } };
}
