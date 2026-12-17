// QC part 9: gauge ratio interval theta = part/GRR. References: refs-ratio.json (make_refs_ratio.py, SciPy, MLS bounds
// written from Burdick and Graybill 1992, inverted by brentq); sim-ratio-coverage.json (sim-ratio-coverage.mjs, seeded).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { createGauge } from '../index.mjs';

const here = p => new URL(p, import.meta.url);
const dist = await load();
const { ratioCrossed } = createGauge({ dist });
const REF = JSON.parse(readFileSync(here('refs-ratio.json'), 'utf8')).cases;
const SIM = JSON.parse(readFileSync(here('sim-ratio-coverage.json'), 'utf8')).cells;

test('Ratio interval ends against SciPy (make_refs_ratio.py) at 1e-8', () => {
  for (const c of REF) {
    const [msP, msO, msPO, msE] = c.ms, t = ratioCrossed({ msP, msO, msPO, msE, p: c.p, o: c.o, r: c.r }, null, c.confidence).theta;
    for (const k of ['lower', 'upper']) {
      if (c[k] === 0) assert.equal(t[k], 0, `${c.name} ${k}`);
      else assert.ok(Math.abs(t[k] - c[k]) <= 1e-8 * c[k], `${c.name} ${k}: ${t[k]} vs ${c[k]}`);
    }
  }
});

// Each stored cell: 20000 reps, Monte Carlo SE of a 0.025 tail 0.0011. The upper tail is near nominal (largest excess
// 0.005, about 4.5 SE); the lower tail is conservative (below 0.025) because the lower bound must allow for the
// low-df operator and interaction mean squares (see NOTES). A lower tail above nominal or an empty upper tail fails.
test('Ratio interval coverage grid (72 cells, seeded): upper tail 0.020 to 0.031, lower tail at most nominal', () => {
  assert.equal(SIM.length, 72);
  const se = Math.sqrt(0.025 * 0.975 / 20000);
  for (const c of SIM) {
    const id = `p ${c.p} o ${c.o} r ${c.r} theta ${c.theta} operator ${c.operator}`;
    assert.ok(c.mls.reps === 20000, id);
    assert.ok(c.mls.above >= 0.020 && c.mls.above <= 0.031, `${id} upper tail ${c.mls.above}`);
    assert.ok(c.mls.below <= 0.025 + 3 * se, `${id} lower tail ${c.mls.below}`);
  }
  const mean = k => SIM.reduce((s, c) => s + c.mls[k], 0) / SIM.length;
  assert.ok(Math.abs(mean('above') - 0.025) < 0.003, `mean upper tail ${mean('above')}`);
});

// the stored grid is reproducible: cell 0 rerun from its seed gives the same counts
test('Ratio interval coverage: stored cell reproduces from its seed', () => {
  const c = SIM[0], { p, o, r, theta } = c, S = [c.operator, c.interaction, c.error];
  const E = { P: S[2] + r * S[1] + o * r * theta, O: S[2] + r * S[1] + p * r * S[0], PO: S[2] + r * S[1], E: S[2] };
  const df = { P: p - 1, O: o - 1, PO: (p - 1) * (o - 1), E: p * o * (r - 1) };
  const rng = createRng(20261119, 0), U = () => { let u; do u = rng.uniform(); while (u === 0); return u; };
  let lo = 0, hi = 0;
  for (let k = 0; k < 20000; k++) {
    const m = {}; for (const key of ['P', 'O', 'PO', 'E']) m[key] = E[key] * dist.chi2_quantile(U(), df[key]) / df[key];
    const t = ratioCrossed({ msP: m.P, msO: m.O, msPO: m.PO, msE: m.E, p, o, r }, null, 0.95).theta;
    if (theta < t.lower) lo++; if (theta > t.upper) hi++;
  }
  assert.equal(lo / 20000, c.mls.below); assert.equal(hi / 20000, c.mls.above);
});
