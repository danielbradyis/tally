// Strip-plot (strip-block, split-block) design: blocks; factor A in horizontal strips and
// factor B in vertical strips across each block; the plot is the intersection of one A strip
// and one B strip. Plain JavaScript, no page, no dependency.
//
// Written from formulas only: Gomez and Gomez (1984), Statistical Procedures for Agricultural
// Research, 2nd ed., ch. 3 section 3.5 (strip-plot analysis of variance, three error terms) and
// ch. 5 (standard errors of mean differences in a strip-plot); Satterthwaite (1946) for the df of
// the combined error. The strata decomposition is that of engine/lm/splitplot.mjs (aov with
// Error(block + block:A + block:B)), which this module calls; it does not repeat it.
//
// Strata and tests (balanced: every block x A x B plot holds one value):
//   block            df r-1
//   block:A          A (a-1) tested on Error(a) = block x A, df (r-1)(a-1)
//   block:B          B (b-1) tested on Error(b) = block x B, df (r-1)(b-1)
//   Within           A:B (a-1)(b-1) tested on Error(c) = block x A x B, df (r-1)(a-1)(b-1)
// Standard errors of a difference (Ea, Eb, Ec the error mean squares):
//   two A means                         sqrt(2 Ea / (r b)),                     df of Ea
//   two B means                         sqrt(2 Eb / (r a)),                     df of Eb
//   two A means at the same level of B  sqrt(2 [(b-1) Ec + Ea] / (r b)),        Satterthwaite
//   two B means at the same level of A  sqrt(2 [(a-1) Ec + Eb] / (r a)),        Satterthwaite
//   two A x B means differing in both   sqrt(2 [a Ea + b Eb + (ab-a-b) Ec] / (r a b)), Satterthwaite
// (the last from the variance components: 2 (s2_blockA + s2_blockB + s2_e) / r).
//
// Experimental units: the plot (one block x A x B intersection) is the unit of Error(c); the
// A strips and the B strips are the units of Error(a) and Error(b). Several rows for one plot are
// refused (duplicates 'refuse', the default) or averaged to one value per plot with a warning
// (duplicates 'average'). A missing plot is refused: the design is then unbalanced and the
// analysis is a mixed model (engine/mixed), not this table.
// model.unit (optional; job front-doors-units, 26 Nov 2026; Daniel, 26 Nov: the unit is stated in the column header): the
// column, or the columns that together, name each experimental unit, as model.unit of splitplot.mjs. Here the design fixes
// the unit of every test (the strips and the plot), so a named unit is checked against it and never ignored:
//   a unit with rows in two plots contradicts the design: refused, reason 'unit_contradicts_error';
//   several rows of one unit, or several units in one plot (plants in a plot), are sub-samples of the plot: refused
//     ('repeated_plots', with `units`), or with duplicates 'average' each unit is averaged first and then the units of the
//     plot (so a unit with more rows does not weigh more); n stays the number of plots.
// The result has unit { stated, by (the unit columns; block, horizontal, vertical when none was named), units (their number) }.
// The strata call (splitplot.mjs aov) is given the plot as its unit, and any warning it returns is passed on in `warnings`.
// No unit named: the plot is taken as the unit and the result says so (warning 'assumes_each_value_is_a_separate_unit', the
// code of glm.mjs and the result front doors).
//
// Usage:
//   const st = createStripPlot({ la, dist });   // dist = loadDist() (boost-dist.mjs)
//   const r = st.analyse({ response: 'yield', block: 'rep', horizontal: 'variety', vertical: 'N', unit: 'plot' (optional) }, data,
//                        { duplicates: 'refuse', level: 0.95 });
//   r.ok -> true: { table: [{ source, df, ss, ms, F, p, error }] (F and p null on the rows with no test), sed: [{ comparison, sed, df, lsd }],
//                  means: { A, B, AB }, n, r, a, b, unit, warnings, strata (as splitplot aov) }
//   r.ok -> false: { reason: 'missing_plot' | 'repeated_plots' | 'unit_contradicts_error' | 'bad_input', message }

import { createSplitPlot } from './splitplot.mjs';

