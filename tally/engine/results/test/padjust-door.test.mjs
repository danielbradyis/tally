// Job stats-g5-s1 (10 Dec 2026), row 5.1: the front-door ids holm, bonferroni and sidak (../../multiplicity/adjust.mjs, thin doors to
// adjustP of ../../lm/emm.mjs). Here: registration, the stored reference cases (statsmodels 0.15.0 multipletests holm, bonferroni,
// sidak in ../../multiplicity/test/reference.json, 1e-12, with the decisions at 0.05), that the numbers are adjustP's own exactly,
// the result shape the other multiplicity doors give, the plan's alpha, and the refusals. Engine numbers are not changed.
// Run from tally/: node --test engine/results/test/padjust-door.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META } from '../index.mjs';
import * as Mu from '../../multiplicity/index.mjs';
import { adjustP } from '../../lm/emm.mjs';

const REF = JSON.parse(readFileSync(new URL('../../multiplicity/test/reference.json', import.meta.url), 'utf8'));
const IDS = ['holm', 'bonferroni', 'sidak'];
const A = await load();

test('holm, bonferroni and sidak are registered and load', () => {
  for (const id of IDS) { assert.ok(id in META, id); assert.equal(META[id].part, 'multiplicity', id); assert.equal(typeof A[id], 'function', id); }
  assert.deepEqual(A.unavailable, []);
});

test('every stored reference case of the three methods matches through the front door (statsmodels, 1e-12; decisions at 0.05)', () => {
  let n = 0;
  for (const c of REF.cases.filter(q => q.kind === 'adjust' && IDS.includes(q.method))) {
    const r = A[c.method](c.p);
    assert.equal(r.ok, true, c.id); assert.equal(r.analysis, c.method, c.id);
    c.adjusted.forEach((v, i) => assert.ok(Math.abs(r.adjusted[i] - v) <= 1e-12, `${c.id}[${i}]: ${r.adjusted[i]} vs ${v}`));
    assert.deepEqual(r.reject, c.reject05, c.id);
    n++;
  }
  assert.equal(n, 27, 'nine cases for each method');
});

test('the numbers are adjustP\'s own, unchanged; the shape is the other doors\'; { p } and a list are the same', () => {
  const P = [0.0001, 0.0004, 0.0019, 0.0095, 0.0201, 0.0278, 0.0298, 0.0344, 0.0459, 0.324, 0.4262, 0.5719, 0.6528, 0.759, 1];
  for (const id of IDS) {
    const r = A[id](P, { alpha: 0.1 });
    assert.deepEqual(r.adjusted, adjustP(P, id), id);
    assert.equal(r.controls, 'family-wise error rate', id);
    assert.equal(r.m, P.length); assert.equal(r.alpha, 0.1);
    assert.deepEqual(r.reject, r.adjusted.map(v => v <= 0.1), id + ': rejected at the plan\'s alpha');
    assert.equal(typeof r.assumption, 'string');
    assert.deepEqual(A[id]({ p: P }, { alpha: 0.1 }), r, id + ' { p }');
    assert.deepEqual(r, { ...Mu[id](P, { alpha: 0.1 }), analysis: id }, id + ': the direct call with analysis set to the id');
  }
  assert.match(A.sidak(P).assumption, /independent/);
  assert.match(A.holm(P).assumption, /any dependence/);
  assert.match(A.bonferroni(P).assumption, /any dependence/);
});

test('refusals: no P values, not numbers, outside 0 to 1, a bad alpha, an option or field not taken', () => {
  for (const id of IDS) {
    assert.equal(A[id]([]).reason, 'p_empty', id);
    assert.equal(A[id]({}).reason, 'p_missing', id);
    assert.equal(A[id]([0.1, Number.NaN]).reason, 'p_not_number', id);
    assert.equal(A[id]([0.1, '0.2']).reason, 'p_not_number', id);
    assert.equal(A[id]([0.1, 1.2]).reason, 'p_outside_0_1', id);
    assert.equal(A[id]([0.1, -0.01]).reason, 'p_outside_0_1', id);
    assert.equal(A[id]([0.1, 0.2], { alpha: 1 }).reason, 'bad_alpha', id);
    assert.equal(A[id]([0.1, 0.2], { family: 'screening' }).reason, 'option_not_taken', id);
    assert.equal(A[id]({ p: [0.1, 0.2], names: ['a', 'b'] }).reason, 'field_not_taken', id);
    for (const r of [A[id]([]), A[id]([0.1, 1.2])]) { assert.equal(r.ok, false); assert.equal(r.analysis, id); }
  }
});
