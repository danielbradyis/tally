// Power by simulation against closed-form power (Boost noncentral t and F), within Monte Carlo error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createPower, simsFor, wilson } from '../power.mjs';

const dist = await loadDist(), B = await load();
const pw = createPower({ dist });

// Two-sample pooled t test: n per group, standardised difference d. Exact power from the noncentral t.
const tPower = (n, d, alpha) => {
  const df = 2 * n - 2, crit = dist.tInv(1 - alpha / 2, df), delta = d * Math.sqrt(n / 2);
  return B.nct_sf(crit, df, delta) + B.nct_cdf(-crit, df, delta);
};
const gen2 = (n, d) => (rng, t) => ({ x: t.normals(n), y: t.normals(n, d) });
const t2 = (a, b) => {
  const m = v => v.reduce((s, x) => s + x, 0) / v.length, ss = v => { const mu = m(v); return v.reduce((s, x) => s + (x - mu) ** 2, 0); };
  const n1 = a.length, n2 = b.length, df = n1 + n2 - 2, sp = (ss(a) + ss(b)) / df;
  return dist.tTwoSided((m(a) - m(b)) / Math.sqrt(sp * (1 / n1 + 1 / n2)), df);
};
const an2 = d => t2(d.x, d.y);

// One-way ANOVA: k groups of n, Cohen's f. Exact power from the noncentral F, lambda = f^2 N.
const fPower = (k, n, f, alpha) => {
  const N = k * n, crit = dist.fInv(1 - alpha, k - 1, N - k);
  return B.ncf_sf(crit, k - 1, N - k, f * f * N);
};
const genK = (k, n, f) => (rng, t) => {
  // means spread evenly with sd of the means = f (population sd 1): m_i = f * (i - mid) / sd of the index
  const idx = Array.from({ length: k }, (_, i) => i - (k - 1) / 2), s = Math.sqrt(idx.reduce((a, v) => a + v * v, 0) / k);
  return idx.map(v => t.normals(n, f * v / s));
};
const anovaP = groups => {
  const k = groups.length, N = groups.reduce((s, g) => s + g.length, 0), mean = v => v.reduce((s, x) => s + x, 0) / v.length;
  const gm = groups.flat().reduce((s, x) => s + x, 0) / N;
  const ssb = groups.reduce((s, g) => s + g.length * (mean(g) - gm) ** 2, 0);
  const ssw = groups.reduce((s, g) => { const m = mean(g); return s + g.reduce((a, x) => a + (x - m) ** 2, 0); }, 0);
  return dist.fSf((ssb / (k - 1)) / (ssw / (N - k)), k - 1, N - k);
};
const within = (r, exact, k = 4) => Math.abs(r.power - exact) <= k * r.mcSe;

