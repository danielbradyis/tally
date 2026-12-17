// Tally engine, results: small helpers for the ecology files of statistics batch 7 (8 Dec 2026): reading a site by
// species table, group labels and the permutations of a permutation test. Plain JavaScript, no dependency.
// MIT, Copyright (c) 2026 Daniel Brady.
import { refuse, isList, fin, plain } from './sbkit.mjs';
import { makeRng } from '../ranks/core.mjs';

export const MAX_VALUE = 1e12;      // one count or amount
export const PERM_DEFAULT = 9999;   // as the PERMANOVA family (TA-G11-3)
export const PERM_MAX = 99999;
const missing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const badName = v => String(v) === '__proto__';

// names given for `count` things: a list of the same length, none '__proto__'; default '<prefix> 1', ...
export function readNames(id, v, count, prefix, what) {
  if (v === undefined || v === null) return { names: Array.from({ length: count }, (_, i) => prefix + ' ' + (i + 1)) };
  if (!isList(v) || v.length !== count) return refuse(id, what + '_length_differs');
  const names = Array.from(v, (x, i) => (missing(x) ? prefix + ' ' + (i + 1) : String(x)));
  if (names.some(badName)) return refuse(id, 'bad_name', { what });
  return { names };
}

// q.matrix: rows (sites or samples) of numbers, all the same length, none negative, at most maxCells cells.
// -> { X, sites, species } or a refusal
export function readMatrix(id, q, { maxCells = 2e6, minRows = 1, whole = false, field = 'matrix', ragged = false } = {}) {
  const M = q[field];
  if (!isList(M) || !M.length) return refuse(id, field + '_missing');
  if (!Array.from(M).every(isList)) return refuse(id, 'row_not_a_list');
  const n = M.length, p = M[0].length;
  if (!p) return refuse(id, 'no_columns');
  let cells = 0; for (const r of M) cells += r.length;
  if (cells > maxCells) return refuse(id, 'too_large', { cells, max: maxCells });
  if (n < minRows) return refuse(id, 'too_few_rows', { min: minRows });
  const X = [];
  for (let i = 0; i < n; i++) {
    const r = M[i];
    if (r.length !== p && !(ragged && r.length)) return refuse(id, 'rows_differ_in_length', { row: i + 1 });
    const a = new Array(r.length);
    for (let j = 0; j < r.length; j++) {
      const v = r[j];
      if (missing(v)) return refuse(id, 'missing_values', { row: i + 1 });
      if (!fin(v)) return refuse(id, 'values_not_numbers', { row: i + 1 });
      if (v < 0) return refuse(id, 'negative_value', { row: i + 1 });
      if (v > MAX_VALUE) return refuse(id, 'values_too_large', { row: i + 1 });
      if (whole && !Number.isInteger(v)) return refuse(id, 'counts_not_whole_numbers', { row: i + 1 });
      a[j] = v;
    }
    X.push(a);
  }
  const s = readNames(id, q.sites, n, 'site', 'sites'); if (s.ok === false) return s;
  const sp = ragged ? { names: [] } : readNames(id, q.species, p, 'species', 'species'); if (sp.ok === false) return sp;
  return { X, sites: s.names, species: sp.names };
}

// group labels, one per row: -> { code, levels, sizes } or a refusal (at least 2 groups)
export function readGroups(id, g, n) {
  if (!isList(g)) return refuse(id, 'groups_missing');
  if (g.length !== n) return refuse(id, 'groups_length_differs');
  const index = new Map(), levels = [], code = new Array(n);
  for (let i = 0; i < n; i++) {
    const v = g[i];
    if (missing(v) || v === '') return refuse(id, 'group_missing', { row: i + 1 });
    if (typeof v !== 'string' && !fin(v)) return refuse(id, 'bad_group', { row: i + 1 });
    const k = String(v);
    if (badName(k)) return refuse(id, 'bad_name', { what: 'groups' });
    if (!index.has(k)) { index.set(k, levels.length); levels.push(k); }
    code[i] = index.get(k);
  }
  if (levels.length < 2) return refuse(id, 'fewer_than_two_groups');
  const sizes = levels.map(() => 0); for (const c of code) sizes[c]++;
  return { code, levels, sizes };
}

export const seedOk = s => Number.isInteger(s) && s >= 0 && s < 2 ** 32;

// The permutations of a test: options.permutationMatrix (each a rearrangement of 0..n-1, checked) or options.seed (required,
// whole number 0 to 2^32 - 1) with options.permutations (default 9999, 1 to 99999), Fisher-Yates from makeRng(seed).
// workPer: the work of one permutation; the total is capped at maxWork (too_large).
// -> { count, next(): Int32Array (the k-th permutation, reused buffer), seed, source } or a refusal
export function permutationSet(id, o, n, workPer, maxWork = 2e8) {
  if (o.permutationMatrix !== undefined && o.permutationMatrix !== null) {
    const P = o.permutationMatrix;
    if (!isList(P) || P.length < 1 || P.length > PERM_MAX) return refuse(id, 'bad_permutation_matrix');
    if (P.length * workPer > maxWork) return refuse(id, 'too_large', { work: P.length * workPer, max: maxWork });
    const seen = new Uint8Array(n), rows = [];
    for (const p of P) {
      if (!isList(p) || p.length !== n) return refuse(id, 'bad_permutation_matrix');
      seen.fill(0);
      for (let i = 0; i < n; i++) { const v = p[i]; if (!Number.isInteger(v) || v < 0 || v >= n || seen[v]) return refuse(id, 'bad_permutation_matrix'); seen[v] = 1; }
      rows.push(Int32Array.from(p));
    }
    let k = 0;
    return { count: rows.length, next: () => rows[k++], seed: null, source: 'supplied' };
  }
  if (o.seed === undefined || o.seed === null) return refuse(id, 'seed_needed');
  if (!seedOk(o.seed)) return refuse(id, 'bad_seed');
  const B = o.permutations === undefined || o.permutations === null ? PERM_DEFAULT : o.permutations;
  if (!Number.isInteger(B) || B < 1 || B > PERM_MAX) return refuse(id, 'bad_permutations');
  if (B * workPer > maxWork) return refuse(id, 'too_large', { work: B * workPer, max: maxWork });
  const rng = makeRng(o.seed), buf = new Int32Array(n);
  return { count: B, seed: o.seed, source: 'seeded', generator: 'xoshiro128** (makeRng), Fisher-Yates',
    next: () => { for (let i = 0; i < n; i++) buf[i] = i; for (let i = n - 1; i > 0; i--) { const j = rng.below(i + 1), t = buf[i]; buf[i] = buf[j]; buf[j] = t; } return buf; } };
}
export const describePerms = s => ({ permutations: s.count, seed: s.seed, source: s.source });
export { plain };
