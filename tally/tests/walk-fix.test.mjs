// Faults the 33-test walk found (job walk-fix, 1 Dec 2026; tools/walk33/walk-tests.mjs), each held by a test so it cannot return:
//  1. the Report's Figure 1 of two groups with short names (welch, logwelch, mannwhitney) was refused as "bad-page": the page cut to the figure was under 50 mm;
//  2. weighted kappa, as the question flow's chooser names it ("Weighted kappa (linear weights)"), was refused as a test this version cannot run;
//  3. the species said twice when it is the word for the units ("20 plants plants", "mice mice");
// No engine file is touched; no number changes. MIT License, Copyright (c) 2026 Daniel Brady.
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
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
const F = globalThis.TallyFigures;
F.make.preset = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
const Adapter = require(web('engine-adapter.js'));
const Reg = require(web('families/registry.js'));
for (const f of ['independent.js', 'kappa.js']) require(web('families/' + f));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet;
const A = await load();
const AT = '2026-12-01T10:00:00.000Z';

const A1 = [5.1, 4.8, 6.2, 5.5, 7.0, 6.1, 5.9, 4.4, 6.6, 5.2], B1 = [5.9, 5.0, 7.1, 5.4, 7.9, 6.8, 6.6, 5.6, 7.0, 6.3];
function twoGroups() {
  const rows = ['Plant,Feed,Height'];
  A1.forEach((v, i) => rows.push('U' + (i + 1) + ',A,' + v)); B1.forEach((v, i) => rows.push('V' + (i + 1) + ',B,' + v));
  return X.exampleMeta(D.tableFromText(rows.join('\n'), 'Plants'), 'silkdiets');
}
function ran(id, k) {
  const planned = { id, test: id, alpha: 0.05, pairs: k === 2 ? 1 : 3, control: '' };
  return { id: 'p-walk', name: 'Plants', title: 'Feeds', example: 'silkdiets', plan: { answers: {}, sealed: null },
    result: { ok: true, at: AT, planned, primary: { test: id, result: { ok: true } } },
    runs: [{ at: AT, test: id, name: id, alpha: 0.05, control: '', pairs: planned.pairs, p: null, shown: '', dataSha: null, planSha: null, reason: '' }] };
}

test('Figure 1 of two groups with short names is drawn (the page cut to a figure under 50 mm was refused as bad-page)', async () => {
  for (const id of ['welch', 'mannwhitney']) {
    const inp = await Report.compute(twoGroups(), ran(id, 2), A, Adapter, X);
    assert.equal(inp.reason, undefined);
    const r = Report.figure1({ inputs: inp }, 183);
    assert.ok(r.ok, id + ': ' + r.reason);
    assert.ok(r.page.w >= 50 && r.page.h >= 50);
  }
});

test("weighted kappa under the name the question flow's chooser gives it can be run as chosen", () => {
  const K = Reg.of('wkappa');
  assert.ok(K.named('wkappa').includes('Weighted kappa (linear weights)'));
  assert.deepEqual(K.named('kappa'), []);
});

test('the species is said once when it is the word for the units', async () => {
  const inp = await Report.compute(twoGroups(), ran('welch', 2), A, Adapter, X);
  const text = plan => W.text(W.report(plan, inp.results, inp.data)) + W.text(W.si(plan, inp.results, inp.data));
  for (const [species, unit] of [['plants', { one: 'plant', many: 'plants' }], ['mice', { one: 'mouse', many: 'mice' }], ['mouse', { one: 'mouse', many: 'mice' }], ['Plants', { one: 'plant', many: 'plants' }]]) {
    const t = text(Object.assign({}, inp.plan, { species, unit }));
    assert.doesNotMatch(t, /\b(\w+) \1\b/i, species + ': ' + (/\b(\w+) \1\b/i.exec(t) || [''])[0]);
    assert.ok(t.includes('20 ' + unit.many + ' '), species + ': 20 ' + unit.many + ' in ' + t.slice(0, 600));
  }
  /* a species that is not the unit word is kept */
  assert.ok(text(Object.assign({}, inp.plan, { species: 'silkworm', unit: { one: 'larva', many: 'larvae' } })).includes('20 silkworm larvae '));
});
