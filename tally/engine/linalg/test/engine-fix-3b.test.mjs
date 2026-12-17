// Fault confirmed in docs/jobs/engine-review-2026-11-29 (re-checked in verify-out-recheck2) and fixed in job engine-fix-3b.
// verify-out-edge3/linalg.mjs (L3): R chol() refuses the matrix (not symmetric / not positive definite).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../linalg.mjs';
const la = await loadLinalg(readFileSync(new URL('../pkg/tally_linalg.wasm', import.meta.url)));
test('linalg.mjs symmetric: one large entry does not hide an asymmetric pair', () => {
  for (const A of [[[1e12, 0, 0], [0, 1, 50], [0, 0, 1]], [[1e12, 0, 0], [0, 1, 0], [0, 50, 1]]]) {
    assert.throws(() => la.cholesky(A), /not symmetric/); assert.throws(() => la.eigSym(A), /not symmetric/); // was ok true, L = diag(1e6, 1, 1)
  }
  // rounding noise in an entry that should be 0 still passes, as does an exactly symmetric matrix
  assert.ok(la.cholesky([[4, 1e-17, 0], [0, 9, 3], [0, 3, 2]])); assert.ok(la.cholesky([[1e12, 2, 0], [2, 1, 0.5], [0, 0.5, 1]]));
});
