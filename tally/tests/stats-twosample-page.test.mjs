// Job stats-g2-s1 (10 Dec 2026; fix round 1 the same day): the two-sample screens on the real page, from the dashboard (start-dashboard.mjs dashFirst)
// through a plan whose test is Welch's t-test (as the questions choose it), the list of tests, a pick from the list, Run test, the Result page, All the
// details, the Report and the Word file, for rows 2.11 (Kolmogorov-Smirnov), 2.12 (Moses, Wald-Wolfowitz), 2.13 (Yuen); rows 2.7 and 2.8 (the
// Hodges-Lehmann shift of the rank analysis, beside Welch's t-test and as the planned Mann-Whitney test); ties in the words and the Report; and the
// test bar (Compare 2 groups, Yuen's test, the Paired switch). Every number is the referenced one (tests/stats-twosample-data.mjs), as the page
// rounds it. Pictures at 1366 x 768 when STATS_G2S1_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-twosample-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, openResult, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, sheet } from './stats-twosample-data.mjs';
const SHOTS = process.env.STATS_G2S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const fx = (v, d) => v.toFixed(d).replace(/^-(0\.0*)$/, '$1');
const near = (a, b, t, w) => assert.ok(Math.abs(a - b) <= t, `${w}: ${a} against ${b}`);
const pTwo = p => (p < 0.001 ? 'P < 0.001' : 'P = ' + Number(p.toPrecision(2)).toString());
const NAMES = { yuen: "Yuen's test of trimmed means", kstwo: 'Kolmogorov-Smirnov test', moses: "Moses' test of extreme reactions", wald_wolfowitz: 'Wald-Wolfowitz runs test' };
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };

/* the sheet, labelled as the right panel would, with a plan whose test is Welch's t-test; then the list, the pick, Run test and every page after it.
   -> { list, after, details, report, si, word, again (the list after the run), result } */
async function viaList(b, id, key, name) {
  const c = sheet('welch', key), ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'weights.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: { layout: 'long', differs: 'given', together: false } }; t.meta.cols[2].unit = 'g'; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', 'welch']], choice: { id: 'welch', name: TrialChoice.TEST_NAMES.welch, factors: 'one', k: 2 } }; TallyProjects.save(); }, { roles: c.roles, order: c.order });
    await toList(p);
    await p.locator('#result .trow', { hasText: NAMES[id] }).first().click();
    out.list = await text(p); await shot(p, name + '-list');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, name);
    await p.click('#result details.alld > summary'); out.details = await text(p);
    await p.evaluate(() => { const h = [...document.querySelectorAll('#result details.alld h3')].find(x => x.textContent === 'Test'); if (h) h.scrollIntoView(); }); await shot(p, name + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, name + '-report');
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Supplementary information')?.click());
    out.si = flat(await p.evaluate(() => document.querySelector('#report').innerText));
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Report')?.click());
    await p.locator('#report button', { hasText: 'Export' }).first().click();
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#report button', { hasText: 'Word (.docx)' }).first().click()]);
    out.word = flat(fs.readFileSync(await d.path(), 'utf8').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&amp;/g, '&'));
    await toList(p); out.again = await text(p);
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], id + ': no page errors');
  assert.equal(out.result.primary.test, id);
  /* picked from the list: Welch's t-test stays Tally's choice, on the result and on the list after the run */
  assert.deepEqual(out.result.tallysChoice, { id: 'welch', name: "Welch's t-test" }, id + ': the record keeps Tally\'s choice');
  assert.ok(out.after.includes("Tally would have chosen Welch's t-test."), id + ': the result says what Tally would have chosen');
  assert.match(out.again, /Test\s+Good for\s+Not good for\s+Welch's t-test\s+Tally's choice\s/, id + ': Welch is Tally\'s choice on the list after the run');
  assert.ok(!out.again.includes(NAMES[id] + "\nTally's choice"), id + ' is not called Tally\'s choice');
  return out;
}

test('2.13 Yuen: picked from the list, the result, details, report and Word file give SciPy\'s trimmed t', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, 'yuen', 'yuen', 'yuen'), x = REF.yuen.expect;
    const line = `(trimmed mean difference, Treated minus Control: ${fx(x.difference, 3)} g, 95% CI ${fx(x['ci.0'], 3)} to ${fx(x['ci.1'], 3)} g; t(${fx(x.df, 2)}) = ${fx(x.statistic, 2)}, ${pTwo(x.p)}).`;
    assert.ok(o.after.includes('The 20% trimmed mean of weight was lower in the Treated group than in the Control group ' + line), o.after);
    assert.match(o.after, /Group\tn\t20% trimmed mean \(g\)\tWinsorised SD \(g\)/);
    assert.match(o.after, /Figure 1\. Weight \(g\) of each subject \(n = 10 to 11 subjects per group\)\. Each dot is one subject\./);
    assert.ok(o.details.includes("Yuen's test of 20% trimmed means, two-sided") && o.details.includes(`t(${fx(x.df, 2)}) = ${fx(x.statistic, 3)}`), o.details);
    assert.ok(o.details.includes(`Treated minus Control (g)\n${fx(x.difference, 3)}, 95% CI ${fx(x['ci.0'], 3)} to ${fx(x['ci.1'], 3)}`), o.details);
    assert.ok(o.report.includes("Weight was analysed with Yuen's test of trimmed means in Tally"), o.report);
    assert.ok(o.report.includes(line), o.report);
    assert.ok(o.word.includes("Weight was analysed with Yuen's test of trimmed means in Tally") && o.word.includes('The 20% trimmed mean of weight was lower in the Treated group than in the Control group ('), 'the Word file has the Methods and Results sentences');
  } finally { await b.close(); }
});

