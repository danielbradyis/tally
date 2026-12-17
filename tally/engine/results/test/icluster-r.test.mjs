// results/icluster.mjs few-cluster rule against R 4.3.3 clubSandwich 0.5.10 (refs-icluster-cr2-r.json, made by
// make_refs_icluster_cr2.R; QUESTIONS.md 19 November 2026, "r-checks-2: icluster CR2 against clubSandwich").
// - whitened: clubSandwich's lm method on the working-weighted rows (sqrt(w) X, sqrt(w) x working residual) gives
//   the engine's CR2 (A_g = (I - H_gg)^(-1/2) in that space) and Bell-McCaffrey df: checked at 1e-8.
// - designDf: clubSandwich on the fly columns: checked at 1e-8.
// - gee: clubSandwich's glm method on the same fit. It takes the symmetric root of Theta^(1/2)(I - H_gg)Theta Theta^(1/2)
//   with Theta = V(mu) (Pustejovsky and Tipton 2018). Both adjustments are unbiased under the working model; they differ
//   when V(mu) varies within a vial. The default (whitened) is pinned against it as a known difference; cr2Root 'glm'
//   equals it at 1e-8 (results-23; QUESTIONS.md 19 November 2026, "icluster CR2 root": whitened kept).
// Run: npm test (from tally/engine/results).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../icluster.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-icluster.json', import.meta.url)));
const RR = JSON.parse(readFileSync(new URL('./refs-icluster-cr2-r.json', import.meta.url)));
const I = await load();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= 1e-10 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
// measured relative differences engine vs clubSandwich glm method (19 November 2026): [max SE, max df]
const GLM_DIFF = { daily_20vials: [0.08, 7e-4], mixed_checks_12vials: [0.08, 1.2e-3], one_bin_8vials: [0.44, 5e-3] };

test('cr2Root: an unknown root is refused', () => {
  const r = I.icluster(REF.cases[0].data, { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'], cr2Root: 'sqrt' });
  assert.equal(r.ok, false); assert.equal(r.reason, 'bad_cr2_root');
});
for (const [k, c] of REF.cases.entries()) {
  const R = RR.cases[k];
  const r = I.icluster(c.data, { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'] });
  const parts = () => [['interaction', r.effect], ['simple0', r.follow.effects[0]], ['simple1', r.follow.effects[1]], ['line0', r.line[0]], ['line1', r.line[1]]];
  test(`${c.id}: CR2 and Bell-McCaffrey df against clubSandwich on the working-weighted rows`, () => {
    assert.ok(r.ok, r.reason); assert.equal(R.id, c.id);
    R.coefficients.forEach((b, i) => near(r.model.coefficients[i], b, 1e-8, `coef ${i} (glm)`));
    R.whitenedCoefficients.forEach((b, i) => near(r.model.coefficients[i], b, 1e-8, `coef ${i} (whitened lm)`));
    R.whitenedCr2Cov.forEach((row, a) => row.forEach((v, b) => near(r.model.covCR2[a][b], v, 1e-8, `CR2 cov ${a},${b}`)));
    for (const [nm, q] of parts()) {
      const w = R.whitened[nm];
      near(q.coefficient, w.coef, 1e-8, nm + ' coef'); near(q.se, w.se, 1e-8, nm + ' se'); near(q.df, w.df, 1e-8, nm + ' BM df');
      near(q.designDf, R.designDf[nm], 1e-8, nm + ' design df');
    }
  });
  test(`${c.id}: cr2Root 'glm' equals clubSandwich's glm method (CR2 covariance, SE, Bell-McCaffrey df) at 1e-8`, () => {
    const g = I.icluster(c.data, { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'], cr2Root: 'glm' });
    assert.ok(g.ok, g.reason);
    R.cr2Cov.forEach((row, a) => row.forEach((v, b) => near(g.model.covCR2[a][b], v, 1e-8, `glm CR2 cov ${a},${b}`)));
    const gp = [['interaction', g.effect], ['simple0', g.follow.effects[0]], ['simple1', g.follow.effects[1]], ['line0', g.line[0]], ['line1', g.line[1]]];
    for (const [nm, q] of gp) { near(q.coefficient, R.gee[nm].coef, 1e-8, nm + ' coef'); near(q.se, R.gee[nm].se, 1e-8, nm + ' glm se'); near(q.df, R.gee[nm].df, 1e-8, nm + ' glm BM df'); }
  });
  test(`${c.id}: the pooled-row computation with the whitened root equals the score-space rule at 1e-10`, () => {
    const w = I.icluster(c.data, { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'], cr2Root: 'whitened' });
    const v = I.icluster(c.data, { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'], cr2Root: 'whitenedRows' });
    w.model.covCR2.forEach((row, a) => row.forEach((x, b) => near(v.model.covCR2[a][b], x, 1e-10, `cov ${a},${b}`)));
    [[w.effect, v.effect], ...w.line.map((q, j) => [q, v.line[j]])].forEach(([a, b]) => { near(b.se, a.se, 1e-10, 'se'); near(b.df, a.df, 1e-10, 'df'); });
  });
  test(`${c.id}: clubSandwich's glm CR2 (other root): coefficients equal, SE and df within the pinned difference`, () => {
    const [dse, ddf] = GLM_DIFF[c.id], r = I.icluster(c.data, { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'], cr2Root: 'whitened' });
    const parts = () => [['interaction', r.effect], ['simple0', r.follow.effects[0]], ['simple1', r.follow.effects[1]], ['line0', r.line[0]], ['line1', r.line[1]]];
    for (const [nm, q] of parts()) {
      const g = R.gee[nm];
      near(q.coefficient, g.coef, 1e-8, nm + ' coef');
      assert.ok(Math.abs(q.se - g.se) / g.se <= dse, `${nm} se ${q.se} vs ${g.se}`);
      assert.ok(Math.abs(q.df - g.df) / g.df <= ddf, `${nm} df ${q.df} vs ${g.df}`);
    }
  });
}
