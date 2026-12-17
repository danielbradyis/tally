// Partial fits (ordinal-6): profile limits of thresholds and slopes with the crossing rule, the
// likelihood-ratio test at zero of each slope, predicted probabilities; Brant with a singular joint
// covariance and with rows that are not nested. References: test/r-po3.R, stored in test/r-po3.json
// (R 4.3.3, ordinal 2026.7.26, VGAM 1.1-14, numDeriv); cases A and C come from test/r-po2.json.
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
const R2 = JSON.parse(readFileSync(here('./r-po2.json'))), R = JSON.parse(readFileSync(here('./r-po3.json')));
const near = (a, b, rel, abs, what) => assert.ok(Math.abs(a - b) <= abs + rel * Math.abs(b), `${what}: ${a} vs ${b}`);
const caseOf = (id) => R2.cases.find((c) => c.id === id);
const partialOf = (p) => { const c = caseOf(p.id); return ord.partial(ord.fit({ ...c.model, link: p.link }, c.data), { relax: [p.relax] }); };

test('partial fits: profile limits of thresholds and slopes equal a separately written R profile with the crossing rule, 1e-6', () => {
  let open = 0;
  for (const p of R.profile) {
    const pp = partialOf(p);
    assert.equal(pp.ok, true); near(pp.logLik, p.logLik, 0, 1e-8, p.id + ' logLik');
    const lim = [...ord.profile(pp, { which: 'thresholds' }), ...ord.profile(pp)];
    assert.equal(lim.length, p.rows.length);
    lim.forEach((r, k) => {
      const w = p.rows[k], what = p.id + ' ' + p.link + ' ' + r.name;
      near(r.estimate, w.estimate, 1e-9, 1e-9, what + ' estimate');
      assert.equal(r.lowerOpen, w.lowerOpen, what + ' lower open'); assert.equal(r.upperOpen, w.upperOpen, what + ' upper open');
      if (!w.lowerOpen) near(r.lower, w.lower, 0, 1e-6, what + ' lower'); else assert.equal(r.lower, -Infinity);
      if (!w.upperOpen) near(r.upper, w.upper, 0, 1e-6, what + ' upper'); else assert.equal(r.upper, Infinity);
      open += w.lowerOpen + w.upperOpen;
      if (!w.slope) { assert.equal(r.lr, null); assert.equal(r.ratio, null); }
    });
  }
  // Case C, w relaxed: the upper side of w at the last cut reaches the crossing boundary (R: 0.7764,
  // deviance there below 3.84) before the limit; the profile without the rule closed it at 0.7800,
  // where the refit crosses at one row (r-po2.json).
  assert.equal(open, 1);
  const c = R.profile.find((p) => p.id === 'C').rows.find((w) => w.name === 'w:4');
  assert.equal(c.upperOpen, true); assert.ok(c.boundary[1] > 0.77 && c.boundary[1] < 0.78);
});

test('partial fits: likelihood-ratio test at zero of every slope equals R constrained Newton, 1e-6', () => {
  for (const p of R.profile) {
    const lim = ord.profile(partialOf(p)), slopes = p.rows.filter((w) => w.slope);
    lim.forEach((r, k) => {
      const w = slopes[k];
      if (w.zeroCrosses) { assert.equal(r.lr, null, r.name); return; }
      near(r.lr.statistic, w.lrZero, 1e-6, 1e-9, p.id + ' ' + r.name + ' LR at 0'); assert.equal(r.lr.df, 1);
      near(r.lr.p, dist.chi2Sf(w.lrZero, 1), 1e-6, 1e-12, r.name + ' p');
    });
  }
});

