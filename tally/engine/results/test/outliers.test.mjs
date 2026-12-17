// Outlier flags (engine id outliers; catalogue row 1.13: flags only, never removal): hand-worked cases, then references.
// refs-outliers.json (made by make_refs_outliers.py; versions inside): Hampel from NumPy's median, Grubbs' G, critical value and p
// from SciPy's t distribution, Dixon's Q against critical values integrated from Dixon's (1951) distribution (a transcription of
// Rorabacher's 1991 table is only a rough cross-check: review finding O1). Published worked examples: NIST/SEMATECH e-Handbook 1.3.5.17 (Grubbs, n = 8, G = 2.4687, one-sided critical
// value 2.032) and Wikipedia "Dixon's Q test" (n = 10, Q = 0.455). R (package outliers) is not installed; its numbers are not stored.
// Tolerances: statistics 1e-10 (relative to max(1, |value|)); p 1e-8 relative to itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const A = await load();
const REF = JSON.parse(readFileSync(new URL('./refs-outliers.json', import.meta.url), 'utf8'));
const CASES = Object.entries(REF.cases);
const nearP = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const HAND = [1, 2, 3, 4, 10];

test('wired: id, aliases, part and function', () => {
  assert.deepEqual(META.outliers, { part: 'basic', fn: 'outliers', options: {}, input: 'groups' });
  assert.equal(ALIASES.outlier, 'outliers'); assert.equal(ALIASES.outlier_flags, 'outliers');
  assert.ok(!A.unavailable.includes('outliers'));
  assert.equal(A.outlier_flags, A.outliers);
});

test('hand-worked Hampel (the default): 1 2 3 4 100', () => {
  // median 3; absolute deviations 2 1 0 1 97, MAD 1, scaled 1.4826; limits 3 -/+ 3 x 1.4826 = -1.4478 and 7.4478; 100 lies 97 / 1.4826 scaled MADs out.
  const data = [1, 2, 3, 4, 100], r = A.outliers([{ name: 'a', values: data }]);
  assert.equal(r.ok, true); assert.equal(r.method, 'hampel'); assert.equal(r.action, 'flag_only'); assert.equal(r.removed, 0);
  assert.deepEqual(r.rule, { id: 'hampel', centre: 'median', k: 3, madScale: 1.4826, flagIf: 'abs(value - median) > k * madScale * MAD' });
  const g = r.groups[0];
  assert.equal(g.n, 5); assert.equal(g.median, 3); assert.equal(g.mad, 1);
  near(g.lower, -1.4478, 1e-12, 'lower'); near(g.upper, 7.4478, 1e-12, 'upper');
  assert.equal(r.flagged.length, 1);
  assert.deepEqual({ ...r.flagged[0], statisticValue: 0 }, { group: 'a', groupIndex: 0, row: 4, value: 100, statistic: 'robust_z', statisticValue: 0, rule: 'hampel' });
  near(r.flagged[0].statisticValue, 97 / 1.4826, 1e-12, 'robust z');
  assert.deepEqual(r.counts, { byGroup: [5], total: 5, lost: [0], flagged: 1 });
  assert.deepEqual(data, [1, 2, 3, 4, 100]);   // the input is left as it was
  assert.deepEqual(A.outliers(data).flagged.map(f => f.row), [4]);   // a plain list is one group
});

