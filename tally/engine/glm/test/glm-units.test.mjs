// Experimental units in the GLM core (job glm-units, 26 Nov 2026; scope page Q95 b, Q96 b, Q71;
// docs/jobs/partly-b5-glm/REVIEW.md finding 1: "glm.mjs has the same gap"). Rows that share an experimental
// unit are not independent: a GLM that takes them as independent gives standard errors that are too small.
// Run: node --test 'engine/glm/test/*.test.mjs' (from tally/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm } from '../glm.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const glm = createGlm({ la, dist: await loadDist() });
const NO_UNITS = 'assumes_each_value_is_a_separate_unit';

// Larvae inside cages: 6 cages (3 per diet), 4 larvae each. The cage is the experimental unit, so n = 6, not 24.
const cageOf = Array.from({ length: 24 }, (_, i) => 'cage ' + (1 + Math.floor(i / 4)));
const larvae = {
  cage: cageOf,
  diet: cageOf.map((_, i) => (i < 12 ? 'control' : 'treated')),
  eggs: [3, 5, 4, 6, 2, 4, 3, 5, 6, 4, 5, 7, 8, 6, 9, 7, 5, 8, 6, 7, 10, 8, 9, 11],
  alive: [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0],
  mass: [1.2, 1.5, 1.1, 1.8, 0.9, 1.4, 1.3, 1.6, 1.7, 1.2, 1.5, 2.1, 2.4, 1.9, 2.6, 2.2, 1.8, 2.5, 2.0, 2.3, 2.9, 2.4, 2.7, 3.1],
};
const FITS = [
  { response: 'eggs', family: 'poisson' }, { response: 'eggs', family: 'poisson', dispersion: 'estimate' },
  { response: 'eggs', family: 'negativeBinomial', theta: 20 }, { response: 'alive', family: 'binomial' },
  { response: 'alive', family: 'binomial', firth: true }, { response: 'mass', family: 'gamma' }, { response: 'mass', family: 'inverseGaussian', link: 'log' },
];

test('larvae inside cages: several rows per unit are refused (units-repeated), never fitted as if n were the rows', () => {
  for (const m of FITS) {
    const label = m.family + (m.firth ? ' firth' : '') + (m.dispersion ? ' quasi' : '');
    const r = glm.fit({ ...m, terms: ['diet'], units: 'cage' }, larvae);
    assert.equal(r.ok, false, label); assert.equal(r.reason, 'units-repeated', label);
    assert.equal(r.units, 6, label); assert.equal(r.rows, 24, label); assert.equal(r.instead, 'gee', label);
    assert.match(r.message, /24 rows/); assert.match(r.message, /6 units/); assert.match(r.message, /GEE/);
    assert.equal(r.coefficients, undefined, label); assert.equal(r.se, undefined, label);
    // the units as a list instead of a column name: the same refusal
    assert.equal(glm.fit({ ...m, terms: ['diet'], units: larvae.cage }, larvae).reason, 'units-repeated', label);
  }
  // one repeat among otherwise separate units is enough
  const one = larvae.cage.map((_, i) => (i === 23 ? 'u0' : 'u' + i));
  const r = glm.fit({ response: 'eggs', terms: ['diet'], family: 'poisson', units: one }, larvae);
  assert.equal(r.reason, 'units-repeated'); assert.equal(r.units, 23); assert.equal(r.rows, 24);
});

test('no units given: the fit is made and says it took every row as a separate unit', () => {
  for (const m of FITS) {
    const f = glm.fit({ ...m, terms: ['diet'] }, larvae);
    assert.equal(f.ok, true, m.family); assert.equal(f.nUnits, null, m.family);
    assert.ok(f.warnings.includes(NO_UNITS), m.family + ': ' + JSON.stringify(f.warnings));
  }
});

// ---- step 2 ----
const refs = JSON.parse(readFileSync(here('refs.json'), 'utf8')).cases;
const main = JSON.parse(readFileSync(here('glm-units-main.json'), 'utf8')).fits; // origin/main's output before units existed
const enc = (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v); // as docs/jobs/glm-units/make-main-snapshot.mjs
const plain = f => JSON.parse(JSON.stringify(f, enc));

