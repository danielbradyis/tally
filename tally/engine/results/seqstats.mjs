// Tally engine, results: nucleotide and haplotype diversity (catalogue row 19.13) and neutrality statistics (row 19.8)
// from aligned DNA sequences. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published formulas only:
//   Nei M, Li W-H (1979) PNAS 76:5269-5273; Nei M (1987) Molecular Evolutionary Genetics, eq. 10.5 and 10.7: k, the mean
//     number of differences between two sequences; pi = k / L; V(k) = (n + 1) k / (3(n - 1)) + 2(n^2 + n + 3) k^2 / (9n(n - 1))
//     (sampling plus stochastic variance, Tajima 1983), V(pi) = V(k) / L^2.
//   Nei M (1987) eq. 8.4 and 8.12: Hd = n/(n - 1) (1 - sum x^2); V(Hd) = 2/(n(n - 1)) [2(n - 2)(sum x^3 - (sum x^2)^2) + sum x^2 - (sum x^2)^2].
//   Watterson GA (1975) Theor Popul Biol 7:256-276: thetaW = S / a1, a1 = sum_{i=1}^{n-1} 1/i.
//   Tajima F (1989) Genetics 123:585-595: D = (k - S/a1) / sqrt(e1 S + e2 S(S - 1)).
//   Fu YX, Li WH (1993) Genetics 133:693-709, with the corrected constants of Simonsen KL, Churchill GA, Aquadro CF (1995)
//     Genetics 141:413-429: D* = (n/(n - 1) eta - a_n eta_s) / sqrt(u_D eta + v_D eta^2); F* = (k - (n - 1)/n eta_s) /
//     sqrt(u_F eta + v_F eta^2); eta the number of mutations, eta_s the singletons.
//   Ramos-Onsins SE, Rozas J (2002) Mol Biol Evol 19:2092-2100: R2 = sqrt(sum_i (U_i - k/2)^2 / n) / S, U_i the singletons
//     carried by sequence i.
//   Fu YX (1997) Genetics 147:915-925: Fs = ln(S' / (1 - S')), S' = P(K >= k0 | theta = k) under Ewens' distribution,
//     P(K = j) = |s(n, j)| theta^j / (theta (theta + 1) ... (theta + n - 1)) (Stirling numbers of the first kind, in logs).
// Sites. A site is used only when every sequence has A, C, G or T there (either case); a site with a gap, N or any other
//   code in any sequence is left out of everything (complete deletion), and the count left out is given. A site with three
//   or four nucleotides counts once in S and (alleles - 1) times in eta; Tajima's D uses S (as DnaSP and EggLib's D); D*, F*
//   use eta and the singletons (alleles seen once). Haplotypes are told apart on the used sites only.
// P values (row 19.8) by coalescent simulation are NOT built: the statistics only, pValue null with pValueReason.
// Reference: test/refs-sb2-popgen.json (scikit-allel 1.3.13; EggLib 3.6.1, numbers only; Nei's variances written in Python).
//   createSeqStats().sequenceDiversity(input)   input: aligned sequences (strings), or { sequences }
//   createSeqStats().neutralityTests(input)
// Refusals { ok: false, analysis, reason }: sequences_missing, sequence_not_text, lengths_differ, too_few_sequences
//   (2 for diversity, 4 for the neutrality statistics), too_many_sequences (above 20000), no_usable_sites.
import { refuse, plain, isList } from './sbkit.mjs';

const SD = 'sequence_diversity', NT = 'neutrality_tests', MAX_N = 20000;
const CODE = { A: 0, C: 1, G: 2, T: 3, a: 0, c: 1, g: 2, t: 3 };

function read(id, input, minN) {
  const q = plain(input) ? input.sequences : input;
  if (!isList(q) || !q.length) return { no: refuse(id, 'sequences_missing') };
  if (!q.every(s => typeof s === 'string')) return { no: refuse(id, 'sequence_not_text') };
  const n = q.length, len = q[0].length;
  if (!q.every(s => s.length === len)) return { no: refuse(id, 'lengths_differ') };
  if (n < minN) return { no: refuse(id, 'too_few_sequences', { min: minN }) };
  if (n > MAX_N) return { no: refuse(id, 'too_many_sequences', { max: MAX_N }) };
  const used = [];
  for (let j = 0; j < len; j++) { let ok = true; for (let i = 0; i < n && ok; i++) ok = CODE[q[i][j]] !== undefined; if (ok) used.push(j); }
  if (!used.length) return { no: refuse(id, 'no_usable_sites') };
  let S = 0, eta = 0, singletons = 0, diffSum = 0;
  const U = new Array(n).fill(0);
  for (const j of used) {
    const c = [0, 0, 0, 0], last = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) { const a = CODE[q[i][j]]; c[a]++; last[a] = i; }
    const alleles = c.filter(v => v > 0).length;
    if (alleles < 2) continue;
    S++; eta += alleles - 1;
    for (let a = 0; a < 4; a++) if (c[a] === 1) { singletons++; U[last[a]]++; }
    // pairs that differ at this site: all pairs minus pairs that agree
    let same = 0; for (const v of c) same += v * (v - 1) / 2;
    diffSum += n * (n - 1) / 2 - same;
  }
  const k = diffSum / (n * (n - 1) / 2);
  const hap = new Map();
  for (const s of q) { let key = ''; for (const j of used) key += 'ACGT'[CODE[s[j]]]; hap.set(key, (hap.get(key) || 0) + 1); }
  const freqs = [...hap.values()].map(v => v / n);
  return { n, len, L: used.length, S, eta, singletons, U, k, haplotypes: hap.size, freqs };
}
const harmonic = (n, p = 1) => { let a = 0; for (let i = 1; i < n; i++) a += 1 / i ** p; return a; };
const logAdd = (x, y) => (x === -Infinity ? y : y === -Infinity ? x : Math.max(x, y) + Math.log1p(Math.exp(-Math.abs(x - y))));

