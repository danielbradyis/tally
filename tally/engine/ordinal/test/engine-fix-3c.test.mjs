// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge3/ordinal.mjs and ordinal.R (R 4.3.3, nnet 7.3.19).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist(), ord = createOrdinal({ la, dist });

test('multinomial with clusters: scoreSums are in the units of the data, as covNames and cov (nnet multinom, sums of (1[y = k] - p_k) and of that times x per cluster)', () => {
  const d = JSON.parse(readFileSync(here('engine-fix-3c-multi.json'), 'utf8')), m = ord.multinomial({ response: 'y', terms: ['x'], cluster: 'id' }, d);
  // R, clusters 1 to 3: b intercept -1.73329, -0.716088, 1.034435; b x -169.835, -72.06697, 101.7802; c intercept 0.569464, 1.570507, -1.362293; c x 53.79945, 156.9886, -136.7451
  const R = [[-1.73329, -169.835, 0.569464, 53.79945], [-0.716088, -72.06697, 1.570507, 156.9886], [1.034435, 101.7802, -1.362293, -136.7451]];
  assert.deepEqual(m.cluster.covNames, ['b:(Intercept)', 'b:x', 'c:(Intercept)', 'c:x']);
  R.forEach((row, g) => row.forEach((v, a) => assert.ok(Math.abs(m.cluster.scoreSums[g][a] - v) <= 2e-5 * Math.max(1, Math.abs(v)), `cluster ${g + 1}, ${m.cluster.covNames[a]}: got ${m.cluster.scoreSums[g][a]}, R ${v}`))); // b:x was 0.477621, c:x -0.338744
  // cov x sum of score sums = 0 at the estimate, in these units
  const tot = m.cluster.scoreSums.reduce((t, r) => t.map((v, a) => v + r[a]), [0, 0, 0, 0]); tot.forEach((v) => assert.ok(Math.abs(v) < 1e-5));
});