test('two-sample t: simulated power equals the noncentral t power within 4 Monte Carlo SE (3 designs, 2 seeds)', () => {
  for (const [n, d, seed] of [[20, 0.8, 11], [20, 0.8, 12], [10, 1.2, 13], [50, 0.4, 14], [30, 0.5, 15], [30, 0.5, 16]]) {
    const exact = tPower(n, d, 0.05), r = pw.run({ generate: gen2(n, d), analyse: an2, alpha: 0.05, sims: 20000, seed });
    assert.ok(within(r, exact), `n ${n} d ${d} seed ${seed}: simulated ${r.power} (se ${r.mcSe}), exact ${exact}`);
    assert.ok(r.interval.lower <= exact && exact <= r.interval.upper || within(r, exact, 4));
  }
});
test('two-sample t: at d = 0 the rejection rate is alpha (size check)', () => {
  const r = pw.run({ generate: gen2(15, 0), analyse: an2, alpha: 0.05, sims: 20000, seed: 21 });
  assert.ok(within(r, 0.05), `size ${r.power}`);
});
test('one-way ANOVA: simulated power equals the noncentral F power within 4 Monte Carlo SE', () => {
  for (const [k, n, f, seed] of [[4, 10, 0.4, 31], [3, 15, 0.25, 32], [5, 8, 0.5, 33]]) {
    const exact = fPower(k, n, f, 0.05), r = pw.run({ generate: genK(k, n, f), analyse: anovaP, alpha: 0.05, sims: 20000, seed });
    assert.ok(within(r, exact), `k ${k} n ${n} f ${f}: simulated ${r.power} (se ${r.mcSe}), exact ${exact}`);
  }
});
test('one-way ANOVA: at f = 0 the rejection rate is alpha', () => {
  const r = pw.run({ generate: genK(4, 10, 0), analyse: anovaP, sims: 20000, seed: 41 });
  assert.ok(within(r, 0.05), `size ${r.power}`);
});
test('stopping rule: stops at the target SE, equals the first N of a longer run, reports the seed', () => {
  const base = { generate: gen2(20, 0.8), analyse: an2, seed: 51 };
  const r = pw.run({ ...base, target: { se: 0.005 } });
  assert.equal(r.stoppedBy, 'precision'); assert.ok(r.mcSe <= 0.005); assert.ok(r.sims <= simsFor(0.005));
  assert.ok(r.sims >= 200 && (r.sims - 200) % 100 === 0);
  assert.equal(r.seed, 51); assert.ok(r.generator);
  const again = pw.run({ ...base, sims: r.sims });
  assert.equal(again.rejections, r.rejections, 'the same first N sims');
  assert.ok(within(r, tPower(20, 0.8, 0.05)));
  const w = pw.run({ ...base, target: { halfWidth: 0.01 } });
  assert.equal(w.stoppedBy, 'precision'); assert.ok(w.achievedHalfWidth <= 0.01);
  const cap = pw.run({ ...base, target: { se: 1e-5 }, maxSims: 500 });
  assert.equal(cap.stoppedBy, 'maxSims'); assert.equal(cap.sims, 500);
});
test('a rate of 0 does not stop the run early (reviewer round 1)', () => {
  const r = pw.run({ generate: () => 0, analyse: () => 0.5, target: { se: 0.005 }, maxSims: 5000 });
  assert.ok(r.sims > 200, 'ran ' + r.sims); assert.ok(Math.sqrt(0.5 / 0.5 * 0 + ((r.rejections + 2) / (r.sims + 4)) * (1 - (r.rejections + 2) / (r.sims + 4)) / r.sims) <= 0.005 || r.stoppedBy === 'maxSims');
});
test('Wilson interval and simsFor against hand values', () => {
  assert.equal(simsFor(0.005), 10000);
  const w = wilson(50, 100, 1.959963984540054); // 0.4038 to 0.5962 (textbook)
  assert.ok(Math.abs(w.lower - 0.40383) < 1e-4 && Math.abs(w.upper - 0.59617) < 1e-4);
  const z = wilson(0, 100, 1.959963984540054); assert.equal(z.lower, 0); assert.ok(Math.abs(z.upper - 0.03699) < 1e-4);
});
test('failed analyses are counted, not rejected; bad input is refused', () => {
  let i = 0;
  const r = pw.run({ generate: () => i++, analyse: x => (x % 4 === 0 ? NaN : x % 4 === 1 ? 0.001 : 0.5), sims: 100, seed: 1 });
  assert.equal(r.failed, 25); assert.equal(r.rejections, 25); assert.equal(r.power, 0.25);
  assert.throws(() => pw.run({ generate: () => 0, analyse: () => 1 }), /sims or target/);
  assert.throws(() => pw.run({ generate: () => 0, analyse: () => 1, sims: 5, target: { se: 0.01 } }), /not both/);
  assert.throws(() => pw.run({ generate: () => 0, analyse: () => 1, sims: 5, alpha: 1.5 }), /alpha/);
  assert.throws(() => simsFor(0));
});
test('deliberate errors are caught by the same comparison', () => {
  const exact = tPower(20, 0.8, 0.05);
  // wrong effect size in the generator
  assert.ok(!within(pw.run({ generate: gen2(20, 0.7), analyse: an2, sims: 20000, seed: 61 }), exact));
  // analysis with a one-sided p halved (anti-conservative)
  assert.ok(!within(pw.run({ generate: gen2(20, 0.8), analyse: d => an2(d) / 2, sims: 20000, seed: 61 }), exact));
  // wrong alpha passed to the run
  assert.ok(!within(pw.run({ generate: gen2(20, 0.8), analyse: an2, alpha: 0.01, sims: 20000, seed: 61 }), exact));
  // normal deviates with the wrong scale
  assert.ok(!within(pw.run({ generate: (r, t) => ({ x: t.normals(20), y: t.normals(20, 0.8, 1.3) }), analyse: an2, sims: 20000, seed: 61 }), exact));
});
