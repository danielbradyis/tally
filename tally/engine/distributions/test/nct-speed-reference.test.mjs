// Catalogue 1.21, calculator nct speed job (26 Nov 2026): the noncentral t lower tail, upper tail and density against an
// independent reference, mpmath at 40 digits from the definition (nct_speed_reference.json, made by
// make_nct_speed_reference.py), over far tails on both sides, small df, df 1e4 and noncentrality up to 100.
// Tolerance 1e-9 relative, as in calculator-nct-speed.test.mjs. A reference value below 1e-300 is only required to be
// below 1e-300 here. Also: the two reference tails add to 1 (a check on the reference itself).
// Run: node --test engine/distributions/test/nct-speed-reference.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../calculator.mjs';

const C = await load();
const REF = JSON.parse(readFileSync(new URL('./nct_speed_reference.json', import.meta.url))).points;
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
  console.log(`MPMATH ${n} values: largest relative difference, lower ${worst.lower.toExponential(2)}, upper ${worst.upper.toExponential(2)}, density ${worst.density.toExponential(2)}`);
});
// The density summed outwards from its peak (large noncentrality, x > 0): Simpson's rule over the density equals the
// difference of the lower tails, on fine grids where Simpson's error is far below the tolerance.
test('noncentral t, large noncentrality: the density integrates to the lower tail (Simpson, 1e-9 relative)', () => {
  for (const [df, nc, a, b] of [[50, 100, 60, 160], [1e4, 100, 95, 105], [1.5, 37, 5, 200], [5, 30, 20, 60], [0.3, 100, 50, 400]]) {
    const N = 20000, h = (b - a) / N, q = { df, nc }, f = x => C.probability({ dist: 'noncentral_t', params: q, x }).density;
    let s = f(a) + f(b); for (let i = 1; i < N; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
    const area = s * h / 3, want = C.between({ dist: 'noncentral_t', params: q, from: a, to: b }).p;
    console.log(`SIMPSON df ${df}, nc ${nc}, ${a} to ${b}: ${area} vs ${want}`);
    assert.ok(Math.abs(area - want) <= 1e-9 * want, `df ${df}, nc ${nc}: ${area} vs ${want}`);
  }
});
// Found in this job: at large noncentrality the density series was summed from k = 0 (2.6 to 2.9 s for this curve).
test('noncentral t curve at 4001 points, df 50, nc 100, -10 to 300 (large noncentrality): under 2 s', () => {
  const t0 = performance.now(), r = C.curve({ dist: 'noncentral_t', params: { df: 50, nc: 100 }, from: -10, to: 300, points: 4001 }), ms = performance.now() - t0;
  console.log(`TIMING df 50, nc 100, -10 to 300: ${(ms / 1000).toFixed(2)} s`);
  assert.equal(r.ok, true, r.reason); assert.ok(r.density.every(v => typeof v === 'number' && v >= 0));
  assert.ok(ms < 2000, `took ${Math.round(ms)} ms`);
});
