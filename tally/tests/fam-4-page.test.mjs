// The fam-4 result families in the built page (Tally.html), in Chromium (job fam-4, 29 Nov 2026): for Kaplan-Meier, Bland-Altman, Cohen's kappa,
// weighted kappa and the four-parameter logistic curve, a data set of tests/fam-4-cases.json is opened through the file input, labelled and
// planned, run with the Run test button, and its Result page, All the details, figure, Report and supplementary information are read: the
// numbers are R's (tests/fam-4-refs.json). For each test a second data set with missing values is run: the units left out are counted.
// With FAM4_SHOTS set to a folder, 1366 px pictures of each page are saved there.
// Run from tally/: node build.mjs && node --test tests/fam-4-page.test.mjs      (FAM4_SHOTS=/some/folder to keep the pictures)
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
// changed 6 Dec 2026 (job figure-words): the P after "P " may be "= 0.12" or, below 0.001, "< 0.001 (0.00074)" (Daniel 5 Dec 2026: "you can give the < 0.001 in the main and the actual number in brackets")

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const CASES = JSON.parse(fs.readFileSync(path.join(here, 'fam-4-cases.json'), 'utf8')), REFS = JSON.parse(fs.readFileSync(path.join(here, 'fam-4-refs.json'), 'utf8'));
const SHOTS = process.env.FAM4_SHOTS || '';
const NB = '\u00a0';
const num = (v, d) => { const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
const sig3 = v => String(Number(v.toPrecision(3))).replace('-', '−');
const ratio = v => (v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
const SUP_ = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const pReport = p => (p < 0.001 ? (p >= 1e-4 ? '< 0.001 [' + String(Number(p.toPrecision(2))) + ']' : '< 0.001') : '= ' + p.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''));
const quote = v => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
const csvOf = c => [c.cols.map(x => quote(x.name)).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => quote(x.cells[r])).join(','))).join('\n') + '\n';
const says = (text, s, what) => assert.ok(text.replace(/\s+/g, ' ').includes(s.replace(/\s+/g, ' ')), what + ' should hold "' + s + '": ' + text.replace(/\s+/g, ' ').slice(0, 700));
const decOf = cells => Math.max(0, ...cells.map(v => (/\.(\d+)$/.exec(v) || ['', ''])[1].length));

