// statsmodels cross-check for tally/engine/power (two Poisson rates). References: statsmodels_reference.json, made by make_statsmodels_reference.py.
// (statsmodels 0.15.0). Each case states its relative tolerance and source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const ref = JSON.parse(readFileSync(new URL('statsmodels_reference.json', import.meta.url), 'utf8'));
const P = await loadPower();
for (const c of ref.cases) {
  test(`statsmodels ${c.id}`, c.todo ? { todo: c.todo } : {}, () => {
    const out = P[c.fn](...c.args);
    const bad = [];
    for (const [k, want] of Object.entries(c.expect)) {
      const got = out[k];
      if (typeof got !== 'number' || Math.abs(got - want) > c.tol * Math.max(Math.abs(want), 1e-12)) bad.push(`${k}: got ${got}, want ${want}`);
    }
    assert.deepEqual(bad, [], c.source);
  });
}
