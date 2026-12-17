// Tests for ../power.mjs. Run: npm test (in tally/engine/power) or node --test test/power.test.mjs
// References: the stored cases G7.power.1, G7.power.paired.1, G7.powerAnova.1 (statsmodels; refs-2.json),
// R numbers (r_reference.tsv, made by make_r_reference.R; numbers only), mpmath at 18 to 30 digits
// (mpmath_reference.json, made by make_mpmath_reference.py). Each comparison states its tolerance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';

const here = (f) => new URL(f, import.meta.url);
const P = await loadPower();
const R = Object.fromEntries(readFileSync(here('./r_reference.tsv'), 'utf8').trim().split('\n').map((l) => { const [k, v] = l.split('\t'); return [k, Number(v)]; }));
const MP = Object.fromEntries(Object.entries(JSON.parse(readFileSync(here('./mpmath_reference.json'), 'utf8'))).map(([k, v]) => [k, Number(v)]));
const G7 = Object.fromEntries(JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-2.json'), 'utf8'))
  .cases.filter((c) => /^G7\.power/.test(c.id)).map((c) => [c.id, c.expect]));

const rel = (got, want) => Math.abs(got - want) / Math.abs(want);
function close(got, want, tol, label, kind = 'rel') {
  const err = kind === 'rel' ? rel(got, want) : Math.abs(got - want);
  assert.ok(err <= tol, `${label}: got ${got}, want ${want}, ${kind} error ${err.toExponential(2)} > ${tol}`);
}
// A deliberate error must be caught: the wrong value is outside the tolerance the right one meets.
function caught(wrong, want, tol, label, kind = 'rel') {
  const err = kind === 'rel' ? rel(wrong, want) : Math.abs(wrong - want);
  assert.ok(err > tol, `${label}: the deliberate error was not caught (error ${err.toExponential(2)} <= ${tol})`);
}

test('stored reference cases G7 (statsmodels), relative 1e-6', () => {
  assert.equal(Object.keys(G7).length, 3);
  const a = P.tN({ design: 'two-sample', d: 0.5, power: 0.8 }), e1 = G7['G7.power.1'];
  close(a.nExact, e1['nPerGroup.exact'], 1e-6, 'G7.power.1 n exact');
  assert.equal(a.n, e1.nPerGroup);
  close(a.power, e1['power.at64'], 1e-6, 'G7.power.1 power at 64');
  const b = P.tN({ design: 'paired', d: 0.6, power: 0.9 }), e2 = G7['G7.power.paired.1'];
  close(b.nExact, e2['nPairs.exact'], 1e-6, 'G7.power.paired.1 n exact');
  assert.equal(b.n, e2.nPairs);
  close(b.power, e2['power.atN'], 1e-6, 'G7.power.paired.1 power');
  const c = P.anovaN({ k: 4, f: 0.25, power: 0.8 }), e3 = G7['G7.powerAnova.1'];
  close(c.nExact, e3['nPerGroup.exact'], 1e-6, 'G7.powerAnova.1 n exact');
  assert.equal(c.n, e3.nPerGroup);
  close(c.power, e3['power.atN'], 1e-6, 'G7.powerAnova.1 power');
  // deliberate errors: one-sided critical value; one fewer group
  caught(P.tN({ design: 'two-sample', d: 0.5, power: 0.8, sides: 1 }).nExact, e1['nPerGroup.exact'], 1e-6, 'sides');
  caught(P.anovaN({ k: 3, f: 0.25, power: 0.8 }).nExact, e3['nPerGroup.exact'], 1e-6, 'k');
});

test('t tests against mpmath (noncentral t by integration), relative 1e-11', () => {
  close(P.tPower({ design: 'two-sample', d: 0.5, n: 64 }).power, MP['t.two.d0.5.n64'], 1e-11, 'two-sample');
  close(P.tPower({ design: 'one-sample', d: 0.9, n: 12 }).power, MP['t.one.d0.9.n12'], 1e-11, 'one-sample');
  close(P.tPower({ design: 'paired', d: 0.45, n: 25, sides: 1 }).power, MP['t.paired.onesided.d0.45.n25'], 1e-11, 'paired one-sided');
  // 't.welch.d0.5.30.60.ratio2' (the planning-SD Satterthwaite approximation) no longer applies: Welch power is exact since
  // 19 November 2026 and is checked against R numerical integration at 1e-6 in welch_exact.test.mjs.
  close(P.tPower({ design: 'two-sample', d: 2, n: 3, alpha: 0.01 }).power, MP['t.two.small.d2.n3'], 1e-11, 'small n');
  // deliberate errors: df one too many; noncentrality from n in place of n / 2
  caught(P.tPower({ design: 'one-sample', d: 0.9 * Math.sqrt(12 / 13), n: 13 }).power, MP['t.one.d0.9.n12'], 1e-11, 'df');
  caught(P.tPower({ design: 'one-sample', d: 0.5, n: 64 }).power, MP['t.two.d0.5.n64'], 1e-11, 'ncp');
});

test('t tests against R pwr (numbers only): power relative 1e-9, n relative 1e-6', () => {
  close(P.tPower({ design: 'two-sample', d: 0.8, n: 20 }).power, R['t.two.power'], 1e-9, 'two power');
  close(P.tN({ design: 'two-sample', d: 0.5 }).nExact, R['t.two.n'], 1e-6, 'two n');
  close(P.tN({ design: 'two-sample', d: 0.3, power: 0.9, sides: 1 }).nExact, R['t.two.n.onesided'], 1e-6, 'two n one-sided');
  close(P.tPower({ design: 'two-sample', d: 0.7, n1: 15, n2: 40 }).power, R['t.two.unequal.power'], 1e-9, 'unequal');
  close(P.tPower({ design: 'one-sample', d: 0.9, n: 12 }).power, R['t.one.power'], 1e-9, 'one power');
  close(P.tN({ design: 'one-sample', d: 0.4, power: 0.95, alpha: 0.01 }).nExact, R['t.one.n'], 1e-6, 'one n');
  close(P.tN({ design: 'paired', d: 0.6, power: 0.9 }).nExact, R['t.paired.n'], 1e-6, 'paired n');
  close(P.tPower({ design: 'paired', d: 0.45, n: 25, sides: 1 }).power, R['t.paired.power.onesided'], 1e-9, 'paired one-sided');
  // deliberate error: the two group sizes as one pooled size
  caught(P.tPower({ design: 'two-sample', d: 0.7, n1: 27.5, n2: 27.5 }).power, R['t.two.unequal.power'], 1e-9, 'allocation');
});

