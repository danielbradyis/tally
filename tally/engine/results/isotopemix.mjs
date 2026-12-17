// Tally engine, results: stable-isotope mixing by linear mass balance (catalogue row 18.13, part; statistics batch 13,
// 8 Dec 2026). Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   isotopeMixing({ isotopes, sources, mixtures, tef }, {})
//
// isotopes: names (n of them, 1 to 10). sources: [{ name, values: n source means (delta values, per mil), group,
// concentrations: n elemental concentrations (optional, all sources or none), tef: n trophic enrichment factors (optional) }].
// mixtures: rows of n values (one per consumer or sample). tef: n factors added to every source (not with per-source tef).
//
// The n + 1 source rule (Phillips et al. 2014, Can J Zool 92: 823-835): with n isotopes exactly n + 1 sources have one
// solution. More sources must be grouped a priori (each source's `group`; a group's values, tef and concentrations are the
// plain means of its sources, Phillips et al. 2005); then there must be exactly n + 1 groups. Fewer are refused.
// Mass balance (Phillips 2001): for each isotope j, sum_i f_i (delta_ij + tef_ij) = delta_mix,j, and sum_i f_i = 1; solved
// exactly. With concentrations (Phillips and Koch 2002, Oecologia 130: 114-125): delta_mix,j = sum f_i C_ij d_ij / sum f_i C_ij,
// that is sum_i f_i C_ij (d_ij - delta_mix,j) = 0, a linear system in the assimilated-biomass fractions f; the share of
// element j from source i, f_i C_ij / sum_k f_k C_kj, is returned beside it.
// Point-in-polygon check before reading the fractions: the mixture lies inside the source polygon (the simplex of the n + 1
// corrected sources, in the concentration-weighted case its mass-balance equivalent) exactly when every fraction is in
// [0, 1]; a mixture outside is flagged (mixture_outside_source_polygon), and its fractions are given unclipped, since they
// mean a source is missing or the enrichment factors are wrong. A full Bayesian mixing model (MixSIAR, posterior and
// correlations of the fractions) is not built.
//
// Refusals: isotopes_missing, bad_isotopes, duplicate_isotopes, sources_missing, bad_source, duplicate_source_names,
// bad_group, needs_n_plus_1_sources, mixtures_missing, bad_mixture, bad_tef, tef_given_twice, bad_concentrations,
// sources_collinear, too_large.
import { refuse, plain, isList, fin } from './sbkit.mjs';

const MAX_ISO = 10, MAX_SOURCES = 200, MAX_MIX = 1e5, MAX_ABS = 1e6;

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  let scale = 0; for (const r of A) for (const v of r) scale = Math.max(scale, Math.abs(v));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-12 * scale)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}
const numList = (v, n) => isList(v) && v.length === n && Array.from(v).every(x => fin(x) && Math.abs(x) <= MAX_ABS);
const okName = s => typeof s === 'string' && s.length > 0 && s.length <= 200 && s !== '__proto__';

