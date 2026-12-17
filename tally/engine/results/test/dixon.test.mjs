// Dixon's ratios r10, r11, r21, r22 (results/dixon.mjs; catalogue 1.13). References: refs-dixon.json, made by
// docs/jobs/dixon-noec/make_refs_dixon.py (NumPy and SciPy; versions inside): critical values by numerical integration
// of the ratio's distribution for normal samples, checked there by Monte Carlo; ratios by NumPy.
// Tolerances: ratios 1e-12; critical values equal to the integral rounded to 5 places.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dixonRatio, dixonCritical, dixonRecommended, DIXON_RATIOS } from '../dixon.mjs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-dixon.json', import.meta.url), 'utf8'));
const ALPHAS = ['0.1', '0.05', '0.01'], NAMES = ['r10', 'r11', 'r21', 'r22'];
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);

test('critical values: every entry of every ratio is the integrated value to 5 places', () => {
  let count = 0;
  for (const k of NAMES) {
    const [n0, n1] = REF.table[k].n;
    assert.equal(n0, DIXON_RATIOS[k].nMin); assert.equal(n1, 30);
    for (const a of ALPHAS) for (let n = n0; n <= n1; n++) { near(dixonCritical(k, n, Number(a)), REF.table[k][a][n - n0], 5.0000001e-6, `${k} n ${n} alpha ${a}`); count++; }
    assert.equal(dixonCritical(k, n0 - 1, 0.05), null); assert.equal(dixonCritical(k, 31, 0.05), null); assert.equal(dixonCritical(k, 10, 0.02), null);
  }
  assert.equal(count, 3 * (28 + 27 + 26 + 25));
});

test('critical values fall as n grows and as alpha grows; the reference script\'s own checks are recorded', () => {
  for (const k of NAMES) for (const a of [0.1, 0.05, 0.01]) for (let n = DIXON_RATIOS[k].nMin + 1; n <= 30; n++) assert.ok(dixonCritical(k, n, a) < dixonCritical(k, n - 1, a), `${k} ${n} ${a}`);
  for (const k of NAMES) for (let n = DIXON_RATIOS[k].nMin; n <= 30; n++) assert.ok(dixonCritical(k, n, 0.1) < dixonCritical(k, n, 0.05) && dixonCritical(k, n, 0.05) < dixonCritical(k, n, 0.01));
  assert.ok(REF.checks.quadrature_300_vs_500_nodes_max_abs < 1e-9);
  assert.ok(REF.checks.monte_carlo.max_abs_difference < 0.002);
  assert.equal(REF.checks.r10_vs_basic_mjs_table_5_places_max_abs, 0);
});

test('references: each ratio at each end, critical value and flags, every data set and alpha', () => {
  let seen = 0;
  for (const [name, c] of Object.entries(REF.cases)) for (const k of NAMES) for (const a of ALPHAS) {
    const r = dixonRatio(c.data, { ratio: k, alpha: Number(a) }), w = c.ratios[k], what = `${name} ${k} ${a}`;
    if (!w) { assert.equal(r.ok, false, what); assert.equal(r.reason, `${k}_needs_${DIXON_RATIOS[k].nMin}_to_30_values`); continue; }
    assert.ok(r.ok, what + ' ' + r.reason);
    near(r.critical, w.critical[a], 1e-12, what + ' critical');
    for (const e of ['low', 'high']) {
      if (w[e] === null) { assert.equal(r[e].ratio, null, what); assert.equal(r[e].flagged, false); continue; }
      near(r[e].ratio, w[e], 1e-12, `${what} ${e}`);
      assert.equal(r[e].flagged, w[e] > w.critical[a], `${what} ${e} flag`);
    }
    assert.deepEqual(r.flagged.map(f => f.end), ['low', 'high'].filter(e => r[e].flagged));
    assert.equal(r.removed, 0); assert.equal(r.action, 'flag_only'); assert.equal(r.p, null);
    seen++;
  }
  assert.ok(seen > 400, String(seen));
});

