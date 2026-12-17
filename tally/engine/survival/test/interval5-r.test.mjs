// interval.mjs, sixth block: strong-effect grouped-continuous PH against icenReg ic_sp (interval5-r.R).
// (1) Strong effects with long follow-up have a finite maximum; the old support search refused them
//     ('boundary' or 'not-converged'): it measured an interval's mass on S0 alone, which underflows in the
//     tail where a low-hazard group still has its mass. Now as ic_sp, never below it.
// (2) Separated groups have no finite maximum (ic_sp runs to its iteration limit; the profile
//     log-likelihood written in the R script keeps rising): named 'monotone-likelihood', with the
//     diverging term and its direction, as Cox in survival.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createInterval } from '../interval.mjs';

const J = JSON.parse(readFileSync(new URL('./interval5-r.json', import.meta.url), 'utf8'));
const cases = new Map(J.cases.map((c) => [c.id, c]));
const ic = createInterval({ dist: await loadDist() });
const dataOf = (a) => ({ left: a.left, right: a.right.map((v) => (v === null ? Infinity : v)), group: a.group });

for (const id of [...cases.keys()].filter((k) => k.startsWith('ic5.ph.strong.'))) {
  test(`${id}: strong effect, horizon 200: a finite fit as icenReg ic_sp (coef 5e-6, logLik 1e-8, never below; ic_sp has no tolerance setting and stops about 2e-6 from the maximum)`, () => {
    const c = cases.get(id);
    assert.ok(c.expect.iterations < c.expect.maxIter, 'ic_sp converged');
    const r = ic.ph(dataOf(c.args[0]));
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.coefficients.map((x) => 'group' + x.term), c.expect.terms);
    r.coefficients.forEach((x, i) => assert.ok(Math.abs(x.coef - c.expect.coef[i]) <= 5e-6, `coef ${i}: ${x.coef} vs ${c.expect.coef[i]}`));
    assert.ok(Math.abs(r.logLik - c.expect.llk) <= 1e-8, `logLik ${r.logLik} vs ${c.expect.llk}`);
    assert.ok(r.logLik >= c.expect.llk - 1e-10, 'not below ic_sp');
    const mass = r.baseline.reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(mass - 1) < 1e-9 && r.baseline.every((v) => v >= 0), 'baseline masses sum to 1');
    // cumHazard (exp(theta) at the cuts) keeps the tail that the S0 masses lose to cancellation
    const H = r.cumHazard, e = Math.exp(r.coefficients[1].coef);
    assert.equal(H.length, r.baseline.length - 1);
    assert.ok(H.every((v, k) => k === 0 || v > H[k - 1]), 'increasing');
    const S0 = 1 - r.baseline.slice(0, -1).reduce((t, v) => t + v, 0); // S0 at the last cut from masses
    assert.ok(Math.abs(Math.exp(-H[H.length - 1]) - S0) < 1e-9, 'agrees with the masses');
    assert.ok(Math.exp(-e * H[H.length - 1]) > 0, 'group c tail survival is representable');
  });
}

for (const [id, toward] of [['ic5.ph.monotone.up', '+Infinity'], ['ic5.ph.monotone.down', '-Infinity']]) {
  test(`${id}: separated groups: monotone-likelihood naming c (${toward}), where ic_sp does not converge`, () => {
    const c = cases.get(id), e = c.expect;
    assert.equal(e.iterations, e.maxIter, 'ic_sp ran to its iteration limit');
    const ll = e.profile.ll; // profile log-likelihood at increasing |beta_c|: still rising
    for (let k = 1; k < ll.length; k++) assert.ok(ll[k] > ll[k - 1], `profile rises: ${ll}`);
    assert.equal(e.separated.c[toward === '+Infinity' ? 'up' : 'down'], true, 'R: c separated in raw times');
    const r = ic.ph(dataOf(c.args[0]));
    assert.equal(r.ok, false); assert.equal(r.reason, 'monotone-likelihood');
    assert.deepEqual(r.diverging, [{ term: 'c', toward }]);
    assert.deepEqual(r.earlier, toward === '+Infinity' ? ['c'] : ['a', 'b']);
    // the same rows with c as reference: a and b diverge the other way
    const r2 = ic.ph(dataOf(c.args[0]), { reference: 'c' });
    const flip = toward === '+Infinity' ? '-Infinity' : '+Infinity';
    assert.equal(r2.reason, 'monotone-likelihood');
    assert.deepEqual(r2.diverging, [{ term: 'a', toward: flip }, { term: 'b', toward: flip }]);
  });
}

test('separation is only a name for a failed fit: overlapping groups still fit, a converged fit is never refused', () => {
  const c = cases.get('ic5.ph.strong.20261119');
  const r = ic.ph(dataOf(c.args[0]));
  assert.ok(r.ok);
  // two groups, one row each, both covering the only innermost interval: flat in beta, not monotone
  const flat = ic.ph({ left: [0.1, 0], right: [1, 1], group: ['a', 'b'] });
  assert.notEqual(flat.reason, 'monotone-likelihood');
});
