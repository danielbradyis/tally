// Tester guard 2 (19 November 2026; chooser audits A, F2 and F3, and B, B5): three ways to a wrong number, closed.
// F2 = B5: a category under two conditions in turn went to Mainland-Gart, a test for a yes or no only. F3: a pooled yes
// or no given in turn went to Mainland-Gart or Cochran's Q on the pooled value, past the pool rules. And the adapter in
// results.js read every value but "yes" as "no", a blank too. Every such grid path now ends in a worded block, and the
// adapter leaves blanks out and refuses any value that is neither yes nor no.
// Run from tally/: node --test tools/session-tester/test/guard2.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';
import { G, facts, outcome, skip, openPath } from './grid.mjs';

const T = load(), C = T.C, keys = Object.keys(G);
const BINARY = ['mainlandgart', 'cochranq', 'mcnemar'];
const ids = ch => [ch.id, ch.planned].concat(ch.family ? ch.family.items.map(it => it.choice && it.choice.id) : []).filter(Boolean);
function each(fn) {
  (function walk(i, a) {
    if (i < keys.length) { for (const v of G[keys[i]]) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (skip(a)) return;   // the grid's own rule (wiring 4a): again and recognisable only where they are asked
    fn(a);
  })(0, {});
}

test('F2: a category under two conditions in turn is blocked, never Mainland-Gart', () => {
  const codes = {};
  each(a => {
    if (a.kind !== 'category' || a.cross !== 'both') return;
    const ch = C.choose(facts(a)), where = JSON.stringify(a);
    assert.ok(!ids(ch).includes('mainlandgart'), where);
    assert.equal(!!ch.blockers && ch.blockers.code === 'not_answered', openPath(a), where);   // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): a path with a fact not decided or not sure now holds as not_answered, never a guessed route
    if (a.amounts !== 'one') return;
    const got = outcome(ch) === 'blocked' ? ch.blockers.code : ch.id;
    codes[got] = (codes[got] || 0) + 1;
  });
  // individuals or pools: the new block; shared holders: clusteredcat in turn, a model for categories with the
  // period and the holder-robust variance (tester wiring 4a), never the yes or no adapter
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): a path with a fact not decided or not sure now holds as not_answered, never a guessed route; the total is unchanged (756 = 504 + 252 before)
  assert.deepEqual(codes, { in_turn_category: 360, clusteredcat: 180, not_answered: 216 });
});

test('F3: a pooled yes or no given in turn is blocked, never Mainland-Gart or Cochran\'s Q on the pool', () => {
  const codes = {};
  let n = 0;
  each(a => {
    if (a.unit !== 'pool' || a.cross !== 'both') return;
    const ch = C.choose(facts(a)), where = JSON.stringify(a), withYesNo = a.kind === 'yesno' || (a.several && a.kind === 'number');
    if (!withYesNo) return;
    n++;
    assert.equal(outcome(ch), 'blocked', where);
    assert.ok(!ids(ch).some(x => BINARY.includes(x)), where);
    assert.equal(ch.blockers.code === 'not_answered', openPath(a), where);
    codes[ch.blockers.code] = (codes[ch.blockers.code] || 0) + 1;
  });
  // 756 with the yes or no as the main result; 378 with it as the second main result
  assert.equal(n, 1134);
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): a path with a fact not decided or not sure now holds as not_answered, never a guessed route; the total is unchanged
  assert.deepEqual(codes, { pooled_turn: 810, not_answered: 324 });
});

test('the whole grid: no category and no pooled yes or no reaches a test for a yes or no in turn', () => {
  each(a => {
    if (a.cross !== 'both') return;
    const ch = C.choose(facts(a)), where = JSON.stringify(a);
    if (a.kind === 'category') assert.ok(!ids(ch).some(x => BINARY.includes(x)), where);
    if (a.unit === 'pool') assert.ok(!ids(ch).some(x => BINARY.includes(x)), where);
  });
});

test('Mainland-Gart and Cochran\'s Q stay for a yes or no in turn, read on each one', () => {
  const a = { kind: 'yesno', sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', cross: 'both', several: false };
  assert.equal(C.choose(facts(Object.assign({}, a, { amounts: 'one' }))).id, 'mainlandgart');
  assert.equal(C.choose(facts(Object.assign({}, a, { amounts: 'amounts' }))).id, 'cochranq');
  const ch = C.choose(facts(Object.assign({}, a, { amounts: 'one', unit: 'pool' })));
  assert.equal(ch.id, null);
  assert.equal(ch.blockers.code, 'pooled_turn');
  assert.ok(/pool/.test(ch.blockers.todo));
});

// results.js in this test's own global, as wiring2.test.mjs does
const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(import.meta.dirname, '..', 'results.js'), 'utf8'));
const R = g.TrialResults;

