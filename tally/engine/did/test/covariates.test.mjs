// Covariates (outcome regression and doubly robust, Sant'Anna and Zhao 2020): simulation checks that do not
// depend on R. Trends depend on x1, and x1 drives who is treated, so the plain comparison is biased.
import test from 'node:test';
import assert from 'node:assert/strict';
import { did } from './ref.mjs';
import { createRng } from '../../resampling/rng.mjs';

function simulate(seed, n) {
  const rng = createRng(seed), norm = () => Math.sqrt(-2 * Math.log(1 - rng.uniform())) * Math.cos(2 * Math.PI * rng.uniform());
  const d = { id: [], t: [], g: [], y: [], x: { x1: [], x2: [] } };
  for (let i = 0; i < n; i++) {
    const x1 = norm(), x2 = rng.uniform() < 0.5 ? 1 : 0, a = norm();
    const g = rng.uniform() < 1 / (1 + Math.exp(-0.9 * x1)) ? 3 : 0;
    for (let t = 1; t <= 4; t++) {
      d.id.push(i); d.t.push(t); d.g.push(g); d.x.x1.push(x1); d.x.x2.push(x2);
      d.y.push(a + 0.4 * x1 * t + 0.3 * x2 + (g > 0 && t >= 3 ? 1 + 0.5 * (t - 3) : 0) + 0.7 * norm());
    }
  }
  return d;
}
const TRUTH = { 3: 1, 4: 1.5 };
function runMany(reps, n, opts, withX) {
  const est = { 3: [], 4: [] }, se = { 3: [], 4: [] };
  for (let r = 0; r < reps; r++) {
    const d = simulate(1000 + r, n);
    const f = did.attGt(withX ? d : { id: d.id, t: d.t, g: d.g, y: d.y }, opts);
    assert.equal(f.ok, true);
    for (const t of [3, 4]) { const c = f.cells.find((x) => x.g === 3 && x.t === t); est[t].push(c.att); se[t].push(c.se); }
  }
  return { est, se };
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };

for (const method of ['dr', 'reg']) {
  test(`${method} with covariates: unbiased (within 4 Monte Carlo SE) and analytic SE matches the spread of estimates`, () => {
    const reps = 150, { est, se } = runMany(reps, 400, { controlGroup: 'nevertreated', estMethod: method }, true);
    for (const t of [3, 4]) {
      const mcse = sd(est[t]) / Math.sqrt(reps);
      assert.ok(Math.abs(mean(est[t]) - TRUTH[t]) <= 4 * mcse, `${method} t=${t}: mean ${mean(est[t])} truth ${TRUTH[t]} mcse ${mcse}`);
      const ratio = mean(se[t]) / sd(est[t]);
      assert.ok(ratio > 0.85 && ratio < 1.15, `${method} t=${t}: analytic SE ${mean(se[t])} vs spread ${sd(est[t])}`);
    }
  });
}
test('deliberate error: leaving the covariates out is biased, and the check sees it', () => {
  const reps = 60, { est } = runMany(reps, 400, { controlGroup: 'nevertreated' }, false);
  const mcse = sd(est[4]) / Math.sqrt(reps);
  assert.ok(Math.abs(mean(est[4]) - TRUTH[4]) > 6 * mcse, 'plain comparison should miss by many Monte Carlo SE');
});
test('covariate refusals: collinear covariates, a constant covariate, separation', () => {
  const d = simulate(5, 120);
  const dup = did.attGt({ ...d, x: { x1: d.x.x1, again: d.x.x1 } });
  assert.equal(dup.ok, false); assert.equal(dup.reason, 'no-cells'); const why = dup.refusedCells.filter((c) => c.reason !== 'no-base-period'); assert.ok(why.length > 0 && why.every((c) => c.reason === 'collinear-covariates'));
  const sep = did.attGt({ ...d, x: { s: d.g.map((g) => (g > 0 ? 1 : 0)) } }, { controlGroup: 'nevertreated' });
  assert.ok(sep.ok === false || sep.refusedCells.length > 0);
  const bad = did.attGt({ ...d, x: { x1: d.x.x1.slice(1) } });
  assert.equal(bad.reason, 'bad-covariate');
});
