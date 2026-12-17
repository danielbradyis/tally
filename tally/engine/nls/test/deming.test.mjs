// nls-6: Deming (given error ratio; orthogonal at 1), Linnet's weighted Deming and York regression.
// References: test/refs-deming.json from test/make-deming-refs.R (R 4.3.3, mcr 1.3.3.1, deming 1.4-1; own
// Gauss-Newton fit of the full errors-in-variables problem for York; simulated data, seeds in the script).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDeming } from '../deming.mjs';
import { loadDist } from '../boost-dist.mjs';

const ref = JSON.parse(readFileSync(new URL('./refs-deming.json', import.meta.url), 'utf8'));
const { d1, d2, d3, d4 } = ref.data, C = ref.cases;
const { tInv } = await loadDist();
const dm = createDeming({ tInv });
const rel = (g, r) => Math.abs(g - r) / Math.max(Math.abs(r), 1e-300);
function close(got, want, tol, what) {
  assert.ok(Number.isFinite(got) && rel(got, want) <= tol, `${what}: got ${got}, reference ${want}, relative ${rel(got, want).toExponential(2)} > ${tol}`);
}
const both = (got, want, tol, what) => { for (const k of ['intercept', 'slope']) close(got[k], want[k], tol, `${what} ${k}`); };

const dataOf = key => (key.endsWith('.neg') ? d4 : key.startsWith('wdeming') ? d2 : d1);
for (const key of ['deming.ratio1', 'deming.ratio0.6944', 'deming.ratio4', 'deming.neg']) test(`${key}: estimates, analytic and jackknife SEs and t intervals against R mcr (1e-8) and own closed form (1e-12)`, () => {
  const c = C[key], d = dataOf(key), f = dm.deming(d.x, d.y, { errorRatio: c.errorRatio });
  assert.equal(f.status, 'ok'); assert.equal(f.method, c.errorRatio === 1 ? 'orthogonal' : 'deming');
  both(f.estimates, c.analytical.est, 1e-8, 'estimate (mcr)');
  both(f.estimates, c.own, 1e-12, 'estimate (own R)');
  both(f.se, c.analytical.se, 1e-8, 'analytic se');
  for (const k of ['intercept', 'slope']) { close(f.ci[k].lo, c.analytical.lo[k], 1e-8, `ci lo ${k}`); close(f.ci[k].hi, c.analytical.hi[k], 1e-8, `ci hi ${k}`); }
  both(f.jackknife.se, c.jackknife.se, 1e-8, 'jackknife se');
  for (const k of ['intercept', 'slope']) { close(f.jackknife.ci[k].lo, c.jackknife.lo[k], 1e-8, `jk lo ${k}`); close(f.jackknife.ci[k].hi, c.jackknife.hi[k], 1e-8, `jk hi ${k}`); }
});

for (const key of ['wdeming.ratio1', 'wdeming.ratio0.8', 'wdeming.neg']) test(`${key}: Linnet weighted Deming estimates, jackknife SEs and intervals against R mcr WDeming (1e-8)`, () => {
  const c = C[key], d = dataOf(key), f = dm.wdeming(d.x, d.y, { errorRatio: c.errorRatio });
  assert.equal(f.status, 'ok');
  both(f.estimates, c.jackknife.est, 1e-8, 'estimate');
  both(f.jackknife.se, c.jackknife.se, 1e-8, 'jackknife se');
  for (const k of ['intercept', 'slope']) { close(f.jackknife.ci[k].lo, c.jackknife.lo[k], 1e-8, `jk lo ${k}`); close(f.jackknife.ci[k].hi, c.jackknife.hi[k], 1e-8, `jk hi ${k}`); }
  assert.equal(f.se, undefined);
});

