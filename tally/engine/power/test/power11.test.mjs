// Power-11: whole n exact after the root search (the smallest whole n with power >= target, decided by the power function at
// n - 1 and n). Before, ceil(root) was one too high when the root lay within the bisection tolerance (1e-10 n, 3e-5 at
// n = 300,000) below a whole number, and one too low when it lay within the 1e-9 guard above one. MIT, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const P = await loadPower();
const REF = JSON.parse(readFileSync(new URL('./power11_reference.json', import.meta.url), 'utf8'));

// Each kind: the n solver, and the same real-n power function its root search uses (`at`), from seeded design parameters.
const KINDS = {
  t1: (u, s = 1) => { const o = { design: 'one-sample', d: s * (0.002 + 0.006 * u) }; return [o, P.tN, (n) => P.tPower({ ...o, n }).power]; },
  t2: (u, s = 1) => { const o = { design: 'two-sample', d: s * (0.003 + 0.008 * u), ratio: 1.5 }; return [o, P.tN, (n) => P.tPower({ ...o, n: undefined, n1: n, n2: 1.5 * n }).power]; },
  anova: (u, s = 1) => { const o = { k: 3, f: s * (0.002 + 0.005 * u) }; return [o, P.anovaN, (n) => P.anovaPower({ ...o, n }).power]; },
  inter: (u, s = 1) => { const o = { difference: s * (0.01 + 0.03 * u), sd: 1 }; return [o, P.interactionN, (n) => P.interactionPower({ ...o, n }).power]; },
  prop: (u) => { const o = { p1: 0.5, p2: 0.502 + 0.006 * u, ratio: 2 }; return [o, P.propN, (n) => P.propPower({ ...o, n: undefined, n1: n, n2: 2 * n }).power]; },
  cor: (u) => { const o = { r: 0.003 + 0.006 * u }; return [o, P.corN, (n) => P.corPower({ ...o, n }).power]; },
  spear: (u) => { const o = { r: 0.003 + 0.006 * u }; return [o, P.spearmanN, (n) => P.spearmanPower({ ...o, n }).power]; },
  fact: (u, s = 1) => { const o = { levels: [2, 3], term: [0, 1], f: s * (0.002 + 0.005 * u) }; return [o, P.factorialN, (n) => P.factorialPower({ ...o, n }).power]; },
};
let seed = 20261119;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const nOf = (r) => (Number.isFinite(r.n) ? r.n : r.n1);

