// Job place-means-check (4 Dec 2026): a group tested on place means, the place counted as one (SPEC
// docs/jobs/adaptive-questions-2026-12-03/SPEC.md section 5.3a, F.place_all: "not yet validated" until checked
// against a reference). The place is the 'above' column with sheet.reached 'above': each place gives one value, the
// plain mean of its animals, and n is the number of places, never the animals.
// Data: tests/place-means-two.csv (22 animals, 6 places, 2 groups, 2 to 5 animals a place) and
// tests/place-means-three.csv (25 animals, 6 places, 3 groups, 3 to 6 animals a place); every place holds one group
// and every group has two or more places. All data are invented.
// Part "what exists" (step 0) was written and run before any reference. The references are SciPy's
// (tests/place-means-refs.py -> tests/place-means-refs.json), made after the engine's own answers were saved and
// pushed (docs/jobs/place-means-check/engine-answers.json).
// Run from tally/: node --test tests/place-means.test.mjs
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

export const PLACE = { sheet: { layout: 'long', differs: 'given', together: false, reached: 'above' }, cols: [{ role: 'id' }, { role: 'above' }, { role: 'given' }, { role: 'measure' }] };
const ANIMAL = { sheet: { layout: 'long', differs: 'given', together: false }, cols: [{ role: 'id' }, { role: 'none' }, { role: 'given' }, { role: 'measure' }] };
const rowsOf = name => fs.readFileSync(path.join(here, name), 'utf8').trim().split('\n').map(l => l.split(','));
export const colsOf = name => { const r = rowsOf(name); return r[0].map((n, j) => ({ name: n, cells: r.slice(1).map(x => x[j]) })); };
/* the place means by hand: for each group (first appearance), each place's sum over its count (first appearance) */
export function placeMeans(name) {
  const by = new Map();
  for (const [, place, g, v] of rowsOf(name).slice(1)) { if (!by.has(g)) by.set(g, new Map()); const c = by.get(g); if (!c.has(place)) c.set(place, []); c.get(place).push(Number(v)); }
  return [...by].map(([g, places]) => ({ name: g, places: [...places.keys()], values: [...places.values()].map(vs => vs.reduce((a, b) => a + b, 0) / vs.length) }));
}
export const build = (name, id, labels = PLACE) => H.build({ cols: colsOf(name), labels, chosen: { id, factors: 'one' }, options: {}, engine: A });
export const close = (a, b, what, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ': Tally ' + a + ', reference ' + b);
export const SETS = [{ file: 'place-means-two.csv', ids: ['student', 'welch'], n: [3, 3], rows: 22 }, { file: 'place-means-three.csv', ids: ['anova', 'welchanova'], n: [2, 2, 2], rows: 25 }];

/* ---- what exists (step 0) ---- */

for (const s of SETS) for (const id of s.ids) {
  test(`exists (${id}): every place holds one group, so the place is the unit: n ${s.n.join(', ')} places, never the ${s.rows} animals`, async () => {
    const b = build(s.file, id), means = placeMeans(s.file), units = s.n.reduce((a, x) => a + x, 0);
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
    assert.deepEqual(b.unit, { level: 'bigger', column: 'Place', n: units, rows: s.rows, averaged: true });
    assert.deepEqual(b.input.map(g => g.name), means.map(g => g.name));
    const x = await Adapter.run(A, b), r = x.primary.result;
    assert.equal(x.ok, true); assert.equal(r.ok, true); assert.equal(x.primary.test, id);
    assert.deepEqual(r.groups.map(g => g.n), s.n);
    /* each group's mean is the mean of its place means; the pooled animal mean is another number (unequal counts) */
    r.groups.forEach((g, i) => close(g.mean, means[i].values.reduce((a, v) => a + v, 0) / means[i].values.length, 'mean of ' + g.name, 1e-12));
    const animals = rowsOf(s.file).slice(1).filter(q => q[2] === means[0].name).map(q => Number(q[3]));
    assert.ok(Math.abs(animals.reduce((a, v) => a + v, 0) / animals.length - r.groups[0].mean) > 1e-3);
  });
}
test('exists: the same sheet with the place column not marked counts the animals (the pseudoreplicated reading)', async () => {
  for (const s of SETS) {
    const b = build(s.file, s.ids[0], ANIMAL);
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
    assert.equal(b.input.reduce((a, g) => a + g.values.length, 0), s.rows);
  }
});

