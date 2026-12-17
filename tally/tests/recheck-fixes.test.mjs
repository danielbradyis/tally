// Regression tests for the 8 shipping-recheck fixes (16 Dec 2026).
// Run from tally/: node --test tests/recheck-fixes.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { unitRows } from '../engine/results/units.mjs';
import { load as loadFig, here as figHere, web as figWeb } from '../source/web/figure-page/test/load.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const Adapter = require('../source/web/engine-adapter.js');
require('../source/web/arrive.js');
const W = require('../source/web/report-writer.js');
globalThis.TallyReportWriter = W;
const X = require('../source/web/arrive-export.js');

const { F, P, ctx } = loadFig();
for (const f of [path.join(figWeb, 'handover.js'), path.join(figHere, 'study.js'), path.join(figHere, 'figure-page.js')]) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
}
const A = await load();

test('1: omnibus-significant RM-ANOVA with non-significant Holm pairs leads with overall difference', async () => {
  const days = ['Day 1', 'Day 2', 'Day 3'];
  const groups = ['Day 1', 'Day 1', 'Day 1', 'Day 1', 'Day 1', 'Day 2', 'Day 2', 'Day 2', 'Day 2', 'Day 2', 'Day 3', 'Day 3', 'Day 3', 'Day 3', 'Day 3'];
  const values = [10.1, 11.4, 11.8, 13.2, 14.5, 11.0, 12.1, 13.4, 14.0, 15.8, 12.5, 13.0, 14.2, 15.6, 16.4];
  const r0 = await Adapter.analyse(A, { groups, values, order: days, test: 'rmanova' });
  // Simulate omnibus P < 0.05 with all Holm-adjusted pairwise P >= 0.05 (exact recheck scenario)
  const res = structuredClone(r0);
  if (res.primary.result.test) { res.primary.result.test.p = 0.0035; res.primary.result.test.shown = '0.0035'; }
  if (res.primary.result.overall) { res.primary.result.overall.p = 0.0035; res.primary.result.overall.shown = '0.0035'; }
  const pairList = (res.primary.result.effect && res.primary.result.effect.pairs) || (res.primary.result.posthoc && res.primary.result.posthoc.pairs) || res.primary.result.comparisons || res.primary.result.pairs || [];
  for (const q of pairList) { q.p = 0.053; q.pHolm = 0.053; q.shown = '0.053'; }
  const plan = { title: 'Days', unit: { one: 'subject', many: 'subjects' }, factor: { one: 'day', many: 'days', on: 'at' }, measures: [{ key: 'y', name: 'Mass', unit: 'g' }] };
  const rep = W.report(plan, { y: res }, { entered: 5, leftOut: [], software: { tally: '1.0.0-beta.1' } });
  const resText = W.text(rep.sections.find(s => s.id === 'results').paragraphs);
  assert.match(resText, /The overall test found evidence of a difference across days/);
  assert.match(resText, /No individual pair reached the 0\.05 threshold after Holm adjustment/);
  assert.doesNotMatch(resText, /Mass did not differ significantly between days/);
});