test('hand-worked Grubbs: 1 2 3 4 10', () => {
  // mean 4; squared deviations 9 4 1 0 36 = 50, s = sqrt(50 / 4) = 3.5355339; G = 6 / 3.5355339 = 1.6970563.
  // Two-sided 5% critical value for n = 5 in Grubbs' table: 1.715. t = sqrt(5 x 3 x G^2 / (16 - 5 G^2)) = sqrt(43.2 / 1.6) = sqrt(27).
  const r = A.outliers(HAND, { method: 'grubbs' }), g = r.groups[0];
  near(g.mean, 4, 1e-14, 'mean'); near(g.sd, Math.sqrt(12.5), 1e-14, 'sd'); near(g.G, 6 / Math.sqrt(12.5), 1e-13, 'G');
  assert.equal(g.critical.toFixed(3), '1.715');
  assert.deepEqual(g.suspect, { row: 4, value: 10 }); assert.equal(g.df, 3);
  assert.ok(g.p > 0.05 && g.p < 0.2, `p ${g.p}`);   // 10 x P(T3 > sqrt(27)) = 0.069
  assert.equal(g.p.toFixed(3), '0.069');
  assert.deepEqual(r.flagged, []); assert.equal(r.rule.alpha, 0.05); assert.equal(r.rule.sides, 'two');
  assert.equal(A.outliers(HAND, { method: 'grubbs', alpha: 0.1 }).flagged.length, 1);   // 1.697 > 1.672, the 10% value
});

test('hand-worked Dixon: 1 2 3 4 10', () => {
  // Q at the high end = (10 - 4) / (10 - 1) = 2/3, at the low end 1/9. Critical values for n = 5: 0.64236 (90%), 0.71024 (95%).
  const r = A.outliers(HAND, { method: 'dixon' }), g = r.groups[0];
  near(g.qHigh, 2 / 3, 1e-14, 'Q high'); near(g.qLow, 1 / 9, 1e-14, 'Q low'); near(g.Q, 2 / 3, 1e-14, 'Q');
  assert.equal(g.critical, 0.71024); assert.equal(g.p, null); assert.deepEqual(r.flagged, []);
  assert.match(r.rule.criticalSource, /integration_of_dixon_1951/);
  const f = A.outliers(HAND, { method: 'dixon', alpha: 0.1 }).flagged;
  assert.equal(f.length, 1); assert.equal(f[0].row, 4); assert.equal(f[0].critical, 0.64236); assert.equal(f[0].end, 'high');
});

test('hand-worked iterative Grubbs: flags are listed by step and the masking warning is always given', () => {
  const r = A.outliers([5.1, 4.9, 5, 5.2, 4.8, 5.05, 4.95, 30], { method: 'grubbs_iterative' }), g = r.groups[0];
  assert.deepEqual(r.flagged.map(f => [f.row, f.step]), [[7, 1]]);
  assert.equal(g.steps.length, 2); assert.equal(g.steps[1].n, 7); assert.equal(g.steps[1].flagged, false); assert.equal(g.stopped, 'not_flagged');
  assert.ok(r.warnings.includes('iterative_grubbs_can_mask')); assert.equal(r.rule.alphaAdjustedAcrossSteps, false);
});

// ---------------------------------------------------------------- references
test('references, Hampel: median, MAD, limits and flags (NumPy)', () => {
  assert.equal(REF.rule.k, 3); assert.equal(REF.rule.madScale, 1.4826);
  let flags = 0;
  for (const [name, c] of CASES) {
    const r = A.outliers(c.data), h = c.hampel;
    if (h.mad === 0) { assert.equal(r.ok, false, name); assert.equal(r.reason, 'mad_is_zero'); assert.deepEqual(r.groups[0].flags, []); assert.equal(r.removed, 0); continue; }
    const g = r.groups[0];
    assert.equal(g.n, h.n, name);
    for (const k of ['median', 'mad', 'scaledMad', 'lower', 'upper']) near(g[k], h[k], 1e-10, `${name} ${k}`);
    assert.deepEqual(r.flagged.map(f => [f.row, f.value]), h.flags.map(f => [f.index, f.value]), name);
    r.flagged.forEach((f, i) => { near(f.statisticValue, h.flags[i].statistic, 1e-10, `${name} robust z`); assert.ok(f.statisticValue > 3); });
    flags += r.flagged.length;
  }
  assert.ok(flags >= 15, `only ${flags} flags in the reference cases`);
});

