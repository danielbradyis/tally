// R cross-check for tally/engine/power. References: r_check.json, made by make_r_check.R
// (R 4.6.2; pwr 1.3.0, PowerTOST 1.5.7, gsDesign 3.11.0). Each case states its relative tolerance and source.
// Lachin-Foulkes cases name their scale: the paper's difference (base R re-computation) or the log hazard ratio (gsDesign::nSurv).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const ref = JSON.parse(readFileSync(new URL('r_check.json', import.meta.url), 'utf8'));
const P = await loadPower();
for (const c of ref.cases) {
  test(`R ${c.id}`, c.todo ? { todo: c.todo } : {}, () => {
    const out = P[c.fn](...c.args);
    const bad = [];
    for (const [k, want] of Object.entries(c.expect)) {
      const got = out[k];
      if (typeof got !== 'number' || Math.abs(got - want) > c.tol * Math.max(Math.abs(want), 1e-12)) bad.push(`${k}: got ${got}, want ${want}`);
    }
    assert.deepEqual(bad, [], c.source);
  });
}
