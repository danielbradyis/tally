// Guard 3 (19 November 2026): a blank never becomes "no" or 0. A blank yes or no answer is left out of a holder's
// share and counted; any other answer stops the analysis; a blank time stops it. Run from tally/:
//   node --test tools/session-tester/test/blanks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
const { A } = load();
const line = (r, start) => (r.lines.find(l => l[0].startsWith(start)) || [])[1];

// four holders a side; holder a1 has one blank answer, holder b4 has only a blank
const shareRows = [['A', 'a1', 'yes'], ['A', 'a1', ''], ['A', 'a2', 'yes'], ['A', 'a2', 'no'], ['A', 'a3', 'yes'], ['A', 'a3', 'yes'], ['A', 'a4', 'no'], ['A', 'a4', 'yes'],
  ['B', 'b1', 'no'], ['B', 'b1', 'no'], ['B', 'b2', 'yes'], ['B', 'b2', 'no'], ['B', 'b3', 'no'], ['B', 'b3', 'no'], ['B', 'b4', null], ['B', 'b5', 'no'], ['B', 'b5', 'yes']];
const share = { id: 'welch', name: 'Welch', summary: 'share' };

test('a blank answer is left out of the holder share, not counted as no', () => {
  const r = A.run({ columns: ['side', 'holder', 'value'], rows: shareRows }, ['A', 'B'], share);
  assert.ok(r.ok, r.message);
  // side A shares: a1 1 (blank left out), a2 .5, a3 1, a4 .5 -> mean .75; side B: b1 0, b2 .5, b3 0, b5 .5 (b4 left out)
  assert.deepEqual(Object.values(line(r, 'mean by side')), [0.75, 0.25]);
  assert.equal(line(r, 'answers left out for want of an answer'), 2);
  assert.equal(line(r, 'holders left out (no answer to count)'), 1);
  assert.equal(line(r, 'fewest answers behind one holder'), 1);
});

test('an answer other than yes or no stops the analysis', () => {
  const rows = shareRows.map(q => q.slice()); rows[2][2] = 'maybe';
  const r = A.run({ columns: ['side', 'holder', 'value'], rows }, ['A', 'B'], share);
  assert.equal(r.ok, false); assert.match(r.message, /"maybe" is neither yes nor no/);
});

test('paired holder shares: a blank answer is left out, a holder with none under a condition is left out', () => {
  const rows = [['h1', 'yes', 'no'], ['h1', '', 'no'], ['h2', 'yes', 'yes'], ['h2', 'no', 'no'], ['h3', 'yes', 'no'], ['h3', 'yes', 'yes'], ['h4', 'no', 'no'], ['h4', 'yes', 'no'], ['h5', 'yes', ''], ['h5', 'no', '']];
  const r = A.run({ columns: ['holder', 'A', 'B'], rows }, ['A', 'B'], { id: 'pairedt', name: 'Paired t', summary: 'share' });
  assert.ok(r.ok, r.message);
  assert.equal(line(r, 'one value per holder under each condition'), 4);
  // A: h1 1, h2 .5, h3 1, h4 .5 -> .75 (blank left out, not .5 for h1)
  assert.deepEqual(Object.values(line(r, 'mean by condition')), [0.75, 0.25]);
  assert.equal(line(r, 'answers left out for want of an answer'), 3);
  assert.equal(line(r, 'holders left out (no answer to count)'), 1);
});

test('a blank time is refused, never read as time 0', () => {
  const rows = [], times = [{ col: 'v0', t: 0 }, { col: 'v1', t: '' }, { col: 'v2', t: 2 }];
  for (let i = 0; i < 6; i++) rows.push([i < 3 ? 'A' : 'B', 1 + i, 2 + i * 1.5, 3 + i * 2]);
  const r = A.run({ columns: ['side', 'v0', 'v1', 'v2'], rows, times }, ['A', 'B'], { id: 'welch', name: 'Welch', slope: true });
  assert.equal(r.ok, false); assert.match(r.message, /v1 have no time/);
  const ok = A.run({ columns: ['side', 'v0', 'v1', 'v2'], rows, times: times.map(x => ({ ...x, t: x.t === '' ? 1 : x.t })) }, ['A', 'B'], { id: 'welch', name: 'Welch', slope: true });
  assert.ok(ok.ok, ok.message);
});

