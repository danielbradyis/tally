// precision.mjs (batch 5, row 26.22) against R 4.3.3 (qnorm, qt, pchisq, uniroot) and SciPy 1.18.1 (Brent):
// tally/docs/jobs/batch5/refs-batch5.json, all twelve cases of item 26.22. Whole-number answers exactly; the others
// to 1e-8 relative (absolute only where the reference is exactly 0), the continuous roots (unknownSd.continuous, wilson.continuous) included
// (found there by uniroot and Brent, here by bisection to 1e-13; their largest difference is printed apart).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPrecision, load, wilsonHalfWidth } from '../precision.mjs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';

const REFS = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch5/refs-batch5.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '26.22');
const W = await loadPrecision(), B = await loadDist();
const TOL = 1e-8, ROOT_TOL = 1e-8;
let worst = 0, worstRoot = 0;
const close = (got, want, what, tol = TOL) => {
  assert.equal(typeof got, 'number', what + ': got ' + got);
  const d = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);   // true relative error, also below 1 (review 1, row 13); absolute only when the reference is exactly 0
  if (tol === TOL) worst = Math.max(worst, d); else worstRoot = Math.max(worstRoot, d);
  assert.ok(d <= tol, `${what}: got ${got}, want ${want}`);
};
const noNaN = r => assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), 'NaN or Infinity in the result');
const MEAN = REFS.filter(c => c.id.startsWith('26.22.mean')), PROP = REFS.filter(c => c.id.startsWith('26.22.prop')), DIFF = REFS.filter(c => c.id.startsWith('26.22.diff'));

test('the reference file has the twelve cases of item 26.22', () => { assert.equal(REFS.length, 12); assert.deepEqual([MEAN.length, PROP.length, DIFF.length], [4, 5, 3]); });

// ---------------------------------------------------------------- reference cases
for (const c of MEAN) test(`${c.id}: known SD, unknown SD, and the n for an 80% and a 90% chance of staying within the width`, () => {
  const e = c.expect, r = W.widthMean({ sd: c.inputs.sd, halfWidth: c.inputs.h, level: c.inputs.conf });
  assert.equal(r.ok, true); noNaN(r);
  close(r.knownSd.exact, e.z_exact, 'z exact'); assert.equal(r.knownSd.n, e.z_n); assert.equal(r.unknownSd.n, e.t_n);
  close(r.unknownSd.continuous, e.t_continuous, 't continuous', ROOT_TOL); close(r.unknownSd.continuous, c.python.t_continuous, 't continuous python', ROOT_TOL);
  assert.deepEqual(r.assurance, [{ probability: 0.8, n: e.assurance80_n }, { probability: 0.9, n: e.assurance90_n }]);
  close(r.unknownSd.chanceWithinWidth, e.assurance_at_t_n, 'chance at t n'); close(r.unknownSd.chanceWithinWidth, c.python.assurance_at_t_n, 'chance at t n python');
  close(r.knownSd.exact, c.python.z_exact, 'z exact python'); assert.equal(r.knownSd.n, c.python.z_n); assert.equal(r.unknownSd.n, c.python.t_n);
  assert.equal(r.assurance[0].n, c.python.assurance80_n); assert.equal(r.assurance[1].n, c.python.assurance90_n);
  assert.deepEqual(r.warnings, []); assert.equal(r.unit, 'independent_unit');
});
for (const c of PROP) test(`${c.id}: the simple (Wald) and the Wilson answer`, () => {
  const e = c.expect, r = W.widthProportion({ p: c.inputs.p, halfWidth: c.inputs.h, level: c.inputs.conf });
  assert.equal(r.ok, true); noNaN(r);
  if (c.inputs.p === 0) {   // Wald would say 0 units: no answer is given, with a warning; Wilson still answers
    assert.equal(e.wald_n, 0); assert.equal(r.wald, null); assert.ok(r.warnings.includes('planned_proportion_0_or_1_simple_formula_gives_nothing'));
  } else { close(r.wald.exact, e.wald_exact, 'wald exact'); close(r.wald.exact, c.python.wald_exact, 'wald exact python'); assert.equal(r.wald.n, e.wald_n); }
  close(r.wilson.continuous, e.wilson_continuous, 'wilson continuous', ROOT_TOL); close(r.wilson.continuous, c.python.wilson_continuous, 'wilson continuous python', ROOT_TOL);
  assert.equal(r.wilson.n, e.wilson_n); assert.equal(r.wilson.n, c.python.wilson_n); close(r.wilson.halfWidthAtN, e.wilson_half_width_at_n, 'wilson half-width at n');
});
for (const c of DIFF) test(`${c.id}: units per group for a difference of two means`, () => {
  const e = c.expect, r = W.widthDifference({ sd: c.inputs.sd, halfWidth: c.inputs.h, level: c.inputs.conf, ratio: c.inputs.ratio });
  assert.equal(r.ok, true); noNaN(r);
  close(r.knownSd.exactN1, e.z_exact_n1, 'z exact n1'); close(r.knownSd.exactN1, c.python.z_exact_n1, 'z exact n1 python'); assert.equal(r.knownSd.n1, e.z_n1);
  assert.equal(r.unknownSd.n1, e.t_n1); assert.equal(r.unknownSd.n2, e.t_n2); assert.equal(r.unknownSd.n1, c.python.t_n1); assert.equal(r.unknownSd.n2, c.python.t_n2);
  assert.equal(r.unknownSd.total, e.t_n1 + e.t_n2); assert.deepEqual(r.warnings, ['planned_sd_treated_as_exact_real_interval_often_wider']);
});
test('largest difference from the reference (item 26.22)', t => {
  t.diagnostic('max relative difference 26.22: ' + worst.toExponential(2) + '; continuous roots ' + worstRoot.toExponential(2));
  assert.ok(worst <= TOL); assert.ok(worstRoot <= ROOT_TOL);
});

