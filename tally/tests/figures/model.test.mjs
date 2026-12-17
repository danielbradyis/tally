// Figures block F2: the figure and panel records (TF-D-1, TF-D-2, TF-D-3, TF-E-9, section 7.1 and section 8).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const plain = x => JSON.parse(JSON.stringify(x));   // values from the figure context (another realm)
const eq = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);
import { load, preset, fixtureFigure, DATA, NOW } from './load.mjs';

const F = load();
const clone = o => JSON.parse(JSON.stringify(o));
const codes = r => r.errors.map(e => `${e.path}:${e.code}`);

test('TF-D-2: field names are exactly those of section 7.1', () => {
  const f = fixtureFigure(F);
  eq(Object.keys(f), ['id', 'analysis', 'name', 'graph', 'options', 'data', 'size', 'preset', 'style', 'overrides', 'notes', 'created', 'changed', 'saved']);
  eq(Object.keys(f.options), ['marks', 'intervals', 'average', 'bar', 'spread', 'fit', 'band', 'order', 'ratio', 'second']);
  eq(Object.keys(f.data), ['result', 'groups', 'measure', 'by']);
  eq(Object.keys(f.size), ['w', 'h', 'plotW', 'plotH']);
  eq(Object.keys(f.style), ['font', 'colours', 'sizes', 'lines', 'points', 'ticks', 'grid', 'legend', 'letter']);
  eq(Object.keys(f.style.sizes), ['tick', 'axis', 'title', 'legend', 'letter', 'note']);
  eq(Object.keys(f.style.lines), ['axis', 'tick', 'data', 'bar', 'fit']);
  eq(Object.keys(f.style.points), ['shape', 'size', 'fill', 'outline', 'alpha', 'spread']);
  eq(Object.keys(f.style.ticks.y), ['from', 'to', 'step', 'scale', 'dir', 'len']);
  eq(Object.keys(f.style.legend), ['show', 'place', 'order', 'frame']);
  eq(Object.keys(f.style.letter), ['case', 'bold', 'brackets']);
  const p = F.model.newPanel({ id: 'p1', preset: preset('safe-common'), now: NOW });
  eq(Object.keys(p), ['id', 'name', 'preset', 'width', 'height', 'items', 'letters', 'shared', 'gap', 'created', 'changed', 'saved']);
  eq(Object.keys(p.letters), ['on', 'start', 'fixed']);
  eq(Object.keys(p.shared), ['axisTitles', 'legend']);
});

test('TF-D-3 and TF-J-2: a new figure takes its sizes in mm and pt from the preset (Safe common, Nature, Frontiers)', () => {
  const s = fixtureFigure(F);
  eq(s.size, { w: 84, h: 59, plotW: null, plotH: null });
  eq(s.style.sizes, { tick: 8, axis: 8, title: 8, legend: 8, letter: 9, note: 8 });
  eq(s.style.lines, { axis: 0.75, tick: 0.75, data: 1, bar: 1, fit: 1 });
  eq(s.style.letter, { case: 'upper', bold: true, brackets: false });
  assert.equal(s.style.colours[0], '#0072b2'); assert.equal(s.style.colours.at(-1), '#f0e442', 'Okabe-Ito, yellow last');
  const n = fixtureFigure(F, 'nature');
  assert.equal(n.size.w, 89); assert.equal(n.style.sizes.tick, 7); assert.equal(n.style.sizes.letter, 8); assert.equal(n.style.letter.case, 'lower');
  assert.equal(fixtureFigure(F, 'frontiers').style.lines.axis, 2);
});

test('TF-D-1: a figure saved and reopened is the same record and draws the same SVG, byte for byte', () => {
  const f = fixtureFigure(F);
  f.overrides['y-title'] = { text: 'Cholesterol (mg/dL)', size: 9 }; f.notes.push({ id: 'n1', text: 'Day 7', x: 10, y: 5, size: 8 });
  const r = F.model.fromJSON(F.model.toJSON(f), 'figure');
  assert.ok(r.ok, JSON.stringify(r.errors));
  eq(r.value, f);
  assert.equal(F.draw.dotFigure(r.value, DATA).svg, F.draw.dotFigure(f, DATA).svg);
  const p = F.model.newPanel({ id: 'p1', preset: preset('nature'), now: NOW });
  p.items.push({ figure: 'fig1', x: 0, y: 0 }); p.letters.fixed.fig1 = 'c';
  const q = F.model.fromJSON(F.model.toJSON(p), 'panel');
  assert.ok(q.ok, JSON.stringify(q.errors)); eq(q.value, p);
});

test('untrusted input: not JSON, wrong types, unknown and missing fields are refused with paths', () => {
  eq(codes(F.model.fromJSON('{', 'figure')), ['figure:not-json']);
  eq(codes(F.model.fromJSON('[]', 'figure')), ['figure:not-an-object']);
  const f = clone(fixtureFigure(F));
  f.extra = 1; delete f.notes; f.size.w = '89'; f.style.points.shape = 'star'; f.style.colours.push('red');
  const r = F.model.validateFigure(f);
  assert.equal(r.ok, false);
  for (const c of ['figure.extra:unknown-field', 'figure.notes:missing', 'figure.size.w:not-a-number', 'figure.style.points.shape:bad-value', 'figure.style.colours[8]:bad-value']) assert.ok(codes(r).includes(c), c + ' in ' + codes(r));
});

