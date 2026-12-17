// Review round 1 of the wire-three job (4 Dec 2026): the 95% CIs that had no second tool now have one. The adjusted means'
// CIs of ANCOVA and the additive model (the bars of Figure 1) and the profile-likelihood CIs of the Cox model's hazard
// ratios, for the one-page sheets' data and the Result page tests' data, equal R's (emmeans; survival::coxph with Efron ties
// and a profile by offset) in engine/results/test/wire-three-ci/reference.json, made by reference.R from the published methods.
// The engine is run live here; engine-numbers.json is the copy saved before R was run.
// Run from tally/: node --test tests/wire-three-ci.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getWorld, csvText, runSpec } from '../tools/one-pagers/lib.mjs';
import { SPECS } from '../tools/one-pagers/specs.mjs';
import { CASES } from './wire-three-data.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'engine', 'results', 'test', 'wire-three-ci');
const REF = JSON.parse(fs.readFileSync(path.join(dir, 'reference.json'), 'utf8')).sets;
const SAVED = JSON.parse(fs.readFileSync(path.join(dir, 'engine-numbers.json'), 'utf8')).sets;
const W = await getWorld();
globalThis.TallyEngineA = W.A;

async function runCase(c) {
  const { A, Adapter, Report, X, D } = W, n = c.cols[0].cells.length;
  const t = D.tableFromText(csvText(c.cols.map(x => x.name), Array.from({ length: n }, (_, i) => c.cols.map(x => x.cells[i]))), 'Example');
  X.applyMeta(t, { cols: c.cols.map(() => ({})), marks: {} });
  t.meta.labels = { cols: c.roles, sheet: c.sheet || { layout: 'long', differs: 'given', together: false } };
  const answers = { org: 'mouse', groups: c.order, measure: c.cols.find((_, j) => c.roles[j].role === 'measure').name.replace(/\s*\(.*$/, ''), flow: { rows: {}, choice: Object.assign({ id: c.id, k: c.order.length, factors: 'one' }, c.choice) } };
  const p = { id: 'p-1', name: 'Example', title: 'Example', plan: { answers, sealed: null },
    result: { ok: true, at: '2026-12-05T10:00:00.000Z', planned: { id: c.id, test: c.id, alpha: 0.05, pairs: 1, control: c.order[0] }, primary: { test: c.id, result: { ok: true } } }, runs: [] };
  const cc = await Report.compute(t, p, A, Adapter, X);
  assert.equal(cc.reason, undefined, String(cc.reason));
  return cc.results[Object.keys(cc.results)[0]].primary.result;
}
/* far finer than the 2 to 3 decimals shown */
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${what}: engine ${a}, R ${b}`);

function sameMeans(pr, key) {
  const R = REF[key].adjustedMeans;
  assert.equal(pr.adjustedMeans.rows.length, R.length, key + ': number of groups');
  pr.adjustedMeans.rows.forEach((m, i) => {
    assert.equal(String(m.name), R[i].name, key + ': group order');
    close(m.estimate, R[i].estimate, `${key} ${m.name} adjusted mean`);
    close(m.ci[0], R[i].ci[0], `${key} ${m.name} lower 95% limit`); close(m.ci[1], R[i].ci[1], `${key} ${m.name} upper 95% limit`);
    close(m.ci[0], SAVED[key].adjustedMeans[i].ci[0], `${key} ${m.name} saved lower limit`);
  });
}
function sameHazards(pr, key) {
  const R = REF[key].hazardRatios, cons = pr.effect.contrasts;
  assert.equal(cons.length, R.length, key + ': number of hazard ratios');
  for (const r of R) {
    const q = cons.find(c => c.at && c.at.B === r.at.B && c.at.C === r.at.C);
    assert.ok(q, `${key}: hazard ratio in ${r.at.B}, ${r.at.C}`);
    assert.deepEqual(q.of.map(String), r.of, key + ': which against which');
    assert.equal(q.interval, 'profile', key + ': profile-likelihood interval');
    close(q.estimate, r.estimate, `${key} HR ${r.at.B} ${r.at.C}`);
    close(q.ci[0], r.ci[0], `${key} HR ${r.at.B} ${r.at.C} lower 95% limit`); close(q.ci[1], r.ci[1], `${key} HR ${r.at.B} ${r.at.C} upper 95% limit`);
  }
}

for (const id of ['ancova', 'additive', 'cox3']) {
  test(`95% CIs equal R's: one-page sheet of ${id}`, async () => {
    const r = await runSpec(SPECS[id].spec);
    assert.equal(r.ok, true, String(r.reason));
    if (id === 'cox3') {
      sameHazards(r.primary, 'sheet-cox3');
      for (const q of REF['sheet-cox3'].hazardRatios) assert.ok(r.text.replace(/[\u00a0\u202f]/g, " ").includes(`hazard ratio ${q.estimate.toFixed(2)}, 95% CI ${q.ci[0].toFixed(2)} to ${q.ci[1].toFixed(2)};`), `sheet text shows R's interval ${q.ci.map(v => v.toFixed(2)).join(' to ')}`);
    } else sameMeans(r.primary, 'sheet-' + id);
  });
  test(`95% CIs equal R's: Result page data of ${id}`, async () => {
    const pr = await runCase(CASES[id]());
    if (id === 'cox3') sameHazards(pr, 'page-cox3'); else sameMeans(pr, 'page-' + id);
  });
}