test('references, Grubbs: G, critical value, p and the flag at alpha 0.05 and 0.01 (SciPy t)', () => {
  let yes = 0, no = 0;
  for (const [name, c] of CASES) for (const a of ['0.05', '0.01']) {
    const r = A.outliers(c.data, { method: 'grubbs', alpha: Number(a) }), g = r.groups[0], w = c.grubbs[a], what = `${name} alpha ${a}`;
    assert.equal(g.n, w.n, what); assert.equal(g.df, w.n - 2);
    near(g.mean, w.mean, 1e-10, what + ' mean'); near(g.sd, w.sd, 1e-10, what + ' sd');
    near(g.G, w.G, 1e-10, what + ' G'); near(g.critical, w.critical, 1e-10, what + ' critical'); nearP(g.p, w.p, 1e-8, what + ' p');
    assert.deepEqual(g.suspect, { row: w.index, value: w.value }, what);
    assert.deepEqual(r.flagged.map(f => f.row), w.flagged ? [w.index] : [], what);
    if (w.flagged) { yes++; assert.equal(r.flagged[0].statistic, 'G'); assert.equal(r.flagged[0].statisticValue, g.G); assert.equal(r.flagged[0].critical, g.critical); assert.equal(r.flagged[0].p, g.p); } else no++;
    assert.equal(g.G > g.critical, g.p < Number(a), what + ': the critical value and the p-value must agree');
  }
  assert.ok(yes >= 8 && no >= 8, `${yes} flagged, ${no} not`);
});

test('references, iterative Grubbs: every step (row, G, critical value, p) and where it stops', () => {
  let multi = 0;
  for (const [name, c] of CASES) {
    const r = A.outliers(c.data, { method: 'grubbs_iterative' }), g = r.groups[0], w = c.grubbs_iterative;
    assert.equal(g.steps.length, w.length, name);
    g.steps.forEach((s, i) => {
      const what = `${name} step ${i + 1}`;
      assert.equal(s.step, i + 1); assert.equal(s.n, w[i].n, what); assert.equal(s.row, w[i].index, what); assert.equal(s.value, w[i].value, what); assert.equal(s.flagged, w[i].flagged, what);
      near(s.G, w[i].G, 1e-10, what + ' G'); near(s.critical, w[i].critical, 1e-10, what + ' critical'); nearP(s.p, w[i].p, 1e-8, what + ' p');
    });
    const want = w.filter(s => s.flagged);
    assert.deepEqual(r.flagged.map(f => [f.row, f.step]), want.map((s, i) => [s.index, i + 1]), name);
    if (want.length > 1) multi++;
    assert.equal(g.stopped, w[w.length - 1].flagged ? (c.data.length - want.length < 3 ? 'fewer_than_3_left' : 'no_spread_left') : 'not_flagged', name);
    assert.equal(r.counts.total, c.data.length, name + ': nothing leaves the count');
  }
  assert.ok(multi >= 3, `${multi} cases with more than one step flagged`);
});

test('references, Dixon: Q at each end, critical value and flags at 90, 95 and 99 per cent', () => {
  let low = 0, high = 0;
  for (const [name, c] of CASES) for (const a of ['0.1', '0.05', '0.01']) {
    const r = A.outliers(c.data, { method: 'dixon', alpha: Number(a) }), what = `${name} alpha ${a}`;
    if (!c.dixon) { assert.equal(r.ok, false, what); assert.equal(r.reason, 'dixon_needs_3_to_30_values'); continue; }
    const g = r.groups[0], w = c.dixon[a];
    near(g.qLow, w.qLow, 1e-10, what + ' Q low'); near(g.qHigh, w.qHigh, 1e-10, what + ' Q high'); near(g.Q, w.Q, 1e-10, what + ' Q');
    assert.equal(g.critical, w.critical, what); assert.ok(Math.abs(g.critical - w.exact) <= 5.01e-6, what + ' critical value against the integral');
    assert.equal(g.low.row, w.lowIndex, what); assert.equal(g.high.row, w.highIndex, what);
    assert.deepEqual(r.flagged.map(f => [f.end, f.row]), [...(w.flagLow ? [['low', w.lowIndex]] : []), ...(w.flagHigh ? [['high', w.highIndex]] : [])], what);
    for (const f of r.flagged) { assert.equal(f.statistic, 'Q'); assert.equal(f.statisticValue, f.end === 'low' ? g.qLow : g.qHigh); assert.equal(f.critical, w.critical); }
    low += w.flagLow; high += w.flagHigh;
  }
  assert.ok(low >= 3 && high >= 10, `${low} low and ${high} high flags`);
});

