// Tally's statistics engine against reference values from SciPy and R (tests/refs.json, made by
// val/make_refs.py), plus the hostile inputs from the research reports.
// Run from tally/:  npm test            (the engine source, source/web/stats.js)
//                   npm run test:page   (the copy built into Tally.html, so the shipped page is checked too)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fromPage = process.env.TALLY_ENGINE === 'page';

/* The engine as the page has it: from the source file, or cut out of the built Tally.html. */
function engineCode() {
  if (!fromPage) return fs.readFileSync(path.join(here, '..', 'source', 'web', 'stats.js'), 'utf8');
  const page = fs.readFileSync(path.join(here, '..', 'Tally.html'), 'utf8');
  const a = page.indexOf('/* @@begin stats.js */'), b = page.indexOf('/* @@end stats.js */');
  assert.ok(a >= 0 && b > a, 'Tally.html does not contain the engine markers');
  return page.slice(a, b);
}
const ctx = {};
vm.createContext(ctx);
vm.runInContext(engineCode(), ctx);
const S = ctx.Stats;

const refs = JSON.parse(fs.readFileSync(path.join(here, 'refs.json'), 'utf8'));
const num = v => (v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : v);
function field(res, key) {
  if (key === 'value') return res;
  if (key.startsWith('value.')) return res[+key.slice(6)];
  return key.split('.').reduce((v, k) => (v == null ? v : v[k]), res);
}
const close = (got, want, { rtol = 1e-9, atol = 1e-12 } = {}) =>
  got === want || (Number.isFinite(got) && Math.abs(got - want) <= atol + rtol * Math.abs(want));

function check(cases) {
  const bad = [];
  for (const c of cases) {
    const res = S[c.fn](...c.args.map(a => (a === null ? undefined : a)));
    if (c.montecarlo) {
      const ok = res.ok && /montecarlo/.test(res.method) && Math.abs(res.p - c.expect.p) <= 4 * res.mcError && res.U1 === c.expect.U1;
      if (!ok) bad.push(`${c.fn} Monte Carlo: p ${res.p} (method ${res.method}, error ${res.mcError}) vs exact ${c.expect.p}`);
      continue;
    }
    if (res && typeof res === 'object' && !Array.isArray(res) && res.ok === false) { bad.push(`${c.fn} ${c.note || ''}: ${res.status}`); continue; }
    for (const [k, w] of Object.entries(c.expect)) {
      const got = field(res, k), want = num(w);
      if (!close(got, want, c.tol)) bad.push(`${c.fn}(${c.note || JSON.stringify(c.args).slice(0, 60)}) ${k}: got ${got}, ${c.source} ${want}`);
    }
  }
  assert.equal(bad.length, 0, `\n${bad.length} mismatches:\n` + bad.join('\n'));
}
test(`engine ${S.VERSION} against ${refs.cases.length} reference cases (${refs.versions.r}, SciPy ${refs.versions.scipy})${fromPage ? ', copy in Tally.html' : ''}`, () => check(refs.cases));
const tree = JSON.parse(fs.readFileSync(path.join(here, 'refs-tree.json'), 'utf8'));
test(`decision-tree tests against ${tree.cases.length} reference cases (${tree.versions.r}, SciPy ${tree.versions.scipy})${fromPage ? ', copy in Tally.html' : ''}`, () => check(tree.cases));

