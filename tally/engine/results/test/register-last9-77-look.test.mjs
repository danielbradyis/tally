// 7.7 random-slopes ladder: the three warning findings of the manager's look (partly-finish/c/REVIEW-7.7-manager-look.md,
// "Warning findings"), each a permanent test on the reviewer's own data (manager-look-7.7/data.csv, 240 rows) and plans.
// Findings 1 and 2 through the front door (index.mjs) as well as the file; finding 3 (sensitivity) on the file, as it has no id.
// Run: node --test engine/results/test/register-last9-77-look.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createMixed } from '../../mixed/mixed.mjs';
import { createSlopesLadder } from '../../mixed/slopes-ladder.mjs';

const A = await load();
const mixed = createMixed({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist: await loadDist() });
const rows = readFileSync(new URL('../../../docs/jobs/partly-finish/c/manager-look-7.7/data.csv', import.meta.url), 'utf8').trim().split('\n').slice(1).map(l => l.split(','));
const d = { y: rows.map(r => +r[0]), s: rows.map(r => r[1]), t: rows.map(r => r[2]), x1: rows.map(r => +r[3]), x2: rows.map(r => +r[4]), g: rows.map(r => r[5]) };
const shifted = { ...d, x1: d.x1.map(v => v + 100) };
const W = 'planned_model_without_correlations_depends_on_covariate_zero';
const plan = random => ({ response: 'y', terms: ['g', 'x1', 'x2'], random, method: 'ML' });
const split = [{ group: 's' }, { group: 's', intercept: false, slopes: ['x1'] }], diag = [{ group: 's', slopes: ['x1'], covariance: 'diagonal' }];
const L = createSlopesLadder({ mixed });

test('finding 1: a slope on the caller\'s column in a term with no intercept of its own warns, as the same model written diagonal does', () => {
  assert.equal(rows.length, 240);
  const a = A['mixed-slopes-ladder']({ model: plan(split), data: d }, {}), b = A['mixed-slopes-ladder']({ model: plan(split), data: shifted }, {});
  assert.equal(a.ok, true); assert.equal(a.rung, 1);
  assert.ok(Math.abs(a.fit.criterion - b.fit.criterion) > 1, 'the model moves with the zero of x1 (review: 1004.5774 raw, 1018.4060 at +100)');
  assert.ok(Math.abs(a.fit.criterion - 1004.5774) < 1e-3, 'raw criterion ' + a.fit.criterion);
  assert.ok(a.warnings.includes(W)); assert.ok(b.warnings.includes(W));
  assert.ok(A['mixed-slopes-ladder']({ model: plan(diag), data: d }, {}).warnings.includes(W));
  assert.ok(!A['mixed-slopes-ladder']({ model: plan([{ group: 's', slopes: ['x1'] }]), data: d }, {}).warnings.includes(W), 'control (1+x1|s): no warning');
});

test('finding 2: forced down to intercepts only, the warning is not given (the fitted rung is tested, not the plan)', () => {
  const down = createSlopesLadder({ mixed: { ...mixed, fit: (m, x) => (m.random.some(t => (t.slopes || []).length) ? { ok: false, reason: 'no-convergence' } : mixed.fit(m, x)) } });
  // the review's 948.0326 is (1|s) + (1|t), REML: the plans here with the item intercepts added, fitted by REML
  for (const random of [split, diag]) {
    const m = { ...plan([...random, { group: 't' }]), method: 'REML' }, r = down.ladder(m, d), r2 = down.ladder(m, shifted);
    assert.equal(r.structure, 'intercepts-only'); assert.ok(!r.warnings.includes(W));
    assert.ok(Math.abs(r.fit.criterion - 948.0326) < 1e-3, 'review: 948.0326 at both shifts, got ' + r.fit.criterion);
    assert.ok(Math.abs(r.fit.criterion - r2.fit.criterion) < 1e-6);
  }
});

test('finding 3: sensitivity() labels an all-diagonal plan that depends on the zero', () => {
  const p6 = plan([{ group: 's', slopes: ['x1', 'x2'], covariance: 'diagonal' }]);
  const s = L.sensitivity(p6, d);
  assert.equal(s.ok, true); assert.ok(Array.isArray(s.warnings)); assert.ok(s.warnings.includes(W));
  assert.ok(!L.sensitivity(plan([{ group: 's', slopes: ['x1'] }]), d).warnings.includes(W));
});
