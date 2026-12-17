// Job stats-switch (fix round, 3 Dec 2026), in the built page. Faults 4, 5 and 1 of docs/jobs/trial-walk/FAULTS.md:
//   4  a quick analysis (data pasted and labelled, no plan from the questions): every test that fits the data can be
//      switched to; a test that cannot run says what it needs and what the user has (Daniel, 24 Nov 2026)
//   5  the rows under "Tests that do not apply" are laid out like the rows above them
//   1  a sheet with one column for each group (unpaired, wide) is read
// Part "what exists" (step 0, Checking work 12) was written and run before any fix; it holds the behaviour the fixes keep.
// Every statistic is matched against tests/stats-switch-refs.json (SciPy; made after the engine's own answers were saved
// and pushed, Checking work 14: docs/jobs/stats-switch/engine-answers.json).
// Run from tally/: node build.mjs && node --test tests/stats-switch-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, PAGE, SHEETS, openResult, text } from './browse-helpers.mjs';
import { load } from '../engine/results/index.mjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const ORDER = createRequire(import.meta.url)('../source/web/test-list.js').ORDER;   /* every test on the list, once: the count follows the list (Daniel, 10 Dec 2026: yes to the count edit) */

const REF = JSON.parse(fs.readFileSync(new URL('./stats-switch-refs.json', import.meta.url))).answers;   /* SciPy 1.18.1 (tests/stats-switch-refs.py) */

const A = await load();
const VIEW = { width: 1366, height: 768 };   /* the size the trial walk found the faults at */
const longGroups = s => Object.entries(s.csv.trim().split('\n').slice(1).reduce((o, l) => { const c = l.split(','); (o[c[c.length - 2]] ||= []).push(Number(c[c.length - 1])); return o; }, {})).map(([name, values]) => ({ name, values }));
/* larvae in cages: one value for each cage, the mean of its larvae */
const cageMeans = s => { const by = {}; for (const l of s.csv.trim().split('\n').slice(1)) { const [, cage, diet, v] = l.split(','); ((by[diet] ||= {})[cage] ||= []).push(Number(v)); }
  return Object.entries(by).map(([name, cages]) => ({ name, values: Object.values(cages).map(vs => vs.reduce((a, b) => a + b, 0) / vs.length) })); };
/* a row whose test has a one-page sheet (source/web/one-pagers/index.json) has the (i) symbol to its right; a row without one has none (the five checks of the data, job stats-g1-s2) */
const SHEETED = new Set(JSON.parse(fs.readFileSync(new URL('../source/web/one-pagers/index.json', import.meta.url), 'utf8')).map(x => x.test));
const symbolOk = r => { if (SHEETED.has(r.name)) assert.ok(r.info !== null && r.info >= r.right - 1, r.name + ': the symbol is right of the row'); else assert.equal(r.info, null, r.name + ': no sheet, so no symbol'); };
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), what + ': ' + a + ' against ' + b);
const run = async (p, name) => { await p.locator('#result .trow', { hasText: name }).first().click(); await p.click('#result .btn.primary'); await p.waitForSelector('#result .rcols', { timeout: 30000 }); return p.evaluate(() => TallyProjects.project().result.primary); };
const rowsOf = p => p.evaluate(() => [...document.querySelectorAll('#result .trow')].map(r => { const b = r.getBoundingClientRect(), i = r.nextElementSibling;
  return { name: r.querySelector('.tn').textContent, na: r.classList.contains('na'), why: (r.querySelector('.tl') || {}).textContent || '', good: r.querySelector('.tg.good').getBoundingClientRect().width, not: r.querySelector('.tg.not').getBoundingClientRect().width,
    h: b.height, right: b.right, info: i && i.classList.contains('opi') ? i.getBoundingClientRect().left : null }; }));

/* ---- what exists (step 0) ---- */

