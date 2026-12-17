// Tally engine, results: beta diversity (catalogue row 18.4): Jaccard, Sorensen and Bray-Curtis dissimilarity between
// sites, and the Baselga (2010) partition of Sorensen dissimilarity into turnover (Simpson) and nestedness, for every
// pair of sites and for all sites together. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published formulas:
//   Jaccard (1901), Sorensen (1948), Bray and Curtis (1957); Baselga (2010) Global Ecol Biogeogr 19:134-143, eqs 1 to 3 and
//   the multiple-site forms (Baselga 2010, Box 1).
//   createBetaDiversity().betaDiversity({ matrix, sites, species })
// matrix: one row per site, one column per species, counts or amounts (not negative). Presence is a value above 0.
// Pair (a shared species, b only in the first, c only in the second; x, y the amounts):
//   jaccard   (b + c) / (a + b + c)        sorensen  (b + c) / (2a + b + c)        brayCurtis  sum|x - y| / sum(x + y)
//   turnover  (beta_sim) min(b, c) / (a + min(b, c));  nestedness (beta_sne) sorensen - turnover
// All sites (S_i species at site i, S_T in all): a = sum S_i - S_T; B_min = sum over pairs min(b_ij, b_ji), B_max the max;
//   multiSite.sorensen = (B_min + B_max) / (2a + B_min + B_max); turnover = B_min / (a + B_min); nestedness the difference.
// Refusals { ok: false, analysis: 'beta_diversity', reason }: matrix_missing, row_not_a_list, rows_differ_in_length,
// missing_values, values_not_numbers, negative_value, values_too_large, too_few_rows (fewer than 2 sites), site_has_no_species,
// too_large (more than 1000 sites, 2e6 cells, or sites^2 x species above 5e7), sites_length_differs, species_length_differs, bad_name.
import { refuse, plain } from './sbkit.mjs';
import { readMatrix } from './ecokit.mjs';

const ID = 'beta_diversity', MAX_SITES = 1000, MAX_WORK = 5e7;

export function betaMatrices(X) {
  const n = X.length, p = X[0].length, mk = () => Array.from({ length: n }, () => new Array(n).fill(0));
  const J = mk(), S = mk(), BC = mk(), T = mk(), N = mk();
  let aSum = 0, bMin = 0, bMax = 0;
  const rich = X.map(r => r.filter(v => v > 0).length), anywhere = new Array(p).fill(false);
  X.forEach(r => r.forEach((v, k) => { if (v > 0) anywhere[k] = true; }));
  aSum = rich.reduce((s, v) => s + v, 0) - anywhere.filter(Boolean).length;
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    let a = 0, b = 0, c = 0, d = 0, t = 0;
    const x = X[i], y = X[j];
    for (let k = 0; k < p; k++) {
      const u = x[k] > 0, w = y[k] > 0;
      if (u && w) a++; else if (u) b++; else if (w) c++;
      d += Math.abs(x[k] - y[k]); t += x[k] + y[k];
    }
    const mn = Math.min(b, c), sor = (b + c) / (2 * a + b + c), sim = mn / (a + mn);
    J[i][j] = J[j][i] = (b + c) / (a + b + c); S[i][j] = S[j][i] = sor; BC[i][j] = BC[j][i] = d / t;
    T[i][j] = T[j][i] = sim; N[i][j] = N[j][i] = sor - sim;
    bMin += mn; bMax += Math.max(b, c);
  }
  const msor = (bMin + bMax) / (2 * aSum + bMin + bMax), msim = bMin / (aSum + bMin);
  return { jaccard: J, sorensen: S, brayCurtis: BC, turnover: T, nestedness: N,
    multiSite: { sorensen: msor, turnover: msim, nestedness: msor - msim, a: aSum, bMin, bMax } };
}

export function createBetaDiversity() {
  function betaDiversity(input) {
    const q = plain(input) ? input : { matrix: input };
    const m = readMatrix(ID, q, { minRows: 2 });
    if (m.ok === false) return m;
    const n = m.X.length, p = m.X[0].length;
    if (n > MAX_SITES || n * n * p > MAX_WORK) return refuse(ID, 'too_large', { sites: n, species: p });
    const empty = m.X.findIndex(r => !r.some(v => v > 0));
    if (empty >= 0) return refuse(ID, 'site_has_no_species', { site: empty + 1 });
    const r = betaMatrices(m.X);
    return { ok: true, analysis: ID, sites: m.sites, nSites: n, nSpecies: p,
      conventions: { jaccard: 'presence_absence', sorensen: 'presence_absence', brayCurtis: 'abundance', partition: 'baselga_2010_sorensen' },
      ...r };
  }
  return { betaDiversity };
}