test('a blank survival time in the stratified log-rank is refused, never read as 0', () => {
  const rows = [['A', 's1', 5, 1], ['A', 's1', '', 1], ['A', 's2', 7, 0], ['B', 's1', 3, 1], ['B', 's2', 4, 1], ['B', 's2', 6, 0]];
  const r = A.run({ columns: ['side', 'site', 'time', 'event'], rows }, ['A', 'B'], { id: 'stratlogrank', name: 'Stratified log-rank', blocks: [{ col: 'site' }] });
  assert.equal(r.ok, false); assert.match(r.message, /blank or not numbers/);
});

// Port onto the current tip (guard 3b): the same rule on the routes added since (Friedman and the three-condition
// crossover on holder shares), and Cochran's Q reads 1 and 0 as the engine does.
const turn = [['h1', 'A, B, C', 'yes', 'no', ''], ['h1', 'A, B, C', 'yes', 'no', 'no'], ['h2', 'B, C, A', 'no', 'yes', 'yes'], ['h2', 'B, C, A', 'no', 'no', 'yes'],
  ['h3', 'C, A, B', 'yes', 'no', 'yes'], ['h3', 'C, A, B', 'yes', 'yes', 'no'], ['h4', 'A, C, B', 'no', 'no', 'yes'], ['h4', 'A, C, B', 'yes', 'no', 'no'],
  ['h5', 'B, A, C', 'yes', '', 'no'], ['h5', 'B, A, C', 'no', '', 'yes'], ['h6', 'C, B, A', 'yes', 'yes', 'no'], ['h6', 'C, B, A', 'no', 'no', 'no']];

test('Friedman on holder shares: a blank answer is left out, not counted as no', () => {
  const rows = turn.map(q => [q[0], q[2], q[3], q[4]]);
  const r = A.run({ columns: ['holder', 'A', 'B', 'C'], rows }, ['A', 'B', 'C'], { id: 'friedman', name: 'Friedman', summary: 'share' });
  assert.ok(r.ok, r.message);
  assert.equal(r.lines.find(l => l[0] === 'individuals')[1], 5);
  assert.equal(line(r, 'answers left out for want of an answer'), 3);
  assert.equal(line(r, 'holders left out (no answer to count)'), 1);
});

test('three conditions in turn on holder shares: a blank answer is left out, a holder with none under a condition is left out', () => {
  const r = A.run({ columns: ['holder', 'order', 'A', 'B', 'C'], rows: turn }, ['A', 'B', 'C'], { id: 'crossover3', name: 'Crossover', summary: 'share' });
  assert.equal(line(r, 'answers left out for want of an answer'), 3);
  assert.equal(line(r, 'holders left out (no answer to count)'), 1);
});

test("Cochran's Q reads 1 and 0 as yes and no, leaves a blank out, and refuses other text", () => {
  const rows = [[1, 0, 0], [1, 1, 0], [1, 0, 0], [1, 1, 1], [0, 0, 0], [1, 0, ''], [1, 1, 0], [1, 0, 0]];
  const r = A.run({ columns: ['A', 'B', 'C'], rows }, ['A', 'B', 'C'], { id: 'cochranq', name: "Cochran's Q" });
  assert.ok(r.ok, r.message);
  assert.equal(r.lines.find(l => l[0] === 'individuals')[1], 7);
  assert.equal(line(r, 'individuals left out for want of an answer'), 1);
  const bad = A.run({ columns: ['A', 'B', 'C'], rows: rows.map((q, i) => (i ? q : ['maybe', 0, 0])) }, ['A', 'B', 'C'], { id: 'cochranq', name: "Cochran's Q" });
  assert.equal(bad.ok, false); assert.match(bad.message, /neither yes nor no/);
});
