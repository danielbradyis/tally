// Plan-novice L5b (10 Dec 2026): before data the Report and Supplementary information state the sample-size convention
// (reports/l6c.md fault 4), once; and the plurals of the result pages come from one function (TallyResultFamilies.plural).
// Run from tally/ after node build.mjs: node --test tests/report-sizing-before-data.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Report = require(web('report-page.js'));
const R = require(web('families/registry.js'));

const SIZING = { design: 'groups', method: 'welch', unit: 'subjects', perGroup: 10, total: 20, assumes: [], convention: { what: 'the smallest difference', value: 1.5, ref: 'Cohen 1988' } };
const plan = sizing => ({ id: 'p', name: 'Plan', plan: { answers: { groups: ['Control', 'Fertiliser'], species: 'plant', sizing }, sealed: { at: '2026-12-10T10:00:00.000Z' } } });

test('a plan with a sample size calculation gives the convention sentence before any data', () => {
  const line = Report.sizingLine(plan(SIZING));
  assert.match(line, /sample size calculation/);
  assert.match(line, /is a convention, not field evidence/);
  assert.match(line, /10 per group, 20 plants in all/);
});

test('no sizing in the plan: no sentence; text from the plan stays text (the page sets it with el text, never html)', () => {
  assert.equal(Report.sizingLine(plan(undefined)), '');
  assert.equal(Report.sizingLine({ plan: { answers: {} } }), '');
  assert.equal(Report.sizingLine({}), '');
});

test('one plural function for the result pages', () => {
  assert.equal(R.plural('cage'), 'cages');
  assert.equal(R.plural('mouse'), 'mice');
  assert.equal(R.plural('batch'), 'batches');
  assert.equal(R.plural(''), '');
});

// L5c: once data match the planned test, the write-up states the sizing sentence once, beside the planned N (reports/l6d.md item 3)
test('with a result, the write-up states the sizing sentence once, in page, print and Word text', async () => {
  const fs = await import('node:fs');
  const Adapter = require(web('engine-adapter.js'));
  const W = require(web('report-writer.js'));
  const D = globalThis.TallyData, X = globalThis.TallySheet;
  const { load } = await import('../engine/results/index.mjs');
  const t = X.exampleMeta(D.tableFromText(fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8'), 'Silkworm diets'), 'silkdiets');
  const sz = Object.assign({}, SIZING, { perGroup: 6, total: 18 });
  const project = { id: 'p', name: 'S', title: 'T', example: 'silkdiets', plan: { answers: { sizing: sz }, sealed: { at: '2026-12-10T10:00:00.000Z', sha256: 'ab', record: { answers: { n: 6 } } } } };
  const inp = await Report.compute(t, project, await load(), Adapter, X);
  const line = Report.sizingLine(project);
  assert.ok(line);
  const txt = W.text(W.report(inp.plan, inp.results, inp.data));
  assert.ok(txt.includes('As planned: 6'), txt);
  assert.equal(txt.split(line).length - 1, 1, 'sentence once');
  const none = W.text(W.report(Object.assign({}, inp.plan, { sizingSentence: undefined }), inp.results, inp.data));
  assert.ok(!none.includes(line));
});
