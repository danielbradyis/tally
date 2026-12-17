// Data for the screens of job stats-g3-s2 (10 Dec 2026): one sheet per design, each from the engine's own reference files (R 4.3.3: stats lm, BsMD,
// unrepx, rsm; no code taken), so the node and page tests are held against the referenced numbers, never the engine's output.
//   rep23     3.11 replicated 2^3, effects with t tests on 8 df: engine/lm/test/doe-refs.json rep23
//   lenth23   3.11 and 3.23 unreplicated 2^3, Lenth (BsMD and unrepx agree): doe-refs.json lenth23
//   effects4  3.11 and 3.23 unreplicated 2^4, 15 effects, half-normal scores and Lenth: docs/research/2026-11-16 R reference values/refs-step2.json C3.11.effects.1
//   frac26    3.12 2^(6-2), E = ABC and F = BCD, resolution IV: doe-refs.json frac26
//   frac25    3.12 2^(5-2), D = AB and E = AC, resolution III: refs-step2.json C3.12.fracfact.1
//   pb        3.12 Plackett-Burman, 6 factors in 12 runs, partial aliasing: refs-step2.json C3.12.pb.1
//   ccd       3.13 rotatable central composite design, 3 factors, a maximum: refs-step2.json C3.13.ccd.1
//   saddle    3.13 rotatable central composite design, 2 factors, a saddle point (rsm): doe-refs.json saddle
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const STEP2 = new Map(json('../docs/research/2026-11-16 R reference values/refs-step2.json').cases.map(c => [c.id, c]));
const X = json('../engine/lm/test/doe-refs.json');
export const REF = { rep23: X.rep23, lenth23: X.lenth23, frac26: X.frac26, saddle: X.saddle,
  effects4: STEP2.get('C3.11.effects.1'), frac25: STEP2.get('C3.12.fracfact.1'), pb: STEP2.get('C3.12.pb.1'), ccd: STEP2.get('C3.13.ccd.1') };
/* the factors' names on the sheet, in order: the engine's letters A, B, C, ... (x1, x2, ... for a surface) are these columns */
export const NAMES = ['Temperature', 'Time', 'Pressure', 'Speed', 'Load', 'Flow'];
/* further factors for the larger screening designs (fix round 1, item 3): the sheet takes them after the six above */
export const MORE_NAMES = NAMES.concat(['Mixing', 'Light', 'Humidity', 'Dose', 'Volume']);
const LONG = { layout: 'long', differs: 'given', together: false };
/* a sheet: a run code, one column for each factor (no label, as a designed experiment is entered; given: labelled as what was given), any extra
   column (no label), the measurement */
export function sheet(id, design, y, { unit = 'g', extra = null, given = false } = {}) {
  const k = design[0].length, codes = Array.from({ length: design.length }, (_, i) => 'R' + String(i + 1).padStart(2, '0'));
  const cols = [{ name: 'Run', cells: codes }].concat(MORE_NAMES.slice(0, k).map((name, j) => ({ name, cells: design.map(r => String(r[j])) })), extra ? [extra] : [], [{ name: 'Yield (' + unit + ')', cells: y.map(String) }]);
  const roles = [{ role: 'id' }].concat(MORE_NAMES.slice(0, k).map(() => ({ role: given ? 'given' : 'none' })), extra ? [{ role: 'none' }] : [], [{ role: 'measure', unit }]);
  return { id, cols, roles, sheet: Object.assign({}, LONG), factors: MORE_NAMES.slice(0, k), order: [...new Set(design.map(r => String(r[0])))] };
}
export const rep23Sheet = (o = {}) => sheet('factorial_effects', REF.rep23.design, REF.rep23.y, o);
export const lenth23Sheet = (id = 'lenth') => sheet(id, REF.lenth23.design, REF.lenth23.y);
export const effects4Sheet = (id = 'lenth') => sheet(id, REF.effects4.args.design, REF.effects4.args.y);
export const frac26Sheet = () => sheet('fractional_factorial', REF.frac26.design, REF.frac26.y);
export const frac25Sheet = () => sheet('fractional_factorial', REF.frac25.args.design, REF.frac25.args.y);
export const pbSheet = () => sheet('plackett_burman', REF.pb.args.design, REF.pb.args.y);
export const ccdSheet = () => sheet('response_surface', REF.ccd.args.design, REF.ccd.args.y);
export const saddleSheet = () => sheet('response_surface', REF.saddle.design, REF.saddle.y);
/* four significant figures, a real minus sign: as families/doe.js writes every number */
export const sig = (v, k = 4) => { if (!Number.isFinite(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace('-', '−'); };
/* the name of an engine term (letters, "AB") in the sheet's names */
export const termName = t => String(t).split('').map(c => NAMES[c.charCodeAt(0) - 65]).join(' × ');
/* fix round 1, item 3: a 12-run Plackett-Burman in 11 factors (the cyclic generator of Plackett and Burman 1946, then a row of minuses) and a
   2^(9-5) fraction in 16 runs (E = ABC, F = BCD, G = ACD, H = ABD, J = ABCD); y made up, so the effects are checked as mean(+) - mean(-) */
const PB12 = [1, 1, -1, 1, 1, 1, -1, -1, -1, 1, -1];
export const pb11Design = () => Array.from({ length: 11 }, (_, i) => PB12.map((_, j) => PB12[(j - i + 11) % 11])).concat([PB12.map(() => -1)]);
export const frac95Design = () => Array.from({ length: 16 }, (_, r) => { const [a, b, c, d] = [r & 1, r >> 1 & 1, r >> 2 & 1, r >> 3 & 1].map(v => (v ? 1 : -1));
  return [a, b, c, d, a * b * c, b * c * d, a * c * d, a * b * d, a * b * c * d]; });
export const madeUpY = design => design.map((r, i) => 50 + 4 * r[0] - 3 * r[1] + 1.5 * r[2] + ((i * 7) % 5) / 10);
