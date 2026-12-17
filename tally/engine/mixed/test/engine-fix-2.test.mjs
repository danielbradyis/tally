// Fault confirmed in R by docs/jobs/engine-review-2026-11-29/verify-out/REPORT.md (row 14): the denominator df of a
// Satterthwaite F test with several numerator df. Reference: engine-fix-2-satterthwaite-r.json, made by
// engine-fix-2-satterthwaite.R (R 4.3.3, lmerTest 3.1.3, lme4 1.1.35.1), data engine-fix-2-mixed-data.json.
// Fai and Cornelius depends on the rows that state the hypothesis. The engine makes them orthonormal on the caller's
// coefficients, which is lmerTest::contestMD on unit rows (checked here). lmerTest's anova() uses its own rows
// (not orthonormal: show_tests), so its DenDF (anovaDdf: 41.6441 in case 2 against 41.8929) is not reproduced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';

const here = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const mixed = createMixed({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const all = json('engine-fix-2-mixed-data.json'), R = json('engine-fix-2-satterthwaite-r.json').cases;
const near = (got, want, rel, label) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, R ${want}`);

for (const tag of Object.keys(all)) test(`row 14, ${tag}: Satterthwaite F of a 3-level factor has the denominator df of lmerTest contestMD on unit rows`, () => {
  const f = mixed.fit({ response: 'y', terms: ['f'], random: [{ group: 's' }] }, all[tag]);
  assert.equal(f.ok, true);
  const s = mixed.anova(f, { df: 'satterthwaite' })[0], e = R[tag];
  near(s.F, e.F, 1e-6, 'F'); near(s.ddf, e.ddf, 1e-6, 'ddf'); near(s.p, e.p, 1e-5, 'p');
  [[0, 1, 0], [0, 0, 1]].forEach((r, i) => near(mixed.test(f, [r], { df: 'satterthwaite' }).ddf, e.singleRowDf[i], 1e-6, 'single-row df ' + i));
  // the same hypothesis stated by other rows gives the same answer
  const other = mixed.test(f, [[0, 1, 1], [0, 2, -3]], { df: 'satterthwaite' });
  near(other.ddf, e.ddf, 1e-6, 'ddf, other rows'); near(other.F, e.F, 1e-6, 'F, other rows');
  // round 1, item 4: the result states the convention (several rows only)
  assert.equal(s.dfConvention, 'fai_cornelius_orthonormal_rows'); assert.equal(other.dfConvention, 'fai_cornelius_orthonormal_rows');
  assert.equal(mixed.test(f, [[0, 1, 0]], { df: 'satterthwaite' }).dfConvention, undefined);
  // the gap to lmerTest's anova() rows is recorded, not hidden
  assert.ok(Math.abs(s.ddf - e.anovaDdf) / e.anovaDdf < 0.01);
});
