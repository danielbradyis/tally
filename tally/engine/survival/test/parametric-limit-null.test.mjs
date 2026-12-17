// Catalogue 12.9, permanent test for finding 1 of the review of the last fixes (25 Nov 2026, saved in commit 8f6d4e042 as
// tally/docs/jobs/partly-finish/c/REVIEW-last-fix-12.9-23.10.md): a group with no failures makes its coefficient
// non-estimable; when the rows that still carry information are no more than the limit model's parameters, the limit
// model cannot be built. Tally then gave the full model's numbers: a null scale limit without the warning
// likelihood_ratio_limit_not_found (gaussian), and quantile() refused 'no-finite-estimate' for a finite median.
// Rule tested: such a fit is either refused with the right reason ('too-few-values', as the failures group fitted alone
// is), or every number it gives matches the reference. Never an unmarked wrong number.
// REFERENCE: R is NOT installed on the build machine. The reference is the reviewer's independent censored
// location-scale likelihood (tally/docs/jobs/parametric-limit-fix/ref.mjs, Nelder-Mead and bisection, no code shared
// with Tally) fitted to the failures group alone, stored by make-refs.mjs in refs.json beside it, and the review's
// closed form for the gaussian case: profile -2 ln(s) - 4/s^2, maximum at s = 2, limits where twice the drop is 3.8415.
// Tolerance 2e-5 (relative above 1), as the review asks: the reference's own search is good to about 7 digits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createParametric } from '../parametric.mjs';

const R = JSON.parse(readFileSync(new URL('../../../docs/jobs/parametric-limit-fix/refs.json', import.meta.url), 'utf8'));
const ps = createParametric({ dist: await loadDist() });
const near = (got, want, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 2e-5 * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);
const SCALED = ['gaussian', 'lognormal', 'weibull', 'logistic'];
// group a (failures) then group b (4 rows censored at 20); reversed: the no-failure group comes first and sorts first
const dataOf = (g, reversed = false) => {
  const a = R.groups[g], b = R.b, la = reversed ? 'z' : 'a', lb = reversed ? 'c' : 'b';
  const A = { time: a.time, event: a.event, g: a.time.map(() => la) }, B = { time: b.time, event: b.event, g: b.time.map(() => lb) };
  const [first, second] = reversed ? [B, A] : [A, B];
  return { data: { time: [...first.time, ...second.time], event: [...first.event, ...second.event], g: [...first.g, ...second.g] }, la, lb };
};
const fitOf = (g, family, reversed) => { const d = dataOf(g, reversed); return { ...d, f: ps.fit(d.data, { time: 'time', event: 'event', terms: ['g'], family }) }; };
// every number an answered fit gives for the failures group, against the reference
function matches(f, ref, la, lb, what, reversed) {
  assert.ok(f.notEstimable.length > 0 && f.warnings.includes('coefficient_has_no_finite_estimate'), `${what}: the no-failure group must be reported as not estimable`);
  if (ref.scaleLower !== null) {
    near(f.scale.value, ref.scale, `${what} scale`); near(f.scale.lr.lower, ref.scaleLower, `${what} scale lower limit`); near(f.scale.lr.upper, ref.scaleUpper, `${what} scale upper limit`);
  }
  if (!reversed) { // the intercept is the failures group
    const c = f.coefficients[0]; assert.equal(c.estimable, true, `${what} intercept estimable`);
    near(c.coef, ref.intercept, `${what} intercept`); near(c.lr.lower, ref.interceptLower, `${what} intercept lower limit`); near(c.lr.upper, ref.interceptUpper, `${what} intercept upper limit`);
  }
  const q = ps.quantile(f, 0.5, { g: la });
  assert.equal(q.ok, true, `${what}: median of the failures group refused (${q.reason}) although it is finite (${ref.median})`);
  near(q.estimate, ref.median, `${what} median`); near(q.lr.lower, ref.medianLower, `${what} median lower limit`); near(q.lr.upper, ref.medianUpper, `${what} median upper limit`);
  const qb = ps.quantile(f, 0.5, { g: lb });
  assert.equal(qb.ok, false, `${what}: the no-failure group has no finite median`); assert.equal(qb.reason, 'no-finite-estimate');
}

test('12.9 limit-null: the closed form of the review agrees with the stored reference (gaussian, 2 failures)', () => {
  const prof = s => -2 * Math.log(s) - 4 / (s * s), top = prof(2), g = s => 2 * (top - prof(s)) - 3.841458820694124;
  const solve = (lo, hi) => { for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if ((g(lo) > 0) === (g(m) > 0)) lo = m; else hi = m; } return (lo + hi) / 2; };
  const ref = R.fits.two.gaussian;
  assert.ok(Math.abs(solve(0.1, 2) - 0.9531355) < 5e-8); assert.ok(Math.abs(ref.scaleLower - solve(0.1, 2)) < 1e-6, `reference ${ref.scaleLower}`);
  assert.ok(Math.abs(ref.scaleUpper - solve(2, 100)) < 1e-5, `reference ${ref.scaleUpper}`); assert.ok(Math.abs(ref.scale - 2) < 1e-7);
  assert.ok(Math.abs(R.fits.two.lognormal.scaleLower - 0.1400601) < 5e-8);
});

