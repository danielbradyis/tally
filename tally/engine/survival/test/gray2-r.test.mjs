// Gray's test with weight power rho other than 0 (cif.mjs `gray` and `cuminc`) against R cmprsk 2.2.12
// cuminc(rho = ...). Reference file: gray2-r.json, made by gray2-r.R (synthetic data, fixed seed).
// Weight at each time: (1 - F0(t-))^rho, F0 the pooled cumulative incidence of the cause under the null,
// as in Gray (1988); it multiplies the score increments and the influence terms of the variance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCompetingRisks } from '../cif.mjs';

const here = (p) => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('./gray2-r.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const cr = createCompetingRisks({ la, dist });
const TOL = 1e-8; // relative, statistic and P
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
const dataOf = (c) => ({ time: c.data.time, status: c.data.status, group: c.data.group, ...(c.data.strata ? { strata: c.data.strata } : {}) });

test('gray2-r.json: cmprsk 2.2.x, rho other than 0, every case present', () => {
  assert.match(REF.made_by, /cmprsk 2\.2\./);
  assert.deepEqual(REF.rhos, [-1, -0.5, 0.5, 1, 2, 3]);
  assert.equal(REF.cases.length, 7);
});

for (const c of REF.cases) {
  test(`gray rho: ${c.name} (cr.gray and cr.cuminc)`, () => {
    const d = dataOf(c);
    let n = 0;
    for (const t of c.tests) {
      const g = cr.gray(d, { cause: t.cause, rho: t.rho });
      const what = `${c.name} rho ${t.rho} cause ${t.cause}`;
      assert.equal(g.ok, true, what);
      assert.equal(g.rho, t.rho);
      assert.equal(g.df, t.df, what);
      close(g.statistic, t.stat, what + ' stat');
      close(g.p, t.p, what + ' p');
      // scores still sum to zero within the weighted test
      assert.ok(Math.abs(g.z.reduce((a, b) => a + b, 0)) < 1e-9, what + ' scores sum');
      n++;
    }
    assert.ok(n >= 12);
    for (const rho of REF.rhos) {
      const ci = cr.cuminc(d, { rho });
      assert.equal(ci.rho, rho);
      for (const t of c.tests.filter((u) => u.rho === rho)) close(ci.tests.find((u) => u.cause === t.cause).statistic, t.stat, `${c.name} cuminc rho ${rho}`);
    }
  });
}

test('gray rho: 0 is the default and equals the unweighted test; refusals', () => {
  const c = REF.cases[1], d = dataOf(c);
  const a = cr.gray(d, { cause: 1 }), b = cr.gray(d, { cause: 1, rho: 0 });
  assert.equal(a.rho, 0);
  assert.equal(a.statistic, b.statistic);
  for (const rho of ['1', NaN, Infinity, null]) {
    assert.throws(() => cr.gray(d, { cause: 1, rho }), /rho must be a finite number/);
    assert.throws(() => cr.cuminc(d, { rho }), /rho must be a finite number/);
  }
});