test('Dixon critical values: every entry for n = 3 to 30 is the integrated value to 5 places; the transcribed table is within 0.006', () => {
  for (const a of ['0.1', '0.05', '0.01']) for (let n = 3; n <= 30; n++) {
    const g = A.outliers(Array.from({ length: n }, (_, i) => i * i), { method: 'dixon', alpha: Number(a) }).groups[0];
    assert.equal(g.critical, REF.dixon.critical[a][n - 3], `alpha ${a} n ${n}`);
    assert.ok(Math.abs(g.critical - REF.dixon.exact[a][n - 3]) <= 5.01e-6, `integral, alpha ${a} n ${n}`);
    assert.ok(Math.abs(g.critical - REF.dixon.rorabacher_transcription_not_used[a][n - 3]) < 0.006, `transcribed table, alpha ${a} n ${n}`);
    if (n > 3) assert.ok(g.critical < REF.dixon.critical[a][n - 4], `the values fall with n, alpha ${a} n ${n}`);
    if (a !== '0.1') assert.ok(g.critical > REF.dixon.critical[a === '0.05' ? '0.1' : '0.05'][n - 3], `a smaller alpha needs a larger Q, n ${n}`);
  }
});

test('published worked examples: NIST e-Handbook 1.3.5.17 (Grubbs) and the Dixon Q example', () => {
  // NIST: 8 mass spectrometer readings of a uranium isotope (Tietjen and Moore 1972). G = 2.4687 as printed (2.468765).
  // The handbook tests the upper side only (critical value 2.032 = the two-sided value at alpha 0.10).
  const nist = REF.cases.nist_uranium.data, g = A.outliers(nist, { method: 'grubbs' });
  assert.ok(Math.abs(g.groups[0].G - 2.4687) < 1e-4); assert.equal(g.flagged[0].value, 245.57);
  assert.equal(A.outliers(nist, { method: 'grubbs', alpha: 0.10 }).groups[0].critical.toFixed(3), '2.032');
  // Dixon: Q = (0.177 - 0.167) / (0.189 - 0.167) = 0.455: flagged at 90% (printed 0.412, here 0.41186), not at 95% (0.466, here 0.46559).
  const wiki = REF.cases.wiki_dixon.data, d90 = A.outliers(wiki, { method: 'dixon', alpha: 0.1 }), d95 = A.outliers(wiki, { method: 'dixon' });
  assert.equal(d90.groups[0].Q.toFixed(3), '0.455'); assert.equal(d90.groups[0].critical, 0.41186); assert.equal(d95.groups[0].critical, 0.46559);
  assert.deepEqual(d90.flagged.map(f => f.value), [0.167]); assert.deepEqual(d95.flagged, []);
});

// ---------------------------------------------------------------- invariants
const METHODS = ['hampel', 'grubbs', 'grubbs_iterative', 'dixon'];
const flagsOf = r => (r.ok ? r.flagged.map(f => f.groupIndex + ':' + f.row).sort() : r.reason);   // sorted: reflection swaps the order of Dixon's two ends
test('invariants: the flags do not change when every value is shifted, multiplied by a positive number, or reflected', () => {
  for (const [name, c] of CASES) for (const method of METHODS) {
    const base = A.outliers(c.data, { method }), top = Math.max(...c.data.map(Math.abs));
    for (const [what, f] of [['shift up', v => v + 16 * top], ['shift down', v => v - 16 * top], ['times 3.7', v => v * 3.7], ['times 1e-6', v => v * 1e-6], ['reflected', v => -v], ['times -0.25 plus shift', v => -0.25 * v + 4 * top]]) {
      const r = A.outliers(c.data.map(f), { method });
      assert.deepEqual(flagsOf(r), flagsOf(base), `${name} ${method} ${what}`);
      if (r.ok && method === 'grubbs') near(r.groups[0].G, base.groups[0].G, 1e-9, `${name} G ${what}`);
      if (r.ok && method === 'dixon') near(r.groups[0].Q, base.groups[0].Q, 1e-9, `${name} Q ${what}`);
    }
  }
});

