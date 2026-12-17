// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge6/f14-15-17-psy.mjs. R 4.3.3 stats::varimax.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schmidLeiman } from '../omegah.mjs';
import { varimax } from '../rotation.mjs';

test('omegah.mjs schmidLeiman with two group factors: a general loading below 0.1 is refused, as the stated rule (CONVENTIONS.identified)', () => {
  const L = [[0.7, 0], [0.7, 0], [0.7, 0], [0, 0.7], [0, 0.7], [0, 0.7]];
  const r = schmidLeiman(L, [[1, 0.005], [0.005, 1]]); // sqrt(0.005) = 0.0707: was a full result, general 0.0495
  assert.equal(r.error, 'general_factor_not_identified'); assert.ok(Math.abs(r.extra.secondOrderLoadings[0] - Math.sqrt(0.005)) < 1e-15);
  const ok = schmidLeiman(L, [[1, 0.5], [0.5, 1]]); assert.equal(ok.error, undefined); assert.ok(Math.abs(ok.secondOrder[0] - Math.sqrt(0.5)) < 1e-15);
});
test('rotation.mjs varimax: a loading that is not a finite number is refused (stats::varimax: "infinite or missing values in \'x\'")', () => {
  for (const bad of [NaN, Infinity]) { const r = varimax([[0.8, 0.1], [0.7, 0.2], [bad, 0.6]]); assert.equal(r.error, 'loadings_not_finite'); } // were NaN loadings, converged true
});
test('rotation.mjs varimax with a flat criterion (items at 10, 70 and 130 degrees): the loadings are left as given, as stats::varimax (rotmat the identity)', () => {
  const A = [10, 70, 130].map((d) => [0.7 * Math.cos(d * Math.PI / 180), 0.7 * Math.sin(d * Math.PI / 180)]);
  const r = varimax(A); // was turned about 17 degrees: row 1 (0.69456, -0.08711)
  assert.equal(r.converged, true); r.loadings.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - A[i][j]) < 1e-12, `row ${i}: ${row}`)));
  assert.ok(Math.abs(r.loadings[0][0] - 0.6893654271) < 1e-9 && Math.abs(r.loadings[0][1] - 0.1215537244) < 1e-9); // R: 0.68937, 0.12155
  // a criterion that is not flat is still maximised (R varimax(B, eps = 1e-14), absolute values)
  const c = Math.cos(0.5), s = Math.sin(0.5), B = [[0.8, 0.1], [0.7, 0.2], [0.6, 0.15], [0.1, 0.8], [0.2, 0.7], [0.15, 0.75]].map(([x, y]) => [x * c + y * s, -x * s + y * c]);
  const got = varimax(B).loadings.map((row) => row.map(Math.abs).sort((a, b) => a - b)), want = [[0.09370898439, 0.8007612792], [0.1944918863, 0.701550359], [0.1452794216, 0.6011604525], [0.1062848377, 0.7991892975], [0.2054957579, 0.6984063956], [0.1558902978, 0.7487978466]];
  got.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - want[i][j]) < 1e-6, `B row ${i}: ${row} against ${want[i]}`)));
});
test('rotation.mjs oblimin: when a start other than the identity gives the lower criterion the result says so (GPArotation::oblimin from the identity: 0.26637107838; lowest found 0.266050)', async () => {
  const { oblimin } = await import('../rotation.mjs');
  // matrix no. 135 of f16-oblimin-starts.R (random uniform loadings, seed 16)
  const A = [[-0.07407232588157053, 0.028131037065759257, -0.461043728236109], [-0.2792340592481196, 0.06396844116970901, 0.8445938158314675], [-0.07968812640756373, -0.35082105612382297, -0.24953974694944914], [-0.8271140130702407, -0.587213648390025, 0.2926404184196144],
    [0.6163621525280177, -0.254783142870292, -0.317081170482561], [0.7313521121162921, 0.45908396006561814, 0.6848684336990117], [0.4176820962689817, -0.252857921551913, 0.5503634300082921], [-0.18274126220494513, -0.40461852215230465, 0.4716515966691076]];
  const r = oblimin(A); // was the lower minimum with nothing to say it differs from R's
  assert.ok(Math.abs(r.criterion - 0.266050) < 1e-6, 'criterion ' + r.criterion); assert.ok(r.start > 0);
  assert.ok(Math.abs(r.identityStart.criterion - 0.26637107837704865) < 1e-8, 'identity start ' + r.identityStart.criterion); // R's answer, kept beside the lower one
  const plain = oblimin([[0.8, 0.1], [0.7, 0.2], [0.6, 0.15], [0.1, 0.8], [0.2, 0.7], [0.15, 0.75]]); assert.equal(plain.start, 0); assert.equal(plain.identityStart, undefined);
});
