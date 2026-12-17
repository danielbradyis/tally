// A plan made when the datasheet already held values says only "Plan written on [date]" in everything Tally writes
// from it: the report and the supplementary information (report-writer.js), their Word files (report-page.js and
// report-docx.js) and the ARRIVE checklist (arrive.js). None of them says "after the data" (Daniel, 28 Nov 2026:
// "I would just plan written on date"; spec TS-D-14). The screen and print paths are in report-wording-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const Docx = require(web('report-docx.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet, T = globalThis.TallyArrive;

/* the words Daniel rejected, and any other way of saying the plan came after the data or was pre-registered */
const REJECTED = /after the data|after data were|data were collected|data were entered|pre-?regist/i;
const AT = '2026-11-22T12:00:00.000Z', FP = 'a3f9c2d17e8b4c0a9f1e2d3c4b5a69788776655443322110a3f9c2d17e8b4c0a';
const DAY = '2[23] Nov 2026';   /* 12:00 UTC on 22 Nov is the 22nd or the 23rd wherever the test runs */
const table = X.exampleMeta(D.tableFromText(fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8'), 'Silkworm diets'), 'silkdiets');
const A = await load();
const project = at => ({ id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets',
  plan: { answers: {}, sealed: { record: { kind: 'tally-plan', version: 1, trial: true, title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA" }, sealedAt: at, dataEntered: 18 }, sha256: FP, at } } });
async function made(at) {
  const p = project(at), inp = await Report.compute(table, p, A, Adapter, X);
  assert.equal(inp.reason, undefined);
  assert.ok(inp.plan.sealed.dataEntered, 'the plan was made when the datasheet held values');
  return { p, inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data), arrive: W.arrive(inp.plan, inp.results, inp.data) };
}

test('report: "Plan written on [date]" and never "after the data"', async () => {
  const a = await made(AT), text = W.text(a.report);
  const plan = a.report.sections.find(s => s.id === 'plan');
  console.log('report, Plan section :', plan.heading, '|', plan.paragraphs[0]);
  assert.match(plan.paragraphs[0], new RegExp(`^Plan written on ${DAY}\\.$`));
  assert.match(text, new RegExp(`Plan written on ${DAY}\\.`));
  assert.doesNotMatch(text, REJECTED);
});

test('supplementary information: the Plan row gives the date and never "after the data"', async () => {
  const a = await made(AT), text = W.text(a.si);
  const row = a.si.sections.find(s => s.id === 'how').rows.find(r => r.label === 'Plan');
  console.log('SI, row              :', row.label, '|', W.text(row.value));
  assert.match(`${row.label} ${W.text(row.value)}`, new RegExp(`^Plan Written on ${DAY}\\. The test is the one the plan named$`));
  assert.doesNotMatch(text, REJECTED);
});

test('ARRIVE: items 5 and 19 say "plan written on [date]" and no row says "after the data"', async () => {
  const a = await made(AT), row = id => a.arrive.find(r => r.id === id).text;
  console.log('ARRIVE 5             :', row('5')); console.log('ARRIVE 19            :', row('19'));
  assert.match(row('19'), new RegExp(`^Plan written on ${DAY} \\(question, design and analysis plan\\); fingerprint ${FP.slice(0, 24)}\\.$`));
  assert.match(row('5'), new RegExp(`Analysis: run by Tally as stated in the plan written on ${DAY}\\.$`));
  assert.ok(a.arrive.length > 20, 'the whole checklist is read');
  for (const r of a.arrive) assert.doesNotMatch(String(r.text || ''), REJECTED, `ARRIVE ${r.id}: ${r.text}`);
});

test('arrive.js on its own (mouse study, every row written from its answers): never "after the data", with and without a date', () => {
  /* the mouse study of arrive.test.cjs and seal-wording-2.test.mjs, with exclusion rules, so that item 5 is written */
  const asked = {
    field: 'Biology', orgs: ['animals'], species: 'mouse', strain: 'C57BL/6J', count: 24, sex: 'female',
    factor: 'fed', groups: ['regular chow', 'high-protein chow'], noControl: false, groupsDone: true,
    measure: 'muscle mass', mkind: 'amount', unit: ['mg', 'milligrams'], when: 'end', whenDetail: '', direction: 'up',
    housing: 'same', perCage: 3, stable: 'yes', placed: { '0-0': 0, '0-1': 1, '1-0': 2, '1-1': 3 }, smallest: 10,
    exclusionRules: 'a sample spilled before weighing',
  };
  const design = { G: 2, k: 3, cages: 8, perGroup: 4, used: 24, mixed: false, unit: 'cage', tooFew: false };
  for (const seals of [{ plan: FP, planAt: '22 Nov 2026', planAfterData: true }, { plan: FP, planAfterData: true }, { plan: FP, planAt: '22 Nov 2026', planAfterData: true, recordId: 'TT-1' }]) {
    const rows = T.fill({ A: asked, design, seals, stage: 'end', tense: 'past' });
    const r19 = rows.find(r => r.id === '19').text, r5 = rows.find(r => r.id === '5').text;
    console.log('arrive.js 19         :', r19);
    for (const r of rows) assert.doesNotMatch(String(r.text || ''), REJECTED, `ARRIVE ${r.id}: ${r.text}`);
    assert.ok(r19.startsWith(seals.planAt ? 'Plan written on 22 Nov 2026 (question, design and analysis plan);' : 'Plan written (question, design and analysis plan);'));
    console.log('arrive.js 5          :', r5);
    assert.ok(r5.includes(seals.planAt ? 'Analysis: run by Tally as stated in the plan written on 22 Nov 2026.' : 'Analysis: run by Tally as stated in the plan.'));
    if (seals.recordId) assert.ok(r19.includes('; Tally Token TT-1; fingerprint '));
  }
});

test('a date that cannot be read: "Plan written.", no date and never "after the data"', async () => {
  const a = await made('some day');
  const plan = a.report.sections.find(s => s.id === 'plan').paragraphs[0], row = a.si.sections.find(s => s.id === 'how').rows.find(r => r.label === 'Plan');
  console.log('report, no date      :', plan); console.log('SI, no date          :', W.text(row.value));
  assert.equal(plan, 'Plan written.');
  assert.equal(W.text(row.value), 'The test is the one the plan named');
  assert.equal(a.arrive.find(r => r.id === '19').text, `Plan written (question, design and analysis plan); fingerprint ${FP.slice(0, 24)}.`);
  for (const t of [W.text(a.report), W.text(a.si), ...a.arrive.map(r => String(r.text || ''))]) assert.doesNotMatch(t, REJECTED);
});

test('the report words are the keys of the plan page, through tr()', async () => {
  globalThis.TALLY_STRINGS = { 'Plan written on {date}': 'PLAN {date}', 'Written on {date}. The test is the one the plan named': 'ROW {date}' };
  try {
    const a = await made(AT);
    assert.match(a.report.sections.find(s => s.id === 'plan').paragraphs[0], new RegExp(`^PLAN ${DAY}\\.$`));
    assert.match(W.text(a.si.sections.find(s => s.id === 'how').rows.find(r => r.label === 'Plan').value), new RegExp(`^ROW ${DAY}$`));
  } finally { delete globalThis.TALLY_STRINGS; }
  assert.match(fs.readFileSync(web('plan-seal.js'), 'utf8'), /tr\('Plan written on \{date\}'/, 'the plan page uses the same key');
});

test('Word: the .docx of the report and of the supplementary information say "written on [date]" and never "after the data"', async () => {
  /* a real 1 x 1 PNG stands in for the canvas, which Node does not have (as in report-page.test.mjs) */
  const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const raster = Report.raster; Report.raster = () => Promise.resolve(PNG);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-wording-'));
  try {
    const a = await made(AT), d = { inputs: a.inp, report: a.report, si: a.si };
    for (const [tab, want] of [['report', `Plan written on ${DAY}\\.`], ['si', `Written on ${DAY}\\. The test is the one the plan named`]]) {
      const file = path.join(dir, tab + '.docx');
      fs.writeFileSync(file, Docx.build(await Report.wordBlocks(d, tab, a.p), { title: a.p.name }));
      /* the words of the file as Word shows them: the text runs of word/document.xml, paragraph by paragraph */
      const xml = execFileSync('python3', ['-I', '-c', 'import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read("word/document.xml"))', file], { encoding: 'utf8', maxBuffer: 64 << 20 });
      const words = xml.split('</w:p>').map(p => [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join('')).filter(Boolean).join('\n');
      console.log(`Word, ${tab}`.padEnd(21) + ':', (words.match(new RegExp(want)) || ['(not found)'])[0]);
      assert.ok(words.length > 500, tab + ': the file has its words');
      assert.match(words, new RegExp(want), tab);
      assert.doesNotMatch(words, REJECTED, tab);
    }
  } finally { Report.raster = raster; fs.rmSync(dir, { recursive: true, force: true }); }
});
