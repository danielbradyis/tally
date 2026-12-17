// Job engine-fix-3c: row left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge5/cal2-levels.mjs. R 4.3.3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createCalibration } from '../weighted.mjs';
import { createLinearity } from '../linearity.mjs';

test('standards that differ only in the last binary digit are one standard (0.3 and 0.1 + 0.2), as R factor(x): anova(lm(y ~ x), lm(y ~ factor(x))) F 0.75 on 1, 3 df, p 0.4501848558', async () => {
  const dist = await load(), x = [0.1, 0.1, 0.2, 0.2, 0.3, 0.1 + 0.2], y = [1.0, 1.1, 2.1, 2.0, 3.3, 3.1];
  const near = (got, want, label) => assert.ok(Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);
  for (const r of [createCalibration({ dist }).fit(x, y, {}), createLinearity({ dist }).check(x, y, {})]) { // were 4 levels, F 2.75 on 2, 2 df, p 0.2667
    assert.equal(r.levels, 3); near(r.lackOfFit.F, 0.75, 'F'); assert.deepEqual([r.lackOfFit.df, r.lackOfFit.pureErrorDf], [1, 3]); near(r.lackOfFit.p, 0.4501848558, 'p');
  }
  assert.equal(createLinearity({ dist }).check(x, y, {}).rsd.length, 3);
  assert.equal(createCalibration({ dist }).fit(x, y, { unit: ['a', 'a', 'b', 'b', 'c', 'c'] }).ok, true); // was refused unit_spans_several_standards
  assert.equal(createCalibration({ dist }).fit([0.1, 0.1, 0.2, 0.2, 0.3, 0.31], y, { unit: ['a', 'a', 'b', 'b', 'c', 'c'] }).reason, 'unit_spans_several_standards');
});