const ANALYSIS = 'strip_plot';
const CONVENTIONS = Object.freeze({
  units: 'one value per plot (block x horizontal level x vertical level); several rows for one plot are refused, or averaged with a warning',
  errors: 'A on block x A (Error a), B on block x B (Error b), A x B on block x A x B (Error c)',
  blocks: 'blocks are not tested (no F for blocks)',
  sedDf: 'combined errors take Satterthwaite (1946) degrees of freedom',
  balance: 'every plot must have a value; missing plots are refused (use a mixed model)',
});

const refuse = (reason, message, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, message, ...extra });
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const lost = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
const isName = v => typeof v === 'string' || typeof v === 'boolean' || isNum(v);
const SEP = '\u0001';

function satterthwaite(parts) { // parts: [{ w, ms, df }] -> combined variance sum w ms and its df
  let v = 0, den = 0;
  for (const p of parts) { if (p.w === 0) continue; v += p.w * p.ms; den += (p.w * p.ms) ** 2 / p.df; }
  return { v, df: den > 0 ? v * v / den : null }; // null: every error mean square is 0, no df
}

export function createStripPlot({ la, dist } = {}) {
  const sp = createSplitPlot({ la, dist });
  // a number that does not exist is null, never NaN (the result is plain JSON; the front door passes it on as it is)
  const num = v => (typeof v === 'number' && !Number.isNaN(v) ? v : null);
  const pF = (f, d1, d2) => (dist && dist.fSf && d1 > 0 && d2 > 0 && Number.isFinite(f) ? num(dist.fSf(f, d1, d2)) : null);
  const tq = (level, df) => (dist && dist.tInv && df > 0 ? num(dist.tInv(1 - (1 - level) / 2, df)) : null);

  function analyse(model, data, options = {}) {
    if (!model || typeof model !== 'object' || !data || typeof data !== 'object') return refuse('bad_input', 'a model and data are needed');
    const { response, block, horizontal, vertical } = model;
    const unitBy = model.unit === undefined || model.unit === null ? null : Array.isArray(model.unit) ? model.unit : [model.unit];
    if (unitBy && (!unitBy.length || unitBy.some(v => typeof v !== 'string' || !v) || new Set(unitBy).size !== unitBy.length || unitBy.includes(response)))
      return refuse('bad_input', 'unit must name the column, or the different columns, that name each experimental unit (not the response)');
    const names = [response, block, horizontal, vertical];
    if (names.some(v => typeof v !== 'string' || !v)) return refuse('bad_input', 'name the response, block, horizontal and vertical columns');
    if (new Set(names).size !== 4) return refuse('bad_input', 'the response, block, horizontal and vertical columns must be four different columns');
    const duplicates = options.duplicates ?? 'refuse', level = options.level ?? 0.95;
    if (!['refuse', 'average'].includes(duplicates)) return refuse('bad_input', 'duplicates must be "refuse" or "average"');
    if (!(isNum(level) && level > 0 && level < 1)) return refuse('bad_input', 'a confidence level must be between 0 and 1');
    const cols = names.map(v => data[v]);
    if (cols.some(c => !Array.isArray(c))) return refuse('bad_input', 'a named column is missing: ' + names.filter((v, i) => !Array.isArray(cols[i])).join(', '));
    const N = cols[0].length;
    if (cols.some(c => c.length !== N)) return refuse('bad_input', 'the columns are of different lengths');
    const ucols = unitBy ? unitBy.map(v => data[v]) : null;
    if (ucols && ucols.some(c => !Array.isArray(c) || c.length !== N)) return refuse('bad_input', 'a unit column is missing or of a different length: ' + unitBy.filter((v, i) => !Array.isArray(ucols[i]) || ucols[i].length !== N).join(', '));
    const plotOf = new Map(), split = new Set(); // unit -> its plot; units with rows in two plots
    const level0 = { R: [], A: [], B: [] }, idx = { R: new Map(), A: new Map(), B: new Map() };
    const cells = new Map();
    for (let i = 0; i < N; i++) {
      const y = cols[0][i], f = [cols[1][i], cols[2][i], cols[3][i]];
      if (f.some(lost)) return refuse('missing_plot', 'row ' + (i + 1) + ' has no block, horizontal or vertical level', { row: i + 1 });
      if (f.some(v => !isName(v))) return refuse('bad_input', 'row ' + (i + 1) + ': a level must be text, a number or true/false', { row: i + 1 });
      if (lost(y)) return refuse('missing_plot', 'row ' + (i + 1) + ' has no value: a missing plot makes the design unbalanced; fit a mixed model instead', { row: i + 1 });
      if (!isNum(y)) return refuse('bad_input', 'row ' + (i + 1) + ': the response is not a number', { row: i + 1 });
      const key = f.map((v, j) => {
        const s = String(v).trim(), k = ['R', 'A', 'B'][j];
        if (!idx[k].has(s)) { idx[k].set(s, idx[k].size); level0[k].push(s); }
        return s;
      }).join(SEP);
      if (!cells.has(key)) cells.set(key, []);
      let unit = null;
      if (ucols) {
        const u = ucols.map(c => c[i]);
        if (u.some(v => lost(v) || !isName(v))) return refuse('bad_input', 'row ' + (i + 1) + ' has no unit name: every row needs the name of its experimental unit', { row: i + 1 });
        unit = u.map(v => String(v).trim()).join(SEP);
        if (!plotOf.has(unit)) plotOf.set(unit, key); else if (plotOf.get(unit) !== key) split.add(unit);
      }
      cells.get(key).push({ y, row: i + 1, unit });
    }
    const r = level0.R.length, a = level0.A.length, b = level0.B.length;
    if (r < 2) return refuse('bad_input', 'at least two blocks are needed');
    if (a < 2 || b < 2) return refuse('bad_input', 'the horizontal and the vertical factors each need at least two levels');
    const absent = [];
    for (const R of level0.R) for (const A of level0.A) for (const B of level0.B) if (!cells.has([R, A, B].join(SEP))) absent.push({ block: R, horizontal: A, vertical: B });
    if (absent.length) return refuse('missing_plot', absent.length + ' plot(s) have no value (first: block ' + absent[0].block + ', ' + absent[0].horizontal + ', ' + absent[0].vertical + '): the design is unbalanced; fit a mixed model instead', { missing: absent });
    if (split.size) {
      const rows = [...cells.values()].flatMap(v => v.filter(x => split.has(x.unit)).map(x => x.row)).sort((p, q) => p - q);
      return refuse('unit_contradicts_error', split.size + ' unit(s) (' + unitBy.join(', ') + ') have rows in more than one plot (rows ' + rows.slice(0, 10).join(', ') + (rows.length > 10 ? ', ...' : '')
        + '): a unit lies in one plot (one block, one horizontal and one vertical level). Give the column or columns that name one unit across the whole table', { units: split.size, rows });
    }
    const nUnits = unitBy ? plotOf.size : cells.size;
    const repeated = [...cells.entries()].filter(([, v]) => v.length > 1);
    const warnings = [];
    if (repeated.length) {
      const rows = repeated.flatMap(([, v]) => v.map(x => x.row));
      if (duplicates === 'refuse') return refuse('repeated_plots', repeated.length + ' plot(s) have more than one value (rows ' + rows.slice(0, 10).join(', ') + (rows.length > 10 ? ', ...' : '') + '): each plot is one experimental unit; average them or give one value per plot', { rows, ...(unitBy ? { units: nUnits } : {}) });
      warnings.push({ code: 'averaged_repeated_plots', plots: repeated.length, rows, ...(unitBy ? { units: nUnits } : {}), message: repeated.length + ' plot(s) had several values; each was averaged to one value per plot (n is the number of plots)' });
    }
    if (!unitBy) warnings.push({ code: 'assumes_each_value_is_a_separate_unit', units: cells.size, message: 'No column was named as the experimental unit, so each plot (one block, one horizontal and one vertical level) was taken as one unit' });
    // the value of a plot: the mean of its rows; with named units the mean of its unit means
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    const plotValue = v => {
      if (!unitBy) return mean(v.map(x => x.y));
      const by = new Map();
      for (const x of v) { if (!by.has(x.unit)) by.set(x.unit, []); by.get(x.unit).push(x.y); }
      return mean([...by.values()].map(mean));
    };
    // one value per plot, in block, A, B order
    const D = { y: [], R: [], A: [], B: [] };
    for (const R of level0.R) for (const A of level0.A) for (const B of level0.B) {
      const v = cells.get([R, A, B].join(SEP));
      D.y.push(plotValue(v)); D.R.push(R); D.A.push(A); D.B.push(B);
    }
    const n = r * a * b;
    const t = sp.aov({ response: 'y', terms: ['A', 'B', 'A:B'], error: ['R', 'R:A', 'R:B'], factors: { A: true, B: true }, unit: ['R', 'A', 'B'], duplicates: 'refuse' }, D); // D holds one value per plot (above): the plot is stated as the unit
    for (const w of Array.isArray(t.warnings) ? t.warnings : []) warnings.push(w);
    const sR = t.stratum('R'), sA = t.stratum('R:A'), sB = t.stratum('R:B'), sW = t.stratum('Within');
    if (!t.balanced || !sR || !sA || !sB || !sW) return refuse('bad_input', 'the strata could not be separated'); // not reached with complete data
    const Ea = sA.residual, Eb = sB.residual, Ec = sW.residual;
    const total = D.y.reduce((s, y) => s + y, 0) / n, ssT = D.y.reduce((s, y) => s + (y - total) ** 2, 0);
    const term = (s, name, err, errName) => { const x = s.rows.find(q => q.term === name); return { source: name, df: x.df, ss: x.ss, ms: x.ms, F: num(x.ms / err.ms), p: pF(x.ms / err.ms, x.df, err.df), error: errName }; };
    const table = [
      { source: 'block', df: sR.residual.df, ss: sR.residual.ss, ms: sR.residual.ms, F: null, p: null, error: null }, // rows with no test: F and p null
      term(sA, 'A', Ea, 'Error(a)'),
      { source: 'Error(a)', df: Ea.df, ss: Ea.ss, ms: Ea.ms, F: null, p: null, error: null },
      term(sB, 'B', Eb, 'Error(b)'),
      { source: 'Error(b)', df: Eb.df, ss: Eb.ss, ms: Eb.ms, F: null, p: null, error: null },
      term(sW, 'A:B', Ec, 'Error(c)'),
      { source: 'Error(c)', df: Ec.df, ss: Ec.ss, ms: Ec.ms, F: null, p: null, error: null },
      { source: 'Total', df: n - 1, ss: ssT, ms: null, F: null, p: null, error: null },
    ];
    const sed = (comparison, parts, div) => {
      const s = satterthwaite(parts), se = Math.sqrt(2 * s.v / div), df = parts.filter(p => p.w !== 0).length === 1 ? parts.find(p => p.w !== 0).df : s.df;
      const t = tq(level, df);
      return { comparison, sed: se, df, lsd: t === null ? null : t * se };
    };
    const EA = { ms: Ea.ms, df: Ea.df }, EB = { ms: Eb.ms, df: Eb.df }, EC = { ms: Ec.ms, df: Ec.df };
    const seds = [
      sed('A', [{ w: 1, ...EA }], r * b),
      sed('B', [{ w: 1, ...EB }], r * a),
      sed('A within B', [{ w: b - 1, ...EC }, { w: 1, ...EA }], r * b),
      sed('B within A', [{ w: a - 1, ...EC }, { w: 1, ...EB }], r * a),
      sed('A:B', [{ w: a, ...EA }, { w: b, ...EB }, { w: a * b - a - b, ...EC }], r * a * b),
    ];
    const noDf = seds.filter(q => q.df === null).map(q => q.comparison);
    if (noDf.length) warnings.push({ code: 'sed_df_not_computable', comparisons: noDf, message: 'Every error mean square is 0, so the degrees of freedom and the LSD of ' + noDf.join(', ') + ' could not be computed' });
    const meanOf = keys => {
      const m = new Map();
      D.y.forEach((y, i) => { const k = keys.map(v => D[v][i]).join(SEP); const e = m.get(k) || { s: 0, c: 0 }; e.s += y; e.c++; m.set(k, e); });
      return [...m.entries()].map(([k, e]) => { const l = k.split(SEP), o = {}; keys.forEach((v, j) => { o[v === 'A' ? 'horizontal' : 'vertical'] = l[j]; }); return { ...o, mean: e.s / e.c, n: e.c }; });
    };
    return {
      ok: true, analysis: ANALYSIS, conventions: CONVENTIONS, level,
      names: { response, block, horizontal, vertical },
      levels: { block: level0.R, horizontal: level0.A, vertical: level0.B },
      n, nRows: N, r, a, b, unit: { stated: !!unitBy, by: unitBy ? unitBy.slice() : [block, horizontal, vertical], units: nUnits }, table, sed: seds,
      means: { horizontal: meanOf(['A']), vertical: meanOf(['B']), cells: meanOf(['A', 'B']) },
      warnings, strata: t.strata,
    };
  }

  return { analyse };
}