/* ---- the numbers, against SciPy on the place means (tests/place-means-refs.py; SciPy computes the place means itself, from the rows) ---- */

const REF = JSON.parse(fs.readFileSync(path.join(here, 'place-means-refs.json'), 'utf8'));
const two = (r, ref) => {
  assert.deepEqual(r.groups.map(g => g.n), ref.n);
  close(r.test.value, ref.t, 't'); close(r.test.df, ref.df, 'df'); close(r.test.p, ref.p, 'P');
  close(r.effect.estimate, ref.difference, 'difference'); close(r.effect.ci[0], ref.ci[0], 'CI low'); close(r.effect.ci[1], ref.ci[1], 'CI high');
  r.groups.forEach((g, i) => { close(g.mean, ref.means[i], 'mean of ' + g.name); close(g.sd, ref.sds[i], 'SD of ' + g.name); });
};
const many = (r, ref) => {
  assert.deepEqual(r.groups.map(g => g.n), ref.n);
  close(r.test.value, ref.F, 'F'); r.test.df.forEach((d, i) => close(d, ref.df[i], 'df ' + i)); close(r.test.p, ref.p, 'P');
  if (ref.mse !== undefined) { close(r.test.mse, ref.mse, 'mean square within'); close(r.variance.etaSquared, ref.etaSquared, 'eta squared'); }
  r.groups.forEach((g, i) => close(g.mean, ref.means[i], 'mean of ' + g.name));
};
for (const [file, key] of [['place-means-two.csv', 'two'], ['place-means-three.csv', 'three']]) {
  test(`the place means of ${file} are SciPy's, place by place`, () => {
    const b = build(file, key === 'two' ? 'student' : 'anova');
    assert.deepEqual(b.input.map(g => g.name), REF[key].groups);
    b.input.forEach((g, i) => { assert.equal(g.values.length, REF[key].placeMeans[i].length); g.values.forEach((v, k) => close(v, REF[key].placeMeans[i][k], g.name + ' place ' + (k + 1))); });
  });
}
test('Student\'s and Welch\'s t-test on 22 animals in 6 places give SciPy\'s ttest_ind on the 6 place means: t, df, P, the difference and its 95% interval', async () => {
  for (const id of ['student', 'welch']) two((await Adapter.run(A, build('place-means-two.csv', id))).primary.result, REF.two[id]);
});
test('one-way ANOVA and Welch\'s ANOVA on 25 animals in 6 places give SciPy\'s f_oneway on the 6 place means: F, df, P (and the mean square and eta squared)', async () => {
  for (const id of ['anova', 'welchanova']) many((await Adapter.run(A, build('place-means-three.csv', id))).primary.result, REF.three[id]);
});
test('pseudoreplication: the same tests on the animals give SciPy\'s animal-level answers, with another n and another P (Student: P 0.047 on 22 animals, 0.25 on 6 places)', async () => {
  for (const id of ['student', 'welch']) {
    const a = (await Adapter.run(A, build('place-means-two.csv', id, ANIMAL))).primary.result;
    two(a, REF.two.animal[id]); assert.ok(Math.abs(a.test.p - REF.two[id].p) > 0.05, id + ': animal and place P differ');
  }
  for (const id of ['anova', 'welchanova']) {
    const a = (await Adapter.run(A, build('place-means-three.csv', id, ANIMAL))).primary.result;
    many(a, REF.three.animal[id]); assert.ok(Math.abs(a.test.p - REF.three[id].p) > 0.05, id + ': animal and place P differ');
  }
});
