// Faults confirmed in R by docs/jobs/engine-review-2026-11-29/verify-out/REPORT.md (rows 1 and 2).
// Reference numbers: R 4.3.3, MASS 7.3.60.0.1 (checks/glm-binomial-loglik.R, checks/glm-negbin-fixed-theta.R,
// the second run to its fixed point: glm.control(epsilon = 1e-17, maxit = 60)).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm } from '../glm.mjs';

const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const glm = createGlm({ la, dist: await loadDist() });
const near = (got, want, rel, label) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, R ${want}`);

test('row 1: binomial logLik and AIC for a proportion response with prior weights (R glm)', () => {
  const x = [1, 2, 3], w = [10, 10, 10];
  const f = glm.fit({ response: 'y', terms: ['x'], family: 'binomial', weights: 'w' }, { y: [0.2, 0.5, 0.9], w, x });
  assert.equal(f.ok, true);
  near(f.logLik, -3.64768311559, 1e-9, 'logLik');
  near(f.aic, 11.29536623118, 1e-9, 'aic');
  assert.ok(!f.warnings.includes('non-integer-response'), 'weight x proportion is whole here');
  // 10 x 0.25 is not a whole number: R rounds the count and warns
  const g = glm.fit({ response: 'y', terms: ['x'], family: 'binomial', weights: 'w' }, { y: [0.25, 0.5, 0.9], w, x });
  near(g.logLik, -3.70995969066, 1e-9, 'logLik (rounded count)');
  near(g.aic, 11.41991938133, 1e-9, 'aic (rounded count)');
  assert.ok(g.warnings.includes('non-integer-response'));
});

test('row 2: negative binomial with theta fixed follows R summary.glm (dispersion estimated, t); dispersion "fixed" keeps 1 and z', () => {
  const d = { y: [0, 1, 3, 2, 8, 5, 12, 20], x: [1, 2, 3, 4, 5, 6, 7, 8] };
  const f = glm.fit({ response: 'y', terms: ['x'], family: 'negativeBinomial', theta: 2 }, d);
  assert.equal(f.ok, true);
  near(f.coefficients[1], 0.4988153470827, 1e-9, 'coef');
  near(f.dispersion, 0.329114451484, 1e-8, 'dispersion');
  near(f.se[0], 0.50467520962703, 1e-8, 'se intercept');
  near(f.se[1], 0.08787055318947, 1e-8, 'se x');
  near(f.statistic[1], 5.676706575491, 1e-8, 't');
  near(f.pValues[1], 0.001287206194333, 1e-7, 'p');
  near(f.pValues[0], 0.111173460656459, 1e-7, 'p intercept');
  assert.equal(f.statisticType, 't');
  assert.equal(f.dispersionEstimated, true);
  near(f.logLik, -18.09246541699, 1e-9, 'logLik');
  near(f.aic, 40.18493083398, 1e-9, 'aic');
  const g = glm.fit({ response: 'y', terms: ['x'], family: 'negativeBinomial', theta: 2, dispersion: 'fixed' }, d);
  assert.equal(g.dispersion, 1);
  assert.equal(g.statisticType, 'z');
  near(g.se[1], 0.1531686498562, 1e-8, 'se x, dispersion 1'); // summary(f, dispersion = 1)
  near(g.pValues[1], 0.001127388124405, 1e-7, 'p, dispersion 1');
});

// Fix round 1, item 3. R 4.3.3: y <- c(0,1,0,1,1); x <- 1:5; w <- c(2.5,1.5,3,2,4.5);
// f <- glm(y ~ x, binomial, weights = w, control = glm.control(epsilon = 1e-14, maxit = 100)); logLik(f); AIC(f)
// (warning: non-integer #successes in a binomial glm!)
test('row 1 (round 1): 0/1 response with non-integer prior weights follows R binomial()$aic too, with the warning', () => {
  const f = glm.fit({ response: 'y', terms: ['x'], family: 'binomial', weights: 'w' }, { y: [0, 1, 0, 1, 1], x: [1, 2, 3, 4, 5], w: [2.5, 1.5, 3, 2, 4.5] });
  assert.equal(f.ok, true);
  near(f.deviance, 10.70048182589, 1e-9, 'deviance');
  near(f.logLik, -6.041127493837, 1e-9, 'logLik');
  near(f.aic, 16.08225498767, 1e-9, 'aic');
  assert.ok(f.warnings.includes('non-integer-response'));
  // whole-number weights: no warning, and the same value as before (w log(mu) terms only)
  const g = glm.fit({ response: 'y', terms: ['x'], family: 'binomial', weights: 'w' }, { y: [0, 1, 0, 1, 1], x: [1, 2, 3, 4, 5], w: [2, 1, 3, 2, 4] });
  assert.ok(!g.warnings.includes('non-integer-response'));
  near(g.logLik, -g.deviance / 2, 1e-12, 'logLik = -deviance / 2 for 0/1 rows with whole weights');
});
