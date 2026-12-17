// Job allow-for (6 Dec 2026): the five tests that compare the groups inside each stratum, each as a datasheet built from an engine
// test's own reference data (never invented): cmh and gcmh from engine/results/test/tables.test.mjs REF (R mantelhaen.test, statsmodels),
// vanelteren and vanelteren3 from the same REF (independent per-unit formula, SciPy; refs-vanelteren-py.json for the interval), and
// stratlogrank from the fly infection example of engine/results/test/survival.test.mjs (R survdiff with strata, coxph). The column
// taken into account is labelled given with compare: 'allow' (the panel's C31). MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), T = path.join(here, '..', 'engine', 'results', 'test');
export const REF = JSON.parse(/^const REF = (\{.*\});$/m.exec(fs.readFileSync(path.join(T, 'tables.test.mjs'), 'utf8'))[1]);
export const VE = JSON.parse(fs.readFileSync(path.join(T, 'refs-vanelteren-py.json'), 'utf8')).cases.tables_test_strata2.expect;
const FLY = path.join(here, '..', 'docs', 'design', 'chat-trials', '2026-11-17 Drosophila trial runs', 'ex3-infection.csv');
/* the fly example as the engine test reads it: deaths at 3 hours or earlier removed (its sealed rule), P. rettgeri only */
export const FLIES = fs.readFileSync(FLY, 'utf8').trim().split('\n').slice(1).map(l => l.split(','))
  .map(c => ({ experiment: c[1], vial: c[2], genotype: c[3], treatment: c[4], hours: +c[5], dead: +c[6] }))
  .filter(r => !(r.hours <= 3 && r.dead === 1)).filter(r => r.treatment === 'P. rettgeri');
/* stratlogrank references (survival.test.mjs, from R output.txt and chk.out) */
export const SLR = { chi2: 41.35325, logHR: 1.167961, ci: [2.225999957, 4.67917495] };
const ids = (n, p) => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const ALLOW = { role: 'given', compare: 'allow' };
const rows2cols = (names, rows) => names.map((name, j) => ({ name, cells: rows.map(r => String(r[j])) }));
/* cmh: four strata of a 2 x 2 table, row 0 treated, row 1 control (as tables.test.mjs reads them) */
export function cmhCase() {
  const rows = [];
  REF.cmh.strata.forEach((t, s) => { const b = 'B' + (s + 1);
    for (const [g, [y, n]] of [['Control', t[1]], ['Treated', t[0]]]) { for (let i = 0; i < y; i++) rows.push([g, b, 'yes']); for (let i = 0; i < n; i++) rows.push([g, b, 'no']); } });
  const c = rows2cols(['Treatment', 'Batch', 'Survived'], rows);
  return { id: 'cmh', order: ['Control', 'Treated'], cols: [{ name: 'Plant', cells: ids(rows.length, 'P') }, ...c],
    roles: [{ role: 'id' }, { role: 'given' }, ALLOW, { role: 'measure', sort: 'yesno' }], choice: { blocks: 1, blockRoles: [{ col: 'repeat', role: 'block' }] } };
}
/* gcmh: three strata of a 3 x 3 table (groups by outcomes) */
export function gcmhCase() {
  const rows = [], G = ['A', 'B', 'C'], O = ['a', 'b', 'c'];
  REF.gcmh.tables.forEach((t, s) => t.forEach((r, g) => r.forEach((n, o) => { for (let i = 0; i < n; i++) rows.push([G[g], 'Day ' + (s + 1), O[o]]); })));
  const c = rows2cols(['Condition', 'Day', 'Choice'], rows);
  return { id: 'gcmh', order: G, cols: [{ name: 'Person', cells: ids(rows.length, 'P') }, ...c],
    roles: [{ role: 'id' }, { role: 'given' }, ALLOW, { role: 'measure', sort: 'category' }], choice: { blocks: 1, blockRoles: [{ col: 'repeat', role: 'block' }] } };
}
/* vanelteren (two groups) and vanelteren3 (three): three strata of scores */
function veCase(id, strata, G) {
  const rows = [];
  strata.forEach((st, s) => st.forEach((vs, g) => vs.forEach(v => rows.push([G[g], 'Day ' + (s + 1), v]))));
  const c = rows2cols(['Condition', 'Day', 'Rating'], rows);
  return { id, order: G, cols: [{ name: 'Person', cells: ids(rows.length, 'P') }, ...c],
    roles: [{ role: 'id' }, { role: 'given' }, ALLOW, { role: 'measure', sort: 'score' }], choice: { blocks: 1, blockRoles: [{ col: 'repeat', role: 'block' }] } };
}
export const vaneltenCase = () => veCase('vanelteren', REF.vanelteren.strata2, ['A', 'B']);
export const vanelteren3Case = () => veCase('vanelteren3', REF.vanelteren.strata3, ['A', 'B', 'C']);
/* stratlogrank: the flies, the experiment taken into account */
export function stratlogrankCase() {
  const rows = FLIES.map(r => [r.genotype, r.experiment, r.hours, r.dead ? 'yes' : 'no']);
  const c = rows2cols(['Genotype', 'Experiment', 'Survival (hours)', 'Died'], rows);
  return { id: 'stratlogrank', order: ['w1118', 'Rel[E20]'], cols: [{ name: 'Fly', cells: ids(rows.length, 'F') }, ...c],
    roles: [{ role: 'id' }, { role: 'given' }, ALLOW, { role: 'measure', sort: 'time', unit: 'hours' }, { role: 'event', sort: 'yesno' }], choice: { blocks: 1, blockRoles: [{ col: 'repeat', role: 'block' }] } };
}
export const CASES = { cmh: cmhCase, gcmh: gcmhCase, vanelteren: vaneltenCase, vanelteren3: vanelteren3Case, stratlogrank: stratlogrankCase };
