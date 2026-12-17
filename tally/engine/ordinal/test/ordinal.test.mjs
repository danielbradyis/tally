// Ordinal and multinomial regression against reference numbers (statsmodels, SciPy; numbers
// only): refs.json is made by make-refs.py. Run: npm test (from tally/engine/ordinal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm } from '../../glm/glm.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('refs.json'), 'utf8'));
const stored = JSON.parse(readFileSync(here('../../../docs/research/2026-11-followup/reference-values.json'), 'utf8')).cases.find((c) => c.id === 'G9.orderedLogit.1');
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const ord = createOrdinal({ la, dist }), glm = createGlm({ la, dist });
const byId = (id) => refs.cases.find((c) => c.id === id);
const close = (got, want, rel, abs = 1e-12) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
function misses(label, got, want, rel, abs, out = []) {
  if (Array.isArray(want)) { assert.equal(got.length, want.length, label + ': length'); want.forEach((w, i) => misses(label + '[' + i + ']', got[i], w, rel, abs, out)); }
  else if (!close(got, want, rel, abs)) out.push(`${label}: got ${got}, expected ${want}`);
  return out;
}
const triple = (t) => [t.statistic, t.df, t.p];
const cumulative = refs.cases.filter((c) => c.kind === 'cumulative');
const fits = new Map(cumulative.map((c) => [c.id, ord.fit(c.model, c.data)]));
const mnCase = byId('mn.logit.interaction'), mn = ord.multinomial(mnCase.model, mnCase.data);

test('stored case G9.orderedLogit.1 (statsmodels; R ordinal::clm agrees to 3e-8), sign as TA-G9-3', () => {
  const f = ord.fit({ response: 'y', terms: ['x'] }, stored.args[0]), e = stored.expect;
  assert.deepEqual(misses('G9', [f.coefficients[0], f.se[0], f.thresholds[0], f.thresholds[1], f.logLik], [e.beta, e.seBeta, e.cut1, e.cut2, e.logLik], 1e-6), []);
  assert.ok(f.oddsRatios[0] > 1 && close(f.oddsRatios[0], Math.exp(e.beta), 1e-6));
  assert.deepEqual(f.thresholdNames, ['1|2', '2|3']);
});

test('proportional odds, logit and probit, with a factor interaction: estimates, SEs, likelihood', () => {
  let values = 0;
  for (const c of cumulative) {
    const f = fits.get(c.id), e = c.expect, bad = [];
    assert.equal(f.ok, true, c.id + ': ' + f.reason);
    if (c.model.terms.includes('g:sex')) assert.deepEqual(f.names, ['x', 'gb', 'gc', 'sexm', 'gb:sexm', 'gc:sexm']);
    misses('thresholds', f.thresholds, e.thresholds, c.tol.coef, 1e-9, bad); misses('coefficients', f.coefficients, e.coefficients, c.tol.coef, 1e-9, bad);
    misses('se', f.se, e.se, c.tol.se, 0, bad); misses('seThresholds', f.seThresholds, e.seThresholds, c.tol.se, 0, bad);
    misses('logLik', f.logLik, e.logLik, c.tol.logLik, 0, bad); misses('logLik (statsmodels)', f.logLik, e.logLikStatsmodels, 1e-9, 0, bad);
    assert.deepEqual(bad, [], c.id);
    assert.equal(f.oddsRatios === null, c.model.link === 'probit');
    for (const row of f.fitted) assert.ok(close(row.reduce((a, b) => a + b, 0), 1, 1e-12) && row.every((v) => v > 0));
    values += e.thresholds.length * 2 + e.coefficients.length * 2 + 1;
  }
  assert.ok(values >= 45, 'values ' + values);
});

test('profile-likelihood limits, odds ratios and one-coefficient likelihood-ratio tests', () => {
  for (const c of cumulative) {
    const pr = ord.profile(fits.get(c.id)), bad = [];
    pr.forEach((r, i) => {
      misses(r.name + ' limits', [r.lower, r.upper], c.expect.profile[i], c.tol.profile, 1e-8, bad);
      misses(r.name + ' lr', [r.lr.statistic, r.lr.p], c.expect.lr1[i], 1e-6, 1e-9, bad);
      assert.ok(!r.lowerOpen && !r.upperOpen);
      if (c.model.link === 'logit') assert.ok(close(r.ratio.lower, Math.exp(c.expect.profile[i][0]), 1e-5)); else assert.equal(r.ratio, null);
    });
    assert.deepEqual(bad, [], c.id);
  }
  assert.throws(() => ord.profile(fits.get('po.logit.interaction'), { which: ['0|1'] }), /no slope/); // thresholds: Wald only
  const one = ord.profile(fits.get('po.logit.interaction'), { which: ['x'], level: 0.9 })[0], all = ord.profile(fits.get('po.logit.interaction'))[0];
  assert.ok(one.lower > all.lower && one.upper < all.upper);
});

