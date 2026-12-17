// Default probability-of-superiority interval 'newcombe_5_bm' (superiority.mjs) against R 4.3.3
// (refs-superiority-bm-r.json, made by make_refs_superiority_bm.R from Newcombe 2006 method 5 and the Brunner-Munzel
// 2000 rank-form variance, itself checked there against brunnermunzel 2.0 and pROC DeLong to about 1e-15).
// Limits, kappa and df at 1e-8 absolute; estimate at 1e-12. Cases: those of refs-superiority-py.json.
// Run: npm test (from tally/engine/results).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { superiorityInterval } from '../superiority.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const PY = JSON.parse(readFileSync(new URL('./refs-superiority-py.json', import.meta.url)));
const RB = JSON.parse(readFileSync(new URL('./refs-superiority-bm-r.json', import.meta.url))).cases;
const dist = await loadDist();
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);

for (const [id, c] of Object.entries(PY)) test(`superiority interval, ${id}: newcombe_5_bm as R`, () => {
  const R = RB[id]; assert.ok(R, id);
  const d = superiorityInterval(c.b, c.a, {}, dist), d90 = superiorityInterval(c.b, c.a, { level: 0.9 }, dist);
  assert.equal(d.method, 'newcombe_5_bm');
  near(d.estimate, R.estimate, 1e-12, 'estimate'); near(d.kappa, R.kappa, 1e-8, 'kappa');
  if (R.var_bm > 0) { near(d.se, Math.sqrt(R.var_bm), 1e-10, 'se'); near(d.df, R.df, 1e-8, 'df'); } else assert.equal(d.df, undefined);
  [0, 1].forEach(j => { near(d.ci[j], R.ci95[j], 1e-8, `95% limit ${j}`); near(d90.ci[j], R.ci90[j], 1e-8, `90% limit ${j}`); });
});
