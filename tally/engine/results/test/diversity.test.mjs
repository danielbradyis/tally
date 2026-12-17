// diversity.mjs (batch 5, row 18.2) against R vegan 2.7.8 (diversity, estimateR, rarefy) and scikit-bio 0.7.4:
// tally/docs/jobs/batch5/refs-batch5.json, all seven cases of item 18.2, to 1e-8 relative (absolute only where the reference is exactly 0).
// Reference fields with no function here, so not asserted: chao1_se, ace, ace_se (not built; see diversity.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, hurlbert } from '../diversity.mjs';

const REFS = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch5/refs-batch5.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '18.2');
const D = await load();
const TOL = 1e-8;
let worst = 0;
const close = (got, want, what) => {
  if (want === null) { assert.equal(got, null, what + ': want null, got ' + got); return; }
  assert.equal(typeof got, 'number', what + ': got ' + got);
  const d = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);   // true relative error, also below 1 (review 1, row 13); absolute only when the reference is exactly 0
  worst = Math.max(worst, d);
  assert.ok(d <= TOL, `${what}: got ${got}, want ${want}`);
};
const noNaN = r => assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), 'NaN or Infinity in the result');

test('the reference file has the seven cases of item 18.2', () => {
  assert.equal(REFS.length, 7);
  assert.equal(REFS.filter(c => c.id.startsWith('18.2.alpha')).length, 4); assert.equal(REFS.filter(c => c.id.startsWith('18.2.rarefy')).length, 3);
});

for (const c of REFS.filter(q => q.id.startsWith('18.2.alpha'))) {
  test(`${c.id}: richness, Shannon (e and 2), Simpson, inverse Simpson, evenness, unbiased Simpson, Chao1`, () => {
    const r = D.diversity(c.inputs.counts), r2 = D.diversity({ counts: c.inputs.counts }, { base: 2 }), s = r.sites[0], e = c.expect;
    assert.equal(r.ok, true); noNaN(r); noNaN(r2);
    assert.equal(r.conventions.logBase, 'e'); assert.equal(r2.conventions.logBase, 2);
    assert.equal(r.conventions.simpsonForm, '1_minus_sum_p_squared'); assert.equal(r.conventions.chao1Form, 'bias_corrected');
    assert.equal(s.individuals, e.N); assert.equal(s.richness, e.richness);
    close(s.shannon, e.shannon_e, 'shannon e'); close(r2.sites[0].shannon, e.shannon_2, 'shannon 2');
    close(s.simpson, e.simpson_gini, 'simpson'); close(s.inverseSimpson, e.invsimpson, 'inverse simpson');
    close(s.evenness, e.pielou, 'pielou'); close(s.simpsonUnbiased, e.gini_simpson_unbiased, 'unbiased simpson');
    if (e.gini_simpson_unbiased < 1 && e.richness > 1) close(s.inverseSimpsonUnbiased, e.vegan_simpson_unb_inverse, 'inverse of unbiased');
    close(s.chao1, e.chao1, 'chao1'); assert.equal(s.singletons, e.singletons); assert.equal(s.doubletons, e.doubletons);
    close(s.chao1, c.python.chao1_skbio_bias_corrected, 'chao1 scikit-bio bias-corrected');
    assert.equal(r.warnings.includes('evenness_not_defined_for_one_species'), e.pielou === null);
  });
}
test('18.2.alpha.B: the inverse of the unbiased Simpson index for one species equals vegan\'s 1', () => {
  const c = REFS.find(q => q.id === '18.2.alpha.B');
  close(D.diversity(c.inputs.counts).sites[0].inverseSimpsonUnbiased, c.expect.vegan_simpson_unb_inverse, 'inverse of unbiased, one species');
});

for (const c of REFS.filter(q => q.id.startsWith('18.2.rarefy'))) {
  test(`${c.id}: expected richness and its standard error (of subsampling within one site, not between sites), four sites`, () => {
    const r = D.rarefaction({ counts: c.inputs.counts, sites: c.inputs.sites }, { sample: c.inputs.sample });
    assert.equal(r.ok, true); noNaN(r);
    r.sites.forEach((s, i) => {
      assert.equal(s.name, c.inputs.sites[i]); assert.equal(s.rarefied[0].sample, c.inputs.sample);
      close(s.rarefied[0].richness, c.expect.S[i], 'S ' + s.name); close(s.rarefied[0].se, c.expect.se[i], 'se ' + s.name);
      close(s.rarefied[0].richness, c.python.S[i], 'S python ' + s.name); close(s.rarefied[0].se, c.python.se[i], 'se python ' + s.name);
    });
  });
}
test('largest difference from the reference (item 18.2)', t => { t.diagnostic('max relative difference 18.2: ' + worst.toExponential(2)); assert.ok(worst <= TOL); });

