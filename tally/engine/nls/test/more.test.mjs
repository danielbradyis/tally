// Fieller limits of the ED ratio, shared parameters with the F test of sharing, the residual bootstrap,
// the row 10.23 diagnostics, and the bound path where a failed run against a bound beats a converged
// interior minimum. References: test/refs-more.json, made by test/make-more-refs.R (R 4.3.3, base nls,
// numDeriv, jsonlite; simulated data, seeds in the script) and test/refs-edratio.json (drc 4.0.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, STATE } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';
import { rng } from '../more.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const nls = createNls({ la, ...(await loadDist()) });
const refs = JSON.parse(readFileSync(here('./refs-more.json'), 'utf8')).cases;
const er = JSON.parse(readFileSync(here('./refs-edratio.json'), 'utf8')).cases['G3.edratio.ll4.1'];
const nlsRefs = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-nls.json'), 'utf8')).cases;
const rel = (got, ref) => Math.abs(got - ref) / Math.abs(ref);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got) && rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}
const X = er.data.x, fa = nls.fit('LL4', X, er.data.yA), fb = nls.fit('LL4', X, er.data.yB);

// ---- Fieller
for (const p of [50, 10]) test(`edRatio ED${p} Fieller limits: own R (uniroot, (ED1, ED2) parametrisation) 1e-7; drc EDcomp 'fieller' 1e-2`, () => {
  const r = nls.edRatio(fa, fb, p), o = refs['fieller.ll4']['ratio' + p], d = er.drc['ratio' + p];
  assert.equal(r.status, 'ok');
  assert.equal(r.fieller.lo.state, STATE.VALUE);
  close(r.fieller.lo.value, o.lo, 1e-7, 'lo'); close(r.fieller.hi.value, o.hi, 1e-7, 'hi'); close(r.fieller.g, o.g, 1e-6, 'g');
  // drc uses the observed-Hessian covariance (ED10 SE 4e-2 away), so its limits differ slightly
  close(r.fieller.lo.value, d['fieller.lo'], 1e-2, 'drc lo'); close(r.fieller.hi.value, d['fieller.hi'], 1e-2, 'drc hi');
  // Fieller limits are not symmetric about R: hi - R > R - lo
  assert.ok(r.fieller.hi.value - r.estimate > r.estimate - r.fieller.lo.value);
});
test('edRatio Fieller: swapping the curves gives 1/hi and 1/lo; g >= 1 gives open limits', () => {
  const r = nls.edRatio(fa, fb, 50), s = nls.edRatio(fb, fa, 50);
  close(s.fieller.lo.value, 1 / r.fieller.hi.value, 1e-6, 'swap lo'); close(s.fieller.hi.value, 1 / r.fieller.lo.value, 1e-6, 'swap hi');
  // ED2 poorly determined (the curve falls only 14% over the doses): g = 105, the Fieller set is unbounded
  const xs = [0, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4], ys = [100, 99, 99.5, 97, 96, 93, 90, 86];
  const w = nls.edRatio(fa, nls.fit('LL4', xs, ys), 50);
  assert.equal(w.status, 'ok'); assert.ok(w.fieller.g >= 1);
  assert.deepEqual([w.fieller.lo.state, w.fieller.hi.state], [STATE.OPEN, STATE.OPEN]);
});