test('likelihood-ratio tests of terms; a main effect under its interaction is not tested', () => {
  for (const c of cumulative) {
    const tt = ord.termTests(fits.get(c.id)), bad = [];
    for (const t of tt) {
      if (c.expect.termTests[t.term]) misses(t.term, triple(t), c.expect.termTests[t.term], c.tol.stat, 1e-9, bad);
      else assert.equal(t.skipped, 'marginal', c.id + ' ' + t.term);
    }
    assert.equal(tt.filter((t) => t.ok).length, Object.keys(c.expect.termTests).length);
    assert.deepEqual(bad, [], c.id);
  }
  const c = byId('po.logit.interaction'), small = ord.fit({ ...c.model, terms: ['x', 'g', 'sex'] }, c.data);
  assert.deepEqual(misses('compare', triple(ord.compare(small, fits.get(c.id))), c.expect.termTests['g:sex'], 1e-6, 1e-9), []);
  assert.equal(ord.compare(fits.get(c.id), small).reason, 'not-nested');
  assert.equal(ord.compare(small, mn).reason, 'not-comparable');
});

test('proportional-odds check: likelihood-ratio test against the partial model, and Brant', () => {
  for (const c of cumulative) {
    const po = ord.proportionalOdds(fits.get(c.id)), e = c.expect, bad = [];
    // Where the relaxed fit's cumulative probabilities cross at a row of the data (found here
    // and, separately, by the reference script) there is a reason and no p-value.
    const lrCheck = (label, got, want) => { if (want[3]) { assert.equal(got.reason, 'crossing', c.id + ' ' + label); assert.equal(got.p, undefined); assert.equal(got.df, want[1]); } else misses(label, triple(got), want.slice(0, 3), 1e-5, 1e-7, bad); };
    lrCheck('LR all', po.lr, e.poLR);
    for (const t of po.lr.terms) lrCheck('LR ' + t.term, t, e.poLRterms[t.term]);
    assert.equal(po.lr.terms.length, Object.keys(e.poLRterms).length);
    if (c.model.link === 'logit') {
      misses('Brant all', triple(po.brant), e.brant, 1e-6, 1e-9, bad);
      for (const t of po.brant.terms) misses('Brant ' + t.term, triple(t), e.brantTerms[t.term], 1e-6, 1e-9, bad);
      misses('Brant slopes', po.brant.slopes, e.brantSlopes, 1e-7, 1e-9, bad);
    } else assert.equal(po.brant.reason, 'logit-only');
    assert.equal(po.provisional, undefined); // lifted: Brant checked (po2.test.mjs)
    assert.deepEqual(bad, [], c.id);
  }
  const broken = ord.proportionalOdds(fits.get('po.logit.broken')), fine = ord.proportionalOdds(fits.get('po.logit.interaction'));
  assert.ok(broken.brant.p < 1e-9 && fine.brant.p > 0.2);
  assert.ok(broken.brant.terms.find((t) => t.term === 'x').p < 1e-9 && broken.brant.terms.find((t) => t.term === 'sex').p > 0.05); // it names the term
  assert.ok(broken.lr.terms.find((t) => t.term === 'sex').p > 0.05 && fine.lr.terms.find((t) => t.term === 'g:sex').p > 0.2);
  assert.equal(ord.proportionalOdds(ord.fit({ response: 'y', terms: ['x'] }, { y: [0, 1, 0, 1, 1, 0], x: [1, 2, 3, 1, 5, 2] })).reason, 'two-categories');
});

