// Power-10: Wald (1940) exact ICC interval as the default for unequal group sizes; seeded coverage grid; SE without a jump at
// equal sizes. MIT, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const here = (f) => new URL(f, import.meta.url);
const P = await loadPower();
const W = JSON.parse(readFileSync(here('./icc_wald_reference.json'), 'utf8'));
const within = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}, tolerance ${tol}`);

test('ICC unequal sizes: default is the Wald exact interval, against the numpy/scipy brentq implementation (1e-12)', () => {
  for (const c of W.cases) {
    const r = P.iccRange({ y: c.y, conf: c.conf }), e = P.iccRange({ y: c.y, conf: c.conf, interval: 'wald' });
    assert.equal(r.method, 'wald_exact', c.id); assert.equal(r.lower, e.lower); assert.equal(r.upper, e.upper);
    within(r.lower, c.wald[0], 1e-12, `${c.id} lower`); within(r.upper, c.wald[1], 1e-12, `${c.id} upper`);
    assert.ok(r.lower <= r.upper, `${c.id} order`);
  }
  // Clamp: no group effect and one large group; both limits on the floor -1/(n_max - 1), flagged.
  const cl = P.iccRange({ y: W.cases.find((c) => c.id === 'clamp').y });
  assert.equal(cl.clamped, true); assert.equal(cl.lower, -1 / 19); assert.equal(cl.upper, -1 / 19);
  assert.equal(P.iccRange({ y: W.cases[0].y }).clamped, undefined);
  // Deliberate error: the Searle n0 interval (the old default) is outside the tolerance on the strongly imbalanced high-ICC case.
  const c = W.cases.find((x) => x.id === 'f'), s = P.iccRange({ y: c.y, conf: c.conf, interval: 'searle_n0' });
  assert.ok(Math.abs(s.lower - c.wald[0]) > 1e-3 || Math.abs(s.upper - c.wald[1]) > 1e-3, 'Searle not distinct from Wald');
});

test('ICC unequal sizes: R reference (hand-written from Burdick and Graybill 1992; runs when test/r_icc_wald.json exists), 1e-8', (t) => {
  if (!existsSync(here('./r_icc_wald.json'))) { t.skip('R reference not generated here: run Rscript test/make_r_icc_wald.R'); return; }
  const R = JSON.parse(readFileSync(here('./r_icc_wald.json'), 'utf8'));
  for (const rc of R.cases) {
    const c = W.cases.find((x) => x.id === rc.id), r = P.iccRange({ y: c.y, conf: c.conf });
    within(r.lower, rc.wald[0], 1e-8, `${rc.id} R lower`); within(r.upper, rc.wald[1], 1e-8, `${rc.id} R upper`);
  }
});

test('ICC coverage grid (seeded, stored): Wald within Monte Carlo error of 0.95 in every cell; Searle n0 and Thomas-Hultquist are not', () => {
  assert.equal(W.coverage.length, 36); assert.equal(W.reps, 20000);
  const tol = 3 * W.mcSe;
  for (const row of W.coverage) within(row.wald.coverage, 0.95, tol, `${row.design} rho ${row.rho} Wald`);
  assert.ok(Math.min(...W.coverage.map((r) => r.searle.coverage)) < 0.95 - tol, 'Searle n0 under-coverage not reproduced');
  assert.ok(Math.min(...W.coverage.map((r) => r.th.coverage)) < 0.95 - tol, 'Thomas-Hultquist under-coverage not reproduced');
  // Equal sizes: the three intervals coincide.
  for (const row of W.coverage.filter((r) => r.design === 'k6_equal4')) { assert.equal(row.wald.coverage, row.searle.coverage); assert.equal(row.th.coverage, row.searle.coverage); }
});

test('ICC SE: no jump between equal and unequal sizes (Smith x sqrt(N/(N-1)) equals Fisher at equal sizes; R ICCest Smith reference)', () => {
  // Smith's variance (Donner 1986) written out independently, for the sizes alone.
  const smithVar = (r, ns) => {
    const k = ns.length, N = ns.reduce((a, b) => a + b, 0), s2 = ns.reduce((a, v) => a + v * v, 0), s3 = ns.reduce((a, v) => a + v ** 3, 0);
    const n0 = (N - s2 / N) / (k - 1);
    return 2 * (1 - r) ** 2 / n0 ** 2 * ((1 + r * (n0 - 1)) ** 2 / (N - k) + ((k - 1) * (1 - r) * (1 + r * (2 * n0 - 1)) + r * r * (s2 - 2 * s3 / N + s2 * s2 / N ** 2)) / (k - 1) ** 2);
  };
  // Equal sizes: the code's (Fisher) SE equals Smith x sqrt(N/(N-1)) to rounding, so the unequal-size branch meets it.
  const y = [[1, 2, 3, 4, 5], [2, 4, 3, 6, 5], [5, 6, 7, 6, 8], [0, 1, 2, 1, 3], [4, 4, 5, 3, 6], [2, 3, 2, 4, 2]];
  const e = P.iccRange({ y }), N = 30;
  within(e.se, Math.sqrt(N / (N - 1) * smithVar(e.icc, [5, 5, 5, 5, 5, 5])), 1e-14, 'equal sizes');
  // Unequal sizes: SE is the scaled Smith value (old code: unscaled, off by a factor 1.017 here, beyond the tolerance).
  const c = W.cases.find((x) => x.id === 'a'), r = P.iccRange({ y: c.y }), ns = c.y.map((g) => g.length), M = ns.reduce((a, b) => a + b, 0);
  within(r.se, Math.sqrt(M / (M - 1) * smithVar(r.icc, ns)), 1e-14, 'unequal sizes');
  assert.ok(Math.abs(r.se - Math.sqrt(smithVar(r.icc, ns))) > 1e-4, 'unscaled Smith not distinct');
});