// ---------------------------------------------------------------- rules that always hold
const tq = (level, df) => B.t_isf((1 - level) / 2, df), zq = level => B.norm_quantile(1 - (1 - level) / 2);
test('each n is the SMALLEST that meets the width: n meets it and n - 1 does not (mean, proportion, difference)', () => {
  for (const sd of [0.3, 1, 7.5, 40]) for (const h of [0.05, 0.4, 2, 11]) for (const level of [0.8, 0.95, 0.99]) {
    const r = W.widthMean({ sd, halfWidth: h, level }); if (r.ok === false) { assert.equal(r.reason, 'needs_more_than_a_billion_units'); continue; }
    noNaN(r);
    const half = n => tq(level, n - 1) * sd / Math.sqrt(n), n = r.unknownSd.n;
    assert.ok(half(n) <= h, `mean ${sd} ${h} ${level}`); if (n > 2) assert.ok(half(n - 1) > h, `mean n - 1 ${sd} ${h} ${level}`);
    assert.ok(r.unknownSd.continuous <= n && r.unknownSd.continuous > n - 1 - 1e-9 || n === 2);
    assert.ok(r.knownSd.n >= r.knownSd.exact - 1e-9 && r.knownSd.n - 1 < r.knownSd.exact); assert.ok(n >= r.knownSd.n);
    const chance = m => { const t = tq(level, m - 1); return B.chi2_cdf((m - 1) * m * h * h / (t * t * sd * sd), m - 1); };
    for (const a of r.assurance) { assert.ok(chance(a.n) >= a.probability); if (a.n > n) assert.ok(chance(a.n - 1) < a.probability, `assurance n - 1 ${sd} ${h} ${level}`); assert.ok(a.n >= n); }
    assert.ok(r.assurance[1].n >= r.assurance[0].n);
    const d = W.widthDifference({ sd, halfWidth: h, level, ratio: 1.5 }); if (d.ok === false) continue;
    const dh = n1 => { const n2 = Math.ceil(1.5 * n1 - 1e-9); return n1 + n2 > 2 ? tq(level, n1 + n2 - 2) * sd * Math.sqrt(1 / n1 + 1 / n2) : Infinity; };
    assert.ok(dh(d.unknownSd.n1) <= h); if (d.unknownSd.n1 > 1) assert.ok(dh(d.unknownSd.n1 - 1) > h, `difference n1 - 1 ${sd} ${h} ${level}`);
    assert.equal(d.unknownSd.n2, Math.ceil(1.5 * d.unknownSd.n1 - 1e-9));
  }
  for (const p of [0, 0.01, 0.2, 0.5, 0.77, 1]) for (const h of [0.004, 0.03, 0.1, 0.3, 0.45]) for (const level of [0.9, 0.95]) {
    const r = W.widthProportion({ p, halfWidth: h, level }), z = zq(level); noNaN(r);
    assert.ok(wilsonHalfWidth(p, r.wilson.n, z) <= h, `wilson ${p} ${h}`); if (r.wilson.n > 1) assert.ok(wilsonHalfWidth(p, r.wilson.n - 1, z) > h, `wilson n - 1 ${p} ${h}`);
    if (r.wald) { assert.ok(z * Math.sqrt(p * (1 - p) / r.wald.n) <= h * (1 + 1e-12)); if (r.wald.n > 1) assert.ok(z * Math.sqrt(p * (1 - p) / (r.wald.n - 1)) > h); }
  }
});
test('a narrower interval, a larger SD or a higher confidence level never needs fewer units; width = 2 x halfWidth', () => {
  let last = 0;
  for (const h of [8, 4, 2, 1, 0.5, 0.25]) { const n = W.widthMean({ sd: 10, halfWidth: h }).unknownSd.n; assert.ok(n >= last); last = n; }
  assert.ok(W.widthMean({ sd: 20, halfWidth: 2 }).unknownSd.n > W.widthMean({ sd: 10, halfWidth: 2 }).unknownSd.n);
  assert.ok(W.widthMean({ sd: 10, halfWidth: 2, level: 0.99 }).unknownSd.n > W.widthMean({ sd: 10, halfWidth: 2, level: 0.9 }).unknownSd.n);
  assert.deepEqual(W.widthMean({ sd: 10, width: 4 }), W.widthMean({ sd: 10, halfWidth: 2 }));
  assert.deepEqual(W.widthProportion({ p: 0.3, width: 0.1 }), W.widthProportion({ p: 0.3, halfWidth: 0.05 }));
  // only the ratio of SD to half-width matters for a mean
  const a = W.widthMean({ sd: 10, halfWidth: 2 }), b = W.widthMean({ sd: 0.5, halfWidth: 0.1 });
  assert.equal(a.unknownSd.n, b.unknownSd.n); assert.deepEqual(a.assurance, b.assurance);
});
test('proportion: p and 1 - p need the same n; the most units are needed at 0.5 (Wald); a difference with equal groups needs twice the n of one mean (known SD)', () => {
  for (const p of [0.1, 0.25, 0.4]) {
    const a = W.widthProportion({ p, halfWidth: 0.04 }), b = W.widthProportion({ p: 1 - p, halfWidth: 0.04 });
    assert.equal(a.wilson.n, b.wilson.n); assert.equal(a.wald.n, b.wald.n); assert.ok(a.wald.n <= W.widthProportion({ p: 0.5, halfWidth: 0.04 }).wald.n);
  }
  const m = W.widthMean({ sd: 3, halfWidth: 0.7 }), d = W.widthDifference({ sd: 3, halfWidth: 0.7 });
  assert.ok(Math.abs(d.knownSd.exactN1 - 2 * m.knownSd.exact) < 1e-9); assert.equal(d.ratio, 1); assert.equal(d.unknownSd.n1, d.unknownSd.n2);
  // swapping which group is the larger gives the same sizes, to the rounding of whole units
  const r2 = W.widthDifference({ sd: 3, halfWidth: 0.7, ratio: 2 }), rh = W.widthDifference({ sd: 3, halfWidth: 0.7, ratio: 0.5 });
  assert.ok(Math.abs(r2.unknownSd.n1 - rh.unknownSd.n2) <= 1 && Math.abs(r2.unknownSd.n2 - rh.unknownSd.n1) <= 1);   // whole units: within one
  assert.ok(Math.abs(r2.knownSd.exactN1 * 2 - rh.knownSd.exactN1) < 1e-9);
});