export function isotopeMixing(input, options = {}) {
  const id = 'isotope_mixing', q = plain(input) ? input : {};
  void options;
  if (!isList(q.isotopes) || q.isotopes.length < 1) return refuse(id, 'isotopes_missing');
  const n = q.isotopes.length;
  if (n > MAX_ISO) return refuse(id, 'too_large', { isotopes: n, max: MAX_ISO });
  if (!Array.from(q.isotopes).every(okName)) return refuse(id, 'bad_isotopes');
  if (new Set(q.isotopes).size !== n) return refuse(id, 'duplicate_isotopes');
  if (!isList(q.sources) || q.sources.length < 2) return refuse(id, 'sources_missing');
  if (q.sources.length > MAX_SOURCES) return refuse(id, 'too_large', { sources: q.sources.length, max: MAX_SOURCES });
  const S = Array.from(q.sources), names = new Set();
  const hasConc = S.some(s => plain(s) && s.concentrations !== undefined), hasTef = S.some(s => plain(s) && s.tef !== undefined);
  if (q.tef !== undefined && hasTef) return refuse(id, 'tef_given_twice');
  if (q.tef !== undefined && !numList(q.tef, n)) return refuse(id, 'bad_tef', { needed: n });
  const groups = new Map();   // group name -> { values, tef, conc, members }
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    if (!plain(s) || !okName(s.name)) return refuse(id, 'bad_source', { source: i + 1 });
    if (names.has(s.name)) return refuse(id, 'duplicate_source_names', { name: s.name });
    names.add(s.name);
    if (!numList(s.values, n)) return refuse(id, 'bad_source', { source: i + 1, needed: n });
    if (hasConc && !(numList(s.concentrations, n) && Array.from(s.concentrations).every(c => c > 0))) return refuse(id, 'bad_concentrations', { source: i + 1 });
    if (hasTef && !numList(s.tef, n)) return refuse(id, 'bad_tef', { source: i + 1 });
    if (s.group !== undefined && !okName(s.group)) return refuse(id, 'bad_group', { source: i + 1 });
    const g = s.group === undefined ? s.name : s.group;
    if (!groups.has(g)) groups.set(g, { members: [] });
    groups.get(g).members.push(s);
  }
  const G = [...groups.entries()].map(([name, { members }]) => {
    const avg = f => Array.from({ length: n }, (_, j) => members.reduce((a, s) => a + f(s)[j], 0) / members.length);
    return { name, members: members.map(s => s.name), values: avg(s => s.values), tef: hasTef ? avg(s => s.tef) : q.tef !== undefined ? Array.from(q.tef) : new Array(n).fill(0),
      conc: hasConc ? avg(s => s.concentrations) : null };
  });
  if (G.length !== n + 1) return refuse(id, 'needs_n_plus_1_sources', { isotopes: n, sourcesOrGroups: G.length, needed: n + 1 });
  if (!isList(q.mixtures) || q.mixtures.length < 1) return refuse(id, 'mixtures_missing');
  if (q.mixtures.length > MAX_MIX) return refuse(id, 'too_large', { mixtures: q.mixtures.length, max: MAX_MIX });
  const k = n + 1, D = G.map(g => g.values.map((v, j) => v + g.tef[j]));
  // collinear sources: the plain mass-balance matrix is singular
  const base = [...Array.from({ length: n }, (_, j) => D.map(d => d[j])), new Array(k).fill(1)];
  if (!solve(base, [...new Array(n).fill(0), 1])) return refuse(id, 'sources_collinear');
  const results = [];
  let outside = 0;
  for (let r = 0; r < q.mixtures.length; r++) {
    const mx = q.mixtures[r];
    if (!numList(mx, n)) return refuse(id, 'bad_mixture', { row: r + 1, needed: n });
    let A, b;
    if (hasConc) { A = [...Array.from({ length: n }, (_, j) => G.map((g, i) => g.conc[j] * (D[i][j] - mx[j]))), new Array(k).fill(1)]; b = [...new Array(n).fill(0), 1]; }
    else { A = base; b = [...Array.from(mx), 1]; }
    const f = solve(A, b);
    if (!f) return refuse(id, 'sources_collinear', { row: r + 1 });
    const inside = f.every(v => v >= -1e-12 && v <= 1 + 1e-12);
    if (!inside) outside++;
    const row = { fractions: f, inside };
    if (hasConc) row.elementShares = q.isotopes.map((_, j) => { const t = f.reduce((a, v, i) => a + v * G[i].conc[j], 0); return f.map((v, i) => v * G[i].conc[j] / t); });
    results.push(row);
  }
  return {
    method: hasConc ? 'concentration_weighted_mass_balance' : 'linear_mass_balance', isotopes: Array.from(q.isotopes),
    sources: G.map(g => ({ name: g.name, members: g.members, values: g.values, tef: g.tef, ...(hasConc ? { concentrations: g.conc } : {}) })),
    mixtures: results, warnings: outside ? ['mixture_outside_source_polygon'] : [], mixturesOutside: outside,
    notBuilt: ['bayesian_mixing_model_posterior'],
  };
}
