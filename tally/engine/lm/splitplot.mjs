// Split-plot and other multi-stratum designs: the analysis of variance with error strata, as
// R's aov(y ~ terms + Error(block/A/B)). Plain JavaScript, no page, no dependency.
//
// Written from formulas only: Yates (1937) and Cochran and Cox (1957) ch. 7 (split-plot
// analysis); Nelder (1965), "The analysis of randomized experiments with orthogonal block
// structure", Proc. R. Soc. A 283 (strata as orthogonal projections); Heiberger (1989)
// Computation for the Analysis of Designed Experiments, ch. 9 (the projection algorithm: y and
// the treatment columns projected into each stratum, sequential sums of squares inside it).
//
// How: the error terms, read in order (block, block:A, block:A:B), each add the space of their
// unit indicators not yet spanned; the strata are these orthogonal pieces and the remainder
// ("Within"). In each stratum the response and every treatment column are projected; terms
// are fitted in order (Type I, as aov); a projected column that is numerically zero (below
// 1e-9 of its length) is not in that stratum. Each F uses the residual of its own stratum.
// With balanced data every term falls in one stratum; with unbalanced data a term can appear
// in more than one (as aov; such intra- and inter-unit tables are rarely what is wanted: the
// result says so in `balanced: false`, and a mixed model is the better analysis there).
//
// Usage:
//   const sp = createSplitPlot({ la, dist }); // dist = loadDist() (boost-dist.mjs), without it p is NaN; la (loadLinalg) for means only
//   const t = sp.aov({ response: 'y', terms: ['A', 'B', 'A:B'], error: 'block/A' }, data);
//   t.strata -> [{ name: 'block', df, rows: [{term, df, ss, ms, F, p}], residual: {df, ss, ms} },
//                { name: 'block:A', ... }, { name: 'Within', ... }]
// error: 'block/A/B' (nested: block, block:A, block:A:B) or a list of terms ['block', 'block:A'].
// Error variables are factors (any values; compared as text). model.missing 'drop' as lm.fit.
//
// Experimental units (job splitplot-units, 26 Nov 2026). The error term names the units down to
// the lowest one given; a treatment that varies inside that unit is tested in "Within", where
// every row counts as one unit. Several rows that share the lowest error unit AND the same level
// of every treatment factor (sub-samples: two leaves from one sub-plot) are therefore not
// independent units for that test: pooled, they give Error(b) the df of the sub-samples (26
// where the sub-plots give 8) and an error that is not the variation between units
// (pseudoreplication: Hurlbert 1984, Ecol. Monogr. 54: 187-211; the analysis on unit means:
// Steel and Torrie 1980, Gomez and Gomez 1984, sampling within plots). R's aov pools them without a word; this engine always says so.
// The data cannot say whether such rows are sub-samples or separately randomised units (two
// plots of one treatment in a block, as in a replicated block design, are real units): the
// user states the unit, and the caller passes it on, either in the error term (block/A/B) or
// by model.duplicates, which says what to do with such rows when a term with a factor is tested
// in Within. A numeric variable in the terms (not a factor) is one of two things, and the unit
// depends on which (fix round 2, 26 Nov 2026):
//   a measurement taken on each row (leaf area of each sub-sample): never part of what tells
//     rows apart (it does not make the sub-samples units); alone in Within it is the regression
//     inside units, which is tested on rows rightly; with 'average' it is averaged with the response.
//   a treatment level given to units (dose 0, 1, 2 per sub-plot, fitted as a slope): part of the
//     unit exactly as a factor level is (unit = error units x factor levels x treatment levels);
//     its test in Within is a treatment test, so rows that share it inside a unit are sub-samples,
//     and it is never averaged away (Steel and Torrie 1980 ch. 15 and Gomez and Gomez 1984 ch. 5
//     partition a quantitative factor into regression contrasts on the same units and error).
//   Which one it is: model.covariates = { dose: 'treatment', x: 'measured' } when the caller
//     knows; otherwise read from the layout: a treatment is laid out again in every replicate, so
//     a numeric variable that varies inside the error unit x factor cells and shows the same set
//     of values in every such cell of one factor combination (at least two cells) is a treatment
//     level; anything else is a measurement. The result lists both in `unit`.
//   A role read from the layout is a guess, and each guess can be wrong in a way that hides
//     sub-samples (fix round 3, 26 Nov 2026): a design with a lost sub-plot reads as measured,
//     and its treatment test would stay on the rows; a measured value that repeats the same set
//     in every cell (a 0/1 code, one of each per sub-plot) reads as a treatment, and the rows
//     that differ only in it would pass for units in the tests of the other treatments. So a
//     guess never decides in silence: wherever the other reading of a guessed variable would
//     show several rows of one unit in a test that Within makes on the rows, 'warn' adds
//     the warning 'repeated_rows_counted_as_units' with `guessed` (the variable) and `readAs`,
//     'refuse' (the default) refuses (reason 'repeated_units', `guessed`), and 'average' averages over the
//     doubt (a guessed treatment is averaged like a measurement: valid whichever it is, its own
//     test is lost and said so) with the warning 'covariate_role_guessed'. This can add a
//     warning to valid data (two numeric treatments crossed inside a unit, a measurement with
//     tied values); naming the unit (model.unit) removes it. A stated role settles the role, not
//     the unit (fix round 4): a variable stated 'measured' whose value is shared by rows inside a
//     unit (measured once per pen) is checked like one read as measured ('warn': `shared`).
//   'refuse' (default)  throws a TypeError with reason 'repeated_units' (rows, units listed;
//                       `guessed` when a guessed role is part of it): the engine's convention
//                       (stripplot.mjs 'repeated_plots', namedposthoc.mjs, glm/tweedie.mjs
//                       'units-repeated'). The default since 26 Nov 2026 (Daniel, Q102: "we will
//                       follow best practice"): the data cannot say what the rows are, so the
//                       caller must (the unit in the error term, 'average', 'units', 'warn', or
//                       covariates stated). Replicated block designs with real units (test/lm2,
//                       test/lm4, wrappers.mjs rcbd with several plots per cell) state 'units'.
//   'warn'              the rows are analysed as given, each row one unit, as R's aov, and the
//                       result carries the warning 'repeated_rows_counted_as_units' (units,
//                       rows, the terms it touches). The default before 26 Nov 2026.
//   'average'           each unit x treatment cell is replaced by its mean (the response and
//                       every measured covariate) before the analysis, always, also when the lowest unit
//                       is named and nothing is tested in Within (unequal numbers of rows per unit)
//                       (n is then the number of units; warning 'averaged_repeated_units'). With
//                       equal numbers of sub-samples the F tests are those of the full error
//                       term (block/A/B); with unequal numbers this is the unit-means analysis.
//                       Valid whichever the rows are (it only loses df if they were true units).
//   'units'             the user states that every row is its own experimental unit: analysed
//                       as given, without the warning.
// model.unit (fix round 4, 26 Nov 2026; Daniel, 26 Nov: the unit is stated in the column header):
//   the column, or the columns that together, name each experimental unit of the lowest stratum
//   (the sub-plot, or whatever the treatments tested in Within were given to), for example
//   unit: 'pen' or unit: ['block', 'A', 'B']. When stated it is authoritative and nothing is read
//   from the layout: rows that share a unit are sub-samples of it, whatever the other columns
//   are. With a term tested in Within, 'refuse' (default) refuses them, 'warn' analyses the rows
//   and warns, 'average' analyses the unit means: the response and every numeric variable of the
//   terms are averaged; a factor that differs between the rows of one unit (sex M/F of the
//   animals in a pen) has no mean and its terms are left out; both are flagged by the warning
//   'varies_within_unit' { variables, averaged, dropped }. 'units' says that each row is its own
//   unit and the stated unit is not used. One unit lies inside one unit of every error term: a
//   stated unit with rows in two whole plots (pens numbered again in each plot, unit: 'pen') is
//   refused with reason 'unit_contradicts_error'. The result has unit { by, stated: true, ... }.
//   The unit says nothing about the strata above it: a treatment given to larger units needs
//   those units in the error term (block/A/B), as before.
// When model.unit is not stated every role outside the error term is a guess, also that of a
//   factor: a factor is taken for a treatment given to its own units, and a measured code given
//   as text (sex "M"/"F", one of each in every sub-plot) is a factor and no treatment. Wherever
//   the other reading of a factor (a value recorded on each row) would show rows of one unit in
//   another treatment test that Within makes on the rows (a test of a treatment outside the
//   error term, such as B beside sex), the data cannot tell sub-samples from a factorial inside
//   the plot: 'refuse' (default) refuses (reason 'repeated_units', `guessed`), 'warn' and
//   'average' give the result with the warning 'unit_not_stated' { guessed, units, rows, terms,
//   readings } ('warn' also when a numeric role was guessed). One treatment factor inside the
//   error units (A, B, A:B with error block/A) depends on no guess and is analysed as before.
// When no treatment term is in Within (the lowest unit is named, as block/A/B, and the rows
// below it are sub-samples) nothing is tested against the sub-sampling error and the rows are
// left alone. The result carries n (units analysed), nRows (rows given), duplicates, warnings,
// unit { by (the variables that make a unit), treatments, measured (the numeric variables as read) }.
// 'average' that leaves a term with nothing to test adds the warning 'terms_lost_by_averaging'.

