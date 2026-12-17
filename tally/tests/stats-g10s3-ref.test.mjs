// Job stats-g10-s3 (rows 10.2, 10.11, 10.24, 10.25): the stored engine answers agree with the independent reference (SciPy and statsmodels, written from the published formulas),
// and the engine today still gives the stored answers. Decisions: docs/jobs/g10-s3/DECISIONS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { load } from '../engine/results/index.mjs';
const J = f => JSON.parse(readFileSync(new URL('../docs/jobs/g10-s3/' + f, import.meta.url), 'utf8'));
const E = J('engine-answers.json'), R = J('reference-answers.json'), D = J('datasets.json'), A = await load();
test('every quantity on screen agrees with the reference (compare.mjs exits 0: no material difference)', () => {
  const o = execFileSync(process.execPath, [new URL('../docs/jobs/g10-s3/compare.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  assert.match(o, /\d+ checks, 0 differences/);
});
test('the reference covers the saved answers of every id', () => { for (const k of ['ic50_ll4_ll4', 'ic50_ll4_ll3', 'partial', 'runs', 'ptest_b', 'ptest_e', 'resid_ll4', 'resid_line', 'robust_ll4', 'robust_ll4_q5', 'robust_clean', 'pois_noexp', 'pois_exp', 'pois_over']) assert.ok(R[k], k); assert.ok(Object.keys(E).length >= 20); });
const near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-9), `${w}: ${a} vs ${b}`);
test('the engine today reproduces the stored answers', () => {
  const d = D.ic50_ll4;
  near(A['ic50-relative']({ model: 'LL4', ...d }, { level: 0.95 }).estimate, E.ic50_ll4_ll4_relative.estimate, 1e-9, 'relative IC50');
  near(A['ic50-absolute']({ model: 'LL4', ...d }, { response: 50, level: 0.95 }).estimate, E.ic50_ll4_ll4_absolute.estimate, 1e-9, 'absolute IC50');
  assert.equal(A['ic50-rules']({ model: 'LL4', ...D.ic50_partial }, {}).relative.ok, false);
  near(A['ic50-across-runs']({ values: D.runs.values }, { unit: D.runs.unit }).geometricMean, E.runs.geometricMean, 1e-9, 'geometric mean');
  near(A['curve-parameter-test']({ model: 'LL4', ...d, parameter: 'b', value: 1 }, {}).p, E.ptest_b.p, 1e-9, 'P');
  near(A.curve_residual_tests({ form: 'LL4', ...d }, {}).rss, E.resid_ll4.rss, 1e-9, 'rss');
  near(A.curve_robust({ form: 'LL4', ...D.robust_ll4 }, { q: 0.01 }).robust.rsdr, E.robust_ll4.robust.rsdr, 1e-9, 'RSDR');
  near(A.curve_poisson({ form: 'EXP', ...D.pois_over }, {}).deviance, E.pois_over.deviance, 1e-9, 'deviance');
});