test('units all different, or no units: every reference fit is exactly what main gave (only nUnits and the warning are new)', () => {
  assert.equal(refs.length, 19); let compared = 0;
  for (const c of refs) {
    const was = main[c.id]; assert.ok(was, c.id);
    const none = plain(glm.fit(c.model, c.data));
    assert.equal(none.ok, was.ok, c.id);
    assert.equal(none.nUnits, null, c.id); assert.equal(none.warnings.at(-1), NO_UNITS, c.id);
    assert.deepEqual({ ...none, nUnits: undefined, warnings: none.warnings.slice(0, -1) }, { ...was, nUnits: undefined }, c.id + ': no units');
    const n = c.data[c.model.response].length;
    for (const units of [Array.from({ length: n }, (_, i) => i + 1), Array.from({ length: n }, (_, i) => '  plate ' + i + ' ')]) {
      const f = glm.fit({ ...c.model, units }, c.data), got = plain(f);
      assert.equal(got.nUnits, was.nUsed, c.id); assert.ok(!got.warnings.includes(NO_UNITS), c.id);
      assert.deepEqual({ ...got, nUnits: undefined }, { ...was, nUnits: undefined }, c.id + ': one row per unit');
      assert.equal(f.coef(f.names[0]), f.coefficients[0]);
      compared++;
    }
    // as a column of the data
    const col = plain(glm.fit({ ...c.model, units: '__unit' }, { ...c.data, __unit: Array.from({ length: n }, (_, i) => 'u' + i) }));
    assert.deepEqual({ ...col, nUnits: undefined, factors: undefined }, { ...was, nUnits: undefined, factors: undefined }, c.id + ': units column');
  }
  assert.equal(compared, 38);
});

test('one row per cage (the cage totals): fits with n = cages, and the tools on the fit work as before', () => {
  const cages = { cage: [1, 2, 3, 4, 5, 6].map(i => 'cage ' + i), diet: ['control', 'control', 'control', 'treated', 'treated', 'treated'], eggs: [18, 14, 22, 30, 26, 38], larvae: [4, 4, 4, 4, 4, 4], alive: [2, 1, 3, 3, 3, 3] };
  const m = { response: 'eggs', terms: ['diet'], family: 'poisson' };
  const f = glm.fit({ ...m, units: 'cage' }, cages), bare = glm.fit(m, cages);
  assert.equal(f.ok, true); assert.equal(f.nUnits, 6); assert.equal(f.nUsed, 6); assert.equal(f.dfResidual, 4); assert.deepEqual(f.warnings, []);
  assert.deepEqual(f.coefficients, bare.coefficients); assert.deepEqual(f.se, bare.se);
  assert.deepEqual(plain(glm.profile(f)), plain(glm.profile(bare)));
  assert.deepEqual(plain(glm.anova(f, { type: 2 })), plain(glm.anova(bare, { type: 2 })));
  assert.deepEqual(plain(glm.robust(f, { type: 'HC3' })), plain(glm.robust(bare, { type: 'HC3' })));
  assert.deepEqual(plain(glm.predict(f, { diet: ['treated'] })), plain(glm.predict(bare, { diet: ['treated'] })));
  const small = glm.fit({ ...m, terms: [], units: 'cage' }, cages);
  assert.deepEqual(plain(glm.compare(small, f)), plain(glm.compare(glm.fit({ ...m, terms: [] }, cages), bare)));
  // survivors out of the larvae of each cage: one binomial row per cage is one unit however many trials it holds
  const b = glm.fit({ response: 'alive', trials: 'larvae', terms: ['diet'], family: 'binomial', units: 'cage' }, cages);
  assert.equal(b.ok, true); assert.equal(b.nUnits, 6); assert.deepEqual(b.warnings, []);
  // the larva-level rows of the same cages, taken as 24 separate units, claim a standard error that the 6 cages cannot give:
  // the fault this job closes (same totals per cage, so the same coefficients; only the units option tells the two apart)
  const rows = glm.fit({ response: 'eggs', terms: ['diet'], family: 'poisson' }, larvae);
  assert.ok(rows.warnings.includes(NO_UNITS)); assert.equal(rows.dfResidual, 22);
  assert.ok(Math.abs(rows.coefficients[1] - f.coefficients[1]) < 1e-9); // log(94 / 54) either way
});

