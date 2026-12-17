// Brant against an independent route and two packages, the likelihood-ratio check against
// ordinal::clm nominal effects, and profile limits of the partial fit's slopes (test/r-po2.R, stored
// in test/r-po2.json; R 4.3.3) on four synthetic seeded cases (factors, a rare level, a number near 50
// with an interaction, a single column).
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
const R = JSON.parse(readFileSync(here('./r-po2.json'))), R3 = JSON.parse(readFileSync(here('./r-po3.json')));
const model = (c, link = 'logit') => ({ ...c.model, factors: Array.isArray(c.model.factors) ? {} : c.model.factors, link });
const fits = Object.fromEntries(R.cases.map((c) => [c.id, ord.fit(model(c), c.data)]));
const near = (a, b, rel, abs, what) => assert.ok(Math.abs(a - b) <= abs + rel * Math.abs(b), `${what}: ${a} vs ${b}`);

test('Brant: overall, per term and per column equal the stacked-logit route written from Brant (1990), 1e-8', () => {
  for (const c of R.cases) {
    const f = fits[c.id], b = ord.proportionalOdds(f).brant, h = c.brant.hand;
    // Small cells (case B): the separate fits' probabilities are not nested at some rows, so Brant's
    // joint covariance is indefinite and R's overall statistic is negative; Tally refuses it.
    // Tally refuses it, overall and per term ('covariance-indefinite'), and counts the rows.
    if (h.all.statistic <= 0) {
      assert.equal(b.ok, false, c.id); assert.equal(b.reason, 'covariance-indefinite'); assert.ok(b.nonNested > 0);
      b.terms.forEach((t, k) => { assert.equal(t.ok, false); assert.equal(t.reason, 'covariance-indefinite'); assert.equal(t.df, h.terms[k].df); });
    } else {
      assert.equal(b.ok, true, c.id); near(b.statistic, h.all.statistic, 1e-8, 0, c.id + ' all');
      h.terms.forEach((t, k) => { assert.equal(b.terms[k].term, t.term); near(b.terms[k].statistic, t.statistic, 1e-8, 1e-12, c.id + ' ' + t.term); assert.equal(b.terms[k].df, t.df); });
    }
    assert.equal(b.df, h.all.df);
    h.slopes.forEach((row, j) => row.forEach((v, k) => near(b.slopes[j][k], v, 1e-8, 1e-10, c.id + ' slope ' + j + ',' + k)));
  }
});

test('Brant packages: car::poTest equals Tally on every one-column contrast; all three packages use an asymmetric matrix', () => {
  for (const c of R.cases) {
    const po = ord.proportionalOdds(fits[c.id]), b = po.brant, h = c.brant.hand, car = c.brant.car;
    // One-column contrasts (each term with one column) against the hand route and car. A one-column
    // contrast reads only the diagonal of each covariance block, where the packages' untransposed
    // block makes no difference. car fits with glm's default tolerance: 1e-6.
    const K = c.counts.length - 1;
    let k0 = 0, single = 0;
    b.terms.forEach((t) => {
      const width = t.df / (K - 1);
      if (width === 1 && t.ok) {
        near(t.statistic, h.columns[k0].statistic, 1e-8, 1e-12, c.id + ' ' + t.term + ' (hand, one column)');
        near(t.statistic, car.columns[k0], 1e-6, 1e-9, c.id + ' ' + t.term + ' (car)');
        single++;
      }
      k0 += width;
    });
    assert.ok(single >= 1 || c.id === 'B');
    // Every column alone, hand route against car (factor levels included).
    h.columns.forEach((col, k) => near(car.columns[k], col.statistic, 1e-6, 1e-9, c.id + ' column ' + k + ' car vs hand'));
    // Several columns at once: car's overall equals the hand route with block (l, j) set to block (j, l)
    // untransposed (an asymmetric matrix), not Brant's covariance.
    near(car.all, h.untransposed.all, 1e-5, 0, c.id + ' car overall = untransposed'); // 1e-5: B (a rare level) is ill-conditioned (4e-6)
    if (c.columns.length > 1) { assert.ok(car.asymmetry > 1e-4, c.id + ' car matrix asymmetric'); assert.ok(Math.abs(car.all / h.untransposed.all - 1) < Math.abs(car.all / (b.statistic ?? h.all.statistic) - 1)); }
    // brant 0.3-0 and gofcat 0.1.2 give the same numbers (to 1e-9) and also follow the untransposed
    // matrix; their glm fits at the default tolerance and vcov() diagonal blocks move them (A, C, D under 1e-4;
    // B, ill-conditioned, 4.6%), hence 5e-2 here; the car check above is what tells the orientations apart.
    const pk = c.brant.brantPackageByVar, gc = c.brant.gofcat;
    pk.statistic.forEach((v, k) => near(gc.statistic[k], v, 1e-9, 0, c.id + ' gofcat = brant ' + k));
    near(pk.statistic[0], h.untransposed.all, 5e-2, 0, c.id + ' brant package near untransposed');
    if (c.columns.length > 1 && b.ok) assert.ok(Math.abs(pk.statistic[0] / b.statistic - 1) > 1e-4);
  }
});

