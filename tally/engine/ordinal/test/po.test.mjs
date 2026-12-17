// Score test of proportional odds, Brant, and the partial proportional-odds model, against R
// (test/r-po.R, stored in test/r-po.json: VGAM 1.1-9, brant 0.3-0, numDeriv; R 4.3.3) on the
// three cumulative cases of test/refs.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const ord = createOrdinal({ la, dist });
const refs = JSON.parse(readFileSync(here('./refs.json')));
const R = JSON.parse(readFileSync(here('./r-po.json')));
const cases = refs.cases.filter((c) => c.kind === 'cumulative').map((c) => ({ c, r: R.cases.find((x) => x.id === c.id), f: ord.fit(c.model, c.data) }));
const near = (a, b, rel, abs, what) => assert.ok(Math.abs(a - b) <= abs + rel * Math.abs(b), `${what}: ${a} vs ${b}`);

test('score test of proportional odds: all terms and each term equal R (numDeriv on a hand likelihood)', () => {
  for (const { c, r, f } of cases) {
    near(f.logLik, r.poLogLik, 0, 1e-9, c.id + ' PO logLik (VGAM)');
    const s = ord.proportionalOdds(f).score;
    assert.equal(s.ok, true);
    near(s.statistic, r.score.all.statistic, 1e-6, 0, c.id + ' score');
    assert.equal(s.df, r.score.all.df);
    r.score.terms.forEach((t, k) => { assert.equal(s.terms[k].term, t.term); near(s.terms[k].statistic, t.statistic, 1e-6, 1e-9, c.id + ' score ' + t.term); assert.equal(s.terms[k].df, t.df); });
  }
});

test('score test exists where the likelihood-ratio check is refused (crossing)', () => {
  const { f } = cases.find((x) => x.c.id === 'po.logit.broken');
  const po = ord.proportionalOdds(f);
  assert.equal(po.lr.ok, false); assert.equal(po.lr.reason, 'crossing');
  assert.ok(po.score.ok && po.score.p < 1e-10);
});

test('Brant equals R by hand (Brant 1990); the brant package differs as its untransposed covariance block predicts', () => {
  for (const { c, r, f } of cases.filter((x) => x.r.brant)) {
    const b = ord.proportionalOdds(f).brant;
    near(b.statistic, r.brant.byHand, 1e-8, 0, c.id + ' Brant');
    r.brant.byHandTerms.forEach((v, k) => near(b.terms[k].statistic, v, 1e-8, 1e-10, c.id + ' Brant term ' + k));
    // brant 0.3-0 fills the (l, j) block with C, not t(C), with glm's tolerance (1e-8) and vcov() diagonal
    // blocks: that emulation reproduces it to 1e-6, while Brant's formula is 4e-4 to 3e-3 away.
    r.brant.package.forEach((v, k) => near(v, r.brant.untransposedGlm8[k], 1e-6, 0, c.id + ' brant package vs emulation ' + k));
    assert.ok(Math.abs(r.brant.package[0] / r.brant.byHand - 1) > 1e-4);
  }
});

test('partial proportional odds: estimates and log-likelihood equal VGAM, SEs the observed information in R', () => {
  let checked = 0;
  for (const { c, r, f } of cases) for (const pr of r.partial) {
    const q = ord.partial(f, { relax: [pr.term] });
    if (pr.crossing) { assert.equal(q.ok, false, c.id + ' ' + pr.term); assert.equal(q.reason, 'crossing'); assert.ok(q.rows.length > 0); continue; }
    assert.equal(q.ok, true, c.id + ' ' + pr.term + ' ' + q.reason);
    near(q.logLik, pr.logLik, 0, 1e-8, c.id + ' ' + pr.term + ' logLik');
    near(q.lr.statistic, pr.lr, 1e-7, 1e-8, c.id + ' ' + pr.term + ' LR');
    assert.equal(q.lr.df, q.columns.filter((x) => !x.parallel).length * (q.levels.length - 2));
    pr.thresholds.forEach((v, j) => near(q.thresholds[j], v, 0, 1e-6, c.id + ' threshold ' + j));
    pr.seThresholdsObserved.forEach((v, j) => near(q.seThresholds[j], v, 1e-5, 0, c.id + ' SE threshold ' + j));
    assert.deepEqual(q.columns.map((x) => x.name), pr.columns);
    const relaxed = [], tied = [];
    q.columns.forEach((col, k) => {
      pr.slopes[k].forEach((v, j) => near(col.coefficients[j], v, 0, 1e-6, c.id + ' ' + col.name + ' cut ' + j));
      if (col.parallel) tied.push(col.se[0]); else relaxed.push(...col.se);
    });
    relaxed.forEach((v, k) => near(v, pr.seRelaxedObserved[k], 1e-5, 0, c.id + ' SE relaxed ' + k));
    tied.forEach((v, k) => near(v, pr.seTiedObserved[k], 1e-5, 0, c.id + ' SE tied ' + k));
    // Whole covariance (same parameter order as R's; VGAM's slopes have the opposite sign): every entry to 1e-5 of the largest.
    const big = Math.max(...pr.covObserved.flat().map(Math.abs)), sg = (i) => (i < q.thresholds.length ? 1 : -1);
    pr.covObserved.forEach((row, i) => row.forEach((v, j) => near(q.cov[i][j], sg(i) * sg(j) * v, 0, 1e-5 * big, c.id + ' cov ' + i + ',' + j)));
    // Fitted probabilities are proper.
    assert.ok(q.fitted.every((row) => row.every((v) => v > 0) && Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-12));
    checked++;
  }
  assert.equal(checked, 7);
});

test('partial: odds ratios, parallel columns equal across cuts, refusals and argument checks', () => {
  const { f } = cases[0];
  const q = ord.partial(f, { relax: ['g'] });
  for (const col of q.columns) {
    assert.deepEqual(col.oddsRatios, col.coefficients.map(Math.exp));
    if (col.parallel) assert.ok(col.coefficients.every((v) => v === col.coefficients[0]));
  }
  assert.equal(q.covNames.length, q.cov.length);
  assert.throws(() => ord.partial(f, { relax: ['nope'] }), /not a term/);
  assert.throws(() => ord.partial(f, {}), /relax/);
  const probit = cases.find((x) => x.c.id === 'po.probit.interaction').f;
  assert.equal(ord.partial(probit, { relax: ['g'] }).columns[0].oddsRatios, null);
  const two = ord.fit({ response: 'y', terms: ['x'] }, { y: [0, 1, 0, 1, 1, 0], x: [1, 2, 3, 4, 5, 2] });
  assert.equal(ord.partial(two, { relax: ['x'] }).reason, 'two-categories');
});

test('partial: units and offsets of a predictor change nothing but its own slope', () => {
  const { c, f } = cases[1];
  const d = { ...c.data, x: c.data.x.map((v) => v * 1e3 + 1e4) };
  const a = ord.partial(f, { relax: ['x'] }), b = ord.partial(ord.fit(c.model, d), { relax: ['x'] });
  near(b.logLik, a.logLik, 0, 1e-9, 'logLik');
  b.columns[0].coefficients.forEach((v, j) => near(v * 1e3, a.columns[0].coefficients[j], 1e-7, 0, 'slope ' + j));
  b.columns[1].se.forEach((v, j) => near(v, a.columns[1].se[j], 1e-6, 0, 'other SE ' + j));
});
