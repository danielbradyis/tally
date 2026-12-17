// Delta-adjusted multiple imputation and its tipping point (delta-adjust.mjs, catalogue row 27.3, delta part).
// Reference: b6-delta-refs.json, made by docs/jobs/partly-b6-mixed/make_refs_delta.py: a hand computation in NumPy
// (normal-model imputation, imputed values shifted by delta, every completed data set refitted by statsmodels OLS,
// Rubin's rules with Barnard-Rubin df, SciPy brentq for the tipping point). The uniform numbers behind the draws are
// stored there and fed to the JavaScript, so the comparison is exact to rounding (1e-8). Then rules that always hold
// (delta 0 is the ordinary imputation result; the seeded generator; a straight line in delta), the experimental unit
// and refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createDeltaAdjust, DEFAULT_M } from '../delta-adjust.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const da = createDeltaAdjust({ la, dist });
const refs = JSON.parse(readFileSync(here('./b6-delta-refs.json'), 'utf8'));
const REL = 1e-8;
let compared = 0;
const near = (got, want, label, rel = REL) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= rel * Math.abs(want) + 1e-12, `${label}: got ${got}, expected ${want}`);
};
const nearAll = (got, want, label, rel) => { assert.equal(got.length, want.length, label + ' length'); want.forEach((w, i) => near(got[i], w, `${label}[${i}]`, rel)); };
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const feed = u => { let i = 0; return { uniform: () => { assert.ok(i < u.length, 'more uniforms asked for than the reference used'); return u[i++]; }, used: () => i }; };
const optsOf = c => ({ response: 'y', group: 'group', reference: 'control', covariates: c.covariates, auxiliary: c.auxiliary, unit: 'id', m: c.m });
const FIELDS = ['estimate', 'se', 'df', 't', 'p', 'within', 'between', 'total', 'lambda', 'riv', 'fmi'];
const D1 = refs.cases[0], base = { ...optsOf(D1), rng: undefined, seed: 20261126 };

for (const c of refs.pool) {
  test(`pool ${c.id}: Rubin's rules against NumPy`, () => {
    const o = c.dfComplete === null ? {} : { dfComplete: c.dfComplete };
    const r = da.pool(c.estimates, c.variances, o);
    assert.equal(r.ok, true, JSON.stringify(r)); noBadNumbers(r);
    for (const f of FIELDS) { if (c.expect[f] === null) { assert.equal(r[f], null, f); assert.equal(r.dfIsInfinite, true); } else near(r[f], c.expect[f], f); }
    nearAll(r.ci, c.expect.ci95, 'ci 95%');
    nearAll(da.pool(c.estimates, c.variances, { ...o, level: 0.9 }).ci, c.expect.ci90, 'ci 90%');
  });
}

for (const c of refs.cases) {
  for (const res of c.results) {
    test(`${c.id} delta ${JSON.stringify(res.delta)}: every imputation and the pooled result against NumPy`, () => {
      const rng = feed(c.uniforms), r = da.analyse(c.data, { ...optsOf(c), rng, delta: res.delta });
      assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300)); noBadNumbers(r);
      assert.equal(rng.used(), c.uniforms.length, 'uniforms used');
      const e = res.expect;
      nearAll(r.estimates, e.estimates, 'estimates'); nearAll(r.variances, e.variances, 'variances');
      for (const f of FIELDS) near(r[f], e[f], f);
      nearAll(r.ci, e.ci, 'ci');
      assert.deepEqual(r.delta, { reference: res.delta.control, treatment: res.delta.treated });
      assert.deepEqual(r.comparison, { treatment: 'treated', reference: 'control' });
    });
  }
  for (const t of c.tipping) {
    test(`${c.id} tipping point at alpha ${t.alpha} against SciPy brentq on refits`, () => {
      const r = da.tippingPoint(c.data, { ...optsOf(c), rng: feed(c.uniforms), range: t.range, steps: t.steps, alpha: t.alpha, shift: t.shift });
      assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300)); noBadNumbers(r);
      nearAll(r.crossings.map(x => x.delta), t.crossings, 'crossings', 1e-8);
      near(r.curve[0].p, t.pAtRangeEnds[0], 'p at the low end'); near(r.curve.at(-1).p, t.pAtRangeEnds[1], 'p at the high end');
      near(r.atZero.p, c.results[0].expect.p, 'p at delta 0'); near(r.atZero.estimate, c.results[0].expect.estimate, 'estimate at delta 0');
      if (t.crossings.length === 0) { assert.equal(r.tipping, null); assert.deepEqual(r.notes, ['conclusion-unchanged-over-the-range']); }
      else { near(r.tipping.delta, t.crossings.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)), 'tipping'); assert.deepEqual(r.notes, []); }
    });
  }
}

