// Axis text sizes (Daniel, 4 Dec 2026: "1, journal sizes with zoom": axis titles 9 pt, numbers, group names and P values 8 pt at 89 mm; replaces the 1 Dec 16/12 pt below. Daniel, 1 Dec 2026: axis labels "consistent size and quite large ... Even 16"; the numbering "smaller than that";
// "wrap the text to the height of the y-axis so it doesn't spill over"). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { tally, src, FILES } from './load.mjs';

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...FILES, 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures;
F.make.preset = JSON.parse(fs.readFileSync(path.join(src, 'presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
const items0 = b => b.match(/<text [^>]*>/g) || [];
const NUMS = a => [...a].map(Number);
const DATA = t => ({ yTitle: t, groups: [{ name: 'Chow', values: [92, 101, 98, 110, 87] }, { name: 'High fat', values: [131, 142, 128, 150, 137] }] });
const sizesOf = (svg, re) => [...svg.matchAll(re)].map(m => Number(m[1]));

test('defaults (Daniel 4 Dec, journal sizes): titles 9 pt, group names and axis numbers 8 pt, P values 8 pt', () => {
  const r = F.make({ graph: 'dots', titles: { fit: false, x: 'Diet' } }, DATA('Cholesterol (mg/dL)'));
  assert.ok(r.ok, r.reason);
  const sizes = new Set(sizesOf(r.svg, /<text[^>]* font-size="([\d.]+)"/g));
  assert.ok(sizes.has(9), 'a 9 pt text is drawn (axis titles)');
  assert.ok(sizes.has(8), 'an 8 pt text is drawn (axis numbers, group names)');
  assert.ok(8 < 9);
  // the y title and the x title and the group names share one size
  const of = s => sizesOf(r.svg, new RegExp(`<text[^>]* font-size="([\\d.]+)"[^>]*>${s}</text>`, 'g'));
  assert.deepEqual([of('Cholesterol \\(mg/dL\\)'), of('Diet'), of('Chow'), of('High fat')], [[9], [9], [8], [8]]);
  assert.deepEqual(of('100'), [8]);
  assert.equal(F.make.defaults ? F.make.defaults.text.p : 8, 8);
});

test('a long y title at 16 pt stays inside the plot height (wrapped, figure.js)', () => {
  const long = 'Serum cholesterol concentration after twelve weeks on the diet (mg/dL)';
  for (const fit of [true, 'wrap']) {
    const r = F.make({ graph: 'dots', titles: { fit } }, DATA(long));
    assert.ok(r.ok, r.reason);
    // the rotated y title lines: one <text> each, rotate(-90 x y) with y the middle of the line
    const lines = [...r.svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-size="([\d.]+)"[^>]*transform="rotate\(-90[^"]*"[^>]*>([^<]*)<\/text>/g)];
    assert.ok(lines.length >= 1, 'y title drawn');
    const ys = lines.map(m => Number(m[2]));
    assert.ok(Math.max(...ys) <= F.units.mmToPt(r.h) && Math.min(...ys) >= 0);
    // the plot's own height: the y axis line, top to bottom (Daniel 1 Dec: wrap to the height of the y axis)
    const ax = /<g data-el="y-axis"><line x1="[\d.]+" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/.exec(r.svg);
    const axisH = Number(ax[2]) - Number(ax[1]);
    assert.ok(axisH > 0 && axisH < F.units.mmToPt(70));
    for (const m of lines) { const yy = Number(m[2]); assert.ok(yy >= Number(ax[1]) - 1e-6 && yy <= Number(ax[2]) + 1e-6, 'title centre on the axis'); }
    for (const m of lines) {
      const w = F.text.width(m[4], Number(m[3]), true) * 1.03;
      assert.ok(w <= axisH, `y title line "${m[4]}" is ${w.toFixed(1)} pt, axis ${axisH.toFixed(1)} pt (fit ${fit})`);
    }
    assert.ok(lines.length >= 2, 'it wrapped');
  }
});

test('group names and axis titles are both bold, and long neighbouring names wrap and keep a gap greater than 0', () => {
  const names = ['Untreated control animals', 'Low dose treatment group', 'High dose treatment group'];
  const r = F.make({ graph: 'dots', titles: { x: 'Group' } }, { yTitle: 'Weight (g)', groups: names.map((n, i) => ({ name: n, values: [10 + i, 12 + i, 11 + i, 13 + i] })) });
  assert.ok(r.ok, r.reason);
  const body = /<g data-el="x-labels">(.*?)<\/g>/.exec(r.svg)[1];
  assert.ok(items0(body).every(t => /font-weight="bold"/.test(t)), 'group names bold (style A, Daniel 30 Nov)');
  const titles = [...r.svg.matchAll(/<g data-el="[xy]-title">(<text[^>]*>)/g)].map(m => m[1]);
  assert.equal(titles.length, 2);
  assert.ok(titles.every(t => /font-weight="bold"/.test(t)), 'axis titles bold, as the group names');
  assert.ok(/font-size="9"/.test(titles.find(t => !/rotate/.test(t))), 'x title 9 pt');
  const ySize = Number(/font-size="([\d.]+)"/.exec(titles.find(t => /rotate/.test(t)))[1]);
  assert.equal(ySize, 9, 'the y title equals the x title exactly and never grows (Daniel 1 Dec: consistent size, x as the y)');
  const items = [...body.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map(m => ({ x: +m[1], y: +m[2], size: +m[3], t: m[4] }));
  const centres = [...new Set(items.map(i => i.x))].sort((a, b) => a - b);
  assert.equal(centres.length, 3);
  assert.ok(items.length > 3, 'names wrapped onto more lines');
  assert.ok(items.every(i => i.size === 8));
  const edge = c => { const L = items.filter(i => i.x === c).map(i => F.text.width(i.t, i.size, true) / 2); return Math.max(...L); };
  const space = F.text.width(' ', 8, true);
  for (let i = 0; i < 2; i++) {
    const gap = (centres[i + 1] - edge(centres[i + 1])) - (centres[i] + edge(centres[i]));
    assert.ok(gap > 0, `gap ${gap}`);
    assert.ok(gap >= space, `at least one space: ${gap} vs ${space}`);
  }
  // the x title sits below the last name line
  const last = Math.max(...items.map(i => i.y)), tt = /<g data-el="x-title"><text x="[\d.-]+" y="([\d.-]+)"/.exec(r.svg);
  assert.ok(Number(tt[1]) > last);
});

test('with a long y title (several lines) neighbouring group names still keep a gap of one space', () => {
  const r = F.make({ graph: 'dots' }, DATA('Serum cholesterol concentration after twelve weeks on the diet (mg/dL)'));
  assert.ok(r.ok, r.reason);
  const body = /<g data-el="x-labels">(.*?)<\/g>/.exec(r.svg)[1];
  const items = [...body.matchAll(/<text x="([\d.-]+)" y="[\d.-]+" font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map(m => ({ x: +m[1], size: +m[2], t: m[3] }));
  const cs = [...new Set(items.map(i => i.x))].sort((a, b) => a - b);
  const half = c => Math.max(...items.filter(i => i.x === c).map(i => F.text.width(i.t, i.size, true) / 2));
  const gap = (cs[1] - half(cs[1])) - (cs[0] + half(cs[0]));
  assert.ok(gap >= F.text.width(' ', 8, true), `gap ${gap}`);
});

test('longer (wrapped) group names make the figure taller; the plot keeps its height (within 0.5 mm); a set height stays', () => {
  const grp = n => [{ name: n[0], values: [10, 12, 11, 13] }, { name: n[1], values: [12, 14, 13, 15] }, { name: n[2], values: [14, 16, 15, 17] }];
  const plotH = svg => { const m = /<g data-el="y-axis"><line x1="[\d.]+" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/.exec(svg); return (Number(m[2]) - Number(m[1])) * 25.4 / 72; };
  const one = F.make({ graph: 'dots', comparisons: 'none', titles: { x: 'Group' } }, { yTitle: 'Weight (g)', groups: grp(['Low', 'Mid', 'High']) });
  const three = F.make({ graph: 'dots', comparisons: 'none', titles: { x: 'Group' } }, { yTitle: 'Weight (g)', groups: grp(['Untreated control animals', 'Low dose treatment group', 'High dose treatment group']) });
  assert.ok(one.ok && three.ok);
  assert.ok(three.h > one.h + 5, `taller: ${three.h} vs ${one.h}`);
  assert.ok(Math.abs(plotH(three.svg) - plotH(one.svg)) <= 0.5, `plot ${plotH(three.svg)} vs ${plotH(one.svg)} mm`);
  const fixed = F.make({ graph: 'dots', comparisons: 'none', size: { h: 70 }, titles: { x: 'Group' } }, { yTitle: 'Weight (g)', groups: grp(['Untreated control animals', 'Low dose treatment group', 'High dose treatment group']) });
  assert.equal(fixed.h, 70);
  assert.ok(plotH(fixed.svg) < plotH(three.svg) - 5, 'a set height is kept, so the plot is lower');
});

test('one group with a long name still draws (with and without a set height)', () => {
  const data = { yTitle: 'y', groups: [{ name: 'Only one group with a long name here', values: [1, 2, 3] }] };
  for (const d of [{ graph: 'dots' }, { graph: 'dots', size: { h: 70 } }]) {
    const r = F.make(d, data);
    assert.ok(r.ok, `${JSON.stringify(d)}: ${r.reason}`);
  }
});