test('partial fits: predicted probabilities and SEs equal the R delta method, clm and vglm', () => {
  for (const p of R.predict) {
    const c = caseOf(p.id), pp = partialOf(p), at = p.atRows.map((i) => Object.fromEntries(Object.keys(c.data).map((v) => [v, c.data[v][i - 1]])));
    const own = ord.predict(pp), given = ord.predict(pp, { at });
    assert.equal(own.ok, true); assert.equal(own.rows, undefined);
    own.average.estimate.forEach((v, k) => { near(v, p.average.estimate[k], 0, 1e-8, p.id + ' average ' + k); near(own.average.se[k], p.average.se[k], 1e-6, 1e-9, p.id + ' average se ' + k); });
    near(own.average.estimate.reduce((t, v) => t + v, 0), 1, 0, 1e-12, 'sum');
    // the average over the fit's own rows equals the mean of its fitted probabilities
    own.average.estimate.forEach((v, k) => near(v, pp.fitted.reduce((t, r) => t + r[k], 0) / pp.fitted.length, 0, 1e-12, 'fitted'));
    given.rows.forEach((r, i) => r.estimate.forEach((v, k) => {
      const what = p.id + ' ' + p.link + ' row ' + i + ' cat ' + k;
      near(v, p.rows[i].estimate[k], 0, 1e-8, what); near(r.se[k], p.rows[i].se[k], 1e-6, 1e-9, what + ' se');
      near(v, p.clm.estimate[i][k], 0, 1e-6, what + ' clm'); near(r.se[k], p.clm.se[i][k], 1e-5, 1e-8, what + ' clm se');
      near(v, p.vglm.estimate[i][k], 0, 1e-6, what + ' vglm');
    }));
    near(pp.logLik, p.clm.logLik, 0, 1e-7, 'clm logLik'); near(pp.logLik, p.vglm.logLik, 0, 1e-6, 'vglm logLik');
  }
  // A row at which the partial fit's cumulative probabilities cross is outside the model: refused.
  const p = R.predict.find((q) => q.relax === 'x'), pp = partialOf(p), b = pp.columns.find((col) => col.name === 'x').coefficients;
  const th = pp.thresholds, cross = (x) => th.some((t, j) => j > 0 && t - x * b[j] <= th[j - 1] - x * b[j - 1]);
  let x = 1; while (!cross(x) && x < 1e9) x *= 2;
  assert.ok(cross(x));
  const r = ord.predict(pp, { at: [{ x: 0, g: 'a' }, { x, g: 'a' }, { x: -x, g: 'b' }] });
  assert.equal(r.ok, false); assert.equal(r.reason, 'crossing'); assert.deepEqual(r.rows.filter((i) => i !== 2), [1]);
  // ordinal-7: marginal effects at the same rows refuse each effect whose rows cross (slope: the row
  // itself; contrast: at either level), with no estimates; the others are not affected.
  const me = ord.margins(pp, { at: [{ x: 0, g: 'a' }, { x, g: 'a' }, { x: -x, g: 'b' }] }), sx = me.effects.find((e) => e.variable === 'x');
  assert.equal(me.ok, true); assert.equal(sx.ok, false); assert.equal(sx.reason, 'crossing'); assert.deepEqual(sx.rows, r.rows);
  assert.equal(sx.average, undefined); assert.equal(me.refused, me.effects.filter((e) => !e.ok).length);
  const ok0 = ord.margins(pp, { at: [{ x: 0, g: 'a' }] });
  assert.equal(ok0.refused, 0); assert.ok(ok0.effects.every((e) => e.ok && Number.isFinite(e.average.se[0])));
  assert.throws(() => ord.predict(pp, { vcov: 'cluster' }), /cluster/);
});

test('Brant: a singular joint covariance refuses the overall test; terms kept when rows are nested, withheld when not', () => {
  for (const c of R.cases) {
    const f = ord.fit({ response: 'y', terms: c.model.terms }, c.data), b = ord.proportionalOdds(f).brant, h = c.brant;
    // R: condition number of the overall contrast covariance above 1e10, smallest eigenvalue positive
    assert.ok(h.all.condition > 1e10 && h.all.minEigen > 0, c.id);
    assert.equal(b.ok, false, c.id); assert.equal(b.reason, 'rank-lost'); assert.equal(b.nonNested, h.nonNested, c.id + ' nonNested');
    if (h.nonNested === 0) {
      // The terms' own blocks are well conditioned: their statistics stand. 2e-5: R's own route moves
      // them by 5e-6 when x and z are centred (the slopes lie along a near-null direction).
      h.terms.forEach((t, k) => { assert.equal(b.terms[k].ok, true); near(b.terms[k].statistic, t.statistic, 2e-5, 0, c.id + ' ' + t.term); });
      assert.equal(b.warning, null);
    } else {
      b.terms.forEach((t) => { assert.equal(t.ok, false); assert.equal(t.reason, 'rank-lost'); assert.equal(t.df, 2); });
    }
  }
  // Positive definite covariance with rows not nested (case C of r-po2.json): tests given, warned.
  const c = caseOf('C'), b = ord.proportionalOdds(ord.fit(c.model, c.data)).brant;
  assert.equal(b.ok, true); assert.ok(b.nonNested > 0); assert.equal(b.warning, 'not-nested');
  near(b.nonNestedShare, b.nonNested / c.data.y.length, 0, 1e-15, 'share');
  const a = caseOf('A'), ba = ord.proportionalOdds(ord.fit(a.model, a.data)).brant;
  assert.equal(ba.nonNested, 0); assert.equal(ba.warning, null);
});
