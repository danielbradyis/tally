// Faults confirmed against R in docs/jobs/engine-review-2026-11-29 (re-checked in verify-out-recheck2) and fixed in job engine-fix-3b.
// verify-out-edge3/mixed1.mjs and mixed1.R (lme4 lmer; R's "NA/NaN/Inf in 'y'").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { createDeltaAdjust } from '../delta-adjust.mjs';
import { createPanel } from '../hausman.mjs';
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist = await loadDist();
const near = (got, want, label, rel = 1e-5) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);
test('mixed.mjs: grouping labels that hold a colon stay separate levels (lmer: 4 levels, variance 1.1635, sigma 0.22913, logLik -6.96049)', () => {
  const b = ['a:b', 'a:b', 'a:b', 'a', 'a', 'a', 'x', 'x', 'x', 'y', 'y', 'y'], f = ['c', 'c', 'c', 'b:c', 'b:c', 'b:c', 'z', 'z', 'z', 'z', 'z', 'z'];
  const m = createMixed({ la, dist }).fit({ response: 'y', terms: [], random: [{ group: ['b', 'f'], intercept: true }] }, { y: [1.0, 1.3, 0.8, 3.1, 2.9, 3.3, 2.0, 2.2, 1.7, 0.5, 0.9, 0.6], b, f });
  assert.equal(m.varcomp[0].levels, 4); near(m.varcomp[0].cov[0][0], 1.1635, 'variance', 1e-4); near(m.sigma, 0.22913, 'sigma', 1e-4); near(m.logLik, -6.96049, 'logLik'); // was 3 levels, 0.37028, 0.87326, -16.38864
});
test('delta-adjust.mjs and hausman.mjs: an infinite value is refused, not taken as missing (R: NA/NaN/Inf in y)', () => {
  const y = [1.2, 0.7, -Infinity, 2.1, 1.9, 0.4, 1.5, null, 2.4, 1.1], g = ['a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b'];
  const r = createDeltaAdjust({ la, dist }).analyse({ y, g }, { response: 'y', group: 'g', delta: 0, m: 5, seed: 1 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'not-finite'); // was imputed silently, estimate -0.0581818
  const unit = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4], x = [1, 2, 3, 2, 3, 5, 1, 4, 2, 3, 5, 6], yy = [2.1, 3.9, 6.2, 4.1, -Infinity, 9.8, 2.5, 8.1, 4.2, 6.9, 9.7, 12.4];
  const h = createPanel({ la, dist }).hausman({ unit, x, y: yy }, { unit: 'unit', response: 'y', regressors: ['x'] });
  assert.equal(h.ok, false); assert.equal(h.reason, 'not-finite'); // was ok, dropped 1, H 2.3501
});
