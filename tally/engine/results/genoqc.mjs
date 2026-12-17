// Tally engine, results: genotype quality-control report (catalogue row 19.14). Flags only: nothing is ever removed here;
// any exclusion is the user's own decision, made elsewhere. MIT, Copyright (c) 2026 Daniel Brady. From the published methods:
//   Marees AT et al. (2018) Int J Methods Psychiatr Res 27:e1608 (the QC steps and their usual thresholds: call rate 0.98,
//     MAF 0.01, HWE P 1e-6, heterozygosity rate beyond 3 SD of the mean).
//   Wigginton JE, Cutler DJ, Abecasis GR (2005) Am J Hum Genet 76:887-893: the HWE exact test; Tally's own
//     ../ranks/tables.mjs hardyWeinberg (P = the total probability of heterozygote counts as likely or less likely).
// Definitions. SNP call rate = called / individuals; individual call rate = called / SNPs. MAF = the less common allele's
//   share of the called gene copies. Heterozygosity rate of an individual = heterozygous calls / called SNPs (every SNP;
//   Marees et al. advise LD-pruned SNPs: prune first with ld_pruning and pass those columns); its mean and SD (n - 1) are over
//   the individuals with at least one call. With status (a label per individual, e.g. case and control), HWE is also tested
//   within each status.
// Not built (row stays "partly"): the sex check (needs X-chromosome SNPs and the recorded sex) and relatedness (pi-hat).
// Reference: test/refs-sb2-popgen.json (HWE by full enumeration of heterozygote counts in Python; NumPy for the rest).
//   genotypeQc(input, { snpCallRate = 0.98, individualCallRate = 0.98, maf = 0.01, hweP = 1e-6, heterozygositySd = 3 })
//   input { genotypes, status }: genotypes one row per individual, one column per SNP, allele counts 0, 1, 2 (null,
//   undefined, NaN or '' missing); or the table itself.
// Refusals { ok: false, analysis: 'genotype_qc', reason }: genotypes_missing, rows_differ, bad_genotype, status_length,
//   bad_threshold (call rates, maf in 0..0.5, hweP in 0..1, heterozygositySd above 0).
import { refuse, plain, isList } from './sbkit.mjs';
import { hardyWeinberg } from '../ranks/tables.mjs';

const ID = 'genotype_qc';
const missing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
function hwe(c) { if (c[0] + c[1] + c[2] === 0) return null; try { return hardyWeinberg(c[0], c[1], c[2]).p; } catch { return null; } }

export function genotypeQc(input, opt = {}) {
  const G = plain(input) ? input.genotypes : input, status = plain(input) ? input.status : undefined;
  if (!isList(G) || !G.length || !isList(G[0]) || !G[0].length) return refuse(ID, 'genotypes_missing');
  const N = G.length, L = G[0].length;
  if (!G.every(r => isList(r) && r.length === L)) return refuse(ID, 'rows_differ');
  for (const r of G) for (const v of r) if (!missing(v) && v !== 0 && v !== 1 && v !== 2) return refuse(ID, 'bad_genotype');
  if (status !== undefined && (!isList(status) || status.length !== N)) return refuse(ID, 'status_length');
  const t = { snpCallRate: 0.98, individualCallRate: 0.98, maf: 0.01, hweP: 1e-6, heterozygositySd: 3, ...opt };
  const in01 = v => typeof v === 'number' && v >= 0 && v <= 1;
  if (!in01(t.snpCallRate) || !in01(t.individualCallRate) || !in01(t.hweP) || !(typeof t.maf === 'number' && t.maf >= 0 && t.maf <= 0.5)
    || !(typeof t.heterozygositySd === 'number' && t.heterozygositySd > 0 && Number.isFinite(t.heterozygositySd))) return refuse(ID, 'bad_threshold');
  const levels = status === undefined ? [] : [...new Set(status.map(s => String(s)))];
  const snps = [];
  const levelIndex = new Map(levels.map((s2, x) => [s2, x]));   // label -> index (one lookup per cell)
  for (let j = 0; j < L; j++) {
    const c = [0, 0, 0], by = levels.map(() => [0, 0, 0]);
    for (let i = 0; i < N; i++) { const v = G[i][j]; if (missing(v)) continue; c[v]++; if (levels.length) by[levelIndex.get(String(status[i]))][v]++; }
    const called = c[0] + c[1] + c[2], callRate = called / N;
    const p1 = called ? (2 * c[2] + c[1]) / (2 * called) : null;
    const maf = p1 === null ? null : Math.min(p1, 1 - p1);
    const p = hwe(c), flags = [];
    if (callRate < t.snpCallRate) flags.push('call_rate_low');
    if (maf === null || maf < t.maf) flags.push('maf_low');
    if (p !== null && p < t.hweP) flags.push('hwe');
    const hweByStatus = levels.map((s, k) => { const q = hwe(by[k]); if (q !== null && q < t.hweP) flags.push('hwe_' + s); return { status: s, p: q }; });
    snps.push({ snp: j, called, callRate, genotypeCounts: c, maf, hweP: p, ...(levels.length ? { hweByStatus } : {}), flags });
  }
  const individuals = G.map((r, i) => {
    let called = 0, het = 0;
    for (const v of r) if (!missing(v)) { called++; if (v === 1) het++; }
    return { individual: i, called, callRate: called / L, heterozygosity: called ? het / called : null, flags: [] };
  });
  const hs = individuals.map(x => x.heterozygosity).filter(v => v !== null);
  const hm = hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : null;
  const hsd = hs.length > 1 ? Math.sqrt(hs.reduce((a, v) => a + (v - hm) ** 2, 0) / (hs.length - 1)) : null;
  for (const x of individuals) {
    if (x.callRate < t.individualCallRate) x.flags.push('call_rate_low');
    if (x.heterozygosity !== null && hsd !== null && hsd > 0 && Math.abs(x.heterozygosity - hm) > t.heterozygositySd * hsd) x.flags.push('heterozygosity_outlier');
  }
  const count = (list, f) => list.filter(x => x.flags.includes(f)).length;
  return { ok: true, analysis: ID, individualsN: N, snpsN: L, thresholds: t, statusLevels: levels, snps, individuals,
    heterozygosityMean: hm, heterozygositySd: hsd,
    summary: { snpCallRateLow: count(snps, 'call_rate_low'), snpMafLow: count(snps, 'maf_low'), snpHwe: count(snps, 'hwe'),
      individualCallRateLow: count(individuals, 'call_rate_low'), individualHeterozygosityOutlier: count(individuals, 'heterozygosity_outlier') },
    policy: 'flags_only_nothing_removed', notBuilt: ['sex_check', 'relatedness_pi_hat'] };
}
export function createGenoQc() { return { genotypeQc }; }
