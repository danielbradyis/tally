// Tally engine, results: richness estimators, Hill numbers and sample coverage (catalogue row 18.3, beside the
// bias-corrected Chao1 of ./diversity.mjs). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published formulas:
//   Chao (1987) Biometrics 43:783-791, and the EstimateS 9 manual equations 5 to 7 and 13 (Chao1, its variance, log-normal interval)
//   Chao and Lee (1992) JASA 87:210-217 (ACE, rare threshold 10); Lee and Chao (1994) Biometrics 50:88-97 (ICE)
//   Burnham and Overton (1978, 1979) jackknife, first and second order, in the abundance form of Chiu et al. (2014)
//   Biometrics 70:671-682 (n individuals in place of T sampling units) and the incidence form
//   Chao et al. (2014) Ecol Monogr 84:45-67 and Chao, Wang and Jost (2013) Methods Ecol Evol 4:1091-1100 (asymptotic Hill numbers)
//   Chao and Jost (2012) Ecology 93:2533-2547 (improved Good-Turing sample coverage)
//
//   createRichness().richness(input, { level, rareThreshold })
// input (abundance): { counts: [one whole-number count per species] } or { counts: [[site 1], [site 2], ...], sites };
// input (incidence): { incidence: [[0/1 per species] per sampling unit] } (one assemblage).
// Per site (abundance):
//   chao1               S + F1^2 / (2 F2) (Chao 1987), F2 > 0 only (else null, reason no_doubletons); variance EstimateS eq. 5
//   chao1BiasCorrected  S + F1 (F1 - 1) / (2 (F2 + 1)); variance EstimateS eq. 6 (F2 > 0) or 7 (F2 = 0)
//   each with interval: log-normal, S + T / K to S + T K, T = estimate - S, K = exp(z sqrt(ln(1 + var / T^2)))
//     (EstimateS eq. 13); with no singletons T = 0 and the interval is not given (null, reason no_singletons)
//   ace                 S_abund + S_rare / C + F1 / C gamma^2, rare = counts <= rareThreshold (default 10)
//   jackknife1, 2       S + F1 (n - 1) / n;  S + F1 (2n - 3) / n - F2 (n - 2)^2 / (n (n - 1))
//   hill.observed       q = 0: S; q = 1: exp(H); q = 2: 1 / sum p^2
//   hill.asymptotic     q = 0: S + (n - 1)/n F1^2/(2 F2) (F2 = 0: (n - 1)/n F1 (F1 - 1)/2), as Chao et al. 2014;
//                       q = 1: exp of the Chao, Wang and Jost (2013) entropy estimator; q = 2: 1 / sum X(X - 1)/(n(n - 1))
//   coverage            1 - F1/n [(n - 1) F1 / ((n - 1) F1 + 2 F2)] (F2 = 0: F1 - 1 in place of F1 inside, with 2 for 2 F2)
// Incidence (T units, Q_k species found in exactly k units): chao2 S + (T-1)/T Q1^2/(2 Q2); chao2BiasCorrected
// S + (T-1)/T Q1 (Q1 - 1)/(2 (Q2 + 1)); ice (infrequent: in <= rareThreshold units); jackknife1 S + Q1 (T-1)/T;
// jackknife2 S + Q1 (2T-3)/T - Q2 (T-2)^2/(T(T-1)).
// Chao1 and Chao2 are lower bounds of richness (label lower_bound). Not built: the iNEXT rarefaction and extrapolation
// curve with seeded bootstrap intervals (`notGiven`).
// Refusals { ok: false, analysis: 'richness_estimators', reason }: input_missing, row_not_a_list, missing_values,
// values_not_numbers, negative_value, counts_not_whole_numbers, values_too_large, too_large (more than 1e7 individuals at a
// site, 1e5 species or 2e6 cells), sites_length_differs, bad_name, incidence_not_0_or_1, too_few_units (incidence, fewer
// than 2), bad_level, bad_rare_threshold.
import { refuse, isList, plain } from './sbkit.mjs';
import { readMatrix, readNames } from './ecokit.mjs';

const ID = 'richness_estimators';
const MAX_N = 1e7, MAX_SPECIES = 1e5;