test('whole n: seeded grid, roots just below a whole number at large n (the old ceiling was one too high)', () => {
  // The target is the engine's own power at r = k - offset, so the smallest whole n is k. 8 kinds x 30 cases, n 1e4 to 2e6.
  const offs = [2e-6, 1e-5, 2.5e-5, 6e-5, 1.5e-4], bad = [];
  for (const [kind, make] of Object.entries(KINDS)) {
    for (let i = 0; i < 30; i++) {
      const [o, solve, at] = make(rnd()), want0 = 0.5 + 0.45 * rnd();
      const guess = solve({ ...o, power: want0 }).nExact, k = Math.round(guess), r = k - offs[i % offs.length] * k / 3e5;
      const want = at(r), res = solve({ ...o, power: want }), n = nOf(res);
      if (!(want > at(k - 1) && want <= at(k))) continue; // the power cannot separate the root from k at this n (does not occur here)
      if (n !== k || !(at(n - 1) < want) || !(at(n) >= want)) bad.push(`${kind} k ${k} r ${r} n ${n}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('whole n: seeded grid, roots just above a whole number at small n (the old 1e-9 guard was one too low)', () => {
  const offs = [1e-10, 3e-10, 7e-10], bad = [];
  let used = 0;
  for (const [kind, make] of Object.entries(KINDS)) {
    if (kind === 'prop' || kind === 'cor' || kind === 'spear') continue; // their small-n sizes are not monotone enough to construct here
    for (let i = 0; i < 30; i++) {
      const [o, solve, at] = make(rnd(), 60 + 40 * rnd()); // effects 60 to 100 times larger: n about 5 to 300
      const want0 = 0.5 + 0.45 * rnd(), guess = solve({ ...o, power: want0 }).nExact, k = Math.floor(guess), r = k + offs[i % offs.length];
      if (k < 4) continue;
      const want = at(r), res = solve({ ...o, power: want }), n = nOf(res);
      if (!(want > at(k))) continue; // the power cannot separate r from k (does not occur at these n)
      used++;
      if (n !== k + 1 || !(at(n - 1) < want) || !(at(n) >= want)) bad.push(`${kind} k ${k} r ${r} n ${n}`);
    }
  }
  assert.ok(used >= 100, `cases used ${used}`);
  assert.deepEqual(bad, []);
});

// engine-fix-2 (29 Nov 2026): the t cases of the mpmath reference are the normal limit of the t (the engine's model at
// df > 1e4 until then). The engine now follows the noncentral t there, so those six cases are checked against
// R 4.3.3 instead: power.t.test(n, delta = d, sd = 1, type = "one.sample", strict = TRUE)$power at the reference's n,
// and the smallest n whose power reaches the reference's target (each 2 above the normal-limit n).
const R_T1 = new Map([[270736, [0.867634906987974, 270738]], [263661, [0.835805042814828, 263663]], [323172, [0.940481927768359, 323174]],
  [131059, [0.65157907444557, 131061]], [169866, [0.727449954284036, 169868]], [265878, [0.659930904698524, 265880]]]);
// engine-fix-2 round 1 (29 Nov 2026): the same for Pearson r. The mpmath cases take the critical r from the normal z
// (the engine's rule at df > 1e4 until then); the engine now takes it from the t at any df, as R pwr 1.3.0
// pwr.r.test(n, r)$power, so the eight cases are checked against that (each n 2 above the z-rule n).
const R_COR = new Map([[264287, [0.764027826992885, 264289]], [269232, [0.779763086581041, 269234]], [190044, [0.72139226285166, 190046]],
  [371506, [0.889469581121014, 371508]], [175932, [0.670946109808505, 175934]], [225118, [0.794200679642839, 225120]],
  [239435, [0.690829120050807, 239437]], [370843, [0.914707759936658, 370845]]]);
test('whole n against an independent mpmath reference (30 digits; two proportions; n 1.3e5 to 4.4e5) and, for the one-sample t and Pearson r, R power.t.test and pwr.r.test', () => {
  for (const c of REF.cases) {
    if (c.kind === 'cor') {
      const [power, n] = R_COR.get(c.n);
      assert.ok(Math.abs(P.corPower({ r: c.r, n: c.n }).power - power) <= 2e-9, `cor power at ${c.n}`);
      assert.equal(nOf(P.corN({ r: c.r, power: c.target })), n, `cor n for the target of root ${c.root}`);
      continue;
    }
    if (c.kind === 't1') {
      const [power, n] = R_T1.get(c.n);
      assert.ok(Math.abs(P.tPower({ design: 'one-sample', d: c.d, n: c.n }).power - power) <= 2e-9, `t1 power at ${c.n}`);
      assert.equal(nOf(P.tN({ design: 'one-sample', d: c.d, power: c.target })), n, `t1 n for the target of root ${c.root}`);
      continue;
    }
    const o = c.kind === 't1' ? { design: 'one-sample', d: c.d } : c.kind === 'prop' ? { p1: c.p1, p2: c.p2 } : { r: c.r };
    const solve = c.kind === 't1' ? P.tN : c.kind === 'prop' ? P.propN : P.corN;
    const at = (n) => (c.kind === 't1' ? P.tPower({ ...o, n }) : c.kind === 'prop' ? P.propPower({ ...o, n1: n, n2: n }) : P.corPower({ ...o, n })).power;
    const res = solve({ ...o, power: c.target });
    assert.equal(nOf(res), c.n, `${c.kind} root ${c.root}`);
    // the engine's power at n - 1 and n against mpmath: far closer than the 5e-13 to 6e-11 gaps the decision rests on
    assert.ok(Math.abs(at(c.n - 1) - c.powerBelow) <= 2e-13, `${c.kind} ${c.n - 1}: ${at(c.n - 1)} vs ${c.powerBelow}`);
    assert.ok(Math.abs(at(c.n) - c.powerAt) <= 2e-13, `${c.kind} ${c.n}: ${at(c.n)} vs ${c.powerAt}`);
  }
});
