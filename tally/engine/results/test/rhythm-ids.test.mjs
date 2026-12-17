// The small circadian core (25 Nov 2026) at the front door (index.mjs): the three ids of the two rhythm files,
// ../../rhythm/cosinor.mjs (cosinor) and ../../rhythm/circular.mjs (circularmean, rayleigh). The numbers are tested in
// ../../rhythm/test/; here: registration (this file fails when either file, or any of its ids, is missing from
// index.mjs), other spellings, that the front door gives the same numbers as the file called directly and the stored
// reference answers (docs/jobs/circadian-core/refs-circadian-core.json, R 4.3.3 lm and circular 0.5-0;
// refs-rayleigh-exact.json, exact p by importance sampling), and that a refused or broken input comes back as the usual
// refusal { ok: false, analysis, reason }, never a throw and never NaN. The file's own refusal codes and the Rayleigh
// test's `pBelow` form pass through unchanged: the front door never turns a bound into a number.
// Call forms: cosinor({ times, values, unit, period, alpha }, options); circularmean(times or { times, weights, unit,
// period }, options); rayleigh(times or { times, unit, period }, options). A field given with the data wins over the option.
// Run: node --test engine/results/test/rhythm-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCosinor } from '../../rhythm/cosinor.mjs';
import { circularMean, rayleigh, rayleighPBound } from '../../rhythm/circular.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('../../../docs/jobs/circadian-core/refs-circadian-core.json'), 'utf8'));
const exact = JSON.parse(readFileSync(here('../../../docs/jobs/circadian-core/refs-rayleigh-exact.json'), 'utf8'));
const A = await load();
const cosinor = createCosinor({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });

// the two files -> the part each is loaded as -> its ids
const FILES = {
  'rhythm/cosinor.mjs': ['cosinor', ['cosinor']],
  'rhythm/circular.mjs': ['circular', ['circularmean', 'rayleigh']],
};
const IDS = Object.fromEntries(Object.values(FILES).flatMap(([part, ids]) => ids.map(id => [id, part])));
const SPELLINGS = { circular_mean: 'circularmean', rayleigh_test: 'rayleigh' };
// no number of the result is NaN or infinite (a refusal's `detail` may quote such a cell of the data as text)
const noNaN = (r, what) => { const bad = []; JSON.stringify(r, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k + ' = ' + v); return v; }); assert.deepEqual(bad, [], what + ': NaN or Infinity'); };
const units = n => Array.from({ length: n }, (_, i) => 'u' + i);
const refusal = (r, id, reason) => {
  assert.deepEqual(Object.keys(r), ['ok', 'analysis', 'reason', 'detail'], id + ': ' + JSON.stringify(r).slice(0, 200));
  assert.equal(r.ok, false); assert.equal(r.analysis, id); assert.equal(r.reason, reason); assert.equal(typeof r.detail, 'string'); assert.ok(r.detail.length > 0 && r.detail.length <= 200);
};
// what the file gives when called directly: its result, or the code of its refusal
const direct = f => { try { return { result: f() }; } catch (e) { assert.equal(e.refusal, true, String(e)); return { code: e.code }; } };
const same = (got, id, f, said) => {
  const want = direct(f);
  if (want.code !== undefined) refusal(got, id, want.code);
  else assert.deepEqual(got, { ok: true, analysis: id, ...want.result }, said);
};
let compared = 0;
const near = (got, want, label, tol = 1e-8) => {
  assert.ok(Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want) + 1e-300, `${label}: got ${got}, expected ${want}`); compared += 1;
};
const nearTime = (got, want, period, label, tol = 1e-8) => {
  assert.ok(Number.isFinite(got), label + ': got ' + got);
  const d = Math.abs(got - want) % period;
  assert.ok(Math.min(d, period - d) <= tol * period, `${label}: got ${got}, expected ${want}`); compared += 1;
};

const COS = Object.fromEntries(refs.cosinor.map(c => [c.id, c]));
const PLAIN = refs.circular.filter(c => c.weights === undefined), WEIGHTED = refs.circular.filter(c => c.weights !== undefined);
const T12 = COS['cos-balanced'].t, Y12 = COS['cos-balanced'].y;

test('each rhythm file is a loaded part and every one of its ids is registered, with the other spellings', () => {
  assert.equal(Object.keys(FILES).length, 2); assert.equal(Object.keys(IDS).length, 3);
  for (const [file, [part, ids]] of Object.entries(FILES)) {
    assert.ok(A.parts[part], `${file}: part ${part} is not loaded`);
    for (const id of ids) {
      assert.ok(META[id], `${id} (${file}) is not registered`);
      assert.equal(META[id].part, part, id); assert.equal(typeof A.parts[part][META[id].fn], 'function', id); assert.equal(typeof A[id], 'function', id);
      assert.ok(A.ids.includes(id), id);
    }
    // nothing else claims the part
    assert.deepEqual(Object.keys(META).filter(id => META[id].part === part).sort(), ids.slice().sort(), file);
  }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries(SPELLINGS)) { assert.equal(ALIASES[alias], id); assert.strictEqual(A[alias], A[id]); }
});

