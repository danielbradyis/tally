// Exact Kendall S with ties (tiedS.mjs) and exact Pettitt P (series.mjs).
// References: r_ties4.json (make_r_ties4.R: R 4.3.3 brute force over every arrangement, cor.test,
// trend 1.1.10 pettitt.test, R Monte Carlo with 1e6 permutations); plus this file's own brute force on random
// small cases (full distributions).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, RanksError } from '../index.mjs';
import { tiedSDist } from '../tiedS.mjs';
import { makeRng } from '../core.mjs';
import { within } from './timing.mjs';

const R = await load();
const ref = JSON.parse(readFileSync(new URL('r_ties4.json', import.meta.url), 'utf8'));
const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);

for (const c of ref.cases) {
  test(`${c.id} (${c.kind})`, () => {
    const a = c.args, mk = c.fn === 'mannKendall';
    if (c.kind === 'R brute force' && c.fn !== 'pettitt') {
      const out = mk ? R.mannKendall(a.y) : R.kendallTauB(a.x, a.y);
      const t = mk ? out : out.test;
      assert.equal(t.method, 'exact'); assert.equal(t.conditional, true);
      for (const [k, w] of Object.entries(c.expect)) {
        const g = get(t, k.replace('test.', ''));
        assert.ok(Math.abs(g - w) <= c.tol, `${k}: got ${g}, want ${w}`);
      }
    } else if (c.kind === 'R function cor.test') {
      const out = mk ? R.mannKendall(a.y, { method: 'normal', correct: false }) : R.kendallTauB(a.x, a.y, { method: 'normal' });
      const tb = mk ? out.tauB : out.tauB.estimate, z = mk ? out.z : out.test.z;
      assert.ok(Math.abs(tb - c.expect.tauB) <= c.tol, `tauB ${tb}`);
      assert.ok(Math.abs(z - c.expect.z) <= c.tol, `z ${z}`);
    } else if (c.kind === 'R Monte Carlo') {
      const out = c.fn === 'pettitt' ? R.pettitt(a.y) : R.kendallTauB(a.x, a.y).test;
      assert.equal(out.method, 'exact');
      if (c.fn === 'pettitt') assert.equal(out.K, c.expect.K); else assert.equal(out.S, c.expect['test.S']);
      const want = c.fn === 'pettitt' ? c.expect.p : c.expect['test.p'];
      assert.ok(Math.abs(out.p - want) <= 5 * c.expect.se, `${out.p} vs ${want} +- ${c.expect.se}`);
    } else if (c.kind === 'R brute force') { // pettitt
      const out = R.pettitt(a.y);
      assert.equal(out.method, 'exact'); assert.equal(out.K, c.expect.K);
      assert.ok(Math.abs(out.p - c.expect.p) <= c.tol, `p ${out.p}`);
    } else { // trend::pettitt.test
      const out = R.pettitt(a.y);
      assert.equal(out.K, c.expect.K);
      assert.equal(out.changePoint, [].concat(c.expect.changePoint)[0]); // R lists every tie of the maximum; Tally the first
      assert.ok(Math.abs(out.pApprox - c.expect.pApprox) <= c.tol, `pApprox ${out.pApprox}`);
      assert.equal(R.pettitt(a.y, { method: 'approximate' }).p, out.pApprox);
    }
  });
}

// ---- own brute force: every distinct arrangement of y, full distribution of S and of K ----
function arrangements(v, f) {
  const u = [...new Set(v)].sort((p, q) => p - q), cnt = u.map((x) => v.filter((w) => w === x).length), cur = [];
  const rec = () => {
    if (cur.length === v.length) { f(cur); return; }
    for (let g = 0; g < u.length; g++) if (cnt[g]) { cnt[g]--; cur.push(u[g]); rec(); cur.pop(); cnt[g]++; }
  };
  rec();
}
const randomTies = (rng, n, k) => Array.from({ length: n }, () => rng.below(k));