test('2: paired incomplete sleep reports omitted unit in Methods, ARRIVE 3b, and disclosure', async () => {
  const g1 = [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0];
  const g2 = [1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6];
  const r0 = await Adapter.analyse(A, {
    groups: g1.map(() => 'Drug 1').concat(g2.map(() => 'Drug 2')),
    values: g1.concat(g2),
    order: ['Drug 1', 'Drug 2'],
    test: 'pairedt',
  });
  r0.unit = { level: 'one', n: 9, rows: 10, leftMissing: 1, leftMissingText: [] };
  const plan = { title: 'Sleep', unit: { one: 'person', many: 'people' }, factor: { one: 'drug', many: 'drugs', on: 'under' }, measures: [{ key: 'y', name: 'Extra sleep', unit: 'h' }] };
  const data = { entered: 10, leftOut: [], software: { tally: '1.0.0-beta.1' } };
  const rep = W.report(plan, { y: r0 }, data);
  const meth = W.text(rep.sections.find(s => s.id === 'methods').paragraphs);
  assert.match(meth, /Ten people entered the study\. Nine had complete pairs and one was excluded because a reading was missing\./);
  assert.doesNotMatch(meth, /second reading|first reading/);
  assert.doesNotMatch(meth, /All 18 values were used/);
  assert.doesNotMatch(meth, /How the people were housed/);

  // Mixed missing (2 people missing reading 1 or reading 2) also blames neither reading position
  const rMixed = structuredClone(r0);
  rMixed.unit = { level: 'one', n: 9, rows: 11, leftMissing: 2, leftMissingText: [] };
  const methMixed = W.text(W.report(plan, { y: rMixed }, { entered: 11, leftOut: [], software: { tally: '1.0.0-beta.1' } }).sections.find(s => s.id === 'methods').paragraphs);
  assert.match(methMixed, /Eleven people entered the study\. Nine had complete pairs and two were excluded because a reading was missing\./);
  assert.doesNotMatch(methMixed, /second reading|first reading/);

  const ar = W.arrive(plan, { y: r0 }, data);
  const r3b = ar.find(r => r.id === '3b');
  assert.match(r3b.text, /1 person left out/);
  const r7a = ar.find(r => r.id === '7a');
  assert.doesNotMatch(r7a.text, /\.\./);

  const disc = W.disclosure({ sealed: { plannedN: 10 }, measures: ['Extra sleep'], groups: ['Drug 1', 'Drug 2'], leftOut: [], leftMissing: 1, runs: [] });
  const dText = disc.paragraphs.join(' ');
  assert.match(dText, /One unit was excluded because a reading was missing/);
  assert.doesNotMatch(dText, /No values were left out/);
});

test('3: ethics refusal ("Approval refused" / "Not granted") never outputs "Approved by" or filled', () => {
  const rows = [{ id: '14', title: 'Ethical statement', sub: 'Approval', status: 'missing', text: '' }];
  const out = X.withEthics(rows, { plan: { answers: { arrive: { committee: 'Approval refused', licence: 'Not granted' } } } });
  const r14 = out[0];
  assert.equal(r14.status, 'partly');
  assert.doesNotMatch(r14.text, /Approved by/);
  assert.match(r14.text, /Approval status needs confirmation/);

  const eth = X.ethicsBlocks(out, { name: 'Trial' });
  assert.doesNotMatch(JSON.stringify(eth), /Approved by/);

  const okOut = X.withEthics(rows, { plan: { answers: { arrive: { committee: 'Ethics Board A', licence: 'LIC-42', approved: true } } } });
  assert.equal(okOut[0].status, 'filled');
  assert.match(okOut[0].text, /Approved by Ethics Board A\./);
});

test('4: disclosure with planned n and empty run history does not invent single analysis or zero deviations', () => {
  const d = W.disclosure({ sealed: { plannedN: 8 }, measures: ['Weight'], groups: ['A', 'B'], leftOut: [], runs: [] });
  const txt = d.paragraphs.join(' ');
  assert.match(txt, /Planned target: 8 per group/);
  assert.doesNotMatch(txt, /then analyse once/);
  assert.doesNotMatch(txt, /The plan holds no interim analysis/);
  assert.doesNotMatch(txt, /Deviations from the plan: none/);
  assert.match(txt, /no analysis run history was recorded/);
  assert.doesNotMatch(txt, /No values were left out/);
});

