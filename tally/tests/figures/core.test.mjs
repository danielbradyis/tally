// Figures block F2: units, text measuring, scales, ticks, axes and true-size SVG (TF-D-3, TF-E-1, TF-X-2 SVG parts).
// Run from tally/:  npm test      Golden files: UPDATE_GOLDEN=1 node --test tests/figures/
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const plain = x => JSON.parse(JSON.stringify(x));   // values from the figure context (another realm)
const eq = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);
import fs from 'node:fs';
import path from 'node:path';
import { load, here, fixtureFigure, DATA } from './load.mjs';

const F = load();
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not within ${tol} of ${b}`);

test('units: 1 pt = 25.4 / 72 mm exactly, both ways', () => {
  assert.equal(F.units.ptToMm(72), 25.4);
  close(F.units.mmToPt(25.4), 72, 1e-12);
  close(F.units.ptToMm(1), 0.3527777, 1e-6);
  close(F.units.mmToPt(F.units.ptToMm(8.5)), 8.5, 1e-12);
});

test('svg root: width and height in mm, viewBox in pt (TF-D-3: an 89 x 60 mm figure)', () => {
  const s = F.svg.doc(89, 60, '', { title: 't' });
  assert.match(s, /width="89mm" height="60mm" viewBox="0 0 252\.283 170\.079"/);
  const s2 = F.svg.doc(183, 247, '');
  assert.match(s2, /width="183mm" height="247mm" viewBox="0 0 518\.74 700\.157"/);
});

test('text widths equal an independent FreeType measurement (Pillow) to the font unit', () => {
  const refs = JSON.parse(fs.readFileSync(path.join(here, 'refs-text.json'), 'utf8'));
  for (const face of ['regular', 'bold']) for (const [s, units] of Object.entries(refs[face])) {
    close(F.text.width(s, 2048, face === 'bold'), units, 1e-9, `${face} "${s}"`);
  }
  close(F.text.width('0', 8), 1292 / 2048 * 8, 1e-12, 'a digit at 8 pt');
});

test('text: characters outside the metrics are reported, not silently measured as zero', () => {
  eq(F.text.unsupported('Hello 世界'), ['世', '界']);
  assert.ok(F.text.width('世', 8) > 0);
});

test('scales: linear and log map ends exactly and invert; bad domains refused', () => {
  const l = F.scale.linear(0, 10, 100, 0);
  assert.equal(l(0), 100); assert.equal(l(10), 0); close(l.inv(l(3.3)), 3.3, 1e-12);
  const g = F.scale.log(1, 1000, 0, 300);
  close(g(10), 100, 1e-9); close(g(100), 200, 1e-9); close(g.inv(150), Math.sqrt(1000) , 1e-9);
  assert.throws(() => F.scale.log(0, 10, 0, 1)); assert.throws(() => g(0)); assert.throws(() => F.scale.linear(1, 1, 0, 1));
  const b = F.scale.band(['a', 'b'], 0, 100);
  assert.equal(b(0), 25); assert.equal(b(1), 75); assert.equal(b.bandwidth, 50);
});

test('linear ticks: nice steps, whole-step ends, true minus sign, no "-0"', () => {
  const t = F.ticks.linear(87, 150);
  eq(t.ticks.map(x => x.label), ['80', '100', '120', '140', '160']);
  assert.equal(t.from, 80); assert.equal(t.to, 160);
  eq(F.ticks.linear(-0.5, 0.5).ticks.map(x => x.label), ['−0.6', '−0.4', '−0.2', '0.0', '0.2', '0.4', '0.6']);
  eq(F.ticks.linear(0, 1, { step: 0.25 }).ticks.map(x => x.label), ['0.00', '0.25', '0.50', '0.75', '1.00']);
  eq(F.ticks.linear(0, 7, { from: 0, to: 6, step: 2 }).ticks.map(x => x.value), [0, 2, 4, 6]);
  for (const x of F.ticks.linear(0.1, 0.3).ticks) assert.ok(!/0000/.test(String(x.value)), 'no floating noise ' + x.value);
});

test('log ticks: decades, with 2 and 5 when the range is short; superscript powers outside 0.001 to 10000', () => {
  eq(F.ticks.log(3, 4000).ticks.map(x => x.label), ['1', '10', '100', '1000', '10000']);
  eq(F.ticks.log(1, 50).ticks.map(x => x.label), ['1', '2', '5', '10', '20', '50']);
  eq(F.ticks.log(87, 150).ticks.map(x => x.label), ['50', '100', '200']);
  eq(F.ticks.log(1e-6, 1e6).ticks.map(x => x.label).slice(0, 4), ['10⁻⁶', '10⁻⁵', '10⁻⁴', '0.001']);
  assert.equal(F.ticks.log(1e5, 1e7).ticks.at(-1).label, '10⁷');
});

const fontSizes = s => [...s.matchAll(/font-size="([\d.]+)"/g)].map(m => Number(m[1]));
const strokeWidths = s => [...s.matchAll(/stroke-width="([\d.]+)"/g)].map(m => Number(m[1]));

test('TF-E-1: resizing from 89 to 183 mm leaves every font size and line weight unchanged; the plot grows', () => {
  const a = F.draw.dotFigure(fixtureFigure(F, 'nature', 89), DATA), b = F.draw.dotFigure(fixtureFigure(F, 'nature', 183), DATA);
  assert.ok(a.ok && b.ok);
  eq(fontSizes(a.svg), fontSizes(b.svg));
  eq([...new Set(strokeWidths(a.svg))].sort(), [...new Set(strokeWidths(b.svg))].sort());
  assert.ok(fontSizes(a.svg).every(v => v === 7), 'Nature text is 7 pt');
  close(b.frame.plot.w - a.frame.plot.w, F.units.mmToPt(183 - 89), 1e-6, 'the plot takes all the extra width');
});

test('text sizes in the SVG are the record\'s points (user unit = 1 pt)', () => {
  const fig = fixtureFigure(F); fig.style.sizes.tick = 6.5; fig.style.sizes.axis = 9;
  const s = F.draw.dotFigure(fig, DATA).svg;
  eq([...new Set(fontSizes(s))].sort(), [6.5, 9]);
  assert.match(s, /font-family="'Inter', Arial, sans-serif"/);
  assert.ok(!/style=/.test(s), 'no inline style attributes (strict CSP)');
});

/* plot 55 mm wide (was 60) since 5 Dec 2026: the numbers stand further from the axis (Daniel: "the x-axis labels are too close to the line"; gap 3.5 pt,
   was 2), and six-digit numbers with their gap no longer fitted beside a 60 mm plot in the 84 mm figure */
test('fixed plot size (size.plotW, plotH) gives the same axis lines whatever the tick labels', () => {
  const f1 = fixtureFigure(F), f2 = fixtureFigure(F);
  f1.size.plotW = f2.size.plotW = 55; f1.size.plotH = f2.size.plotH = 40;
  const wide = JSON.parse(JSON.stringify(DATA)); wide.groups[0].values = wide.groups[0].values.map(v => v * 1000);
  wide.groups[0].summary = { at: 97800, lo: 92940, hi: 102660 };
  const a = F.draw.dotFigure(f1, DATA).frame.plot, b = F.draw.dotFigure(f2, wide).frame.plot;
  close(a.x, b.x, 1e-9); close(a.y + a.h, b.y + b.h, 1e-9); close(a.w, F.units.mmToPt(55), 1e-9);
});

test('a figure too small for its text says so instead of drawing', () => {
  const fig = fixtureFigure(F); fig.size.w = 8; fig.size.h = 8;
  const r = F.draw.dotFigure(fig, DATA);
  assert.equal(r.ok, false); assert.equal(r.reason, 'too-small');
});

test('untrusted text is escaped in every attribute and text node', () => {
  const fig = fixtureFigure(F); fig.name = '<script>alert(1)</script>';
  fig.overrides['y-title'] = { text: '"><svg onload=alert(1)>' };
  const d = JSON.parse(JSON.stringify(DATA)); d.groups[0].name = '<img src=x onerror=alert(1)>'; d.desc = ']]><!-- &';
  const s = F.draw.dotFigure(fig, d).svg;
  assert.ok(!/<script|<img|<svg onload/.test(s.slice(1)), 'no live markup');
  assert.match(s, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(s, /&quot;&gt;&lt;svg onload=alert\(1\)&gt;/);
  assert.match(s, /\]\]&gt;&lt;!-- &amp;/);
});

test('overrides: hidden elements are not drawn; a colour and a size apply', () => {
  const fig = fixtureFigure(F);
  fig.overrides['x-title'] = { hidden: true }; fig.overrides['y-labels'] = { size: 10, colour: '#123456' };
  const s = F.draw.dotFigure(fig, DATA).svg;
  assert.ok(!/data-el="x-title"/.test(s)); assert.match(s, /font-size="10" text-anchor="end" fill="#123456"/);
});

test('log y axis from the record', () => {
  const fig = fixtureFigure(F); fig.style.ticks.y.scale = 'log';
  const r = F.draw.dotFigure(fig, DATA);
  assert.ok(r.ok); assert.equal(r.frame.y.type, 'log'); eq(r.frame.yTicks.ticks.map(t => t.label), ['50', '100', '200']);
});

for (const [name, presetId, w] of [['dots-safe-common', 'safe-common'], ['dots-nature-183', 'nature', 183]]) {
  test(`golden SVG: ${name}`, () => {
    const s = F.draw.dotFigure(fixtureFigure(F, presetId, w), DATA).svg + '\n';
    const file = path.join(here, 'golden', name + '.svg');
    if (process.env.UPDATE_GOLDEN) fs.writeFileSync(file, s);
    assert.equal(s, fs.readFileSync(file, 'utf8'));
  });
}

test('review fixes: bad data and odd tick settings give a reason code, never a throw', () => {
  const one = v => ({ groups: [{ name: 'a', values: v, summary: null }] });
  eq(F.draw.dotFigure(fixtureFigure(F), { groups: [] }), { ok: false, reason: 'no-data' });
  eq(F.draw.dotFigure(fixtureFigure(F), one([])), { ok: false, reason: 'no-data' });
  eq(F.draw.dotFigure(fixtureFigure(F), one([1, NaN])), { ok: false, reason: 'not-finite' });
  const lg = fixtureFigure(F); lg.style.ticks.y.scale = 'log';
  eq(F.draw.dotFigure(lg, one([0, 5])), { ok: false, reason: 'log-not-above-zero' });
  for (const t of [{ from: 5, to: 5 }, { from: -1e15, to: 1e15, step: 1e-15 }, { from: 200, to: 100 }, { from: 0, to: 10, step: 1e-9 }]) {
    const f = fixtureFigure(F); Object.assign(f.style.ticks.y, t);
    const r = F.draw.dotFigure(f, DATA);
    assert.ok(r.ok || r.reason, JSON.stringify(t));
    if (r.ok) assert.ok(r.frame.yTicks.ticks.length >= 2 && r.frame.yTicks.ticks.length <= 201, JSON.stringify(t));
  }
  eq(F.draw.dotFigure(fixtureFigure(F), one([5, 5, 5])).ok, true, 'all values equal');
});

test('review fixes: characters XML forbids are dropped from text taken from data', () => {
  const d = JSON.parse(JSON.stringify(DATA)); d.groups[0].name = 'a\u0001b￾\ud800c\udc00'; d.groups[1].name = 'ok 😀';
  const s = F.draw.dotFigure(fixtureFigure(F), d).svg;
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/.test(s));
  assert.ok(s.includes('>abc<'), 'controls and lone surrogates removed');
  assert.equal(F.svg.esc('a\udc00\udc00\udc00b'), 'ab', 'several lone low surrogates in a row'); assert.ok(s.includes('ok 😀'), 'a valid pair kept');
});