test('tied S distribution equals brute force on 120 random cases (both tied, one tied; n 3 to 8)', () => {
  const rng = makeRng(7);
  for (let rep = 0; rep < 120; rep++) {
    const n = 3 + rng.below(6);
    const x = rep % 3 === 0 ? Array.from({ length: n }, (_, i) => i) : randomTies(rng, n, 1 + rng.below(4));
    const y = rep % 3 === 1 ? Array.from({ length: n }, (_, i) => i) : randomTies(rng, n, 1 + rng.below(4));
    const xs = [...x].sort((p, q) => p - q), ord = x.map((_, i) => i).sort((i, j) => x[i] - x[j]);
    const marg = (v) => { const u = [...new Set(v)].sort((p, q) => p - q); return u.map((w) => v.filter((z) => z === w).length); };
    const d = tiedSDist(marg(x), marg(y));
    if (!d) { assert.ok(marg(x).every((v) => v === 1) && marg(y).every((v) => v === 1)); continue; }
    const count = new Map();
    let tot = 0;
    arrangements(ord.map((i) => y[i]), (yy) => {
      let s = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) s += Math.sign(xs[j] - xs[i]) * Math.sign(yy[j] - yy[i]);
      count.set(s, (count.get(s) || 0) + 1); tot++;
    });
    let mass = 0;
    d.p.forEach((p, i) => { mass += p; assert.ok(Math.abs(p - (count.get(d.offset + i) || 0) / tot) < 1e-14, `rep ${rep}`); });
    assert.ok(Math.abs(mass - 1) < 1e-13);
  }
});

test('exact Pettitt P equals brute force on 60 random series (ties and none; n 3 to 8)', () => {
  const rng = makeRng(11);
  for (let rep = 0; rep < 60; rep++) {
    const n = 3 + rng.below(6), y = rep % 2 ? randomTies(rng, n, 2 + rng.below(4)) : Array.from({ length: n }, () => rng.uniform());
    const Kof = (v) => { let K = 0; for (let t = 0; t < n - 1; t++) { let u = 0; for (let i = 0; i <= t; i++) for (let j = t + 1; j < n; j++) u += Math.sign(v[i] - v[j]); K = Math.max(K, Math.abs(u)); } return K; };
    const K0 = Kof(y);
    let hit = 0, tot = 0;
    arrangements(y, (v) => { tot++; if (Kof(v) >= K0) hit++; });
    const out = R.pettitt(y);
    assert.equal(out.K, K0); assert.equal(out.method, 'exact');
    assert.ok(Math.abs(out.p - hit / tot) < 1e-14, `rep ${rep}: ${out.p} vs ${hit / tot}`);
  }
});

test('Monte Carlo tied S: within 5 SE of the exact P; same seed, same result', () => {
  const x = [1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6], y = [2, 1, 1, 3, 2, 2, 4, 3, 3, 5, 4, 6, 5, 6];
  const e = R.kendallTauB(x, y).test, m = R.kendallTauB(x, y, { method: 'montecarlo', B: 50000, seed: 3 }).test;
  assert.equal(e.method, 'exact'); assert.equal(m.method, 'montecarlo');
  assert.ok(Math.abs(m.p - e.p) < 5 * m.mcse + 1e-12, `${m.p} ${e.p} ${m.mcse}`);
  assert.equal(R.kendallTauB(x, y, { method: 'montecarlo', B: 50000, seed: 3 }).test.p, m.p);
  const mk = R.mannKendall([3, 1, 3, 2, 4, 4, 5, 3, 6, 6, 7], { method: 'montecarlo', B: 50000 });
  assert.ok(Math.abs(mk.p - 0.00167628667628668) < 5 * mk.mcse + 1e-12, `${mk.p}`);
});

test('budgets: tied S over budget goes to Monte Carlo (auto) or is refused (exact); Pettitt over maxStates', () => {
  const x = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5], y = [1, 2, 1, 2, 3, 3, 4, 5, 4, 5];
  assert.equal(R.kendallTauB(x, y, { budget: 10 }).test.method, 'montecarlo');
  assert.throws(() => R.kendallTauB(x, y, { method: 'exact', budget: 10 }), (e) => e instanceof RanksError && e.code === 'too_large_for_exact');
  assert.equal(R.kendallTauB(x, y, { budget: 10, B: 1e9 }).test.method, 'normal'); // Monte Carlo too large as well
  assert.equal(R.pettitt(x, { maxStates: 10 }).method, 'approximate');
  assert.throws(() => R.pettitt(x, { method: 'exact', maxStates: 10 }), (e) => e.code === 'too_large_for_exact');
  assert.equal(R.pettitt(Array.from({ length: 23 }, (_, i) => i)).method, 'approximate'); // 2^23 states
  assert.equal(R.pettitt([2, 2, 2, 2]).p, 1); // K = 0
});

