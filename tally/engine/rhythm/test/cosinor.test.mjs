// The single-component cosinor against R 4.3.3 (stats::lm; the ellipse limits computed in R from
// the lm output, each by algebra and by a search round the ellipse): numbers only, from
// docs/jobs/circadian-core/refs-circadian-core.json, made by refs-circadian-core.R beside it.
// Tolerances (relative unless said): estimates, standard errors, F, p, sums of squares 1e-9;
// limits 1e-8 (acrophase limits: 1e-8 of one period, absolute). The near-perfect case
// (residual 1e-12 of the total sum of squares) is held to 1e-4 for everything that is made from
// the residual sum of squares, because that sum has only about 4 digits left in any program.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createCosinor, ellipseLimits, fUpperQuantile2 } from '../cosinor.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('../../../docs/jobs/circadian-core/refs-circadian-core.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const cosinor = createCosinor({ la, dist }), lm = createLm({ la, dist });
const units = n => Array.from({ length: n }, (_, i) => 'u' + i);
const run = (c, extra = {}) => cosinor(c.t, c.y, { period: c.period, alpha: c.alpha, unit: units(c.t.length), ...extra });
const C = Object.fromEntries(refs.cosinor.map(c => [c.id, c]));

let compared = 0;
function near(got, want, label, tol = 1e-9) {
  assert.ok(Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want) + 1e-300, `${label}: got ${got}, expected ${want}`);
  compared += 1;
}
// two times of the cycle, compared round the circle
function nearTime(got, want, period, label, tol = 1e-8) {
  assert.ok(Number.isFinite(got) && got >= 0 && got < period, label + ': got ' + got);
  let d = Math.abs(got - want) % period; d = Math.min(d, period - d);
  assert.ok(d <= tol * period, `${label}: got ${got}, expected ${want}`);
  compared += 1;
}

test('reference file: at least 8 cosinor cases of the kinds the brief names', () => {
  assert.ok(refs.cosinor.length >= 8);
  for (const id of ['cos-balanced', 'cos-unbalanced', 'cos-replicates', 'cos-period-27.5', 'cos-no-rhythm', 'cos-near-perfect', 'cos-huge', 'cos-tiny', 'cos-4-points']) assert.ok(C[id], id);
});

for (const c of refs.cosinor) {
  test('R reference: ' + c.id + ' (' + c.note + ')', () => {
    const r = run(c), e = c.expect, loose = c.id === 'cos-near-perfect' ? 1e-4 : 1e-9;
    assert.equal(r.n, e.n); assert.equal(r.units, e.n); assert.equal(r.df1, e.df1); assert.equal(r.df2, e.df2);
    near(r.mesor, e.mesor, 'mesor'); near(r.beta, e.beta, 'beta'); near(r.gamma, e.gamma, 'gamma');
    near(r.amplitude, e.amplitude, 'amplitude'); nearTime(r.acrophase, e.acrophase, c.period, 'acrophase', 1e-9);
    near(r.se.mesor, e.se[0], 'se mesor', loose); near(r.se.beta, e.se[1], 'se beta', loose); near(r.se.gamma, e.se[2], 'se gamma', loose);
    near(r.F, e.F, 'F', loose); near(r.p, e.p, 'p', c.id === 'cos-near-perfect' ? 1e-2 : 1e-9);
    near(r.rss, e.rss, 'rss', loose); near(r.mss, e.mss, 'mss'); near(r.sigma, e.sigma, 'sigma', loose); near(r.r2, e.r2, 'r2');
    near(r.mesorLower, e.mesorLower, 'mesor lower'); near(r.mesorUpper, e.mesorUpper, 'mesor upper');
    if (e.limits === null) {
      assert.ok(e.p >= c.alpha);
      assert.equal(r.limits, null, 'no limits when p is at or above alpha');
      assert.ok(r.warnings.includes('no_amplitude_or_acrophase_limits_p_at_or_above_alpha'));
    } else {
      assert.ok(r.limits, 'limits expected');
      const lt = c.id === 'cos-near-perfect' ? 1e-7 : 1e-8;
      near(r.limits.amplitudeLower, e.limits.amplitudeLower, 'amplitude lower', lt);
      near(r.limits.amplitudeUpper, e.limits.amplitudeUpper, 'amplitude upper', lt);
      nearTime(r.limits.acrophaseLower, e.limits.acrophaseLower, c.period, 'acrophase lower');
      nearTime(r.limits.acrophaseUpper, e.limits.acrophaseUpper, c.period, 'acrophase upper');
      assert.ok(Math.abs(r.limits.acrophaseBelow - e.limits.acrophaseBelow) <= 1e-8 * c.period, 'acrophase below');
      assert.ok(Math.abs(r.limits.acrophaseAbove - e.limits.acrophaseAbove) <= 1e-8 * c.period, 'acrophase above');
      compared += 2;
      assert.ok(!r.warnings.includes('no_amplitude_or_acrophase_limits_p_at_or_above_alpha'));
      assert.ok(r.limits.amplitudeLower > 0 && r.limits.amplitudeLower < r.amplitude && r.amplitude < r.limits.amplitudeUpper);
      assert.ok(r.limits.acrophaseBelow > 0 && r.limits.acrophaseAbove > 0 && r.limits.acrophaseBelow < c.period / 4 + 1e-9 && r.limits.acrophaseAbove < c.period / 4 + 1e-9);
    }
  });
}

