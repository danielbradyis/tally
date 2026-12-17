// Power by simulation (plan step 6) against independent references: statsmodels power classes, SciPy's noncentral t
// and a NumPy simulation (test/make_power_refs.py writes fixtures/power-refs.json), at the group sizes of the checked
// table in "2026-11-11 Can and cannot show, ideal design (proposal).md". Agreement is asked within three Monte Carlo
// standard errors. Run from tally/: node --test tools/session-tester/test/power.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, PW, P } = load();
const REF = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures', 'power-refs.json'), 'utf8'));
const W = { subjects: 'animals', subject: 'animal', holder: 'holder', holders: 'holders' };
const base = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, kind: 'number' };
const two = ['side A', 'side B'], three = ['side A', 'side B', 'side C'], N = 4000, BASE = PW.baseSeed(20261111);
const num = { kind: 'number', typical: 10, sd: 1, seed: 1 };
// The tester's inputs for one reference case: [facts for choice.js, spec for dummy.js].
function build(c) {
  if (c.design === 'two') return [{}, { ...num, sides: two, effects: [0, c.d], sizes: [c.n, c.n] }];
  if (c.design === 'paired') return [{ cross: 'both' }, { ...num, cross: true, sides: two, effects: [0, c.d], sizes: [c.n], rho: 0.5 }];
  if (c.design === 'three') { const s = c.effects ? c.effects[2] : c.f * Math.sqrt(6); return [{ amounts: 'amounts' }, { ...num, sides: three, effects: [0, s / 2, s], sizes: [c.n, c.n, c.n] }]; }
  if (c.design === 'holders') return [{ holders: { shared: true, perSide: c.H, per: c.m } }, { ...num, sides: two, effects: [0, c.d], holders: [c.H, c.H], per: c.m, icc: c.icc }];
  if (c.design === 'ancova') return [{ when: 'startend' }, { ...num, start: true, sides: two, effects: [0, c.d], sizes: [c.n, c.n], rho: c.rho }];
  // C32: sex allowed for (a share of the variation lies between the sexes); 'sex-ignored' is the same data through Welch's t test
  if (c.design === 'additive') return [{ sexQ: 'allow' }, { ...num, sides: two, effects: [0, c.d], sizes: [c.n, c.n], sexes: true, sexShare: c.share }];
  if (c.design === 'sex-ignored') return [{}, { ...num, sides: two, effects: [0, c.d], sizes: [c.n, c.n], sexes: true, sexShare: c.share }];
  if (c.design === 'additive-start') return [{ sexQ: 'allow', when: 'startend' }, { ...num, start: true, sides: two, effects: [0, c.d], sizes: [c.n, c.n], rho: c.rho, sexes: true, sexShare: c.share }];
  if (c.design === 'additive-holders') return [{ sexQ: 'allow', sexApart: true, holders: { shared: true, perSide: c.H, per: c.m } }, { ...num, sides: two, effects: [0, c.d], holders: [c.H, c.H], per: c.m, icc: c.icc, sexes: true, sexesApart: true, sexShare: c.share }];
  throw new Error(c.design);
}
const WANT = { two: 'welch', paired: 'xover', three: 'welchanova', holders: 'welch', ancova: 'ancova', additive: 'additive', 'additive-start': 'additive', 'additive-holders': 'additive', 'sex-ignored': 'welch' };
function sim(c, mult = 1) {
  const [facts, spec] = build(c), ch = C.choose({ ...base, ...facts });
  // three sides: these references are for the test across all sides; the follow-up comparisons that now decide the
  // power are checked in family.test.mjs, so here the follow-up is set aside (11 November 2026)
  if (c.design === 'three') ch.follow = null;
  assert.equal(ch.id, WANT[c.design]); if (c.design === 'holders' || c.design === 'additive-holders') assert.equal(ch.summary, 'mean');
  return PW.share({ ...spec, effects: spec.effects.map(e => e * mult) }, spec.sides, ch, 'second', N, BASE);
}
const pc = x => (100 * x).toFixed(1);

