// Job text-fixes (2 Dec 2026): the words say what the numbers are. (1) The Analyse wizard's Methods sentences
// (lessons.json) name what the wizard itself computed; (2) the report never says a pair "did not differ" without its
// numbers; (3) a figure's bracket P is the engine's shown P, as in the text; (4) no axis title or label is cut off at
// the edge of a family's report figure, and the one-pager sheets draw their figures with the product's own settings.
// Run in tally/: node --test tests/text-fixes.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getWorld, runSpec, WEB, TALLY } from '../tools/one-pagers/lib.mjs';
import { SPECS } from '../tools/one-pagers/specs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = f => fs.readFileSync(f, 'utf8');
const { A, Adapter, W, F } = await getWorld();
const Fam = globalThis.TallyResultFamilies;

/* the silkworm diets study of tests/report-writer.test.mjs */
const ref = path.join(TALLY, 'docs', 'design', 'figure-style-compare-2026-11-19', 'src');
const rows = read(path.join(ref, 'silkworm-example.csv')).trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const diet = rows.map(r => r[1]), order = ['Leaf', 'Blend', 'Pellet'];
const plan = {
  title: 'Silkworm diets', species: 'silkworm', latin: 'Bombyx mori', unit: { one: 'larva', many: 'larvae' }, housing: 'alone', kept: 'reared',
  factor: { one: 'diet', many: 'diets', on: 'on', arrive: 'fed' }, noControl: true,
  measures: [{ key: 'silk', name: 'Silk productivity', unit: '%' }, { key: 'cocoon', name: 'Cocoon weight', unit: 'g' }],
};
const data = { entered: 18, ids: 'W01 to W18', measuredNoun: 'weights', measured: ['Cocoon weight', 'Silk shell weight'], leftOut: [], software: { tally: '1.0', engine: '1.0' } };
const silk = rows.map(r => +r[3] / +r[2] * 100), cocoon = rows.map(r => +r[2]);
const results = {
  silk: await Adapter.analyse(A, { groups: diet, values: silk, order }),
  cocoon: await Adapter.analyse(A, { groups: diet, values: cocoon, order }),
};
const resultsPara = rep => W.text(rep.sections.find(s => s.id === 'results').paragraphs[0]);

test('1: every Methods sentence of lessons.json names what the wizard computes, and every placeholder is one the wizard fills', () => {
  const L = JSON.parse(read(path.join(WEB, 'lessons.json'))).tests, wiz = read(path.join(WEB, 'wizard.js')), stats = read(path.join(WEB, 'stats.js'));
  const FILLED = new Set(['groups', 'alpha', 'how', 'mu', 'control', 'ratio', 'name', 'test']);
  for (const [id, t] of Object.entries(L)) for (const k of ['methods', 'methodsControl']) {
    if (!t[k]) continue;
    for (const [, ph] of t[k].matchAll(/\{(\w+)\}/g)) assert.ok(FILLED.has(ph), `${id}.${k}: {${ph}} is filled by no line of wizard.js`);
  }
  /* the wizard's own calculation (wizard.js compute, stats.js): Games-Howell after Welch's ANOVA, Tukey-Kramer after the ANOVA,
     Greenhouse-Geisser degrees of freedom for the repeated-measures ANOVA, Mann-Whitney pairs with Holm after Kruskal-Wallis */
  assert.match(wiz, /testId === 'anova' \? S\.tukeyHSD\(vals\) : S\.gamesHowell\(vals\)/);
  assert.match(wiz, /r\.dfGG\[0\]/);
  assert.match(stats, /Greenhouse-Geisser epsilon[\s\S]{0,120}always scales both degrees of freedom/);
  for (const id of ['welchanova', 'logwelchanova']) assert.match(L[id].methods, /Games-Howell/, id);
  assert.match(L.anova.methods, /Tukey-Kramer/);
  for (const id of ['rmanova', 'logrmanova']) assert.match(L[id].methods, /Greenhouse-Geisser/, id);
  assert.match(L.kruskal.methods, /Mann-Whitney U tests with Holm/);
});

