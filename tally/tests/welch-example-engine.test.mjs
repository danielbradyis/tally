// Welch worked example of tally/docs/jobs/results-words-1/WELCH.md (made-up silk data, 6 animals per group) run through
// Tally's engine and compared with R 4.3.3 (tally/docs/jobs/welch-r-check/reference-r.json, made by reference-r.R after the
// engine answers were saved, Checking work 14). Also pins the numbers the page prints (listed in COMPARE.md): if the engine
// or the data change so that a printed number would change, this fails and WELCH.md must be corrected.
// Run (from tally/): node --test tests/welch-example-engine.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../engine/results/index.mjs';

const R = JSON.parse(readFileSync(new URL('../docs/jobs/welch-r-check/reference-r.json', import.meta.url), 'utf8'));
const A = await load();
const Leaf = [1.58, 1.62, 1.66, 1.68, 1.70, 1.74], Blend = [1.80, 1.84, 1.86, 1.88, 1.92, 1.95];
const G = [{ name: 'Leaf', values: Leaf }, { name: 'Blend', values: Blend }];
const TOL = 1e-9; // relative; observed largest difference 2.9e-12 (Hedges g interval limits)
const close = (got, want, what, rel = TOL) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-15 + rel * Math.abs(want), `${what}: engine ${got}, R ${want}`);
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const resid = a => a.map(v => v - mean(a));

test('Welch on the silk example: group summaries, difference, interval, t, df and P as R t.test', () => {
  const w = A.welch(G);
  assert.equal(w.ok, true); assert.deepEqual(w.groups.map(g => g.name), ['Leaf', 'Blend']);
  close(w.groups[0].mean, R.groups.Leaf.mean, 'Leaf mean'); close(w.groups[0].sd, R.groups.Leaf.sd, 'Leaf sd');
  close(w.groups[1].mean, R.groups.Blend.mean, 'Blend mean'); close(w.groups[1].sd, R.groups.Blend.sd, 'Blend sd');
  assert.deepEqual(w.counts.byGroup, [6, 6]);
  close(w.effect.estimate, R.welch.meanDifference_BlendMinusLeaf, 'difference');
  close(w.effect.ci[0], R.welch.ci95[0], 'ci lower'); close(w.effect.ci[1], R.welch.ci95[1], 'ci upper');
  close(w.test.value, R.welch.t, 't'); close(w.test.df, R.welch.df, 'df'); close(w.test.p, R.welch.p, 'p');
});

test('Hedges g and its 95% interval as R (exact J, non-central t inversion)', () => {
  const s = A.welch(G).standardised;
  assert.equal(s.kind, 'hedges_g');
  close(s.estimate, R.welch.hedgesG, 'g'); close(s.ci[0], R.welch.hedgesCi95[0], 'g lower'); close(s.ci[1], R.welch.hedgesCi95[1], 'g upper');
});

test('Shapiro-Wilk on the residuals, ratio of SDs, Mann-Whitney and permutation P as R', () => {
  const S = globalThis.Stats, raw = [...resid(Blend), ...resid(Leaf)], sw = S.shapiroWilk(raw);
  close(sw.W, R.shapiroWilk.rawResiduals.W, 'W'); close(sw.p, R.shapiroWilk.rawResiduals.p, 'SW p');
  const [g1, g2] = A.welch(G).groups;
  close(Math.min(g1.sd, g2.sd) / Math.max(g1.sd, g2.sd), R.sdRatio_smallerOverLarger, 'SD ratio');
  const mw = A.mannwhitney(G); assert.equal(mw.test.method, 'exact'); close(mw.test.value, R.mannWhitney.U, 'U'); close(mw.test.p, R.mannWhitney.p, 'MW p');
  const pm = A.permutation(G, { permutations: 10000, seed: 1 }); assert.equal(pm.test.method, 'exact'); assert.equal(pm.test.permutations, R.permutation.permutations); close(pm.test.p, R.permutation.p, 'perm p');
});

test('the numbers WELCH.md prints, rounded as the page shows them, still come from the engine', () => {
  const w = A.welch(G), f = (x, d) => x.toFixed(d), sd = (a, b) => Math.min(a, b) / Math.max(a, b);
  assert.deepEqual([w.groups[0].mean, w.groups[0].sd, w.groups[1].mean, w.groups[1].sd].map(x => f(x, 3)), ['1.663', '0.057', '1.875', '0.054']);
  assert.equal(f(w.effect.estimate, 3), '0.212'); assert.equal(f(w.effect.ci[0], 3), '0.140'); assert.equal(f(w.effect.ci[1], 3), '0.283');
  assert.equal(f(w.test.df, 2), '9.97'); assert.equal(f(w.test.value, 2), '6.58'); assert.ok(w.test.p < 0.001, 'P < 0.001');
  assert.equal(f(w.standardised.estimate, 1), '3.5'); assert.equal(f(w.standardised.ci[0], 1), '1.6'); assert.equal(f(w.standardised.ci[1], 1), '5.3');
  assert.equal(f(sd(w.groups[0].sd, w.groups[1].sd), 2), '0.95');
  assert.equal(f(A.mannwhitney(G).test.p, 3), '0.002');
});

test('the engine\'s own residual check says what it does on this example: not computable with 6 per group', () => {
  // The page's Shapiro-Wilk line (raw residuals) is not what the Welch result reports; see COMPARE.md, point 1.
  const c = A.welch(G).checks.find(x => x.id === 'residual_shape');
  assert.equal(c.outcome, 'not_computable'); assert.equal(c.needsPerGroup, 8);
});
