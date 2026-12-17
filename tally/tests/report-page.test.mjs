// The Report page's inputs (source/web/report-page.js) on the silkworm diets study as the trial opens it: the example
// datasheet with its column details (sheet.js), the engine run once per measure, then the text engine. Every number
// must equal EXAMPLE.md (docs/mockups/shared-example-silkworm-2026-11-22/), which holds the engine's own results.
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
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet;
const example = fs.readFileSync(path.join(here, '..', 'docs', 'mockups', 'shared-example-silkworm-2026-11-22', 'EXAMPLE.md'), 'utf8');

const t = X.exampleMeta(D.tableFromText(fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8'), 'Silkworm diets'), 'silkdiets');
const project = { id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null } };
const A = await load();
const inp = await Report.compute(t, project, A, Adapter, X);
const R = W.text(W.report(inp.plan, inp.results, inp.data)), S = W.text(W.si(inp.plan, inp.results, inp.data));
const has = (txt, s) => assert.ok(txt.includes(s), `missing: "${s}"\n--- in ---\n${txt}`);

test('inputs: two measures in the order of the pictures, words from the example, nothing typed', () => {
  assert.equal(inp.reason, undefined);
  assert.deepEqual(inp.plan.measures.map(m => m.name), ['Silk productivity', 'Cocoon weight']);
  assert.deepEqual(inp.plan.measures.map(m => m.unit), ['%', 'g']);
  assert.equal(inp.plan.measures[0].calc, 'silk shell weight divided by cocoon weight, times 100');
  assert.equal(inp.data.ids, 'W01 to W18');
  assert.deepEqual(inp.data.measured, ['Cocoon weight', 'Silk shell weight']);
  assert.equal(inp.data.table.rows.length, 18);
});

test('every number in the report equals EXAMPLE.md', () => {
  for (const line of ['Leaf 12.396 (10.972 to 13.820)', 'Blend 15.407 (14.448 to 16.367)', 'Pellet 15.396 (13.927 to 16.866)',
    'Leaf 1.760 (1.668 to 1.853)', 'Blend 1.723 (1.644 to 1.802)', 'Pellet 1.785 (1.690 to 1.880)']) {
    has(example, line);
    const [g, mean, rest] = line.split(/ (?=\d)| (?=\()/);
    has(R, `${mean} ${rest}`); void g;
  }
  /* changed 5 Dec 2026 (job report-figures) on Daniel's words "effect sizes always go in when they're there": Table 2 gives each pair's
     difference, Hedges' g and P, a block of rows per measure */
  for (const row of ['Blend minus Leaf | 3.011 (1.494 to 4.528) | 2.40 (0.90 to 3.84) | 0.0047', 'Pellet minus Blend | −0.011 (−1.566 to 1.544) | −0.01 (−1.05 to 1.04) | 0.9875', 'Pellet minus Leaf | 3.000 (1.226 to 4.774) | 2.01 (0.62 to 3.34) | 0.0073',
    'Blend minus Leaf | −0.037 (−0.143 to 0.068) | −0.42 (−1.47 to 0.65) | 0.8946', 'Pellet minus Blend | 0.062 (−0.045 to 0.169) | 0.69 (−0.41 to 1.76) | 0.6795', 'Pellet minus Leaf | 0.025 (−0.090 to 0.139) | 0.25 (−0.80 to 1.30) | 0.8946']) has(R, row);
  has(R, 'Eighteen silkworm larvae (Bombyx mori; W01 to W18) were studied, 6 on each of 3 diets: Leaf, Blend and Pellet. Each larva was reared alone, so the larva was the unit of analysis. Silk productivity (%) is silk shell weight divided by cocoon weight, times 100. All 18 values were used.'   /* job figure-words: Daniel 5 Dec 2026, "don't start sentences with numbers", "not a coherent paragraph" */);
  /* changed 5 Dec 2026 (job report-figures) on Daniel's words "effect sizes always go in when they're there": Hedges' g beside each difference */
  has(R, "Silk productivity was higher on Blend and on Pellet than on Leaf; Blend and Pellet did not differ significantly (mean difference, Pellet minus Blend: −0.011 percentage points, 95% CI −1.566 to 1.544; Hedges' g = −0.01, 95% CI −1.05 to 1.04; t(8.61) = −0.02, P = 0.99). Cocoon weight did not differ significantly between diets (mean difference, Blend minus Leaf: −0.037 g, 95% CI −0.143 to 0.068; Hedges' g = −0.42, 95% CI −1.47 to 0.65; t(9.76) = −0.79, P = 0.89; Pellet minus Blend: 0.062 g, 95% CI −0.045 to 0.169; Hedges' g = 0.69, 95% CI −0.41 to 1.76; t(9.69) = 1.29, P = 0.68; Pellet minus Leaf: 0.025 g, 95% CI −0.090 to 0.139; Hedges' g = 0.25, 95% CI −0.80 to 1.30; t(9.99) = 0.48, P = 0.89).");
});

test('the supplementary information: Table S1 from the sheet', () => {
  has(S, 'Larva | Diet | Cocoon weight (g) | Silk shell weight (g) | Silk productivity (%)');
  has(S, 'W01 | Leaf | 1.721 | 0.193 | 11.214');
  has(S, 'W18 | Pellet | 1.679 | 0.271 | 16.141');
});

test('Figure 1: the figure code draws both panels, and its P brackets equal the engine', () => {
  for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
  const F = globalThis.TallyFigures;
  F.make.preset = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  const r = Report.figure1({ inputs: inp }, 183);
  assert.ok(r.ok, r.reason);
  assert.equal(r.items.length, 2);
  assert.ok(r.items.every(i => i.ok));
  for (const m of inp.plan.measures) {
    const g = inp.results[m.key].input.groups;
    const fig = F.make({ graph: 'dots' }, { groups: g, yTitle: m.name });
    const eng = inp.results[m.key].primary.result.effect.pairs;
    for (const q of fig.pairs) {
      const e = eng.find(x => [x.of[0], x.of[1]].sort().join() === [q.a, q.b].sort().join() || [g.findIndex(y => y.name === x.of[0]), g.findIndex(y => y.name === x.of[1])].sort().join() === [q.a, q.b].sort().join());
      assert.ok(e, 'pair ' + q.a + q.b);
      assert.equal(q.p.toFixed(4), e.pHolm.toFixed(4));
    }
  }
});

test('Figure S1: the data behind silk productivity, from the sheet, drawn in two panels', () => {
  require(web('figures/graphs-relate.js'));
  const b = inp.behind;
  assert.ok(b, 'no Figure S1 data');
  assert.equal(b.a.name, 'Silk shell weight');
  assert.equal(b.b.name, 'Cocoon weight');
  assert.deepEqual(b.groups.map(g => g.values.length), [6, 6, 6]);
  assert.equal(b.points.length, 18);
  assert.deepEqual(b.points[0], { x: 1.721, y: 0.193 });
  const f = Report.figureS1({ inputs: inp }, 183);
  assert.ok(f.r.ok, f.r.reason);
  assert.ok(f.r.items.every(i => i.ok));
  const words = f.lines.map(l => W.text(l)).join('\n');
  assert.ok(words.includes('Silk shell weight (g) of every larva, by diet (n = 6 larvae per diet). Bracket: mean and 95% CI.'), words);
  assert.ok(words.includes('Silk shell weight against cocoon weight (g) for each of the 18 larvae.'), words);
});

test('Word: the report and the SI as .docx, read back by python-docx; text escaped', async t => {
  const os = await import('node:os'), { execFileSync } = await import('node:child_process');
  const Docx = require(web('report-docx.js'));
  // a real 1 x 1 PNG stands in for the canvas, which Node does not have
  const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  Report.raster = () => Promise.resolve(PNG);
  let py = true;
  try { execFileSync('python3', ['-c', 'import docx']); } catch { py = false; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-docx-'));
  const d = { inputs: inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data) };
  for (const tab of ['report', 'si']) {
    const blocks = await Report.wordBlocks(d, tab, project);
    assert.equal(blocks.filter(b => b.kind === 'figure').length, 1, tab + ': one figure');
    const bytes = Docx.build(blocks, { title: project.name });
    const file = path.join(dir, tab + '.docx');
    fs.writeFileSync(file, bytes);
    if (!py) { t.diagnostic('python-docx not installed: read-back skipped'); continue; }
    const out = execFileSync('python3', ['-I', '-c', [
      'import sys, docx, zipfile', 'from lxml import etree',
      'z = zipfile.ZipFile(sys.argv[1])', '[etree.fromstring(z.read(n)) for n in z.namelist() if n.endswith(".xml") or n.endswith(".rels")]',
      'd = docx.Document(sys.argv[1])', 'print("\\n".join(p.text for p in d.paragraphs))',
      'for t in d.tables:', '  for r in t.rows: print(" | ".join(c.text for c in r.cells))',
      's = d.sections[0]', 'print("PAGE", round(s.page_width.mm), round(s.page_height.mm), len(d.inline_shapes))'].join('\n'), file], { encoding: 'utf8' });
    assert.ok(out.includes('PAGE 210 297 1'), out.slice(-200));
    if (tab === 'report') {
      for (const s of ['Silkworm diets', 'Methods', 'Leaf | 6 | 12.396 (10.972 to 13.820) | 1.760 (1.668 to 1.853)', 'Blend minus Leaf | 3.011 (1.494 to 4.528) | 2.40 (0.90 to 3.84) | 0.0047', 'Figure 1. Silk productivity (A) and cocoon weight (B)', 'Eighteen silkworm larvae (Bombyx mori; W01 to W18)']) assert.ok(out.includes(s), 'missing ' + s);
      assert.ok(!out.includes('How the test was chosen, the checks'), 'screen-only line is not in the file');
    } else {
      for (const s of ['Supplementary information', 'How the test was chosen', 'W01 | Leaf | 1.721 | 0.193 | 11.214', 'Figure S1. The data behind the test.']) assert.ok(out.includes(s), 'missing ' + s);
    }
  }
  // every text is escaped
  const x = new TextDecoder().decode(Docx.build([{ kind: 'para', runs: ['<w:p>&"\'\u0001'] }]));
  assert.ok(!x.includes('<w:p>&"'));
  const doc = execFileSync('python3', ['-I', '-c', 'import sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', (fs.writeFileSync(path.join(dir, 'e.docx'), Docx.build([{ kind: 'para', runs: ['<w:p>&"\'\u0001'] }])), path.join(dir, 'e.docx'))], { encoding: 'utf8' });
  assert.ok(doc.includes('&lt;w:p&gt;&amp;&quot;&apos;</w:t>'), doc);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Word file format: paragraph properties in schema order, a paragraph before the section, heading styles', () => {
  const Docx = require(web('report-docx.js'));
  const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  // the ZIP entries are stored, not compressed, so the XML can be read straight from the bytes
  const xml = new TextDecoder().decode(Docx.build([{ kind: 'title', text: 'T' }, { kind: 'heading', text: 'H' }, { kind: 'para', runs: ['x'] },
    { kind: 'figure', png: PNG, wMm: 10, hMm: 10, caption: ['c'] }, { kind: 'table', title: 'Table 1.', columns: ['a'], rows: [['1']] }, { kind: 'rows', rows: [{ label: 'L', value: 'V' }] }]));
  // (1) CT_PPrBase order: pStyle, keepNext, ..., spacing: keepNext never after spacing
  assert.ok(!/<w:spacing[^>]*\/><w:keepNext\/>/.test(xml), 'keepNext after spacing');
  assert.ok(/<w:pPr><w:keepNext\/><w:spacing/.test(xml));
  // (2) a body ending with a table gets an empty paragraph before w:sectPr
  assert.ok(/<\/w:tbl><w:p\/><w:sectPr>/.test(xml), 'no paragraph between the last table and the section');
  // (3) the title and headings use the Heading1 and Heading2 styles, defined in styles.xml with outline levels
  assert.ok(xml.includes('<w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">T</w:t>'));
  assert.ok(xml.includes('<w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t xml:space="preserve">H</w:t>'));
  assert.ok(/<w:style w:type="paragraph" w:styleId="Heading1">[\s\S]*?<w:outlineLvl w:val="0"\/>/.test(xml));
  assert.ok(/<w:style w:type="paragraph" w:styleId="Heading2">[\s\S]*?<w:outlineLvl w:val="1"\/>/.test(xml));
});