// ---------------------------------------------------------------- awkward input: a defined answer or a named reason
test('a very wide interval gives the smallest study possible, never 0 or 1 unit for an SD that must be estimated', () => {
  const r = W.widthMean({ sd: 1, halfWidth: 1000 }); noNaN(r);
  assert.equal(r.unknownSd.n, 2); assert.equal(r.knownSd.n, 1); assert.ok(r.assurance.every(a => a.n >= 2));
  const d = W.widthDifference({ sd: 1, halfWidth: 1000 }); noNaN(d); assert.deepEqual([d.unknownSd.n1, d.unknownSd.n2], [2, 2]);
  const u = W.widthDifference({ sd: 1, halfWidth: 1000, ratio: 3 }); noNaN(u); assert.deepEqual([u.unknownSd.n1, u.unknownSd.n2], [1, 3]);
  const p = W.widthProportion({ p: 0.5, halfWidth: 0.49 }); noNaN(p); assert.equal(p.wilson.n, 1); assert.equal(p.wald.n, 4);
  assert.deepEqual(p.warnings, []); assert.deepEqual(W.widthProportion({ p: 0.02, halfWidth: 0.05 }).warnings, ['half_width_larger_than_distance_to_0_or_1']);
});
test('assurance: one probability, a list, or none (then the warning that the planned SD is taken as exact)', () => {
  const one = W.widthMean({ sd: 10, halfWidth: 2, assurance: 0.8 }); assert.deepEqual(one.assurance, [{ probability: 0.8, n: 110 }]);
  const none = W.widthMean({ sd: 10, halfWidth: 2, assurance: false }); assert.deepEqual(none.assurance, []); assert.deepEqual(none.warnings, ['planned_sd_treated_as_exact_real_interval_often_wider']);
  const hi = W.widthMean({ sd: 10, halfWidth: 2, assurance: [0.5, 0.99] }); assert.deepEqual(hi.assurance.map(a => a.n), [98, 129]); // engine-fix-3b: assurance 0.5 was 99 (the search started at the t-based n, 99); R: smallest n with pchisq((n-1) n (0.2 / qt(0.975, n-1))^2, n-1) >= 0.5 is 98; 0.99 gives 129
});
test('refusals carry a reason', async () => {
  const why = (f, a) => { const r = W[f](a); assert.equal(r.ok, false, f + ' ' + JSON.stringify(a)); assert.equal(r.analysis, f.toLowerCase()); noNaN(r); return r.reason; };
  for (const f of ['widthMean', 'widthProportion', 'widthDifference']) {
    assert.equal(why(f, null), 'input_missing'); assert.equal(why(f, 5), 'input_missing'); assert.equal(why(f, [1, 2]), 'input_missing');
    assert.equal(why(f, { sd: 1, p: 0.5 }), 'half_width_missing'); assert.equal(why(f, { sd: 1, p: 0.5, halfWidth: 0.1, width: 0.2 }), 'give_half_width_or_width_not_both');
    for (const h of [0, -1, NaN, 'x', Infinity]) assert.equal(why(f, { sd: 1, p: 0.5, halfWidth: h }), 'bad_half_width');
    assert.equal(why(f, { sd: 1, p: 0.5, width: 'x' }), 'bad_half_width');
    for (const level of [0, 1, 95, 'x']) assert.equal(why(f, { sd: 1, p: 0.5, halfWidth: 0.1, level }), 'bad_level');
    assert.equal(why(f, { sd: 1, p: 0.5, halfWidth: 1e-7 }), 'needs_more_than_a_billion_units');
  }
  for (const f of ['widthMean', 'widthDifference']) for (const sd of [0, -2, NaN, undefined, 'x']) assert.equal(why(f, { sd, halfWidth: 1 }), 'bad_sd');
  for (const a of [0, 1, 'x', [0.8, 2]]) assert.equal(why('widthMean', { sd: 1, halfWidth: 1, assurance: a }), 'bad_assurance');
  for (const p of [-0.1, 1.1, NaN, undefined, 'x']) assert.equal(why('widthProportion', { p, halfWidth: 0.1 }), 'bad_proportion');
  assert.equal(why('widthProportion', { p: 0.5, halfWidth: 0.5 }), 'half_width_must_be_below_half'); assert.equal(why('widthProportion', { p: 0.5, halfWidth: 3 }), 'half_width_must_be_below_half');
  for (const ratio of [0, -1, NaN, 'x', 1e6]) assert.equal(why('widthDifference', { sd: 1, halfWidth: 1, ratio }), 'bad_ratio');
  assert.equal(await load(), W);
});