const yorkCases = { 'york.r0': 0, 'york.r04': 0.4, 'york.rvec': d3.r };
for (const [key, r] of Object.entries(yorkCases)) test(`${key}: York estimates, SEs, S and jackknife against own R Gauss-Newton on the full problem (1e-8)`, () => {
  const c = C[key], f = dm.york(d3.x, d3.y, d3.sx, d3.sy, { r });
  assert.equal(f.status, 'ok');
  both(f.estimates, c.est, 1e-8, 'estimate'); both(f.se, c.se, 1e-8, 'se');
  close(f.S, c.S, 1e-8, 'S'); close(f.mswd, c.mswd, 1e-8, 'mswd');
  both(f.jackknife.se, c.jackknife.se, 1e-8, 'jackknife se'); both(f.jackknife.mean, c.jackknife.mean, 1e-8, 'jackknife mean');
  const z = ref.qnorm975;   // R qnorm(0.975)
  close(f.ci.slope.hi, c.est.slope + z * c.se.slope, 1e-8, 'normal interval');
  both(f.scaled.se, { intercept: c.se.intercept * Math.sqrt(c.mswd), slope: c.se.slope * Math.sqrt(c.mswd) }, 1e-8, 'scaled se');
  if (c.demingPkg) both(f.estimates, c.demingPkg, 1e-4, 'deming::deming (its own iteration stops near 1e-5)');
});

test('York with equal errors and r = 0 equals Deming with errorRatio sx^2/sy^2 (mcr, 1e-8)', () => {
  const n = d1.x.length, f = dm.york(d1.x, d1.y, Array(n).fill(0.5), Array(n).fill(0.6));
  both(f.estimates, C['york.equal'].est, 1e-8, 'own R'); both(f.estimates, C['york.equal'].mcrDeming, 1e-8, 'mcr Deming');
  both(f.se, C['york.equal'].se, 1e-8, 'se');
});

test('symmetry: swapping x and y with 1/errorRatio gives the inverse line', () => {
  const f = dm.deming(d1.x, d1.y, { errorRatio: 0.7 }), g = dm.deming(d1.y, d1.x, { errorRatio: 1 / 0.7 });
  close(g.estimates.slope, 1 / f.estimates.slope, 1e-12, 'slope'); close(g.estimates.intercept, -f.estimates.intercept / f.estimates.slope, 1e-11, 'intercept');
});

test('bad input fails with a reason, never a throw', () => {
  const x = [1, 2, 3, 4], y = [1.1, 2.2, 2.9, 4.2], s = [0.1, 0.1, 0.1, 0.1];
  assert.equal(dm.deming([1, 2], [1, 2]).reason, 'tooFewPoints');
  assert.equal(dm.deming(x, [1, 2, 3]).reason, 'lengthMismatch');
  assert.equal(dm.deming(x, [1, 2, NaN, 4]).reason, 'badData');
  assert.equal(dm.deming('abc', y).reason, 'badData');
  assert.equal(dm.deming(x, y, { errorRatio: -1 }).reason, 'badErrorRatio');
  assert.equal(dm.deming(x, y, { level: 1 }).reason, 'badLevel');
  assert.equal(dm.deming(x, y, null).reason, 'badOptions');
  assert.equal(dm.deming(x, [2, 2, 2, 2]).reason, 'noSlope');
  assert.equal(dm.deming([1, 2, 3, 4], [1, 3, 3, 1]).reason, 'noSlope');
  assert.equal(dm.wdeming([0, 2, 3, 4], y).reason, 'nonPositiveData');
  assert.equal(dm.wdeming(x, y, { control: { tol: 2 } }).reason, 'badControl');
  assert.equal(dm.york(x, y, s, [0.1, 0, 0.1, 0.1]).reason, 'badErrors');
  assert.equal(dm.york(x, y, s, s, { r: 1 }).reason, 'badCorrelation');
  assert.equal(dm.york(x, y, s, s, { r: [0, 0, 0] }).reason, 'badCorrelation');
  assert.equal(dm.york(x, y, s, s, { control: { maxIter: 0 } }).reason, 'badControl');
  assert.throws(() => createDeming({}), TypeError);
  // review round 1: rounding-level Sxy, collinear data, DataView, inherited options
  assert.equal(dm.deming([0.3, 0.6, 0.9, 1.2], [1.1, 3.3, 3.3, 1.1]).reason, 'noSlope');
  assert.equal(dm.deming([0.9, 1.8, 2.7, 3.6], [1.1, 3.3, 3.3, 1.1]).reason, 'noSlope');
  for (const tol of [1e-12, 1e-15]) assert.equal(dm.york([0.3, 0.6, 0.9, 1.2], [1.1, 3.3, 3.3, 1.1], s, s, { control: { tol } }).reason, 'noSlope');   // review round 2
  const cx = [1, 2, 3, 4, 5, 6, 7].map(v => 1.7 * v), col = dm.deming(cx, cx.map(v => 0.7 * v + 0.1));
  assert.equal(col.status, 'ok'); assert.equal(col.se.slope, 0); close(col.estimates.slope, 0.7, 1e-12, 'collinear slope');
  assert.equal(dm.deming(new DataView(new ArrayBuffer(32)), y).reason, 'badData');
  assert.equal(dm.deming(new BigInt64Array(4), y).reason, 'badData');
  assert.equal(dm.deming(new Float64Array(x), new Float64Array(y)).status, 'ok');
  const inh = dm.deming(d1.x, d1.y, Object.create({ errorRatio: 4, level: 2 }));
  assert.equal(inh.errorRatio, 1); assert.equal(inh.level, 0.95);
});

