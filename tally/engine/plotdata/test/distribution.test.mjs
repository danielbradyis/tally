// Catalogue 1.4 (25 Nov 2026): the numbers behind a frequency table, a histogram, an ECDF and a kernel density curve,
// against NumPy 2.5.3 (unique, histogram, histogram_bin_edges), SciPy 1.18.1 (stats.ecdf, gaussian_kde),
// statsmodels 0.15.0 (the DKW band) and R 4.3.3 (bw.nrd0, bw.nrd, bw.SJ). References and the scripts that made them:
// docs/jobs/partly-finish/a/refs-1.4.json, make_refs_1.4.py, make_refs_1.4.R.
// Run: node --test engine/plotdata/test/distribution.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frequencyTable, histogram, ecdf, density, bandwidth } from '../distribution.mjs';

const REF = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/a/refs-1.4.json', import.meta.url), 'utf8')).cases;
const near = (got, want, rel, what, abs = 1e-13) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, rel, what, abs) => { assert.equal(got.length, want.length, what + ' length'); got.forEach((g, i) => near(g, want[i], rel, `${what}[${i}]`, abs)); };
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
// Edges are sums and products of the data's extremes: 1e-12 relative is 4 decimal digits looser than double rounding.
// Densities and bandwidths come through a few dozen floating-point operations: 1e-10.
const EDGE = 1e-12, NUM = 1e-10;
const RULES = { auto: 'auto', freedman_diaconis: 'fd', sturges: 'sturges', scott: 'scott' };

for (const [name, c] of Object.entries(REF)) {
  for (const [rule, np] of Object.entries(RULES)) test(`${name}: histogram, rule ${rule}, equals NumPy (edges, counts, density)`, () => {
    const e = c.histogram[np], r = histogram(c.x, { rule });
    assert.equal(r.ok, true, r.reason);
    if (e.binCount > 1000) { assert.equal(r.binCount, 1000); assert.deepEqual(r.notes, ['bins_capped']); return; }   // NumPy asks for millions of bins here; Tally caps and says so assert.equal(r.rule, rule); assert.equal(r.n, c.x.length);
    nearAll(r.edges, e.edges, EDGE, 'edges'); assert.deepEqual(r.count, e.counts); nearAll(r.density, e.density, NUM, 'density');
    assert.equal(r.binCount, e.counts.length); sound(r, name);
  });
  test(`${name}: histogram with 7 bins asked for equals NumPy`, () => {
    const e = c.histogram.bins7, r = histogram(c.x, { bins: 7 });
    assert.equal(r.ok, true, r.reason); assert.equal(r.rule, 'bins_given'); nearAll(r.edges, e.edges, EDGE, 'edges'); assert.deepEqual(r.count, e.counts);
  });
  test(`${name}: frequency table equals NumPy unique`, () => {
    const e = c.frequency, r = frequencyTable(c.x);
    assert.equal(r.ok, true, r.reason); assert.equal(r.kind, 'numbers');
    assert.deepEqual(r.rows.map(q => q.value), e.values); assert.deepEqual(r.rows.map(q => q.count), e.counts);
    assert.deepEqual(r.rows.map(q => q.cumulativeCount), e.cumulative);
    r.rows.forEach((q, i) => { near(q.proportion, e.counts[i] / c.x.length, NUM, 'proportion'); near(q.cumulativeProportion, e.cumulative[i] / c.x.length, NUM, 'cumulative proportion'); });
    sound(r, name);
  });
  test(`${name}: ECDF equals SciPy; 95% band equals statsmodels (Dvoretzky-Kiefer-Wolfowitz)`, () => {
    const e = c.ecdf, r = ecdf(c.x);
    assert.equal(r.ok, true, r.reason); assert.deepEqual(r.x, e.x); nearAll(r.F, e.F, NUM, 'F');
    assert.equal(r.band.level, 0.95); nearAll(r.band.lower, e.dkwLower95, NUM, 'lower'); nearAll(r.band.upper, e.dkwUpper95, NUM, 'upper'); sound(r, name);
  });
  if (c.kde) test(`${name}: Gaussian kernel density at a given bandwidth equals SciPy gaussian_kde`, () => {
    for (const [h, want] of Object.entries(c.kde.byBandwidth)) {
      const r = density(c.x, { bandwidth: Number(h), at: c.kde.at });
      assert.equal(r.ok, true, r.reason); assert.equal(r.bandwidth.rule, 'given'); nearAll(r.density, want, NUM, 'density at h ' + h, 1e-300); sound(r, name);
    }
  });
  if (c.bandwidth) test(`${name}: bandwidth rules equal R (bw.nrd0, bw.nrd; bw.SJ with 100000 bins)`, () => {
    near(bandwidth(c.x, 'silverman').value, c.bandwidth.nrd0, NUM, 'silverman');
    near(bandwidth(c.x, 'normal_reference').value, c.bandwidth.nrd, NUM, 'normal reference');
    // R bins the pairwise differences (here into 100000 bins) and stops its root search at a tolerance; Tally sums every
    // pair exactly. 1e-4 relative covers R's binning; a wrong formula differs in the first or second digit.
    // The heavy-tailed case is 4e-4 from R: the review showed R's binning is the inexact side (REVIEW-1.4.md row 12).
    if (c.bandwidth.sj !== undefined && c.bandwidth.sj !== null) near(bandwidth(c.x, 'sheather_jones').value, c.bandwidth.sj, name === 'heavy500' ? 1e-3 : 1e-4, 'Sheather-Jones');
    // and every pair summed exactly in a second language (NumPy and SciPy brentq, written from the 1991 paper)
    if (c.sjExact) near(bandwidth(c.x, 'sheather_jones').value, c.sjExact, 1e-8, 'Sheather-Jones, exact sums');
    const r = density(c.x);
    assert.equal(r.ok, true, r.reason); assert.equal(r.bandwidth.rule, 'silverman'); near(r.bandwidth.value, c.bandwidth.nrd0, NUM, 'default bandwidth');
  });
}

