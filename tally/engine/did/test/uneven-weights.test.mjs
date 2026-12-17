// did-7: imputation SEs with uneven sampling weights (Monte Carlo, stored as a test). Fixed design per case
// (6 periods, cohorts 0/3/4/5 in turn, lognormal weights exp(sig N(0,1)), effect correlated with log w),
// outcomes redrawn 300 times. Ratio = RMS reported SE / SD of the estimates. The full grid behind the threshold
// (n 60-600, sig 0-1.6, 400-600 draws) is in NOTES.md: below 50 Kish effective units ratio 0.78-0.93,
// coverage 85-91%; from 50 on 0.92-1.04. Here: one case under 50 (note shown, SE small) and one above (no
// note, SE about right); unweighted data never get the note.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { did, dist } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
import { createRng } from '../../resampling/rng.mjs';
const ev = createEventStudy({ did, dist });
const hasNote = (b) => b.notes.some((s) => s.includes('Kish effective number'));
function sim(n, sig, reps, seed) {
  const rng = createRng(seed);
  const norm = () => dist.normInv(Math.min(Math.max(rng.uniform(), 1e-12), 1 - 1e-12));
  const G = [0, 3, 4, 5], g = [], w = [];
  for (let i = 0; i < n; i++) { g.push(G[i % 4]); w.push(Math.exp(sig * norm())); }
  const est = [], se = []; let first = null;
  for (let r = 0; r < reps; r++) {
    const d = { id: [], t: [], g: [], y: [], ...(sig > 0 ? { w: [] } : {}) };
    for (let i = 0; i < n; i++) {
      const a = norm(), te = 1 + 0.5 * Math.log(w[i]) + 0.5 * norm();
      for (let t = 1; t <= 6; t++) { d.id.push(i); d.t.push(t); d.g.push(g[i]); if (sig > 0) d.w.push(w[i]); d.y.push(a + 0.3 * t + (g[i] && t >= g[i] ? te : 0) + norm()); }
    }
    const b = ev.imputation(d, {});
    assert.equal(b.ok, true, b.message);
    if (!first) first = b;
    est.push(b.overall.estimate); se.push(b.overall.se);
  }
  const m = est.reduce((s, v) => s + v, 0) / reps, sd = Math.sqrt(est.reduce((s, v) => s + (v - m) ** 2, 0) / (reps - 1));
  return { first, ratio: Math.sqrt(se.reduce((s, v) => s + v * v, 0) / reps) / sd };
}
test('under 50 effective units: note shown, SEs run small (120 units, sig 1)', () => {
  const o = sim(120, 1, 300, 120100);
  assert.ok(o.first.effectiveUnits < 50, 'effective ' + o.first.effectiveUnits);
  assert.ok(hasNote(o.first));
  assert.ok(o.ratio < 0.92, 'ratio ' + o.ratio);
});
test('over 50 effective units: no note, SEs within 10% (240 units, sig 1)', () => {
  const o = sim(240, 1, 300, 240100);
  assert.ok(o.first.effectiveUnits > 50, 'effective ' + o.first.effectiveUnits);
  assert.ok(!hasNote(o.first));
  assert.ok(o.ratio > 0.9 && o.ratio < 1.1, 'ratio ' + o.ratio);
});
test('unweighted data never get the note and report no effective units', () => {
  const o = sim(40, 0, 3, 40000);
  assert.ok(!hasNote(o.first) && o.first.effectiveUnits === undefined);
});
