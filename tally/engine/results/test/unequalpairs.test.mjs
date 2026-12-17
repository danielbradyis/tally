// Dunnett's T3 and Tamhane's T2 (all pairs, unequal variances) against R 4.3.3: PMCMRplus tamhaneT2Test, stats::t.test and the
// studentised maximum modulus by base R integrate with the fractional Welch df (refs-batch1.json: B1.welchposthoc.2 with
// simultaneous intervals; C5.13.welchposthoc.1, NumPy and SciPy, checked in R). pT3wholeDf (PMCMRplus, df rounded) is
// not the target: the test shows the engine is NOT that value where the two differ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';

const R = await load();
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch1.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const G = lists => lists.map((values, i) => ({ name: 'g' + (i + 1), values }));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);

for (const id of ['B1.welchposthoc.2', 'C5.13.welchposthoc.1']) test(id + ': t, Welch df, adjusted p and simultaneous intervals', () => {
  const c = REF.get(id), e = c.expect, lists = c.args.groups, k = lists.length, m = k * (k - 1) / 2;
  const t3 = R.unequalPairs(G(lists)), t2 = R.unequalPairs(G(lists), { method: 'tamhane_t2' });
  assert.equal(t3.ok, true); assert.equal(t3.analysis, 'dunnett_t3'); assert.equal(t3.effect.family.adjustment, 'studentised_maximum_modulus');
  assert.equal(t2.ok, true); assert.equal(t2.analysis, 'tamhane_t2'); assert.equal(t2.effect.family.adjustment, 'sidak');
  assert.equal(t3.effect.pairs.length, m); assert.equal(t3.effect.family.size, m); assert.equal(t2.effect.family.size, m);
  assert.deepEqual(t3.counts.byGroup, lists.map(v => v.length));
  let checked = 0, offWhole = 0;
  for (const [n, q] of t3.effect.pairs.entries()) {
    const [j, i] = q.of, key = `${i + 1}v${j + 1}`, s = t2.effect.pairs[n];
    assert.deepEqual(s.of, q.of);
    for (const [name, got] of [['t', q.t], ['df', q.df], ['pT3', q.p], ['pT2', s.p], ['diff', q.estimate], ['ciT3lo', q.ci[0]], ['ciT3hi', q.ci[1]], ['ciT2lo', s.ci[0]], ['ciT2hi', s.ci[1]]]) {
      const want = e[name + '.' + key];
      if (want === undefined) { assert.ok(id.startsWith('C5.13') && /^(diff|ci)/.test(name), `no expected value ${name}.${key}`); continue; }
      near(got, want, c.tol, `${name}.${key}`); checked++;
    }
    near(s.t, q.t, { rel: 1e-15, abs: 0 }, 't the same in both'); assert.equal(s.df, q.df); assert.equal(s.pUnadjusted, q.pUnadjusted);
    if (Math.abs(q.p - e['pT3wholeDf.' + key]) > 1e-3) offWhole++;
  }
  assert.equal(checked, id.startsWith('B1') ? 9 * m : 4 * m);
  assert.ok(offWhole >= 1, 'the fractional df must differ from the rounded-df value somewhere');
});

test('rules that always hold', () => {
  const lists = REF.get('B1.welchposthoc.2').args.groups, tol = { rel: 1e-9, abs: 1e-12 };
  const t3 = R.unequalPairs(G(lists)), t2 = R.unequalPairs(G(lists), { method: 'tamhane_t2' });
  for (const [n, q] of t3.effect.pairs.entries()) {
    const s = t2.effect.pairs[n];
    // unadjusted <= T3 <= T2 (Sidak's inequality), and T2 <= Bonferroni
    assert.ok(q.pUnadjusted <= q.p && q.p <= s.p && s.p <= Math.min(1, 6 * q.pUnadjusted) + 1e-15, `order of p, pair ${q.of}`);
    assert.ok(q.critical < s.critical, 'T3 interval is the narrower');
    // the interval and the adjusted p agree at 0.05
    for (const r of [q, s]) { assert.equal(r.ci[0] > 0 || r.ci[1] < 0, r.p < 0.05); near((r.ci[0] + r.ci[1]) / 2, r.estimate, tol, 'centre'); }
    // the critical value is the point where the adjusted p is 0.05: rebuild p at |t| = critical through another pair's route
    near(s.critical, Math.abs(s.estimate - s.ci[0]) / s.se, tol, 'critical');
  }
  // group order: the same pairs with the sign turned
  const back = R.unequalPairs(G([...lists].reverse()));
  for (const q of t3.effect.pairs) {
    const [j, i] = q.of, o = back.effect.pairs.find(r => r.of[0] === 3 - i && r.of[1] === 3 - j);
    near(o.estimate, -q.estimate, tol, 'reversed estimate'); near(o.p, q.p, tol, 'reversed p'); near(o.ci[0], -q.ci[1], tol, 'reversed ci');
  }
  // shift and scale: 3y + 7 leaves t, df and p, and multiplies the interval by 3
  const moved = R.unequalPairs(G(lists.map(v => v.map(y => 3 * y + 7))));
  moved.effect.pairs.forEach((q, n) => { near(q.p, t3.effect.pairs[n].p, tol, 'p'); near(q.ci[1], 3 * t3.effect.pairs[n].ci[1], tol, 'ci'); });
  // log scale: ratios, the same test as on logs
  const lg = R.unequalPairs(G(lists), { log: true }), onLogs = R.unequalPairs(G(lists.map(v => v.map(Math.log))));
  assert.equal(lg.scale, 'log'); assert.equal(lg.effect.kind, 'ratio');
  lg.effect.pairs.forEach((q, n) => { near(q.p, onLogs.effect.pairs[n].p, tol, 'p'); near(Math.log(q.ci[0]), onLogs.effect.pairs[n].ci[0], tol, 'ci'); });
  // three groups: m = 3; a far tail stays a small positive number between the unadjusted p and 3 times it
  const far = R.unequalPairs(G([[1, 1.1, 0.9, 1.05, 0.95], [101, 101.1, 100.9, 101.05, 100.95], [51, 51.1, 50.9, 51.05, 50.95]]));
  assert.equal(far.effect.family.size, 3);
  for (const q of far.effect.pairs) assert.ok(q.p > 0 && q.p >= q.pUnadjusted && q.p <= 3 * q.pUnadjusted * (1 + 1e-6), `far tail ${q.p} vs ${q.pUnadjusted}`);
});

