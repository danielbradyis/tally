// The difference panel beside the paired Result figure, for all three paired tests (job diff-panel-paired, 3 Dec 2026; Daniel, 2 Dec 2026:
// "It should be built in, no?"). Real figure code, real engine. The panel draws the engine's own estimate and interval: the mean difference
// (paired t-test), the Hodges-Lehmann estimate (Wilcoxon signed-rank) and the ratio (paired t-test on log values); it computes no statistic.
// Expected values: docs/jobs/diff-panel-paired/reference.py (NumPy and SciPy, from the published definitions; its output is
// reference-output.json), run after the engine's answers were saved (engine-answers.json).
// Run: node --test tests/diff-panel-paired.test.mjs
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
const SETS = {
  mice8: [[112, 98, 105, 120, 101, 95, 110, 104], [121, 104, 109, 131, 110, 97, 118, 113]],
  ties10: [[12, 15, 9, 20, 14, 11, 18, 16, 13, 10], [14, 15, 12, 19, 18, 13, 22, 18, 16, 13]],
  ratio12: [[2.1, 3.4, 1.8, 5.6, 4.2, 2.9, 7.7, 3.1, 6.4, 2.2, 4.8, 3.9], [3.9, 5.1, 2.0, 12.4, 6.3, 3.1, 19.8, 4.4, 9.9, 2.1, 9.5, 5.2]],
  five: [[10.2, 11.5, 9.8, 12.1, 10.9], [13.4, 14.1, 13.0, 16.6, 13.2]] };
