// stats-finish-1 (30 Nov 2026): the last statistics items of the trial, each number against R to 1e-6.
// References: refs-stats-finish-1.json, made by make_refs_stats_finish_1.R beside this file (R 4.3.3, base R only:
// mauchly.test; pf and pchisq with ncp, with uniroot). All data invented.
//   Mauchly's P, as stats::mauchly.test: results/factorial.mjs repeated() and multivariate/repeated.mjs, k = 3, 4, 5, 7.
//   N7: the partial eta squared interval of rmanova is on the Greenhouse-Geisser df (kept; the page now says so), the
//       Huynh-Feldt one in the sensitivity.
//   N10: Cramer's V has no interval when chi-square is at or below the central 2.5% point (chi-square = 0 always is).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadFactorial } from '../factorial.mjs';
import { load as loadTables } from '../tables.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRepeated } from '../../multivariate/repeated.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-stats-finish-1.json', import.meta.url))), TOL = REF.tolerance;
const X = await loadFactorial(), T = await loadTables();
const rm = createRepeated({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist: await loadDist() });
const near = (got, want, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= TOL * Math.max(1, Math.abs(want)), `${what}: Tally ${got}, R ${want}`);
const nearP = (got, want, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= TOL * want, `${what}: Tally ${got}, R ${want}`);   // P purely relative
const columns = c => Array.from({ length: c.k }, (_, j) => ({ name: 'occasion ' + (j + 1), values: c.Y.map(r => r[j]) }));

test('the reference file holds what the job asked for', () => {
  assert.equal(TOL, 1e-6);
  for (const k of [3, 4, 7]) assert.ok(REF.repeated.some(c => c.k === k && !c.groups), 'one group of units, k = ' + k);
  assert.ok(REF.repeated.some(c => c.k >= 4 && Math.abs(c.mauchly.p - c.mauchly.pAnderson3q) > 10 * TOL * c.mauchly.p), 'a case that tells R\'s term from Anderson\'s');
  assert.ok(REF.repeated.some(c => c.intervalGG && c.intervalGG.ci[0] > 0) && REF.repeated.some(c => c.intervalGG && c.intervalGG.ci[0] === 0), 'intervals that start above 0 and at 0');
  assert.equal(REF.cramersV.filter(c => !c.defined).length, 4); assert.equal(REF.cramersV.filter(c => c.defined).length, 4);
});

for (const c of REF.repeated.filter(c => !c.groups)) test(`rmanova ${c.id}: Mauchly as R's mauchly.test, and the partial eta squared interval (N7)`, () => {
  const r = X.repeated(columns(c)), m = r.checks.find(x => x.id === 'sphericity'), v = r.variance, s = r.sensitivity.result;
  assert.ok(r.ok, r.reason);
  near(m.value, c.mauchly.W, 'Mauchly W'); nearP(m.p, c.mauchly.p, 'Mauchly P');
  near(r.test.value, c.F, 'F'); near(r.test.epsilon, c.hf, 'Huynh-Feldt epsilon'); near(s.epsilon, c.gg, 'Greenhouse-Geisser epsilon'); nearP(r.test.p, c.pHF, 'P (Huynh-Feldt)');
  near(v.partialEtaSquared, c.partialEtaSquared, 'partial eta squared');
  // the interval given: Greenhouse-Geisser df, said so by the engine; the Huynh-Feldt one beside it in the sensitivity
  assert.equal(v.correction, 'greenhouse_geisser'); assert.equal(v.dfDiffersFromTest, true); assert.equal(v.approximate, true);
  assert.equal(s.variance.correction, 'huynh_feldt_lecoutre');
  for (const i of [0, 1]) {
    near(v.ci[i], c.intervalGG.ci[i], `interval (GG df) [${i}]`); near(v.lambda[i], c.intervalGG.lambda[i], `lambda (GG df) [${i}]`);
    near(s.variance.ci[i], c.intervalHF.ci[i], `interval (HF df) [${i}]`); near(s.variance.lambda[i], c.intervalHF.lambda[i], `lambda (HF df) [${i}]`);
  }
});

for (const c of REF.repeated) test(`multivariate repeatedMeasures ${c.id}: Mauchly as R's mauchly.test`, () => {
  const names = Array.from({ length: c.k }, (_, j) => 't' + (j + 1)), data = Object.fromEntries(names.map((nm, j) => [nm, c.Y.map(r => r[j])]));
  if (c.groups) data.g = c.groups;
  const r = rm.repeatedMeasures(data, { responses: names, within: { time: names.map((_, j) => String(j + 1)) }, between: { terms: c.groups ? ['g'] : [] } });
  assert.equal(r.sphericity.length, 1);
  near(r.sphericity[0].W, c.mauchly.W, 'Mauchly W'); nearP(r.sphericity[0].p, c.mauchly.p, 'Mauchly P');
});

for (const c of REF.cramersV) test(`chisq ${c.id}: Cramer's V interval ${c.defined ? 'as R' : 'not defined (N10)'}`, () => {
  const labels = c.table[0].map((_, j) => 'outcome ' + (j + 1));
  const r = T.chisq(c.table.map((row, i) => ({ name: 'group ' + (i + 1), values: row.flatMap((n, j) => Array(n).fill(labels[j])) }))), v = r.standardised;
  assert.ok(r.ok, r.reason);
  near(r.test.value, c.chi2, 'chi-square'); assert.equal(r.test.df, c.df);
  if (c.defined) for (const i of [0, 1]) { near(v.ci[i], c.ci[i], `V interval [${i}]`); near(v.lambda[i], c.lambda[i], `lambda [${i}]`); }
  else { assert.equal(v.ci, null); assert.equal(v.reason, 'chi_square_too_small'); assert.ok(Number.isFinite(v.estimate), 'the point is still given'); }
});
