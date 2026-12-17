// Batch 5 (25 Nov 2026): the thirteen ids at the front door (index.mjs). The numbers are tested in diversity,
// distances, clusters, modelavg .test.mjs and ../../power/test/precision.test.mjs; here: registration, other
// spellings, and that a refused or broken input comes back as the usual refusal { ok: false, analysis, reason },
// never a throw and never NaN. Run: node --test engine/results/test/batch5-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const IDS = { diversity: 'diversity', rarefaction: 'diversity', jaccard: 'distances', gower: 'distances', mahalanobis: 'distances', kmeans: 'clusters', silhouette: 'clusters',
  akaikeweights: 'modelavg', modelaverage: 'modelavg', averagelinear: 'modelavg', widthmean: 'precision', widthproportion: 'precision', widthdifference: 'precision' };

test('the thirteen ids are registered with their parts and other spellings; every part loaded', () => {
  for (const [id, part] of Object.entries(IDS)) { assert.equal(META[id].part, part, id); assert.equal(typeof A[id], 'function', id); }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries({ alpha_diversity: 'diversity', shannon: 'diversity', simpson: 'diversity', rarefied_richness: 'rarefaction', jaccard_distance: 'jaccard', gower_distance: 'gower',
    mahalanobis_distance: 'mahalanobis', k_means: 'kmeans', silhouette_width: 'silhouette', akaike_weights: 'akaikeweights', model_average: 'modelaverage', average_linear: 'averagelinear',
    width_mean: 'widthmean', width_proportion: 'widthproportion', width_difference: 'widthdifference' })) {
    assert.equal(ALIASES[alias], id); assert.strictEqual(A[alias], A[id]);
  }
});

test('an accepted call through the front door names its id as the analysis', () => {
  const X = [[1, 2], [2, 1], [3, 5], [4, 3], [9, 9], [8, 9.5]];
  const calls = { diversity: [[5, 3, 1]], rarefaction: [[5, 3, 1], { sample: 4 }], jaccard: [X], gower: [{ columns: { a: [1, 2, 3], b: ['x', 'y', 'x'] } }], mahalanobis: [X], kmeans: [X, { k: 2 }],
    silhouette: [{ matrix: X, groups: [1, 1, 1, 1, 2, 2] }], akaikeweights: [[{ aic: 10 }, { aic: 12 }]],
    modelaverage: [[{ logLik: -10, k: 3, n: 20, coefficients: { b: 1 }, se: { b: 0.2 } }, { logLik: -11, k: 2, n: 20, coefficients: { c: 2 }, se: { c: 0.3 } }]],
    averagelinear: [{ data: { y: [1, 3, 2, 5, 4, 7], x: [1, 2, 3, 4, 5, 6], w: [2, 1, 4, 3, 6, 6] }, response: 'y', models: [['x'], ['x', 'w']] }, { criterion: 'aic' }],
    widthmean: [{ sd: 1, halfWidth: 0.5 }], widthproportion: [{ p: 0.4, width: 0.2 }], widthdifference: [{ sd: 1, halfWidth: 0.5 }] };
  assert.deepEqual(Object.keys(calls).sort(), Object.keys(IDS).sort());
  for (const [id, args] of Object.entries(calls)) {
    const r = A[id](...args);
    assert.equal(r.ok, true, `${id}: ${r.reason}`); assert.equal(r.analysis, id); assert.ok(Array.isArray(r.warnings), id);
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), id + ': NaN or Infinity');
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r, id + ': JSON round trip');
  }
});

test('refused and broken inputs: the usual refusal shape with the id and a reason, never a throw, never NaN', () => {
  const bad = [undefined, null, 0, 'x', [], {}, [null], [[1, 2], [3]], [[1, 2], [3, 4]], [[1, NaN], [3, 4]], [[0, 0], [0, 0]], [-1, 2], [1e308, 1e308], { matrix: 'x' }, { matrix: [[1, 2], [1, 2], [1, 2]] }, { matrix: [[1], [2], [3]], groups: [1, 1, 1] },
    { columns: { a: [1, 2], b: [1] } }, { columns: { a: [null, null] } }, { counts: [[1, 2], []] }, { distances: [[0, 1], [1, 0]], groups: ['a', 'b'] }, [{ aic: NaN }], [{ logLik: 1e308, k: 1, n: 5 }, { logLik: -1e308, k: 1, n: 5 }],
    { data: { y: [1, 2, 3] }, response: 'y', models: [[]] }, { data: { y: [1, 1, 1, 1], x: [1, 2, 3, 4] }, response: 'y', models: [['x']] }, { sd: 0, halfWidth: 1 }, { sd: 1e300, halfWidth: 1e-300 }, { p: 2, halfWidth: 0.1 }, { p: 0.5, halfWidth: 1e-300 }, { sd: 1, width: -1 }];
  for (const id of Object.keys(IDS)) for (const input of bad) for (const options of [undefined, null, { level: 7 }, { k: 2 }, { k: 2, seed: 'x' }, { sample: 0 }, { form: 'abundance' }, { criterion: 'aic' }, { cov: [[1, 0], [0, 0]] }]) {
    let r;
    assert.doesNotThrow(() => { r = A[id](input, options); }, id);
    assert.equal(typeof r, 'object'); assert.equal(typeof r.ok, 'boolean', id);
    assert.ok(r.reason !== 'internal_error', `${id}: ${JSON.stringify(input)} ${JSON.stringify(options)} gave ${r.detail}`);
    if (!r.ok) { assert.equal(r.analysis, id, `${id}: ${JSON.stringify(r)}`); assert.equal(typeof r.reason, 'string', id); assert.ok(/^[a-z0-9_]+$/.test(r.reason), id + ': ' + r.reason); }
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), `${id}: NaN or Infinity for ${JSON.stringify(input)} ${JSON.stringify(options)}`);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r, id + ': JSON round trip');
  }
});
