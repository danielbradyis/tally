// Review round 1 of the wire-three job (4 Dec 2026): the engine's 95% CIs that had no second tool, saved before any
// reference is run: the adjusted means of ANCOVA and the additive model (the bars of Figure 1) and the profile-likelihood
// CIs of the Cox model's hazard ratios, for the one-page sheets' data and the Result page tests' data. It also writes each
// data set as a CSV, so the reference script reads exactly these values. Output: engine-numbers.json and data-*.csv here.
// Run from tally/: node engine/results/test/wire-three-ci/engine-numbers.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getWorld, csvText, runSpec } from '../../../../tools/one-pagers/lib.mjs';
import { SPECS } from '../../../../tools/one-pagers/specs.mjs';
import { CASES } from '../../../../tests/wire-three-data.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const W = await getWorld();
globalThis.TallyEngineA = W.A;

/* a Result page test case, run as the Report page runs it (tests/wire-three-report.test.mjs reportOf) */
async function runCase(c) {
  const { A, Adapter, Report, X, D } = W, n = c.cols[0].cells.length;
  const csv = csvText(c.cols.map(x => x.name), Array.from({ length: n }, (_, i) => c.cols.map(x => x.cells[i])));
  const t = D.tableFromText(csv, 'Example');
  X.applyMeta(t, { cols: c.cols.map(() => ({})), marks: {} });
  t.meta.labels = { cols: c.roles, sheet: c.sheet || { layout: 'long', differs: 'given', together: false } };
  const answers = { org: 'mouse', groups: c.order, measure: c.cols.find((_, j) => c.roles[j].role === 'measure').name.replace(/\s*\(.*$/, ''), flow: { rows: {}, choice: Object.assign({ id: c.id, k: c.order.length, factors: 'one' }, c.choice) } };
  const p = { id: 'p-1', name: 'Example', title: 'Example', plan: { answers, sealed: null },
    result: { ok: true, at: '2026-12-05T10:00:00.000Z', planned: { id: c.id, test: c.id, alpha: 0.05, pairs: 1, control: c.order[0] }, primary: { test: c.id, result: { ok: true } } }, runs: [] };
  const cc = await Report.compute(t, p, A, Adapter, X);
  if (cc.reason) throw new Error(c.id + ': ' + cc.reason);
  const first = cc.results[Object.keys(cc.results)[0]];
  return { csv, primary: first.primary.result };
}
const means = pr => pr.adjustedMeans.rows.map(m => ({ name: m.name, estimate: m.estimate, se: m.se, ci: m.ci }));
const hrs = pr => pr.effect.contrasts.map(q => ({ of: q.of, at: q.at, logEstimate: q.logEstimate, estimate: q.estimate, interval: q.interval, ci: q.ci }));

const out = { made: new Date().toISOString().slice(0, 10), what: 'Tally engine 95% CIs, saved before the R reference was run', sets: {} };
for (const id of ['ancova', 'additive', 'cox3']) {
  const r = await runSpec(SPECS[id].spec);
  if (!r.ok) throw new Error(id + ': ' + r.reason);
  fs.writeFileSync(path.join(here, `data-sheet-${id}.csv`), SPECS[id].spec.csv);
  out.sets['sheet-' + id] = id === 'cox3' ? { hazardRatios: hrs(r.primary) } : { dfResidual: r.primary.test.df[1], adjustedMeans: means(r.primary) };
}
for (const id of ['ancova', 'additive', 'cox3']) {
  const r = await runCase(CASES[id]());
  fs.writeFileSync(path.join(here, `data-page-${id}.csv`), r.csv);
  out.sets['page-' + id] = id === 'cox3' ? { hazardRatios: hrs(r.primary) } : { dfResidual: r.primary.test.df[1], adjustedMeans: means(r.primary) };
}
fs.writeFileSync(path.join(here, 'engine-numbers.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out.sets, null, 0));
