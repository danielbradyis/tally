// Batch 4, review fix 2 (24 Nov 2026): the unit column (the cage, plot, tank each value belongs to) may be spelt `holder`
// or `holders`, in the input or in the options, for every batch 4 id: the same n and the same result, or the same
// refusal. A key that only looks like one (other capitals) is refused, never ignored: an ignored unit column means the
// wrong n. Run: node --test engine/results/test/batch4-units.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
// 10 cages, 2 larvae each (20 values); 18 plots, 4 plants each at 6 doses (72 values)
const values = Array.from({ length: 20 }, (_, i) => 5 + 2 * Math.sin(1 + 1.7 * Math.floor(i / 2)) + 0.3 * Math.cos(3 * i) + (i === 4 ? 6 : 0)), cages = values.map((_, i) => 'cage' + Math.floor(i / 2));
const px = [], py = [], plots = [];
for (let p = 0; p < 18; p++) for (let k = 0; k < 4; k++) { const d = 20 * (p % 6); px.push(d); py.push(2 + 0.1 * Math.min(d, 55) + 0.3 * Math.sin(3 * p + 1) + 0.2 * Math.cos(7 * k + p)); plots.push('plot' + p); }
const DESCRIBE = { harmonicmean: {}, trimmedmean: { trim: 0.1 }, winsorised: { trim: 0.1 }, mad: {}, skewness: {}, mestimators: {} };

test('describe ids: holder and holders, in the input, the group form or the options, give the same n (10 cages, not 20 larvae) and the same result', () => {
  for (const [id, opt] of Object.entries(DESCRIBE)) {
    const ways = [A[id]({ values, holders: cages }, opt), A[id]({ values, holder: cages }, opt), A[id]([{ name: 'w', values, holders: cages }], opt), A[id]([{ name: 'w', values, holder: cages }], opt),
      A[id](values, { ...opt, holders: cages }), A[id](values, { ...opt, holder: cages }), A[id]({ values, holder: cages, holders: cages.slice() }, opt)];
    ways.forEach((r, i) => { assert.equal(r.ok, true, `${id} way ${i}: ${r.reason}`); assert.equal(r.n, 10, `${id} way ${i}`); assert.equal(r.unit, 'holder_means', `${id} way ${i}`); assert.deepEqual(r, ways[0], `${id} way ${i}`); });
    assert.equal(A[id](values, opt).n, 20, id + ' without holders');
  }
});

test('plateau ids: holder and holders, in the data or the options, give n 18 and df 15 (plots), not 72 and 69 (plants)', () => {
  for (const id of ['linearplateau', 'quadraticplateau']) {
    const ways = [A[id]({ x: px, y: py, holder: plots }), A[id]({ x: px, y: py, holders: plots }), A[id]({ x: px, y: py }, { holder: plots }), A[id]({ x: px, y: py }, { holders: plots })];
    ways.forEach((r, i) => { assert.equal(r.ok, true, `${id} way ${i}: ${r.reason}`); assert.equal(r.n, 18, `${id} way ${i}`); assert.equal(r.df, 15, `${id} way ${i}`); assert.equal(r.unit, 'holder_means'); assert.deepEqual(r, ways[0], `${id} way ${i}`); });
    const plants = A[id]({ x: px, y: py }); assert.equal(plants.n, 72); assert.equal(plants.df, 69);
  }
});

test('ids that cannot use holders refuse them under either spelling, in the input or the options', () => {
  const below = values.map((v, i) => i % 5 === 0), weights = values.map((_, i) => 1 + (i % 3));
  for (const key of ['holder', 'holders']) {
    for (const r of [A.nondetects({ values, below, [key]: cages }), A.nondetects({ values, below }, { [key]: cages })]) { assert.equal(r.ok, false, 'nondetects ' + key); assert.equal(r.reason, 'holders_not_supported'); assert.equal(r.km, undefined); }
    for (const r of [A.weightedmean({ values, weights, [key]: cages }), A.weightedmean({ values, weights }, { [key]: cages })]) { assert.equal(r.ok, false, 'weightedmean ' + key); assert.equal(r.reason, 'holders_not_supported'); assert.equal(r.weightedMean, undefined); }
  }
  assert.equal(A.nondetects({ values, below }).ok, true); assert.equal(A.weightedmean({ values, weights }).ok, true);
});

test('a key that only looks like holder or holders (other capitals) is refused for every id, never ignored; two columns that differ are refused', () => {
  const below = values.map((v, i) => i % 5 === 0), weights = values.map((_, i) => 1 + (i % 3));
  const INPUT = { ...Object.fromEntries(Object.keys(DESCRIBE).map(id => [id, { values }])), weightedmean: { values, weights }, nondetects: { values, below }, linearplateau: { x: px, y: py }, quadraticplateau: { x: px, y: py } };
  for (const [id, input] of Object.entries(INPUT)) {
    const col = id.endsWith('plateau') ? plots : cages;
    for (const key of ['Holder', 'Holders', 'HOLDER', 'HOLDERS', 'hOlders']) {
      for (const r of [A[id]({ ...input, [key]: col }, DESCRIBE[id]), A[id](input, { ...DESCRIBE[id], [key]: col })]) { assert.equal(r.ok, false, `${id} ${key}`); assert.equal(r.reason, 'holder_key_misspelt', `${id} ${key}`); assert.equal(r.analysis, id); }
    }
    const other = col.map((h, i) => (i === 0 ? 'another' : h)), r = A[id]({ ...input, holder: col, holders: other }, DESCRIBE[id]);
    assert.equal(r.ok, false, id); assert.equal(r.reason, 'holder_and_holders_differ', id);
  }
  // null or undefined under either key means no unit column
  assert.equal(A.mad({ values, holder: null, holders: undefined }).n, 20);
});