test('multinomial logit: estimates, SEs, relative risk ratios, intervals, likelihood-ratio tests', () => {
  const e = mnCase.expect, t = mnCase.tol, bad = [];
  assert.equal(mn.ok, true); assert.equal(mn.reference, 'none'); assert.deepEqual(mn.outcomes, ['mild', 'severe']);
  misses('coefficients', mn.coefficients, e.coefficients, t.coef, 1e-10, bad); misses('se', mn.se, e.se, t.se, 0, bad);
  misses('logLik', mn.logLik, e.logLik, t.logLik, 0, bad); misses('logLikNull', mn.logLikNull, e.logLikNull, 1e-9, 0, bad); // statsmodels iterates the null fit; here it is the closed form
  misses('overall', triple(mn.lrOverall), e.lrOverall, 1e-8, 1e-12, bad);
  const z = 1.959963984540054;
  mn.rrrWald.forEach((row, k) => row.forEach((lim, j) => misses('wald', lim, [Math.exp(e.coefficients[k][j] - z * e.se[k][j]), Math.exp(e.coefficients[k][j] + z * e.se[k][j])], 1e-7, 0, bad)));
  assert.ok(close(mn.relativeRiskRatios[1][1], Math.exp(e.coefficients[1][1]), 1e-8));
  const pr = ord.profile(mn), q = mn.names.length;
  for (const [k, lim] of Object.entries(e.profile)) {
    const r = pr.find((o) => o.name === mn.covNames[k]);
    misses(r.name, [r.lower, r.upper], lim, t.profile, 1e-8, bad); misses(r.name + ' lr', [r.lr.statistic, r.lr.p], e.lr1[k], 1e-6, 1e-9, bad);
    assert.ok(close(r.ratio.upper, Math.exp(lim[1]), 1e-5));
  }
  assert.equal(pr.length, 2 * (q - 1));
  for (const tt of ord.termTests(mn)) { if (e.termTests[tt.term]) misses(tt.term, triple(tt), e.termTests[tt.term], t.stat, 1e-9, bad); else assert.equal(tt.skipped, 'marginal'); }
  assert.deepEqual(bad, []);
  // another reference category: the same likelihood, coefficients are differences
  const alt = ord.multinomial({ ...mnCase.model, reference: 'severe' }, mnCase.data);
  assert.ok(close(alt.logLik, mn.logLik, 1e-12));
  assert.deepEqual(misses('rebased', alt.coefficients[1], mn.coefficients[0].map((v, j) => v - mn.coefficients[1][j]), 1e-8, 1e-9), []);
  assert.deepEqual(misses('rebased', alt.coefficients[0], mn.coefficients[1].map((v) => -v), 1e-8, 1e-9), []);
});

test('two categories: both models equal the binary logistic regression of the GLM module', () => {
  const c = byId('po.logit.interaction'), d = { ...c.data, b: c.data.y.map((v) => (v > 1 ? 1 : 0)) };
  const g = glm.fit({ response: 'b', terms: c.model.terms, factors: c.model.factors, family: 'binomial' }, d);
  const m = ord.multinomial({ ...c.model, response: 'b', link: undefined }, d), o = ord.fit({ ...c.model, response: 'b' }, d);
  assert.deepEqual(misses('mn', m.coefficients[0], g.coefficients, 1e-8, 1e-10), []); assert.deepEqual(misses('mn se', m.se[0], g.se, 1e-7), []);
  assert.deepEqual(misses('po', [-o.thresholds[0], ...o.coefficients], g.coefficients, 1e-8, 1e-10), []);
  assert.ok(close(o.logLik, g.logLik, 1e-11) && close(m.logLik, g.logLik, 1e-11));
});

test('whole-number weights equal repeated rows; a zero weight removes the row', () => {
  const c = byId('po.logit.broken'), n = c.data.y.length, w = c.data.y.map((_, i) => i % 3), rep = { y: [], x: [], g: [], sex: [] };
  for (let i = 0; i < n; i++) for (let k = 0; k < w[i]; k++) for (const key of Object.keys(rep)) rep[key].push(c.data[key][i]);
  for (const fn of ['fit', 'multinomial']) {
    const a = ord[fn]({ ...c.model, weights: 'w' }, { ...c.data, w }), b = ord[fn](c.model, rep);
    assert.deepEqual(misses(fn, [a.logLik, ...a.coefficients.flat(), ...a.se.flat()], [b.logLik, ...b.coefficients.flat(), ...b.se.flat()], 1e-8, 1e-10), []);
  }
});

