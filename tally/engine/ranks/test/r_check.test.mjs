// R cross-check for tally/engine/ranks. References: r_reference.json, made by make_r_reference.R
// (R 4.6.2; coin 1.4.6, exactRankTests 0.8.37, clinfun 1.1.6, HardyWeinberg 1.7.9). Tolerances are in each case (relative).
// Two-sided P is twice the smaller one-sided tail (Tally's rule), built from R's one-sided exact P values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const ref = JSON.parse(readFileSync(new URL('r_reference.json', import.meta.url), 'utf8'));
const R = await load();
const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const close = (got, want, tol) => typeof got === 'number' && (got === want || Math.abs(got - want) <= tol * Math.max(Math.abs(want), 1e-12));

for (const c of ref.cases) {
  test(`R ${c.id}`, () => {
    const opts = Array.isArray(c.options) ? {} : c.options;
    const out = c.fn === 'hardyWeinberg' ? R.hardyWeinberg(...c.args) : R[c.fn](...c.args, opts);
    const bad = [];
    for (const [k, want] of Object.entries(c.expect)) {
      const got = get(out, k);
      if (c.tol === 'mc') { // Monte Carlo: statistic exact; each tail within 5 standard errors (two-sided is doubled)
        const f = k === 'p' ? 2 : 1, q = Math.min(1, want / f), B = out.B;
        if (typeof got !== 'number' || !(B > 0) || (k === 'statistic' ? got !== want : Math.abs(got - want) > f * (5 * Math.sqrt(q * (1 - q) / B) + 2 / B))) bad.push(`${k}: got ${got}, want ${want} (Monte Carlo)`);
      } else if (!close(got, want, c.tol)) bad.push(`${k}: got ${got}, want ${want}`);
    }
    assert.deepEqual(bad, [], c.source);
  });
}
