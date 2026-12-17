// Tally engine, results: ANOSIM, SIMPER and indicator species (catalogue row 18.6). MIT, Copyright (c) 2026 Daniel Brady.
// Clean-room, from the published formulas: Clarke (1993) Aust J Ecol 18:117-143 (ANOSIM R and SIMPER); Dufrene and
// Legendre (1997) Ecol Monogr 67:345-366 (IndVal). The catalogue's labels go with every result: ANOSIM responds to
// differences in dispersion more than any other test (Anderson and Walsh 2013), so a low P is not evidence of a shift in
// location; SIMPER's attribution to taxa is confounded by their variance (Warton et al. 2012). Both are given only on
// request or as a sensitivity analysis beside PERMANOVA or a model-based method.
//
//   createCommunity().anosim({ matrix | distances, groups }, { distance, seed, permutations, permutationMatrix })
//   createCommunity().simper({ matrix, groups, species })
//   createCommunity().indicatorSpecies({ matrix, groups, species }, { seed, permutations, permutationMatrix })
// anosim: dissimilarities ranked (midranks for ties); R = (mean between-group rank - mean within-group rank) / (M / 2),
//   M = n (n - 1) / 2. P = (permuted R >= observed R, + 1) / (permutations + 1), group labels permuted (object i takes the
//   label of object perm[i]). distance: 'bray_curtis' (default), 'jaccard' (presence), 'euclidean', or given distances.
// simper: per pair of groups, for every between-group pair of sites (i, j) and species k: d_ijk = |x_ik - x_jk| /
//   sum_k (x_ik + x_jk); per species the mean (its average contribution to the Bray-Curtis dissimilarity), SD (n - 1),
//   mean / SD, mean amount in each group, share of the average dissimilarity and the running total, largest first.
// indicatorSpecies: per species and group, A = mean amount in the group / sum of the group means, B = share of the group's
//   sites where the species is present, IndVal = 100 A B; the group with the largest IndVal is the species' group, and P is
//   the share of permutations whose largest IndVal is at least the observed one (+ 1 over + 1).
// Permutations: options.seed (required, whole number 0 to 2^32 - 1) and options.permutations (default 9999, at most 99999),
// or options.permutationMatrix (a list of rearrangements of 0..n-1) for an exact repeat.
// Refusals { ok: false, analysis, reason }: matrix_missing (or distances), row_not_a_list, rows_differ_in_length,
// missing_values, values_not_numbers, negative_value, values_too_large, groups_missing, groups_length_differs, group_missing,
// bad_group, bad_name, fewer_than_two_groups, no_within_group_pairs, site_has_no_species, bad_distance, bad_distances (not
// square, symmetric, finite, not negative, zero diagonal), seed_needed, bad_seed, bad_permutations, bad_permutation_matrix,
// too_large (anosim more than 1000 objects or permutations x pairs above 2e8; simper pairs x species above 5e7; indicator
// permutations x cells above 2e8), too_few_rows.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { readMatrix, readGroups, permutationSet, describePerms } from './ecokit.mjs';

const MAX_OBJECTS = 1000;
const LABEL_ANOSIM = ['on_request_or_sensitivity_analysis', 'anosim_responds_to_differences_in_dispersion_more_than_any_other_test'];
const LABEL_SIMPER = ['on_request_or_sensitivity_analysis', 'simper_contributions_confounded_by_species_variance'];

function distancesFrom(id, q, o) {
  if (q.distances !== undefined) {
    const D = q.distances;
    if (!isList(D) || D.length < 3) return refuse(id, 'bad_distances');
    const n = D.length;
    if (n > MAX_OBJECTS) return refuse(id, 'too_large', { objects: n, max: MAX_OBJECTS });
    for (let i = 0; i < n; i++) {
      if (!isList(D[i]) || D[i].length !== n) return refuse(id, 'bad_distances');
      for (let j = 0; j < n; j++) { const v = D[i][j]; if (!fin(v) || v < 0) return refuse(id, 'bad_distances'); }
    }
    for (let i = 0; i < n; i++) { if (D[i][i] !== 0) return refuse(id, 'bad_distances'); for (let j = 0; j < i; j++) if (Math.abs(D[i][j] - D[j][i]) > 1e-12 * (1 + Math.abs(D[i][j]))) return refuse(id, 'bad_distances'); }
    if (o.distance !== undefined) return refuse(id, 'bad_distance');
    return { D: Array.from(D, r => Array.from(r)), n, distance: 'given' };
  }
  const how = o.distance === undefined ? 'bray_curtis' : o.distance;
  if (!['bray_curtis', 'jaccard', 'euclidean'].includes(how)) return refuse(id, 'bad_distance');
  const m = readMatrix(id, q, { minRows: 3 });
  if (m.ok === false) return m;
  const X = m.X, n = X.length, p = X[0].length;
  if (n > MAX_OBJECTS || n * n * p > 5e7) return refuse(id, 'too_large', { objects: n });
  if (how !== 'euclidean') { const e = X.findIndex(r => !r.some(v => v > 0)); if (e >= 0) return refuse(id, 'site_has_no_species', { site: e + 1 }); }
  const D = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    let a = 0, b = 0;
    for (let k = 0; k < p; k++) {
      const x = X[i][k], y = X[j][k];
      if (how === 'bray_curtis') { a += Math.abs(x - y); b += x + y; }
      else if (how === 'jaccard') { const u = x > 0, w = y > 0; if (u !== w) a++; if (u || w) b++; }
      else a += (x - y) * (x - y);
    }
    D[i][j] = D[j][i] = how === 'euclidean' ? Math.sqrt(a) : a / b;
  }
  return { D, n, distance: how };
}

