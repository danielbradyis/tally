// Tally engine, results (allelicrich): rarefied allelic richness and private allelic richness
// (catalogue row 19.2; 26 November 2026). MIT, Copyright (c) 2026 Daniel Brady.
//
// Written from the published mathematics (no program was consulted):
//   El Mousadik A, Petit RJ (1996) High level of genetic differentiation for allelic richness among
//     populations of the argan tree. Theor Appl Genet 92: 832-839 (after Hurlbert SH 1971, Ecology 52:
//     577-586): in g gene copies drawn without replacement from the N_j typed in population j, the expected
//     number of distinct alleles is sum_i [1 - Q_ij], Q_ij = C(N_j - N_ij, g) / C(N_j, g), N_ij the copies of
//     allele i.
//   Kalinowski ST (2004) Counting alleles with rarefaction: private alleles and hierarchical sampling
//     designs. Conserv Genet 5: 539-543: private allelic richness of population j,
//     sum_i (1 - Q_ij) prod_{j' != j} Q_ij' (the allele is drawn in j and in no other population).
// The richness itself is diversity.mjs's hurlbert() (the same expectation, with alleles for species).
//
// THE UNIT is the individual within a population: one row for each individual; n counts individuals and the
// rarefaction counts GENE COPIES (ploidy x typed individuals). With options.individual (a label for each
// row) a label that appears twice is refused, so one animal typed twice is never counted as two.
//
// The size g. One g is used for every population and locus, so the values can be compared: by default the
// smallest number of gene copies typed in any population at any locus (a population with nothing typed at a
// locus has no value there and does not set g). A g above that smallest sample is refused: a population
// cannot be rarefied to more copies than it has. At a locus where a population has no genotypes its
// richness is null, and so is every population's private richness (private to what cannot be said).
// Hierarchical rarefaction (Kalinowski 2004, populations inside regions) is not built here.
//
// Missing-allele codes (review of ef46dbcbe, finding 8). The usual genotype file formats write a missing
// allele as a code, not a blank: 00 or 000 in GENEPOP, 0 in FSTAT and GenAlEx, -9 in STRUCTURE. Counting
// such a code as an allele would add a false allele to every population that has missing data, so by
// default the labels 0, 00, 000 and -9 are read as missing (DEFAULT_MISSING_CODES), the result lists the
// codes used (missingCodes) and, when one was met, warns 'allele_codes_read_as_missing'. Data whose real
// alleles are labelled 0 (for example 0 / 1) pass options.missingCodes: [] (or their own list of codes).
//
// Results are plain objects of numbers and keys, no visible words. A refusal is { ok: false, analysis, reason }.

import { hurlbert } from './diversity.mjs';

const ANALYSIS = 'allelicrichness';
export const MAX_ALLELES = 2000;   // distinct alleles at one locus
export const DEFAULT_MISSING_CODES = Object.freeze(['0', '00', '000', '-9']);   // FSTAT and GenAlEx, GENEPOP, STRUCTURE
const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
const isMissing = v => v === null || v === undefined || v === '' || v === 'NA' || (typeof v === 'number' && Number.isNaN(v));
const meanOf = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

/** The chance that an allele with k of the N gene copies is missed by g copies drawn without replacement:
 *  C(N - k, g) / C(N, g) = prod_{t < k} (N - g - t) / (N - t), built as a product so nothing overflows. */
export function missChance(N, k, g) {
  if (k <= 0) return 1;
  if (k > N - g) return 0;
  let q = 1;
  for (let t = 0; t < k; t++) q *= (N - g - t) / (N - t);
  return q;
}

/**
 * Rarefied and private allelic richness at one locus from gene-copy counts.
 * counts: populations x alleles (whole numbers; the same allele order in every population); g: copies drawn.
 * Returns { richness: [...], private: [...] }, one value for each population; null for a population with
 * fewer than g copies, and every private value null when any population has fewer than g.
 */
export function rarefyAlleleCounts(counts, g) {
  const N = counts.map(r => r.reduce((s, v) => s + v, 0)), short = N.map(n => n < g);
  const richness = counts.map((r, j) => (short[j] ? null : hurlbert(r, g).richness));
  if (short.some(Boolean)) return { richness, private: counts.map(() => null) };
  const A = counts[0].length, Q = counts.map((r, j) => r.map(k => missChance(N[j], k, g)));
  const priv = counts.map((r, j) => {
    let p = 0;
    for (let i = 0; i < A; i++) {
      if (!r[i]) continue;
      let t = 1 - Q[j][i];
      for (let q = 0; q < counts.length && t > 0; q++) if (q !== j) t *= Q[q][i];
      p += t;
    }
    return p;
  });
  return { richness, private: priv };
}

