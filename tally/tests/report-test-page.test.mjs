// The real built page (job report-test, 29 Nov 2026): the plan names the Kruskal-Wallis test, the Result page runs
// it, and the Report tab, its A4 (print) page and its Word output hold that run's numbers and no Welch number. Before
// the planned test is run, the report is already of the plan's test.
// Run from tally/: node build.mjs && node --test tests/report-test-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOT = process.env.REPORT_TEST_SHOT || path.join(here, '..', 'test-results', 'report-kruskal.png');

/* the plan's test, as the question flow writes it (qflow.js: a.flow.choice from the chooser's names) */
const planTest = (p, id) => p.evaluate(id => { const a = window.TallyProjects.project().plan.answers; a.groups = ['Leaf', 'Blend', 'Pellet'];
  a.flow = { rows: [['Test', id]], choice: { id, name: window.TrialChoice.TEST_NAMES[id], factors: 'one', k: 3 } }; window.TallyProjects.save(); window.TallyApp.show('result'); }, id);
const shown = p => p.waitForFunction(() => !!window.TallyProjects.project().result && !!document.querySelector('#result .rcols'), null, { timeout: 30000 });
const reportText = p => p.evaluate(() => document.querySelector('#report').innerText);
const wordText = (p, which) => p.evaluate(async which => {
  const pr = window.TallyProjects.project(), A = await window.TallyEngine.ready, W = window.TallyReportWriter;
  const c = await window.TallyReport.compute(window.TallyApp.table(), pr, A, window.TallyEngineAdapter, window.TallySheet);
  const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  const flat = x => [].concat(x).flat(9).map(r => (typeof r === 'string' ? r : r && r.text || '')).join('');
  return (await window.TallyReport.wordBlocks(d, which, pr)).map(b => (b.kind === 'para' ? flat(b.runs) : b.kind === 'table' ? [b.columns, ...b.rows].map(r => r.map(flat).join(' | ')).join('\n') : '')).join('\n');
}, which);

/* headers wrap since 5 Dec 2026 (job report-figures; Daniel: "wrap the text of the headers"): "Dunn's test," then "pair of diets" */
test('a Kruskal-Wallis run: the Report tab, the A4 page and the Word output hold the Result page\'s numbers, and no Welch number', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 1500 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await seedSilk(p); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
    await planTest(p, 'kruskal');
    /* planned and not yet run: the report is of the plan's own test, never of the Welch family */
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 30000 });
    assert.match(await reportText(p), /Dunn's test,\s+pair of diets/); assert.doesNotMatch(await reportText(p), /Welch/);
    /* run it on the Result page */
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result .trow'); await p.click('#result .btn.primary'); await shown(p); await p.waitForTimeout(600);
    const res = await p.evaluate(() => { const R = window.TallyProjects.project().result, W = window.TallyReportWriter, pr = R.primary.result;
      return { test: R.primary.test, text: document.querySelector('#result').innerText, det: (document.querySelector('#result details.alld') || {}).textContent || '', H: W.fixed(pr.test.value, 2), pH: window.TallyResultFamilies.P.text(pr.test.p, pr.test.shown, pr.test.belowFloor),
        pairs: pr.follow.pairs.map(q => ({ p: W.fmtP(q.pHolm), d: W.fixed(q.effect.estimate, 3), lo: W.fixed(q.effect.ci[0], 3), hi: W.fixed(q.effect.ci[1], 3) })) }; });
    assert.equal(res.test, 'kruskal');
    /* the Result page analyses one measure, the first measurement column (cocoon weight); the report runs the same test on each of its measures */
    assert.equal(await p.evaluate(() => window.TallyProjects.project().result.data.measureCol), 'Cocoon weight (g)');
    /* plain words (6 Dec 2026): the page gives the overall P, All the details the same H */
    assert.match(res.text, /\(overall test, P = /); assert.ok(res.det.includes(`H(2) = ${res.H}`), 'All the details show the same H');
    /* the Welch family's numbers for the same data, to be sure none is printed */
    const welch = await p.evaluate(async () => { const A = await window.TallyEngine.ready, t = window.TallyApp.table(), W = window.TallyReportWriter;
      const col = n => t.cols.find(c => c.name === n).cells.slice(0, t.rows);
      const out = [];
      for (const m of ['Cocoon weight (g)', 'Silk productivity (%)']) { const r = await window.TallyEngineAdapter.analyse(A, { groups: col('Diet'), values: col(m), order: ['Leaf', 'Blend', 'Pellet'], test: 'welchanova' }); out.push(...r.primary.result.effect.pairs.map(q => W.fmtP(q.pHolm))); }
      return out; });
    assert.equal(welch.length, 6);
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 30000 });
    const check = (txt, where) => {
      assert.match(txt, new RegExp(`H\\(2\\) = ${res.H}, P = ${res.pH} for cocoon weight`), where + ': H and its P');
      for (const q of res.pairs) { assert.ok(txt.includes(q.p), `${where}: Dunn's Holm-adjusted P ${q.p}`); assert.ok(txt.includes(`${q.d} (${q.lo} to ${q.hi})`), `${where}: typical difference ${q.d} with its 95% CI`); }
      for (const w of welch) assert.ok(!txt.includes(w), `${where}: Welch's Holm-adjusted P ${w} is not printed`);
      assert.doesNotMatch(txt, /Welch/, where);
      assert.match(txt, /Dunn's test,\s+pair of diets/, where);
    };
    check(await reportText(p), 'Report tab');
    assert.equal(await p.locator('#report table').count(), 3, 'medians, P values, typical differences');
    /* no Welch brackets above the dots: the figure holds no P */
    assert.doesNotMatch(await p.evaluate(() => [...document.querySelectorAll('#report .svgbox text')].map(x => x.textContent).join(' ')), /0\.0\d|P\s*=/);
    await p.screenshot({ path: SHOT, fullPage: false }).catch(() => {});
    check(await wordText(p, 'report'), 'Word');
    /* the supplementary information names the test that was run */
    await p.click('#report [role=tab] >> text="Supplementary information"');
    await p.waitForFunction(() => /How the test was chosen/.test(document.querySelector('#report').innerText), null, { timeout: 30000 });
    const si = await reportText(p);
    assert.match(si, /Kruskal-Wallis test, then Dunn's test for each of the 3 pairs of diets/); assert.doesNotMatch(si, /Welch|Shapiro|Hedges/);
    assert.doesNotMatch(await wordText(p, 'si'), /Welch|Shapiro|Hedges/);
    /* the A4 (print) page of the report */
    await p.click('#report [role=tab] >> text="Report"');
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 30000 });
    await p.evaluate(() => { const bt = [...document.querySelectorAll('button')].find(x => /^Export$/.test(x.textContent.trim())); if (bt) bt.click(); });
    await p.waitForFunction(() => !!document.querySelector('#report .a4, .pg.rp.a4') && /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 30000 });
    await p.waitForTimeout(500);
    check(await reportText(p), 'A4 page');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
