// Tally engine, results (diversity): diversity of the species counted at a site, and rarefied richness.
// Batch 5 (25 Nov 2026), catalogue row 18.2. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published
// formulas named beside each part; every number is tested against R vegan 2.7.8 and scikit-bio 0.7.4 output
// (numbers only; vegan is GPL and its code was never read) in test/diversity.test.mjs.
//
//   const D = await load();
//   D.diversity(input, { base })          richness, Shannon, Simpson, inverse Simpson, evenness, Chao1 per site
//   D.rarefaction(input, { sample })      expected richness in a random subsample of `sample` individuals, with its SE
//
// input: one site as a list of counts or { counts: [...] }; several sites as a list of lists, { counts: [[...], ...],
// sites: [names] } or [{ name, counts }] ('values' is read as 'counts'). One count per species; a 0 is a species not found.
// Conventions, each named in the result:
//   shannon           H = -sum p ln p, natural log by default (logBase 'e'); options.base 2, 10 or any number > 0 but 1
//   simpson           1 - sum p^2 (Gini-Simpson; simpsonForm '1_minus_sum_p_squared')
//   inverseSimpson    1 / sum p^2
//   simpsonUnbiased   1 - sum n(n - 1) / (N(N - 1)), whole-number counts and N > 1 only (Simpson 1949)
//   evenness          Pielou's J = H / ln S; not defined for one species (null, warning)
//   chao1             S + F1(F1 - 1) / (2(F2 + 1)), the bias-corrected form (Chao 2005; defined without doubletons);
//                     F1, F2 = the number of species counted once and twice; whole-number counts only
//   rarefaction       Hurlbert (1971) E[S_n] = sum_i (1 - C(N - n_i, n) / C(N, n)); SE from the exact variance of
//                     Heck, van Belle and Simberloff (1975)
// Refusals { ok: false, analysis, reason }: counts_missing, no_sites, site_not_a_list, no_species, missing_values (null,
// undefined or NaN: refused, never dropped), counts_not_numbers, negative_count, counts_too_large, site_names_length_differs,
// bad_base, bad_sample, sample_missing_no_site_has_individuals, counts_not_whole_numbers (rarefaction), too_many_species.
// Warnings (in `warnings`, with the sites they concern in `warningSites`): site_has_no_individuals,
// inverse_unbiased_simpson_not_defined_every_species_seen_once,
// evenness_not_defined_for_one_species, counts_not_whole_numbers_so_no_chao1, sample_larger_than_site_total (that
// site's value is null, never the observed richness in its place). Not built: the standard error of Chao1 and ACE
// (the references hold vegan's numbers for both; no published formula was matched to them); the result says so in
// `notGiven: ['chao1_standard_error', 'ace']` and holds no field for either. No result holds NaN or Infinity: a number that is not defined is null.

import { load as loadBoost } from '../distributions/module/tally_dist.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const fin = v => typeof v === 'number' && Number.isFinite(v);
export const MAX_TOTAL = 1e7;       // individuals at one site (rarefaction walks the total once)
export const MAX_SPECIES = 2000;    // species present at one site (rarefaction's SE takes every pair)
const MAX_COUNT = 1e15;

// input -> { sites: [{ name, counts }] } or a refusal.
function readSites(analysis, input) {
  let rows, names;
  if (isList(input)) {
    if (!input.length) return refuse(analysis, 'counts_missing');
    if (input.every(r => r !== null && typeof r === 'object' && !isList(r))) {
      rows = input.map(r => (isList(r.counts) ? r.counts : r.values)); names = input.map((r, i) => (isMissing(r.name) ? 'site ' + (i + 1) : String(r.name)));
    } else if (input.every(isList)) rows = input;
    else if (input.some(r => r !== null && typeof r === 'object')) return refuse(analysis, 'site_not_a_list');
    else rows = [input];
  } else if (input !== null && typeof input === 'object') {
    const c = input.counts !== undefined ? input.counts : input.values;
    if (!isList(c)) return refuse(analysis, 'counts_missing');
    if (!c.length) return refuse(analysis, 'counts_missing');
    rows = c.every(isList) ? c : c.some(r => r !== null && typeof r === 'object') ? null : [c];
    if (!rows) return refuse(analysis, 'site_not_a_list');
    const nm = input.sites !== undefined ? input.sites : input.names;
    if (nm !== undefined && nm !== null) {
      if (!isList(nm) || nm.length !== rows.length) return refuse(analysis, 'site_names_length_differs');
      names = Array.from(nm, (v, i) => (isMissing(v) ? 'site ' + (i + 1) : String(v)));
    }
  } else return refuse(analysis, 'counts_missing');
  if (!rows.length) return refuse(analysis, 'no_sites');
  const sites = [];
  for (let i = 0; i < rows.length; i++) {
    if (!isList(rows[i])) return refuse(analysis, 'site_not_a_list', { site: i + 1 });
    const c = Array.from(rows[i]);
    if (!c.length) return refuse(analysis, 'no_species', { site: i + 1 });
    if (c.some(isMissing)) return refuse(analysis, 'missing_values', { site: i + 1 });
    if (c.some(v => !fin(v))) return refuse(analysis, 'counts_not_numbers', { site: i + 1 });
    if (c.some(v => v < 0)) return refuse(analysis, 'negative_count', { site: i + 1 });
    if (c.some(v => v > MAX_COUNT)) return refuse(analysis, 'counts_too_large', { site: i + 1 });
    sites.push({ name: names ? names[i] : 'site ' + (i + 1), counts: c });
  }
  return { sites };
}
const total = c => { let s = 0; for (const v of c) s += v; return s; };
const whole = c => c.every(Number.isInteger);

