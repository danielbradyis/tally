// Part B step 4 (5 Dec 2026): Figure and Table numbers in the order the results text cites them, renumbered when a figure
// is moved, the same on screen, in Print and in Word; formatted caption words reach Word. Daniel, 5 Dec 2026
// (design/raw/2026-12-05-daniel-yes-start-part-b-...): "Figure and Table numbering". Brief must-have 5: "Figure 1, 2 and
// Table 1 numbered in the order the results text cites them, renumbered when moved, the same in report, Print and Word
// (report-docx.js:77 names by id today)". Run from tally/: node --test tests/partb-numbering.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twoFigures } from './partb-report-pins.test.mjs';

const Report = globalThis.TallyReport, Docx = globalThis.TallyReportDocx;
const textOf = x => (Array.isArray(x) ? x.map(textOf).join('') : typeof x === 'string' ? x : x && x.text != null ? x.text : '');

test('numbering: by first citation, the rest after in the order they stand', () => {
  const figs = [{ id: 'a' }, { id: 'b' }], tables = [{ id: 't1' }, { id: 't2' }, { id: 't3' }];
  const N = Report.numbering([['Shown ', { cite: [{ ref: 'table', id: 't2' }, { ref: 'figure', id: 'b' }] }, '.']], figs, tables);
  assert.deepEqual([N.n('figure', 'b'), N.n('figure', 'a'), N.n('table', 't2'), N.n('table', 't1'), N.n('table', 't3')], [1, 2, 1, 2, 3]);
  assert.equal(textOf(N.resolve(['(', { cite: [{ ref: 'figure', id: 'a' }, { ref: 'figure', id: 'b' }, { ref: 'table', id: 't3' }] }, ')'])), '(Figures 1 and 2; Table 3)');
  assert.equal(N.label('table', 't1'), 'Table 2.');
});

test('report: the results text cites the figures and tables; numbers follow it on screen, in Print and in Word', async () => {
  const { d, project } = await twoFigures();
  const L = Report.laid(d, 170);
  assert.deepEqual(L.figs.map(f => f.label), ['Figure 1.', 'Figure 2.']);
  assert.deepEqual(L.tables.map(t => t.label), L.tables.map((t, i) => `Table ${i + 1}.`));
  assert.match(textOf(L.paragraphs[0]), /\. See Figures 1 and 2, and Tables 1 and 2\.$/);
  const raster = Report.raster; Report.raster = async () => new Uint8Array([137, 80, 78, 71]);
  try {
    const blocks = await Report.wordBlocks(d, 'report', project);
    assert.deepEqual(blocks.filter(b => b.kind === 'figure').map(b => b.caption[0][0].text), ['Figure 1.', 'Figure 2.']);
    assert.ok(blocks.some(b => b.kind === 'para' && /See Figures 1 and 2, and Tables 1 and 2\./.test(textOf(b.runs))));
  } finally { Report.raster = raster; }
});

test('moving a figure renumbers it: the second figure moved first is Figure 1 everywhere', async () => {
  const { d } = await twoFigures();
  const FS = d.inputs.figs.page, before = Report.laid(d, 170).figs.map(f => f.id);
  FS.all = [FS.others[0], FS.fig];
  const after = Report.laid(d, 170);
  assert.deepEqual(after.figs.map(f => f.id), before.slice().reverse());
  assert.deepEqual(after.figs.map(f => f.label), ['Figure 1.', 'Figure 2.']);
  assert.match(textOf(after.figs[0].caption), /ocoon weight/, 'the cocoon figure is now Figure 1');
});

test('Word: formatted caption words keep underline, superscript, colour and size; plain runs are as before', () => {
  const zip = Docx.build([{ kind: 'para', runs: ['plain ', { text: 'x', bold: true }, { text: '2', sup: true }, { text: 'u', underline: true, colour: '#d55e00', size: 12 }, { text: 'i', italic: false }] }], {});
  const s = Buffer.from(zip).toString('latin1'), doc = s.slice(s.indexOf('<w:document'), s.indexOf('</w:document>'));
  assert.match(doc, /<w:r><w:t xml:space="preserve">plain <\/w:t><\/w:r>/);
  assert.match(doc, /<w:rPr><w:vertAlign w:val="superscript"\/><\/w:rPr><w:t xml:space="preserve">2</);
  assert.match(doc, /<w:rPr><w:color w:val="D55E00"\/><w:sz w:val="24"\/><w:szCs w:val="24"\/><w:u w:val="single"\/><\/w:rPr><w:t xml:space="preserve">u</);
  assert.match(doc, /<w:r><w:t xml:space="preserve">i<\/w:t><\/w:r>/, 'italic false is not italic');

});

/* review defect 5 (5 Dec 2026): Copy wrote the old text (no table numbers, no citation, the open figure first); it now
   uses the same numbering as the screen, Print and Word */
test('Copy: the same Table and Figure numbers, the citation, and the Figures page order', async () => {
  const { d } = await twoFigures();
  const FS = d.inputs.figs.page; FS.all = [FS.others[0], FS.fig];
  const txt = Report.copyText(d, 'report');
  assert.match(txt, /\. See Figures 1 and 2, and Tables 1 and 2\./);
  assert.match(txt, /^Table 1\.$/m); assert.match(txt, /^Table 2\.$/m);
  const f1 = txt.indexOf('Figure 1. '), f2 = txt.indexOf('Figure 2. ');
  assert.ok(f1 > 0 && f2 > f1, 'Figure 1 then Figure 2');
  assert.match(txt.slice(f1, f2), /ocoon weight/, 'Figure 1 is the figure first on the Figures page');
});
