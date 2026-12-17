// Job nested-t (3 Dec 2026): Student's t-test and one-way ANOVA on nested data (larvae in cages). Source of the fault:
// docs/jobs/stats-switch/REVIEW.md item 1. The cage is the unit: each cage gives one value, the plain mean of its larvae,
// and n is the number of cages, never the larvae (Checking work 4).
// Data: tests/nested-t-two.csv (25 larvae, 7 cages, 2 diets) and tests/nested-t-three.csv (40 larvae, 12 cages, 3 diets);
// cages hold 2 to 5 larvae and the diets have unequal numbers of cages, so a pooled larva mean is not the mean of the
// cage means. All data are invented.
// Part "what exists" (step 0, Checking work 12) was written and run before any fix. The references are R's
// (tests/nested-t-refs.R -> tests/nested-t-refs.json), made after the engine's own answers were saved and pushed
// (Checking work 14: docs/jobs/nested-t/engine-answers.json).
// Run from tally/: node --test tests/nested-t.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
const Adapter = require(web('engine-adapter.js'));
const H = require(web('handover.js'));
const A = await load();
const AVERAGED = 'rows_averaged_within_units';

export const LABELS = { sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' }, cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure' }] };
export const csvOf = name => fs.readFileSync(path.join(here, name), 'utf8');
const rowsOf = name => csvOf(name).trim().split('\n').map(l => l.split(','));
const colsOf = name => { const r = rowsOf(name); return r[0].map((n, j) => ({ name: n, cells: r.slice(1).map(x => x[j]) })); };
/* the cage means by hand: for each diet (first appearance), each cage's sum over its count (first appearance) */
export function cageMeans(name) {
  const by = new Map();
  for (const [, cage, diet, v] of rowsOf(name).slice(1)) { if (!by.has(diet)) by.set(diet, new Map()); const c = by.get(diet); if (!c.has(cage)) c.set(cage, []); c.get(cage).push(Number(v)); }
  return [...by].map(([name2, cages]) => ({ name: name2, values: [...cages.values()].map(vs => vs.reduce((a, b) => a + b, 0) / vs.length) }));
}
const build = (name, id) => H.build({ cols: colsOf(name), labels: LABELS, chosen: { id, factors: 'one' }, options: {}, engine: A });
const close = (a, b, what, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ': Tally ' + a + ', reference ' + b);
const SETS = [{ id: 'student', file: 'nested-t-two.csv', n: [4, 3], rows: 25 }, { id: 'anova', file: 'nested-t-three.csv', n: [3, 4, 5], rows: 40 }];

/* ---- what exists (step 0) ---- */

for (const s of SETS) {
  test(`exists (${s.id}): the hand-over gives one value a cage, the plain mean of its larvae, and counts the cages (${s.n.join(', ')}), never the ${s.rows} larvae`, async () => {
    const b = build(s.file, s.id), means = cageMeans(s.file), units = s.n.reduce((a, x) => a + x, 0);
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
    assert.deepEqual(b.unit, { level: 'holder', column: 'Cage', n: units, rows: s.rows, averaged: true });
    assert.deepEqual(b.warnings, [AVERAGED]);
    assert.deepEqual(b.input.map(g => g.name), means.map(g => g.name));
    assert.deepEqual(b.input.map(g => g.values.length), s.n);
    b.input.forEach((g, i) => g.values.forEach((v, k) => close(v, means[i].values[k], g.name + ' cage ' + (k + 1), 1e-12)));
    /* the pooled larva mean is another number: the cages are of unequal size */
    const larvae = rowsOf(s.file).slice(1).filter(r => r[2] === means[0].name).map(r => Number(r[3])), pooled = larvae.reduce((a, x) => a + x, 0) / larvae.length;
    assert.ok(Math.abs(pooled - means[0].values.reduce((a, x) => a + x, 0) / means[0].values.length) > 1e-3);
  });
  test(`exists (${s.id}): the engine, given the hand-over's run, counts the cages: n ${s.n.join(', ')} and the degrees of freedom of the cages`, async () => {
    const x = await Adapter.run(A, build(s.file, s.id)), r = x.primary.result;
    assert.equal(x.ok, true); assert.equal(r.ok, true); assert.equal(x.primary.test, s.id);
    assert.deepEqual(r.counts.byGroup, s.n);
    assert.deepEqual(r.groups.map(g => g.n), s.n);
    if (s.id === 'student') assert.equal(r.test.df, 5); else assert.deepEqual(r.test.df, [2, 9]);
    assert.deepEqual([x.unit.n, x.unit.rows, x.unit.averaged], [s.n.reduce((a, q) => a + q, 0), s.rows, true]);
  });
}
test('exists: larvae each in a cage of its own (one row a cage): Student\'s t-test and one-way ANOVA run as before, with the power, the permutation test and the group means', async () => {
  for (const s of SETS) {
    const means = cageMeans(s.file), cols = [{ name: 'Cage', cells: [] }, { name: 'Diet', cells: [] }, { name: 'Mass (mg)', cells: [] }];
    means.forEach(g => g.values.forEach((v, k) => { cols[0].cells.push(g.name + (k + 1)); cols[1].cells.push(g.name); cols[2].cells.push(String(v)); }));
    const b = H.build({ cols, labels: { sheet: { layout: 'long', differs: 'given', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] }, chosen: { id: s.id, factors: 'one' }, options: {}, engine: A });
    assert.equal(b.ok, true); assert.equal(b.unit.averaged, undefined);
    const x = await Adapter.run(A, b);
    assert.deepEqual(x.primary.result.counts.byGroup, s.n);
    assert.equal(x.power.result.ok, true, s.id + ' power'); assert.ok(x.means.every(m => m.result && m.result.ok), s.id + ' means');
    assert.equal(x.robustness.find(q => q.test === 'permutation').result.ok, true, s.id + ' permutation');
  }
});