test('an accepted call through the front door names its id as the analysis; no NaN; JSON round trip', () => {
  const calls = {
    cosinor: [{ times: T12, values: Y12, unit: units(12) }], circularmean: [PLAIN[1].t], rayleigh: [{ times: PLAIN[1].t, unit: units(PLAIN[1].t.length) }],
  };
  assert.deepEqual(Object.keys(calls).sort(), Object.keys(IDS).sort());
  for (const [id, args] of Object.entries(calls)) {
    const r = A[id](...args);
    assert.equal(r.ok, true, `${id}: ${r.reason} ${r.detail || ''}`); assert.equal(r.analysis, id); assert.ok(Array.isArray(r.warnings), id);
    noNaN(r, id);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r, id + ': JSON round trip');
  }
});

test('cosinor: the front door gives the result of the file called directly for every stored case, and the R answers', () => {
  assert.ok(refs.cosinor.length >= 10);
  for (const c of refs.cosinor) {
    const unit = units(c.t.length), o = { period: c.period, alpha: c.alpha, unit };
    const r = A.cosinor({ times: c.t, values: c.y, unit, period: c.period, alpha: c.alpha });
    same(r, 'cosinor', () => cosinor(c.t, c.y, o), c.id);
    // the same call with the unit, period and alpha in the options
    assert.deepEqual(A.cosinor({ times: c.t, values: c.y }, o), r, c.id + ': options');
    noNaN(r, c.id);
  }
  for (const id of ['cos-balanced', 'cos-unbalanced', 'cos-alpha-0.01']) {
    const c = COS[id], e = c.expect, r = A.cosinor({ times: c.t, values: c.y, unit: units(c.t.length), period: c.period, alpha: c.alpha });
    assert.equal(r.ok, true, id); assert.equal(r.n, e.n); assert.equal(r.df1, e.df1); assert.equal(r.df2, e.df2); assert.equal(r.units, e.n);
    for (const k of ['mesor', 'beta', 'gamma', 'amplitude', 'F', 'p', 'rss', 'mss', 'sigma', 'r2', 'mesorLower', 'mesorUpper']) near(r[k], e[k], id + ' ' + k);
    nearTime(r.acrophase, e.acrophase, c.period, id + ' acrophase');
    near(r.se.mesor, e.se[0], id + ' se mesor'); near(r.se.beta, e.se[1], id + ' se beta'); near(r.se.gamma, e.se[2], id + ' se gamma');
    assert.ok(e.limits && r.limits, id + ': limits');
    near(r.limits.amplitudeLower, e.limits.amplitudeLower, id + ' amplitude lower', 1e-7); near(r.limits.amplitudeUpper, e.limits.amplitudeUpper, id + ' amplitude upper', 1e-7);
    nearTime(r.limits.acrophaseLower, e.limits.acrophaseLower, c.period, id + ' acrophase lower', 1e-7); nearTime(r.limits.acrophaseUpper, e.limits.acrophaseUpper, c.period, id + ' acrophase upper', 1e-7);
  }
  // no rhythm: the file gives no limits, and so does the front door
  const none = COS['cos-no-rhythm'], rn = A.cosinor({ times: none.t, values: none.y, unit: units(none.t.length), period: none.period, alpha: none.alpha });
  assert.equal(rn.limits, null); assert.ok(rn.warnings.includes('no_amplitude_or_acrophase_limits_p_at_or_above_alpha')); near(rn.p, none.expect.p, 'no rhythm p');
});