test('rule: the F and p are the overall F of the linear model', () => {
  for (const c of refs.cosinor) {
    const w = 2 * Math.PI / c.period;
    const fit = lm.fit({ response: 'y', terms: ['c', 's'] }, { y: c.y, c: c.t.map(v => Math.cos(w * v)), s: c.t.map(v => Math.sin(w * v)) });
    const a = lm.anova(fit, { type: 1 });
    const F = (a.rows[0].ss + a.rows[1].ss) / 2 / a.residual.ms;
    const r = run(c), tol = c.id === 'cos-near-perfect' ? 1e-4 : 1e-9;
    near(r.F, F, c.id + ' F', tol);
    near(r.p, dist.fSf(F, 2, a.residual.df), c.id + ' p', c.id === 'cos-near-perfect' ? 1e-2 : 1e-9);
    // on (2, d) degrees of freedom the F tail is (1 + 2F/d)^(-d/2) exactly
    near(r.p, Math.pow(1 + 2 * r.F / r.df2, -r.df2 / 2), c.id + ' p closed form', 1e-9);
    near(dist.fSf(fUpperQuantile2(c.alpha, r.df2), 2, r.df2), c.alpha, c.id + ' F quantile', 1e-10);
  }
});

test('rule: shifting every time by s hours shifts the acrophase and its limits by s; nothing else moves', () => {
  for (const c of refs.cosinor) for (const s of [3.25, -7, 100.5]) {
    const a = run(c), b = cosinor(c.t.map(v => v + s), c.y, { period: c.period, alpha: c.alpha, unit: units(c.t.length) });
    const shifted = v => (((v + s) % c.period) + c.period) % c.period;
    const tol = c.id === 'cos-near-perfect' ? 1e-4 : 1e-7;
    nearTime(b.acrophase, shifted(a.acrophase), c.period, c.id + ' acrophase', 1e-9);
    near(b.mesor, a.mesor, c.id + ' mesor'); near(b.amplitude, a.amplitude, c.id + ' amplitude', 1e-9);
    near(b.F, a.F, c.id + ' F', tol); near(b.p, a.p, c.id + ' p', c.id === 'cos-near-perfect' ? 1e-2 : 1e-7);
    assert.equal(b.limits === null, a.limits === null);
    if (a.limits) {
      near(b.limits.amplitudeLower, a.limits.amplitudeLower, c.id + ' amplitude lower', 1e-7);
      near(b.limits.amplitudeUpper, a.limits.amplitudeUpper, c.id + ' amplitude upper', 1e-7);
      nearTime(b.limits.acrophaseLower, shifted(a.limits.acrophaseLower), c.period, c.id + ' acrophase lower', 1e-7);
      nearTime(b.limits.acrophaseUpper, shifted(a.limits.acrophaseUpper), c.period, c.id + ' acrophase upper', 1e-7);
    }
  }
});

test('rule: multiplying y by k multiplies mesor, amplitude and their limits by k; F, p and acrophase stay', () => {
  for (const c of refs.cosinor) for (const k of [1000, 0.001, -2]) {
    const a = run(c), b = cosinor(c.t, c.y.map(v => v * k), { period: c.period, alpha: c.alpha, unit: units(c.t.length) });
    const tol = c.id === 'cos-near-perfect' ? 1e-4 : 1e-7;
    near(b.mesor, a.mesor * k, c.id + ' mesor'); near(b.amplitude, a.amplitude * Math.abs(k), c.id + ' amplitude');
    near(b.F, a.F, c.id + ' F', tol); near(b.p, a.p, c.id + ' p', c.id === 'cos-near-perfect' ? 1e-2 : 1e-7);
    // a negative k turns the curve over: the peak moves half a period
    nearTime(b.acrophase, k > 0 ? a.acrophase : (a.acrophase + c.period / 2) % c.period, c.period, c.id + ' acrophase', 1e-9);
    if (a.limits) {
      near(b.limits.amplitudeLower, a.limits.amplitudeLower * Math.abs(k), c.id + ' amplitude lower', 1e-7);
      near(b.limits.amplitudeUpper, a.limits.amplitudeUpper * Math.abs(k), c.id + ' amplitude upper', 1e-7);
      assert.ok(Math.abs(b.limits.acrophaseBelow - a.limits.acrophaseBelow) <= 1e-7 * c.period);
      assert.ok(Math.abs(b.limits.acrophaseAbove - a.limits.acrophaseAbove) <= 1e-7 * c.period);
    }
  }
});

