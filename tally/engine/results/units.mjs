// Tally engine, results (units): the one reader of the unit column for the batch 4 ids (describe.mjs, fits.mjs plateau,
// nondetects.mjs). MIT, Copyright (c) 2026 Daniel Brady.
// The column that says which holder (cage, plot, tank, plate) each value belongs to may be given as `holder` or
// `holders`, in the input object or in the options: all four mean the same. null or undefined means "not given".
// holdersOf(...sources) -> { holders } (undefined when none is given) or { reason }:
//   holder_key_misspelt         a key that differs from holder or holders only in capitals: refused, never ignored
//                               (an ignored unit column gives the wrong n)
//   holder_and_holders_differ   the column was given more than once and the copies are not the same
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
export function holdersOf(...sources) {
  const found = [];
  for (const src of sources) {
    if (src === null || typeof src !== 'object' || isList(src)) continue;
    for (const key of Object.keys(src)) {
      const low = key.toLowerCase();
      if (low !== 'holder' && low !== 'holders') continue;
      if (key !== low) return { reason: 'holder_key_misspelt' };
      if (src[key] !== undefined && src[key] !== null) found.push(src[key]);
    }
  }
  for (let k = 1; k < found.length; k++) {
    const a = found[0], b = found[k];
    if (a === b) continue;
    if (!isList(a) || !isList(b) || a.length !== b.length) return { reason: 'holder_and_holders_differ' };
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return { reason: 'holder_and_holders_differ' };
  }
  return { holders: found[0] };
}

// ---- the unit column for the doors that call a GLM (counts.mjs, fits.mjs hosmerLemeshow, groups.mjs nbreg, threefactor.mjs
// nbthreeway and logit3; job front-doors-units, 26 Nov 2026; Daniel, 26 Nov: the unit is stated in the column header).
// The same field as above (holder or holders, with the data or in the options): one label per row, or the name of a column
// of `columns` (the doors whose data are named columns). The engine (glm.mjs, model.units) decides what the unit means:
// several rows in one unit are refused there, and without a unit its fit carries NO_UNIT. Nothing of that is repeated here.
export const NO_UNIT = 'assumes_each_value_is_a_separate_unit';
const noName = v => v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)) || (typeof v === 'string' && v.trim() === '');
// rowUnits(n, columns, ...sources) -> { units } (a list of n labels, or undefined when no unit is named) or { reason }:
//   holders_length_differs (not a list of n labels, or a column name that is not in the data), holder_missing (a row without
//   a label), and the two reasons of holdersOf.
export function rowUnits(n, columns, ...sources) {
  const q = holdersOf(...sources);
  if (q.reason) return q;
  let h = q.holders;
  if (h === undefined) return { units: undefined };
  if (typeof h === 'string') h = columns !== null && typeof columns === 'object' && Object.prototype.hasOwnProperty.call(columns, h) ? columns[h] : null;
  if (!isList(h) || h.length !== n) return { reason: 'holders_length_differs' };
  const units = Array.from(h);
  if (units.some(v => noName(v) || !['string', 'number', 'boolean'].includes(typeof v))) return { reason: 'holder_missing' };
  return { units };
}
// withUnits(glm, units) -> { glm, finish }. `glm` is the engine with every fit given the units (model.units); it notes what
// the fits say about them. finish(result, analysis) is called on what the door would return:
//   a fit refused for rows that share a unit -> { ok: false, analysis, reason: 'units_repeated', units (their number), rows,
//     instead: 'gee', message } whatever else the door made of the failure;
//   a result (ok) -> the same with units { stated, n (the number of units; null when none was named), rows } and the
//     engine's warning NO_UNIT added to `warnings` when no unit was named.
export function withUnits(glm, units) {
  let refusal = null, seen = null, warned = false;
  const fit = (model, data) => {
    const f = glm.fit(units === undefined ? model : { ...model, units }, data);
    if (f && f.ok === false && f.reason === 'units-repeated') refusal = refusal || { units: f.units, rows: f.rows, instead: f.instead, message: f.message };
    else if (f && f.ok !== false && !seen) { seen = { n: f.nUnits ?? null, rows: f.nUsed ?? f.n ?? null }; warned = Array.isArray(f.warnings) && f.warnings.includes(NO_UNIT); }
    return f;
  };
  const finish = (r, analysis) => {
    if (refusal) return { ok: false, analysis: (r && r.analysis) || analysis, reason: 'units_repeated', ...refusal };
    if (!r || r.ok !== true || !seen) return r;
    const warnings = Array.isArray(r.warnings) ? r.warnings.slice() : [];
    if (warned && !warnings.includes(NO_UNIT)) warnings.push(NO_UNIT);
    return { ...r, units: { stated: units !== undefined, n: seen.n, rows: seen.rows }, warnings };
  };
  return { glm: { ...glm, fit }, finish };
}