test('circularmean and rayleigh: the front door gives the result of the file called directly for every stored case, and the R answers', () => {
  assert.ok(PLAIN.length >= 10 && WEIGHTED.length >= 3);
  let pGiven = 0;
  for (const c of PLAIN) {
    const unit = units(c.t.length), o = { period: c.period, unit }, e = c.expect;
    const m = A.circularmean({ times: c.t, unit, period: c.period }), r = A.rayleigh({ times: c.t, unit, period: c.period });
    same(m, 'circularmean', () => circularMean(c.t, o), c.id); same(r, 'rayleigh', () => rayleigh(c.t, o), c.id);
    assert.deepEqual(A.circularmean(c.t, o), m, c.id + ': a list and options'); assert.deepEqual(A.rayleigh(c.t, o), r, c.id + ': a list and options');
    noNaN(m, c.id); noNaN(r, c.id);
    assert.equal(m.n, e.n); assert.equal(r.n, e.n); assert.equal(r.units, e.n);
    for (const x of [m, r]) {
      assert.ok(Math.abs(x.resultantLength - e.resultantLength) <= 1e-12, `${c.id} R: got ${x.resultantLength}, expected ${e.resultantLength}`); compared += 1;
      if (x.mean !== null && typeof e.mean === 'number' && e.resultantLength > 1e-6) nearTime(x.mean, e.mean, c.period, c.id + ' mean');
    }
    assert.ok(Math.abs(r.z - e.n * e.resultantLength ** 2) <= 1e-9 * r.z + 1e-12, `${c.id} z: got ${r.z}`); compared += 1;
    // a p is a number, or a bound: never both, and the bound is the file's own
    if (e.n >= 5) assert.ok((r.p === null) !== (r.pBelow === null), c.id + ': exactly one of p and pBelow');
    else { assert.equal(r.p, null, c.id); assert.equal(r.pBelow, null, c.id); }
    if (r.p !== null && e.n < 50) { near(r.p, e.rayleighP, c.id + ' Rayleigh p'); pGiven += 1; }   // the package uses another formula from n = 50
    if (r.pBelow !== null) assert.equal(r.pBelow, rayleighPBound(e.n), c.id);
  }
  assert.ok(pGiven >= 3, 'Rayleigh p compared with R in ' + pGiven + ' cases');
  for (const c of WEIGHTED) {
    const e = c.expect, m = A.circularmean({ times: c.t, weights: c.weights, period: c.period });
    same(m, 'circularmean', () => circularMean(c.t, { period: c.period, weights: c.weights }), c.id);
    assert.deepEqual(A.circularmean(c.t, { period: c.period, weights: c.weights }), m, c.id + ': weights in the options');
    assert.equal(m.weighted, true); near(m.sumWeights, e.sumWeights, c.id + ' sum of weights', 1e-12);
    assert.ok(Math.abs(m.resultantLength - e.resultantLength) <= 1e-12, c.id + ' R'); compared += 1;
    nearTime(m.mean, e.mean, c.period, c.id + ' mean');
  }
  assert.ok(compared >= 100, 'only ' + compared + ' numbers compared with the references');
});

test('rayleigh: where the file gives a bound (pBelow) the front door gives the same bound and no number, and the exact p is below it', () => {
  assert.ok(refs.rayleighHighR.length >= 5);
  let bounds = 0;
  for (const c of refs.rayleighHighR) {
    const unit = units(c.t.length), r = A.rayleigh({ times: c.t, unit }), d = rayleigh(c.t, { unit });
    assert.deepEqual(r, { ok: true, analysis: 'rayleigh', ...d });
    assert.ok(Math.abs(r.resultantLength - c.resultantLength) <= 1e-12); assert.equal(r.n, c.n);
    if (d.pBelow === null) continue;
    bounds += 1;
    assert.equal(r.p, null); assert.equal(r.pBelow, rayleighPBound(c.n)); assert.ok(r.warnings.includes('rayleigh_p_formula_fails_here_p_is_very_small'));
    // the only numbers of the result are the file's own: n, the sums, R, the mean, z and the bound (no p made from the bound)
    assert.deepEqual(Object.keys(r).filter(k => typeof r[k] === 'number').sort(), ['C', 'S', 'mean', 'meanRadians', 'n', 'nMissing', 'pBelow', 'period', 'resultantLength', 'units', 'z'].sort());
    // the exact table: at this n, a point with R no larger than this one already has an exact p below the bound (the exact p falls as R rises)
    const below = exact.points.filter(q => q.n === c.n && q.R <= r.resultantLength && q.exactP < r.pBelow);
    assert.ok(below.length > 0, `n ${c.n}, R ${r.resultantLength}: no exact point confirms p < ${r.pBelow}`);
  }
  assert.ok(bounds >= 3, 'only ' + bounds + ' cases with a bound');
});

