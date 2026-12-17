// Step 0 of catalogue 26.5 (batch D, 25 Nov 2026): the existing pieces the data generator is built on, checked before
// any new code. The distributions module against SciPy (tally/docs/jobs/partly-finish/d/refs-generate.json) and the
// seeded generator's determinism. Run: node --test tally/engine/resampling/test/generate-existing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';
import { createRng } from '../rng.mjs';

const dist = await loadDist();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/refs-generate.json', import.meta.url), 'utf8'));
const close = (a, b, m, tol) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-300, Math.abs(b)) + 1e-300, `${m}: ${a} vs ${b}`);

test('existing norm_quantile matches SciPy norm.ppf from 1e-12 to 1 - 1e-12', () => {
  REF.u.forEach((u, i) => close(dist.norm_quantile(u), REF.normQuantile[i], 'u ' + u, 1e-9));
});

test('existing CDFs of the count distributions match SciPy (Poisson, negative binomial, binomial)', () => {
  for (const c of REF.cases.filter(x => x.cdfAt)) {
    const f = c.dist === 'poisson' ? k => dist.pois_cdf(k, c.params.mean) : c.dist === 'negbin' ? k => dist.nbinom_cdf(k, c.params.size, c.resolved.prob) : k => dist.binom_cdf(k, c.params.trials, c.params.p);
    c.cdfAt.forEach((k, i) => close(f(k), c.cdf[i], `${c.name} cdf(${k})`, 1e-10));
  }
});

test('existing seeded generator: the same seed and stream give the same uniforms, all in [0, 1); streams differ', () => {
  const a = createRng(123), b = createRng(123), c = createRng(123, 1), d = createRng(124);
  const xa = Array.from({ length: 1000 }, () => a.uniform()), xb = Array.from({ length: 1000 }, () => b.uniform());
  assert.deepEqual(xa, xb); assert.ok(xa.every(v => v >= 0 && v < 1));
  assert.notDeepEqual(xa.slice(0, 5), Array.from({ length: 5 }, () => c.uniform())); assert.notDeepEqual(xa.slice(0, 5), Array.from({ length: 5 }, () => d.uniform()));
});
