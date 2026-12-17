// ord.multinomial with `cluster`: cluster-robust sandwich covariance (G / (G - 1) only), t on
// G - 1 df per coefficient, Wald F(q, G - 1) per term, refusals. References: r-cluster.json from
// r-cluster.R (nnet::multinom + sandwich::vcovCL(type = 'HC0', cadjust = TRUE); numbers only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('r-cluster.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const ord = createOrdinal({ la, dist });
const close = (got, want, rel, abs = 1e-12) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
function misses(label, got, want, rel, abs, out = []) {
  if (Array.isArray(want)) { assert.equal(got.length, want.length, label + ': length'); want.forEach((w, i) => misses(label + '[' + i + ']', got[i], w, rel, abs, out)); }
  else if (!close(got, want, rel, abs)) out.push(`${label}: got ${got}, expected ${want}`);
  return out;
}
const terms = (c) => (c.names.length > c.groups.length ? ['g', 'x'] : ['g']);
const run = (c, extra = {}, data = c.data) => ord.multinomial({ response: 'y', terms: terms(c), factors: { g: c.groups }, cluster: 'holder', ...extra }, data);
const byId = (id) => R.cases.find((c) => c.id === id);

test('reference fits converged in R (score sums near zero)', () => {
  for (const c of R.cases) assert.ok(c.gradMax < 1e-10, c.id + ' ' + c.gradMax);
});

test('estimates, model and clustered SEs, the whole clustered covariance, against nnet + sandwich::vcovCL', () => {
  let values = 0;
  for (const c of R.cases) {
    const f = run(c);
    assert.equal(f.ok, true, c.id + ': ' + f.reason);
    assert.equal(f.cluster.clusters, c.G); assert.equal(f.cluster.df, c.G - 1);
    assert.ok(close(f.cluster.correction, c.G / (c.G - 1), 1e-15));
    const bad = [
      ...misses(c.id + ' coef', f.coefficients, c.coef, 1e-7, 1e-9),
      ...misses(c.id + ' se(model)', f.se, c.seModel, 1e-5),
      ...misses(c.id + ' se(cluster)', f.cluster.se, c.seCluster, 1e-5),
    ];
    const big = Math.max(...c.vcovCL.flat().map(Math.abs));
    bad.push(...misses(c.id + ' vcovCL', f.cluster.cov, c.vcovCL, 0, 1e-5 * big));
    assert.ok(close(f.logLik, c.logLik, 1e-10), c.id + ' logLik');
    assert.deepEqual(bad, []);
    values += c.coef.flat().length * 3 + c.vcovCL.flat().length;
  }
  assert.ok(values > 100);
});

test('Wald F(q, G - 1) per term, and its refusal where the clustered block is singular', () => {
  for (const c of R.cases) {
    const f = run(c);
    for (const want of c.tests) {
      const got = f.cluster.terms.find((t) => t.term === want.term);
      assert.ok(got, c.id + ' ' + want.term);
      if (!want.ok) { assert.equal(got.ok, false, c.id + ' ' + want.term); assert.equal(got.reason, 'more-coefficients-than-clusters'); continue; }
      assert.equal(got.ok, true, c.id + ' ' + want.term + ' ' + got.reason);
      assert.deepEqual([got.df1, got.df2], [want.df1, want.df2]);
      assert.deepEqual(misses(c.id + ' ' + want.term, [got.statistic, got.p], [want.F, want.p], 1e-5), []);
    }
  }
  assert.equal(byId('singular-five').tests[0].ok, false); // refused in R (rank 2 of 4) as here
  assert.equal(byId('rank-short').tests[0].ok, true);     // a group with 2 holders for 3 categories: an F in R as here
});

test('t on G - 1 df per coefficient: interval and P; a one-column term test is the square of its t', () => {
  const c = byId('group-and-x'), f = run(c), df = c.G - 1, tq = dist.tInv(0.975, df);
  assert.ok(df === 12 && close(tq, 2.17881282966723, 1e-12)); // R qt(0.975, 12)
  f.cluster.statistic.forEach((row, k) => row.forEach((t, j) => {
    const b = c.coef[k][j], se = c.seCluster[k][j];
    assert.ok(close(t, b / se, 1e-5));
    assert.ok(close(f.cluster.pValues[k][j], dist.tTwoSided(b / se, df), 1e-5));
    assert.deepEqual(misses('ci', f.cluster.rrrWald[k][j], [Math.exp(b - tq * se), Math.exp(b + tq * se)], 1e-5), []);
  }));
  // two groups, two outcomes: the x term has 2 coefficients; check F for a single coefficient via a 2-category fit
  const two = { ...c.data }, keep = two.y.map((v) => v !== 'c');
  for (const k of Object.keys(two)) two[k] = two[k].filter((_, i) => keep[i]);
  const g = run(c, {}, two), xt = g.cluster.terms.find((t) => t.term === 'x'), j = g.names.indexOf('x');
  assert.equal(xt.df1, 1);
  assert.ok(close(xt.statistic, g.cluster.statistic[0][j] ** 2, 1e-10));
  assert.ok(close(xt.p, g.cluster.pValues[0][j], 1e-8));
});

