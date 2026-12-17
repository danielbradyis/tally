// Figures block F2: journal presets from the publisher data file (TF-J-1 to TF-J-4).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { presets, rules, src } from './load.mjs';
import { makePresets } from '../../tools/make-presets.mjs';

test('presets.json is up to date with the data file and presets.js', () => {
  assert.equal(fs.readFileSync(path.join(src, 'presets.json'), 'utf8'), makePresets(), 'run: node tools/make-presets.mjs');
});

test('TF-J-3: one preset per derived_presets entry, Safe common first', () => {
  assert.deepEqual(presets.map(p => p.id), rules.derived_presets);
  assert.equal(presets[0].id, 'safe-common');
});

test('TF-J-2: Safe common values', () => {
  const s = presets[0];
  assert.deepEqual(s.widths, { single: 84, oneHalf: 120, double: 173, min: null, max: 173 });
  assert.equal(s.maxHeight, 170); assert.equal(s.font.default, 8); assert.equal(s.font.min, 8);
  assert.deepEqual({ axis: s.lines.axis, tick: s.lines.tick, data: s.lines.data, min: s.lines.min }, { axis: 0.75, tick: 0.75, data: 1, min: 0.5 });
  assert.deepEqual(s.letters, { case: 'upper', size: 9, bold: true, brackets: false, position: 'top left' });
});

/* TF-J-1: every value either equals the publisher's field ('stated') or Safe common's field, or a stated bound of
   the publisher's range when Safe common's value lies outside it. */
const FIELD = {
  'widths.single': p => p.widths_mm.single, 'widths.oneHalf': p => (Array.isArray(p.widths_mm.one_and_half) ? p.widths_mm.one_and_half.find(Number.isFinite) : p.widths_mm.one_and_half),
  'widths.double': p => p.widths_mm.double, 'widths.min': p => p.widths_mm.min, 'widths.max': p => p.widths_mm.max, maxHeight: p => p.max_height_mm,
  'font.default': p => p.font_size_pt.default, 'font.min': p => p.font_size_pt.min, 'font.max': p => p.font_size_pt.max, 'font.title': p => p.font_size_pt.title,   // font.title: the Poster preset (5 Dec 2026); null when not stated
  'lines.min': p => p.min_line_pt, 'lines.axis': p => p.line_defaults_pt?.axis, 'lines.tick': p => p.line_defaults_pt?.tick, 'lines.data': p => p.line_defaults_pt?.data,
  'letters.case': p => p.panel_letters.case, 'letters.size': p => p.panel_letters.size_pt, 'letters.bold': p => p.panel_letters.bold, 'letters.brackets': p => p.panel_letters.brackets, 'letters.position': p => p.panel_letters.position,
  'resolution.lineArt': p => p.resolution_dpi?.line_art, 'resolution.halftone': p => p.resolution_dpi?.halftone, 'resolution.combination': p => p.resolution_dpi?.combination,
  colourMode: p => p.colour_mode, textOutlined: p => p.text_outlined,
};
const get = (o, k) => k.split('.').reduce((a, b) => a?.[b], o);
test('TF-J-1: every preset value traces to a field of the data file', () => {
  const safe = rules.publishers.find(p => p.id === 'safe-common');
  for (const pr of presets) {
    const src = rules.publishers.find(p => p.id === pr.id);
    assert.deepEqual(Object.keys(pr.from).sort(), Object.keys(FIELD).sort(), pr.id + ': every value has an origin');
    for (const [k, field] of Object.entries(FIELD)) {
      const v = get(pr, k), how = pr.from[k];
      if (how === 'stated') assert.deepEqual(v, field(src), `${pr.id} ${k}`);
      else if (how.startsWith('safe-common, moved')) {
        const bounds = [src.widths_mm.min, src.widths_mm.max, src.font_size_pt.min, src.font_size_pt.max, src.min_line_pt, pr.font.default];
        assert.ok(bounds.includes(v), `${pr.id} ${k}: ${v} is a stated bound`);
      } else {
        assert.ok(how.startsWith('safe-common'), `${pr.id} ${k}: ${how}`);
        assert.ok(field(src) === null || field(src) === undefined || (k === 'letters.case' && field(src) === 'either'), `${pr.id} ${k}: not stated by the publisher`);
        const sv = k === 'letters.size' ? Math.max(safe.panel_letters.size_pt, pr.font.default + 1) : field(safe);
        assert.deepEqual(v, k === 'widths.min' || k === 'font.max' || k === 'font.title' ? null : sv, `${pr.id} ${k} equals Safe common`);
      }
    }
  }
});

test('TF-J-4: each preset carries its sources with dates and its verified state', () => {
  for (const p of presets) {
    assert.ok(p.sources.length > 0, p.id);
    for (const s of p.sources) assert.match(s.fetched, /^\d{4}-\d{2}-\d{2}$/, p.id);
    assert.ok([true, false, 'partly', 'derived'].includes(p.verified), p.id);
  }
  assert.equal(presets.find(p => p.id === 'cell-press').verified, false);
});

test('preset values stay inside the publisher\'s stated limits', () => {
  for (const p of presets) {
    if (p.font.min !== null) assert.ok(p.font.default >= p.font.min, p.id);
    if (p.font.max !== null) assert.ok(p.font.default <= p.font.max, p.id);
    for (const k of ['axis', 'tick', 'data']) assert.ok(p.lines[k] >= p.lines.min, `${p.id} ${k}`);
    for (const k of ['single', 'double']) {
      if (p.widths.min !== null) assert.ok(p.widths[k] >= p.widths.min, `${p.id} ${k}`);
      if (p.widths.max !== null) assert.ok(p.widths[k] <= p.widths.max, `${p.id} ${k}`);
    }
  }
});