test('rules that always hold: counts add up, areas are 1, the ECDF climbs to 1', () => {
  for (const [name, c] of Object.entries(REF)) {
    const h = histogram(c.x), n = c.x.length;
    assert.equal(h.count.reduce((a, b) => a + b, 0), n, name);
    near(h.density.reduce((a, d, i) => a + d * (h.edges[i + 1] - h.edges[i]), 0), 1, 1e-12, name + ' histogram area');
    near(h.proportion.reduce((a, b) => a + b, 0), 1, 1e-12, name + ' proportions');
    const e = ecdf(c.x);
    assert.equal(e.F[e.F.length - 1], 1); for (let i = 1; i < e.F.length; i++) assert.ok(e.F[i] > e.F[i - 1] && e.x[i] > e.x[i - 1]);
    e.F.forEach((f, i) => assert.ok(e.band.lower[i] <= f && f <= e.band.upper[i] && e.band.lower[i] >= 0 && e.band.upper[i] <= 1));
    if (!c.kde) continue;
    const d = density(c.x); assert.equal(d.at.length, 512);
    if (name === 'outlier10') { assert.deepEqual(d.notes, ['grid_coarser_than_bandwidth']); continue; }   // the grid cannot resolve the curve: no area to check
    let area = 0; for (let i = 1; i < d.at.length; i++) area += (d.at[i] - d.at[i - 1]) * (d.density[i] + d.density[i - 1]) / 2;
    assert.ok(Math.abs(area - 1) < 3e-3, `${name} density area ${area}`);   // the grid stops 3 bandwidths beyond the data: at most 0.27% of one kernel is outside
  }
});

test('shifting and rescaling the data moves the answers with it', () => {
  const x = REF.normal40.x, y = x.map(v => 4 * v + 1000);
  const a = histogram(x), b = histogram(y);
  assert.deepEqual(b.count, a.count); nearAll(b.edges, a.edges.map(v => 4 * v + 1000), 1e-12, 'edges');
  for (const rule of ['silverman', 'normal_reference', 'sheather_jones']) near(bandwidth(y, rule).value, 4 * bandwidth(x, rule).value, 1e-9, rule);
  const at = [40, 50, 60], d1 = density(x, { at }), d2 = density(y, { at: at.map(v => 4 * v + 1000) });
  nearAll(d2.density, d1.density.map(v => v / 4), 1e-9, 'density');
  assert.deepEqual(ecdf(y).F, ecdf(x).F);
});

test('breaks given by the user: left-closed bins, the last closed on both sides, values outside counted apart', () => {
  const r = histogram([1, 2, 2, 3, 4, 5, 9], { breaks: [1, 2, 3, 5] });
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.count, [1, 2, 3]); assert.equal(r.outside, 1); assert.equal(r.rule, 'breaks_given');
  near(r.proportion.reduce((a, b) => a + b, 0), 6 / 7, 1e-12, 'proportions of all values');
  assert.equal(histogram([1, 2, 3], { breaks: [3, 2, 1] }).reason, 'bad_breaks');
  assert.equal(histogram([1, 2, 3], { breaks: [1] }).reason, 'bad_breaks');
  assert.equal(histogram([1, 2, 3], { bins: 0 }).reason, 'bad_bins');
  assert.equal(histogram([1, 2, 3], { bins: 2.5 }).reason, 'bad_bins');
  assert.equal(histogram([1, 2, 3], { rule: 'nonsense' }).reason, 'bad_rule');
});

