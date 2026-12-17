// Part A fix round (4 Dec 2026): journal sizes for a new figure, and the Journal list in Page & Looks.
// Daniel, 4 Dec 2026: "1, journal sizes with zoom"; "automatic switching of the design to meet the journals requirments.
// so it should offer whiley, NPG mdpi etc". MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTabs, mkApi, labels, walk } from './harness.mjs';
import { STUDIES } from './fixtures/studies.mjs';
import { web } from './load.mjs';

const L = loadTabs(), S3 = STUDIES.three;
L.ctx.TALLY_FIGURE_PRESETS = JSON.parse(fs.readFileSync(path.join(web, 'figures', 'presets.json'), 'utf8')).presets;
const kids = (api, tab) => [...walk({ kids: L.P.tabs[tab](api) })];
const sizes = svg => new Set([...svg.matchAll(/<text[^>]* font-size="([\d.]+)"/g)].map(m => Number(m[1])));
const pick = (api, v) => { const s = kids(api, 'page').find(n => n.tag === 'select' && n.a['aria-label'] === 'Journal'); assert.ok(s, 'a Journal list'); s.a.onchange({ target: { value: v } }); };

/* changed 5 Dec 2026 (job report-figures), Daniel: "the writing for the y-axis and x-axis labels are too small. Should be a size larger. The p-value
   sizes are huge, so make it that size": axis titles 10 pt, numbers and P values 9 pt, group names 8 pt (were 9, 8, 8, 8) */
test('a new figure opens one size above journal sizes: titles 10 pt, numbers and P values 9 pt, group names 8 pt, 89 mm', () => {
  const api = mkApi(L, S3), r = L.P.model.draw(api.fig(), S3, L.F), s = sizes(r.svg);
  assert.equal(api.fig().layout.width, 89);
  assert.ok(s.has(10) && s.has(9) && s.has(8), [...s].join());
  assert.ok(![...s].some(v => v > 10 && v !== 12), 'no 16 pt text: ' + [...s].join());
  assert.ok(!s.has(16));
});
test('the Journal list offers every preset and Tally default; Tally default is chosen at first', () => {
  const api = mkApi(L, S3), sel = kids(api, 'page').find(n => n.tag === 'select' && n.a['aria-label'] === 'Journal');
  const vals = sel.kids.filter(o => o.tag === 'option').map(o => o.a.value);
  assert.equal(vals[0], ''); assert.ok(['nature', 'wiley', 'mdpi', 'cell-press'].every(v => vals.includes(v)));
  assert.equal(vals.length, 1 + L.ctx.TALLY_FIGURE_PRESETS.length);
});
test('Nature: 89 mm and 7 pt or less; MDPI and Wiley give their own width and 8 pt; Tally default restores', () => {
  const api = mkApi(L, S3);
  pick(api, 'nature');
  assert.equal(api.fig().layout.width, 89);
  let s = sizes(L.P.model.draw(api.fig(), S3, L.F).svg);
  assert.ok(Math.max(...s) <= 7 || [...s].filter(v => v > 7).every(v => v === 8), 'text: ' + [...s]);   // 8 pt is the panel letter
  assert.ok(![...s].some(v => v > 8));
  assert.ok(!kids(api, 'page').some(n => n.tag === 'select' && n.a['aria-label'] === 'Size' && n.kids.some(o => o.a && o.a.value === '84')));
  pick(api, 'mdpi'); assert.equal(api.fig().layout.width, 84);
  s = sizes(L.P.model.draw(api.fig(), S3, L.F).svg); assert.ok(s.has(8));
  pick(api, 'wiley'); assert.equal(api.fig().layout.width, 84);
  const sz = kids(api, 'page').find(n => n.tag === 'select' && n.a['aria-label'] === 'Size');
  assert.deepEqual(sz.kids.filter(o => o.tag === 'option').map(o => o.a.value), ['84', '120', '173']);
  pick(api, '');
  assert.equal(api.fig().layout.width, 89);
  s = sizes(L.P.model.draw(api.fig(), S3, L.F).svg);
  assert.ok(s.has(9) && s.has(8));
  assert.equal(api.fig().journal, undefined);
});
test('Nature on two panels: the panel letters take the preset\'s letters.size, every other text is 7 pt or less', () => {
  const two = Object.assign({}, S3, { measures: [S3.measures[0], Object.assign({}, S3.measures[0], { id: 'm2', name: 'Length', unit: 'mm' })] });
  const api = mkApi(L, two); pick(api, 'nature');
  const P = L.ctx.TALLY_FIGURE_PRESETS.find(p => p.id === 'nature'), svg = L.P.model.draw(api.fig(), two, L.F).svg;
  const texts = [...svg.matchAll(/<text[^>]* font-size="([\d.]+)"[^>]*>([^<]*)/g)].map(m => [Number(m[1]), m[2]]);
  const letters = texts.filter(([, t]) => /^[a-b]$/.test(t)), rest = texts.filter(([, t]) => !/^[a-b]$/.test(t));
  assert.equal(letters.length, 2, 'two panel letters'); assert.ok(letters.every(([z]) => z === P.letters.size), 'letters ' + P.letters.size + ' pt');
  assert.ok(rest.length > 10 && rest.every(([z]) => z <= 7), 'all other text 7 pt or less: ' + [...new Set(rest.map(r => r[0]))]);
});
test('a journal sets the lines, the panel letter case and the export font through the preset', () => {
  const api = mkApi(L, S3); pick(api, 'nature');
  assert.equal(api.fig().panels[0].d.lines.axis, 0.75);
  const r = L.P.model.draw(api.fig(), S3, L.F);
  assert.ok(r.ok, r.reason);
  assert.equal(L.F.make.preset.id, 'safe-common', 'the drawing leaves the global preset as it found it');
});
