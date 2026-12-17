// Interval-censored survival, second block (interval.mjs): the faster NPMLE, parametric AFT models,
// logrank1 and normal scores, and stored cases with exact times and tied endpoints. Reference values
// in interval2-r.json, made by interval2-r.R (R 4.3.3, survival survreg, interval ictest, icenReg ic_np,
// Icens EMICM; GPL tools run as references, numbers only). Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createInterval } from '../interval.mjs';

const J = JSON.parse(readFileSync(new URL('./interval2-r.json', import.meta.url), 'utf8'));
const cases = new Map(J.cases.map((c) => [c.id, c]));
const ic = createInterval({ dist: await loadDist() });
const arr = (x) => [].concat(x).flat();
const near = (label, got, want, rel, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const dataOf = (a) => ({ left: a.left, right: a.right.map((v) => (v === null ? Infinity : v)), ...(a.group ? { group: a.group } : {}) });

// A reference interval matches ours when its ends agree to 1e-9 (icenReg moves open ends by 1e-10).
// Every one of our intervals must match one with mass within tol; unmatched reference intervals carry no mass.
const sameEnd = (x, y) => (y === null ? x === Infinity : Math.abs(x - y) <= 1e-9 * (1 + Math.abs(y)));
function againstRef(label, f, ref, tol) {
  const used = new Set();
  f.intervals.forEach((x) => {
    const j = ref.left.findIndex((l, k) => !used.has(k) && sameEnd(x.left, l) && sameEnd(x.right, ref.right[k]));
    if (j < 0) { assert.ok(x.p <= tol, `${label}: (${x.left}, ${x.right}] with p ${x.p} has no match`); return; }
    used.add(j); near(`${label} p(${x.left}, ${x.right}]`, x.p, ref.p[j], 0, tol);
  });
  ref.p.forEach((v, k) => { if (!used.has(k)) assert.ok(v <= tol, `${label}: reference interval ${ref.left[k]}..${ref.right[k]} with p ${v} unmatched`); });
}

for (const id of ['ic2.npmle.speed1500', 'ic2.npmle.tied']) {
  const c = cases.get(id), E = c.expect, [emicm, icfit] = c.checks.map((x) => x.values);
  test(`${id}: NPMLE against interval icfit and Icens EMICM (1e-8) and icenReg ic_np (1e-6)`, () => {
    const t0 = performance.now();
    const f = ic.npmle(dataOf(c.args[0]));
    const ms = performance.now() - t0;
    assert.equal(f.ok, true);
    assert.ok(f.kkt.maxViolation <= 1e-10, `KKT ${f.kkt.maxViolation}`);
    againstRef('ic_np', f, E, 1e-6); // ic_np stops 2e-7 from EMICM and icfit on the large case
    if (icfit.p.length) againstRef('icfit', f, icfit, 1e-8); else assert.ok(id.includes('speed')); // icfit (EM) too slow at 1,500 rows
    if (id.includes('speed')) againstRef('EMICM', f, emicm, 1e-8); // EMICM reads rows as closed [l, r]: same model only without ties
    assert.ok(f.logLik >= E.llk - 1e-9, `logLik ${f.logLik} below ic_np ${E.llk}`);
    near('logLik', f.logLik, E.llk, 1e-12);
    if (id.includes('speed')) assert.ok(ms < 3000, `1,500 rows took ${ms.toFixed(0)} ms`); // 64 to 80 s with the dense Newton
  });
}

test('tied case has exact times sharing endpoints with intervals, and left- and right-censoring', () => {
  const a = cases.get('ic2.npmle.tied').args[0], R = a.right.map((v) => (v === null ? Infinity : v));
  const exact = a.left.filter((l, i) => l === R[i]);
  assert.ok(exact.length >= 20);
  assert.ok(exact.some((t) => a.left.some((l, i) => l !== R[i] && (l === t || R[i] === t))));
  assert.ok(a.left.some((l, i) => l === 0 && Number.isFinite(R[i])) && R.some((r) => r === Infinity));
});

for (const c of J.cases.filter((x) => x.id.startsWith('ic2.aft.'))) {
  test(`${c.id}: parametric AFT against R survreg interval2`, () => {
    const E = c.expect, f = ic.parametric(dataOf(c.args[0]), c.args[1]);
    assert.equal(f.ok, true, f.reason);
    const coef = arr(E.coef), se = arr(E.se);
    assert.equal(f.coefficients.length, coef.length);
    f.coefficients.forEach((x, j) => { near(`coef[${j}]`, x.coef, coef[j], 1e-8, 1e-10); near(`se[${j}]`, x.se, se[j], 1e-7); });
    near('scale', f.scale, E.scale, 1e-8);
    near('se log scale', f.logScale.se, E.logScaleSe, 1e-7);
    near('logLik', f.logLik, E.loglik, 1e-10);
    const V = E.vcov; f.vcov.forEach((r, i) => r.forEach((v, j) => near(`vcov[${i}][${j}]`, v, V[i][j], 1e-6, 1e-12)));
    if (c.args[1].model === 'weibull') { assert.equal(f.shape, 1 / f.scale); f.coefficients.slice(1).forEach((x) => near('hr', x.hr, Math.exp(-x.coef / f.scale), 1e-15)); }
  });
}

for (const c of J.cases.filter((x) => x.id.startsWith('ic2.test.'))) {
  test(`${c.id}: k-sample test against R interval ictest`, () => {
    const o = c.args[1], E = c.expect, method = o.method === 'scoretest' ? 'score' : 'pclt';
    const f = ic.test(dataOf(c.args[0]), { scores: o.scores, method });
    assert.equal(f.ok, true, f.reason);
    arr(E.U).forEach((u, j) => near(`U[${j}]`, f.groups[j].U, u, 1e-8, 1e-8));
    const stat = arr(E.statistic)[0];
    if (method === 'pclt' && f.groups.length === 2) near('z', f.z, stat, 1e-8); // R reports z for two groups
    else near('statistic', f.statistic, stat, 1e-8);
    near('p', f.p, E.p, 1e-6, 1e-12);
  });
}

test('logrank1 scores reduce to the ordinary log-rank scores without interval censoring', () => {
  // exact times and right-censoring only: score = delta - Nelson-Aalen hazard (sign: earlier failure positive)
  const d = { left: [1, 2, 2, 3, 4, 5, 6, 7], right: [1, 2, Infinity, 3, Infinity, 5, 6, Infinity], group: ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b'] };
  const f = ic.test(d, { scores: 'logrank1', method: 'pclt' });
  const times = [1, 2, 3, 5, 6], risk = [8, 7, 5, 3, 2], H = []; let h = 0;
  for (let k = 0; k < times.length; k++) { h += 1 / risk[k]; H.push(h); }
  const Hat = (t) => H.filter((_, k) => times[k] <= t).reduce((x, y) => Math.max(x, y), 0);
  const score = d.left.map((l, i) => (Number.isFinite(d.right[i]) ? 1 : 0) - Hat(l));
  const mean = score.reduce((x, y) => x + y, 0) / score.length;
  const Ua = score.filter((_, i) => d.group[i] === 'a').reduce((x, y) => x + y, 0) - 4 * mean;
  near('U(a)', f.groups[0].U, Ua, 1e-12, 1e-12);
});

test('refusals and argument errors', () => {
  const d = dataOf(cases.get('ic2.npmle.tied').args[0]);
  assert.throws(() => ic.test(d, { scores: 'normal', method: 'score' }), /pclt/);
  assert.throws(() => ic.test(d, { scores: 'sun' }), TypeError);
  assert.throws(() => ic.parametric(d, { model: 'gamma' }), TypeError);
  assert.equal(ic.parametric({ left: [0, 1], right: [0, 2] }).reason, 'nonpositive-time');
  assert.equal(ic.parametric({ left: [], right: [] }).reason, 'no-rows');
  assert.equal(ic.parametric({ left: [1, 2], right: [3, 4], group: ['a', 'a'] }).reason, 'one-group');
  assert.equal(ic.parametric({ left: [0, 0], right: [Infinity, null] }).reason, 'no-information');
  assert.equal(ic.parametric({ left: [1, 2, 3], right: [Infinity, Infinity, null] }).reason, 'no-information');
  assert.equal(ic.parametric({ left: [-1, 2], right: [3, 4] }).reason, 'nonpositive-time');
});
