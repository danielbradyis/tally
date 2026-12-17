// Job learn-engine (2 Dec 2026): pins the one number that differed between Learn's old engine and the main engine.
// Lesson 7, "every weighing": two groups of 18 with values shared between groups, Mann-Whitney U = 145.5.
// Reference: exact permutation distribution with ties, enumerated independently in Python (every split of the 36 values by
// tied-value counts, 2U doubled; two-sided = arrangements at least as far from n1*n2/2 as observed): p = 0.6115021513783933.
// The old engine's 0.6126810350220993 equals SciPy mannwhitneyu(method='asymptotic', use_continuity=True), 0.612681035022099.
// (SciPy's own method='exact' ignores ties, 0.6279, so it is not a reference here.)
// Run from tally/: node --test tests/learn-mw-ties-reference.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromEngine, oldOf } from './learn-engine-compare.mjs';

const a = [103,105.1,95.4,100.8,99.3,89.8,117.4,110.7,112,112.1,107.1,99.4,99.1,105,107.2,71.5,77.4,76];
const b = [96.9,94.4,88,126.5,118,124.7,81.8,89.8,88.5,137.3,148.1,135.4,74.9,82.3,83.2,77.8,83.5,78];
test('Mann-Whitney with shared values: engine is the exact answer, old engine the normal approximation', () => {
  const e = fromEngine(a, b).mw, o = oldOf(a, b).mw;
  assert.equal(e.U, 145.5);
  assert.ok(Math.abs(e.p - 0.6115021513783933) < 1e-12, `engine ${e.p}`);
  assert.equal(e.how, 'exact');
  assert.ok(Math.abs(o.p - 0.612681035022099) < 1e-12, `old ${o.p}`);
});
