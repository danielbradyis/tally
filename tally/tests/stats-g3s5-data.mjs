// Data for the screens of job stats-g3-s5 (10 Dec 2026): one sheet per test, each from the engine's own reference files, so the node and page
// tests are held against the referenced numbers, never the engine's output.
//   bf       3.28 Brown-Forsythe, three groups of unequal n and spread: engine/results/test/refs-brownforsythe.json unequal_n_and_spread (statsmodels)
//   trend1   3.18 trend contrasts, 4 equally spaced groups: docs/research/2026-11-16 R reference values/refs-step2.json C3.18.trend.1 (R)
//   trend2   3.18 the same, 5 unequally spaced groups (0, 1, 2, 4, 8): C3.18.trend.2 (R)
//   tukey    3.29 Tukey's non-additivity, a 5 x 4 table: engine/results/test/refs-sb8.json tukey[0] (statsmodels OLS 1-df F test)
//   audps    3.20 one curve, unequal spacing: refs-sb1.json audps[1]; two plots read weekly: audps[0], the second plot's readings twice the first's
//            (the areas are sums of the readings, so its areas are twice the referenced ones)
//   disp     3.27 dispersion effects, 5 two-level factors in 16 runs: refs-sb14.json dispersion defaultF (Box-Meyer, every factor in the location
//            model); 3 factors in 8 runs of 4 repeats: dispersion lnS and effects (the first three, A, B and C)
//   cj       3.29 conjoint, 4 respondents: refs-sb18.json cj on docs/jobs/stats-batch-18-2026-12-09/data-sb18.json cj; no respondent: cjOne
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const BF = json('../engine/results/test/refs-brownforsythe.json').cases, S1 = json('../engine/results/test/refs-sb1.json'), S8 = json('../engine/results/test/refs-sb8.json');
const S14 = json('../engine/results/test/refs-sb14.json'), S18 = json('../engine/results/test/refs-sb18.json'), D18 = json('../docs/jobs/stats-batch-18-2026-12-09/data-sb18.json');
const STEP2 = new Map(json('../docs/research/2026-11-16 R reference values/refs-step2.json').cases.map(c => [c.id, c]));
export const REF = { bf: BF.unequal_n_and_spread, trend1: STEP2.get('C3.18.trend.1'), trend2: STEP2.get('C3.18.trend.2'), tukey: S8.tukey[0], audps: S1.audps, disp: S14.dispersion, cj: S18.cj, cjOne: S18.cjOne, cjData: D18.cj };
const LONG = { layout: 'long', differs: 'given', together: false };
const ids = (n, p) => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(2, '0'));
/* a group column and a measurement, one row per unit with its code */
function groupsSheet(id, groups, names, measure, unit) {
  const g = [], v = [];
  groups.forEach((vals, i) => vals.forEach(x => { g.push(names[i]); v.push(String(x)); }));
  const cols = [{ name: 'Animal', cells: ids(v.length, 'A') }, { name: 'Group', cells: g }, { name: measure + ' (' + unit + ')', cells: v }];
  return { id, order: names.slice(), cols, roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit }], sheet: Object.assign({}, LONG) };
}
export const bfSheet = () => { const d = REF.bf.data, names = Object.keys(d); return groupsSheet('brownforsythe', names.map(n => d[n]), names, 'Weight', 'g'); };
/* the groups named by their dose (numbers: the spacing), or by words (equal spacing in the order given) */
export const trendSheet = (c = REF.trend1, names = c.args.scores.map(String)) => groupsSheet('trend_contrasts', c.args.groups, names, 'Height', 'cm');
/* one value in each combination of a treatment (the group column) and a day (the second factor) */
export const TUKEY_T = ['T1', 'T2', 'T3', 'T4'], TUKEY_DAYS = ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5'];
export function tukeySheet({ repeat = false } = {}) {
  const t = [], d = [], v = [];
  REF.tukey.table.forEach((row, i) => row.forEach((x, j) => { t.push(TUKEY_T[j]); d.push(TUKEY_DAYS[i]); v.push(String(x)); }));
  if (repeat) { t.push(TUKEY_T[0]); d.push(TUKEY_DAYS[0]); v.push('80'); }
  const cols = [{ name: 'Treatment', cells: t }, { name: 'Day', cells: d }, { name: 'Yield (kg)', cells: v }];
  return { id: 'tukey_nonadditivity', order: TUKEY_T.slice(), cols, roles: [{ role: 'given' }, { role: 'none' }, { role: 'measure', unit: 'kg' }], sheet: Object.assign({}, LONG), factor2: 'Day' };
}
/* readings of each plot at each time: one plot with no id column (audps[1]); two plots with their codes (audps[0], the second twice the first) */
export function audpsSheet({ two = false, gap = false } = {}) {
  if (!two) { const c = REF.audps[1];
    const cols = [{ name: 'Day (d)', cells: c.times.map(String) }, { name: 'Severity (%)', cells: c.values.map(String) }];
    return { id: 'audps', cols, roles: [{ role: 'none' }, { role: 'measure', unit: '%' }], sheet: Object.assign({}, LONG), time: 'Day (d)', max: c.max }; }
  const c = REF.audps[0], plot = [], t = [], v = [];
  for (const [p, k] of [['P1', 1], ['P2', 2]]) c.times.forEach((x, i) => { if (gap && p === 'P2' && i === 1) return; plot.push(p); t.push(String(x)); v.push(String(c.values[i] * k)); });
  const cols = [{ name: 'Plot', cells: plot }, { name: 'Day (d)', cells: t }, { name: 'Severity (%)', cells: v }];
  return { id: 'audps', cols, roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', unit: '%' }], sheet: Object.assign({}, LONG), time: 'Day (d)', max: c.max };
}
/* two-level factors coded -1 and 1 in their columns, one row per run (Box-Meyer) or four rows per run (the repeats) */
export const DISP_FACTORS = ['Temperature', 'Pressure', 'Speed', 'Feed', 'Coolant'];
export function dispSheet({ reps = false, half = false } = {}) {
  const R = REF.disp, design = reps ? R.design3 : R.design, k = design[0].length, rows = [];
  design.forEach((s, i) => (reps ? R.reps[i] : [R.y[i]]).forEach((y, r) => { if (!(half && r > 0 && i % 2)) rows.push([...s, y]); }));
  const cols = DISP_FACTORS.slice(0, k).map((name, j) => ({ name, cells: rows.map(q => String(q[j])) })).concat([{ name: 'Roughness (µm)', cells: rows.map(q => String(q[k])) }]);
  return { id: 'dispersion_effects', cols, roles: cols.map((_, j) => (j < k ? { role: 'none' } : { role: 'measure', unit: 'µm' })), sheet: Object.assign({}, LONG), factors: DISP_FACTORS.slice(0, k) };
}
/* a rating of each profile, its attributes in their columns; the respondent as the sheet's id column, or none (the first 18 ratings) */
export function cjSheet({ respondents = true } = {}) {
  const D = REF.cjData, n = respondents ? D.ratings.length : 18, names = Object.keys(D.attributes);
  const cols = (respondents ? [{ name: 'Respondent', cells: D.respondent.slice(0, n).map(String) }] : []).concat(names.map(a => ({ name: a, cells: D.attributes[a].slice(0, n).map(String) })),
    [{ name: 'Rating (points)', cells: D.ratings.slice(0, n).map(String) }]);
  const roles = (respondents ? [{ role: 'id' }] : []).concat(names.map(() => ({ role: 'none' })), [{ role: 'measure', unit: 'points' }]);
  return { id: 'conjoint', cols, roles, sheet: Object.assign({}, LONG), factors: names };
}
/* four significant figures, a real minus sign: as the families write every number */
export const sig = (v, k = 4) => { if (!Number.isFinite(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace('-', '−'); };
