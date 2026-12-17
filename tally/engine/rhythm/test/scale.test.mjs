// Wrong numbers found by the review of 25 Nov 2026 (docs/jobs/circadian-core/REVIEW.md rows 2
// and 3): the cosinor on very small or very large values, and on values that sit on a large
// offset. The reference is the same data at an ordinary size (which the R reference tests cover):
// multiplying every value by k must multiply mesor, amplitude, standard errors and limits by k
// and leave F, p, r2, the acrophase and its limits where they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCosinor, ellipseLimits } from '../cosinor.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('../../../docs/jobs/circadian-core/refs-circadian-core.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const cosinor = createCosinor({ la, dist: await loadDist() });
const units = n => Array.from({ length: n }, (_, i) => 'u' + i);
const cases = ['cos-balanced', 'cos-unbalanced', 'cos-replicates'].map(id => refs.cosinor.find(c => c.id === id));
const run = (c, y) => cosinor(c.t, y, { period: c.period, alpha: c.alpha, unit: units(c.t.length) });

function near(got, want, label, tol = 1e-9) {
  assert.ok(Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${label}: got ${got}, expected ${want}`);
}
function nearTime(got, want, period, label, tol = 1e-8) {
  assert.ok(Number.isFinite(got) && got >= 0 && got < period, label + ': got ' + got);
  let d = Math.abs(got - want) % period; d = Math.min(d, period - d);
  assert.ok(d <= tol * period, `${label}: got ${got}, expected ${want}`);
}
// no NaN and no Infinity anywhere in a result
function allFinite(v, path) {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' is ' + v);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) allFinite(x, path + '.' + k);
}

const SCALES = [1e-300, 1e-200, 1e-150, 1e-80, 1e80, 1e150, 1e154, 1e155, 1e300];

test('review row 2: values times 1e-300 to 1e300 give the same F, p and limits (scaled), never NaN or Infinity', () => {
  for (const c of cases) {
    const a = run(c, c.y);
    assert.ok(a.limits && a.p < c.alpha, c.id + ': the ordinary-size case has limits');
    for (const k of SCALES) {
      const label = c.id + ' x' + k + ' ';
      const b = run(c, c.y.map(v => v * k));
      allFinite(b, label + 'result');
      near(b.F, a.F, label + 'F'); near(b.p, a.p, label + 'p'); near(b.r2, a.r2, label + 'r2'); assert.equal(b.df2, a.df2);
      near(b.mesor, a.mesor * k, label + 'mesor'); near(b.amplitude, a.amplitude * k, label + 'amplitude');
      near(b.beta, a.beta * k, label + 'beta'); near(b.gamma, a.gamma * k, label + 'gamma');
      nearTime(b.acrophase, a.acrophase, c.period, label + 'acrophase', 1e-9);
      near(b.se.mesor, a.se.mesor * k, label + 'se mesor'); near(b.se.beta, a.se.beta * k, label + 'se beta'); near(b.se.gamma, a.se.gamma * k, label + 'se gamma');
      near(b.sigma, a.sigma * k, label + 'sigma');
      near(b.mesorLower, a.mesorLower * k, label + 'mesor lower'); near(b.mesorUpper, a.mesorUpper * k, label + 'mesor upper');
      assert.ok(b.limits, label + 'limits are given (p = ' + b.p + ')');
      assert.ok(!b.warnings.includes('no_amplitude_or_acrophase_limits_p_at_or_above_alpha'), label + 'no false warning');
      near(b.limits.amplitudeLower, a.limits.amplitudeLower * k, label + 'amplitude lower', 1e-8);
      near(b.limits.amplitudeUpper, a.limits.amplitudeUpper * k, label + 'amplitude upper', 1e-8);
      nearTime(b.limits.acrophaseLower, a.limits.acrophaseLower, c.period, label + 'acrophase lower');
      nearTime(b.limits.acrophaseUpper, a.limits.acrophaseUpper, c.period, label + 'acrophase upper');
      // the sums of squares are the square of the scale: a number when it can be written as one,
      // otherwise null with a named warning (never 0, Infinity or NaN)
      for (const [name, want] of [['rss', a.rss * k * k], ['mss', a.mss * k * k]]) {
        if (Number.isFinite(want) && want > 1e-300) near(b[name], want, label + name);
        else {
          assert.equal(b[name], null, label + name + ' cannot be written as a number');
          assert.ok(b.warnings.includes('sum_of_squares_outside_the_number_range'), label + 'warning');
        }
      }
    }
  }
});

test('review row 2: the ellipse limits do not depend on the size of the numbers', () => {
  const args = [1.7, -0.9, 6.2, 0.8, 5.1, 3.3], base = ellipseLimits(...args, 24);
  assert.ok(base);
  for (const k of [1e-150, 1e-80, 1e80, 1e150]) {
    // b times k; S unchanged; c times k^2 (written as two steps so it stays a number)
    const r = ellipseLimits(args[0] * k, args[1] * k, args[2], args[3], args[4], args[5] * k * k, 24);
    assert.ok(r, 'x' + k + ': limits');
    near(r.amplitudeLower, base.amplitudeLower * k, 'x' + k + ' lower', 1e-10); near(r.amplitudeUpper, base.amplitudeUpper * k, 'x' + k + ' upper', 1e-10);
    nearTime(r.acrophaseLower, base.acrophaseLower, 24, 'x' + k + ' acrophase lower', 1e-10); nearTime(r.acrophaseUpper, base.acrophaseUpper, 24, 'x' + k + ' acrophase upper', 1e-10);
  }
  for (const k of [1e-100, 1e100]) {
    // S times k; c times k: the same ellipse
    const r = ellipseLimits(args[0], args[1], args[2] * k, args[3] * k, args[4] * k, args[5] * k, 24);
    assert.ok(r, 'S x' + k + ': limits');
    near(r.amplitudeLower, base.amplitudeLower, 'S x' + k + ' lower', 1e-10); near(r.amplitudeUpper, base.amplitudeUpper, 'S x' + k + ' upper', 1e-10);
  }
});

test('review row 2: a rhythm far too weak to see next to huge values is still an honest result, no NaN', () => {
  const t = [0, 3, 6, 9, 12, 15, 18, 21];
  for (const k of [1e-300, 1e155, 1e300]) {
    const r = cosinor(t, [1, 1.1, 0.9, 1.05, 1, 0.95, 1.02, 0.97].map(v => v * k), { unit: units(8) });
    allFinite(r, 'x' + k);
    assert.ok(r.p > 0 && r.p <= 1 && r.F >= 0);
  }
});

test('review row 3: values on a large offset give the F, p, amplitude and limits of the same values with the offset taken away', () => {
  for (const c of cases) for (const off of [1e8, 1e12, 1e14, -1e13, 1e15]) {
    const label = c.id + ' offset ' + off + ' ';
    const shifted = c.y.map(v => v + off), back = shifted.map(v => v - off); // back is exact: the reference data
    const a = run(c, back), b = run(c, shifted);
    allFinite(b, label + 'result');
    near(b.F, a.F, label + 'F'); near(b.p, a.p, label + 'p'); near(b.rss, a.rss, label + 'rss'); near(b.mss, a.mss, label + 'mss'); near(b.sigma, a.sigma, label + 'sigma');
    near(b.r2, a.r2, label + 'r2');
    near(b.amplitude, a.amplitude, label + 'amplitude'); near(b.beta, a.beta, label + 'beta'); near(b.gamma, a.gamma, label + 'gamma');
    nearTime(b.acrophase, a.acrophase, c.period, label + 'acrophase', 1e-9);
    near(b.se.mesor, a.se.mesor, label + 'se mesor'); near(b.se.beta, a.se.beta, label + 'se beta'); near(b.se.gamma, a.se.gamma, label + 'se gamma');
    // the mesor carries the offset, to the last digit a number of that size has
    near(b.mesor, a.mesor + off, label + 'mesor', 1e-15);
    near(b.mesorLower, a.mesorLower + off, label + 'mesor lower', 1e-15); near(b.mesorUpper, a.mesorUpper + off, label + 'mesor upper', 1e-15);
    assert.equal(b.limits === null, a.limits === null, label + 'limits given or not');
    if (a.limits) {
      near(b.limits.amplitudeLower, a.limits.amplitudeLower, label + 'amplitude lower', 1e-8); near(b.limits.amplitudeUpper, a.limits.amplitudeUpper, label + 'amplitude upper', 1e-8);
      nearTime(b.limits.acrophaseLower, a.limits.acrophaseLower, c.period, label + 'acrophase lower'); nearTime(b.limits.acrophaseUpper, a.limits.acrophaseUpper, c.period, label + 'acrophase upper');
    }
    assert.deepEqual(b.warnings, a.warnings, label + 'warnings');
  }
});