test('delta 0 is the ordinary imputation result: no delta, 0, a zero per group and the tipping curve at 0 are the same numbers', () => {
  const plain = da.analyse(D1.data, base);
  assert.equal(plain.ok, true, JSON.stringify(plain).slice(0, 300));
  for (const delta of [0, { treated: 0 }, { control: 0, treated: 0 }]) assert.deepEqual(da.analyse(D1.data, { ...base, delta }), plain);
  for (const shift of ['reference', 'both']) assert.deepEqual(da.analyse(D1.data, { ...base, delta: 0, shift }), plain);
  const t = da.tippingPoint(D1.data, { ...base, range: [-10, 4], steps: 7 });       // a grid that does not contain 0
  assert.equal(t.atZero.delta, 0);
  assert.equal(t.atZero.estimate, plain.estimate); assert.equal(t.atZero.p, plain.p); assert.equal(t.atZero.se, plain.se);
  assert.deepEqual(plain.delta, { reference: 0, treatment: 0 });
});

test('seeded generator: the same seed gives the same result, another seed another; default m', () => {
  const a = da.analyse(D1.data, { ...base, m: undefined, delta: -3 }), b = da.analyse(D1.data, { ...base, m: undefined, delta: -3 });
  assert.deepEqual(a, b);
  assert.equal(a.m, DEFAULT_M); assert.equal(a.estimates.length, DEFAULT_M); assert.equal(a.seed, 20261126);
  assert.notEqual(da.analyse(D1.data, { ...base, seed: 7, delta: -3 }).estimate, a.estimate);
});

test('a straight line in delta, the closed form against putting the shifted values in by hand', () => {
  const at = d => da.analyse(D1.data, { ...base, delta: d });
  const r0 = at(0), r1 = at(-4), r2 = at(-8);
  near(r2.estimate - r1.estimate, r1.estimate - r0.estimate, 'equal steps', 1e-9);
  assert.ok(r1.estimate < r0.estimate, 'a lower delta in the treated group lowers treatment minus reference');
  near(r1.between, r0.between, 'between-imputation variance does not depend on delta', 1e-9);
  const t = da.tippingPoint(D1.data, { ...base, range: [-10, 4], steps: 7 });
  near(t.slope, (r1.estimate - r0.estimate) / -4, 'slope', 1e-9);
  near(t.slope, 6 / 20, 'slope without the covariate is the share missing in the group', 0.08);   // 6 of 20 treated missing; the covariate moves it a little
  // reference group shifted: the sign turns round; both: the two add up
  const ref = da.analyse(D1.data, { ...base, delta: -4, shift: 'reference' }), both = da.analyse(D1.data, { ...base, delta: -4, shift: 'both' });
  assert.ok(ref.estimate > r0.estimate);
  near(both.estimate - r0.estimate, (r1.estimate - r0.estimate) + (ref.estimate - r0.estimate), 'both = sum', 1e-9);
  assert.deepEqual(da.analyse(D1.data, { ...base, delta: { control: -4, treated: -4 } }), both);
  // the reference level named the other way round: other sign. The draws of the coefficients are made in the other
  // coding, so the imputed values differ and the two agree only within the imputation noise (not to rounding).
  const flip = da.analyse(D1.data, { ...base, reference: 'treated', delta: { treated: -4 } });
  assert.deepEqual(flip.comparison, { treatment: 'control', reference: 'treated' });
  assert.deepEqual(flip.delta, { reference: -4, treatment: 0 });
  assert.ok(Math.abs(flip.estimate + r1.estimate) < 0.25 * r1.se, `flipped ${flip.estimate} against ${-r1.estimate}`);
  assert.ok(Math.abs(flip.se / r1.se - 1) < 0.1);
});