test('invariants: the order of the rows changes which rows are named, never which values', () => {
  for (const [name, c] of CASES) for (const method of METHODS) {
    const base = A.outliers(c.data, { method }), rev = A.outliers(c.data.slice().reverse(), { method });
    const vals = r => (r.ok ? r.flagged.map(f => f.value).sort((a, b) => a - b) : r.reason);
    assert.deepEqual(vals(rev), vals(base), `${name} ${method}`);
    if (rev.ok) for (const f of rev.flagged) assert.equal(c.data[c.data.length - 1 - f.row], f.value, `${name} ${method}: the row holds the value`);
  }
});

test('nothing is ever removed: n, counts and the input stay whole whatever is flagged', () => {
  for (const [name, c] of CASES) for (const method of METHODS) {
    const data = c.data.slice(), r = A.outliers([{ name: 'g', values: data }], { method });
    assert.deepEqual(data, c.data, name); assert.equal(r.removed, 0);
    if (!r.ok) continue;
    assert.equal(r.action, 'flag_only'); assert.equal(r.groups[0].n, c.data.length); assert.equal(r.counts.total, c.data.length); assert.equal(r.counts.flagged, r.flagged.length);
    for (const f of r.flagged) { assert.equal(c.data[f.row], f.value); assert.equal(f.rule, method); assert.equal(typeof f.statistic, 'string'); assert.ok(Number.isFinite(f.statisticValue)); }
  }
});

// ---------------------------------------------------------------- edge cases
test('masking: two far values close together hide each other from Grubbs and Dixon; Hampel flags both', () => {
  const x = REF.cases.masked_pair.data;   // eight values near 10, then 14.0 and 14.1
  const g = A.outliers(x, { method: 'grubbs' });
  assert.deepEqual(g.flagged, []); assert.ok(g.groups[0].p > 0.3); assert.ok(g.notes.includes('tests_one_suspect_two_or_more_can_mask'));
  const it = A.outliers(x, { method: 'grubbs_iterative' });
  assert.deepEqual(it.flagged, []); assert.equal(it.groups[0].steps.length, 1); assert.ok(it.warnings.includes('iterative_grubbs_can_mask'));
  const d = A.outliers(x, { method: 'dixon' });
  assert.deepEqual(d.flagged, []); assert.ok(d.groups[0].Q < 0.03); assert.ok(d.notes.includes('two_outliers_at_one_end_can_mask'));
  assert.deepEqual(A.outliers(x).flagged.map(f => f.value), [14.0, 14.1]);
});

test('fewer than 3 values: refused for every method, nothing flagged', () => {
  for (const method of METHODS) for (const values of [[], [4], [4, 900], [4, null, 900, NaN]]) {
    const r = A.outliers([{ name: 'a', values }], { method });
    assert.equal(r.ok, false, method); assert.equal(r.reason, 'too_few_values'); assert.equal(r.removed, 0);
    assert.deepEqual(r.groups[0].flags, []); assert.equal(r.groups[0].n, values.filter(v => typeof v === 'number' && !Number.isNaN(v)).length);
  }
});