test('large n: estimates and analytic SEs, jackknife skipped with a reason; wdeming without an analytic SE says jackknife only', () => {
  const n = 3000, x = Array.from({ length: n }, (_, i) => 1 + i / 100), y = x.map((v, i) => 0.5 + 1.02 * v + 0.1 * Math.sin(i));
  const f = dm.deming(x, y);
  assert.equal(f.status, 'ok');
  // Strike's closed form recomputed here with two-pass sums
  const xm = x.reduce((a, b) => a + b) / n, ym = y.reduce((a, b) => a + b) / n;
  let sxx = 0, syy = 0, sxy = 0; for (let i = 0; i < n; i++) { sxx += (x[i] - xm) ** 2; syy += (y[i] - ym) ** 2; sxy += (x[i] - xm) * (y[i] - ym); }
  const r2 = sxy * sxy / (sxx * syy), seb = Math.abs(f.estimates.slope) * Math.sqrt((1 - r2) / (r2 * (n - 2)));
  close(f.se.slope, seb, 1e-10, 'se slope'); close(f.se.intercept, seb * Math.sqrt(x.reduce((a, b) => a + b * b, 0) / n), 1e-10, 'se intercept');
  assert.ok(Number.isFinite(f.jackknife.se.slope));   // closed-form Deming jackknife runs up to 20,000 pairs
  const big = Array.from({ length: 20001 }, (_, i) => i), g = dm.deming(big, big.map(v => 2 * v + Math.cos(v)));
  assert.deepEqual(g.jackknife, { status: 'failed', reason: 'tooManyForJackknife' });
  assert.deepEqual(dm.york(x.slice(0, 2001), y.slice(0, 2001), Array(2001).fill(0.1), Array(2001).fill(0.1)).jackknife, { status: 'failed', reason: 'tooManyForJackknife' });
  const w = dm.wdeming(d2.x, d2.y); assert.equal(w.seNote, 'jackknifeOnly');
});

test('York converges on 500 random problems (n 5 to 65, |r| < 0.8), jackknife included, and on n = 2000', async () => {
  const { rng } = await import('../more.mjs');
  const u = rng(20261130);
  let bad = 0;
  for (let k = 0; k < 500; k++) {
    const n = 5 + Math.floor(u() * 61), X = [], Y = [], sx = [], sy = [], r = [];
    const b = (u() - 0.5) * 6, a = (u() - 0.5) * 10;
    for (let i = 0; i < n; i++) {
      const t = u() * 20, ex = 0.05 + u(), ey = 0.05 + u(), ri = (u() - 0.5) * 1.6;
      sx.push(ex); sy.push(ey); r.push(ri);
      const z1 = Math.sqrt(-2 * Math.log(u() || 1e-300)) * Math.cos(2 * Math.PI * u()), z2 = Math.sqrt(-2 * Math.log(u() || 1e-300)) * Math.cos(2 * Math.PI * u());
      X.push(t + ex * z1); Y.push(a + b * t + ey * (ri * z1 + Math.sqrt(1 - ri * ri) * z2));
    }
    const f = dm.york(X, Y, sx, sy, { r });
    if (f.status !== 'ok' || f.jackknife.status === 'failed') bad++;
  }
  assert.equal(bad, 0);
  const n = 2000, X = Array.from({ length: n }, (_, i) => i / 100), Y = X.map((v, i) => 1 + 0.8 * v + 0.05 * Math.sin(7 * i));
  const f = dm.york(X, Y, Array(n).fill(0.05), Array(n).fill(0.05));
  assert.equal(f.status, 'ok'); assert.ok(Number.isFinite(f.jackknife.se.slope));
});
