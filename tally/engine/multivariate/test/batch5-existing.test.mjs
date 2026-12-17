// Batch 5, step 0 (25 Nov 2026): tests of existing code the batch builds on that had no direct test.
// mat.mjs covFactor, mahalanobis and chol (used inside the chart and the classifiers, never tested alone) against
// R 4.3.3 stats::mahalanobis (tally/docs/jobs/batch5/refs-batch5.json, case 17.9.mahalanobis), and the seeded
// generator's below() staying inside its range (the draw the k-means random starts use).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createMat, colMeans, centred, cov } from '../mat.mjs';
import { createRng } from '../../resampling/rng.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('../../../docs/jobs/batch5/refs-batch5.json'), 'utf8')).cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mat = createMat(la);
const off = (got, want) => Math.abs(got - want) / Math.max(Math.abs(want), 1);

test('mat.covFactor and mat.mahalanobis give R\'s squared distances from the centroid', () => {
  const c = refs.find(q => q.id === '17.9.mahalanobis'), X = c.inputs.matrix;
  const centre = colMeans(X), F = mat.covFactor(centred(X, centre), X.length - 1);
  centre.forEach((v, j) => assert.ok(off(v, c.expect.centroid[j]) <= 1e-12, 'centroid ' + j));
  X.forEach((r, i) => {
    const d2 = mat.mahalanobis(F, r.map((v, j) => v - centre[j]));
    assert.ok(off(d2, c.expect.squared_from_centroid[i]) <= 1e-10, `row ${i}: ${d2} vs ${c.expect.squared_from_centroid[i]}`);
  });
  const pq = mat.mahalanobis(F, c.inputs.point_p.map((v, j) => v - c.inputs.point_q[j]));
  assert.ok(off(pq, c.expect.squared_p_q) <= 1e-10, `p to q: ${pq}`);
  cov(X).forEach((r, i) => r.forEach((v, j) => assert.ok(off(v, c.inputs.cov[i][j]) <= 1e-12, `cov ${i},${j}`)));
});

test('mat.chol is null for a singular covariance (third column twice the first)', () => {
  const X = refs.find(q => q.id === '17.9.mahalanobis.singular').inputs.matrix;
  assert.equal(mat.chol(cov(X)), null);
});

test('the seeded generator: below(n) stays in 0 to n - 1 and the same seed repeats', () => {
  const a = createRng(20261125), b = createRng(20261125), seen = new Set();
  for (let i = 0; i < 500; i++) { const u = a.below(12); assert.equal(u, b.below(12)); assert.ok(Number.isInteger(u) && u >= 0 && u < 12); seen.add(u); }
  assert.equal(seen.size, 12);
});