import { completeCases, isMissing } from './missing.mjs';
import { createLm, designMatrix } from './lm.mjs';
import { createEmm, adjustP } from './emm.mjs';

const bad = message => { throw new TypeError('splitplot: ' + message); };
const ZERO = 1e-9; // a projected vector shorter than this times its original length is zero
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

function errorTerms(error) {
  if (typeof error === 'string') {
    const parts = error.split('/').map(s => s.trim());
    if (parts.some(p => !p)) bad('the error term "' + error + '" is not of the form block/A/B');
    return parts.map((_, i) => parts.slice(0, i + 1).join(':'));
  }
  if (!Array.isArray(error) || error.length === 0) bad('give the error strata as "block/A" or a list of terms');
  return error.map(String);
}

// Small dense solves (Gaussian elimination, partial pivoting); null when singular.
function solve(A, b) {
  const k = A.length, M = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-12)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < k; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map((r, i) => r[k] / r[i]);
}
const solveT = (A, c) => solve(A[0].map((_, j) => A.map(r => r[j])), c); // g with A' g = c, so c' A^-1 xi = g' xi
// Satterthwaite (1946): the variance sum_s w_s xi_s with df (sum w xi)^2 / sum (w xi)^2 / df_s.
function satterthwaite(w, xi, df) {
  let v = 0, den = 0, bad = false;
  w.forEach((ws, s) => { if (ws === 0 || Math.abs(ws) < 1e-14) return; const t = ws * xi[s]; v += t; if (!(df[s] > 0)) bad = true; else den += t * t / df[s]; });
  if (bad || !(v > 0)) return { se: v > 0 ? Math.sqrt(v) : NaN, df: NaN };
  return { se: Math.sqrt(v), df: v * v / den };
}