test('imputation under missing at random with many imputations agrees with the complete-case analysis (same model)', () => {
  // With the imputation model equal to the analysis model and nothing auxiliary, imputed outcomes carry no
  // information: the pooled estimate tends to the complete-case estimate (Rubin 1987; von Hippel 2007).
  const obs = D1.data.y.map((v, i) => i).filter(i => D1.data.y[i] !== null), pick = col => obs.map(i => col[i]);
  const cc = da.analyse({ id: pick(D1.data.id), group: pick(D1.data.group), base: pick(D1.data.base), y: pick(D1.data.y) }, base);
  assert.deepEqual(cc.notes, ['no-missing-outcome']); assert.equal(cc.m, 0); assert.equal(cc.between, 0); assert.equal(cc.df, obs.length - 3);
  const mi = da.analyse(D1.data, { ...base, m: 4000 });
  assert.ok(Math.abs(mi.estimate - cc.estimate) < 0.05 * cc.se, `MI ${mi.estimate} against complete case ${cc.estimate} (se ${cc.se})`);
  assert.ok(Math.abs(mi.se / cc.se - 1) < 0.05, `MI se ${mi.se} against complete case ${cc.se}`);
  assert.ok(mi.fmi > 0.1 && mi.fmi < 0.5, 'fraction of missing information near the share missing (9 of 40): ' + mi.fmi);
});

test('complete data: the plain ANCOVA, whatever delta is', () => {
  const full = { ...D1.data, y: D1.data.y.map((v, i) => v ?? 60 + (i % 7)) };
  const a = da.analyse(full, base), b = da.analyse(full, { ...base, delta: -50, shift: 'both' });
  assert.equal(a.estimate, b.estimate); assert.equal(a.se, b.se); assert.equal(a.df, 37);
  assert.deepEqual(da.tippingPoint(full, { ...base, range: [-5, 5] }), { ok: false, reason: 'nothing-missing-to-shift' });
  const c = refs.cases[1];                         // nothing missing in the control group
  assert.equal(da.tippingPoint(c.data, { ...optsOf(c), seed: 1, range: [-5, 5], shift: 'reference' }).reason, 'nothing-missing-to-shift');
  assert.deepEqual(da.analyse(c.data, { ...optsOf(c), seed: 1, delta: { control: 3 } }).notes, ['delta-on-a-group-with-nothing-missing']);
});

test('the experimental unit: one row per unit, counts by group, a unit on two rows refused', () => {
  const r = da.analyse(D1.data, base);
  assert.equal(r.n, 40);
  assert.deepEqual(r.observed, { reference: 17, treatment: 14 }); assert.deepEqual(r.missing, { reference: 3, treatment: 6 });
  assert.equal(r.dfComplete, 37);
  // larvae inside cages entered as rows: the cage is the unit, so two rows of one cage are refused, not counted as 2 units
  const cages = { ...D1.data, id: D1.data.id.map((v, i) => 'cage ' + Math.floor(i / 2)) };
  const bad = da.analyse(cages, base);
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'more-than-one-row-per-unit'); assert.deepEqual(bad.detail, { row: 1, unit: 'cage 0' });
  assert.equal(da.tippingPoint(cages, { ...base, range: [-5, 5] }).reason, 'more-than-one-row-per-unit');
});

