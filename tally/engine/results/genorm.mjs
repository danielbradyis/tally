// Tally engine, results (genorm): stability of candidate reference genes for qPCR, the geNorm measure M. Catalogue row
// 11.7, job qpcr (26 Nov 2026). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, written from the published method:
// Vandesompele et al. 2002, Genome Biol 3:research0034. Tested in test/genorm.test.mjs against values worked by hand in
// Python (NumPy, SciPy gmean; tally/docs/jobs/qpcr/make_refs_genorm.py, refs-genorm.json).
//
//   const G = await load();
//   G.stability({ wells, genes, efficiencies })     wells long, one row per well: { sample, gene, cq } (group optional)
//   G.stability({ quantities: { gene: [..] } })     relative quantities, one array per gene, the same samples in order
//
// Method. For every pair of genes j, k the log2 ratio of their quantities is taken in every sample; V_jk is the standard
//   deviation (n - 1) of those ratios over the samples. M_j is the mean of V_jk over the other genes: a gene whose ratio to
//   the others stays the same in all samples has a low M. The gene with the highest M is removed and M is worked out
//   again, until two genes are left (they cannot be ranked against each other: both have the same M).
//   Pairwise variation V_n/n+1: the standard deviation over the samples of log2(NF_n / NF_n+1), NF_n the geometric mean of
//   the n most stable genes; Vandesompele et al. suggest that one more gene is not needed once it is below 0.15 (their
//   wording: a guide, not a strict limit).
//   From wells: technical wells of one sample and gene are averaged on the Cq scale first, quantity = E^(-mean Cq), E = 2
//   unless given (amplification factor, 1.5 to 3). The sample is the unit: wells are never n. A sample measured in two
//   groups (a paired layout) counts once per group. A sample with no Cq for one of the genes is left out and named.
//   Number of genes: Vandesompele et al. 2002 recommend at least the three most stable genes for the normalisation factor,
//   so genesNeeded is never under 3; what the 0.15 guide alone gives is kept in genesByPairwiseVariation.
//   Limits behind the warnings: best-pair average M above 0.5 (limit for homogeneous sample panels) and above 1 (limit for
//   heterogeneous panels): Hellemans et al. 2007, Genome Biol 8:R19. V below 0.15: Vandesompele et al. 2002. Fewer than
//   10 samples: a caution of this program only; no published source was confirmed for that number (stated in conventions).
//   Published check (review, 26 Nov 2026): the fibroblast data of Vandesompele et al. 2002 (20 samples, 10 genes) give
//   the paper's ranking, best-pair M 0.2770 and V2/3 0.1302; the expected values are stored in
//   tally/docs/jobs/qpcr/refs-genorm-published.json, the data are not (their licence could not be confirmed as open).
//   M does not depend on the unit of a gene's quantities (a constant factor per gene leaves every SD unchanged).
// Limits stated in conventions: genes that are regulated together look stable to this measure (Vandesompele et al. 2002;
//   Andersen et al. 2004, Cancer Res 64:5245); NormFinder (Andersen et al. 2004) is not built: no free reference tool was
//   available to check it against (its R script is not under an open licence, R is not installed in the build container).
// Refusals { ok: false, analysis, reason }; nothing here throws on bad data or returns NaN or Infinity.
const A = 'qpcr_genorm';
const V_LIMIT = 0.15, M_HOMOGENEOUS = 0.5, M_HETEROGENEOUS = 1, FEW_SAMPLES = 10, E_MIN = 1.5, E_MAX = 3;
const CONVENTIONS = Object.freeze({
  M: 'mean over the other genes of the standard deviation (n - 1), over the samples, of the log2 ratio of the two genes\' quantities (Vandesompele et al. 2002); lower is more stable',
  ranking: 'the gene with the highest M is removed and M worked out again until two genes are left; the last two cannot be ranked against each other; equal M: the gene later in the list is removed',
  pairwiseVariation: 'standard deviation over the samples of log2(NF_n / NF_n+1), NF_n the geometric mean of the n most stable genes; below 0.15 one more gene adds little (Vandesompele et al. 2002: a guide, not a strict limit)',
  genesNeeded: 'the smallest number of genes whose pairwise variation is below 0.15, and never fewer than 3: Vandesompele et al. 2002 recommend at least the three most stable genes; genesByPairwiseVariation is the number before that floor',
  warningLimits: 'best-pair average M above 0.5 (homogeneous samples) or above 1 (heterogeneous samples): Hellemans et al. 2007, Genome Biol 8:R19; fewer than 10 samples: a caution of this program, no published source confirmed for that number',
  unit: 'the biological sample; technical wells are averaged on the Cq scale first and are never n',
  quantity: 'E^(-mean Cq) for each gene, E = 2 unless given',
  incomplete: 'a sample with no value for one of the genes is left out and named',
  limit: 'genes that are regulated together look stable to this measure; choose candidates from different pathways',
  notIncluded: 'NormFinder is not built (no free reference tool to check it against)',
});
const UNDETERMINED = new Set(['', 'undetermined', 'undet', 'na', 'n/a', 'nan', 'no ct', 'no cq', '-']);
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const mean = a => { let s = 0; for (const v of a) s += v; return s / a.length; };
const sd = a => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) * (v - m); return Math.sqrt(s / (a.length - 1)); };
const label = v => {
  if (isNum(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC').replace(/[​-‍⁠﻿­]/g, '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });

export function createGenorm() {
  // log2 quantities: Map gene -> array over the same samples
  function fromQuantities(input) {
    const q = input.quantities;
    if (!q || typeof q !== 'object' || Array.isArray(q)) return refuse('quantities_missing');
    const L = new Map();
    let n = null;
    for (const key of Object.keys(q)) {
      const g = label(key);
      if (g === null) return refuse('gene_without_name');
      if (L.has(g)) return refuse('gene_listed_twice', { detail: { gene: g } });
      const v = q[key];
      if (!Array.isArray(v)) return refuse('quantities_not_a_list', { detail: { gene: g } });
      if (n === null) n = v.length; else if (v.length !== n) return refuse('lengths_differ', { detail: { gene: g } });
      L.set(g, v);
    }
    if (L.size < 2) return refuse('fewer_than_2_genes');
    let names = null;
    if (input.samples !== undefined && input.samples !== null) {
      if (!Array.isArray(input.samples) || input.samples.length !== n) return refuse('samples_length_differs');
      names = input.samples.map(label);
      if (names.includes(null)) return refuse('sample_without_name');
      if (new Set(names).size !== n) return refuse('sample_listed_twice');
    } else names = Array.from({ length: n }, (x, i) => String(i + 1));
    const keep = [], leftOut = [];
    for (let i = 0; i < n; i++) {
      let empty = false;
      for (const v of L.values()) {
        const x = v[i];
        if (x === null || x === undefined || (typeof x === 'string' && UNDETERMINED.has(x.trim().toLowerCase()))) empty = true;
        else if (!isNum(x)) return refuse('quantity_not_a_number');
        else if (!(x > 0)) return refuse('quantity_not_positive');
      }
      if (empty) leftOut.push(names[i]); else keep.push(i);
    }
    const out = new Map();
    for (const [g, v] of L) out.set(g, keep.map(i => Math.log2(v[i])));
    return { L: out, samples: keep.map(i => names[i]), leftOut, warnings: [], extra: {} };
  }

  function fromWells(input) {
    const wells = input.wells;
    if (!Array.isArray(wells) || !wells.length) return refuse('wells_missing');
    let genes = null;
    if (input.genes !== undefined && input.genes !== null) {
      if (!Array.isArray(input.genes)) return refuse('genes_not_a_list');
      genes = input.genes.map(label);
      if (genes.includes(null)) return refuse('gene_without_name');
      if (new Set(genes).size !== genes.length) return refuse('gene_listed_twice');
    }
    const wanted = genes ? new Set(genes) : null, found = [], units = new Map();
    let undetermined = 0, nWells = 0, otherGeneWells = 0;
    for (const w of wells) {
      if (!w || typeof w !== 'object') return refuse('bad_well');
      const sample = label(w.sample), gene = label(w.gene), group = w.group === undefined || w.group === null ? null : label(w.group);
      if (gene !== null && wanted && !wanted.has(gene)) { otherGeneWells++; continue; }
      if (sample === null) return refuse('well_without_sample');
      if (gene === null) return refuse('well_without_gene');
      let cq = w.cq;
      if (typeof cq === 'string') { const t = cq.trim(); cq = UNDETERMINED.has(t.toLowerCase()) ? null : NUMERIC.test(t) ? Number(t) : NaN; }
      if (cq === null || cq === undefined) cq = null;
      else if (!isNum(cq)) return refuse('cq_not_a_number');
      else if (!(cq > 0)) return refuse('cq_not_positive');
      if (!found.includes(gene)) found.push(gene);
      const key = JSON.stringify([sample, group]);
      if (!units.has(key)) units.set(key, { name: group === null ? sample : sample + ' (' + group + ')', cq: new Map() });
      const u = units.get(key);
      if (!u.cq.has(gene)) u.cq.set(gene, []);
      if (cq === null) undetermined++; else { u.cq.get(gene).push(cq); nWells++; }
    }
    if (!genes) genes = found;
    for (const g of genes) if (!found.includes(g)) return refuse('gene_not_in_wells', { detail: { gene: g } });
    if (genes.length < 2) return refuse('fewer_than_2_genes');
    const warnings = [], E = new Map();
    if (input.efficiencies === undefined || input.efficiencies === null) { for (const g of genes) E.set(g, 2); warnings.push({ code: 'efficiency_assumed_2' }); }
    else {
      if (typeof input.efficiencies !== 'object' || Array.isArray(input.efficiencies)) return refuse('bad_efficiency');
      const given = new Map();
      for (const key of Object.keys(input.efficiencies)) { const g = label(key); if (g === null) continue; if (given.has(g)) return refuse('efficiency_given_twice', { detail: { gene: g } }); given.set(g, input.efficiencies[key]); }
      for (const g of genes) {
        if (!given.has(g)) return refuse('efficiency_missing_for_gene', { detail: { gene: g } });
        const e = given.get(g);
        if (!isNum(e) || !(e > 1)) return refuse('bad_efficiency', { detail: { gene: g } });
        if (e < E_MIN || e > E_MAX) return refuse('efficiency_not_an_amplification_factor', { detail: { gene: g, given: e, allowed: [E_MIN, E_MAX] } });
        E.set(g, e);
      }
    }
    if (undetermined) warnings.push({ code: 'undetermined_wells_left_out', count: undetermined });
    const L = new Map(genes.map(g => [g, []])), samples = [], leftOut = [];
    let used = 0;
    for (const u of units.values()) {
      if (genes.some(g => !u.cq.has(g) || !u.cq.get(g).length)) { leftOut.push(u.name); continue; }
      samples.push(u.name);
      for (const g of genes) { L.get(g).push(-mean(u.cq.get(g)) * Math.log2(E.get(g))); used += u.cq.get(g).length; }
    }
    return { L, samples, leftOut, warnings, extra: { wells: used, undetermined, otherGeneWells, efficiencies: Object.fromEntries(E) } };
  }

  function stability(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return refuse('input_missing');
    const hasW = input.wells !== undefined && input.wells !== null, hasQ = input.quantities !== undefined && input.quantities !== null;
    if (hasW && hasQ) return refuse('wells_and_quantities_both_given');
    if (!hasW && !hasQ) return refuse('wells_missing');
    const d = hasW ? fromWells(input) : fromQuantities(input);
    if (d.ok === false) return d;
    const { L, samples, leftOut, warnings } = d, all = [...L.keys()], n = samples.length;
    if (n < 2) return refuse('fewer_than_2_samples', leftOut.length ? { detail: { leftOut } } : {});
    if (leftOut.length) warnings.push({ code: 'sample_without_every_gene_left_out', count: leftOut.length, samples: leftOut });
    // V_jk for every pair, once
    const V = new Map(all.map(g => [g, new Map()]));
    for (let j = 0; j < all.length; j++) for (let k = j + 1; k < all.length; k++) {
      const a = L.get(all[j]), b = L.get(all[k]), v = sd(a.map((x, i) => x - b[i]));
      if (!isNum(v)) return refuse('quantity_out_of_range');
      V.get(all[j]).set(all[k], v); V.get(all[k]).set(all[j], v);
    }
    const measure = set => new Map(set.map(g => [g, mean(set.filter(h => h !== g).map(h => V.get(g).get(h)))]));
    const steps = [], removedOrder = [];
    let current = all.slice();
    for (;;) {
      const M = measure(current), step = { genes: current.length, averageM: mean([...M.values()]), M: Object.fromEntries(M), removed: null };
      steps.push(step);
      if (current.length <= 2) break;
      let worst = current[0];
      for (const g of current) if (M.get(g) >= M.get(worst)) worst = g;
      step.removed = worst; removedOrder.push(worst);
      current = current.filter(g => g !== worst);
    }
    const ranking = [...current, ...removedOrder.slice().reverse()], first = steps[0].M;
    const rank = g => (current.includes(g) ? 1 : ranking.indexOf(g) + 1);
    // M of a gene when it was last in the set: the value plotted in the geNorm chart
    const atExit = g => { const s = steps.find(x => x.removed === g) || steps[steps.length - 1]; return s.M[g]; };
    const genes = ranking.map(g => ({ gene: g, rank: rank(g), M: first[g], MAtRemoval: atExit(g) }));
    const pairwiseVariation = [];
    const nf = k => Array.from({ length: n }, (x, i) => mean(ranking.slice(0, k).map(g => L.get(g)[i])));
    for (let k = 2; k < ranking.length; k++) {
      const a = nf(k), b = nf(k + 1), v = sd(a.map((x, i) => x - b[i]));
      if (!isNum(v)) return refuse('quantity_out_of_range');
      pairwiseVariation.push({ name: 'V' + k + '/' + (k + 1), genes: k, added: ranking[k], V: v, belowLimit: v < V_LIMIT });
    }
    const hit = pairwiseVariation.find(p => p.belowLimit);
    if (all.length === 2) warnings.push({ code: 'two_genes_cannot_be_ranked' });
    if (n < FEW_SAMPLES) warnings.push({ code: 'fewer_than_10_samples', samples: n });
    const best = steps[steps.length - 1].averageM;
    if (best > M_HETEROGENEOUS) warnings.push({ code: 'best_pair_M_above_1', M: best });
    else if (best > M_HOMOGENEOUS) warnings.push({ code: 'best_pair_M_above_0_5', M: best });
    return { ok: true, analysis: A, unit: 'biological_sample', n: { samples: n, genes: all.length, ...(d.extra.wells !== undefined ? { wells: d.extra.wells } : {}) },
      ...(d.extra.efficiencies ? { efficiencies: d.extra.efficiencies, undetermined: d.extra.undetermined, otherGeneWells: d.extra.otherGeneWells } : {}),
      samples, genes, ranking, bestPair: current.slice(), steps, pairwiseVariation, limit: V_LIMIT,
      genesNeeded: hit ? Math.max(3, hit.genes) : null, genesByPairwiseVariation: hit ? hit.genes : null, ...(pairwiseVariation.length && !hit ? { genesNeededReason: 'no_pairwise_variation_below_limit' } : {}),
      warnings, conventions: CONVENTIONS };
  }

  return { stability };
}

let cached = null;
export function load() {
  if (!cached) cached = Promise.resolve(createGenorm());
  return cached;
}