test('Pettitt exact with two values at n = 2,000 and 1,100: no overflow (review round 1)', () => {
  const alt = R.pettitt(Array.from({ length: 2000 }, (_, i) => i % 2)); // |U_1| = 1000 = K in every arrangement
  assert.equal(alt.method, 'exact'); assert.equal(alt.p, 1);
  const n = 1100, y = Array.from({ length: n }, (_, i) => (i < 550 ? (i % 4 === 0 ? 1 : 0) : (i % 4 === 0 ? 0 : 1)));
  const o = R.pettitt(y);
  assert.equal(o.method, 'exact'); assert.ok(o.p > 0 && o.p < 1e-30 && o.p <= o.pApprox, `${o.p}`);
  // independent: two values are lattice paths; count in BigInt the paths that touch |U| >= K (U steps: +n0 for a 1, -n1 for a 0)
  const lattice = (v, K) => {
    const N = v.length, n1 = v.reduce((x, w) => x + w, 0), n0 = N - n1;
    let row = [[1n, 0n]]; // row[k] = [paths with k ones not yet touching, paths touched], after t values
    for (let t = 1; t <= N; t++) {
      const nx = [];
      for (let k = Math.max(0, t - n0); k <= Math.min(t, n1); k++) {
        let a = 0n, b = 0n;
        for (const kk of [k - 1, k]) { const r = kk >= 0 ? row[kk - Math.max(0, t - 1 - n0)] : undefined; if (r) { a += r[0]; b += r[1]; } } // last value a 1, or a 0
        const U = k * n0 - (t - k) * n1;
        nx.push(t < N && Math.abs(U) >= K ? [0n, a + b] : [a, b]);
      }
      row = nx;
    }
    const [a, b] = row[0];
    return Number(b) / Number(a + b); // C(400, n1) < 1e120: both convert exactly enough
  };
  const y4 = y.slice(0, 400).map((v, i) => (i < 200 ? v : 1 - (i % 4 === 0 ? 1 : 0)));
  const o4 = R.pettitt(y4), want = lattice(y4, o4.K);
  assert.ok(want > 0 && want < 1e-6 && Math.abs(o4.p - want) <= 1e-12 * want, `${o4.p} vs ${want}`);
  const step = R.pettitt(Array.from({ length: 1100 }, (_, i) => (i < 550 ? 0 : 1))); // true P about 1e-329 (review round 2)
  assert.equal(step.p, 1e-300); assert.equal(step.underflow, true);
  // two values, n = 12: against the closed count of arrangements (C(12, 6) = 924) by brute force in this file's tests
  const small = R.pettitt([0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 1, 1]);
  let hit = 0;
  for (let m = 0; m < 4096; m++) { let c = 0; for (let b = 0; b < 12; b++) c += (m >> b) & 1; if (c !== 6) continue;
    let K = 0, u = 0; for (let tt = 0; tt < 11; tt++) { u += ((m >> tt) & 1 ? 6 : -6); K = Math.max(K, Math.abs(u)); } if (K >= small.K) hit++; }
  assert.ok(Math.abs(small.p - hit / 924) < 1e-14);
});

test('timing: exact Pettitt n = 22 untied and tied S at n = 49 stay near a second', () => {
  const rng = makeRng(5);
  let t = performance.now();
  const p = R.pettitt(Array.from({ length: 22 }, (_, i) => rng.uniform() + (i > 11 ? 0.5 : 0)));
  assert.equal(p.method, 'exact'); within(assert, performance.now() - t, 3000, 'pettitt');
  for (const k of [3, 12]) {
    const x = randomTies(rng, 49, k), y = x.map((v) => v + rng.below(k));
    t = performance.now();
    const o = R.kendallTauB(x, y).test;
    assert.ok(['exact', 'montecarlo'].includes(o.method));
    within(assert, performance.now() - t, 3000, `k ${k}: ${o.method}`);
  }
});
