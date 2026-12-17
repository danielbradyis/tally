// Pre-trial polish (5 Dec 2026) on the figure page, without a page: Caption has its own heading on Axes & Labels, the
// Poster (A0/A1) preset is in the Journal list and sizes the figure, and the title row's species is italic in the
// legend. Daniel, 5 Dec 2026 (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-...):
// "move the Caption toggle on Axes & Labels out from under the 'Axis break' heading into its own heading, and add a
// 'Poster (A0/A1)' preset to the Journal/Preset list (~250 to 300 mm wide, 20 to 24 pt titles, 16 to 18 pt
// ticks/labels, 1.5 to 2 pt lines for conference posters)". MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { loadTabs, mkApi, walk } from './harness.mjs';
import { here, web } from './load.mjs';
import { unitRows } from '../../../../engine/results/units.mjs';

const L = loadTabs(), S = L.S, M = L.P.model;
const text = n => (typeof n === 'string' ? n : n && n.kids ? n.kids.map(text).join('') : '');
const presets = JSON.parse(fs.readFileSync(path.join(web, 'figures', 'presets.json'), 'utf8')).presets;
L.ctx.TALLY_FIGURE_PRESETS = presets;

test('Axes & Labels: Caption has a heading of its own after Axis break, with its switch under it', () => {
  const api = mkApi(L, S); api.ui.tab = 'axes';
  const flat = [...walk({ kids: L.P.tabs.axes(api) })].filter(n => typeof n === 'object' && n.tag === 'div' && /(^| )(grp|r)( |$)/.test(String(n.a.class || '')));
  const seq = flat.map(n => (/(^| )grp( |$)/.test(n.a.class) ? '# ' + text(n) : n.a['data-row']));
  const brk = seq.indexOf('# Axis break'), cap = seq.indexOf('# Caption');
  assert.ok(brk >= 0 && cap > brk, seq.join(', '));
  assert.equal(seq[cap + 1], 'Show', 'the switch sits under its heading: ' + seq.join(', '));
  assert.equal(seq.filter(x => x === 'Caption').length, 0, 'the word Caption is said once, as the heading');
});

/* replaced 5 Dec 2026 (job report-figures), Daniel: "it says poster, tallies own sizes. Just use traditional poster sizes, A0, A1 posters. Don't invent
   your own." Two presets on ISO 216 sheets (A0 841 x 1189 mm, A1 594 x 841 mm), widths of a three-column poster, text from published poster guidance
   (no text under 24 pt on A0; A1 is A0 scaled by 1/sqrt(2)); the sources are in the rules file. */
test('Poster (A0) and Poster (A1): in the Journal list with no house label, and each sizes the figure for its sheet', () => {
  assert.ok(!presets.some(p => p.id === 'poster'), 'no house Poster preset');
  for (const [id, name, w, wide, tick, title] of [['poster-a0', 'Poster (A0)', 250, 500, 24, 28], ['poster-a1', 'Poster (A1)', 168, 356, 17, 20]]) {
    const P = presets.find(p => p.id === id);
    assert.ok(P, id); assert.equal(P.name, name); assert.ok(!/Tally/.test(P.name)); assert.equal(P.verified, 'derived');
    assert.ok(P.sources.some(x => /ISO 216/.test(x.url)) && P.sources.some(x => /poster/i.test(x.url)), id + ': its sources');
    assert.ok(M.journals().some(p => p.id === id));
    const f = M.start(S).figures[0];
    M.applyJournal(f, id);
    assert.equal(f.layout.width, w, id + ' width');
    assert.equal(f.style.title, title); assert.equal(f.style.tick, tick); assert.equal(f.style.p, tick, 'P at the size of the numbers');
    const r = M.draw(f, S, L.F);
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
    assert.ok(Math.abs(r.w - f.layout.width) < 1, 'drawn at ' + r.w + ' mm');
    const size = el => Number((new RegExp('<g data-el="' + el + '"[^>]*>[\\s\\S]*?font-size="([\\d.]+)"').exec(r.svg) || [])[1]);
    assert.equal(size('y-labels'), tick, id + ': numbers drawn at ' + size('y-labels') + ' pt');
    assert.equal(size('y-title'), title, id + ': y title drawn at ' + size('y-title') + ' pt');
    assert.equal(size('pairs'), tick, id + ': P values drawn at ' + size('pairs') + ' pt');
    const api = mkApi(L, S, { fig: g => M.applyJournal(g, id) }); api.ui.tab = 'page';
    const opts = [...walk({ kids: L.P.tabs.page(api) })].filter(n => typeof n === 'object' && n.tag === 'select' && n.a['aria-label'] === 'Size').flatMap(n => n.kids.map(text));
    assert.deepEqual(opts, [`Narrow, ${w} mm`, `Wide, ${wide} mm`]);
    M.applyJournal(f, '');
    assert.ok(f.panels.every(p => !(p.d.size && p.d.size.h)), 'back to Tally default: the journal height again');
  }
  /* a figure saved with the morning's 'poster' reads as Poster (A1) */
  const old = M.start(S).figures[0]; old.journal = 'poster'; assert.equal(M.journalOf(old).id, 'poster-a1');
});

