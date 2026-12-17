// nls-7: Passing-Bablok regression (pb.mjs). References: test/refs-pb.json from test/make-pb-refs.R (R 4.3.3,
// mcr 1.3.3.1; simulated data, seeds in the script). Estimates and rank intervals at 1e-10 (relative, or
// absolute below 1); cusum max at 1e-10; Kolmogorov p against R's C_pKS2 at 1e-8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPassingBablok } from '../pb.mjs';
import { loadDist } from '../boost-dist.mjs';

const ref = JSON.parse(readFileSync(new URL('./refs-pb.json', import.meta.url), 'utf8'));
const { tInv } = await loadDist();
const pb = createPassingBablok({ tInv }).passingBablok;
const num = v => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
function close(got, want, tol, what) {
  want = num(want);
  if (!Number.isFinite(want)) return assert.equal(got, want, what);
  const e = Math.abs(got - want) / Math.max(Math.abs(want), 1);
  assert.ok(Number.isFinite(got) && e <= tol, `${what}: got ${got}, reference ${want}, error ${e.toExponential(2)} > ${tol}`);
}
const both = (g, w, tol, what) => { for (const k of ['intercept', 'slope']) close(g[k], w[k], tol, `${what} ${k}`); };

for (const [key, c] of Object.entries(ref.cases)) test(`PaBa ${key}: estimates, rank intervals (rankRule mcr), cusum against mcr (1e-10)`, () => {
  const d = ref.data[c.data];
  for (const algorithm of c.data === 'big' ? ['auto', 'direct'] : ['direct', 'select']) {
    const f = pb(d.x, d.y, { slopeMeasure: c.slopeMeasure, level: c.level, algorithm, rankRule: 'mcr' });
    assert.equal(f.status, 'ok', `${algorithm} ${f.reason}`);
    both(f.estimates, c.est, 1e-10, `${algorithm} estimate`);
    for (const k of ['intercept', 'slope']) { close(f.ci[k].lo, c.lo[k], 1e-10, `${algorithm} lo ${k}`); close(f.ci[k].hi, c.hi[k], 1e-10, `${algorithm} hi ${k}`); }
    assert.equal(f.cusum.nPos, c.cusum.nPos); assert.equal(f.cusum.nNeg, c.cusum.nNeg);
    close(f.cusum.max, c.cusum.max, 1e-10, 'cusum max'); close(f.cusum.H, c.cusum.H, 1e-10, 'cusum H'); close(f.cusum.p, c.cusum.p, 1e-8, 'cusum p');
  }
});

for (const [key, c] of Object.entries(ref.cases)) if (c.published?.est) test(`PaBa ${key}: default published rank rule against own brute-force R (1e-10)`, () => {
  const d = ref.data[c.data];
  for (const algorithm of ['direct', 'select']) {
    const f = pb(d.x, d.y, { level: c.level, algorithm });
    assert.equal(f.ci.ranks.rule, 'published');
    both(f.estimates, c.published.est, 1e-10, `${algorithm} estimate`);
    for (const k of ['intercept', 'slope']) { close(f.ci[k].lo, c.published.lo[k], 1e-10, `${algorithm} lo ${k}`); close(f.ci[k].hi, c.published.hi[k], 1e-10, `${algorithm} hi ${k}`); }
  }
});

test('cusum flags the curved data set (p < 0.05) and passes the straight ones', () => {
  assert.ok(pb(ref.data.curve.x, ref.data.curve.y).cusum.p < 0.05);
  for (const k of ['p40', 'p41', 'big']) assert.ok(pb(ref.data[k].x, ref.data[k].y).cusum.linear, k);
});

for (const [key, c] of Object.entries(ref.equi)) test(`equivariant ${key}: point estimates against mcr PBequi (1e-10)`, () => {
  const d = ref.data[c.data], y = c.yScale ? d.y.map(v => v * c.yScale) : d.y;
  for (const algorithm of ['direct', 'select']) {
    const f = pb(d.x, y, { method: 'equivariant', slopeMeasure: c.slopeMeasure, algorithm });
    assert.equal(f.status, 'ok'); both(f.estimates, c.est, 1e-10, `${algorithm} estimate`);
    assert.equal(f.ci.status, 'notAvailable');
  }
});

