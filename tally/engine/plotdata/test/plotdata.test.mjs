// Tests against SciPy 1.18.1 and statsmodels 0.15.0 (refs.json, made by make_refs.py), plus hand and simulation checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, PlotDataError, create, spearmanCounts } from '../index.mjs';

const R = JSON.parse(readFileSync(new URL('./refs.json', import.meta.url), 'utf8'));
const P = await load();
const B = await (await import('../../distributions/module/tally_dist.mjs')).load(); // for the deliberate-error checks
const TOL = 1e-9; // relative with an absolute floor of 1e-12; Boost quantiles agree with SciPy to about 1e-13
const near = (a, b, what, tol = TOL) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1) + 1e-12, `${what}: ${a} vs ${b}`);
const nearAll = (a, b, what, tol) => { assert.equal(a.length, b.length, what); a.forEach((v, i) => near(v, b[i], `${what}[${i}]`, tol)); };

test('share: Wilson and Clopper-Pearson match statsmodels (20 cases)', () => {
  for (const c of R.share) {
    const w = P.shareIntervals([{ name: 'g', k: c.k, n: c.n }], { level: c.level })[0];
    nearAll([w.lo, w.hi], c.wilson, `wilson ${c.k}/${c.n}`);
    const e = P.shareIntervals([{ name: 'g', k: c.k, n: c.n }], { level: c.level, method: 'clopper-pearson' })[0];
    nearAll([e.lo, e.hi], c.cp, `cp ${c.k}/${c.n}`);
    near(w.share, c.k / c.n, 'share');
  }
});
test('share: edges, hand value and refusals', () => {
  const [z, a] = P.shareIntervals([{ k: 0, n: 5 }, { k: 5, n: 5 }]);
  assert.equal(z.lo, 0); assert.equal(a.hi, 1);
  const w = P.shareIntervals([{ k: 7, n: 12 }])[0]; // 7 of 12: Wilson 95% 0.320 to 0.807 (standard worked value)
  near(w.lo, 0.3195, 'lo', 1e-3); near(w.hi, 0.8067, 'hi', 1e-3);
  assert.equal(P.shareIntervals([{ k: 0, n: 0 }])[0].share, null);
  assert.throws(() => P.shareIntervals([{ k: 3, n: 2 }]), (e) => e.code === 'bad-counts');
  assert.throws(() => P.shareIntervals([{ k: 1, n: 2 }], { method: 'wald' }), (e) => e.code === 'unknown-method');
  assert.deepEqual(P.countYes([1, 0, true, false, 1]), { k: 3, n: 5 });
  assert.throws(() => P.countYes([2]), (e) => e instanceof PlotDataError);
});
test('scatter: line, bands, Pearson and Spearman match statsmodels and SciPy (12 cases)', () => {
  for (const c of R.scatter) {
    const s = P.scatterFit(c.x, c.y, { level: c.level, at: c.at, simultaneous: c.simul });
    const tag = `n=${c.x.length} level=${c.level} simul=${c.simul}`;
    for (const k of ['intercept', 'slope', 'seSlope', 'seIntercept', 'pSlope', 'r2', 'sigma']) near(s[k], c[k], `${tag} ${k}`);
    nearAll(s.ciSlope, c.ciSlope, `${tag} ciSlope`); nearAll(s.ciIntercept, c.ciIntercept, `${tag} ciIntercept`);
    s.band.forEach((b, i) => {
      near(b.fit, c.fit[i], 'fit'); nearAll([b.ciLo, b.ciHi], c.ci[i], `${tag} ci`); nearAll([b.piLo, b.piHi], c.pi[i], `${tag} pi`);
    });
    near(s.pearson.r, c.pearson[0], 'r'); nearAll(s.pearson.ci, c.pearson.slice(1), `${tag} pearson ci`);
    near(s.spearman.rho, c.spearman[0], 'rho'); near(s.spearman.pT, c.spearman[1], 'rho p (t approximation)');
    nearAll(s.spearman.ci, c.spearman.slice(2), `${tag} rho ci`);
  }
});
test('scatter: big input, constant y, bad level, null entries', () => {
  const n = 300000, x = Array.from({ length: n }, (_, i) => i), y = x.map((v) => 2 * v + (v % 7));
  assert.equal(P.scatterFit(x, y, { grid: 3 }).band.length, 3);
  assert.equal(P.scatterFit([1, 2, 3, 4], [5, 5, 5, 5]).r2, null);
  assert.throws(() => P.shareIntervals([{ k: 1, n: 2 }], { level: '0.9' }), (e) => e.code === 'level-out-of-range');
  assert.throws(() => P.shareIntervals([null]), (e) => e.code === 'bad-group');
  assert.throws(() => P.timeSummary([null]), (e) => e.code === 'bad-point');
});
test('scatter: grid, refusals', () => {
  const s = P.scatterFit([1, 2, 3, 4], [2, 4, 5, 9], { grid: 5 });
  assert.equal(s.band.length, 5); assert.equal(s.band[0].x, 1); assert.equal(s.band[4].x, 4);
  assert.ok(s.band.every((b) => b.piLo < b.ciLo && b.ciHi < b.piHi), 'prediction band wider');
  assert.throws(() => P.scatterFit([1, 1, 1], [1, 2, 3]), (e) => e.code === 'x-constant');
  assert.throws(() => P.scatterFit([1, 2], [1, 2]), (e) => e.code === 'too-few-points');
  assert.throws(() => P.scatterFit([1, 2, NaN], [1, 2, 3]), (e) => e.code === 'value-not-finite');
  assert.equal(P.scatterFit([1, 2, 3], [1, 2, 3]).spearman.pT, 0); // the t approximation; the exact P is 1/3
});
test('Bland-Altman matches SciPy and statsmodels (4 cases, one on logs)', () => {
  for (const c of R.ba) {
    const o = P.blandAltman(c.a, c.b, { log: c.log, limitInterval: 'approximate' });
    assert.equal(o.limitIntervalMethod, 'approximate');
    near(o.meanDiff, c.meanDiff, 'meanDiff'); near(o.sd, c.sd, 'sd');
    nearAll(o.ciMeanDiff, c.ciMean, 'ciMean'); nearAll(o.limits, c.limits, 'limits');
    nearAll(o.ciLowerLimit, c.ciLower, 'ciLower'); nearAll(o.ciUpperLimit, c.ciUpper, 'ciUpper');
    const b = o.proportionalBias;
    near(b.slope, c.pb.slope, 'pb slope'); near(b.intercept, c.pb.intercept, 'pb int'); near(b.seSlope, c.pb.se, 'pb se');
    nearAll(b.ciSlope, c.pb.ci, 'pb ci'); near(b.p, c.pb.p, 'pb p'); near(b.r2, c.pb.r2, 'pb r2');
    assert.equal(o.points.length, c.a.length);
    if (c.log) near(o.ratio.mean, Math.exp(c.meanDiff), 'ratio');
  }
});
test('Bland-Altman: the intervals of the limits cover the true limits about 95% of the time (simulation)', () => {
  let seed = 12345; const u = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const nrm = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const n = 25, k = 1.959963984540054, reps = 4000; let covMean = 0, covLo = 0, covHi = 0, exLo = 0, exHi = 0;
  for (let r = 0; r < reps; r++) {
    const a = [], b = []; for (let i = 0; i < n; i++) { a.push(nrm() * 3); b.push(nrm() * 3 + 0.5); } // diff ~ N(-0.5, 18)
    const o = P.blandAltman(a, b, { limitInterval: 'approximate' }), e = P.blandAltman(a, b), mu = -0.5, sd = Math.sqrt(18);
    const lo = mu - k * sd, hi = mu + k * sd;
    if (o.ciMeanDiff[0] <= mu && mu <= o.ciMeanDiff[1]) covMean++;
    if (o.ciLowerLimit[0] <= lo && lo <= o.ciLowerLimit[1]) covLo++;
    if (o.ciUpperLimit[0] <= hi && hi <= o.ciUpperLimit[1]) covHi++;
    if (e.ciLowerLimit[0] <= lo && lo <= e.ciLowerLimit[1]) exLo++;
    if (e.ciUpperLimit[0] <= hi && hi <= e.ciUpperLimit[1]) exHi++;
  }
  console.log(`  coverage: mean ${(covMean / reps).toFixed(3)}; approximate lower ${(covLo / reps).toFixed(3)}, upper ${(covHi / reps).toFixed(3)}; exact lower ${(exLo / reps).toFixed(3)}, upper ${(exHi / reps).toFixed(3)} (target 0.95)`);
  assert.ok(Math.abs(covMean / reps - 0.95) < 0.015);
  for (const c of [covLo, covHi]) assert.ok(c / reps > 0.92 && c / reps < 0.97, 'approximate interval within 3 points of 95%');
  for (const c of [exLo, exHi]) assert.ok(Math.abs(c / reps - 0.95) < 0.012, 'exact interval within 1.2 points of 95% (3.5 SE)');
});
const X = JSON.parse(readFileSync(new URL('./exact-refs.json', import.meta.url), 'utf8')); // make_exact_refs.R
const fact = (n) => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
test('Bland-Altman: exact limit intervals (Carkeet) match R noncentral t quantiles (8 cases, one on logs)', () => {
  for (const c of X.ba) {
    const o = P.blandAltman(c.a, c.b, { level: c.level, log: c.log }), tag = `n=${c.a.length} level=${c.level}`;
    assert.equal(o.limitIntervalMethod, 'exact');
    near(o.meanDiff, c.meanDiff, `${tag} meanDiff`); near(o.sd, c.sd, `${tag} sd`); nearAll(o.limits, c.limits, `${tag} limits`);
    nearAll(o.ciLowerLimit, c.ciLower, `${tag} exact ciLower`, 1e-10); nearAll(o.ciUpperLimit, c.ciUpper, `${tag} exact ciUpper`, 1e-10);
    if (c.log) nearAll(o.ratio.ciUpperLimit, c.ciUpper.map(Math.exp), 'ratio exact ciUpper', 1e-10);
  }
  const a = [3, 5, 4, 8, 6, 7, 9, 5], b = [2.5, 5.5, 4.4, 7.1, 6.2, 6.1, 9.9, 4.2], e = P.blandAltman(a, b), m = P.blandAltman(a, b, { limitInterval: 'approximate' });
  near(e.ciUpperLimit[0] + e.ciLowerLimit[1], 2 * e.meanDiff, 'mirror image'); // the two intervals mirror each other about the mean
  assert.ok(e.ciUpperLimit[1] - e.ciUpperLimit[0] > m.ciUpperLimit[1] - m.ciUpperLimit[0], 'exact wider than approximate at n 8');
  assert.throws(() => P.blandAltman(a, b, { limitInterval: 'carkeet' }), (x) => x.code === 'unknown-method');
  const big = 3000, ua = Array.from({ length: big }, (_, i) => (i * 7919) % 1000), ub = ua.map((v, i) => v + ((i * 31) % 17) - 8);
  assert.equal(P.blandAltman(ua, ub).limitIntervalMethod, 'approximate'); // noncentrality 1.96 sqrt(3000) > 100: falls back
});
const SC = JSON.parse(readFileSync(new URL('./spearman-counts-refs.json', import.meta.url), 'utf8')); // make_spearman_counts.py
const exactP = (lower, upper, total) => Math.min(1, 2 * Math.min(lower, upper) / total);
test('Spearman: P matches R cor.test exact = TRUE (44 cases, no ties; exact n <= 15, Edgeworth above)', () => {
  for (const c of X.spearman) {
    const s = P.scatterFit(c.x, c.y).spearman, n = c.x.length, tag = `n=${n} rho=${c.rho}`;
    near(s.rho, c.rho, `${tag} rho`);
    assert.ok(s.p > 0, `${tag} P is never 0`);
    if (n >= 10 && n <= 15) { // R uses the series here; P is now exact: check it against the counted table
      const t = SC.tables[n]; let lo = 0, up = 0, tot = 0;
      for (const [v, k] of t) { tot += k; if (v <= c.S) lo += k; if (v >= c.S) up += k; }
      assert.equal(s.pMethod, 'exact-permutation', tag); assert.equal(s.p, exactP(lo, up, tot), tag); continue;
    }
    if (c.p === 0) { assert.equal(s.pMethod, 't-approximation', tag); assert.equal(s.p, s.pT, `${tag}: R's series reaches 0; t used`); continue; }
    assert.equal(s.pMethod, n <= 9 ? 'exact-permutation' : 'edgeworth', tag);
    near(s.p, c.p, `${tag} p`, 1e-10);
  }
  for (const n of [10, 15, 20, 40]) { // |rho| = 1: exactly 2/n! (only the order and its reverse), not the series
    const x = Array.from({ length: n }, (_, i) => i), s = P.scatterFit(x, x.map((v) => -3 * v)).spearman;
    assert.equal(s.pMethod, 'exact-permutation'); near(s.p, 2 / fact(n), `n=${n} rho -1`, 1e-12); assert.ok(s.p > 0);
  }
  near(P.scatterFit([1, 2, 3], [1, 2, 3]).spearman.p, 1 / 3, 'n 3, rho 1: 2/3! = 1/3');
  near(P.scatterFit([1, 2, 3], [3, 2, 1]).spearman.p, 1 / 3, 'n 3, rho -1');
});
test('Spearman: exact permutation P with ties (n <= 9) matches an R brute force over all orders (8 cases)', () => {
  for (const c of X.spearmanTies) {
    const s = P.scatterFit(c.x, c.y).spearman;
    near(s.rho, c.rho, 'rho'); near(s.p, c.p, `n=${c.x.length} tied p`, 1e-12); assert.equal(s.pMethod, 'exact-permutation');
  }
  const x = Array.from({ length: 13 }, (_, i) => Math.floor(i / 2)), s = P.scatterFit(x, x.map((v) => v * 2 + 1)).spearman;
  assert.equal(s.pMethod, 't-approximation'); // ties at n 13: above the exact cap for ties (n 12)
  const n = 1300, w = Array.from({ length: n }, (_, i) => i), z = w.map((v) => (v * 37) % n);
  const L = P.scatterFit(w, z, { grid: 2 }).spearman; assert.equal(L.pMethod, 't-approximation'); near(L.p, L.pT, 'large n: t');
});
test('Spearman: exact null counts n 10 to 15 equal brute force and an independent count, integer for integer', () => {
  for (const [n, t] of Object.entries(SC.tables)) {
    const c = spearmanCounts(Number(n)), want = new Float64Array(c.length);
    for (const [v, k] of t) want[v] = k;
    assert.deepEqual(Array.from(c), Array.from(want), `n=${n} counts`);
  }
  for (const c of SC.cases) { // far tail, near rho -1 and mid range, n 10 to 15; exact integer tails
    const s = P.scatterFit(c.x, c.y).spearman, tag = `n=${c.x.length} S=${c.S}`;
    assert.equal(s.pMethod, 'exact-permutation', tag); assert.equal(s.p, exactP(c.lower, c.upper, c.total), tag);
  }
  // The AS 89 series this replaces, at n 10, S 2 (one adjacent swap): exact P is 2 x 10/10! = 5.5e-6
  const far = SC.cases.find((c) => c.x.length === 10 && c.S === 2);
  assert.equal(P.scatterFit(far.x, far.y).spearman.p, exactP(far.lower, far.upper, far.total));
  assert.equal(far.lower, 10); // the identity and the 9 adjacent swaps
  assert.throws(() => spearmanCounts(16), PlotDataError);
});
test('Spearman: exact permutation P with ties at n 10 to 12 equals a brute force over all n! orders (6 cases)', () => {
  for (const c of SC.tied) {
    const s = P.scatterFit(c.x, c.y).spearman, tag = `n=${c.x.length} tied`;
    assert.equal(s.pMethod, 'exact-permutation', tag); assert.equal(s.p, exactP(c.lower, c.upper, c.total), tag);
    assert.ok(s.p > 0, `${tag}: never 0, also at rho 1 or -1`);
  }
});
const BR = JSON.parse(readFileSync(new URL('./ba-regression-refs.json', import.meta.url), 'utf8')); // make_ba_regression_refs.R
const close = (got, want, what, tol = 1e-10) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
test('Bland-Altman: spread check, scale flag and regression limits match R lm (7 cases, one on logs)', () => {
  for (const c of BR.ba) {
    const rl = c.at ? { at: c.at } : (c.grid ? { grid: c.grid } : true);
    const o = P.blandAltman(c.a, c.b, { log: c.log, level: c.level, regressionLimits: rl });
    for (const [mine, ref, tag] of [[o.proportionalBias, c.pb, 'pb'], [o.spreadTrend, c.st, 'st']]) {
      close(mine.slope, ref.slope, `${tag} slope`); close(mine.intercept, ref.intercept, `${tag} int`); close(mine.seSlope, ref.se, `${tag} se`);
      close(mine.ciSlope[0], ref.ci[0], `${tag} ci`); close(mine.ciSlope[1], ref.ci[1], `${tag} ci`);
      close(mine.p, ref.p, `${tag} p`); close(mine.r2, ref.r2, `${tag} r2`); assert.equal(mine.df, ref.df);
    }
    assert.equal(o.scaleFlag, c.flag);
    const rows = o.regressionLimits.rows;
    assert.equal(rows.length, c.rows.mean.length);
    rows.forEach((r, i) => {
      for (const f of ['mean', 'bias', 'sd']) close(r[f], c.rows[f][i], `row ${i} ${f}`);
      for (const f of ['lo', 'hi']) if (c.rows[f][i] === null) { assert.equal(r[f], null); assert.equal(r.reason, 'sd-not-positive'); } else close(r[f], c.rows[f][i], `row ${i} ${f}`);
      if (c.log) close(r.ratio, Math.exp(c.rows.bias[i]), 'ratio');
    });
  }
});
test('Bland-Altman: spread check defaults, hand case and refusals', () => {
  const o = P.blandAltman([10, 20, 30, 40], [11, 18, 33, 36]);
  assert.equal(o.regressionLimits, undefined); // only when asked
  assert.equal(o.spreadTrend.residuals, 'bias-line');
  // Hand: d = -1, 2, -3, 4 on m = 10.5, 19, 31.5, 38; residuals from the bias line, then |r| on m.
  const m = [10.5, 19, 31.5, 38], d = [-1, 2, -3, 4], mm = m.reduce((s, x) => s + x) / 4, dm = d.reduce((s, x) => s + x) / 4;
  const sxx = m.reduce((s, x) => s + (x - mm) ** 2, 0), b1 = m.reduce((s, x, i) => s + (x - mm) * (d[i] - dm), 0) / sxx, b0 = dm - b1 * mm;
  const r = d.map((v, i) => Math.abs(v - b0 - b1 * m[i])), rm = r.reduce((s, x) => s + x) / 4;
  close(o.spreadTrend.slope, m.reduce((s, x, i) => s + (x - mm) * (r[i] - rm), 0) / sxx, 'hand slope', 1e-12);
  assert.equal(P.blandAltman([1, 1, 1], [2, 2, 2]).spreadTrend.reason, 'x-constant');
  assert.equal(P.blandAltman([1, 1, 1], [2, 2, 2], { regressionLimits: true }).regressionLimits.reason, 'x-constant');
  assert.throws(() => P.blandAltman([1, 2, 3], [1, 2, 4], { regressionLimits: { grid: 1 } }), (e) => e.code === 'bad-grid');
  assert.throws(() => P.blandAltman([1, 2, 3], [1, 2, 4], { regressionLimits: 'yes' }), (e) => e.code === 'bad-regression-limits');
  assert.throws(() => P.blandAltman([1, 2, 3], [1, 2, 4], { regressionLimits: [1, 2] }), (e) => e.code === 'bad-regression-limits');
  // A perfect line (residuals only rounding noise): no spread, no flag, no limits (review round 1).
  for (const [sa, sb, c0] of [[1, 1.1, 0.3], [7.13, 1.37, 0.71], [1, 1, 0.3]]) {
    const x = Array.from({ length: 20 }, (_, i) => sa * (1.1 + i)), y = x.map((v) => sb * v + c0);
    const q = P.blandAltman(x, y, { regressionLimits: true });
    assert.equal(q.spreadTrend.reason, 'no-spread'); assert.equal(q.scaleFlag, null); assert.equal(q.regressionLimits.reason, 'no-spread');
  }
  // Tiny units with real spread are fitted, and give the same slope P at any scale (review round 2).
  const base = Array.from({ length: 20 }, (_, i) => 1 + i), wig = base.map((v, i) => v * (1 + 0.002 * (i % 2 ? 1 : -1) * (1 + i / 10)));
  const pr = [1e-12, 1e-9, 1, 1e6].map((f) => P.blandAltman(base.map((v) => v * f), wig.map((v) => v * f)));
  for (const q of pr) { assert.equal(q.spreadTrend.reason, undefined); close(q.spreadTrend.p, pr[2].spreadTrend.p, 'scale-free p', 1e-6); assert.equal(q.scaleFlag, pr[2].scaleFlag); }
  // Existing fields unchanged by the new options.
  const p0 = P.blandAltman(BR.ba[1].a, BR.ba[1].b), p1 = P.blandAltman(BR.ba[1].a, BR.ba[1].b, { regressionLimits: true });
  for (const f of ['meanDiff', 'sd', 'limits', 'ciLowerLimit', 'ciUpperLimit', 'proportionalBias']) assert.deepEqual(p1[f], p0[f]);
});
test('Bland-Altman refusals', () => {
  assert.throws(() => P.blandAltman([1, 2], [1, 2]), (e) => e.code === 'too-few-points');
  assert.throws(() => P.blandAltman([1, 2, 3], [1, 2]), (e) => e.code === 'lengths-differ');
  assert.throws(() => P.blandAltman([1, 2, 0], [1, 2, 3], { log: true }), (e) => e.code === 'log-needs-positive');
  assert.equal(P.blandAltman([1, 1, 1], [2, 2, 2]).proportionalBias.reason, 'x-constant'); // all means equal: no regression
});
test('time summary: mean t interval, sd, quartiles and the median interval match SciPy and NumPy (16 cases)', () => {
  for (const c of R.time) {
    const tp = [{ time: 1, values: c.values }], lv = { level: c.level };
    const m = P.timeSummary(tp, lv)[0];
    near(m.at, c.mean, 'mean');
    if (c.meanCi) nearAll([m.lo, m.hi], c.meanCi, `t interval n=${c.values.length}`); else assert.equal(m.reason, 'one-value');
    const sd = P.timeSummary(tp, { average: 'mean', interval: 'sd' })[0];
    if (c.sd !== null) nearAll([sd.lo, sd.hi], [c.mean - c.sd, c.mean + c.sd], 'sd');
    const md = P.timeSummary(tp, { ...lv, average: 'median' })[0];
    near(md.at, c.median, 'median');
    if (c.medCi) { nearAll([md.lo, md.hi, md.coverage], c.medCi, `order-statistic n=${c.values.length} ${c.level}`); } else assert.equal(md.reason, 'too-few-for-level');
    const q = P.timeSummary(tp, { average: 'median', interval: 'quartiles' })[0];
    nearAll([q.lo, q.hi], c.q, 'quartiles');
  }
});
test('time summary: hand values and refusals', () => {
  const v = [5, 1, 9, 3, 7, 2, 8, 4, 10, 6]; // n 10: the 95% interval for the median is the 2nd to the 9th (Conover)
  const m = P.timeSummary([{ time: 'a', values: v }], { average: 'median' })[0];
  assert.deepEqual([m.lo, m.hi], [2, 9]); near(m.coverage, 1 - 2 * 11 / 1024, 'coverage');
  assert.equal(P.timeSummary([{ time: 0, values: [1, 2, 3, 4, 5] }], { average: 'median' })[0].reason, 'too-few-for-level'); // n 5 reaches only 93.75%
  assert.equal(P.timeSummary([{ time: 0, values: [] }])[0].reason, 'no-values');
  assert.throws(() => P.timeSummary([], { average: 'mean', interval: 'quartiles' }), (e) => e.code === 'interval-not-allowed');
  assert.throws(() => P.timeSummary([], { average: 'median', interval: 'sd' }), (e) => e.code === 'interval-not-allowed');
});
test('survival engines missing: input checked first, then the missing engine reported', async () => {
  const B = await (await import('../../distributions/module/tally_dist.mjs')).load();
  const S = create(B);
  const inp = { time: [1, 2, 3], event: [1, 0, 1], group: ['a', 'a', 'b'] };
  assert.deepEqual(S.survivalCurve(inp), { ok: false, reason: 'survival-engine-missing' });
  assert.deepEqual(S.cumulativeIncidence({ time: [1, 2], status: [1, 0] }), { ok: false, reason: 'survival-engine-missing' });
  assert.throws(() => S.survivalCurve({ time: [1], event: [2] }), (e) => e.code === 'event-not-0-or-1');
  assert.throws(() => S.survivalCurve({ time: [-1], event: [1] }), (e) => e.code === 'negative-time');
});
test('survival input errors are codes', () => {
  assert.throws(() => P.survivalCurve(null), (e) => e.code === 'bad-input');
  assert.throws(() => P.survivalCurve({ time: [], event: [] }), (e) => e.code === 'no-rows');
  assert.throws(() => P.survivalCurve({ time: [1, 2], event: [1] }), (e) => e.code === 'lengths-differ');
  assert.throws(() => P.survivalCurve({ time: [1, 2], event: [1, 0], group: ['a', null] }), (e) => e.code === 'missing-group');
  assert.throws(() => P.survivalCurve({ time: [1, 2], event: [1, 0], group: ['a'] }), (e) => e.code === 'lengths-differ');
  assert.throws(() => P.survivalCurve({ time: [1, 2], event: [1, 0], group: [1, '1'] }), (e) => e.code === 'bad-group');
  assert.throws(() => P.survivalCurve({ time: [1, 2], event: [1, 0], atRiskAt: [-1] }), (e) => e.code === 'negative-time');
  assert.throws(() => P.survivalCurve({ time: [1, 2], event: [1, 0], level: 1 }), (e) => e.code === 'level-out-of-range');
  assert.throws(() => P.cumulativeIncidence({ time: [1, 2], status: [1, null] }), (e) => e.code === 'bad-status');
  assert.throws(() => P.cumulativeIncidence({ time: [1, 2], status: [1] }), (e) => e.code === 'lengths-differ');
  assert.throws(() => P.cumulativeIncidence({ time: [1, NaN], status: [1, 0] }), (e) => e.code === 'value-not-finite');
  assert.deepEqual(P.cumulativeIncidence({ time: [1, 2], status: [0, 0] }), { ok: false, reason: 'no-events' });
  assert.throws(() => P.cumulativeIncidence({ time: [1, 2, 3], status: [1, '2', 0] }), (e) => e.code === 'bad-status');
  assert.throws(() => P.cumulativeIncidence({ time: [1, 2], status: ['a', 'b'] }), (e) => e.code === 'bad-status'); // text codes need `censored`
  assert.throws(() => P.cumulativeIncidence({ time: [1, 2], status: 'ab' }), (e) => e.code === 'not-a-list');
});

