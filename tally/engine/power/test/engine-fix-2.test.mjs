// E2 of job engine-fix-2 (docs/jobs/engine-review-2026-11-29): above df 1e4 the t power used the normal limit, so n came
// out 1 below R at ordinary sizes. Reference: R 4.3.3 power.t.test(..., strict = TRUE) (both tails, as this module counts
// them) and uniroot on it:
//   power.t.test(delta = 0.05, sd = 1, power = 0.8)$n = 6280.064 (so 6281); power = 0.9: 8406.899 (so 8407)
//   power.t.test(n = 6280, delta = 0.05, sd = 1, strict = TRUE)$power = 0.79999694490481; n = 6281: 0.80005939270976
//   power.t.test(n = 20000, delta = 0.03, sd = 1, strict = TRUE)$power = 0.85082203567981; type = "paired": 0.98876928420182
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPower } from '../power.mjs';

const P = await loadPower();
const near = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, R ${want}`);

test('E2: t power above df 1e4 is the noncentral t, not its normal limit (R power.t.test)', () => {
  near(P.tPower({ design: 'two-sample', d: 0.05, n: 6280 }).power, 0.79999694490481, 2e-9, 'n 6280');
  near(P.tPower({ design: 'two-sample', d: 0.05, n: 6281 }).power, 0.80005939270976, 2e-9, 'n 6281');
  near(P.tPower({ design: 'two-sample', d: 0.03, n: 20000 }).power, 0.85082203567981, 2e-9, 'n 20000');
  near(P.tPower({ design: 'paired', d: 0.03, n: 20000 }).power, 0.98876928420182, 2e-9, 'paired n 20000');
  assert.equal(P.tN({ design: 'two-sample', d: 0.05, power: 0.8 }).n, 6281);
  assert.equal(P.tN({ design: 'two-sample', d: 0.05, power: 0.9 }).n, 8407);
});

test('E2: the F power with 1 numerator df agrees with the t power above df 1e4, and joins the exact value at the guard', () => {
  const ncp = 0.05 * Math.sqrt(6280 / 2), df = 2 * 6280 - 2;
  near(P.fPower({ df1: 1, df2: df, lambda: ncp * ncp }).power, 0.79999694490481, 2e-9, 'F(1, df)');
  // either side of df = 1e4 (exact below, the large-df form above): no step
  const at = (d) => P.fPower({ df1: 1, df2: d, lambda: 7.85 }).power;
  near(at(10001), at(10000), 2e-8, 'step at the guard');
  // no effect: the power is alpha
  near(P.fPower({ df1: 1, df2: 50000, lambda: 0 }).power, 0.05, 1e-9, 'lambda 0');
});

// Fix round 1, item 2: the same normal (chi-squared) limit above df 1e4 in the F power with 2 or more numerator df, the
// TOST critical value, the correlation critical value and the several-contrast functions. R 4.3.3, pwr 1.3.0:
//   pwr.anova.test(k = 3, f = 0.02, power = 0.8)$n = 8029.906 (so 8030); power at n = 8029: 0.799952553800709, 8030: 0.800004919426419
//   pwr.f2.test(u = 2, f2 = 0.0008, power = 0.8)$v = 12043.357 (so v 12044, n 12047); power at v = 12043: 0.799987526761523, 12044: 0.800022433388456
//   TOST (parallel groups, margin 0.06, SD 1, alpha 0.025): integrate() over w = sqrt(chi2_df / df) of
//     max(0, pnorm(up - qt(1 - alpha, df) w) - pnorm(-up + qt(1 - alpha, df) w)) with density 2 df w dchisq(df w^2, df), rel.tol 1e-13:
//     n = 5838: 0.799959281354996; n = 5839: 0.800056731309033
//   pwr.r.test(r = 0.02, power = 0.8)$n = 19619.017 (so 19620); power at n = 19619: 0.79999966384238, 19620: 0.800019654104284
test('round 1, item 2: F power with 2 numerator df above df 1e4 is the noncentral F (pwr.anova.test, pwr.f2.test)', () => {
  near(P.anovaPower({ k: 3, f: 0.02, n: 8029 }).power, 0.799952553800709, 2e-9, 'anova n 8029');
  near(P.anovaPower({ k: 3, f: 0.02, n: 8030 }).power, 0.800004919426419, 2e-9, 'anova n 8030');
  assert.equal(P.anovaN({ k: 3, f: 0.02 }).n, 8030);
  near(P.regressionPower({ p: 2, f2: 0.0008, n: 12046 }).power, 0.799987526761523, 2e-9, 'regression v 12043');
  near(P.regressionPower({ p: 2, f2: 0.0008, n: 12047 }).power, 0.800022433388456, 2e-9, 'regression v 12044');
  assert.equal(P.regressionN({ p: 2, f2: 0.0008 }).n, 12047);
  const at = (d) => P.fPower({ df1: 3, df2: d, lambda: 11 }).power;
  near(at(10001), at(10000), 2e-8, 'no step at the guard');
  near(P.fPower({ df1: 4, df2: 60000, lambda: 0 }).power, 0.05, 1e-9, 'lambda 0 gives alpha');
});

test('round 1, item 2: TOST above df 1e4 uses the t critical value (R integral)', () => {
  near(P.tostPower({ margin: 0.06, sd: 1, n: 5838 }).power, 0.799959281354996, 2e-9, 'n 5838');
  near(P.tostPower({ margin: 0.06, sd: 1, n: 5839 }).power, 0.800056731309033, 2e-9, 'n 5839');
  assert.equal(P.tostN({ margin: 0.06, sd: 1 }).n, 5839);
});

test('round 1, item 2: correlation power above df 1e4 uses the t critical value (pwr.r.test)', () => {
  near(P.corPower({ r: 0.02, n: 19619 }).power, 0.79999966384238, 2e-9, 'n 19619');
  near(P.corPower({ r: 0.02, n: 19620 }).power, 0.800019654104284, 2e-9, 'n 19620');
  assert.equal(P.corN({ r: 0.02 }).n, 19620);
});

test('round 1, item 2: the several-contrast powers have no step at df 1e4 (they followed the normal limit above it)', () => {
  // one line against two controls, pooled SD: df = nLine + 2 n - 3
  const each = (n) => P.eachControlPower({ nLine: n, nControls: [n, n], d: 0.035 }).power;
  // the rise per unit of n is about 5.6e-5 here; across the guard (df 9999 -> 10002) it must be the same as just below
  // it (df 9996 -> 9999), where the engine is exact. With the normal limit above the guard it was 7.8e-5.
  near(each(3335) - each(3334), each(3334) - each(3333), 1e-6, 'eachControlPower: rise across the guard against the rise below it');
  const all = (df) => P.allContrastsPower({ corr: [[1, 0.5], [0.5, 1]], ncp: [3, 3], df }).power;
  near(all(10001), all(10000), 3e-6, 'allContrastsPower across the guard');
  const one = (df) => P.allContrastsPower({ corr: [[1]], ncp: [2.8], df }).power;
  near(one(10001), one(10000), 2e-8, 'one contrast across the guard');
});
