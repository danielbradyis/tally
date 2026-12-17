// The `reference` option of interval.mjs (test, ph, parametric) against stored R values (interval4-r.R:
// interval 1.1.1.0 ictest, icenReg 2.0.16 ic_sp, survival 3.5.8 survreg; GPL tools run as references,
// numbers only). R ictest has no reference argument: its two-group Z and one-sided p are for the group of
// the first row ("b" here, the second sorted level), so Tally with reference 'b' must give R's z exactly
// and Tally's default must give its negative. ic_sp and survreg take relevel(group, "b").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createInterval } from '../interval.mjs';

const J = JSON.parse(readFileSync(new URL('./interval4-r.json', import.meta.url), 'utf8'));
const cases = new Map(J.cases.map((c) => [c.id, c]));
const dist = await loadDist();
const ic = createInterval({ dist });
const near = (label, got, want, rel, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const dataOf = (a) => ({ left: a.left, right: a.right.map((v) => (v === null ? Infinity : v)), group: a.group });
const Phi = (z) => 1 - dist.normSf(z);

for (const sc of ['logrank2', 'logrank1', 'wmw']) {
  test(`${sc} score test: reference 'b' (R's first-row group) gives R ictest's U and the sign of its z`, () => {
    const c = cases.get(`ic4.score.${sc}`), d = dataOf(c.args[0]), e = c.expect;
    assert.equal(e.firstGroup, 'b');
    const r0 = ic.test(d, { scores: sc }), rb = ic.test(d, { scores: sc, reference: 'b' });
    assert.ok(r0.ok && rb.ok, r0.reason || rb.reason);
    assert.equal(r0.zGroup, 'a'); assert.equal(rb.zGroup, 'b');
    assert.deepEqual(rb.groups.map((g) => g.group), e.Ugroups); // ['b', 'a'], R's order
    rb.groups.forEach((g, i) => near(`U ${g.group}`, g.U, e.U[i], 1e-8));
    near('chi-squared', rb.statistic, e.chisq, 1e-8);
    near('p', rb.p, e.p, 1e-8);
    near('z^2 = chi-squared', rb.z ** 2, e.chisq, 1e-8);
    assert.equal(Math.sign(rb.z), Math.sign(e.U[0]), 'z carries the sign of U for the reference group');
    near('default z is the negative (same V, summed in another order)', r0.z, -rb.z, 1e-9);
    near('chi-squared does not depend on the reference', r0.statistic, rb.statistic, 1e-9);
  });
}

for (const sc of ['logrank2', 'logrank1', 'wmw', 'normal']) {
  test(`${sc} pclt: reference 'b' gives R ictest's Z and one-sided p; the default gives -Z`, () => {
    const c = cases.get(`ic4.pclt.${sc}`), d = dataOf(c.args[0]), e = c.expect;
    const r0 = ic.test(d, { scores: sc, method: 'pclt' }), rb = ic.test(d, { scores: sc, method: 'pclt', reference: 'b' });
    assert.ok(r0.ok && rb.ok, r0.reason || rb.reason);
    near('z with reference b = R Z', rb.z, e.z, 1e-8);
    near('default z = -R Z', r0.z, -e.z, 1e-8);
    near('two-sided p', rb.p, e.p, 1e-8);
    near('lower tail of z (b) = R alternative less', Phi(rb.z), e.pLess, 1e-8);
    near('upper tail of z (b) = R alternative greater', 1 - Phi(rb.z), e.pGreater, 1e-8);
    rb.groups.forEach((g, i) => near(`U ${g.group}`, g.U, e.U[i], 1e-8));
  });
}

test("ph with reference 'b' (3 groups) against icenReg ic_sp with relevel(group, 'b')", () => {
  const c = cases.get('ic4.ph.refb'), d = dataOf(c.args[0]), e = c.expect;
  const r = ic.ph(d, { reference: 'b' });
  assert.ok(r.ok, r.reason);
  assert.deepEqual(r.coefficients.map((x) => `group${x.term}`), e.terms);
  r.coefficients.forEach((x, i) => { assert.equal(x.vs, 'b'); near(e.terms[i], x.coef, e.coef[i], 0, 2e-6); });
  near('logLik', r.logLik, e.llk, 0, 1e-8);
  // same model as the default coding: same logLik, and the a-vs-b effect is minus the default b-vs-a
  const r0 = ic.ph(d);
  near('logLik unchanged', r0.logLik, r.logLik, 0, 1e-9);
  near('a vs b = -(b vs a)', r.coefficients[0].coef, -r0.coefficients[0].coef, 0, 1e-6);
});

for (const m of ['weibull', 'lognormal', 'loglogistic']) {
  test(`parametric ${m} with reference 'b' against survreg with relevel(group, 'b')`, () => {
    const c = cases.get(`ic4.aft.${m}.refb`), d = dataOf(c.args[0]), e = c.expect;
    const r = ic.parametric(d, { model: m, reference: 'b' });
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.coefficients.map((x, i) => (i ? `group${x.term}` : x.term)), e.terms);
    r.coefficients.forEach((x, i) => {
      near(`coef ${e.terms[i]}`, x.coef, e.coef[i], 1e-8, 1e-10);
      near(`se ${e.terms[i]}`, x.se, e.se[i], 1e-7);
      if (i) assert.equal(x.vs, 'b');
    });
    near('scale', r.scale, e.scale, 1e-8);
    near('logLik', r.logLik, e.loglik, 1e-10);
    const r0 = ic.parametric(d, { model: m });
    near('logLik does not depend on the reference', r0.logLik, r.logLik, 1e-12);
  });
}

test('reference errors', () => {
  const d = dataOf(cases.get('ic4.ph.refb').args[0]);
  assert.throws(() => ic.parametric(d, { reference: 'q' }), TypeError);
  assert.throws(() => ic.parametric({ left: d.left, right: d.right }, { reference: 'a' }), TypeError);
  assert.throws(() => ic.ph(d, { reference: 'q' }), TypeError);
  assert.throws(() => ic.test({ left: d.left, right: d.right }, { reference: 'a' }), TypeError);
});