// ---------------------------------------------------------------- review 1, row 1: unequal groups
test('review 1 row 1: with a small group ratio n1 is still the smallest that meets the width (21 + 2 and 14 + 5)', () => {
  const a = W.widthDifference({ sd: 1, halfWidth: 1, level: 0.8, ratio: 0.05 });
  assert.deepEqual([a.unknownSd.n1, a.unknownSd.n2], [21, 2]); assert.ok(a.unknownSd.halfWidthAtN <= 1); assert.ok(Math.abs(a.unknownSd.halfWidthAtN - 0.979) < 1e-3);
  const b = W.widthDifference({ sd: 10, halfWidth: 7, level: 0.8, ratio: 0.3 });
  assert.deepEqual([b.unknownSd.n1, b.unknownSd.n2], [14, 5]);
});
test('review 1 row 1: brute force from n1 = 1 over ratios 0.05 to 10: unknownSd.n1 and knownSd.n1 are the smallest under the rule n2 = ratio x n1 rounded up', () => {
  let cases = 0;
  for (const ratio of [0.05, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10]) for (const level of [0.8, 0.95, 0.99]) for (const [sd, h] of [[1, 1], [10, 7], [1, 0.5], [3, 1], [1, 3], [5, 0.9]]) {
    const r = W.widthDifference({ sd, halfWidth: h, level, ratio }); assert.equal(r.ok, true); noNaN(r); cases++;
    const n2Of = n1 => Math.max(1, Math.ceil(ratio * n1 - 1e-9)), z = zq(level);
    const tHalf = n1 => { const n2 = n2Of(n1); return n1 + n2 > 2 ? tq(level, n1 + n2 - 2) * sd * Math.sqrt(1 / n1 + 1 / n2) : Infinity; };
    const zHalf = n1 => z * sd * Math.sqrt(1 / n1 + 1 / n2Of(n1));
    let bt = 1; while (tHalf(bt) > h) bt++;
    let bz = 1; while (zHalf(bz) > h) bz++;
    const what = `ratio ${ratio} level ${level} sd ${sd} h ${h}`;
    assert.equal(r.unknownSd.n1, bt, 'unknown SD, ' + what); assert.equal(r.unknownSd.n2, n2Of(bt), what);
    assert.equal(r.knownSd.n1, bz, 'known SD, ' + what); assert.equal(r.knownSd.n2, n2Of(bz), what);
    assert.ok(Math.abs(r.knownSd.exactN1 - z * z * sd * sd * (1 + 1 / ratio) / (h * h)) < 1e-9 * r.knownSd.exactN1);
  }
  assert.equal(cases, 252);
});

