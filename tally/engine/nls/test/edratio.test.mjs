// nls.ed for LL5 against drc, nls.edRatio (relative potency) against drc EDcomp and own R refits,
// and p given as text. References: test/refs-edratio.json, made by test/make-edratio-refs.R
// (R 4.3.3, drc 4.0.0, jsonlite; simulated data, seed in the script).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, STATE } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const nls = createNls({ la, ...(await loadDist()) });
const refs = JSON.parse(readFileSync(here('./refs-edratio.json'), 'utf8')).cases;
const nlsRefs = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-nls.json'), 'utf8')).cases;
const rel = (got, ref) => Math.abs(got - ref) / Math.abs(ref);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got) && rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}

const c5 = nlsRefs.find(c => c.id === 'G3.ll5.edp.1');
const st5 = c5.inputs.starts.map(([b, c, d, e, f]) => ({ b, c, d, e, f }));
const f5 = nls.fit('LL5', c5.inputs.x, c5.inputs.y, { starts: st5 });

test('ed LL5 (G3.ll5.edp.1): ED10/50/90 against drc ED (estimates 1e-6; SE 3e-2, drc uses the observed Hessian)', () => {
  const r = refs['drc.ll5.ed'];
  close(f5.rss, r.rss, 1e-9, 'rss');
  r.p.forEach((p, k) => {
    const d = nls.ed(f5, p);
    assert.equal(d.status, 'ok', d.reason);
    assert.equal(d.countedFrom, 'd');
    close(d.estimate, r.ED[k], 1e-6, `ED${p}`);
    close(d.se, r['ED.se'][k], 3e-2, `ED${p}.se (drc, observed information)`);
    close(d.se, c5.expect[`ED${p}.se`], 1e-6, `ED${p}.se (R nls car::deltaMethod)`);
    assert.equal(d.profile.lo.state, STATE.VALUE); assert.equal(d.profile.hi.state, STATE.VALUE);
  });
});

test('ed LL5: decreasing slope (b < 0) counts p from c; ED_p(b < 0) = ED_(100-p) of the mirrored curve', () => {
  // y(x; -b, d, c) is the same curve as y(x; b, c, d) only for f = 1; for LL5 check the definition directly.
  const th = { b: -1.4, c: 4, d: 95, e: 3, f: 0.6 }, x = [0, 0.3, 0.6, 1, 2, 3, 5, 8, 13, 20, 40, 80];
  let s = 7;
  const y = x.flatMap(v => [1, 2].map(() => th.c + (th.d - th.c) / (1 + (v / th.e) ** th.b) ** th.f + ((s = (s * 69069 + 1) % 4294967296) / 4294967296 - 0.5)));
  const xx = x.flatMap(v => [v, v]);
  const f = nls.fit('LL5', xx, y, { starts: [th] });
  assert.equal(f.status, 'ok', f.reason);
  for (const p of [10, 50, 90]) {
    const d = nls.ed(f, p), q = f.estimates;
    assert.equal(d.countedFrom, 'c');
    const at = q.c + (q.d - q.c) / (1 + (d.estimate / q.e) ** q.b) ** q.f;
    close(at - q.c, (p / 100) * (q.d - q.c), 1e-8, `response at ED${p} is p% of the change from c`);
  }
});

const rc = refs['G3.edratio.ll4.1'];
const fa = nls.fit('LL4', rc.data.x, rc.data.yA), fb = nls.fit('LL4', rc.data.x, rc.data.yB);

