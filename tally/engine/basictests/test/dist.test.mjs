// S0: the distribution functions basictests uses (normal, t, F, chi-square: cdf, sf, quantile), against SciPy.
// Run: node --test engine/basictests/test/dist.test.mjs. Reference: dist_reference.json (make_dist_reference.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';

const ref = JSON.parse(readFileSync(new URL('dist_reference.json', import.meta.url), 'utf8'));
const B = await load();
for (const c of ref.cases) {
  test(`${c.fn}(${c.args.join(', ')})`, () => {
    const got = B[c.fn](...c.args);
    assert.ok(Math.abs(got - c.want) <= 1e-12 * Math.abs(c.want) + 1e-300, `got ${got}, want ${c.want}`);
  });
}
