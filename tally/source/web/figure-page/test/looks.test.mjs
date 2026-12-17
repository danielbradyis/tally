// Saved looks (job figure-menu, 28 Nov 2026; SPEC TF-E-10, TF-S-4): a look applied then saved again is the same look;
// it carries colours, outlines, line weight, symbols and text sizes to a new figure and another graph type, and never
// a measure, a graph type or the data's own marks; the strict reader refuses what TF-S-4 refuses.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here } from './load.mjs';

const { F, P, S, ctx } = load();
vm.runInContext(fs.readFileSync(path.join(here, 'looks.js'), 'utf8'), ctx, { filename: 'looks.js' });
const LK = P.looks;
const plain = v => JSON.parse(JSON.stringify(v));

function designed() {
  const f = P.model.start(S).figures[0];
  f.style = { text: 10, tick: 9, group: 14, title: 11, point: 2.4, line: 1.5 };
  f.letters = { on: true, size: 16 };
  f.key = { show: true };
  f.legend = { place: 'right', size: 9, frame: false, order: 'az', names: ['Fresh leaf'] };
  Object.assign(f.panels[0].d, { points: { shape: 'square', spread: 'none' }, interval: { shape: 'caps', place: 'over' }, groupNames: { bold: false }, size: { groupWidth: 22 },
    marks: { groups: { 0: { fill: '#d55e00', alpha: 0.6, outline: '#000000', outlineWidth: 0.8, outlineAlpha: 0.9 }, 2: { shape: 'star', size: 3 } }, points: { '1:2': { hidden: true } } } });
  return f;
}

test('a look applied then saved again is the same look (several figures)', () => {
  const figs = [designed(), P.model.start(S).figures[0], (() => { const f = designed(); f.panels[0].d.marks = null; f.key = { show: false }; return f; })()];
  for (const f of figs) {
    const a = LK.of(f, 0, 'Mine');
    assert.equal(a.ok, true, a.reason);
    const g = P.model.start(S).figures[0];
    LK.apply(g, a.look);
    const b = LK.of(g, 0, 'Mine');
    assert.deepEqual(plain(b.look), plain(a.look));
    LK.apply(g, b.look);
    assert.deepEqual(plain(LK.of(g, 1, 'Mine').look), plain(a.look), 'every panel takes the look');
  }
});

test('the look holds colours, outlines, line weight, symbols and text sizes, and nothing of the data', () => {
  const l = LK.of(designed(), 0, 'Paper').look;
  assert.deepEqual(plain(l.style), { text: 10, tick: 9, group: 14, title: 11, point: 2.4, line: 1.5 });
  assert.deepEqual(plain(l.panel.groups[0]), { fill: '#d55e00', outline: '#000000', outlineWidth: 0.8, alpha: 0.6, outlineAlpha: 0.9 });
  assert.equal(l.panel.shape, 'square');
  const text = JSON.stringify(l);
  for (const no of ['measure', 'graph', 'yAxis', 'hidden', 'Fresh leaf', 'names', 'titles']) assert.equal(text.includes(no), false, no);
});

test('applied to a new figure with another graph type: the graph type, measures, typed titles and hidden points stay', () => {
  const look = LK.of(designed(), 0, 'Paper').look;
  const g = P.model.start(S).figures[0];
  Object.assign(g.panels[1].d, { graph: 'box', titles: { y: 'Mine' }, marks: { points: { '0:1': { ring: true } } } });
  LK.apply(g, look);
  assert.equal(g.panels[1].d.graph, 'box');
  assert.equal(g.panels[1].d.titles.y, 'Mine');
  assert.equal(g.panels[1].d.marks.points['0:1'].ring, true);
  assert.equal(g.panels[1].d.marks.groups[0].fill, '#d55e00');
  const r = P.model.draw(g, S, F);
  assert.equal(r.ok, true, r.reason);
  assert.ok(r.svg.includes('fill="#d55e00"'), 'the box graph draws the look’s colour');
  assert.ok(r.svg.includes('stroke-width="1.5"'), 'and its line weight');
});

test('TF-S-4: markup, url(, a 2 MB file and a colour "red;" are refused; unknown fields dropped; numbers moved into range', () => {
  const base = { tally: 'look', name: 'Ok', style: { line: 1 } };
  assert.equal(LK.clean(Object.assign({}, base, { name: '<script>alert(1)</script>' })).ok, false);
  assert.equal(LK.clean(Object.assign({}, base, { name: 'x url(a.png)' })).ok, false);
  assert.equal(LK.clean(Object.assign({}, base, { panel: { groups: { 0: { fill: 'url(#a)' } } } })).ok, false);
  assert.equal(LK.fromFile(JSON.stringify(Object.assign({}, base, { pad: 'x'.repeat(2 * 1024 * 1024) }))).ok, false);
  assert.equal(LK.clean(Object.assign({}, base, { panel: { groups: { 0: { fill: 'red;' } } } })).reason, 'colour');
  const c = LK.clean(Object.assign({}, base, { style: { line: 0.1, text: 2, point: 99 }, extra: 1, panel: { shape: 'heart', groups: { 0: { size: 50, evil: 'x' } } } }));
  assert.equal(c.ok, true);
  assert.deepEqual(plain(c.look.style), { text: 5, point: 8, line: 0.25 });
  assert.equal('extra' in c.look, false);
  assert.equal('shape' in c.look.panel, false);
  assert.deepEqual(plain(c.look.panel.groups[0]), { size: 10 });
  assert.equal(LK.fromFile('not json').ok, false);
  assert.equal(LK.fromFile(JSON.stringify({ name: 'no marker' })).ok, false);
});

test('export then import gives the same look', () => {
  const l = LK.of(designed(), 0, 'Shared').look, back = LK.fromFile(LK.toFile(l));
  assert.equal(back.ok, true);
  assert.deepEqual(plain(back.look), plain(l));
});

test('saved in the browser’s storage under its own new key; other keys untouched; a name used again replaces', () => {
  const mem = { 'tally.projects': '{"keep":1}' }, storage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const st = LK.store(storage), l = LK.of(designed(), 0, 'A').look;
  assert.equal(st.save('Paper', l).ok, true);
  assert.equal(st.save('Poster', l).ok, true);
  assert.equal(st.save('Paper', Object.assign({}, l, { style: { line: 2 } })).ok, true);
  assert.deepEqual(plain(st.list().map(x => x.name)), ['Paper', 'Poster']);
  assert.equal(st.list()[0].style.line, 2);
  assert.equal(st.save('<b>', l).ok, false);
  st.remove('Poster');
  assert.deepEqual(plain(st.list().map(x => x.name)), ['Paper']);
  assert.deepEqual(Object.keys(mem).sort(), ['tally.figures.looks', 'tally.projects']);
  assert.equal(mem['tally.projects'], '{"keep":1}');
  mem['tally.figures.looks'] = '[{"name":"<x>"},{"name":"Fine","style":{"line":1}}, 5]';
  assert.deepEqual(plain(st.list().map(x => x.name)), ['Fine'], 'a bad stored entry is skipped, never thrown');
});