for (const [key, c] of Object.entries(ref.boot)) test(`bootstrap ${key}: quantile intervals on mcr's resamples (1e-10)`, () => {
  const d = ref.data[c.data];
  const f = pb(d.x, d.y, { ci: 'bootstrap', bootstrap: { indices: c.indices } });
  assert.equal(f.status, 'ok'); assert.equal(f.bootstrap.used, c.B);
  both(f.estimates, c.est, 1e-10, 'estimate');
  for (const k of ['intercept', 'slope']) { close(f.ci[k].lo, c.lo[k], 1e-10, `lo ${k}`); close(f.ci[k].hi, c.hi[k], 1e-10, `hi ${k}`); }
});

test('seeded bootstrap is reproducible and covers the estimate', () => {
  const d = ref.data.p40, a = pb(d.x, d.y, { ci: 'bootstrap', bootstrap: { B: 300, seed: 3 } }), b = pb(d.x, d.y, { ci: 'bootstrap', bootstrap: { B: 300, seed: 3 } });
  assert.deepEqual(a.ci, b.ci); assert.ok(a.ci.slope.lo < a.estimates.slope && a.estimates.slope < a.ci.slope.hi);
});

test('select equals direct on 400 random cases (ties, negative slopes, both variants and measures)', () => {
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
  for (let rep = 0; rep < 400; rep++) {
    const n = 20 + Math.floor(r() * 300), step = [0, 0, 0.5, 1][rep % 4], neg = rep % 3 === 0, x = [], y = [];
    for (let i = 0; i < n; i++) { const t = 1 + 9 * r(); let a = t + 0.4 * g(), b = 0.2 + 1.1 * t + 0.4 * g(); if (neg) b = 20 - b; if (step) { a = Math.round(a / step) * step; b = Math.round(b / step) * step; } x.push(a); y.push(b); }
    const o = { method: rep % 2 ? 'equivariant' : 'paba', slopeMeasure: rep % 5 ? 'tangent' : 'radian' };
    if (rep % 7 === 0) o.rankRule = 'mcr';
    const d = pb(x, y, { ...o, algorithm: 'direct' }), f = pb(x, y, { ...o, algorithm: 'select' });
    assert.deepEqual([f.status, f.estimates, f.ci, f.counts], [d.status, d.estimates, d.ci, d.counts], `case ${rep}`);
  }
});

test('n = 5,000 runs in under a second', () => {
  const d = ref.data.big, t0 = performance.now();
  assert.equal(pb(d.x, d.y).status, 'ok'); assert.equal(pb(d.x, d.y, { method: 'equivariant' }).status, 'ok');
  assert.ok(performance.now() - t0 < 1000, `${performance.now() - t0} ms`);
});

test('refusals and edge cases', () => {
  const x = [1, 2, 3, 4, 5];
  assert.equal(pb([1, 2], [1, 2]).reason, 'tooFewPoints');
  assert.equal(pb([1, 1, 1, 1], [2, 2, 2, 2]).reason, 'allTied');
  assert.equal(pb([1, 1, 1, 1], [1, 2, 3, 4]).reason, 'verticalSlope');
  assert.equal(pb(x, [1, 2]).reason, 'lengthMismatch');
  assert.equal(pb(x, [1, 2, NaN, 4, 5]).reason, 'badData');
  assert.equal(pb('abc', 'abc').reason, 'badData');
  assert.equal(pb(x, x, null).reason, 'badOptions');
  assert.equal(pb(x, x, { level: 1 }).reason, 'badLevel');
  assert.equal(pb(x, x, { method: 'x' }).reason, 'badMethod');
  assert.equal(pb(x, x, { slopeMeasure: 'deg' }).reason, 'badSlopeMeasure');
  assert.equal(pb(x, x, { ci: 'jackknife' }).reason, 'badCi');
  assert.equal(pb(x, x, { rankRule: 'x' }).reason, 'badRankRule');
  assert.equal(pb(x, x, { ci: 'bootstrap', bootstrap: { B: 1 } }).reason, 'badBootstrap');
  assert.equal(pb(x, x, { ci: 'bootstrap', bootstrap: { indices: [[0, 1, 2, 3, 9], [0, 1, 2, 3, 4]] } }).reason, 'badBootstrap');
  assert.equal(pb(x, x, Object.create({ method: 'x' })).status, 'ok');   // inherited keys ignored
  const f = pb(x, x.map(v => 2 * v + 1));
  assert.deepEqual(f.estimates, { intercept: 1, slope: 2 });
  assert.deepEqual(f.ci.slope, { lo: 2, hi: 2 }); assert.equal(f.ci.open, false);
  const g = pb([1, 2, 3, 4], [1, 2.1, 2.9, 4]);   // n = 4: L = round(6 - 5.77) = 0, both limits open
  assert.equal(g.ci.slope.lo, -Infinity); assert.equal(g.ci.slope.hi, Infinity); assert.equal(g.ci.intercept.lo, -Infinity); assert.equal(g.ci.open, true);
});

