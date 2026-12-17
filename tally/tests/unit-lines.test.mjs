// Unit lines on the dots graph (job small-fixes, step 5; Daniel, 2 Dec 2026): a thin light-grey line joins each unit's readings
// in the paired and repeated figures, drawn before the points, the mean (or median) and its bracket. Real figure code, real engine.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const A = await load();
const plain = v => JSON.parse(JSON.stringify(v));
const FIGS = ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js'];

/* a page context with the real figure code in it */
function realContext() {
  const ctx = context();
  for (const f of ['stats.js', ...FIGS.map(x => 'figures/' + x)]) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  ctx.TallyFigures.make.preset = JSON.parse(fs.readFileSync(path.join(WEB, 'figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  return ctx;
}
const svgs = x => { const o = []; (function w(n) { if (n && typeof n === 'object') { if (n.attrs && typeof n.attrs.svg === 'string') o.push(n.attrs.svg); (n.kids || []).forEach(w); } })(x); return o; };
const texts = n => { const o = []; (function w(x) { if (typeof x === 'string') o.push(x); else if (x && typeof x === 'object') { if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); (x.kids || []).forEach(w); } })(n); return o.join(' '); };

async function resultPage(cols, id, labels) {
  const ctx = realContext();
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const b = H.build({ cols, labels, chosen: { id, factors: 'one' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-12-02T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Y', unit: '', unitShort: '', measureCol: 'Y', groupCol: '', order: cols.map(c => c.name), decimals: 1, entered: cols[0].cells.length, out: [], died: [], groups: r.input.groups, others: [] },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  return { /* the main figure is the one with the unit lines (3 Dec 2026, job diff-panel-paired: the difference panel beside a paired figure now has a dot for each unit too, so "has points" no longer picks the main figure alone; the checks on it are unchanged) */
    svg: svgs({ kids: host.kids }).filter(s => s.includes('data-el="unitlines"')), text: texts({ kids: host.kids }), n: cols[0].cells.length, k: cols.length };
}
const WIDE = k => ({ cols: new Array(k).fill({ role: 'measure' }), sheet: { layout: 'wide', differs: 'given', paired: true } });
const cell = (i, k) => String(((i * 7 + k * 13) % 11) + 1 + k * 1.5);
const cols = (k, n) => Array.from({ length: k }, (_, j) => ({ name: 'C' + (j + 1), cells: Array.from({ length: n }, (_, i) => cell(i, j)) }));
const lines = svg => { const g = /<g data-el="unitlines">(.*?)<\/g>/.exec(svg); return g ? [...g[1].matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/g)] : []; };
const order = svg => [...svg.matchAll(/<g data-el="([a-z-]+)"/g)].map(m => m[1]);

for (const [id, k, n] of [['pairedt', 2, 6], ['wilcoxon', 2, 7], ['logpairedt', 2, 6], ['rmanova', 3, 6], ['friedman', 3, 7]]) {
  test(`${id}: the Result figure has one thin light-grey line per unit between neighbouring conditions, under the dots and the mean`, async () => {
    const p = await resultPage(cols(k, n), id, WIDE(k));
    assert.equal(p.svg.length, 1, 'one figure');
    const svg = p.svg[0], L = lines(svg);
    assert.equal(L.length, n * (k - 1), 'one line per unit per step between conditions');
    for (const m of L) { assert.equal(m[5], '#bfbfbf'); assert.equal(m[6], '0.5'); }
    const o = order(svg);
    assert.ok(o.indexOf('unitlines') >= 0 && o.indexOf('unitlines') < o.indexOf('points') && o.indexOf('unitlines') < o.indexOf('summary') && o.indexOf('points') < o.indexOf('summary'), o.join());   /* the bold mark lies over the solid points */
    assert.ok(/<g data-el="summary"><line/.test(svg) && !/<g data-el="interval"><path/.test(svg), 'the bold mean (or median) mark is there, no bracket on a condition');
    assert.doesNotMatch(svg, /#ff0000|#d55e00" stroke-width="0\.5" stroke-dasharray/, 'no red line (Q205)');
    /* each line ends at a drawn point (exactly over its condition), at both ends */
    const centres = new Set([...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map(m => m[1] + ',' + m[2]));
    for (const m of L) { assert.ok(centres.has(m[1] + ',' + m[2]) && centres.has(m[3] + ',' + m[4]), 'line ends on a point: ' + m[0]); }
    assert.match(p.text, /Grey lines join the readings of each mouse/);
  });
}

test('a unit with a missing reading is left out whole: its line is not drawn, the rest are', async () => {
  const c = cols(2, 6); c[1].cells[2] = '';
  const p = await resultPage(c, 'pairedt', WIDE(2));
  assert.equal(lines(p.svg[0]).length, 5);
});

test('the dots graph without the option draws no unit lines; with it, lines join values[i] of the columns (graph level)', () => {
  const ctx = realContext(), F = ctx.TallyFigures, g = { groups: [{ name: 'A', values: [1, 2, 3, 4] }, { name: 'B', values: [2, 3, 5, 4] }], yTitle: 'y' };
  const d = { graph: 'dots', key: { show: false }, comparisons: 'none', points: { spread: 'jitter' } };
  assert.equal(lines(F.make(d, g).svg).length, 0);
  assert.equal(lines(F.make({ ...d, unitLines: true }, g).svg).length, 4);
  assert.equal(lines(F.make({ ...d, unitLines: true }, { groups: [g.groups[0], { name: 'B', values: [1, 2] }] }).svg).length, 0, 'columns of different length: not one unit each, no lines');
});
