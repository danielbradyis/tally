// crossover3 (paired.mjs) without the sphericity assumption: the Greenhouse-Geisser corrected F and each pair on its own
// error, against R 4.3.3 (base R: lm, anova, the stats sphericity code; make_refs_crossover3.R -> refs-crossover3.json), and
// the stored null simulation (crossover3-sim.mjs -> crossover3-sim.json). The inputs are invented examples.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../paired.mjs';

const R = await load();
const REF = JSON.parse(readFileSync(new URL('./refs-crossover3.json', import.meta.url), 'utf8'));
const SIM = JSON.parse(readFileSync(new URL('./crossover3-sim.json', import.meta.url), 'utf8'));
const near = (got, want, rel = 1e-9, what = '') => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const run = C => R.crossover3(C.values.map((values, c) => ({ name: 'c' + c, values })), { order: C.order, log: C.log });

for (const [name, C] of Object.entries(REF)) test(`crossover3 against R, case ${name}: F, epsilon, corrected P, each pair on its own error, Holm, the pooled figures`, () => {
  const r = run(C), tf = v => (C.log ? Math.exp(v) : v);
  assert.equal(r.ok, true); near(r.test.value, C.F, 1e-9, 'F'); assert.deepEqual(r.test.dfUncorrected, C.df);
  near(r.test.epsilon, C.epsilon, 1e-9, 'epsilon'); near(r.test.df[0], C.epsilon * C.df[0], 1e-9); near(r.test.df[1], C.epsilon * C.df[1], 1e-9);
  near(r.test.p, C.p, 1e-8, 'p'); assert.equal(r.test.correction, 'greenhouse_geisser'); near(r.withinUnit.mse, C.mse, 1e-9, 'mse');
  const un = r.checks.find(c => c.id === 'uncorrected_f'); near(un.p, C.pUncorrected, 1e-8, 'uncorrected p'); assert.equal(un.switchesTest, false);
  assert.equal(r.effect.family.error, 'separate_per_pair'); assert.equal(r.effect.pairs.length, C.pairs.length);
  C.pairs.forEach((q, i) => { const g = r.effect.pairs[i]; assert.deepEqual(g.of, q.of);
    near(g.estimate, tf(q.est), 1e-9, 'est'); near(g.se, q.se, 1e-9, 'se'); near(g.df, q.df, 1e-12, 'df'); near(g.p, q.p, 1e-8, 'p'); near(g.pHolm, C.pHolm[i], 1e-8, 'holm');
    near(g.ci[0], tf(q.ci[0]), 1e-8, 'ci'); near(g.ci[1], tf(q.ci[1]), 1e-8, 'ci'); near(g.pooled.se, q.sePooled, 1e-9, 'pooled se'); near(g.pooled.p, q.pPooled, 1e-8, 'pooled p');
    assert.ok(g.simultaneousCi[0] <= g.ci[0] && g.ci[1] <= g.simultaneousCi[1]); });
  // R's own sphericity code (printed to 4 decimals) and, with every condition equally often in every period, the pair's own differences
  if (C.ggStats != null) { near(r.test.epsilon, C.ggStats, 6e-5, 'stats GG'); near(r.effect.pairs[0].se, C.seOwnDifferences10, 1e-9, 'own differences'); }
});

test('crossover3 deliberate error: the uncorrected P, the pooled SE and the pooled df are not what the result reports', () => {
  const C = REF.balanced4, r = run(C);   // condition SDs 0.5 to 2.5: epsilon 0.53
  assert.ok(r.test.epsilon < 0.6);
  assert.ok(Math.abs(r.test.p - C.pUncorrected) > 0.03, 'the main P must not be the uncorrected one');
  assert.ok(Math.abs(r.test.df[1] - C.df[1]) > 5);
  for (const g of r.effect.pairs) { assert.ok(Math.abs(g.se - g.pooled.se) > 0.02 * g.pooled.se, 'a pair SE must not be the pooled one'); assert.equal(g.df, C.n - 2); assert.notEqual(g.df, g.pooled.df); }
  // the two quietest conditions: a much smaller SE than pooled; the two with the noisiest: a larger one
  assert.ok(r.effect.pairs[0].se < 0.6 * r.effect.pairs[0].pooled.se); assert.ok(r.effect.pairs[4].se > 1.2 * r.effect.pairs[4].pooled.se);
  // Huynh-Feldt-Lecoutre (the planned correction, too liberal here) would give a different P
  const p1 = C.k - 1, nu = C.n - 2, gg = r.test.epsilon, hf = Math.min(1, ((nu + 1) * p1 * gg - 2) / (p1 * (nu - p1 * gg)));
  assert.ok(hf > gg + 0.05);
});