test('select equals direct above the listing size (n 1,100 to 3,000: ties, negative, -1 blocks, equivariant, radian)', () => {
  let s = 23; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
  const sets = [];
  for (let rep = 0; rep < 8; rep++) {
    const n = 1100 + 120 * rep, step = [0, 0.1, 0.5, 1][rep % 4], neg = rep % 2 === 1, x = [], y = [];
    for (let i = 0; i < n; i++) { const t = 1 + 9 * r(); let a = t + 0.4 * g(), b = 0.2 + 1.1 * t + 0.4 * g(); if (neg) b = 20 - b; if (step) { a = Math.round(a / step) * step; b = Math.round(b / step) * step; } x.push(a); y.push(b); }
    sets.push([x, y]);
  }
  // Heavy ties (review round 1): x in 0..4, y = x + {0, 1}; and y = 10 - x + {0, 1} (blocks of slopes at -1).
  for (const sign of [1, -1]) { const x = [], y = []; for (let i = 0; i < 3000; i++) { const a = Math.floor(r() * 5); x.push(a); y.push((sign > 0 ? a : 10 - a) + (r() < 0.5 ? 0 : 1)); } sets.push([x, y]); }
  for (const [i, [x, y]] of sets.entries()) for (const o of [{}, { method: 'equivariant' }, { slopeMeasure: 'radian', rankRule: 'mcr' }]) {
    const d = pb(x, y, { ...o, algorithm: 'direct' }), f = pb(x, y, { ...o, algorithm: 'select' });
    assert.deepEqual([f.status, f.estimates, f.ci, f.counts], [d.status, d.estimates, d.ci, d.counts], `set ${i} ${JSON.stringify(o)}`);
  }
});

test('large rounded data: n = 20,000 integers runs (select) and limits hold', () => {
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const x = [], y = []; for (let i = 0; i < 20000; i++) { const t = 50 + 100 * r(); x.push(Math.round(t + 3 * (r() - 0.5))); y.push(Math.round(t + 3 * (r() - 0.5))); }
  const f = pb(x, y);
  assert.equal(f.status, 'ok', f.reason); assert.ok(f.ci.slope.lo <= f.estimates.slope && f.estimates.slope <= f.ci.slope.hi);
  assert.equal(pb([...x, 1], [...y, 1], { algorithm: 'direct' }).reason, 'tooManyForDirect');
  assert.equal(pb([...x, 1], [...y, 1], { ci: 'bootstrap' }).reason, 'tooManyForBootstrap');
});

test('negative x: intercept limits are ordered', () => {
  const x = [-5, -4.1, -3, -2.2, -1, 0.1, 1.2, 2, 3.1, 4, 5.2, 6], y = x.map((v, i) => 1 + 1.05 * v + 0.3 * Math.sin(3 * i));
  const f = pb(x, y); assert.ok(f.ci.intercept.lo <= f.ci.intercept.hi);
});

test('near-tied slopes beyond listing size are refused, never a zero-width interval (review round 2)', () => {
  let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
  const x = [], y = []; for (let i = 0; i < 3000; i++) { const t = 10 * r(); x.push(t); y.push(2 * t + 1e-11 * g()); }
  assert.equal(pb(x, y, { algorithm: 'select' }).reason, 'selectionFailed');
  assert.equal(pb(x, y, { algorithm: 'direct' }).status, 'ok');
});
