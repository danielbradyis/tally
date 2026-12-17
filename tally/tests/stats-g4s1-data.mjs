// Data for the screens of job stats-g4-s1 (10 Dec 2026): one sheet per row, each from the engine's own stored reference cases, so the node
// and page tests are held against the referenced numbers, never the engine's output.
//   tostSheet   4.1 tost: G1.tost.1 (refs-2.json; SciPy, checked against statsmodels ttost_ind and R TOSTER), margins -0.5 to 0.5; x the second group
//   ratioSheet  4.1 logtost: G1.tost.ratio.1 (refs-tost.json; SciPy, TOSTER log_TOST), ratio margins 0.8 to 1.25; test over reference
//   xoverSheet  4.3 average_bioequivalence and 4.4 washout_check: G1.crossover.1 (refs-2.json; statsmodels OLS with subject, period and
//               treatment, and R): the ratio, its 90% CI, and Grizzle's carry-over t and P (carryover.t, carryover.p)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const DIR = '../docs/research/2026-11-16 R reference values/';
const cases = f => new Map(JSON.parse(readFileSync(new URL(DIR + f, import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const R2 = cases('refs-2.json'), RT = cases('refs-tost.json');
export const REF = { tost: R2.get('G1.tost.1'), ratio: RT.get('G1.tost.ratio.1'), xover: R2.get('G1.crossover.1') };
export const LONG = { layout: 'long', differs: 'given', together: false };
const pid = (p, i) => p + String(i + 1).padStart(2, '0');

/* two groups of different ones, one row each: the id, the group, the measurement */
function twoGroups(names, lists, measure) {
  const rows = names.flatMap((n, g) => lists[g].map(v => [n, v]));
  return { cols: [{ name: 'Sample', cells: rows.map((r, i) => pid('S', i)) }, { name: 'Supplier', cells: rows.map(r => r[0]) }, { name: measure, cells: rows.map(r => String(r[1])) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: LONG, order: names.slice() };
}
/* G1.tost.1: args [x, y]; the effect is x minus y, so y is the first group (as engine/results/test/tost.test.mjs) */
export function tostSheet() { const [x, y] = REF.tost.args; return Object.assign(twoGroups(['Y', 'X'], [y, x], 'Yield (mg)'), { id: 'tost', margins: [-0.5, 0.5] }); }
/* G1.tost.ratio.1: [reference, test]; the ratio is test over reference */
export function ratioSheet() { const [g] = REF.ratio.args; return Object.assign(twoGroups(g.map(q => q.name), g.map(q => q.values), 'Strength (MPa)'), { id: 'logtost', margins: REF.ratio.args[1].margins.slice() }); }
/* G1.crossover.1: one row per subject and period; the period as 1 or 2; R the reference */
export function xoverSheet(id = 'average_bioequivalence') {
  const d = REF.xover.args[0], n = d.y.length;
  return { id, cols: [{ name: 'Participant', cells: d.subject.slice() }, { name: 'Formulation', cells: d.treatment.slice() }, { name: 'Period', cells: d.period.map(p => p.replace(/^P/, '')) },
    { name: 'AUC (ng h/mL)', cells: d.y.slice(0, n).map(String) }], roles: [{ role: 'id' }, { role: 'given' }, { role: 'date' }, { role: 'measure' }], sheet: LONG, order: ['R', 'T'] };
}
/* how many had each order (the strata of a 2 x 2 crossover): R first and T first */
export function ordersOf() {
  const d = REF.xover.args[0], seen = new Map();
  d.subject.forEach((s, i) => { if (d.period[i] === 'P1') seen.set(s, d.treatment[i]); });
  const firsts = [...seen.values()];
  return { R: firsts.filter(t => t === 'R').length, T: firsts.filter(t => t === 'T').length };
}
/* one measurement column only (tests/j6-110.test.mjs): no group, no period */
export function oneColumn() { const [x] = REF.tost.args; return { cols: [{ name: 'Yield (mg)', cells: x.map(String) }], roles: [{ role: 'measure' }], sheet: LONG }; }
