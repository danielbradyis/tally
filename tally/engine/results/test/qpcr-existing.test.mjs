// Step 0 of catalogue 11.7 (batch D, 25 Nov 2026): the existing Welch t that the qPCR comparison is built on, checked
// before any new code against the stored reference G5.ddcq.1 (tally/docs/research/2026-11-followup/reference-values.md,
// R t.test and SciPy ttest_ind). Run: node --test tally/engine/results/test/qpcr-existing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
const close = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${m}: ${a} vs ${b}`);

test('existing welch on the G5 dCq values gives the stored reference (t, df, p), biological replicates as n', () => {
  const ctrl = [4.855, 4.725, 4.945], trt = [3.055, 3.2, 8.765 / 3];
  const r = A.welch([{ name: 'ctrl', values: ctrl }, { name: 'trt', values: trt }], {});
  assert.equal(r.ok, true, r.reason);
  close(r.effect.estimate, -1.782778, 1e-6, 'ddCq');
  close(r.test.value, -17.36727, 1e-6, 't');
  close(r.test.df, 3.80557, 1e-6, 'df');
  close(r.test.p, 9.150725e-05, 1e-6, 'p');
  assert.deepEqual(r.counts.byGroup, [3, 3]);
});