test('crossover3: spherical data keep epsilon near 1; a control keeps each pair on its own error; log and raw agree in form', () => {
  const order = REF.balanced3.order, groups = [0, 1, 2].map(c => ({ name: 'c' + c, values: order.map((o, i) => 20 + 0.4 * o.indexOf(c) + [0.3, -0.2, 0.25, -0.35, 0.1, -0.1, 0.2, -0.3, 0.05, 0.15, -0.25, 0.3][(i * 5 + c * 7) % 12] + Math.sin(i)) }));
  const r = R.crossover3(groups, { order }); assert.ok(r.test.epsilon > 0.8 && r.test.epsilon <= 1); assert.ok(r.test.p >= r.checks.find(c => c.id === 'uncorrected_f').p - 1e-12);
  const c = R.crossover3(groups, { order, control: 1 }); assert.equal(c.effect.pairs.length, 2); assert.equal(c.effect.family.error, 'separate_per_pair'); c.effect.pairs.forEach(g => assert.equal(g.df, 10));
  const lg = R.crossover3(groups, { order, log: true }); assert.equal(lg.test.correction, 'greenhouse_geisser'); assert.ok(lg.sensitivity.result.test.epsilon > 0);
  // two conditions that differ by a constant in every unit still get an interval: the period effects are estimated, so the pair's adjusted differences are not constant
  const flat = [groups[0], { name: 'same', values: groups[0].values.map(v => v + 1) }, groups[2]], f = R.crossover3(flat, { order });
  assert.equal(f.ok, true); assert.ok(f.effect.pairs[0].se > 0 && f.effect.pairs[0].ci[0] < f.effect.pairs[0].ci[1]);
});

test('crossover3: balance caution, a bad control, two units, readings with no error left', () => {
  const six = REF.balanced3.order.slice(0, 6), mk = (order, f) => [0, 1, 2].map(c => ({ name: 'c' + c, values: order.map((o, i) => f(o, i, c)) })), noisy = (o, i, c) => 5 + 0.3 * o.indexOf(c) + Math.sin(7 * i + 3 * c + 1);
  assert.equal(R.crossover3(mk(six, noisy), { order: six }).cautions, undefined);
  const five = six.slice(0, 5), u = R.crossover3(mk(five, noisy), { order: five });
  assert.deepEqual(u.cautions, [{ id: 'orders_not_balanced_over_periods', on: 'test' }, { id: 'orders_not_balanced_over_periods', on: 'effect' }]); assert.ok(Number.isFinite(u.test.p));
  assert.equal(R.crossover3(mk(six, noisy), { order: six, control: 7 }).reason, 'bad_control'); assert.equal(R.crossover3(mk(six, noisy), { order: six, control: 2 }).effect.pairs.length, 2);
  const two = R.crossover3(mk(six.slice(0, 2), noisy), { order: six.slice(0, 2) }); assert.equal(two.ok, false); assert.equal(two.resultClass, 'C7');
  assert.equal(R.crossover3(mk(six, (o, i, c) => 5 + i + 0.3 * o.indexOf(c) + 2 * c), { order: six }).reason, 'no_spread');   // exactly additive
  assert.equal(R.crossover3(mk(six, () => 4), { order: six }).reason, 'no_spread');
  assert.equal(R.crossover3(mk(six, (o, i, c) => 1e12 + noisy(o, i, c)), { order: six }).ok, true);   // a large offset with real error is not refused
  assert.equal(R.crossover3(mk(six, (o, i, c) => 1e150 * noisy(o, i, c)), { order: six }).reason, 'values_out_of_range');                                           // all the same
  // the lower limit of epsilon: one condition far noisier than the rest keeps epsilon at or above 1 / (k - 1)
  const wild = R.crossover3(mk(six, (o, i, c) => 5 + (c === 2 ? 1e6 * Math.sin(7 * i + 1) : 1e-3 * Math.sin(3 * i + c))), { order: six }); assert.ok(wild.test.epsilon >= 0.5 && wild.test.epsilon < 0.7, String(wild.test.epsilon));
});

test('crossover3 stored null simulation: with no effect the main P stays at or below 0.055 in every cell of the brief, the pooled F does not, and the reported pair intervals cover', () => {
  const brief = SIM.cells.filter(c => c.cov !== 'extreme'); assert.ok(SIM.sets >= 2000 && brief.length === 180);
  // 4,000 sets a cell (Monte Carlo SE 0.0035 at 0.05); every cell above 0.052 was run again with 40,000 sets on another seed (`recheck`, SE 0.0011)
  assert.notEqual(SIM.recheckSeed, SIM.seed);
  for (const c of brief) { if (c.main > 0.052) assert.ok(c.recheckSets >= 9 * SIM.sets, 'recheck too short'); const v = c.main > 0.052 ? c.recheck : c.main; assert.ok(v <= 0.055, `main P ${c.main}, recheck ${c.recheck}, at k ${c.k}, n ${c.n}, ${c.cov}, ${c.order}`); }
  assert.ok(Math.max(...brief.filter(c => c.cov === 'condsd' && c.n >= 5).map(c => c.uncorrected)) > 0.065, 'the false alarm of the pooled F is reproduced');
  assert.ok(Math.min(...brief.map(c => c.pairCoverage)) >= 0.94 && Math.min(...brief.map(c => c.pairCoveragePooled)) < 0.90);
  assert.ok(Math.min(...brief.map(c => c.simultaneousCoverage)) >= 0.94 && Math.max(...brief.map(c => c.anyHolm)) <= 0.055);
});