test('invalid input is refused with a reason, never a number', () => {
  const ok = [[1, 2, 4], [2, 5, 9], [3, 4, 8]];
  for (const method of ['dunnett_t3', 'tamhane_t2']) {
    const o = { method };
    for (const bad of [null, undefined, 'x', [], G(ok.slice(0, 2))]) assert.deepEqual(R.unequalPairs(bad, o), { ok: false, analysis: method, reason: 'wrong_number_of_groups' });
    assert.equal(R.unequalPairs(G([[1, 2, NaN], ok[1], ok[2]]), o).reason, 'values_not_numbers');
    assert.equal(R.unequalPairs([{ name: 'cages', values: [[1, 2], [3, 4]] }, ...G(ok.slice(1))], o).reason, 'values_not_numbers');
    const few = R.unequalPairs(G([ok[0], [5], ok[2]]), o);
    assert.equal(few.ok, false); assert.equal(few.reason, 'fewer_than_2_per_group'); assert.deepEqual(few.counts.byGroup, [3, 1, 3]);
    assert.equal(R.unequalPairs(G([ok[0], [], ok[2]]), o).reason, 'fewer_than_2_per_group');
    assert.equal(R.unequalPairs(G([ok[0], [5, 5, 5], ok[2]]), o).reason, 'a_group_has_no_spread');
    assert.equal(R.unequalPairs(G([ok[0], [0, 5, 6], ok[2]]), { ...o, log: true }).reason, 'log_needs_positive_values');
    assert.equal(R.unequalPairs(G(Array.from({ length: 22 }, (_, i) => [i, i + 1, i + 3])), o).reason, 'too_many_groups');
  }
  assert.equal(R.unequalPairs(G(ok), { method: 'games_howell' }).reason, 'bad_method');
});

// tally_mvt takes a closed form when every correlation is 0 (the studentised maximum modulus). It must be the general
// integral's value: compared here with correlations of 1e-18 (l_i = 1e-9), which go through the integral.
test('the zero-correlation path of tally_mvt equals its general integral', async () => {
  const m = await (await import('../../distributions/module/tally_mvt.mjs')).load(), tol = { rel: 1e-10, abs: 1e-300 };
  for (const [c, k, df] of [[0.3, 3, 1], [2.5, 6, 5.85590386733382], [4.46, 6, 8.3], [9, 10, 4.002], [2, 45, 30], [3.1, 6, Infinity]]) {
    const zero = new Array(k).fill(0), tiny = new Array(k).fill(1e-9);
    for (const sides of [1, 2]) {
      near(m.dunnett_sf(c, zero, df, sides), m.dunnett_sf(c, tiny, df, sides), tol, `sf ${c} ${k} ${df} ${sides}`);
      near(m.dunnett_cdf(c, zero, df, sides), m.dunnett_cdf(c, tiny, df, sides), tol, `cdf ${c} ${k} ${df} ${sides}`);
    }
    near(m.dunnett_quantile(0.95, zero, df, 2), m.dunnett_quantile(0.95, tiny, df, 2), tol, `quantile ${k} ${df}`);
  }
  // one variable: the two-sided t itself, which is the studentised range of two groups at c sqrt(2)
  near(m.dunnett_sf(2.2, [0], 7.5, 2), m.tukey_sf(2.2 * Math.SQRT2, 2, 7.5), tol, 'm = 1 is the range of 2');
});
