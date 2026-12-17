// The "earlier numbers" conversions (docs/design/2026-11-10 Earlier numbers step, sections 2 and 5) against
// reference values from SciPy (tests/refs-earlier.json, made by val/make_refs_earlier.py).
// Each conversion is written here exactly as the draft states it, on top of the engine's own normal, t and
// chi-squared functions (source/web/stats.js), so every reference value is reached by a second, independent route.
// These functions are not in Tally yet: when the step is built, the build's functions replace the ones below
// and must pass the same cases.
// Run from tally/:  node --test tests/earlier.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(here, '..', 'source', 'web', 'stats.js'), 'utf8'), ctx);
const S = ctx.Stats;

/* The lower-tail quantile of chi-squared, by bisection on the engine's upper-tail function. */
function chi2Inv(p, df) {
  let lo = 0, hi = Math.max(10, df * 10);
  while (S.chi2Sf(hi, df) > 1 - p) hi *= 2;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (1 - S.chi2Sf(mid, df) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

const E = {
  sdFromSe: ({ se, n }) => se * Math.sqrt(n),
  sdFromCi95: ({ lower, upper, n }) => Math.sqrt(n) * (upper - lower) / (2 * S.tInv(0.975, n - 1)),
  sdWanQuartiles: ({ q1, q3, n }) => (q3 - q1) / (2 * S.normInv((0.75 * n - 0.125) / (n + 0.25))),
  sdWanRange: ({ min, max, n }) => (max - min) / (2 * S.normInv((n - 0.375) / (n + 0.25))),
  meanLuoQuartiles: ({ q1, median, q3, n }) => { const w = 0.7 + 0.39 / n; return w * (q1 + q3) / 2 + (1 - w) * median; },
  meanLuoRange: ({ min, median, max, n }) => { const w = 4 / (4 + Math.pow(n, 0.75)); return w * (min + max) / 2 + (1 - w) * median; },
  sdRough: ({ lowest, highest }) => (highest - lowest) / 4,
  sdUpper80: ({ sd, df }) => sd * Math.sqrt(df / chi2Inv(0.20, df)),
  sdPooled: ({ ns, sds }) => {
    const df = ns.reduce((a, n) => a + n - 1, 0);
    return { sd: Math.sqrt(ns.reduce((a, n, i) => a + (n - 1) * sds[i] * sds[i], 0) / df), df };
  },
  corrInterval95: ({ r, n }) => {
    const z = Math.atanh(r), h = S.normInv(0.975) / Math.sqrt(n - 3);
    return { lower: Math.tanh(z - h), upper: Math.tanh(z + h) };
  },
};

const refs = JSON.parse(fs.readFileSync(path.join(here, 'refs-earlier.json'), 'utf8'));
const close = (got, want) => Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + 1e-8 * Math.abs(want);

for (const fn of Object.keys(E)) {
  test(`earlier numbers: ${fn} agrees with SciPy`, () => {
    const cases = refs.cases.filter(c => c.fn === fn);
    assert.ok(cases.length >= 3, `too few reference cases for ${fn}`);
    for (const c of cases) {
      const got = E[fn](c.args);
      if (typeof c.expect === 'number') assert.ok(close(got, c.expect), `${fn} ${JSON.stringify(c.args)}: ${got} vs ${c.expect}`);
      else for (const k of Object.keys(c.expect)) assert.ok(close(got[k], c.expect[k]), `${fn}.${k} ${JSON.stringify(c.args)}: ${got[k]} vs ${c.expect[k]}`);
    }
  });
}

test('earlier numbers: every reference case has a conversion here', () => {
  for (const c of refs.cases) assert.ok(E[c.fn], `no conversion for ${c.fn}`);
});

test('earlier numbers: the factors quoted in the draft', () => {
  const f = k => E.sdUpper80({ sd: 1, df: k });
  assert.equal(f(9).toFixed(2), '1.29');
  assert.equal(f(18).toFixed(2), '1.18');
  assert.equal(f(29).toFixed(2), '1.14');
  assert.equal(f(8).toFixed(2), '1.32');
  const i = E.corrInterval95({ r: 0.85, n: 20 });
  assert.equal(i.lower.toFixed(2), '0.65');
  assert.equal(i.upper.toFixed(2), '0.94');
});