test('the refusals of the files come through by their own codes: too few time points, text in a number column, nothing but missing values', () => {
  const y = [3, 5, 4, 2, 3, 5, 4, 2];
  // fewer than 4 distinct time points in the cycle (0 and 24 are one point)
  refusal(A.cosinor({ times: [0, 6, 12], values: [1, 2, 3] }), 'cosinor', 'fewer_than_4_time_points');
  refusal(A.cosinor({ times: [0, 6, 12, 24, 30, 36, 48, 54], values: y }), 'cosinor', 'fewer_than_4_time_points');
  assert.match(A.cosinor({ times: [0, 6, 12], values: [1, 2, 3] }).detail, /at least 4 distinct time points/);
  assert.equal(A.cosinor({ times: [0, 6, 12, 18, 24, 30, 36, 42], values: y }).ok, true);
  // text in a number column is refused, never read as a number or dropped
  refusal(A.cosinor({ times: [0, 6, 12, 18, 3], values: [1, 2, '3', 4, 5] }), 'cosinor', 'not_a_number');
  refusal(A.cosinor({ times: [0, '6 h', 12, 18, 3], values: [1, 2, 3, 4, 5] }), 'cosinor', 'not_a_number');
  refusal(A.circularmean([1, 2, 'three', 4, 5]), 'circularmean', 'not_a_number');
  refusal(A.rayleigh([1, 2, '3', 4, 5, 6]), 'rayleigh', 'not_a_number');
  refusal(A.rayleigh([1, 2, Infinity, 4, 5, 6]), 'rayleigh', 'not_a_number');
  refusal(A.circularmean({ times: [1, 2, 3], weights: [1, 'x', 2] }), 'circularmean', 'not_a_number');
  // nothing but missing values; no column at all
  refusal(A.circularmean([null, '', 'NA', NaN]), 'circularmean', 'no_times'); refusal(A.rayleigh([null, undefined]), 'rayleigh', 'no_times'); refusal(A.rayleigh([]), 'rayleigh', 'no_times');
  refusal(A.cosinor({ times: [null, null, null, null], values: [1, 2, 3, 4] }), 'cosinor', 'fewer_than_4_time_points');
  for (const id of Object.keys(IDS)) for (const input of [undefined, null, 7, 'x', {}]) refusal(A[id](input), id, 'not_a_column');
  // the other codes
  refusal(A.cosinor({ times: T12, values: Y12.slice(1) }), 'cosinor', 'lengths_differ'); refusal(A.cosinor({ times: T12, values: T12.map(() => 4) }), 'cosinor', 'values_constant');
  refusal(A.cosinor({ times: T12, values: Y12 }, { period: 0 }), 'cosinor', 'bad_period'); refusal(A.cosinor({ times: T12, values: Y12, alpha: 1 }), 'cosinor', 'bad_alpha');
  refusal(A.cosinor({ times: T12, values: Y12, unit: ['a'] }), 'cosinor', 'unit_labels_wrong_length'); refusal(A.rayleigh({ times: [1, 2, 3, 4, 5], unit: ['a', 'b', '', 'd', 'e'] }), 'rayleigh', 'unit_label_missing');
  refusal(A.circularmean({ times: [1, 2, 3], weights: [1, -1, 2] }), 'circularmean', 'negative_weight'); refusal(A.circularmean([1, 2, 3], { weights: [0, 0, 0] }), 'circularmean', 'weights_all_zero');
  refusal(A.circularmean([1, 2, 3], { weights: [1] }), 'circularmean', 'weights_wrong_length');
  // the Rayleigh test takes no weights: given with the data or in the options, the file's refusal, never a silent drop
  refusal(A.rayleigh({ times: [1, 2, 3, 4, 5], weights: [1, 1, 1, 1, 1] }), 'rayleigh', 'rayleigh_takes_no_weights'); refusal(A.rayleigh([1, 2, 3, 4, 5], { weights: [1, 1, 1, 1, 1] }), 'rayleigh', 'rayleigh_takes_no_weights');
});