for (const p of [50, 10]) test(`edRatio ED${p} (G3.edratio.ll4.1): estimate, SE and profile limits against drc EDcomp and own R refits`, () => {
  const r = nls.edRatio(fa, fb, p), d = rc.drc['ratio' + p], o = rc.own['ratio' + p];
  assert.equal(r.status, 'ok', r.reason);
  close(r.fit.rss, rc.drc.rss, 1e-9, 'joint rss (drc)');
  assert.equal(r.df, rc.drc.df);
  close(r.fit.rss, fa.rss + fb.rss, 1e-10, 'joint rss = sum of the separate fits');
  close(r.estimate, d.estimate, 5e-6, 'ratio (drc; its fit stops 1.2e-6 short)');
  close(r.estimate, o.estimate, 1e-7, 'ratio (R nls, tolerance 1e-7)');
  close(r.se, o.se, 1e-6, 'se (R nls, Gauss-Newton)');
  close(r.se, d.se, 2e-2, 'se (drc, observed information)');
  close(r.profile.lo.value, o.lo, 1e-8, 'profile lo (R refit and uniroot)');
  close(r.profile.hi.value, o.hi, 1e-8, 'profile hi (R refit and uniroot)');
  if (o['confint.lo'] != null) { close(r.profile.lo.value, o['confint.lo'], 5e-3, 'profile lo (MASS confint, spline)'); close(r.profile.hi.value, o['confint.hi'], 5e-3, 'profile hi (MASS confint, spline)'); }
  // the profile interval sits between drc's delta and Fieller limits here, on the Fieller side
  assert.ok(r.profile.lo.value > d['delta.lo'] && r.profile.hi.value > d['delta.hi']);
});

test('edRatio: swapping the curves gives 1/R with limits 1/hi and 1/lo', () => {
  const r = nls.edRatio(fa, fb, 50), s = nls.edRatio(fb, fa, 50);
  close(s.estimate, 1 / r.estimate, 1e-9, '1/R');
  close(s.profile.lo.value, 1 / r.profile.hi.value, 1e-7, 'lo = 1/hi');
  close(s.profile.hi.value, 1 / r.profile.lo.value, 1e-7, 'hi = 1/lo');
});

test('edRatio and ed: refusals', () => {
  assert.equal(nls.edRatio(fa, nls.fit('LL3', rc.data.x, rc.data.yB), 50).reason, 'differentModels');
  assert.equal(nls.edRatio(fa, nls.fit('LL4', rc.data.x, rc.data.yB, { fixed: { c: 0 } }), 50).reason, 'notAvailable');
  assert.equal(nls.edRatio(fa, { status: 'failed' }, 50).reason, 'noFit');
  for (const p of [0, 100, -5, NaN]) assert.equal(nls.edRatio(fa, fb, p).reason, 'notAvailable');
  for (const p of [0, 100, NaN]) assert.equal(nls.ed(fa, p).reason, 'notAvailable');
});

test('ed and edRatio: p given as text is a TypeError', () => {
  for (const p of ['50', '10', null, undefined, [50], { valueOf: () => 50 }]) {
    assert.throws(() => nls.ed(fa, p), TypeError);
    assert.throws(() => nls.edRatio(fa, fb, p), TypeError);
  }
});

test('edRatio: countedFrom of each curve; one weighted and one unweighted fit is refused', () => {
  const r = nls.edRatio(fa, fb, 50);
  assert.equal(r.countedFrom1, 'd'); assert.equal(r.countedFrom2, 'd');
  const fw = nls.fit('LL4', rc.data.x, rc.data.yB, { weights: rc.data.x.map(() => 2) });
  assert.equal(nls.edRatio(fa, fw, 50).reason, 'mixedWeights');
  assert.equal(nls.edRatio(fa, fb, 50).fit.validated, 'reference');
});
test('edRatio refuses a notIdentifiable fit', () => {
  const xs = [1, 2, 4, 8, 16, 32, 64], y = xs.map((v, i) => 100 / (1 + (v / 1e5) ** 0.8) + (i % 2 ? 1e-3 : -1e-3));
  const bad = nls.fit('LL4', xs, y, { fixed: { c: 0, d: 100 }, starts: [{ b: 0.8, e: 1e5 }] });   // runaway e
  assert.equal(bad.status, 'boundary');
  assert.equal(nls.edRatio(fa, bad, 50).reason, 'notIdentifiable'); assert.equal(nls.edRatio(bad, fa, 50).reason, 'notIdentifiable');
});
