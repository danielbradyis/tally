// Cross-check: the t quantiles and F(1, df) quantiles behind the Wald and profile cutoffs, through the Boost
// adapter (../boost-dist.mjs) and through the old path (tally/source/web/stats.js; F(1, df) = t squared).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadDist } from '../boost-dist.mjs';

createRequire(import.meta.url)('../../../source/web/stats.js'); // sets globalThis.Stats
const S = globalThis.Stats, B = await loadDist();
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
const levels = [0.5, 0.8, 0.9, 0.95, 0.99, 0.999, 0.9999], dfs = [1, 2, 3, 5, 8, 14, 21, 50, 200, 1e4, 1e6];

test('stats.js and Boost agree on t quantiles at the profile levels (relative 1e-8)', () => {
  let worst = 0, n = 0;
  for (const lv of levels) for (const df of dfs) for (const p of [1 - (1 - lv) / 2, (1 - lv) / 2]) { worst = Math.max(worst, rel(B.tInv(p, df), S.tInv(p, df))); n++; }
  console.log(`  tInv: ${n} argument sets, worst relative difference ${worst.toExponential(2)}`);
  assert.ok(worst <= 1e-8, `worst ${worst}`);
});
test('stats.js (t squared) and Boost F(1, df) agree on the profile cutoff (relative 1e-8)', () => {
  let worst = 0, n = 0;
  for (const lv of levels) for (const df of dfs) { worst = Math.max(worst, rel(B.fInv(lv, 1, df), S.tInv(1 - (1 - lv) / 2, df) ** 2)); n++; }
  console.log(`  fInv(level, 1, df): ${n} argument sets, worst relative difference ${worst.toExponential(2)}`);
  assert.ok(worst <= 1e-8, `worst ${worst}`);
});
test('adapter: known values, edges and bad input', () => {
  assert.ok(Math.abs(B.tInv(0.975, 10) - 2.228138851986274) < 1e-12);
  assert.ok(Math.abs(B.tInv(0.025, 10) + 2.228138851986274) < 1e-12);
  assert.ok(Math.abs(B.tInv(0.975, Infinity) - 1.959963984540054) < 1e-12);
  assert.ok(Math.abs(B.fInv(0.95, 1, 10) - 4.964602743730711) < 1e-12);
  assert.equal(B.tInv(0.5, 7), 0);
  for (const bad of [B.tInv(0, 7), B.tInv(1, 7), B.tInv(0.9, 0), B.tInv(NaN, 3), B.fInv(0, 1, 5), B.fInv(1, 1, 5), B.fInv(0.9, 0, 5), B.fInv(0.9, 1, -2), B.fInv(0.9, 1, NaN)]) assert.ok(Number.isNaN(bad));
  assert.equal(B.tInv(1e-300, 5), -Infinity); assert.ok(B.tInv(1 - 1e-16, 5) > 0);
  assert.equal(loadDist(), loadDist()); // one init, one promise
});