// ---------------------------------------------------------------- review 1, row 12: extreme magnitudes
test('review 1 row 12: only the ratio of SD to half-width matters, at any size of the two numbers', () => {
  const m = W.widthMean({ sd: 1, halfWidth: 1 }), d = W.widthDifference({ sd: 1, halfWidth: 1 });
  for (const f of [1e-300, 1e-160, 1e150, 1e300]) {
    const a = W.widthMean({ sd: f, halfWidth: f }); noNaN(a); assert.equal(a.ok, true, f + ': ' + a.reason);
    assert.equal(a.knownSd.n, 4); assert.equal(a.unknownSd.n, m.unknownSd.n); assert.deepEqual(a.assurance, m.assurance); assert.ok(Math.abs(a.knownSd.exact - m.knownSd.exact) < 1e-12);
    assert.ok(Math.abs(a.unknownSd.chanceWithinWidth - m.unknownSd.chanceWithinWidth) < 1e-12);
    const b = W.widthDifference({ sd: f, halfWidth: f }); noNaN(b); assert.equal(b.ok, true);
    assert.ok(Math.abs(b.knownSd.exactN1 - d.knownSd.exactN1) < 1e-12); assert.deepEqual([b.knownSd.n1, b.unknownSd.n1], [d.knownSd.n1, d.unknownSd.n1]);
  }
  for (const f of ['widthMean', 'widthDifference']) {
    const wide = W[f]({ sd: 1e-300, halfWidth: 1e300 }); noNaN(wide); assert.equal(wide.ok, true); assert.ok(wide.unknownSd.n <= 2 || wide.unknownSd.n1 <= 2);
    const narrow = W[f]({ sd: 1e300, halfWidth: 1e-300 }); noNaN(narrow); assert.equal(narrow.ok, false); assert.equal(narrow.reason, 'needs_more_than_a_billion_units');
  }
});
