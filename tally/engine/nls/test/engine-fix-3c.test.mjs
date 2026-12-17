// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge5 (nls4-more.mjs, nls8-pbselect.mjs). R 4.3.3 nls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls } from '../nls.mjs';
const D = await loadDist(), la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), nls = createNls({ la, ...D });
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${label}: got ${got}, R ${want}`);
const S = [1, 2, 5, 10, 1, 2, 5, 10, 1, 2, 5, 10], I = [0, 0, 0, 0, 1, 1, 1, 1, 3, 3, 3, 3];

test('more.mjs: a weighted fit has a log-likelihood, AIC and BIC, as R logLik.nls (competitive, weights 1 / v^2: 11.76132016, -15.52264032, -13.58301372)', () => {
  const v = S.map((s, i) => 10 * s / (2 * (1 + I[i] / 1.5) + s) * (1 + 0.03 * Math.sin((i + 1) * 2.3))), weights = v.map((t) => 1 / (t * t));
  const f = nls.fitInhibition('competitive', S, I, v, { weights }); // logLik, aic and bic were null
  near(f.logLik, 11.76132016, 'logLik'); near(f.aic, -15.52264032, 'AIC'); near(f.bic, -13.58301372, 'BIC');
  const c = nls.compareInhibition(S, I, v, { weights }); // was status failed, reason noModelFitted
  assert.notEqual(c.reason, 'noModelFitted'); near(c.table.find((r) => r.kind === 'competitive').aic, -15.52264032, 'AIC in the table');
});
test('more.mjs: a weighted fit of data with no noise is refused as exact, as the unweighted one (R nls fails on it)', () => {
  const v = S.map((s, i) => 10 * s / (2 * (1 + I[i] / 1.5) + s));
  assert.equal(nls.fitInhibition('competitive', S, I, v, {}).reason, 'exactFit');
  const w = nls.fitInhibition('competitive', S, I, v, { weights: v.map((t) => 1 / (t * t)) }); // was status ok with SEs near 1e-15
  assert.equal(w.status, 'failed'); assert.equal(w.reason, 'exactFit');
});
test('pb.mjs select with over 1000 rows on a large offset: the same counts as the direct algorithm and as an exact integer count (NumPy: dropped 43442 at 1e4, 44160 at 1e6)', async () => {
  const { createPassingBablok } = await import('../pb.mjs'); const pb = createPassingBablok({ tInv: D.tInv }).passingBablok;
  let st = 12345; const rnd = () => (st = (st * 1103515245 + 12345) % 2147483648) / 2147483648; // the generator of nls8-pbselect.mjs, cases in its order
  for (const [off, n, dropped] of [[1e6, 3000, 44160], [1e4, 3000, 43442], [1e8, 1500, 10846]]) {
    const x = [], y = [];
    for (let i = 0; i < n; i++) { const xi = off + Math.floor(rnd() * 51); x.push(xi); y.push(xi + Math.floor(rnd() * 7) - 3); }
    const r = pb(x, y, { algorithm: 'select' }); // was selectionFailed at 1e6 and 1e8, dropped 33028 at 1e4
    assert.equal(r.status, 'ok', 'offset ' + off + ': ' + r.reason); assert.equal(r.counts.dropped, dropped, 'dropped at ' + off); assert.equal(r.estimates.slope, 1); assert.equal(r.estimates.intercept, 0);
  }
});