test('separation: complete, quasi and none agree with linear programming on 186 datasets', () => {
  const count = { cumulative: {}, probit: {}, multinomial: {} };
  refs.separation.forEach((s, i) => {
    const data = { y: s.y }, terms = s.X[0].map((_, j) => 'x' + j);
    terms.forEach((t, j) => { data[t] = s.X.map((r) => r[j]); });
    for (const [key, f] of [['cumulative', ord.fit({ response: 'y', terms }, data)], ['probit', ord.fit({ response: 'y', terms, link: 'probit' }, data)], ['multinomial', ord.multinomial({ response: 'y', terms }, data)]]) {
      const want = s[key === 'probit' ? 'cumulative' : key], got = f.ok ? 'none' : f.reason === 'separation' ? f.separation.kind : f.reason;
      assert.equal(got, want, `dataset ${i}, ${key}`);
      if (!f.ok) assert.ok(f.separation.terms.length >= 1 && f.separation.terms.every((t) => terms.includes(t)) && f.fallback === 'not-available');
      count[key][got] = (count[key][got] || 0) + 1;
    }
  });
  assert.equal(refs.separation.length, 186);
  // a factor-by-factor multinomial model that statsmodels cannot fit: the label is from linear programming
  const sepFit = ord.multinomial(mnCase.model, { ...mnCase.data, y: refs.mnSeparated.y });
  assert.equal(sepFit.reason, 'separation'); assert.equal(sepFit.separation.kind, refs.mnSeparated.label);
  assert.ok(count.cumulative.complete >= 15 && count.cumulative.quasi >= 15 && count.multinomial.quasi >= 15, JSON.stringify(count));
});

test('separation names the term; a strong but finite fit is not refused', () => {
  const y = [1, 1, 2, 2, 2, 2, 3, 3, 3, 1, 2, 3], g = ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c', 'a', 'b', 'c'], z = [0.1, -0.4, 0.3, 0.2, -0.1, 0.5, -0.3, 0.4, 0, 0.6, -0.2, 0.1];
  const f = ord.fit({ response: 'y', terms: ['z', 'g'] }, { y, g, z });
  assert.equal(f.reason, 'separation'); assert.deepEqual(f.separation.terms, ['g']); assert.equal(f.separation.kind, 'quasi');
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], strong = ord.fit({ response: 'y', terms: ['x'] }, { y: [1, 1, 1, 1, 2, 1, 2, 2, 3, 2, 3, 3], x });
  assert.equal(strong.ok, true); assert.ok(strong.coefficients[0] > 1);
});