test('Welch against an R simulation of 2,000,000 trials: absolute 0.002 (5 simulation SEs)', () => {
  const w = P.tPower({ design: 'welch', d: 0.5, n1: 30, n2: 60, sdRatio: 2 }).power;
  close(w, R['t.welch.sim'], 0.002, 'welch', 'abs');
  caught(P.tPower({ design: 'two-sample', d: 0.5 / Math.sqrt(2.5), n1: 30, n2: 60 }).power, R['t.welch.sim'], 0.002, 'pooled in place of Welch', 'abs');
  // small samples (tolerances kept from the approximation; the exact power is within 0.0005 of these 2,000,000-trial runs)
  close(P.tPower({ design: 'welch', d: 1, n1: 6, n2: 6, sdRatio: 3 }).power, R['t.welch.sim.small1'], 0.006, 'welch small 1', 'abs');
  close(P.tPower({ design: 'welch', d: 1.2, n1: 5, n2: 15, sdRatio: 3 }).power, R['t.welch.sim.small2'], 0.006, 'welch small 2', 'abs');
  close(P.tPower({ design: 'welch', d: 0.8, n1: 20, n2: 8, sdRatio: 0.5 }).power, R['t.welch.sim.small3'], 0.006, 'welch small 3', 'abs');
  caught(P.tPower({ design: 'welch', d: 1.2, n1: 15, n2: 5, sdRatio: 3 }).power, R['t.welch.sim.small2'], 0.006, 'welch sizes swapped', 'abs');
  assert.equal(P.tPower({ design: 'welch', d: 1, n: 6 }).method, 'welch_exact'); // exact since 19 November 2026 (was assumes welch_satterthwaite_approx)
  assert.equal(P.tPower({ design: 'welch', d: 1, n: 6 }).assumes, undefined);
  assert.equal(P.tPower({ design: 'two-sample', d: 1, n: 6 }).assumes, undefined);
  const n = P.tN({ design: 'welch', d: 0.5, sdRatio: 2, ratio: 2, power: 0.8 });
  assert.equal(n.n2, 2 * n.n1);
  assert.ok(n.power >= 0.8 && P.tPower({ design: 'welch', d: 0.5, sdRatio: 2, n1: n.n1 - 1, n2: 2 * (n.n1 - 1) }).power < 0.8);
});

test('ANOVA, general F and the two-by-two interaction: mpmath relative 1e-12, R relative 1e-9', () => {
  close(P.anovaPower({ k: 4, f: 0.25, n: 45 }).power, MP['anova.k4.f0.25.n45'], 1e-12, 'anova k4');
  close(P.anovaPower({ k: 3, f: 0.4, n: 15 }).power, MP['anova.k3.f0.4.n15'], 1e-12, 'anova k3');
  close(P.anovaPower({ k: 3, f: 0.4, n: 15 }).power, R['anova.power'], 1e-9, 'anova R');
  close(P.anovaN({ k: 5, f: 0.3, power: 0.9, alpha: 0.01 }).nExact, R['anova.n'], 1e-6, 'anova n R');
  close(P.fPower({ df1: 3, df2: 40, lambda: 0.2 * 44 }).power, R['f.power'], 1e-9, 'f R');
  // from means: three groups 0, 0.4 sd apart pattern gives the same f as Cohen's definition
  const m = P.anovaPower({ means: [0, 1, 2], sd: 2, n: 15 });
  close(m.f, Math.sqrt(2 / 3) / 2, 1e-14, 'f from means');
  close(m.power, P.anovaPower({ k: 3, f: m.f, n: 15 }).power, 1e-14, 'means and f agree');
  const i = P.interactionPower({ difference: 0.9, sd: 1.1, ns: [8, 12, 10, 15] });
  close(i.lambda, R['interaction.lambda'], 1e-12, 'interaction lambda (R lm on the cell means)');
  close(i.power, R['interaction.power'], 1e-9, 'interaction power R');
  close(P.interactionPower({ difference: 1.3, sd: 1.1, ns: [8, 12, 10, 15] }).power, MP['interaction.unequal'], 1e-12, 'interaction mpmath');
  close(P.interactionPower({ difference: 1, sd: 1, n: 10, extraTerms: 2 }).power, MP['interaction.n10.diff1.sd1.extra2'], 1e-12, 'interaction extra terms');
  // F with 1 and df2 degrees of freedom is t squared: the same power as a t test with 36 df and noncentrality sqrt(lambda)
  close(P.interactionPower({ difference: 1, sd: 1, n: 10 }).power,
    P.tPower({ design: 'one-sample', d: Math.sqrt(2.5 / 37), n: 37 }).power, 1e-12, 'interaction as a t test');
  // deliberate errors: lambda with the mean cell size in place of sum 1/n; df2 without the cell means
  caught(P.interactionPower({ difference: 0.9, sd: 1.1, n: 11.25 }).power, R['interaction.power'], 1e-9, 'harmonic');
  caught(P.fPower({ df1: 1, df2: 44, lambda: i.lambda }).power, R['interaction.power'], 1e-9, 'df2');
  const n = P.interactionN({ difference: 1, sd: 1, power: 0.8 });
  assert.ok(n.power >= 0.8 && P.interactionPower({ difference: 1, sd: 1, n: n.n - 1 }).power < 0.8);
  // the catalogue's rule of thumb (26.2): the same change as a main effect needs about four times the n per cell
  const main = P.tN({ design: 'two-sample', d: 1, power: 0.8 });
  assert.ok(Math.abs(n.nExact / (main.nExact / 2) - 4) < 0.35, `interaction n per cell ${n.nExact} against main effect ${main.nExact / 2}`);
});

test('two proportions: R power.prop.test (both tails) relative 1e-9; exact enumeration absolute 0.01 (a normal approximation)', () => {
  close(P.propPower({ p1: 0.5, p2: 0.75, n: 50 }).power, R['prop.power'], 1e-9, 'power');
  close(P.propN({ p1: 0.2, p2: 0.35, power: 0.9 }).nExact, R['prop.n'], 1e-6, 'n');
  close(P.propPower({ p1: 0.3, p2: 0.55, n1: 40, n2: 80 }).power, R['prop.unequal.exact'], 0.01, 'unequal, exact', 'abs');
  caught(P.propPower({ p1: 0.3, p2: 0.55, n1: 80, n2: 40 }).power, R['prop.unequal.exact'], 0.01, 'groups swapped', 'abs');
  caught(P.propPower({ p1: 0.5, p2: 0.75, n: 50, sides: 1 }).power, R['prop.power'], 1e-9, 'sides');
  assert.equal(P.propPower({ p1: 0.3, p2: 0.55, n: 40 }).power, P.propPower({ p1: 0.55, p2: 0.3, n: 40 }).power);
});

test('correlation: R pwr.r.test, power relative 1e-9, n relative 1e-6', () => {
  close(P.corPower({ r: 0.3, n: 50 }).power, R['cor.power'], 1e-9, 'power');
  close(P.corN({ r: 0.5, power: 0.9 }).nExact, R['cor.n'], 1e-6, 'n');
  close(P.corPower({ r: 0.4, n: 30, sides: 1 }).power, R['cor.power.onesided'], 1e-9, 'one-sided');
  close(P.corPower({ r: -0.3, n: 50 }).power, R['cor.power'], 1e-14, 'sign');
  caught(P.corPower({ r: 0.3, n: 51 }).power, R['cor.power'], 1e-9, 'n off by one');
});