test('refusals: fewer than 5 clusters (whole fit); more coefficients than clusters; missing holder throws', () => {
  const c = byId('three-groups'), hs = [...new Set(c.data.holder)];
  const four = ['h2', 'h13', 'h18', 'h20'], d = { ...c.data }, keep = d.holder.map((h) => four.includes(h));
  for (const k of Object.keys(d)) d[k] = d[k].filter((_, i) => keep[i]);
  const f = run(c, {}, d);
  assert.deepEqual([f.ok, f.reason, f.clusters], [false, 'too-few-clusters', 4]);
  // 5 holders, 3 groups (2, 2, 1) x 3 categories: 4 group coefficients = G - 1, but the clustered block has rank 2
  const g = run(byId('singular-five'));
  assert.equal(g.ok, true);
  assert.deepEqual([g.cluster.terms[0].ok, g.cluster.terms[0].reason, g.cluster.terms[0].condition], [false, 'more-coefficients-than-clusters', 'singular']);
  // q > G - 1: 5 holders (2, 2, 1 over three groups), 4 categories, every holder with every category (no separation): q = 6 > 4
  const hq = { y: [], g: [], holder: [] }, cats = ['a', 'b', 'c', 'd'];
  [['ctrl', 'p'], ['ctrl', 'q'], ['high', 'r'], ['high', 's'], ['low', 't']].forEach(([grp, h], i) => {
    for (let r = 0; r < 4 + (i % 3); r++) { hq.y.push(cats[(r + i) % 4]); hq.g.push(grp); hq.holder.push(h); }
  });
  const q6 = ord.multinomial({ response: 'y', terms: ['g'], factors: { g: ['ctrl', 'high', 'low'] }, cluster: 'holder' }, hq);
  assert.equal(q6.ok, true, q6.reason);
  assert.deepEqual([q6.cluster.terms[0].df1, q6.cluster.terms[0].reason, q6.cluster.terms[0].condition], [6, 'more-coefficients-than-clusters', 'q-above-G-1']);
  assert.ok(hs.length === 24);
  const m = { ...c.data, holder: c.data.holder.map((h, i) => (i === 3 ? '' : h)) };
  assert.throws(() => run(c, {}, m), /cluster column has a missing value/);
});

test('properties: score sums add to zero; labels and row order do not matter; whole-number weights equal repeated rows', () => {
  const c = byId('two-groups-4cat'), f = run(c);
  const tot = f.cluster.scoreSums.reduce((a, s) => a.map((v, i) => v + s[i]));
  assert.ok(tot.every((v) => Math.abs(v) < 1e-7), String(tot));
  const n = c.data.y.length, perm = Array.from({ length: n }, (_, i) => (i * 7919) % n);
  const p = {}; for (const k of Object.keys(c.data)) p[k] = perm.map((i) => c.data[k][i]);
  p.holder = p.holder.map((h) => 'Z' + h.length + h);
  const g = run(c, {}, p);
  assert.deepEqual(misses('perm', g.cluster.se, f.cluster.se, 1e-9), []);
  // a zero-weight row with a holder of its own (or a blank one) changes nothing, G included
  const z = {}; for (const k of Object.keys(c.data)) z[k] = [...c.data[k], c.data[k][0]];
  for (const extra of ['new-holder', '']) {
    const zd = { ...z, holder: [...c.data.holder, extra], w: [...c.data.y.map(() => 1), 0] }, zf = run(c, { weights: 'w' }, zd);
    assert.equal(zf.cluster.clusters, f.cluster.clusters);
    assert.deepEqual(misses('zero weight', [...zf.cluster.se.flat(), zf.cluster.terms[0].statistic], [...f.cluster.se.flat(), f.cluster.terms[0].statistic], 1e-10), []);
  }
  // weights: row 0 doubled in its own holder equals weight 2
  const dup = {}; for (const k of Object.keys(c.data)) dup[k] = [c.data[k][0], ...c.data[k]];
  const wd = { ...c.data, w: c.data.y.map((_, i) => (i === 0 ? 2 : 1)) };
  const a = run(c, {}, dup), b = run(c, { weights: 'w' }, wd);
  assert.deepEqual(misses('weights', b.cluster.se, a.cluster.se, 1e-9), []);
  assert.deepEqual(misses('weights F', [b.cluster.terms[0].statistic], [a.cluster.terms[0].statistic], 1e-9), []);
});

test('deliberate errors are caught: no G/(G - 1), HC1 (n - 1)/(n - k) as well, normal for t', () => {
  const c = byId('three-groups'), f = run(c), G = c.G, n = c.data.y.length, k = c.coef.flat().length;
  const noAdj = f.cluster.se.map((r) => r.map((v) => v * Math.sqrt((G - 1) / G)));
  assert.notDeepEqual(misses('noAdj', noAdj, c.seCluster, 1e-5), []);
  const hc1 = f.cluster.se.map((r) => r.map((v) => v * Math.sqrt((n - 1) / (n - k))));
  assert.notDeepEqual(misses('hc1', hc1, c.seCluster, 1e-5), []);
  const z = f.cluster.statistic[0][1], pz = 2 * dist.normSf(Math.abs(z));
  assert.ok(!close(pz, f.cluster.pValues[0][1], 1e-5));
});
