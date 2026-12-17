// Pre-release sweep, 7 Dec 2026 (docs/jobs/prerelease-sweep-2026-12-07/BRIEF.md): the Result page for items 2 and 3, real figure code and engine.
// Run from tally/: node --test tests/prerelease-sweep-page.test.mjs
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
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg || ''}: ${a} is not within ${tol} of ${b}`);

function realContext() {
  const ctx = context();
  for (const f of ['stats.js', ...FIGS.map(x => 'figures/' + x)]) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  ctx.TallyFigures.make.preset = JSON.parse(fs.readFileSync(path.join(WEB, 'figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  return ctx;
}
const figures = x => { const o = []; (function w(n) { if (n && typeof n === 'object') { if (n.tag === 'figure') o.push(n); (n.kids || []).forEach(w); } })(x); return o; };
const texts = n => { const o = []; (function w(x) { if (typeof x === 'string') o.push(x); else if (x && typeof x === 'object') { if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); (x.kids || []).forEach(w); } })(n); return o.join(''); };
const svgOf = n => { let s = null; (function w(x) { if (x && typeof x === 'object') { if (x.attrs && typeof x.attrs.svg === 'string') s = x.attrs.svg; (x.kids || []).forEach(w); } })(n); return s; };
const part = (svg, el) => { const m = new RegExp(`<g data-el="${el}"[^>]*>(.*?)</g>`).exec(svg); return m ? m[1] : ''; };

/* the Result page of one test on one data set; every call of the figure builder is kept with what it returned */
async function page(id, groups, sheet) {
  const ctx = realContext(), calls = [], make = ctx.TallyFigures.make;
  ctx.TallyFigures.make = (d, data) => { const r = make(d, data); calls.push({ d, data, r }); return r; };
  ctx.TallyFigures.make.preset = make.preset;
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const names = Object.keys(groups), cols = names.map(n => ({ name: n, cells: groups[n].map(String) }));
  const built = H.build({ cols, labels: { cols: names.map(() => ({ role: 'measure' })), sheet }, chosen: { id, factors: 'one' }, options: {} });
  assert.equal(built.ok, true, JSON.stringify(built).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, built);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-12-07T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Grip strength', unit: 'g', unitShort: 'g', measureCol: 'Y', groupCol: '', order: names, decimals: 1, entered: groups[names[0]].length, out: [], died: [], groups: r.input.groups, others: [] },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const figs = figures({ kids: plain(host.kids) });
  return { figs, calls, legend: figs[0] ? texts(figs[0].kids.find(k => k.tag === 'figcaption')) : null };
}
const WIDE = { layout: 'wide', differs: 'given', paired: false };
const G2 = { Control: [12, 15, 9, 20, 14, 11, 18, 16], Treated: [24, 19, 31, 22, 27, 35, 21, 29] };
const G3 = { A: [12, 15, 9, 20, 14, 11], B: [24, 19, 31, 22, 27, 35], C: [18, 22, 17, 25, 21, 30] };

test('item 2: a rank test draws the median with its quartiles and the legend says so; a mean test still says mean and 95% CI', async () => {
  for (const [id, g] of [['mannwhitney', G2], ['kruskal', G3]]) {
    const p = await page(id, g, WIDE), d = p.calls.find(c => c.d.graph === 'dots');
    assert.equal(d.d.average, 'median', id); assert.equal(d.d.intervals, 'quartiles', id); assert.equal(d.r.ok, true, id);
    assert.match(p.legend, /Bracket: median and quartiles\./, id); assert.doesNotMatch(p.legend, /95% CI/, id);
  }
  const w = await page('welch', G2, WIDE);
  assert.match(w.legend, /Bracket: mean and 95% CI\./);
});

/* item 3: the Figures page opens a joined-readings test on the Result page's look (registry.js joinedLook) */
import { load as loadFigurePage } from '../source/web/figure-page/test/load.mjs';
import { STUDIES } from '../source/web/figure-page/test/fixtures/studies.mjs';

test('item 3: the Edit figure default equals the Result page look for paired, repeated and crossover tests, and "ties" is a spread choice', () => {
  const { P, ctx } = loadFigurePage({ families: true }), R = ctx.TallyResultFamilies;
  const study = (planned, k) => { const s = JSON.parse(JSON.stringify(STUDIES.paired)); s.planned = planned; s.measures[0].groups = ['Before', 'After', 'Later'].slice(0, k).map(name => ({ name, values: [1, 2, 3, 4, 5, 6] })); return s; };
  const cases = [['pairedt', 2, false, false], ['logpairedt', 2, false, true], ['wilcoxon', 2, true, false], ['rmanova', 3, false, false], ['logrmanova', 3, false, true], ['friedman', 3, true, false], ['xover', 2, false, false], ['logxover', 2, false, true], ['xoverrank', 2, true, false]];
  for (const [id, k, rank, log] of cases) {
    const s = study(id, k), d = JSON.parse(JSON.stringify(P.model.start(s).figures[0].panels[0].d));
    assert.deepEqual(d, JSON.parse(JSON.stringify(R.joinedLook(rank, s.measures[0].groups.map(g => g.name), log))), id);
    assert.equal(P.model.draw(P.model.start(s).figures[0], s, ctx.TallyFigures).ok, true, id + ' is drawn');
    assert.equal(d.points.spread, 'ties', id); assert.equal(d.intervals, 'none', id);
    assert.equal(d.average, rank ? 'median' : log ? 'geometric' : undefined, id); assert.equal(d.yAxis && d.yAxis.scale, log ? 'log' : undefined, id);
  }
  /* any other test keeps its own default, and the user's own choices on a joined figure still apply */
  assert.deepEqual(JSON.parse(JSON.stringify(P.model.start(STUDIES.two).figures[0].panels[0].d)), { graph: 'dots' });
  const tabs = fs.readFileSync(path.join(WEB, 'figure-page', 'tabs.js'), 'utf8');
  assert.match(tabs, /\['ties', N_\('Ties only'\)\]/);
});
