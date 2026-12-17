// Job learn-engine (2 Dec 2026): the lean Welch and Student entries (A.lean.welch, A.lean.student) give the full call's
// test.value, df, se and p to 1e-12 (relative), on random inputs and on edges, and refuse where the full call refuses.
// Run from tally/: node --test engine/results/test/lean.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const norm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const make = (n, mu, sd) => Array.from({ length: n }, () => mu + sd * norm());
const G = (a, b) => [{ name: 'a', values: a }, { name: 'b', values: b }];
const close = (x, y, what) => assert.ok(x === y || Math.abs(x - y) <= 1e-12 * Math.max(1, Math.abs(y)), `${what}: lean ${x}, full ${y}`);
function same(id, a, b) {
  const full = A[id](G(a, b), {}), lean = A.lean[id === 'welch' ? 'welch' : 'student'](a, b);
  if (!full.ok) return assert.equal(lean, null, `${id} refuses (${full.reason}), lean must too`);
  assert.ok(lean, 'lean answers where the full call does');
  close(lean.t, full.test.value, 't'); close(lean.df, full.test.df, 'df'); close(lean.se, full.test.se, 'se'); close(lean.p, full.test.p, 'p');
  assert.deepEqual(Object.keys(lean).sort(), ['df', 'p', 'se', 't']);
}
test('lean equals the full call on 300 random pairs (sizes 2 to 40, spread ratios 1 to 1000, offsets up to 1e9)', () => {
  for (let i = 0; i < 300; i++) {
    const n1 = 2 + Math.floor(rnd() * 39), n2 = 2 + Math.floor(rnd() * 39), sd = 10 ** (rnd() * 3 - 1), ratio = 10 ** (rnd() * 3);
    const off = [0, 1e3, 1e9][i % 3], d = norm() * sd;
    const a = make(n1, off, sd), b = make(n2, off + d, sd * ratio);
    same('welch', a, b); same('student', a, b);
  }
});
test('lean equals the full call on edges', () => {
  const cases = [
    [[1, 2], [3, 5]], [[1, 2], [3, 5, 9, 11]], [[10, 12, 11], [10, 12, 11]], [[5, 5, 5], [6, 7, 9]], [[1e9 + 0.1, 1e9 + 0.2, 1e9 + 0.3], [1e9, 1e9 + 0.5]],
    [[1, 2, 3, 4], [101, 102, 103, 104]], [[0.001, 0.002], [1000, 2000, 3000]], [[1, 1.0000001], [1, 1.0000002]], [[-1e12, 1e12], [0, 1]],
  ];
  for (const [a, b] of cases) { same('welch', a, b); same('student', a, b); }
});
test('lean refuses where the full call refuses (one value, no spread)', () => {
  for (const [a, b] of [[[1], [2, 3]], [[1, 2], [3]], [[4, 4], [4, 4]], [[4, 4, 4], [5, 5]]]) { same('welch', a, b); same('student', a, b); }
  assert.equal(A.lean.welch([4, 4], [4, 4]), null);
  assert.equal(A.lean.student([1], [2, 3]), null);
});
