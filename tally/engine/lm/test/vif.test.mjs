// lm.vif against R (vif-refs.json: C8.5.vif.1, also NumPy and statsmodels; B1.vif.1, R 4.3.3 car::vif, n = 30 with
// x1 and x2 correlated about 0.9), against the auxiliary regressions (a second route), rules that always hold,
// and every refusal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const cases = new Map(JSON.parse(readFileSync(here('./vif-refs.json'), 'utf8')).cases.map(c => [c.id, c]));
const lm = createLm({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const dataOf = a => ({ ...Object.fromEntries(a.columns.map((n, j) => [n, a.x.map(r => r[j])])), y: a.y });
const TIGHT = { rel: 1e-9, abs: 1e-12 };

for (const id of ['C8.5.vif.1', 'B1.vif.1']) test(id + ': VIF and tolerance of every predictor', () => {
  const c = cases.get(id), e = c.expect, a = c.args, d = dataOf(a);
  const rows = lm.vif(lm.fit({ response: 'y', terms: a.columns }, d));
  assert.deepEqual(rows.map(r => r.term), a.columns);
  for (const r of rows) {
    near(r.vif, e['vif.' + r.term], c.tol, 'vif.' + r.term);
    if (('tolerance.' + r.term) in e) near(r.tolerance, e['tolerance.' + r.term], c.tol, 'tolerance.' + r.term);
    if (('handVif.' + r.term) in e) near(r.vif, e['handVif.' + r.term], c.tol, 'handVif.' + r.term);
    if (('r2' + r.term) in e) near(r.r2, e['r2' + r.term], c.tol, 'r2' + r.term);
    // second route: 1 / (1 - R squared) of this predictor on the others
    near(r.vif, 1 / (1 - lm.fit({ response: r.term, terms: a.columns.filter(m => m !== r.term) }, d).r2), TIGHT, 'auxiliary ' + r.term);
  }
});

test('rules that always hold', () => {
  const a = cases.get('B1.vif.1').args, d = dataOf(a), base = lm.vif(lm.fit({ response: 'y', terms: a.columns }, d));
  // the response plays no part; nor do the units or the order of the predictors
  const other = lm.vif(lm.fit({ response: 'y2', terms: a.columns }, { ...d, y2: a.y.map((v, i) => v * v - i) }));
  const moved = lm.vif(lm.fit({ response: 'y', terms: a.columns }, { ...d, x1: d.x1.map(v => 1000 * v - 3), x3: d.x3.map(v => -v / 7) }));
  const turned = lm.vif(lm.fit({ response: 'y', terms: [...a.columns].reverse() }, d));
  base.forEach((r, j) => {
    near(other[j].vif, r.vif, TIGHT, 'response'); near(moved[j].vif, r.vif, TIGHT, 'units'); near(turned[a.columns.length - 1 - j].vif, r.vif, TIGHT, 'order');
    assert.ok(r.vif >= 1); near(r.tolerance, 1 / r.vif, TIGHT, 'tolerance'); near(r.r2, 1 - r.tolerance, TIGHT, 'r2');
  });
  // two predictors: both VIFs are 1 / (1 - r^2)
  const two = lm.vif(lm.fit({ response: 'y', terms: ['x1', 'x2'] }, d)), n = d.x1.length, mean = v => v.reduce((s, x) => s + x, 0) / n;
  const m1 = mean(d.x1), m2 = mean(d.x2), s12 = d.x1.reduce((s, x, i) => s + (x - m1) * (d.x2[i] - m2), 0);
  const r2 = s12 * s12 / (d.x1.reduce((s, x) => s + (x - m1) ** 2, 0) * d.x2.reduce((s, x) => s + (x - m2) ** 2, 0));
  near(two[0].vif, 1 / (1 - r2), TIGHT, 'two predictors'); near(two[1].vif, two[0].vif, TIGHT, 'two predictors, same');
  // orthogonal predictors: exactly no inflation
  const orth = lm.vif(lm.fit({ response: 'y', terms: ['a', 'b'] }, { a: [-1, 1, -1, 1, -1, 1, -1, 1], b: [-1, -1, 1, 1, -1, -1, 1, 1], y: [1, 3, 2, 5, 2, 2, 4, 6] }));
  for (const r of orth) near(r.vif, 1, TIGHT, 'orthogonal');
  // a two-level factor is one column and is allowed
  const g = d.x1.map((v, i) => (i % 3 ? 'a' : 'b')), withFactor = lm.vif(lm.fit({ response: 'y', terms: ['x1', 'x2', 'g'] }, { ...d, g }));
  assert.equal(withFactor.length, 3);
  near(withFactor[2].vif, 1 / (1 - lm.fit({ response: 'gi', terms: ['x1', 'x2'] }, { ...d, gi: g.map(v => +(v === 'b')) }).r2), TIGHT, 'two-level factor');
  // case weights: whole-number weights are the same as repeating the rows; a zero weight leaves the row out
  const w = d.x1.map((v, i) => i % 3), rep = k => Object.fromEntries(Object.entries(d).map(([n, v]) => [n, v.flatMap((x, i) => new Array(k(i)).fill(x))]));
  const weighted = lm.vif(lm.fit({ response: 'y', terms: a.columns, weights: w }, d)), repeated = lm.vif(lm.fit({ response: 'y', terms: a.columns }, rep(i => w[i])));
  weighted.forEach((r, j) => near(r.vif, repeated[j].vif, TIGHT, 'weights ' + r.term));
  // missing values dropped: the same as fitting the complete rows
  const holes = { ...d, x2: d.x2.map((v, i) => (i === 4 ? null : v)) }, keep = i => (i === 4 ? 0 : 1);
  const dropped = lm.vif(lm.fit({ response: 'y', terms: a.columns, missing: 'drop' }, holes)), complete = lm.vif(lm.fit({ response: 'y', terms: a.columns }, rep(keep)));
  dropped.forEach((r, j) => near(r.vif, complete[j].vif, TIGHT, 'missing ' + r.term));
});

test('invalid input throws a clear lm error, never a number', () => {
  const a = cases.get('B1.vif.1').args, d = dataOf(a), err = re => ({ name: 'TypeError', message: re });
  for (const bad of [null, undefined, {}, 3, { terms: [] }]) assert.throws(() => lm.vif(bad), err(/^lm: vif needs a fit made by lm\.fit$/));
  assert.throws(() => lm.vif(lm.fit({ response: 'y', terms: ['x1'] }, d)), err(/^lm: vif needs 2 or more terms$/));
  assert.throws(() => lm.vif(lm.fit({ response: 'y', terms: a.columns, intercept: false }, d)), err(/^lm: vif needs a model with an intercept$/));
  // a predictor that is a combination of the others, and one with no spread
  assert.throws(() => lm.vif(lm.fit({ response: 'y', terms: ['x1', 'x2', 'sum'] }, { ...d, sum: d.x1.map((v, i) => v + 2 * d.x2[i]) })), err(/^lm: vif cannot be computed: these columns cannot be estimated: sum$/));
  assert.throws(() => lm.vif(lm.fit({ response: 'y', terms: ['x1', 'x2', 'flat'] }, { ...d, flat: d.x1.map(() => 4) })), err(/cannot be estimated: flat$/));
  // a factor of three levels: generalised VIF is not built
  const g3 = d.x1.map((v, i) => 'abc'[i % 3]);
  assert.throws(() => lm.vif(lm.fit({ response: 'y', terms: ['x1', 'g3'] }, { ...d, g3 })), err(/^lm: vif needs one column per term; more in: g3$/));
  // bad data never reaches vif: lm.fit refuses it first
  assert.throws(() => lm.fit({ response: 'y', terms: ['x1', 'x2'] }, { ...d, x2: d.x2.map((v, i) => (i ? v : NaN)) }), { name: 'TypeError' });
  assert.throws(() => lm.fit({ response: 'y', terms: ['x1', 'x2'] }, { y: [], x1: [], x2: [] }), { name: 'TypeError' });
});
