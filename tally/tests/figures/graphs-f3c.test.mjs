// Figures block F3 task 3 (graphs-more.js, paired `by`: crossover lines, row 2b). Numbers against SciPy
// (refs-graphs-3.json from make-graph-refs-3.py), geometry by numbers, a golden SVG, edge cases and size limits.
// Run from tally/:  npm test      Golden file: UPDATE_GOLDEN=1 node --test tests/figures/graphs-f3c.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { here, tally, src, FILES, fixtureFigure } from './load.mjs';

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...FILES, 'graphs.js', 'graphs-more.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures, G = F.graphs;
const REF = JSON.parse(fs.readFileSync(path.join(here, 'refs-graphs-3.json'), 'utf8'));
const plain = x => JSON.parse(JSON.stringify(x));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg || ''} ${a} is not within ${tol} of ${b}`);
const fig = () => { const f = fixtureFigure(F); f.name = 'Blood pressure, crossover'; return f; };
const cross = { yTitle: 'Systolic pressure (mmHg)', xTitle: 'Treatment', desc: 'Lines join each person; dashes show who had the drug first.',
  groups: Object.entries(REF.sides).map(([name, values]) => ({ name, values })), by: REF.order };

function golden(name, svg) {
  const file = path.join(here, 'golden', name);
  if (process.env.UPDATE_GOLDEN) fs.writeFileSync(file, svg);
  assert.equal(svg, fs.readFileSync(file, 'utf8'), `${name} differs from its golden file`);
}

test('paired without `by` is task 2\'s graph, byte for byte', () => {
  const data = { groups: cross.groups, yTitle: cross.yTitle };
  assert.equal(G.paired(fig(), data).svg, G.pairedPlain(fig(), data).svg);
  assert.equal(G.paired(fig(), Object.assign({}, data, { by: null })).svg, G.pairedPlain(fig(), data).svg);
});

test('crossover: overall and per-order differences and 95% CIs agree with SciPy ttest_rel', () => {
  const r = G.paired(fig(), cross);
  assert.ok(r.ok, r.reason);
  assert.deepEqual(plain(r.levels), ['Placebo first', 'Drug first']);
  close(r.differences[0].mean, REF.all.mean, 1e-12); close(r.differences[0].lo, REF.all.lo, 1e-9); close(r.differences[0].hi, REF.all.hi, 1e-9);
  r.numbers.forEach((s, i) => close(s.at, REF.means[i], 1e-12));
  for (const b of r.byLevel) {
    const ref = REF.byLevel[b.level];
    assert.equal(b.n, ref.n);
    close(b.differences[0].mean, ref.mean, 1e-12, b.level);
    close(b.differences[0].lo, ref.lo, 1e-9, b.level);
    close(b.differences[0].hi, ref.hi, 1e-9, b.level);
  }
  golden('graph-paired-by.svg', r.svg);
});

test('crossover geometry: each line meets its values, dash and colour by level, points shaped by level, key above the plot', () => {
  const f = fig(), r = G.paired(f, cross), fr = r.frame;
  const paths = [...r.svg.match(/<g data-el="lines">(.*?)<\/g>/)[1].matchAll(/<path ([^>]*)\/>/g)].map(m => m[1]);
  assert.equal(paths.length, REF.order.length);
  paths.forEach((a, k) => {
    const L = REF.order[k] === 'Placebo first' ? 0 : 1;
    const xy = a.match(/d="M([^"]+)"/)[1].split('L').map(p => p.split(' ').map(Number));
    xy.forEach(([x, y], i) => { close(x, fr.x(i), 1e-3); close(y, fr.y(cross.groups[i].values[k]), 2e-3); });
    assert.ok(a.includes(`stroke="${f.style.colours[L]}"`), a);
    assert.equal(/stroke-dasharray/.test(a), L === 1, a);
  });
  r.layout.forEach(g => assert.deepEqual(plain(g.levels), REF.order.map(o => (o === 'Placebo first' ? 0 : 1))));
  // two point shapes: circles for level 0, triangles (paths) for level 1
  const ptsSvg = r.svg.match(/<g data-el="points">(.*?)<\/g>/)[1];
  assert.equal((ptsSvg.match(/<circle/g) || []).length, 2 * REF.order.filter(o => o === 'Placebo first').length);
  // the key's text sits above the plot area
  const key = r.svg.match(/<g data-el="legend">(.*?)<\/g>/)[1];
  for (const m of key.matchAll(/<text[^>]* y="([\d.]+)"/g)) assert.ok(Number(m[1]) < fr.plot.y, `key text at ${m[1]}, plot from ${fr.plot.y}`);
  assert.ok(key.includes('>Placebo first<') && key.includes('>Drug first<'));
  // Chromium check (browser-f3): the key overlapped the top y label when it started at the margin; it starts over the plot
  for (const m of key.matchAll(/<line x1="([\d.]+)"/g)) assert.ok(Number(m[1]) >= fr.plot.x - 1e-3, `key line at ${m[1]}, plot from ${fr.plot.x}`);
});

test('crossover edge cases: bad by, too many levels, one per level, ties, escaping, overrides', () => {
  const g2 = cross.groups;
  assert.equal(G.paired(fig(), { groups: g2, by: REF.order.slice(1) }).reason, 'bad-input');
  assert.equal(G.paired(fig(), { groups: g2, by: 'Drug first' }).reason, 'bad-input');
  assert.equal(G.paired(fig(), { groups: g2, by: REF.order.map((o, k) => (k === 3 ? 7 : o)) }).reason, 'bad-input');
  assert.equal(G.paired(fig(), { groups: g2, by: REF.order.map((o, k) => (k === 3 ? 'x'.repeat(201) : o)) }).reason, 'bad-input');
  assert.equal(G.paired(fig(), { groups: g2, by: REF.order.map((o, k) => 'L' + (k % 5)) }).reason, 'too-many-levels');
  assert.equal(G.paired(fig(), { groups: [g2[0]], by: ['a'] }).reason, 'too-few-sides');   // the plain checks still apply first
  assert.equal(G.paired(fig(), { groups: [{ name: 'A', values: [1, 2] }, { name: 'B', values: [1] }], by: ['a', 'b'] }).reason, 'unequal-pairs');
  // a level with one person: its difference has no interval
  const one = G.paired(fig(), { groups: g2, by: REF.order.map((o, k) => (k === 0 ? 'Only one' : 'Rest')) });
  assert.ok(one.ok);
  const only = one.byLevel.find(b => b.level === 'Only one');
  assert.equal(only.n, 1); assert.equal(only.differences[0].lo, null);
  // all tied: draws, no non-finite number in the SVG
  const tied = G.paired(fig(), { groups: [{ name: 'A', values: [5, 5, 5] }, { name: 'B', values: [5, 5, 5] }], by: ['x', 'y', 'x'] });
  assert.ok(tied.ok && !/NaN|Infinity/.test(tied.svg));
  // hostile level names are escaped
  const evil = G.paired(fig(), { groups: g2, by: REF.order.map(o => (o === 'Drug first' ? '<script>alert(1)</script>&' : o)) });
  assert.ok(evil.ok && !evil.svg.includes('<script>') && evil.svg.includes('&lt;script&gt;'));
  // huge finite values are refused (by the axis or the difference check), never drawn as NaN
  const huge = G.paired(fig(), { groups: [{ name: 'A', values: [-1.7e308, 1.7e308] }, { name: 'B', values: [1.7e308, -1.7e308] }], by: ['x', 'x'] });
  assert.ok(!huge.ok && ['axis-range', 'not-finite'].includes(huge.reason), huge.reason);
  // legend and lines can be hidden by overrides
  const f = fig(); f.overrides = { legend: { hidden: true }, lines: { hidden: true } };
  const h = G.paired(f, cross);
  assert.ok(h.ok && !h.svg.includes('data-el="legend"') && !h.svg.includes('data-el="lines"'));
  // review: a hidden key keeps no room above the plot (same plot top as the graph without `by`)
  assert.equal(h.frame.plot.y, G.pairedPlain(fig(), { groups: g2, yTitle: cross.yTitle, xTitle: cross.xTitle }).frame.plot.y);
});

test('crossover size limits: 200,000 values draw within the caps', () => {
  const n = 100000, a = [], b = [], by = [];
  for (let k = 0; k < n; k++) { a.push(100 + (k % 97)); b.push(95 + (k % 89)); by.push(k % 2 ? 'Drug first' : 'Placebo first'); }
  const t = Date.now(), r = G.paired(fig(), { groups: [{ name: 'A', values: a }, { name: 'B', values: b }], by });
  assert.ok(r.ok, r.reason);
  assert.ok(r.shown.length <= G.MAX_POINTS, `${r.shown.length} drawn`);
  assert.ok(r.svg.length < 20e6, `${r.svg.length} bytes`);
  assert.ok(Date.now() - t < 20000, `${Date.now() - t} ms`);
  assert.equal(G.paired(fig(), { groups: [{ name: 'A', values: a.concat([1]) }, { name: 'B', values: b.concat([1]) }], by: by.concat(['x']) }).reason, 'too-many-values');
});
