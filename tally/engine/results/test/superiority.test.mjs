// Probability-of-superiority interval (superiority.mjs) against R: brunnermunzel 2.0 (Brunner-Munzel t interval
// and df), pROC 1.19.1 (DeLong standard error), and an independent R logit step and Newcombe (2006) method 5
// (test/make_refs_superiority.R, synthetic seeded data). Tolerance 1e-8 absolute (estimate 1e-12).
// Default 'newcombe_5_bm' against test/make_refs_superiority.py (rank-form Brunner-Munzel variance checked there
// against the R values, SciPy brentq roots; R could not be installed in that session).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { superiorityInterval, placements } from '../superiority.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load as loadResults } from '../results.mjs';
import { load as loadGroups } from '../groups.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-superiority.json', import.meta.url)));
const PY = JSON.parse(readFileSync(new URL('./refs-superiority-py.json', import.meta.url)));
const dist = await loadDist();
const TOL = 1e-8;
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);
const nearCi = (got, want, what) => { assert.ok(got && want, `${what}: ${got} vs ${want}`); near(got[0], want[0], TOL, what + ' lower'); near(got[1], want[1], TOL, what + ' upper'); };

for (const [id, c] of Object.entries(REF)) test(`superiority interval, ${id}: as R`, () => {
  const ci = m => superiorityInterval(c.b, c.a, { method: m }, dist);
  near(placements(c.b, c.a).estimate, c.estimate, 1e-12, 'estimate'); near(c.bm_estimate, c.estimate, 1e-12, 'brunnermunzel estimate');
  const t = ci('brunner_munzel_t'), l = ci('brunner_munzel_logit'), n = ci('newcombe_5'), a = ci('auto');
  if (c.bm_t) { nearCi(t.ci, c.bm_t, 'brunner-munzel t'); near(t.df, c.df, TOL, 'df'); near(t.se, c.se, TOL, 'se'); } else assert.equal(t.ci, null);
  if (c.se_delong !== null && c.se_delong > 0) near(t.se, c.se_delong, TOL, 'DeLong se');
  if (c.bm_logit) nearCi(l.ci, c.bm_logit, 'logit'); else assert.equal(l.ci, null);
  nearCi(n.ci, c.newcombe_5, 'newcombe 5');
  // default: the logit interval where it exists, else Newcombe 5 with the reason
  if (c.bm_logit) { nearCi(a.ci, c.bm_logit, 'auto'); assert.equal(a.method, 'brunner_munzel_logit'); assert.equal(a.fallbackFrom, undefined); }
  else { nearCi(a.ci, c.newcombe_5, 'auto'); assert.equal(a.method, 'newcombe_5'); assert.equal(a.fallbackFrom.method, 'brunner_munzel_logit'); }
  assert.ok(a.ci[0] >= 0 && a.ci[1] <= 1 && a.ci[0] <= c.estimate && c.estimate <= a.ci[1], 'inside [0, 1] and around the estimate');
});

for (const [id, c] of Object.entries(PY)) test(`superiority interval, ${id}: default newcombe_5_bm as the Python reference`, () => {
  const d = superiorityInterval(c.b, c.a, {}, dist), d90 = superiorityInterval(c.b, c.a, { level: 0.9 }, dist);
  assert.equal(d.method, 'newcombe_5_bm'); assert.equal(d.fallbackFrom, undefined);
  near(d.estimate, c.estimate, 1e-12, 'estimate'); near(d.kappa, c.kappa, 1e-8, 'kappa');
  if (c.df !== null) near(d.df, c.df, 1e-8, 'df'); else assert.equal(d.df, undefined);
  nearCi(d.ci, c.newcombe_5_bm, 'newcombe_5_bm'); nearCi(d90.ci, c.level90, 'newcombe_5_bm at 90%');
  assert.ok(d.ci[0] >= 0 && d.ci[1] <= 1 && d.ci[0] <= c.estimate && c.estimate <= d.ci[1], 'inside [0, 1] and around the estimate');
  // at the bounds, and with no placement spread, it is plain Newcombe 5 (R values)
  if (REF[id] && (c.estimate === 0 || c.estimate === 1 || c.var_bm === 0)) nearCi(d.ci, REF[id].newcombe_5, 'plain newcombe 5');
});

