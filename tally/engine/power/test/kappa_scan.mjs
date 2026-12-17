// Power-7 review round 3 check, shared by power7_scan_{1,2,3}.test.mjs (one case per file, so node --test runs them in
// parallel; power-8). kappaN by simulation, coarse scan: no earlier n in [0.8 n, n) reaches the target (same seed).
// bf0c70b5 returned 538, 547 and 586 here, though 535, 543 and 582 already reach 0.8.
// MIT, Copyright (c) 2026 Daniel Brady.
import assert from 'node:assert/strict';
import { loadPower } from '../power.mjs';

export const CASES = [
  { kappa0: 0.2, kappa1: 0.25, props: [0.25, 0.25, 0.25, 0.25], raters: 6, n: 535 },
  { kappa0: 0.4, kappa1: 0.47, props: [0.2, 0.3, 0.5], raters: 3, n: 543 },
  { kappa0: 0.5, kappa1: 0.56, props: [0.3, 0.3, 0.4], raters: 4, n: 582 },
];
export const TITLE = 'kappaN by simulation, coarse scan: no earlier n in [0.8 n, n) reaches the target (review round 3; same seed)';

export async function checkCase(i) {
  const P = await loadPower();
  const { n: expect, ...c } = CASES[i];
  const r = P.kappaN(c);
  assert.ok(r.method === 'simulation' && r.power >= 0.8, `${c.kappa0} vs ${c.kappa1}: ${r.n} ${r.why}`);
  for (let k = Math.ceil(0.8 * r.n); k < r.n; k++) assert.ok(P.kappaPower({ ...c, n: k }).power < 0.8, `${c.kappa0} vs ${c.kappa1}: n ${k} reaches 0.8 before ${r.n}`);
  assert.equal(r.n, expect);
}
