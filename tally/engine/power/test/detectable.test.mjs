// tDetectable / tDetectableCurve: smallest true difference with the given power for a planned n (two-sample t, Bonferroni),
// and the per-pair margin, at sd and its 80% upper limit. MIT, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPower } from '../power.mjs';

const P = await loadPower();
const BASE = { sd: 1.38, sdDf: 10, alpha: 0.05, comparisons: 3, power: 0.8 };
const r1 = (x) => Math.round(x * 10) / 10;
// figures team targets, rounded to 0.1: n -> margin [lo, hi], detectable [lo, hi]
const TARGETS = { 6: [[2.3, 2.9], [3.0, 3.8]], 8: [[1.9, 2.4], [2.5, 3.2]], 10: [[1.6, 2.1], [2.2, 2.8]], 12: [[1.5, 1.9], [2.0, 2.5]] };

test('targets: margin and detectable at n 6, 8, 10, 12', () => {
  for (const [n, [margin, detectable]] of Object.entries(TARGETS)) {
    const r = P.tDetectable({ ...BASE, n: +n });
    assert.equal(r.ok, true);
    assert.deepEqual(r.margin.map(r1), margin, `margin n ${n}`);
    assert.deepEqual(r.detectable.map(r1), detectable, `detectable n ${n}`);
    assert.equal(r.df, 2 * (n - 1));
    assert.ok(Math.abs(r.alphaEach - 0.05 / 3) < 1e-15);
    assert.equal(r.method, 'noncentral_t');
  }
});

test('cross-check: tPower at the detectable difference is 0.80 (both ends)', () => {
  for (const n of [2, 3, 6, 8, 10, 12, 40, 200]) {
    const r = P.tDetectable({ ...BASE, n });
    const lo = P.tPower({ design: 'two-sample', n, d: r.detectable[0] / BASE.sd, alpha: r.alphaEach }).power;
    const hi = P.tPower({ design: 'two-sample', n, d: r.detectable[1] / r.sdUpper, alpha: r.alphaEach }).power;
    assert.ok(Math.abs(lo - 0.8) < 1e-6 && Math.abs(hi - 0.8) < 1e-6, `n ${n}: ${lo} ${hi}`);
  }
  const one = P.tDetectable({ ...BASE, n: 8, sides: 1 });
  const p1 = P.tPower({ design: 'two-sample', n: 8, d: one.detectable[0] / BASE.sd, alpha: one.alphaEach, sides: 1 }).power;
  assert.ok(Math.abs(p1 - 0.8) < 1e-6);
});

test('deliberate error: the central-t sum (t_a + t_b) sd sqrt(2/n) is not the answer', () => {
  // t_{0.80}(df) from tables: df 10 0.8791, df 14 0.8681. t_a is the engine's own margin / (sd sqrt(2/n)).
  for (const [n, tb] of [[6, 0.8791], [8, 0.8681]]) {
    const r = P.tDetectable({ ...BASE, n }), k = BASE.sd * Math.sqrt(2 / n);
    const central = (r.margin[0] / k + tb) * k;
    assert.ok(r.detectable[0] - central > 0.015, `n ${n}: central ${central} vs ${r.detectable[0]}`);
    const p = P.tPower({ design: 'two-sample', n, d: central / BASE.sd, alpha: r.alphaEach }).power;
    assert.ok(p < 0.7999, `n ${n}: power at the central-t sum ${p}`);
  }
});

test('no sdDf: hi equals lo; sdUpper is the Browne 80% limit', () => {
  const r = P.tDetectable({ sd: 1.38, n: 8, comparisons: 3 });
  assert.equal(r.margin[0], r.margin[1]);
  assert.equal(r.detectable[0], r.detectable[1]);
  assert.equal(r.sdUpper, 1.38);
  const u = P.tDetectable({ ...BASE, n: 8 }).sdUpper;
  assert.ok(Math.abs(u - P.pilotSdUpper({ sd: 1.38, n: 11, conf: 0.8 }).limits[0].ucl) < 1e-12);
});

test('curve: one entry per n, falling with n', () => {
  const c = P.tDetectableCurve({ ...BASE, nFrom: 6, nTo: 12 });
  assert.equal(c.length, 7);
  assert.deepEqual(c.map((r) => r.n), [6, 7, 8, 9, 10, 11, 12]);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].detectable[0] < c[i - 1].detectable[0] && c[i].margin[1] < c[i - 1].margin[1]);
  assert.deepEqual(c[2], P.tDetectable({ ...BASE, n: 8 }));
});

test('refusals', () => {
  const bads = [[{ ...BASE, n: 1 }, 'n'], [{ ...BASE, n: NaN }, 'n'], [{ ...BASE, n: 6, sd: 0 }, 'sd'], [{ ...BASE, n: 6, sd: -1 }, 'sd'],
    [{ ...BASE, n: 6, sdDf: 0.5 }, 'sd_df'], [{ ...BASE, n: 6, alpha: 0 }, 'alpha'], [{ ...BASE, n: 6, alpha: 1 }, 'alpha'],
    [{ ...BASE, n: 6, power: 1 }, 'power'], [{ ...BASE, n: 6, power: 0 }, 'power'], [{ ...BASE, n: 6, comparisons: 0 }, 'comparisons'],
    [{ ...BASE, n: 6, sides: 3 }, 'sides'], [{ ...BASE, n: 8, power: 0.01 }, 'power'], [{ ...BASE, n: 8, power: 0.05 / 3 }, 'power'],
    [{ sd: 1, n: 8, power: 0.05, sides: 1 }, 'power']];
  for (const [o, reason] of bads) assert.deepEqual(P.tDetectable(o), { ok: false, reason }, JSON.stringify(o));
  assert.deepEqual(P.tDetectable(null), { ok: false, reason: 'sd' });
  assert.deepEqual(P.tDetectableCurve({ ...BASE, nFrom: 1, nTo: 5 }), { ok: false, reason: 'n' });
  assert.deepEqual(P.tDetectableCurve({ ...BASE, nFrom: 8, nTo: 6 }), { ok: false, reason: 'n' });
});

// engine-fix-2 (29 Nov 2026): beyond df 1e4 the critical value is the central t's (R qt(0.975, 2 n - 2)), no longer the
// normal 1.959964 (at n 6000 that was 8e-5 too small)
test('large n (beyond df 1e4), sides 1 margin, non-integer n', () => {
  for (const [n, qt] of [[6000, 1.96016172637], [1e5, 1.95997584609]]) {
    const r = P.tDetectable({ sd: 1, n });
    assert.equal(r.ok, true, `n ${n}`);
    const p = P.tPower({ design: 'two-sample', n, d: r.detectable[0], alpha: 0.05 }).power;
    assert.ok(Math.abs(p - 0.8) < 1e-6, `n ${n}: ${p}`);
    assert.ok(Math.abs(r.margin[0] - qt * Math.sqrt(2 / n)) < 1e-9 * Math.sqrt(2 / n));
  }
  const one = P.tDetectable({ sd: 1, n: 8, sides: 1 });
  assert.ok(Math.abs(one.margin[0] / Math.sqrt(2 / 8) - 1.76131) < 1e-4); // t_0.95(14)
  const half = P.tDetectable({ sd: 1, n: 2.5 });
  assert.equal(half.df, 3);
});