function lognormalInterval(S, est, v, z) {
  const T = est - S;
  if (!(T > 0)) return { interval: null, intervalReason: 'no_singletons' };
  const K = Math.exp(z * Math.sqrt(Math.log(1 + v / (T * T))));
  return { interval: [S + T / K, S + T * K] };
}
// Chao, Wang and Jost (2013) Shannon entropy estimator (natural logs) from whole-number counts
function entropyCWJ(c, n, f1, f2) {
  const xs = [...new Set(c)].sort((a, b) => a - b), Hx = new Map();
  let h = 0, k = 1;
  for (const x of xs) { for (; k < x; k++) h += 1 / k; Hx.set(x, h); }   // Hx(x) = sum_{k < x} 1/k
  for (; k < n; k++) h += 1 / k;                                       // h = sum_{k < n} 1/k
  let H = 0;
  for (const x of c) if (x <= n - 1) H += x / n * (h - Hx.get(x));
  const A = f2 > 0 ? 2 * f2 / ((n - 1) * f1 + 2 * f2) : f1 > 0 ? 2 / ((n - 1) * (f1 - 1) + 2) : 1;
  if (f1 > 0 && A < 1) {
    // f1/n (1-A)^(1-n) (-ln A - sum_{r=1}^{n-1} (1-A)^r / r) = f1/n sum_{r >= n} (1-A)^(r-n+1) / r
    let tail = 0;
    if (A * n >= 1) { let t = 1 - A; for (let r = n; ; r++) { const term = t / r; tail += term; if (term < 1e-17 * tail) break; t *= 1 - A; } }
    else { let s = 0, t = 1; for (let r = 1; r < n; r++) { t *= 1 - A; s += t / r; } tail = Math.exp((1 - n) * Math.log1p(-A)) * (-Math.log(A) - s); }
    H += f1 / n * tail;
  }
  return H;
}

function abundance(name, c0, z, rare) {
  const c = c0.filter(v => v > 0), S = c.length, F = k => { let s = 0; for (const v of c) if (v === k) s++; return s; };
  let n = 0; for (const v of c) n += v;
  if (!(n > 0)) return { name, individuals: 0, observed: 0, reason: 'no_individuals' };
  const f1 = F(1), f2 = F(2), out = { name, individuals: n, observed: S, singletons: f1, doubletons: f2 };
  // Chao1, classic
  if (f2 > 0) {
    const r = f1 / f2, est = S + f1 * f1 / (2 * f2), v = f2 * (r * r / 2 + r ** 3 + r ** 4 / 4);
    out.chao1 = { estimate: est, variance: v, se: Math.sqrt(v), ...lognormalInterval(S, est, v, z), label: 'lower_bound' };
  } else out.chao1 = { estimate: null, reason: 'no_doubletons', label: 'lower_bound' };
  {
    const est = S + f1 * (f1 - 1) / (2 * (f2 + 1));
    const v = f2 > 0 ? f1 * (f1 - 1) / (2 * (f2 + 1)) + f1 * (2 * f1 - 1) ** 2 / (4 * (f2 + 1) ** 2) + f1 * f1 * f2 * (f1 - 1) ** 2 / (4 * (f2 + 1) ** 4)
      : Math.max(0, f1 * (f1 - 1) / 2 + f1 * (2 * f1 - 1) ** 2 / 4 - f1 ** 4 / (4 * est));
    out.chao1BiasCorrected = { estimate: est, variance: v, se: Math.sqrt(v), ...lognormalInterval(S, est, v, z), label: 'lower_bound' };
  }
  // ACE
  {
    let sRare = 0, nRare = 0, sAb = 0, sum = 0;
    for (const v of c) if (v <= rare) { sRare++; nRare += v; sum += v * (v - 1); } else sAb++;
    const C = nRare > 0 ? 1 - f1 / nRare : 0;
    if (sRare === 0) out.ace = { estimate: S, rareThreshold: rare, coverageRare: null, gammaSquared: null };
    else if (!(C > 0) || nRare < 2) out.ace = { estimate: null, reason: 'every_rare_species_a_singleton', rareThreshold: rare };
    else {
      const g2 = Math.max(sRare / C * sum / (nRare * (nRare - 1)) - 1, 0);
      out.ace = { estimate: sAb + sRare / C + f1 / C * g2, rareThreshold: rare, coverageRare: C, gammaSquared: g2 };
    }
  }
  out.jackknife1 = S + f1 * (n - 1) / n;
  out.jackknife2 = n > 1 ? S + f1 * (2 * n - 3) / n - f2 * (n - 2) ** 2 / (n * (n - 1)) : null;
  // Hill numbers
  let H = 0, d = 0, dd = 0;
  for (const v of c) { const p = v / n; H -= p * Math.log(p); d += p * p; dd += v * (v - 1); }
  const q0a = S + (n - 1) / n * (f2 > 0 ? f1 * f1 / (2 * f2) : f1 * (f1 - 1) / 2);
  out.hill = { observed: { q0: S, q1: Math.exp(H), q2: 1 / d },
    asymptotic: { q0: q0a, q1: n > 1 ? Math.exp(entropyCWJ(c, n, f1, f2)) : null, q2: dd > 0 ? n * (n - 1) / dd : null,
      ...(dd > 0 ? {} : { q2Reason: 'every_species_seen_once' }) } };
  const fi = f2 > 0 ? f1 : f1 - 1, den = (n - 1) * fi + 2 * (f2 > 0 ? f2 : 1);
  out.coverage = f1 === 0 ? 1 : n > 1 && den > 0 ? 1 - f1 / n * ((n - 1) * fi / den) : null;
  return out;
}