// ---- Shared parameters
for (const pair of ['AB', 'AC']) for (const [key, sh] of [['b', ['b']], ['bcd', ['b', 'c', 'd']]]) {
  test(`fitShared LL4 ${pair}, shared ${sh.join(',')}: estimates, SEs, RSS and F test against R nls + anova`, () => {
    const s = refs['shared.ll4'][pair], r = s[key];
    const f = nls.fitShared('LL4', [{ x: X, y: s.y1 }, { x: X, y: s.y2 }], { shared: sh });
    assert.equal(f.status, 'ok', f.reason);
    close(f.rss, r.rss, 1e-9, 'rss'); assert.equal(f.df, r.df);
    for (const [k, v] of Object.entries(r.estimates)) {
      const nm = /\d$/.test(k) ? `${k.slice(0, -1)}.${k.slice(-1)}` : k;   // R c1 -> c.1
      assert.ok(Math.abs(f.estimates[nm] - v) <= 1e-6 * Math.max(Math.abs(v), 1), `estimate ${nm}: ${f.estimates[nm]} vs ${v}`);   // c near 0: absolute below 1
      close(f.se[nm], r.se[k], 1e-5, `se ${nm}`);
    }
    close(f.test.rssSeparate, s.separate.rss, 1e-9, 'separate rss'); assert.equal(f.test.dfSeparate, s.separate.df);
    assert.equal(f.test.df1, r.df1); close(f.test.F, r.F, 1e-6, 'F'); close(f.test.p, r.p, 1e-6, 'p');
    // profile works on the joint fit
    const pr = nls.profile(f, 'b');
    assert.equal(pr.lo.state, STATE.VALUE); assert.ok(pr.lo.value < f.estimates.b && f.estimates.b < pr.hi.value);
  });
}
test('fitShared: sharing is kept for the parallel pair (p > 0.5) and rejected for different slopes (p < 1e-6)', () => {
  assert.ok(refs['shared.ll4'].AB.b.p > 0.5 && refs['shared.ll4'].AC.b.p < 1e-6);
});
test('fitShared: refusals', () => {
  const g = [{ x: X, y: er.data.yA }, { x: X, y: er.data.yB }];
  assert.equal(nls.fitShared('LL4', g, { shared: ['q'] }).reason, 'badShared');
  assert.equal(nls.fitShared('LL4', g, { shared: [] }).reason, 'badShared');
  assert.equal(nls.fitShared('LL4', g, { shared: ['b', 'b'] }).reason, 'badShared');
  assert.equal(nls.fitShared('LL4', [g[0]], { shared: ['b'] }).reason, 'badGroups');
  assert.equal(nls.fitShared('NOPE', g, { shared: ['b'] }).reason, 'unknownModel');
  assert.equal(nls.fitShared('LL4', [g[0], { ...g[1], weights: X.map(() => 1) }], { shared: ['b'] }).reason, 'mixedWeights');
  const bad = nls.fitShared('LL4', [g[0], { x: [1, 2], y: [1, 2] }], { shared: ['b'] });
  assert.equal(bad.reason, 'groupFitFailed'); assert.equal(bad.group, 2);
  assert.equal(nls.fitShared('LL4', g, 'x').reason, 'badOptions');
});