test('survival by events: Schoenfeld and Freedman against powerSurvEpi (whole n exact, power relative 1e-9)', () => {
  const h = P.survivalHazardRatio({ controlDead: 0.5, morePer100: 20 });
  close(h.hazardRatio, Math.log(0.3) / Math.log(0.5), 1e-15, 'hazard ratio');
  assert.deepEqual(h.assumes, ['proportional_hazards']);
  const f1 = P.survivalN({ controlDead: 0.5, morePer100: 20, method: 'freedman' });
  assert.deepEqual([f1.nTreated, f1.nControl], [R['surv.freedman.k1.nE'], R['surv.freedman.k1.nC']]);
  const f2 = P.survivalN({ controlDead: 0.5, morePer100: 20, method: 'freedman', power: 0.9, ratio: 2 });
  assert.deepEqual([f2.nTreated, f2.nControl], [R['surv.freedman.k2.nE'], R['surv.freedman.k2.nC']]);
  close(P.survivalPower({ controlDead: 0.5, morePer100: 20, nTreated: 60, nControl: 45, method: 'freedman' }).power, R['surv.freedman.power'], 1e-9, 'freedman power');
  const s1 = P.survivalN({ controlDead: 0.5, morePer100: 20 });
  assert.equal(Math.ceil(s1.nExact), R['surv.schoenfeld.k1.n']);
  const s2 = P.survivalN({ controlDead: 0.5, morePer100: 20, power: 0.9, ratio: 2 });
  assert.equal(Math.ceil(s2.nExact), R['surv.schoenfeld.k2.n']);
  close(P.survivalPower({ controlDead: 0.5, morePer100: 20, nTreated: 90, nControl: 60 }).power, R['surv.schoenfeld.power'], 1e-9, 'schoenfeld power');
  // by hand: Schoenfeld deaths = 4 (1.959964 + 0.841621)^2 / ln(HR)^2
  close(s1.eventsExact, 4 * (1.959963984540054 + 0.8416212335729143) ** 2 / Math.log(h.hazardRatio) ** 2, 1e-12, 'schoenfeld by hand');
  assert.equal(s1.events, Math.ceil(s1.eventsExact));
  close(s1.deathsControl + s1.deathsTreated, s1.nControl * 0.5 + s1.nTreated * 0.7, 1e-15, 'expected deaths');
  assert.ok(s1.power >= 0.8 && s1.assumes.includes('all_followed_to_end'));
  // events only, from a hazard ratio; and power at exactly the events asked for returns the target
  const e = P.survivalEvents({ hazardRatio: 0.5, power: 0.9, ratio: 0.5 });
  close(P.survivalPower({ hazardRatio: 0.5, events: e.eventsExact, ratio: 0.5 }).power, 0.9, 1e-12, 'round trip');
  // fewer deaths (a protective change) works the same way
  assert.ok(P.survivalN({ controlDead: 0.7, morePer100: -20 }).hazardRatio < 1);
  // deliberate errors: methods swapped; allocation inverted; hazard ratio from the risk ratio
  caught(P.survivalN({ controlDead: 0.5, morePer100: 20 }).nExact, 2 * f1.nExact / 2 + 0 * f1.n, 1e-3, 'method swapped');
  assert.notDeepEqual([P.survivalN({ controlDead: 0.5, morePer100: 20, method: 'freedman', power: 0.9, ratio: 0.5 }).nTreated], [R['surv.freedman.k2.nE']]);
  caught(P.survivalPower({ hazardRatio: 0.7 / 0.5, events: 60 * 0.7 + 45 * 0.5, ratio: 60 / 45, method: 'freedman' }).power, R['surv.freedman.power'], 1e-9, 'risk ratio as hazard ratio');
});

test('differs from each of the controls: mpmath absolute 1e-9, R mvtnorm absolute 2e-6, tally_mvt limits', () => {
  const a = P.eachControlPower({ d: [1, 1], nLine: 20, nControls: [20, 20] });
  const b = P.eachControlPower({ d: [0.9, 1.2], nLine: 12, nControls: [18, 9] });
  const c = P.eachControlPower({ d: [1, 0.8, 1.1], nLine: 25, nControls: [25, 25, 25] });
  close(a.power, MP['each.k2'], 1e-9, 'k2 mpmath', 'abs');
  close(b.power, MP['each.k2.unequal'], 1e-9, 'k2 unequal mpmath', 'abs');
  close(c.power, MP['each.k3'], 1e-9, 'k3 mpmath', 'abs');
  close(a.power, R['iut.k2'], 2e-6, 'k2 R', 'abs');
  close(b.power, R['iut.k2.unequal'], 2e-6, 'k2 unequal R', 'abs');
  close(c.power, R['iut.k3'], 2e-6, 'k3 R', 'abs');
  close(P.eachControlPower({ d: [0, 0], nLine: 10, nControls: [10, 10] }).power, R['iut.k2.null'], 2e-6, 'null R', 'abs');
  // one control: the ordinary two-sample t test
  close(P.eachControlPower({ d: [0.7], nLine: 15, nControls: [40] }).power, P.tPower({ design: 'two-sample', d: 0.7, n1: 15, n2: 40 }).power, 1e-11, 'k = 1 is the t test', 'abs');
  // no effect: both directions of the central multivariate t from tally_mvt (quasi-Monte Carlo, absolute 1e-5)
  const lam = [Math.sqrt(10 / 22), Math.sqrt(14 / 26), Math.sqrt(9 / 21)], corr = lam.map((l, i) => lam.map((m, j) => (i === j ? 1 : l * m)));
  const z = P.eachControlPower({ d: [0, 0, 0], nLine: 12, nControls: [10, 14, 9] });
  const central = P.mvt.mvt_cdf([z.critical, z.critical, z.critical], [Infinity, Infinity, Infinity], corr, z.df, { abseps: 1e-7 });
  close(z.power, 2 * central.value, 1e-5, 'central limit against tally_mvt', 'abs');
  // very large df: the noncentral multivariate normal from tally_mvt with shifted limits (absolute 1e-5)
  const big = P.eachControlPower({ d: [0.06, 0.07], nLine: 6000, nControls: [6000, 6000], sides: 1 });
  const delta = [0.06, 0.07].map((d) => d / Math.sqrt(2 / 6000));
  const mvn = P.mvt.mvt_cdf(delta.map((d) => big.critical - d), [Infinity, Infinity], [[1, 0.5], [0.5, 1]], Infinity, { abseps: 1e-7 });
  close(big.power, mvn.value, 1e-5, 'normal limit against tally_mvt', 'abs');
  // the power is never above the weakest single contrast, and a second control costs power
  assert.ok(a.power < P.tPower({ design: 'two-sample', d: 1, n1: 20, n2: 20 }).power);
  // deliberate errors: independent contrasts (product of the two t-test powers); Dunnett's adjusted critical value
  const single = (d, n1, n2) => P.tPower({ design: 'two-sample', d, n1, n2 }).power;
  caught(single(0.9, 12, 18) * single(1.2, 12, 9), MP['each.k2.unequal'], 1e-3, 'independence', 'abs');
  caught(P.eachControlPower({ d: [1, 1], nLine: 20, nControls: [20, 20], alpha: 0.027 }).power, MP['each.k2'], 1e-3, 'adjusted level', 'abs');
  // sample size: the smallest whole n that reaches the target
  const n = P.eachControlN({ d: [1, 0.8], power: 0.8 });
  assert.ok(n.power >= 0.8 && P.eachControlPower({ d: [1, 0.8], nLine: n.n - 1, nControls: [n.n - 1, n.n - 1] }).power < 0.8);
  assert.equal(P.eachControlN({ d: [1, -0.8] }).why, 'effect_directions');
});

