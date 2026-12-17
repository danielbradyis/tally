// Data for the two-sample screens (job stats-g2-s1, 10 Dec 2026): one sheet per row, each taken from the engine's own reference file, so the
// page can be held against the referenced numbers. tests/wire-three-page.mjs openResult takes them (columns, the right panel's labels, the choice).
//   yuen            engine/basictests/test/reference_means.json, case yuen.normal_10_11.0.2.two-sided.0.95.0 (SciPy 1.18.1 stats.ttest_ind(trim=0.2))
//   kstwo           engine/results/test/kstwo.test.mjs, by hand 1: a = 1,2,3,7; b = 4,5,6,8; D = 3/4, exact P = 8/35
//   moses           engine/results/test/refs-sb1.json moses[1] (exact enumeration), control first
//   wald_wolfowitz  engine/results/test/refs-sb1.json runs[0] (exact enumeration; statsmodels z), and runs[1] for ties
//   hl              engine/ranks/test/r_hl.json, case two.ties.8.7 (R 4.3.3 wilcox.test(conf.int = TRUE)): the Hodges-Lehmann shift of x against y
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const MEANS = json('../engine/basictests/test/reference_means.json'), SB1 = json('../engine/results/test/refs-sb1.json'), HL = json('../engine/ranks/test/r_hl.json');
const Y0 = MEANS.cases.find(c => c.id === 'yuen.normal_10_11.0.2.two-sided.0.95.0');

/* first group, second group: the later group against the first is what each page gives */
export const REF = {
  yuen: { a: Y0.args[1], b: Y0.args[0], expect: Y0.expect },   /* the engine's x is the second group: difference = second minus first, as SciPy's x minus y */
  kstwo: { a: [1, 2, 3, 7], b: [4, 5, 6, 8], expect: { D: 0.75, p: 8 / 35 } },
  moses: { a: SB1.moses[1].control, b: SB1.moses[1].other, expect: SB1.moses[1] },
  wald_wolfowitz: { a: SB1.runs[0].a, b: SB1.runs[0].b, expect: SB1.runs[0] },
  wwTies: { a: SB1.runs[1].a, b: SB1.runs[1].b, expect: SB1.runs[1] },
  /* ties across the groups, for the tie words only (no reference numbers) */
  ksTies: { a: [1, 2, 2, 3, 7], b: [2, 4, 5, 6, 8] },
  mosesTies: { a: [1, 2, 3, 4, 5, 6], b: [2, 5, 9, 10] },
  hl: (() => { const c = HL.cases.find(x => x.id === 'two.ties.8.7'); return { a: c.y, b: c.x, expect: c }; })(),
};
const ids = n => Array.from({ length: n }, (_, i) => 'S' + String(i + 1).padStart(2, '0'));
export function sheet(id, key = id, unit = 'g') {
  const r = REF[key], g = r.a.map(() => 'Control').concat(r.b.map(() => 'Treated')), v = r.a.concat(r.b).map(String);
  return { id, order: ['Control', 'Treated'], cols: [{ name: 'Sample', cells: ids(v.length) }, { name: 'Group', cells: g }, { name: 'Weight (' + unit + ')', cells: v }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit }], choice: {} };
}