// The review's input: time [5, 9, 20, 20, 20, 20], event [1, 1, 0, 0, 0, 0], g [a, a, b, b, b, b]; 2 informative rows,
// 2 parameters in the limit model. Gaussian and lognormal are the review's cases; Weibull and logistic take the same path.
for (const reversed of [false, true]) for (const family of SCALED) test(`12.9 limit-null: ${family}, failures group as small as the parameter count${reversed ? ', no-failure group as reference level' : ''}: refused too-few-values, or right`, () => {
  const { f, la, lb } = fitOf('two', family, reversed), what = `${family} two`;
  if (!reversed) assert.deepEqual(dataOf('two').data, { time: [5, 9, 20, 20, 20, 20], event: [1, 1, 0, 0, 0, 0], g: ['a', 'a', 'b', 'b', 'b', 'b'] });
  if (!f.ok) {
    assert.equal(f.reason, 'too-few-values', `${what}: refused for the wrong reason`);
    assert.equal(ps.quantile(f, 0.5, { g: la }).reason, 'not-a-fit');
    return;
  }
  matches(f, R.fits.two[family], la, lb, what, reversed);
});

// Fixed scale (exponential): one parameter fewer. Groups a and c with one failure each, b censored: 2 informative rows,
// 2 parameters (the two group means), so the limit model cannot be built by the same route.
test('12.9 limit-null: exponential, two one-failure groups and a no-failure group: refused too-few-values, or right', () => {
  const data = { time: [5, 8, 20, 20, 20, 20], event: [1, 1, 0, 0, 0, 0], g: ['a', 'c', 'b', 'b', 'b', 'b'] };
  const f = ps.fit(data, { time: 'time', event: 'event', terms: ['g'], family: 'exponential' });
  if (!f.ok) { assert.ok(['too-few-values', 'too-few-failures'].includes(f.reason), `refused for the wrong reason: ${f.reason}`); return; }
  // one failure at t in a group of one: mean t, median t ln 2 (closed form)
  for (const [lev, t] of [['a', 5], ['c', 8]]) { const q = ps.quantile(f, 0.5, { g: lev }); assert.equal(q.ok, true, `median of group ${lev} refused (${q.reason}) although it is ${t * Math.LN2}`); near(q.estimate, t * Math.LN2, `exponential median ${lev}`); }
});

// Guard against refusing too much: one informative row more than the parameters, and the limit model must answer and
// match the reference in full (the review found these right to 7 digits before the fix).
for (const g of ['three', 'twoPlusCensored', 'four']) for (const reversed of [false, true]) for (const family of [...SCALED, 'exponential']) test(`12.9 limit-null: ${family}, failures group "${g}"${reversed ? ', reversed levels' : ''}: answered and equal to the failures group fitted alone`, () => {
  const { f, la, lb } = fitOf(g, family, reversed);
  assert.equal(f.ok, true, f.reason);
  matches(f, R.fits[g][family], la, lb, `${family} ${g}`, reversed);
});
test('12.9 limit-null: exponential with 2 failures (2 informative rows, 1 parameter) is answered and right', () => {
  for (const reversed of [false, true]) { const { f, la, lb } = fitOf('two', 'exponential', reversed); assert.equal(f.ok, true, f.reason); matches(f, R.fits.two.exponential, la, lb, 'exponential two', reversed); }
});

// Every route by which the limit model is missing ends the same way for the caller: an answered fit with a
// non-estimable coefficient never refuses a group that has failures as 'no-finite-estimate', and never leaves a scale
// limit null without the warning. Swept over small failure groups (1 to 4 rows, with and without a censored row).
test('12.9 limit-null: sweep: no answered fit refuses the median of a group with failures, and no null scale limit goes unflagged', () => {
  const sets = [[[5], [1]], [[5, 9], [1, 1]], [[5, 5], [1, 1]], [[5, 9], [1, 0]], [[5, 9, 30], [1, 1, 0]], [[5, 9, 2], [1, 1, 0]], [[5, 9, 12], [1, 1, 1]], [[1, 5, 9, 12], [0, 1, 1, 1]], [[4, 5, 9, 12], [1, 1, 0, 0]]];
  let answered = 0, refused = 0;
  for (const [ta, ea] of sets) for (const family of [...SCALED, 'loglogistic', 'extreme', 'exponential']) {
    const data = { time: [...ta, 20, 20, 20, 20], event: [...ea, 0, 0, 0, 0], g: [...ta.map(() => 'a'), 'b', 'b', 'b', 'b'] }, what = `${family} ${JSON.stringify(ta)} ${JSON.stringify(ea)}`;
    const f = ps.fit(data, { time: 'time', event: 'event', terms: ['g'], family });
    if (!f.ok) { refused++; assert.ok(['too-few-values', 'too-few-failures', 'not-converged', 'estimate-not-finite'].includes(f.reason), `${what}: reason ${f.reason}`); continue; }
    answered++;
    if (!f.notEstimable.length) continue;
    const q = ps.quantile(f, 0.5, { g: 'a' });
    assert.ok(q.ok || q.reason !== 'no-finite-estimate', `${what}: median of the failures group refused as no-finite-estimate`);
    if (!f.scale.fixed && (f.scale.lr.lower === null || f.scale.lr.upper === null)) assert.ok(f.warnings.includes('likelihood_ratio_limit_not_found'), `${what}: scale limit null without likelihood_ratio_limit_not_found`);
  }
  assert.ok(answered >= 14 && refused >= 7, `answered ${answered}, refused ${refused}`);
});
