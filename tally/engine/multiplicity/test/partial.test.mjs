// S3: 8.4 partial and semi-partial correlation against numpy least-squares residuals, scipy t and statsmodels OLS
// (test/reference.json, make_reference.py), with the experimental-unit checks and the refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partialCorrelation, loadDist } from '../index.mjs';
import { ref } from './common.mjs';

const before = partialCorrelation({ x: [1, 2, 3, 4, 5], y: [2, 1, 4, 3, 5] });
await loadDist();
const worst = {};
const near = (key, got, want, tol) => { const d = Math.abs(got - want); worst[key] = Math.max(worst[key] || 0, d); assert.ok(d <= tol, `${key}: got ${got}, want ${want}`); };

for (const c of ref.partial) {
  test(`${c.id} matches numpy and statsmodels`, () => {
    const out = partialCorrelation({ x: c.x, y: c.y, z: c.z });
    assert.equal(out.ok, true, out.reason);
    for (const part of ['partial', 'semipartial']) {
      const g = out[part], w = c[part];
      near(part + '.r', g.r, w.r, 1e-12); near(part + '.t', g.t, w.t, 1e-9 * Math.max(1, Math.abs(w.t)));
      assert.equal(g.df, w.df);
      near(part + '.p', g.p, w.p, 1e-12 + 1e-9 * w.p);
      if (part === 'semipartial' && c.x.length < 150) { // large-sample interval only from n 150 (review round 1, row 9)
        assert.equal(g.ci, null); assert.equal(g.ciReason, 'semipartial_interval_small_n');
      } else { near(part + '.ci', g.ci[0], w.ci[0], 1e-12); near(part + '.ci', g.ci[1], w.ci[1], 1e-12); }
    }
    near('r2', out.semipartial.r2Full, c.semipartial.r2Full, 1e-12); near('r2', out.semipartial.r2Reduced, c.semipartial.r2Reduced, 1e-12);
    near('olsP', out.partial.p, c.olsP, 1e-12 + 1e-9 * c.olsP);
  });
}

test('without covariates the partial and semi-partial are the ordinary Pearson r', () => {
  const c = ref.partial.find((c) => c.z.length === 0), out = partialCorrelation({ x: c.x, y: c.y });
  assert.ok(Math.abs(out.partial.r - out.semipartial.r) < 1e-14);
});

test('invariants: |semi-partial| <= |partial|, same sign, both in [-1, 1], interval holds the estimate', () => {
  for (const c of ref.partial) {
    const o = partialCorrelation({ x: c.x, y: c.y, z: c.z });
    assert.ok(Math.abs(o.semipartial.r) <= Math.abs(o.partial.r) + 1e-15);
    assert.ok(Math.sign(o.semipartial.r) === Math.sign(o.partial.r));
    for (const part of [o.partial, o.semipartial]) if (part.ci !== null || part !== o.semipartial) assert.ok(part.ci[0] <= part.r && part.r <= part.ci[1] && part.ci[0] >= -1 && part.ci[1] <= 1);
  }
});

test('experimental units: repeated subject ids are refused; nested rows without ids give the warning', () => {
  const c = ref.partial[0], n = c.x.length;
  const ok = partialCorrelation({ x: c.x, y: c.y, z: c.z, subject: c.x.map((_, i) => 'm' + i) });
  assert.equal(ok.ok, true); assert.deepEqual(ok.notes, []);
  // nested: each mouse measured twice (technical replicates), ids given
  const twice = (v) => v.flatMap((u) => [u, u]);
  const nested = { x: twice(c.x), y: twice(c.y), z: c.z.map(twice), subject: twice(c.x.map((_, i) => 'm' + i)) };
  const refused = partialCorrelation(nested);
  assert.equal(refused.ok, false); assert.equal(refused.reason, 'repeated_subjects'); assert.equal(refused.subjects, n);
  // the same nested data without ids: runs, but warns
  const warned = partialCorrelation({ ...nested, subject: undefined });
  assert.ok(warned.notes.includes('duplicate_rows')); assert.ok(warned.notes.includes('rows_taken_as_independent_subjects'));
});

test('bad input is refused, never thrown', () => {
  assert.equal(before.reason, 'distributions_not_loaded');
  const x = [1, 2, 3, 4, 5, 6], y = [2, 1, 4, 3, 6, 5];
  const cases = [
    [undefined, 'x_missing'], [{}, 'x_missing'], [{ x: [], y: [] }, 'x_missing'], [{ x }, 'y_missing'],
    [{ x, y, z: [1, 2] }, 'z_bad'], [{ x, y: [1, 2] }, 'lengths_differ'], [{ x, y, z: [[1, 2]] }, 'lengths_differ'],
    [{ x: [1, NaN, 3, 4, 5, 6], y }, 'not_numbers'], [{ x, y: [1, 2, 3, 4, 5, '6'] }, 'not_numbers'],
    [{ x, y, level: 1 }, 'bad_level'], [{ x, y, subject: [1, 2] }, 'subject_bad'], [{ x, y, subject: [1, 2, 3, 4, 5, null] }, 'subject_bad'],
    [{ x: [1, 2, 3], y: [3, 1, 2] }, 'too_few_rows'], [{ x, y, z: [[1, 2, 3, 4, 5, 7], [2, 4, 6, 8, 10, 14]] }, 'covariates_collinear'],
    [{ x, y, z: [[5, 5, 5, 5, 5, 5]] }, 'covariates_collinear'], [{ x, y, z: [x.map((v) => 2 * v + 1)] }, 'x_explained_by_covariates'],
    [{ x, y, z: [y] }, 'y_explained_by_covariates'], [{ x: [3, 3, 3, 3, 3, 3], y }, 'x_explained_by_covariates'],
  ];
  for (const [input, reason] of cases) {
    let out; assert.doesNotThrow(() => { out = partialCorrelation(input); });
    assert.equal(out.ok, false, JSON.stringify(input)); assert.equal(out.reason, reason, JSON.stringify(input));
  }
  const perfect = partialCorrelation({ x, y: x.map((v) => 3 * v) });
  assert.equal(perfect.partial.r, 1); assert.equal(perfect.partial.p, 0);
});

test('largest differences from the references', () => { console.log('S3 max |diff|', JSON.stringify(worst)); });
