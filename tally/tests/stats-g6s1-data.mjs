// Data for the screens of job stats-g6-s1 (10 Dec 2026): Group 6 effect sizes on the result screens, one sheet per row, each from the engine's own
// reference files (the ones the engine tests cited in docs/STATS-PROGRESS.md rows 6.x read), so the node and page tests are held against the
// referenced numbers as well as against the engine called directly.
//   student  6.1, 6.2  Student's t-test, difference with its CI and Hedges' g with its CI: engine/results/test/refs-basic.json student (SciPy 1.18.1)
//   anova    6.3       one-way ANOVA, the 95% CI of the population eta squared: refs-effectci.json anova (SciPy ncf with brentq, mpmath); omega
//                      squared checked against its formula, (SSB - df1 MSE) / (SST + MSE), worked out here from the data
//   mw       6.4, 6.5  Mann-Whitney: probability of superiority (newcombe_5_bm) refs-superiority-py.json, rank-biserial (SciPy U, Somers' D)
//                      refs-rankbiserial-py.json two, case continuous_8_12
//   wx       6.5       Wilcoxon signed-rank: matched-pairs rank-biserial and its score_u interval, refs-rankbiserial-py.json paired normal_12
//   pairedt  6.2       paired t-test d_z with its interval: the inline REF of engine/results/test/paired.test.mjs (SciPy, read from that file's text)
//   phi      6.6       2 x 2 chi-square, Cramer's V = phi size, bias-corrected, with its interval: refs-effectci.json chisq bin
//   te       6.8       typical error, CV, change in the mean, smallest worthwhile change: refs-sb2.json te (NumPy, SciPy 1.18)
//   nest     6.9       nested t-test, 6 and 6 cages: refs-mixed.json D (R lme4: the holder ICC); Hedges' g of a cluster design
//                      against docs/jobs/hedges-allelic/refs-clusterg.json raw (ICC 0.2, own derivation and simulation)
//   gee      6.9       a yes or no in vials, two groups: tests/dead-paths-e2-refs.json welch (statsmodels GEE); the Cox index against its formula
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const T = '../engine/results/test/';
const BASIC = json(T + 'refs-basic.json'), ECI = json(T + 'refs-effectci.json'), SUP = json(T + 'refs-superiority-py.json'), RB = json(T + 'refs-rankbiserial-py.json');
const SB2 = json(T + 'refs-sb2.json'), RM = json(T + 'refs-mixed.json'), CG = json('../docs/jobs/hedges-allelic/refs-clusterg.json'), GEE = json('./dead-paths-e2-refs.json');
/* the paired test's references live inline in its test file: the one line `const REF = {...};` */
const PAIRED = JSON.parse(readFileSync(new URL(T + 'paired.test.mjs', import.meta.url), 'utf8').split('\n').find(l => l.startsWith('const REF = ')).replace(/^const REF = /, '').replace(/;\s*$/, ''));

export const REF = {
  student: { a: BASIC.data.two.a, b: BASIC.data.two.b, ...BASIC.student },
  anova: ECI.anova,
  mw: { ...SUP.continuous_8_12, rb: RB.two.continuous_8_12 },
  wx: RB.paired.normal_12,
  pairedt: PAIRED.paired,
  phi: ECI.chisq.bin,
  te: SB2.te,
  nest: RM.D, cg: CG.raw,
  gee: GEE.welch,
};
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(2, '0'));
const LONG = { layout: 'long', differs: 'given', together: false };

