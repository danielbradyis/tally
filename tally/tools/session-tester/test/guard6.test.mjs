// Tester guard 6 (19 November 2026): results.js read a blank count, score or time as 0 (Number('')) and other text as
// NaN on the paths to the engine. The rule of guard 3 (pipeline/tally-v1/QUESTIONS.md, 2026-11-19): a blank count or
// score is left out and counted; a blank survival time is refused; any other text is refused, naming the value.
// Run from tally/: node --test tools/session-tester/test/guard6.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load } from './load.mjs';

const T = load(), g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(import.meta.dirname, '..', 'results.js'), 'utf8'));
const R = g.TrialResults, sides = ['ctrl', 'drug'];
const set = (columns, rows) => ({ columns, rows });
const refusedNaming = (q, v) => { assert.ok(q.refused, JSON.stringify(q)); assert.match(q.refused, new RegExp(`"${v}"`)); };
const refusedBlank = q => { assert.ok(q.refused, JSON.stringify(q)); assert.match(q.refused, /blank/); };

test('nbtwoway and ordinal2: a blank count is left out and counted, other text refused', () => {
  for (const id of ['nbtwoway', 'ordinal2']) {
    const d = set(['id', 'side', 'second', 'value'], [['a', 'ctrl', 'x', 3], ['b', 'ctrl', 'y', ''], ['c', 'drug', 'x', '5'], ['d', 'drug', 'y', 2]]);
    const q = R.input(d, sides, { id, f2: 'second' }, 'second');
    assert.deepEqual(q.input.response, [3, 5, 2]); assert.deepEqual(q.input.by, ['x', 'x', 'y']);
    assert.deepEqual(q.notes.at(-1), ['left out: the result is blank', 1]);
    d.rows[1][3] = 'n/a'; refusedNaming(R.input(d, sides, { id, f2: 'second' }, 'second'), 'n/a');
  }
});

test('nbreg: a blank count or exposure is left out and counted, other text refused', () => {
  const d = set(['id', 'side', 'value', 'exposure'], [['a', 'ctrl', 3, 2], ['b', 'ctrl', 4, ' '], ['c', 'drug', '', 2], ['d', 'drug', 6, 1]]);
  const q = R.input(d, sides, { id: 'nbreg' }, null);
  assert.deepEqual(q.input.y, [3, 6]); assert.deepEqual(q.input.exposure, [2, 1]);
  assert.deepEqual(q.notes.at(-1), ['left out: the count, exposure or a number to adjust for is blank', 2]);
  d.rows[0][3] = '2 days'; refusedNaming(R.input(d, sides, { id: 'nbreg' }, null), '2 days');
});

test('kaplanmeier and stratlogrank: a blank time is refused, never 0', () => {
  for (const id of ['kaplanmeier', 'stratlogrank']) {
    const d = set(['id', 'side', 'site', 'time', 'event'], [['a', 'ctrl', 's', 5, 'yes'], ['b', 'ctrl', 's', '', 'yes'], ['c', 'drug', 's', 7, 'no']]);
    const ch = { id, blocks: id === 'stratlogrank' ? [{ col: 'site' }] : [] };
    refusedBlank(R.input(d, sides, ch, null));
    d.rows[1][3] = 'lost'; refusedNaming(R.input(d, sides, ch, null), 'lost');
    d.rows[1][3] = '6'; assert.deepEqual(R.input(d, sides, ch, null).input.time, [5, 6, 7]);
  }
});

test('crossovertime: a blank time is refused, never 0', () => {
  const d = set(['id', 'period', 'condition', 'time', 'event'], [['a', 1, 'ctrl', 5, 'yes'], ['a', 2, 'drug', '', 'yes'], ['b', 1, 'drug', 4, 'no'], ['b', 2, 'ctrl', 6, 'yes']]);
  refusedBlank(R.input(d, sides, { id: 'crossovertime' }, null));
  d.rows[1][3] = 'x'; refusedNaming(R.input(d, sides, { id: 'crossovertime' }, null), 'x');
});

test('vialfrailty and coxinteraction: a blank time is refused, never 0', () => {
  const d = set(['id', 'side', 'strain', 'holder', 'time', 'event'], [['a', 'ctrl', 'wt', 'v1', 5, 'yes'], ['b', 'ctrl', 'mut', 'v1', '', 'yes'], ['c', 'drug', 'wt', 'v2', 7, 'no'], ['d', 'drug', 'mut', 'v2', 3, 'yes']]);
  for (const id of ['vialfrailty', 'coxinteraction']) {
    refusedBlank(R.input(d, sides, { id, cluster: true, f2: 'strain' }, 'strain'));
  }
  d.rows[1][4] = '?'; refusedNaming(R.input(d, sides, { id: 'coxinteraction', cluster: true, f2: 'strain' }, 'strain'), '\\?');
});