test('likelihood-ratio check equals ordinal::clm nominal_test where the relaxed fit does not cross', () => {
  let compared = 0, refused = 0;
  for (const c of R.cases) {
    const po = ord.proportionalOdds(fits[c.id]), nom = c.nominal;
    near(fits[c.id].logLik, nom.poLogLik, 0, 1e-7, c.id + ' PO logLik (clm)');
    po.lr.terms.forEach((t, k) => {
      const gap = nom.termGaps[k];
      if (!(gap > 1e-6)) { assert.equal(t.ok, false, c.id + ' ' + t.term + ' crosses in R'); refused++; return; }
      assert.equal(t.ok, true, c.id + ' ' + t.term + ' ' + t.reason);
      near(t.statistic, nom.lrHand[k], 1e-7, 1e-8, c.id + ' ' + t.term + ' LR by hand');
      // clm calls a nominal fit invalid when its thresholds cross at x = 0, outside the data
      // (case C, x near 50): NA there, so only the hand route is compared.
      const row = nom.test.rows.indexOf(t.term);
      if (typeof nom.test.lrt[row] !== 'number') return;
      near(t.statistic, nom.test.lrt[row], 1e-6, 1e-7, c.id + ' ' + t.term + ' nominal_test');
      assert.equal(t.df, nom.test.df[row]);
      compared++;
    });
    // All terms relaxed together: clm (y ~ 1, nominal = all terms); B is refused (g alone separates).
    if (c.id === 'B') { assert.equal(po.lr.ok, false); assert.equal(po.lr.reason, 'separation'); }
    else { near(po.lr.statistic, nom.all.lr, 1e-6, 1e-7, c.id + ' all nominal'); assert.equal(po.lr.df, nom.all.df); }
  }
  assert.equal(compared, 6, 'compared ' + compared + ', refused ' + refused);
  assert.equal(refused, 1);
});

test('profile limits of the partial fit slopes equal a separately written R profile, 1e-6', () => {
  for (const pr of R.profile) {
    const c = R.cases.find((x) => x.id === pr.id);
    const pp = ord.partial(ord.fit(model(c, pr.link), c.data), { relax: [pr.relax] });
    assert.equal(pp.ok, true, pr.id + ' ' + pr.relax + ' ' + pp.reason);
    near(pp.logLik, pr.logLik, 0, 1e-8, pr.id + ' logLik');
    const lim = ord.profile(pp);
    assert.equal(lim.length, pr.names.length);
    lim.forEach((r, k) => {
      const w = pr.id + ' ' + pr.link + ' ' + r.name;
      near(r.estimate, pr.estimate[k], 0, 1e-7, w + ' estimate');
      // Since ordinal-6 a refit that crosses at a row of the data is outside the model: the one side
      // whose R limit here lies past the crossing boundary (C, w at the last cut, upper) is open,
      // as the crossing-aware R profile of test/r-po3.json finds (po3.test.mjs).
      const r3 = R3.profile.find((x) => x.id === pr.id && x.relax === pr.relax).rows.filter((x) => x.slope)[k];
      if (r3.upperOpen) assert.equal(r.upperOpen, true, w); else near(r.upper, pr.upper[k], 0, 1e-6, w + ' upper');
      near(r.lower, pr.lower[k], 0, 1e-6, w + ' lower');
      assert.equal(r.lowerOpen, false);
      if (pr.link === 'logit') near(r.ratio.lower, Math.exp(r.lower), 1e-12, 0, w + ' ratio'); else assert.equal(r.ratio, null);
    });
  }
});

test('profile of a partial fit: names, units, and other functions refuse it', () => {
  const c = R.cases.find((x) => x.id === 'A'), pp = ord.partial(fits.A, { relax: ['g'] });
  const one = ord.profile(pp, { which: ['gb:1|2'] });
  assert.equal(one.length, 1); assert.equal(one[0].name, 'gb:1|2');
  // Thresholds of a partial fit can be profiled since ordinal-6 (po3.test.mjs); a proportional fit's cannot.
  assert.equal(ord.profile(pp, { which: ['1|2'] })[0].name, '1|2');
  assert.throws(() => ord.profile(fits.A, { which: ['1|2'] }), /no slope/);
  // x in other units: limits rescale exactly
  const d = { ...c.data, x: c.data.x.map((v) => v * 1e3 + 1e4) };
  const a = ord.profile(pp, { which: ['x'] })[0], b = ord.profile(ord.partial(ord.fit(model(c), d), { relax: ['g'] }), { which: ['x'] })[0];
  near(b.lower * 1e3, a.lower, 1e-6, 0, "lower"); near(b.upper * 1e3, a.upper, 1e-6, 0, "upper");
  assert.equal(ord.predict(pp).ok, true); // predictions for partial fits since ordinal-6
  assert.equal(ord.margins(pp).ok, true); // marginal effects for partial fits since ordinal-7 (po4.test.mjs)
  assert.throws(() => ord.termTests(pp), /term tests/);
  assert.throws(() => ord.partial(pp, { relax: ['g'] }), /cumulative/);
  assert.equal(ord.compare(fits.A, pp).ok, false);
});