test('2: a pair that did not differ is said "did not differ significantly", with its difference, 95% CI, statistic and P', () => {
  const rep = W.report(plan, results, data), para = resultsPara(rep);
  assert.doesNotMatch(para, /could not be shown/, para);
  /* the engine's own numbers, as the Result page gives them: Pellet minus Blend for silk; every pair for cocoon weight */
  const pairOf = (r, a, b) => r.primary.result.effect.pairs.find(q => q.of[0] === a && q.of[1] === b);
  const q = pairOf(results.silk, 2, 1);
  assert.ok(para.includes(`Blend and Pellet did not differ significantly (mean difference, Pellet minus Blend: ${q.estimate < 0 ? '−' : ''}${Math.abs(q.estimate).toFixed(3)} percentage points, 95% CI `), para);
  assert.ok(para.includes(`t(${q.df.toFixed(2)}) = ${q.t < 0 ? '−' : ''}${Math.abs(q.t).toFixed(2)}, P = ${q.pHolmShown}`), para);
  const c = pairOf(results.cocoon, 1, 0);
  /* Hedges' g with its 95% CI comes between the CI and the statistic (report-writer.js pairNumbers: "effect sizes always go in
     when they're there", report-figures, 5 Dec 2026); the difference, its CI, t, df and Holm P are checked as before */
  const cocoonAt = para.indexOf(`Cocoon weight did not differ significantly between diets (mean difference, Blend minus Leaf: −${Math.abs(c.estimate).toFixed(3)} g, 95% CI −${Math.abs(c.ci[0]).toFixed(3)} to ${c.ci[1].toFixed(3)}; Hedges' g = `);
  assert.ok(cocoonAt >= 0, para);
  assert.match(para.slice(cocoonAt), new RegExp(`^[^)]*?; Hedges' g = −?\\d+\\.\\d\\d, 95% CI −?\\d+\\.\\d\\d to −?\\d+\\.\\d\\d; t\\(${c.df.toFixed(2).replace('.', '\\.')}\\) = −${Math.abs(c.t).toFixed(2).replace('.', '\\.')}, P = ${c.pHolmShown.replace('.', '\\.')}`), para);
  /* the supplementary information's short sentences say it the same way */
  assert.doesNotMatch(W.text(W.si(plan, results, data)), /could not be shown/);
});

test('2: two groups, and the rank tests: the numbers of the pair are given', async () => {
  const two = rows.filter(r => r[1] !== 'Pellet'), one = { measures: [plan.measures[1]] };
  for (const [test, stat] of [['welch', /t\(\d+\.\d\d\) = −?\d+\.\d\d, P = 0\.\d+/], ['mannwhitney', /Hodges-Lehmann estimate of the difference[^)]*P = 0\.\d+\)\. Mann-Whitney U was \d+\.\d\./], ['kruskal', /typical difference.*z = −?\d+\.\d\d, P = /]]) {
    const g = test === 'kruskal' ? diet : two.map(r => r[1]), v = test === 'kruskal' ? cocoon : two.map(r => +r[2]);
    const res = await Adapter.analyse(A, { groups: g, values: v, order: test === 'kruskal' ? order : ['Leaf', 'Blend'], test });
    const para = resultsPara(W.report(Object.assign({}, plan, one), { cocoon: res }, data));
    assert.match(para, /did not differ significantly between diets \(/, test + ': ' + para);
    assert.match(para, stat, test + ': ' + para);
  }
});

/* the bracket P of a figure, as drawn: "= 0.098" */
const bracketPs = svg => [...svg.matchAll(/<tspan font-style="italic">P<\/tspan> ([^<]*)<\/text>/g)].map(m => m[1].replace(/&lt;/g, '<'));
const shownAs = (p, shown, below) => { const v = Fam.P.text(p, shown, below); return v.startsWith('<') ? v : '= ' + v; };

