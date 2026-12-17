// Catalogue 1.21, calculator nct speed job, review round 1 (docs/jobs/calculator-nct-speed/REVIEW.md, finding 3,
// 26 Nov 2026): at large df the fix made curves slow (df 1e4, nc 37.5, x 0 to 0.5: 1.05 s on main, 7.32 s on the
// branch), because both small-tail integrals ran at every point before the Boost.Math fallback. Second look (26 Nov):
// above df 200 a Boost.Math value outside [0, 1] (df 1e4, nc 37.5, x 72.77: 1.0000000000066) was passed on, and three
// curves at df 1e4 were refused. Permanent tests: the two points; the three curves of the review; a sweep of df x nc
// in which every curve is given (but the one main also refuses) and none costs more than a cap of calls to the
// distributions module (deterministic: 3 times the largest count of 26 Nov), with 6 s of wall time as a backstop.
// Run: node --test engine/distributions/test/nct-speed-large-df.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCalculator } from '../calculator.mjs';
import { load as loadBoost } from '../module/tally_dist.mjs';

const B = await loadBoost(), POINTS = 4001, BACKSTOP = 6000;
// The calculator on a distributions module that counts its calls: nct = Boost.Math noncentral t routines, other = the
// rest (chi-square areas inside the integrals, the normal).
const count = { nct: 0, other: 0 }, W = {};
for (const k of Object.keys(B)) { const f = B[k]; W[k] = typeof f !== 'function' ? f : (...a) => { count[k.startsWith('nct_') ? 'nct' : 'other']++; return f(...a); }; }
const C = createCalculator({ B: W });
// 3 times the largest counts over the sweep on 26 Nov 2026 (noncentral t 4001, other 6,046,480 at df 50, nc 0.5, 0 to 0.5)
const CAP = { nct: 3 * 4001, other: 3 * 6046480 };
function run(params, from, to) {
  count.nct = 0; count.other = 0;
  const t0 = performance.now(), r = C.curve({ dist: 'noncentral_t', params, from, to, points: POINTS }), ms = performance.now() - t0;
  if (r.ok) for (let i = 0; i < POINTS; i++) {
    assert.ok(typeof r.density[i] === 'number' && r.density[i] >= 0, `density[${i}] = ${r.density[i]}`);
    assert.ok(r.lower[i] >= 0 && r.lower[i] <= 1, `lower[${i}] = ${r.lower[i]}`);
    if (i) assert.ok(r.lower[i] >= r.lower[i - 1] * (1 - 1e-12) - 1e-15, `lower falls at ${i}`);
  }
  return [r, ms, { ...count }];
}
const costOk = (id, ms, n) => {
  assert.ok(n.nct <= CAP.nct && n.other <= CAP.other, `${id}: ${n.nct} noncentral t calls, ${n.other} other calls (caps ${CAP.nct}, ${CAP.other})`);
  assert.ok(ms < BACKSTOP, `${id}: took ${Math.round(ms)} ms`);
};

test('second look: above df 200 a Boost.Math value outside [0, 1] is not passed on', () => {
  // Boost.Math nct_sf at these points (equal to the calculator's integral of round 1); the lower tail is 1 to rounding
  for (const [df, nc, x, upper] of [[1e4, 37.5, 72.77, 1.034806290385215e-217], [1e4, 100, 147.5575, 4.550970298739708e-245]]) {
    for (const [q, y, want, tail] of [[{ df, nc }, x, upper, 'upper'], [{ df, nc: -nc }, -x, upper, 'lower']]) {
      const r = C.probability({ dist: 'noncentral_t', params: q, x: y }), id = `df ${q.df}, nc ${q.nc}, x ${y}`;
      assert.equal(r.ok, true, `${r.reason} at ${id}`);
      assert.ok(Math.abs(r[tail] - want) <= 1e-9 * want, `${tail} at ${id}: ${r[tail]} vs ${want}`);
      assert.ok(Math.abs(r[tail === 'upper' ? 'lower' : 'upper'] - 1) <= 1e-15, `other tail at ${id}`);
      assert.ok(r.density > 0, `density at ${id}`);
    }
  }
});
for (const [params, from, to] of [[{ df: 1e4, nc: 37.5 }, 0, 0.5], [{ df: 1e4, nc: 0.5 }, -10, 300], [{ df: 5000, nc: 5 }, 0, 0.5]]) {
  const id = `df ${params.df}, nc ${params.nc}, ${from} to ${to}`;
  test(`review round 1: noncentral t curve at 4001 points, ${id}: within the call caps`, () => {
    const [r, ms, n] = run(params, from, to);
    console.log(`TIMING ${id}: ${(ms / 1000).toFixed(2)} s, ${n.nct} noncentral t calls, ${n.other} other calls`);
    assert.equal(r.ok, true, r.reason); costOk(id, ms, n);
  });
}
// Refused on main too (a question for the manager, review round 1, item 6); every other curve must be given.
const REFUSED = new Set(['df 10000, nc -37.5, -10 to 300']);
test('sweep: df {0.01, 0.3, 1.5, 5, 50, 1e4} x nc {+-100, +-37.5, +-5, 0.5} x five ranges: given, and within the call caps', () => {
  let worst = 0, worstId = '', most = { nct: 0, other: 0 }, n = 0;
  for (const df of [0.01, 0.3, 1.5, 5, 50, 1e4]) for (const nc of [100, -100, 37.5, -37.5, 5, -5, 0.5])
    for (const [from, to] of [[-1e6, 1e6], [-100, 0], [0, 0.5], [-10, 300], [-5, 10]]) {
      const id = `df ${df}, nc ${nc}, ${from} to ${to}`, [r, ms, c] = run({ df, nc }, from, to); n++;
      if (REFUSED.has(id)) { assert.equal(r.ok, false, `${id} is given now: update REFUSED`); continue; }
      assert.equal(r.ok, true, `${id}: ${r.reason}`);
      if (ms > worst) { worst = ms; worstId = id; }
      most = { nct: Math.max(most.nct, c.nct), other: Math.max(most.other, c.other) };
      costOk(id, ms, c);
    }
  console.log(`SWEEP ${n} curves: slowest ${(worst / 1000).toFixed(2)} s (${worstId}); most calls: noncentral t ${most.nct}, other ${most.other}`);
});