function labels(g, n) {
  if (!Array.isArray(g) || g.length !== n) return null;
  const at = new Map(), levels = [], code = [];
  for (let i = 0; i < n; i++) {
    const u = g[i], key = isMissing(u) || (typeof u === 'number' && !Number.isFinite(u)) ? '' : String(u).trim();
    if (key === '') return { missingRow: i + 1 };
    if (!at.has(key)) { at.set(key, levels.length); levels.push(typeof u === 'number' ? u : key); }
    code.push(at.get(key));
  }
  return { code, levels, k: levels.length };
}

// One cell -> a list of `ploidy` allele keys, null (missing), 'partial' (some alleles missing) or 'bad'.
// A label in `codes` (by its trimmed text) is a missing allele; `met` records that one was read.
function readCell(v, ploidy, codes, met) {
  if (isMissing(v)) return null;
  if ((typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) && codes.has(String(v).trim())) { met.coded = true; return null; }
  let parts;
  if (Array.isArray(v)) parts = v;
  else if (typeof v === 'string' && v.includes('/')) parts = v.split('/');
  else if (ploidy === 1 && (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)))) parts = [v];
  else return 'bad';
  if (parts.length !== ploidy) return 'bad';
  const keys = [];
  let missing = 0;
  for (const a of parts) {
    if (isMissing(a) || (typeof a === 'string' && (a.trim() === '' || a.trim() === 'NA'))) { missing++; continue; }
    if (typeof a === 'number' ? !Number.isFinite(a) : typeof a !== 'string') return 'bad';
    const key = String(a).trim();
    if (codes.has(key)) { met.coded = true; missing++; continue; }
    keys.push(key);
  }
  if (missing === ploidy) return null;
  return missing ? 'partial' : keys;
}

/**
 * Rarefied allelic richness and private allelic richness for each population and locus.
 * genotypes: individuals by loci. A diploid cell is the two alleles, [a, b] or 'a/b' (labels: numbers or
 *   text, read by their trimmed text); a haploid cell is one label (or [a]). null, undefined, '', 'NA' or
 *   NaN = not typed. population: one label for each row.
 * options: ploidy (2 default, or 1), g (copies drawn; default the smallest sample), loci (names),
 *   individual (labels; a repeat is refused), missingCodes (allele labels that mean not typed; default
 *   ['0', '00', '000', '-9']; [] when 0 is a real allele).
 * Returns { ok, analysis, ploidy, g, individuals, populations, loci,
 *   perPopulation: [{ population, n, genes, alleles, privateAlleles, richness, privateRichness,
 *                     richnessMean, privateRichnessMean }] (lists by locus; means over the loci with a value),
 *   smallestSample: { population, locus, genes }, missingCodes, conventions, warnings }.
 */