/* two or more groups of different units, long layout: [[name, values], ...] */
export function groupsSheet(id, groups, unit = 'g', measure = 'Weight') {
  const g = groups.flatMap(([n, v]) => v.map(() => n)), v = groups.flatMap(([, v]) => v).map(String);
  return { id, order: groups.map(x => x[0]), cols: [{ name: 'Sample', cells: ids(v.length) }, { name: 'Group', cells: g }, { name: measure + ' (' + unit + ')', cells: v }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit }], sheet: Object.assign({}, LONG) };
}
export const studentSheet = () => groupsSheet('student', [['Control', REF.student.a], ['Treated', REF.student.b]]);
export const anovaSheet = () => groupsSheet('anova', Object.entries(REF.anova.data));
export const mwSheet = () => groupsSheet('mannwhitney', [['Control', REF.mw.a], ['Treated', REF.mw.b]]);
/* larvae in cages for the Mann-Whitney test: every value of the case three times in its own cage, so the cage means are the case's values (n = cages) */
export function mwCagesSheet(unit = 'g') {
  const rows = [['Control', REF.mw.a], ['Treated', REF.mw.b]].flatMap(([g, v]) => v.flatMap((x, i) => [0, 1, 2].map(k => [g, g[0] + 'cage' + (i + 1), x + (k - 1) * 0.01])));
  return { id: 'mannwhitney', order: ['Control', 'Treated'], cols: [{ name: 'Larva', cells: ids(rows.length, 'L') }, { name: 'Group', cells: rows.map(r => r[0]) }, { name: 'Cage', cells: rows.map(r => r[1]) }, { name: 'Weight (' + unit + ')', cells: rows.map(r => String(r[2])) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } };
}
/* the same units measured twice, one column for each (a wide sheet, paired) */
export function pairedSheet(id, first, second, names = ['Before', 'After'], unit = 'g') {
  return { id, order: names.slice(), cols: [{ name: 'Sample', cells: ids(first.length) }, { name: names[0], cells: first.map(String) }, { name: names[1], cells: second.map(String) }],
    roles: [{ role: 'id' }, { role: 'measure', unit }, { role: 'measure', unit }], sheet: { layout: 'wide', differs: 'given', paired: true, together: false } };
}
/* the paired test's B minus A, A the first list: Before y, After x (paired.test.mjs G(y, x)) */
export const pairedtSheet = () => pairedSheet('pairedt', REF.pairedt.y, REF.pairedt.x);
/* the signed-rank reference gives the differences: Before 0, After the difference, so each difference is exact */
export const wxSheet = () => pairedSheet('wilcoxon', REF.wx.d.map(() => 0), REF.wx.d.slice());
export const teSheet = () => pairedSheet('typical_error', REF.te.trial1, REF.te.trial2, ['Trial 1', 'Trial 2']);
/* 6.9: every unit with its group and cage (the holder is the unit), as tests/stats-g2s2-data.mjs nestSheet */
export function nestSheet(unit = 'g') {
  const d = REF.nest.data, n = d.y.length;
  return { id: 'nestedt', order: ['ctrl', 'drug'], cols: [{ name: 'Mouse', cells: ids(n, 'M') }, { name: 'Group', cells: d.g.slice() }, { name: 'Cage', cells: d.h.slice() }, { name: 'Weight (' + unit + ')', cells: d.y.map(String) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } };
}
/* 6.9, decision 12: three cages a group with the same four weights in each cage of a group, so the cage means are equal and the model's ICC is 0 */
export function nestFlatSheet(unit = 'g') {
  const y = [], g = [], h = [];
  for (const [grp, base] of [['ctrl', 20], ['drug', 23]]) for (const c of [1, 2, 3]) for (const v of [0, 2, 4, 6]) { y.push(base + v); g.push(grp); h.push(grp + '-c' + c); }
  return { id: 'nestedt', order: ['ctrl', 'drug'], cols: [{ name: 'Mouse', cells: ids(y.length, 'M') }, { name: 'Group', cells: g }, { name: 'Cage', cells: h }, { name: 'Weight (' + unit + ')', cells: y.map(String) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } };
}
/* 6.6: the 2 x 2 table as groups of answers, as engine/results/test/effectci.test.mjs builds it */
export const phiGroups = () => REF.phi.table.map((row, i) => ({ name: ['Control', 'Treated'][i], values: row.flatMap((k, j) => Array(k).fill(['yes', 'no'][j])) }));
/* 6.9 (Cox index): the vial rows of the GEE reference, the engine route's input (dead-paths-e2.test.mjs) */
export const geeInput = () => { const d = REF.gee.data; return { groups: ['Control', 'Drug'], rows: d.y.map((y, i) => ({ group: d.group[i], holder: d.vial[i], value: y })) }; };
