// The crossover data sets of job dead-ends (crossover builder, 5 Dec 2026), shared by tests/wire-crossover.test.mjs and
// tools/walk33/walk-tests.mjs: the data of engine/results/test/paired.test.mjs (its REF, read from that file's line 4), laid out as
// a long sheet with one row per one and period. MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const REF = JSON.parse(/^const REF = (\{.*\});$/m.exec(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'paired.test.mjs'), 'utf8'))[1]);

/* one row per one and period; the period as a number */
const sheetOf = (recs, yName, sort) => ({ cols: [{ name: 'Participant', cells: recs.map(r => r.u) }, { name: 'Condition', cells: recs.map(r => r.c) }, { name: 'Period', cells: recs.map(r => String(r.p)) }, { name: yName, cells: recs.map(r => String(r.y)) }],
  roles: [{ role: 'id' }, { role: 'given' }, { role: 'date' }, { role: 'measure', ...(sort ? { sort } : {}) }] });
const pid = i => 'P' + String(i + 1).padStart(2, '0');
/* the 2 x 2 data of REF.xover, the RT ones first so the conditions are R then T */
export function xoverCase(id) {
  const X = REF.xover, subj = [...new Set(X.rows.map(r => r.subject))].sort((a, b) => (X.rows.find(r => r.subject === a).seq === 'RT' ? 0 : 1) - (X.rows.find(r => r.subject === b).seq === 'RT' ? 0 : 1) || a - b);
  const recs = subj.flatMap(s => X.rows.filter(r => r.subject === s).map(r => ({ u: pid(s), c: r.trt, p: r.period + 1, y: r.y })));
  return { id, order: ['R', 'T'], ...sheetOf(recs, 'Total score'), choice: { period: true, factors: 'one', k: 2 } };
}
/* xoverrank: readings built from REF.xoverrank's period differences (pB: T first, first minus second; pA: R first), on a base of 3 */
export function rankCase() {
  const X = REF.xoverrank, recs = [];
  X.pA.forEach((d, i) => recs.push({ u: pid(i), c: 'R', p: 1, y: 3 + d }, { u: pid(i), c: 'T', p: 2, y: 3 }));
  X.pB.forEach((d, i) => recs.push({ u: pid(X.pA.length + i), c: 'T', p: 1, y: 3 + d }, { u: pid(X.pA.length + i), c: 'R', p: 2, y: 3 }));
  return { id: 'xoverrank', order: ['R', 'T'], ...sheetOf(recs, 'Rating'), choice: { period: true, factors: 'one', k: 2 } };
}
/* mainlandgart: REF.mainland's table [[7, 2], [1, 6]] (rows: T first, R first; columns: yes the first time only, the second time only), with 3 yes-yes and 2 no-no in each order */
export function mgCase() {
  const [[a, b], [c, d]] = REF.mainland.table, recs = [], add = (firstC, secondC, y1, y2) => { const i = recs.length / 2; recs.push({ u: pid(i), c: firstC, p: 1, y: y1 }, { u: pid(i), c: secondC, p: 2, y: y2 }); };
  const order = (f, s, yesFirstOnly, yesSecondOnly) => { for (let i = 0; i < yesFirstOnly; i++) add(f, s, 'yes', 'no'); for (let i = 0; i < yesSecondOnly; i++) add(f, s, 'no', 'yes'); for (let i = 0; i < 3; i++) add(f, s, 'yes', 'yes'); for (let i = 0; i < 2; i++) add(f, s, 'no', 'no'); };
  order('R', 'T', c, d); order('T', 'R', a, b);
  return { id: 'mainlandgart', order: ['R', 'T'], ...sheetOf(recs, 'Recovered', 'yesno'), choice: { period: true, factors: 'one', k: 2 } };
}
/* crossover3: REF.crossover3 (12 ones, conditions 0, 1, 2 named A, B, C), the ones listed so that A appears first */
export function c3Case() {
  const X = REF.crossover3, N = ['A', 'B', 'C'], recs = X.rows.map(r => ({ u: pid(r.subject), c: N[r.cond], p: r.period + 1, y: r.y }));
  return { id: 'crossover3', order: N, ...sheetOf(recs, 'Glucose (mmol/L)'), choice: { factors: 'one', k: 3 } };
}

/* the engine's own input for a case, from the sheet by hand (never through the hand-over): one list per condition in the case's order, the ones in the
   order they first appear, and the order each had them (first: 1 when the second condition came first; order: the conditions by period) */
export function engineOf(c) {
  const [U, C, P, Y] = c.cols.map(x => x.cells), units = [...new Set(U)], yn = v => (v === 'yes' ? 1 : v === 'no' ? 0 : Number(v));
  const at = (u, cond) => U.findIndex((x, i) => x === u && C[i] === cond);
  const groups = c.order.map(n => ({ name: n, values: units.map(u => yn(Y[at(u, n)])) }));
  const byPeriod = u => c.order.map((n, k) => k).sort((a, b) => Number(P[at(u, c.order[a])]) - Number(P[at(u, c.order[b])]));
  return c.order.length === 2 ? { input: groups, options: { first: units.map(u => byPeriod(u)[0]) } } : { input: groups, options: { order: units.map(byPeriod) } };
}

/* crossovertime: the 2 x 2 data set of engine/results/test/refs-survival3.json ("two", R survival coxph), one row per one and period */
const unbox = o => (Array.isArray(o) ? (o.length === 1 && typeof o[0] !== 'object' ? o[0] : o.map(unbox)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unbox(v)])) : o);
export const SURV3 = unbox(JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-survival3.json'), 'utf8')));
export function timeCase() {
  const d = SURV3.two.data;
  return { id: 'crossovertime', order: ['A', 'B'],
    cols: [{ name: 'Player', cells: d.subject.slice() }, { name: 'Programme', cells: d.condition.slice() }, { name: 'Period', cells: d.period.map(String) }, { name: 'Days to injury', cells: d.time.map(String) }, { name: 'Injured', cells: d.event.map(e => (e ? 'yes' : 'no')) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'date' }, { role: 'measure' }, { role: 'event' }], choice: { period: true, factors: 'one', k: 2 } };
}
/* its engine input, from the reference's own columns */
export const timeEngine = () => { const d = SURV3.two.data; return { input: { time: d.time, event: d.event, condition: d.condition, period: d.period, subject: d.subject }, options: { order: ['A', 'B'] } }; };

/* splitsex: engine/results/test/refs-groups.json splitsex (an independent Welch reference, make_refs_groups.py): pupils in classes, both sexes in most
   classes, the teaching given to whole classes; two classes hold one sex only and are left out */
export const GROUPS = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-groups.json'), 'utf8'));
export function splitCase() {
  const rows = GROUPS.splitsex.rows;
  return { id: 'splitsex', order: ['control', 'treated'],
    cols: [{ name: 'Pupil', cells: rows.map((_, i) => 'P' + String(i + 1).padStart(3, '0')) }, { name: 'Class', cells: rows.map(q => q.holder) }, { name: 'Teaching', cells: rows.map(q => q.side) },
      { name: 'Sex', cells: rows.map(q => q.sex) }, { name: 'Score (points)', cells: rows.map(q => String(q.value)) }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'kind' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: true },
    choice: { factors: 'two', k: 2, summary: 'mean', sexWithin: true, planned2: true } };
}
export const splitEngine = () => ({ input: { sides: ['control', 'treated'], rows: GROUPS.splitsex.rows.map(q => ({ side: q.side, holder: q.holder, sex: q.sex, value: q.value })) }, options: {} });
