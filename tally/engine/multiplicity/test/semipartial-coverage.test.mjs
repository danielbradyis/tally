// Review round 1, row 9: the semi-partial Wald interval (Aloe and Becker 2012 variance) is large-sample only.
// It is given only where this seeded coverage simulation shows 0.93 to 0.97 for a 95 % interval:
// n >= 150 with 0 to 3 covariates (threshold found by simulation, NOTES.md). Smaller n: ci null,
// ciReason semipartial_interval_small_n; more than 3 covariates: semipartial_interval_many_covariates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partialCorrelation, loadDist } from '../index.mjs';

await loadDist();
let seed = 20261126;
const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const norm = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
// z_j ~ N(0, 1); x = 0.7 sum z + e; y = b x + 0.5 z_1 + e; true semi-partial = b / sd(y)
function coverage(n, k, b, reps) {
  const A = 0.7, C = 0.5, sr = b / Math.sqrt(b * b * (A * A * k + 1) + (k ? C * C + 2 * b * C * A : 0) + 1);
  let hit = 0, runs = 0;
  for (let r = 0; r < reps; r++) {
    const z = Array.from({ length: k }, () => Array.from({ length: n }, norm));
    const x = Array.from({ length: n }, (_, i) => A * z.reduce((s, c) => s + c[i], 0) + norm());
    const y = x.map((v, i) => b * v + (k ? C * z[0][i] : 0) + norm());
    const o = partialCorrelation({ x, y, z });
    if (!o.ok || !o.semipartial.ci) continue;
    runs++;
    if (o.semipartial.ci[0] <= sr && sr <= o.semipartial.ci[1]) hit++;
  }
  return { cover: hit / reps, runs };
}

test('coverage of the 95 % semi-partial interval at n = 150 is 0.93 to 0.97 for 0 to 3 covariates (3000 runs each)', () => {
  const seen = [];
  for (const k of [0, 1, 2, 3]) for (const b of [0, 1]) {
    const { cover, runs } = coverage(150, k, b, 3000);
    seen.push(`k ${k} b ${b}: ${cover.toFixed(3)}`);
    assert.equal(runs, 3000, 'every run gives an interval');
    assert.ok(cover >= 0.93 && cover <= 0.97, seen.join('; '));
  }
  console.log('coverage n 150:', seen.join('; '));
});

test('below n = 150, or with more than 3 covariates, the interval is null with its reason', () => {
  const o = partialCorrelation({ x: [0.1, 0.2, 0.3, 0.4], y: [1, 3, 2, 4] }); // the reviewer's example
  assert.equal(o.ok, true);
  assert.equal(o.semipartial.ci, null); assert.equal(o.semipartial.ciReason, 'semipartial_interval_small_n');
  assert.ok(Array.isArray(o.partial.ci)); // the Fisher z interval of the partial is unchanged
  const n = 149, x = Array.from({ length: n }, norm), y = x.map((v) => v + norm());
  assert.equal(partialCorrelation({ x, y }).semipartial.ciReason, 'semipartial_interval_small_n');
  const x2 = [...x, 0.3], y2 = [...y, -0.2], big = partialCorrelation({ x: x2, y: y2 });
  assert.ok(Array.isArray(big.semipartial.ci)); assert.equal(big.semipartial.ciReason, undefined);
  assert.match(big.semipartial.interval, /large-sample/);
  const z = Array.from({ length: 4 }, () => Array.from({ length: 200 }, norm));
  const many = partialCorrelation({ x: z[0].map((v) => v + norm()), y: z[1].map((v) => v + norm()), z });
  assert.equal(many.semipartial.ci, null); assert.equal(many.semipartial.ciReason, 'semipartial_interval_many_covariates');
});
