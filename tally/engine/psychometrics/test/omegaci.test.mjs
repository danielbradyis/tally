// The bootstrap interval of omega (STATS-LIST 15.3) against docs/jobs/partly-b3-psychometrics/refs-omegaci.json
// (make_refs_omegaci.py, Python 3.13, NumPy 2.5.3, SciPy 1.18.1). The reference is weak, and the test says how:
//   "same":  the same bootstrap worked a second way in Python (generator, draws, one-factor fit, percentile rule and
//            BCa formulas all written again). Tolerance 2e-6 absolute: both sides stop an iterative fit.
//   "scipy": scipy.stats.bootstrap with its own resamples and its own BCa code. Two random streams, so the limits
//            agree only to Monte Carlo error: tolerance 0.02 absolute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { createBootstrap } from '../../resampling/bootstrap.mjs';
import { createOmegaInterval, omegaOf } from '../omegaci.mjs';
import { createReliability } from '../reliability.mjs';
import { data as dataE, noBadNumbers, refused } from './helpers.mjs';

const dir = new URL('../../../docs/jobs/partly-b3-psychometrics/', import.meta.url);
const refs = JSON.parse(readFileSync(new URL('refs-omegaci.json', dir), 'utf8')), mine = JSON.parse(readFileSync(new URL('data-omega.json', dir), 'utf8'));
// The right-or-wrong ("binary") case of "same": its numbers in refs-omegaci.json were made with the old start rule of
// mlFactor. Since the bound starts are always made (30 items or fewer; job polish-psych, 26 Nov 2026) the stored numbers
// of that case are the rerun of the same Python bootstrap with the new rule
// (docs/jobs/polish-psych/refs-omegaci-boundstarts-binary.json, made by make_refs_omegaci_boundstarts.py there).
// Allowed by Daniel, 26 Nov 2026: docs/design/raw/2026-11-26-daniel-yes-of-course-correct-the-tests-why-stop-to-ask-lets-go-session_01UZiJV8sqJPViNfYh53QcPT.txt
refs.same[refs.same.findIndex(c => c.id === 'binary')] = JSON.parse(readFileSync(new URL('../../../docs/jobs/polish-psych/refs-omegaci-boundstarts-binary.json', import.meta.url), 'utf8'));
const boot = createBootstrap({ dist: await loadDist() });
const C = createOmegaInterval({ boot, createRng }), R = createReliability({ dist: await load() });
const A = 'omega_interval';
const near = (got, want, tol, label) => assert.ok(typeof got === 'number' && Number.isFinite(got) && Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`);
const input = id => (mine[id] ? { rows: mine[id].rows, options: {} } : { rows: dataE[id].rows, options: dataE[id].reverse ? { reverse: dataE[id].reverse, scaleMin: dataE[id].scaleMin, scaleMax: dataE[id].scaleMax } : {} });
const cache = new Map();
const run = c => { if (!cache.has(c.id)) { const { rows, options } = input(c.id); cache.set(c.id, C.omegaInterval(rows, { ...options, resamples: c.resamples, seed: c.seed, level: c.level })); } return cache.get(c.id); };

test('percentile and BCa limits match the same bootstrap worked a second way in Python', () => {
  assert.equal(refs.same.length, 4);
  for (const c of refs.same) {
    const r = run(c);
    assert.equal(r.ok, true, c.id + ' ' + JSON.stringify(r).slice(0, 300)); noBadNumbers(r);
    assert.equal(r.n, c.n); assert.equal(r.resamples, c.resamples); assert.equal(r.resamplesFailed, c.failed); assert.equal(r.resamplesUsed, c.resamples - c.failed);
    assert.equal(r.seed, c.seed); assert.equal(r.level, c.level); assert.equal(r.method, 'bca');
    // the right-or-wrong items (50 respondents) put an error variance on its floor in a quarter of the resamples; the
    // fit then has several local best answers and the two searches end in different ones in 1 resample of 495
    // (REVIEW.md, finding 1), so that case is compared to 2e-3; the other three to 2e-6
    const tol = c.id === 'binary' ? 2e-3 : 2e-6;
    assert.equal(r.warnings.includes('uniqueness_at_lower_bound_in_many_resamples_limits_less_sure'), c.id === 'binary');
    for (const name of ['omega', 'omegaStandardized']) {
      const g = r[name], e = c[name], L = `${c.id} ${name} `;
      near(g.estimate, e.estimate, 2e-6, L + 'estimate'); near(g.standardError, e.standardError, tol, L + 'standard error'); near(g.bias, e.bias, tol, L + 'bias');
      near(g.percentile.lower, e.percentile[0], tol, L + 'percentile lower'); near(g.percentile.upper, e.percentile[1], tol, L + 'percentile upper');
      near(g.bca.lower, e.bca[0], tol, L + 'BCa lower'); near(g.bca.upper, e.bca[1], tol, L + 'BCa upper');
      near(g.bca.z0, e.z0, c.id === 'binary' ? 0.01 : 1e-9, L + 'z0'); near(g.bca.acceleration, e.acceleration, 1e-5, L + 'acceleration');
      assert.equal(g.lower, g.bca.lower); assert.equal(g.upper, g.bca.upper);
    }
  }
});

test('the limits agree with scipy.stats.bootstrap (its own resamples) to Monte Carlo error', () => {
  assert.equal(refs.scipy.length, 2);
  for (const s of refs.scipy) {
    const r = run(refs.same.find(c => c.id === s.id));
    near(r.omega.bca.lower, s.omegaBca[0], 0.02, s.id + ' BCa lower'); near(r.omega.bca.upper, s.omegaBca[1], 0.02, s.id + ' BCa upper');
    near(r.omega.percentile.lower, s.omegaPercentile[0], 0.02, s.id + ' percentile lower'); near(r.omega.percentile.upper, s.omegaPercentile[1], 0.02, s.id + ' percentile upper');
  }
});

test('the interval is labelled as a bootstrap interval with its resamples and seed, and says its reference is weak', () => {
  const r = run(refs.same[0]);
  assert.equal(r.kind, 'bootstrap'); assert.equal(r.generator, 'xoshiro128** 1.1, SplitMix32 seeding');
  assert.equal(r.label, 'bootstrap BCa interval, 2000 resamples, seed 1 (weak reference: checked against the same bootstrap worked a second way)');
  assert.match(r.conventions.reference, /weak independent reference/);
  const p = C.omegaInterval(mine.one.rows, { resamples: 300, seed: 9, method: 'percentile' });
  assert.equal(p.label, 'bootstrap percentile interval, 300 resamples, seed 9 (weak reference: checked against the same bootstrap worked a second way)');
  assert.equal(p.method, 'percentile'); assert.equal(p.omega.bca, undefined); assert.equal(p.omega.lower, p.omega.percentile.lower);
  assert.ok(p.warnings.includes('fewer_than_1000_resamples'));
  // the binary case loses some resamples (an item with one value throughout): the label counts the ones used
  const b = run(refs.same.find(c => c.id === 'binary'));
  assert.ok(b.resamplesFailed > 0); assert.ok(b.warnings.includes('some_resamples_could_not_be_fitted')); assert.match(b.label, new RegExp(`, ${b.resamplesUsed} resamples, seed 11 `));
});

test('the estimate is the omega of mcdonald_omega; the same seed repeats, another seed moves the limits a little', () => {
  const rows = mine.one.rows, base = R.omega(rows), a = run(refs.same[0]);
  assert.equal(a.omega.estimate, base.omega); assert.equal(a.omegaStandardized.estimate, base.omegaStandardized);
  const one = omegaOf(rows); assert.equal(one.omega, base.omega);
  const b = C.omegaInterval(rows, { resamples: 400, seed: 5 }), c = C.omegaInterval(rows, { resamples: 400, seed: 5 }), d = C.omegaInterval(rows, { resamples: 400, seed: 6 });
  assert.deepEqual(b, c); assert.notEqual(b.omega.lower, d.omega.lower); near(b.omega.lower, d.omega.lower, 0.05, 'seeds'); near(b.omega.upper, d.omega.upper, 0.05, 'seeds');
  // the first resample is n draws of below(n) from the seeded generator
  const rng = createRng(5), first = omegaOf(Array.from({ length: rows.length }, () => rows[rng.below(rows.length)]));
  const direct = boot.run({ n: rows.length, statistic: idx => omegaOf(Array.from(idx, i => rows[i])).omega, R: 3, seed: 5 });
  assert.equal(direct.t[0][0], first.omega);
});

test('rules that always hold: limits around the estimate inside (0, 1), wider at a higher level, narrower with more respondents', () => {
  for (const c of refs.same) for (const name of ['omega', 'omegaStandardized']) {
    const g = run(c)[name];
    for (const i of [g, g.percentile, g.bca]) assert.ok(i.lower > 0 && i.lower < g.estimate && g.estimate < i.upper && i.upper < 1, `${c.id} ${name} ${i.lower} ${g.estimate} ${i.upper}`);
    assert.ok(g.standardError > 0);
  }
  const rows = mine.skewed.rows, w = [0.8, 0.95, 0.99].map(level => C.omegaInterval(rows, { resamples: 500, seed: 2, level }));
  for (const key of ['percentile', 'bca']) { assert.ok(w[0].omega[key].lower > w[1].omega[key].lower && w[1].omega[key].lower > w[2].omega[key].lower); assert.ok(w[0].omega[key].upper < w[1].omega[key].upper && w[1].omega[key].upper < w[2].omega[key].upper); }
  const big = C.omegaInterval(mine.three.rows.concat(mine.three.rows.map(r => r.map(v => v + 0))).map(r => r.slice(0, 3)), { resamples: 300, seed: 4, method: 'percentile' });
  const small = C.omegaInterval(mine.three.rows.slice(0, 50).map(r => r.slice(0, 3)), { resamples: 300, seed: 4, method: 'percentile' });
  assert.ok(big.omega.upper - big.omega.lower < small.omega.upper - small.omega.lower);
  // a change of an item's unit leaves the standardised interval where it was
  const u = C.omegaInterval(mine.one.rows.map(r => r.map((v, j) => (j === 1 ? 50 * v + 3 : v))), { resamples: 300, seed: 8 }), v = C.omegaInterval(mine.one.rows, { resamples: 300, seed: 8 });
  near(u.omegaStandardized.lower, v.omegaStandardized.lower, 1e-7, 'rescaled lower'); near(u.omegaStandardized.upper, v.omegaStandardized.upper, 1e-7, 'rescaled upper');
});

test('respondents are the units drawn again: several rows for one respondent are refused; missing answers are dropped first', () => {
  const rows = mine.one.rows;
  const r = C.omegaInterval(rows, { resamples: 200, seed: 1, unit: rows.map((_, i) => 'p' + i), method: 'percentile' });
  assert.equal(r.units, rows.length);
  // nested data: two rows per larva are not two respondents; drawing rows again would understate the width
  const twice = rows.flatMap(x => [x, x.map(v => v + 0.01)]);
  const n = C.omegaInterval(twice, { resamples: 200, unit: twice.map((_, i) => 'larva' + Math.floor(i / 2)) });
  refused(n, A, 'several_rows_per_unit_rows_are_not_independent'); assert.equal(n.units, rows.length);
  const lik = run(refs.same.find(c => c.id === 'likert'));
  assert.equal(lik.rowsDropped, 7); assert.equal(lik.n, 53); assert.deepEqual(lik.reversed, [2, 4]);
});

test('bad input and bad settings are refused with a reason', () => {
  const rows = mine.one.rows;
  for (const v of [0, 99, 20001, 500.5, '1000', null, NaN]) refused(C.omegaInterval(rows, { resamples: v }), A, 'bad_resamples');
  for (const v of [-1, 1.5, 4294967296, '1', null]) refused(C.omegaInterval(rows, { resamples: 200, seed: v }), A, 'bad_seed');
  for (const v of [0, 1, 95, -0.5, '0.95', null, NaN]) refused(C.omegaInterval(rows, { resamples: 200, level: v }), A, 'bad_level');
  for (const v of ['basic', 'BCa', 5, null]) refused(C.omegaInterval(rows, { resamples: 200, method: v }), A, 'bad_method');
  refused(createOmegaInterval({ createRng }).omegaInterval(rows), A, 'bootstrap_missing');
  refused(createOmegaInterval({ boot }).omegaInterval(rows), A, 'generator_missing');
  refused(createOmegaInterval().omegaInterval(rows), A, 'bootstrap_missing');
  for (const bad of [undefined, null, [], 'abc', 5]) refused(C.omegaInterval(bad), A, 'rows_missing');
  refused(C.omegaInterval(rows, null), A, 'options_not_an_object');
  refused(C.omegaInterval(rows.map((r, i) => (i === 3 ? r.map(() => 'x') : r))), A, 'non_numeric_value');
  refused(C.omegaInterval(rows.map(r => r.slice(0, 2))), A, 'too_few_items_for_factor_model');
  // missing values, singular matrices, an item without variation
  refused(C.omegaInterval(rows.map(r => r.map((v, j) => (j === 0 ? null : v)))), A, 'too_few_complete_rows');
  refused(C.omegaInterval(rows.slice(0, 7)), A, 'too_few_complete_rows');
  refused(C.omegaInterval(rows.map(r => r.map((v, j) => (j === 5 ? 3 * r[0] - 1 : v)))), A, 'correlation_matrix_singular');
  refused(C.omegaInterval(rows.map(r => r.map((v, j) => (j === 2 ? 4 : v)))), A, 'item_without_variation');
  // an item that almost never varies fails in too many resamples: refused, with the count
  const rare = rows.map((r, i) => [...r.slice(0, 4), i === 0 ? 1 : 0]);
  const f = C.omegaInterval(rare, { resamples: 200, seed: 1, method: 'percentile' });
  refused(f, A, 'too_many_failed_resamples'); assert.ok(f.resamplesFailed > 10 && f.resamples === 200);
  // work is bounded: an explicit request that is too large is refused with the largest allowed; the default is lowered and said
  const tight = createOmegaInterval({ boot, createRng, workLimit: 216 * 500 });
  const w = tight.omegaInterval(rows, { resamples: 1000 });
  refused(w, A, 'too_much_work_lower_the_resamples'); assert.equal(w.largestAllowed, 500 - rows.length);
  const low = tight.omegaInterval(rows);
  assert.equal(low.ok, true); assert.equal(low.resamples, 380); assert.ok(low.warnings.includes('resamples_lowered_to_bound_the_work')); assert.match(low.label, /, 380 resamples, seed 1 /);
  refused(createOmegaInterval({ boot, createRng, workLimit: 216 * 200 }).omegaInterval(rows), A, 'too_much_work_use_the_percentile_method');
  refused(createOmegaInterval({ boot, createRng, workLimit: 216 * 50 }).omegaInterval(rows, { method: 'percentile' }), A, 'too_much_work_lower_the_resamples');
  // with the built-in bound: 60 items and 300 respondents leave fewer than 100 resamples for BCa
  const wide = Array.from({ length: 300 }, (_, i) => Array.from({ length: 60 }, (__, j) => Math.sin(i * (j + 1)) + Math.cos(i * 0.7) + Math.sin(3 * i + j * j)));
  refused(C.omegaInterval(wide), A, 'too_much_work_use_the_percentile_method');
  refused(C.omegaInterval(Array.from({ length: 110 }, (_, i) => Array.from({ length: 101 }, (__, j) => Math.sin(i * (j + 1)) + Math.cos(i + j * j)))), A, 'too_many_items');
  assert.equal(omegaOf(rows.map(r => r.map((v, j) => (j === 2 ? 4 : v)))).error, 'item_without_variation');
});