test('3: the bracket P of a figure is the engine\'s shown P (0.098, not 0.10)', async () => {
  const r = await runSpec(SPECS.welch.spec), key = r.measures[0], groups = r.c.results[key].input.groups, t = r.primary.test;
  assert.equal(t.shown, '0.098', 'the example still gives 0.098');
  const fig = F.make({ graph: 'dots', key: { show: false }, comparisons: 'pairs' }, { groups: groups.map(g => ({ name: g.name, values: g.values.slice() })), yTitle: 'y' });
  assert.deepEqual(bracketPs(fig.svg), [shownAs(t.p, t.shown, t.belowFloor)]);
  /* three groups: each pair's Holm-adjusted P, as the engine shows it */
  for (const key of ['silk', 'cocoon']) {
    const gs = results[key].input.groups, pr = results[key].primary.result;
    const fig3 = F.make({ graph: 'dots', key: { show: false }, comparisons: 'pairs' }, { groups: gs.map(g => ({ name: g.name, values: g.values.slice() })), yTitle: 'y' });
    const want = fig3.pairs.map(p => { const q = pr.effect.pairs.find(x => x.of.includes(p.a) && x.of.includes(p.b)); return shownAs(q.pHolm, q.pHolmShown, false); });
    assert.deepEqual(bracketPs(fig3.svg).sort(), want.sort(), key);
  }
});

/* every horizontal text of an SVG with its left and right edge (pt), from its x, anchor, size and the translations above it */
function texts(svg) {
  const out = [], stack = [0], ystack = [0];
  for (const m of svg.matchAll(/<(\/?)(g|text)\b([^>]*)>([^<]*)/g)) {
    const [, close, tag, attrs, body] = m;
    if (tag === 'g') { if (close) { stack.pop(); ystack.pop(); } else if (!/\/$/.test(attrs)) { const t = /transform="translate\(([-\d.]+)/.exec(attrs); stack.push(stack[stack.length - 1] + (t ? +t[1] : 0)); const ty = /transform="translate\([-\d.]+[ ,]+([-\d.]+)/.exec(attrs); ystack.push(ystack[ystack.length - 1] + (ty ? +ty[1] : 0)); } continue; }
    if (close) continue;
    const rot = /rotate\(-90 ([-\d.]+) ([-\d.]+)\)/.exec(attrs);
    const x = /\bx="([-\d.]+)"/.exec(attrs), size = /font-size="([\d.]+)"/.exec(attrs), anchor = (/text-anchor="(\w+)"/.exec(attrs) || [])[1] || 'start';
    let words = body;
    if (!words.trim()) { const tail = svg.slice(m.index, svg.indexOf('</text>', m.index)); words = tail.replace(/<[^>]*>/g, ''); }
    if (!x || !size || !words.trim()) continue;
    const w = F.text.width(words.replace(/&amp;/g, '&').replace(/&lt;/g, '<'), +size[1]), x0 = stack[stack.length - 1] + +x[1];
    const left = anchor === 'middle' ? x0 - w / 2 : anchor === 'end' ? x0 - w : x0;
    /* a y title turned through 90 degrees runs up and down from its y (its own drawing, without the figure's translation in y) */
    if (rot) { const y0 = +rot[2] + ystack[ystack.length - 1], top = anchor === 'middle' ? y0 - w / 2 : y0 - w; out.push({ words, top, bottom: top + w, turned: true }); continue; }
    out.push({ words, left, right: left + w });
  }
  return out;
}

test('4: no text of any family\'s report figure runs past the edge of the figure', async () => {
  for (const id of Object.keys(SPECS)) {
    const r = await runSpec(SPECS[id].spec);
    if (!r.figure.ok) continue;
    const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)/.exec(r.figure.svg), width = +vb[1], height = +vb[2];
    for (const t of texts(r.figure.svg)) if (t.turned) assert.ok(t.top >= -0.5 && t.bottom <= height + 0.5, `${id}: "${t.words}" runs from ${t.top.toFixed(1)} to ${t.bottom.toFixed(1)} pt in a figure ${height} pt high`);
    else assert.ok(t.left >= -0.5 && t.right <= width + 0.5, `${id}: "${t.words}" runs from ${t.left.toFixed(1)} to ${t.right.toFixed(1)} pt in a figure ${width} pt wide`);
  }
});

test('4: the one-pager sheets draw their figures with the product\'s own code and settings (no width, title or bracket of their own)', () => {
  const lib = read(path.join(TALLY, 'tools', 'one-pagers', 'lib.mjs'));
  assert.doesNotMatch(lib, /F\.panel = /, 'lib.mjs replaces the figure panel');
  assert.doesNotMatch(lib, /welchPairs: false/, 'lib.mjs takes the brackets off');
  assert.ok(here);
});

