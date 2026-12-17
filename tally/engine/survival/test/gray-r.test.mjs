// Gray's test (cif.mjs `gray`, results/survival2.mjs `competing`) against R cmprsk cuminc, rho = 0
// (gray-r.json, made by gray-r.R: numbers only, cmprsk is GPL). Cases: heavy ties, 3 to 5 groups, three causes,
// a group with no events of the cause, strata (one stratum with one group only, three strata with ties), a group
// whose all-cause curve reaches 0, ties at every time, and the singular case (cmprsk prints stat -1).
// Run: node --test test/gray-r.test.mjs (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCompetingRisks } from '../cif.mjs';
import { load } from '../../results/survival2.mjs';

const here = (p) => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('./gray-r.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const cr = createCompetingRisks({ la, dist });
const V = await load();
const arr = (v) => (Array.isArray(v) ? v : [v]);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const nearRel = (what, a, b, tol) => assert.ok(rel(a, b) <= tol || Math.abs(a - b) < 1e-13, `${what}: ${a} vs ${b} (rel ${rel(a, b)})`);
const caseOf = (name) => REF.cases.find((c) => c.name === name);

test('gray-r.json: made by cmprsk 2.2.x with rho = 0, every case present', () => {
  assert.match(REF.made_by, /cmprsk 2\.2\./);
  assert.equal(REF.rho, 0);
  assert.ok(REF.cases.length >= 11);
});

for (const c of REF.cases) {
  test(`Gray's test, ${c.name}${c.note ? ' (' + c.note + ')' : ''}: statistic, P and df (cmprsk, 1e-8)`, () => {
    const d = { time: arr(c.data.time), status: arr(c.data.status), group: arr(c.data.group), ...(c.data.strata ? { strata: arr(c.data.strata) } : {}) };
    for (const t of c.tests) {
      const a = cr.gray(d, { cause: t.cause });
      if (t.stat === -1) { // cmprsk: no information, stat -1 and P 1; here a refusal
        assert.equal(a.ok, false); assert.equal(a.reason, 'variance-singular');
        continue;
      }
      assert.equal(a.ok, true, `cause ${t.cause}: ${a.reason}`);
      nearRel('stat', a.statistic, t.stat, 1e-8); assert.equal(a.df, t.df); nearRel('p', a.p, t.p, 1e-7);
      assert.equal(a.stratified, !!c.data.strata);
      // the result object gives the same test (status as text, groups in the order seen)
      const r = V.competing({ ...d, status: d.status.map(String) }, { cause: t.cause });
      assert.equal(r.ok, true);
      nearRel('competing stat', r.test.value, t.stat, 1e-8); nearRel('competing p', r.test.p, t.p, 1e-7);
      assert.equal(r.test.method, c.data.strata ? 'gray_stratified' : 'gray'); assert.equal(r.stratified, !!c.data.strata);
      assert.ok(Math.abs(r.gray.scores.reduce((x, y) => x + y, 0)) < 1e-9); // scores sum to zero
    }
  });
}

test('Gray\'s test: invariant to row order and to group labels', () => {
  const c = caseOf('four-groups-three-causes'), n = arr(c.data.time).length;
  const perm = Array.from({ length: n }, (_, i) => (i * 37) % n);
  const pick = (col) => perm.map((i) => arr(col)[i]);
  const t = c.tests[0];
  const a = cr.gray({ time: pick(c.data.time), status: pick(c.data.status), group: pick(c.data.group).map((g) => 'grp-' + g.toUpperCase()) }, { cause: t.cause });
  nearRel('stat', a.statistic, t.stat, 1e-8);
});

test('competing: the singular case keeps the scores, refuses the test, still fits nothing it cannot', () => {
  const c = caseOf('singular');
  const r = V.competing({ time: arr(c.data.time), status: arr(c.data.status), group: arr(c.data.group) }, { cause: 1 });
  assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.testReason, 'variance_singular');
  assert.deepEqual(r.gray.groups, ['a', 'b']); assert.equal(r.gray.scores.length, 2); assert.equal(r.gray.df, 1);
  for (let i = 0; i < 2; i++) assert.ok(Math.abs(r.gray.variance[i][0] + r.gray.variance[i][1]) < 1e-12); // covariance rows sum to zero
});

test('competing: strata refusals and the cumulative incidence curve per group', () => {
  const c = caseOf('strata-3-groups');
  const d = { time: arr(c.data.time), status: arr(c.data.status), group: arr(c.data.group), strata: arr(c.data.strata) };
  assert.equal(V.competing({ ...d, strata: d.strata.slice(1) }, { cause: 1 }).reason, 'columns_differ_in_length');
  assert.equal(V.competing({ ...d, strata: d.strata.map((s, i) => (i === 2 ? null : s)) }, { cause: 1 }).reason, 'missing_label');
  const r = V.competing(d, { cause: 1 }), plain = V.competing({ ...d, strata: undefined }, { cause: 1 });
  // strata change only the test
  assert.deepEqual(r.effect, plain.effect); assert.deepEqual(r.groups, plain.groups);
  assert.notEqual(r.test.value, plain.test.value);
  for (const g of r.groups) {
    const cv = cr.cuminc({ time: d.time, status: d.status, group: d.group.map(String) }).curves.find((k) => k.group === g.name && k.cause === 1);
    assert.deepEqual(g.curve.time, cv.time); assert.deepEqual(g.curve.estimate, cv.estimate);
    assert.equal(g.curve.time.length, g.curve.lower.length);
  }
});

test('Gray\'s test refusals: one group, a cause with no events, missing values', () => {
  assert.equal(cr.gray({ time: [1, 2, 3], status: [1, 2, 0], group: ['a', 'a', 'a'] }, { cause: 1 }).reason, 'one-group');
  assert.equal(cr.gray({ time: [1, 2, 3, 4], status: [2, 2, 0, 2], group: ['a', 'b', 'a', 'b'] }, { cause: 1 }).reason, 'no-events');
  assert.throws(() => cr.gray({ time: [1, 2], status: [1, 0] }, { cause: 1 }), TypeError);
  assert.throws(() => cr.gray({ time: [1, 2], status: [1, 0], group: ['a', 'b'], strata: ['u', null] }, { cause: 1 }), TypeError);
  assert.throws(() => cr.gray({ time: [1, NaN], status: [1, 0], group: ['a', 'b'] }, { cause: 1 }), TypeError);
});