test('rule: adding a constant to y moves only the mesor', () => {
  const c = C['cos-unbalanced'], a = run(c), b = cosinor(c.t, c.y.map(v => v + 1000), { period: c.period, unit: units(c.t.length) });
  near(b.mesor, a.mesor + 1000, 'mesor'); near(b.amplitude, a.amplitude, 'amplitude', 1e-9); near(b.F, a.F, 'F', 1e-8);
  nearTime(b.acrophase, a.acrophase, c.period, 'acrophase', 1e-9);
});

test('rule: limits exist exactly when p is below alpha, and widen as alpha falls', () => {
  const c = C['cos-unbalanced'], r = run(c);
  assert.equal(run(c, { alpha: r.p }).limits, null, 'alpha equal to p: none');
  assert.equal(run(c, { alpha: r.p * 0.999 }).limits, null, 'alpha below p: none');
  const edge = run(c, { alpha: r.p * 1.000001 });
  assert.ok(edge.limits, 'alpha just above p: limits');
  assert.ok(edge.limits.amplitudeLower < 0.01 * r.amplitude, 'the ellipse nearly reaches the origin');
  assert.ok(edge.limits.acrophaseBelow > 0.2 * c.period && edge.limits.acrophaseAbove > 0.2 * c.period);
  let last = null;
  for (const alpha of [0.2, 0.1, 0.05, 0.01, 0.001]) {
    const l = run(c, { alpha }).limits;
    if (last) assert.ok(l.amplitudeLower < last.amplitudeLower && l.amplitudeUpper > last.amplitudeUpper && l.acrophaseBelow > last.acrophaseBelow && l.acrophaseAbove > last.acrophaseAbove);
    last = l;
  }
});

test('rule: on equally spaced times the ellipse is a circle (Nelson 1979 eq. 17): A -/+ radius, acrophase -/+ asin(radius / A)', () => {
  const c = C['cos-balanced'], r = run(c), radius = Math.sqrt((4 / r.n) * r.sigma * r.sigma * fUpperQuantile2(0.05, r.df2));
  near(r.limits.amplitudeLower, r.amplitude - radius, 'lower', 1e-9); near(r.limits.amplitudeUpper, r.amplitude + radius, 'upper', 1e-9);
  const half = Math.asin(radius / r.amplitude) * c.period / (2 * Math.PI);
  near(r.limits.acrophaseBelow, half, 'below', 1e-9); near(r.limits.acrophaseAbove, half, 'above', 1e-9);
});

test('ellipseLimits: a long thin ellipse seen end on and side on, and one that covers the origin', () => {
  // (b1 - 10)^2 / 4 + b2^2 / 0.01 = 1: nearest 8, farthest 12 along the axis
  let l = ellipseLimits(10, 0, 1 / 4, 0, 1 / 0.01, 1, 24);
  near(l.amplitudeLower, 8, 'end on lower', 1e-12); near(l.amplitudeUpper, 12, 'end on upper', 1e-12);
  near(l.acrophaseBelow, l.acrophaseAbove, 'symmetric', 1e-12);
  // tangent from the origin: slope m with 96 m^2 = 0.01 (1 + ...): solved directly, m^2 = 0.01 / (100 - 4)
  near(Math.tan(l.acrophaseAbove * 2 * Math.PI / 24), Math.sqrt(0.01 / 96), 'tangent slope', 1e-10);
  // b1^2 / 0.01 + (b2 - 10)^2 / 4 = 1 seen from the origin, and a wide one: farthest points are off the axis
  l = ellipseLimits(1, 0, 1 / 0.01, 0, 1 / 25, 1, 24);
  near(l.amplitudeLower, 0.9, 'side on lower', 1e-12);
  // farthest point of x = 1 + 0.1 cos, y = 5 sin: maximise (1 + 0.1 c)^2 + 25 (1 - c^2): c = 0.1 / 24.99
  const cc = 0.1 / 24.99; near(l.amplitudeUpper, Math.sqrt((1 + 0.1 * cc) ** 2 + 25 * (1 - cc * cc)), 'side on upper', 1e-12);
  assert.equal(ellipseLimits(1, 1, 1, 0, 1, 2.5, 24), null);
  assert.equal(ellipseLimits(1, 1, 1, 0, 1, 2, 24), null, 'the origin on the ellipse counts as covered');
});

test('counted: values compared', () => { assert.ok(compared > 400, 'compared ' + compared); console.log('cosinor values compared: ' + compared); });
