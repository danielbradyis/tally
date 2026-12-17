// Box's M through the engine's front door (A.box_m, job stats-g1-s2, 9 Dec 2026): the door adds no maths, so it must give the
// numbers of ../multivariate/ordination.mjs boxM, which distance.test.mjs holds against R (r_distance.json, R 4.3.3, the boxM cases).
// Run from tally/: node --test engine/results/test/boxm-door.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('../../multivariate/test/r_distance.json'), 'utf8'));
const A = await load();
const near = (got, want, what, tol = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(Math.abs(want), 1), `${what}: got ${got}, want ${want}`);
const cases = ref.cases.filter(c => c.fn === 'boxM');

test('the reference file holds Box M cases', () => assert.ok(cases.length >= 1));
for (const c of cases) {
  test(`${c.id}: A.box_m gives R's M, chi-squared and F`, async () => {
    const r = await A.box_m({ matrix: c.X, groups: c.groups }), e = c.expect;
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.analysis, 'box_m');
    near(r.M, e.M, 'M'); near(r.chi2.statistic, e.chi2, 'chi2'); assert.equal(r.chi2.df, e.df); near(r.chi2.p, e.pchi, 'p chi2', 1e-7);
    near(r.F.statistic, e.F, 'F'); near(r.F.df2, e.df2, 'df2'); near(r.F.p, e.pF, 'p F', 1e-7);
  });
}
test('refusals come back as records, never thrown', async () => {
  const one = await A.box_m({ matrix: [[1, 2], [2, 4], [3, 7]], groups: ['a', 'a', 'a'] });
  assert.equal(one.ok, false); assert.equal(one.reason, 'input_refused');
  const small = await A.box_m({ matrix: [[1, 2], [2, 3], [3, 5], [1, 1]], groups: ['a', 'a', 'b', 'b'] });
  assert.equal(small.ok, false); assert.equal(small.reason, 'group_too_small');
});
