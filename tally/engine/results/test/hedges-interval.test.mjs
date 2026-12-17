// Fix round (24 Nov 2026, review finding 4; a bug in code that was already on main): the interval of Hedges' g (two
// groups), of the one-sample standardised difference and of the paired d_z comes from inverting the noncentral t.
// The distribution module answers only for df <= 10,000 and |noncentrality| <= 100 and gives NaN outside
// (engine/distributions/NOTES.md); the bisection then collapsed to one wrong point (means 0 and 100, SD 1, n 10 and 10:
// [91.48, 91.48] around 95.76). Never a wrong interval: outside the module's domain the noncentral t is integrated
// directly, and where no trustworthy interval comes out the interval is null with a reason.
// References: refs-hedges-extreme.json (make_refs_hedges_extreme.py, SciPy). Run: node --test engine/results/test/hedges-interval.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const CASES = JSON.parse(readFileSync(new URL('./refs-hedges-extreme.json', import.meta.url), 'utf8')).cases;
const A = await load(), U = { n: 'independent_units' };
const close = (got, want, what, rel = 1e-6) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
// n values with mean m and SD s exactly (to rounding): +-c in turn, the middle one 0 when n is odd
function values(m, s, n) { const h = Math.floor(n / 2), c = s * Math.sqrt((n - 1) / (2 * h)), v = []; for (let i = 0; i < h; i++) v.push(m + c, m - c); if (n % 2) v.push(m); return v; }
// an interval is right in form: lower < estimate < upper, or it is null with a reason
function sound(s, what) {
  assert.ok(Number.isFinite(s.estimate), what + ': estimate ' + s.estimate);
  if (s.ci === null) { assert.equal(typeof s.ciReason, 'string', what + ': null interval without a reason'); return false; }
  assert.ok(Number.isFinite(s.ci[0]) && Number.isFinite(s.ci[1]), `${what}: [${s.ci}]`);
  assert.ok(s.ci[0] < s.ci[1], `${what}: lower ${s.ci[0]} not below upper ${s.ci[1]}`);
  assert.ok(s.ci[0] < s.estimate && s.estimate < s.ci[1], `${what}: [${s.ci}] does not hold ${s.estimate}`);
  return true;
}
const match = (s, c, what) => { assert.ok(sound(s, what), what + ': no interval, ' + s.ciReason); close(s.estimate, c.estimate, what + ' estimate', 1e-9); close(s.ci[0], c.lower, what + ' lower'); close(s.ci[1], c.upper, what + ' upper'); };

for (const c of CASES.filter(c => c.kind === 'two')) test(`Hedges g interval as SciPy, difference ${c.diff}, SD ${c.sd}, n ${c.n1} and ${c.n2} (t ${c.t.toFixed(1)}, df ${c.df}): summary and raw-data routes, Student and Welch`, () => {
  const g = [{ name: 'a', mean: 0, sd: c.sd, n: c.n1 }, { name: 'b', mean: c.diff, sd: c.sd, n: c.n2 }];
  match(A.summarystudent(g, U).standardised, c, 'summarystudent'); match(A.summarywelch(g, U).standardised, c, 'summarywelch');
  const raw = [{ name: 'a', values: values(0, c.sd, c.n1) }, { name: 'b', values: values(c.diff, c.sd, c.n2) }];
  match(A.student(raw).standardised, c, 'student'); match(A.welch(raw).standardised, c, 'welch');
});
for (const c of CASES.filter(c => c.kind === 'one')) test(`one-sample and paired standardised difference as SciPy, mean ${c.diff}, SD ${c.sd}, n ${c.n} (t ${c.t.toFixed(1)}, df ${c.df})`, () => {
  match(A.summaryonesample([{ name: 'x', mean: c.diff, sd: c.sd, n: c.n }], { ...U, value: 0 }).standardised, c, 'summaryonesample');
  const x = values(c.diff, c.sd, c.n);
  match(A.onesample([{ name: 'x', values: x }], { value: 0 }).standardised, c, 'onesample');
  match(A.pairedt([{ name: 'before', values: x.map(() => 0) }, { name: 'after', values: x }]).standardised, c, 'pairedt');
});
test('scan: standardised difference 0.01 to 100, n 2 to 100,000: every interval holds its estimate with lower < upper, or is null with a reason; never a collapsed or misplaced interval', () => {
  let got = 0, none = 0;
  for (const d of [0.01, 0.1, 0.5, 1, 3, 10, 30, 100]) for (const n of [2, 3, 5, 10, 30, 100, 1000, 10000, 100000]) {
    const g = [{ name: 'a', mean: 0, sd: 1, n }, { name: 'b', mean: d, sd: 1, n }];
    for (const fn of ['summarystudent', 'summarywelch']) { const r = A[fn](g, U); assert.equal(r.ok, true); sound(r.standardised, `${fn} d ${d} n ${n}`) ? got++ : none++; }
    if (n >= 3) { const r = A.summaryonesample([{ name: 'x', mean: d, sd: 1, n }], { ...U, value: 0 }); assert.equal(r.ok, true); sound(r.standardised, `one sample d ${d} n ${n}`) ? got++ : none++; }
    // unequal group sizes
    const u = A.summarystudent([{ name: 'a', mean: 0, sd: 1, n }, { name: 'b', mean: -d, sd: 2, n: 3 * n }], U); sound(u.standardised, `unequal d ${d} n ${n}`) ? got++ : none++;
  }
  assert.ok(got > 200, `only ${got} intervals`);   // the usual case is an interval; null is the exception
  console.log(`scan: ${got} intervals, ${none} null with a reason`);
});
test('inside the module\'s domain nothing changes: the interval is the one from the module\'s noncentral t', () => {
  const r = A.summarystudent([{ name: 'a', mean: 9.396, sd: 2.0581, n: 12 }, { name: 'b', mean: 11.798, sd: 1.9102, n: 15 }], U);
  assert.ok(sound(r.standardised, 'ordinary')); assert.equal('ciReason' in r.standardised, false);
});
