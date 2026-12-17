// Job field-examples (1 Dec 2026): each field example loads through the menu route, names its source and licence, and
// the questions' plan reaches a Result (the planned test is shown and runs). Run from tally/: node build.mjs && node --test tests/field-examples.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.FIELD_SHOTS || '';
const MANIFEST = JSON.parse(fs.readFileSync(path.join(here, '..', 'source', 'web', 'examples', 'field-examples.json'), 'utf8'));

test('the manifest names a source and a licence and every CSV has real rows', () => {
  assert.ok(MANIFEST.length >= 4);
  for (const x of MANIFEST) {
    assert.match(x.source, /CC0|CC BY 4\.0|free reuse with citation/, x.id + ': licence named');
    const rows = fs.readFileSync(path.join(here, '..', 'source', 'web', 'examples', x.file), 'utf8').trim().split('\n');
    assert.ok(rows.length >= 17 && rows.length <= 60, x.id + ': a few dozen rows, got ' + rows.length);
  }
});

test('each field example loads from the menu list, shows its source and reaches a Result', { timeout: 240000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.goto(PAGE);
    const labels = await p.evaluate(() => window.TallyApp.fieldExamples().map(x => x[0]));
    assert.equal(labels.length, MANIFEST.length);
    for (const x of MANIFEST) {
      await p.evaluate(id => window.TallyApp.addFieldExample(id), x.id);
      await p.waitForFunction(id => window.TallyProjects.project() && window.TallyProjects.project().example === id, x.id);
      const got = await p.evaluate(() => { const q = window.TallyProjects.project(); return { source: q.source, choice: q.plan.answers.flow.choice.id }; });
      assert.equal(got.source, x.source); assert.equal(got.choice, x.choice.id);
      await p.evaluate(() => window.TallyApp.show('data'));
      await p.waitForTimeout(150);
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, x.id + '-data-1366.png') });
      await p.evaluate(() => window.TallyApp.show('result'));
      await p.click('#result .trow');
      await p.click('#result .btn.primary');
      await p.waitForFunction(() => !!document.querySelector('#result .rcols'), null, { timeout: 60000 });
      const res = await p.evaluate(() => document.querySelector('#result').innerText);
      assert.match(res, /P\s*[=<]|r\s*=/, x.id + ': a result with a P value or r');
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, x.id + '-result-1366.png'), fullPage: true });
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* Fix round 1 (1 Dec 2026): the Result names the planned test, its n is the CSV's own subject count, and About credits every example. */
const EX = path.join(here, '..', 'source', 'web', 'examples');
const NAMED = { pearson: /Pearson/, twoway: /two-way ANOVA/, pairedt: /paired t-test/i };
const DF = { pearson: n => n - 2, twoway: n => n - 4, pairedt: n => n - 1 };   /* degrees of freedom of the planned test for n subjects (2 x 2 cells for twoway) */
const subjects = file => { const L = fs.readFileSync(path.join(EX, file), 'utf8').trim().split('\n').slice(1); return new Set(L.map(l => l.split(',')[0])).size; };

test('the Result names the planned test and its n matches the CSV subject count', { timeout: 240000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  try {
    await p.goto(PAGE);
    for (const x of MANIFEST) {
      await p.evaluate(id => window.TallyApp.addFieldExample(id), x.id);
      await p.waitForFunction(id => window.TallyProjects.project() && window.TallyProjects.project().example === id, x.id);
      await p.evaluate(() => window.TallyApp.show('result'));
      await p.click('#result .trow'); await p.click('#result .btn.primary');
      await p.waitForFunction(() => !!document.querySelector('#result .rcols'), null, { timeout: 60000 });
      const res = await p.evaluate(() => document.querySelector('#result').innerText), n = subjects(x.file);
      assert.match(res, NAMED[x.choice.id], x.id + ': names the planned test');
      assert.match(res, new RegExp('t\\(' + DF[x.choice.id](n) + '\\)'), x.id + ': n ' + n + ' from the CSV gives df ' + DF[x.choice.id](n));
    }
  } finally { await b.close(); }
});

test('About credits every field example: author, year, title, licence and record', () => {
  const all = fs.readFileSync(path.join(here, '..', 'THIRD_PARTY_LICENSES.md'), 'utf8'), tpl = all.slice(all.indexOf('### Field examples in the page'));
  const rec = { fieldmice: ['Parker', '2017', 'CFW mice', 'CC0', '4940972'], fieldflies: ['Camilleri', '2024', 'transgenerational effects of diet', 'CC0', '10836193'],
    fieldpeople: ['Patel', '2016', 'National Health and Nutrition Examination Survey', 'CC0', '4998455'], fieldsport: ['Popesco', '2026', 'Caffeine enhances soleus motoneuron output', 'CC BY 4.0', 'doi:10.5281/zenodo.20510676'] };
  for (const x of MANIFEST) {
    const row = tpl.split('\n').find(l => l.startsWith('|') && l.includes(rec[x.id][4]));
    assert.ok(row, x.id + ': a credit row');
    for (const w of rec[x.id]) assert.ok(row.includes(w), x.id + ': credit has ' + w);
  }
  assert.match(fs.readFileSync(path.join(here, '..', 'source', 'web', 'app.js'), 'utf8'), /TALLY_THIRD_PARTY/);   /* About shows the whole file */
});
