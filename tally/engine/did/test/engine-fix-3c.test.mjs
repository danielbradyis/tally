// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge2 (did-centredSS, did-invert, did-bootstrap2, did-overlap). Each test names its reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createGlm } from '../../glm/glm.mjs';
import { createDid, invert } from '../did.mjs';
import { createEventStudy } from '../event.mjs';

const here = (p) => new URL(p, import.meta.url);
const dist = await loadDist(), la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const did = createDid({ dist, lm: createLm({ la, dist }), glm: createGlm({ la, dist }) }), ev = createEventStudy({ did, dist });
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, want ${want}`);
// the panels of the review scripts (did-centredSS.mjs seed 12345, 30 units; did-invert.mjs seed 777, 40 units)
const panel = (seed, units, c1, c2, bx, xw) => {
  const id = [], t = [], y = [], g = [], x = []; let s = seed; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (let u = 0; u < units; u++) for (let p = 1; p <= 6; p++) { const gg = u < c1 ? 4 : u < c2 ? 5 : 0; id.push(u); t.push(p); g.push(gg); const xv = (rnd() - 0.5) * xw; x.push(xv); y.push(u * 0.1 + p * 0.2 + bx * xv + (gg && p >= gg ? 1 : 0) + (rnd() - 0.5)); }
  return { id, t, y, g, x };
};

test('event.mjs: a covariate on a large offset is not called constant; the estimate does not move (offset 0: 1.08649097189)', () => {
  const d = panel(12345, 30, 10, 20, 0.8, 0.5);
  for (const o of [0, 1e6, 1e8]) { // 1e8 was refused: "it takes a single value" (one-pass sum of squares -2304)
    const sa = ev.sunAbraham({ ...d, x: { x: d.x.map((v) => v + o) } }, {});
    assert.notEqual(sa.ok, false, 'offset ' + o + ' fitted'); near(sa.overall.estimate, 1.08649097189, 'Sun and Abraham at ' + o, o > 1e6 ? 1e-5 : 1e-8);
    near(ev.imputation({ ...d, x: { x: d.x.map((v) => v + o) } }, {}).overall.estimate, 1.07924424066, 'imputation at ' + o, o > 1e6 ? 1e-5 : 1e-8);
  }
  assert.equal(ev.sunAbraham({ ...d, x: { x: d.x.map(() => 1e8) } }, {}).reason, 'collinear-covariates'); // a constant is still refused
});

test('did.mjs invert: the pivot test does not depend on the units (Wald F the same at every scale of y, as R: 1.66556 at every scale; Tally 2.17703)', () => {
  const d = panel(777, 40, 13, 26, 0.5, 1);
  for (const k of [1, 1e-6, 1e-9, 1e6]) { // 1e-6 and below were refused "singular covariance"
    const pt = ev.pretrends({ id: d.id, t: d.t, g: d.g, y: d.y.map((v) => v * k) }, {});
    assert.notEqual(pt.ok, false, 'y x ' + k); near(pt.wald.stat, 2.1770340700534647, 'pretrends F at y x ' + k, 1e-8);
    const at = did.attGt({ id: d.id, t: d.t, y: d.y, g: d.g, x: { x: d.x.map((v) => v * k) } }, {}); // x x 1e-6 was 'no-cells'
    assert.notEqual(at.ok, false, 'x x ' + k); near(did.aggregate(at, 'simple').overall.att, 0.9680056507388313, 'simple ATT at x x ' + k, 1e-7);
  }
  assert.equal(invert([[1, 1], [1, 1]]), null); assert.equal(invert([[1e-20, 1e-20], [1e-20, 1e-20]]), null);
  const I = invert([[4e-18, 1e-18], [1e-18, 3e-18]]); near(I[0][0] * 1e-18, 3 / 11, 'small matrix inverse', 1e-12); // was null
});

test('did.mjs bootstrap band: the critical value does not depend on the units of y (3.03156 at y x 1 and y x 1e-8)', () => {
  const d = panel(777, 40, 13, 26, 0.5, 1), crit = (k) => did.aggregate(did.attGt({ id: d.id, t: d.t, g: d.g, y: d.y.map((v) => v * k) }, {}), 'dynamic', { bootstrap: true, draws: 999, seed: 1 });
  const a = crit(1), b = crit(1e-8); // b was crit NaN, bands NaN, ok true
  near(a.band.crit, 3.03156, 'crit', 1e-5); near(b.band.crit, a.band.crit, 'crit at y x 1e-8', 1e-9); near(b.items[0].bandLower / 1e-8, a.items[0].bandLower, 'band', 1e-7);
});

test('event.mjs sunAbraham: a covariate in small units is not called collinear (x x 1e-9: the same estimate, 1.026098309667)', () => {
  const d = panel(777, 40, 13, 26, 0.5, 1);
  for (const k of [1, 1e-7, 1e-9]) { const sa = ev.sunAbraham({ ...d, x: { x: d.x.map((v) => v * k) } }, {}); assert.notEqual(sa.ok, false, 'x x ' + k); near(sa.overall.estimate, 1.026098309667252, 'x x ' + k, 1e-9); }
});

test('did.mjs attGt with covariates: a cell whose largest fitted propensity is 0.999 or more is marked (did 2.5.1 att_gt dr gives both cells NA, "overlap condition violated")', () => {
  const d = JSON.parse(readFileSync(here('engine-fix-3c-overlap.json'), 'utf8')); // did-overlap.R: largest propensity 0.9999854
  const f = did.attGt({ id: d.id, t: d.t, y: d.y, g: d.g, x: { x: d.x } }, { controlGroup: 'nevertreated', estMethod: 'dr' });
  assert.equal(f.warning, 'weak-overlap'); // was ATT(3,2) 0.726742 and ATT(3,3) 0.226345 with no warning; the estimates are kept, marked
  assert.deepEqual(f.weakOverlapCells.map((c) => [c.g, c.t]), [[3, 2], [3, 3]]); near(f.weakOverlapCells[0].maxPropensity, 0.9999854, 'largest propensity (R glm)', 1e-6);
  assert.ok(f.cells.every((c) => c.weakOverlap === true)); near(f.cells[0].att, 0.726742, 'ATT(3,2) kept', 1e-5);
  const d2 = panel(777, 40, 13, 26, 0.5, 1), ok = did.attGt({ id: d2.id, t: d2.t, y: d2.y, g: d2.g, x: { x: d2.x } }, { estMethod: 'dr' });
  assert.equal(ok.warning, undefined); assert.ok(ok.cells.every((c) => c.weakOverlap === undefined));
});

test('did.mjs: the weak-overlap mark is carried by every aggregate, by groupTime and with the bootstrap band (fix round 1)', () => {
  const d = JSON.parse(readFileSync(here('engine-fix-3c-overlap.json'), 'utf8'));
  const f = did.attGt({ id: d.id, t: d.t, y: d.y, g: d.g, x: { x: d.x } }, { controlGroup: 'nevertreated', estMethod: 'dr' });
  assert.equal(f.overlapWarning, 'weak-overlap');
  const marked = (r, what) => { assert.equal(r.ok, true, what); assert.equal(r.overlapWarning, 'weak-overlap', what); assert.ok(r.warning != null, what + ': warning'); assert.deepEqual(r.weakOverlapCells.map((c) => [c.g, c.t]), [[3, 2], [3, 3]], what); };
  for (const type of ['simple', 'dynamic', 'group', 'calendar']) { // each gave its numbers (simple att 0.226345) with warning null
    marked(did.aggregate(f, type), type); marked(did.aggregate(f, type, { bootstrap: true, draws: 199, seed: 1 }), type + ' with band');
  }
  near(did.aggregate(f, 'simple').overall.att, 0.226345, 'simple ATT, kept and marked', 1e-5);
  marked(did.groupTime(f), 'groupTime'); marked(did.groupTime(f, { bootstrap: true, draws: 199, seed: 1 }), 'groupTime with band');
  assert.ok(did.aggregate(f, 'dynamic').items.every((it) => it.weakOverlap === true)); assert.ok(did.groupTime(f).cells.every((c) => c.weakOverlap === true));
  const d2 = panel(777, 40, 13, 26, 0.5, 1), ok = did.attGt({ id: d2.id, t: d2.t, y: d2.y, g: d2.g, x: { x: d2.x } }, { estMethod: 'dr' });
  for (const r of [did.aggregate(ok, 'simple'), did.aggregate(ok, 'dynamic'), did.groupTime(ok)]) { assert.equal(r.overlapWarning, undefined); assert.equal(r.weakOverlapCells, undefined); }
});

test('event.mjs: a covariate in very large or very small units is not called collinear, and its coefficient comes back in those units (fix round 1; 1e160 and above were refused: the sums of squares overflowed)', () => {
  const d = panel(12345, 30, 10, 20, 0.8, 0.5), at = (k) => ({ ...d, x: { x: d.x.map((v) => v * k) } });
  const s0 = ev.sunAbraham(at(1), {}), i0 = ev.imputation(at(1), {}), p0 = ev.pretrends(at(1), {});
  for (const k of [1e160, 1e300, 1e-200]) {
    const s = ev.sunAbraham(at(k), {}), im = ev.imputation(at(k), {}), pt = ev.pretrends(at(k), {});
    assert.notEqual(s.ok, false, 'Sun and Abraham, x times ' + k); assert.notEqual(im.ok, false, 'imputation, x times ' + k); assert.notEqual(pt.ok, false, 'pretrends, x times ' + k);
    near(s.overall.estimate, s0.overall.estimate, 'Sun and Abraham at ' + k, 1e-9); near(im.overall.estimate, i0.overall.estimate, 'imputation at ' + k, 1e-9); near(pt.wald.stat, p0.wald.stat, 'pretrends F at ' + k, 1e-8);
    for (const [r, r0, what] of [[s, s0, 'SA'], [im, i0, 'imputation'], [pt, p0, 'pretrends']]) {
      near(r.covariates[0].estimate * k / r0.covariates[0].estimate, 1, what + ' covariate coefficient at ' + k, 1e-8); near(r.covariates[0].se * k / r0.covariates[0].se, 1, what + ' covariate SE at ' + k, 1e-7);
    }
  }
});
