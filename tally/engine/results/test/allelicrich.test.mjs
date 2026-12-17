// Rarefied and private allelic richness (catalogue row 19.2), 26 November 2026, against
// docs/jobs/hedges-allelic/refs-allelic.json (make_refs_allelic.py: exact fractions with SciPy 1.18.1
// comb(exact=True); the 6 small count cases were also confirmed there by listing every possible draw).
// Every number is closed-form: 1e-10 relative error, absolute where the reference is exactly 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allelicRichness, rarefyAlleleCounts, missChance } from '../allelicrich.mjs';
import { hurlbert } from '../diversity.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/hedges-allelic/refs-allelic.json', import.meta.url), 'utf8'));
function close(got, want, what, tol = 1e-10) {
  if (want === null) return assert.equal(got, null, `${what}: got ${got}, want null`);
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${what}: got ${got}, want ${want}`);
  const e = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  assert.ok(e <= tol, `${what}: got ${got}, want ${want}`);
}
const each = (got, want, what) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((v, i) => close(got[i], v, `${what}[${i}]`)); };
const clean = r => JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? assert.fail('not a finite number at ' + k) : v));

test('the reference file holds 8 count cases (6 confirmed by brute force) and 3 genotype tables', () => {
  assert.equal(refs.counts.length, 8); assert.equal(refs.counts.filter(c => c.brute_force_checked).length, 6); assert.equal(refs.tables.length, 3);
});

for (const c of refs.counts) test('allele counts: rarefied and private richness match the reference: ' + c.id, () => {
  const r = rarefyAlleleCounts(c.counts, c.g);
  each(r.richness, c.richness, 'richness'); each(r.private, c.private, 'private');
});

test('the hand example: 3 and 1 copies, 2 drawn, gives 1.5 alleles', () => {
  close(rarefyAlleleCounts([[3, 1]], 2).richness[0], 1.5, 'richness', 1e-14);
  close(missChance(4, 1, 2), 0.5, 'miss chance', 1e-14);
  assert.equal(missChance(4, 3, 2), 0); assert.equal(missChance(4, 0, 2), 1);
});

for (const t of refs.tables) test('genotype table matches the reference: ' + t.id, () => {
  const r = allelicRichness(t.genotypes, t.population, { ploidy: t.ploidy, ...(t.g_option === null ? {} : { g: t.g_option }) });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.g, t.g); assert.deepEqual(r.populations, t.populations);
  r.perPopulation.forEach((o, j) => {
    assert.deepEqual(o.genes, t.genes[j], 'genes'); assert.deepEqual(o.alleles, t.alleles[j], 'observed alleles'); assert.deepEqual(o.privateAlleles, t.privateAlleles[j], 'observed private alleles');
    each(o.richness, t.richness[j], 'richness pop ' + j); each(o.privateRichness, t.privateRichness[j], 'private pop ' + j);
    close(o.richnessMean, t.richnessMean[j], 'mean richness'); close(o.privateRichnessMean, t.privateRichnessMean[j], 'mean private');
    assert.equal(o.n, t.population.filter(p => p === o.population).length, 'n is individuals');
  });
  assert.ok(r.warnings.includes('missing_genotypes_left_out_locus_by_locus'));
  clean(r);
});

test('rules that always hold: richness is hurlbert of the counts, at most the observed alleles, at least 1; private at most richness', () => {
  const t = refs.tables[0];
  for (const g of [2, 4, 10, 16]) {
    const r = allelicRichness(t.genotypes, t.population, { g });
    for (const o of r.perPopulation) o.richness.forEach((v, l) => {
      assert.ok(v >= 1 - 1e-12 && v <= o.alleles[l] + 1e-12 && v <= g + 1e-12, `richness ${v} out of range`);
      assert.ok(o.privateRichness[l] >= 0 && o.privateRichness[l] <= v + 1e-12);
    });
  }
  for (const c of refs.counts) c.counts.forEach((row, j) => close(rarefyAlleleCounts(c.counts, c.g).richness[j], hurlbert(row, c.g).richness, 'hurlbert', 1e-12));
  // more copies drawn never gives fewer alleles
  const a = allelicRichness(t.genotypes, t.population, { g: 6 }), b = allelicRichness(t.genotypes, t.population, { g: 12 });
  a.perPopulation.forEach((o, j) => o.richness.forEach((v, l) => assert.ok(b.perPopulation[j].richness[l] >= v - 1e-12)));
});

test('g equal to a population\'s whole sample gives its observed number of alleles; g 1 gives 1 and a warning', () => {
  const G = [[[1, 2]], [[2, 3]], [[1, 1]], [[4, 4]], [[1, 2]], [[5, 6]], [[1, 7]]], pop = ['a', 'a', 'b', 'b', 'b', 'b', 'b'];
  const r = allelicRichness(G, pop);
  assert.equal(r.g, 4); assert.deepEqual(r.smallestSample, { population: 'a', locus: 'locus 1', genes: 4 });
  close(r.perPopulation[0].richness[0], 3, 'whole sample', 1e-14); assert.equal(r.perPopulation[0].alleles[0], 3);
  const one = allelicRichness(G, pop, { g: 1 });
  close(one.perPopulation[1].richness[0], 1, 'g 1', 1e-14); assert.ok(one.warnings.includes('g_is_1_richness_is_1_everywhere'));
});

test('the same data in any row order, with alleles written as text "a/b" or lists, and either allele order, give the same answer', () => {
  const t = refs.tables[0], base = allelicRichness(t.genotypes, t.population);
  const text = t.genotypes.map(r => r.map(c => (c === null ? 'NA' : c[1] + ' / ' + c[0])));
  const idx = t.genotypes.map((_, i) => i).reverse();
  const r = allelicRichness(idx.map(i => text[i]), idx.map(i => t.population[i]));
  assert.equal(r.ok, true, r.reason);
  for (const o of r.perPopulation) {
    const b = base.perPopulation.find(x => x.population === o.population);
    each(o.richness, b.richness, 'richness'); each(o.privateRichness, b.privateRichness, 'private');
  }
});

test('experimental units: n counts individuals and genes are 2 n for diploids; a repeated individual is refused', () => {
  const G = [[[1, 2]], [[1, 2]], [[2, 3]], [[1, 1]], [[3, 3]]], pop = ['a', 'a', 'a', 'b', 'b'];
  const r = allelicRichness(G, pop, { individual: ['i1', 'i2', 'i3', 'i4', 'i5'] });
  assert.deepEqual(r.perPopulation.map(o => o.n), [3, 2]); assert.deepEqual(r.perPopulation.map(o => o.genes[0]), [6, 4]); assert.equal(r.individuals, 5);
  const dup = allelicRichness(G, pop, { individual: ['i1', 'i1', 'i3', 'i4', 'i5'] });
  assert.equal(dup.ok, false); assert.equal(dup.reason, 'individual_in_more_than_one_row'); assert.equal(dup.row, 2);
  // haploid: genes are n
  const h = allelicRichness([['x'], ['y'], ['x'], ['z'], ['x']], pop, { ploidy: 1 });
  assert.deepEqual(h.perPopulation.map(o => o.genes[0]), [3, 2]); assert.equal(h.g, 2);
});

test('g above the smallest sample is refused and names that sample', () => {
  const t = refs.tables[0], r = allelicRichness(t.genotypes, t.population, { g: 17 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'g_larger_than_smallest_sample'); assert.equal(r.smallestSample.genes, 16);
  for (const g of [0, -2, 2.5, '4']) assert.equal(allelicRichness(t.genotypes, t.population, { g }).reason, 'g_not_a_whole_number');
});

test('a population with nothing typed at a locus: its richness and every private richness there are null, named', () => {
  const G = [[[1, 2], [5, 6]], [[1, 3], [5, 5]], [[2, 2], null], [[4, 2], null]], pop = ['a', 'a', 'b', 'b'];
  const r = allelicRichness(G, pop);
  assert.equal(r.g, 4);
  assert.equal(r.perPopulation[1].richness[1], null); assert.equal(r.perPopulation[0].privateRichness[1], null); assert.equal(r.perPopulation[1].privateRichness[1], null);
  close(r.perPopulation[0].richness[1], 2, 'typed population keeps its richness', 1e-14);
  close(r.perPopulation[1].richnessMean, r.perPopulation[1].richness[0], 'mean over loci with a value', 1e-14);
  assert.ok(r.warnings.includes('a_population_has_no_genotypes_at_a_locus'));
  clean(r);
});

test('one population: richness is given, private richness is null with a warning', () => {
  const r = allelicRichness([[[1, 2]], [[2, 3]], [[1, 1]]], ['a', 'a', 'a'], { g: 4 });
  assert.equal(r.ok, true); assert.ok(r.perPopulation[0].richness[0] > 1);
  assert.equal(r.perPopulation[0].privateRichness[0], null); assert.equal(r.perPopulation[0].privateAlleles[0], null); assert.equal(r.perPopulation[0].privateRichnessMean, null);
  assert.ok(r.warnings.includes('one_population_no_private_alleles'));
});

test('a genotype typed for one allele only is left out and named; unreadable input is refused by name', () => {
  const r = allelicRichness([[[1, null]], [[1, 2]], [[2, 2]], [[3, 1]]], ['a', 'a', 'b', 'b']);
  assert.deepEqual(r.perPopulation.map(o => o.genes[0]), [2, 4]); assert.ok(r.warnings.includes('partly_typed_genotypes_left_out'));
  const pop = ['a', 'b'];
  assert.equal(allelicRichness([[[1, 2, 3]], [[1, 2]]], pop).reason, 'genotype_not_readable');
  assert.equal(allelicRichness([[1], [[1, 2]]], pop).reason, 'genotype_not_readable');           // a bare number is not a diploid genotype
  assert.equal(allelicRichness([[[1, {}]], [[1, 2]]], pop).reason, 'genotype_not_readable');
  assert.equal(allelicRichness([[[1, 2]], [[1, 2], [1, 1]]], pop).reason, 'row_length_differs');
  assert.equal(allelicRichness([[[1, 2]], [[1, 2]]], ['a']).reason, 'population_labels_missing');
  assert.equal(allelicRichness([[[1, 2]], [[1, 2]]], ['a', null]).reason, 'population_label_missing');
  assert.equal(allelicRichness([[null], [null]], pop).reason, 'no_genotypes');
  assert.equal(allelicRichness([], []).reason, 'genotypes_not_a_table');
  assert.equal(allelicRichness([[], []], pop).reason, 'no_loci');
  assert.equal(allelicRichness([[[1, 2]], [[1, 2]]], pop, { ploidy: 4 }).reason, 'ploidy_not_1_or_2');
  assert.equal(allelicRichness([[[1, 2]], [[1, 2]]], pop, { loci: ['x', 'y'] }).reason, 'locus_names_length_differs');
});

// ---- review of ef46dbcbe (docs/jobs/hedges-allelic/REVIEW.md), finding 8: the missing-allele codes of the
// usual file formats (GENEPOP 00 / 000, FSTAT and GenAlEx 0, STRUCTURE -9) are missing data, not alleles.
const CODED = 'allele_codes_read_as_missing';
test('review finding 8: 0/0, 000/000 and -9/-9 are missing genotypes by default, named in the warnings and the result', () => {
  const plain = [[[120, 124]], [[124, 126]], [null], [[120, 120]], [[126, 128]], [null]], pop = ['a', 'a', 'a', 'b', 'b', 'b'];
  const want = allelicRichness(plain, pop);
  for (const [name, m] of [['0/0 text', '0/0'], ['000/000', '000/000'], ['00 list', ['00', '00']], ['number 0', [0, 0]], ['-9', [-9, -9]], ['-9 text', '-9/-9']]) {
    const G = plain.map(r => [r[0] === null ? m : r[0]]);
    const r = allelicRichness(G, pop);
    assert.equal(r.ok, true, name + ': ' + r.reason);
    assert.deepEqual(r.perPopulation.map(o => o.genes[0]), [4, 4], name + ': genes');
    assert.deepEqual(r.perPopulation.map(o => o.alleles[0]), want.perPopulation.map(o => o.alleles[0]), name + ': a missing code is not an allele');
    assert.deepEqual(r.perPopulation.map(o => o.richness[0]), want.perPopulation.map(o => o.richness[0]), name + ': richness');
    assert.ok(r.warnings.includes(CODED), name + ': warned');
    assert.ok(r.missingCodes.includes('0') && r.missingCodes.includes('-9'));
  }
  assert.ok(!want.warnings.includes(CODED), 'no code met: no warning');
  // one allele coded missing: the genotype is partly typed and is left out, as before
  const half = allelicRichness([[[120, 0]], [[124, 126]], [[120, 120]], [[126, 128]]], ['a', 'a', 'b', 'b']);
  assert.deepEqual(half.perPopulation.map(o => o.genes[0]), [2, 4]); assert.ok(half.warnings.includes('partly_typed_genotypes_left_out'));
  // haploid
  const h = allelicRichness([['A'], ['0'], ['B'], ['A'], [-9], ['C']], ['a', 'a', 'a', 'b', 'b', 'b'], { ploidy: 1 });
  assert.deepEqual(h.perPopulation.map(o => o.genes[0]), [2, 2]); assert.ok(h.warnings.includes(CODED));
});

test('review finding 8: missingCodes sets the codes; an empty list counts 0 as a real allele', () => {
  const G = [[[0, 1]], [[1, 1]], [[0, 0]], [[0, 1]], [[1, 1]], [[0, 0]]], pop = ['a', 'a', 'a', 'b', 'b', 'b'];
  const real = allelicRichness(G, pop, { missingCodes: [] });
  assert.deepEqual(real.perPopulation.map(o => o.genes[0]), [6, 6]); assert.deepEqual(real.perPopulation.map(o => o.alleles[0]), [2, 2]);
  assert.deepEqual(real.missingCodes, []); assert.ok(!real.warnings.includes(CODED));
  const dflt = allelicRichness(G, pop);
  assert.deepEqual(dflt.perPopulation.map(o => o.genes[0]), [2, 2]); assert.deepEqual(dflt.perPopulation.map(o => o.alleles[0]), [1, 1]);
  // a code of the user's own, by number or text, read by its trimmed text
  const own = allelicRichness([[[120, 124]], [[-1, -1]], [['x', 'x']], [[120, 126]]], ['a', 'a', 'b', 'b'], { missingCodes: [-1, ' x '] });
  assert.deepEqual(own.perPopulation.map(o => o.genes[0]), [2, 2]); assert.deepEqual(own.missingCodes, ['-1', 'x']);
  // with the user's list, 0 is an allele again
  assert.deepEqual(allelicRichness([[[0, 124]], [[124, 124]]], ['a', 'b'], { missingCodes: [-1] }).perPopulation[0].alleles, [2]);
  for (const bad of ['0', 5, [null], [{}], [[0]]]) assert.equal(allelicRichness(G, pop, { missingCodes: bad }).reason, 'missing_codes_not_a_list_of_labels');
});
