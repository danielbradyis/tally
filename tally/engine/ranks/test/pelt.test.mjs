// PELT for changes in mean (pelt.mjs), partly-b1-ranks. References: a hand-worked case, exhaustive optimal
// partitioning (every allowed segmentation, small n) and invariants; b1_pelt.json (ruptures) is checked in
// b1_reference.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../index.mjs';
import { pelt, diffSigma } from '../pelt.mjs';

const near = (g, w, tol, what) => assert.ok(Math.abs(g - w) <= tol * Math.max(1, Math.abs(w)), `${what}: ${g} vs ${w}`);

test('pelt: by hand, 0 x 5 then 10 x 5 with sigma 1: one change after value 5, cost 2 log 10', () => {
  const o = pelt([0, 0, 0, 0, 0, 10, 10, 10, 10, 10], { sigma: 1 });
  assert.deepEqual(o.changePoints, [5]);
  near(o.cost, 2 * Math.log(10), 1e-14, 'cost'); // no change would cost 10 x 5^2 = 250
  assert.deepEqual(o.segments.map((s) => [s.start, s.end, s.mean]), [[1, 5, 0], [6, 10, 10]]);
});

// Exhaustive: minimum over every segmentation whose segments all have at least m values.
function brute(y, pen, sigma, m) {
  const n = y.length, sse = (a, b) => { let s = 0, q = 0; for (let i = a; i < b; i++) { s += y[i] / sigma; q += (y[i] / sigma) ** 2; } return q - s * s / (b - a); };
  let best = Infinity, bestCps = null;
  for (let mask = 0; mask < 1 << (n - 1); mask++) {
    const cps = []; for (let i = 1; i < n; i++) if (mask >> (i - 1) & 1) cps.push(i);
    const ends = [0, ...cps, n];
    let ok = true, c = 0;
    for (let k = 1; k < ends.length; k++) { if (ends[k] - ends[k - 1] < m) { ok = false; break; } c += sse(ends[k - 1], ends[k]) + pen; }
    if (ok && c - pen < best - 1e-9) { best = c - pen; bestCps = cps; }
  }
  return { cost: best, cps: bestCps };
}

test('pelt: equals exhaustive optimal partitioning (300 random series, n 4 to 13, minSize 1 to 4)', () => {
  const rng = makeRng(7);
  for (let r = 0; r < 300; r++) {
    const n = 4 + rng.below(10), m = 1 + rng.below(4);
    if (m > n) continue;
    const y = Array.from({ length: n }, (_, i) => (rng.uniform() - 0.5) * 2 + (i > n / 2 ? 2 * rng.uniform() : 0) + (rng.below(3) === 0 ? 3 : 0));
    const pen = 0.3 + 3 * rng.uniform(), sigma = 0.5 + rng.uniform();
    const o = pelt(y, { penalty: pen, sigma, minSize: m }), b = brute(y, pen, sigma, m);
    near(o.cost, b.cost, 1e-9, `cost r${r}`);
    assert.deepEqual(o.changePoints, b.cps, `cps r${r}`);
  }
});

test('pelt: a constant series has no change; a series with no change in mean finds none at BIC', () => {
  for (const y of [[4, 4, 4, 4, 4, 4], new Array(500).fill(-2.5)]) { const o = pelt(y); assert.deepEqual(o.changePoints, []); assert.equal(o.segments.length, 1); }
  const rng = makeRng(11);
  const g = () => { let s = 0; for (let k = 0; k < 12; k++) s += rng.uniform(); return s - 6; };
  const o = pelt(Array.from({ length: 400 }, g));
  assert.deepEqual(o.changePoints, []);
  near(o.sigma, 1, 0.2, 'sigma'); // the noise scale is recovered (MAD: about 37% efficient, 1.16 here)
});

test('pelt: diffSigma falls back to the SD of differences when their MAD is 0', () => {
  near(diffSigma([0, 0, 0, 0, 5, 5, 5, 5]), Math.sqrt(25 / 7) / Math.SQRT2, 1e-14, 'sigma');
  assert.deepEqual(pelt([0, 0, 0, 0, 5, 5, 5, 5]).changePoints, [4]);
});

test('pelt: BIC is 2 log n; bad input refused', () => {
  assert.equal(pelt([1, 3, 2, 5, 4, 6]).penalty, 2 * Math.log(6));
  const bad = (y, o, code) => assert.throws(() => pelt(y, o), (e) => e.code === code, code);
  bad([1, NaN, 3, 4, 5], {}, 'bad_input'); bad([1, 2, 3], {}, 'too_few'); bad('1234', {}, 'bad_input');
  bad([1, 2, 3, 4], { minSize: 5 }, 'too_few'); bad([1, 2, 3, 4], { minSize: 0 }, 'bad_min_size');
  bad([1, 2, 3, 4], { penalty: -1 }, 'bad_penalty'); bad([1, 2, 3, 4], { penalty: 'AIC' }, 'bad_penalty');
  bad([1, 2, 3, 4], { sigma: 0 }, 'bad_sigma');
});

test('pelt: a straight line (noise scale 0) is refused without sigma; too much work is refused on a count, not a clock', (t) => {
  const line = Array.from({ length: 50 }, (_, i) => i);
  assert.throws(() => pelt(line), (e) => e.code === 'no_noise_scale');
  assert.ok(pelt(line, { sigma: 1 }).changePoints.length > 0);
  // the refusal follows the deterministic count of cost evaluations: same series, same answer on any machine
  const y = Array.from({ length: 2000 }, (_, i) => Math.sin(i * 1.3) + (i > 1000));
  const w = pelt(y).work;
  assert.ok(Number.isInteger(w) && w > 2000);
  assert.equal(pelt(y).work, w);
  assert.equal(pelt(y, { maxWork: w }).work, w); // at the limit: answered
  assert.throws(() => pelt(y, { maxWork: w - 1 }), (e) => e.code === 'too_large'); // one below: refused
  assert.throws(() => pelt(y, { maxWork: 0 }), (e) => e.code === 'bad_max_work');
  const start = performance.now(); // default limit 2e8 on a long series with one change
  assert.throws(() => pelt(Array.from({ length: 100000 }, (_, i) => Math.sin(i * 1.3) + (i > 50000))), (e) => e.code === 'too_large');
  t.diagnostic(`default-limit refusal took ${Math.round(performance.now() - start)} ms (note only, not asserted)`);
});

test('pelt: output names the penalty rule and the independence assumption (review note 8)', () => {
  for (const y of [[1, 3, 2, 5, 4, 6, 9, 8], [2, 2, 2, 2, 2]]) {
    const o = pelt(y);
    assert.equal(o.penaltyRule, 'BIC 2 log n'); assert.equal(o.assumes, 'independent errors');
  }
  const g = pelt([1, 3, 2, 5, 4, 6, 9, 8], { penalty: 3 });
  assert.equal(g.penaltyRule, 'given'); assert.equal(g.penalty, 3); assert.equal(g.assumes, 'independent errors');
});
