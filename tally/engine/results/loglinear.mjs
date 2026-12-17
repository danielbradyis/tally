// Tally engine, results: hierarchical log-linear models for a contingency table of 2 to 4 factors (catalogue row 8.26).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Bishop, Fienberg and Holland (1975) and Agresti (2013) ch. 9;
// formulas only. The table is turned into one count per cell (every combination of levels, absent ones 0) and fitted as a
// Poisson GLM with the log link through ../glm/glm.mjs (createGlm), the model given by its generating class: each
// generator ('A:B' or 'A*B') brings every term it contains (hierarchy). Goodness of fit against the saturated model:
//   G2 = 2 sum o log(o / e) (the deviance), X2 = sum (o - e)^2 / e, df = cells - estimable parameters, P upper chi-square.
// With `compare`, a likelihood-ratio test of the two nested models: G2(small) - G2(large) on the difference in parameters.
// Reference: test/refs-sb6.json (statsmodels 0.15 GLM Poisson with the same terms).
//   createLogLinear({ glm, dist }).logLinear(input, { model, compare })
// input: { table: nested lists of counts (2 to 4 levels deep), names: factor names (default A, B, C, D) } or
//   { factors: { name: column of levels }, counts: column (optional; left out, each row counts 1) }
// model, compare: lists of generators, such as ['A:B', 'C']; default model: every factor alone (mutual independence).
// Refusals { ok: false, analysis: 'log_linear', reason }: input_missing, bad_table, table_not_rectangular, too_few_factors,
// too_many_factors (above 4), bad_names, bad_factor_name ('__proto__', empty, or holding ':' or '*'), duplicate_factor,
// lengths_differ, missing_values (a blank level), counts_negative, (numbers() reasons), too_few_levels, too_many_levels (above 50
// per factor), no_counts, bad_model, unknown_factor, not_nested, too_large (cells above 2000 or a model too big to fit in about
// 5 s), estimate_at_boundary (an expected count is 0 under the model,
// from a zero margin or a pattern of zero cells, so the fit has no finite estimate), fit_failed.
import { refuse, numbers, plain, isList, fin } from './sbkit.mjs';

const ID = 'log_linear', MAX_ROWS = 1e6, MAX_CELLS = 2000, MAX_LEVELS = 50, MAX_WORK = 1e8;
const badName = s => typeof s !== 'string' || s.trim() === '' || s === '__proto__' || s.includes(':') || s.includes('*');
const levelKey = v => (typeof v === 'number' ? 'n' + v : 's' + v);

// a nested table -> { dims, counts (row-major) } or { reason }
function fromTable(t) {
  const dims = [];
  let v = t;
  while (isList(v)) { if (!v.length) return { reason: 'bad_table' }; dims.push(v.length); v = v[0]; }
  if (dims.length < 2) return { reason: 'too_few_factors' };
  if (dims.length > 4) return { reason: 'too_many_factors' };
  let cells = 1; for (const d of dims) cells *= d;
  if (cells > MAX_CELLS) return { reason: 'too_large' };
  const counts = [];
  const walk = (x, k) => {
    if (k === dims.length) { counts.push(x); return true; }
    if (!isList(x) || x.length !== dims[k]) return false;
    for (let i = 0; i < x.length; i++) if (!walk(x[i], k + 1)) return false;
    return true;
  };
  if (!walk(t, 0)) return { reason: 'table_not_rectangular' };
  return { dims, counts };
}