test('exists: with a plan from the questions, the rows of the tests that can run have three columns, the symbol to their right', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.plants, { id: 'welch' }, VIEW);
    await p.waitForSelector('#result .tests');
    const R = (await rowsOf(p)).filter(r => !r.na);
    assert.deepEqual(R.map(r => r.name), ["Welch's t-test", "Student's t-test", "Welch's t-test on log values", 'Mann-Whitney test', "Yuen's test of trimmed means", 'Kolmogorov-Smirnov test', "Moses' test of extreme reactions", 'Wald-Wolfowitz runs test', 'Brunner-Munzel test', 'Bartlett-Box F test of equal variances']);   /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */  
    for (const r of R) { assert.ok(r.good > 200 && r.not > 200, r.name + ': ' + r.good + ', ' + r.not); assert.ok(r.h < 120, r.name + ' is ' + r.h + ' px tall'); symbolOk(r); }
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('exists: before and after in two columns (a paired wide sheet) runs the paired t-test on six plants, the engine\'s own numbers', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.paired, { id: 'pairedt' }, VIEW);
    await p.waitForSelector('#result .tests');
    assert.equal(await p.locator('#result .tests > .trow .tn').first().textContent(), 'Paired t-test');
    const pr = await run(p, 'Paired t-test');
    assert.equal(pr.test, 'pairedt'); assert.equal(pr.result.test.df, 5, 'six plants, each measured twice');
    const rows = SHEETS.paired.csv.trim().split('\n').slice(1).map(l => l.split(','));
    const ref = await A.pairedt([{ name: 'Before', values: rows.map(r => Number(r[1])) }, { name: 'After', values: rows.map(r => Number(r[2])) }]);
    near(pr.result.test.p, ref.test.p, 'P');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('exists: larvae in cages: the cage is what is counted (4 and 4, never 12 and 12), on the list and in the result', async () => {
  const b = await chromium.launch();
  try {
    const p = await openResult(b, SHEETS.nested, { id: 'welch' }, VIEW);
    await p.waitForSelector('#result .tests');
    assert.match(await text(p), /Cage: how many per group\s+Values\s+Left out or died\s+Diet, Weight \(g\)\s+Chow, High-fat\s+4 and 4/);
    const pr = await run(p, "Welch's t-test");
    assert.deepEqual(pr.result.groups.map(g => g.n), [4, 4]); assert.deepEqual([pr.result.units.n, pr.result.units.rows, pr.result.units.averaged], [8, 24, true]);
    const ref = await A.welch(cageMeans(SHEETS.nested));
    near(pr.result.test.p, ref.test.p, 'P'); near(pr.result.test.df, ref.test.df, 'df');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

/* a quick analysis: the sheet opened and labelled, no plan from the questions (what the trial walk's Tally Stats route leaves) */
async function openQuick(browser, csv, labels, { finished = false } = {}) {
  const p = await browser.newPage({ viewport: VIEW }), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept()); p.errors = errors;
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(([l, fin]) => { const t = TallyApp.table(); t.meta.labels = l; TallyApp.changed(); TallyProjects.save();
    if (fin) { const Q = window.TallyQuestions, was = Q.finished; Q.finished = id => (id === TallyProjects.project().id ? true : was(id)); }   /* the label questions were answered to the end */
    TallyApp.show('result'); }, [labels, finished]);
  return p;
}
const LONG_LABELS = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'cm' }] };   /* as the walk's label questions leave them */

test('exists: a quick analysis of two groups in rows offers Welch\'s t-test as Tally\'s choice and runs it, the engine\'s own numbers', async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, SHEETS.plants.csv, LONG_LABELS);
    await p.waitForSelector('#result .tests');
    assert.equal(await p.locator('#result .tests > .trow .tn').first().textContent(), "Welch's t-test");
    assert.equal(await p.locator('#result .tests > .trow em').first().textContent(), "Tally's choice");
    const pr = await run(p, "Welch's t-test"), ref = await A.welch(longGroups(SHEETS.plants));
    assert.deepEqual(pr.result.groups.map(g => g.n), [5, 5]);
    near(pr.result.test.p, ref.test.p, 'P'); near(pr.result.test.value, ref.test.value, 't');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