for (const c of REF.cases) {
  const tag = `${c.design} ${JSON.stringify({ d: c.d, f: c.f, n: c.n, H: c.H, m: c.m, icc: c.icc })}`;
  test(`power, ${tag}: ${c.how}`, () => {
    const r = sim(c);
    // Welch's ANOVA loses a little against the classical F test at these sizes: 1.5 points are allowed for that.
    const tol = 3 * r.se + (c.design === 'three' ? 0.015 : 0);
    assert.ok(Math.abs(r.power - c.ref) <= tol, `Tally ${pc(r.power)}%, reference ${pc(c.ref)}%, allowed ${pc(tol)} points`);
    assert.equal(r.failed, 0);
    // The checked group-size table: this size reaches the power the table names.
    assert.ok(r.power >= c.table / 100 - 3 * r.se, `the table says ${c.table}%, Tally ${pc(r.power)}%`);
    console.log(`  ${tag}: Tally ${pc(r.power)}%, reference ${pc(c.ref)}% (SE ${pc(r.se)})`);
  });
}
for (const s of REF.sims) {
  test(`power and false-alarm rate, ${s.design}: an independent NumPy simulation of the same test`, () => {
    const r = sim(s), z = sim(s, 0), se = (a, b, n) => Math.sqrt(a * (1 - a) / N + b * (1 - b) / n);
    assert.ok(Math.abs(r.power - s.power) <= 3 * se(r.power, s.power, s.runs), `power: Tally ${pc(r.power)}%, NumPy ${pc(s.power)}%`);
    assert.ok(Math.abs(z.power - s.null) <= 3 * se(z.power, s.null, s.runs), `null: Tally ${pc(z.power)}%, NumPy ${pc(s.null)}%`);
    if (s.design === 'sex-ignored') { const a = sim({ ...s, design: 'additive' }); assert.ok(a.power > r.power + 0.03, `allowing for sex must find more: ${pc(a.power)}% against ${pc(r.power)}%`); assert.ok(z.power < 0.05, 'ignoring a balanced sex makes the test too cautious (Kahan and Morris 2012)'); }
    assert.ok(z.power <= 0.05 + 3 * z.se, `false-alarm rate ${pc(z.power)}% is above 5% by more than the Monte Carlo error`);
    console.log(`  ${s.design}: power Tally ${pc(r.power)}%, NumPy ${pc(s.power)}%; null Tally ${pc(z.power)}%, NumPy ${pc(s.null)}%`);
  });
}