test('5: two-way Figure Editor refuses unresolved second factor or empty cell instead of falling back', () => {
  const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
  const r1 = P.study.fromSheet({
    cols: C({ Supp: ['OJ', 'OJ', 'OJ', 'VC', 'VC', 'VC'], Len: ['10', '12', '11', '8', '9', '7'] }),
    labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'given' }, { role: 'measure' }] },
    engine: { unitRows },
    planned: 'twoway',
  });
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'twoway_factors_missing');

  const r2 = P.study.fromSheet({
    cols: C({ Supp: ['OJ', 'OJ', 'OJ', 'OJ', 'VC', 'VC'], Dose: ['1', '1', '2', '2', '1', '1'], Len: ['10', '12', '20', '22', '8', '9'] }),
    labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'given' }, { role: 'given' }, { role: 'measure' }] },
    engine: { unitRows },
    planned: 'twoway',
  });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'group_without_values');
  assert.match(r2.detail.group, /VC 2/);
});

test('6: direct time-course (both sheet.timeCourse and plotSpec.mode=timecourse + alternate split) honours excluded group cells', () => {
  const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
  const cols = C({
    Group: ['A', 'A', 'B', 'B'],
    Sex: ['F', 'M', 'F', 'M'],
    'Day 1': ['1', '2', '3', '4'],
    'Day 2': ['2', '3', '4', '5'],
    'Day 3': ['3', '4', '5', '6'],
  });
  // Route A: sheet.timeCourse with row 0 excluded in Group (col 0) and row 1 excluded in alternate split Sex (col 1)
  const rSheet = P.study.fromSheet({
    cols,
    labels: {
      sheet: {
        layout: 'wide',
        timeCourse: { cols: [2, 3, 4], group: 0 },
        left: [
          { row: 0, col: 0, kind: 'out', reason: 'wrong group' },
          { row: 1, col: 1, kind: 'out', reason: 'sex unknown' },
        ],
      },
      cols: [{ role: 'given' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }],
    },
    engine: { unitRows },
  });
  assert.equal(rSheet.ok, true);
  assert.equal(rSheet.timeCourse.rows.filter(q => q.g[0]).length, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(rSheet.timeCourse.dayCounts.map(d => d.n))), [3, 3, 3]);
  assert.equal(rSheet.lefts.length, 1);
  assert.equal(rSheet.lefts[0].row, 1);
  // Alternate split column (col 1) has row 1 cleared to ''
  assert.equal(rSheet.timeCourse.rows[1].g[1], '');

  // Route B: plotSpec.mode === 'timecourse' (direct Make figure route Astra reproduced)
  const rPlot = P.study.fromSheet({
    cols,
    labels: {
      sheet: {
        layout: 'wide',
        left: [
          { row: 0, col: 0, kind: 'out', reason: 'wrong group' },
          { row: 1, col: 1, kind: 'out', reason: 'sex unknown' },
        ],
      },
      cols: [{ role: 'given' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }],
    },
    plotSpec: { figureOnly: true, mode: 'timecourse', cols: [2, 3, 4], group: 0 },
    engine: { unitRows },
  });
  assert.equal(rPlot.ok, true);
  assert.equal(rPlot.timeCourse.rows.filter(q => q.g[0]).length, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(rPlot.timeCourse.dayCounts.map(d => d.n))), [3, 3, 3]);
  assert.equal(rPlot.lefts.length, 1);
  assert.equal(rPlot.lefts[0].row, 1);
  assert.equal(rPlot.measures[0].groups.find(g => g.name === 'A').values.length, 3);
  assert.equal(rPlot.measures[0].groups.find(g => g.name === 'B').values.length, 6);
  // Alternate split column (col 1) also honours exclusion
  assert.equal(rPlot.timeCourse.rows[1].g[1], '');
});