test('report fixtures: the values quoted in the research reports', () => {
  const w = S.welch([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
  assert.ok(close(w.t, -1.8973665961, { rtol: 1e-9 }) && close(w.df, 5.8823529412, { rtol: 1e-9 }) && close(w.p, 0.1075311949, { rtol: 1e-8 }));
  const m = S.mannWhitney([1, 2, 2], [2, 3, 4], { method: 'asymptotic' });
  assert.ok(m.U1 === 1 && close(m.p, 0.1641597285, { rtol: 1e-8 }));
  assert.equal(S.mannWhitney([1, 2, 3], [4, 5, 6]).p, 0.1);
  assert.ok(close(S.mannWhitney([1, 2], [3, 4]).p, 1 / 3, { rtol: 1e-14 }));
  const day6 = [447.1, 417.2, 413.6, 408.2, 427.3, 890.0], sw = S.shapiroWilk(day6), d = S.describe(day6);
  assert.ok(Math.abs(sw.W - 0.5601) < 5e-5 && Math.abs(sw.p - 0.000147) < 5e-7, `W ${sw.W} p ${sw.p}`);
  assert.ok(Math.abs(d.mean - 500.57) < 0.005 && Math.abs(d.sem - 78.09) < 0.005);
});

test('hostile datasets (reports E6): no NaN, no crash, a stated reason', () => {
  const A = [1, 1, 1, 1, 1, 1], B = [2, 2, 2, 2, 2, 2];
  assert.equal(S.welch(A, B).status, 'zero_standard_error');
  assert.equal(S.shapiroWilk(A).status, 'constant');
  assert.equal(S.describe(A).sd, 0);
  const mw = S.mannWhitney(A, B);
  assert.ok(mw.ok && close(mw.p, 2 / 924, { rtol: 1e-12 }), 'complete separation with ties: every relabelling');
  assert.equal(S.mannWhitney(A, A).status, 'all_tied_no_rank_information');
  assert.equal(S.shapiroWilk([1, 2]).status, 'insufficient_n');
  const one = S.describe([5]);
  assert.ok(one.n === 1 && one.sd === null && one.sem === null && one.ci === null, 'n = 1: SD and SEM undefined, not 0');
  assert.equal(S.welch([1], [2, 3]).status, 'insufficient_n');
  assert.equal(S.describe([]).n, 0);
  const huge = S.describe([1, 1, 1, 1, 1, 1e15]);
  assert.ok(Number.isFinite(huge.mean) && Number.isFinite(huge.sd));
  assert.equal(S.wilcoxon([0, 0, 0]).status, 'insufficient_n');
  const pz = S.wilcoxon([1, 2], [1, 2]);
  assert.equal(pz.ok, false);
  assert.equal(S.anova([[1, 1], [2, 2]]).status, 'zero_within_variance');
  const km = S.kaplanMeier([1, ...Array(19).fill(20)], Array(20).fill(1));
  assert.ok(km.median === 20 && Number.isNaN(km.medianCi[0]) && Number.isNaN(km.medianCi[1]), 'everyone dies: median 20, its interval not estimable (R: NA), not "not reached"');
  { const r = S.cohenKappa([[10, 5], [0, 0]]); assert.ok(r.ok && r.kappa === 0, 'one rater used one category: kappa is defined (0), as statsmodels and irr::kappa2'); }
  { const r = S.cohenKappa([[10, 0], [0, 0]]); assert.ok(r.ok && Number.isNaN(r.kappa) && /undefined/.test(r.reason), 'both raters one and the same category: NaN with a reason, not an error'); }
  const dc = JSON.parse(fs.readFileSync(path.join(here, 'dose-cases.json'), 'utf8'));
  for (const [name, v] of Object.entries(dc.refuse)) { const r = S.fourPL(v.conc, v.y); assert.ok(!r.ok, `dose-response case ${name}: no EC50 may be reported (got ${r.ec50})`); }
  const wk = S.cohenKappa([[1, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 2], [0, 0, 1, 2]], { weights: 'linear', scores: [0, 1, 2, 5] });
  assert.ok(Math.abs(wk.kappa - 0.4762) < 5e-5, `weighted kappa weights follow the score values (0 to 5), not their ranks: ${wk.kappa}`);
});

test('properties: order, scale, swapping groups', () => {
  const g = S.rng(7), x = Array.from({ length: 15 }, () => 10 + 2 * g.normal()), y = Array.from({ length: 12 }, () => 11 + 3 * g.normal());
  const rev = a => a.slice().reverse();
  const w1 = S.welch(x, y), w2 = S.welch(rev(x), rev(y)), w3 = S.welch(x.map(v => v * 1000), y.map(v => v * 1000));
  assert.ok(close(w1.p, w2.p, { rtol: 1e-12 }) && close(w1.t, w3.t, { rtol: 1e-12 }), 'order and units do not change the test');
  const m1 = S.mannWhitney(x, y), m2 = S.mannWhitney(y, x);
  assert.ok(close(m1.p, m2.p, { rtol: 1e-12 }) && m1.U1 === m2.U2, 'swapping groups swaps U and keeps p');
  const a = S.anova([x, y]), s = S.studentT(x, y);
  assert.ok(close(a.F, s.t * s.t, { rtol: 1e-10 }) && close(a.p, s.p, { rtol: 1e-9 }), 'two groups: F = t squared');
  assert.ok(close(a.ssb + a.ssw, a.sst, { rtol: 1e-12 }), 'SST = SSB + SSW');
  const r1 = S.rng(3), r2 = S.rng(3);
  assert.equal(r1(), r2(), 'the generator repeats from a seed');
  assert.ok(close(S.tInv(0.975, 5.8823529412), -S.tInv(0.025, 5.8823529412), { rtol: 1e-13 }));
  for (const p of [1e-12, 0.01, 0.4]) assert.ok(close(S.normCdf(S.normInv(p)), p, { rtol: 1e-13 }));
});

test('Shapiro-Wilk wording never says "normal"', () => {
  const states = new Set([S.shapiroWilk([1, 2, 4]).state, S.shapiroWilk([5, 5.5, 6.1, 6.2, 9.7]).state, S.shapiroWilk([447.1, 417.2, 413.6, 408.2, 427.3, 890]).state]);
  for (const s of states) assert.ok(['low_power', 'departure_low_power', 'departure', 'no_departure', 'too_large'].includes(s), s);
  const big = Array.from({ length: 6000 }, (_, i) => S.normInv((i + 0.5) / 6000));
  const r = S.shapiroWilk(big);
  assert.ok(r.state === 'too_large' && r.pSuppressed, 'above 5,000 the p value is suppressed');
});

/* The random number generator (11 November 2026, pipeline/tally-v1/QUESTIONS.md). The expected integers were
   worked out from the published definition of sfc32 (tmp = a + b + counter; counter++; a = b ^ (b >> 9);
   b = c + (c << 3); c = rotl(c, 21) + tmp) in whole-number (BigInt) arithmetic, with Tally's starting state
   and 15 warm-up rounds: not from stats.js. */
const KAT = {
  20261023: [2066381374, 4186220926, 3513508648, 4046851550, 2564474791, 477001867],
  0: [47794497, 2454270595, 3904855535, 1618415911, 2662957284, 1616081501],
  4294967295: [683205247, 1546384827, 2951948325, 1467489144, 2767260193, 3866734936]
};
const chi2 = (counts, n) => counts.reduce((s, c) => s + (c - n / counts.length) ** 2 / (n / counts.length), 0);

test('generator: known answers for fixed seeds', () => {
  for (const [seed, want] of Object.entries(KAT)) {
    const g = S.rng(Number(seed));
    assert.deepEqual(want.map(() => g() * 4294967296), want, `32-bit outputs, seed ${seed}`);
    /* 53-bit draw: the top 27 bits of one output, then the top 26 bits of the next */
    const d = S.rng(Number(seed)), dbl = i => (Math.floor(want[i] / 32) * 67108864 + Math.floor(want[i + 1] / 64)) / 9007199254740992;
    assert.deepEqual([d.double(), d.double(), d.double()], [dbl(0), dbl(2), dbl(4)], `53-bit draws, seed ${seed}`);
    const k = S.rng(Number(seed));
    assert.deepEqual(want.map(() => k.int(10)), want.map(v => v % 10), `whole numbers below 10, seed ${seed}`);
  }
  /* a range of 3 x 2^30: outputs at or above it are thrown away and drawn again, never folded back */
  const r = S.rng(20261023);
  assert.deepEqual([r.int(3221225472), r.int(3221225472), r.int(3221225472)], [2066381374, 2564474791, 477001867]);
  assert.equal(S.rng(3).version, 'sfc32-v2');
  assert.equal(S.rng(-1).seed, 4294967295, 'the seed reported is the seed used');
  assert.equal(S.rng(4294967296 * 3 + 5).seed, 5);
  assert.equal(S.rng(5)(), S.rng(4294967296 * 3 + 5)(), 'a seed past 2^32 is the same generator as its remainder');
  const a = S.rng(3), b = S.rng(3);
  assert.deepEqual(Array.from({ length: 50 }, () => a.normal()), Array.from({ length: 50 }, () => b.normal()), 'repeats from a seed');
});

test('generator: 53-bit draws in [0, 1)', () => {
  const g = S.rng(11); let odd = 0, fine = 0, sum = 0; const n = 20000, bins = new Array(10).fill(0);
  for (let i = 0; i < n; i++) {
    const u = g.double(), w = u * 9007199254740992;
    assert.ok(u >= 0 && u < 1 && Number.isInteger(w), `a multiple of 2^-53 in [0, 1): ${u}`);
    if (w % 2 === 1) odd++;
    if (!Number.isInteger(u * 4294967296)) fine++;
    sum += u; bins[Math.floor(u * 10)]++;
  }
  assert.ok(Math.abs(odd / n - 0.5) < 0.02, `the lowest of the 53 bits is set half the time: ${odd / n}`);
  assert.ok(fine / n > 0.99, `finer than 32 bits: ${fine / n}`);
  assert.ok(Math.abs(sum / n - 0.5) < 4 * Math.sqrt(1 / 12 / n), `mean ${sum / n}`);
  assert.ok(chi2(bins, n) < 27.88, `even over ten bins (chi-square, 9 df, 0.001 point): ${chi2(bins, n)}`);
});

test('generator: whole numbers without bias', () => {
  /* a range that is not a power of two */
  const g = S.rng(5), n = 70000, c7 = new Array(7).fill(0);
  for (let i = 0; i < n; i++) { const v = g.int(7); assert.ok(Number.isInteger(v) && v >= 0 && v < 7); c7[v]++; }
  assert.ok(chi2(c7, n) < 22.46, `seven outcomes equally often (chi-square, 6 df, 0.001 point): ${chi2(c7, n)}`);
  /* a large range, where scaling (floor(u k)) or folding (x mod k) gives some values twice the chance */
  const h = S.rng(6), m = 30000, k = 3221225472, c3 = [0, 0, 0], low = [0, 0, 0];
  for (let i = 0; i < m; i++) { const v = h.int(k); c3[v % 3]++; low[Math.floor(v / 1073741824)]++; }
  assert.ok(chi2(c3, m) < 13.82, `no remainder favoured (chi-square, 2 df, 0.001 point): ${chi2(c3, m)}`);
  assert.ok(chi2(low, m) < 13.82, `no third of the range favoured: ${chi2(low, m)}`);
  assert.equal(S.rng(1).int(1), 0);
  for (const bad of [0, -3, 2.5, NaN, 4294967297, '7']) assert.throws(() => S.rng(1).int(bad), e => e.name === 'RangeError', `int(${bad})`);
});

test('generator: normal draws and Monte Carlo agree with theory', () => {
  const g = S.rng(9), n = 200000; let s = 0, s2 = 0, out = 0;
  for (let i = 0; i < n; i++) { const z = g.normal(); assert.ok(Number.isFinite(z)); s += z; s2 += z * z; if (Math.abs(z) > 1.959963984540054) out++; }
  const mean = s / n, v = s2 / n - mean * mean;
  assert.ok(Math.abs(mean) < 4 / Math.sqrt(n), `mean ${mean}`);
  assert.ok(Math.abs(v - 1) < 4 * Math.sqrt(2 / n), `variance ${v}`);
  assert.ok(Math.abs(out / n - 0.05) < 4 * Math.sqrt(0.05 * 0.95 / n), `5% beyond 1.96: ${out / n}`);
  /* Monte Carlo against the exact answer on the same data, and the same seed twice */
  const d = S.rng(21), x = Array.from({ length: 9 }, () => d.normal()), y = Array.from({ length: 8 }, () => 0.8 + d.normal());
  const ex = S.mannWhitney(x, y, { method: 'exact' }), mc = S.mannWhitney(x, y, { method: 'montecarlo', seed: 42 });
  assert.ok(/exact/.test(ex.how) && /montecarlo/.test(mc.method), `${ex.method}, ${mc.method}`);
  assert.ok(Math.abs(mc.p - ex.p) <= 4 * Math.sqrt(ex.p * (1 - ex.p) / mc.iterations), `Monte Carlo ${mc.p} against exact ${ex.p}`);
  assert.equal(S.mannWhitney(x, y, { method: 'montecarlo', seed: 42 }).p, mc.p, 'the same seed gives the same p');
  const other = S.mannWhitney(x, y, { method: 'montecarlo', seed: 43 });
  assert.ok(Math.abs(other.p - ex.p) <= 4 * Math.sqrt(ex.p * (1 - ex.p) / other.iterations), 'another seed agrees within Monte Carlo error');
  assert.equal(mc.generator, 'sfc32-v2');
  assert.match(mc.how, /seed 42, generator sfc32-v2/);
});
