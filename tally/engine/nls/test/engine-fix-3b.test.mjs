// Fault confirmed in docs/jobs/engine-review-2026-11-29 (re-checked in verify-out-recheck2) and fixed in job engine-fix-3b.
// verify-out-edge5: nls1-tolOf (R nls port bounds), nls2-york (York 2004, table values), nls7-fieller.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, fiellerRatio } from '../nls.mjs';
import { createDeming } from '../deming.mjs';
const D = await loadDist(), la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${label}: got ${got}, reference ${want}`);
test('nls.mjs fiellerRatio with a denominator known exactly (vb = 0): limits 1.8, 2.2', () => {
  const r = fiellerRatio({ a: 2, b: 1, va: 0.01, vb: 0, cab: 0, t: 2 }); near(r.lo.value, 1.8, 'lo'); near(r.hi.value, 2.2, 'hi'); // was both 'open'
});
test('constrain.mjs tolOf: a bound of 1e-9 binds at 1e-9, not anywhere within 1e-8 (R nls port: K 1e-9, Vm 84.807061)', () => {
  const nls = createNls({ la, ...D }), xs = [0.5, 1, 2, 4, 8, 16], y = [20.1, 33.2, 50.3, 66.4, 80.2, 88.7];
  const c = nls.fit('MM', xs.map((v) => v * 1e-9), y, { constraints: [{ coef: { K: 1 }, upper: 1e-9 }] });
  near(c.theta[1], 1e-9, 'K'); near(c.theta[0], 84.807061, 'Vm'); // was K 1.99067e-9, Vm 99.85, status ok
});
test('deming.mjs yorkLine: the slope does not depend on the unit of y (York 2004: -0.4805334)', () => {
  const dm = createDeming({ tInv: D.tInv, chi2Sf: D.chi2Sf });
  const X = [0, 0.9, 1.8, 2.6, 3.3, 4.4, 5.2, 6.1, 6.5, 7.4], Y = [5.9, 5.4, 4.4, 4.6, 3.5, 3.7, 2.8, 2.8, 2.4, 1.5];
  const sx = [1000, 1000, 500, 800, 200, 80, 60, 20, 1.8, 1].map((w) => 1 / Math.sqrt(w)), sy = [1, 1.8, 4, 8, 20, 20, 70, 70, 100, 500].map((w) => 1 / Math.sqrt(w));
  for (const k of [1, 1e-6, 1e-12]) near(dm.york(X, Y.map((v) => v * k), sx, sy.map((v) => v * k)).estimates.slope / k, -0.4805334, 'slope at ' + k); // 1e-12: was -0.4797481, 1 iteration
});