// ---------------------------------------------------------------- rules that always hold
const SITES = REFS.find(q => q.id === '18.2.rarefy.n2').inputs.counts;
test('rarefied richness at the full sample size equals observed richness, with SE 0; at 1 individual it is 1', () => {
  for (const c of SITES) {
    const N = c.reduce((a, b) => a + b, 0), S = c.filter(v => v > 0).length;
    const r = D.rarefaction(c, { sample: [1, N] }).sites[0].rarefied;
    assert.ok(Math.abs(r[0].richness - 1) < 1e-12); assert.ok(r[0].se < 1e-7);
    assert.equal(r[1].richness, S); assert.equal(r[1].se, 0);
  }
});
test('rarefied richness rises with the sample size and never passes the observed richness', () => {
  for (const c of SITES) {
    const N = c.reduce((a, b) => a + b, 0), S = c.filter(v => v > 0).length;
    let last = 0;
    for (let n = 1; n <= N; n++) { const h = hurlbert(c, n); assert.ok(h.richness >= last - 1e-12 && h.richness <= S + 1e-12 && h.se >= 0, `n ${n}`); last = h.richness; }
  }
});
test('the indices do not depend on the order of the species or on zeros added; Shannon in base 2 is Shannon / ln 2', () => {
  const a = D.diversity([10, 5, 3, 2, 0, 0, 1, 4]).sites[0], b = D.diversity([4, 1, 2, 3, 5, 10]).sites[0];
  for (const k of ['richness', 'shannon', 'simpson', 'inverseSimpson', 'evenness', 'chao1', 'simpsonUnbiased']) assert.ok(Math.abs(a[k] - b[k]) < 1e-12, k);
  assert.ok(Math.abs(D.diversity([4, 1, 2, 3, 5, 10], { base: 2 }).sites[0].shannon - a.shannon / Math.LN2) < 1e-12);
  assert.ok(a.simpson >= 0 && a.simpson < 1 && a.inverseSimpson >= 1 && a.inverseSimpson <= a.richness + 1e-12 && a.evenness > 0 && a.evenness <= 1 && a.chao1 >= a.richness);
});
test('a perfectly even site: evenness 1, inverse Simpson = richness, Shannon = ln S', () => {
  const s = D.diversity([7, 7, 7, 7, 7]).sites[0];
  assert.ok(Math.abs(s.evenness - 1) < 1e-12 && Math.abs(s.inverseSimpson - 5) < 1e-12 && Math.abs(s.shannon - Math.log(5)) < 1e-12);
});
test('a large site rarefies without overflow (a million individuals)', () => {
  const r = D.rarefaction([400000, 300000, 200000, 99990, 5, 3, 1, 1], { sample: [10, 1000, 100000] });
  assert.equal(r.ok, true); noNaN(r);
  const v = r.sites[0].rarefied.map(q => q.richness);
  assert.ok(v[0] > 1 && v[0] < v[1] && v[1] < v[2] && v[2] < 8);
});

