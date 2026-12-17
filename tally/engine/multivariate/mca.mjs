// Tally multiple correspondence analysis (MCA) of several categorical variables: the indicator
// and Burt forms and Greenacre's adjusted inertias. Plain JavaScript, no page, no dependency.
//
// Written from formulas only (the R package ca is GPL: its numbers are used in the tests, never
// its code):
//   Greenacre (2017) Correspondence Analysis in Practice, 3rd ed., ch. 18 and 19 (indicator
//     matrix Z, Burt matrix B = Z'Z, the indicator inertias are the square roots of the Burt
//     inertias) and Greenacre (1993) J. Appl. Stat. 20:251 / Greenacre and Blasius (2006)
//     Multiple Correspondence Analysis and Related Methods, ch. 2 (adjusted inertias
//     (Q / (Q - 1))^2 (lambda - 1/Q)^2 for indicator inertias lambda > 1/Q, total adjusted
//     inertia Q / (Q - 1) (Burt total - (J - Q) / Q^2)).
//
// Usage: const m = createMca({ la });  m.mca(columns, options)
// Bad input is refused with a TypeError that starts 'mca: '.

import { createMat } from './mat.mjs';

const bad = message => { throw new TypeError('mca: ' + message); };
const MAX_CATEGORIES = 1448; // the Burt matrix is J by J (within the 2^21 entries of ../linalg)
const MAX_ROWS = 1000000;
const ZERO_TOL = 1e-12; // a Burt inertia below 1e-12 of the largest counts as 0