export function createCommunity() {
  function anosim(input, options = {}) {
    const id = 'anosim', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const d = distancesFrom(id, q, o); if (d.ok === false) return d;
    const { D, n } = d, g = readGroups(id, q.groups, n); if (g.ok === false) return g;
    const M = n * (n - 1) / 2, vals = new Float64Array(M), I = new Int32Array(M), J = new Int32Array(M);
    let t = 0;
    for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) { vals[t] = D[i][j]; I[t] = i; J[t] = j; t++; }
    const order = Array.from({ length: M }, (_, k) => k).sort((a, b) => vals[a] - vals[b]), rk = new Float64Array(M);
    for (let s = 0; s < M;) { let e = s; while (e + 1 < M && vals[order[e + 1]] === vals[order[s]]) e++; for (let k = s; k <= e; k++) rk[order[k]] = (s + e) / 2 + 1; s = e + 1; }
    let total = 0; for (let k = 0; k < M; k++) total += rk[k];
    const stat = lab => {
      let sw = 0, nw = 0;
      for (let k = 0; k < M; k++) if (lab[I[k]] === lab[J[k]]) { sw += rk[k]; nw++; }
      if (nw === 0 || nw === M) return null;
      return ((total - sw) / (M - nw) - sw / nw) / (M / 2);
    };
    const R = stat(g.code);
    if (R === null) return refuse(id, 'no_within_group_pairs');
    const ps = permutationSet(id, o, n, M + n); if (ps.ok === false) return ps;
    const lab = new Int32Array(n), tol = 1e-12 * Math.max(1, Math.abs(R));
    let hits = 0;
    for (let b = 0; b < ps.count; b++) { const p = ps.next(); for (let i = 0; i < n; i++) lab[i] = g.code[p[i]]; const r = stat(lab); if (r !== null && r >= R - tol) hits++; }
    return { ok: true, analysis: id, labels: LABEL_ANOSIM, statistic: 'R', r: R, p: (hits + 1) / (ps.count + 1), ...describePerms(ps),
      n, groups: g.levels.map((name, k) => ({ name, n: g.sizes[k] })), distance: d.distance, ties: 'midrank',
      warnings: ['anosim_responds_to_differences_in_dispersion_more_than_any_other_test'] };
  }

  function simper(input) {
    const id = 'simper', q = plain(input) ? input : {};
    const m = readMatrix(id, q, { minRows: 2 }); if (m.ok === false) return m;
    const { X, species } = m, n = X.length, p = X[0].length, g = readGroups(id, q.groups, n); if (g.ok === false) return g;
    const e = X.findIndex(r => !r.some(v => v > 0)); if (e >= 0) return refuse(id, 'site_has_no_species', { site: e + 1 });
    if (g.levels.length > 100) return refuse(id, 'too_many_groups', { max: 100 });   // at most 4950 group pairs (code review of batch 7)
    const idx = g.levels.map(() => []);
    for (let i = 0; i < n; i++) idx[g.code[i]].push(i);
    // work: site pairs x species, plus each group pair's species table and sort
    let work = 0;
    for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) work += idx[a].length * idx[b].length * p + 20 * p;
    if (work > 5e7) return refuse(id, 'too_large', { work, max: 5e7 });
    const tot = X.map(r => r.reduce((s, v) => s + v, 0)), comparisons = [];
    for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) {
      const s1 = new Float64Array(p), s2 = new Float64Array(p); let np = 0;
      for (const i of idx[a]) for (const j of idx[b]) {
        const den = tot[i] + tot[j]; np++;
        for (let k = 0; k < p; k++) { const v = Math.abs(X[i][k] - X[j][k]) / den; s1[k] += v; s2[k] += v * v; }
      }
      const avg = Array.from(s1, v => v / np), overall = avg.reduce((s, v) => s + v, 0);
      const mean = (rows, k) => rows.reduce((s, i) => s + X[i][k], 0) / rows.length;
      const rows = species.map((name, k) => {
        const sdv = np > 1 ? Math.sqrt(Math.max(0, (s2[k] - np * avg[k] * avg[k]) / (np - 1))) : null;
        return { species: name, average: avg[k], sd: sdv, ratio: sdv > 0 ? avg[k] / sdv : null, meanA: mean(idx[a], k), meanB: mean(idx[b], k), share: overall > 0 ? avg[k] / overall : null };
      }).sort((x, y) => y.average - x.average);
      let c = 0; for (const r of rows) { if (r.share === null) { r.cumulative = null; continue; } c += r.share; r.cumulative = c; }
      comparisons.push({ groupA: g.levels[a], groupB: g.levels[b], pairs: np, averageDissimilarity: overall, species: rows });
    }
    return { ok: true, analysis: id, labels: LABEL_SIMPER, distance: 'bray_curtis', comparisons, warnings: ['simper_contributions_confounded_by_species_variance'] };
  }

  function indicatorSpecies(input, options = {}) {
    const id = 'indicator_species', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const m = readMatrix(id, q, { minRows: 3 }); if (m.ok === false) return m;
    const { X, species } = m, n = X.length, p = X[0].length, g = readGroups(id, q.groups, n); if (g.ok === false) return g;
    const K = g.levels.length;
    if (K > 200) return refuse(id, 'too_many_groups', { max: 200 });
    // work of one permutation: reading every cell, then every species in every group (code review of batch 7)
    const ps = permutationSet(id, o, n, n * p + 2 * K * p, 6e8); if (ps.ok === false) return ps;
    const sum = new Float64Array(K * p), pres = new Float64Array(K * p), size = new Float64Array(K);
    const indval = (lab, keepAll) => {   // largest IndVal per species (and the full table when keepAll)
      sum.fill(0); pres.fill(0); size.fill(0);
      for (let i = 0; i < n; i++) { const k = lab[i], r = X[i]; size[k]++; for (let j = 0; j < p; j++) { const v = r[j]; if (v > 0) { sum[k * p + j] += v; pres[k * p + j]++; } } }
      const best = new Float64Array(p), arg = new Int32Array(p), table = keepAll ? [] : null;
      for (let j = 0; j < p; j++) {
        let tm = 0; for (let k = 0; k < K; k++) tm += sum[k * p + j] / size[k];
        best[j] = -1; arg[j] = -1;
        if (!(tm > 0)) { if (keepAll) table.push(null); continue; }
        const row = keepAll ? [] : null;
        for (let k = 0; k < K; k++) {
          const A = sum[k * p + j] / size[k] / tm, B = pres[k * p + j] / size[k], v = 100 * A * B;
          if (keepAll) row.push({ group: g.levels[k], a: A, b: B, indval: v });
          if (v > best[j]) { best[j] = v; arg[j] = k; }
        }
        if (keepAll) table.push(row);
      }
      return { best, arg, table };
    };
    const obs = indval(g.code, true), hits = new Float64Array(p), lab = new Int32Array(n);
    for (let b = 0; b < ps.count; b++) {
      const pm = ps.next(); for (let i = 0; i < n; i++) lab[i] = g.code[pm[i]];
      const r = indval(lab, false);
      for (let j = 0; j < p; j++) if (obs.best[j] >= 0 && r.best[j] >= obs.best[j] - 1e-12 * Math.max(1, obs.best[j])) hits[j]++;
    }
    const rows = species.map((name, j) => (obs.arg[j] < 0 ? { species: name, group: null, indval: null, p: null, reason: 'species_absent_everywhere' }
      : { species: name, group: g.levels[obs.arg[j]], indval: obs.best[j], a: obs.table[j][obs.arg[j]].a, b: obs.table[j][obs.arg[j]].b,
        p: (hits[j] + 1) / (ps.count + 1), byGroup: obs.table[j] }));
    return { ok: true, analysis: id, method: 'dufrene_legendre_1997_indval', scale: 'percent', ...describePerms(ps),
      groups: g.levels.map((name, k) => ({ name, n: g.sizes[k] })), species: rows,
      warnings: ['p_values_not_adjusted_for_the_number_of_species'] };
  }
  return { anosim, simper, indicatorSpecies };
}