test('what the files answer without refusing comes through unchanged: Rayleigh below n = 5 has no p and no bound, missing rows are left out and counted', () => {
  // n below 5: z and R are given, p and pBelow are null and the warning names it (the file's own form; not made a number, not made a refusal)
  for (const t of [[3], [3, 4], [1, 2, 3], [2, 3, 4, 5]]) {
    const unit = units(t.length), r = A.rayleigh({ times: t, unit }), d = rayleigh(t, { unit });
    assert.deepEqual(r, { ok: true, analysis: 'rayleigh', ...d });
    assert.equal(r.p, null); assert.equal(r.pBelow, null); assert.equal(r.pMethod, null); assert.ok(r.warnings.includes('n_below_5_rayleigh_p_not_given'));
    assert.ok(Number.isFinite(r.z)); noNaN(r, 'n ' + t.length);
  }
  // 6 rows of which 2 are missing: n = 4, so no p
  const few = A.rayleigh([2, null, 3, 'NA', 4, 5]);
  assert.equal(few.n, 4); assert.equal(few.nMissing, 2); assert.deepEqual(few.missingRows, [1, 3]); assert.equal(few.p, null); assert.equal(few.pBelow, null);
  assert.ok(few.warnings.includes('rows_with_a_missing_time_left_out') && few.warnings.includes('n_below_5_rayleigh_p_not_given'));
  // missing values: the rows are left out, counted and named; the numbers are those of the rows that are left
  const t = [22.5, null, 1, 3.2, '', 5, 9.75, 'NA', 14, 2, NaN], kept = t.filter(v => typeof v === 'number' && !Number.isNaN(v));
  const r = A.rayleigh(t), full = A.rayleigh(kept);
  assert.equal(r.ok, true); assert.equal(r.n, 7); assert.equal(r.nMissing, 4); assert.deepEqual(r.missingRows, [1, 4, 7, 10]);
  assert.equal(r.z, full.z); assert.equal(r.p, full.p); assert.equal(r.mean, full.mean); assert.deepEqual(A.rayleigh(t), { ok: true, analysis: 'rayleigh', ...rayleigh(t) });
  const m = A.circularmean({ times: [1, 2, 3, 4], weights: [1, null, 2, 1] });
  assert.equal(m.n, 3); assert.deepEqual(m.missingRows, [1]); assert.ok(m.warnings.includes('rows_with_a_missing_time_or_weight_left_out'));
  const tm = T12.slice(), ym = Y12.slice(); tm[2] = null; ym[7] = 'NA';
  const c = A.cosinor({ times: tm, values: ym, unit: units(12) });
  assert.equal(c.ok, true); assert.equal(c.n, 10); assert.equal(c.units, 10); assert.equal(c.df2, 7); assert.deepEqual(c.missingRows, [2, 7]); assert.ok(c.warnings.includes('rows_with_a_missing_time_or_value_left_out'));
  assert.deepEqual(c, { ok: true, analysis: 'cosinor', ...cosinor(tm, ym, { unit: units(12) }) }); noNaN(c, 'cosinor with missing rows');
});

test('the unit comes through: with the data or in the options; rows that share a unit give no test, and no unit stated is said', () => {
  const t8 = [0, 3, 6, 9, 12, 15, 18, 21], y8 = [5.1, 6.9, 8.2, 7.4, 5.3, 3.2, 2.1, 3.4], pairs = ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd'];
  for (const r of [A.cosinor({ times: t8, values: y8, unit: pairs }), A.cosinor({ times: t8, values: y8 }, { unit: pairs })]) {
    assert.equal(r.ok, true); assert.equal(r.n, 8); assert.equal(r.units, 4);
    for (const k of ['F', 'p', 'df1', 'df2', 'r2', 'sigma', 'limits', 'mesorLower', 'mesorUpper']) assert.equal(r[k], null, k);
    assert.ok(Number.isFinite(r.amplitude)); assert.ok(r.warnings.includes('unit_in_more_than_one_row_rows_not_independent_no_test_no_limits'));
  }
  assert.ok(A.cosinor({ times: t8, values: y8 }).warnings.includes('unit_not_stated_each_row_taken_as_one_unit'));
  // the number 1 and the texts "1" and " 1 " are one unit
  for (const r of [A.rayleigh({ times: t8, unit: pairs }), A.rayleigh(t8, { unit: [1, '1', ' 1 ', 2, 3, 4, 5, 6] })]) {
    assert.equal(r.ok, true); assert.equal(r.z, null); assert.equal(r.p, null); assert.equal(r.pBelow, null); assert.ok(r.units < r.n);
    assert.ok(r.warnings.includes('unit_in_more_than_one_row_rows_not_independent_no_test'));
  }
  assert.ok(A.rayleigh(t8).warnings.includes('unit_not_stated_each_row_taken_as_one_unit'));
  assert.ok(A.circularmean({ times: t8, unit: pairs }).warnings.includes('unit_in_more_than_one_row_n_is_rows_not_units'));
  assert.equal(A.rayleigh({ times: t8, unit: units(8) }).units, 8);
});

