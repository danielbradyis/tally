// Data for the screens of job stats-g2-s2 (10 Dec 2026): one sheet per row, each from the engine's own reference file, so the node and page tests are
// held against the referenced numbers, never the engine's output.
//   bm      2.15 Brunner-Munzel: engine/results/test/refs-superiority.json case ties_poisson (data; R brunnermunzel 2.0 interval bm_t),
//           refs-superiority-bm-r.json (R estimate, se, df) and refs-brunnermunzel-p.json (P by mpmath from R's statistic and df)
//   z       2.14 z-test with a known SD: engine/basictests/test/reference_means.json case z.normal_10_11.1.0.5.0.two-sided.0.95 (SciPy 1.18.1)
//   nestD   2.9 nested t-test, 6 and 6 holders (the model): engine/results/test/refs-mixed.json D (R 4.3.3 lme4, pbkrtest Kenward-Roger)
//   nestH1  2.9 nested t-test, 5 and 10 holders (Welch on the holder means beside the model): refs-holders-hetero.json H1 (R t.test)
//   nestH3  2.9 nested t-test, 2 and 3 holders (fix round 1: the few-holders line, a holder column called Box): refs-holders-hetero.json H3
//   nestE   2.9 nested one-way ANOVA, three groups, 15 holders: refs-mixed.json E (R; pairs against veh, Holm)
//   sum1, sum2, sum3  2.16 from summary statistics: engine/results/test/refs-batch3.json cases 2.16.oneSample.1, 2.16.twoGroup.rounded2dp,
//           2.16.anova.rounded2dp (R 4.3.3 t.test, oneway.test)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const SUP = json('../engine/results/test/refs-superiority.json'), RB = json('../engine/results/test/refs-superiority-bm-r.json').cases, BMP = json('../engine/results/test/refs-brunnermunzel-p.json').cases;
const MEANS = json('../engine/basictests/test/reference_means.json'), Z = MEANS.cases.find(c => c.id === 'z.normal_10_11.1.0.5.0.two-sided.0.95');
const RM = json('../engine/results/test/refs-mixed.json'), HH = json('../engine/results/test/refs-holders-hetero.json'), B3 = json('../engine/results/test/refs-batch3.json').cases;
const b3 = id => B3.find(c => c.id === id);

export const REF = {
  /* the first group is a, the second b: the chance that a value of the second is higher, as the engine's y = b */
  bm: { a: SUP.ties_poisson.a, b: SUP.ties_poisson.b, ci: SUP.ties_poisson.bm_t, r: RB.ties_poisson, p: BMP.ties_poisson },
  z: { values: Z.args[0], sigma: Z.options.sigma, mu: Z.options.mu, expect: Z.expect },
  nestD: RM.D, nestH1: HH.H1, nestH3: HH.H3, nestE: RM.E,
  sum1: b3('2.16.oneSample.1'), sum2: b3('2.16.twoGroup.rounded2dp'), sum3: b3('2.16.anova.rounded2dp'),
};
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(2, '0'));

/* 2.15: two groups of different units, long layout */
export function bmSheet(unit = 'g') {
  const r = REF.bm, g = r.a.map(() => 'Control').concat(r.b.map(() => 'Treated')), v = r.a.concat(r.b).map(String);
  return { id: 'brunnermunzel', order: ['Control', 'Treated'], cols: [{ name: 'Sample', cells: ids(v.length) }, { name: 'Group', cells: g }, { name: 'Weight (' + unit + ')', cells: v }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit }], sheet: { layout: 'long', differs: 'given', together: false } };
}
/* 2.14: one column of values */
export function zSheet(unit = 'g') {
  const v = REF.z.values.map(String);
  return { id: 'zknown', order: [], cols: [{ name: 'Sample', cells: ids(v.length) }, { name: 'Weight (' + unit + ')', cells: v }], roles: [{ role: 'id' }, { role: 'measure', unit }],
    sheet: { layout: 'long', differs: 'given', together: false } };
}
/* 2.9: every unit with its group and holder; the holder reached by what was given (the holder is the unit) */
export function nestSheet(key, order, unit = 'g', holder = 'Cage') {
  const d = REF[key].data, n = d.y.length;
  return { id: order.length === 2 ? 'nestedt' : 'nestedanova', order, cols: [{ name: 'Mouse', cells: ids(n, 'M') }, { name: 'Group', cells: d.g.slice() }, { name: holder, cells: d.h.slice() }, { name: 'Weight (' + unit + ')', cells: d.y.map(String) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } };
}
/* 2.16: the numbers typed on the form, as the plan's choice keeps them */
export function summaryRows(key) {
  const a = REF[key].args;
  if (key === 'sum1') return { rows: [{ name: 'Sample', mean: a.mean, sd: a.sd, n: a.n }], value: a.mu0 };
  if (key === 'sum2') return { rows: [{ name: 'Control', mean: a.mean1, sd: a.sd1, n: a.n1 }, { name: 'Treated', mean: a.mean2, sd: a.sd2, n: a.n2 }] };
  return { rows: a.means.map((m, i) => ({ name: ['Low', 'Middle', 'High', 'Top'][i], mean: m, sd: a.sds[i], n: a.ns[i] })) };
}