/* ---- the faults (each test failed before its fix) ---- */

const again = async p => { await p.click('#result .lnk >> text="Run again"'); await p.waitForSelector('#result .tests'); };
const openNa = async p => { if (await p.locator('#result .tgl[aria-expanded=false]').count()) await p.click('#result .tgl'); };
/* a result of the page against the stored reference: the test, its degrees of freedom, P, the effect and its interval, and n */
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), what + ': Tally ' + a + ', reference ' + b);
function matches(pr, ref, id, n) {
  const r = pr.result, x = ref[id];
  assert.equal(pr.test, id); assert.deepEqual(r.groups.map(g => g.n), n, id + ': n of each group');
  close(r.test.p, x.p, id + ' P');
  if (id === 'mannwhitney') { close(r.test.value, x.U_second, id + ' U'); close(r.effect.estimate, x.shift, id + ' shift'); close(r.effect.ci[0], x.ci[0], id + ' CI low'); close(r.effect.ci[1], x.ci[1], id + ' CI high'); return; }
  if (x.t !== undefined) { close(r.test.value, x.t, id + ' t'); close(r.test.df, x.df, id + ' df'); const e = id === 'logwelch' ? x.ratio : x.difference; close(r.effect.estimate, e, id + ' effect'); close(r.effect.ci[0], x.ci[0], id + ' CI low'); close(r.effect.ci[1], x.ci[1], id + ' CI high'); return; }
  if (x.F !== undefined) { close(r.test.value, x.F, id + ' F'); const df = Array.isArray(r.test.df) ? r.test.df : String(r.test.df).split(',').map(Number).concat(r.test.df2 === undefined ? [] : [r.test.df2]); close(df[0], x.df[0], id + ' df1'); close(df[1], x.df[1], id + ' df2'); return; }
  close(r.test.value, x.H, id + ' H'); close(Number(r.test.df), x.df, id + ' df');
}
const NAMES = { welch: "Welch's t-test", student: "Student's t-test", mannwhitney: 'Mann-Whitney test', logwelch: "Welch's t-test on log values", welchanova: "Welch's ANOVA", anova: 'One-way ANOVA', kruskal: 'Kruskal-Wallis test', bartlett_box: 'Bartlett-Box F test of equal variances',
  /* +4 two-sample tests, job stats-g2-s1, 10 Dec 2026 */ yuen: "Yuen's test of trimmed means", kstwo: 'Kolmogorov-Smirnov test', moses: "Moses' test of extreme reactions", wald_wolfowitz: 'Wald-Wolfowitz runs test',
  /* +5 tests of job stats-g2-s2, 10 Dec 2026: brunnermunzel, zknown, nestedt, nestedanova, fromsummary */ brunnermunzel: 'Brunner-Munzel test' };