test('7: singleton (n = 1) cells do not advertise "Bracket: mean and 95% CI." in caption', () => {
  const study = {
    ok: true, own: true, title: 'Two-way', given: 'Supp and Dose', grouped: true,
    measures: [{ id: 'm0', name: 'Len', unit: 'mm', groups: [{ name: 'OJ 1', values: [10] }, { name: 'VC 1', values: [8] }], counted: { level: 'one', n: 2, rows: 2 } }],
  };
  const fig = { name: 'Figure 1', caption: { show: true }, panels: [{ measure: 'm0', d: { graph: 'dots' } }] };
  const cap = P.model.caption(fig, study, [{ letter: '', pairs: [] }]).map(x => x.text).join('');
  assert.doesNotMatch(cap, /Bracket: mean and 95% CI/);
  assert.match(cap, /No interval is drawn/);
});

test('8: long x-axis title (including unbroken identifier) wraps strictly inside 89x70 mm bounds', () => {
  const fig = {
    size: { w: 89, h: 70 },
    style: {
      sizes: { axis: 9, tick: 8 },
      lines: { axis: 0.75, tick: 0.75 },
      ticks: { x: { dir: 'out', len: 1.2 }, y: { dir: 'out', len: 1.2 } },
      grid: { x: false, y: false },
    },
    overrides: {},
  };
  for (const xTitle of [
    'Very long experimental condition axis title that previously overflowed both left and right edges at 89 mm',
    'Unbroken_Long_Experimental_Identifier_Column_Name_Without_Any_Spaces_At_All_2026',
  ]) {
    const fr = F.frame(fig, {
      x: { type: 'band', categories: ['Control', 'Treated'] },
      y: { type: 'linear', lo: 0, hi: 20 },
      xTitle,
      yTitle: 'Response (mg)',
    }, { yTitleFit: true });
    assert.equal(fr.ok, true);
    const Wpt = F.units.mmToPt(89), m = fr.look.margin;
    const gm = fr.axes.match(/<g[^>]*x-title[^>]*>([\s\S]*?)<\/g>/);
    assert.ok(gm, 'x-title group should exist');
    const texts = [...gm[1].matchAll(/<text[^>]*x="([^"]+)"[^>]*font-size="([^"]+)"[^>]*>([^<]+)<\/text>/g)];
    assert.ok(texts.length >= 2, 'long x-axis title should wrap onto multiple lines');
    for (const [, xs, fs, txt] of texts) {
      const cx = Number(xs), size = Number(fs);
      const halfW = F.text.width(txt, size, false) * fr.look.textSafety / 2;
      assert.ok(cx - halfW >= m - 0.5, `left edge clipped: ${cx - halfW} < ${m} for "${txt}"`);
      assert.ok(cx + halfW <= Wpt - m + 0.5, `right edge clipped: ${cx + halfW} > ${Wpt - m} for "${txt}"`);
    }
  }
});

test('9: plan-seal.js defines countEntered for seedDatasheetFromPlan and reads r_smallest / earlierMean for % targets', () => {
  const s = fs.readFileSync(path.join(here, '..', 'source', 'web', 'plan-seal.js'), 'utf8');
  assert.match(s, /function countEntered\(sheet\)/);
  assert.match(s, /fa\.r_smallest/);
  assert.match(s, /a\.earlierMean/);
  assert.doesNotMatch(s, /\[\[tr\('Approved by'\), ap\.committee\]\]/);
});