test('all values equal: no spread, refused for every method; more than half equal: Hampel says the MAD is zero', () => {
  for (const method of METHODS) for (const values of [[5, 5, 5], [0.1, 0.1, 0.1, 0.1, 0.1, 0.1], [-3e8, -3e8, -3e8, -3e8]]) {
    const r = A.outliers(values, { method });
    assert.equal(r.ok, false, method); assert.equal(r.reason, 'a_group_has_no_spread'); assert.deepEqual(r.groups[0].flags, []);
  }
  const r = A.outliers([7, 7, 7, 7, 9]);
  assert.equal(r.ok, false); assert.equal(r.reason, 'mad_is_zero'); assert.equal(r.groups[0].mad, 0); assert.equal(r.groups[0].median, 7);
  // iterative Grubbs stops when what is left has no spread
  const it = A.outliers([7, 7, 7, 7, 7, 7, 7, 7, 30], { method: 'grubbs_iterative' });
  assert.deepEqual(it.flagged.map(f => f.row), [8]); assert.equal(it.groups[0].stopped, 'no_spread_left');
  // and when fewer than 3 are left
  const few = A.outliers([1, 1, 50], { method: 'grubbs_iterative' });
  assert.deepEqual(few.flagged.map(f => f.row), [2]); assert.equal(few.groups[0].stopped, 'fewer_than_3_left');
});

test('missing values are skipped and counted; rows are the positions in the list as given', () => {
  const clean = REF.cases.one_low.data, holes = [null, clean[0], undefined, ...clean.slice(1, 6), NaN, '', ...clean.slice(6)];
  const pos = i => (i === 0 ? 1 : i < 6 ? i + 2 : i + 4);
  for (const method of METHODS) {
    const a = A.outliers(clean, { method }), b = A.outliers([{ name: 'h', values: holes }], { method });
    assert.equal(b.groups[0].n, clean.length, method); assert.equal(b.groups[0].lost, 4); assert.deepEqual(b.counts, { byGroup: [clean.length], total: clean.length, lost: [4], flagged: a.flagged.length });
    assert.ok(a.flagged.length >= 1, method);
    assert.deepEqual(b.flagged.map(f => [f.row, f.value, f.statisticValue]), a.flagged.map(f => [pos(f.row), f.value, f.statisticValue]), method);
    for (const f of b.flagged) assert.equal(holes[f.row], f.value);
  }
});

test('values that are not numbers, and bad options, are refused', () => {
  for (const method of METHODS) {
    for (const bad of [[1, 2, 'x', 4], [1, 2, '3', 4], [1, 2, Infinity, 4], [1, 2, -Infinity, 4], [1, 2, true, 4], [1, 2, [3], 4]]) assert.equal(A.outliers([{ name: 'a', values: bad }], { method }).reason, 'values_not_numbers', method);
    for (const bad of [null, undefined, 7, 'abc', {}, [{ name: 'a' }], [{ name: 'a', values: 5 }]]) { const r = A.outliers(bad, { method }); assert.equal(r.ok, false); assert.equal(r.reason, 'values_not_numbers'); }
  }
  assert.equal(A.outliers(HAND, { method: 'rout' }).reason, 'bad_method');
  assert.equal(A.outliers(HAND, { method: 'Grubbs' }).reason, 'bad_method');
  for (const alpha of [0, 1, -0.05, 1.5, NaN, '0.05', Infinity]) for (const method of ['grubbs', 'grubbs_iterative', 'dixon']) assert.equal(A.outliers(HAND, { method, alpha }).reason, 'bad_alpha', `${method} ${alpha}`);
  const d = A.outliers(HAND, { method: 'dixon', alpha: 0.02 });
  assert.equal(d.reason, 'bad_alpha'); assert.deepEqual(d.allowed, [0.1, 0.05, 0.01]);
  assert.equal(A.outliers(HAND, { method: 'dixon', alpha: 'constructor' }).reason, 'bad_alpha');
  assert.equal(A.outliers(HAND, { method: 'grubbs', alpha: 0.02 }).ok, true);
  for (const k of [0, -3, NaN, Infinity, '3']) assert.equal(A.outliers(HAND, { k }).reason, 'bad_k');
  assert.equal(A.outliers(HAND, { method: 'hampel', alpha: 'ignored' }).ok, true);
  assert.equal(A.outliers([1, 2, 3, 4, 10], { k: 2 }).flagged.length, 1);   // 7 / 1.4826 = 4.72 scaled MADs
  assert.equal(A.outliers([1, 2, 3, 4, 10], { k: 5 }).flagged.length, 0); assert.equal(A.outliers([1, 2, 3, 4, 10], { k: 5 }).rule.k, 5);
});