// Stored seeded grid (test/sim-superiority.json, node test/sim_superiority.mjs 4000): the default covers within
// Monte Carlo error of 0.95 (0.943) or above in every cell except the 10 named corner cells (NOTES.md: spread ratio 5,
// or true theta 0.99 with unequal spread), each held at 0.915 or above (stored minimum 0.9185).
test('stored coverage grid: newcombe_5_bm within Monte Carlo error of 0.95 or conservative', () => {
  const g = JSON.parse(readFileSync(new URL('./sim-superiority.json', import.meta.url)));
  const col = Object.fromEntries(g.columns.map((c, i) => [c, i])), rows = g.rows.filter(r => r[col.method] === 'newcombe_5_bm');
  assert.equal(g.seed, 20261119); assert.equal(g.reps, 4000); assert.ok(rows.length >= 300, `${rows.length} cells`);
  const CORNER = new Set(['normal_sd_ratio_5_0.5 5/15', 'normal_sd_ratio_5_0.7 5/15', 'normal_x_sd_5_0.7 15/5', 'normal_sd_ratio_5_0.85 10/30',
    'normal_x_sd_5_0.85 30/10', 'normal_x_sd_3_0.99 30/10', 'normal_sd_ratio_5_0.99 10/10', 'normal_sd_ratio_5_0.99 10/30', 'normal_x_sd_5_0.99 10/10', 'normal_x_sd_5_0.99 30/10']);
  const corner = r => CORNER.has(`${r[col.scenario]} ${r[col.ny]}/${r[col.nx]}`);
  assert.equal(rows.filter(corner).length, CORNER.size);
  for (const r of rows) assert.ok(r[col.coverage] >= (corner(r) ? 0.915 : 0.943), `${r[col.scenario]} ${r[col.ny]}/${r[col.nx]}: ${r[col.coverage]}`);
  for (const r of rows) assert.equal(r[col.noInterval], 0);
});

test('superiority interval: fewer than 2 units gives no interval', () => {
  const r = superiorityInterval([1], [2, 3], {}, dist);
  assert.equal(r.ci, null); assert.equal(r.reason, 'fewer_than_2_units');
});

test('mannWhitney and kruskal pairs carry the default interval', async () => {
  const R = await loadResults(), G = await loadGroups();
  const c = REF.ties_poisson, mw = R.mannWhitney([{ name: 'a', values: c.a }, { name: 'b', values: c.b }]);
  nearCi(mw.superiority.ci, PY.ties_poisson.newcombe_5_bm, 'mann-whitney'); assert.equal(mw.superiority.method, 'newcombe_5_bm');
  assert.equal(mw.superiority.level, 0.95); assert.equal(mw.superiority.reason, undefined); near(mw.superiority.estimate, c.estimate, 1e-12, 'estimate');
  const s = REF.separated, k = G.kruskal([{ name: 'a', values: s.a }, { name: 'b', values: s.b }, { name: 'c', values: REF.continuous_5_5.a }]);
  const p = k.follow.pairs.find(q => q.a === 0 && q.b === 1);
  nearCi(p.superiority.ci, s.newcombe_5, 'kruskal pair at the bound'); assert.equal(p.superiority.method, 'newcombe_5_bm');
  assert.equal(p.superiority.fallbackFrom, undefined); assert.equal(p.superiority.reason, undefined);
  const u = PY.sd_ratio_3_5_15, k2 = G.kruskal([{ name: 'a', values: u.a }, { name: 'b', values: u.b }, { name: 'c', values: REF.continuous_5_5.a }]);
  nearCi(k2.follow.pairs.find(q => q.a === 0 && q.b === 1).superiority.ci, u.newcombe_5_bm, 'kruskal pair, unequal spread');
});
