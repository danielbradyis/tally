// Job engine-fix-3b. (1) R-valued tests of the large-df guards in power.mjs: eachControlPower (pooled SD: allBeyond and
// scaleNodes, the switch at 1e4 df and the limit past 1e9), eachControlPower with sds (Welch: scaleNodes per group) and
// allContrastsPower (critical value and scale past 1e9 df and at Infinity). (2) The faults of
// docs/jobs/engine-review-2026-11-29/verify-out-recheck1 and -recheck2 in power.mjs and precision.mjs.
// R values: test/engine-fix-3b-power.R (base R 4.3.3: pt() where the statistic is one noncentral t, nested integrate()
// elsewhere), output in engine-fix-3b-power.R.out; PowerTOST and R values of verify-out-eng2 and verify-out-edge4.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPower } from '../power.mjs';
import { loadPrecision } from '../precision.mjs';

const P = await loadPower(), W = await loadPrecision();
const within = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, R ${want}, tolerance ${tol}`);

test('eachControlPower, one control: the noncentral t of R pt(), control group up to 2e9 (df below 1e4, between 1e4 and 1e9, past 1e9)', () => {
  for (const [nLine, nC, d, R] of [[5, 9000, 1, 0.608449493565], [5, 20000, 1, 0.608630960346], [2, 5000, 2, 0.807126923699], [3, 2000, 1.5, 0.737262221054],
    [5, 2e9, 1, 0.608779483160], [40, 600000, 0.5, 0.885357748186]]) within(P.eachControlPower({ d: [d], nLine, nControls: [nC] }).power, R, 1e-8, `nLine ${nLine} nControl ${nC}`);
});
test('eachControlPower, two controls: R nested integrate(), df 21, 70,007 and 20,903', () => {
  for (const [nLine, nControls, d, R] of [[8, [8, 8], [1.5, 1.2], 0.573933296792], [10, [30000, 40000], [1, 1.2], 0.885268521620], [6, [900, 20000], [1.4, 1.6], 0.927550854081]])
    within(P.eachControlPower({ d, nLine, nControls }).power, R, 1e-8, `nLine ${nLine} nControls ${nControls}`);
});
test('allContrastsPower, one contrast: two-sided noncentral t of R pt() at df 50, 5e4, 5e8, 2e9 and Infinity', () => {
  for (const [df, R] of [[50, 0.688569073327], [5e4, 0.705401444515], [5e8, 0.705417999458], [2e9, 0.705418000700], [Infinity, 0.705418001114]])
    within(P.allContrastsPower({ corr: [[1]], ncp: [2.5], df }).power, R, 1e-9, 'df ' + df);
});
test('eachControlPower with sds (Welch, sample df): R nested integrate(), group df below and above 1e4', () => {
  for (const [diff, sdL, sd1, nLine, nC, R] of [[1, 1, 2, 12, 15, 0.364056822356], [1, 1, 2, 20001, 30, 0.753830262221], [0.5, 1, 1.5, 30001, 50001, 1], [1, 2, 1, 8, 40001, 0.232077505338]])
    within(P.eachControlPower({ diff: [diff], sds: [sdL, sd1], nLine, nControls: [nC] }).power, R, 1e-7, `Welch nLine ${nLine} nControl ${nC}`);
});

// ---- faults of the re-check lists
test('tostPower paired with cv: cv is the within-subject CV (PowerTOST 1.5.7 power.TOST design "paired"; 11-tost-paired.R)', () => {
  within(P.tostPower({ design: 'paired', cv: 0.3, ratio: 0.95, n: 24, alpha: 0.05 }).power, 0.5592895, 1e-6, 'cv 0.3 n 24'); // was 0.869647
  within(P.tostPower({ design: 'paired', cv: 0.2, ratio: 0.95, n: 12, alpha: 0.05 }).power, 0.5735451, 1e-6, 'cv 0.2 n 12'); // was 0.876489
  within(P.tostPower({ design: 'crossover', cv: 0.3, ratio: 0.95, n: 12, alpha: 0.05 }).power, 0.5576574, 1e-6, '2x2 unchanged');
});
test('precision.mjs widthMean: an assurance below the chance at the t-based n is met by a smaller n (R; p1-power.R)', () => {
  for (const [a, n] of [[0.4, 16], [0.45, 17], [0.8, 22]]) assert.equal(W.widthMean({ sd: 1, halfWidth: 0.5, assurance: a }).assurance[0].n, n); // was 18, 18, 22
});
test('precision.mjs z at levels within 1e-15 of 1 comes from the upper tail (R qnorm(lower.tail = FALSE); p1-power.R)', () => {
  for (const [level, wilson, known] of [[1 - 3 * 2 ** -53, 600, 26639], [1 - 2 ** -53, 619, 27506]]) { // was 595 and 26413; then n 1 and a refusal
    assert.equal(W.widthProportion({ p: 0, halfWidth: 0.05, level }).wilson.n, wilson);
    assert.equal(W.widthMean({ sd: 1, halfWidth: 0.05, level, assurance: false }).knownSd.n, known);
  }
});