/* what each page must say of a case: [the Result page's sentences, All the details, the report, the supplementary information], from R's numbers */
/* plain words (job plain-words, 6 Dec 2026): the Result page gives each estimate with its CI and P; χ², t, z and the method's name are checked in All the details */
const EXPECT = {
  kaplanmeier(c, r) {
    const hr = ratio(r.hr) + ' (95% CI ' + ratio(r.hrLower) + ' to ' + ratio(r.hrUpper) + ')', chi = 'χ²(' + r.df + ') = ' + num(r.chisq, 2);
    return { result: ['; P ', '(hazard ratio ' + ratio(r.hr) + ', 95% CI ' + ratio(r.hrLower) + ' to ' + ratio(r.hrUpper) + ')', 'Number at risk'], details: ['Statistic ' + chi, r.groups[0] + ' ' + r.observed[0] + ' ' + num(r.expected[0], 2)],
      report: ['log-rank ' + chi + ', P ' + pReport(r.p), '(hazard ratio ' + ratio(r.hr) + ', 95% CI ' + ratio(r.hrLower) + ' to ' + ratio(r.hrUpper) + ')'], si: ['Hazard ratio, ' + r.groups[1] + ' against ' + r.groups[0] + ' ' + hr, c.cols[3].name], n: r.n.reduce((s, v) => s + v, 0) };
  },
  blandaltman(c, r) {
    const d = Math.min(4, Math.max(1, Math.max(decOf(c.cols[1].cells), decOf(c.cols[2].cells))) + 1), ci = v => '95%' + NB + 'CI ' + num(v[0], d) + ' to ' + num(v[1], d), bias = num(r.bias, d), lim = num(r.lower, d) + ' to ' + num(r.upper, d);
    return { result: [': ' + bias + ' ', ci(r.biasCi) + ', P = ', '95% limits of agreement: ' + lim, 'of the lower limit ' + ci(r.lowerCi).replace(/^95%.CI /, '') + ', of the upper ' + ci(r.upperCi).replace(/^95%.CI /, '')], details: ['Statistic t(' + r.df + ') = ' + num(r.t, 2), 'SD of the differences ' + num(r.sd, d)],
      report: [ci(r.biasCi) + ', t(' + r.df + ') = ' + num(r.t, 2) + ', P ' + pReport(r.p), '95% limits of agreement: ' + lim], si: ['Lower limit of agreement ' + num(r.lower, d), ci(r.lowerCi)], n: r.n };
  },
  kappa(c, r, id) {
    const k = 'κ' + NB + '=' + NB + num(r.kappa, 2) + ', 95%' + NB + 'CI ' + num(Math.max(-1, r.ci[0]), 2) + ' to ' + num(Math.min(1, r.ci[1]), 2) + '; z = ' + num(r.z, 2) + ', P ';
    return { result: [(id === 'wkappa' ? ' gave the same score to ' : ' agreed on ') + r.same + ' of ' + r.n + ' ', 'by chance (κ' + NB + '=' + NB + num(r.kappa, 2) + ', 95%' + NB + 'CI ' + num(Math.max(-1, r.ci[0]), 2) + ' to ' + num(Math.min(1, r.ci[1]), 2) + ', P '], details: ['Statistic z = ' + num(r.z, 2), 'Standard error ' + num(r.se, 3)],
      report: [k.replace('; z', ', z').replace(/, 95%/, ', 95%') + pReport(r.p)], si: [(id === 'wkappa' ? 'Weighted kappa (linear weights) ' : "Cohen's kappa ") + num(r.kappa, 3)], n: r.n };
  },
  wkappa(c, r) { return EXPECT.kappa(c, r, 'wkappa'); },
  fourpl(c, r) {
    const u = (/\(([^)]*)\)\s*$/.exec(c.cols[1].name) || ['', ''])[1], ec = sig3(r.ec50) + ' ' + u, ci = '95%' + NB + 'CI ' + sig3(r.ec50Ci[0]) + ' to ' + sig3(r.ec50Ci[1]) + ' ' + u;
    return { result: ['(EC50, the dose giving half of the full change: ' + ec + ', ' + ci + ')', 'Slope (b)'], details: ['EC50 ' + ec + ', ' + ci, 'Slope (b) ' + num(r.b, 2) + ' (SE ' + num(r.se.b, 2) + ')'],
      report: ['(EC50 ' + ec + ', ' + ci], si: ['EC50 ' + ec + ', ' + ci, 'Slope (b) ' + num(r.b, 2)], n: r.n };
  },
};

async function run(b, id, c, shots) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  const shot = async name => { if (shots) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, id + '-' + name + '.png'), fullPage: true }); } };
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: id + '.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  /* since PR 1208 (paste-in) an opened sheet asks which row holds the column names before anything else; the first row does (set-up only, as repeated-run-page.test.mjs) */
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  /* the labels the right panel gives, and each column's unit as its title row holds it (the brackets of the name) */
  await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: { layout: 'long', differs: 'what', together: false } };
    a.units.forEach((u, j) => { if (u) t.meta.cols[j].unit = u; }); TallyApp.changed();
    const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
    an.flow = { rows: [['Test', a.id]], choice: { id: a.id, name: TrialChoice.TEST_NAMES[a.id], factors: 'one', k: a.order.length || 1 } };
    TallyProjects.save(); TallyApp.show('plan'); }, { id, roles: c.roles, order: c.order || [], units: c.cols.map(x => (/\(([^)]*)\)\s*$/.exec(x.name) || ['', ''])[1]) });
  const plan = await p.evaluate(() => JSON.parse(JSON.stringify(TallyPlan.analysis(TallyProjects.project().plan.answers))));
  await p.evaluate(() => TallyApp.show('result'));
  const pick = await p.evaluate(() => document.querySelector('#result').innerText);
  await p.click('#result .trow');
  const conds = await p.evaluate(() => [...document.querySelectorAll('#result .conds li')].map(li => [li.className !== 'bad', li.textContent]));
  await p.click('#result .btn.primary');
  await p.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent, null, { timeout: 60000 });
  const alert = await p.evaluate(() => (document.querySelector('#result [role=alert]') || {}).textContent || '');
  if (alert) { await ctx.close(); return { alert, errors, plan, conds }; }
  await p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
  await shot('1-result');
  const out = await p.evaluate(() => ({ text: document.querySelector('#result .rtext').innerText, figure: document.querySelector('#result .rfig').innerText, svg: (document.querySelector('#result .rfig svg') || {}).outerHTML || '',
    page: document.querySelector('#result').innerText, left: (document.querySelector('#result [data-missing]') || {}).textContent || '', stored: JSON.parse(JSON.stringify(TallyProjects.project().result.handover.unit)) }));
  await p.click('#result details.alld summary');
  out.details = await p.evaluate(() => document.querySelector('#result details.alld').innerText);
  await p.evaluate(() => document.querySelector('#result details.alld').scrollIntoView());
  await shot('2-all-the-details');
  await p.click('#rail button:has-text("Report")');
  await p.waitForFunction(() => document.querySelector('#report .rp-report .svgbox svg') || document.querySelector('#report .qerr'), null, { timeout: 60000 });
  out.report = await p.evaluate(() => document.querySelector('#report').innerText); out.reportFigure = await p.evaluate(() => !!document.querySelector('#report .rp-report .svgbox svg'));
  await shot('3-report');
  await p.click('#report [role=tab]:has-text("Supplementary information")');
  await p.waitForFunction(() => document.querySelector('#report .sicols2') || document.querySelector('#report .qerr'), null, { timeout: 60000 });
  out.si = await p.evaluate(() => document.querySelector('#report').innerText);
  await shot('4-supplementary-information');
  /* the A4 page and the Word file of the report */
  await p.click('#report [role=tab]:has-text("Report")');
  await p.waitForSelector('#report .rp-report', { timeout: 60000 });
  await p.click('#report button:has-text("Export")');
  await p.waitForSelector('#report .a4page.on .svgbox svg', { timeout: 60000 });
  await shot('5-report-a4');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#report button:has-text("Word (.docx)")')]);
  out.word = [dl.suggestedFilename(), fs.readFileSync(await dl.path()).subarray(0, 2).toString()];
  await ctx.close();
  return Object.assign(out, { errors, plan, conds, pick, alert });
}

