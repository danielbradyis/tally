// mlFactor: the starts from each item at its bound are always made for 30 items or fewer (job polish-psych, 26 Nov
// 2026; finding 1 of REVIEW.md and finding 9 of REVIEW-2.md, job partly-b3-psychometrics). Written before the change.
// The case: a resample of the right-or-wrong items (data-e.json 'binary', 50 respondents, seed 11, resample 39) found
// by docs/jobs/partly-b3-psychometrics/check_local_minima.py. Reference, SciPy 1.18.1 (L-BFGS-B over the log
// uniquenesses, bounds 0.005 to 1, Joreskog's start, all one half and 200 random starts; nothing of Tally's engine):
//   four minima: 0.806291, 0.809665, 0.829444, 1.400431; the lowest, 0.806291399555, has item 5 on its floor;
//   Joreskog's start and the start at one half both stop at 0.8096646593, with no item on a bound, so the three
//   starts of the engine agreed there and the starts at the bound were never made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { createBootstrap } from '../../resampling/bootstrap.mjs';
import { mlFactor } from '../mlfactor.mjs';
import { createOmegaInterval } from '../omegaci.mjs';
import { data as dataE } from './helpers.mjs';
import { THURSTONE } from './exact.mjs';

const near = (got, want, tol, label) => assert.ok(typeof got === 'number' && Number.isFinite(got) && Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`);
const C = [[1, 0.018377261547332, 0.322712468098258, 0.094396562640652, 0.223946367873852, 0.18775622181934, 0.063829787234043, 0.104762616693593], [0.018377261547332, 1, -0.062940580669098, -0.104828483672192, -0.211013984535999, 0.112272178284768, -0.018377261547332, 0.183892428122457], [0.322712468098258, -0.062940580669098, 1, 0.402475903612317, -0.053125370863983, 0.081264475083619, 0.197791512705384, 0.1041686658601], [0.094396562640652, -0.104828483672192, 0.402475903612317, 1, -0.03548460946886, 0.1132797262536, 0.074168727789084, 0.157430175924143], [0.223946367873852, -0.211013984535999, -0.053125370863983, -0.03548460946886, 1, 0.521695555726501, -0.054290028575479, 0.494749393297522], [0.18775622181934, 0.112272178284768, 0.081264475083619, 0.1132797262536, 0.521695555726501, 1, -0.007221393146898, 0.399156067190745], [0.063829787234043, -0.018377261547332, 0.197791512705384, 0.074168727789084, -0.054290028575479, -0.007221393146898, 1, 0.233181308124448], [0.104762616693593, 0.183892428122457, 0.1041686658601, 0.157430175924143, 0.494749393297522, 0.399156067190745, 0.233181308124448, 1]];
const LOWEST = 0.806291399555, LOCAL = 0.8096646593;
const PSI = [0.949580582, 0.956041309, 0.997287774, 0.998816557, 0.005, 0.726211654, 0.997144854, 0.753947712];
const LOADINGS = [0.22454269, -0.20966328, -0.05207904, -0.0344012, 0.99749775, 0.52324788, -0.05343357, 0.49603658];

test('a local minimum that the three ordinary starts agree on is left for the lower one on the bound (SciPy reference)', () => {
  const f = mlFactor(C, 1);
  assert.equal(f.error, undefined); assert.equal(f.converged, true);
  assert.ok(f.objective < LOCAL - 0.003, `stopped at ${f.objective}, the local minimum is ${LOCAL}`);
  near(f.objective, LOWEST, 1e-8, 'objective');
  assert.deepEqual(f.atBound, [4]);
  f.uniquenesses.forEach((v, i) => near(v, PSI[i], 2e-6, 'uniqueness ' + i));
  f.loadings.forEach((row, i) => near(row[0], LOADINGS[i], 2e-6, 'loading ' + i));
  assert.equal(f.starts, 3 + 8);
});

test('30 items or fewer: one start per item at its bound is always made; more than 30: the three starts only, as before', () => {
  for (const m of [1, 2, 3]) { const f = mlFactor(THURSTONE, m); assert.equal(f.converged, true); assert.equal(f.starts, 3 + 9, m + ' factors'); }
  // a clean one-factor matrix of 31 items: the three starts agree and none ends on a bound
  const l = Array.from({ length: 31 }, (_, i) => 0.5 + 0.01 * i), big = l.map((a, i) => l.map((b, j) => (i === j ? 1 : a * b)));
  const f = mlFactor(big, 1);
  assert.equal(f.converged, true); assert.equal(f.starts, 3); near(f.objective, 0, 1e-9, 'objective'); assert.deepEqual(f.atBound, []);
  // the same model with 30 items: found as exactly, with every start made
  const small = big.slice(0, 30).map(row => row.slice(0, 30)), g = mlFactor(small, 1);
  assert.equal(g.starts, 33); near(g.objective, 0, 1e-9, 'objective'); g.loadings.forEach((row, i) => near(row[0], l[i], 1e-6, 'loading ' + i));
});

// The bootstrap interval of omega is built on this fit. docs/jobs/polish-psych/make_refs_omegaci_boundstarts.py is the
// Python bootstrap of job partly-b3-psychometrics (same generator and draws, SciPy L-BFGS-B fit, percentile rule and
// BCa written again) with the new start rule. Its cases one, skewed and likert come out exactly as stored in
// refs-omegaci.json; the right-or-wrong case moves (17 of 495 resamples had stopped at a local minimum) and was
// compared at 2e-3 because the two searches disagreed. With the starts at the bound always made they agree to 2e-6.
test('the bootstrap of omega on the right-or-wrong items matches the Python bootstrap with the same start rule to 2e-6', async () => {
  const c = JSON.parse(readFileSync(new URL('../../../docs/jobs/polish-psych/refs-omegaci-boundstarts-binary.json', import.meta.url), 'utf8'));
  const C = createOmegaInterval({ boot: createBootstrap({ dist: await loadDist() }), createRng });
  const r = C.omegaInterval(dataE.binary.rows, { resamples: c.resamples, seed: c.seed, level: c.level });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300)); assert.equal(r.n, c.n); assert.equal(r.resamplesFailed, c.failed);
  let compared = 0;
  for (const name of ['omega', 'omegaStandardized']) {
    const g = r[name], e = c[name], L = 'binary ' + name + ' ', t = (a, b, label) => { compared++; near(a, b, 2e-6, L + label); };
    t(g.estimate, e.estimate, 'estimate'); t(g.standardError, e.standardError, 'standard error'); t(g.bias, e.bias, 'bias');
    t(g.percentile.lower, e.percentile[0], 'percentile lower'); t(g.percentile.upper, e.percentile[1], 'percentile upper');
    t(g.bca.lower, e.bca[0], 'BCa lower'); t(g.bca.upper, e.bca[1], 'BCa upper'); t(g.bca.z0, e.z0, 'z0'); t(g.bca.acceleration, e.acceleration, 'acceleration');
  }
  assert.equal(compared, 18);
});