test('2.11 Kolmogorov-Smirnov: D = 0.750 and the exact P = 8/35; with ties the P is an upper bound, on the page and in the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, 'kstwo', 'kstwo', 'kstwo');
    assert.ok(o.after.includes(`The distribution of weight did not differ significantly between the Control and Treated groups (Kolmogorov-Smirnov D = 0.750, ${pTwo(8 / 35)}).`), o.after);
    assert.match(o.after, /Control\t4\t2\.5\nTreated\t4\t5\.5/);
    assert.ok(!/upper bound/.test(o.after), 'no tie line without ties');
    assert.ok(o.details.includes('Two-sample Kolmogorov-Smirnov test, two-sided') && o.details.includes('D = 0.7500') && o.details.includes('P value\n0.2286') && o.details.includes('Method\nexact'), o.details);
    assert.ok(o.report.includes('Weight was analysed with the Kolmogorov-Smirnov test in Tally') && o.report.includes(`D = 0.750, ${pTwo(8 / 35)}`), o.report);
    const t = await viaList(b, 'kstwo', 'ksTies', 'kstwo-ties'), tie = 'Some values are in both groups, so this P is an upper bound; allowing for the ties it would be no larger.';
    assert.ok(t.after.includes(tie), t.after); assert.ok(t.report.includes(tie), t.report); assert.ok(t.si.includes('Ties\t' + tie) || t.si.includes('Ties\n' + tie), t.si);
  } finally { await b.close(); }
});

test('2.12 Moses: control first, the span of its ranks in plain words, trimmed and untrimmed P; ties said on the page and in the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, 'moses', 'moses', 'moses'), x = REF.moses.expect;
    assert.ok(o.after.includes(`The values of weight in Treated did not reach significantly further out at both ends than in Control (Moses test: the ranks of Control spanned ${x.spanTrimmed} places after cutting ${x.trim} from each end, ${pTwo(x.pTrimmed)}, one-sided).`), o.after);
    assert.ok(o.details.includes(`Trimmed span\n${x.spanTrimmed}, ${x.trim} cut from each end; ${pTwo(x.pTrimmed)}`) && o.details.includes(`Untrimmed span\n${x.span}; ${pTwo(x.p)}`), o.details);
    assert.ok(o.report.includes("Weight was analysed with Moses' test of extreme reactions in Tally"), o.report);
    const t = await viaList(b, 'moses', 'mosesTies', 'moses-ties'), tie = 'Some values are in both groups; the P depends on how the tied values are ordered, so it is approximate.';
    assert.ok(t.after.includes(tie), t.after); assert.ok(t.report.includes(tie), t.report);
  } finally { await b.close(); }
});

test('2.12 Wald-Wolfowitz: how mixed the groups are in plain words, with runs, expected runs and the exact P; with ties the P for the larger count, in the Report too', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, 'wald_wolfowitz', 'wald_wolfowitz', 'wald_wolfowitz'), x = REF.wald_wolfowitz.expect;
    assert.ok(o.after.includes(`In order of value, the values of weight in Control and Treated did not differ significantly from a random mixture (Wald-Wolfowitz runs test: ${x.fewest} runs, 6.5 expected; ${pTwo(x.pMost)}, one-sided).`), o.after);
    assert.ok(o.details.includes('Wald-Wolfowitz runs test, one-sided') && o.details.includes(`P value\n${x.pMost.toFixed(4)}`), o.details);
    assert.ok(o.report.includes('Weight was analysed with the Wald-Wolfowitz runs test in Tally'), o.report);
    const t = await viaList(b, 'wald_wolfowitz', 'wwTies', 'wald_wolfowitz-ties'), y = REF.wwTies.expect;
    const tie = `${y.fewest} to ${y.most} runs, depending on the order of tied values, with 7.5 expected; ${pTwo(y.pMost)} for ${y.most} runs, the larger P, one-sided`;
    assert.ok(t.after.includes(tie), t.after); assert.ok(t.report.includes(tie), t.report);
  } finally { await b.close(); }
});

