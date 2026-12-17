// Job stats-g10-s4, phase 2: the page path (named columns, the hand-over, the engine adapter) held against the independent reference (docs/jobs/g10-s4/reference.py: numpy and scipy, written from the
// formulas, run with python -I) on every reference dataset, quantity by quantity as the page shows them. Run from tally/: node --test tests/stats-g10s4-ref.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js'); require('../source/web/families/bioassay.js');
const E = require('../source/web/engine-adapter.js');
const A = await load();
const J = n => JSON.parse(readFileSync(new URL('../docs/jobs/g10-s4/' + n, import.meta.url), 'utf8')), D = J('datasets.json'), Rf = J('reference-answers.json');
const LONG = { layout: 'long', differs: 'given', together: false };
const go = async (cols, chosen, options = {}) => { const b = H.build({ cols, labels: { cols: cols.map(() => ({ role: 'none' })), sheet: LONG }, chosen: Object.assign({ factors: 'one', k: 0 }, chosen), options, engine: A }); assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return JSON.parse(JSON.stringify(r.primary.result)); };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page path ${a}, reference ${b}`);
const col = (name, cells) => ({ name, cells: cells.map(v => (v === null ? '' : String(v))) });
for (const [k, key, kind, bmr] of [['benchmark_dose_quantal_a', 'quantal_a', 'quantal', '0.1'], ['benchmark_dose_quantal_b', 'quantal_b', 'quantal', '0.05'], ['benchmark_dose_continuous', 'continuous', 'continuous', '0.05']]) test(k + ': the page path equals the reference', async () => {
  const d = D.benchmark_dose[key], r = Rf[k], g = d.groups;
  const q = kind === 'quantal' ? await go([col('d', g.map(x => x.dose)), col('n', g.map(x => x.n)), col('a', g.map(x => x.affected))], { id: 'benchmark_dose', bdKind: 'quantal', bdBmr: bmr, bdDose: 'd', bdN: 'n', bdAffected: 'a' })
    : await go([col('d', d.dose), col('y', d.response)], { id: 'benchmark_dose', bdKind: 'continuous', bdBmr: bmr, bdDose: 'd', bdResponse: 'y' });
  for (const f of ['bmd', 'bmdl', 'bmdu']) near(q[f], r[f], 1e-5, f); near(q.logLikelihood, r.ll, 1e-6, 'log-likelihood'); near(q.aic, r.aic, 1e-6, 'AIC');
  for (const f of Object.keys(q.parameters)) near(q.parameters[f], r[f], 1e-4, f);
});
for (const [k, key, id, std, lvl] of [['parallelline_ok', 'parallel_ok', 'parallelline', 'S', 0.05], ['parallelline_bad', 'parallel_bad', 'parallelline', 'S', 0.05], ['parallelline_ok_level90', 'parallel_ok', 'parallelline', 'T', 0.1], ['sloperatio_ok', 'slope_ok', 'sloperatio', 'S', 0.05], ['sloperatio_bad', 'slope_bad', 'sloperatio', 'S', 0.05]]) test(k + ': the page path equals the reference', async () => {
  const d = D.assay[key], r = Rf[k], q = await go([col('p', d.prep), col('d', d.dose), col('y', d.response)], { id, alPrep: 'p', alDose: 'd', alResponse: 'y', alStandard: std }, { alpha: lvl });
  near(q.potency, r.potency, 1e-9, 'potency'); near(q.limits[0], r.limits[0], 1e-9, 'lower limit'); near(q.limits[1], r.limits[1], 1e-9, 'upper limit'); near(q.fieller.g, r.g, 1e-9, 'g'); near(q.residual.ms, r.residualMs, 1e-9, 'residual ms');
  const t = q.anova || q.tests; for (const f of Object.keys(r.F)) { near(t[f].F, r.F[f], 1e-5, 'F ' + f); near(t[f].p, r.p[f], 1e-6, 'P ' + f); }
});
for (const [k, key, viab] of [['drug_synergy_grid_syn', 'grid_syn', false], ['drug_synergy_grid_viab', 'grid_viab', true], ['drug_synergy_grid_add', 'grid_add', false]]) test(k + ': the page path equals the reference', async () => {
  const rows = D.drug_synergy[key], r = Rf[k], q = await go([col('a', rows.map(x => x.doseA)), col('b', rows.map(x => x.doseB)), col('y', rows.map(x => x.response))], { id: 'drug_synergy', dsA: 'a', dsB: 'b', dsResponse: 'y', dsResponseIs: viab ? 'viability' : 'inhibition' });
  for (const m of ['bliss', 'hsa', 'loewe', 'zip']) { near(q.summary[m].mean, r.summary[m].mean, 1e-4, m + ' mean'); assert.equal(q.summary[m].cells, r.summary[m].cells, m + ' cells'); }
  for (const c of q.cells) { const x = r.cells.find(z => z.doseA === c.doseA && z.doseB === c.doseB); near(c.bliss.score, x.blissScore, 1e-9, 'bliss'); near(c.hsa.score, x.hsaScore, 1e-9, 'hsa'); if (c.loewe.score !== undefined) near(c.loewe.score, x.loeweScore, 1e-5, 'loewe'); near(c.zip.score, x.zipScore, 1e-4, 'zip'); }
});