/* reference-output.json (NumPy 2, SciPy): the ratio and its 95% CI; the Hodges-Lehmann estimate; the exact interval with 5 pairs */
const REF = {
  mice8: { ratio: 1.0673195533631419, ratioCi: [1.0457459626042063, 1.0893382042369404], hl: 7.5, meanCi: [4.732004274397575, 9.767995725602425] },
  ties10: { ratio: 1.1732017304698967, ratioCi: [1.0835441312411593, 1.2702780262405582], hl: 2.5 },
  ratio12: { ratio: 1.5234449136333852, ratioCi: [1.2592066636627373, 1.8431322449680523], hl: 2.1999999999999997 },
  five: { ratio: 1.2883761161737288, ratioCi: [1.2055053257364405, 1.3769437440791599], hl: 3.1999999999999993, hlCi: [2.299999999999999, 4.500000000000002], hlLevel: 0.9375 } };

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
async function page(id, set, names = ['Before', 'After'], refuse = null) {
  const [a, b] = SETS[set], ctx = realContext(), calls = [], make = ctx.TallyFigures.make;
  ctx.TallyFigures.make = (d, data) => { const r = refuse && d.graph === 'diff' ? { ok: false, reason: refuse } : make(d, data); calls.push({ d, data, r }); return r; };
  ctx.TallyFigures.make.preset = make.preset;
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const cols = [{ name: names[0], cells: a.map(String) }, { name: names[1], cells: b.map(String) }];
  const built = H.build({ cols, labels: { cols: [{ role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } }, chosen: { id, factors: 'one' }, options: {} });
  assert.equal(built.ok, true, JSON.stringify(built).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, built);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-12-03T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Grip strength', unit: 'g', unitShort: 'g', measureCol: 'Y', groupCol: '', order: names, decimals: 1, entered: a.length, out: [], died: [], groups: r.input.groups, others: [] },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const tree = plain(host.kids), figs = figures({ kids: tree }), panel = calls.find(c => c.d.graph === 'diff');
  return { a, b, tree, figs, panel, effect: result.primary.result.effect, legend: figs[1] ? texts(figs[1].kids.find(k => k.tag === 'figcaption')) : null, svg: figs[1] ? svgOf(figs[1]) : null };
}

test('paired t-test: the panel draws the paired mean difference and its paired 95% CI, with one dot for each unit (it drew the unpaired Welch interval and no dots before 3 Dec 2026)', async () => {
  const p = await page('pairedt', 'mice8'), n = p.panel.r.numbers[0];
  assert.equal(p.figs.length, 2);
  assert.equal(p.panel.r.ok, true);
  close(n.at, 7.25, 1e-12, 'mean difference'); close(n.lo, REF.mice8.meanCi[0], 1e-9, 'lower'); close(n.hi, REF.mice8.meanCi[1], 1e-9, 'upper');
  close(n.at, p.effect.estimate, 1e-12, 'engine estimate'); close(n.lo, p.effect.ci[0], 1e-12, 'engine lower'); close(n.hi, p.effect.ci[1], 1e-12, 'engine upper');
  assert.equal((part(p.svg, 'points').match(/<circle /g) || []).length, 8);
  assert.match(part(p.svg, 'zero'), /stroke-dasharray="3 2"/);
  assert.ok(part(p.svg, 'interval').length > 0, 'the bracket is drawn');
  assert.equal(p.legend, 'Figure 2. Difference After minus Before for each mouse. Each dot is one mouse. Bracket: mean difference and 95% CI. Dashed line: no difference.');
});

for (const set of Object.keys(SETS)) {
  test(`Wilcoxon signed-rank (${set}): the panel draws the differences, the engine's Hodges-Lehmann estimate and its interval`, async () => {
    const p = await page('wilcoxon', set), n = p.panel.r.numbers[0], e = p.effect;
    assert.equal(p.figs.length, 2, 'two figures');
    assert.equal(p.panel.r.ok, true, JSON.stringify(p.panel.r.reason));
    close(e.estimate, REF[set].hl, 1e-12, 'engine against the reference');
    assert.equal(n.at, e.estimate); assert.equal(n.lo, e.ci[0]); assert.equal(n.hi, e.ci[1]);
    assert.equal((part(p.svg, 'points').match(/<circle /g) || []).length, p.a.length);
    assert.match(part(p.svg, 'zero'), /stroke-dasharray="3 2"/);
    assert.ok(part(p.svg, 'interval').length > 0, 'the bracket is drawn');
    assert.match(p.svg, />After − Before \(g\)<\/text>/);
    const short = set === 'five';
    if (short) { close(e.ci[0], REF.five.hlCi[0], 1e-12, 'exact lower'); close(e.ci[1], REF.five.hlCi[1], 1e-12, 'exact upper'); close(e.achievedLevel, REF.five.hlLevel, 1e-12, 'level'); }
    assert.equal(p.legend, `Figure 2. Difference After minus Before for each mouse. Each dot is one mouse. Bracket: Hodges-Lehmann estimate of the median shift and ${short ? '93.75' : '95'}% CI. Dashed line: no difference.`);
  });

  test(`paired t-test on log values (${set}): the panel draws each unit's ratio, the engine's ratio and its 95% CI, and a dashed line at 1`, async () => {
    const p = await page('logpairedt', set), n = p.panel.r.numbers[0], e = p.effect;
    assert.equal(p.figs.length, 2, 'two figures');
    assert.equal(p.panel.r.ok, true, JSON.stringify(p.panel.r.reason));
    close(e.estimate, REF[set].ratio, 1e-12, 'engine against the reference'); close(e.ci[0], REF[set].ratioCi[0], 1e-12, 'lower'); close(e.ci[1], REF[set].ratioCi[1], 1e-12, 'upper');
    assert.equal(n.at, e.estimate); assert.equal(n.lo, e.ci[0]); assert.equal(n.hi, e.ci[1]);
    assert.equal((part(p.svg, 'points').match(/<circle /g) || []).length, p.a.length);
    assert.ok(part(p.svg, 'interval').length > 0, 'the bracket is drawn');
    assert.match(p.svg, />After \/ Before \(ratio\)<\/text>/);
    assert.equal(p.legend, 'Figure 2. Ratio After over Before for each mouse. Each dot is one mouse. Bracket: ratio and 95% CI. Dashed line: a ratio of 1.');
  });
}

test('the figure code: a paired diff takes a given estimate and interval, and draws ratios about 1; bad input is refused', () => {
  const ctx = realContext(), F = ctx.TallyFigures;
  const groups = [{ name: 'Before', values: SETS.ratio12[0] }, { name: 'After', values: SETS.ratio12[1] }];
  const d = { graph: 'diff', key: { show: false }, comparisons: 'none' };
  const r = F.make(d, { groups, paired: true, ratio: true, summary: { at: 1.5, lo: 1.25, hi: 1.75 } });
  assert.equal(r.ok, true, JSON.stringify(r.reason));
  assert.deepEqual(plain(r.numbers), [{ n: 12, at: 1.5, lo: 1.25, hi: 1.75 }]);
  /* the dashed line is at a ratio of 1, inside the axis (the one value-axis rule of core.js chooses the ends), with the smallest and the largest ratio */
  assert.ok(r.axis.from <= 2.1 / 2.2 && r.axis.to >= 19.8 / 7.7, JSON.stringify(r.axis));
  const z = /y1="([^"]+)"/.exec(part(r.svg, 'zero'))[1], yOf = v => r.plot.y + r.plot.h - (v - r.axis.from) / (r.axis.to - r.axis.from) * r.plot.h;
  close(Number(z), yOf(1), 1e-3, 'the line at 1');
  /* every dot inside the plot */
  for (const m of part(r.svg, 'points').matchAll(/cy="([^"]+)"/g)) assert.ok(Number(m[1]) >= r.plot.y - 1e-6 && Number(m[1]) <= r.plot.y + r.plot.h + 1e-6, 'dot inside the plot');
  /* an estimate with no interval: the line alone */
  const lone = F.make(d, { groups, paired: true, summary: { at: 2, lo: null, hi: null } });
  assert.equal(lone.ok, true); assert.deepEqual(plain(lone.numbers), [{ n: 12, at: 2, lo: null, hi: null }]);
  const refused = r => ({ ok: r.ok, reason: r.reason });
  for (const bad of [{ summary: 5 }, { summary: { at: 'x', lo: 1, hi: 2 } }, { summary: { at: 2, lo: 3, hi: 4 } }, { summary: { at: 2, lo: 1, hi: null } }, { summary: { at: Infinity, lo: 1, hi: 2 } }, { ratio: 'yes' }])
    assert.deepEqual(refused(F.make(d, Object.assign({ groups, paired: true }, bad))), { ok: false, reason: 'bad-input' }, JSON.stringify(bad));
  assert.deepEqual(refused(F.make(d, { groups: [{ name: 'a', values: [1, 0, 2] }, { name: 'b', values: [1, 2, 3] }], paired: true, ratio: true })), { ok: false, reason: 'ratio-not-above-zero' });
});