// ---------------------------------------------------------------- awkward input: a defined answer or a named reason
test('several sites in each input shape give the same answer; the default sample is the smallest site total', () => {
  const a = D.diversity(SITES), b = D.diversity({ counts: SITES, sites: ['A', 'B', 'C', 'D'] }), c = D.diversity(SITES.map((v, i) => ({ name: 'ABCD'[i], counts: v })));
  assert.deepEqual(a.sites.map(s => s.shannon), b.sites.map(s => s.shannon)); assert.deepEqual(b.sites, c.sites);
  assert.deepEqual(b.warningSites, { evenness_not_defined_for_one_species: ['B'] });
  const r = D.rarefaction(SITES);
  assert.deepEqual(r.samples, [14]); assert.equal(r.sampleRule, 'smallest_site_total'); assert.equal(r.sites[3].rarefied[0].richness, 5);
});
test('one species, an empty site, counts that are not whole numbers', () => {
  const one = D.diversity([20]); assert.equal(one.sites[0].shannon, 0); assert.equal(one.sites[0].evenness, null); assert.deepEqual(one.warnings, ['evenness_not_defined_for_one_species']);
  const empty = D.diversity([[0, 0, 0], [1, 2, 3]]); noNaN(empty);
  assert.equal(empty.sites[0].richness, 0); assert.equal(empty.sites[0].shannon, null); assert.deepEqual(empty.warningSites.site_has_no_individuals, ['site 1']);
  const cover = D.diversity([0.5, 1.5, 3]); noNaN(cover);
  assert.equal(cover.sites[0].chao1, null); assert.equal(cover.sites[0].simpsonUnbiased, null); assert.ok(cover.sites[0].shannon > 0);
  assert.deepEqual(cover.warnings, ['counts_not_whole_numbers_so_no_chao1']);
  const single = D.diversity([1]); noNaN(single); assert.equal(single.sites[0].simpsonUnbiased, null); assert.equal(single.sites[0].chao1, 1);
  const pairs = D.diversity([1, 1, 1]).sites[0]; assert.equal(pairs.simpsonUnbiased, 1); assert.equal(pairs.inverseSimpsonUnbiased, null); assert.equal(pairs.chao1, 6);
});
test('a sample larger than a site gives null for that site with a named warning, never the observed richness', () => {
  const r = D.rarefaction(SITES, { sample: 20 }); noNaN(r);
  assert.deepEqual(r.sites.map(s => s.rarefied[0].richness === null), [false, false, false, true]);
  assert.deepEqual(r.warningSites, { sample_larger_than_site_total: ['site 4'] });
  assert.equal(r.sites[1].rarefied[0].richness, 1);
});
test('refusals carry a reason', () => {
  const why = (f, ...a) => { const r = D[f](...a); assert.equal(r.ok, false); assert.equal(r.analysis, f); return r.reason; };
  for (const f of ['diversity', 'rarefaction']) {
    assert.equal(why(f, null), 'counts_missing'); assert.equal(why(f, []), 'counts_missing'); assert.equal(why(f, {}), 'counts_missing'); assert.equal(why(f, 'abc'), 'counts_missing');
    assert.equal(why(f, [1, null, 3]), 'missing_values'); assert.equal(why(f, [1, NaN, 3]), 'missing_values'); assert.equal(why(f, [1, 'x', 3]), 'counts_not_numbers');
    assert.equal(why(f, [1, Infinity]), 'counts_not_numbers'); assert.equal(why(f, [1, -2, 3]), 'negative_count'); assert.equal(why(f, [[1, 2], []]), 'no_species');
    assert.equal(why(f, { counts: [[1, 2], [3, 4]], sites: ['a'] }), 'site_names_length_differs'); assert.equal(why(f, [[1, 2], 3]), 'site_not_a_list');
  }
  assert.equal(why('diversity', [1, 2], { base: 1 }), 'bad_base'); assert.equal(why('diversity', [1, 2], { base: -2 }), 'bad_base'); assert.equal(why('diversity', [1, 2], { base: 'two' }), 'bad_base');
  assert.equal(why('rarefaction', [1.5, 2]), 'counts_not_whole_numbers'); assert.equal(why('rarefaction', [3, 2], { sample: 0 }), 'bad_sample');
  assert.equal(why('rarefaction', [3, 2], { sample: 2.5 }), 'bad_sample'); assert.equal(why('rarefaction', [3, 2], { sample: [] }), 'bad_sample');
  assert.equal(why('rarefaction', [0, 0]), 'sample_missing_no_site_has_individuals'); assert.equal(why('rarefaction', [2e7, 5]), 'counts_too_large');
});
test('the result says plainly that the standard error of Chao1 and ACE are not given, and holds no field for either', () => {
  for (const input of [SITES, [20], [0.5, 1.5, 3]]) {
    const r = D.diversity(input);
    assert.deepEqual(r.notGiven, ['chao1_standard_error', 'ace']);
    for (const s of r.sites) for (const k of Object.keys(s)) assert.ok(!/ace|chao1se|chao1_se|chao1StandardError/i.test(k) , 'unexpected field ' + k);
  }
});

// ---------------------------------------------------------------- review 1, rows 9 and 10, and the label of the SE
test('review 1 row 9: a subsample of one individual always holds one species: richness 1 and SE exactly 0, not 7.5e-9', () => {
  for (const c of [...SITES, [10, 5, 3, 2, 1], [3, 4, 2, 1], [7, 7, 7], [12, 1, 1, 1, 6], [25, 13, 8, 4, 2, 1, 1], [100, 50, 20, 5, 1]]) { const h = hurlbert(c, 1); assert.ok(Math.abs(h.richness - 1) < 1e-12); assert.equal(h.se, 0, JSON.stringify(c) + ': ' + h.se); }
  assert.equal(D.rarefaction(SITES, { sample: 1 }).sites[0].rarefied[0].se, 0);
  assert.ok(hurlbert(SITES[0], 2).se > 0.1);   // a real standard error is untouched
});
test('review 1 row 10: every species seen once: the inverse of the unbiased Simpson index is not defined, null WITH a warning', () => {
  const r = D.diversity([1, 1, 1]); noNaN(r);
  assert.equal(r.sites[0].simpsonUnbiased, 1); assert.equal(r.sites[0].inverseSimpsonUnbiased, null);
  assert.deepEqual(r.warnings, ['inverse_unbiased_simpson_not_defined_every_species_seen_once']);
  assert.deepEqual(D.diversity([3, 2, 1]).warnings, []);
});
test('the result says the rarefaction standard error is for subsampling within one site, not between sites', () => {
  const r = D.rarefaction(SITES, { sample: 5 });
  assert.equal(r.conventions.se, 'heck_van_belle_simberloff_1975_exact_variance_of_subsampling_within_one_site_not_between_sites');
  assert.equal(r.seIsFor, 'subsampling_within_one_site_not_differences_between_sites');
});
