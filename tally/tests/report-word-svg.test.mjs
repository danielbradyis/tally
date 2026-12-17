// The Word file of a counts report has its figure (job walk-fix-b, 29 Nov 2026; walk finding P10). The counts
// family's Figure 1 (families/counts.js reportDoc.draw) is an SVG with no namespace: shown in the page it draws, but
// read on its own as a picture (report-page.js raster, through an image) the browser refuses it, so every counts Word
// file failed with "The figure could not be drawn as a picture" (reproduced in Chromium on a full build of Tally.html).
// The picture (report-page.js raster) and the SVG part of the Word file (report-docx.js) now carry the SVG namespace.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-docx.js']) require(web(f));
for (const f of ['registry.js', 'counts.js']) require(web('families/' + f));
/* the counts family draws its own Figure 1; the figure code is only asked whether it is in the page */
globalThis.TallyFigures = { make: () => ({ ok: false, reason: 'not used' }), panel: () => ({ ok: false, reason: 'not used' }) };
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const X = globalThis.TallySheet, D = globalThis.TallyData;
const A = await load();
const NS = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[\s>]/;

test('withNs: an SVG without its namespace gets it once; one with it is left as it is', () => {
  assert.equal(globalThis.TallyReportDocx.withNs('<svg width="1mm"><g/></svg>'), '<svg xmlns="http://www.w3.org/2000/svg" width="1mm"><g/></svg>');
  const has = '<svg xmlns="http://www.w3.org/2000/svg" width="1mm"></svg>';
  assert.equal(globalThis.TallyReportDocx.withNs(has), has);
  assert.equal(globalThis.TallyReportDocx.withNs(globalThis.TallyReportDocx.withNs('<svg></svg>')), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
});

test("Fisher's exact test (counts): the Word file's figure is drawn from an SVG with its namespace, and the file is made", async () => {
  const lines = ['Mouse,Treatment,Tumour']; let n = 0;
  for (const [g, list] of [['Vehicle', [...Array(9).fill('yes'), ...Array(3).fill('no')]], ['Drug', [...Array(3).fill('yes'), ...Array(9).fill('no')]]]) for (const v of list) lines.push(`M${++n},${g},${v}`);
  const t = D.tableFromText(lines.join('\n'), 'Drug');
  X.applyMeta(t, { cols: [{ what: 'one mouse', holds: 'Animal code' }, { what: 'treatment', holds: 'Group' }, { what: 'tumour', holds: 'Measurement', unit: '' }], marks: {} });
  const AT = '2026-11-29T10:00:00.000Z', id = 'fisher';
  const p = { id: 'p-1', name: 'Drug', title: 'Drug', plan: { answers: { groups: ['Vehicle', 'Drug'], org: 'mouse', measure: 'Tumour' }, sealed: null },
    result: { ok: true, at: AT, planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: { test: id, result: { ok: true } } }, runs: [] };
  const c = await Report.compute(t, p, A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  const f = Report.figure1(d, 170);
  assert.equal(f.ok, true, String(f.reason)); assert.doesNotMatch(f.svg, /xmlns=/, 'the counts figure itself still has none (families/counts.js)');
  const seen = [], raster = globalThis.TallyReport.raster;
  globalThis.TallyReport.raster = async svg => { seen.push(svg); return new Uint8Array([137, 80, 78, 71]); };
  try {
    const blocks = await Report.wordBlocks(d, 'report', p), fig = blocks.find(b => b.kind === 'figure');
    assert.ok(fig, 'the figure is in the Word file');
    assert.equal(seen.length, 1); assert.equal(seen[0], f.svg);
    /* the Word file's SVG part (stored, not compressed, in the zip) carries the namespace too */
    const bytes = globalThis.TallyReportDocx.build(blocks, { title: 'Drug' }), text = new TextDecoder().decode(bytes);
    assert.ok(bytes.length > 1000);
    assert.match(text, /<\?xml version="1\.0" encoding="UTF-8"\?>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  } finally { globalThis.TallyReport.raster = raster; }
  /* the picture: the page's image is given the SVG with its namespace (a stand-in image and canvas record what it reads) */
  let src = '';
  const was = { Image: globalThis.Image, document: globalThis.document };
  globalThis.Image = class { set src(v) { src = v; setTimeout(() => this.onload(), 0); } };
  globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: cb => cb({ arrayBuffer: async () => new Uint8Array([1, 2]).buffer }) }) };
  try {
    const png = await Report.raster(f.svg, f.page.w, f.page.h, 600);
    assert.equal(png.length, 2);
    assert.match(decodeURIComponent(src.replace('data:image/svg+xml;charset=utf-8,', '')), NS);
  } finally { Object.assign(globalThis, was); }
});