/* every listed test is picked and run in turn; each must be one that can run, and give the reference's numbers */
async function runEach(p, ids, ref, n) {
  for (const id of ids) {
    const R = await rowsOf(p), row = R.find(r => r.name === NAMES[id]);
    assert.ok(row && !row.na, NAMES[id] + ' is not among the tests that can run: "' + (row ? row.why : 'not listed') + '"');
    matches(await run(p, new RegExp('^' + NAMES[id].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?! on log)')), ref, id, n);
    await again(p);
  }
}
/* no test that cannot run hides its reason behind a line that says nothing of the data */
const plainReasons = R => { for (const r of R.filter(x => x.na)) { assert.match(r.why, /^(Needs|The way your data are labelled)[^{}_]*\.$/, r.name + ': "' + r.why + '"'); assert.doesNotMatch(r.why, /undefined|NaN/, r.name); } };

test('fault 4: a quick analysis of two groups: Student\'s t-test, the test on log values and the Mann-Whitney test can be switched to, and give SciPy\'s numbers', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, SHEETS.plants.csv, LONG_LABELS);
    await p.waitForSelector('#result .tests'); await openNa(p);
    const R = await rowsOf(p);
    assert.equal(R.length, ORDER.length);   /* 64 with the five checks of job stats-g1-s2 (9 Dec 2026) */   /* +5 strata tests and icluster, job allow-for */ /* six crossover tests and splitsex wired by job dead-ends (Daniel, 5 Dec 2026: "cannot run it yet - do this") */   /* six engine models wired by job dead-ends (Daniel, 5 Dec 2026: "do this") */ /* +4 survival extras: coxinteraction, vialfrailty, clusteredcat, catslope (Daniel, 5 Dec 2026: "do this") */
    assert.deepEqual(R.filter(r => !r.na).map(r => r.name), [NAMES.welch, NAMES.student, NAMES.logwelch, NAMES.mannwhitney, NAMES.yuen, NAMES.kstwo, NAMES.moses, NAMES.wald_wolfowitz, NAMES.brunnermunzel, NAMES.bartlett_box]);
    assert.equal(await p.locator('#result h3.tier').textContent(), 'Other tests that can run');
    plainReasons(R);
    const by = Object.fromEntries(R.map(r => [r.name, r.why]));
    assert.equal(by["Welch's ANOVA"], 'Needs 3 or more groups, you have 2.');
    await runEach(p, ['student', 'mannwhitney', 'logwelch', 'welch'], REF.plants, [5, 5]);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('fault 4, nested data: larvae in cages, quick analysis: a test switched to counts cages (4 and 4), with SciPy\'s numbers on the cage means; no test is ever run on the 24 larvae', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, SHEETS.nested.csv, SHEETS.nested.labels);
    await p.waitForSelector('#result .tests');
    assert.match(await text(p), /Cage: how many per group[\s\S]*4 and 4/);
    await runEach(p, ['mannwhitney', 'welch', 'student'], REF.cageMeans, [4, 4]);
    /* Student's t-test now runs on the cage means (n = cages): check changed on Daniel's words, 3 Dec 2026, Q242 ("what's best practice"; tally/docs/design/raw/2026-12-03-daniel-q242-best-practice-q241-every-test-session_01UZiJV95WmPjNxFguchFHTS.txt). */
    const u = (await run(p, /^Mann-Whitney test/)).result.units;
    assert.deepEqual([u.n, u.rows, u.averaged], [8, 24, true], '24 larvae are 8 cages');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

/* the same data offer the same tests whatever the layout (job stats-g1-s2, 10 Dec 2026): one column for each group is read as groups, so Bartlett-Box F runs and Distribution fit, a test of one group, does not */
test('the same two groups, one column for each or in rows, offer the same tests; Distribution fit needs one group on both', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const got = [];
    for (const [csv, labels] of [[SHEETS.plants.csv, LONG_LABELS], [wideCsv(longGroups(SHEETS.plants)), wideUnpaired(2)]]) {
      const p = await openQuick(b, csv, labels, { finished: true });
      await p.waitForSelector('#result .tests', { timeout: 10000 }); await openNa(p);
      const R = await rowsOf(p);
      got.push({ can: R.filter(r => !r.na).map(r => r.name), why: R.find(r => r.name === 'Distribution fit').why });
      await p.close();
    }
    assert.deepEqual(got[1].can, got[0].can);
    assert.ok(got[0].can.includes(NAMES.bartlett_box) && !got[0].can.includes('Distribution fit'));
    assert.equal(got[0].why, 'Needs one group, and your datasheet has 2 groups.');
    assert.equal(got[1].why, got[0].why);
  } finally { await b.close(); }
});