test('hand-worked: 1 2 3 4 5 6 7 20 (n = 8)', () => {
  const x = [4, 1, 20, 2, 7, 3, 6, 5];
  const r = dixonRatio(x);
  assert.equal(r.ratio, 'r11'); assert.deepEqual(r.notes, ['assumes_normal_values', 'two_outliers_at_one_end_can_mask', 'ratio_chosen_by_n']);
  near(r.high.ratio, 13 / 18, 1e-15, 'r11 high'); near(r.low.ratio, 1 / 6, 1e-15, 'r11 low');
  assert.deepEqual(r.flagged, [{ row: 2, value: 20, end: 'high', statistic: 'r11', statisticValue: 13 / 18, critical: r.critical, rule: 'dixon_ratio' }]);
  near(dixonRatio(x, { ratio: 'r10' }).high.ratio, 13 / 19, 1e-15, 'r10'); near(dixonRatio(x, { ratio: 'r21' }).high.ratio, 14 / 18, 1e-15, 'r21');
  near(dixonRatio(x, { ratio: 'r22' }).high.ratio, 14 / 17, 1e-15, 'r22'); near(dixonRatio(x, { ratio: 'r22' }).low.ratio, 2 / 5, 1e-15, 'r22 low');
  assert.ok(dixonRatio(x, { ratio: 'r22' }).notes.includes('not_the_recommended_ratio_for_this_n'));
  assert.ok(dixonRatio(x, { ratio: 'r22' }).notes.includes('three_outliers_at_one_end_can_mask'));
});

test('the ratio chosen by n: r10 for 3 to 7, r11 for 8 to 10, r21 for 11 to 13, r22 for 14 to 30', () => {
  for (let n = 3; n <= 30; n++) {
    const want = n <= 7 ? 'r10' : n <= 10 ? 'r11' : n <= 13 ? 'r21' : 'r22';
    assert.equal(dixonRecommended(n), want);
    const r = dixonRatio(Array.from({ length: n }, (_, i) => Math.sin(i) * 3 + i));
    assert.equal(r.ratio, want); assert.equal(r.rule.recommendedRatio, want); assert.equal(r.n, n);
    assert.equal(r.critical, dixonCritical(want, n, 0.05));
  }
  assert.equal(dixonRecommended(2), null); assert.equal(dixonRecommended(31), null);
});

test('r10 here gives the same numbers as the existing Dixon Q in basic.mjs', async () => {
  const A = await load();
  for (const [name, c] of Object.entries(REF.cases)) for (const a of [0.1, 0.05, 0.01]) {
    const old = A.outliers(c.data, { method: 'dixon', alpha: a }).groups[0], r = dixonRatio(c.data, { ratio: 'r10', alpha: a });
    assert.equal(r.critical, old.critical, name); assert.equal(r.low.ratio, old.qLow, name); assert.equal(r.high.ratio, old.qHigh, name);
    assert.deepEqual(r.flagged.map(f => f.end).sort(), old.flags.map(f => f.end).sort(), name);
  }
});

test('rules that always hold: a shift or a change of unit changes nothing; turning the data over swaps the ends', () => {
  for (const [name, c] of Object.entries(REF.cases)) for (const k of NAMES) {
    const r = dixonRatio(c.data, { ratio: k }); if (!r.ok) continue;
    const moved = dixonRatio(c.data.map(v => 8 * v + 64), { ratio: k }), turned = dixonRatio(c.data.map(v => -v), { ratio: k });
    for (const e of ['low', 'high']) {
      const other = e === 'low' ? 'high' : 'low';
      if (r[e].ratio === null) { assert.equal(turned[other].ratio, null); continue; }
      near(moved[e].ratio, r[e].ratio, 1e-11, `${name} ${k} moved`); near(turned[other].ratio, r[e].ratio, 1e-13, `${name} ${k} turned`);
      assert.ok(r[e].ratio >= 0 && r[e].ratio <= 1);
    }
  }
});

test('false flags in normal samples come at alpha / 2 at each end (seeded simulation, 20,000 samples each)', () => {
  let state = 20261126;
  const u = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  for (const [n, k] of [[5, 'r10'], [9, 'r11'], [12, 'r21'], [20, 'r22'], [6, 'r22'], [30, 'r11']]) {
    let low = 0, high = 0, any = 0; const B = 20000;
    for (let b = 0; b < B; b++) { const r = dixonRatio(Array.from({ length: n }, z), { ratio: k }); if (r.low.flagged) low++; if (r.high.flagged) high++; if (r.flagged.length) any++; }
    // 4 standard errors of a rate of 0.025 in 20,000 is 0.0044
    assert.ok(Math.abs(low / B - 0.025) < 0.0044, `${k} n ${n} low: ${low / B}`); assert.ok(Math.abs(high / B - 0.025) < 0.0044, `${k} n ${n} high: ${high / B}`);
    // either end: never above alpha. It is alpha less the chance of both ends at once, which is not small for r22 at
    // n = 6 (one close pair in the middle raises both ratios): about 0.032 there, 0.05 elsewhere.
    assert.ok(any / B < 0.05 + 0.0062, `${k} n ${n} either: ${any / B}`);
    if (!(k === 'r22' && n === 6)) assert.ok(any / B > 0.05 - 0.0062, `${k} n ${n} either: ${any / B}`);
  }
});