test('bad input gives NaN and a reason; nothing throws; extremes stay finite', () => {
  const calls = [
    [P.tPower, { design: 'two-sample', d: 0.5, n: 1 }, 'n'], [P.tPower, { design: 'nope', d: 0.5, n: 10 }, 'design'],
    [P.tPower, { design: 'paired', d: NaN, n: 10 }, 'effect'], [P.tPower, { design: 'paired', d: 1, n: 10, alpha: 1.2 }, 'alpha_or_sides'],
    [P.tPower, { design: 'paired', d: 1, n: 10, sides: 3 }, 'alpha_or_sides'], [P.tPower, { design: 'welch', d: 1, n: 10, sdRatio: 0 }, 'sd_ratio'],
    [P.tN, { design: 'two-sample', d: 0 }, 'effect'], [P.tN, { design: 'two-sample', d: 0.5, power: 1 }, 'power'],
    [P.tN, { design: 'two-sample', d: 0.5, power: 0.04 }, 'power'], [P.tN, { design: 'two-sample', d: -0.5, sides: 1 }, 'effect'],
    [P.anovaPower, { k: 1, n: 10, f: 0.3 }, 'k_n_or_f'], [P.anovaPower, { means: [1, 2], sd: 0, n: 5 }, 'means_sd_or_n'],
    [P.anovaN, { k: 3, f: 0 }, 'effect'], [P.fPower, { df1: 0, df2: 10, lambda: 1 }, 'df_or_lambda'],
    [P.interactionPower, { difference: 1, sd: 1, n: 1 }, 'n'], [P.interactionPower, { difference: 1, sd: -1, n: 5 }, 'effect'],
    [P.interactionN, { difference: 0, sd: 1 }, 'effect'], [P.propPower, { p1: 0, p2: 0.5, n: 10 }, 'proportion'],
    [P.propN, { p1: 0.4, p2: 0.4 }, 'proportion'], [P.corPower, { r: 1, n: 10 }, 'effect'], [P.corPower, { r: 0.3, n: 3 }, 'n'],
    [P.corN, { r: 0 }, 'effect'], [P.survivalHazardRatio, { controlDead: 0.9, morePer100: 10 }, 'proportion'],
    [P.survivalHazardRatio, { controlDead: 50, morePer100: 10 }, 'proportion'], [P.survivalEvents, { hazardRatio: 1 }, 'effect'],
    [P.survivalEvents, { hazardRatio: 2, method: 'other' }, 'method'], [P.survivalN, { hazardRatio: 2 }, 'proportion'],
    [P.survivalN, { controlDead: 0.5, morePer100: 0 }, 'effect'], [P.survivalPower, { controlDead: 0.5, morePer100: 10, n: 0 }, 'n'],
    [P.survivalPower, { hazardRatio: 2, n: 50 }, 'proportion'], [P.survivalPower, { hazardRatio: 2, events: -1 }, 'events'],
    [P.eachControlPower, { d: [1], nLine: 1, nControls: [1] }, 'n'], [P.eachControlPower, { d: [1, 1], nLine: 5, nControls: [5] }, 'effect'],
    [P.eachControlN, { d: [] }, 'effect'],
  ];
  for (const [fn, arg, why] of calls) {
    const r = fn(arg);
    assert.equal(r.why, why, `${fn.name}(${JSON.stringify(arg)}) gave ${JSON.stringify(r)}`);
    for (const [key, v] of Object.entries(r)) if (key !== 'why') assert.ok(Number.isNaN(v), `${fn.name}: ${key} should be NaN`);
  }
  for (const fn of [P.tPower, P.tN, P.fPower, P.anovaPower, P.anovaN, P.interactionPower, P.interactionN, P.propPower, P.propN, P.corPower, P.corN,
    P.survivalHazardRatio, P.survivalEvents, P.survivalN, P.survivalPower, P.eachControlPower, P.eachControlN]) {
    for (const arg of [undefined, null, 7, 'x', [], {}, { d: 'x', n: null, design: 5 }, { d: Infinity, n: Infinity, k: Infinity, f: Infinity }]) assert.ok(typeof fn(arg).why === 'string', fn.name);
  }
  // extremes: beyond the noncentral guard of tally_dist the limits are used, never NaN
  assert.equal(P.tPower({ design: 'two-sample', d: 50, n: 100 }).power, 1);
  close(P.tPower({ design: 'two-sample', d: 0.02, n: 40000 }).power, R['t.two.large'], 5e-5, 'normal limit, n 40,000 (R pwr)');
  // beyond the guard with a tiny alpha and df the answer is not 1 (mpmath: 1.2753e-4): no answer is given, never a wrong 1
  assert.equal(P.tPower({ design: 'one-sample', d: 101 / Math.SQRT2, n: 2, alpha: 1e-6 }).why, 'noncentrality_outside_domain');
  assert.equal(P.tPower({ design: 'one-sample', d: 101 / Math.SQRT2, n: 2, alpha: 1e-6 }).power, NaN);
  assert.equal(P.fPower({ df1: 3, df2: 2, lambda: 1.1e4, alpha: 1e-8 }).why, 'noncentrality_outside_domain');
  assert.equal(P.fPower({ df1: 3, df2: 200, lambda: 5e4 }).power, 1);
  assert.equal(P.tPower({ design: 'two-sample', d: -50, n: 100, sides: 1 }).power, 0);
  assert.equal(P.anovaPower({ k: 3, f: 5, n: 1000 }).power, 1);
  close(P.anovaPower({ k: 3, f: 0.02, n: 9000 }).power, P.anovaPower({ k: 3, f: 0.02 * Math.sqrt(9000 / 3300), n: 3300 }).power, 2e-4, 'chi-squared limit joins the F', 'abs');
  assert.ok(P.tN({ design: 'two-sample', d: 0.001 }).n > 1e7);
  close(P.eachControlPower({ d: [9, 9], nLine: 30, nControls: [30, 30] }).power, 1, 1e-12, 'each control, huge effect', 'abs');
  // power at alpha when there is no effect; power rises with n
  close(P.tPower({ design: 'two-sample', d: 0, n: 10 }).power, 0.05, 1e-12, 'size');
  close(P.anovaPower({ k: 3, f: 0, n: 10 }).power, 0.05, 1e-12, 'size F');
  close(P.fPower({ df1: 2, df2: 27, lambda: 1e-9 }).power, 0.05, 1e-8, 'F just above no effect'); // guards the lambda = 0 branch
  let last = 0;
  for (let n = 3; n < 60; n += 3) { const p = P.tPower({ design: 'two-sample', d: 0.6, n }).power; assert.ok(p > last); last = p; }
});

// ---------------------------------------------------------------------------------------------
// Additions: noncentral F at lambda 0 (the distributions fix), regression, equivalence (TOST), 26.3, 26.7 to 26.9, Lachin-Foulkes.
const S1 = Object.fromEntries(JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-step1.json'), 'utf8')).cases
  .filter((c) => /^C26\./.test(c.id)).map((c) => [c.id, c]));
const MP2 = Object.fromEntries(Object.entries(JSON.parse(readFileSync(here('./mpmath_reference2.json'), 'utf8'))).map(([k, v]) => [k, Number(v)]));
const stored = (id) => { assert.ok(S1[id], `stored case ${id} missing`); return S1[id]; };
const eachField = (got, want, tol, label) => { for (const [k, v] of Object.entries(want)) close(got[k], v, tol, `${label}.${k}`); };

