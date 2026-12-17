// Batch 3 close, step 4 (24 Nov 2026; review of batch 4): a linear-plateau fit whose best join point falls exactly on a
// measured x was refused (join_at_measured_x), which refuses valid work in a large share of ordinary data sets. Required
// behaviour: the fit is returned; the join point has no standard error and no interval (the sum of squares has a corner
// there), with the reason; a, b and the plateau carry the larger of the two one-sided standard errors.
// Every number is checked against a computation written out here: least squares by the normal equations for each
// candidate join (the profile over the join), and a 3 x 3 inverse for the one-sided standard errors.
// Run: node --test engine/results/test/plateau-corner.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../fits.mjs';

const F = await load();
const close = (got, want, what, rel = 1e-6) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const par = (r, name) => r.parameters.find(p => p.name === name);
// y on a + b min(x, c) by the normal equations
function lineAt(x, y, c) {
  const n = x.length; let su = 0, suu = 0, sy = 0, suy = 0;
  for (let i = 0; i < n; i++) { const u = Math.min(x[i], c); su += u; suu += u * u; sy += y[i]; suy += u * y[i]; }
  const b = (n * suy - su * sy) / (n * suu - su * su), a = (sy - b * su) / n; let rss = 0;
  for (let i = 0; i < n; i++) rss += (y[i] - a - b * Math.min(x[i], c)) ** 2;
  return { a, b, c, rss };
}
// the profile: every measured x strictly inside the range and a fine grid between
function profile(x, y, steps = 2000) {
  const lv = [...new Set(x)].sort((p, q) => p - q), lo = lv[0], hi = lv[lv.length - 1]; let best = null;
  const tryAt = (c, measured) => { const f = lineAt(x, y, c); if (!best || f.rss < best.rss) best = { ...f, measured }; };
  for (let k = 1; k < steps; k++) { const c = lo + (hi - lo) * k / steps; if (c > lv[1] && !lv.includes(c)) tryAt(c, false); }
  for (const v of lv.slice(1, -1)) { const f = lineAt(x, y, v); if (!best || f.rss <= best.rss * (1 + 1e-12)) best = { ...f, measured: true }; }
  return best;
}
const inv3 = m => {
  const [[a, b, c], [d, e, f], [g, h, i]] = m, det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [[(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det], [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det], [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det]];
};
// one-sided standard errors of a, b and the plateau a + b c: the model's derivatives with the points at x = c counted on the
// plateau (the join just below c) or on the line (just above), sigma^2 (J'J)^-1, and the delta method for the plateau
function oneSided(x, y, fit, sigma, onPlateau) {
  const J = x.map(v => [1, Math.min(v, fit.c), onPlateau(v) ? fit.b : 0]), M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const r of J) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j];
  const V = inv3(M).map(r => r.map(v => v * sigma * sigma)), g = [1, fit.c, fit.b]; let vp = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) vp += g[i] * V[i][j] * g[j];
  return { a: Math.sqrt(V[0][0]), b: Math.sqrt(V[1][1]), plateau: Math.sqrt(vp) };
}
const X = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4], Y = [0.1, -0.1, 1.05, 0.95, 2.1, 1.9, 2.05, 1.95, 2.02, 1.98];   // the batch 4 corner data: best join exactly at x = 2