/* Q244 (3 Dec 2026, NEXT-MANAGER-3-DEC-A.md item 6): when every difference is on one side of zero the axis used to start at 0, so the dashed
   line lay on the axis line and could not be seen, although the legend names it; the axis now runs one step past the line */
test('the dashed line at no difference never lies on the axis line, when every difference is above zero', async () => {
  for (const id of ['pairedt', 'wilcoxon']) {
    const p = await page(id, 'mice8'), y = el => Number((/y1="([-\d.]+)"/.exec(part(p.svg, el)) || [])[1]);
    const zero = y('zero'), axis = y('x-axis'), top = Number((/y1="([-\d.]+)"/.exec(part(p.svg, 'y-axis')) || [])[1]);
    assert.ok([zero, axis, top].every(Number.isFinite), `${id}: lines not found`);
    assert.ok(Math.abs(zero - axis) > 1 && Math.abs(zero - top) > 1, `${id}: the line at 0 (y ${zero}) is on the axis line (y ${axis}) or the top (y ${top})`);
  }
});
test('a difference panel the figure code refuses shows the reason in words, never disappears (Q244)', async () => {
  const p = await page('pairedt', 'mice8', undefined, 'no-data'), all = texts({ kids: p.tree });
  assert.equal(p.figs.length, 1);
  assert.match(all, /Could not draw the figure: there are no values to draw\./);
});