/* Bartlett-Box F run on one column for each group (5 and 6 values) equals the run on the same data in rows; the page names the measurement, not a group; a paired sheet is refused (review of 10 Dec 2026) */
const BB = [{ name: 'Control (cm)', values: [10.1, 11.2, 9.8, 10.9, 10.4] }, { name: 'Fertiliser (cm)', values: [12.5, 13.1, 12.2, 13.8, 12.9, 15.3] }];
test('Bartlett-Box F on a sheet with one column for each group gives the numbers of the same data in rows', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const longCsv = ['Plant,Group,Height (cm)'].concat(BB.flatMap((g, i) => g.values.map((v, k) => (i * 10 + k + 1) + ',' + g.name.replace(' (cm)', '') + ',' + v))).join('\n');
    const out = [];
    for (const [csv, labels] of [[longCsv, LONG_LABELS], [wideCsv(BB), wideUnpaired(2)]]) {
      const p = await openQuick(b, csv, labels, { finished: true });
      await p.waitForSelector('#result .tests', { timeout: 10000 });
      const pr = await run(p, 'Bartlett-Box'); const body = await text(p);
      await p.evaluate(() => TallyApp.show('report')); await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 }).catch(() => {});
      out.push({ pr, body, rep: await p.evaluate(() => (document.querySelector('#report') || {}).innerText || ''), err: p.errors });
      await p.close();
    }
    const [L, W] = out, num = o => Object.entries(o).filter(([, v]) => typeof v === 'number');
    assert.ok(num(L.pr.result).length >= 3, JSON.stringify(L.pr.result));
    for (const [k, v] of num(L.pr.result)) assert.ok(Math.abs(W.pr.result[k] - v) <= 1e-12 * Math.max(1, Math.abs(v)), k + ': ' + W.pr.result[k] + ' against ' + v);
    assert.deepEqual(W.pr.result.n, L.pr.result.n);
    assert.match(W.body, /The variance of measurement (differed|did not differ significantly)/);
    assert.doesNotMatch(W.body, /variance of (Control|Fertiliser)/);
    assert.match(W.body, /Measurement \(cm\) of each|Measurement of each/);
    /* the group names are the column names without the unit, as the long layout's group values are; the Methods never say "Measurement was measured" */
    assert.match(W.rep, /in 2 groups \(Control and Fertiliser\)/);
    assert.doesNotMatch(W.rep, /\(cm\)\)|Control \(cm\)|Measurement was measured/);
    assert.match(W.rep, /One measurement was taken on each/);
  } finally { await b.close(); }
});
test('Bartlett-Box F on one column for each group, when the sheet does not say whether the columns are paired, asks the user', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, wideCsv(BB), wideLabels(2), { finished: true });
    await p.waitForSelector('#result .tests', { timeout: 10000 }); await openNa(p);
    const r = (await rowsOf(p)).find(x => /Bartlett/.test(x.name));
    assert.ok(r.na); assert.match(r.why, /^Tell Tally whether the columns hold different .* or the same .* measured more than once\.$/);
    await p.close();
  } finally { await b.close(); }
});
test('Bartlett-Box F is refused on a paired sheet with one column for each condition', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, wideCsv(BB.map(g => ({ name: g.name, values: g.values.slice(0, 5) }))), Object.assign(wideLabels(2), { sheet: { layout: 'wide', differs: 'given', paired: true, together: false } }), { finished: true });
    await p.waitForSelector('#result .tests', { timeout: 10000 }); await openNa(p);
    assert.ok((await rowsOf(p)).find(r => /Bartlett/.test(r.name)).na);
    await p.close();
  } finally { await b.close(); }
});

