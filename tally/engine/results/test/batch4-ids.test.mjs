// Batch 4 (24 Nov 2026): the ten ids at the front door (index.mjs). The numbers are tested in describe, shape,
// mestimators, plateau and nondetects .test.mjs; here: registration, other spellings, and that a refused or
// broken input comes back as the usual refusal { ok: false, analysis, reason }, never a throw.
// Run: node --test engine/results/test/batch4-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const IDS = { harmonicmean: 'describe', weightedmean: 'describe', trimmedmean: 'describe', winsorised: 'describe', mad: 'describe', skewness: 'describe', mestimators: 'describe',
  linearplateau: 'fits', quadraticplateau: 'fits', nondetects: 'nondetects' };

test('the ten ids are registered with their parts and other spellings; every part loaded', () => {
  for (const [id, part] of Object.entries(IDS)) { assert.equal(META[id].part, part, id); assert.equal(typeof A[id], 'function', id); }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries({ harmonic_mean: 'harmonicmean', weighted_mean: 'weightedmean', trimmed_mean: 'trimmedmean', winsorized: 'winsorised', winsorised_mean: 'winsorised', median_absolute_deviation: 'mad',
    skew_kurtosis: 'skewness', kurtosis: 'skewness', m_estimators: 'mestimators', huber: 'mestimators', linear_plateau: 'linearplateau', quadratic_plateau: 'quadraticplateau', below_detection_limit: 'nondetects', non_detects: 'nondetects' })) {
    assert.equal(ALIASES[alias], id); assert.strictEqual(A[alias], A[id]);
  }
  assert.deepEqual(META.linearplateau.options, { model: 'linear' }); assert.deepEqual(META.quadraticplateau.options, { model: 'quadratic' });
});

test('refused and broken inputs: the usual refusal shape with the id and a reason, never a throw', () => {
  const bad = [undefined, null, 0, 'x', [], {}, [null], [[1, 2], [3]], { values: 'x' }, { values: [1, 2], weights: [1] }, { x: [1, 2, 3], y: [1, 2] }, { values: [1, 2, 3], below: [true] }, [{ name: 'a', values: [1, NaN] }, { name: 'b', values: [] }],
    { x: [1, 2, 3, 4], y: [1, 1, 1, 1] }, { values: [1, 1, 1, 1], below: [false, false, false, false] }, [1, 1, 1, 1, 1, 1]];
  for (const id of Object.keys(IDS)) for (const input of bad) for (const options of [undefined, null, { level: 7 }, { trim: 0.9 }]) {
    let r;
    assert.doesNotThrow(() => { r = A[id](input, options); }, id);
    assert.equal(typeof r, 'object'); assert.equal(typeof r.ok, 'boolean', id);
    if (!r.ok) { assert.equal(r.analysis, id, `${id}: ${JSON.stringify(r)}`); assert.equal(typeof r.reason, 'string', id); assert.ok(/^[a-z0-9_]+$/.test(r.reason), id + ': ' + r.reason); }
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r, id + ': JSON round trip');
  }
});