// Found by the sweep below, 25 Nov 2026 (reported to the manager; ../../rhythm/cosinor.mjs is not changed by this job): for
// values of both signs near 1e308 the file gives the mesor's limits as -Infinity and Infinity with no warning. The front
// door gives null for a number the file could not hold and names it; every other number is the file's own.
test('a number outside the number range is null with a named warning at the front door, never Infinity or NaN', () => {
  const t = [0, 6, 12, 18, 3], y = [1e308, -1e308, 1e308, -1e308, 1e308], unit = units(5);
  const r = A.cosinor({ times: t, values: y, unit }), d = cosinor(t, y, { unit });
  assert.equal(r.ok, true); noNaN(r, 'cosinor at 1e308'); assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  let nulled = 0;
  for (const k of Object.keys(d)) {
    if (k === 'warnings') continue;
    if (typeof d[k] === 'number' && !Number.isFinite(d[k])) { assert.equal(r[k], null, k); nulled += 1; } else assert.deepEqual(r[k], d[k], k);
  }
  assert.equal(r.warnings.includes('value_outside_the_number_range_not_given'), nulled > 0);
  assert.deepEqual(r.warnings.filter(w => w !== 'value_outside_the_number_range_not_given'), d.warnings);
  near(r.F, 0.05, 'F', 1e-9); near(r.p, 20 / 21, 'p', 1e-9);   // the same data at size 1: F 0.05 on (2, 2), p = 1 / 1.05
  // an ordinary result is the file's own object of numbers, with no such warning
  const o = A.cosinor({ times: T12, values: Y12, unit: units(12) });
  assert.ok(!o.warnings.includes('value_outside_the_number_range_not_given')); assert.deepEqual(o, { ok: true, analysis: 'cosinor', ...cosinor(T12, Y12, { unit: units(12) }) });
});

test('refused and broken inputs: the usual refusal shape with the id and a reason, never a throw, never NaN', () => {
  const big = [1e308, -1e308, 1e308, -1e308, 1e308], tiny = [5e-324, 1e-320, 0, 2e-323, 1e-322];
  const bad = [undefined, null, 0, 'x', true, [], {}, [null], [[1, 2], [3]], [NaN, NaN], ['a'], [1, 'x'], [Infinity], [-Infinity, 1, 2, 3, 4], [1, 2, 3, 4], [0, 0, 0, 0, 0, 0], [0, 12, 0, 12, 0, 12], [0, 8, 16], [0, 6, 12, 18], big, tiny, [1e300, 2e300, 3e300, 4e300, 5e300],
    [{}, [], null, 3], { times: 'x' }, { times: 5, values: 5 }, { times: [] , values: [] }, { times: [1, 2, 3, 4, 5] }, { values: [1, 2, 3, 4, 5] }, { times: [1, 2, 3, 4, 5], values: [1, 2, 3] }, { times: [1, 2, 3, 4, 5], values: [2, 2, 2, 2, 2] },
    { times: [0, 6, 12, 18, 3], values: [1, 3, 2, 5, 'x'] }, { times: [0, 6, 12, 18, 3], values: [null, null, null, null, null] }, { times: [0, 6, 12, 18, 3], values: big }, { times: [0, 6, 12, 18, 3], values: tiny }, { times: big, values: [1, 2, 3, 4, 5] },
    { times: [0, 6, 12, 18, 3], values: [1e308, 1e308, 1e308, 1e308, 9.99e307] }, { times: [0, 6, 12, 18], values: [1, 2, 1, 2] }, { times: [0, 6, 12, 18], values: [1, 2, 3, 2] }, { times: [0, 6, 12, 18, 24, 30], values: [1, 2, 1, 0, 1, 2] },
    { times: [0, 0.0000001, 12, 12.0000001, 6, 18], values: [1, 2, 3, 4, 5, 7] }, { times: [0, 24, 48, 72, 96], values: [1, 2, 3, 4, 5] }, { times: [1, 2, 3, 4, 5, 6], unit: ['a', 'a', 'a', 'a', 'a', 'a'] }, { times: [1, 2, 3, 4, 5, 6], unit: [null, 1, 2, 3, 4, 5] },
    { times: [1, 2, 3, 4, 5], unit: 'x' }, { times: [1, 2, 3, 4, 5], weights: [1, 2, 3, 4, 5] }, { times: [1, 2, 3, 4, 5], weights: [0, 0, 0, 0, 0] }, { times: [1, 2, 3, 4, 5], weights: [1e308, 1e308, 1e308, 1e308, 1e308] }, { times: [1, 2, 3], weights: 'x' },
    { times: [1, 2, 3, 4, 5], weights: [5e-324, 0, 0, 0, 5e-324] }, { times: [1, 2, 3, 4, 5, 6], values: [3, 1, 4, 1, 5, 9], period: -1 }, { times: [1, 2, 3, 4, 5, 6], values: [3, 1, 4, 1, 5, 9], period: 1e-300 }, { times: [1, 2, 3, 4, 5, 6], values: [3, 1, 4, 1, 5, 9], period: 1e300 },
    { times: [1, 2, 3, 4, 5, 6], values: [3, 1, 4, 1, 5, 9], alpha: 'x' }, { times: [1, 2, 3, 4, 5, 6], values: [3, 1, 4, 1, 5, 9], alpha: 1e-300 }, { times: { length: 3 }, values: { length: 3 } }, { times: T12, values: Y12 }, { times: T12, values: T12.map(v => Math.cos(Math.PI * v / 12)) }];
  const options = [undefined, null, {}, { period: 0 }, { period: 'x' }, { period: NaN }, { period: Infinity }, { period: 1e-9 }, { period: 5e-324 }, { period: 1e308 }, { period: 7 }, { alpha: 0 }, { alpha: 2 }, { alpha: 0.999999 }, { alpha: 1e-12 },
    { unit: 5 }, { unit: [] }, { unit: ['a', 'a', 'a', 'a', 'a'] }, { unit: [1, 2, 3, 4, 5, 6] }, { weights: 5 }, { weights: [1, 1, 1, 1, 1] }, { weights: [-1, 1, 1, 1, 1] }, { weights: [1, 'x', 1, 1, 1] }, { level: 7, k: 2, seed: 'x' }];
  let calls = 0, refused = 0, accepted = 0;
  for (const id of Object.keys(IDS)) for (const input of bad) for (const o of options) {
    let r;
    assert.doesNotThrow(() => { r = A[id](input, o); }, id);
    calls++;
    const said = `${id}: ${JSON.stringify(input)} ${JSON.stringify(o)}`;
    assert.equal(typeof r, 'object'); assert.equal(typeof r.ok, 'boolean', id);
    assert.ok(r.reason !== 'internal_error', `${said} gave ${r.detail}`);
    assert.equal(r.analysis, id, said);
    if (!r.ok) { refused++; assert.equal(typeof r.reason, 'string', id); assert.ok(/^[a-z0-9_]+$/.test(r.reason), id + ': ' + r.reason); assert.equal(r.error, undefined, said); assert.equal(typeof r.detail, 'string', said); }
    else {
      accepted++; assert.ok(Array.isArray(r.warnings), said);
      // a p is a probability or null; a bound is one of the file's three, and only where there is no number
      for (const k of ['p', 'pBelow']) if (r[k] !== null && r[k] !== undefined) assert.ok(r[k] >= 0 && r[k] <= 1, said + ' ' + k + ' ' + r[k]);
      if (id === 'rayleigh') { assert.ok(r.p === null || r.pBelow === null, said); if (r.pBelow !== null) assert.ok([0.02, 0.01, 0.001].includes(r.pBelow), said); }
    }
    noNaN(r, said);
    // by the text: a width of exactly nothing can be -0 in the file (a perfect fit), which JSON writes as 0
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(r))), JSON.stringify(r), said + ': JSON round trip');
    assert.equal(Object.values(r).includes(undefined), false, said);
  }
  assert.equal(calls, 3 * bad.length * options.length);
  assert.ok(refused > 500 && accepted > 100, `${refused} refused, ${accepted} accepted`);
});

