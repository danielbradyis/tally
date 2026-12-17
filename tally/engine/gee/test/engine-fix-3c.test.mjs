// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge2 (gee-edge.mjs, gee-boundary3.R). R 4.3.3, geepack 1.3.13.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../gee.mjs';

const here = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist(), gee = createGee({ la, dist });
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('gee.mjs binomial: a small fitted probability at a finite estimate is not separation (glm and geeglm slope 3.5546462, smallest fitted 4.47e-13; gee-boundary3.R)', () => {
  const d = json('engine-fix-3c-boundary.json');
  for (const correlation of ['independence', 'exchangeable']) { // both were refused 'separation'
    const f = gee.fit({ response: 'y', terms: ['x'], cluster: 'id', family: 'binomial', correlation }, d);
    assert.equal(f.ok, true, correlation + ': ' + f.reason);
    if (correlation === 'independence') near(f.coefficients[1], 3.5546462, 'slope', 1e-7);
  }
  // true separation is still refused
  const s = { id: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6], x: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], y: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1] };
  assert.equal(gee.fit({ response: 'y', terms: ['x'], cluster: 'id', family: 'binomial', correlation: 'independence' }, s).reason, 'separation');
});

test('gee.mjs unstructured: the positions are the ranks of the time values (months 0, 6, 12 fit as visits 0, 1, 2)', () => {
  const d = json('engine-fix-3c-unstructured.json'), model = (time) => ({ response: 'y', terms: ['month'], cluster: 'id', family: 'gaussian', time, correlation: 'unstructured' });
  const byVisit = gee.fit(model('visit'), { ...d, visit: d.month.map((m) => m / 6) }), byMonth = gee.fit(model('month'), d); // byMonth was refused 'too-many-correlations' (13 positions)
  assert.equal(byVisit.ok, true); assert.equal(byMonth.ok, true, byMonth.reason);
  byVisit.coefficients.forEach((b, j) => near(byMonth.coefficients[j], b, 'coefficient ' + j, 1e-12));
  assert.deepEqual(byMonth.alpha, byVisit.alpha); assert.equal(byMonth.alpha.length, 3); assert.deepEqual(byMonth.timeValues, [0, 6, 12]);
  // months 0.5, 6.25, 12 (not whole numbers) fit too
  assert.equal(gee.fit(model('m2'), { ...d, m2: d.month.map((m) => (m === 0 ? 0.5 : m === 6 ? 6.25 : 12)) }).ok, true);
});
