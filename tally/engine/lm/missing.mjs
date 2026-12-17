// Complete-case rows for the linear-model core: the explicit option model.missing = 'drop'
// (as R's na.omit). The default stays 'refuse' (decided 19 November 2026 by two independent
// agents, pipeline/tally-v1/QUESTIONS.md "missing values in lm"): missing lab data are rarely
// missing at random, so rows leave only when the user asks, and the result says which.
//
// A value is missing when it is null, undefined, an empty string or a number that is not finite.
// Only the variables the model uses count: the response, every variable of every term, and the
// weights column. Every column of `data` with one value per row is filtered the same way, so a
// cluster column (robust errors) stays aligned; anything else is copied unchanged.

const bad = message => { throw new TypeError('lm: ' + message); };
export const isMissing = v => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));

/**
 * Returns { model, data, rows (kept, 0-based, original order), dropped (0-based), nOriginal,
 *   levelsLost { factor: [levels present before and absent after] } }.
 */
export function completeCases(model, data) {
  if (model == null || data == null) bad('a model and data are needed');
  const y = data[model.response];
  if (!y || !(y.length >= 1)) bad('the response "' + model.response + '" is missing or empty');
  const n = y.length;
  const vars = new Set([model.response]);
  for (const t of model.terms || []) for (const v of String(t).split(':')) if (v.trim()) vars.add(v.trim());
  const cols = Array.from(vars, v => {
    const c = data[v];
    if (!c || c.length !== n) bad('the variable "' + v + '" is missing or has the wrong length');
    return c;
  });
  let w = null;
  if (model.weights != null) {
    w = typeof model.weights === 'string' ? data[model.weights] : model.weights;
    if (!w || w.length !== n) bad('the weights are missing or have the wrong length');
    cols.push(w);
  }
  const rows = [], dropped = [];
  for (let i = 0; i < n; i++) (cols.some(c => isMissing(c[i])) ? dropped : rows).push(i);
  if (rows.length === 0) bad('every row has a missing value');
  const out = {};
  for (const [k, c] of Object.entries(data)) out[k] = c != null && typeof c !== 'string' && c.length === n ? rows.map(i => c[i]) : c;
  const levelsLost = {};
  for (const v of vars) {
    const c = data[v];
    if (!Array.prototype.some.call(c, u => typeof u === 'string' && u !== '') && !(model.factors && model.factors[v])) continue;
    const before = new Set(Array.from(c).filter(u => !isMissing(u)).map(String)), after = new Set(rows.map(i => String(c[i])));
    const lost = Array.from(before).filter(l => !after.has(l));
    if (lost.length) levelsLost[v] = lost;
  }
  const m = { ...model, missing: 'refuse' }; // the kept rows are complete; nothing more to drop
  if (w && typeof model.weights !== 'string') m.weights = rows.map(i => w[i]);
  return { model: m, data: out, rows, dropped, nOriginal: n, levelsLost };
}