test('the best join on a measured x: the fit is returned, as the profile by direct least squares gives it (1e-6); no SE for the join, with the reason', () => {
  const r = F.plateau({ x: X, y: Y }, { model: 'linear' }), p = profile(X, Y);
  assert.equal(p.measured, true); assert.equal(p.c, 2);
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'linearplateau'); assert.equal(r.n, 10); assert.equal(r.df, 7); assert.equal(r.unit, 'values');
  close(par(r, 'a').estimate, p.a, 'a'); close(par(r, 'b').estimate, p.b, 'b'); assert.equal(par(r, 'c').estimate, 2); close(r.rss, p.rss, 'rss');
  close(r.derived.plateau.estimate, p.a + p.b * 2, 'plateau'); assert.equal(r.derived.joinPoint.estimate, 2);
  close(r.sigma, Math.sqrt(p.rss / 7), 'sigma'); close(r.aic, 10 * (Math.log(2 * Math.PI) + Math.log(p.rss / 10) + 1) + 8, 'AIC'); close(r.bic, 10 * (Math.log(2 * Math.PI) + Math.log(p.rss / 10) + 1) + 4 * Math.log(10), 'BIC');
  // the join: no standard error, no interval, and why
  for (const j of [r.derived.joinPoint, par(r, 'c')]) { assert.equal(j.se, null); assert.equal(j.wald, null); assert.equal(j.reason, 'not_computable'); assert.equal(j.why, 'join_at_measured_x'); }
  assert.equal(r.joinAtMeasuredX, true); assert.ok(r.warnings.includes('join_on_a_measured_x_no_standard_error_for_the_join'));
  assert.equal(r.levels, 5); assert.equal(r.levelsOnPlateau, 3); assert.equal(r.largestX, 4);
  assert.ok(!JSON.stringify(r).includes('NaN')); assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test('a, b and the plateau: the larger of the two one-sided standard errors (3 x 3 inverse written out here), never below the SE with the join taken as known; Wald limits from t on n - 3', () => {
  const r = F.plateau({ x: X, y: Y }, { model: 'linear' }), p = profile(X, Y), sigma = Math.sqrt(p.rss / 7);
  const below = oneSided(X, Y, p, sigma, v => v >= 2), above = oneSided(X, Y, p, sigma, v => v > 2), t7 = 2.3646242515927845;   // R qt(0.975, 7)
  const got = { a: par(r, 'a'), b: par(r, 'b'), plateau: r.derived.plateau }, est = { a: p.a, b: p.b, plateau: p.a + 2 * p.b };
  for (const k of ['a', 'b', 'plateau']) {
    const want = Math.max(below[k], above[k]); close(got[k].se, want, 'se ' + k);
    close(got[k].wald[0], est[k] - t7 * want, 'lower ' + k); close(got[k].wald[1], est[k] + t7 * want, 'upper ' + k);
    assert.equal(got[k].method, 'larger_of_the_two_one_sided_standard_errors');
  }
  // with the join taken as known the line has the textbook SEs: the ones reported are not smaller
  const u = X.map(v => Math.min(v, 2)), mu = u.reduce((s, v) => s + v, 0) / 10, suu = u.reduce((s, v) => s + (v - mu) ** 2, 0);
  assert.ok(got.b.se >= sigma / Math.sqrt(suu)); assert.ok(got.a.se >= sigma * Math.sqrt(1 / 10 + mu * mu / suu));
});

test('200 data sets with one value per dose: none is refused for a join on a measured x; each such fit equals the profile; they are not rare (19 of these 200 here)', () => {
  let corner = 0, fitted = 0;
  for (let s = 1; s <= 200; s++) {
    const x = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], y = x.map((v, i) => 2 + 0.1 * Math.min(v, 45 + (s % 7)) + 0.6 * Math.sin(12.9898 * (i + 1) * s) * Math.cos(78.233 * i + s));
    const r = F.plateau({ x, y }, { model: 'linear' });
    if (!r.ok) { assert.notEqual(r.reason, 'join_at_measured_x', 'set ' + s); continue; }
    fitted++; const p = profile(x, y, 5000);
    assert.ok(r.rss <= p.rss * (1 + 1e-9), `set ${s}: rss ${r.rss} above the profile's ${p.rss}`);
    if (!r.joinAtMeasuredX) { assert.ok(Number.isFinite(r.derived.joinPoint.se), 'set ' + s); continue; }
    corner++; assert.equal(p.measured, true, 'set ' + s); assert.equal(r.derived.joinPoint.estimate, p.c, 'set ' + s);
    close(r.rss, p.rss, 'rss, set ' + s); close(par(r, 'a').estimate, p.a, 'a, set ' + s); close(par(r, 'b').estimate, p.b, 'b, set ' + s); close(r.derived.plateau.estimate, p.a + p.b * p.c, 'plateau, set ' + s);
    assert.equal(r.derived.joinPoint.se, null); assert.ok(r.derived.joinPoint.estimate > 0 && r.derived.joinPoint.estimate < 100);
    for (const q of [par(r, 'a'), par(r, 'b'), r.derived.plateau]) if (q.wald !== null) assert.ok(q.wald[0] < q.estimate && q.estimate < q.wald[1]); else assert.equal(q.reason, 'not_computable');
  }
  assert.equal(fitted, 200); assert.ok(corner >= 10 && corner <= 40, 'fits with the join on a measured dose: ' + corner);
});

test('rules that always hold there: row order, units of x and y, holders give n = holders; an exact fit is still refused', () => {
  const r = F.plateau({ x: X, y: Y }, { model: 'linear' }), idx = X.map((_, i) => (i * 7) % 10);
  const o = F.plateau({ x: idx.map(i => X[i]), y: idx.map(i => Y[i]) }, { model: 'linear' }), u = F.plateau({ x: X.map(v => 0.5 * v), y: Y.map(v => 8 * v - 3) }, { model: 'linear' });
  assert.equal(o.ok, true); assert.equal(u.ok, true); assert.equal(u.derived.joinPoint.estimate, 1); assert.equal(u.joinAtMeasuredX, true);
  close(o.derived.plateau.estimate, r.derived.plateau.estimate, 'order', 1e-10); close(o.derived.plateau.se, r.derived.plateau.se, 'order se', 1e-9);
  close(u.derived.plateau.estimate, 8 * r.derived.plateau.estimate - 3, 'plateau in other units', 1e-9); close(u.derived.plateau.se, 8 * r.derived.plateau.se, 'plateau se', 1e-9);
  close(par(u, 'b').estimate, 16 * par(r, 'b').estimate, 'b in other units', 1e-9); close(par(u, 'b').se, 16 * par(r, 'b').se, 'b se', 1e-9); close(par(u, 'a').se, 8 * par(r, 'a').se, 'a se', 1e-9);
  // 10 pots, 2 plants each with the same value: the pots are the units
  const h = F.plateau({ x: X.flatMap(v => [v, v]), y: Y.flatMap(v => [v, v]), holder: X.flatMap((_, i) => ['pot' + i, 'pot' + i]) }, { model: 'linear' });
  assert.equal(h.ok, true); assert.equal(h.n, 10); assert.equal(h.df, 7); assert.equal(h.unit, 'holder_means'); assert.deepEqual(h.counts, { values: 20, holders: 10 }); close(h.derived.plateau.se, r.derived.plateau.se, 'holders se', 1e-9);
  // the join on a measured x and every point on the curve: nothing to measure uncertainty from
  const e = F.plateau({ x: X, y: X.map(v => 1 + 3 * Math.min(v, 2)) }, { model: 'linear' });
  assert.equal(e.ok, false); assert.equal(e.reason, 'exact_fit');
});