export function createMca({ la } = {}) {
  if (!la || typeof la.eigSym !== 'function') bad('createMca needs the linear algebra module (loadLinalg)');
  const mat = createMat(la);

  // One categorical variable: labels as text, levels (given order or code point), codes, counts.
  function variable(col, name, n, levels) {
    if (!col || col.length !== n) bad('variable ' + name + ' has the wrong length');
    const text = Array.from(col, (v, i) => {
      if (v == null || (typeof v === 'number' && !Number.isFinite(v)) || v === '') bad('variable ' + name + ': missing value in row ' + (i + 1) + ' (remove or recode it first)');
      return String(v);
    });
    if (levels != null) {
      levels = levels.map(String);
      if (new Set(levels).size !== levels.length) bad('variable ' + name + ': repeated level');
      const set = new Set(levels);
      text.forEach((v, i) => { if (!set.has(v)) bad('variable ' + name + ': row ' + (i + 1) + ' has a level not in options.levels'); });
    } else levels = [...new Set(text)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const at = new Map(levels.map((l, k) => [l, k]));
    const count = new Array(levels.length).fill(0), code = text.map(v => at.get(v));
    code.forEach(k => { count[k]++; });
    count.forEach((c, k) => { if (c === 0) bad('variable ' + name + ': level ' + levels[k] + ' never occurs'); });
    if (levels.length < 2) bad('variable ' + name + ' has only one level');
    return { name, levels, code, count };
  }
  const listOf = (columns, prefix, what) => {
    if (columns == null || typeof columns !== 'object') bad(what + ': expected a list of columns, or an object of named columns');
    const named = !Array.isArray(columns), names = named ? Object.keys(columns) : columns.map((_, q) => prefix + (q + 1));
    return { names, cols: named ? names.map(k => columns[k]) : columns };
  };

  function input(columns, options) {
    const named = !Array.isArray(columns);
    if (columns == null || typeof columns !== 'object') bad('expected a list of columns, or an object of named columns');
    const names = named ? Object.keys(columns) : columns.map((_, q) => 'V' + (q + 1));
    const cols = named ? names.map(k => columns[k]) : columns;
    const Q = cols.length;
    if (Q < 2) bad('at least two variables are needed');
    const n = cols[0] == null ? 0 : cols[0].length;
    if (!(n >= 2)) bad('at least two rows are needed');
    if (n > MAX_ROWS) bad('at most ' + MAX_ROWS + ' rows');
    const given = options.levels || {};
    const vars = cols.map((col, q) => variable(col, names[q], n, given[names[q]]));
    const J = vars.reduce((s, v) => s + v.levels.length, 0);
    if (J > MAX_CATEGORIES) bad('too many categories in total (' + J + '; at most ' + MAX_CATEGORIES + ')');
    return { vars, n, Q, J, names };
  }

  // Supplementary variables (options.supColumns, one label per active row): each category's
  // Burt profile on the active categories times their standard coordinates gives its Burt
  // principal coordinate g; standard = g / (indicator inertia), as for an active category
  // (a supplementary copy of an active variable lands on it exactly).
  function supColumns(spec, vars, start, n, Q, colStandard, indEig, sv, given) {
    const { names, cols } = listOf(spec, 'S', 'supColumns');
    if (!names.length) bad('supColumns: no variables given');
    const k = indEig.length, cats = [], std = [];
    names.forEach((name, t) => {
      const v = variable(cols[t], 'supColumns ' + name, n, given[name]);
      v.levels.forEach((level, s) => {
        const g = new Array(k).fill(0);
        for (let i = 0; i < n; i++) if (v.code[i] === s) vars.forEach((u, q) => { const row = colStandard[start[q] + u.code[i]]; for (let a = 0; a < k; a++) g[a] += row[a]; });
        cats.push({ variable: name, level });
        std.push(g.map((x, a) => x / (v.count[s] * Q) / indEig[a]));
      });
    });
    return { supCategories: cats, supColStandard: std, supColPrincipal: std.map(r => r.map((x, a) => x * sv[a])) };
  }
  // Supplementary individuals (options.supRows, one column per active variable, any number of
  // rows, levels among the active ones): the indicator transition formula, as for the active rows.
  function supRows(spec, vars, start, Q, colStandard, indSv, sv, activeNames) {
    const named = spec != null && typeof spec === 'object' && !Array.isArray(spec);
    const { names, cols } = listOf(spec, 'V', 'supRows');
    if (named) activeNames.forEach(a => { if (!names.includes(a)) bad('supRows: variable ' + a + ' is missing'); });
    else if (cols.length !== Q) bad('supRows: expected ' + Q + ' columns, one per active variable');
    const use = named ? activeNames.map(a => cols[names.indexOf(a)]) : cols;
    const m = use[0] == null ? 0 : use[0].length, k = indSv.length;
    if (!(m >= 1)) bad('supRows: no rows given');
    const at = vars.map(v => new Map(v.levels.map((l, j) => [l, j])));
    const principalInd = Array.from({ length: m }, (_, i) => {
      const f = new Array(k).fill(0);
      vars.forEach((v, q) => {
        if (!use[q] || use[q].length !== m) bad('supRows: variable ' + v.name + ' has the wrong length');
        const x = use[q][i], j = x == null ? undefined : at[q].get(String(x));
        if (j === undefined) bad('supRows: variable ' + v.name + ', row ' + (i + 1) + ': not one of the active levels');
        const row = colStandard[start[q] + j];
        for (let a = 0; a < k; a++) f[a] += row[a] / Q;
      });
      return f;
    });
    const standard = principalInd.map(f => f.map((x, a) => x / indSv[a]));
    return { supRowStandard: standard, supRowPrincipal: standard.map(r => r.map((x, a) => x * sv[a])) };
  }

  /**
   * columns: [[labels], ...] or { name: [labels] } (one entry per row; numbers are read as
   * labels). options: lambda 'adjusted' (default), 'indicator' or 'Burt'; levels { name: [order] }
   * (default: sorted by code point; also for supplementary variables); supColumns (supplementary
   * variables, same forms as columns, one label per row) and supRows (supplementary individuals:
   * a list of Q columns, or an object with the active names, levels among the active ones).
   * Returns { n, Q, J, lambda, categories [{ variable, level }],
   * colMass, colInertia (each category's Burt inertia, whatever the form, as ca::mjca),
   * colInertiaIndicator ((1 - n_j / n) / Q),
   * colStandard (standard coordinates, J by k), colPrincipal (standard times sqrt of the
   * inertia), rowStandard, rowPrincipal (each individual, from the indicator transition
   * formula), eigenvalues (principal inertias of the chosen form), singularValues,
   * totalInertia, proportion, indicator { eigenvalues, totalInertia }, burt { eigenvalues,
   * totalInertia }, supCategories, supColStandard, supColPrincipal, supRowStandard,
   * supRowPrincipal (null when not asked; principal = standard times the singular values of the
   * chosen form, as for active points) }. For 'adjusted', k counts the indicator inertias above 1/Q only and
   * proportion uses the adjusted total (it can sum to less than 1).
   */
  function mca(columns, options = {}) {
    const lambda = options.lambda ?? 'adjusted';
    if (!['adjusted', 'indicator', 'Burt'].includes(lambda)) bad('lambda must be "adjusted", "indicator" or "Burt"');
    const { vars, n, Q, J, names } = input(columns, options);
    const start = []; let off = 0;
    vars.forEach(v => { start.push(off); off += v.levels.length; });
    const counts = [].concat(...vars.map(v => v.count));
    const c = counts.map(m => m / (n * Q));
    // Burt matrix and its standardised residuals S (J by J, symmetric).
    const B = Array.from({ length: J }, () => new Array(J).fill(0));
    for (let i = 0; i < n; i++) {
      const idx = vars.map((v, q) => start[q] + v.code[i]);
      for (const a of idx) for (const b of idx) B[a][b]++;
    }
    const nQ2 = n * Q * Q;
    const S = B.map((r, a) => r.map((v, b) => (v / nQ2 - c[a] * c[b]) / Math.sqrt(c[a] * c[b])));
    const e = mat.eigDesc(S);
    const top = Math.max(e.values[0], 0);
    const kAll = Math.min(J - Q, e.values.filter(v => v > ZERO_TOL * top).length);
    // The eigenvalues of S are the indicator inertias; the Burt inertias are their squares.
    const indEig = e.values.slice(0, kAll);
    const burtEig = indEig.map(v => v * v);
    let burtTotal = 0;
    S.forEach(r => r.forEach(v => { burtTotal += v * v; }));
    const indTotal = (J - Q) / Q;
    let eig, total, k = kAll;
    if (lambda === 'indicator') { eig = indEig; total = indTotal; }
    else if (lambda === 'Burt') { eig = burtEig; total = burtTotal; }
    else {
      k = indEig.filter(v => v > (1 / Q) * (1 + 1e-10)).length; // above 1/Q (a value at 1/Q within rounding adjusts to 0)
      eig = indEig.slice(0, k).map(v => (Q / (Q - 1)) ** 2 * (v - 1 / Q) ** 2);
      total = (Q / (Q - 1)) * (burtTotal - (J - Q) / (Q * Q));
    }
    const colStandard = e.vectors.map((r, a) => r.slice(0, k).map(v => v / Math.sqrt(c[a])));
    const sv = eig.map(Math.sqrt);
    // Category inertias (absolute): Burt, from the rows of S (reported for every form, as
    // ca::mjca does), and indicator, (1 - n_j / n) / Q.
    const colInertia = S.map(r => r.reduce((s, v) => s + v * v, 0));
    const colInertiaIndicator = counts.map(m => (1 - m / n) / Q);
    // Individuals: principal coordinates (indicator) f_i = (1/Q) sum over their categories of
    // the standard coordinates; standard = f / indicator singular value.
    const rowPrincipalInd = Array.from({ length: n }, (_, i) => {
      const f = new Array(k).fill(0);
      vars.forEach((v, q) => { const row = colStandard[start[q] + v.code[i]]; for (let a = 0; a < k; a++) f[a] += row[a] / Q; });
      return f;
    });
    const indSv = indEig.slice(0, k).map(Math.sqrt);
    const rowStandard = rowPrincipalInd.map(f => f.map((v, a) => v / indSv[a]));
    const sc = options.supColumns == null ? { supCategories: null, supColStandard: null, supColPrincipal: null }
      : supColumns(options.supColumns, vars, start, n, Q, colStandard, indEig.slice(0, k), sv, options.levels || {});
    const sr = options.supRows == null ? { supRowStandard: null, supRowPrincipal: null }
      : supRows(options.supRows, vars, start, Q, colStandard, indSv, sv, names);
    return {
      n, Q, J, lambda,
      categories: [].concat(...vars.map(v => v.levels.map(level => ({ variable: v.name, level })))),
      colMass: c, colInertia, colInertiaIndicator, colStandard,
      colPrincipal: colStandard.map(r => r.map((v, a) => v * sv[a])),
      rowStandard, rowPrincipal: rowStandard.map(r => r.map((v, a) => v * sv[a])),
      eigenvalues: eig, singularValues: sv, totalInertia: total, proportion: eig.map(v => v / total),
      indicator: { eigenvalues: indEig, totalInertia: indTotal },
      burt: { eigenvalues: burtEig, totalInertia: burtTotal },
      ...sc, ...sr,
    };
  }
  return Object.freeze({ mca });
}
