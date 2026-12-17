// KM median when the curve is within R's tolerance of 0.5 but not exactly 0.5 (kmhalf-r.R, R survival
// print.survfit / survmean minmin, tolerance sqrt(.Machine$double.eps)). The old engine tested exactly 0.5
// at 1e-12 and gave 5 ('above') and 3 ('below') where R gives 4. Run: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const ref = JSON.parse(readFileSync(new URL('./kmhalf-r.json', import.meta.url), 'utf8'));
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const sv = createSurvival({ la, dist: await loadDist() });
const build = (steps) => {
  const time = [], event = [];
  for (const [t, d, c] of steps) { for (let i = 0; i < d; i++) { time.push(t); event.push(1); } for (let i = 0; i < c; i++) { time.push(t); event.push(0); } }
  return { time, event };
};
for (const name of ['above', 'below']) {
  test(`KM median at S = 0.5 within sqrt(eps), ${name} 0.5: R survfit median and limits`, () => {
    const r = ref[name], g = sv.km(build(r.steps)).groups[0];
    assert.equal(g.n, r.n);
    const s3 = g.survival[g.time.indexOf(3)];
    assert.ok(Math.abs(s3 - r.s3) < 1e-15 && s3 !== 0.5 && Math.abs(s3 - 0.5) > 1e-12 && Math.abs(s3 - 0.5) < Math.sqrt(Number.EPSILON), `S(3) ${s3}`);
    assert.deepEqual([g.median, g.medianLower, g.medianUpper], [r.median, r.medianLower, r.medianUpper]);
    assert.equal(g.medianFlatTo, 5);
  });
}
test('KM median just outside sqrt(eps) of 0.5 (S(3) = 0.5 - 2.8e-8): no midpoint, as R', () => {
  const r = ref.outside, g = sv.km(build(r.steps)).groups[0];
  const s3 = g.survival[g.time.indexOf(3)];
  assert.ok(Math.abs(s3 - r.s3) < 1e-15 && Math.abs(s3 - 0.5) > Math.sqrt(Number.EPSILON) && Math.abs(s3 - 0.5) < 1e-7, `S(3) ${s3}`);
  assert.deepEqual([g.median, g.medianLower, g.medianUpper, g.medianFlatTo], [r.median, r.medianLower, r.medianUpper, null]);
});
