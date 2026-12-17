// results/mixed.mjs, limitsOf: a profile limit the engine could not find must never be passed on as a limit (job
// residual-limits, 25 Nov 2026; tally/docs/jobs/profile-rewrite/REVIEW-second-look.md, finding F2).
// mixed.profile() marks such a row with `lowerNotFound` or `upperNotFound` and gives NaN for that limit. limitsOf never
// read the flags: the row came out as `limits: 'profile_reml'` with a NaN in it. The rule tested here: a row with either
// flag set, or with a limit that is NaN, comes out as `limits: null` with a reason and without the four limit keys; its
// estimate stays; the other rows are as they were. An upper limit of Infinity with `upperUnbounded` is a result, not a
// failure, and stays.
// The reviewer found no input that makes the engine set the flags, so the engine's rows are marked here by hand: the
// real engine fits and profiles, and one row of its answer is changed before the wrapper reads it. Data: refs-mixed.json
// (invented, seeded; the sets of mixed.test.mjs).
// Run: node --test test/mixed-limits-withheld.test.mjs (from tally/engine/results).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadResults } from '../results.mjs';
import { createMixedResults } from '../mixed.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../../mixed/mixed.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-mixed.json', import.meta.url), 'utf8'));
const base = await loadResults(), dist = await loadDist();
const engine = createMixed({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist });
// The wrapper on the real engine, with `change(rows)` applied to the rows profile() returns.
const wrapper = change => createMixedResults({ mixed: { ...engine, profile: (f, o) => { const rows = engine.profile(f, o).map(r => ({ ...r })); change(rows); return rows; } }, dist, Stats: globalThis.Stats, holm: base.holm });
const LIMIT_KEYS = ['lower', 'upper', 'sdLower', 'sdUpper'];
const pick = { intercept: rows => rows.find(r => r.term === 0 && r.effect === '(Intercept)'), slope: rows => rows.find(r => r.term === 0 && r.effect !== '(Intercept)'), residual: rows => rows.find(r => r.term === null) };
const marks = {
  'lowerNotFound': r => { r.lowerNotFound = true; r.sdLower = NaN; r.lower = NaN; },
  'upperNotFound': r => { r.upperNotFound = true; r.sdUpper = NaN; r.upper = NaN; },
  'a flag only (the number left in place)': r => { r.upperNotFound = true; },
  'a lower limit of NaN with no flag': r => { r.sdLower = NaN; r.lower = NaN; },
  'an upper limit of NaN with no flag': r => { r.sdUpper = NaN; r.upper = NaN; },
};
// growth without a slope: intercept and residual rows; growth with a slope: slope and residual rows (its intercept is
// withheld already, by the stop-gap); holders (subjects that share a holder, nested data): intercept and residual rows.
const MODELS = {
  'growth, intercept only': { run: M => M.growth(R.A.data, { response: 'y', group: 'g', time: 't', subject: 's', covariates: ['start'], control: 'chow', slope: false }), rows: ['intercept', 'residual'] },
  'growth, intercept and slope': { run: M => M.growth(R.B.data, { response: 'y', group: 'g', time: 't', subject: 's', slope: true, control: 'b' }), rows: ['slope', 'residual'] },
  'holders': { run: M => M.holders(R.D.data, { response: 'y', group: 'g', holder: 'h' }), rows: ['intercept', 'residual'] },
};
const compOf = (r, row) => r.varianceComponents.find(c => (row === 'residual' ? c.term === 'residual' : c.term !== 'residual' && c.effect === row));

for (const [model, { run, rows }] of Object.entries(MODELS)) for (const row of rows) {
  test(`limits withheld: ${model}, ${row} row: a limit the engine did not find comes out as limits null with a reason, never as a number`, () => {
    const plain = run(wrapper(() => {})); assert.equal(plain.ok, true, plain.reason);
    assert.equal(compOf(plain, row).limits, 'profile_reml');
    for (const [name, mark] of Object.entries(marks)) {
      let found = false;
      const r = run(wrapper(list => { const p = pick[row](list); if (p) { found = true; mark(p); } }));
      assert.equal(found, true, 'no such row in the profile');
      assert.equal(r.ok, true, r.reason);
      const c = compOf(r, row), was = compOf(plain, row);
      assert.equal(c.limits, null, `${name}: limits is ${c.limits}`);
      assert.equal(c.reason, 'limit_not_found', name);
      for (const key of LIMIT_KEYS) assert.ok(!(key in c), `${name}: ${key} must not be returned`);
      assert.equal(c.variance, was.variance); assert.equal(c.sd, was.sd); assert.equal(c.zeroVariance, was.zeroVariance);
      // every other row is as it was
      r.varianceComponents.forEach((o, i) => { if (o !== c) assert.deepEqual(o, plain.varianceComponents[i], name); });
    }
  });
}

test('limits withheld: a limit outside the range of a number (NaN, `outsideNumberRange`) is withheld with its own reason', () => {
  const r = MODELS.holders.run(wrapper(list => { const p = pick.residual(list); p.outsideNumberRange = true; p.lower = NaN; }));
  const c = compOf(r, 'residual');
  assert.equal(c.limits, null); assert.equal(c.reason, 'limit_outside_number_range');
  for (const key of LIMIT_KEYS) assert.ok(!(key in c), key);
});

test('limits kept: an unbounded upper limit (Infinity, `upperUnbounded`) and a lower limit at zero are results and stay; the stop-gap reason comes first', () => {
  const r = MODELS.holders.run(wrapper(list => { const p = pick.intercept(list); p.upperUnbounded = true; p.sdUpper = Infinity; p.upper = Infinity; p.lowerAtZero = true; p.sdLower = 0; p.lower = 0; }));
  const c = compOf(r, 'intercept');
  assert.equal(c.limits, 'profile_reml'); assert.equal(c.reason, undefined);
  assert.equal(c.upper, Infinity); assert.equal(c.upperUnbounded, true); assert.equal(c.lower, 0); assert.equal(c.lowerAtZero, true);
  // a row the stop-gap withholds keeps the stop-gap's reason, flag or no flag
  const s = MODELS['growth, intercept and slope'].run(wrapper(list => { const p = pick.intercept(list); p.upperNotFound = true; p.sdUpper = NaN; p.upper = NaN; }));
  const ic = compOf(s, 'intercept');
  assert.equal(ic.limits, null); assert.equal(ic.reason, 'limits_unsteady');
});