// ---------------------------------------------------------------- pure pieces (also used by the tests)
/** Shannon H in natural logs from counts (zeros skipped; 0 for one species). */
export function shannonNats(counts) {
  const N = total(counts); let h = 0;
  for (const v of counts) if (v > 0) { const p = v / N; h -= p * Math.log(p); }
  return h > 0 ? h : 0;
}
/** sum p^2 from counts. */
export function sumSquares(counts) {
  const N = total(counts); let s = 0;
  for (const v of counts) { const p = v / N; s += p * p; }
  return s;
}
/** Bias-corrected Chao1: S + F1(F1 - 1) / (2(F2 + 1)). */
export function chao1BiasCorrected(counts) {
  let S = 0, f1 = 0, f2 = 0;
  for (const v of counts) { if (v > 0) S++; if (v === 1) f1++; if (v === 2) f2++; }
  return { estimate: S + f1 * (f1 - 1) / (2 * (f2 + 1)), singletons: f1, doubletons: f2 };
}
/**
 * Hurlbert's expected richness in n individuals drawn without replacement from whole-number counts, and its
 * standard error (Heck, van Belle and Simberloff 1975). q(k) = C(N - k, n) / C(N, n) = prod_{t < k} (N - n - t) / (N - t)
 * is the chance that a species with k individuals is missed; it is built in one walk over t, so nothing overflows.
 *   E = sum_i (1 - q(n_i));  Var = sum_i q(n_i)(1 - q(n_i)) + 2 sum_{i<j} (q(n_i + n_j) - q(n_i) q(n_j)).
 */
export function hurlbert(counts, n) {
  const c = counts.filter(v => v > 0), N = total(c), S = c.length;
  if (n === N) return { richness: S, se: 0 };
  const need = new Set(c);
  for (let i = 0; i < S; i++) for (let j = 0; j < i; j++) need.add(c[i] + c[j]);
  const ks = [...need].sort((a, b) => a - b), q = new Map();
  let prod = 1, t = 0;
  for (const k of ks) {
    if (k > N - n) { q.set(k, 0); continue; }
    for (; t < k; t++) prod *= (N - n - t) / (N - t);
    q.set(k, prod);
  }
  let E = 0, V = 0;
  for (let i = 0; i < S; i++) {
    const qi = q.get(c[i]);
    E += 1 - qi; V += qi * (1 - qi);
    for (let j = 0; j < i; j++) V += 2 * (q.get(c[i] + c[j]) - qi * q.get(c[j]));
  }
  // rounding leaves about 1e-15 where the variance is exactly 0 (a subsample of one individual): below 1e-14 x S it is 0
  return { richness: E, se: V > 1e-14 * S ? Math.sqrt(V) : 0 };
}

function baseOf(o) {
  const b = o && o.base !== undefined && o.base !== null ? o.base : 'e';
  if (b === 'e' || b === Math.E) return { name: 'e', ln: 1 };
  if (fin(b) && b > 0 && b !== 1) return { name: b, ln: Math.log(b) };
  return null;
}