const planOf = (facts, spec, more = {}) => { const ch = C.choose({ ...base, ...facts }); return PW.plan({ spec, sides: spec.sides, choice: ch, f2: 'second', analysisOk: true, illustrative: false, icc: [0.05, 0.5], rho: [0.2, 0.9], sims: 1000, ...more }); };
test('the whole plan, two sides of 14: the curve, the ranges, the null run and the 80% sensitivity', () => {
  const r = PW.run(planOf({}, { ...num, sides: two, effects: [0, 1.1], sizes: [14, 14] }));
  assert.ok(r.ok); assert.equal(r.sims, 1000); assert.equal(r.fault, null);
  assert.deepEqual(r.curve.map(c => c.mult), PW.CURVE);
  r.curve.forEach((c, i) => { if (i) assert.ok(c.power >= r.curve[i - 1].power, 'the curve never falls'); });
  assert.ok(r.sdRange.low.power > r.main.power && r.main.power > r.sdRange.high.power);
  assert.equal(r.sdRange.low.at, 0.75); assert.equal(r.sdRange.high.at, 1.5);
  assert.equal(r.iccRange, null); assert.equal(r.rhoRange, null);
  assert.ok(r.nullRun.power <= 0.05 + 3 * r.nullRun.se);
  // SciPy's noncentral t (the formula of engine.js detectable()): 1.100 SDs at 14 a side.
  const ref = REF.delta80.find(x => x.n === 14).ref;
  assert.ok(Math.abs(r.delta80.value - ref) / ref < 0.05, `80% sensitivity: Tally ${r.delta80.value}, SciPy ${ref}`);
  assert.ok(Math.abs(r.main.se - Math.sqrt(r.main.power * (1 - r.main.power) / 1000)) < 1e-12);
  assert.notEqual(r.seed, r.datasetSeed); assert.match(r.generator, /sfc32-v2/);
  console.log(`  80% sensitivity at 14 a side: Tally ${r.delta80.value.toFixed(3)}, SciPy ${ref.toFixed(3)}`);
});
test('holders: the share between holders is varied; a start reading: the link between readings is varied', () => {
  const h = PW.run(planOf({ holders: { shared: true, perSide: 8, per: 4 } }, { ...num, sides: two, effects: [0, 1], holders: [8, 8], per: 4, icc: 0.2 }, { sims: 300 }));
  assert.ok(h.iccRange.low.power > h.main.power && h.main.power > h.iccRange.high.power); assert.equal(h.iccRange.low.at, 0.05); assert.equal(h.iccRange.high.at, 0.5);
  assert.equal(h.rhoRange, null); assert.equal(h.icc, 0.2);
  const r = PW.run(planOf({ when: 'startend' }, { ...num, start: true, sides: two, effects: [0, 0.8], sizes: [12, 12], rho: 0.5 }, { sims: 300 }));
  assert.ok(r.rhoRange.high.power > r.main.power && r.main.power > r.rhoRange.low.power); assert.equal(r.rhoRange.low.at, 0.2); assert.equal(r.rhoRange.high.at, 0.9);
  assert.equal(r.iccRange, null); assert.equal(r.rho, 0.5);
});
test('the same plan gives the same figures; slices give what one run gives', () => {
  const mk = () => planOf({ cross: 'both' }, { ...num, cross: true, sides: two, effects: [0, 0.8], sizes: [12], rho: 0.5 }, { sims: 200 });
  const a = PW.run(mk()), j = PW.job(mk()); let n = 0;
  while (!j.step(5)) { n++; assert.ok(j.progress() < 1); }
  assert.ok(n > 1, 'the work was cut into slices'); assert.equal(j.progress(), 1);
  assert.deepEqual(JSON.parse(JSON.stringify(j.result())), JSON.parse(JSON.stringify(a)));
});
test('80% not reached by twice the smallest difference: the curve goes further; never reached: said so', () => {
  const r = PW.run(planOf({}, { ...num, sides: two, effects: [0, 0.3], sizes: [8, 8] }, { sims: 300 }));
  assert.ok(r.curve.length > 7); assert.ok(r.delta80.value > 0.6);
  const far = PW.run(planOf({}, { ...num, sides: two, effects: [0, 0.01], sizes: [4, 4] }, { sims: 200 }));
  assert.equal(far.delta80.value, null); assert.ok(far.delta80.above > 0);
});
test('a power of 100% or 0% is a fault in the plan', () => {
  assert.equal(PW.run(planOf({}, { ...num, sides: two, effects: [0, 20], sizes: [20, 20] }, { sims: 200 })).fault, 'all');
});
test('every made-up study fails: the fault says the test could not run (review fix, 11 November 2026)', () => {
  const pl = PW.plan({ spec: { ...num, sides: two, effects: [0, 1], sizes: [10, 10] }, sides: two, choice: { id: 'no-such-test' }, analysisOk: true, illustrative: false, sims: 50 });
  const r = PW.run(pl); assert.ok(r.ok); assert.equal(r.main.failed, 50); assert.equal(r.fault, 'norun');
});
test('no power statement: illustrative numbers, no test, one side, a category', () => {
  const spec = { ...num, sides: two, effects: [0, 1], sizes: [10, 10] };
  assert.match(planOf({}, spec, { illustrative: true }).why, /illustrative/);
  assert.match(planOf({}, spec, { analysisOk: false }).why, /no test/);
  assert.match(planOf({}, { ...spec, sides: ['all'], effects: [0], sizes: [10] }).why, /one side/);
  assert.match(planOf({ kind: 'category' }, { ...spec, kind: 'category', effects: [0, 0] }).why, /smallest difference/);
  assert.equal(PW.run(planOf({}, spec, { illustrative: true })).ok, false);
});
test('a slow test: the first studies are timed and the number of studies is cut, and said', () => {
  // A made-up clock that moves 3 thousandths of a second each time it is read (once per made-up study), so the
  // result does not depend on this computer: 13 figures (with the period figure of job J) and one spare, 42 thousandths per study of each.
  const clock = () => { let t = 0; return () => (t += 3); };
  const mk = budgetMs => PW.run(planOf({ cross: 'both' }, { ...num, cross: true, sides: two, effects: [0, 0.8], sizes: [12], rho: 0.5 }, { sims: 0, budgetMs, now: clock() }));
  const all = mk(60000); assert.ok(all.ok && !all.capped && !all.trimmed && all.sims === 1000);
  const cut = mk(10000); assert.ok(cut.ok && cut.capped && !cut.trimmed && cut.sims === 200, `sims ${cut.sims}`);
  assert.ok(Math.abs(cut.maxSe - 0.5 / Math.sqrt(200)) < 1e-12); assert.ok(cut.rhoRange && cut.sdRange);
  const trimmed = mk(1500); assert.ok(trimmed.ok && trimmed.capped && trimmed.trimmed && trimmed.sims === 100 && !trimmed.sdRange && !trimmed.rhoRange && trimmed.curve.length >= 7);
  const no = mk(100); assert.equal(no.ok, false); assert.match(no.why, /too long/);
});
test('C32: the plan varies how much sex matters (none, and twice the default), and says the share used', () => {
  const spec = { ...num, sides: two, effects: [0, 0.9], sizes: [14, 14], sexes: true, sexShare: 0.2 };
  const r = PW.run(planOf({ sexQ: 'allow' }, spec, { sims: 400 }));
  assert.ok(r.ok); assert.equal(r.fx, 0.2); assert.equal(r.fxRange.low.at, 0); assert.ok(Math.abs(r.fxRange.high.at - 0.4) < 1e-12);
  assert.ok(r.fxRange.low.power < r.main.power && r.main.power < r.fxRange.high.power, 'the more of the spread sex explains, the less is left to hide the effect');
  assert.ok(r.nullRun.power <= 0.05 + 3 * r.nullRun.se);
  const none = PW.run(planOf({}, { ...num, sides: two, effects: [0, 0.9], sizes: [14, 14] }, { sims: 100 })); assert.equal(none.fx, null); assert.equal(none.fxRange, null);
  // both sexes inside every holder, in equal numbers: sex is averaged inside the holder's value, and changes nothing but the spread left
  const h = PW.run(planOf({ sexQ: 'allow', holders: { shared: true, perSide: 8, per: 4 } }, { ...num, sides: two, effects: [0, 1], holders: [8, 8], per: 4, icc: 0.2, sexes: true, sexShare: 0.2 }, { sims: 300 }));
  assert.ok(h.ok); assert.equal(h.fx, 0.2); assert.ok(h.main.failed === 0);
});
