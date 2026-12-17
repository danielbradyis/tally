// 8.34 at the front door, the form with no shared variable (job polish-psych, 26 Nov 2026; scope page Q96 c; JOB-LOG
// 26 Nov, partly-b11-basictests: "front-door test for the no-shared-variable form left for its registration job").
// compare_correlations took four input forms; the two of the nonoverlapping dependent case, { r12, r34, r13, r14, r23,
// r24, n } and { j, k, h, m, holders }, were refused as field_not_taken (r34, or m), so that test could not be reached.
// Written before the change. Here: every stored NumPy reference case and the published cocor example (Diedenhofen and
// Musch 2015, PLoS ONE 10(4): e0121945, n = 291) through the front door, the direct call's result, refusals, and
// larvae in cages. Run: node --test engine/results/test/register-834-nonoverlap.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { load as loadBasic } from '../../basictests/index.mjs';
import { misses, published } from '../../basictests/test/check.mjs';

const A = await load(), T = await loadBasic(), ID = 'compare_correlations';
const REF = JSON.parse(readFileSync(new URL('../../basictests/test/reference_nonoverlapping.json', import.meta.url), 'utf8')).cases;
const ex = { r12: 0.1038, r34: 0.2679, r13: 0.0257, r14: 0.1713, r23: 0.3213, r24: 0.4731, n: 291 };
const cages = ['c1', 'c1', 'c1', 'c2', 'c2', 'c2', 'c3', 'c3', 'c3', 'c4', 'c4', 'c4', 'c5', 'c5', 'c5'];
const L = { j: [3.1, 3.4, 2.9, 4.0, 4.2, 3.8, 2.5, 2.7, 2.6, 3.6, 3.3, 3.9, 3.0, 3.2, 2.8],
  k: [11, 12, 10, 15, 16, 14, 9, 10, 9, 13, 12, 14, 11, 10, 12], h: [5, 6, 5, 7, 7, 6, 4, 4, 5, 6, 6, 7, 5, 6, 5],
  m: [21, 22, 21, 24, 23, 24, 20, 20, 21, 22, 23, 23, 22, 21, 21] };
const R = (input, opt, reason, field) => { const r = A[ID](input, opt); assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200)); assert.equal(r.reason, reason, JSON.stringify(r).slice(0, 200)); assert.equal(r.analysis, ID); if (field !== undefined) assert.equal(r.field, field); return r; };

test('8.34 no shared variable: every stored NumPy reference case matches through the front door (1e-9)', () => {
  assert.equal(REF.length, 18);
  let compared = 0; const bad = [];
  for (const c of REF) {
    const r = A[ID](c.args[0], c.options);
    assert.equal(r.ok, true, c.id + ': ' + r.reason + ' ' + (r.field || '')); assert.equal(r.analysis, ID); assert.equal(r.kind, 'dependent_nonoverlapping');
    const m = misses(r, c.expect, 1e-9); bad.push(...m.bad.map(b => c.id + ' ' + b)); compared += Object.keys(c.expect).length;
  }
  console.log(`# 8.34 nonoverlapping reference through the front door: ${REF.length} cases, ${compared} comparisons`);
  assert.deepEqual(bad, []); assert.ok(compared >= 200, 'only ' + compared);
});

test('8.34 no shared variable: the published cocor example (Diedenhofen and Musch 2015) through the front door', () => {
  const r = published(q => A[ID](q, {}), ex, ['r12', 'r34', 'r13', 'r14', 'r23', 'r24'], {
    statistic: -2.0755, p: 0.0379,
    'tests.steiger_1980_pooled.statistic': -2.0755, 'tests.steiger_1980_pooled.p': 0.0379,
    'tests.raghunathan_1996.statistic': -2.0811, 'tests.raghunathan_1996.p': 0.0374,
    'tests.pearson_filon_1898.statistic': -2.0998, 'tests.pearson_filon_1898.p': 0.0357,
    'ci.0': -0.3162, 'ci.1': -0.0095,
  });
  assert.equal(r.ok, true); assert.equal(r.analysis, ID); assert.equal(r.kind, 'dependent_nonoverlapping'); assert.equal(r.method, 'steiger_1980_pooled'); assert.equal(r.ciMethod, 'zou_2007');
});

