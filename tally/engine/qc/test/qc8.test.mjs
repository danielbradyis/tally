// QC part 8: gauge R&R Average-and-Range constants against the AIAG MSA 4th ed. table, and where the method differs
// from the ANOVA method. References: AIAG, Measurement Systems Analysis Reference Manual, 4th ed. (2010), Average and
// Range method constants K1 (trials), K2 (appraisers), K3 (parts), printed to 4 places; K1(3) 0.5908, K2(3) 0.5231 and
// K3(10) 0.3146 are also printed in "Three Ways to Analyze a Gage R&R Study", SPC for Excel (BPI Consulting, 2015).
// The interaction case is built by hand (no book or package data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc } from '../index.mjs';

const qc = createQc({ dist: await load() });
// balanced crossed study, p parts x o operators x r trials; value = part + small trial pattern (no zero ranges)
function study(p, o, r, f = (i, j, k) => i + 0.01 * k + 0.001 * j) {
  const d = { parts: [], operators: [], values: [] };
  for (let i = 0; i < p; i++) for (let j = 0; j < o; j++) for (let k = 0; k < r; k++) { d.parts.push(i); d.operators.push(j); d.values.push(f(i, j, k)); }
  return d;
}
const AR = { method: 'averageRange' };

test('K1, K2, K3 equal the AIAG MSA 4th ed. table to its 4 places', () => {
  const K1 = { 2: 0.8862, 3: 0.5908 }, K2 = { 2: 0.7071, 3: 0.5231 };
  const K3 = { 2: 0.7071, 3: 0.5231, 4: 0.4467, 5: 0.4030, 6: 0.3742, 7: 0.3534, 8: 0.3375, 9: 0.3249, 10: 0.3146 };
  for (const r of [2, 3]) for (const o of [2, 3]) {
    const g = qc.gaugeRR(study(5, o, r), AR);
    assert.ok(Math.abs(g.K1 - K1[r]) <= 5e-5, `K1(${r}) ${g.K1}`);
    assert.ok(Math.abs(g.K2 - K2[o]) <= 5e-5, `K2(${o}) ${g.K2}`);
  }
  for (const [p, want] of Object.entries(K3)) {
    const g = qc.gaugeRR(study(Number(p), 3, 3), AR);
    assert.ok(Math.abs(g.K3 - want) <= 5e-5, `K3(${p}) ${g.K3}`);
  }
});

test('pure part x operator interaction: Average and Range gives AV 0, ANOVA gives reproducibility > 0', () => {
  // 2 operators, 4 parts, 2 trials; operator 1 reads +0.5 on parts 0 and 1 and -0.5 on parts 2 and 3, operator 0 the
  // reverse, so both operator means are equal (Xdiff 0) while the interaction is large. Trial ranges are all 0.1.
  const d = study(4, 2, 2, (i, j, k) => 10 * i + (i < 2 ? 1 : -1) * (j ? 0.5 : -0.5) + 0.1 * k);
  const ar = qc.gaugeRR(d, AR), an = qc.gaugeRR(d);
  const sd = (res, s) => res.components.find(c => c.source === s).sd;
  assert.equal(ar.xDiff, 0); // hand: operator means equal
  assert.equal(sd(ar, 'reproducibility'), 0);
  assert.ok(Math.abs(sd(ar, 'repeatability') - 0.1 * Math.sqrt(Math.PI) / 2) < 1e-14); // hand: Rbar 0.1, K1(2) = sqrt(pi)/2
  // hand ANOVA: cell means differ from the additive fit by +-0.5, so SS(PxO) = 8 x 2 x 0.25 = 4 on 3 df, MS 4/3;
  // MSE = 0.005 (each pair 0, 0.1: SS 0.005 on 1 df, 8 cells, 8 df); interaction variance (4/3 - 0.005)/2
  const interaction = (4 / 3 - 0.005) / 2;
  assert.ok(Math.abs(sd(an, 'reproducibility') ** 2 - interaction) < 1e-10, `ANOVA reproducibility ${sd(an, 'reproducibility') ** 2}`);
  assert.ok(sd(an, 'grr') > 5 * sd(ar, 'grr'));
});