test('icluster: a blank last check alive is refused; a blank found-dead check is censored; other text refused', () => {
  const d = set(['id', 'side', 'strain', 'holder', 'last seen alive', 'found dead'], [['a', 'ctrl', 'wt', 'v1', 5, 6], ['b', 'ctrl', 'mut', 'v1', 4, ''], ['c', 'drug', 'wt', 'v2', 7, 8], ['d', 'drug', 'mut', 'v2', 3, 4]]);
  const ch = { id: 'icluster', cluster: true, f2: 'strain' };
  assert.deepEqual(R.input(d, sides, ch, 'strain').input.foundDead, [6, null, 8, 4]);
  d.rows[1][5] = 'gone'; refusedNaming(R.input(d, sides, ch, 'strain'), 'gone');
  d.rows[1][5] = ''; d.rows[0][4] = ''; refusedBlank(R.input(d, sides, ch, 'strain'));
});

test('three things varied: a count or a time that is other text is refused, not read as NaN', () => {
  const d = set(['id', 'side', 'second', 'sex', 'value'], [['a', 'ctrl', 'x', 'f', 3], ['b', 'drug', 'y', 'm', 'three']]);
  refusedNaming(R.input(d, sides, { id: 'nbthreeway', f2: 'second', f3: 'sex' }, 'second'), 'three');
  const t = set(['id', 'side', 'second', 'sex', 'time', 'event'], [['a', 'ctrl', 'x', 'f', 3, 'yes'], ['b', 'drug', 'y', 'm', 'late', 'no']]);
  refusedNaming(R.input(t, sides, { id: 'cox3', f2: 'second', f3: 'sex' }, 'second'), 'late');
});

test('crossovertime (review round 1): a blank period or "died" is refused, never 0 or "did not die"', () => {
  const rows = () => [['a', 1, 'ctrl', 5, 'yes', 0], ['a', 2, 'drug', 3, 'no', 0], ['b', 1, 'drug', 4, 'no', 0], ['b', 2, 'ctrl', 6, 'yes', 1]];
  const cols = ['id', 'period', 'condition', 'time', 'event', 'died'];
  assert.deepEqual(R.input(set(cols, rows()), sides, { id: 'crossovertime' }, null).input.died, [0, 0, 0, 1]);
  let r = rows(); r[0][5] = ''; refusedBlank(R.input(set(cols, r), sides, { id: 'crossovertime' }, null));
  r = rows(); r[0][5] = 'maybe'; refusedNaming(R.input(set(cols, r), sides, { id: 'crossovertime' }, null), 'maybe');
  r = rows(); r[1][1] = ''; refusedBlank(R.input(set(cols, r), sides, { id: 'crossovertime' }, null));
});

test('icluster and coxinteraction (review round 1): a blank in a line no run uses does not refuse', () => {
  const d = set(['id', 'side', 'strain', 'holder', 'last seen alive', 'found dead', 'time', 'event'], [['a', 'ctrl', 'wt', 'v1', 5, 6, 5, 'yes'], ['b', 'ctrl', 'mut', 'v1', 4, 5, 4, 'yes'],
    ['c', 'drug', 'wt', 'v2', 7, 8, 7, 'no'], ['d', 'drug', 'mut', 'v2', 3, 4, 3, 'yes'], ['e', 'drug', 'other', 'v3', '', '', '', 'yes']]);
  for (const id of ['icluster', 'coxinteraction']) {
    const q = R.input(d, sides, { id, cluster: true, f2: 'strain', f2names: ['wt', 'mut'] }, 'strain');
    assert.ok(!q.refused && q.input, `${id}: ${JSON.stringify(q.refused || q.why)}`);
  }
});

test('nbreg: a number to adjust for stays aligned with its row when a blank row is left out', () => {
  const d = set(['id', 'side', 'value', 'exposure', 'weight'], [['a', 'ctrl', 3, 2, 10], ['b', 'ctrl', '', 2, 11], ['c', 'drug', 5, 1, 12]]);
  const q = R.input(d, sides, { id: 'nbreg', blocks: [{ col: 'weight', covariate: true }] }, null);
  assert.deepEqual(q.input.y, [3, 5]); assert.deepEqual(q.input.covariates.weight, [10, 12]);
});
