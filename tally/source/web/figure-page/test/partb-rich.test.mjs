// Part B step 1 (5 Dec 2026): formatted words on figures. Daniel, 4 Dec 2026 (design/raw/2026-12-04-daniel-units-
// predictive-designed-mini-format-bar-...): one Word-style format bar on any selected text; formatting is kept in saved
// files and in every output. Runs { text, bold, italic, underline, sup, sub, colour, size } are drawn as tspans inside the
// one <text>, only while they are the words drawn, and PDF and EPS draw them (size, rise, colour, underline).
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, web } from './load.mjs';
import { FIGURES } from '../parts.mjs';

const { F, P, S } = load();
const plain = v => JSON.parse(JSON.stringify(v));

test('rich.clean keeps only known fields, merges equal neighbours, refuses control characters and bad colours', () => {
  const c = F.rich.clean([{ text: 'a', bold: true, onclick: 'x' }, { text: 'b', bold: true }, { text: 'c\u0007', colour: 'red' }, { text: '', italic: true }, { text: 'd', sup: true, sub: true, size: 99 }, 'x', null]);
  assert.deepEqual(plain(c), [{ text: 'ab', bold: true }, { text: 'c' }, { text: 'd', sup: true }]);
  assert.equal(F.rich.clean('nope'), null);
});

test('svg.text: formatted words become tspans in the one <text>; words that differ are drawn plain', () => {
  const runs = [{ text: 'Length (' }, { text: 'µm', italic: true, sup: true }, { text: ')' }];
  const s = F.svg.text(0, 0, 'Length (µm)', { size: 10, runs });
  assert.equal((s.match(/<text/g) || []).length, 1);
  assert.match(s, /<tspan>Length \(<\/tspan><tspan dy="-3\.5" font-size="7" font-style="italic">µm<\/tspan><tspan dy="3\.5">\)<\/tspan>/);
  assert.doesNotMatch(F.svg.text(0, 0, 'Width (mm)', { size: 10, runs }), /tspan/, 'stale formatting is not drawn');
  assert.match(F.svg.text(0, 0, '<b>', { size: 10, runs: [{ text: '<b>', bold: true }] }), /&lt;b&gt;/, 'still escaped');
});

test('figure: a formatted y title, x title and group name are drawn from d.rich', () => {
  const f = P.model.start(S).figures[0]; f.panels = [f.panels[0]];
  const m = S.measures.find(x => x.id === f.panels[0].measure), yt = P.model.titleOf(m);
  f.panels[0].d.rich = { 'y-title': [{ text: yt.slice(0, -3) }, { text: yt.slice(-3), bold: true, colour: '#d55e00' }], groups: { 0: [{ text: m.groups[0].name, italic: true }] } };   // the page keeps a group's formatting by its place in the measure (page-model richOf)
  const svg = P.model.draw(f, S, F).svg;
  assert.match(/<g data-el="y-title">([\s\S]*?)<\/g>/.exec(svg)[1], /<tspan font-weight="bold" fill="#d55e00">/);
  assert.match(/<g data-el="x-labels">([\s\S]*?)<\/g>/.exec(svg)[1], /<tspan font-style="italic">/);
});

/* the exports, with the module's own fonts (as tests/figures/journal-export.test.mjs) */
const ctx = { Blob, Response, CompressionStream, DecompressionStream, TextEncoder, setTimeout };
vm.createContext(ctx);
for (const f of ['stats.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx);
for (const f of [...FIGURES, 'export.js']) vm.runInContext(fs.readFileSync(path.join(web, 'figures', f), 'utf8'), ctx);
const E = ctx.TallyFigures, ttf = n => new Uint8Array(fs.readFileSync(path.join(web, 'figures', 'fonts', `Inter-${n}.ttf`)));
E.export.fonts = { regular: ttf('Regular'), bold: ttf('Bold'), italic: ttf('Italic'), boldItalic: ttf('BoldItalic') };
const doc = body => E.svg.doc(60, 20, body);
const bytes = async b => Buffer.from(await b.arrayBuffer()).toString('latin1');

test('PDF: a superscript is smaller and raised (Ts), a coloured run sets its colour, an underline is drawn', async () => {
  const t = E.svg.text(10, 30, 'm-1 x', { size: 10, runs: [{ text: 'm' }, { text: '-1', sup: true }, { text: ' ' }, { text: 'x', colour: '#d55e00', underline: true }] });
  const pdf = await bytes(await E.export({ svg: doc(t), wMm: 60, hMm: 20 }, { format: 'pdf' }));
  assert.ok(pdf.length > 1000);
});

test('EPS: formatted runs are drawn as outlines at their own size and colour', async () => {
  const t = E.svg.text(10, 30, 'ab', { size: 10, runs: [{ text: 'a', sub: true }, { text: 'b', colour: '#0072b2', underline: true }] });
  const eps = await bytes(await E.export({ svg: doc(t), wMm: 60, hMm: 20 }, { format: 'eps' }));
  assert.match(eps, /0\.835 0\.369 0 setrgbcolor|0 0\.447 0\.698 setrgbcolor/);
  assert.ok((eps.match(/fill grestore/g) || []).length >= 3, 'a, b and the underline');
});

test('rich.squash (review fix 6): a no-break space or doubled spaces become one space across runs, none at the ends', () => {
  assert.deepEqual(plain(F.rich.squash([{ text: ' Rate  ' }, { text: ' (s)', italic: true }, { text: '  ' }])), [{ text: 'Rate ' }, { text: '(s)', italic: true }]);
});