test('review round 1: the verdict does not depend on units; a zero-weight row does not block the check', () => {
  const x = [-3.479, -2.354, -2.245, -1.054, -0.996, -0.922, -0.86, -0.766, -0.734, -0.721, -0.715, -0.331, -0.158, -0.105, 0.099, 0.132, 0.17, 0.604, 0.802, 0.917, 0.995, 1.003, 1.11, 1.188, 1.253, 1.296, 1.356, 1.473, 1.612, 1.955];
  const y = x.map((_, i) => Math.floor(i / 6)); // complete separation (the reviewer's case, labelled by linear programming)
  for (const k of [1, 0.001, 1000, 1e-6, 1e6]) for (const f of [ord.fit({ response: 'y', terms: ['x'] }, { y, x: x.map((v) => v * k) }), ord.fit({ response: 'y', terms: ['x'], link: 'probit' }, { y, x: x.map((v) => v * k) }), ord.multinomial({ response: 'y', terms: ['x'] }, { y, x: x.map((v) => v * k) })]) {
    assert.equal(f.reason, 'separation', 'x times ' + k); assert.equal(f.separation.kind, 'complete');
  }
  // a finite fit in other units: the same model, coefficients and limits rescaled
  const c = byId('po.logit.broken'), k = 1000, a = fits.get(c.id), b = ord.fit(c.model, { ...c.data, x: c.data.x.map((v) => v * k) });
  assert.ok(close(b.logLik, a.logLik, 1e-12) && close(b.coefficients[0] * k, a.coefficients[0], 1e-9) && close(b.se[0] * k, a.se[0], 1e-8) && close(b.cov[2][2] * k * k, a.cov[2][2], 1e-8));
  const pa = ord.profile(a)[0], pb = ord.profile(b)[0];
  assert.ok(close(pb.lower * k, pa.lower, 1e-7) && close(pb.upper * k, pa.upper, 1e-7) && close(pb.lr.statistic, pa.lr.statistic, 1e-8));
  const ba = ord.proportionalOdds(a).brant, bb = ord.proportionalOdds(b).brant;
  assert.ok(close(bb.statistic, ba.statistic, 1e-8) && close(bb.slopes[0][0] * k, ba.slopes[0][0], 1e-8));
  const ma = ord.multinomial(c.model, c.data), mb = ord.multinomial(c.model, { ...c.data, x: c.data.x.map((v) => v * k) });
  assert.ok(close(mb.coefficients[0][1] * k, ma.coefficients[0][1], 1e-9) && close(mb.se[0][1] * k, ma.se[0][1], 1e-8) && close(ord.profile(mb)[0].upper * k, ord.profile(ma)[0].upper, 1e-7));
  // review round 2: a predictor with a large offset (x + 1e4, spread 0.004) gives the same slopes, SEs and limits
  const off = c.data.x.map((v) => 1e4 + v * 0.004), co = ord.fit(c.model, { ...c.data, x: off }), mo = ord.multinomial(c.model, { ...c.data, x: off });
  assert.ok(co.ok && mo.ok && close(co.logLik, a.logLik, 1e-11) && close(mo.logLik, ma.logLik, 1e-11));
  assert.ok(close(co.coefficients[0] * 0.004, a.coefficients[0], 1e-8) && close(co.se[0] * 0.004, a.se[0], 1e-7) && close(mo.se[1][1] * 0.004, ma.se[1][1], 1e-7));
  assert.deepEqual(misses('offset: other slopes', [...co.coefficients.slice(1), ...co.se.slice(1)], [...a.coefficients.slice(1), ...a.se.slice(1)], 1e-7, 1e-10), []);
  assert.ok(close(co.thresholds[0] - 1e4 * co.coefficients[0], a.thresholds[0], 1e-6) && close(ord.profile(co)[0].upper * 0.004, pa.upper, 1e-6));
  // a row with weight 0 and a far x changes nothing, the check included
  const g = byId('po.logit.interaction'), far = { y: [...g.data.y, 0], x: [...g.data.x, 600], g: [...g.data.g, 'a'], sex: [...g.data.sex, 'f'], w: [...g.data.y.map(() => 1), 0] };
  const fw = ord.fit({ ...g.model, weights: 'w' }, far), p0 = ord.proportionalOdds(fits.get(g.id)), p1 = ord.proportionalOdds(fw);
  assert.ok(close(fw.logLik, fits.get(g.id).logLik, 1e-12));
  p0.lr.terms.forEach((t, i) => { assert.equal(p1.lr.terms[i].reason, t.reason); if (t.ok) assert.ok(close(p1.lr.terms[i].statistic, t.statistic, 1e-7)); });
  assert.ok(close(p1.brant.statistic, p0.brant.statistic, 1e-8));
});

test('refusals and input rules', () => {
  const d = { y: [1, 2, 3, 1, 2, 3, 1, 3], x: [1, 2, 1, 4, 2, 6, 3, 1] };
  assert.equal(ord.fit({ response: 'y', terms: ['x'], levels: [1, 2, 3, 4] }, d).reason, 'empty-category');
  assert.deepEqual(ord.fit({ response: 'y', terms: ['x'], levels: [1, 2, 3, 4] }, d).categories, [4]);
  assert.equal(ord.multinomial({ response: 'y', terms: ['x'] }, { y: [1, 1, 1], x: [1, 2, 3] }).reason, 'outcome-constant');
  const text = { y: ['low', 'high', 'mid', 'low', 'high', 'mid', 'low', 'mid'], x: d.x };
  assert.throws(() => ord.fit({ response: 'y', terms: ['x'] }, text), /order of the categories/);
  assert.equal(ord.fit({ response: 'y', terms: ['x'], levels: ['low', 'mid', 'high'] }, text).ok, true);
  assert.throws(() => ord.fit({ response: 'y', terms: ['x'], link: 'cloglog' }, d), /link/);
  assert.throws(() => ord.fit({ response: 'y', terms: ['x'] }, { y: [1, 2, NaN], x: [1, 2, 3] }), /missing/);
  assert.throws(() => ord.multinomial({ response: 'y', terms: ['x'], reference: 9 }, d), /reference/);
  assert.throws(() => ord.profile({ ok: false }), /fitted model/);
  const al = ord.fit({ response: 'y', terms: ['x', 'x2'] }, { ...d, x2: d.x.map((v) => 2 * v) });
  assert.ok(al.ok && Number.isNaN(al.coefficients[1]) && al.aliased[0].column === 'x2' && al.df === 3);
});