function incidence(Y, rare) {
  const T = Y.length, p = Y[0].length, inc = new Array(p).fill(0);
  for (const r of Y) for (let j = 0; j < p; j++) inc[j] += r[j];
  const Q = k => inc.filter(v => v === k).length, S = inc.filter(v => v > 0).length, q1 = Q(1), q2 = Q(2), a = (T - 1) / T;
  const out = { units: T, observed: S, uniques: q1, duplicates: q2,
    chao2: q2 > 0 ? { estimate: S + a * q1 * q1 / (2 * q2), label: 'lower_bound' } : { estimate: null, reason: 'no_duplicates', label: 'lower_bound' },
    chao2BiasCorrected: { estimate: S + a * q1 * (q1 - 1) / (2 * (q2 + 1)), label: 'lower_bound' },
    jackknife1: S + q1 * a, jackknife2: T > 1 ? S + q1 * (2 * T - 3) / T - q2 * (T - 2) ** 2 / (T * (T - 1)) : null };
  let sInf = 0, nInf = 0, sum = 0, sFreq = 0;
  const infr = new Array(p).fill(false);
  for (let j = 0; j < p; j++) { const v = inc[j]; if (v === 0) continue; if (v <= rare) { infr[j] = true; sInf++; nInf += v; sum += v * (v - 1); } else sFreq++; }
  const tInf = Y.filter(r => r.some((v, j) => v > 0 && infr[j])).length, C = nInf > 0 ? 1 - q1 / nInf : 0;
  if (sInf === 0) out.ice = { estimate: S, rareThreshold: rare, coverageInfrequent: null, gammaSquared: null };
  else if (!(C > 0) || tInf < 2) out.ice = { estimate: null, reason: 'every_infrequent_species_a_unique', rareThreshold: rare };
  else {
    const g2 = Math.max(sInf / C * tInf / (tInf - 1) * sum / (nInf * nInf) - 1, 0);
    out.ice = { estimate: sFreq + sInf / C + q1 / C * g2, rareThreshold: rare, coverageInfrequent: C, gammaSquared: g2, unitsWithInfrequent: tInf };
  }
  return out;
}

export function createRichness({ dist }) {
  function richness(input, options = {}) {
    const q = plain(input) ? input : isList(input) ? { counts: input } : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const rare = o.rareThreshold === undefined ? 10 : o.rareThreshold;
    if (!(Number.isInteger(rare) && rare >= 1 && rare <= 1000)) return refuse(ID, 'bad_rare_threshold');
    const z = -dist.normInv((1 - level) / 2);
    const base = { ok: true, analysis: ID, level, rareThreshold: rare, notGiven: ['inext_rarefaction_extrapolation_curve', 'bootstrap_intervals_for_hill_numbers'] };
    if (q.incidence !== undefined) {
      const m = readMatrix(ID, q, { field: 'incidence', minRows: 2, whole: true });
      if (m.ok === false) return m.reason === 'too_few_rows' ? refuse(ID, 'too_few_units') : m;
      if (m.X.some(r => r.some(v => v !== 0 && v !== 1))) return refuse(ID, 'incidence_not_0_or_1');
      if (m.X[0].length > MAX_SPECIES) return refuse(ID, 'too_large');
      return { ...base, data: 'incidence', incidence: incidence(m.X, rare) };
    }
    if (q.counts === undefined) return refuse(ID, 'input_missing');
    const rows = isList(q.counts) && Array.from(q.counts).some(isList) ? q.counts : [q.counts];
    const m = readMatrix(ID, { matrix: rows }, { whole: true, ragged: true });
    if (m.ok === false) return m;
    const nm = readNames(ID, q.sites, m.X.length, 'site', 'sites'); if (nm.ok === false) return nm;
    // caps per site and in total (the asymptotic q = 1 estimate costs about the number of individuals; code review of batch 7)
    if (m.X.length > 1e4) return refuse(ID, 'too_large', { sites: m.X.length, max: 1e4 });
    let all = 0;
    for (const r of m.X) { let n = 0; for (const v of r) n += v; all += n; if (n > MAX_N || r.length > MAX_SPECIES || all > MAX_N) return refuse(ID, 'too_large'); }
    const sites = m.X.map((r, i) => abundance(nm.names[i], r, z, rare));
    return { ...base, data: 'abundance', sites, warnings: sites.some(s => s.reason) ? ['site_has_no_individuals'] : [] };
  }
  return { richness };
}
