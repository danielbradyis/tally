// Job qpcr (26 Nov 2026), catalogue row 11.7: reference-gene stability, geNorm M (Vandesompele et al. 2002). Reference:
// tally/docs/jobs/qpcr/refs-genorm.json, made by make_refs_genorm.py beside it (worked by hand in Python: NumPy std of log2
// ratios, SciPy gmean). Run: node --test tally/engine/results/test/genorm.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../genorm.mjs';

const G = await load();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/qpcr/refs-genorm.json', import.meta.url), 'utf8'));
const C = REF.cases;
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ' is not a number: ' + a); assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${m}: ${a} vs ${b}`); };
const finiteDeep = (v, path = 'result') => {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' is ' + v);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) finiteDeep(x, path + '.' + k);
};
const same = (r, e, m) => {
  assert.equal(r.ok, true, m + ' ' + r.reason);
  assert.equal(r.analysis, 'qpcr_genorm'); assert.equal(r.n.samples, e.n);
  assert.deepEqual(r.ranking.slice(2), e.ranking.slice(2), m + ' ranking');
  assert.deepEqual(r.ranking.slice(0, 2).sort(), e.ranking.slice(0, 2).sort(), m + ' best pair');
  assert.equal(r.steps.length, e.steps.length);
  r.steps.forEach((s, i) => {
    const x = e.steps[i];
    assert.equal(s.genes, x.genes); assert.equal(s.removed, x.removed); close(s.averageM, x.averageM, m + ' average M step ' + i);
    assert.deepEqual(Object.keys(s.M).sort(), Object.keys(x.M).sort());
    for (const g of Object.keys(x.M)) close(s.M[g], x.M[g], m + ' M ' + g + ' step ' + i);
  });
  assert.equal(r.pairwiseVariation.length, e.pairwiseVariation.length);
  r.pairwiseVariation.forEach((p, i) => { const x = e.pairwiseVariation[i]; assert.equal(p.name, x.name); assert.equal(p.added, x.added); close(p.V, x.V, m + ' ' + x.name); assert.equal(p.belowLimit, x.V < 0.15); });
  finiteDeep(r);
};

test('quantities: M of every gene at every step, the order of removal and the pairwise variation match the hand-worked reference', () => {
  const r = G.stability({ quantities: C.quantities.quantities }), e = C.quantities.expected;
  same(r, e, 'quantities');
  // review item 8: V2/3 is already below 0.15 here, but at least three genes are recommended (Vandesompele et al. 2002)
  assert.equal(r.pairwiseVariation[0].belowLimit, true); assert.equal(r.genesByPairwiseVariation, 2); assert.equal(r.genesNeeded, 3); assert.equal(r.limit, 0.15);
  assert.match(r.conventions.genesNeeded, /never fewer than 3/);
  // the table of genes: most stable first, M among all genes, and M when the gene left (the geNorm chart)
  assert.deepEqual(r.genes.map(g => g.gene), r.ranking); assert.deepEqual(r.genes.map(g => g.rank), [1, 1, 3, 4, 5, 6, 7]);
  for (const g of r.genes) close(g.M, e.steps[0].M[g.gene], 'M all ' + g.gene);
  close(r.genes[6].MAtRemoval, e.steps[0].M[r.ranking[6]], 'M at removal, first out');
  close(r.genes[0].MAtRemoval, r.genes[1].MAtRemoval, 'the last two share one M', 1e-12);
  assert.deepEqual(r.warnings, []);
});

test('no added gene brings the pairwise variation under 0.15: no number of genes is suggested, with the reason', () => {
  const r = G.stability({ quantities: C.noisy.quantities });
  same(r, C.noisy.expected, 'noisy');
  assert.equal(r.genesNeeded, null); assert.equal(r.genesNeededReason, 'no_pairwise_variation_below_limit'); assert.equal(r.genesByPairwiseVariation, null);
  assert.deepEqual(r.warnings.map(w => w.code), ['fewer_than_10_samples', 'best_pair_M_above_0_5']);
});

test('wells: technical wells averaged per sample, quantity from the measured efficiency; a sample with no Cq for a gene is left out and named', () => {
  const r = G.stability({ wells: C.wells.wells, efficiencies: C.wells.efficiencies });
  same(r, C.wells.expected, 'wells');
  assert.equal(r.n.wells, C.wells.wellsUsed); assert.equal(r.n.genes, 4);
  const w = r.warnings.find(x => x.code === 'sample_without_every_gene_left_out');
  assert.deepEqual([w.count, w.samples], [1, ['s9']]);
  assert.ok(r.warnings.some(x => x.code === 'undetermined_wells_left_out'));
  const two = G.stability({ wells: C.wells.wells });
  same(two, C.wells.expectedE2, 'wells E = 2');
  assert.ok(two.warnings.some(x => x.code === 'efficiency_assumed_2'));
});

test('experimental units: more technical wells are never more samples; a sample in two groups counts once per group', () => {
  const a = G.stability({ wells: C.wells.wells, efficiencies: C.wells.efficiencies });
  const b = G.stability({ wells: C.wells.wells.flatMap(w => [w, w, w]), efficiencies: C.wells.efficiencies });
  assert.equal(b.n.samples, a.n.samples); assert.equal(b.n.wells, 3 * a.n.wells);
  a.steps.forEach((s, i) => { for (const g of Object.keys(s.M)) close(b.steps[i].M[g], s.M[g], 'M ' + g, 1e-9); });
  const grouped = G.stability({ wells: C.wells.wells.map(w => ({ ...w, group: 'before' })).concat(C.wells.wells.map(w => ({ ...w, group: 'after', cq: typeof w.cq === 'number' ? w.cq + (w.gene === 'R2' ? 1 : 0.5) : w.cq }))), efficiencies: C.wells.efficiencies });
  assert.equal(grouped.n.samples, 2 * a.n.samples);
  assert.ok(grouped.samples.includes('s1 (before)') && grouped.samples.includes('s1 (after)'));
});

test('rules that always hold: unit of a gene, order of samples, two genes, genes that move together, a constant gene pair', () => {
  const q = C.quantities.quantities, r = G.stability({ quantities: q });
  // a constant factor on one gene (another unit) changes nothing
  const scaled = G.stability({ quantities: { ...q, GAPDH: q.GAPDH.map(v => v * 1000) } });
  r.steps.forEach((s, i) => { for (const g of Object.keys(s.M)) close(scaled.steps[i].M[g], s.M[g], 'scaled ' + g, 1e-9); });
  // the order of the samples changes nothing
  const rev = G.stability({ quantities: Object.fromEntries(Object.entries(q).map(([g, v]) => [g, v.slice().reverse()])) });
  r.pairwiseVariation.forEach((p, i) => close(rev.pairwiseVariation[i].V, p.V, p.name, 1e-9));
  // two genes: M of both is the SD of their log2 ratio; no ranking, no pairwise variation
  const a = q.ACTB, b = q.B2M, d = a.map((v, i) => Math.log2(v / b[i])), m = d.reduce((s, v) => s + v, 0) / d.length, sdv = Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / (d.length - 1));
  const two = G.stability({ quantities: { ACTB: a, B2M: b } });
  close(two.genes[0].M, sdv, 'two genes M'); close(two.genes[1].M, sdv, 'two genes M');
  assert.deepEqual(two.pairwiseVariation, []); assert.equal(two.genesNeeded, null); assert.ok(two.warnings.some(w => w.code === 'two_genes_cannot_be_ranked'));
  // the stated limit: two genes that move together exactly (y = 3x) come out as the best pair with M = 0 although both
  // vary 1800-fold, and the steady gene is the one removed
  const wild = [1, 40, 3, 900, 12, 0.5, 77, 5];
  const together = G.stability({ quantities: { x: wild, steady: [5, 5.2, 4.9, 5.1, 5, 4.8, 5.3, 5], y: wild.map(v => v * 3) } });
  assert.deepEqual(together.bestPair, ['x', 'y']); assert.equal(together.steps[0].removed, 'steady');
  assert.ok(together.steps[1].averageM < 1e-12);
  assert.match(together.conventions.limit, /regulated together/);
  // every gene the same in every sample up to a factor (powers of 2, exact in log2): all M are 0, nothing is NaN,
  // and with equal M the gene later in the list is removed
  const flat = G.stability({ quantities: { a: [1, 2, 4], b: [2, 4, 8], c: [4, 8, 16] } });
  assert.equal(flat.ok, true); for (const g of flat.genes) assert.equal(g.M, 0);
  finiteDeep(flat);
  assert.equal(flat.steps[0].removed, 'c'); assert.deepEqual(flat.ranking, ['a', 'b', 'c']);
});

test('refusals and bad input: nothing throws', () => {
  const q = C.quantities.quantities, r = i => G.stability(i).reason;
  assert.equal(r(null), 'input_missing'); assert.equal(r({}), 'wells_missing');
  assert.equal(r({ wells: C.wells.wells, quantities: q }), 'wells_and_quantities_both_given');
  assert.equal(r({ quantities: { a: [1, 2, 3] } }), 'fewer_than_2_genes');
  assert.equal(r({ quantities: { a: [1, 2, 3], b: [1, 2] } }), 'lengths_differ');
  assert.equal(r({ quantities: { a: [1, 2, 3], b: [1, 0, 2] } }), 'quantity_not_positive');
  assert.equal(r({ quantities: { a: [1, 2, 3], b: [1, 'x', 2] } }), 'quantity_not_a_number');
  assert.equal(r({ quantities: { a: [1], b: [2] } }), 'fewer_than_2_samples');
  assert.equal(r({ quantities: { a: [1, null, null], b: [2, 3, 4] } }), 'fewer_than_2_samples');
  assert.equal(r({ wells: C.wells.wells, genes: ['R1', 'nope'] }), 'gene_not_in_wells');
  assert.equal(r({ wells: C.wells.wells, genes: ['R1'] }), 'fewer_than_2_genes');
  assert.equal(r({ wells: C.wells.wells, efficiencies: { R1: 95, R2: 2, R3: 2, R4: 2 } }), 'efficiency_not_an_amplification_factor');
  assert.equal(r({ wells: C.wells.wells, efficiencies: { R1: 2 } }), 'efficiency_missing_for_gene');
  assert.equal(r({ wells: [{ sample: 's', gene: 'a', cq: 'abc' }] }), 'cq_not_a_number');
  assert.equal(r({ wells: [{ gene: 'a', cq: 20 }] }), 'well_without_sample');
  // a missing quantity leaves the sample out and names it
  const gap = G.stability({ quantities: { a: [1, 2, 3, null], b: [2, 3, 4, 5], c: [1, 1, 2, 2] }, samples: ['w', 'x', 'y', 'z'] });
  assert.equal(gap.n.samples, 3); assert.deepEqual(gap.warnings.find(w => w.code === 'sample_without_every_gene_left_out').samples, ['z']);
  // genes chosen from the wells: the others are counted, not used
  const some = G.stability({ wells: C.wells.wells, genes: ['R1', 'R2', 'R3'] });
  assert.equal(some.n.genes, 3); assert.ok(some.otherGeneWells > 0); assert.equal(some.n.samples, 9);
});

test('review items 7 and 8: the limits carry their sources; the number of genes is never under 3 and follows the 0.15 guide above 3', () => {
  const r = G.stability({ wells: C.wells.wells, efficiencies: C.wells.efficiencies });
  // V2/3 below 0.15, V3/4 above: the guide says 2, the recommendation is 3
  assert.deepEqual(r.pairwiseVariation.map(p => p.belowLimit), [true, false]); assert.equal(r.genesByPairwiseVariation, 2); assert.equal(r.genesNeeded, 3);
  // the first V below 0.15 is V4/5: the guide says 4 genes and the floor of 3 does not apply. Log2 quantities built from
  // patterns that are independent of each other, with growing size from gene c to gene e.
  const h = [[1, -1, 1, -1, 1, -1, 1, -1], [1, 1, -1, -1, 1, 1, -1, -1], [1, 1, 1, 1, -1, -1, -1, -1], [1, -1, -1, 1, 1, -1, -1, 1]];
  const gene = (size, k) => h[k].map(v => 2 ** (size * v));
  const late = G.stability({ quantities: { a: gene(0, 0), b: gene(0.02, 3), c: gene(0.5, 0), d: gene(0.6, 1), e: gene(0.62, 2) } });
  assert.deepEqual(late.ranking, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(late.pairwiseVariation.map(p => p.belowLimit), [false, false, true]);
  assert.equal(late.genesByPairwiseVariation, 4); assert.equal(late.genesNeeded, 4);
  // two genes: no pairwise variation, so no number
  assert.equal(G.stability({ quantities: { a: [1, 2, 3], b: [2, 3, 5] } }).genesNeeded, null);
  assert.match(r.conventions.warningLimits, /Hellemans et al\. 2007/); assert.match(r.conventions.warningLimits, /no published source confirmed/);
  assert.match(r.conventions.pairwiseVariation, /Vandesompele et al\. 2002/);
});

// Review item 9. The published fibroblast data (Vandesompele et al. 2002) are not stored (licence not confirmed as open, see
// refs-genorm-published.json); the expected ranking and values are. With the data in a file outside the repository the
// check runs; without it the stored expectations are only checked for shape, and the test says that the data were absent.
test('published fibroblast data of Vandesompele et al. 2002: Table 3 ranking, best-pair M 0.2770, V2/3 0.1302', async t => {
  const P = JSON.parse(await readFile(new URL('../../../docs/jobs/qpcr/refs-genorm-published.json', import.meta.url), 'utf8')), e = P.expected;
  assert.equal(e.ranking.length, e.genes); assert.match(P.dataNotStored, /not stored/);
  const file = process.env.TALLY_GENORM_FIBROBLAST;
  if (!file) { t.diagnostic('data file not given (TALLY_GENORM_FIBROBLAST): the published data are not stored in the repository; engine check not run here'); return; }
  const r = G.stability(JSON.parse(await readFile(file, 'utf8')));
  assert.equal(r.ok, true, r.reason); assert.equal(r.n.samples, e.samples); assert.equal(r.n.genes, e.genes);
  assert.deepEqual(r.ranking.slice(2), e.ranking.slice(2)); assert.deepEqual(r.ranking.slice(0, 2).sort(), e.ranking.slice(0, 2).sort());
  assert.ok(Math.abs(r.steps[r.steps.length - 1].averageM - e.bestPairM) < 5e-5); assert.ok(Math.abs(r.pairwiseVariation[0].V - e['V2/3']) < 5e-5);
  assert.equal(r.genesByPairwiseVariation, 2); assert.equal(r.genesNeeded, 3);
});
