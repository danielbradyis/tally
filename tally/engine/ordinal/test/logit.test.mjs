// Predicted probabilities with limits on the logit scale mapped back, and the `at: 'means'` /
// `fill: 'means'` grid (ordinal-8), against logit-refs.json (made by make-logit-refs.py): fits by
// statsmodels polished by Newton on a log-likelihood written in NumPy, covariance from numdifftools'
// Hessian, the logit-scale SE from numdifftools' Jacobian of logit(probability) (Tally uses the
// chain rule se / (p (1 - p)) instead). Rows include cases near 0 and 1 where the probability-scale
// Wald limit leaves 0..1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('logit-refs.json'), 'utf8'));
const DATA = JSON.parse(readFileSync(here('r-margins.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const ord = createOrdinal({ la, dist: await loadDist() });
const columns = (rows) => Object.fromEntries(Object.keys(rows[0]).map((k) => [k, rows.map((r) => r[k])]));
const MODELS = [['polr_logit', 'logit'], ['polr_probit', 'probit'], ['multinom', null]];
const fitOf = (c, link) => { const m = { response: 'y', terms: c.terms }; return link ? ord.fit({ ...m, link }, columns(c.data)) : ord.multinomial(m, columns(c.data)); };
const TOL = 1e-6;
let worst = 0;
function near(got, want, label, bad) {
  assert.equal(got.length, want.length, label + ' length');
  got.forEach((g, i) => { const d = Math.abs(g - want[i]); worst = Math.max(worst, d); if (!(d <= TOL)) bad.push(`${label}[${i}]: got ${g}, ref ${want[i]}`); });
}

test('logit-scale limits against an independent delta method (1e-6), at rows, averaged and at the means', () => {
  let outside = 0;
  for (const r of REF.cases) {
    const c = DATA.cases.find((k) => k.id === r.id);
    for (const [key, link] of MODELS) {
      const f = fitOf(c, link), bad = [], label = r.id + ' ' + key;
      assert.equal(f.ok, true, label);
      assert.ok(Math.abs(f.logLik - r[key].logLik) < 1e-7, label + ' logLik');
      for (const [lk, level] of [['L950', 0.95], ['L999', 0.999]]) {
        const ref = r[key][lk];
        const at = ord.predict(f, { at: r.at, level }), avg = ord.predict(f, { level }), mn = ord.predict(f, { at: 'means', level });
        assert.equal(at.interval, 'logit');
        const flat = (rows, k) => rows.flatMap((x) => x[k]);
        for (const k of ['estimate', 'se', 'lower', 'upper']) {
          near(flat(at.rows, k), ref.at[k], `${label} ${lk} at ${k}`, bad);
          near(avg.average[k], ref.avg[k], `${label} ${lk} avg ${k}`, bad);
          near(mn.rows[0][k], ref.means[k], `${label} ${lk} means ${k}`, bad);
        }
        for (const [k, v] of Object.entries(r.means)) assert.ok(typeof v === 'string' ? mn.grid[k] === v : Math.abs(mn.grid[k] - v) < 1e-12, label + ' grid ' + k);
        // Probability-scale Wald still on request.
        const w = ord.predict(f, { at: r.at, level, interval: 'wald' });
        near(flat(w.rows, 'lower'), ref.at.waldLower, `${label} ${lk} wald lower`, bad);
        near(flat(w.rows, 'upper'), ref.at.waldUpper, `${label} ${lk} wald upper`, bad);
        // Where the reference Wald limit leaves 0..1, the logit limits stay inside and hold the estimate.
        ref.at.waldLower.forEach((wl, i) => {
          if (wl < 0 || ref.at.waldUpper[i] > 1) outside++;
          const lo = flat(at.rows, 'lower')[i], hi = flat(at.rows, 'upper')[i], e = flat(at.rows, 'estimate')[i];
          assert.ok(lo > 0 && hi < 1 && lo < e && e < hi, `${label} ${lk} row ${i} inside`);
        });
        at.rows.forEach((x) => assert.ok(x.beyondRange.every((b) => !b)));
      }
      assert.deepEqual(bad, [], bad.slice(0, 5).join('\n'));
    }
  }
  assert.ok(outside >= 20, 'the reference has rows where the old Wald interval leaves 0..1 (' + outside + ')');
  console.log('worst difference:', worst.toExponential(2), REF.source);
});

test('fill means, degenerate probabilities and errors', () => {
  const A = DATA.cases.find((k) => k.id === 'A'), B = DATA.cases.find((k) => k.id === 'B');
  const fa = fitOf(A, 'logit'), ref = REF.cases.find((k) => k.id === 'A').means;
  const filled = ord.predict(fa, { at: [{ x: 3 }, { x: -1 }], fill: 'means' }), full = ord.predict(fa, { at: [{ x: 3, g: 'a' }, { x: -1, g: 'a' }] });
  assert.deepEqual(filled.rows, full.rows);
  assert.deepEqual(filled.grid, { g: 'a' });
  const cols = ord.predict(fa, { at: { g: ['b', 'c'] }, fill: 'means' });
  assert.ok(Math.abs(cols.grid.x - ref.x) < 1e-12 && !('g' in cols.grid));
  assert.deepEqual(cols.rows, ord.predict(fa, { at: { x: [ref.x, ref.x], g: ['b', 'c'] } }).rows);
  // A null entry is filled like an absent one (review round 1).
  assert.deepEqual(ord.predict(fa, { at: [{ x: 3, g: null }], fill: 'means' }).rows, full.rows.slice(0, 1));
  assert.deepEqual(ord.predict(fa, { at: { x: 3, g: null }, fill: 'means' }).rows, full.rows.slice(0, 1));
  // Without fill a missing variable is still an error; margins take the same grid.
  assert.throws(() => ord.predict(fa, { at: [{ x: 3 }] }), /"g" is missing/);
  const me = ord.margins(fa, { at: 'means', variables: ['x'] });
  assert.equal(me.grid.g, 'a');
  assert.deepEqual(me.effects[0].rows, ord.margins(fa, { at: [{ x: ref.x, g: 'a' }], variables: ['x'] }).effects[0].rows);
  // Case weights enter the mean: doubling the first row's weight equals repeating it.
  const d = columns(A.data), w = d.y.map((_, i) => (i === 0 ? 2 : 1));
  const fw = ord.fit({ response: 'y', terms: A.terms, weights: 'w' }, { ...d, w }), rep = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, [v[0], ...v]]));
  const gw = ord.predict(fw, { at: 'means' }).grid.x, gr = ord.predict(ord.fit({ response: 'y', terms: A.terms }, rep), { at: 'means' }).grid.x;
  assert.ok(Math.abs(gw - gr) < 1e-14 && Math.abs(gw - ref.x) > 1e-6);
  // A probability that is exactly 0 or 1 in floating point has no finite logit: limits = estimate.
  const fb = fitOf(B, 'logit'), far = ord.predict(fb, { at: [{ x: 400, z: 0 }] }).rows[0];
  const k0 = far.estimate.findIndex((p, k) => p === 0 || far.estimate.every((q, j) => j === k || q === 0));
  assert.ok(k0 >= 0, 'a category at 0 or 1');
  far.estimate.forEach((p, k) => { assert.ok(Number.isFinite(far.lower[k]) && far.lower[k] <= p && p <= far.upper[k]); });
  assert.equal(far.lower[k0], far.estimate[k0]); assert.equal(far.upper[k0], far.estimate[k0]);
  // Logit limits with the t critical value of a cluster covariance (G - 1 = 14 df), averaged.
  const d2 = columns(A.data), hold = d2.y.map((_, i) => 'h' + (i % 15));
  const fm = ord.multinomial({ response: 'y', terms: A.terms, cluster: 'h' }, { ...d2, h: hold }), pc = ord.predict(fm, { vcov: 'cluster' }).average;
  const t14 = 2.1447866879169273, ex = (u) => 1 / (1 + Math.exp(-u)); // qt(0.975, 14)
  pc.estimate.forEach((p, k) => { const L = Math.log(p / (1 - p)), h = t14 * pc.se[k] / (p * (1 - p)); assert.ok(Math.abs(pc.lower[k] - ex(L - h)) < 1e-12 && Math.abs(pc.upper[k] - ex(L + h)) < 1e-12); });
  assert.throws(() => ord.predict(fa, { at: 'median' }), /at must be/);
  assert.throws(() => ord.predict(fa, { fill: 'zero' }), /fill must be/);
  assert.throws(() => ord.predict(fa, { interval: 'probit' }), /interval must be/);
});
