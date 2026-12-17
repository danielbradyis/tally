// S0: test what exists first. adjustP of engine/lm/emm.mjs (none, Bonferroni, Holm, Sidak) against
// statsmodels multipletests (test/reference.json, made by make_reference.py). Run: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adjustP } from '../../lm/emm.mjs';

const ref = JSON.parse(readFileSync(new URL('reference.json', import.meta.url), 'utf8'));
const TOL = 1e-12;
let worst = 0;
for (const c of ref.cases.filter((c) => ['bonferroni', 'holm', 'sidak'].includes(c.method))) {
  test(`adjustP ${c.id} matches statsmodels`, () => {
    const got = adjustP(c.p, c.method);
    c.adjusted.forEach((w, i) => {
      const d = Math.abs(got[i] - w); worst = Math.max(worst, d);
      assert.ok(d <= TOL, `${i}: got ${got[i]}, want ${w}`);
    });
  });
}
test('adjustP none returns the p values unchanged; fdr is refused (a later job wires it)', () => {
  assert.deepEqual(adjustP([0.1, 0.02], 'none'), [0.1, 0.02]);
  assert.throws(() => adjustP([0.1], 'fdr'));
});
test('adjustP largest difference from statsmodels', () => { console.log('adjustP max |diff| =', worst); });