test('8.34 no shared variable: the front door gives the direct call with analysis set to the id (both forms, with options)', () => {
  const mean = v => [0, 3, 6, 9, 12].map(i => (v[i] + v[i + 1] + v[i + 2]) / 3);
  const means = { j: mean(L.j), k: mean(L.k), h: mean(L.h), m: mean(L.m) };
  for (const [input, opt] of [[ex, {}], [ex, { alternative: 'less', level: 0.9 }], [L, {}], [{ ...means, holders: ['c1', 'c2', 'c3', 'c4', 'c5'] }, { alternative: 'greater' }]]) {
    const direct = T.compareCorrelations(input, opt), r = A[ID](input, opt);
    assert.equal(direct.ok, true, direct.reason); assert.equal(direct.kind, 'dependent_nonoverlapping');
    assert.deepEqual(r, { ...direct, analysis: ID });
  }
  // the order of the fields does not choose the form
  const turned = Object.fromEntries(Object.entries(ex).reverse());
  assert.deepEqual(A[ID](turned, {}), A[ID](ex, {}));
  assert.deepEqual(A[ID]({ m: L.m, h: L.h, k: L.k, j: L.j }, {}), A[ID](L, {}));
});

test('8.34 no shared variable, nested data (larvae in cages): repeated cages refused; the cage means run with n = 5', () => {
  R({ ...L, holders: cages }, {}, 'repeated_units');
  const mean = v => [0, 3, 6, 9, 12].map(i => (v[i] + v[i + 1] + v[i + 2]) / 3);
  const ok = A[ID]({ j: mean(L.j), k: mean(L.k), h: mean(L.h), m: mean(L.m), holders: ['c1', 'c2', 'c3', 'c4', 'c5'] }, {});
  assert.equal(ok.ok, true, ok.reason); assert.equal(ok.n, 5); assert.equal(ok.kind, 'dependent_nonoverlapping');
});

test('8.34 no shared variable: an incomplete or mixed input is refused, never run as the overlapping test', () => {
  // six correlations with one missing, or r34 added to the overlapping form: not silently run as r12 against r13
  const { r24, ...five } = ex;
  R(five, {}, 'input_not_recognised');
  R({ r12: 0.5, r13: 0.3, r23: 0.2, n: 40, r34: 0.4 }, {}, 'input_not_recognised');
  R({ j: L.j, k: L.k, m: L.m }, {}, 'input_not_recognised');
  // a field of another form would be dropped by the file: refused by name
  R({ ...ex, holders: cages }, {}, 'field_not_taken', 'holders');
  R({ ...L, holders1: cages }, {}, 'field_not_taken', 'holders1');
  R({ ...L, n: 15 }, {}, 'field_not_taken', 'n');
  R({ ...ex, r1: 0.2 }, {}, 'field_not_taken', 'r1');
  R({ ...ex, r35: 0.2 }, {}, 'field_not_taken', 'r35');
  R(ex, { method: 'zou' }, 'option_not_taken');
  // the file's own refusals pass through
  R({ ...ex, r12: 1 }, {}, 'correlation_not_inside_minus_1_to_1');
  R({ r12: 0.9, r34: 0.1, r13: 0.9, r14: -0.9, r23: 0.9, r24: 0.9, n: 50 }, {}, 'correlations_impossible_together');
  R({ ...ex, n: 3 }, {}, 'too_few_pairs');
  // the four older forms are taken as before
  for (const input of [{ r1: 0.6, n1: 40, r2: 0.3, n2: 50 }, { r12: 0.5, r13: 0.3, r23: 0.2, n: 40 }, { j: L.j, k: L.k, h: L.h }, { x1: L.j, y1: L.k, x2: L.h, y2: L.m }])
    assert.deepEqual(A[ID](input, {}), { ...T.compareCorrelations(input, {}), analysis: ID });
  R({ j: L.j, k: L.k, h: L.h, holders1: cages }, {}, 'field_not_taken', 'holders1');
});
