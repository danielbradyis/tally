// Data for the screens of job stats-g8-s1 (10 Dec 2026): one sheet per test, each from the engine's own reference files, so the node and page
// tests are held against the referenced numbers, never the engine's output.
//   line     8.1 linear regression: engine/results/test/refs-icc.json twoMethods and threeRaters, the first column the predictor, the second the
//            outcome (R lm and confint; make_refs_icc.R)
//   partial  8.4 partial and semi-partial correlation: engine/multiplicity/test/reference.json partial.n30.k1, partial.n50.k2, partial.n200.k1
//            (statsmodels and numpy; make_reference.py)
//   tweedie  8.13 Tweedie model: engine/glm/test/tweedie-refs.json dataset A (x numeric, g three categories) at p 1.2, 1.5 and 1.8, and dataset C
//            (x1 and x2) at p 1.5 (statsmodels 0.15)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const ICC = json('../engine/results/test/refs-icc.json'), MULT = json('../engine/multiplicity/test/reference.json'), TW = json('../engine/glm/test/tweedie-refs.json');
export const REF = {
  line: ICC.twoMethods, line3: ICC.threeRaters,
  partial: MULT.partial.filter(c => ['partial.n30.k1', 'partial.n50.k2', 'partial.n200.k1'].includes(c.id)),
  tweedie: TW.cases.filter(c => c.dataset === 'A' && !c.family), tweedieC: TW.cases.find(c => c.id === 'C-p1.5'),
  twData: Object.fromEntries(TW.datasets.map(d => [d.id, d])),
};
export const LONG = { layout: 'long', differs: 'given', together: false };
const ids = (n, p) => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
/* the line: a unit code, the predictor (no role) and the outcome (the measurement); repeat: the first code used twice */
export function lineSheet(c = REF.line, { repeat = false } = {}) {
  const n = c.data[0].length, code = ids(n, 'U');
  if (repeat) code[1] = code[0];
  const cols = [{ name: 'Unit', cells: code }, { name: 'Length (cm)', cells: c.data[0].map(String) }, { name: 'Weight (g)', cells: c.data[1].map(String) }];
  return { id: 'regression', cols, roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', unit: 'g' }], sheet: Object.assign({}, LONG), predictor: 'Length (cm)', outcome: 'Weight (g)' };
}
/* the partial correlation: the outcome Y (the measurement), the predictor X and the covariates Z1, Z2 ... */
export function partialSheet(c) {
  const n = c.x.length, cols = [{ name: 'Unit', cells: ids(n, 'P') }, { name: 'X', cells: c.x.map(String) }, { name: 'Y', cells: c.y.map(String) }]
    .concat(c.z.map((z, i) => ({ name: 'Z' + (i + 1), cells: z.map(String) })));
  return { id: 'partial_correlation', cols, roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure' }].concat(c.z.map(() => ({ role: 'none' }))), sheet: Object.assign({}, LONG),
    predictor: 'X', outcome: 'Y', covariates: c.z.map((_, i) => 'Z' + (i + 1)) };
}
/* the Tweedie model: a plot code, the amount (the measurement), then the predictors in the order of the reference model's terms */
export function tweedieSheet(ds = REF.twData.A, { negative = false } = {}) {
  const y = ds.data.y.map(String), n = y.length, terms = ds.model.terms;
  if (negative) y[2] = '-0.5';
  const names = { x: 'Temperature (°C)', g: 'Site', x1: 'Slope', x2: 'Cover' };
  const cols = [{ name: 'Plot', cells: ids(n, 'T') }, { name: 'Rain (mm)', cells: y }].concat(terms.map(t => ({ name: names[t], cells: ds.data[t].map(String) })));
  return { id: 'tweedie', cols, roles: [{ role: 'id' }, { role: 'measure', unit: 'mm' }].concat(terms.map(() => ({ role: 'none' }))), sheet: Object.assign({}, LONG),
    predictors: terms.map(t => names[t]), outcome: 'Rain (mm)' };
}
/* four significant figures, a real minus sign, as the family writes them */
export const sig = (v, k = 4) => { if (!Number.isFinite(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
