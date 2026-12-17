// A binding bound ends as status 'boundary', reason 'atBound', atBound: [{ parameter, side, bound }]
// (decision of 19 November 2026, QUESTIONS.md, "NLS binding bound"). References: test/refs-bound.json,
// made by test/make-bound-refs.R (R 4.3.3: estimates from nls port with the bound, SEs from nls with
// the parameter held at the bound; Puromycin as in G3.puromycin.profile.1, LL4 simulated).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const nls = createNls({ la, ...(await loadDist()) });
const refs = JSON.parse(readFileSync(here('./refs-bound.json'), 'utf8')).cases;
const rel = (got, ref) => Math.abs(got - ref) / Math.abs(ref);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got) && rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}
const pur = { conc: [0.02, 0.02, 0.06, 0.06, 0.11, 0.11, 0.22, 0.22, 0.56, 0.56, 1.1, 1.1], rate: [61.5, 48, 115.5, 114.3, 132.4, 140.5, 159.4, 162.1, 193.7, 194.9, 208.3, 205] };
const opts = {
  'MM.Vm.upper200': { bounds: { Vm: { upper: 200 } } },                                     // self-starts lie above the bound
  'MM.K.upper0.03': { bounds: { K: { upper: 0.03 } }, starts: [{ Vm: 200, K: 0.02 }] },
  'MM.K.lower0.1': { bounds: { K: { lower: 0.1 } } },
  'LL4.c.lower10': { bounds: { b: { lower: 0 }, c: { lower: 10 } } },   // b > 0 says c is the lower asymptote (see the last test)
};

for (const r of refs) test(`atBound ${r.id}: estimates and RSS against R nls port, SEs against R with ${r.held} held (1e-6)`, () => {
  const [x, y] = r.model === 'MM' ? [pur.conc, pur.rate] : [r.x, r.y];
  const f = nls.fit(r.model, x, y, opts[r.id]);
  assert.equal(f.status, 'boundary', f.reason); assert.equal(f.reason, 'atBound'); assert.equal(f.validated, 'selfOnly');
  assert.equal(f.atBound.length, 1, JSON.stringify(f.atBound)); assert.equal(f.atBound[0].parameter, r.held); assert.equal(f.atBound[0].bound, r.bound);
  assert.equal(f.estimates[r.held], r.bound);                       // exactly on the bound, not hugging it
  for (const [k, v] of Object.entries(r.estimates)) close(f.estimates[k], v, 1e-6, k);
  close(f.rss, r.rssHeld, 1e-9, 'rss'); close(f.rss, r.rss, 1e-9, 'rss (port)');
  assert.equal(f.df, r.df); assert.ok(!Object.hasOwn(f.se, r.held), 'no SE for the bounded parameter');
  for (const [k, v] of Object.entries(r.se)) close(f.se[k === 'cc' ? 'c' : k], v, 1e-6, `se ${k}`);
  assert.deepEqual(f.fixed, {});
  // ed, profile and edRatio refuse it with the same reason
  if (r.model === 'LL4') {
    assert.equal(nls.ed(f, 50).reason, 'atBound');
    assert.equal(nls.edRatio(f, f, 50).reason, 'atBound');
  }
  assert.equal(nls.profile(f, Object.keys(f.se)[0]).lo.state, 'notComputed');
});

test('LL4 free fit is c 2.51 (R nls): the bound c >= 10 binds; a slack bound c >= 0 leaves an ok fit equal to the free one', () => {
  const r = refs.find(z => z.id === 'LL4.c.lower10');
  const free = nls.fit('LL4', r.x, r.y);
  assert.equal(free.status, 'ok');
  for (const [k, v] of Object.entries(r.free)) close(free.estimates[k], v, 1e-6, `free ${k}`);
  const slack = nls.fit('LL4', r.x, r.y, { bounds: { c: { lower: 0 } } });
  assert.equal(slack.status, 'ok'); assert.equal(slack.atBound, undefined); close(slack.rss, free.rss, 1e-12, 'rss');
});

test('a bound just beyond the estimate (within the 1e-4 test distance) is slack: the Kuhn-Tucker check keeps the fit ok', () => {
  const free = nls.fit('MM', pur.conc, pur.rate);
  const K = free.estimates.K;
  for (const b of [{ K: { upper: K + 5e-5 } }, { K: { lower: K - 5e-5 } }]) {
    const f = nls.fit('MM', pur.conc, pur.rate, { bounds: b });
    assert.equal(f.status, 'ok', JSON.stringify(b)); close(f.estimates.K, K, 1e-6, 'K');
  }
});

test('two bounds bind at once; a user start outside a bound still fails with startOutsideBounds', () => {
  const f = nls.fit('MM', pur.conc, pur.rate, { bounds: { Vm: { upper: 150 }, K: { lower: 0.05 } } });
  assert.equal(f.reason, 'atBound');
  assert.deepEqual(f.atBound.map(a => a.parameter).sort(), ['K', 'Vm']);
  assert.equal(f.estimates.Vm, 150); assert.equal(f.estimates.K, 0.05);
  // RSS at the corner computed directly
  let S = 0; pur.conc.forEach((c, i) => { S += (pur.rate[i] - 150 * c / (0.05 + c)) ** 2; });
  close(f.rss, S, 1e-12, 'rss at the corner');
  assert.equal(nls.fit('MM', pur.conc, pur.rate, { starts: [{ Vm: 500, K: 0.1 }], bounds: { Vm: { upper: 200 } } }).reason, 'startOutsideBounds');
});

test('LL4: a bound on c alone holds in both slope forms (c is the upper asymptote when b < 0), so c >= 10 is met by the mirror fit', () => {
  const r = refs.find(z => z.id === 'LL4.c.lower10');
  const f = nls.fit('LL4', r.x, r.y, { bounds: { c: { lower: 10 } } });
  assert.equal(f.status, 'ok'); assert.ok(f.estimates.b < 0 && f.estimates.c > 10);
  close(f.estimates.c, r.free.d, 1e-6, 'c of the mirror = d of the free fit'); close(f.estimates.d, r.free.c, 1e-5, 'd of the mirror = c of the free fit');
});

test('review round 1: a range narrower than the test distance takes the nearer side; a non-converged run is not called atBound', () => {
  const free = nls.fit('MM', pur.conc, pur.rate);
  for (const [b, nm] of [[{ K: { lower: 0.0641, upper: 0.064105 } }, 'K'], [{ Vm: { lower: 199.999, upper: 200.001 } }, 'Vm']]) {
    const f = nls.fit('MM', pur.conc, pur.rate, { bounds: b });
    const want = free.estimates[nm] < b[nm].lower ? 'lower' : 'upper';
    assert.equal(f.reason, 'atBound', JSON.stringify(b)); assert.equal(f.atBound[0].side, want); assert.equal(f.estimates[nm], b[nm][want]);
    assert.ok(!Object.hasOwn(f.se, nm));
  }
  const g = nls.fit('MM', pur.conc, pur.rate, { bounds: { Vm: { upper: 200 } }, control: { maxIter: 1 } });
  assert.equal(g.status, 'failed'); assert.notEqual(g.reason, 'atBoundRefitFailed');
});
