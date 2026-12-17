// Regressions found when the block path met the results engine (2026-11-19). Each failed before the fix:
// 1. holders E: the residual profile's upper limit stopped at a saddle (a free SD left at 1e-39, not
//    nudged off zero): block 1.8370 against dense and lme4 1.8824 (SD).
// 2. growth A on logs: Newton stopped where the criterion's rounding hid the decrease (gradient 3.6e-4;
//    variance 1e-6 relative off dense and R), and where it stopped differed between Node and Chromium.
// 3. holders D on logs: at sigma's floor (1e-150) y'Py came out negative by cancellation and the
//    criterion -9e301, which a profile step took as a minimum.
// Fixture: block-regress.json (models and rows as results/mixed.mjs passes them). Run: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const FX = JSON.parse(readFileSync(here('./block-regress.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const both = ({ model, data }) => ['block', 'dense'].map(algebra => mixed.fit({ ...model, algebra }, data));

test('profile: residual upper limit of holders E is the same on block and dense, and matches lme4', () => {
  const [b, d] = both(FX.holdersE), pb = mixed.profile(b), pd = mixed.profile(d);
  assert.equal(b.size.algebra, 'block');
  pb.forEach((x, i) => {
    for (const k of ['lower', 'upper']) assert.ok(rel(x[k], pd[i][k]) < 1e-8 || Math.abs(x[k] - pd[i][k]) < 1e-12, `${x.label} ${k}: block ${x[k]}, dense ${pd[i][k]}`);
  });
  // lme4 1.1-35.1 profile, REML (results/test/refs-mixed.json, E refAll: residual upper 3.54347984791826)
  assert.ok(rel(pb[1].upper, 3.54347984791826) < 1e-8, `residual upper ${pb[1].upper}`);
});

test('fit: growth A on logs converges on the block path (gradient small; equals dense and R)', () => {
  const [b, d] = both(FX.logGrowthA);
  assert.equal(b.size.algebra, 'block');
  assert.ok(b.convergence.gradient < 1e-6, `gradient ${b.convergence.gradient}`);
  assert.ok(rel(b.varcomp[0].cov[0][0], d.varcomp[0].cov[0][0]) < 1e-8, `${b.varcomp[0].cov[0][0]} vs ${d.varcomp[0].cov[0][0]}`);
  assert.ok(rel(b.sigma2, d.sigma2) < 1e-8);
  // lme4 (results/test/refs-mixed.json, A refLog vc): subject 0.00321715487013807, residual 0.00267023896612311
  assert.ok(rel(b.varcomp[0].cov[0][0], 0.00321715487013807) < 1e-7);
  assert.ok(rel(b.sigma2, 0.00267023896612311) < 1e-7);
});

test('criterion: no value at the floor of sigma where y\'Py is lost to cancellation', () => {
  for (const f of both(FX.logHoldersD)) {
    const e = mixed.evaluate(f, [0.12222988067186297, 1e-150], 0);
    assert.ok(e === null || e.crit > f.criterion, `${f.size.algebra}: criterion ${e && e.crit}`);
  }
});
