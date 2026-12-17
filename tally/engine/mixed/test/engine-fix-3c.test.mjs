// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge3 (mixed2-shift.mjs, mixed2.mjs). R 4.3.3, nlme 3.1.164, mmrm 0.3.19.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRepeated } from '../repeated.mjs';

const here = (p) => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist(), rep = createRepeated({ la, dist });
const near = (got, want, label, rel = 1e-5) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('repeated.mjs: a response on a large level fits as at 0 (nlme gls corSymm + varIdent at y + 1e6: SE 0.4627864, 0.6537427, 0.2041037, 0.175613, logLik -56.01132)', () => {
  const d = JSON.parse(readFileSync(here('engine-fix-3c-shift.json'), 'utf8')), model = { response: 'y', terms: ['arm', 'visit'], repeated: { subject: 'id', time: 'visit', structure: 'unstructured' } };
  const f0 = rep.fit(model, d); assert.equal(f0.ok, true);
  for (const shift of [1e5, 1e6, 1e8, 1e10]) { // 1e6 and 1e7 were 'no-convergence', 1e8 'boundary'
    const f = rep.fit(model, { ...d, y: d.y.map((v) => v + shift) }); assert.equal(f.ok, true, 'shift ' + shift + ': ' + f.reason);
    near(f.logLik, -56.01132, 'logLik at ' + shift, 1e-6); [0.4627864, 0.6537427, 0.2041037, 0.175613].forEach((se, j) => near(f.se[j], se, 'SE ' + j + ' at ' + shift, 2e-5));
    near(f.coefficients[0] - shift, f0.coefficients[0], 'intercept at ' + shift, 1e-6); near(f.coefficients[1], f0.coefficients[1], 'arm at ' + shift, 1e-6);
  }
});

test('repeated.mjs satTest: a single-row df of 2 or less gives denominator df 2, as mmrm and lmerTest (mmrm df_md: F 59.618, ddf 2, p 0.016497)', () => {
  const t = JSON.parse(readFileSync(here('engine-fix-3c-tiny.json'), 'utf8'));
  const f = rep.fit({ response: 'y', terms: ['arm', 'visit'], repeated: { subject: 'id', time: 'visit', structure: 'unstructured' } }, t);
  const row = (j) => { const r = new Array(f.coefficients.length).fill(0); r[j] = 1; return r; };
  const r = rep.test(f, [row(1), row(2)], { df: 'satterthwaite' }); // was refused 'df-not-finite-or-not-positive' (single-row df 2 and 3)
  assert.equal(r.ok, true, r.reason); near(r.F, 59.618, 'F', 1e-4); near(r.ddf, 2, 'ddf', 1e-9); near(r.p, 0.016497, 'p', 1e-4);
});
