// Faults confirmed against R in docs/jobs/engine-review-2026-11-29/verify-out-edge3 (re-checked in verify-out-recheck2)
// and fixed in job engine-fix-3b. R values (R 4.3.3; emmeans) are those recorded in lm1r1.R.out, lm1r2.R.out and
// lm2.R.out there. The robust SE cases with a large-offset predictor are in engine/reference/test/engine-fix-2-refs.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist, loadMvt } from '../boost-dist.mjs';
import { createLm } from '../lm.mjs';
import { createEmm } from '../emm.mjs';
import { createDoe } from '../doe.mjs';
import { createAbsorb } from '../absorb.mjs';
import { createCrossover } from '../crossover.mjs';
import { createAssay } from '../assay.mjs';
import { createWrappers } from '../wrappers.mjs';

const here = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist(), mvt = await loadMvt();
const lm = createLm({ la, dist });
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('lm.mjs levelsOf: 1 and "1" are one level (lm(y ~ factor(g)); lm1r2.R)', () => {
  const f = lm.fit({ response: 'y', terms: ['g'], factors: { g: true } }, { y: [1, 2, 4, 6], g: [1, '1', 2, '2'] });
  assert.deepEqual(f.names, ['(Intercept)', 'g2']); near(f.coefficients[0], 1.5, 'intercept'); near(f.coefficients[1], 3.5, 'g2'); // was 5, -3.5, NaN, NaN
});
test('lm.mjs type 1 anova with the interaction listed first: main effects are fitted first (anova(lm(y ~ a:b + a + b)); lm1r2.R)', () => {
  const d = { a: ['1', '1', '1', '1', '2', '2', '2', '2'], b: ['1', '1', '2', '2', '1', '1', '2', '2'], y: [1, 3, 2, 5, 4, 4, 9, 12] };
  for (const contrasts of ['treatment', 'sum']) {
    const rows = lm.anova(lm.fit({ response: 'y', terms: ['a:b', 'a', 'b'], contrasts }, d), { type: 1 }).rows;
    assert.deepEqual(rows.map((r) => r.term), ['a', 'b', 'a:b']); // was a:b 80.667, a 2.083, b 2.25 (treatment coding)
    [40.5, 32, 12.5].forEach((ss, i) => near(rows[i].ss, ss, contrasts + ' ss ' + i));
  }
});
test('emm.mjs one-sided contrast: P and limits are one-sided (emmeans contrast side = ">"; lm1r2.R)', () => {
  const f = lm.fit({ response: 'y', terms: ['g'] }, { g: ['1', '1', '1', '1', '2', '2', '2', '2'], y: [1, 2, 3, 4, 3, 4, 5, 7] });
  const emm = createEmm({ la, dist, mvt }), c = emm.contrast(emm.emmeans(f, ['g']), { '2 - 1': [-1, 1] }, { adjust: 'dunnett', alternative: 'greater' });
  const r = (c.rows ?? c)[0];
  near(r.p, 0.0401, 'p', 1e-4); near(r.lower, 0.17, 'lower', 1e-3); assert.equal(r.upper, Infinity); // was p 0.080261, limits -0.3693 to 4.8693
  const two = (emm.contrast(emm.emmeans(f, ['g']), { '2 - 1': [-1, 1] }, { adjust: 'dunnett' }).rows ?? [])[0];
  near(two.p, 0.0803, 'two-sided p', 1e-4); near(two.lower, -0.369, 'two-sided lower', 1e-3); near(two.upper, 4.87, 'two-sided upper', 1e-3);
});
test('doe.mjs curvatureCheck: ssCurvature with unequal replication is t^2 x MSE (anova of lm; lm1r1.R)', () => {
  const A = [-1, 1, -1, 1, 1, 0, 0, 0], B = [-1, -1, 1, 1, 1, 0, 0, 0];
  const r = createDoe({ la, dist }).curvatureCheck({ design: A.map((a, i) => [a, B[i]]), y: [10, 14, 11, 19, 21, 16, 17, 18] });
  near(r.ssCurvature, 19.132, 'ssCurvature', 1e-4); near(r.F, 14.349, 'F', 1e-4); near(r.msPureError, 1.3333, 'ms', 1e-4); // was 7.5
});
test('absorb.mjs: no intercept and a factor before the fixed effect gives the level means, never NaN (coef(lm(y ~ 0 + g + f)); lm1r1.R)', () => {
  const ab = createAbsorb({ la, dist }), d = json('engine-fix-3b-absorb.json'), m = { response: 'y', terms: ['g', 'f'], intercept: false };
  for (const method of ['dummies', 'auto']) [2.08212, 2.971217, 3.859603].forEach((v, i) => near(ab.fit(m, d, { fixedEffects: ['f'], method }).coefficients[i], v, method + ' g' + (i + 1)));
  assert.throws(() => ab.fit(m, d, { fixedEffects: ['f'], method: 'within' }), /dummies/); // was -1.777484, -0.888386, NaN
});
test('crossover.mjs carry-over with missingPeriod "not-given": kept, a row with nothing before carries no carry-over (crossover.mjs header; lm1r1.R)', () => {
  // kept: 'not-given' = "the subject had no treatment that period: no carry-over" (crossover.mjs, comment on missingPeriod), checked against R lm
  // with that coding in lm-crossover tests; a separate "nothing before" column (Jones and Kenward) gives 2.249829
  const r = createCrossover({ la, dist }).fit(json('engine-fix-3b-crossover.json'), { reference: 'R', carryover: true, log: false, missingPeriod: 'not-given' });
  near(r.vsReference[0].estimate, 2.312268, 'T - R'); assert.equal(r.missingPeriod, 'not-given');
});
test('wrappers.mjs: crossover2x2 with only test given; oneWay with numeric group codes (lm2.R)', () => {
  const W = createWrappers({ la, dist, mvt });
  const cx = { subject: [1, 1, 2, 2, 3, 3, 4, 4], period: [1, 2, 1, 2, 1, 2, 1, 2], treatment: ['A', 'B', 'A', 'B', 'B', 'A', 'B', 'A'], sequence: ['AB', 'AB', 'AB', 'AB', 'BA', 'BA', 'BA', 'BA'], y: [10, 12, 11, 12.5, 13, 10.5, 12, 11] };
  near(W.crossover2x2(cx, { test: 'A' }).ratio, 0.8584, 'ratio A/B', 1e-4); // was a throw
  near(W.crossover2x2(cx, { test: 'A' }).ratio, W.crossover2x2(cx, { test: 'A', reference: 'B' }).ratio, 'same as both given', 1e-14);
  const o = W.oneWay({ y: [5.1, 4.9, 6.2, 6.0, 7.3, 7.1], g: [1, 1, 2, 2, 3, 3] });
  near(o.F, 121, 'F'); near(o.p, 0.001355, 'p', 1e-6); assert.deepEqual([o.between.df, o.within.df], [2, 3]); // was a TypeError
});
test('assay.mjs slopeRatio: kept, the regression line is tested on 1 df (assay.mjs convention; R: F 295.97 on 2 and 6 df)', () => {
  const prep = [...Array(6).fill('S'), ...Array(6).fill('T')], dose = [1, 1, 2, 2, 3, 3, 1, 1, 2, 2, 3, 3];
  const r = createAssay({ lm, dist }).slopeRatio(prep, dose, [5.0, 5.3, 5.2, 4.9, 5.1, 4.95, 6.0, 6.2, 7.1, 6.9, 8.0, 8.2], { standard: 'S' });
  const reg = r.tests?.regression ?? r.anova?.regression; assert.equal(reg.df, 1); near(reg.F, 65.407, 'F', 1e-4);
});