test('fault 4: three groups, quick analysis: one-way ANOVA and the Kruskal-Wallis test can be switched to; a test of two groups says how many it needs and how many there are', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, SHEETS.three.csv, LONG_LABELS);
    await p.waitForSelector('#result .tests'); await openNa(p);
    const R = await rowsOf(p); plainReasons(R);
    assert.equal(R[0].name, NAMES.welchanova);
    assert.equal(R.find(r => r.name === NAMES.student).why, 'Needs 2 groups, you have 3.');
    await runEach(p, ['anova', 'kruskal', 'welchanova'], REF.three, [5, 5, 5]);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('fault 5: the rows under "Tests that do not apply" are laid out like the rows above them', async () => {
  const b = await chromium.launch();
  try {
    for (const open of [() => openResult(b, SHEETS.plants, { id: 'welch' }, VIEW), () => openQuick(b, SHEETS.plants.csv, LONG_LABELS)]) {
      const p = await open();
      await p.waitForSelector('#result .tests'); await openNa(p);
      const R = await rowsOf(p), top = R[0];
      assert.ok(R.filter(r => r.na).length >= 29);
      for (const r of R.filter(x => x.na)) {
        assert.ok(Math.abs(r.good - top.good) < 2 && Math.abs(r.not - top.not) < 2, r.name + ': "Good for" is ' + Math.round(r.good) + ' px wide, ' + Math.round(top.good) + ' px in the first row');
        assert.ok(r.h < 190, r.name + ' is ' + Math.round(r.h) + ' px tall');   /* the longest name and reason take seven lines of the first column (the proportional-odds models, 184 px; job dead-ends, 5 Dec 2026); a squashed row was 281 px */
        symbolOk(r);
      }
      await p.close();
    }
  } finally { await b.close(); }
});

/* one column for each group, as most spreadsheets hold them; the labels are what the right panel's questions leave (trial walk, step 12) */
const wideCsv = groups => { const n = Math.max(...groups.map(g => g.values.length)); return [groups.map(g => g.name).join(','), ...Array.from({ length: n }, (_, i) => groups.map(g => (i < g.values.length ? g.values[i] : '')).join(','))].join('\n') + '\n'; };
const wideLabels = k => ({ sheet: { layout: 'wide', differs: 'given', differsAll: ['given'], together: false }, cols: Array.from({ length: k }, () => ({ role: 'measure' })) });
const wideUnpaired = k => { const l = wideLabels(k); l.sheet.paired = false; return l; };   /* the sheet says its columns are not paired: only then are they read as groups by Bartlett-Box F */
const UNEQUAL = [{ name: 'Control', values: [10.1, 11.2, 9.8, 10.9, 10.4, 11.0] }, { name: 'Fertiliser', values: [12.5, 13.1, 12.2, 13.8] }];