test('noncentral F at lambda = 0: power equals alpha (the workaround is gone)', () => {
  for (const [alpha, d1, d2] of [[0.05, 2, 27], [0.01, 1, 5], [0.05, 4, 1e6], [0.1, 3, 40]]) {
    close(P.fPower({ df1: d1, df2: d2, lambda: 0, alpha }).power, alpha, 1e-9, `lambda 0, df ${d1}, ${d2}`);
  }
  caught(-0.933, 0.05, 1e-9, 'minus the cdf');
});

test('regression R-squared power (noncentral F): stored C26.2.regression.1 at 1e-8, R pwr 1.2e-10 below it', () => {
  const c = stored('C26.2.regression.1');
  const r = P.regressionPower(c.args);
  close(r.power, c.expect.power, c.tol.rel, 'power'); close(r.lambda, c.expect.lambda, 1e-12, 'lambda');
  // the same case from R2 and n: f2 = 0.15 <=> R2 = 0.15 / 1.15; p = u = 3, n = u + v + 1 = 100
  close(P.regressionPower({ n: 100, p: 3, r2: 0.15 / 1.15 }).power, c.expect.power, c.tol.rel, 'from R2');
  // added predictors: 5 in the model, 2 tested, R2 from .20 to .26 in 90 subjects: f2 = .06 / .74, v = 84, lambda = f2 (u + v + 1)
  const a = P.regressionPower({ n: 90, p: 5, u: 2, r2: 0.26, r2Reduced: 0.2 });
  close(a.lambda, (0.06 / 0.74) * (2 + 84 + 1), 1e-12, 'lambda added'); assert.equal(a.v, 84);
  const f2 = 0.06 / 0.74, lam = f2 * 87;
  close(a.power, P.fPower({ df1: 2, df2: 84, lambda: lam }).power, 1e-12, 'same as fPower');
  // n for 0.8 power: inverse of the power
  const n = P.regressionN({ p: 3, r2: 0.15 / 1.15 });
  assert.ok(P.regressionPower({ n: n.n, p: 3, r2: 0.15 / 1.15 }).power >= 0.8 && P.regressionPower({ n: n.n - 1, p: 3, r2: 0.15 / 1.15 }).power < 0.8);
  // deliberate errors: v one too many; the tested count taken as all predictors
  caught(P.regressionPower({ u: 3, v: 97, f2: 0.15 }).power, c.expect.power, c.tol.rel, 'v');
  caught(P.regressionPower({ n: 90, p: 5, r2: 0.26, r2Reduced: 0.2 }).power, a.power, 1e-6, 'u');
  assert.ok(P.regressionPower({ n: 3, p: 3, r2: 0.2 }).why);
});

test('TOST equivalence power: stored cases (R PowerTOST exact) at 1e-7, mpmath integration at 1e-9', () => {
  for (const id of ['C26.2.equivalence.1', 'C26.2.equivalence.2']) {
    const c = stored(id), a = c.args;
    close(P.tostPower({ diff: a.trueDiff, margin: a.margin, sd: a.sd, n1: a.n1, n2: a.n2, alpha: a.alpha }).power, c.expect.power, c.tol.rel, id);
  }
  // levels: bioequivalence 90% interval = 0.05 per side, clinical 95% = 0.025 (the default)
  const base = { diff: 0.1, margin: 0.5, sd: 1, n1: 50, n2: 50 };
  assert.equal(P.tostPower({ ...base, purpose: 'bioequivalence' }).alpha, 0.05);
  assert.equal(P.tostPower(base).alpha, 0.025);
  close(P.tostPower({ ...base, level: 0.9 }).power, P.tostPower({ ...base, alpha: 0.05 }).power, 1e-14, 'level 90% = alpha .05');
  // 2 x 2 crossover on the log scale (mpmath: direct integral over the SD estimate)
  close(P.tostPower({ design: 'crossover', ratio: 0.95, cv: 0.2, n1: 10, n2: 10, purpose: 'bioequivalence' }).power, MP2['tost.crossover.n10.cv0.2'], 1e-9, 'crossover');
  close(P.tostPower({ design: 'crossover', ratio: 1.05, cv: 0.35, n1: 7, n2: 9 }).power, MP2['tost.crossover.n7.9.cv0.35.alpha025'], 1e-9, 'crossover unequal, 95%');
  close(P.tostPower({ design: 'paired', diff: 0.2, lower: -0.5, upper: 1.0, sd: 0.9, n: 12, alpha: 0.05 }).power, MP2['tost.paired.n12.asym'], 1e-9, 'paired, asymmetric limits');
  close(P.tostPower({ diff: 0.3, margin: 1, sd: 1.5, n1: 600, n2: 600, alpha: 0.025 }).power, MP2['tost.parallel.big'], 1e-9, 'large df');
  // n: whole, the smallest that reaches the target
  const n = P.tostN({ design: 'crossover', ratio: 0.95, cv: 0.2, purpose: 'bioequivalence', power: 0.8 });
  assert.equal(n.n, 10);
  assert.ok(P.tostPower({ design: 'crossover', ratio: 0.95, cv: 0.2, n1: 9, n2: 9, purpose: 'bioequivalence' }).power < 0.8);
  // parallel groups on the log scale: `ratio` is the geometric mean ratio, the allocation is `allocation`
  const pl = P.tostPower({ ratio: 0.95, cv: 0.2, n1: 20, n2: 20 }).power;
  close(P.tostPower({ ratio: 0.95, cv: 0.2, n: 20 }).power, pl, 1e-14, 'ratio is not the allocation');
  assert.equal(P.tostN({ ratio: 0.95, cv: 0.2 }).n2, P.tostN({ ratio: 0.95, cv: 0.2 }).n);
  assert.equal(P.tostN({ ratio: 0.95, cv: 0.2, allocation: 2 }).n2, 2 * P.tostN({ ratio: 0.95, cv: 0.2, allocation: 2 }).n);
  // power falls as the true difference nears a limit, and is at most alpha on it
  assert.ok(P.tostPower({ ...base, diff: 0.5, alpha: 0.05 }).power <= 0.05 + 1e-9);
  assert.ok(P.tostN({ ...base, diff: 0.6 }).why === 'true_difference_outside_limits');
  // deliberate errors: both tails at alpha treated as one-sided margin; wrong df; the 95% level where 90% is meant
  const c1 = stored('C26.2.equivalence.1');
  caught(P.tostPower({ diff: 0.1, margin: 0.5, sd: 1, n1: 50, n2: 50, alpha: 0.025 }).power, c1.expect.power, 1e-7, 'level');
  caught(P.tostPower({ diff: 0.1, margin: 0.5, sd: 1, n1: 50, n2: 51, alpha: 0.05 }).power, c1.expect.power, 1e-7, 'n');
  caught(P.tostPower({ design: 'paired', diff: 0.1, margin: 0.5, sd: 1, n: 100, alpha: 0.05 }).power, c1.expect.power, 1e-7, 'design');
});