test('ties and ends without spread', () => {
  const t = REF.cases.ties_at_top.data;   // 3 4 5 6 7 8 9 20 20: the two far values hide each other from r11
  const a = dixonRatio(t);
  assert.equal(a.ratio, 'r11'); assert.equal(a.high.ratio, 0); assert.equal(a.high.row, 7); assert.equal(a.flagged.length, 0);
  const b = dixonRatio(t, { ratio: 'r21' });
  near(b.high.ratio, 11 / 16, 1e-15, 'r21 sees past the tie'); assert.equal(b.high.flagged, 11 / 16 > dixonCritical('r21', 9, 0.05));
  const c = dixonRatio([1, 1, 1, 1, 5], { ratio: 'r21' });
  assert.equal(c.ok, true); assert.equal(c.low.ratio, null); assert.equal(c.low.reason, 'no_spread_at_this_end'); assert.equal(c.high.ratio, 1);
  assert.ok(c.notes.includes('one_end_not_tested_no_spread'));
  assert.ok(!JSON.stringify(c).includes('NaN'));
});

test('units: with holders the test is on holder means and n is the number of holders', () => {
  const values = [], holders = [], means = [10.2, 9.7, 10.4, 9.9, 10.1, 10.0, 9.8, 10.3, 14.5];
  means.forEach((m, h) => [-0.3, 0, 0.3].forEach(d => { values.push(m + d); holders.push('cage' + h); }));
  const r = dixonRatio({ values, holders }), plain = dixonRatio(means.map((m, h) => ((m - 0.3) + m + (m + 0.3)) / 3));
  assert.equal(r.n, 9); assert.equal(r.unit, 'holder_means'); assert.deepEqual(r.counts, { values: 27, holders: 9, total: 9, flagged: 1 });
  assert.equal(r.high.ratio, plain.high.ratio); assert.equal(r.flagged[0].row, 8);
  const rows = dixonRatio(values);   // the 27 rows taken as units: another n, another ratio, another answer
  assert.equal(rows.n, 27); assert.equal(rows.unit, 'values'); assert.equal(rows.ratio, 'r22');
});

test('refusals: nothing throws and no result holds NaN', () => {
  const bad = (input, options, reason) => { const r = dixonRatio(input, options); assert.equal(r.ok, false); assert.equal(r.reason, reason); assert.equal(r.method, 'dixon_ratio'); };
  bad([1, 2], {}, 'fewer_than_3_values'); bad(Array.from({ length: 31 }, (_, i) => i), {}, 'dixon_needs_3_to_30_values');
  bad([1, 2, 3, 4], { alpha: 0.02 }, 'bad_alpha'); bad([1, 2, 3, 4], { alpha: '0.05' }, 'bad_alpha'); bad([1, 2, 3, 4], { ratio: 'r12' }, 'bad_ratio');
  bad([1, 2, 3, 4], { ratio: 'toString' }, 'bad_ratio'); bad([1, 2, 3], { ratio: 'r11' }, 'r11_needs_4_to_30_values'); bad([1, 2, 3, 4], { ratio: 'r21' }, 'r21_needs_5_to_30_values');
  bad([1, 2, 3, 4, 5], { ratio: 'r22' }, 'r22_needs_6_to_30_values'); bad([2, 2, 2, 2], {}, 'no_spread');
  bad([1, 2, NaN], {}, 'missing_values'); bad([1, 2, 'a'], {}, 'values_not_numbers'); bad(null, {}, 'values_missing'); bad([], {}, 'no_values');
  bad([1, 2, Infinity], {}, 'values_not_numbers');
  assert.equal(dixonRatio([1, 2, 3, 9], null).ok, true);
});