// Review of the registration, row 3 (tally/docs/jobs/circadian-register/REVIEW.md): for circularmean and rayleigh the front
// door made a non-finite C, S or sum of weights null and left what the file had derived from it: R 0, no mean, and for
// the Rayleigh test the bound "p is below 0.001" for times spread evenly round the cycle (p = 1 at period 24). Every
// number of these two results comes from C and S, so one number outside the number range refuses the whole result.
const T24 = Array.from({ length: 24 }, (_, i) => i + 1), CLOSE = [1, 1.1, 1.2];
// the shape of every other rhythm refusal: { ok: false, analysis, reason, detail }, the detail naming the fields; no number of the file comes with it
const outside = (r, id, said) => { assert.equal(r.ok, false, said + ': ' + JSON.stringify(r).slice(0, 300)); refusal(r, id, 'value_outside_the_number_range'); assert.match(r.detail, /^not a number the computer can hold: [A-Za-z, ]+$/, said); };
test('review row 3: circularmean and rayleigh refuse when a number of the result is outside the number range (period, huge times, weights)', () => {
  // the period path: a period so small that time / period is not a number
  for (const period of [5e-324, 1e-320]) {
    outside(A.rayleigh(T24, { period }), 'rayleigh', 'period ' + period); outside(A.rayleigh({ times: T24, period, unit: units(24) }), 'rayleigh', 'period with the data');
    outside(A.circularmean(T24, { period }), 'circularmean', 'period ' + period); outside(A.circularmean({ times: T24, period }), 'circularmean', 'period with the data');
    outside(A.circular_mean(T24, { period }), 'circularmean', 'other spelling'); outside(A.rayleigh_test(T24, { period }), 'rayleigh', 'other spelling');
  }
  // huge times at a small period
  const huge = T24.map(v => v * 1e300);
  outside(A.rayleigh(huge, { period: 1e-9 }), 'rayleigh', 'times x 1e300'); outside(A.circularmean(huge, { period: 1e-9 }), 'circularmean', 'times x 1e300');
  outside(A.rayleigh({ times: huge, unit: units(24) }, { period: 1e-9 }), 'rayleigh', 'times x 1e300, units');
  // the weights path: the sum of the weights is not a number a double holds (with weights of 1: R 0.9998, mean 1.1)
  for (const w of [1e308, 6e307]) {
    outside(A.circularmean(CLOSE, { weights: [w, w, w] }), 'circularmean', 'weights ' + w); outside(A.circularmean({ times: CLOSE, weights: [w, w, w] }), 'circularmean', 'weights with the data');
  }
  outside(A.circularmean(CLOSE, { weights: [1e308, 1e308, 1e308], period: 5e-324 }), 'circularmean', 'weights and period');
  // the same data inside the number range: the file's own answer, untouched
  const m = A.circularmean(CLOSE, { weights: [1, 1, 1] }), big = A.circularmean(CLOSE, { weights: [5e307, 5e307, 5e307] });
  assert.equal(m.ok, true); near(m.resultantLength, 0.9997715499837048, 'R', 1e-12); near(m.mean, 1.1, 'mean', 1e-12);
  assert.equal(big.ok, true); near(big.resultantLength, m.resultantLength, 'R at weights 5e307', 1e-12); near(big.mean, 1.1, 'mean at weights 5e307', 1e-12);
  const even = A.rayleigh(T24, { unit: units(24) });
  assert.equal(even.ok, true); assert.equal(even.pBelow, null); near(even.p, 1, 'evenly spread: p', 1e-9); assert.ok(even.resultantLength < 1e-12);
  assert.deepEqual(even, { ok: true, analysis: 'rayleigh', ...rayleigh(T24, { unit: units(24) }) });
});

