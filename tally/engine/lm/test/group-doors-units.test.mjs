// Job group-doors-units (26 Nov 2026): rcbd and latinSquare of wrappers.mjs with the blocks random, a stated unit and
// several rows a unit. Nested data: 2 or 3 readings (rows) from each pot (unit); 5 blocks x 4 treatments, and a 4 x 4
// Latin square. Reference: tally/docs/jobs/group-doors-units/reference.py on the pot means, stored in
// refs-group-doors-units.json: statsmodels 0.15.0 MixedLM (REML; blocks, or rows and columns, random) for the variance
// components, the treatment differences, their standard error and the Wald chi-squared (= df x F in a balanced design),
// and the sequential ANOVA with the blocks fixed (OLS) for F, df, p and the mean square, which are the same there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createWrappers } from '../wrappers.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const w = createWrappers({ la, dist: await loadDist() });
const J = JSON.parse(readFileSync(here('./refs-group-doors-units.json'), 'utf8'));
const rel = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${label}: got ${a}, reference ${b}`);
const LS = { row: 'row', col: 'col', trt: 'trt', response: 'y' };
const CASES = [
  { id: 'rcbd', run: (d, o) => w.rcbd(d, o), unit: 'pot', keys: ['block', 'trt', 'pot'], ref: J.rcbd, opt: {}, comps: r => ({ block: r.mixedOnUnitMeans.blockVariance }) },
  { id: 'latinSquare', run: (d, o) => w.latinSquare(d, { ...LS, ...o }), unit: 'spot', keys: ['row', 'col', 'trt', 'spot'], ref: J.latin, opt: {}, comps: r => ({ row: r.mixedOnUnitMeans.vcomp.row, col: r.mixedOnUnitMeans.vcomp.col }) },
];
// the unit means, by hand: one row a unit, in the order the units first appear
function unitMeans(data, unit, keys) {
  const at = new Map(); data[unit].forEach((u, i) => { if (!at.has(u)) at.set(u, []); at.get(u).push(i); });
  const out = { y: [...at.values()].map(g => g.reduce((s, i) => s + data.y[i], 0) / g.length) };
  for (const k of keys) out[k] = [...at.values()].map(g => data[k][g[0]]);
  return out;
}
// F, df, p and the mean square of the fixed-block ANOVA; the mixed model's components, differences and their standard error
function isReference(r, c, random) {
  const F = c.ref.fixedBlocksOnUnitMeans, M = c.ref.mixedOnUnitMeans;
  rel(r.trt.F, F.F, 1e-9, 'F'); assert.equal(r.trt.df, F.df[0]); assert.equal(r.dfResidual, F.df[1]); rel(r.trt.p, F.p, 1e-8, 'p'); rel(r.mse, F.mse, 1e-9, 'mean square');
  assert.equal(r.n, c.ref.nUnits);
  if (!random) return;
  rel(r.trt.F * r.trt.df, M.waldChi2, 2e-5, 'Wald chi-squared (MixedLM)'); rel(r.variance.residual, M.residualVariance, 2e-5, 'residual variance (MixedLM)');
  for (const [k, v] of Object.entries(c.comps(c.ref))) rel(r.variance[k], v, 5e-3, k + ' variance (MixedLM)');
  r.means.forEach((m, i) => rel(m.estimate, F.means[i], 1e-10, 'mean ' + i));
  const first = r.means[0].level, d = r.pairs.filter(p => p.contrast.split(' - ').includes(String(first)));
  assert.equal(d.length, M.differences.length);
  d.forEach((p, i) => { rel(Math.abs(p.estimate), Math.abs(M.differences[i]), 1e-8, 'difference ' + i); rel(p.se, M.seDifference[i], 2e-5, 'se of a difference (MixedLM)'); assert.equal(p.df, F.df[1]); });
}

// ---------------------------------------------------------------- step 0: what the wrappers did before this job
for (const c of CASES) {
  const means = unitMeans(c.ref.data, c.unit, c.keys);
  test(`existing, ${c.id}: one row a pot, blocks random: the mixed model of statsmodels (with and without the unit named)`, () => {
    assert.equal(c.ref.data.y.length, c.ref.nRows); assert.equal(means.y.length, c.ref.nUnits);
    isReference(c.run(means, { random: true }), c, true);
    const r = c.run(means, { random: true, unit: c.unit }); isReference(r, c, true); assert.deepEqual(r.warnings, []); assert.equal(r.unit.stated, true);
  });
  test(`existing, ${c.id}: blocks fixed, the pot named, several rows a pot: refused by default, the pot means with "average"`, () => {
    assert.throws(() => c.run(c.ref.data, { unit: c.unit }), e => e.reason === 'repeated_units' && e.units === c.ref.nUnits);
    const r = c.run(c.ref.data, { unit: c.unit, duplicates: 'average' });
    isReference(r, c, false); assert.equal(r.nRows, c.ref.nRows); assert.deepEqual(r.warnings.map(x => x.code), ['averaged_repeated_units']);
  });
}

// ---------------------------------------------------------------- step 3: blocks random, the pot named, several rows a pot
// Found in step 0: with unequal numbers of rows a pot the random path answered 'unbalanced' (rcbd) or "a Latin square has
// ... one value in each cell" (latinSquare) whatever was asked, although the stated unit gives one value per cell.
const FAULT = {};
for (const c of CASES) {
  test(`${c.id}, blocks random, the pot named, 2 or 3 rows a pot: refused for the unit by default, as with the blocks fixed`, FAULT, () => {
    for (const duplicates of [undefined, 'refuse']) {
      let fixed; try { c.run(c.ref.data, { unit: c.unit, duplicates }); } catch (e) { fixed = e; }
      assert.throws(() => c.run(c.ref.data, { random: true, unit: c.unit, duplicates }), e => {
        assert.equal(e.reason, 'repeated_units'); assert.equal(e.units, c.ref.nUnits); assert.match(e.message, new RegExp('"' + c.unit + '"')); assert.match(e.message, /"average"/);
        assert.equal(e.message, fixed.message); assert.deepEqual(e.rows, fixed.rows);
        return true;
      });
    }
  });
  test(`${c.id}, blocks random, the pot named, duplicates "average": the pot means, n the pots (statsmodels MixedLM)`, FAULT, () => {
    const r = c.run(c.ref.data, { random: true, unit: c.unit, duplicates: 'average' });
    isReference(r, c, true);
    assert.equal(r.random, true); assert.equal(r.nRows, c.ref.nRows); assert.equal(r.duplicates, 'average'); assert.deepEqual(r.unit.by, [c.unit]); assert.equal(r.unit.stated, true);
    assert.deepEqual(r.warnings.map(x => x.code), ['averaged_repeated_units']); assert.equal(r.warnings[0].units, c.ref.nUnits); assert.equal(r.warnings[0].equalSizes, false);
    assert.match(r.warnings[0].message, new RegExp('n is the number of units, ' + c.ref.nUnits + ', not the ' + c.ref.nRows + ' rows'));
    // the same numbers as the pot means given one row a pot
    const direct = c.run(unitMeans(c.ref.data, c.unit, c.keys), { random: true, unit: c.unit });
    rel(r.trt.F, direct.trt.F, 1e-12, 'F'); assert.equal(r.trt.ddf, direct.trt.ddf); rel(r.pairs[0].se, direct.pairs[0].se, 1e-12, 'se');
  });
  test(`${c.id}, blocks random, the pot named, duplicates "warn" or "units": the rows as units are not this design; the refusal says what to do`, FAULT, () => {
    for (const duplicates of ['warn', 'units']) assert.throws(() => c.run(c.ref.data, { random: true, unit: c.unit, duplicates }), e => {
      assert.ok(e instanceof TypeError); assert.match(e.message, new RegExp('"' + c.unit + '"')); assert.match(e.message, /duplicates "average"/); assert.doesNotMatch(e.message, /unit0|splitplot:/);
      if (c.id === 'rcbd') assert.equal(e.reason, 'unbalanced');
      return true;
    }, duplicates);
  });
  test(`${c.id}, blocks random, no unit named, unequal rows a cell: still the layout refusal (nothing says what a unit is)`, () => {
    assert.throws(() => c.run(c.ref.data, { random: true }), e => e instanceof TypeError && (c.id === 'rcbd' ? e.reason === 'unbalanced' : /Latin square/.test(e.message)));
  });
  test(`${c.id}, blocks random, a unit that lies in two treatments is refused for that, whatever the rule`, () => {
    const d = { ...c.ref.data, [c.unit]: c.ref.data[c.unit].map((u, i) => (i === 0 ? c.ref.data[c.unit][c.ref.data.y.length - 1] : u)) };
    for (const duplicates of [undefined, 'average', 'warn']) assert.throws(() => c.run(d, { random: true, unit: c.unit, duplicates }), e => e.reason === 'unit_contradicts_error', String(duplicates));
  });
}

// ---------------------------------------------------------------- step 4: a missing response in a unit (beside splitplot-units.test.mjs, "review 6, row 3")
for (const c of CASES) for (const random of [false, true]) {
  test(`${c.id}, blocks ${random ? 'random' : 'fixed'}: a missing response in a unit is refused, never read as 0, when a stated unit is averaged`, () => {
    for (const bad of [null, '', NaN, undefined]) {
      const d = { ...c.ref.data, y: c.ref.data.y.slice() }; d.y[2] = bad;
      assert.throws(() => c.run(d, { random, unit: c.unit, duplicates: 'average' }), e => e instanceof TypeError && /finite/.test(e.message), c.id + ', y ' + String(bad));
    }
  });
}
test('blocks fixed, the pot named, duplicates "warn": the layout refusal says the rows are counted as units and what to do', () => {
  for (const c of CASES) assert.throws(() => c.run(c.ref.data, { unit: c.unit, duplicates: 'warn' }), e => e instanceof TypeError && new RegExp('"' + c.unit + '"').test(e.message) && /duplicates "average"/.test(e.message));
});