export function createDiversity() {
  function diversity(input, options) {
    const an = 'diversity', q = readSites(an, input);
    if (q.ok === false) return q;
    const base = baseOf(options);
    if (!base) return refuse(an, 'bad_base');
    const flagged = {}, flag = (w, name) => { (flagged[w] = flagged[w] || []).push(name); };
    const sites = q.sites.map(({ name, counts }) => {
      const N = total(counts), S = counts.filter(v => v > 0).length, isWhole = whole(counts);
      if (!(N > 0)) {
        flag('site_has_no_individuals', name);
        return { name, individuals: 0, richness: 0, shannon: null, simpson: null, inverseSimpson: null, simpsonUnbiased: null, inverseSimpsonUnbiased: null,
          evenness: null, chao1: null, singletons: null, doubletons: null };
      }
      const H = shannonNats(counts), d = sumSquares(counts);
      let unb = null;
      if (isWhole && N > 1) { let s = 0; for (const v of counts) s += v * (v - 1); unb = s / (N * (N - 1)); }
      if (S === 1) flag('evenness_not_defined_for_one_species', name);
      if (!isWhole) flag('counts_not_whole_numbers_so_no_chao1', name);
      if (unb !== null && !(unb > 0)) flag('inverse_unbiased_simpson_not_defined_every_species_seen_once', name);
      const ch = isWhole ? chao1BiasCorrected(counts) : null;
      return {
        name, individuals: N, richness: S, shannon: H / base.ln, simpson: 1 - d, inverseSimpson: 1 / d,
        simpsonUnbiased: unb === null ? null : 1 - unb, inverseSimpsonUnbiased: unb === null || !(unb > 0) ? null : 1 / unb,
        evenness: S > 1 ? H / Math.log(S) : null,
        chao1: ch ? ch.estimate : null, singletons: ch ? ch.singletons : null, doubletons: ch ? ch.doubletons : null,
      };
    });
    return { ok: true, analysis: an, unit: 'site', nSites: sites.length,
      conventions: { logBase: base.name, shannon: 'minus_sum_p_log_p', simpsonForm: '1_minus_sum_p_squared', inverseSimpsonForm: '1_over_sum_p_squared',
        simpsonUnbiasedForm: '1_minus_sum_n_n_minus_1_over_N_N_minus_1', evenness: 'pielou_shannon_over_log_richness', chao1Form: 'bias_corrected' },
      notGiven: ['chao1_standard_error', 'ace'],   // said plainly in the result: these two are not calculated here
      sites, warnings: Object.keys(flagged), warningSites: flagged };
  }

  function rarefaction(input, options) {
    const an = 'rarefaction', q = readSites(an, input);
    if (q.ok === false) return q;
    for (let i = 0; i < q.sites.length; i++) {
      const c = q.sites[i].counts;
      if (!whole(c)) return refuse(an, 'counts_not_whole_numbers', { site: i + 1 });
      if (total(c) > MAX_TOTAL) return refuse(an, 'counts_too_large', { site: i + 1 });
      if (c.filter(v => v > 0).length > MAX_SPECIES) return refuse(an, 'too_many_species', { site: i + 1 });
    }
    const totals = q.sites.map(s => total(s.counts)), positive = totals.filter(t => t > 0);
    const flagged = {}, flag = (w, name) => { if (!(flagged[w] = flagged[w] || []).includes(name)) flagged[w].push(name); };
    let samples = options && options.sample !== undefined && options.sample !== null ? options.sample : null, sampleRule = 'given';
    if (samples === null) {
      if (!positive.length) return refuse(an, 'sample_missing_no_site_has_individuals');
      samples = [Math.min(...positive)]; sampleRule = 'smallest_site_total';
    }
    if (!isList(samples)) samples = [samples];
    samples = Array.from(samples);
    if (!samples.length || samples.some(v => !Number.isInteger(v) || v < 1)) return refuse(an, 'bad_sample');
    const sites = q.sites.map(({ name, counts }, i) => {
      const N = totals[i], S = counts.filter(v => v > 0).length;
      if (!(N > 0)) flag('site_has_no_individuals', name);
      const rarefied = samples.map(n => {
        if (n > N) { if (N > 0) flag('sample_larger_than_site_total', name); return { sample: n, richness: null, se: null }; }
        return { sample: n, ...hurlbert(counts, n) };
      });
      return { name, individuals: N, richness: S, rarefied };
    });
    return { ok: true, analysis: an, unit: 'site', nSites: sites.length, samples, sampleRule,
      conventions: { richness: 'hurlbert_1971_expected_species_in_a_subsample_without_replacement', se: 'heck_van_belle_simberloff_1975_exact_variance_of_subsampling_within_one_site_not_between_sites' },
      // the SE says how much the richness of a random subsample of THIS site varies; it is not the spread between sites
      // or between replicate samples, and gives no n for comparing sites (review 1, experimental units)
      seIsFor: 'subsampling_within_one_site_not_differences_between_sites',
      sites, warnings: Object.keys(flagged), warningSites: flagged };
  }
  return Object.freeze({ diversity, rarefaction });
}

let pending = null;
/** load() -> { diversity, rarefaction }. No WebAssembly is needed; the options are accepted and ignored. */
export function load(options = {}) {
  // Nothing here needs WebAssembly, but distribution bytes that are given and cannot be used fail this part as they
  // fail the others (index.mjs TA-E-9: a load with unusable bytes leaves every id unavailable, none half working).
  if (!pending) pending = (options.distBytes ? loadBoost(options.distBytes) : Promise.resolve()).then(() => createDiversity()).catch(e => { pending = null; throw e; });
  return pending;
}