test('26.3, 26.7, 26.8, 26.9: stored reference cases (tolerances from the cases)', () => {
  const dq = stored('C26.3.deff.equal.1');
  eachField(P.designEffect(dq.args), dq.expect, dq.tol.rel, 'deff equal');
  const de = stored('C26.3.deff.eldridge.1');
  eachField(P.designEffect(de.args), de.expect, de.tol.rel, 'deff eldridge');
  const d3 = stored('C26.3.deff.threelevel.1');
  eachField(P.designEffect3(d3.args), d3.expect, d3.tol.rel, 'deff three-level');
  const pu = stored('C26.7.pilotsd.1'), lim = P.pilotSdUpper(pu.args).limits;
  close(lim[0].factor, pu.expect.factor80, 1e-8, 'factor80'); close(lim[0].ucl, pu.expect.ucl80, 1e-8, 'ucl80');
  close(lim[1].factor, pu.expect.factor95, 1e-8, 'factor95'); close(lim[1].ucl, pu.expect.ucl95, 1e-8, 'ucl95');
  const sg = stored('C26.7.safeguard.1'), s = P.safeguardPower(sg.args);
  close(s.dSafeguard, sg.expect.dSafeguard, 1e-6, 'dSafeguard'); close(s.ncpLower, sg.expect.ncpLower, 1e-6, 'ncpLower');
  close(s.nPerGroupSafeguard, sg.expect.nPerGroupSafeguard, 0.001, 'n safeguard', 'abs'); close(s.nPerGroupNaive, sg.expect.nPerGroupNaive, 0.0001, 'n naive', 'abs');
  for (const id of ['C26.8.mdes.1', 'C26.8.mdes.2']) { const c = stored(id); eachField(P.mdesCluster(c.args), { mdes: c.expect.mdes, multiplier: c.expect.multiplier, se: c.expect.se, df: c.expect.df }, 1e-8, id); }
  const ic = stored('C26.9.icc.1');
  eachField(P.iccRange(ic.args), ic.expect, 1e-8, 'icc');
  // deliberate errors: a one-sided 80% limit read as two-sided; the design effect with m in place of m - 1; cv with divisor k - 1; school-level R2 swapped
  const c8 = stored('C26.8.mdes.1');
  caught(P.mdesCluster({ ...c8.args, r2School: c8.args.r2Pupil, r2Pupil: c8.args.r2School }).mdes, c8.expect.mdes, 1e-8, 'R2 swapped');
  caught(P.mdesCluster({ ...c8.args, schoolCovariates: 0 }).mdes, c8.expect.mdes, 1e-8, 'df');
  caught(1 + 20 * 0.05, dq.expect.deff, 1e-8, 'm in place of m - 1');
  caught(P.pilotSdUpper({ sd: 12, n: 16, conf: 0.8 }).limits[0].ucl, pu.expect.ucl80, 1e-8, 'df');
  caught(P.safeguardPower({ ...sg.args, ciLevel: 0.8 }).dSafeguard, sg.expect.dSafeguard, 1e-6, 'interval level');
  // bad input does not throw
  assert.ok(P.iccRange({ y: [[1], [3]] }).why); assert.ok(P.designEffect({ m: 5, icc: 2 }).why); assert.ok(P.mdesCluster({ J: 2, n: 10, icc: 0.1 }).why);
});

// Lachin-Foulkes: mpmath with the event probability integrated over the entry time (not the closed form). These cases use the
// paper's difference scale; the default log hazard ratio scale is checked against gsDesign (r_check) and the log-rank simulation below.
const LF = {
  a: { controlHazard: 0.1, hazardRatio: 0.6, accrual: 2, duration: 5, dropoutHazard: 0.02, scale: 'difference' },
  b: { controlHazard: 0.3, hazardRatio: 0.5, accrual: 1, duration: 3, dropoutHazard: 0, ratio: 2, scale: 'difference' },
  c: { controlHazard: 0.05, hazardRatio: 0.7, accrual: 3, duration: 4, dropoutHazard: 0.01, scale: 'difference' },
};
test('Lachin-Foulkes N and power against mpmath (psi by direct integration), relative 1e-11', () => {
  for (const k of ['a', 'b', 'c']) {
    close(P.lachinFoulkesN(LF[k]).nExact, MP2[`lf.${k}.nExact`], 1e-11, `N ${k}`);
    const r = P.lachinFoulkesPower({ ...LF[k], n: 300 });
    close(r.power, MP2[`lf.${k}.powerAt300`], 1e-11, `power ${k}`);
  }
  // expected events: 300 split by the allocation, times the chance each event is seen
  const r = P.lachinFoulkesPower({ ...LF.a, n: 300 });
  close(r.eventsControl, 150 * MP2['lf.a.psiControl'], 1e-11, 'events control');
  // whole n reaches the target and one fewer per group does not (equal allocation)
  const w = P.lachinFoulkesN(LF.a);
  assert.ok(w.power >= 0.8); assert.equal(w.nControl, 240);
  assert.ok(P.lachinFoulkesPower({ ...LF.a, nControl: 239, nTreated: 239 }).power < 0.8);
  // more loss or a shorter study needs more subjects
  assert.ok(P.lachinFoulkesN({ ...LF.a, dropoutHazard: 0.1 }).nExact > w.nExact);
  assert.ok(P.lachinFoulkesN({ ...LF.a, duration: 4 }).nExact > w.nExact);
  // deliberate errors: ignoring loss and staggered entry (every event seen) is far off; the wrong tail
  caught(P.lachinFoulkesN({ ...LF.a, dropoutHazard: 0, accrual: 0, duration: 1000 }).nExact, MP2['lf.a.nExact'], 0.1, 'everyone followed to the end');
  caught(P.lachinFoulkesN({ ...LF.a, sides: 1 }).nExact, MP2['lf.a.nExact'], 0.05, 'sides');
  // deliberate error: the null variance taken at the control hazard in place of the pooled hazard lbar
  { const o = LF.a, lc = 0.1, lt = 0.06, psi = (l) => { const s = l + o.dropoutHazard; return l / s * (1 - (Math.exp(-s * (o.duration - o.accrual)) - Math.exp(-s * o.duration)) / (s * o.accrual)); };
    const ph = (l) => l * l / psi(l), nWrong = (1.959963984540054 * Math.sqrt(ph(lc) * 4) + 0.8416212335729143 * Math.sqrt(2 * (ph(lc) + ph(lt)))) ** 2 / (lc - lt) ** 2;
    caught(nWrong, MP2['lf.a.nExact'], 1e-3, 'null variance at the control hazard'); }
  assert.ok(P.lachinFoulkesN({ ...LF.a, hazardRatio: 1.0000001 }).why);
  assert.ok(P.lachinFoulkesN({ ...LF.a, accrual: 6 }).why); assert.ok(P.lachinFoulkesN({ ...LF.a, hazardRatio: 1 }).why);
});

