// Catalogue 10.2: IC50 reporting rules, absolute IC50, and the across-runs summary (geometric mean, pIC50).
// Reference numbers: R 4.3.3 (nls, uniroot, qt), tally/docs/jobs/partly-finish/c/refs/make-ic50-refs.R -> refs-ic50.json.
// R finds the absolute IC50 by root-finding on the fitted curve and its gradient by finite differences; Tally uses the
// closed form with analytic derivatives. Tolerances: estimate 1e-6 of its value plus 1e-5 of its SE (R's nls stops at
// 1e-6); SE on the log scale 1e-4 (finite differences on the R side); limits 1e-5. The across-runs summary is closed
// form: 1e-12.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';
import { createIc50, BEND_CONSTANT } from '../ic50.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const nls = createNls({ la, ...dist });
const ic = createIc50({ nls, dist });
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-ic50.json'), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}, difference ${Math.abs(got - want)} > ${tol}`);
const noNaN = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(!Number.isNaN(o), `${path} is NaN`);
  else if (Array.isArray(o)) o.forEach((v, i) => noNaN(v, `${path}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) if (k !== 'fit') noNaN(o[k], `${path}.${k}`);
};
const fitOf = (c, model = 'LL4') => { const f = nls.fit(model, c.x, c.y); assert.equal(f.status, 'ok', f.reason); return f; };
const C = R.curves;
const checkAbs = (got, ref, label) => {
  assert.equal(got.ok, true, label + ' ' + got.reason); assert.equal(got.analysis, 'ic50-absolute');
  near(got.estimate, ref.estimate, 1e-6 * ref.estimate + 1e-5 * ref.se, label + ' estimate'); near(got.seLog, ref.seLog, 1e-4 * ref.seLog, label + ' SE (log)');
  near(got.se, ref.se, 1e-4 * ref.se, label + ' SE'); near(got.interval.lower, ref.lower, 1e-5 * ref.lower, label + ' lower'); near(got.interval.upper, ref.upper, 1e-5 * ref.upper, label + ' upper');
  noNaN(got);
};

test('10.2 absolute IC50 of a four-parameter curve: estimate, delta-method SE and limits match R (falling, rising, another response level)', () => {
  const f = fitOf(C.full);
  for (const n of ['b', 'c', 'd', 'e']) near(f.estimates[n], C.full.estimates[n], 1e-6 * Math.abs(C.full.estimates[n]) + 1e-5 * C.full.se[n], 'fit ' + n);
  checkAbs(ic.absolute(f), C.full.abs, 'full');
  checkAbs(ic.absolute(f, { response: 20 }), C.full.abs20, 'full at 20');
  checkAbs(ic.absolute(fitOf(C.rising)), C.rising.abs, 'rising');
});

test('10.2 absolute IC50 of a five-parameter curve matches R', () => {
  const f = nls.fit('LL5', C.five.x, C.five.y);
  assert.equal(f.status, 'ok', f.reason);
  checkAbs(ic.absolute(f), C.five.abs, 'five');
});

test('10.2 rules: the counts behind each rule, from the predicted responses R gives', () => {
  const r = ic.rules(fitOf(C.full));
  assert.equal(r.ok, true); assert.equal(r.analysis, 'ic50-rules'); assert.equal(r.concentrations, 10);
  const count = (c, lvl) => [c.predicted.filter(v => v < lvl).length, c.predicted.filter(v => v > lvl).length];
  assert.deepEqual([r.absolute.below, r.absolute.above], count(C.full, 50)); assert.equal(r.absolute.ok, true); assert.equal(r.absolute.reaches, true);
  // bend points of the four-parameter curve: e k^(-1/|b|) and e k^(1/|b|)
  const { b, e } = C.full.estimates, lo = e * BEND_CONSTANT ** (-1 / Math.abs(b)), hi = e * BEND_CONSTANT ** (1 / Math.abs(b));
  near(r.bend.lower, lo, 1e-5 * lo, 'lower bend'); near(r.bend.upper, hi, 1e-5 * hi, 'upper bend');
  assert.deepEqual([r.relative.below, r.relative.above], [C.full.doses.filter(d => d < lo).length, C.full.doses.filter(d => d > hi).length]);
  assert.equal(r.relative.ok, true);
  assert.equal(r.bend.provisional, true); // the constant is not yet checked against the paper itself
  noNaN(r);
});

test('10.2 rules refuse: no plateau in the doses tested, a curve that never reaches 50, an IC50 outside the doses', () => {
  const s = fitOf(C.short), rs = ic.rules(s);
  assert.equal(rs.relative.ok, false); assert.equal(rs.relative.above, 0);
  assert.deepEqual([rs.absolute.below, rs.absolute.above], [C.short.predicted.filter(v => v < 50).length, C.short.predicted.filter(v => v > 50).length]);
  assert.equal(rs.absolute.ok, false);
  const rel = ic.relative(s); assert.equal(rel.ok, false); assert.equal(rel.analysis, 'ic50-relative'); assert.equal(rel.reason, 'too-few-concentrations-beyond-bend');
  const ab = ic.absolute(s); assert.equal(ab.ok, false); assert.equal(ab.reason, 'too-few-concentrations-each-side-of-response');
  const p = ic.absolute(fitOf(C.partial)); assert.equal(p.ok, false); assert.equal(p.reason, 'curve-does-not-reach-response');
  // asking for a response the doses do not bracket on the curve: the value would be read off beyond the last dose
  const far = ic.absolute(fitOf(C.full), { response: 5 }); assert.equal(far.ok, false);
  assert.ok(['outside-tested-concentrations', 'too-few-concentrations-each-side-of-response'].includes(far.reason));
  for (const r of [rel, ab, p, far]) noNaN(r);
});

test('10.2 relative IC50: allowed when the rule holds, with the profile interval of the existing ED50', () => {
  const f = fitOf(C.full), r = ic.relative(f), ed = nls.ed(f, 50);
  assert.equal(r.ok, true, r.reason); assert.equal(r.estimate, ed.estimate); assert.equal(r.extrapolated, false);
  near(r.estimate, C.full.estimates.e, 1e-6 * C.full.estimates.e + 1e-5 * C.full.se.e, 'relative IC50 is e');
  assert.ok(r.interval.lower < r.estimate && r.estimate < r.interval.upper);
  assert.ok(r.warnings.includes('bend_point_rule_provisional'));
});

test('10.2 rule that always holds: the unit of dose scales the IC50 and nothing else', () => {
  const a = ic.absolute(fitOf(C.full)), b = ic.absolute(fitOf({ x: C.full.x.map(v => v * 1000), y: C.full.y }));
  near(b.estimate, 1000 * a.estimate, 1e-6 * 1000 * a.estimate, 'estimate'); near(b.seLog, a.seLog, 1e-5 * a.seLog, 'SE (log)');
  const ra = ic.rules(fitOf(C.full)), rb = ic.rules(fitOf({ x: C.full.x.map(v => v * 1000), y: C.full.y }));
  assert.deepEqual([rb.relative.below, rb.relative.above, rb.absolute.below, rb.absolute.above], [ra.relative.below, ra.relative.above, ra.absolute.below, ra.absolute.above]);
});

test('10.2 across runs: geometric mean, pIC50 mean and SD, limits (R; the stored worked check 1, 2, 4 uM)', () => {
  for (const [id, unit] of [['g4', 'uM'], ['nM', 'nM'], ['two', 'mM']]) {
    const ref = R.runs[id], r = ic.acrossRuns(ref.values, { unit });
    assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'ic50-across-runs'); assert.equal(r.n, ref.n);
    near(r.geometricMean, ref.geometricMean, 1e-12 * ref.geometricMean, id + ' geometric mean');
    near(r.pIC50.mean, ref.pMean, 1e-12, id + ' pIC50'); near(r.pIC50.sd, ref.pSd, 1e-12, id + ' SD'); near(r.pIC50.sem, ref.pSem, 1e-12, id + ' SEM');
    near(r.interval.lower, ref.lower, 1e-9 * ref.lower, id + ' lower'); near(r.interval.upper, ref.upper, 1e-9 * ref.upper, id + ' upper');
    near(r.pIC50.lower, ref.pLower, 1e-9, id + ' pIC50 lower'); near(r.pIC50.upper, ref.pUpper, 1e-9, id + ' pIC50 upper');
    noNaN(r);
  }
  const g = ic.acrossRuns([1, 2, 4], { unit: 'uM' });
  near(g.geometricMean, 2, 1e-12, 'worked check'); near(g.pIC50.mean, 5.69897, 5e-6, 'worked check pIC50'); near(g.pIC50.sd, 0.30103, 5e-6, 'worked check SD');
  // the same concentrations written in another unit give the same pIC50
  const m = ic.acrossRuns([1e-6, 2e-6, 4e-6], { unit: 'M' });
  near(m.pIC50.mean, g.pIC50.mean, 1e-12, 'unit'); near(m.pIC50.sd, g.pIC50.sd, 1e-12, 'unit SD'); near(m.geometricMean, 2e-6, 1e-18, 'unit geometric mean');
  // the micro sign is accepted for uM
  assert.equal(ic.acrossRuns([1, 2, 4], { unit: 'µM' }).pIC50.mean, g.pIC50.mean);
});

test('10.2 experimental units: a run is the unit; several values for one run are refused, unlabelled values carry a warning', () => {
  const ok = ic.acrossRuns([1, 2, 4], { unit: 'uM', runs: ['mon', 'tue', 'wed'] });
  assert.equal(ok.ok, true); assert.equal(ok.n, 3); assert.deepEqual(ok.warnings, []);
  const dup = ic.acrossRuns([1, 1.2, 2, 4], { unit: 'uM', runs: ['mon', 'mon', 'tue', 'wed'] });
  assert.equal(dup.ok, false); assert.equal(dup.analysis, 'ic50-across-runs'); assert.equal(dup.reason, 'several-values-per-run');
  assert.ok(ic.acrossRuns([1, 2, 4], { unit: 'uM' }).warnings.includes('assumes_each_value_is_a_separate_run'));
  const one = ic.acrossRuns([3], { unit: 'nM', runs: ['mon'] });
  assert.equal(one.ok, true); assert.equal(one.n, 1); assert.equal(one.pIC50.sd, null); assert.equal(one.interval, null); assert.ok(one.warnings.includes('one_run_no_spread')); noNaN(one);
});

test('10.2 bad input: a refusal in the common shape, never a throw, never NaN', () => {
  const refused = (r, analysis, reason) => { assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200)); assert.equal(r.analysis, analysis); assert.equal(r.reason, reason); noNaN(r); };
  const A = 'ic50-across-runs';
  refused(ic.acrossRuns(null, { unit: 'uM' }), A, 'bad-data');
  refused(ic.acrossRuns([], { unit: 'uM' }), A, 'too-few-values');
  refused(ic.acrossRuns([1, null, 4], { unit: 'uM' }), A, 'missing-values');
  refused(ic.acrossRuns([1, 'two', 4], { unit: 'uM' }), A, 'not-numeric');
  refused(ic.acrossRuns([1, 0, 4], { unit: 'uM' }), A, 'value-not-positive');
  refused(ic.acrossRuns([1, -2, 4], { unit: 'uM' }), A, 'value-not-positive');
  refused(ic.acrossRuns([1, 2, 4]), A, 'unit-needed');
  refused(ic.acrossRuns([1, 2, 4], { unit: 'ug/mL' }), A, 'unit-not-molar');
  refused(ic.acrossRuns([1, 2, 4], { unit: 'uM', runs: ['a', 'b'] }), A, 'bad-data');
  refused(ic.acrossRuns([1, 2, 4], { unit: 'uM', level: 2 }), A, 'bad-level');
  assert.equal(ic.acrossRuns([2, 2, 2], { unit: 'uM' }).pIC50.sd, 0); // equal runs: a spread of zero is a result
  for (const [fn, an] of [[ic.rules, 'ic50-rules'], [ic.relative, 'ic50-relative'], [ic.absolute, 'ic50-absolute']]) {
    refused(fn(null), an, 'not-a-dose-response-fit'); refused(fn({ status: 'failed', reason: 'x' }), an, 'not-a-dose-response-fit');
    refused(fn(nls.fit('MM', [0.5, 1, 2, 4, 8, 16], [1.9, 3.4, 5.1, 6.6, 8.1, 8.8])), an, 'not-a-dose-response-fit');
  }
  refused(ic.absolute(fitOf(C.full), { response: 'half' }), 'ic50-absolute', 'bad-option');
  refused(ic.absolute(fitOf(C.full), 7), 'ic50-absolute', 'bad-option');
});

// ---- added after review round 1 (REVIEW-10.2.md) ----
// A curve with b = 1, c = 0, d = 100, e = 1 and a small fixed wobble, three wells per dose: bends near 0.2137 and 4.6805.
const curveAt = doses => { const x = [], y = []; doses.forEach((d, i) => [-0.3, 0.1, 0.2].forEach((w, j) => { x.push(d); y.push(100 / (1 + d) + w * (((i + j) % 2) ? 1 : -1)); })); return { x, y }; };
const rulesAt = doses => { const f = fitOf(curveAt(doses)); return { f, r: ic.rules(f) }; };

test('10.2 review 1: the bend constant is 4.6805, and each rule turns exactly at two concentrations', () => {
  assert.equal(BEND_CONSTANT, 4.6805);
  const base = rulesAt([0.02, 0.1, 0.5, 1, 2, 10, 50]).r;
  near(base.bend.lower, 1 / 4.6805, 0.01, 'lower bend'); near(base.bend.upper, 4.6805, 0.2, 'upper bend');
  assert.deepEqual([base.relative.below, base.relative.above, base.relative.ok], [2, 2, true]);
  assert.deepEqual([rulesAt([0.1, 0.5, 1, 2, 10, 50]).r.relative.below, rulesAt([0.1, 0.5, 1, 2, 10, 50]).r.relative.ok], [1, false]);
  assert.deepEqual([rulesAt([0.02, 0.1, 0.5, 1, 2, 10]).r.relative.above, rulesAt([0.02, 0.1, 0.5, 1, 2, 10]).r.relative.ok], [1, false]);
  // a dose between the bends of k = 3.732 (0.268) and k = 4.6805 (0.2137) is not beyond the bend
  const mid = rulesAt([0.02, 0.24, 0.5, 1, 2, 10, 50]).r;
  assert.equal(mid.relative.below, 1); assert.equal(mid.relative.ok, false);
  // absolute rule: two predicted below 50 and two above
  const two = rulesAt([0.1, 0.5, 2, 10]);
  assert.deepEqual([two.r.absolute.above, two.r.absolute.below, two.r.absolute.ok], [2, 2, true]); assert.equal(ic.absolute(two.f).ok, true);
  const oneBelow = rulesAt([0.02, 0.1, 0.5, 2]);
  assert.deepEqual([oneBelow.r.absolute.below, oneBelow.r.absolute.ok], [1, false]); assert.equal(ic.absolute(oneBelow.f).reason, 'too-few-concentrations-each-side-of-response');
  const oneAbove = rulesAt([0.5, 2, 10, 50]);
  assert.deepEqual([oneAbove.r.absolute.above, oneAbove.r.absolute.ok], [1, false]); assert.equal(ic.absolute(oneAbove.f).reason, 'too-few-concentrations-each-side-of-response');
});

test('10.2 review 1: wells at dose zero are controls, not concentrations: every count is unchanged', () => {
  const d = curveAt([0.02, 0.1, 0.5, 0.8, 2, 10, 50]), z =  // no dose at the middle, where the predicted response would sit on 50
    { x: [0, 0, 0, ...d.x], y: [100.2, 99.9, 100.1, ...d.y] };
  const a = ic.rules(fitOf(d)), b = ic.rules(fitOf(z));
  assert.equal(b.concentrations, 7); assert.equal(b.tested.lowest, 0.02);
  assert.deepEqual([b.relative.below, b.relative.above, b.absolute.below, b.absolute.above], [a.relative.below, a.relative.above, a.absolute.below, a.absolute.above]);
});

test('10.2 review 2: three-parameter curve and plateaus fixed by the caller: absolute IC50 and SE match a reparametrised fit in R', () => {
  const P = R.reparam, chk = (got, ref, label) => {
    assert.equal(got.ok, true, label + ' ' + got.reason); assert.equal(got.df, ref.df);
    near(got.estimate, ref.estimate, 1e-6 * ref.estimate + 1e-5 * ref.se, label + ' estimate'); near(got.seLog, ref.seLog, 1e-5 * ref.seLog, label + ' SE (log)');
    near(got.interval.lower, ref.lower, 1e-5 * ref.lower, label + ' lower'); near(got.interval.upper, ref.upper, 1e-5 * ref.upper, label + ' upper');
  };
  const l3 = nls.fit('LL3', P.ll3.x, P.ll3.y); assert.equal(l3.status, 'ok', l3.reason);
  chk(ic.absolute(l3), P.ll3, 'LL3'); chk(ic.absolute(l3, { response: 80 }), P.ll3at80, 'LL3 at 80');
  const both = nls.fit('LL4', P.fixedBoth.x, P.fixedBoth.y, { fixed: { c: 0, d: 100 } }); assert.equal(both.status, 'ok', both.reason);
  chk(ic.absolute(both), P.fixedBoth, 'c and d fixed');
  const onlyC = nls.fit('LL4', P.fixedC.x, P.fixedC.y, { fixed: { c: 2 } }); assert.equal(onlyC.status, 'ok', onlyC.reason);
  chk(ic.absolute(onlyC), P.fixedC, 'c fixed');
  chk(ic.absolute(fitOf(C.full)), P.full, 'free, second R route');
  // the relative IC50 of a fit with fixed plateaus: refused with a reason that says where to go
  const rel = ic.relative(both);
  if (!rel.ok) { assert.equal(rel.reason, 'fixed-plateaus'); assert.equal(rel.use, 'absolute'); }
});

test('10.2 review 2 and 3: every unit gives its own pIC50; limits that leave the number range are refused, never Infinity or 0', () => {
  for (const [unit, p] of [['M', 0], ['mM', 3], ['uM', 6], ['µM', 6], ['μM', 6], ['nM', 9], ['pM', 12], ['fM', 15]]) {
    const r = ic.acrossRuns([1, 1], { unit }); assert.equal(r.ok, true); assert.equal(r.pIC50.mean, p, unit);
  }
  near(ic.acrossRuns([2.5, 2.5], { unit: 'pM' }).pIC50.mean, 12 - Math.log10(2.5), 1e-12, 'pM');
  for (const v of [[1e308, 1e308, 1.7e308], [1e-300, 1e300]]) {
    const r = ic.acrossRuns(v, { unit: 'M' });
    assert.equal(r.ok, false); assert.equal(r.reason, 'estimate-not-finite'); noNaN(r);
  }
});
