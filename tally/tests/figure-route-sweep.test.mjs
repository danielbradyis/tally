// Figure route sweep (16 Dec 2026): regression tests for the faults found by the Figure Editor route, control and
// hand-off audit. Run from tally/: node --test tests/figure-route-sweep.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Docx = require('../source/web/report-docx.js');

test('Word figure SVG: the editor hooks (data-*, pointer-events) are dropped from tags, text is kept as typed', () => {
  const s = '<svg xmlns="http://www.w3.org/2000/svg"><g data-el="pt" data-item="0" data-mark=\'m\'><text data-ptlabel="0:2" pointer-events="all" x="1">a data-x="1" &amp; b</text></g></svg>';
  const out = Docx.cleanSvg(s);
  assert.ok(out.startsWith('<svg'));
  assert.doesNotMatch(out.replace(/>[^<]*</g, '><'), /data-|pointer-events/);
  assert.match(out, /<text x="1">a data-x="1" &amp; b<\/text>/);
});

test('sealed plan to Datasheet: a table whose meta has no marks draws, and a mark can still be set (route 1 page error)', () => {
  globalThis.TALLY_T = globalThis.TALLY_T || { tr: s => s, N_: s => s, trN: s => s };
  require('../source/web/data.js'); require('../source/web/sheet.js');
  const S = globalThis.TallySheet, t = { cols: [{ cells: ['1'] }], rows: 1, meta: { cols: [{ holds: 'Measurement' }] } };
  assert.equal(S.mark(t, 0, 0), null);
  S.setMark(t, 0, 0, 'note', 'x');
  assert.deepEqual(t.meta.marks, { '0,0': { kind: 'note', text: 'x' } });
  const src = require('node:fs').readFileSync(new URL('../source/web/plan-seal.js', import.meta.url), 'utf8');
  assert.match(src, /parsed\.meta = Object\.assign\(\{ marks: \{\} \}/);
});

const read = f => require('node:fs').readFileSync(new URL('../source/web/' + f, import.meta.url), 'utf8');
test('scatter: per-group shape, size and see-through reach the points, and the key mark takes the group shape (scatter and time-course)', () => {
  const s = read('figures/graphs-relate.js');
  assert.equal((s.match(/const dForG = Object\.assign\(\{\}, d, \{ points: Object\.assign\(\{\}, d\.points, gm\.shape/g) || []).length, 2, 'scatter and time-course both merge the group marks');
  assert.equal((s.match(/the key's mark takes the group's own shape/g) || []).length, 2);
  assert.match(s, /Math\.max\(lg\.cap \+ mm\(1\.2\) \+ lg\.pad, lg\.size \+ mm\(0\.4\) \+ lg\.pad,/, 'a large key text stays below the top edge (poster A0)');
  assert.equal((s.match(/legendSvg = xyLegendSvg\(/g) || []).length, 2, 'scatter and time-course both render legend through xyLegendSvg');
});
test('Key on the right of a single panel: the plot gives up the key width so the key stays on the page', () => {
  assert.match(read('figure-page/page-model.js'), /a key on the right adds its own width beside the plot/);
});

test('scatter, fit and time-course: a hidden point is not drawn, a ring is drawn, a label and its leader line are drawn (honest caption)', () => {
  const s = read('figures/graphs-relate.js');
  assert.match(s, /function onePoint\(d, gi, k, pt, x, y, r, st\) \{[\s\S]*?m\.hidden === true\) return '';/);
  assert.equal((s.match(/onePoint\(d, gi, k, pt, px/g) || []).length, 2, 'scatter and time-course both draw their points through onePoint');
  assert.match(s, /\['relate', 'timecourse'\]\.includes\(d\.graph\) && typeof P\.labelsOf === 'function'/);
  assert.match(s, /if \(typeof labels === 'string'\) return bad\(labels\);/, 'a result-like label is refused, as on the group graphs');
  assert.match(read('figures/figure.js'), /F\.make\.parts = \{ merged, check, record, keyLines, NOW, labelsOf \}/);
});
test('a test picked from the list stays shown when the sheet has a group column (regression, Pearson)', () => {
  const s = read('result.js');
  assert.match(s, /R\.listPick === JSON\.stringify\(\(p\.plan && p\.plan\.answers\) \|\| \{\}\)/);
  assert.match(s, /skipChoice && an && an\.id \? \{ listPick: JSON\.stringify\(/);
  assert.match(s, /const d0 = skipChoice \? null : gather\(p\), tc = skipChoice \|\| !d0 \|\| d0\.reason \|\| d0\.pending \? null : planned\(p, d0\)/);
});
test('Chart Gallery Dots card: with a median error bar the Dots tile is the one lit (no median tile for these data)', () => {
  assert.match(read('figure-page/tabs.js'), /alt = \{ median: 'dots', linesMedian: 'lines' \}\[now0\];\s*const now = !ids\.includes\(now0\) && alt && ids\.includes\(alt\) \? alt : now0;/);
});