// ---- the unit column for the doors whose model is not a GLM and takes no unit itself (models.mjs: twoWay, eachControl,
// doseResponse; job front-doors-fix-1, 26 Nov 2026). The unit is applied here, before the analysis:
// unitRows(units, duplicates, cols) -> { reason, ... } (a refusal) or { cols, labels, units, warnings }.
//   units: the labels of rowUnits (or undefined); duplicates: undefined or 'refuse' (the default), or 'average';
//   cols: [{ values, how }] with how 'mean' (the response), 'sum' (counts) or 'same' (a design column: one value a unit).
//   No unit named: the columns as given, units { stated: false, n: null, rows } and the warning NO_UNIT.
//   One row a unit: the columns as given, units { stated: true, n, rows }.
//   Several rows in a unit: 'refuse' -> reason 'units_repeated' with units, rows, instead 'average', message (the default of
//     the GLM doors and of lm/splitplot.mjs: rows of one unit are not independent values, Hurlbert 1984); 'average' -> one row
//     a unit, in the order the units first appear, units { stated, n, rows, averaged: true } and the warning AVERAGED. A unit
//     whose rows differ in a 'same' column (a vial at two doses) -> reason 'holder_spans_several_levels' with `column` (its index).
// Unit names are compared as the engines compare them: as text without the spaces around it.
export const AVERAGED = 'rows_averaged_within_units';
export function unitRows(units, duplicates, cols) {
  const how = duplicates === undefined || duplicates === null ? 'refuse' : duplicates, rows = cols[0].values.length;
  if (how !== 'refuse' && how !== 'average') return { reason: 'bad_duplicates' };
  if (units === undefined) return { cols: cols.map(c => c.values), labels: undefined, units: { stated: false, n: null, rows }, warnings: [NO_UNIT] };
  const by = new Map();
  units.forEach((u, i) => { const k = String(u).trim(); if (!by.has(k)) by.set(k, []); by.get(k).push(i); });
  if (by.size === rows) return { cols: cols.map(c => c.values), labels: units, units: { stated: true, n: rows, rows }, warnings: [] };
  if (how === 'refuse') return { reason: 'units_repeated', units: by.size, rows, instead: 'average',
    message: 'The ' + rows + ' rows come from only ' + by.size + ' units, so some rows share a unit and are not independent. Use one row per unit, or ask for the unit means (duplicates "average").' };
  const groups = [...by.values()], out = [];
  for (let c = 0; c < cols.length; c++) {
    const v = cols[c].values, kind = cols[c].how;
    if (kind === 'same') { if (groups.some(g => g.some(i => String(v[i]) !== String(v[g[0]])))) return { reason: 'holder_spans_several_levels', column: c }; out.push(groups.map(g => v[g[0]])); }
    else out.push(groups.map(g => { let s = 0; for (const i of g) s += v[i]; return kind === 'sum' ? s : s / g.length; }));
  }
  return { cols: out, labels: [...by.keys()], units: { stated: true, n: by.size, rows, averaged: true }, warnings: [AVERAGED] };
}

// Level order of a factor. A deliberate choice (engine-fix-3a, 29 Nov 2026): labels that are all numbers go by value
// (2, 10, 50), whether the column held numbers or number-like text; anything else goes by code unit as before. R does the
// same for a numeric column (factor(c(5, 10, 50)): "5", "10", "50") but sorts a text column as text
// (factor(c("5", "10", "50")): "10", "5", "50"); here every label is text by the time it is sorted, so the two cannot be
// told apart and the order a reader expects is used. Sorting number labels as text put "10" before "2" and made 10 the
// default control. Every results module that orders levels for itself uses this one rule.
const NUMBER_LABEL = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
export const sortLevels = keys => (keys.length && keys.every(k => NUMBER_LABEL.test(k) && Number.isFinite(Number(k)))
  ? keys.sort((a, b) => Number(a) - Number(b) || (a < b ? -1 : a > b ? 1 : 0)) : keys.sort());