test('untrusted input: numbers outside their range are moved into it (1 to 500 mm, 2 to 72 pt)', () => {
  const f = clone(fixtureFigure(F));
  f.size.w = 1e9; f.size.h = -5; f.style.sizes.tick = 0.1; f.style.sizes.axis = 1000; f.style.points.alpha = 7;
  const r = F.model.validateFigure(f);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.equal(r.value.size.w, 500); assert.equal(r.value.size.h, 1); assert.equal(r.value.style.sizes.tick, 2); assert.equal(r.value.style.sizes.axis, 72); assert.equal(r.value.style.points.alpha, 1);
  const g = clone(fixtureFigure(F)); g.size.w = Infinity;
  assert.ok(codes(F.model.validateFigure(g)).includes('figure.size.w:not-a-number'), 'Infinity cannot come from JSON but is refused');
});

test('untrusted input: prototype keys, bad element ids, control characters and over-long text are refused', () => {
  const r = F.model.fromJSON('{"__proto__":{"polluted":1}}', 'figure');
  assert.equal(r.ok, false); assert.equal({}.polluted, undefined);
  const f = clone(fixtureFigure(F));
  f.overrides = JSON.parse('{"__proto__":{"text":"x"},"y-title":{"text":"a\\u0007b"},"x-title":{"text":"' + 'x'.repeat(501) + '"},"constructor":{"hidden":true}}');
  const c = codes(F.model.validateFigure(f));
  assert.ok(c.includes('figure.overrides.__proto__:bad-element-id'), c);
  assert.ok(c.includes('figure.overrides.y-title.text:control-character'), c);
  assert.ok(c.includes('figure.overrides.x-title.text:too-long'), c);
  const v = clone(fixtureFigure(F)); v.overrides = { constructor: { hidden: true } };
  const ok = F.model.validateFigure(v);
  assert.ok(ok.ok); assert.ok(Object.hasOwn(ok.value.overrides, 'constructor')); assert.equal(typeof ok.value.overrides.hasOwnProperty, 'function', 'prototype untouched');
  const b = clone(fixtureFigure(F)); b.name = 'a‮b';
  assert.ok(codes(F.model.validateFigure(b)).includes('figure.name:control-character'), 'bidirectional override refused');
});

test('TF-E-9: result-like text is refused in titles, notes and loaded overrides; "Day 7" is accepted; bracket text never', () => {
  for (const bad of ['P = 0.012', 'p<0.05', 'P ≤ 0.01', 'n.s.', 'ns', '*', '**', 'Chow ***', '****']) {
    assert.ok(F.model.looksLikeResult(bad), bad);
    const f = clone(fixtureFigure(F)); f.overrides['y-title'] = { text: bad };
    assert.ok(codes(F.model.validateFigure(f)).includes('figure.overrides.y-title.text:looks-like-a-result'), bad);
    const g = clone(fixtureFigure(F)); g.notes = [{ id: 'n1', text: bad, x: 0, y: 0, size: 8 }];
    assert.ok(codes(F.model.validateFigure(g)).includes('figure.notes[0].text:looks-like-a-result'), bad);
  }
  for (const good of ['Day 7', 'Cholesterol (mg/dL)', 'Plasma', 'Snps', 'Mean (SD)', 'Ns cells', 'Group p1']) assert.ok(!F.model.looksLikeResult(good), good);
  const h = clone(fixtureFigure(F)); h.overrides['bracket-0'] = { text: 'anything', hidden: true };
  assert.ok(codes(F.model.validateFigure(h)).includes('figure.overrides.bracket-0.text:result-text-not-editable'));
  const k = clone(fixtureFigure(F)); k.overrides['bracket-0'] = { hidden: true, x: 1 };
  assert.ok(F.model.validateFigure(k).ok, 'a bracket can be hidden or moved');
});

test('panels: at most 8 figures; letters are single letters; gap clamped', () => {
  const p = F.model.newPanel({ id: 'p1', preset: preset('safe-common'), now: NOW });
  p.items = Array.from({ length: 9 }, (_, i) => ({ figure: 'f' + i, x: 0, y: 0 }));
  p.letters.start = 'AB'; p.gap = 900;
  const c = codes(F.model.validatePanel(p));
  assert.ok(c.includes('panel.items:too-many') && c.includes('panel.letters.start:bad-value'), c);
  const q = F.model.newPanel({ id: 'p1', preset: preset('safe-common'), now: NOW }); q.gap = 900;
  assert.equal(F.model.validatePanel(q).value.gap, 50);
});

test('a huge file is refused before parsing', () => {
  eq(codes(F.model.fromJSON(' '.repeat(2 * 1024 * 1024 + 1), 'figure')), ['figure:too-long']);
});

test('review fixes: more result-like forms, no "columns" spread, at least one colour, __proto__ letter key', () => {
  for (const bad of ['p-value < 0.05', 'P value 0.03', 'pval=0.2', 'P-values of 0.01']) assert.ok(F.model.looksLikeResult(bad), bad);
  for (const good of ['Plasma value', 'pH 7.4', 'Day 7']) assert.ok(!F.model.looksLikeResult(good), good);
  const a = clone(fixtureFigure(F)); a.style.points.spread = 'columns'; a.style.colours = [];
  const c = codes(F.model.validateFigure(a));
  assert.ok(c.includes('figure.style.points.spread:bad-value') && c.includes('figure.style.colours:empty'), c);
  const p = clone(F.model.newPanel({ id: 'p1', preset: preset('safe-common'), now: NOW }));
  p.letters.fixed = JSON.parse('{"__proto__":"A"}');
  assert.ok(codes(F.model.validatePanel(p)).includes('panel.letters.fixed.__proto__:bad-value'));
});
