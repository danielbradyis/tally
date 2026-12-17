// The figure page draws the open project's own datasheet (study.js): its labels, its groups, and the n the
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here, web } from './load.mjs';
import { unitRows } from '../../../../engine/results/units.mjs';

const { F, P, S, ctx } = load();
for (const f of [path.join(web, 'handover.js'), path.join(here, 'study.js'), path.join(here, 'figure-page.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
const M = P.model, fromSheet = P.study.fromSheet, E = { unitRows };
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const L = (roles, sheet = {}) => ({ sheet: { layout: 'long', together: false, ...sheet }, cols: roles.map(r => (typeof r === 'string' ? { role: r } : r)) });
const plain = v => JSON.parse(JSON.stringify(v));
const words = c => c.map(x => x.text).join('');
const SILK = /silk|cocoon|larva|diet|leaf|blend|pellet|reared/i;

// Figure style job, 2 Dec 2026 (manager: "the caption must name the test the Result used"): on a paired design the Figures page
// draws no Welch bracket and the caption does not claim one. Same data, independent groups: Welch as before.
const BRACKET = /<tspan font-style="italic">P<\/tspan>/;   /* the P value written above a bracket (figures/figure.js) */
const PAIRS = { Person: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'], Substance: ['Caffeine', 'Caffeine', 'Caffeine', 'Caffeine', 'Caffeine', 'Caffeine', 'Placebo', 'Placebo', 'Placebo', 'Placebo', 'Placebo', 'Placebo'], 'Force (N)': ['150', '160', '171', '149', '158', '162', '152', '166', '170', '155', '160', '171'] };
PAIRS.Person = PAIRS.Person.concat(PAIRS.Person);
test('paired design: no Welch bracket on the Figures page, and the caption does not name Welch', () => {
  const s = fromSheet({ cols: C(PAIRS), labels: L(['id', 'given', 'measure']), engine: E, paired: true });
  assert.equal(s.ok, true);
  const fig = M.start(s).figures[0];
  assert.equal(fig.panels[0].d.comparisons, 'none');
  assert.equal(fig.panels[0].d.unitLines, true);
  const r = M.draw(fig, s, F);
  assert.equal(r.ok, true);
  assert.doesNotMatch(words(r.caption), /Welch/);
  assert.doesNotMatch(r.svg, BRACKET);
});
test('independent groups: the Welch bracket and its caption stay', () => {
  const s = fromSheet({ cols: C(PAIRS), labels: L(['id', 'given', 'measure']), engine: E });
  const r = M.draw(M.start(s).figures[0], s, F);
  assert.match(words(r.caption), /Welch/);
});

test('the planned test is read by its id (planned.test is only the display name)', async () => {
  const { createRequire } = await import('node:module');
  const R = createRequire(import.meta.url)('../../families/registry.js');
  for (const f of ['paired.js', 'independent.js']) createRequire(import.meta.url)('../../families/' + f);
  ctx.TallyResultFamilies = R;
  assert.equal(P.study.pairedTest({ result: { planned: { id: 'pairedt', test: 'Paired t-test, two-sided' } } }), true);
  assert.equal(P.study.pairedTest({ result: { planned: { id: 'welch', test: "Welch's t-test, two-sided" } } }), false);
  assert.equal(P.study.pairedTest({}), false);
});

// Fix round 1 (manager review, 2 Dec 2026): the Figures page names and draws only the test the Result used. The figure's own
// bracket test is Welch's, so a plan with any other test (rank, ANOVA family, repeated, paired, ...) gets no bracket and no sentence about one.
const THREE = { Dish: [], Dose: [], 'Cells (per mm2)': [] };
['0', '10', '100'].forEach((dose, k) => [0, 1, 2, 3, 4].forEach(i => { THREE.Dish.push('D' + (k * 5 + i + 1)); THREE.Dose.push(dose); THREE['Cells (per mm2)'].push(String(200 + 40 * k + ((i * 7 + k) % 5))); }));
const PLANNED = ['mannwhitney', 'kruskal', 'anova', 'rmanova', 'friedman', 'pairedt', 'wilcoxon', 'student', 'logwelch'];
for (const id of PLANNED) {
  test('planned ' + id + ': no bracket and no Welch sentence, own data, two and three groups', () => {
    for (const [cols, roles] of [[PAIRS, ['id', 'given', 'measure']], [THREE, ['id', 'given', 'measure']]]) {
      const s = fromSheet({ cols: C(cols), labels: L(roles), engine: E, planned: id });
      assert.equal(s.ok, true);
      const fig = M.start(s).figures[0];
      const r = M.draw(fig, s, F);
      assert.equal(r.ok, true);
      assert.doesNotMatch(words(r.caption), /Welch|Holm|P value/, id);
      assert.doesNotMatch(r.svg, BRACKET, id);
      // a record saved earlier with the brackets on is drawn without them too
      fig.panels.forEach(q => { q.d.comparisons = 'pairs'; });
      const r2 = M.draw(fig, s, F);
      assert.doesNotMatch(r2.svg, BRACKET, id + ' (saved with brackets on)');
      assert.doesNotMatch(words(r2.caption), /Welch/, id + ' (saved with brackets on)');
    }
  });
}
test('planned welch, welchanova, and no plan: the Welch bracket and its caption stay', () => {
  for (const planned of ['welch', 'welchanova', undefined]) {
    const s = fromSheet({ cols: C(THREE), labels: L(['id', 'given', 'measure']), engine: E, planned });
    const r = M.draw(M.start(s).figures[0], s, F);
    assert.match(words(r.caption), /Welch/);
    assert.match(r.svg, BRACKET);
  }
});
test('point labelPos moves a labelled point and draws a leader line when dragged away', () => {
  const s = fromSheet({ cols: C(THREE), labels: L(['id', 'given', 'measure']), engine: E, planned: 'welchanova' });
  const fig = M.start(s).figures[0];
  fig.panels[0].d.labels = { '0:0': 'mary' };
  const r0 = M.draw(fig, s, F);
  assert.equal(r0.ok, true);
  assert.match(r0.svg, /data-ptlabel="0:0"/);
  assert.match(r0.svg, />mary</);
  fig.panels[0].d.labelPos = { '0:0': { dx: 12, dy: -8 } };
  const r1 = M.draw(fig, s, F);
  assert.equal(r1.ok, true);
  assert.match(r1.svg, /data-ptlabel="0:0"[^>]*><line /);
  assert.notEqual(r0.svg, r1.svg);
});
test('scatter plot with 4 numeric columns exposes all numChoices and switches X/Y axes and caption cleanly', () => {
  const cols = [
    { name: 'Sex', cells: ['F', 'F', 'F', 'M', 'M', 'M'] },
    { name: 'Whole cocoon mass (g)', cells: ['1.0', '1.2', '1.3', '1.1', '1.4', '1.5'] },
    { name: 'Pupal mass (g)', cells: ['0.8', '0.9', '1.0', '0.85', '1.1', '1.2'] },
    { name: 'Cocoon shell mass (g)', cells: ['0.2', '0.3', '0.3', '0.25', '0.3', '0.3'] },
    { name: 'Cocoon shell ratio (%)', cells: ['20', '25', '23', '22', '21', '20'] },
  ];
  const s = P.study.fromSheet({
    cols,
    labels: {
      sheet: { layout: 'wide', plotSpec: { mode: 'scatter', cols: [1, 2], group: 0, paired: false, figureOnly: true, chartChoice: 'scatter' } },
      cols: cols.map(() => ({ role: 'none' })),
    },
    engine: E,
  });
  assert.equal(s.ok, true);
  assert.equal(s.relate.numChoices.length, 4);
  const fig = M.start(s).figures[0];
  fig.panels[0].d.xCol = 2; // Pupal mass
  fig.panels[0].d.yCol = 4; // Cocoon shell ratio
  const r = M.draw(fig, s, F);
  assert.equal(r.ok, true);
  assert.match(words(r.caption), /Cocoon shell ratio against Pupal mass by Sex/);
  assert.match(r.svg, /Pupal mass \(g\)/);
  assert.match(r.svg, /Cocoon shell ratio \(%\)/);
  // Turning Trend lines on draws 2 separate trend lines (one per Sex) + 95% CI bands, and supports per-group colour, width, dash style, and band styling
  fig.panels[0].d.graph = 'fit';
  fig.panels[0].d.fit = {
    line: true, band: true,
    groups: {
      0: { colour: '#cc79a7', width: 2.5, style: 'dashed', bandColour: '#56b4e9', bandAlpha: 0.35, bandOutline: true },
      1: { colour: '#009e73', width: 1.75, style: 'dotted', bandAlpha: 0.25 },
    },
  };
  const rFit = M.draw(fig, s, F);
  assert.equal(rFit.ok, true);
  assert.match(rFit.svg, /data-el="fit-line"[^>]*>.*data-group="0".*data-group="1"/);
  assert.match(rFit.svg, /stroke="#cc79a7"[^>]*stroke-width="2\.5"[^>]*stroke-dasharray=/);
  assert.match(rFit.svg, /stroke="#009e73"[^>]*stroke-width="1\.75"[^>]*stroke-dasharray=/);
  assert.match(rFit.svg, /fill="#56b4e9"[^>]*fill-opacity="0\.35"/);
  assert.match(rFit.svg, /data-el="band-edges"[^>]*>.*stroke-dasharray="3 2"/);
  // Switching a split scatter study to Box splits by Sex when splitGroup=0 and merges into 1 group when splitGroup=-1
  fig.panels[0].d.graph = 'box';
  fig.panels[0].d.splitGroup = 0;
  const rBoxSplit = M.draw(fig, s, F);
  assert.equal(rBoxSplit.ok, true);
  assert.match(words(rBoxSplit.caption), /Cocoon shell ratio by Sex/);
  assert.match(words(rBoxSplit.caption), /F n = 3, M n = 3/);
  fig.panels[0].d.splitGroup = -1;
  const rBoxAll = M.draw(fig, s, F);
  assert.equal(rBoxAll.ok, true);
  assert.match(words(rBoxAll.caption), /Cocoon shell ratio\./);
  assert.match(words(rBoxAll.caption), /\(n = 6\)/);
});
test('the example study caption (the other caption function) names no Welch for a non-Welch plan', () => {
  const ex = JSON.parse(JSON.stringify(S));
  assert.match(words(M.draw(M.start(ex).figures[0], ex, F).caption), /Welch/, 'unplanned example: as before');
  ex.planned = 'kruskal';
  const r = M.draw(M.start(ex).figures[0], ex, F);
  assert.doesNotMatch(words(r.caption), /Welch/);
  assert.doesNotMatch(r.svg, BRACKET);
});

test('wide paired (Before / After) and wide repeated (3 times) sheets draw cleanly on the Figures page', () => {
  const wide2 = { Person: ['P1', 'P2', 'P3', 'P4', 'P5'], 'Before (mmHg)': ['138', '142', '135', '140', '144'], 'After (mmHg)': ['130', '134', '128', '132', '135'] };
  const s2 = fromSheet({ cols: C(wide2), labels: { sheet: { layout: 'wide', differs: 'when', paired: true, together: false }, cols: [{ role: 'id' }, { role: 'measure', unit: 'mmHg' }, { role: 'measure', unit: 'mmHg' }] }, measure: 'Blood pressure', paired: true, planned: 'pairedt', engine: E });
  assert.equal(s2.ok, true);
  assert.equal(s2.paired, true);
  assert.deepEqual(plain(s2.measures[0].groups.map(g => [g.name, g.values.length])), [['Before (mmHg)', 5], ['After (mmHg)', 5]]);
  const r2 = M.draw(M.start(s2).figures[0], s2, F);
  assert.equal(r2.ok, true);
  assert.doesNotMatch(r2.svg, BRACKET);

  const wide3 = { Person: ['P1', 'P2', 'P3', 'P4'], Before: ['5.1', '5.8', '6.0', '5.5'], 'After 1 week': ['6.0', '6.4', '6.8', '6.2'], 'After 2 weeks': ['6.8', '7.1', '7.4', '7.0'] };
  const s3 = fromSheet({ cols: C(wide3), labels: { sheet: { layout: 'wide', differs: 'when', together: false }, cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }] }, measure: 'Questionnaire total', planned: 'rmanova', engine: E });
  assert.equal(s3.ok, true);
  assert.equal(s3.paired, true);
  /* three or more repeated columns are a time course (one line over the times), not three bars: its three times are the sheet's columns */
  assert.deepEqual(plain(s3.timeCourse.cols), [1, 2, 3]);
  assert.equal(s3.timeCourse.categories.length, 3);
  const r3 = M.draw(M.start(s3).figures[0], s3, F);
  assert.equal(r3.ok, true);
});

test('long repeated sheet with a date column (no given column) draws cleanly on the Figures page', () => {
  const longDate = {
    Person: ['P1', 'P2', 'P3', 'P4', 'P1', 'P2', 'P3', 'P4', 'P1', 'P2', 'P3', 'P4'],
    Time: ['Day 0', 'Day 0', 'Day 0', 'Day 0', 'Day 7', 'Day 7', 'Day 7', 'Day 7', 'Day 14', 'Day 14', 'Day 14', 'Day 14'],
    'Score': ['4.5', '5.1', '4.8', '5.3', '5.8', '6.2', '6.0', '6.4', '6.9', '7.2', '7.1', '7.5'],
  };
  const s = fromSheet({ cols: C(longDate), labels: L(['id', 'date', 'measure']), planned: 'rmanova', engine: E });
  assert.equal(s.ok, true);
  assert.equal(s.paired, true);
  assert.equal(s.given, 'Time');
  assert.equal(s.measures[0].groups.length, 3);
  const r = M.draw(M.start(s).figures[0], s, F);
  assert.equal(r.ok, true);
});

test('a dated log with one row per id stays independent samples (review fix, 7 Dec)', () => {
  const log = { Sample: ['a', 'b', 'c', 'd', 'e', 'f'], Date: ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06'], Value: ['4.5', '5.1', '4.8', '5.3', '5.8', '6.2'] };
  const s = fromSheet({ cols: C(log), labels: L(['id', 'date', 'measure']), engine: E });
  assert.equal(s.ok, true);
  assert.notEqual(s.paired, true);
});

test('pairedTest recognises both paired and repeated registry tests', async () => {
  const { createRequire } = await import('node:module');
  const R = createRequire(import.meta.url)('../../families/registry.js');
  for (const f of ['paired.js', 'repeated.js', 'independent.js']) createRequire(import.meta.url)('../../families/' + f);
  ctx.TallyResultFamilies = R;
  for (const id of ['pairedt', 'logpairedt', 'wilcoxon', 'rmanova', 'logrmanova', 'friedman']) {
    assert.equal(P.study.pairedTest({ result: { planned: { id } } }), true, id);
  }
  assert.equal(P.study.pairedTest({ result: { planned: { id: 'welch' } } }), false);
});