/* ---- the fault (each test failed before its fix) ---- */

for (const s of SETS) {
  test(`fault (${s.id}): on cage means the extra checks run too, each on one value a cage: the permutation test, the power and each diet's mean`, async () => {
    const x = await Adapter.run(A, build(s.file, s.id)), means = cageMeans(s.file);
    for (const q of [x.power, ...x.robustness, ...x.means]) assert.notEqual(q.reason, 'does_not_read_the_unit', q.test);
    assert.equal(x.power.result.ok, true);
    assert.equal(x.robustness.find(q => q.test === 'permutation').result.ok, true);
    x.means.forEach((m, i) => { assert.equal(m.result.ok, true); assert.equal(m.result.counts.total === undefined ? m.result.n : m.result.counts.total, s.n[i], means[i].name + ': n of the mean is the cages'); });
  });
}

/* ---- the numbers, against R on the cage means (tests/nested-t-refs.R; R computes the cage means itself, from the rows) ---- */

const REF = JSON.parse(fs.readFileSync(path.join(here, 'nested-t-refs.json'), 'utf8'));
test('Student\'s t-test on 25 larvae in 7 cages gives R\'s t.test(var.equal = TRUE) on the 7 cage means: t, df = 5, P, the difference and its 95% interval', async () => {
  const r = (await Adapter.run(A, build('nested-t-two.csv', 'student'))).primary.result, ref = REF.student;
  assert.deepEqual(r.groups.map(g => g.n), ref.n);
  close(r.test.value, ref.t, 't'); assert.equal(r.test.df, ref.df); close(r.test.p, ref.p, 'P');
  close(r.effect.estimate, ref.difference, 'difference'); close(r.effect.ci[0], ref.ci[0], 'CI low'); close(r.effect.ci[1], ref.ci[1], 'CI high');
  r.groups.forEach((g, i) => { close(g.mean, ref.means[i], 'mean of ' + g.name); close(g.sd, ref.sds[i], 'SD of ' + g.name); });
});
test('one-way ANOVA on 40 larvae in 12 cages gives R\'s aov on the 12 cage means: F, df = 2 and 9, P, eta squared, and TukeyHSD for every pair', async () => {
  const r = (await Adapter.run(A, build('nested-t-three.csv', 'anova'))).primary.result, ref = REF.anova;
  assert.deepEqual(r.groups.map(g => g.n), ref.n);
  close(r.test.value, ref.F, 'F'); assert.deepEqual(r.test.df, ref.df); close(r.test.p, ref.p, 'P'); close(r.test.mse, ref.mse, 'mean square within');
  close(r.variance.etaSquared, ref.etaSquared, 'eta squared');
  r.groups.forEach((g, i) => close(g.mean, ref.means[i], 'mean of ' + g.name));
  /* the pairs in R's order: Pellet-Leaf, Mix-Leaf, Mix-Pellet. The studentised range is computed numerically by both, so 1e-7 here */
  assert.deepEqual(r.effect.pairs.map(q => r.groups[q.of[0]].name + '-' + r.groups[q.of[1]].name), ref.tukey.pairs);
  assert.equal(r.effect.family.adjustment, 'tukey_kramer');
  r.effect.pairs.forEach((q, i) => { close(q.estimate, ref.tukey.difference[i], 'difference ' + i); close(q.ci[0], ref.tukey.lower[i], 'lower ' + i, 1e-7); close(q.ci[1], ref.tukey.upper[i], 'upper ' + i, 1e-7); close(q.pAdjusted, ref.tukey.p[i], 'adjusted P ' + i, 1e-7); });
});