test('2.7 and 2.8: the rank analysis beside Welch\'s t-test (its P in the extra checks, its Hodges-Lehmann shift in the record) and the shift with its interval as the Mann-Whitney result, as R wilcox.test', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.hl.expect, iv = `95% CI ${fx(x.ci[0], 1)} to ${fx(x.ci[1], 1)}`;
    const w = await openResult(b, sheet('welch', 'hl'), { height: 768 });
    assert.deepEqual(w.errors, []);
    const e = w.result.robustness.find(q => q.test === 'mannwhitney').result.effect;
    near(e.ci[0], x.ci[0], 2e-4, 'beside Welch lower'); near(e.ci[1], x.ci[1], 2e-4, 'beside Welch upper');
    assert.match(flat(w.details), /Extra checks, not planned in advance\nCheck\tP\nMann-Whitney test\t0\.11/);
    for (const n of Object.values(NAMES)) assert.ok(flat(w.pick).split('Tests that do not apply')[0].includes(n), n + ' can run on two groups');
    const m = await openResult(b, sheet('mannwhitney', 'hl'), { height: 768, shot: SHOTS ? path.join(SHOTS, 'mannwhitney-hl.png') : '' });
    assert.deepEqual(m.errors, []);
    assert.match(flat(m.after), new RegExp(`\\(medians, (?:Treated|Control) [\\d.]+ g, (?:Treated|Control) [\\d.]+ g; Hodges-Lehmann estimate of the difference, Treated minus Control: ${fx(e.estimate, 1).replace(/[.+-]/g, "\\$&")} g, ${iv.replace(/[.+()-]/g, "\\$&")}; P = 0\\.11\\)`), m.after);
  } finally { await b.close(); }
});

async function bar(b, wide = false) {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.getByRole('button', { name: 'New Analysis' }).click();
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  const C = [4.1, 3.9, 4.4, 4.0, 4.6, 4.2], T = [5.2, 5.8, 6.1, 5.5, 5.9, 6.3];
  /* wide: one column for each condition, side by side, which a paired test can read */
  await p.evaluate(t => window.Grid.paste(t), (wide ? ['Before\tAfter', ...C.map((v, i) => v + '\t' + T[i])] : ['Group\tWeight', ...C.map(v => 'Control\t' + v), ...T.map(v => 'Treated\t' + v)]).join('\n'));
  return { p, errors };
}
const pane = p => p.evaluate(() => document.getElementById('qpane').innerText).then(flat);

test('the test bar: Compare 2 groups lists the four tests, and Yuen\'s test runs in the pane beside Tally\'s choice', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await bar(b);
    await p.click('.tq-fam[data-fam="two"]');
    const items = await p.evaluate(() => [...document.querySelectorAll('[role=menuitem]')].map(x => x.textContent));
    assert.deepEqual(items.slice(-4), Object.values(NAMES));
    await p.getByRole('menuitem', { name: NAMES.yuen, exact: true }).click();
    await p.waitForFunction(() => /20% trimmed mean of weight/.test(document.getElementById('qpane').innerText), null, { timeout: 20000 });
    const r = await p.evaluate(() => window.TallyProjects.project().result.primary.result), t = await pane(p);
    assert.ok(t.includes("Tally would have chosen Welch's t-test."), t);
    assert.ok(t.includes(`(trimmed mean difference, Treated minus Control: ${r.difference.toFixed(1)}, 95% CI ${r.ci[0].toFixed(1)} to ${r.ci[1].toFixed(1)}; t(${r.df.toFixed(2)}) = ${r.statistic.toFixed(2)}, P < 0.001)`), t);
    await shot(p, 'yuen-test-bar');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the test bar: Paired swaps each of the four for its paired test (Yuen to the paired t-test, the three rank tests to the signed-rank test), never an unpaired test on paired data', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    for (const [id, to, toName] of [['yuen', 'pairedt', 'Paired t-test'], ['kstwo', 'wilcoxon', 'Wilcoxon signed-rank test'], ['moses', 'wilcoxon', 'Wilcoxon signed-rank test'], ['wald_wolfowitz', 'wilcoxon', 'Wilcoxon signed-rank test']]) {
      const { p, errors } = await bar(b, true);
      await p.click('.tq-fam[data-fam="two"]');
      await p.getByRole('menuitem', { name: NAMES[id], exact: true }).click();
      await p.waitForFunction(n => document.querySelector('#qpane').innerText.startsWith(n), NAMES[id], { timeout: 20000 });
      await p.click('#qpane .qp-seg[aria-label="Independent or paired"] button:text-is("Paired")');
      await p.waitForFunction(n => document.querySelector('#qpane').innerText.startsWith(n), toName, { timeout: 20000 });
      assert.equal(await p.getAttribute('#qpane .qp-seg[aria-label="Independent or paired"] button:text-is("Paired")', 'aria-pressed'), 'true', id + ': Paired stays chosen');
      await p.waitForFunction(t => ((window.TallyProjects.project().result || {}).primary || {}).test === t, to, { timeout: 20000 });
      if (id === 'yuen') await shot(p, 'yuen-paired-switch');
      assert.deepEqual(errors, []);
      await p.close();
    }
  } finally { await b.close(); }
});