// R survival survfit (conf.type 'log-log') and cmprsk cuminc / timepoints; see test/make_survival_refs.R.
const SR = JSON.parse(readFileSync(new URL('./survival-refs.json', import.meta.url), 'utf8'));
const nearR = (a, b, tol, what) => {
  if (b === null || a === null) { assert.equal(a, b, what); return; }
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
};
const asArr = (v) => (Array.isArray(v) ? v : [v]);
test('Kaplan-Meier steps, censor marks, at-risk table and median match R survfit (6 cases)', () => {
  let checked = 0;
  for (const c of SR.km) {
    const r = P.survivalCurve({ time: c.time, event: c.event, group: c.group ?? undefined, level: c.level, atRiskAt: asArr(c.at) });
    assert.equal(r.ok, true); assert.equal(r.interval, 'log-log');
    for (const ref of c.groups) {
      const g = r.groups.find((x) => (x.group ?? 'all') === ref.group), tag = `${c.id} ${ref.group}`;
      const T = asArr(ref.t);
      assert.equal(g.steps.length, T.length, tag + ' steps');
      g.steps.forEach((s, k) => {
        assert.equal(s.t, T[k]); assert.equal(s.nRisk, asArr(ref.nRisk)[k], tag); assert.equal(s.nEvent, asArr(ref.nEvent)[k]); assert.equal(s.nCensor, asArr(ref.nCensor)[k]);
        nearR(s.s, asArr(ref.s)[k], 1e-12, tag + ' s'); nearR(s.lo, asArr(ref.lo)[k], 1e-9, tag + ' lo'); nearR(s.hi, asArr(ref.hi)[k], 1e-9, tag + ' hi'); checked++;
      });
      const marks = g.steps.filter((s) => s.nCensor > 0);
      assert.deepEqual(g.censorMarks, marks.map((s) => ({ t: s.t, s: s.s, n: s.nCensor })));
      asArr(ref.at.t).forEach((x, k) => {
        const a = g.atRisk.find((y) => y.t === x);
        assert.equal(a.nRisk, asArr(ref.at.nRisk)[k], `${tag} at ${x}`);
        nearR(a.s, asArr(ref.at.s)[k], 1e-12, `${tag} at ${x} s`); nearR(a.lo, asArr(ref.at.lo)[k], 1e-9, `${tag} at ${x} lo`); nearR(a.hi, asArr(ref.at.hi)[k], 1e-9, `${tag} at ${x} hi`);
        checked++;
      });
      // R reports the midpoint where S equals 0.5 over a flat stretch that drops later (cases flat-half*).
      // The refs hold quantile(fit, 0.5); for a stretch running to the end quantile() gives the midpoint
      // to the last time, print/summary its start (case flat-half-to-end; see the test after this one).
      const want = c.id === 'flat-half-to-end' ? { ...ref.median, t: 4 } : ref.median;
      assert.deepEqual(g.median, want, tag + ' median and its limits');
    }
  }
  assert.ok(checked > 200, String(checked));
});
test('Kaplan-Meier median at an exact 0.5 stretch: midpoint to the next drop, the start when it runs to the end (R print/summary survfit)', async () => {
  // R survival 3.7-0 R/print.survfit.R lines 123-134 (survmean minmin): at exactly 0.5 the midpoint of that
  // time and the first later value below it; with no later drop, the first time. Same rule as survival kmCurve,
  // except that kmCurve tests "exactly 0.5" at 1e-12 rather than R's sqrt(eps) (reported, survival.mjs not changed here).
  const toEnd = P.survivalCurve({ time: [1, 2, 3, 4, 4, 5, 6, 7], event: [1, 1, 1, 1, 0, 0, 0, 0] }).groups[0];
  assert.equal(toEnd.median.t, 4); // quantile() would give (4 + 7) / 2 = 5.5
  assert.equal(toEnd.medianFlatTo, null);
  const drops = P.survivalCurve({ time: [1, 2, 3, 4, 5, 6], event: [1, 1, 1, 1, 1, 1] }).groups[0];
  assert.equal(drops.median.t, 3.5); assert.equal(drops.medianFlatTo, 4);
  const censoredThenDrop = P.survivalCurve({ time: [1, 2, 3, 4, 4, 5, 6, 7], event: [1, 1, 1, 1, 0, 0, 1, 0] }).groups[0];
  assert.equal(censoredThenDrop.median.t, 5); assert.equal(censoredThenDrop.medianFlatTo, 6); // (4 + 6) / 2
  const below = P.survivalCurve({ time: [1, 2, 3], event: [1, 1, 1] }).groups[0];
  assert.equal(below.median.t, 2); assert.equal(below.medianFlatTo, null);
  const never = P.survivalCurve({ time: [1, 2, 3], event: [1, 0, 0] }).groups[0];
  assert.equal(never.median.t, null); assert.equal(never.medianFlatTo, null);
  // Agrees with the survival engine (survival.mjs kmCurve) on each case.
  const { loadLinalg } = await import('../../linalg/linalg.mjs'), { loadDist } = await import('../../lm/boost-dist.mjs');
  const { createSurvival } = await import('../../survival/survival.mjs'), { readFile } = await import('node:fs/promises');
  const SV = createSurvival({ la: await loadLinalg(await readFile(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist: await loadDist() });
  for (const [t, e] of [[[1, 2, 3, 4, 4, 5, 6, 7], [1, 1, 1, 1, 0, 0, 0, 0]], [[1, 2, 3, 4, 5, 6], [1, 1, 1, 1, 1, 1]], [[1, 2, 3, 4, 4, 5, 6, 7], [1, 1, 1, 1, 0, 0, 1, 0]]]) {
    const g = P.survivalCurve({ time: t, event: e }).groups[0], k = SV.km({ time: t, event: e }).groups[0];
    assert.equal(g.median.t, k.median); assert.equal(g.medianFlatTo, k.medianFlatTo);
  }
});
test('cumulative incidence steps and at-risk table match R cmprsk cuminc / timepoints (3 cases)', () => {
  let checked = 0;
  for (const c of SR.cif) {
    const z = { 0.95: 1.959963984540054, 0.9: 1.6448536269514722 }[c.level];
    const r = P.cumulativeIncidence({ time: c.time, status: c.status, group: c.group ?? undefined, atRiskAt: c.at, level: c.level });
    assert.equal(r.ok, true);
    for (const ref of c.curves) {
      const cv = r.curves.find((x) => (x.group ?? 'all') === ref.group && x.cause === ref.cause), tag = `${c.id} ${ref.group} cause ${ref.cause}`;
      // Limits from cmprsk's estimate and variance by the log(-log) transform (cuminc gives no limits).
      const lim = (f, se) => (f === 0 ? [0, 0] : f > 0 && f < 1 ? [f ** Math.exp(-z * se / (f * Math.log(f))), f ** Math.exp(z * se / (f * Math.log(f)))] : [null, null]);
      assert.equal(cv.steps.length, ref.t.length, tag);
      cv.steps.forEach((s, k) => {
        assert.equal(s.t, ref.t[k]); assert.equal(s.nRisk, ref.nRisk[k], tag); assert.equal(s.nEvent, ref.nEvent[k], tag);
        assert.equal(s.nCompeting, ref.nCompeting[k], tag); assert.equal(s.nCensor, ref.nCensor[k], tag);
        nearR(s.f, ref.f[k], 1e-10, tag + ' f'); nearR(s.se, ref.se[k], 1e-8, tag + ' se');
        const [lo, hi] = lim(ref.f[k], ref.se[k]); nearR(s.lo, lo, 1e-8, tag + ' lo'); nearR(s.hi, hi, 1e-8, tag + ' hi'); checked++;
      });
      asArr(ref.at.t).forEach((x, k) => {
        const a = cv.atRisk[k]; assert.equal(a.t, x);
        assert.equal(a.nRisk, ref.at.nRisk[k], `${tag} at ${x}`);
        if (ref.at.f[k] === null) { assert.equal(a.nRisk, 0, `${tag} at ${x}: R gives NA past the last time`); return; }
        nearR(a.f, ref.at.f[k], 1e-10, `${tag} at ${x} f`); nearR(a.se, ref.at.se[k], 1e-8, `${tag} at ${x} se`); checked++;
      });
    }
  }
  assert.ok(checked > 100, String(checked));
});
test('cumulative incidence: string causes and a string censoring code give the same numbers', () => {
  const c = SR.cif[1];
  const a = P.cumulativeIncidence({ time: c.time, status: c.status });
  const b = P.cumulativeIncidence({ time: c.time, status: c.status.map((v) => (v === 0 ? 'cens' : 'c' + v)), censored: 'cens' });
  assert.deepEqual(b.causes, ['c1', 'c2']);
  assert.deepEqual(b.curves.map((x) => x.steps), a.curves.map((x) => x.steps));
});
test('holder summary: per-group and pooled t intervals match SciPy and statsmodels OLS (16 cases)', () => {
  for (const c of R.holder) {
    const g = c.groups.map((holders, i) => ({ group: i, holders }));
    const tag = `${c.kind} level=${c.level} sizes=${c.groups.map((x) => x.length)}`;
    const per = P.holderSummary(g, { kind: c.kind, level: c.level });
    const pool = P.holderSummary(g, { kind: c.kind, level: c.level, sd: 'pooled' });
    per.forEach((r, i) => {
      near(r.at, c.at[i], `${tag} at`); nearAll([r.lo, r.hi], c.perGroup[i], `${tag} per-group`);
      assert.equal(r.df, r.n - 1); assert.equal(r.method, 't-per-group'); assert.equal(r.reason, null);
      assert.equal(r.outsideRange, c.kind === 'share' && (r.lo < 0 || r.hi > 1));
    });
    pool.forEach((r, i) => { nearAll([r.lo, r.hi], c.pooled[i], `${tag} pooled`); assert.equal(r.df, c.pooledDf); assert.equal(r.method, 't-pooled'); });
    // Deliberate errors the comparison must catch: pooled with N - 1 df, per-group with n df.
    const wrong = (r, df, sd) => r.at + B.t_quantile(1 - (1 - c.level) / 2, df) * sd / Math.sqrt(r.n);
    const sdOf = (r) => (r.hi - r.at) / B.t_quantile(1 - (1 - c.level) / 2, r.df) * Math.sqrt(r.n);
    const N = pool.reduce((s, r) => s + r.n, 0);
    assert.ok(Math.abs(wrong(pool[0], N - 1, sdOf(pool[0])) - c.pooled[0][1]) > 1e-6, `${tag} wrong pooled df not caught`);
    assert.ok(Math.abs(wrong(per[0], per[0].n, sdOf(per[0])) - c.perGroup[0][1]) > 1e-6, `${tag} wrong per-group df not caught`);
  }
});
test('holder summary: hand values, no clipping, too-few rule, refusals', () => {
  const g = [{ group: 'A', holders: [[1, 3], [4], [6, 6]] }, { group: 'B', holders: [[1], [2], [3]] }];
  // By hand: A holder values 2, 4, 6 (mean 4, SD 2); B 1, 2, 3 (SS 2). t(0.975, 2) = 4.302652729749462, t(0.975, 4) = 2.7764451051977934 (SciPy).
  const [a, b] = P.holderSummary(g);
  assert.deepEqual(a.holderValues, [2, 4, 6]); assert.equal(a.n, 3); assert.equal(a.at, 4);
  near(a.lo, 4 - 4.302652729749462 * 2 / Math.sqrt(3), 'A lo'); near(a.hi, 8.96827542350066, 'A hi');
  nearAll([b.lo, b.hi], [-0.48413771175033027, 4.48413771175033], 'B');
  const [pa] = P.holderSummary(g, { sd: 'pooled' }); // pooled variance (8 + 2) / 4 = 2.5, df 4
  assert.equal(pa.df, 4); near(pa.hi - pa.at, 2.7764451051977934 * Math.sqrt(2.5 / 3), 'pooled half-width');
  // Share: holder values 1, 1, 0.5; SciPy interval 0.1162 to 1.5504, reported as is (a clipped 1 would fail).
  const [s] = P.holderSummary([{ group: 'S', holders: [[1], [true], [0, 1]] }], { kind: 'share' });
  nearAll([s.lo, s.hi], [0.11622454504175639, 1.5504421216249105], 'share');
  assert.equal(s.outsideRange, true); assert.notEqual(s.hi, 1);
  assert.equal(P.holderSummary([{ group: 'S', holders: [[1, 0], [0, 1], [1, 1, 0, 0]] }], { kind: 'share' })[0].outsideRange, false);
  // TF-N-1: the smallest group decides; no group gets an interval.
  const few = P.holderSummary([{ group: 'A', holders: [[1], [2], [3], [4]] }, { group: 'B', holders: [[1], [2]] }], { sd: 'pooled' });
  for (const r of few) { assert.equal(r.reason, 'too-few'); assert.equal(r.lo, null); assert.equal(r.hi, null); assert.equal(r.df, null); }
  assert.equal(few[0].at, 2.5); assert.equal(few[1].n, 2);
  assert.equal(P.holderSummary([{ group: 'E', holders: [] }, ...g])[0].reason, 'too-few');
  assert.deepEqual(P.holderSummary([]), []);
  const flat = P.holderSummary([{ group: 'F', holders: [[1], [1, true], Uint8Array.of(1)] }], { kind: 'share' })[0];
  assert.equal(flat.lo, 1); assert.equal(flat.hi, 1); assert.equal(flat.noSpread, true); assert.equal(flat.outsideRange, false);
  assert.equal(P.holderSummary([{ group: 'P', holders: [[5], [5], [5]] }, ...g], { sd: 'pooled' })[0].noSpread, false); // pooled SD > 0
  assert.equal(a.noSpread, false);
  assert.throws(() => P.holderSummary(g, { kind: 'median' }), (e) => e.code === 'unknown-kind');
  assert.throws(() => P.holderSummary(g, { sd: 'welch' }), (e) => e.code === 'unknown-sd');
  assert.throws(() => P.holderSummary([{ group: 'A', holders: [[]] }]), (e) => e.code === 'empty-holder');
  assert.throws(() => P.holderSummary([{ group: 'A', holders: [[2]] }], { kind: 'share' }), (e) => e.code === 'not-yes-or-no');
  assert.throws(() => P.holderSummary([{ group: 'A', holders: [[NaN]] }]), (e) => e.code === 'value-not-finite');
  assert.throws(() => P.holderSummary([null]), (e) => e.code === 'bad-group');
});