test('Dixon: more than 30 values is refused; a doubled end value has Q = 0; both ends can be flagged', () => {
  const r31 = A.outliers(Array.from({ length: 31 }, (_, i) => (i === 30 ? 500 : i)), { method: 'dixon' });
  assert.equal(r31.ok, false); assert.equal(r31.reason, 'dixon_needs_3_to_30_values'); assert.equal(r31.groups[0].n, 31);
  assert.equal(A.outliers(Array.from({ length: 30 }, (_, i) => (i === 29 ? 500 : i)), { method: 'dixon' }).flagged.length, 1);
  const tie = A.outliers(REF.cases.ties.data, { method: 'dixon' });   // 12 twice at the top, 3 three times at the bottom
  assert.equal(tie.groups[0].qHigh, 0); assert.equal(tie.groups[0].qLow, 0); assert.deepEqual(tie.flagged, []);
  const both = A.outliers(REF.cases.both_ends.data, { method: 'dixon' });
  assert.deepEqual(both.flagged.map(f => [f.end, f.value]), [['low', -8], ['high', 18]]);
  assert.deepEqual(both.warnings, []);
});

test('Grubbs: G at its largest possible value (n = 3, two values equal) is flagged with p near 0; ties for the farthest value are counted', () => {
  const r = A.outliers([0, 0, 3], { method: 'grubbs' }), g = r.groups[0];
  near(g.G, 2 / Math.sqrt(3), 1e-12, 'G'); assert.ok(g.p >= 0 && g.p < 1e-6, `p ${g.p}`); assert.deepEqual(r.flagged.map(f => f.row), [2]);
  const t = A.outliers([-5, 1, 2, 3, 9], { method: 'grubbs' }).groups[0];   // mean 2: -5 and 9 are equally far
  assert.equal(t.tiedForFarthest, 2); assert.equal(t.suspect.row, 0);
  // equally far only up to rounding in the mean (5.2 and 4.8 around 5): still a tie, and the first row is named whatever the order
  const sym = [5.1, 4.9, 5.0, 5.2, 4.8, 5.05, 4.95, 5.15, 4.85, 5.0, 5.1, 4.9];
  for (const v of [sym, sym.map(x => x + 1e6), sym.map(x => x * 3.7)]) { const g = A.outliers(v, { method: 'grubbs' }).groups[0]; assert.equal(g.suspect.row, 3); assert.equal(g.tiedForFarthest, 2); }
  assert.equal(A.outliers(sym.slice().reverse(), { method: 'grubbs' }).groups[0].suspect.row, 7);
});

test('several groups: each on its own; a group that cannot be tested is named in a warning and the others still are', () => {
  const a = REF.cases.one_low.data, b = REF.cases.three_steps.data;
  for (const method of METHODS) {
    const r = A.outliers([{ name: 'a', values: a }, { name: 'tiny', values: [1, 2] }, { name: 'b', values: b }, { name: 'flat', values: [3, 3, 3, 3] }], { method });
    assert.equal(r.ok, true, method);
    assert.deepEqual(r.groups.map(g => g.tested), [true, false, true, false]);
    assert.deepEqual(r.groups.map(g => g.reason), [undefined, 'too_few_values', undefined, 'a_group_has_no_spread']);
    assert.ok(r.warnings.includes('group_not_tested_too_few_values') && r.warnings.includes('group_not_tested_a_group_has_no_spread'));
    const one = v => A.outliers(v, { method }).flagged.map(f => [f.row, f.value, f.statisticValue]);
    assert.deepEqual(r.flagged.filter(f => f.group === 'a').map(f => [f.row, f.value, f.statisticValue]), one(a), method);
    assert.deepEqual(r.flagged.filter(f => f.groupIndex === 2).map(f => [f.row, f.value, f.statisticValue]), one(b), method);
    assert.deepEqual(r.counts.byGroup, [a.length, 2, b.length, 4]); assert.equal(r.counts.total, a.length + b.length + 6);
    assert.deepEqual(r.groups.map(g => g.flags.length), [one(a).length, 0, one(b).length, 0]);
  }
});