// ---- Residual bootstrap
const bm = refs['boot.mm'], fm = nls.fit('MM', bm.x, bm.y);
test('bootstrap MM on R\'s index matrix: SE, mean and percentile limits equal the base-R loop (1e-6)', () => {
  close(fm.estimates.Vm, bm.estimates.Vm, 1e-7, 'Vm'); close(fm.se.K, bm.se.K, 1e-6, 'se K');
  const b = nls.bootstrap(fm, { indices: bm.indices });
  assert.equal(b.status, 'ok'); assert.equal(b.used, bm.B); assert.equal(b.failedCount, 0);
  for (const k of ['Vm', 'K']) {
    close(b.se[k], bm['boot.se'][k], 1e-6, `boot se ${k}`); close(b.mean[k], bm['boot.mean'][k], 1e-7, `boot mean ${k}`);
    close(b.percentile[k].lo, bm['pct.lo'][k], 1e-7, `pct lo ${k}`); close(b.percentile[k].hi, bm['pct.hi'][k], 1e-7, `pct hi ${k}`);
  }
});
test('bootstrap, weighted (w = 1/y^2, proportional-error data) on R\'s index matrix: SE and percentile limits equal the base-R loop (1e-6)', () => {
  const r = refs['boot.mm.weighted'], f = nls.fit('MM', bm.x, r.y, { weights: r.w });
  const b = nls.bootstrap(f, { indices: r.indices });
  assert.equal(b.status, 'ok'); assert.equal(b.failedCount, 0);
  for (const k of ['Vm', 'K']) {
    close(b.se[k], r['boot.se'][k], 1e-6, `boot se ${k}`);
    close(b.percentile[k].lo, r['pct.lo'][k], 1e-6, `pct lo ${k}`); close(b.percentile[k].hi, r['pct.hi'][k], 1e-6, `pct hi ${k}`);   // R nls (tol 1e-7) stops 3e-7 short on weighted refits
  }
});
test('bootstrap: same seed same answer, other seed close; refusals', () => {
  const a = nls.bootstrap(fm, { seed: 11, B: 199 }), b = nls.bootstrap(fm, { seed: 11, B: 199 }), c = nls.bootstrap(fm, { seed: 12, B: 199 });
  assert.deepEqual(a.se, b.se);
  assert.notEqual(a.se.K, c.se.K); close(c.se.K, a.se.K, 0.25, 'seed spread');
  const u = rng(5), v = rng(5);
  for (let i = 0; i < 5; i++) { const q = u(); assert.equal(q, v()); assert.ok(q >= 0 && q < 1); }
  assert.equal(nls.bootstrap(fm, { B: 5 }).reason, 'badB');
  assert.equal(nls.bootstrap(fm, { indices: [[0, 1]] }).reason, 'badIndices');
  assert.equal(nls.bootstrap({ status: 'failed' }).reason, 'noFit');
});
test('bootstrap coverage on 300 simulated MM data sets (B 199): 95% percentile limits cover the truth 91-99%; mean bootstrap SE within 15% of the Monte Carlo SD', () => {
  const truth = { Vm: 200, K: 0.1 }, u = rng(20261124), cover = { Vm: 0, K: 0 }, est = { Vm: [], K: [] }, bse = { Vm: 0, K: 0 };
  const normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const N = 300;
  let used = 0;
  for (let s = 0; s < N; s++) {
    const y = bm.x.map(x => truth.Vm * x / (truth.K + x) + 8 * normal());
    const f = nls.fit('MM', bm.x, y);
    if (f.status !== 'ok') continue;
    const b = nls.bootstrap(f, { B: 199, seed: s + 1 });
    if (b.status !== 'ok') continue;
    used++;
    for (const k of ['Vm', 'K']) {
      if (b.percentile[k].lo <= truth[k] && truth[k] <= b.percentile[k].hi) cover[k]++;
      est[k].push(f.estimates[k]); bse[k] += b.se[k];
    }
  }
  assert.ok(used >= 295, `used ${used}`);
  for (const k of ['Vm', 'K']) {
    const c = cover[k] / used, m = est[k].reduce((a, v) => a + v, 0) / used;
    const sd = Math.sqrt(est[k].reduce((a, v) => a + (v - m) ** 2, 0) / (used - 1));
    assert.ok(c >= 0.91 && c <= 0.99, `${k} coverage ${c}`);
    assert.ok(Math.abs(bse[k] / used / sd - 1) < 0.15, `${k} mean boot SE ${bse[k] / used} vs MC SD ${sd}`);
  }
});