test('the adapter: yes and no only; a blank is missing; anything else is neither', () => {
  for (const v of ['yes', 1, true, '1']) assert.equal(R.yn(v), 1, String(v));
  for (const v of ['no', 0, false, '0']) assert.equal(R.yn(v), 0, String(v));
  for (const v of ['', '  ', null, undefined, NaN]) assert.equal(R.yn(v), null, String(v));
  for (const v of ['type 2', 'Yes', 'dead', 2, 'maybe']) assert.equal(R.yn(v), undefined, String(v));
  const rows = [['yes', 'no'], ['', 'yes'], ['no', null], ['no', 'yes']];
  assert.deepEqual(R.ynRows(rows, [0, 1], 'x'), { rows: [['yes', 'no'], ['no', 'yes']], lost: 2 });
  assert.match(R.ynRows([['yes', 'type 2']], [0, 1], 'a yes or no in turn').why, /"type 2" is neither yes nor no/);
});

const two = ['control', 'treated'];
const xd = rows => ({ columns: ['subject', 'first', 'control', 'treated'], rows: rows.map((r, i) => [i + 1, ...r]) });
const XROWS = [['control', 'yes', 'no'], ['treated', 'no', 'yes'], ['control', 'yes', 'yes'], ['treated', 'yes', 'no'], ['control', 'no', 'yes'], ['treated', 'no', 'no']];

test('the adapter for Mainland-Gart: a blank leaves the subject out and is counted, never read as no', () => {
  const q = R.input(xd(XROWS.concat([['control', '', 'yes'], ['treated', 'no', '']])), two, { id: 'mainlandgart' });
  assert.ok(q.ok && !q.refused);
  assert.equal(q.input[0].values.length, 6);
  assert.ok(q.input.every(s => s.values.every(v => v === 0 || v === 1)));
  assert.deepEqual(q.notes.find(n => /want of an answer/.test(n[0])), ['subjects left out for want of an answer', 2]);
  // the same as the complete rows alone
  assert.deepEqual(q.input, R.input(xd(XROWS), two, { id: 'mainlandgart' }).input);
});

test('the adapter for Mainland-Gart: a category value refuses, with the value named, and no number is shown', () => {
  const d = xd(XROWS.concat([['control', 'type 2', 'type 3']])), ch = { id: 'mainlandgart' };
  const q = R.input(d, two, ch);
  assert.match(q.refused, /"type 2" is neither yes nor no/);
  g.TallyEngineA = ENGINE;
  try {
    const r = R.shown(d, two, ch);
    assert.equal(r.ok, false); assert.equal(r.source, 'refused'); assert.equal(r.engine, null);
    assert.match(r.message, /^Not analysed: .*neither yes nor no/);
    assert.ok(!r.lines.some(l => /^p\b/.test(String(l[0]))));
  } finally { delete g.TallyEngineA; }
});

test('the adapter for events: a blank event is left out; an event that is neither yes nor no refuses', () => {
  const d = rows => ({ columns: ['side', 'time', 'event'], rows });
  const base = [['control', 5, 1], ['control', 7, 0], ['treated', 3, 1], ['treated', 9, '0'], ['treated', 4, 'yes']];
  const q = R.input(d(base.concat([['control', 6, '']])), two, { id: 'kaplanmeier' });
  assert.deepEqual(q.input.event, [1, 0, 1, 0, 1]);
  assert.deepEqual(q.notes.find(n => /event is blank/.test(n[0])), ['subjects left out: the event is blank', 1]);
  assert.match(R.input(d(base.concat([['control', 6, 'dead']])), two, { id: 'kaplanmeier' }).refused, /"dead" is neither yes nor no/);
  const v = R.input({ columns: ['side', 'holder', 'time', 'event'], rows: base.map((r, i) => [r[0], 'v' + (i % 2), r[1], r[2]]).concat([['control', 'v1', 6, 'x']]) }, two, { id: 'vialfrailty', cluster: true });
  assert.match(v.refused, /"x" is neither yes nor no/);
});

test('analyse.js off the engine (several results, or the engine not loaded): the same rule for Mainland-Gart and Cochran\'s Q', () => {
  const A = T.A;
  const mg = rows => A.run(xd(rows), two, { id: 'mainlandgart' });
  const r0 = mg(XROWS.concat([['control', '', 'yes']]));
  assert.notEqual(r0.ok, false);
  assert.ok(r0.lines.some(l => l[0] === 'subjects left out for want of an answer' && l[1] === 1));
  const r1 = mg(XROWS.concat([['control', 'type 2', 'type 3']]));
  assert.equal(r1.ok, false); assert.match(r1.message, /neither yes nor no/);
  const three = ['a', 'b', 'c'], qd = rows => ({ columns: ['subject', ...three], rows: rows.map((r, i) => [i + 1, ...r]) });
  const QROWS = [['yes', 'no', 'no'], ['yes', 'yes', 'no'], ['no', 'yes', 'yes'], ['yes', 'no', 'yes'], ['no', 'no', 'yes'], ['yes', 'yes', 'yes']];
  const q0 = A.run(qd(QROWS.concat([['yes', '', 'no']])), three, { id: 'cochranq' }), qref = A.run(qd(QROWS), three, { id: 'cochranq' });
  assert.ok(q0.lines.some(l => l[0] === 'individuals left out for want of an answer' && l[1] === 1));
  assert.deepEqual(q0.lines.find(l => l[0] === 'p'), qref.lines.find(l => l[0] === 'p'));
  const q1 = A.run(qd(QROWS.concat([['yes', 'type 2', 'no']])), three, { id: 'cochranq' });
  assert.equal(q1.ok, false); assert.match(q1.message, /neither yes nor no/);
});