export function createSplitPlot({ la, dist } = {}) {
  const pF = (f, d1, d2) => (dist && dist.fSf && d1 > 0 && d2 > 0 && Number.isFinite(f) ? dist.fSf(f, d1, d2) : NaN);

  function build(model, data) {
    if (!model || !data) bad('a model and data are needed');
    const eterms = errorTerms(model.error);
    const evars = Array.from(new Set(eterms.flatMap(t => t.split(':').map(s => s.trim()))));
    let missing = null;
    if ((model.missing ?? 'refuse') === 'drop') {
      const cc = completeCases({ ...model, terms: (model.terms || []).concat(evars, model.unit == null ? [] : [].concat(model.unit).map(String)) }, data);
      missing = { rule: 'drop', rows: cc.rows, dropped: cc.dropped, nDropped: cc.dropped.length, nOriginal: cc.nOriginal, levelsLost: cc.levelsLost };
      data = cc.data;
    } else if (model.missing != null && model.missing !== 'refuse') bad('missing must be "refuse" or "drop"');
    if (model.weights != null) bad('case weights are not supported with error strata');
    const rule = model.duplicates ?? 'refuse';
    if (!['warn', 'refuse', 'average', 'units'].includes(rule)) bad('duplicates must be "warn", "refuse", "average" or "units"');
    let r = core(model, data, eterms, evars);
    const nRows = r.inner.d.n, warnings = [];
    // Sub-samples: rows with the same error units, the same level of every treatment factor and
    // the same level of every numeric treatment. A value measured on each row is not part of the
    // key: it does not make the rows units (header: "A numeric variable in the terms").
    const d0 = r.inner.d, tvars = Array.from(new Set(d0.terms.flatMap(t => t.vars)));
    const isFactor = v => Object.prototype.hasOwnProperty.call(d0.factors, v);
    const fvars = tvars.filter(isFactor), cvars = tvars.filter(v => !isFactor(v));
    const cellsOf = vars => {
      const m = new Map();
      for (let i = 0; i < nRows; i++) { const key = vars.map(v => String(data[v][i])).join('\u0001'); if (!m.has(key)) m.set(key, []); m.get(key).push(i); }
      return Array.from(m.values());
    };
    const roles = model.covariates ?? {};
    for (const [v, role] of Object.entries(roles)) {
      if (role !== 'treatment' && role !== 'measured') bad('covariates: "' + v + '" must be "treatment" or "measured"');
      if (!cvars.includes(v)) bad('covariates: "' + v + '" is not a numeric variable of the terms');
    }
    // read from the layout: the same set of values in every error unit x factor cell of one factor combination
    const coarse = cellsOf(evars.concat(fvars));
    const laidOut = v => {
      const combos = new Map(); let varies = false;
      for (const g of coarse) {
        const set = Array.from(new Set(g.map(i => +data[v][i]))).sort((a, b) => a - b).join('\u0001');
        if (set.includes('\u0001')) varies = true;
        const k = fvars.map(f => String(data[f][g[0]])).join('\u0001');
        if (!combos.has(k)) combos.set(k, []);
        combos.get(k).push(set);
      }
      return varies && Array.from(combos.values()).every(sets => sets.length >= 2 && sets.every(x => x === sets[0]));
    };
    let applied = cvars.filter(v => (roles[v] ? roles[v] === 'treatment' : laidOut(v))), measured = cvars.filter(v => !applied.includes(v));
    let unit = { by: Array.from(new Set(evars.concat(fvars, applied))), treatments: applied, measured };
    const rowNo = i => (missing ? missing.rows[i] : i) + 1; // rows as the user gave them
    const show = rows => rows.slice(0, 10).join(', ') + (rows.length > 10 ? ', ...' : '');
    const last = r.inner.strata[r.inner.strata.length - 1], lastTable = r.tables[r.tables.length - 1];
    const inWithin = last && !last.Q ? lastTable.rows.map(x => x.term) : [], varsOf = label => d0.terms.find(t => t.label === label).vars;
    const unitCols = model.unit == null ? null : [].concat(model.unit).map(String);
    if (unitCols) {
      // The unit is stated (fix round 4): rows that share it are sub-samples of one unit, whatever the other columns are.
      if (!unitCols.length) bad('unit: give the column (or columns) that name each experimental unit');
      for (const v of unitCols) {
        const c = data[v];
        if (!c || typeof c === 'string' || c.length !== nRows) bad('the unit column "' + v + '" is missing or has the wrong length');
        for (let i = 0; i < nRows; i++) if (isMissing(c[i])) bad('the unit column "' + v + '" has a missing value (row ' + rowNo(i) + ')');
      }
      unit = { by: unitCols, stated: true, treatments: applied, measured };
    }
    if (unitCols && rule !== 'units') {
      const named = unitCols.map(v => '"' + v + '"').join(', '), groups = cellsOf(unitCols), repeated = groups.filter(g => g.length > 1);
      // one unit lies inside one unit of every error term: a unit with rows in two whole plots is not the unit of this design
      for (const t of eterms) {
        const vars = t.split(':').map(x => x.trim()), key = i => vars.map(v => String(data[v][i])).join('\u0001');
        const split = groups.filter(g => g.some(i => key(i) !== key(g[0])));
        if (!split.length) continue;
        const rows = split.flat().map(rowNo);
        const e = new TypeError('splitplot: the unit (' + named + ') does not fit the error term: ' + split.length + ' unit(s) have rows in more than one ' + t + ' (rows ' + show(rows)
          + '). One experimental unit lies inside one ' + t + '. Give every column needed to name one unit (for example the plot and the pen, when pens are numbered again in each plot), or correct the error term');
        e.reason = 'unit_contradicts_error'; e.rows = rows; e.units = split.length; e.errorTerm = t;
        throw e;
      }
      // whenever a stated unit has several rows (fix round 5): also with nothing tested in Within, where unequal numbers of
      // rows per unit weight the units unequally in the tests of the strata above (terms A, error block/A, pens of 1 to 3 animals)
      if (repeated.length) {
        const all = Array.from(new Set(r.tables.flatMap(t => t.rows.map(x => x.term))));
        const rows = repeated.flat().map(rowNo), tested = (inWithin.length ? inWithin : all).join(', ');
        if (rule === 'refuse') {
          const e = new TypeError('splitplot: ' + repeated.length + ' unit(s) (' + named + ') have more than one row (rows ' + show(rows) + '): rows of one unit are not independent values for the test of ' + tested
            + '. Give one value per unit, or set duplicates to "average" (the mean of each unit) or "units" (each row is its own experimental unit)');
          e.reason = 'repeated_units'; e.rows = rows; e.units = repeated.length;
          throw e;
        }
        if (rule === 'warn') {
          warnings.push({ code: 'repeated_rows_counted_as_units', units: repeated.length, rows, terms: inWithin.length ? inWithin : all,
            message: repeated.length + ' unit(s) (' + named + ') have more than one row (rows ' + show(rows) + '); every row is counted as its own experimental unit in the test of ' + tested
              + (inWithin.length ? ', so the df are too large' : ', so units with more rows count for more') + '. Average the rows of each unit (duplicates "average")' });
        } else {
          // 'average': one row per stated unit. The response and every numeric variable of the terms are averaged; a factor
          // that differs between the rows of one unit cannot be a treatment given to that unit and has no mean: its terms are left out.
          const differs = v => groups.some(g => g.some(i => String(data[v][i]) !== String(data[v][g[0]])));
          const varying = tvars.filter(differs), averaged = varying.filter(v => !isFactor(v)), dropped = varying.filter(isFactor);
          const mean = c => groups.map(g => g.reduce((a, i) => a + +c[i], 0) / g.length), reduced = {};
          for (const [k, c] of Object.entries(data)) reduced[k] = c != null && typeof c !== 'string' && c.length === nRows ? groups.map(g => c[g[0]]) : c;
          reduced[model.response] = mean(data[model.response]);
          for (const v of averaged) reduced[v] = mean(data[v]);
          const sizes = groups.map(g => g.length), equal = sizes.every(k => k === sizes[0]);
          warnings.push({ code: 'averaged_repeated_units', units: repeated.length, rows, equalSizes: equal,
            message: repeated.length + ' unit(s) had several rows; each was averaged to one value per unit (n is the number of units, ' + groups.length + ', not the ' + nRows + ' rows)' });
          if (varying.length) warnings.push({ code: 'varies_within_unit', variables: varying, averaged, dropped,
            message: [averaged.length ? averaged.join(', ') + ' differ(s) between the rows of one unit: the mean of each unit was used' : '',
              dropped.length ? dropped.join(', ') + ' differ(s) between the rows of one unit and has no mean: it was left out of the analysis of the unit means' : ''].filter(Boolean).join('; ') });
          const before = Array.from(new Set(r.tables.flatMap(t => t.rows.map(x => x.term))));
          const kept = dropped.length ? { ...model, terms: d0.terms.filter(t => !t.vars.some(v => dropped.includes(v))).map(t => t.label) } : model;
          data = reduced;
          r = core(kept, data, eterms, evars);
          const lost = before.filter(term => !r.tables.some(t => t.rows.some(x => x.term === term)));
          if (lost.length) warnings.push({ code: 'terms_lost_by_averaging', terms: lost,
            message: 'after averaging to one value per unit nothing is left to test for ' + lost.join(', ') + ' (it varied only between the rows of one unit)' });
        }
      }
    } else if (!unitCols && rule !== 'units') {
      // A role read from the layout is a guess (fix round 3). Where the other reading of a guessed
      // variable would show rows repeated inside a unit for a test that Within makes on the rows,
      // the guess must not decide in silence:
      //   read as measured (a lost level breaks the layout): rows that share its value inside an
      //     error unit x factor cell would be sub-samples for its own test, were it a treatment;
      //   read as a treatment (a 0/1 code laid out alike in every unit): rows that differ only in
      //     it would be sub-samples, were it measured, for every other treatment term in Within:
      //     a term without it, or a term that crosses it with a treatment that changes inside the
      //     error units (B:sex; not A:dose with A a whole-plot factor, which is the slope inside
      //     units whichever dose is).
      const guesses = [], errorCells = cellsOf(evars);
      const changesInside = u => !evars.includes(u) && errorCells.some(g => g.some(i => String(data[u][i]) !== String(data[u][g[0]])));
      // A stated role settles the role, not the unit (fix round 4): a variable stated 'measured' whose value is shared
      // by rows inside a unit (measured once per pen) gets the same check as one read as measured.
      for (const v of cvars.filter(c => roles[c] !== 'treatment')) {
        const asTreatment = applied.includes(v), others = u => u !== v && (isFactor(u) || applied.includes(u));
        const terms = inWithin.filter(label => { const vs = varsOf(label); return asTreatment ? (vs.includes(v) ? vs.some(u => others(u) && changesInside(u)) : vs.some(others)) : vs.includes(v) && !vs.some(others); });
        if (!terms.length) continue;
        const cells = cellsOf(asTreatment ? unit.by.filter(u => u !== v) : unit.by.concat([v])).filter(g => g.length > 1);
        if (cells.length) guesses.push({ variable: v, readAs: asTreatment ? 'treatment' : 'measured', stated: !!roles[v], units: cells.length, rows: cells.flat().map(rowNo), terms });
      }
      const nameUnit = 'Name the unit (unit: the column or columns that name each experimental unit)';
      const say = g => (g.readAs === 'treatment'
        ? '"' + g.variable + '" was not stated to be a treatment or a measurement. It was read as a treatment given to units, because its values are laid out alike in every plot. If it is a value recorded on each row instead, '
          + g.units + ' unit(s) have more than one row (rows ' + show(g.rows) + ') and the test of ' + g.terms.join(', ') + ' counts rows of one unit as units. '
          + nameUnit + ', or state covariates { ' + g.variable + ': "treatment" } or { ' + g.variable + ': "measured" }'
        : '"' + g.variable + '" ' + (g.stated ? 'is stated to be a value measured on each row' : 'was not stated to be a treatment or a measurement. It was read as a value measured on each row') + ', but ' + g.units + ' group(s) of rows share one value of it (rows ' + show(g.rows)
          + '). If that value belongs to a unit that holds those rows (a treatment given to the unit, or something measured once on it, as on a pen or a pot), the rows are sub-samples of that unit and the test of ' + g.terms.join(', ') + ' counts them as units. '
          + nameUnit + (g.stated ? '' : ', or state covariates { ' + g.variable + ': "treatment" } if it is a treatment given to units'));
      const unstatedOf = list => list.filter(g => !g.stated).map(g => g.variable), sharedOf = list => list.filter(g => g.stated).map(g => g.variable);
      if (rule === 'average' && guesses.some(g => g.readAs === 'treatment')) {
        // average over the doubt: a guessed treatment is averaged like a measurement, which is valid whichever it is (its own test is lost, and said so)
        const doubted = guesses.filter(g => g.readAs === 'treatment').map(g => g.variable);
        applied = applied.filter(v => !doubted.includes(v)); measured = cvars.filter(v => !applied.includes(v));
        unit = { by: Array.from(new Set(evars.concat(fvars, applied))), treatments: applied, measured };
      }
      const isTreatment = v => isFactor(v) || applied.includes(v);
      const groups = cellsOf(unit.by), repeated = groups.filter(g => g.length > 1);
      // the treatment terms that Within tests on the rows (a measured covariate alone is the regression inside units)
      const onRows = inWithin.filter(label => varsOf(label).some(isTreatment));
      const primary = repeated.length > 0 && onRows.length > 0;
      if (guesses.length && !(rule === 'refuse' && primary)) {
        if (rule === 'refuse') {
          const g = guesses[0];
          const e = new TypeError('splitplot: ' + guesses.map(say).join('. ') + '. Or give one value per unit, or set duplicates to "average" (unit means) or "units" (each row is its own experimental unit)');
          e.reason = 'repeated_units'; e.rows = g.rows; e.units = g.units;
          if (unstatedOf(guesses).length) e.guessed = unstatedOf(guesses);
          if (sharedOf(guesses).length) e.shared = sharedOf(guesses);
          throw e;
        }
        // 'average' with a stated role: the rows are averaged over the units the roles give (larger units, valid either way), which the averaging warning says
        for (const g of guesses) if (rule === 'warn' || !g.stated) warnings.push({ code: rule === 'warn' ? 'repeated_rows_counted_as_units' : 'covariate_role_guessed', units: g.units, rows: g.rows, terms: g.terms, ...(g.stated ? { shared: g.variable } : { guessed: g.variable }), readAs: g.readAs,
          message: say(g) + (rule === 'average' ? '. The rows were averaged as if it were a measurement, which is valid either way' : '') });
      }
      if (repeated.length && (rule === 'average' || onRows.length)) {
        const rows = repeated.flat().map(rowNo), tested = onRows.join(', ');
        const shown = show(rows);
        if (rule === 'refuse') {
          // a numeric variable read as measured, not stated, in a term tested on these rows: were it a treatment given to units (a lost sub-plot) the rows may be units; say how to state it
          const unstated = measured.filter(v => !roles[v] && !guesses.some(g => g.variable === v) && onRows.some(label => varsOf(label).includes(v)));
          const e = new TypeError('splitplot: ' + repeated.length + ' unit(s) have more than one row with the same treatment (rows ' + shown + '): rows inside one unit are not independent values for the test of ' + tested
            + '; give one value per unit, name the unit in the error term, or set duplicates to "average" (unit means) or "units" (each row is its own experimental unit)'
            + (guesses.length ? '. Also: ' + guesses.map(say).join('. ') : '')
            + unstated.map(v => '. "' + v + '" was read from the layout as a value measured on each row; if it is a treatment given to units, state it: covariates { ' + v + ': "treatment" }').join(''));
          e.reason = 'repeated_units'; e.rows = rows; e.units = repeated.length;
          if (unstatedOf(guesses).length || unstated.length) e.guessed = unstatedOf(guesses).concat(unstated);
          if (sharedOf(guesses).length) e.shared = sharedOf(guesses);
          throw e;
        }
        if (rule === 'warn') {
          warnings.push({ code: 'repeated_rows_counted_as_units', units: repeated.length, rows, terms: onRows,
            message: repeated.length + ' unit(s) have more than one row with the same treatment (rows ' + shown + '); every row is counted as its own experimental unit in the test of ' + tested
              + '. If the rows are repeated measurements of one unit the df are too large: name the unit in the error term or average the rows (duplicates "average")' });
        } else {
          // 'average': one row per unit; the response and every measured covariate are averaged (a treatment level is the same on every row of its unit)
          const mean = c => groups.map(g => g.reduce((a, i) => a + c[i], 0) / g.length), reduced = {};
          for (const [k, c] of Object.entries(data)) reduced[k] = c != null && typeof c !== 'string' && c.length === nRows ? groups.map(g => c[g[0]]) : c;
          reduced[model.response] = mean(data[model.response]);
          for (const v of measured) reduced[v] = mean(data[v]);
          const sizes = groups.map(g => g.length), equal = sizes.every(k => k === sizes[0]);
          warnings.push({ code: 'averaged_repeated_units', units: repeated.length, rows, equalSizes: equal,
            message: repeated.length + ' unit(s) had several rows with the same treatment; each was averaged to one value per unit (n is the number of units, ' + groups.length + ', not the ' + nRows + ' rows)' });
          const before = Array.from(new Set(r.tables.flatMap(t => t.rows.map(x => x.term))));
          data = reduced;
          r = core(model, data, eterms, evars);
          const lost = before.filter(term => !r.tables.some(t => t.rows.some(x => x.term === term)));
          if (lost.length) warnings.push({ code: 'terms_lost_by_averaging', terms: lost,
            message: 'after averaging to one value per unit nothing is left to test for ' + lost.join(', ') + ' (it varied only between the rows of one unit); if it is a treatment given to smaller units, name it so (covariates: "treatment") or name those units in the error term' });
        }
      }
      // The unit is not stated (fix round 4). A factor outside the error term is taken for a treatment given to its own
      // units; that too is a guess (sex recorded as "M"/"F" on two animals of one pen is a factor and is no treatment).
      // Were it a value recorded on each row, rows that differ only in it would be sub-samples for every other treatment
      // test that Within makes on the rows. The data cannot tell this from a factorial inside the plot, so a result
      // that hangs on it is refused ('refuse') or carries the warning 'unit_not_stated' ('warn', 'average').
      // Checked on the rows as analysed (after 'average', the unit means): averaging to the units that the roles give does not settle it.
      const fguess = [], now = r.inner, lastNow = now.strata[now.strata.length - 1], averagedNow = now.d.n !== nRows;
      const withinNow = lastNow && !lastNow.Q ? r.tables[r.tables.length - 1].rows.map(x => x.term) : [];
      const cellsNow = vars => {
        const m = new Map();
        for (let i = 0; i < now.d.n; i++) { const key = vars.map(v => String(now.data[v][i])).join('\u0001'); if (!m.has(key)) m.set(key, []); m.get(key).push(i); }
        return Array.from(m.values());
      };
      for (const v of fvars.filter(f => !evars.includes(f))) {
        const other = u => u !== v && isTreatment(u) && changesInside(u);
        const terms = withinNow.filter(label => varsOf(label).some(other));
        if (!terms.length) continue;
        const cells = cellsNow(unit.by.filter(u => u !== v)).filter(g => g.length > 1);
        if (cells.length) fguess.push({ variable: v, units: cells.length, rows: averagedNow ? [] : cells.flat().map(rowNo).sort((x, y) => x - y), terms });
      }
      // Manager's decision, fix round 5 (Daniel, 26 Nov: the user states the unit): the guesses above cannot be complete
      // (two codes recorded on each row, a row covariate stated 'treatment'), so without a stated unit every result with a
      // term tested in Within, where each row counts as one unit, carries 'unit_not_stated'. The refusals above stay.
      const depends = fguess.concat(rule === 'warn' ? guesses.filter(g => !g.stated) : []);
      const guessed = Array.from(new Set(depends.map(g => g.variable)));
      const detail = (guessed.length ? ' The result depends on what ' + guessed.map(v => '"' + v + '"').join(', ') + ' ' + (guessed.length > 1 ? 'are' : 'is') + '.' : '')
        + fguess.map(g => ' If "' + g.variable + '" is something recorded on each row and not a treatment given to its own units, ' + g.units + ' group(s) of ' + (averagedNow ? 'unit means are one unit each' : 'rows are one unit each (rows ' + show(g.rows) + ')') + ' and the test of ' + g.terms.join(', ') + ' counts them as units.').join('')
        + (guessed.length && Object.keys(roles).length ? ' The stated roles (' + Object.entries(roles).map(([v, role]) => v + ': ' + role).join(', ') + ') were taken as stated.' : '');
      if (rule === 'refuse' && fguess.length) {
        const most = fguess.reduce((a, g) => (g.units > a.units ? g : a));
        const e = new TypeError('splitplot: the experimental unit is not stated.' + detail + ' ' + nameUnit + ', or set duplicates to "units" (each row is its own experimental unit)');
        e.reason = 'repeated_units'; e.rows = most.rows; e.units = most.units; e.guessed = guessed;
        throw e;
      }
      if (withinNow.length) {
        const most = depends.length ? depends.reduce((a, g) => (g.units > a.units ? g : a)) : null;
        warnings.push({ code: 'unit_not_stated', terms: withinNow,
          ...(most ? { guessed, units: most.units, rows: most.rows, readings: depends.map(g => ({ variable: g.variable, units: g.units, terms: g.terms })) } : {}),
          message: 'Tally was not told which column names each experimental unit, so each of the ' + now.d.n + (averagedNow ? ' averaged values' : ' rows') + ' counts as one unit in the test of ' + withinNow.join(', ')
            + '. Name the unit (unit: the column or columns that name each experimental unit), or say that each row is its own unit (duplicates "units").' + detail });
      }
    }
    const tables = r.tables;
    const out = { model, missing, n: r.inner.d.n, nRows, duplicates: rule, unit, warnings, strata: tables, balanced: r.balanced, stratum: name => tables.find(t => t.name === name) };
    return { out, inner: r.inner };
  }

  // The strata analysis of the rows as given (every row one unit of the Within stratum).
  function core(model, data, eterms, evars) {
    const d = designMatrix({ response: model.response, terms: model.terms || [], factors: model.factors, contrasts: model.contrasts }, data);
    const n = d.n;
    for (const v of evars) {
      const c = data[v];
      if (!c || c.length !== n) bad('the error variable "' + v + '" is missing or has the wrong length');
      for (let i = 0; i < n; i++) if (isMissing(c[i])) bad('the error variable "' + v + '" has a missing value (row ' + (i + 1) + ')');
    }
    // Strata: orthonormal bases, built by Gram-Schmidt (twice) on the unit indicators of each error term.
    const basis = [new Array(n).fill(1 / Math.sqrt(n))]; // the mean
    const ortho = (v, against) => {
      for (let pass = 0; pass < 2; pass++) for (const b of against) { const c = dot(b, v); for (let i = 0; i < n; i++) v[i] -= c * b[i]; }
      return v;
    };
    const strata = [];
    for (const t of eterms) {
      const vars = t.split(':').map(s => s.trim());
      const ids = new Map(), unit = Array.from({ length: n }, (_, i) => {
        const key = vars.map(v => String(data[v][i])).join('\u0001');
        if (!ids.has(key)) ids.set(key, ids.size);
        return ids.get(key);
      });
      const vecs = [];
      for (let u = 0; u < ids.size; u++) {
        const v = unit.map(k => +(k === u)), size = Math.sqrt(dot(v, v));
        ortho(v, basis.concat(vecs));
        const len = Math.sqrt(dot(v, v));
        if (len > ZERO * size) vecs.push(v.map(x => x / len));
      }
      basis.push(...vecs);
      strata.push({ name: vars.join(':'), Q: vecs });
    }
    const spanned = basis.length;
    if (spanned < n) strata.push({ name: 'Within', Q: null, dim: n - spanned }); // none when every unit is one row
    // Projection into a stratum: Q Q' v, or for Within v minus every other stratum's part.
    const project = (s, v) => {
      const out = new Array(n).fill(0);
      const add = (Q, sign) => { for (const b of Q) { const c = dot(b, v) * sign; for (let i = 0; i < n; i++) out[i] += c * b[i]; } };
      if (s.Q) add(s.Q, 1);
      else { for (let i = 0; i < n; i++) out[i] = v[i]; add(basis, -1); }
      return out;
    };
    const cols = d.names.map((_, j) => d.X.map(r => r[j]));
    const tables = [], seen = new Map();
    for (const s of strata) {
      const dim = s.Q ? s.Q.length : s.dim, ys = project(s, d.y), fitted = [], rows = [];
      d.terms.forEach(term => {
        let df = 0, ss = 0;
        for (const j of term.columns) {
          const size = Math.sqrt(dot(cols[j], cols[j]));
          if (!(size > 0)) continue;
          const v = ortho(project(s, cols[j]), fitted), len = Math.sqrt(dot(v, v));
          if (!(len > ZERO * size)) continue;
          const b = v.map(x => x / len), c = dot(b, ys);
          fitted.push(b); df++; ss += c * c;
        }
        if (df > 0) { rows.push({ term: term.label, df, ss, ms: ss / df }); seen.set(term.label, (seen.get(term.label) || 0) + 1); }
      });
      const rdf = dim - fitted.length, rss = Math.max(0, dot(ys, ys) - rows.reduce((a, r) => a + r.ss, 0));
      const ms = rdf > 0 ? rss / rdf : NaN;
      rows.forEach(r => { r.F = rdf > 0 ? r.ms / ms : NaN; r.p = pF(r.F, r.df, rdf); });
      tables.push({ name: s.name, df: dim, rows, residual: { df: rdf, ss: rdf > 0 ? rss : 0, ms } });
    }
    const balanced = Array.from(seen.values()).every(k => k === 1);
    return { tables, balanced, inner: { model, data, d, strata, basis, eterms, tables } };
  }

  function aov(model, data) { return build(model, data).out; }

  // Estimated marginal means and their standard errors with the error strata (the error terms
  // random). Written from Nelder (1965) and Bailey (2008), Design of Comparative Experiments,
  // ch. 10 (orthogonal block structure): Var(a'y) = sum over strata of xi_s |P_s a|^2, where
  // xi_s is the stratum variance (estimated by the stratum residual mean square) and P_s the
  // projection on the stratum; the grand-mean direction has xi_0 = sum_k c_0k sigma2_k (the
  // variance components solved from E[xi_s] = sum_k c_sk sigma2_k). df by Satterthwaite (1946)
  // over the xi_s. Balanced designs only (orthogonal block structure, every treatment term in
  // one stratum): there the least-squares means are the generalised least-squares means and
  // equal those of the REML mixed model when no variance component is negative. Otherwise refused
  // (reason 'unbalanced'): the mixed engine (engine/mixed) is the analysis.
  //   sp.means({ response, terms, error, factors?, missing? }, data, specs, { level, levels, weights })
  //   -> { strata (as aov), components: [{ term, variance }], negativeComponent, stratumVariance,
  //        rows: [{ levels, label, estimate, se, df, lower, upper }], ... }
  //   sp.contrast(means, 'pairwise' | 'trt.vs.ctrl' | { name: [c] }, { by, ref, refIndex, adjust, level })
  //   adjust: none, bonferroni, holm, sidak (Tukey and Dunnett do not hold with Satterthwaite df).
  function means(model, data, specs = [], options = {}) {
    if (!la) bad('means needs the linear algebra module: createSplitPlot({ la, dist })');
    if (model && model.intercept === false) bad('means need a model with an intercept');
    const { out, inner } = build(model, data);
    const { d, strata, basis, eterms, tables } = inner, n = d.n;
    const refuse = why => { const e = new TypeError('splitplot: ' + why + '; fit a mixed model instead (engine/mixed)'); e.reason = 'unbalanced'; throw e; };
    if (!out.balanced) refuse('a treatment term falls in more than one stratum (unbalanced data)');
    const lm = createLm({ la, dist }), emm = createEmm({ la, dist });
    const fit = lm.fit({ response: model.response, terms: inner.model.terms || [], factors: model.factors, contrasts: model.contrasts }, inner.data); // inner.model: the terms analysed (a factor that differs inside a stated unit is left out)
    const inStrata = tables.reduce((s, t) => s + t.rows.reduce((u, r) => u + r.df, 0), 0);
    if (inStrata + 1 !== fit.rank) refuse('the treatment terms are not orthogonal to the error strata');
    // unit indicators of each error term, as lists of rows
    const units = eterms.map(t => {
      const vars = t.split(':').map(s => s.trim()), m = new Map();
      for (let i = 0; i < n; i++) { const k = vars.map(v => String(inner.data[v][i])).join('\u0001'); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }
      return Array.from(m.values());
    });
    units.forEach((list, k) => { if (list.some(rows => rows.length !== list[0].length)) refuse('the units of ' + eterms[k] + ' are of unequal size'); });
    const zz = (k, u, v) => units[k].reduce((s, rows) => { let a = 0, b = 0; for (const i of rows) { a += u[i]; b += v[i]; } return s + a * b; }, 0); // u'Z_k Z_k' v
    // orthogonal block structure: Q_s' Z_k Z_k' Q_s = c_sk I for every explicit stratum s and error term k
    const C = [];
    strata.forEach(s => {
      if (!s.Q) return;
      if (s.Q.length === 0) refuse('the error term ' + s.name + ' adds no units');
      const row = eterms.map((_, k) => {
        const c = zz(k, s.Q[0], s.Q[0]), tol = 1e-8 * Math.max(1, c);
        for (let i = 0; i < s.Q.length; i++) for (let j = i; j < s.Q.length; j++) {
          const v = zz(k, s.Q[i], s.Q[j]);
          if (Math.abs(v - (i === j ? c : 0)) > tol) refuse('the error units are of unequal size or not orthogonal (no orthogonal block structure)');
        }
        return c;
      });
      C.push(row.concat([1]));
    });
    const hasWithin = !strata[strata.length - 1].Q;
    const xiOf = tables.map(t => t.residual.ms), dfOf = tables.map(t => t.residual.df);
    // variance components sigma2_k (k = each error term, then the residual): solve C sigma2 = xi
    let A = C.map(r => r.slice()), b = xiOf.slice(0, C.length);
    if (hasWithin) { A.push(eterms.map(() => 0).concat([1])); b.push(xiOf[xiOf.length - 1]); }
    else { A = A.map(r => r.slice(0, -1)); } // no Within: the residual variance is not separable from the last error term
    if (A.length !== A[0].length) refuse('the variance components cannot be separated in this design');
    const ones = new Array(n).fill(1), c0 = eterms.map((_, k) => zz(k, ones, ones) / n).concat(hasWithin ? [1] : []);
    // xi_0 = c0' sigma2 = c0' A^-1 xi: weights g on the stratum variances
    const g = solveT(A, c0);
    if (!g) refuse('the variance components cannot be separated in this design');
    const sigma2 = solve(A, b);
    const components = eterms.map((t, k) => ({ term: t, variance: sigma2[k] })).concat(hasWithin ? [{ term: 'Residual', variance: sigma2[sigma2.length - 1] }] : []);
    const em = emm.emmeans(fit, specs, { levels: options.levels, weights: options.weights, level: options.level });
    const level = em.level, kept = fit.coefficients.map((v, j) => (Number.isNaN(v) ? -1 : j)).filter(j => j >= 0);
    const X = d.X;
    const vecOf = l => { // a = X (X'X)^- l: the observation weights of l'b
      const u = kept.map(j => kept.reduce((s, k) => s + fit.unscaledCov[j][k] * l[k], 0));
      return X.map(r => kept.reduce((s, j, a) => s + r[j] * u[a], 0));
    };
    const varOf = a => { // { coef: per-stratum weights on xi } -> se, df
      const w = new Array(tables.length).fill(0);
      let total = dot(a, a), sum1 = 0;
      for (let i = 0; i < n; i++) sum1 += a[i];
      const m2 = sum1 * sum1 / n; total -= m2;
      let si = 0;
      strata.forEach((s, k) => { if (!s.Q) return; let q = 0; for (const v of s.Q) { const c = dot(v, a); q += c * c; } w[k] = q; si += q; });
      if (hasWithin) w[w.length - 1] = Math.max(0, total - si);
      g.forEach((gk, k) => { w[k] += m2 * gk; }); // the grand-mean direction
      return satterthwaite(w, xiOf, dfOf);
    };
    const tq = df => (dist && dist.tInv && df > 0 ? dist.tInv(1 - (1 - level) / 2, df) : NaN);
    const vectors = [];
    const rows = em.rows.map((r, i) => {
      if (!r.estimable) { vectors.push(null); return { levels: r.levels, label: r.label, estimate: NaN, se: NaN, df: NaN, lower: NaN, upper: NaN, estimable: false }; }
      const a = vecOf(em.L[i]), v = varOf(a), t = tq(v.df);
      vectors.push(a);
      return { levels: r.levels, label: r.label, estimate: r.estimate, se: v.se, df: v.df, lower: r.estimate - t * v.se, upper: r.estimate + t * v.se, estimable: true };
    });
    return { ...out, specs: em.specs, level, components, negativeComponent: components.some(c => c.variance < 0),
      stratumVariance: tables.map(t => ({ name: t.name, variance: t.residual.ms, df: t.residual.df })), rows, _vectors: vectors, _varOf: varOf };
  }

  function contrast(m, method = 'pairwise', options = {}) {
    if (!m || !m._varOf) bad('contrast needs the result of means');
    const adjust = options.adjust ?? 'none', level = options.level ?? m.level;
    if (!['none', 'bonferroni', 'holm', 'sidak'].includes(adjust)) bad('adjust must be none, bonferroni, holm or sidak with error strata');
    if (!(level > 0 && level < 1)) bad('a confidence level must be between 0 and 1');
    const by = options.by ? [].concat(options.by) : [];
    for (const f of by) if (!m.specs.includes(f)) bad('"' + f + '" is not one of the factors of these means');
    const within = m.specs.filter(f => !by.includes(f));
    const groups = new Map();
    m.rows.forEach((r, i) => { const k = by.map(f => String(r.levels[f])).join('\u0001'); if (!groups.has(k)) groups.set(k, { by: Object.fromEntries(by.map(f => [f, r.levels[f]])), at: [] }); groups.get(k).at.push(i); });
    const out = [];
    for (const gr of groups.values()) {
      const k = gr.at.length, label = i => within.map(f => String(m.rows[gr.at[i]].levels[f])).join(' ') || m.rows[gr.at[i]].label;
      const unit = (i, j) => { const c = new Array(k).fill(0); c[i] = 1; c[j] = -1; return c; };
      const set = [];
      if (method === 'pairwise') { for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) set.push({ name: label(i) + ' - ' + label(j), c: unit(i, j) }); }
      else if (method === 'trt.vs.ctrl') {
        if (options.ref !== undefined && options.refIndex !== undefined) bad('give the control by ref or by refIndex, not both');
        let ref = options.refIndex ?? 0;
        if (options.ref !== undefined) { const f = [...Array(k).keys()].filter(i => label(i) === String(options.ref)); if (f.length !== 1) bad('the control "' + options.ref + '" is not one of the means'); ref = f[0]; }
        if (!(Number.isInteger(ref) && ref >= 0 && ref < k)) bad('refIndex is out of range');
        for (let i = 0; i < k; i++) if (i !== ref) set.push({ name: label(i) + ' - ' + label(ref), c: unit(i, ref) });
      } else if (method && typeof method === 'object') {
        for (const [name, c] of Object.entries(method)) { if (!Array.isArray(c) || c.length !== k) bad('the contrast "' + name + '" needs ' + k + ' coefficients'); set.push({ name, c }); }
      } else bad('the method must be pairwise, trt.vs.ctrl or a set of contrasts');
      const rows = set.map(({ name, c }) => {
        let est = 0, a = new Array(m.n).fill(0), ok = true;
        c.forEach((u, i) => { if (u === 0) return; const r = m.rows[gr.at[i]], v = m._vectors[gr.at[i]]; if (!v) { ok = false; return; } est += u * r.estimate; for (let q = 0; q < a.length; q++) a[q] += u * v[q]; });
        if (!ok) return { contrast: name, by: gr.by, estimate: NaN, se: NaN, df: NaN, t: NaN, p: NaN, lower: NaN, upper: NaN, estimable: false };
        const v = m._varOf(a), t = est / v.se, df = v.df;
        const p = dist && dist.tTwoSided && df > 0 && Number.isFinite(t) ? dist.tTwoSided(t, df) : NaN;
        const q = dist && dist.tInv && df > 0 ? dist.tInv(1 - (1 - level) / 2, df) : NaN;
        return { contrast: name, by: gr.by, coefficients: c, estimate: est, se: v.se, df, t, p, lower: est - q * v.se, upper: est + q * v.se, estimable: true };
      });
      const adj = adjustP(rows.map(r => r.p), adjust);
      rows.forEach((r, i) => { r.pAdjusted = adj[i]; });
      out.push(...rows);
    }
    return { method: typeof method === 'string' ? method : 'custom', adjust, by, level, rows: out, warnings: m.warnings || [] };
  }

  return { aov, means, contrast, errorTerms };
}
