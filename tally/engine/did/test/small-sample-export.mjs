// did-10, cases updated in did-11 and did-12 (few comparison units, ':notyet' = not-yet-treated controls): writes test/small-sample-refs.json (the oracle cases of test/small-sample.test.mjs and this engine's jackknife SE,
// df and interval for every dynamic item) for test/small-sample.R. did-13: two 500-unit cases (the fast exact jackknife, above the old 200 ceiling). did-14: four 300-unit cases with
// two unit-level covariates (x1 shifted for treated units), outcome regression and doubly robust (the fast covariate jackknife). Usage: node test/small-sample-export.mjs
import { writeFileSync } from 'node:fs';
import { did } from './ref.mjs';
import { normal, panel } from './band-coverage.mjs';
const cases = [[6, 'half'], [8, 'half'], [11, 'thirds'], [19, 'thirds'], [30, 'k3two'], [50, 'k5one'], [60, 'c10'], [50, 'c4'], [50, 'c4:notyet'], [500, 'k5two'], [500, 'c5:notyet'],
  [300, 'k5two', 'reg'], [300, 'k5two', 'dr'], [300, 'c6:notyet', 'reg'], [300, 'c6:notyet', 'dr']].map(([n, spec, estMethod]) => {
  const [design, cg] = spec.split(':'), controlGroup = cg === 'notyet' ? 'notyettreated' : 'nevertreated';
  const rnd = normal(5), d = panel(n, rnd, design);
  if (estMethod) {   // did-14: unit-level covariates (R did reads them at the base period too; constant here, so no ambiguity)
    const u1 = new Map(), u2 = new Map();
    d.id.forEach((u, i) => { if (!u1.has(u)) { u1.set(u, rnd() + (d.g[i] ? 0.6 : 0)); u2.set(u, rnd()); } });
    d.x = { x1: d.id.map((u) => u1.get(u)), x2: d.id.map((u) => u2.get(u)) };
    d.y = d.y.map((v, i) => v + 0.3 * d.x.x1[i] * d.t[i]);
  }
  const a = did.aggregate(did.attGt(d, { controlGroup, ...(estMethod ? { estMethod } : {}) }), 'dynamic', { bootstrap: false });
  if (estMethod && a.inference.method !== 'jackknife-t') throw new Error('expected the jackknife: ' + JSON.stringify(a.inference));
  return { n, design: spec, controlGroup, estMethod, data: d, items: [{ key: 'overall', ...a.overall }, ...a.items].map((it) => ({ key: String(it.key), att: it.att, se: it.se, seIf: it.seIf, df: it.df, lower: it.lower, upper: it.upper })) };
});
writeFileSync(new URL('./small-sample-refs.json', import.meta.url), JSON.stringify({ about: 'did-10 jackknife cases; check with Rscript test/small-sample.R (R did 2.5.1)', cases }));