test('unit names are compared as text without surrounding spaces; rows that are not used do not count', () => {
  const d = { y: [1, 3, 2, 5, 4, 7], x: [0, 1, 2, 3, 4, 5] }, m = { response: 'y', terms: ['x'], family: 'poisson' };
  const reason = (units, extra = {}) => { const f = glm.fit({ ...m, ...extra, units }, d); return f.ok ? 'ok ' + f.nUnits : f.reason; };
  assert.equal(reason(['a', 'b', 'c', 'd', 'e', 'f']), 'ok 6');
  assert.equal(reason(['a', ' a', 'c', 'd', 'e', 'f']), 'units-repeated');
  assert.equal(reason(['a', 'b', 'c', 'd', 'e', 'a\t ']), 'units-repeated');
  assert.equal(reason([1, ' 1 ', 2, 3, 4, 5]), 'units-repeated');          // the number 1 and the text ' 1 ' are one unit
  assert.equal(reason([1, '1', 2, 3, 4, 5]), 'units-repeated');
  assert.equal(reason(['a', 'A', 'c', 'd', 'e', 'f']), 'ok 6');             // capitals are kept: a and A are two names
  assert.equal(reason(['a b', 'ab', 'c', 'd', 'e', 'f']), 'ok 6');          // spaces inside a name are kept
  assert.equal(reason([true, false, 'c', 'd', 'e', 'f']), 'ok 6');
  assert.equal(reason([0, 1, 2, 3, 4, 5]), 'ok 6');                         // 0 is a name
  const r = glm.fit({ ...m, units: ['a', ' a', 'a ', 'd', 'e', 'f'] }, d);
  assert.equal(r.units, 4); assert.equal(r.rows, 6); assert.equal(r.n, 6); assert.equal(r.nUsed, 6);
  // a row with weight 0 is left out of the fit, so it is not a repeat; with a weight it is
  assert.equal(reason([1, 1, 2, 3, 4, 5], { weights: [0, 1, 1, 1, 1, 1] }), 'ok 5');
  assert.equal(reason([1, 1, 2, 3, 4, 5], { weights: [2, 1, 1, 1, 1, 1] }), 'units-repeated');
  const b = { y: [0, 1, 1, 2, 3, 3], t: [0, 3, 3, 3, 3, 3], x: [0, 1, 2, 3, 4, 5] };
  const fb = glm.fit({ response: 'y', trials: 't', terms: ['x'], family: 'binomial', units: [1, 1, 2, 3, 4, 5] }, b); // row 1 has 0 trials
  assert.equal(fb.ok, true); assert.equal(fb.nUnits, 5); assert.equal(fb.nUsed, 5);
  // the units are looked at before anything else is refused: a separated outcome with repeated units is units-repeated
  const sep = { y: [0, 0, 0, 1, 1, 1], x: [1, 2, 3, 4, 5, 6] }, sm = { response: 'y', terms: ['x'], family: 'binomial' };
  assert.equal(glm.fit(sm, sep).reason, 'separation');
  assert.equal(glm.fit({ ...sm, units: [1, 1, 2, 2, 3, 3] }, sep).reason, 'units-repeated');
  assert.equal(glm.fit({ ...sm, onSeparation: 'firth', units: [1, 1, 2, 2, 3, 3] }, sep).reason, 'units-repeated');
  // the planned Firth refit keeps the units
  const ff = glm.fit({ ...sm, onSeparation: 'firth', units: [1, 2, 3, 4, 5, 6] }, sep);
  assert.equal(ff.ok, true); assert.equal(ff.method, 'firth'); assert.equal(ff.nUnits, 6); assert.deepEqual(ff.warnings, ['firth-fitted-toward-half']);
  assert.deepEqual(glm.fit({ ...sm, onSeparation: 'firth' }, sep).warnings, [NO_UNITS, 'firth-fitted-toward-half']);
});

test('missing unit values are bad input: a row without a unit name throws and names the row', () => {
  const d = { y: [1, 3, 2, 5, 4, 7], x: [0, 1, 2, 3, 4, 5], cage: ['a', 'b', 'c', 'd', 'e', 'f'] }, m = { response: 'y', terms: ['x'], family: 'poisson' };
  for (const lost of ['', '   ', null, undefined, NaN, Infinity, {}, ['a']]) {
    assert.throws(() => glm.fit({ ...m, units: ['a', 'b', lost, 'd', 'e', 'f'] }, d), e => e instanceof TypeError && /unit name \(row 3\)/.test(e.message), String(lost));
  }
  assert.throws(() => glm.fit({ ...m, units: new Array(6) }, d), /unit name \(row 1\)/);            // holes
  // a row left out of the fit (weight 0) still needs a name: a blank is never read as "no unit"
  assert.throws(() => glm.fit({ ...m, units: ['', 'b', 'c', 'd', 'e', 'f'], weights: [0, 1, 1, 1, 1, 1] }, d), /unit name \(row 1\)/);
  assert.throws(() => glm.fit({ ...m, units: ['a', 'b'] }, d), /units are missing or have the wrong length/);
  assert.throws(() => glm.fit({ ...m, units: 'nest' }, d), /units are missing or have the wrong length/);  // no such column
  assert.throws(() => glm.fit({ ...m, units: 6 }, d), /units are missing or have the wrong length/);
  assert.equal(glm.fit({ ...m, units: 'cage' }, d).nUnits, 6);
  // units: null or undefined is "not given": fitted, with the warning
  for (const u of [null, undefined]) assert.deepEqual(glm.fit({ ...m, units: u }, d).warnings, [NO_UNITS]);
});