test('deliberate errors are caught by the tolerances above', () => {
  const c = byId('po.logit.interaction'), f = fits.get(c.id), e = c.expect, pr = ord.profile(f), z = 1.959963984540054;
  assert.ok(!close(-f.coefficients[0], e.coefficients[0], c.tol.coef), 'the opposite sign convention');
  assert.ok(pr.some((r, i) => !close(r.estimate + z * r.se, e.profile[i][1], 1e-3)), 'Wald limits for profile limits');
  assert.ok(!close(fits.get('po.probit.interaction').coefficients[0], e.coefficients[0], 0.05), 'probit for logit');
  const po = ord.proportionalOdds(f);
  const gTerm = po.lr.terms.find((t) => t.term === 'g'), gBrant = po.brant.terms.find((t) => t.term === 'g');
  assert.ok(!close(dist.chi2Sf(gTerm.statistic, 6), e.poLRterms.g[2], 0.05), 'df cols (J-1) for cols (J-2)');
  assert.ok(!close(gTerm.statistic, e.brantTerms.g[0], 0.01) && !close(gBrant.statistic, e.poLRterms.g[0], 0.01), 'the likelihood-ratio statistic for Brant');
  const alt = ord.multinomial({ ...mnCase.model, reference: 'mild' }, mnCase.data);
  assert.ok(!close(alt.coefficients[0][1], mnCase.expect.coefficients[0][1], 0.05), 'the wrong reference category');
  assert.ok(!close(mn.rrrWald[1][1][1], Math.exp(mnCase.expect.profile[String(mn.names.length + 1)][1]), 1e-3), 'Wald for profile limits (multinomial)');
});

// Round 2 review case (stored 19 November, claude/tally-engine-ordinal-4): probit on separated data
// whose fit stopped on a singular information was called 'rank-lost' before the round 2 fixes
// (commit 78493fb9 gives rank-lost; found again by a seeded search over tied, offset (1e4) and
// scaled (1e-3) predictors: 84 of 3,000 such datasets). Category 3 lies wholly above x = 10000.0005
// and category 1 at or below 10000, 1 and 2 tied at 10000: quasi separation in x alone; with z the
// tie is broken (z = 0.179 for the 2, 0.691 for the 1), so x and z together separate completely,
// shown below by an explicit strictly separating direction.
test('probit separation once called rank-lost is refused as separation (complete with z, quasi without)', () => {
  const d = {"y":[3,3,1,1,3,1,1,3,1,3,1,3,3,3,1,1,3,2,3,3,1,1,3,1,2,1,1,1,3,1,1,1],"x":[10000.0015,10000.001,9999.998,9999.9995,10000.0015,9999.999,9999.9995,10000.0015,9999.9985,10000.001,9999.999,10000.002,10000.0015,10000.0015,9999.999,9999.9995,10000.0015,10000.0005,10000.001,10000.0015,9999.999,9999.9985,10000.0015,9999.9985,10000,10000,9999.9995,9999.999,10000.001,9999.9985,9999.998,9999.9985],"z":[0.489,0.149,0.059,0.044,0.907,0.253,0.791,0.629,0.413,0.536,0.212,0.81,0.854,0.159,0.736,0.026,0.785,0.515,0.702,0.703,0.079,0.718,0.38,0.889,0.179,0.691,0.441,0.001,0.697,0.304,0.367,0.043]};
  const eta = d.x.map((x, i) => 1000 * (x - 10000) - 0.001 * d.z[i]), lo = (k) => Math.min(...eta.filter((_, i) => d.y[i] === k)), hi = (k) => Math.max(...eta.filter((_, i) => d.y[i] === k));
  assert.ok(hi(1) < lo(2) && hi(2) < lo(3), 'x and z separate the categories strictly');
  const f = ord.fit({ response: 'y', terms: ['x', 'z'], link: 'probit' }, d);
  assert.equal(f.ok, false); assert.equal(f.reason, 'separation');
  assert.equal(f.separation.kind, 'complete'); assert.deepEqual(f.separation.terms, ['x', 'z']);
  const g = ord.fit({ response: 'y', terms: ['x'], link: 'probit' }, d);
  assert.equal(g.reason, 'separation'); assert.equal(g.separation.kind, 'quasi'); assert.deepEqual(g.separation.terms, ['x']);
});
