// Tally engine, results: compositional data (catalogue row 18.20): the centred log-ratio (clr) transform and the Aitchison
// distance, with the handling of zeros declared by the user. No rarefying (Tally's recommendation: Gloor et al. 2017 Front
// Microbiol 8:2224). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Aitchison (1986) The statistical analysis of
// compositional data, and Martin-Fernandez, Barcelo-Vidal and Pawlowsky-Glahn (2003) Math Geol 35:253-278 (multiplicative
// replacement); formulas only.
//   createCompositional().clr({ matrix, sites, species }, { zeros, delta })
//   createCompositional().aitchison({ matrix, sites, species }, { zeros, delta })
// matrix: one row per sample, one column per part (counts or amounts, not negative). Each row is closed to proportions.
// zeros: 'none' (default; a zero is refused, reason zeros_present, so the choice is always made by the user) or
//   'multiplicative': every zero becomes delta and every other part x becomes x (1 - delta x number of zeros in the row), in
//   proportions (delta given by the user, 0 < delta, delta x zeros < 1, and below the smallest non-zero proportion).
// clr(x)_k = ln x_k - mean_k ln x_k. Aitchison distance = Euclidean distance between clr rows.
// Refusals { ok: false, analysis, reason }: matrix_missing, row_not_a_list, rows_differ_in_length, missing_values,
// values_not_numbers, negative_value, values_too_large, no_columns, too_few_columns (fewer than 2 parts), too_few_rows,
// row_all_zero, zeros_present, bad_zeros, delta_needed, bad_delta, too_large (clr above 2e6 cells; Aitchison above 1000 rows
// or rows^2 x parts above 5e7), sites_length_differs, species_length_differs, bad_name.
import { refuse, plain, fin } from './sbkit.mjs';
import { readMatrix } from './ecokit.mjs';

function prepare(id, input, options, minRows) {
  const q = plain(input) ? input : { matrix: input }, o = plain(options) ? options : {};
  const zeros = o.zeros === undefined ? 'none' : o.zeros;
  if (!['none', 'multiplicative'].includes(zeros)) return refuse(id, 'bad_zeros');
  if (zeros === 'none' && o.delta !== undefined) return refuse(id, 'bad_zeros');
  const m = readMatrix(id, q, { minRows });
  if (m.ok === false) return m;
  const p = m.X[0].length;
  if (p < 2) return refuse(id, 'too_few_columns');
  let replaced = 0;
  const C = [];
  for (let i = 0; i < m.X.length; i++) {
    const r = m.X[i]; let t = 0, z = 0; for (const v of r) { t += v; if (v === 0) z++; }
    if (!(t > 0)) return refuse(id, 'row_all_zero', { row: i + 1 });
    let x = r.map(v => v / t);
    if (z) {
      if (zeros === 'none') return refuse(id, 'zeros_present', { row: i + 1 });
      if (o.delta === undefined) return refuse(id, 'delta_needed');
      const d = o.delta;
      let mn = Infinity; for (const v of x) if (v > 0 && v < mn) mn = v;
      if (!(fin(d) && d > 0 && d * z < 1 && d < mn)) return refuse(id, 'bad_delta', { row: i + 1 });
      x = x.map(v => (v === 0 ? d : v * (1 - d * z))); replaced += z;
    }
    C.push(x);
  }
  const clr = C.map(x => { let s = 0; for (const v of x) s += Math.log(v); s /= x.length; return x.map(v => Math.log(v) - s); });
  return { clr, sites: m.sites, species: m.species, zeros, delta: zeros === 'multiplicative' ? o.delta : null, replaced };
}

export function createCompositional() {
  const meta = P => ({ zeroHandling: P.zeros, delta: P.delta, zerosReplaced: P.replaced, closure: 'each_row_to_proportions', rarefied: false });
  function clr(input, options) {
    const id = 'clr_transform', P = prepare(id, input, options, 1);
    if (P.ok === false) return P;
    return { ok: true, analysis: id, ...meta(P), sites: P.sites, species: P.species, clr: P.clr,
      warnings: P.replaced ? ['zeros_replaced_results_depend_on_delta'] : [] };
  }
  function aitchison(input, options) {
    const id = 'aitchison_distance', q = plain(input) ? input : { matrix: input };
    const n = Array.isArray(q.matrix) ? q.matrix.length : 0, p = n && Array.isArray(q.matrix[0]) ? q.matrix[0].length : 0;
    if (n > 1000 || n * n * p > 5e7) return refuse(id, 'too_large', { rows: n });
    const P = prepare(id, input, options, 2);
    if (P.ok === false) return P;
    const Z = P.clr, D = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { let s = 0; for (let k = 0; k < p; k++) { const d = Z[i][k] - Z[j][k]; s += d * d; } D[i][j] = D[j][i] = Math.sqrt(s); }
    return { ok: true, analysis: id, ...meta(P), sites: P.sites, distances: D, warnings: P.replaced ? ['zeros_replaced_results_depend_on_delta'] : [] };
  }
  return { clr, aitchison };
}
