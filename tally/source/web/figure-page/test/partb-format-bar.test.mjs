// Part B step 2 (5 Dec 2026): the format bar's runs, without a page. Daniel, 4 Dec 2026 (design/raw/2026-12-04-daniel-
// units-predictive-designed-mini-format-bar-...): "one small Word-style bar" on any selected text; bold, italic, underline,
// super/subscript, Greek and symbols, size, colour (Part B brief, must-have 1). The page itself: partb.browser.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { here, web } from './load.mjs';
import { OWN } from '../parts.mjs';

const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(web, 'i18n.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(here, 'format-bar.js'), 'utf8'), ctx);
const B = ctx.TallyFormatBar, plain = v => JSON.parse(JSON.stringify(v));
const R = [{ text: 'Length (um)' }];

test('the bar is one module, loaded by every build that carries the figure page (Tally.html too)', () => {
  assert.equal(OWN[0], 'format-bar.js');
});

test('toggle: bold on a part, then off again (as Word: on for all when any lacks it)', () => {
  const on = B.toggle(R, 8, 10, 'bold');
  assert.deepEqual(plain(on), [{ text: 'Length (' }, { text: 'um', bold: true }, { text: ')' }]);
  assert.deepEqual(plain(B.toggle(on, 8, 10, 'bold')), [{ text: 'Length (um)' }]);
  assert.deepEqual(plain(B.toggle(on, 7, 10, 'bold')), [{ text: 'Length ' }, { text: '(um', bold: true }, { text: ')' }], 'part bold: all bold');
});

test('super and subscript exclude each other; size and colour are set and taken off', () => {
  let r = B.toggle(R, 8, 10, 'sup');
  r = B.toggle(r, 8, 10, 'sub');
  assert.deepEqual(plain(r)[1], { text: 'um', sub: true });
  r = B.apply(r, 0, 6, 'colour', '#d55e00'); r = B.apply(r, 0, 6, 'size', 12);
  assert.deepEqual(plain(r)[0], { text: 'Length', colour: '#d55e00', size: 12 });
  assert.deepEqual(plain(B.apply(r, 0, 6, 'colour', null))[0], { text: 'Length', size: 12 });
  assert.equal(B.has(r, 0, 6, 'colour', '#d55e00'), true);
});

test('typing over a selection keeps the format of the letter before it', () => {
  const r = B.toggle(R, 8, 10, 'italic');
  assert.deepEqual(plain(B.insert(r, 9, 10, 'µm')), [{ text: 'Length (' }, { text: 'uµm', italic: true }, { text: ')' }]);
});

test('a plain box keeps real characters: m-1 becomes m⁻¹, and x² again lowers it back; CO2 gets a real subscript', () => {
  assert.equal(B.raise('-1'), '⁻¹');
  assert.equal(B.raise('⁻¹'), '-1');
  assert.equal(B.lower('2'), '₂');
  assert.equal(B.raise('₂'), '²', 'a lowered 2 raised becomes a raised 2');
  assert.equal(B.raise('a1'), 'a¹', 'a letter without a raised form stays');
});

test('the symbols hold the Greek letters and the unit signs (µ, °, ±, ×, ≤, ≥)', () => {
  for (const c of ['α', 'β', 'Δ', 'Ω', 'µ', '°', '±', '×', '≤', '≥']) assert.ok(B.SYMBOLS.includes(c), c);
  assert.equal(B.COLOURS.length, 9);
});
