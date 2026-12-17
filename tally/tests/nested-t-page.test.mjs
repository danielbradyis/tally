// Job nested-t (3 Dec 2026), in the built page: on larvae in cages a quick analysis lists Student's t-test and one-way
// ANOVA, and each runs on the cage means with n = the number of cages (docs/jobs/stats-switch/REVIEW.md item 1: before
// this job Run test answered "the values of each unit could not be averaged"). Each test here failed before the fix.
// References: Student's t on tests/browse-helpers.mjs SHEETS.nested is tests/stats-switch-refs.json cageMeans.student
// (SciPy, stored 3 Dec 2026); the others are R's (tests/nested-t-refs.R -> tests/nested-t-refs.json), made after the
// engine's answers were saved and pushed (docs/jobs/nested-t/engine-answers.json).
// Run from tally/: node build.mjs && node --test tests/nested-t-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium, PAGE, SHEETS } from './browse-helpers.mjs';

const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const SCIPY = read('./stats-switch-refs.json').answers.cageMeans;
const R = fs.existsSync(new URL('./nested-t-refs.json', import.meta.url)) ? read('./nested-t-refs.json') : null;
const csvOf = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const LABELS = { sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' }, cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure' }] };
const VIEW = { width: 1366, height: 768 };
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), what + ': Tally ' + a + ', reference ' + b);
/* the cage means by hand, from the rows of a sheet Larva, Cage, Diet, value */
function cageMeans(csv) {
  const by = new Map();
  for (const l of csv.trim().split('\n').slice(1)) { const [, cage, diet, v] = l.split(','); if (!by.has(diet)) by.set(diet, new Map()); const c = by.get(diet); if (!c.has(cage)) c.set(cage, []); c.get(cage).push(Number(v)); }
  return [...by].map(([name, cages]) => ({ name, values: [...cages.values()].map(vs => vs.reduce((a, b) => a + b, 0) / vs.length) }));
}
/* a quick analysis: the sheet opened and labelled, no plan from the questions (as tests/stats-switch-page.test.mjs opens it) */
async function openQuick(browser, csv, labels) {
  const p = await browser.newPage({ viewport: VIEW }), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept()); p.errors = errors;
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(l => { const t = TallyApp.table(); t.meta.labels = l; TallyApp.changed(); TallyProjects.save(); TallyApp.show('result'); }, labels);
  await p.waitForSelector('#result .tests');
  return p;
}
/* pick a listed test and run it: the kept result, or the words of the refusal */
async function run(p, name) {
  await p.locator('#result .trow:not(.na)', { hasText: name }).first().click(); await p.click('#result .btn.primary');
  await p.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent, null, { timeout: 30000 });
  const said = await p.evaluate(() => (document.querySelector('#result .rcols') ? '' : document.querySelector('#result [role=alert]').textContent));
  assert.equal(said, '', name + ' was not run: "' + said + '"');
  return p.evaluate(() => { const r = TallyProjects.project().result; return { primary: r.primary, unit: r.handover.unit, groups: r.data.groups, means: r.means, robustness: r.robustness, text: document.querySelector('#result').innerText + ' ' + ((document.querySelector('#result details.alld') || {}).textContent || '') }; });   /* with All the details, where F is since plain words (6 Dec 2026) */
}
const again = async p => { await p.click('#result .lnk >> text="Run again"'); await p.waitForSelector('#result .tests'); };
/* what every run on cages must show: n of each diet is its cages, the values kept for the figure are the cage means, and the extra checks ran on them */
function onCages(x, id, csv, n) {
  const pr = x.primary.result, means = cageMeans(csv);
  assert.equal(x.primary.test, id);
  assert.deepEqual(pr.groups.map(g => g.n), n, id + ': n of each diet is its cages');
  assert.deepEqual(pr.counts.byGroup, n);
  assert.deepEqual(x.groups.map(g => g.values.length), n, id + ': the figure holds one value a cage');
  x.groups.forEach((g, i) => { assert.equal(g.name, means[i].name); g.values.forEach((v, k) => close(v, means[i].values[k], id + ' ' + g.name + ' cage ' + (k + 1))); });
  pr.groups.forEach((g, i) => close(g.mean, means[i].values.reduce((a, b) => a + b, 0) / n[i], id + ' mean of ' + g.name + ' (every cage weighted the same)'));
}

