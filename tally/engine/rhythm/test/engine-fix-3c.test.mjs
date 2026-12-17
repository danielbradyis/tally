// Job engine-fix-3c: row left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge6/f06-cosinor-mesor.mjs. R 4.3.3: lm and qt(alpha / 2, 9, lower.tail = FALSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCosinor } from '../cosinor.mjs';

test('cosinor mesor limits at a tiny alpha: the t quantile from the upper tail (R: 1.6098121285, 17.9656283792 at 1e-10; -39.4138703742, 58.9893108819 at 1e-17)', async () => {
  const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), cos = createCosinor({ la, dist: await loadDist() });
  // set.seed(3); t <- seq(0, 22, by = 2); y <- 10 + 3 * cos(2 * pi * t / 24 - 1) + rnorm(12)
  const t = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22], y = [10.658973501684535, 12.373427322148736, 13.255447423216905, 11.372281068508556, 11.571535115657611, 9.888583853998119, 8.464510814007852, 8.450657167688064, 5.7844833774463593, 8.7429557676661975, 7.879466114493626, 9.0103215197677748];
  const unit = t.map((_, i) => 'u' + i), near = (got, want, what) => assert.ok(Math.abs(got - want) <= 1e-8 * Math.abs(want), `${what}: got ${got}, R ${want}`);
  const a = cos(t, y, { period: 24, alpha: 1e-10, unit }); near(a.mesorLower, 1.6098121285125941, 'lower, 1e-10'); near(a.mesorUpper, 17.965628379201462, 'upper, 1e-10');
  const b = cos(t, y, { period: 24, alpha: 1e-17, unit }); near(b.mesorLower, -39.413870374165242, 'lower, 1e-17'); near(b.mesorUpper, 58.989310881879291, 'upper, 1e-17'); // were NaN, NaN
});