// Fu's Fs: log P(K >= K0) - log P(K < K0); null when either side is empty or theta is 0
function fuFs(n, K0, theta) {
  if (!(theta > 0) || K0 <= 1) return null;
  let ls = [0];   // log |s(i, j)| for j = 0..i, starting at i = 0
  for (let i = 1; i <= n; i++) {
    const next = new Array(i + 1).fill(-Infinity), lg = Math.log(i - 1);
    for (let j = 1; j <= i; j++) next[j] = logAdd(ls[j - 1] ?? -Infinity, i > 1 && j < i ? lg + ls[j] : -Infinity);
    ls = next;
  }
  let hi = -Infinity, lo = -Infinity;
  for (let j = 1; j <= n; j++) { const t = ls[j] + j * Math.log(theta); if (j >= K0) hi = logAdd(hi, t); else lo = logAdd(lo, t); }
  const v = hi - lo;
  return Number.isFinite(v) ? v : null;
}

export function createSeqStats() {
  function sequenceDiversity(input) {
    const r = read(SD, input, 2);
    if (r.no) return r.no;
    const { n, L, S, eta, k, freqs } = r;
    const vk = (n + 1) * k / (3 * (n - 1)) + 2 * (n * n + n + 3) * k * k / (9 * n * (n - 1));
    const s2 = freqs.reduce((a, x) => a + x * x, 0), s3 = freqs.reduce((a, x) => a + x * x * x, 0);
    const Hd = n / (n - 1) * (1 - s2);
    const vHd = Math.max(0, 2 / (n * (n - 1)) * (2 * (n - 2) * (s3 - s2 * s2) + s2 - s2 * s2));
    const a1 = harmonic(n);
    return { ok: true, analysis: SD, sequences: n, alignmentLength: r.len, sitesUsed: L, sitesLeftOut: r.len - L,
      segregatingSites: S, mutations: eta, k, kVariance: vk, pi: k / L, piVariance: vk / (L * L), piSd: Math.sqrt(vk) / L,
      haplotypes: r.haplotypes, Hd, HdVariance: vHd, HdSd: Math.sqrt(vHd), thetaW: S / a1, thetaWPerSite: S / a1 / L,
      siteRule: 'sites with a gap, N or other code in any sequence left out (complete deletion)', variance: 'Nei 1987 eq. 10.7 (sampling plus stochastic)' };
  }
  function neutralityTests(input) {
    const r = read(NT, input, 4);
    if (r.no) return r.no;
    const { n, S, eta, singletons: es, U, k } = r;
    const base = { ok: true, analysis: NT, sequences: n, sitesUsed: r.L, sitesLeftOut: r.len - r.L, segregatingSites: S, mutations: eta, singletons: es, k,
      haplotypes: r.haplotypes, pValue: null, pValueReason: 'coalescent_simulation_not_built', caveat: 'growth_bottleneck_or_structure_also_move_these_statistics' };
    if (S === 0) return { ...base, tajimaD: null, fuLiDstar: null, fuLiFstar: null, R2: null, fuFs: null, statisticsReason: 'no_segregating_sites' };
    const an = harmonic(n), bn = harmonic(n, 2), an1 = an + 1 / n;
    const b1 = (n + 1) / (3 * (n - 1)), b2 = 2 * (n * n + n + 3) / (9 * n * (n - 1));
    const c1 = b1 - 1 / an, c2 = b2 - (n + 2) / (an * n) + bn / (an * an);
    const e1 = c1 / an, e2 = c2 / (an * an + bn);
    const tajimaD = (k - S / an) / Math.sqrt(e1 * S + e2 * S * (S - 1));
    const cn = 2 * (n * an - 2 * (n - 1)) / ((n - 1) * (n - 2));
    const dn = cn + (n - 2) / (n - 1) ** 2 + 2 / (n - 1) * (1.5 - (2 * an1 - 3) / (n - 2) - 1 / n);
    const vD = ((n / (n - 1)) ** 2 * bn + an * an * dn - 2 * n * an * (an + 1) / (n - 1) ** 2) / (an * an + bn);
    const uD = n / (n - 1) * (an - n / (n - 1)) - vD;
    const vF = ((2 * n ** 3 + 110 * n * n - 255 * n + 153) / (9 * n * n * (n - 1)) + 2 * (n - 1) * an / (n * n) - 8 * bn / n) / (an * an + bn);
    const uF = ((4 * n * n + 19 * n + 3 - 12 * (n + 1) * an1) / (3 * n * (n - 1))) / an - vF;
    const dD = uD * eta + vD * eta * eta, dF = uF * eta + vF * eta * eta;
    const fuLiDstar = dD > 0 ? (n / (n - 1) * eta - an * es) / Math.sqrt(dD) : null;
    const fuLiFstar = dF > 0 ? (k - (n - 1) / n * es) / Math.sqrt(dF) : null;
    let ss = 0; for (const u of U) ss += (u - k / 2) ** 2;
    const R2 = Math.sqrt(ss / n) / S;
    // Fu's Fs costs n^2 steps (Stirling numbers): above 5000 sequences it is left out (fuFsReason too_many_sequences_for_fs)
    const fs = n > 5000 ? null : fuFs(n, r.haplotypes, k);
    return { ...base, tajimaD, fuLiDstar, fuLiFstar, R2, fuFs: fs, ...(fs === null ? { fuFsReason: n > 5000 ? 'too_many_sequences_for_fs' : 'every_sequence_one_haplotype_or_s_prime_is_1' } : {}) };
  }
  return { sequenceDiversity, neutralityTests };
}