test('Lachin-Foulkes power against a seeded simulation of exponential trials (the Lachin-Foulkes statistic), absolute 0.02', () => {
  let seed = 20261118;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const expo = (rate) => -Math.log(1 - rnd()) / rate;
  const arm = (n, lam, o) => { let d = 0, expo_ = 0; for (let i = 0; i < n; i++) { const left = o.duration - o.accrual * rnd(), ev = expo(lam), dr = o.dropoutHazard > 0 ? expo(o.dropoutHazard) : Infinity, t = Math.min(ev, dr, left); expo_ += t; if (ev <= dr && ev <= left) d++; } return { d, expo: expo_ }; };
  // the Lachin-Foulkes statistic: (lc - lt) / sqrt(phi(pooled hazard) (1/nC + 1/nT)), phi = l^2 / psi, psi written out again here
  const phi = (l, o) => { const s = l + o.dropoutHazard, R = o.accrual, T = o.duration; return l * l / (l / s * (1 - (Math.exp(-s * (T - R)) - Math.exp(-s * T)) / (s * R))); };
  for (const o of [LF.a, LF.c]) {
    const r = P.lachinFoulkesN(o), trials = 20000, zc = 1.959963984540054; let hit = 0;
    for (let i = 0; i < trials; i++) {
      const c = arm(r.nControl, o.controlHazard, o), t = arm(r.nTreated, o.controlHazard * o.hazardRatio, o);
      if (!c.d || !t.d) continue;
      const lc = c.d / c.expo, lt = t.d / t.expo, pooled = (c.d + t.d) / (c.expo + t.expo);
      const zz = (lc - lt) / Math.sqrt(phi(pooled, o) * (1 / r.nControl + 1 / r.nTreated));
      if (zz > zc) hit++;
    }
    close(hit / trials, r.power, 0.02, `simulated power at N = ${r.n}`, 'abs');
  }
});

// Lachin-Foulkes default scale (log hazard ratio): power of the test Tally actually runs, the log-rank test, in seeded simulated
// exponential trials with uniform entry and loss to follow-up, at the N the formula gives. Also: the default is the log scale, and the
// other scale's N is reported alongside.
test('Lachin-Foulkes log hazard ratio scale: default, other scale stated, log-rank simulated power, absolute 0.025', () => {
  const o = { controlHazard: 0.1, hazardRatio: 0.6, accrual: 2, duration: 5, dropoutHazard: 0.02 };
  const r = P.lachinFoulkesN(o), d = P.lachinFoulkesN({ ...o, scale: 'difference' });
  assert.equal(r.scale, 'logHazardRatio'); assert.equal(r.otherScale.scale, 'difference');
  close(r.otherScale.nExact, d.nExact, 1e-15, 'other scale N'); close(d.otherScale.nExact, r.nExact, 1e-15, 'and back');
  assert.ok(P.lachinFoulkesN({ ...o, scale: 'ratio' }).why);
  close(P.lachinFoulkesPower({ ...o, nControl: r.nControl, nTreated: r.nTreated }).power, r.power, 1e-15, 'power at N');
  let seed = 20261119;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const expo = (rate) => -Math.log(1 - rnd()) / rate;
  for (const c of [o, { controlHazard: 0.25, hazardRatio: 0.5, accrual: 1, duration: 3, dropoutHazard: 0 }]) {
    const s = P.lachinFoulkesN(c), trials = 4000, zc = 1.959963984540054; let hit = 0;
    for (let i = 0; i < trials; i++) {
      const rows = [];
      for (const [n, lam, g] of [[s.nControl, c.controlHazard, 0], [s.nTreated, c.controlHazard * c.hazardRatio, 1]]) for (let j = 0; j < n; j++) {
        const left = c.duration - c.accrual * rnd(), ev = expo(lam), dr = c.dropoutHazard > 0 ? expo(c.dropoutHazard) : Infinity;
        rows.push([Math.min(ev, dr, left), ev <= dr && ev <= left ? 1 : 0, g]);
      }
      rows.sort((a, b) => a[0] - b[0]);
      let atC = s.nControl, atT = s.nTreated, oe = 0, v = 0; // log-rank: control observed minus expected, and its variance (no ties)
      for (const [, e, g] of rows) {
        if (e) { const m = atC + atT; oe += (g === 0 ? 1 : 0) - atC / m; v += atC * atT / (m * m); }
        if (g === 0) atC--; else atT--;
      }
      if (v > 0 && oe / Math.sqrt(v) > zc) hit++;
    }
    close(hit / trials, s.power, 0.025, `log-rank simulated power at N = ${s.n}`, 'abs');
  }
});

// ---- 19 November 2026: follow-up options for survival by events, and the rest of catalogue 26.1 ----
// Numbers from R (gsDesign, WebPower, kappaSize, pwr, simulations) are in r_check.json; statsmodels (Poisson) in
// statsmodels_reference.json. These are identities and deliberate errors.
test('survival follow-up: no accrual, no loss, deadBy = duration reproduces the all-followed case', () => {
  for (const o of [{ controlDead: 0.5, morePer100: -20 }, { controlDead: 0.3, morePer100: -12, ratio: 2, method: 'freedman', power: 0.9 }]) {
    const a = P.survivalN(o), b = P.survivalN({ ...o, accrual: 0, duration: 7, dropoutHazard: 0 });
    close(b.nExact, a.nExact, 1e-12, 'nExact'); assert.equal(b.n, a.n);
    close(P.survivalPower({ ...o, n: 60, accrual: 0, duration: 3, lostShare: 0 }).power, P.survivalPower({ ...o, n: 60 }).power, 1e-12, 'power');
  }
  // lostShare 0.2 by deadBy equals dropoutHazard -ln(0.8) / deadBy
  const o = { controlDead: 0.4, morePer100: -15, accrual: 1, duration: 4 };
  close(P.survivalN({ ...o, lostShare: 0.2 }).nExact, P.survivalN({ ...o, dropoutHazard: -Math.log(0.8) / 4 }).nExact, 1e-12, 'lostShare');
  // loss and staggered entry each raise n; the events do not change
  const base = P.survivalN({ ...o, accrual: 0 }), stag = P.survivalN(o), lost = P.survivalN({ ...o, dropoutHazard: 0.1 });
  assert.ok(stag.n > base.n && lost.n > stag.n); assert.equal(lost.events, base.events);
  // power at the planned n reaches the target, and survivalPower agrees with survivalN's deaths
  const s = P.survivalN({ ...o, dropoutHazard: 0.1 });
  close(P.survivalPower({ ...o, dropoutHazard: 0.1, nControl: s.nControl, nTreated: s.nTreated }).power, s.power, 1e-12, 'power at n');
  assert.ok(s.power >= 0.8);
  assert.ok(P.survivalN({ ...o, dropoutHazard: 0.1, lostShare: 0.1 }).why === 'dropout');
  assert.ok(P.survivalN({ ...o, accrual: 5 }).why === 'times');
  // deliberate error: treating loss as deaths (seen chance without the eta / (l + eta) split) gives a smaller n, outside 1e-6
  const lc = -Math.log(0.6) / 4, eta = 0.1, psi = (l) => 1 - (Math.exp(-l * 3) - Math.exp(-l * 4)) / l; // loss ignored
  const wrong = s.eventsExact * 2 / (psi(lc) + psi(lc * s.hazardRatio));
  assert.ok(rel(wrong, s.nExact) > 1e-3, 'ignoring loss must be detected');
});