test('review row 3: no result of circularmean or rayleigh is given with a number missing that the file had as NaN or infinite; cosinor keeps its nulled limits', () => {
  const periods = [undefined, 24, 7, 1e-9, 1e-300, 1e-320, 5e-324, 1e300, 1e308], scales = [1, 1e150, 1e300, 1e-300], weights = [undefined, 1, 1e300, 5e307, 6e307, 1e308, 5e-324];
  let refusedHere = 0, given = 0;
  for (const period of periods) for (const s of scales) for (const w of weights) for (const [id, f] of [['circularmean', circularMean], ['rayleigh', rayleigh]]) {
    if (id === 'rayleigh' && w !== undefined) continue;
    const t = T24.map(v => v * s), o = { ...(period === undefined ? {} : { period }), ...(w === undefined ? {} : { weights: t.map(() => w) }) };
    const said = `${id} period ${period} times x ${s} weights ${w}`, d = f(t, o), r = A[id](t, o);
    const bad = Object.values(d).some(v => typeof v === 'number' && !Number.isFinite(v));
    if (bad) { outside(r, id, said); refusedHere += 1; } else { assert.deepEqual(r, { ok: true, analysis: id, ...d }, said); given += 1; }
    noNaN(r, said);
  }
  assert.ok(refusedHere >= 20 && given >= 100, `${refusedHere} refused, ${given} given`);
  // cosinor: the mesor's limits are leaves (nothing is derived from them), so they stay null with the warning and F and p stand
  const c = A.cosinor({ times: [0, 6, 12, 18, 3], values: [1e308, -1e308, 1e308, -1e308, 1e308], unit: units(5) });
  assert.equal(c.ok, true); assert.equal(c.mesorLower, null); assert.equal(c.mesorUpper, null); assert.ok(c.warnings.includes('value_outside_the_number_range_not_given')); near(c.p, 20 / 21, 'p', 1e-9);
});

// An engine fault the manager has logged for a later job (review, root-cause paragraph): at period 1e-300 every number is
// finite, so the front door cannot see it. Today rayleigh([1..24], { period: 1e-300 }) is ok: true with resultantLength 1,
// mean 0, z 24, p null and pBelow 0.001; circularmean gives R 1, mean 0. The same loss: times x 1e300 at period 24, weights of 5e-324.
test('CLAIM (false at present): times that cannot be placed on the cycle (period 1e-300) give no Rayleigh bound and no R of 1', { todo: 'engine fault in rhythm/circular.mjs (digits lost in time / period), logged by the manager for a later job; the front door passes the finite result on' }, () => {
  const r = A.rayleigh(T24, { period: 1e-300, unit: units(24) }), m = A.circularmean(T24, { period: 1e-300 });
  assert.ok(!(r.ok === true && r.pBelow !== null), 'rayleigh gives pBelow ' + r.pBelow + ' with R ' + r.resultantLength);
  assert.ok(!(m.ok === true && m.resultantLength === 1), 'circularmean gives R 1');
});