for (const id of ['kaplanmeier', 'blandaltman', 'kappa', 'wkappa', 'fourpl']) {
  test(id + ': planned, run from the Result page, and written in the report, with R\'s numbers; then a data set with missing values', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
    const b = await chromium.launch();
    try {
      const c = CASES[id][0], ref = REFS[id][0], want = EXPECT[id](c, ref, id), r = await run(b, id, c, !!SHOTS);
      assert.equal(r.alert, '', 'the test runs'); assert.deepEqual(r.errors, []);
      assert.equal(r.plan.canRun, true, 'the plan can run it'); assert.equal(r.plan.lines.includes('This trial version of Tally cannot run this test yet'), false);
      assert.ok(r.conds.length >= 3 && r.conds.every(q => q[0]), 'every condition of the chosen test is met: ' + JSON.stringify(r.conds));
      for (const s of want.result) says(r.page, s, id + ' Result page');
      for (const s of want.details) says(r.details, s, id + ' All the details');
      for (const s of want.report) says(r.report, s, id + ' report');
      for (const s of want.si) says(r.si, s, id + ' supplementary information');
      assert.match(r.svg, /^<svg/); says(r.figure, 'Figure 1.', id + ' figure'); assert.equal(r.reportFigure, true, 'the report has Figure 1');
      assert.equal(r.left, '', 'no unit is left out'); assert.equal(r.stored.n, want.n);
      assert.match(r.word[0], /Report\.docx$/); assert.equal(r.word[1], 'PK');
      assert.doesNotMatch(r.page + r.details + r.report + r.si, /\u2014|undefined|NaN|cannot run/);
      /* the data set with missing values: the units left out whole are counted on the Result page and in the report */
      const i = CASES[id].findIndex((_, k) => REFS[id][k].left > 0), m = await run(b, id, CASES[id][i], false), mr = REFS[id][i], mw = EXPECT[id](CASES[id][i], mr, id);
      assert.equal(m.alert, '', 'the test runs with missing values'); assert.deepEqual(m.errors, []);
      assert.match(m.left, new RegExp('^' + mr.left + ' subjects left out: a value is missing'));
      assert.equal(m.stored.n, mw.n); assert.equal(m.stored.leftMissing, mr.left);
      for (const s of mw.result) says(m.page, s, id + ' Result page, missing values');
      for (const s of mw.report) says(m.report, s, id + ' report, missing values');
      says(m.si, 'Missing values ' + mr.left + ' units were left out because', id + ' supplementary information, missing values');
    } finally { await b.close(); }
  });
}