test('bad input is refused with a reason', () => {
  const d = D1.data, reason = (data, o) => { const r = da.analyse(data, o); assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200)); return r.reason; };
  const set = (col, i, v) => ({ ...d, [col]: d[col].map((x, k) => (k === i ? v : x)) });
  assert.equal(reason(null, base), 'bad-data');
  assert.equal(reason(d, null), 'bad-options');
  assert.equal(reason(d, { ...base, response: 3 }), 'bad-options');
  assert.equal(reason(d, { ...base, covariates: 'base' }), 'bad-options');
  assert.equal(reason(d, { ...base, auxiliary: ['base'] }), 'column-named-twice');
  assert.equal(reason(d, { ...base, covariates: ['nope'] }), 'column-not-found');
  assert.equal(reason({ ...d, base: d.base.slice(1) }, base), 'columns-differ-in-length');
  for (const m of [1, 0, 2.5, -3, '20', 1e6]) assert.equal(reason(d, { ...base, m }), 'bad-m');
  for (const seed of [undefined, -1, 1.5, 2 ** 32, '7']) assert.equal(reason(d, { ...base, seed }), 'bad-seed');
  assert.equal(reason(d, { ...base, rng: {} }), 'bad-rng');
  for (const level of [0, 1, 95, NaN]) assert.equal(reason(d, { ...base, level }), 'bad-level');
  for (const delta of [NaN, Infinity, '3', null, [1], { treated: NaN }]) assert.equal(reason(d, { ...base, delta }), 'bad-delta');
  assert.equal(reason(d, { ...base, delta: { placebo: 1 } }), 'delta-names-unknown-group');
  assert.equal(reason(d, { ...base, delta: 1, shift: 'all' }), 'bad-shift');
  assert.equal(reason(d, { ...base, reference: 'placebo' }), 'reference-not-a-group');
  assert.equal(reason(set('group', 5, null), base), 'missing-group');
  assert.equal(reason(set('group', 5, 'third'), base), 'more-than-two-groups');
  assert.equal(reason({ ...d, group: d.group.map(() => 'a') }, base), 'fewer-than-two-groups');
  assert.equal(reason(set('base', 5, null), base), 'missing-covariate');
  assert.equal(reason(set('base', 5, '51'), base), 'not-a-number');
  assert.equal(reason(set('y', 0, 'high'), base), 'not-a-number');
  assert.equal(reason(set('id', 5, null), base), 'missing-unit');
  assert.equal(reason({ ...d, y: d.y.map((v, i) => (d.group[i] === 'treated' ? null : v)) }, base), 'group-without-outcome');
  assert.equal(reason({ ...d, y: d.y.map((v, i) => ([0, 1, 20].includes(i) ? 50 + i : null)) }, base), 'too-few-observed');
  assert.equal(reason({ ...d, base: d.group.map(g => (g === 'treated' ? 1 : 0)) }, base), 'analysis-model-collinear');
  assert.equal(reason({ ...d, aux: d.base.map(v => 2 * v) }, { ...base, auxiliary: ['aux'] }), 'imputation-model-collinear');
  assert.equal(reason({ ...d, y: d.y.map((v, i) => (v === null ? null : 3 + 2 * d.base[i])) }, base), 'no-residual-variation');
  assert.equal(reason({ ...d, y: d.y.map(v => (v === null ? null : 5)) }, base), 'no-residual-variation');
  const tip = o => { const r = da.tippingPoint(d, { ...base, range: [-5, 5], ...o }); assert.equal(r.ok, false); return r.reason; };
  for (const range of [undefined, [1], [5, -5], [0, 0], [NaN, 1], '0-5']) assert.equal(tip({ range }), 'bad-range');
  assert.equal(tip({ range: [1, 5] }), 'range-must-include-zero');
  for (const alpha of [0, 1, -0.05, NaN]) assert.equal(tip({ alpha }), 'bad-alpha');
  for (const steps of [1, 2.5, 1e6]) assert.equal(tip({ steps }), 'bad-steps');
  assert.equal(tip({ delta: 2 }), 'bad-options');
  assert.equal(tip({ shift: 'none' }), 'bad-shift');
  assert.equal(da.pool([1], [1]).reason, 'fewer-than-2-imputations');
  assert.equal(da.pool([1, 2], [1]).reason, 'bad-estimates');
  assert.equal(da.pool([1, NaN], [1, 1]).reason, 'bad-estimates');
  assert.equal(da.pool([1, 2], [1, -1]).reason, 'bad-estimates');
  assert.equal(da.pool([1, 2], [1, 1], { dfComplete: 0 }).reason, 'bad-df');
  assert.equal(da.pool([1, 2], [1, 1], { level: 1 }).reason, 'bad-level');
  assert.equal(da.pool([1, 1], [0, 0]).reason, 'no-variance');
  assert.throws(() => createDeltaAdjust({}), TypeError);
});