export function allelicRichness(genotypes, population, options = {}) {
  const G = genotypes;
  if (!Array.isArray(G) || !G.length || !G.every(r => Array.isArray(r))) return refuse('genotypes_not_a_table');
  const n = G.length, L = G[0].length;
  if (!L) return refuse('no_loci');
  const ploidy = options.ploidy === undefined || options.ploidy === null ? 2 : options.ploidy;
  if (ploidy !== 1 && ploidy !== 2) return refuse('ploidy_not_1_or_2');
  const pop = labels(population, n);
  if (!pop) return refuse('population_labels_missing');
  if (pop.missingRow) return refuse('population_label_missing', { row: pop.missingRow });
  if (options.individual !== undefined && options.individual !== null) {
    const ind = labels(options.individual, n);
    if (!ind) return refuse('individual_labels_missing');
    if (ind.missingRow) return refuse('individual_label_missing', { row: ind.missingRow });
    if (ind.k < n) {
      const seen = new Set();
      for (let i = 0; i < n; i++) { if (seen.has(ind.code[i])) return refuse('individual_in_more_than_one_row', { row: i + 1, individual: ind.levels[ind.code[i]] }); seen.add(ind.code[i]); }
    }
  }
  let loci = options.loci;
  if (loci === undefined || loci === null) loci = Array.from({ length: L }, (_, j) => 'locus ' + (j + 1));
  else if (!Array.isArray(loci) || loci.length !== L) return refuse('locus_names_length_differs');

  let codeList = DEFAULT_MISSING_CODES.slice();
  if (options.missingCodes !== undefined && options.missingCodes !== null) {
    const m = options.missingCodes;
    if (!Array.isArray(m) || !m.every(c => (typeof c === 'string' && c.trim() !== '') || (typeof c === 'number' && Number.isFinite(c)))) return refuse('missing_codes_not_a_list_of_labels');
    codeList = [...new Set(m.map(c => String(c).trim()))];
  }
  const codes = new Set(codeList), met = { coded: false };

  // counts[l][population][allele] in gene copies; typed[population][l] individuals
  const counts = [], typed = Array.from({ length: pop.k }, () => new Array(L).fill(0)), size = new Array(pop.k).fill(0);
  pop.code.forEach(q => { size[q]++; });
  let missing = 0, partial = 0;
  for (let l = 0; l < L; l++) {
    const at = new Map(), rows = Array.from({ length: pop.k }, () => []);
    for (let i = 0; i < n; i++) {
      if (G[i].length !== L) return refuse('row_length_differs', { row: i + 1 });
      const c = readCell(G[i][l], ploidy, codes, met);
      if (c === 'bad') return refuse('genotype_not_readable', { row: i + 1, locus: l + 1 });
      if (c === null) { missing++; continue; }
      if (c === 'partial') { partial++; continue; }
      const q = pop.code[i]; typed[q][l]++;
      for (const a of c) {
        if (!at.has(a)) { if (at.size >= MAX_ALLELES) return refuse('too_many_alleles', { locus: l + 1 }); at.set(a, at.size); }
        const k = at.get(a); rows[q][k] = (rows[q][k] || 0) + 1;
      }
    }
    counts.push(rows.map(r => Array.from({ length: at.size }, (_, k) => r[k] || 0)));
  }
  const genes = typed.map(r => r.map(v => v * ploidy));
  let smallest = null, empty = false;
  for (let q = 0; q < pop.k; q++) for (let l = 0; l < L; l++) {
    if (!genes[q][l]) { empty = true; continue; }
    if (!smallest || genes[q][l] < smallest.genes) smallest = { population: pop.levels[q], locus: loci[l], genes: genes[q][l] };
  }
  if (!smallest) return refuse('no_genotypes');
  let g = options.g;
  if (g === undefined || g === null) g = smallest.genes;
  else {
    if (!Number.isInteger(g) || g < 1) return refuse('g_not_a_whole_number');
    if (g > smallest.genes) return refuse('g_larger_than_smallest_sample', { smallestSample: smallest });
  }

  const warnings = [];
  const out = pop.levels.map((name, q) => ({ population: name, n: size[q], genes: genes[q], alleles: [], privateAlleles: [], richness: [], privateRichness: [] }));
  for (let l = 0; l < L; l++) {
    const c = counts[l], r = rarefyAlleleCounts(c, g), A = c[0].length;
    for (let q = 0; q < pop.k; q++) {
      let seen = 0, own = 0;
      for (let i = 0; i < A; i++) if (c[q][i] > 0) { seen++; if (c.every((row, j) => j === q || row[i] === 0)) own++; }
      out[q].alleles.push(seen); out[q].privateAlleles.push(pop.k > 1 ? own : null);
      out[q].richness.push(r.richness[q]); out[q].privateRichness.push(pop.k > 1 ? r.private[q] : null);
    }
  }
  for (const o of out) { o.richnessMean = meanOf(o.richness.filter(v => v !== null)); o.privateRichnessMean = meanOf(o.privateRichness.filter(v => v !== null)); }
  if (missing) warnings.push('missing_genotypes_left_out_locus_by_locus');
  if (met.coded) warnings.push('allele_codes_read_as_missing');
  if (partial) warnings.push('partly_typed_genotypes_left_out');
  if (empty) warnings.push('a_population_has_no_genotypes_at_a_locus');
  if (pop.k === 1) warnings.push('one_population_no_private_alleles');
  if (g === 1) warnings.push('g_is_1_richness_is_1_everywhere');
  return {
    ok: true, analysis: ANALYSIS, ploidy, g, individuals: n, populations: pop.levels, loci, perPopulation: out, smallestSample: smallest, missingCodes: codeList,
    conventions: {
      unit: 'one row is one individual; n is individuals, genes are ' + (ploidy === 2 ? '2 x' : '') + ' typed individuals at the locus',
      g: 'gene copies drawn, the same for every population and locus; default the smallest sample of gene copies',
      richness: 'El Mousadik and Petit 1996: expected distinct alleles in g copies drawn without replacement',
      privateRichness: 'Kalinowski 2004: expected alleles drawn in this population and in no other, g copies from each',
      alleles: 'observed counts, not rarefied (they grow with sample size)',
      means: 'plain means over the loci with a value',
      missing: 'a genotype that is missing, or typed for only some of its alleles, is left out of its own locus only',
      missingCodes: 'an allele label in missingCodes is a missing allele (default 0, 00, 000 and -9: GENEPOP, FSTAT, GenAlEx, STRUCTURE)',
    },
    warnings,
  };
}