test('larvae in cages (24 larvae, 8 cages), quick analysis: Student\'s t-test runs on the cage means, n = 4 and 4, with SciPy\'s numbers; the report counts cages too', { timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await openQuick(b, SHEETS.nested.csv, SHEETS.nested.labels);
    const x = await run(p, "Student's t-test"), r = x.primary.result, ref = SCIPY.student;
    onCages(x, 'student', SHEETS.nested.csv, [4, 4]);
    close(r.test.value, ref.t, 't'); assert.equal(r.test.df, 6, 'df = 8 cages - 2, never 22'); close(r.test.p, ref.p, 'P');
    close(r.effect.estimate, ref.difference, 'difference'); close(r.effect.ci[0], ref.ci[0], 'CI low'); close(r.effect.ci[1], ref.ci[1], 'CI high');
    assert.deepEqual([x.unit.n, x.unit.rows, x.unit.averaged], [8, 24, true], '24 larvae are 8 cages');
    for (const q of [...x.robustness, ...x.means]) assert.notEqual(q.reason, 'does_not_read_the_unit', q.test);
    assert.match(x.text, /Chow\s+4\s+3\.27/); assert.match(x.text, /Each dot is one cage[^.]*[\s\S]*n = 4 per (?!group)[a-z]+/); assert.doesNotMatch(x.text, /t\(22\)|n = 12\b|Chow\s+12\b/);   // "per" the user's own column, never the fixed word "group" (job figure-words: "it must be built from the answers")
    /* the report of the same run: written on the cages */
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 60000 });
    const rep = await p.evaluate(() => document.querySelector('#report').innerText);
    assert.match(rep, /Chow\s+4\s+3\.27/); assert.match(rep, /The 24 larvae shared 8 cages/); assert.match(rep, /n = 4 cages per/);
    assert.match(rep, /t\(6\)/); assert.doesNotMatch(rep, /t\(22\)|n = 12\b|\b24 cages/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('larvae in cages of unequal size (25 larvae, 7 cages), quick analysis: Student\'s t-test counts 4 and 3 cages, with R\'s numbers on the cage means', { timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const csv = csvOf('./nested-t-two.csv'), p = await openQuick(b, csv, LABELS);
    const x = await run(p, "Student's t-test"), r = x.primary.result;
    onCages(x, 'student', csv, [4, 3]);
    assert.equal(r.test.df, 5, 'df = 7 cages - 2, never 23');
    assert.deepEqual([x.unit.n, x.unit.rows, x.unit.averaged], [7, 25, true]);
    assert.ok(R, 'tests/nested-t-refs.json is there');
    const ref = R.student;
    close(r.test.value, ref.t, 't'); close(r.test.p, ref.p, 'P'); close(r.effect.estimate, ref.difference, 'difference'); close(r.effect.ci[0], ref.ci[0], 'CI low'); close(r.effect.ci[1], ref.ci[1], 'CI high');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('three diets of larvae in cages (40 larvae, 12 cages), quick analysis: one-way ANOVA runs on the cage means, n = 3, 4 and 5, with R\'s numbers; the tests that already read the cage still count cages', { timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const csv = csvOf('./nested-t-three.csv'), p = await openQuick(b, csv, LABELS);
    const x = await run(p, 'One-way ANOVA'), r = x.primary.result;
    onCages(x, 'anova', csv, [3, 4, 5]);
    assert.deepEqual(r.test.df, [2, 9], 'df = 2 and 12 cages - 3, never 37');
    assert.deepEqual([x.unit.n, x.unit.rows, x.unit.averaged], [12, 40, true]);
    for (const q of [...x.robustness, ...x.means]) assert.notEqual(q.reason, 'does_not_read_the_unit', q.test);
    assert.match(x.text, /F\(2, 9\)/); assert.doesNotMatch(x.text, /F\(2, 37\)/);
    assert.ok(R, 'tests/nested-t-refs.json is there');
    const ref = R.anova;
    close(r.test.value, ref.F, 'F'); close(r.test.p, ref.p, 'P');
    await again(p);
    for (const [name, id] of [['Kruskal-Wallis test', 'kruskal'], ["Welch's ANOVA", 'welchanova']]) {
      const y = await run(p, new RegExp('^' + name + '(?! on log)'));
      assert.equal(y.primary.test, id); assert.deepEqual(y.primary.result.groups.map(g => g.n), [3, 4, 5], id);
      assert.deepEqual(y.groups.map(g => g.values.length), [3, 4, 5], id);
      await again(p);
    }
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