/* the manager's review of the sheet dialog (2 Dec 2026): on every stored sheet */
test('sheets: legend names only what is drawn; no panel letter on one figure; subjects named, never "units"; the test list\'s names; P as the engine shows it', () => {
  const OUT = path.join(WEB, 'one-pagers'), names = globalThis.TallyResultFamilies;
  for (const id of Object.keys(SPECS)) {
    const s = JSON.parse(read(path.join(OUT, id + '.json'))), svg = read(path.join(OUT, id + '.svg'));
    const drawn = /<tspan font-style="italic">P<\/tspan>/.test(svg);
    assert.equal(/Brackets? above/.test(s.figure.legend), drawn, id + ': ' + s.figure.legend);
    assert.doesNotMatch(svg, />A<\/text>/, id + ': a single figure has no panel letter');
    if (SPECS[id].spec.answers && SPECS[id].spec.answers.org) {
      assert.doesNotMatch(s.figure.legend, /\bunits?\b/, id + ': ' + s.figure.legend);
      assert.ok(!s.result.head.includes('Units'), id + ': ' + s.result.head);
    }
    assert.equal(s.test, names.testName(id), id);
    for (const row of s.result.rows) assert.doesNotMatch(row.join(' '), /, P$/, id + ': ' + row);
  }
  for (const id of ['pairedt', 'logpairedt']) {
    const s = JSON.parse(read(path.join(OUT, id + '.json'))), t = s.result.engine.test;
    assert.ok(s.result.words.includes('P = ' + t.shown), id + ': ' + s.result.words);
    const last = s.result.rows[s.result.rows.length - 1], head = s.result.rows[s.result.rows.length - 2];
    assert.equal(head[head.length - 1], 'P', id + ': the last column is P');
    assert.equal(last[last.length - 1], t.shown, id);
    assert.equal((s.example.rows.match(/unit of force/g) || []).length, 1, id + ': the missing unit is said once');
  }
});

/* Daniel, 2 Dec 2026 (tally/docs/design/raw/2026-12-02-daniel-axis-title-max-two-rows-smaller-text-tick-numbers-one-size-smaller-...txt):
   "Maximum 2 rows ... make the y-axis numbers one size smaller as well, relative to what the title is going to be" */
const axisText = svg => {
  const part = id => { const at = svg.indexOf(`data-el="${id}"`); return at < 0 ? '' : svg.slice(at, svg.indexOf('</g>', at)); };
  const sizes = s => [...s.matchAll(/font-size="([\d.]+)"/g)].map(m => +m[1]);
  return { yTitle: sizes(part('y-title')), xTitle: sizes(part('x-title')), yLabels: sizes(part('y-labels')) };
};
test('axis titles: at most two lines, both titles one size, the y-axis numbers smaller than the titles (every sheet and family report figure)', async () => {
  const check = (id, svg) => {
    const a = axisText(svg);
    if (a.yTitle.length) assert.ok(a.yTitle.length <= 2, `${id}: the y title takes ${a.yTitle.length} lines`);
    if (a.yTitle.length && a.xTitle.length) assert.equal(a.yTitle[0], a.xTitle[0], id + ': both titles one size');
    const t = Math.min(...a.yTitle, ...a.xTitle);
    if (a.yLabels.length && Number.isFinite(t)) assert.ok(Math.max(...a.yLabels) < t, `${id}: numbers ${a.yLabels[0]} pt, title ${t} pt`);
  };
  for (const id of Object.keys(SPECS)) {
    check(id + ' (sheet)', read(path.join(WEB, 'one-pagers', id + '.svg')));
    const r = await runSpec(SPECS[id].spec);
    if (r.figure.ok) check(id + ' (report)', r.figure.svg);
  }
  /* the long title of picture welch: "Systolic blood pressure (mmHg)" on two lines at most */
  assert.ok(axisText(read(path.join(WEB, 'one-pagers', 'welch.svg'))).yTitle.length <= 2);
});