test('a uniform of exactly 0 or 1 from the generator is drawn again, never passed to the normal quantile', () => {
  const c = refs.cases[2]; let i = 0, extra = 0;
  const rng = { uniform: () => { if (i % 7 === 3 && extra < 5) { extra++; i += 0; return extra % 2 ? 0 : 1; } return c.uniforms[i++]; } };
  const r = da.analyse(c.data, { ...optsOf(c), rng });
  assert.equal(r.ok, true); noBadNumbers(r);
  near(r.estimate, c.results[0].expect.estimate, 'estimate'); near(r.p, c.results[0].expect.p, 'p');
});

test('pool without a complete-data df and with identical estimates: the normal distribution, said as dfIsInfinite', () => {
  const r = da.pool([2, 2, 2], [0.5, 0.6, 0.7]);
  assert.equal(r.ok, true); assert.equal(r.df, null); assert.equal(r.dfIsInfinite, true); assert.equal(r.between, 0); assert.equal(r.fmi, 0);
  near(r.p, 0.009823274507519249, 'p');                                   // SciPy 1.18.1: 2 * norm.sf(2 / sqrt(0.6))
  near(r.ci[1] - 2, 1.518181574257992, 'half width');                   // SciPy 1.18.1: norm.ppf(0.975) * sqrt(0.6)
});

test('values compared', () => assert.ok(compared >= 900, 'compared ' + compared));

// Review round 1 (26 Nov 2026), polish item 10.
test("review 10: without a unit column the note 'unit-not-given' says rows are taken as units unchecked", () => {
  const { unit, ...noUnit } = base;
  assert.ok(da.analyse(D1.data, noUnit).notes.includes('unit-not-given'));
  assert.ok(!da.analyse(D1.data, base).notes.includes('unit-not-given'));
  assert.ok(da.tippingPoint(D1.data, { ...noUnit, range: [-10, 4] }).notes.includes('unit-not-given'));
  assert.ok(!da.tippingPoint(D1.data, { ...base, range: [-10, 4] }).notes.includes('unit-not-given'));
});

test('review 10: unit 1 and "1" are one unit, and group levels are compared as trimmed text', () => {
  const ids = D1.data.id.map((_, i) => i + 1);
  const bad = da.analyse({ ...D1.data, id: ids.map((v, i) => (i === 1 ? ' 1' : v)) }, base);
  assert.equal(bad.reason, 'more-than-one-row-per-unit');
  const plain = da.analyse(D1.data, base);
  const spaced = da.analyse({ ...D1.data, group: D1.data.group.map((g, i) => (i % 2 ? g + ' ' : g)) }, { ...base, reference: ' control' });
  assert.equal(spaced.ok, true, JSON.stringify(spaced).slice(0, 200));
  assert.equal(spaced.estimate, plain.estimate); assert.equal(spaced.p, plain.p);
  const num = { ...D1.data, group: D1.data.group.map((g, i) => (g === 'control' ? (i % 2 ? 0 : '0') : (i % 2 ? 1 : '1 '))) };
  const rn = da.analyse(num, { ...base, reference: 0, delta: { 1: -4 } });
  assert.equal(rn.ok, true, JSON.stringify(rn).slice(0, 200));
  assert.equal(rn.estimate, da.analyse(D1.data, { ...base, delta: -4 }).estimate);
});
