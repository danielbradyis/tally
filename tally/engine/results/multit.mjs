// Tally engine, results: multiple t tests with the numbers of a volcano plot (catalogue row 5.9), the compact letter
// display (row 5.16) and Tukey's one-degree-of-freedom test for non-additivity (row 3.29).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only.
//
// multipleT({ rows: [{ name, group1, group2 }] } or the list of rows, { test, adjust, family, alpha })
//   One two-sample t test per row: Welch (default) or Student (test: 'student'); difference = mean2 - mean1. Each P is
//   adjusted over the rows tested: Holm (default, family-wise; ../lm/emm.mjs adjustP), Benjamini-Hochberg (adjust: 'bh',
//   false discovery rate; runs only for a family marked family: 'screening', ../multiplicity, policy TA-G1-4) or none.
//   Per row: n1, n2, mean1, mean2, difference, t, df, p, pAdjusted, negLog10P, negLog10PAdjusted (the volcano axes), and
//   significant (pAdjusted <= alpha). A row that cannot be tested (fewer than 2 values in a group, no spread in either
//   group) keeps its reason and stays out of the family (counts.untested). A P below the smallest double gives
//   negLog10P null with pBelowDouble true.
// compactLetters: insert-absorb (Piepho 2004) gives valid letters, not always the fewest possible.
// compactLetters({ groups: [names], pairs: [{ a, b, different } or { a, b, p }] }, { alpha, test, level })
//   Piepho (2004) J Comput Graph Stat 13:456-466, insert and absorb, then the sweep that removes redundant letters.
//   Every pair of groups must be given once. Groups that share a letter were not found different; letters are not
//   transitive and show non-findings, so the result also gives the rule for the caption (test and level as given).
//   Letters are given in the order of the groups as listed (list them by mean so that 'a' goes to the first).
// tukeyNonadditivity({ table } or a table): a two-way table without replication (rows x columns, every cell one number).
//   SS_N = (sum y_ij r_i c_j)^2 / (sum r_i^2 sum c_j^2), r_i, c_j the row and column means less the grand mean;
//   F = SS_N / ((SS_res - SS_N) / ((r - 1)(c - 1) - 1)) on 1 and (r - 1)(c - 1) - 1 df (Tukey 1949, Biometrics 5:232).
//   suggestedPower = 1 - D mean (D the slope above; Tukey's power for y^p), only when every value is above 0.
// Reference: test/refs-sb8.json (SciPy ttest_ind, statsmodels multipletests and OLS; letters from a NumPy insert-absorb
// checked by the defining property).
// Refusals { ok: false, analysis, reason }: rows_missing, bad_row (index), too_many_values, bad_test, bad_adjust,
// fdr_needs_screening_family, bad_alpha, no_row_testable; groups_missing, bad_group_name, group_repeated, too_many_groups,
// pairs_missing, bad_pair (index), pair_unknown_group, pair_repeated, pair_missing (a, b), too_many_letters, too_large; table_missing,
// bad_table, table_too_small, table_too_large, no_row_effect, no_column_effect, no_residual (exact additive fit).
import { refuse, numbers, plain, isList, fin, mean, sum } from './sbkit.mjs';
import { adjustP } from '../lm/emm.mjs';
import { benjaminiHochberg } from '../multiplicity/adjust.mjs';

const MAX_VALUES = 2e6, MAX_ROWS = 1e5, MAX_GROUPS = 52, MAX_COLUMNS = 200, MAX_LETTER_WORK = 3e8, MAX_CELLS = 1e6;
const checkAlpha = a => a === undefined ? 0.05 : (typeof a === 'number' && a > 0 && a < 1 ? a : null);
const badName = v => typeof v !== 'string' || v === '' || v === '__proto__';

