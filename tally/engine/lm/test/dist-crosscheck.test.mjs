// Cross-check: every p-value and t quantile the LM tests use, through the Boost distributions module
// (boost-dist.mjs) and through the old path (tally/source/web/stats.js). dist-args.json holds the
// arguments the other test files really pass (recorded from a run of them; 767 t, 126 F, 69 t quantiles).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadDist } from '../boost-dist.mjs';

createRequire(import.meta.url)('../../../source/web/stats.js'); // sets globalThis.Stats
const S = globalThis.Stats, B = await loadDist();
const args = JSON.parse(readFileSync(new URL('./dist-args.json', import.meta.url), 'utf8'));
const num = (a) => a.map((x) => (x === 'Infinity' ? Infinity : x));
const rel = (a, b) => (a === b || (Number.isNaN(a) && Number.isNaN(b)) ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
const OLD = { tTwoSided: (t, df) => S.tTwoSided(t, df), fSf: (f, a, b) => S.fSf(f, a, b), tInv: (p, df) => S.tInv(p, df) };

for (const [name, tol] of [['tTwoSided', 1e-8], ['fSf', 1e-8], ['tInv', 1e-8]]) {
  test(`stats.js and Boost agree on every ${name} the LM tests use (relative ${tol})`, () => {
    let worst = 0, at = null;
    for (const a of args[name].map(num)) {
      const r = rel(B[name](...a), OLD[name](...a));
      if (r > worst) { worst = r; at = a; }
    }
    console.log(`  ${name}: ${args[name].length} argument sets, worst relative difference ${worst.toExponential(2)} at ${JSON.stringify(at)}`);
    assert.ok(worst <= tol, `${name} differs by ${worst} at ${JSON.stringify(at)}`);
  });
}

test('adapter: edges and bad input', () => {
  assert.ok(Number.isNaN(B.tTwoSided(NaN, 5)) && Number.isNaN(B.tTwoSided(1, 0)) && Number.isNaN(B.fSf(1, 0, 3)));
  assert.equal(B.fSf(0, 2, 3), 1); assert.equal(B.fSf(Infinity, 2, 3), 0);
  assert.equal(B.tInv(0.5, 7), 0); assert.ok(Number.isNaN(B.tInv(0, 7)) && Number.isNaN(B.tInv(1, 7)));
  assert.ok(Math.abs(B.tInv(0.975, Infinity) - 1.959963984540054) < 1e-12);
  assert.ok(Math.abs(B.tInv(0.975, 10) - 2.228138851986274) < 1e-12);
  assert.ok(Math.abs(B.tInv(0.025, 10) + 2.228138851986274) < 1e-12);
  assert.ok(Math.abs(B.tTwoSided(2.228138851986274, 10) - 0.05) < 1e-13);
  assert.equal(B.tInv(1e-300, 5), -Infinity); assert.equal(B.tInv(1 - 1e-16, 5) > 0, true); // sign kept in the far tail
  assert.equal(loadDist(), loadDist()); // one init, one promise
});
