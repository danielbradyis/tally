// Batch 3, step 0 (24 Nov 2026), "test what exists first": edRatio's Fieller limits, which the parallel-line and
// slope-ratio assays build on. Rule that always holds: each Fieller limit r solves
// (a - r b)^2 = t^2 (va - 2 r cab + r^2 vb), a = ED1, b = ED2, covariance carried from (ED.1, R) by the delta method;
// here the covariance of (a, b) is rebuilt independently of the engine's algebra. Also the level: a higher level gives a
// wider interval that holds the narrower. Run: node --test engine/nls/test/batch3-existing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, STATE } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const nls = createNls({ la, ...dist });
const er = JSON.parse(readFileSync(here('./refs-edratio.json'), 'utf8')).cases['G3.edratio.ll4.1'];
const X = er.data.x, fa = nls.fit('LL4', X, er.data.yA), fb = nls.fit('LL4', X, er.data.yB);

function quadratic(r, level) {
  const f = r.fit, i = f.covNames.indexOf('ED.1'), k = f.covNames.indexOf('R'), V = f.cov, a = f.estimates['ED.1'], R = f.estimates.R, b = a / R;
  // b = a / R: gradient of (a, b) in (a, R) is [[1, 0], [1 / R, -a / R^2]]
  const G = [[1, 0], [1 / R, -a / (R * R)]], S = [[V[i][i], V[i][k]], [V[k][i], V[k][k]]];
  const C = [0, 1].map(p => [0, 1].map(q => G[p][0] * (S[0][0] * G[q][0] + S[0][1] * G[q][1]) + G[p][1] * (S[1][0] * G[q][0] + S[1][1] * G[q][1])));
  const t = dist.tInv(1 - (1 - level) / 2, f.df);
  return lim => { const lhs = (a - lim * b) ** 2, rhs = t * t * (C[0][0] - 2 * lim * C[0][1] + lim * lim * C[1][1]); return Math.abs(lhs - rhs) / Math.max(lhs, rhs); };
}

for (const p of [50, 10, 90]) test(`edRatio ED${p}: both Fieller limits solve Fieller's quadratic, and bracket the estimate`, () => {
  const r = nls.edRatio(fa, fb, p);
  assert.equal(r.status, 'ok'); assert.equal(r.fieller.lo.state, STATE.VALUE); assert.equal(r.fieller.hi.state, STATE.VALUE);
  const q = quadratic(r, 0.95);
  assert.ok(q(r.fieller.lo.value) < 1e-8, `lo residual ${q(r.fieller.lo.value)}`); assert.ok(q(r.fieller.hi.value) < 1e-8, `hi residual ${q(r.fieller.hi.value)}`);
  assert.ok(r.fieller.lo.value < r.estimate && r.estimate < r.fieller.hi.value);
  assert.ok(r.fieller.g > 0 && r.fieller.g < 1);
});
test('edRatio Fieller: 99% limits hold the 95% limits, which hold the 90% limits; each solves its own quadratic', () => {
  const [a, b, c] = [0.9, 0.95, 0.99].map(level => { const r = nls.edRatio(fa, fb, 50, { level }); const q = quadratic(r, level); assert.ok(q(r.fieller.lo.value) < 1e-8 && q(r.fieller.hi.value) < 1e-8, 'level ' + level); return r.fieller; });
  assert.ok(c.lo.value < b.lo.value && b.lo.value < a.lo.value && a.hi.value < b.hi.value && b.hi.value < c.hi.value);
  assert.ok(a.g < b.g && b.g < c.g);
});