test('species in the legend: the title row\'s species is italic (only its Latin parts), the strain plain', () => {
  const ctx = L.ctx;
  for (const f of [path.join(web, 'handover.js'), path.join(here, 'study.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
  const MICE = { Mouse: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'], Diet: ['Chow', 'Chow', 'Chow', 'Fat', 'Fat', 'Fat'], 'Weight (g)': ['21', '22', '23', '27', '28', '26'] };
  const cols = Object.entries(MICE).map(([name, cells]) => ({ name, cells }));
  const labels = { sheet: { layout: 'long', together: false }, cols: ['id', 'given', 'measure'].map(role => ({ role })) };
  const info = [{ one: 'mouse', many: 'mice' }, null, { species: 'Mus musculus', strain: 'C57BL/6J' }];
  const s = L.P.study.fromSheet({ cols, labels, info, engine: { unitRows } });
  const cap = M.draw(M.start(s).figures[0], s, L.F).caption;
  assert.match(cap.map(x => x.text).join(''), /^Figure 1\. Weight of mice \(Mus musculus, C57BL\/6J\) by Diet\./);
  assert.deepEqual(Array.from(cap.filter(x => x.italic && x.text !== 'P'), x => x.text), ['Mus musculus']);
});

/* bug (Part B NOTES, seen at 200 %): two panels in one column-width figure were cut at their cell's right edge (the third
   group and its P values out of view, at every zoom). Each panel must fit inside its own cell. */
test('two panels side by side: each is drawn inside its own cell, every group in view (no panel cut on the right)', () => {
  const page = M.start(S), f = page.figures[0];
  f.layout.rows = 1; f.layout.cols = 2;
  while (f.panels.length < 2) f.panels.push({ measure: S.measures[f.panels.length % S.measures.length].id, d: { graph: 'dots' } });
  const r = M.draw(f, S, L.F), colW = Math.floor((f.layout.width - f.layout.gap) / 2);
  assert.equal(r.ok, true);
  for (const it of r.items.filter(x => x.ok)) assert.ok(it.w <= colW + 0.01, `panel ${it.w.toFixed(1)} mm wide in a ${colW} mm cell`);
  assert.equal((r.svg.match(/data-el="x-labels"[\s\S]*?<\/g>/g) || []).map(g => (g.match(/<text/g) || []).length).join(','), '3,3', 'three group names in each panel');
});

/* code review (5 Dec 2026): choosing Poster must keep a panel height the person typed */
test('Poster keeps a panel height the person typed; going back to a journal keeps it too', () => {
  const f = M.start(S).figures[0];
  f.panels[0].d = Object.assign({}, f.panels[0].d, { size: Object.assign({}, f.panels[0].d.size, { h: 95 }) });
  M.applyJournal(f, 'poster-a1');
  assert.equal(f.panels[0].d.size.h, 95);
  M.applyJournal(f, 'nature');
  assert.equal(f.panels[0].d.size.h, 95);
});

/* review of the 05 screenshot (5 Dec 2026): with Poster the points and lines stayed journal-size beside 16 to 22 pt text. They are
   scaled in proportion (text 16 pt against 8: twice); a journal keeps its own; a point size the person set is kept */
test('Poster scales points and lines with the text; Tally default takes them back; a point size the person set is kept', () => {
  const draw = f => M.draw(f, S, L.F).svg;
  const axisW = svg => Number(/<g data-el="y-axis"><line[^>]*stroke-width="([\d.]+)"/.exec(svg)[1]), dot = svg => Number(/<circle[^>]*r="([\d.]+)"/.exec(svg)[1]);
  const plain = M.start(S).figures[0], a = draw(plain);
  /* points in proportion to the text against the 8 pt the default point goes with (A1 17 pt: 17/8; A0 24 pt: three times) */
  for (const [id, k, line] of [['poster-a1', 17 / 8, 1.5], ['poster-a0', 3, 2]]) {
    const f = M.start(S).figures[0]; M.applyJournal(f, id); const b = draw(f);
    assert.equal(axisW(b), line, id + ': axis line ' + axisW(b) + ' pt');
    assert.ok(Math.abs(dot(b) / dot(a) - k) < 0.06, id + ': points ' + dot(a) + ' -> ' + dot(b));
    M.applyJournal(f, ''); assert.equal(axisW(draw(f)), axisW(a)); assert.equal(dot(draw(f)), dot(a));
  }
  const h = M.start(S).figures[0]; M.applyJournal(h, 'poster-a0'); M.applyJournal(h, 'poster-a1');
  assert.equal(h.style.point, Math.round(L.F.panel.DEFAULTS.style.point * 17 / 8 * 100) / 100, 'from A0 to A1: the A1 point size');
  const g = M.start(S).figures[0]; g.style = Object.assign({}, g.style, { point: 2.2 }); M.applyJournal(g, 'poster-a1');
  assert.equal(g.style.point, 2.2, 'the person\'s point size');
});

/* round 3 (5 Dec 2026): on a poster the P values sat too close above their brackets (spaced for journal text). The gap between a P
   value and its bracket grows with the text above 10 pt; journal sizes keep 1 mm */
test('P brackets: the gap under a P value grows with the text on a poster; journal sizes unchanged', () => {
  const gap = f => { const svg = M.draw(f, S, L.F).svg, g = /<g data-el="pairs">([\s\S]*?)<\/g>/.exec(svg)[1];
    const bar = Number(/d="M[\d.]+ [\d.]+V([\d.]+)/.exec(g)[1]), txt = Number(/<text x="[\d.]+" y="([\d.]+)"/.exec(g)[1]); return (bar - txt) / (72 / 25.4); };   // mm
  const plain = M.start(S).figures[0], f = M.start(S).figures[0]; M.applyJournal(f, 'poster-a1');
  assert.ok(Math.abs(gap(plain) - 1) < 0.01, 'journal text: 1 mm, as before (' + gap(plain).toFixed(2) + ')');
  assert.ok(gap(f) >= 1.5, 'poster: ' + gap(f).toFixed(2) + ' mm');
});
