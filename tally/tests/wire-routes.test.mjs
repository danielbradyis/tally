// Job allow-for, last routes (6 Dec 2026): crossovertime with shared holders (each one given every condition in turn, several to a vial; the
// Lin-Wei holder-robust variance and the few-cluster rule, engine/results/survival3.mjs). Data and reference: engine/results/test/
// refs-survival3-holder.json "two" (R survival coxph with cluster(holder)). Run from tally/: node --test tests/wire-routes.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js']) require(web(f));
const H = require(web('handover.js')), Ad = require(web('engine-adapter.js')), Reg = require(web('families/registry.js'));
require(web('families/crossovertime.js'));
const A = await load();
const unbox = o => (Array.isArray(o) ? (o.length === 1 && typeof o[0] !== 'object' ? o[0] : o.map(unbox)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unbox(v)])) : o);
export const HREF = unbox(JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-survival3-holder.json'), 'utf8')));
const arr = v => (Array.isArray(v) ? v : [v]);
export function heldTimeCase() {
  const d = HREF.two.data;
  return { id: 'crossovertime', order: ['A', 'B'],
    cols: [{ name: 'Fly', cells: d.subject.slice() }, { name: 'Vial', cells: d.holder.slice() }, { name: 'Diet', cells: d.condition.slice() }, { name: 'Period', cells: d.period.map(String) }, { name: 'Days to the event', cells: d.time.map(String) }, { name: 'Event', cells: d.event.map(e => (e ? 'yes' : 'no')) }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'date' }, { role: 'measure' }, { role: 'event' }], sheet: { layout: 'long', differs: 'given', together: true },
    choice: { period: true, factors: 'one', k: 2, cluster: true, recognisable: true } };
}
const NAME = 'One stratum per fly, clusters by vial: Cox model stratified by each one, with the condition and the period';
/* the name the chooser really gives (tools/session-tester/choice.js: the prefix, then TEST_NAMES.crossovertime with its effect in brackets);
   the name above missed the brackets, so the plan refused every real path (job dead-paths, 6 Dec 2026) */
require('../tools/session-tester/choice.js'); const C = globalThis.TrialChoice, CHOSEN = 'One stratum per fly, clusters by vial: ' + C.TEST_NAMES.crossovertime;

test('crossovertime with shared holders: the chooser\'s name and choice run as chosen; the engine on the hand-over\'s input gives R coxph cluster(holder)', async () => {
  const F = Reg.of('crossovertime');
  assert.equal(F.named('crossovertime').includes(NAME), true);
  assert.equal(F.named('crossovertime').includes(CHOSEN), true, 'the chooser\'s own name');
  assert.equal(F.plans({ id: 'crossovertime', k: 2, period: true, cluster: true, factors: 'one' }, ['A', 'B']), true);
  const c = heldTimeCase(), b = H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: 'crossovertime', name: NAME }, c.choice), options: { order: c.order } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const r = await Ad.run(A, b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const pr = r.primary.result, e = HREF.two.ref;
  arr(e.coef).forEach((v, i) => assert.ok(Math.abs(pr.cox.coefficients[i] - v) < 1e-7, 'coef ' + i));
  arr(e.robustSe).forEach((v, i) => assert.ok(Math.abs(pr.cluster.se[i] - v) < 1e-7, 'robust SE ' + i));
  assert.equal(pr.test.statistic, 't'); assert.ok(pr.effect.ci.every(Number.isFinite));
});

import { chromium, openResult, says } from './wire-three-page.mjs';
test('page: crossovertime with shared holders runs; the holder-robust test and the hazard ratio with its interval are shown', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch();
  try {
    const c = heldTimeCase(); c.choice.name = CHOSEN;   /* the name the chooser gives, as the Plan page reads it */
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.doesNotMatch(r.after, /cannot run/);
    says(assert, r.details, 'holder-robust t(', 'the robust test in All the details'); assert.match(r.after, /hazard ratio, B against A: [0-9.]+, 95%\s?CI [0-9.]+ to [0-9.]+/);   // plain words (6 Dec 2026)
    assert.ok(r.figure && r.figure.svgs >= 1 && !r.figure.error, 'a figure');
  } finally { await b.close(); }
});