test('a constant column: one bin half a unit either side (as NumPy), an ECDF of one step, no density', () => {
  const e = REF.constant4.histogram.auto, r = histogram(REF.constant4.x);
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.edges, e.edges); assert.deepEqual(r.count, e.counts);
  assert.deepEqual(ecdf([2, 2, 2, 2]).F, [1]);
  assert.deepEqual(density([2, 2, 2, 2]), { ok: false, analysis: 'density', reason: 'no_spread' });
  assert.equal(bandwidth([2, 2, 2, 2], 'silverman').reason, 'no_spread');
});

test('bad input is refused with a reason: never a throw, never NaN', () => {
  for (const [f, analysis] of [[histogram, 'histogram'], [ecdf, 'ecdf'], [density, 'density']]) {
    assert.deepEqual(f([1, 2, null, 4]), { ok: false, analysis, reason: 'missing_values' });
    assert.deepEqual(f([1, 2, NaN, 4]), { ok: false, analysis, reason: 'missing_values' });
    assert.deepEqual(f([1, 'two', 3]), { ok: false, analysis, reason: 'values_not_numbers' });
    assert.deepEqual(f([1, Infinity, 3]), { ok: false, analysis, reason: 'values_not_numbers' });
    assert.deepEqual(f([]), { ok: false, analysis, reason: 'no_values' });
    assert.deepEqual(f(undefined), { ok: false, analysis, reason: 'values_missing' });
    assert.deepEqual(f('text'), { ok: false, analysis, reason: 'values_missing' });
  }
  assert.deepEqual(density([3]), { ok: false, analysis: 'density', reason: 'fewer_than_2_values' });
  assert.equal(density([1, 2, 3], { bandwidth: -1 }).reason, 'bad_bandwidth');
  assert.equal(density([1, 2, 3], { bandwidth: 'nonsense' }).reason, 'bad_bandwidth');
  assert.equal(density([1, 2, 3], { at: [1, 'a'] }).reason, 'bad_at');
  assert.equal(density([1, 2, 3], { points: 1 }).reason, 'bad_points');
  assert.equal(ecdf([1, 2, 3], { level: 1 }).reason, 'bad_level');
  assert.equal(histogram([5]).ok, true); assert.equal(ecdf([5]).ok, true);
  assert.deepEqual(frequencyTable([]), { ok: false, analysis: 'frequency_table', reason: 'no_values' });
  assert.deepEqual(frequencyTable([1, 'a']), { ok: false, analysis: 'frequency_table', reason: 'values_mixed' });
  assert.deepEqual(frequencyTable([{}, 1]), { ok: false, analysis: 'frequency_table', reason: 'values_not_numbers_or_text' });
  assert.deepEqual(frequencyTable(7), { ok: false, analysis: 'frequency_table', reason: 'values_missing' });
});

test('frequency table of text: order of first appearance; missing values counted apart, never dropped silently', () => {
  const r = frequencyTable(['wild', 'mutant', 'wild', null, 'wild', '', 'mutant', undefined]);
  assert.equal(r.ok, true, r.reason); assert.equal(r.kind, 'text'); assert.equal(r.n, 5);
  assert.deepEqual(r.rows.map(q => [q.value, q.count, q.cumulativeCount]), [['wild', 3, 3], ['mutant', 2, 5]]);
  assert.deepEqual(r.counts, { values: 8, missing: 3, distinct: 2 });
  near(r.rows[0].proportion, 0.6, 1e-12, 'share of the values present');
  assert.deepEqual(frequencyTable([null, NaN]), { ok: false, analysis: 'frequency_table', reason: 'no_values', counts: { values: 2, missing: 2, distinct: 0 } });
});

