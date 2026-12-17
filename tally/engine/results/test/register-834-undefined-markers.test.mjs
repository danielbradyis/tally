// 8.34 at the front door (job polish-psych-b step 4, 26 Nov 2026; fresh review of a21af78e5, finding 1). The front
// door picked the form of compare_correlations by which keys are present, the file (basictests/correlations.mjs) by
// which values are given. A marker of the no-shared-variable form (r34, r14, r24, m) present with the value undefined
// therefore passed the front door's field check and ran as the overlapping test: { j, k, h, m: undefined } and
// { r12, r13, r23, n, r34: undefined } gave ok with kind dependent_overlapping. Wanted: field_not_taken, naming the
// field. Written before the fix (tests 1 and 2 failed). The sibling fields of every form are checked too: a field of
// another form with the value undefined is refused by name, never dropped.
// Run: node --test engine/results/test/register-834-undefined-markers.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load(), ID = 'compare_correlations';
const L = { j: [3.1, 3.4, 2.9, 4.0, 4.2, 3.8, 2.5, 2.7, 2.6, 3.6, 3.3, 3.9, 3.0, 3.2, 2.8],
  k: [11, 12, 10, 15, 16, 14, 9, 10, 9, 13, 12, 14, 11, 10, 12], h: [5, 6, 5, 7, 7, 6, 4, 4, 5, 6, 6, 7, 5, 6, 5],
  m: [21, 22, 21, 24, 23, 24, 20, 20, 21, 22, 23, 23, 22, 21, 21] };
const ex = { r12: 0.1038, r34: 0.2679, r13: 0.0257, r14: 0.1713, r23: 0.3213, r24: 0.4731, n: 291 };
const MARKERS = ['r34', 'r14', 'r24', 'm'];
// one complete input of each of the six forms
const FORMS = {
  independentR: { r1: 0.5, n1: 40, r2: 0.3, n2: 50 },
  independentRaw: { x1: L.j, y1: L.k, x2: L.h.slice(0, 12), y2: L.m.slice(0, 12) },
  overlappingR: { r12: 0.5, r13: 0.3, r23: 0.2, n: 40 },
  overlappingRaw: { j: L.j, k: L.k, h: L.h },
  nonoverlappingR: ex,
  nonoverlappingRaw: L,
};
const KEYS = [...new Set(Object.values(FORMS).flatMap(Object.keys)), 'holders', 'holders1', 'holders2'];
const refusedField = (input, field) => { const r = A[ID](input, {});
  assert.equal(r.ok, false, `${JSON.stringify(Object.keys(input))} with ${field} undefined ran as ${r.kind}`);
  assert.equal(r.analysis, ID); assert.equal(r.reason, 'field_not_taken', JSON.stringify(r).slice(0, 200)); assert.equal(r.field, field); };

test('8.34: the two inputs of the review are refused by the name of the undefined marker', () => {
  refusedField({ j: L.j, k: L.k, h: L.h, m: undefined }, 'm');
  refusedField({ r12: 0.5, r13: 0.3, r23: 0.2, n: 40, r34: undefined }, 'r34');
  refusedField({ r12: 0.5, r13: 0.3, r23: 0.2, n: 40, r24: undefined }, 'r24');
  refusedField({ r12: 0.5, r13: 0.3, r23: 0.2, n: 40, r14: undefined }, 'r14');
});

test('8.34: every form, complete, runs; with any marker set to undefined it is refused by that name, wherever the key stands', () => {
  for (const [name, input] of Object.entries(FORMS)) {
    assert.equal(A[ID](input, {}).ok, true, name);
    for (const mk of MARKERS) {
      refusedField({ ...input, [mk]: undefined }, mk);                       // key last (or in its place), value undefined
      const { [mk]: _, ...rest } = input; refusedField({ [mk]: undefined, ...rest }, mk);   // key first
    }
  }
});

test('8.34: no input with an undefined field runs as another kind than the same input without that field', () => {
  // sibling fields of every form: whatever key is added with the value undefined, the answer is either a refusal or
  // exactly the result of the input without it (holders: undefined is "not given")
  let ran = 0, refused = 0;
  for (const [name, input] of Object.entries(FORMS)) {
    const plain = A[ID](input, {});
    for (const key of KEYS) for (const first of [false, true]) {
      const { [key]: _, ...rest } = input, withKey = first ? { [key]: undefined, ...rest } : { ...rest, [key]: undefined };
      const r = A[ID](withKey, {}), without = A[ID](rest, {});
      if (r.ok) { ran++; assert.deepEqual(r, without, `${name} with ${key} undefined`); assert.ok(!MARKERS.includes(key), `${name}: marker ${key} undefined ran`);
        if (key in input === false) assert.deepEqual(r, plain); }
      else { refused++; assert.equal(typeof r.reason, 'string'); }
    }
  }
  assert.ok(ran > 0 && refused > 0, `ran ${ran}, refused ${refused}`);
});
