// Plan: the spread from an earlier study (source/web/plan-seal.js: readPaste, workedOut, spreadItem via items, recordOf).
// Reference values: docs/jobs/paper-data-build/reference-output.json (SciPy, written after the engine's own answers
// docs/jobs/paper-data-build/engine-answers.json were committed: TALLY-RULES Checking work 14).
// Run from tally/: node --test tests/paper-data.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const REF = JSON.parse(fs.readFileSync(path.join(tally, 'docs/jobs/paper-data-build/reference-output.json'), 'utf8'));
const PG = JSON.parse(fs.readFileSync(path.join(tally, 'tests/fixtures/plantgrowth-2groups.json'), 'utf8')).groups;
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
for (const f of ['source/web/i18n.js', 'source/web/data.js', 'source/web/plan.js', 'source/web/plan-seal.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
ctx.TallyEngine = { ready: load() };
const PS = ctx.TallyPlanSeal;
const paste = PG[0].values.map((v, i) => `${v}\t${PG[1].values[i]}`);
const TEXT = ['Control\tTreatment 1', ...paste].join('\n');
const near = (a, b, t = 1e-9) => assert.ok(Math.abs(a - b) < t, `${a} vs ${b}`);

test('a paste of two columns with names: the right groups and values', () => {
  const r = PS.readPaste(TEXT);
  assert.equal(r.ok, true); assert.equal(r.named, true);
  assert.deepEqual(Array.from(r.groups.map(g => g.name)), ['Control', 'Treatment 1']);
  assert.deepEqual(Array.from(r.groups[0].values), PG[0].values); assert.deepEqual(Array.from(r.groups[1].values), PG[1].values);
});
test('a paste without names: Group 1, Group 2; empty cells at the foot are not values', () => {
  const r = PS.readPaste(paste.join('\n') + '\n\t\n');
  assert.equal(r.ok, true); assert.deepEqual(Array.from(r.groups.map(g => g.name)), ['Group 1', 'Group 2']); assert.equal(r.groups[0].values.length, 10);
});
test('n, mean, SD of each group and the pooled SD equal the SciPy reference', async () => {
  const r = PS.readPaste(TEXT), w = await PS.workedOut(r.groups, { alpha: '0.05', power: '90' }, undefined);
  assert.equal(w.ok, true);
  REF.groups.forEach((g, i) => { assert.equal(w.groups[i].n, g.n); near(w.groups[i].mean, g.mean, 1e-12); near(w.groups[i].sd, g.sd, 1e-12); });
  near(w.pooledSd, REF.pooledSd, 1e-12); near(w.diff, Math.abs(REF.groups[0].mean - REF.groups[1].mean), 1e-12);
});
test('the sample size is the SciPy answer and the engine power function\'s own', async () => {
  const A = await load(), r = PS.readPaste(TEXT);
  for (const d of [0.37, 0.5]) {
    const w = await PS.workedOut(r.groups, { alpha: '0.05', power: '90' }, d);
    assert.equal(w.nNeeded, REF['nNeeded diff=' + d]);
    const e = await A.power(PG, { alpha: 0.05, power: 0.9, difference: d });
    assert.equal(w.nNeeded, e.planned.nNeeded);
  }
});
test('the earlier study\'s own difference is never the target: no smallest difference gives no sample size', async () => {
  const w = await PS.workedOut(PS.readPaste(TEXT).groups, { alpha: '0.05', power: '90' }, undefined);
  assert.equal(w.nNeeded, null);
});
test('a bad paste gets a plain sentence', () => {
  for (const [t, re] of [
    ['', /Paste the values first/], ['4.1', /at least two groups/], ['4.1\t5.2', /only one value/],
    ['A\tB\n4.1\tabc\n5.0\t4.9', /"abc" is not a number/], ['A\tB\n4.1\t\n5.0\t', /B has no values/],
  ]) { const r = PS.readPaste(t); assert.equal(r.ok, false, t); assert.match(r.say, re); assert.ok(!/error|invalid/i.test(r.say)); }
});
test('values with no spread: the engine refuses and says so', async () => {
  const w = await PS.workedOut([{ name: 'A', values: [2, 2, 2] }, { name: 'B', values: [3, 3, 3] }], { alpha: '0.05', power: '90' }, 1);
  assert.equal(w.ok, false); assert.equal(w.reason, 'no_spread');
});
test('the plan record holds the pasted values and their source, and the sealed list names where the spread came from', () => {
  const r = PS.readPaste(TEXT);
  const a = { measure: 'Dry weight', unit: 'Weight (g)', org: 'plant', groups: ['Control', 'Treatment 1'], n: '76', sd: PS.sdText(REF.pooledSd), smallest: '0.37', alpha: '0.05', test: 'welch',
    paperData: { from: 'earlier study', source: 'Dobson 1983', pooledSd: REF.pooledSd, unit: 'g', groups: r.groups.map(g => ({ name: g.name, values: g.values.slice() })) } };
  const p = { name: 'P', title: 'T', plan: { answers: a } };
  const list = PS.items(p), row = list.find(x => x[0] === 'Spread (SD) from');
  assert.ok(row, 'the list has the spread row'); assert.match(row[1], /0\.6964 g \(pooled\), from an earlier study \(Dobson 1983\): 2 groups, 20 values/);
  const rec = PS.recordOf(p, list, 0);
  assert.equal(rec.answers.paperData.source, 'Dobson 1983'); assert.equal(rec.answers.paperData.groups[1].values.length, 10);
  assert.equal(rec.plan['Spread (SD) from'], row[1]);
  delete a.paperData; assert.ok(!PS.items(p).some(x => x[0] === 'Spread (SD) from'), 'a typed spread adds no row');
});

test('the earlier-study words never say "how much" with a plural unit word (larvae, mice, plants)', () => {
  const src = fs.readFileSync(path.join(tally, 'source/web/plan-seal.js'), 'utf8');
  assert.ok(!/how much \{many\}/.test(src), 'no "how much {many}" in plan-seal.js');
  for (const m of ['Silk productivity', 'Dry weight', undefined]) assert.ok(!/larvae|mice|plants/.test(PS.measureOf({ measure: m, subjects: 'larvae' })));
  assert.equal(PS.measureOf({ measure: 'Silk productivity' }), 'silk productivity');
});