test('fault 1: one column for each group (two groups of five): the tests are offered, Welch\'s t-test first, and every test gives the numbers of the same data in rows', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, wideCsv(longGroups(SHEETS.plants)), wideUnpaired(2), { finished: true });
    await p.waitForSelector('#result .tests', { timeout: 10000 }); await openNa(p);
    assert.doesNotMatch(await text(p), /Mark a group column/);
    assert.match(await text(p), /Control, Fertiliser\s+5 and 5\s+Numbers\s+None/);
    const R = await rowsOf(p); plainReasons(R);
    assert.deepEqual(R.filter(r => !r.na).map(r => r.name), [NAMES.welch, NAMES.student, NAMES.logwelch, NAMES.mannwhitney, NAMES.yuen, NAMES.kstwo, NAMES.moses, NAMES.wald_wolfowitz, NAMES.brunnermunzel, NAMES.bartlett_box]);
    assert.equal(await p.locator('#result .tests > .trow em').first().textContent(), "Tally's choice");
    const by = Object.fromEntries(R.map(r => [r.name, r.why]));
    /* the two columns hold different ones: nothing that needs the same ones measured again, or two measurements on each one, is offered */
    assert.equal(by['Paired t-test'], 'Needs each subject measured under 2 conditions, and your groups hold different subjects.');
    assert.equal(by['Friedman test'], 'Needs each subject measured under 3 or more conditions, and your groups hold different subjects.');
    for (const n of ["Pearson's correlation", "Spearman's rank correlation", 'Bland-Altman limits of agreement']) assert.equal(by[n], 'Needs 2 measurements on each subject, and your columns hold different subjects.', n);
    await runEach(p, ['welch', 'student', 'mannwhitney', 'logwelch'], REF.plants, [5, 5]);
    /* the report is written for it too */
    await run(p, /^Welch's t-test(?! on log)/);
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    assert.match(await text(p, '#report'), /Welch's t-test/);
    /* the report counts the filled cells, ten plants, never the five rows */
    await p.click('#report >> text="Supplementary information"').catch(() => {});
    await p.waitForFunction(() => /Missing values/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    assert.match(await text(p, '#report'), /2 groups, 5 units each/); assert.match(await text(p, '#report'), /all 10 units have a value, and all were used/);
    assert.doesNotMatch(await text(p, '#report'), /undefined|NaN|\{[a-z_]+\}/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('fault 1: a shorter column is a smaller group (6 and 4), never missing values; three columns are three groups', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    let p = await openQuick(b, wideCsv(UNEQUAL), wideUnpaired(2), { finished: true });
    await p.waitForSelector('#result .tests', { timeout: 10000 });
    assert.match(await text(p), /Control, Fertiliser\s+6 and 4\s+Numbers\s+None/);
    await runEach(p, ['welch', 'student', 'mannwhitney'], REF.unequal, [6, 4]);
    /* the report counts ten plants, six and four (reviewer, 3 Dec 2026) */
    await run(p, /^Welch's t-test(?! on log)/);
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    await p.click('#report >> text="Supplementary information"').catch(() => {});
    await p.waitForFunction(() => /Missing values/.test(document.querySelector('#report').innerText), null, { timeout: 20000 });
    const rep = await text(p, '#report');
    assert.match(rep, /all 10 units have a value, and all were used/); assert.match(rep, /2 groups, (6 and 4 units|4 to 6 units|6 units and 4 units)/, (rep.match(/Groups and unit[\s\S]{0,120}/) || [''])[0]);
    await p.close();
    p = await openQuick(b, wideCsv(longGroups(SHEETS.three)), wideUnpaired(3), { finished: true });
    await p.waitForSelector('#result .tests', { timeout: 10000 }); await openNa(p);
    assert.equal((await rowsOf(p)).find(r => r.name === NAMES.welch).why, 'Needs 2 groups, you have 3.');
    await runEach(p, ['welchanova', 'anova', 'kruskal'], REF.three, [5, 5, 5]);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('fault 1, units: one column for each group whose labels say some shared a holder: no result, the reason in words (the sheet cannot say which shared)', async () => {
  const b = await chromium.launch();
  try {
    const L = wideLabels(2); L.sheet.together = true;
    const p = await openQuick(b, wideCsv(longGroups(SHEETS.plants)), L, { finished: true });
    await p.waitForSelector('#result .tests', { timeout: 10000 });
    await p.locator('#result .tests > .trow').first().click(); await p.click('#result .btn.primary');
    await p.waitForFunction(() => /Nothing was run/.test(document.querySelector('#result').innerText), null, { timeout: 10000 });
    assert.match(await text(p), /some shared a container, and the datasheet no longer says which/);
    assert.equal(await p.evaluate(() => TallyProjects.project().result || null), null, 'no result is kept');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

/* changed 8 Dec 2026 on Daniel's mandate ("we can't be restricting them through 40 lines of questioning"): the list is shown, but while the questions
   wait Tally names no test of its own (the columns may still be the same ones measured twice) */
test('fault 1: before the label questions are finished, a sheet with one column for each group shows every test but names no choice of Tally\'s', async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, wideCsv(longGroups(SHEETS.plants)), wideLabels(2));
    await p.waitForSelector('#result .trow', { timeout: 10000 });
    assert.ok(await p.locator('#result .trow').count() > 0);
    assert.equal(await p.locator('#result .tests').filter({ hasText: "Tally's choice" }).count(), 0, "no test is Tally's choice yet");
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