test('catalogue 26.1 additions: identities and deliberate errors', async () => {
  // partial correlation with q = 0 is the Pearson calculation; q shifts n by q
  close(P.partialCorPower({ r: 0.3, n: 50, q: 0 }).power, P.corPower({ r: 0.3, n: 50 }).power, 1e-15, 'q = 0');
  assert.equal(P.partialCorN({ r: 0.3, q: 4 }).n, P.corN({ r: 0.3 }).n + 4);
  // two variances: ratio 1 gives power = alpha (exact test); the n reaches the power, n - 1 does not
  close(P.varianceRatioPower({ ratio: 1, n1: 15, n2: 22 }).power, 0.05, 1e-9, 'size');
  const v = P.varianceRatioN({ ratio: 2.5, allocation: 1.5 });
  assert.ok(v.power >= 0.8 && P.varianceRatioPower({ ratio: 2.5, n1: v.n1 - 1, n2: Math.ceil(1.5 * (v.n1 - 1) - 1e-9) }).power < 0.8);
  // symmetry: ratio rho with (n1, n2) equals 1 / rho with (n2, n1)
  close(P.varianceRatioPower({ ratio: 0.4, n1: 10, n2: 25 }).power, P.varianceRatioPower({ ratio: 2.5, n1: 25, n2: 10 }).power, 1e-12, 'symmetry');
  // kappa: sides 2 two-tail form equals the noncentral chi-squared tail of tally_dist (lambda inside its guard)
  const k = { kappa0: 0.4, kappa1: 0.6, prevalence: 0.3, sides: 2 }, S = (() => { const p = 0.3, P3 = (x) => [p * p + p * (1 - p) * x, 2 * p * (1 - p) * (1 - x), (1 - p) ** 2 + p * (1 - p) * x];
    const a = P3(0.4), b = P3(0.6); return a.reduce((t, x, i) => t + (b[i] - x) ** 2 / x, 0); })();
  const D = await loadDist();
  close(P.kappaPower({ ...k, n: 120 }).power, D.ncchi2_sf(D.chi2_isf(0.05, 1), 1, 120 * S), 1e-9, 'kappa two-sided = noncentral chi-squared');
  // deliberate error: P2 = p (1 - p)(1 - kappa) (missing the 2) changes n beyond 1 %
  const p = 0.3, Pw = (x) => [p * p + p * (1 - p) * x, p * (1 - p) * (1 - x), (1 - p) ** 2 + p * (1 - p) * x];
  const Sw = Pw(0.4).reduce((t, x, i) => t + (Pw(0.6)[i] - x) ** 2 / x, 0);
  assert.ok(Math.abs(S / Sw - 1) > 0.01, 'the outcome chances must be checked');
  // factorial: one factor equals the one-way ANOVA calculation (lambda = f^2 N, df2 = N - k)
  const a = P.anovaPower({ k: 4, n: 12, f: 0.3 }), f = P.factorialPower({ levels: [4], term: [0], f: 0.3, n: 12 });
  close(f.power, a.power, 1e-12, 'one factor = ANOVA');
  assert.equal(P.factorialPower({ levels: [2, 3], term: [0, 0], f: 0.2, n: 5 }).why, 'term');
  // deliberate error: lambda = f^2 (df1 + df2 + 1) (the regression convention) differs from f^2 N beyond 1e-3 at small N
  const r = P.factorialPower({ levels: [2, 3], term: [0, 1], f: 0.25, n: 4 });
  assert.ok(rel(P.fPower({ df1: 2, df2: 18, lambda: 0.0625 * 21 }).power, r.power) > 1e-3);
  // Spearman's n exceeds Pearson's (variance factor 1 + r^2 / 2); Poisson: allocation and exposure enter as stated
  assert.ok(P.spearmanN({ r: 0.4 }).n > P.corN({ r: 0.4 }).n);
  close(P.poissonRatesPower({ rate1: 1, rate2: 2, n: 20, exposure: 2 }).power, P.poissonRatesPower({ rate1: 2, rate2: 4, n: 20 }).power, 1e-15, 'exposure');
  for (const [fn, o] of [['spearmanPower', { r: 1, n: 20 }], ['varianceRatioPower', { ratio: -1, n: 9 }], ['poissonRatesN', { rate1: 1, rate2: 1 }],
    ['kappaN', { kappa1: 0.5, prevalence: 1 }], ['factorialN', { levels: [1, 2], f: 0.2 }], [ 'poissonRatesPower', null ]]) assert.ok(P[fn](o).why, fn);
});

test('approximations are labelled and assumptions returned (statistics manager, 19 November)', () => {
  assert.equal(P.corPower({ r: 0.3, n: 50 }).method, 'fisher_z_approx');
  assert.equal(P.corN({ r: 0.3 }).method, 'fisher_z_approx');
  assert.equal(P.partialCorN({ r: 0.3, q: 1 }).method, 'fisher_z_approx');
  assert.equal(P.spearmanPower({ r: 0.3, n: 50 }).method, 'fisher_z_bonett_wright_approx');
  assert.equal(P.propPower({ p1: 0.3, p2: 0.5, n: 40 }).method, 'pooled_z_normal_approx');
  assert.equal(P.propN({ p1: 0.3, p2: 0.5 }).method, 'pooled_z_normal_approx');
  const ne = ['normal_errors', 'equal_variances'];
  assert.deepEqual(P.interactionPower({ difference: 2, sd: 3, n: 10 }).assumes, ne);
  assert.deepEqual(P.interactionN({ difference: 2, sd: 3 }).assumes, ne);
  assert.deepEqual(P.regressionPower({ n: 60, p: 4, u: 4, r2: 0.25 }).assumes, [...ne, 'fixed_predictors']);
  assert.deepEqual(P.regressionN({ p: 3, u: 3, r2: 0.2 }).assumes, [...ne, 'fixed_predictors']);
  assert.deepEqual(P.tostPower({ design: 'parallel', diff: 0, margin: 5, sd: 10, n: 40 }).assumes, ['normal_data', 'equal_variances']);
  assert.deepEqual(P.tostPower({ design: 'crossover', ratio: 0.95, cv: 0.25, n: 20 }).assumes, ['log_normal_data', 'equal_variances', 'no_carryover']);
  assert.deepEqual(P.tostN({ design: 'paired', diff: 0, margin: 3, sd: 6 }).assumes, ['normal_data']);
  assert.equal(P.eachControlN({ d: [1, 1] }).assumes, undefined);
});

test('science review round 1 fixes: duration or deadBy alone switch the follow-up model on; kappa below 0 refused', () => {
  const o = { controlDead: 0.3, morePer100: -10, duration: 5, deadBy: 2 };
  close(P.survivalN(o).nExact, P.survivalN({ ...o, dropoutHazard: 0 }).nExact, 1e-15, 'survivalN deadBy');
  close(P.survivalPower({ ...o, n: 100 }).power, P.survivalPower({ ...o, n: 100, dropoutHazard: 0 }).power, 1e-15, 'survivalPower deadBy');
  assert.equal(P.survivalN({ controlDead: 0.3, morePer100: -10, deadBy: 2 }).why, 'times'); // duration required
  close(P.survivalN({ controlDead: 0.3, morePer100: -10, duration: 5 }).nExact, P.survivalN({ controlDead: 0.3, morePer100: -10 }).nExact, 1e-12, 'duration alone = all followed');
  assert.equal(P.kappaN({ kappa0: -0.5, kappa1: 0.2, prevalence: 0.3 }).why, 'effect');
});