export function createMultiT({ dist }) {
  function ttest(a, b, student) {
    const n1 = a.length, n2 = b.length, m1 = mean(a), m2 = mean(b);
    let s1 = 0, s2 = 0;
    for (const v of a) s1 += (v - m1) * (v - m1);
    for (const v of b) s2 += (v - m2) * (v - m2);
    const v1 = s1 / (n1 - 1), v2 = s2 / (n2 - 1);
    if (!(v1 > 0 || v2 > 0)) return { m1, m2, reason: 'no_spread' };
    let se, df;
    if (student) { df = n1 + n2 - 2; se = Math.sqrt((s1 + s2) / df * (1 / n1 + 1 / n2)); }
    else { const a1 = v1 / n1, a2 = v2 / n2; se = Math.sqrt(a1 + a2); df = (a1 + a2) ** 2 / (a1 * a1 / (n1 - 1) + a2 * a2 / (n2 - 1)); }
    const t = (m2 - m1) / se;
    return { m1, m2, t, df, se, p: dist.tTwoSided(t, df) };
  }
  function multipleT(input, options = {}) {
    const ID = 'multiple_t_tests', o = plain(options) ? options : {};
    const rows = isList(input) ? input : plain(input) ? input.rows : undefined;
    if (!isList(rows) || rows.length === 0) return refuse(ID, 'rows_missing');
    if (rows.length > MAX_ROWS) return refuse(ID, 'too_many_values', { limit: MAX_ROWS });
    const test = o.test === undefined ? 'welch' : o.test;
    if (test !== 'welch' && test !== 'student') return refuse(ID, 'bad_test');
    const adjust = o.adjust === undefined ? 'holm' : o.adjust;
    if (!['holm', 'bh', 'none'].includes(adjust)) return refuse(ID, 'bad_adjust');
    const alpha = checkAlpha(o.alpha);
    if (alpha === null) return refuse(ID, 'bad_alpha');
    if (adjust === 'bh' && o.family !== 'screening') return refuse(ID, 'fdr_needs_screening_family');
    if (o.family !== undefined && o.family !== 'screening' && o.family !== 'confirmatory') return refuse(ID, 'bad_family');
    let total = 0;
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!plain(r)) return refuse(ID, 'bad_row', { index: i });
      if (r.name !== undefined && typeof r.name !== 'string') return refuse(ID, 'bad_row', { index: i, field: 'name' });
      const a = numbers(r.group1), b = numbers(r.group2);
      if (a.reason) return refuse(ID, 'bad_row', { index: i, field: 'group1', why: a.reason });
      if (b.reason) return refuse(ID, 'bad_row', { index: i, field: 'group2', why: b.reason });
      total += a.values.length + b.values.length;
      if (total > MAX_VALUES) return refuse(ID, 'too_many_values', { limit: MAX_VALUES });
      const row = { name: r.name === undefined ? String(i + 1) : r.name, n1: a.values.length, n2: b.values.length };
      if (row.n1 < 2 || row.n2 < 2) { out.push({ ...row, mean1: mean(a.values), mean2: mean(b.values), reason: 'too_few_values' }); continue; }
      const t = ttest(a.values, b.values, test === 'student');
      if (t.reason) { out.push({ ...row, mean1: t.m1, mean2: t.m2, difference: t.m2 - t.m1, reason: t.reason }); continue; }
      out.push({ ...row, mean1: t.m1, mean2: t.m2, difference: t.m2 - t.m1, se: t.se, t: t.t, df: t.df, p: t.p });
    }
    const tested = out.filter(r => r.reason === undefined);
    if (!tested.length) return refuse(ID, 'no_row_testable');
    const ps = tested.map(r => r.p);
    const adj = adjust === 'none' ? ps.slice() : adjust === 'holm' ? adjustP(ps, 'holm') : benjaminiHochberg(ps, { family: 'screening', alpha }).adjusted;
    const nl = p => (p > 0 ? -Math.log10(p) : null);
    tested.forEach((r, k) => {
      r.pAdjusted = adj[k]; r.negLog10P = nl(r.p); r.negLog10PAdjusted = nl(adj[k]); r.significant = adj[k] <= alpha;
      if (r.p === 0) r.pBelowDouble = true;
    });
    return { ok: true, analysis: ID, test, adjust, alpha, controls: adjust === 'holm' ? 'family-wise error rate' : adjust === 'bh' ? 'false discovery rate' : 'none',
      ...(adjust === 'bh' ? { readAs: 'leads to confirm' } : {}), difference: 'group2 - group1',
      counts: { rows: out.length, tested: tested.length, untested: out.length - tested.length, significant: tested.filter(r => r.significant).length }, rows: out };
  }

  function compactLetters(input, options = {}) {
    const ID = 'compact_letters', o = plain(options) ? options : {}, q = plain(input) ? input : {};
    const alpha = checkAlpha(o.alpha);
    if (alpha === null) return refuse(ID, 'bad_alpha');
    if (o.test !== undefined && (typeof o.test !== 'string' || o.test.length > 200)) return refuse(ID, 'bad_test');
    if (o.level !== undefined && !(typeof o.level === 'number' && o.level > 0 && o.level < 1)) return refuse(ID, 'bad_level');
    if (!isList(q.groups) || q.groups.length < 2) return refuse(ID, 'groups_missing');
    const g = Array.from(q.groups), k = g.length;
    if (k > MAX_GROUPS) return refuse(ID, 'too_many_groups', { limit: MAX_GROUPS });
    const index = new Map();
    for (let i = 0; i < k; i++) {
      if (badName(g[i])) return refuse(ID, 'bad_group_name', { index: i });
      if (index.has(g[i])) return refuse(ID, 'group_repeated', { group: g[i] });
      index.set(g[i], i);
    }
    if (!isList(q.pairs)) return refuse(ID, 'pairs_missing');
    const D = Array.from({ length: k }, () => new Array(k).fill(null));
    const P = Array.from(q.pairs);
    if (P.length > k * k) return refuse(ID, 'pair_repeated');
    for (let n = 0; n < P.length; n++) {
      const p = P[n];
      if (!plain(p) || badName(p.a) || badName(p.b) || p.a === p.b) return refuse(ID, 'bad_pair', { index: n });
      if (!index.has(p.a) || !index.has(p.b)) return refuse(ID, 'pair_unknown_group', { index: n });
      let diff;
      if (p.different !== undefined) {
        if (typeof p.different !== 'boolean' || p.p !== undefined) return refuse(ID, 'bad_pair', { index: n });
        diff = p.different;
      } else if (fin(p.p) && p.p >= 0 && p.p <= 1) diff = p.p <= alpha;
      else return refuse(ID, 'bad_pair', { index: n });
      const i = index.get(p.a), j = index.get(p.b);
      if (D[i][j] !== null) return refuse(ID, 'pair_repeated', { a: p.a, b: p.b });
      D[i][j] = D[j][i] = diff;
    }
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (D[i][j] === null) return refuse(ID, 'pair_missing', { a: g[i], b: g[j] });
    // columns as arrays of 0/1 over the groups
    let cols = [new Array(k).fill(1)];
    const subset = (a, b) => { for (let t = 0; t < k; t++) if (a[t] && !b[t]) return false; return true; };
    let work = 0;   // absorb costs columns^2 x groups per differing pair (code review of batch 8)
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      if (!D[i][j]) continue;
      const next = [];
      for (const c of cols) {
        if (c[i] && c[j]) { const c1 = c.slice(), c2 = c.slice(); c1[i] = 0; c2[j] = 0; next.push(c1, c2); } else next.push(c);
      }
      // absorb: drop a column contained in another (of two equal columns the later one goes)
      work += next.length * next.length * k;
      if (work > MAX_LETTER_WORK) return refuse(ID, 'too_large');
      cols = next.filter((c, a) => !next.some((d, b) => b !== a && subset(c, d) && (!subset(d, c) || b < a)));
      if (cols.length > MAX_COLUMNS) return refuse(ID, 'too_many_letters');
    }
    // sweep: a letter of group t in column c goes when every other group with that letter shares another letter with t
    for (let c = 0; c < cols.length; c++) for (let t = 0; t < k; t++) {
      if (!cols[c][t]) continue;
      let redundant = true;
      for (let u = 0; u < k && redundant; u++) {
        if (u === t || !cols[c][u]) continue;
        if (!cols.some((d, e) => e !== c && d[t] && d[u])) redundant = false;
      }
      // a group must keep at least one letter
      if (redundant && cols.some((d, e) => e !== c && d[t])) cols[c][t] = 0;
    }
    cols = cols.filter(c => c.some(Boolean));
    const firstOf = c => c.indexOf(1);
    cols.sort((a, b) => firstOf(a) - firstOf(b) || b.reduce((s, v) => s + v, 0) - a.reduce((s, v) => s + v, 0));
    if (cols.length > 52) return refuse(ID, 'too_many_letters');
    const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const letters = g.map((name, t) => ({ group: name, letters: cols.map((c, n) => (c[t] ? abc[n] : '')).join('') }));
    return { ok: true, analysis: ID, method: 'insert_absorb_sweep', letters, letterCount: cols.length,
      rule: { sharedLetter: 'not_found_different', test: o.test === undefined ? null : o.test, level: o.level === undefined ? null : o.level, transitive: false } };
  }

  function tukeyNonadditivity(input) {
    const ID = 'tukey_nonadditivity';
    const T = isList(input) ? input : plain(input) ? input.table : undefined;
    if (!isList(T)) return refuse(ID, 'table_missing');
    const r = T.length;
    if (r < 2) return refuse(ID, 'table_too_small');
    const Y = [];
    for (let i = 0; i < r; i++) { const v = numbers(T[i]); if (v.reason) return refuse(ID, 'bad_table', { row: i, why: v.reason }); Y.push(v.values); }
    const c = Y[0].length;
    if (Y.some(row => row.length !== c)) return refuse(ID, 'bad_table', { why: 'rows_differ_in_length' });
    if (c < 2 || (r - 1) * (c - 1) < 2) return refuse(ID, 'table_too_small');
    if (r * c > MAX_CELLS) return refuse(ID, 'table_too_large', { limit: MAX_CELLS });
    const g = sum(Y.map(sum)) / (r * c), ri = Y.map(row => mean(row) - g), cj = [];
    for (let j = 0; j < c; j++) { let s = 0; for (let i = 0; i < r; i++) s += Y[i][j]; cj.push(s / r - g); }
    const sr = sum(ri.map(v => v * v)), sc = sum(cj.map(v => v * v));
    let num = 0, ssRes = 0, ssTot = 0;
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
      const y = Y[i][j]; num += y * ri[i] * cj[j];
      const e = y - g - ri[i] - cj[j]; ssRes += e * e; ssTot += (y - g) * (y - g);
    }
    const scale = Math.max(ssTot, 1e-300);
    if (!(sr * c > 1e-14 * scale)) return refuse(ID, 'no_row_effect');
    if (!(sc * r > 1e-14 * scale)) return refuse(ID, 'no_column_effect');
    const ssN = num * num / (sr * sc), dfRem = (r - 1) * (c - 1) - 1, ssRem = Math.max(0, ssRes - ssN);
    if (!(ssRem > 1e-12 * scale)) return refuse(ID, 'no_residual');
    const F = ssN / (ssRem / dfRem), D = num / (sr * sc);
    const allPositive = Y.every(row => row.every(v => v > 0));
    return { ok: true, analysis: ID, rows: r, columns: c, grandMean: g,
      table: [{ source: 'rows', ss: c * sr, df: r - 1 }, { source: 'columns', ss: r * sc, df: c - 1 },
        { source: 'nonadditivity', ss: ssN, df: 1, F, p: dist.fSf(F, 1, dfRem) }, { source: 'remainder', ss: ssRem, df: dfRem, ms: ssRem / dfRem }],
      F, df: [1, dfRem], p: dist.fSf(F, 1, dfRem), slope: D, suggestedPower: allPositive ? 1 - D * g : null,
      ...(allPositive ? {} : { suggestedPowerReason: 'values_not_all_positive' }), use: 'information_only' };
  }
  return { multipleT, compactLetters, tukeyNonadditivity };
}