export function createLogLinear({ glm, dist }) {
  // generators (list of strings) -> sorted list of terms, each a sorted list of factor indexes, or { reason }
  function closure(gens, names) {
    if (!isList(gens) || !gens.length || gens.length > 20) return { reason: 'bad_model' };
    const keys = new Set();
    for (const g of Array.from(gens)) {
      if (typeof g !== 'string') return { reason: 'bad_model' };
      const parts = g.split(/[:*]/).map(s => s.trim());
      const idx = [];
      for (const p of parts) {
        const j = names.indexOf(p);
        if (j < 0) return { reason: 'unknown_factor', factor: p.slice(0, 80) };
        if (idx.includes(j)) return { reason: 'bad_model' };
        idx.push(j);
      }
      idx.sort((a, b) => a - b);
      for (let mask = 1; mask < 1 << idx.length; mask++) keys.add(idx.filter((_, b) => mask & (1 << b)).join(','));
    }
    for (let j = 0; j < names.length; j++) keys.add(String(j));   // every factor's margin is always fitted (cell counts are sampled as a table)
    return { terms: [...keys].map(k => k.split(',').map(Number)).sort((a, b) => a.length - b.length || a.join() .localeCompare(b.join())) };
  }
  function logLinear(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    let names, levels, counts, dims;
    if (q.table !== undefined) {
      const t = fromTable(q.table);
      if (t.reason) return refuse(ID, t.reason);
      dims = t.dims;
      const c = numbers(t.counts);
      if (c.reason) return refuse(ID, c.reason);
      counts = c.values;
      if (q.names === undefined) names = ['A', 'B', 'C', 'D'].slice(0, dims.length);
      else if (!isList(q.names) || q.names.length !== dims.length) return refuse(ID, 'bad_names');
      else names = Array.from(q.names);
      levels = dims.map(d => Array.from({ length: d }, (_, i) => i + 1));
    } else if (q.factors !== undefined) {
      if (!plain(q.factors)) return refuse(ID, 'input_missing');
      names = Object.keys(q.factors);
      if (names.length < 2) return refuse(ID, 'too_few_factors');
      if (names.length > 4) return refuse(ID, 'too_many_factors');
      const cols = names.map(k => q.factors[k]);
      if (!cols.every(isList)) return refuse(ID, 'values_missing');
      const n = cols[0].length;
      if (cols.some(c => c.length !== n)) return refuse(ID, 'lengths_differ');
      if (!n) return refuse(ID, 'no_counts');
      if (n > MAX_ROWS) return refuse(ID, 'too_large');
      let w = null;
      if (q.counts !== undefined) { const c = numbers(q.counts); if (c.reason) return refuse(ID, c.reason, { column: 'counts' }); if (c.values.length !== n) return refuse(ID, 'lengths_differ'); w = c.values; }
      levels = []; const index = [];
      for (const c of cols) {
        const seen = new Map(), lv = [], ix = new Array(n);
        for (let i = 0; i < n; i++) {
          const v = c[i];
          if (!((typeof v === 'string' && v.trim() !== '') || fin(v))) return refuse(ID, 'missing_values', { row: i + 1 });
          const k = levelKey(v);
          let j = seen.get(k);
          if (j === undefined) { j = lv.length; seen.set(k, j); lv.push(v); if (lv.length > MAX_LEVELS) return refuse(ID, 'too_many_levels'); }
          ix[i] = j;
        }
        levels.push(lv); index.push(ix);
      }
      dims = levels.map(l => l.length);
      let cells = 1; for (const d of dims) cells *= d;
      if (cells > MAX_CELLS) return refuse(ID, 'too_large');
      counts = new Array(cells).fill(0);
      for (let i = 0; i < n; i++) { let c = 0; for (let k = 0; k < dims.length; k++) c = c * dims[k] + index[k][i]; counts[c] += w ? w[i] : 1; }
    } else return refuse(ID, 'input_missing');
    if (names.some(badName)) return refuse(ID, 'bad_factor_name');
    if (new Set(names.map(s => s.trim())).size !== names.length) return refuse(ID, 'duplicate_factor');
    if (dims.some(d => d < 2)) return refuse(ID, 'too_few_levels');
    if (dims.some(d => d > MAX_LEVELS)) return refuse(ID, 'too_many_levels');
    if (counts.some(v => v < 0)) return refuse(ID, 'counts_negative');
    let total = 0; for (const v of counts) total += v;
    if (!(total > 0)) return refuse(ID, 'no_counts');
    const tnames = names.map(s => s.trim()), K = dims.length, cells = counts.length;
    const M = closure(o.model === undefined ? tnames : o.model, tnames);
    if (M.reason) return refuse(ID, M.reason, M.factor !== undefined ? { factor: M.factor } : {});
    let C = null;
    if (o.compare !== undefined) { C = closure(o.compare, tnames); if (C.reason) return refuse(ID, C.reason, C.factor !== undefined ? { factor: C.factor } : {}); }
    const nPar = T => 1 + T.terms.reduce((s, t) => s + t.reduce((p, j) => p * (dims[j] - 1), 1), 0);
    if ((C ? [M, C] : [M]).reduce((s, T) => s + cells * nPar(T) ** 2, 0) > MAX_WORK) return refuse(ID, 'too_large');   // about 3.5 s at the cap
    const keyOf = T => new Set(T.terms.map(t => t.join(',')));
    let nested = null;
    if (C) {
      const a = keyOf(M), b = keyOf(C), aInB = [...a].every(k => b.has(k)), bInA = [...b].every(k => a.has(k));
      if (!aInB && !bInA) return refuse(ID, 'not_nested');
      nested = bInA ? 'compare_in_model' : 'model_in_compare';
    }
    // long data: one row per cell; factors as level indexes 1..d, internal names f0..f3 (user names never reach the design)
    const data = { y: counts };
    const lvIdx = Array.from({ length: K }, () => new Array(cells));
    for (let c = 0; c < cells; c++) { let r = c; for (let k = K - 1; k >= 0; k--) { lvIdx[k][c] = r % dims[k]; r = (r - lvIdx[k][c]) / dims[k]; } }
    const factors = {};
    for (let k = 0; k < K; k++) { data['f' + k] = lvIdx[k].map(i => 'L' + i); factors['f' + k] = Array.from({ length: dims[k] }, (_, i) => 'L' + i); }
    const fitOf = T => {
      let f;
      try { f = glm.fit({ response: 'y', family: 'poisson', link: 'log', factors, terms: T.terms.map(t => t.map(j => 'f' + j).join(':')), control: { maxit: 200 } }, data); }
      catch (e) { return { reason: 'fit_failed' }; }
      if (!f.ok) return { reason: f.reason === 'estimate-at-boundary' ? 'estimate_at_boundary' : 'fit_failed' };
      const df = f.dfResidual, g2 = Math.max(0, f.deviance), x2 = f.pearsonChi2;
      return { f, out: { generators: generatorsOf(T), terms: T.terms.map(t => t.map(j => tnames[j]).join(':')), parameters: f.rank, df,
        g2, x2, pG2: df > 0 ? dist.chi2Sf(g2, df) : null, pX2: df > 0 ? dist.chi2Sf(x2, df) : null, logLik: f.logLik, aic: f.aic } };
    };
    // the highest terms (not inside another): the generating class as given back
    const generatorsOf = T => T.terms.filter(t => !T.terms.some(u => u.length > t.length && t.every(j => u.includes(j)))).map(t => t.map(j => tnames[j]).join(':'));
    const A = fitOf(M);
    if (A.reason) return refuse(ID, A.reason);
    let comparison;
    if (C) {
      const B = fitOf(C);
      if (B.reason) return refuse(ID, B.reason, { which: 'compare' });
      const [small, big] = nested === 'compare_in_model' ? [B, A] : [A, B];
      const df = big.f.rank - small.f.rank, g2 = Math.max(0, small.out.g2 - big.out.g2);
      comparison = { compare: B.out, nested, df, g2, p: df > 0 ? dist.chi2Sf(g2, df) : null };
    }
    const mu = A.f.fitted;
    const cellRows = counts.map((v, c) => ({ levels: tnames.map((_, k) => levels[k][lvIdx[k][c]]), observed: v, expected: mu[c], pearsonResidual: (v - mu[c]) / Math.sqrt(mu[c]) }));
    const warnings = [];
    if (counts.some(v => !Number.isInteger(v))) warnings.push('non_integer_counts');
    if (mu.some(v => v < 1) || mu.filter(v => v < 5).length > 0.2 * cells) warnings.push('small_expected_counts');
    return { ok: true, analysis: ID, factors: tnames, levels, cells, total, model: A.out, ...(comparison ? { comparison } : {}), table: cellRows, warnings };
  }
  return { logLinear };
}