test('10: switching Split by group in time-course updates daily counts, blocks < 2 eligible groups, and updates singleton interval wording on both routes', () => {
  const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
  // Case A: A,A,B,B + F,M,F,M with row 2 (index 1) excluded in Sex only -> switching Group -> Sex gives F=2, M=1 and caption n = 3 (not 4), switching back gives n = 4
  const colsA = C({
    Group: ['A', 'A', 'B', 'B'],
    Sex: ['F', 'M', 'F', 'M'],
    'Day 1': ['1', '2', '3', '4'],
    'Day 2': ['2', '3', '4', '5'],
    'Day 3': ['3', '4', '5', '6'],
  });
  const baseColsMeta = [{ role: 'given' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }];
  const routesA = [
    P.study.fromSheet({
      cols: colsA,
      labels: { sheet: { layout: 'wide', timeCourse: { cols: [2, 3, 4], group: 0 }, left: [{ row: 1, col: 1, kind: 'out', reason: 'sex unknown' }] }, cols: baseColsMeta },
      engine: { unitRows },
    }),
    P.study.fromSheet({
      cols: colsA,
      labels: { sheet: { layout: 'wide', left: [{ row: 1, col: 1, kind: 'out', reason: 'sex unknown' }] }, cols: baseColsMeta },
      plotSpec: { figureOnly: true, mode: 'timecourse', cols: [2, 3, 4], group: 0 },
      engine: { unitRows },
    }),
  ];
  for (const st of routesA) {
    assert.equal(st.ok, true);
    const page = P.model.start(st);
    const fig = page.figures[0];
    // Initial split (Group, col 0): n = 4 on every day
    const rInit = P.model.draw(fig, st, F);
    assert.equal(rInit.ok, true);
    const capInit = rInit.caption.map(x => x.text).join('');
    assert.match(capInit, /Day 1 n = 4, Day 2 n = 4, Day 3 n = 4/);

    // Switch Split by group to Sex (col 1): F=2, M=1, caption must say n = 3 on every day and note single value where n = 1
    fig.panels[0].d.splitGroup = 1;
    const rSex = P.model.draw(fig, st, F);
    assert.equal(rSex.ok, true);
    assert.equal(rSex.items[0].data.series.length, 2);
    assert.equal(rSex.items[0].data.series.find(s => s.name === 'F').points[0].n, 2);
    assert.equal(rSex.items[0].data.series.find(s => s.name === 'M').points[0].n, 1);
    const capSex = rSex.caption.map(x => x.text).join('');
    assert.match(capSex, /Day 1 n = 3, Day 2 n = 3, Day 3 n = 3/);
    assert.doesNotMatch(capSex, /Day 1 n = 4/);
    assert.match(capSex, /single value where n = 1/);

    // Switch back to Group (col 0): restores n = 4 on every day cleanly
    fig.panels[0].d.splitGroup = 0;
    const rBack = P.model.draw(fig, st, F);
    assert.equal(rBack.ok, true);
    const capBack = rBack.caption.map(x => x.text).join('');
    assert.match(capBack, /Day 1 n = 4, Day 2 n = 4, Day 3 n = 4/);
  }

  // Case B: F, M, F, F with row 2 (index 1, the only M) excluded in Sex -> switching to Sex MUST be blocked (never silently pools all 4 rows to mean 2.50!)
  const colsB = C({
    Group: ['A', 'A', 'B', 'B'],
    Sex: ['F', 'M', 'F', 'F'],
    'Day 1': ['1', '2', '3', '4'],
    'Day 2': ['2', '3', '4', '5'],
    'Day 3': ['3', '4', '5', '6'],
  });
  for (const st of [
    P.study.fromSheet({
      cols: colsB,
      labels: { sheet: { layout: 'wide', timeCourse: { cols: [2, 3, 4], group: 0 }, left: [{ row: 1, col: 1, kind: 'out', reason: 'sex unknown' }] }, cols: baseColsMeta },
      engine: { unitRows },
    }),
    P.study.fromSheet({
      cols: colsB,
      labels: { sheet: { layout: 'wide', left: [{ row: 1, col: 1, kind: 'out', reason: 'sex unknown' }] }, cols: baseColsMeta },
      plotSpec: { figureOnly: true, mode: 'timecourse', cols: [2, 3, 4], group: 0 },
      engine: { unitRows },
    }),
  ]) {
    assert.equal(st.ok, true);
    const fig = P.model.start(st).figures[0];
    fig.panels[0].d.splitGroup = 1;
    const rBlocked = P.model.draw(fig, st, F);
    assert.equal(rBlocked.ok, false);
    assert.equal(rBlocked.reason, 'split_too_few_groups');
  }
});

