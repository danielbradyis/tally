// Fault confirmed in docs/jobs/engine-review-2026-11-29 (re-checked in verify-out-recheck2) and fixed in job engine-fix-3b.
// verify-out-edge5/dist1-pdf-nctq-qint.mjs: R dt(x, df) (R 4.3.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../calculator.mjs';
const C = await load();
test('calculator.mjs pdfT: the t density far in the tail does not overflow to 0 (R dt)', () => {
  for (const [df, x, R] of [[0.1, 1e200, 4.17380313717282e-222], [0.1, 1e160, 4.17380313717296e-178], [1, 1e155, 3.183098861838e-311]]) { // 1e200: was 0
    const d = C.probability({ dist: 't', params: { df }, x }).density; assert.ok(Math.abs(d / R - 1) < 1e-9, `df ${df} x ${x}: got ${d}, R ${R}`);
  }
  const d = C.probability({ dist: 't', params: { df: 3 }, x: 2 }).density; assert.ok(Math.abs(d - 0.0675096606638929) < 1e-12, 'dt(2, 3) ' + d);
});