test('nested data (larvae inside cages): the histogram, ECDF and density are of the cage means and n is the number of cages', () => {
  const values = [10, 12, 11, 20, 22, 21, 30, 29, 31, 40, 41, 42], holders = ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c', 'd', 'd', 'd'];
  for (const f of [histogram, ecdf, density]) {
    const r = f({ values, holders });
    assert.equal(r.ok, true, r.reason); assert.equal(r.n, 4); assert.equal(r.unit, 'holder_means'); assert.deepEqual(r.counts, { values: 12, holders: 4 });
  }
  assert.deepEqual(ecdf({ values, holders }).x, [11, 21, 30, 41]);
  assert.equal(histogram({ values, holders: holders.slice(1) }).reason, 'holders_length_differs');
  // a frequency table counts values, so with holders it says that its n is not the number of units
  const t = frequencyTable({ values: [1, 1, 2, 2, 2, 3], holders: ['a', 'a', 'a', 'b', 'b', 'b'] });
  assert.equal(t.ok, true, t.reason); assert.equal(t.n, 6); assert.equal(t.counts.holders, 2); assert.deepEqual(t.warnings, ['n_counts_values_not_holders']);
  assert.equal(frequencyTable([1, 1, 2]).warnings, undefined);
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/a/REVIEW-1.4.md)
test('review row 1: the default rule is NumPy 2.x auto on a far outlier, a zero IQR and a heavy tail', () => {
  for (const [name, bins] of [['outlier10', 7], ['iqr0_23', 10]]) {
    const r = histogram(REF[name].x); assert.equal(r.binCount, bins, name); assert.equal(r.binCount, REF[name].histogram.auto.counts.length); assert.equal(r.notes, undefined);
  }
  assert.equal(histogram(REF.heavy500.x).binCount, REF.heavy500.histogram.auto.counts.length);
  assert.deepEqual(histogram(REF.outlier10.x, { rule: 'freedman_diaconis' }).notes, ['bins_capped']);   // the uncapped rule asks for millions
});
test('review row 2: options given as null never throw', () => {
  for (const f of [frequencyTable, histogram, ecdf, density]) assert.equal(f([1, 2, 4, 7], null).ok, true);
});
test('review row 3: with breaks, counts equal NumPy and density is count / (n width), so density = proportion / width', () => {
  for (const [name, c] of Object.entries(REF)) {
    const e = c.histogram.breaks; if (!e) continue;
    const r = histogram(c.x, { breaks: e.edges });
    assert.equal(r.ok, true, r.reason); assert.deepEqual(r.count, e.counts, name); assert.equal(r.outside, e.outside, name);
    r.density.forEach((d, i) => near(d, e.counts[i] / c.x.length / (e.edges[i + 1] - e.edges[i]), 1e-12, name + ' density'));
    near(r.density.reduce((a, d, i) => a + d * (e.edges[i + 1] - e.edges[i]), 0), 1 - e.outside / c.x.length, 1e-12, name + ' area is the share inside');
  }
  nearAll(histogram([1, 2, 2, 3, 4, 5, 9], { breaks: [1, 2, 3, 5] }).density, [1 / 7, 2 / 7, 3 / 14], 1e-12, 'worked example');
});
test('review row 4: Sheather-Jones at very large and very small scales', () => {
  const x = [1, 2, 4, 7, 9, 12, 13], h = bandwidth(x, 'sheather_jones').value;
  for (const k of [1e70, 1e-290]) near(bandwidth(x.map(v => v * k), 'sheather_jones').value, h * k, 1e-9, 'scale ' + k, 0);
});
test('review row 5: ends too close for the bins asked for have their own reason', () => {
  assert.equal(histogram([1e16, 1e16 + 2, 1e16 + 4, 1e16 + 2], { bins: 50 }).reason, 'range_too_small_for_bins');
  assert.equal(histogram([0, 5e-324, 1e-323], { bins: 5 }).reason, 'range_too_small_for_bins');
});
test('review row 6: an IQR of 0 with spread uses the sd and says so', () => {
  const x = REF.iqr0_23.x, n = x.length, m = x.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
  const b = bandwidth(x, 'silverman'); near(b.value, 0.9 * sd * n ** -0.2, 1e-12, 'sd fallback'); assert.deepEqual(b.notes, ['iqr_zero_sd_used']);
  assert.deepEqual(density(x).notes, ['iqr_zero_sd_used']); assert.equal(density(REF.normal40.x).notes, undefined);
});
test('review row 7: Sheather-Jones is refused above its size limit, with a reason', () => {
  const big = Array.from({ length: 1501 }, (_, i) => Math.sin(i) * 10);
  assert.equal(bandwidth(big, 'sheather_jones').reason, 'too_many_values_for_sheather_jones'); assert.equal(density(big).ok, true);
});

// ---- second look of the review (REVIEW-1.4.md, round 2)
test('review row 8: Sheather-Jones keeps its accuracy when the values sit on a large offset', () => {
  near(bandwidth(REF.offset1e9.x, 'sheather_jones').value, REF.offset1e9.sjExact, 1e-8, 'offset 1e9, spread 1e-2');
  const x = REF.offset1e9.x, low = Math.min(...x), shifted = x.map(v => v - low);   // the subtraction is exact
  for (const rule of ['silverman', 'normal_reference']) near(bandwidth(x, rule).value, bandwidth(shifted, rule).value, 1e-12, rule + ' at the offset');
  near(bandwidth([999999999.9992342, 1000000000.0012903, 999999999.9998161, 1000000000.0001649], 'sheather_jones').value, 0.00033372100219429286, 1e-8, 'the reviewer\'s case, by the exact-difference NumPy solver');   // the reviewer's own figure, 0.0003336886, was solved on the raw values and had lost digits itself
});
test('review row 5, second look: subnormal ends also get the tiny-range reason', () => {
  assert.equal(histogram([0, 5e-324, 1e-323]).reason, 'range_too_small_for_bins');
  assert.equal(histogram([0, 5e-324], { breaks: [0, 5e-324] }).reason, 'range_too_small_for_bins');
});
