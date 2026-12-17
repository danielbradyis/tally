// The two-by-two interaction power (power.mjs) against Tally's own linear model (../lm): the noncentrality is the
// type 3 interaction sum of squares of the noise-free cell means over sigma^2, and the power is the rejection rate of
// the lm type 3 F test on seeded simulated data. Run: node --test test/interaction_lm.test.mjs (about 10 s).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const here = (p) => new URL(p, import.meta.url);
const P = await loadPower();
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const lm = createLm({ la, dist: await loadDist() });

let seed = 20261119;
const unif = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(unif())) * Math.cos(2 * Math.PI * unif());

// Cells (a1 b1, a1 b2, a2 b1, a2 b2); interaction contrast (m11 - m12) - (m21 - m22) = 1.3.
const ns = [8, 12, 10, 15], means = [5, 4.4, 3, 3.7], sd = 1.1, difference = (5 - 4.4) - (3 - 3.7);
function data(noise) {
  const a = [], b = [], y = [];
  ns.forEach((n, c) => { for (let i = 0; i < n; i++) { a.push(c < 2 ? 'a1' : 'a2'); b.push(c % 2 ? 'b2' : 'b1'); y.push(means[c] + noise()); } });
  return { a, b, y };
}
const model = { response: 'y', terms: ['a', 'b', 'a:b'], contrasts: 'sum' };

test('interaction lambda equals the lm type 3 sum of squares of the cell means over sigma^2 (relative 1e-10)', () => {
  // Residuals +0.5, -0.5 in pairs within each cell (a 15th value gets 0) leave every cell mean, so the SS, exactly as they are.
  let j = 0;
  const d = data(() => { const r = [0.5, -0.5][j % 2]; j++; return r; });
  let start = 0;
  ns.forEach((n, c) => { if (n % 2) d.y[start + n - 1] = means[c]; start += n; });
  const noisy = data(gauss);
  const ss = lm.anova(lm.fit(model, d), { type: 3 }).row('a:b').ss;
  const p = P.interactionPower({ difference, sd, ns });
  assert.ok(Math.abs(ss / sd ** 2 - p.lambda) <= 1e-10 * p.lambda + 1e-12, `lambda ${p.lambda} vs lm ${ss / sd ** 2}`);
  assert.equal(lm.anova(lm.fit(model, noisy), { type: 3 }).residual.df, p.df2);
});

test('interaction power equals the lm type 3 F rejection rate on 20,000 simulated data sets (absolute 4 SE)', () => {
  const p = P.interactionPower({ difference, sd, ns }).power, sims = 20000;
  let hits = 0;
  for (let s = 0; s < sims; s++) if (lm.anova(lm.fit(model, data(() => sd * gauss())), { type: 3 }).row('a:b').p < 0.05) hits++;
  const rate = hits / sims, se = Math.sqrt(p * (1 - p) / sims);
  assert.ok(Math.abs(rate - p) <= 4 * se, `power ${p}, simulated ${rate}, SE ${se}`);
  // A deliberate error is caught: equal cells at the arithmetic mean size (ignoring the imbalance) falls outside the tolerance.
  const wrong = P.interactionPower({ difference, sd, n: 11.25 }).power;
  assert.ok(Math.abs(rate - wrong) > 4 * se, `deliberate error ${wrong} not caught`);
});
