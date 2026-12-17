// Part B step 0 (5 Dec 2026): how the report numbers its figures and tables today, pinned before the numbering is
// changed. Figures: "Figure 1." then "Figure 2." in the order the Figures page holds them (report-page.js labelN),
// the same on screen, Print and Word; the results tables carry no number. Silkworm diets, two figures.
// Run from tally/: node --test tests/partb-report-pins.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { FIGURES } from '../source/web/figure-page/parts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-docx.js']) require(web(f));
for (const f of FIGURES) require(web('figures/' + f));
globalThis.TallyFigures.make.preset = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
for (const f of ['silkworm.js', 'graph-table.js', 'xy.js', 'page-model.js']) require(web('figure-page/' + f));
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet, P = globalThis.TallyFigurePage, S = globalThis.TALLY_SILKWORM;

export async function twoFigures() {
  const t = X.exampleMeta(D.tableFromText(fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8'), 'Silkworm diets'), 'silkdiets');
  const project = { id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null } };
  const inp = await Report.compute(t, project, await load(), Adapter, X);
  const pg = P.model.start(S), one = pg.figures[0];
  one.panels = [one.panels[0]];
  const two = P.model.newFigure(S, 2, ['cocoon']);
  inp.figs = Object.assign({}, inp.figs, { page: { fig: one, study: S, others: [two] } });
  return { d: { inputs: inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data) }, project };
}
const { d, project } = await twoFigures();

test('report: two figures from the Figures page, both drawn, in the order the page holds them', () => {
  const r = Report.figure1(d, 170);
  assert.equal(r.ok, true, String(r.reason));
  assert.equal((r.more || []).length, 1);
});

test('Word: the captions read "Figure 1." then "Figure 2." in that order; the results tables are numbered (Part B)', async () => {
  const raster = globalThis.TallyReport.raster;
  globalThis.TallyReport.raster = async () => new Uint8Array([137, 80, 78, 71]);
  try {
    const blocks = await Report.wordBlocks(d, 'report', project);
    const figs = blocks.filter(b => b.kind === 'figure').map(b => b.caption[0][0].text);
    assert.deepEqual(figs, ['Figure 1.', 'Figure 2.']);
    const tables = blocks.filter(b => b.kind === 'table');
    assert.ok(tables.length >= 2);
    /* replaced in Part B step 4 (approved change): Daniel, 5 Dec 2026, "Figure and Table numbering" (design/raw/2026-12-05-daniel-yes-start-part-b-...);
       brief must-have 5: "Figure 1, 2 and Table 1 numbered in the order the results text cites them". Was: no table title. */
    assert.deepEqual(tables.map(b => b.title[0].text), tables.map((b, i) => `Table ${i + 1}.`));
  } finally { globalThis.TallyReport.raster = raster; }
});
