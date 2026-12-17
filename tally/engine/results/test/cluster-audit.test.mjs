// Pins the withholds and cautions that came out of the null-simulation audit (test/cluster-audit.mjs, test/cluster-audit.json;
// QUESTIONS.md 19 November 2026, "cluster audit").
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';
const A = await load();
// fixed, invented numbers (no random generator): subject i of group g at visit v
const long = (perGroup, visits) => { const y = [], g = [], t = [], s = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < perGroup; i++) for (let v = 0; v < visits; v++) { y.push(10 + 0.5 * v + Math.sin(3 * j + 7 * i + 1.3 * v) + 0.4 * Math.cos(5 * i * (v + 1) + j)); g.push('g' + j); t.push('v' + v); s.push('s' + j + '_' + i); }
  return { y, g, t, s }; };
const O = { response: 'y', group: 'g', time: 't', subject: 's' };

test('mmrm: subjects - groups <= visits (unstructured) keeps estimates and withholds every P and interval', () => {
  for (const id of ['mmrm', 'logmmrm']) {
    const r = A[id](long(3, 4), O);   // 6 subjects, 2 groups, 4 visits: 6 - 2 = 4 <= 4
    assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.testReason, 'mmrm_few_subjects_withheld');
    assert.deepEqual(r.cautions, [{ id: 'mmrm_few_subjects_withheld', on: 'test' }]); assert.equal(r.resultClass, 'C7');
    assert.equal(r.effect.pairs.length, 4);
    for (const q of r.effect.pairs) { assert.ok(Number.isFinite(q.estimate)); assert.equal(q.reason, 'mmrm_few_subjects_withheld'); assert.equal(q.ci, undefined); assert.ok(!Number.isFinite(q.p)); assert.ok(!Number.isFinite(q.pHolm)); assert.equal(q.resultClass, 'C7'); }
    if (id === 'logmmrm') assert.deepEqual([r.sensitivity.reason, r.sensitivity.result.test, r.sensitivity.result.testReason, r.sensitivity.sameClass], ['mmrm_few_subjects_withheld', null, 'mmrm_few_subjects_withheld', null]);
    for (const m of r.emmeans) { assert.equal(m.ci, undefined); assert.equal('p' in m, false); assert.equal(m.reason, 'mmrm_few_subjects_withheld'); assert.ok(Number.isFinite(id === 'mmrm' ? m.estimate : m.geometricMean)); }
  }
});
test('mmrm: one subject a group more, or one visit fewer, has its test', () => {
  for (const [n, v] of [[4, 4], [3, 3]]) { const r = A.mmrm(long(n, v), O); assert.equal(r.ok, true); assert.ok(Number.isFinite(r.test.p)); assert.equal(r.testReason, undefined); assert.equal(r.cautions, undefined); assert.ok(r.effect.pairs.every(q => Number.isFinite(q.p) && q.ci)); }
});
test('mmrm: another covariance pattern is not withheld (not simulated)', () => {
  const r = A.mmrm(long(3, 4), { ...O, structure: 'ar1' });
  if (r.ok) { assert.ok(r.test && Number.isFinite(r.test.p)); assert.equal(r.testReason, undefined); } else assert.equal(r.reason, 'model_not_fitted');
});
test('mmrm: a covariate counts against the subjects', () => {
  const d = long(4, 5); d.start = d.s.map(k => Math.sin(k.length + Number(k.slice(-1)) * 2.1 + (k[1] === '1' ? 0.7 : 0)));   // 8 - 2 - 1 = 5 <= 5
  const r = A.mmrm(d, { ...O, covariates: ['start'] });
  assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.testReason, 'mmrm_few_subjects_withheld');
  assert.ok(Number.isFinite(A.mmrm(d, O).test.p));   // the same data without the covariate: 8 - 2 = 6 > 5
});

// holders in groups: h holders of 4 units in g0 and k in g1
const held = (h, k) => { const y = [], g = [], hd = [];
  [h, k].forEach((n, j) => { for (let i = 0; i < n; i++) for (let u = 0; u < 4; u++) { y.push(5 + Math.sin(2 * j + 3 * i + 1) + 0.5 * Math.cos(7 * u + i + j)); g.push('g' + j); hd.push('h' + j + '_' + i); } });
  return [{ y, g, hd }, { response: 'y', group: 'g', holder: 'hd' }]; };
test('holders: unequal holder counts: two groups take the holders-hetero route (no caution); 3 groups keep the equal-variance caution; the P stays', () => {
  const u = A.holders(...held(5, 10)), e = A.holders(...held(6, 6));
  const C = [{ id: 'holder_variance_assumed_equal', on: 'test' }, { id: 'holder_variance_assumed_equal', on: 'effect' }];
  assert.equal(u.cautions, undefined); assert.ok(u.unequalVariance); assert.equal(u.model.route, 'welch_on_holder_means'); assert.ok(Number.isFinite(u.test.p));
  assert.equal(e.cautions, undefined); assert.ok(Number.isFinite(e.test.p));
  const y = [], g = [], hd = [];
  [4, 8, 6].forEach((n, j) => { for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { y.push(5 + Math.sin(2 * j + 3 * i + 1) + 0.5 * Math.cos(7 * k + i + j)); g.push('g' + j); hd.push('h' + j + '_' + i); } });
  const t3 = A.holders({ y, g, hd }, { response: 'y', group: 'g', holder: 'hd' });
  assert.equal(t3.ok, true); assert.deepEqual(t3.cautions, C); assert.ok(Number.isFinite(t3.test.p));
});
