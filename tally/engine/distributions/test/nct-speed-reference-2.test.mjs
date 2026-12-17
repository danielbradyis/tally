// Catalogue 1.21, calculator nct speed job (26 Nov 2026): the noncentral t lower tail, upper tail and density against an
// independent reference, mpmath at 40 digits from the definition (nct_speed_reference_2.json, made by
// make_nct_speed_reference.py extra), the points review round 1 asked for: df 0.01, 0.05, 120, 700; nc +-8, +-35; x +-30, +-1e3.
// Tolerance 1e-9 relative, as in calculator-nct-speed.test.mjs. A reference value below 1e-300 is only required to be
// below 1e-300 here. Also: the two reference tails add to 1 (a check on the reference itself).
// Run: node --test engine/distributions/test/nct-speed-reference-2.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../calculator.mjs';

const C = await load();
const REF = JSON.parse(readFileSync(new URL('./nct_speed_reference_2.json', import.meta.url))).points;
test('noncentral t: tails and density equal mpmath to 1e-9 relative', () => {
  const worst = { lower: 0, upper: 0, density: 0 }; let n = 0;
  for (const p of REF) {
    const id = `df ${p.df}, nc ${p.nc}, x ${p.x}`, r = C.probability({ dist: 'noncentral_t', params: { df: p.df, nc: p.nc }, x: p.x });
    assert.equal(r.ok, true, `${r.reason} at ${id}`);
    if (p.lower !== null && p.upper !== null) { const s = Number(p.lower) + Number(p.upper); assert.ok(Math.abs(s - 1) < 1e-15, `reference tails add to ${s} at ${id}`); }
    for (const k of ['lower', 'upper', 'density']) {
      if (p[k] === null) continue;
      const want = Number(p[k]), got = r[k];
      if (want < 1e-300) { assert.ok(got >= 0 && got < 1e-300, `${k} at ${id}: ${got} vs ${p[k]}`); continue; }
      const rel = Math.abs(got - want) / want;
      assert.ok(rel <= 1e-9, `${k} at ${id}: ${got} vs ${p[k]} (relative ${rel.toExponential(2)})`);
      worst[k] = Math.max(worst[k], rel); n++;
    }
  }
  console.log(`MPMATH-2 ${n} values: largest relative difference, lower ${worst.lower.toExponential(2)}, upper ${worst.upper.toExponential(2)}, density ${worst.density.toExponential(2)}`);
});