// ---- Diagnostics (row 10.23)
test('diagnostics MM: dependency (two routes), correlation, Hougaard skewness against R (1e-6) and a 20,000-refit Monte Carlo (0.05); weighting test (1e-4)', () => {
  const d = nls.diagnostics(fm), r = refs.diag.mm;
  assert.equal(d.status, 'ok');
  ['Vm', 'K'].forEach((k, i) => {
    close(d.dependency[k], r.dependency[i], 1e-6, `dependency ${k}`); close(d.dependency[k], r['dependency.lm'][i], 1e-6, `dependency (lm) ${k}`);
    close(d.hougaard[k].skewness, r.hougaard[i], 1e-6, `hougaard ${k}`);
    assert.ok(Math.abs(d.hougaard[k].skewness - r['mc.skew'][i]) < 0.05, `hougaard ${k} vs Monte Carlo ${r['mc.skew'][i]}`);
  });
  close(d.correlation[0][1], r.cor[0][1], 1e-6, 'correlation');
  // two parameters: dependency = correlation^2
  close(d.dependency.K, d.correlation[0][1] ** 2, 1e-9, 'dependency = r^2');
  assert.equal(d.ambiguous, false);
  assert.equal(d.hougaard.Vm.class, 'closeToLinear'); assert.equal(d.hougaard.K.class, 'reasonable');
  for (const k of ['slope', 'se', 't', 'p']) close(d.weighting[k], r.weighting[k], 1e-4, `weighting ${k}`);
  assert.equal(d.weighting.df, r.weighting.df);
});
test('diagnostics LL4: dependency and Hougaard skewness of all four parameters against R (1e-6)', () => {
  const d = nls.diagnostics(fa), r = refs.diag.ll4A;
  ['b', 'c', 'd', 'e'].forEach((k, i) => { close(d.dependency[k], r.dependency[i], 1e-6, `dependency ${k}`); close(d.hougaard[k].skewness, r.hougaard[i], 1e-6, `hougaard ${k}`); });
  close(d.correlation[1][3], r.cor[1][3], 1e-6, 'cor(c, e)');
});
test('diagnostics weighting test, unweighted and weighted (w = 1/y^2) fits of proportional-error data against R (1e-4)', () => {
  const r = refs.diag.prop;
  for (const [f, ref] of [[nls.fit('MM', bm.x, r.y), r.unweighted], [nls.fit('MM', bm.x, r.y, { weights: r.w }), r.weighted]]) {
    close(f.estimates.K, ref.estimates.K, 1e-6, 'K');
    const d = nls.diagnostics(f);
    for (const k of ['slope', 'se', 'p']) close(d.weighting[k], ref.weighting[k], 1e-4, `weighting ${k}`);
  }
});
test('diagnostics: a nearly unidentifiable fit is flagged ambiguous; refusals', () => {
  // EXP3 on an almost straight decay (k = 0.05 over x 1 to 8): a, k and c trade off, every dependency > 0.999
  const x = [1, 2, 3, 4, 5, 6, 7, 8], y = x.map((v, i) => 20 * Math.exp(-0.05 * v) - 10 + 0.01 * Math.sin(3 * i));
  const f = nls.fit('EXP3', x, y, { starts: [{ a: 20, k: 0.05, c: -10 }] });
  assert.equal(f.status, 'ok');
  const d = nls.diagnostics(f);
  assert.equal(d.ambiguous, true); assert.ok(d.dependency.a > 0.9999 && d.dependency.k > 0.999);
  assert.equal(nls.diagnostics(fm).ambiguous, false);
  assert.equal(nls.diagnostics({ status: 'failed' }).reason, 'noFit');
  assert.equal(nls.diagnostics(null).reason, 'noFit');
  assert.equal(nls.diagnostics({ status: 'ok', pb: {}, cov: [[1]] }).reason, 'noFit');   // forged object: refused, no throw
});

// ---- Bound path: a failed run that pressed a bound beats a converged interior minimum
const c5 = nlsRefs.find(c => c.id === 'G3.fit5pl.1');
test('bound: a run stopped by the iteration limit at f = 2 (RSS 50.11) beats the converged interior b > 0 minimum (51.08); answer equals R port', () => {
  const free = nls.fit('LL5', c5.inputs.x, c5.inputs.y), loc = free.alternative.estimates, glo = free.estimates;
  const starts = [loc, { ...glo, f: 1.8 }], bounds = { f: { upper: 2 } }, ref = refs['bound.ll5.f2'];
  const r = nls.fit('LL5', c5.inputs.x, c5.inputs.y, { bounds, starts, control: { maxIter: 20 } });
  assert.deepEqual([r.runs[0].ok, r.runs[1].ok, r.runs[1].reason], [true, false, 'iterationLimit']);
  assert.equal(r.status, 'boundary'); assert.equal(r.reason, 'atBound'); assert.equal(r.caution, 'severalMinima');
  assert.deepEqual(r.atBound, [{ parameter: 'f', side: 'upper', bound: 2 }]);
  assert.ok(r.rss < r.runs[0].rss);
  close(r.rss, ref.rss, 1e-9, 'rss');
  for (const k of ['b', 'c', 'd', 'e']) close(r.estimates[k], ref.estimates[k], 1e-6, k);
  assert.equal(r.estimates.f, 2);
  // with too few iterations the bounded run has not reached the bound: the interior fit stands, no bound claimed
  const early = nls.fit('LL5', c5.inputs.x, c5.inputs.y, { bounds, starts, control: { maxIter: 5 } });
  assert.equal(early.status, 'ok'); close(early.rss, free.alternative.rss, 1e-9, 'interior rss');
});