// ---------------------------------------------------------------- review findings (23 Nov 2026), each test written before its fix
test('review O1: Dixon decides by the integrated critical value (n = 4 at 0.01: 0.92066, where the transcribed table had 0.926)', () => {
  const r = A.outliers([0, 0.3, 0.77, 10], { method: 'dixon', alpha: 0.01 }), g = r.groups[0];   // Q = 9.23 / 10 = 0.923
  near(g.qHigh, 0.923, 1e-12, 'Q'); assert.equal(g.critical, 0.92066);
  assert.deepEqual(r.flagged.map(f => [f.end, f.value, f.critical]), [['high', 10, 0.92066]]);
  assert.match(r.rule.criticalSource, /integration/); assert.doesNotMatch(r.rule.criticalSource, /raschka|read_as/);
});

test('review O2: values too large to compute with are refused, never reported as tested', () => {
  const big = [1e300, 2e300, 3e300, 1.5e308];   // the squares in the standard deviation overflow
  for (const method of ['grubbs', 'grubbs_iterative']) {
    const r = A.outliers(big, { method });
    assert.equal(r.ok, false, method); assert.equal(r.reason, 'values_too_large_to_compute'); assert.equal(r.groups[0].tested, false); assert.deepEqual(r.groups[0].flags, []); assert.equal(r.removed, 0);
  }
  for (const method of METHODS) {   // the range itself overflows
    const r = A.outliers([-1.7e308, 0, 1, 1.7e308], { method });
    assert.equal(r.ok, false, method); assert.equal(r.reason, 'values_too_large_to_compute', method); assert.deepEqual(r.groups[0].flags, []);
  }
  const mixed = A.outliers([{ name: 'big', values: big }, { name: 'fine', values: HAND }], { method: 'grubbs' });
  assert.equal(mixed.ok, true); assert.deepEqual(mixed.groups.map(g => g.tested), [false, true]); assert.ok(mixed.warnings.includes('group_not_tested_values_too_large_to_compute'));
  // Hampel and Dixon need no squares: the same values are still examined
  assert.deepEqual(A.outliers(big).flagged.map(f => f.row), [3]); assert.deepEqual(A.outliers(big, { method: 'dixon' }).flagged.map(f => f.row), [3]);
});

test('review O3: a value exactly on the limit is not flagged; just beyond it is (Hampel and Dixon)', () => {
  // Hampel: 0 1 2 3 4 100 has median 2.5 and MAD 1.5; 100 lies z = 97.5 / (1.4826 x 1.5) scaled MADs out. With k = z it is on the limit.
  const x = [0, 1, 2, 3, 4, 100], z = 97.5 / (1.4826 * 1.5);
  assert.equal(A.outliers(x, { k: z }).groups[0].tested, true);
  assert.deepEqual(A.outliers(x, { k: z }).flagged, []);
  assert.deepEqual(A.outliers(x, { k: z * (1 - 1e-12) }).flagged.map(f => f.row), [5]);
  // Dixon, n = 3 at 0.05, critical value 0.97021: (100000 - 2979) / 100000 is that same number
  const on = A.outliers([0, 2979, 100000], { method: 'dixon' }), over = A.outliers([0, 2978, 100000], { method: 'dixon' });
  assert.equal(on.groups[0].qHigh, 0.97021); assert.equal(on.groups[0].critical, 0.97021); assert.deepEqual(on.flagged, []);
  assert.deepEqual(over.flagged.map(f => f.row), [2]);
  assert.deepEqual(A.outliers([100000, 97021, 0], { method: 'dixon' }).flagged, []);   // the same at the low end
  assert.deepEqual(A.outliers([100000, 97022, 0], { method: 'dixon' }).flagged.map(f => f.end), ['low']);
});
