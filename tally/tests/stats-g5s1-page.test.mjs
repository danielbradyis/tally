// Job stats-g5-s1 (10 Dec 2026): the screens of a family of P values (rows 5.1, 5.5 to 5.8; families/padjust.js) on the real page, from the
// dashboard (start-dashboard.mjs dashFirst): a sheet of P values (a name column and the P values marked as the measurement, no group column), the
// list of tests, a pick from it, the "You chose" page and its check rows, Run test, the Result page, All the details, the Report. A test only ever
// picked from the list is never set against Tally's choice. The false discovery rate methods ask for the screening mark and run only once the plan
// is sealed with it; a plan sealed without it lists them with their reason. A value that is not a P value is named by its row in a check row (id,
// role alert when it turns bad). The numbers are the engine's reference cases (engine/multiplicity/test/reference.json, the 15 P values of
// Benjamini and Hochberg 1995). Pictures at 1366 x 768 when STATS_G5S1_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g5s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const SHOTS = process.env.STATS_G5S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const REF = JSON.parse(readFileSync(new URL('../engine/multiplicity/test/reference.json', import.meta.url), 'utf8'));
const P15 = REF.cases.find(c => c.id === 'bh1995.holm').p;
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const csvOf = (ps, named) => (named ? 'Outcome,P value\n' + ps.map((v, i) => 'Outcome ' + (i + 1) + ',' + v).join('\n') : 'P value\n' + ps.join('\n')) + '\n';
/* the sheet labelled as the right panel would: the names the id, the P values the measurement; a plan whose test (Welch) cannot run on it */
async function open(b, ps, { named = true, sealed = null } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: 'pvalues.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(ps, named)) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(async ([named, sealed]) => { const t = TallyApp.table(); t.meta.labels = { cols: named ? [{ role: 'id' }, { role: 'measure' }] : [{ role: 'measure' }], sheet: { layout: 'long' } }; TallyApp.changed();
    const x = TallyProjects.project(), an = x.plan.answers; an.groups = []; an.measure = '';
    an.flow = { rows: [['Test', 'welch']], choice: { id: 'welch', name: TrialChoice.TEST_NAMES.welch, factors: 'one', k: 2 } };
    if (sealed) Object.assign(an.flow.choice, sealed.choice || {});
    /* a real fingerprint, as plan-seal.js makes it (fix round 1: a made-up one no longer unlocks anything) */
    if (sealed) { const record = { kind: 'tally-plan', answers: JSON.parse(JSON.stringify(an)), dataEntered: sealed.dataEntered || 0, sealedAt: '2026-12-10T10:00:00.000Z' };
      x.plan.sealed = { record, sha256: sealed.fake ? 'cd'.repeat(32) : (await TallySeal.fingerprint(record)).sha256, at: '2026-12-10T10:00:00.000Z' }; }
    TallyProjects.save(); }, [named, sealed]);
  await toList(p);
  return { ctx, p, errors };
}
/* the sealed plan, now, with the answers as they are (the mark set on the "You chose" page is in them) */
const sealNow = (p, dataEntered = 0) => p.evaluate(async n => { const x = TallyProjects.project(), record = { kind: 'tally-plan', answers: JSON.parse(JSON.stringify(x.plan.answers)), dataEntered: n, sealedAt: '2026-12-10T10:00:00.000Z' };
  x.plan.sealed = { record, sha256: (await TallySeal.fingerprint(record)).sha256, at: '2026-12-10T10:00:00.000Z' }; TallyProjects.save(); }, dataEntered);
const links = p => p.$$eval('#result .nextrow button.lnk', es => es.map(e => e.textContent));
const pick = async (p, name) => { await openNa(p); await p.locator('#result .trow', { hasText: name }).first().click(); await hideMsg(p); };
const runIt = async p => { await p.locator('#result .btn.primary').click(); await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p); };
const checkRow = (p, id) => p.evaluate(i => { const e = document.getElementById(i); return e ? { text: e.textContent, bad: e.classList.contains('bad'), role: e.getAttribute('role') } : null; }, id);
const runOff = p => p.evaluate(() => { const b = [...document.querySelectorAll('#result button')].find(x => x.textContent === 'Run test'); return !b || b.disabled; });

test('5.1 Holm from the list on a sheet of P values: You chose, Result (name, P, adjusted P, decision), details and Report; never set against Tally\'s choice', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, P15);
    const list = await text(p);
    assert.match(list, /Holm adjustment/); await shot(p, 'list');
    /* the false discovery rate entries, scrolled into view (fix round 1) */
    await p.locator('#result .trow', { hasText: 'Storey q-values' }).first().scrollIntoViewIfNeeded().catch(async () => { await openNa(p); await p.locator('#result .trow', { hasText: 'Storey q-values' }).first().scrollIntoViewIfNeeded(); });
    await shot(p, 'list-fdr');
    await pick(p, 'Holm adjustment');
    const chose = await text(p); await shot(p, 'holm-form');
    assert.match(chose, /You chose: Holm adjustment/); assert.deepEqual(await checkRow(p, 'padj-chk-values'), { text: 'Each P value a number from 0 to 1', bad: false, role: null });
    assert.equal(await p.locator('#padj-chk-count').count(), 0, 'the count is in the table, not again as a check');
    await runIt(p);
    const after = await text(p); await shot(p, 'holm');
    assert.match(after, /With the Holm adjustment, 3 of 15 tests were significant at a family-wise α of 0\.05: Outcome 1, Outcome 2 and Outcome 3\./);
    assert.deepEqual(await p.$eval('#result table.rtab', t => [...t.querySelectorAll('thead th')].map(e => e.textContent)), ['Test', 'P', 'Adjusted P', 'Decision']);
    assert.equal(await p.$eval('#result table.rtab', t => t.querySelectorAll('tbody tr').length), 15);
    assert.equal(await p.locator('#result [data-weaker]').count(), 0, 'listOnly: no "would have chosen"');
    assert.doesNotMatch(after, /Tally would have chosen/);
    await p.click('#result details.alld > summary');
    const det = await text(p); await shot(p, 'holm-details');
    assert.match(det, /Holm step-down adjustment \(Holm 1979\)/); assert.match(det, /The family-wise error rate: the chance of even one false positive among the tests/);
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    const rep = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, 'holm-report');
    assert.match(rep, /adjusted with the Holm step-down method \(Holm 1979\), which controls the family-wise error rate under any dependence between the tests, at α = 0\.05/);
    assert.doesNotMatch(rep, /Tally would have chosen|The list put/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('5.7 fixed sequence: tested in the order of the rows, stops at the first test not significant and says so', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [0.001, 0.02, 0.2, 0.001, 0.003]);
    await pick(p, 'Fixed-sequence testing');
    assert.match(await text(p), /Tested in the order of the rows, top to bottom/);
    await runIt(p); await shot(p, 'fixed_sequence');
    const after = await text(p);
    assert.match(after, /the sequence stopped at Outcome 3, so the 2 tests after it were not tested\./);
    assert.deepEqual(await p.$eval('#result table.rtab', t => [...t.querySelectorAll('tbody tr td:last-child')].map(e => e.textContent)), ['Significant', 'Significant', 'Not significant', 'Not tested', 'Not tested']);
    assert.match(after, /The tests were taken in the order of the rows, which the authors state was fixed before the data were seen\./);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('5.5 Benjamini-Hochberg: asks for the screening mark (field tied to its check row), runs only once the plan is sealed with it, read as leads', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, P15);
    await pick(p, 'Benjamini-Hochberg false discovery rate');
    const sel = '#result select[data-field="pFamily"]';
    assert.equal(await p.getAttribute(sel, 'aria-invalid'), 'true');
    assert.equal(await p.getAttribute(sel, 'aria-describedby'), 'padj-chk-family');
    assert.deepEqual(await checkRow(p, 'padj-chk-family'), { text: 'Family: not marked as screening', bad: true, role: null });
    /* not a dead end: what to do, once, and the way to the plan beside "Choose another test" */
    assert.match(await text(p), /Mark the family as screening, then seal the plan before the data are entered\./);
    assert.deepEqual(await links(p), ['Open the plan', 'Choose another test']);
    assert.equal(await runOff(p), true, 'no Run test before the mark is sealed'); await shot(p, 'benjamini_hochberg-form');
    await p.selectOption(sel, 'screening');
    const row = await checkRow(p, 'padj-chk-family');
    assert.equal(row.text, 'Family: marked as screening, plan not sealed'); assert.equal(row.bad, true);
    assert.equal(await p.evaluate(() => TallyProjects.project().plan.answers.flow.choice.pFamily), 'screening', 'the mark is kept on the plan\'s choice');
    await sealNow(p);
    await p.evaluate(() => TallyApp.show('result')); await hideMsg(p);
    if (!(await checkRow(p, 'padj-chk-family'))) await pick(p, 'Benjamini-Hochberg false discovery rate');
    assert.deepEqual(await checkRow(p, 'padj-chk-family'), { text: 'Marked as a screening family in the sealed plan', bad: false, role: null });
    assert.equal(await p.locator('#result select[data-field="pFamily"]').count(), 0, 'sealed: the mark is no longer a field');
    await runIt(p); await shot(p, 'benjamini_hochberg');
    const after = await text(p);
    assert.match(after, /With the Benjamini-Hochberg method, 4 of 15 tests were discoveries at a false discovery rate of 0\.05: .*; read them as leads to confirm\./);
    assert.equal(await p.$eval('#result table.rtab', t => [...t.querySelectorAll('tbody tr td:last-child')].filter(e => e.textContent === 'Discovery').length), 4);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a plan sealed without the screening mark: the false discovery rate methods are listed as not applying, with the plain reason', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, P15, { sealed: { choice: {} } });
    await openNa(p);
    const na = await p.$$eval('#result .trow.na', es => es.map(e => e.innerText));
    for (const n of ['Benjamini-Hochberg false discovery rate', 'Benjamini-Yekutieli false discovery rate', 'Storey q-values']) {
      const r = na.find(t => t.includes(n));
      assert.ok(r && r.includes('Needs a family marked as screening in the sealed plan, and yours was sealed without that mark.'), n + ': ' + r);
    }
    const lines = await p.$$eval('#result .trow', es => es.map(e => e.innerText));
    assert.ok(lines.every(t => !/\bblock/i.test(t.split('\n').slice(1).join(' '))), 'no list line says block (test names, such as Randomised block ANOVA, are names, not lines; L34 as in stats-g3s4-page)');
    await pick(p, 'Benjamini-Hochberg false discovery rate'); await shot(p, 'benjamini_hochberg-not-screening');
    assert.deepEqual(await links(p), ['Open the plan', 'Choose another test'], 'not a dead end (fix round 1)');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a value that is not a P value: the "You chose" page names its row in a check row that turns into an alert, and Run test waits', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [0.01, 1.2, 0.3]);
    await pick(p, 'Holm adjustment');
    const row = await checkRow(p, 'padj-chk-values');
    assert.equal(row.text, 'Row 2 (Outcome 2) holds "1.2", which is not a P value from 0 to 1.'); assert.equal(row.bad, true);
    assert.equal(row.role, 'alert', 'bad on first view: announced (fix round 1)');
    assert.deepEqual(await links(p), ['Go to the datasheet', 'Choose another test']);
    assert.equal(await runOff(p), true); await shot(p, 'holm-bad-value');
    /* the value fixed, then broken again while the page is open: the row is announced once it turns bad */
    await p.evaluate(() => { const t = TallyApp.table(); t.cols[1].cells[1] = '0.2'; TallyApp.changed(); TallyApp.show('result'); });
    if (!(await checkRow(p, 'padj-chk-values')) || (await checkRow(p, 'padj-chk-values')).bad) await pick(p, 'Holm adjustment');
    assert.equal((await checkRow(p, 'padj-chk-values')).bad, false);
    await p.evaluate(() => { const t = TallyApp.table(); t.cols[1].cells[1] = '-0.5'; TallyApp.changed(); TallyApp.show('result'); });
    if (!(await checkRow(p, 'padj-chk-values'))) await pick(p, 'Holm adjustment');
    const again = await checkRow(p, 'padj-chk-values');
    assert.equal(again.text, 'Row 2 (Outcome 2) holds "-0.5", which is not a P value from 0 to 1.'); assert.equal(again.bad, true); assert.equal(again.role, 'alert');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('one column of P values, marked as the measurement: the list is offered (no group column is needed), rows named by number', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [0.001, 0.04, 0.5], { named: false });
    const can = await p.evaluate(() => { const out = []; for (const e of document.querySelectorAll('#result .trow, #result .tier.tgl')) { if (e.classList.contains('tgl')) break; const n = e.querySelector('.tn'); out.push(n ? n.textContent : ''); } return out; });
    for (const n of ['Holm adjustment', 'Bonferroni adjustment', 'Hochberg adjustment']) assert.ok(can.includes(n), n + ' can run: ' + can.join(' | '));
    /* the lead fits what the page offers: no designed experiment can run on one column of P values (job stats-g5-s1 phase 2) */
    assert.equal(await p.$eval('#result .pg > p.why', e => e.textContent), 'These tests need no group column: pick one. To compare groups, mark a group column in the datasheet.', 'lead: ' + can.join(' | '));
    await pick(p, 'Bonferroni adjustment'); await runIt(p);
    assert.deepEqual(await p.$eval('#result table.rtab', t => [...t.querySelectorAll('tbody tr th')].map(e => e.textContent)), ['Row 1', 'Row 2', 'Row 3']);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round 1: the fixed sequence stops at a row with no P value, on the Result page and in the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [0.01, '', 0.02, 0.3]);
    await pick(p, 'Fixed-sequence testing'); await runIt(p); await shot(p, 'fixed_sequence-stop');
    assert.match(await text(p), /the first test was significant at α = 0\.05; the sequence stopped at Outcome 2, which has no P value, so the 2 tests after it were not tested\./);
    assert.deepEqual(await p.$eval('#result table.rtab', t => [...t.querySelectorAll('tbody tr td:last-child')].map(e => e.textContent)), ['Significant', 'Stopped: no P value', 'Not tested', 'Not tested']);
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    const rep = flat(await p.evaluate(() => document.querySelector('#report').innerText));
    assert.match(rep, /the sequence stopped at Outcome 2, which has no P value, so the 2 tests after it were not tested\./);
    assert.match(rep, /Stopped: no P value/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round 1: a plan sealed after the data, or not matching its fingerprint, never unlocks the false discovery rate methods', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    /* P values entered, Holm run, then the family marked as screening and the plan sealed: Benjamini-Hochberg is refused */
    const { ctx, p, errors } = await open(b, P15);
    await pick(p, 'Holm adjustment'); await runIt(p);
    await toList(p); await pick(p, 'Benjamini-Hochberg false discovery rate');
    await p.selectOption('#result select[data-field="pFamily"]', 'screening');
    await sealNow(p, 15); await toList(p); await openNa(p);
    const na = await p.$$eval('#result .trow.na', es => es.map(e => e.innerText)), r = na.find(t => t.includes('Benjamini-Hochberg false discovery rate'));
    assert.ok(r && r.includes('Needs a plan sealed before the data were entered; use a familywise method such as Holm.'), r);
    await pick(p, 'Benjamini-Hochberg false discovery rate'); await shot(p, 'benjamini_hochberg-after-data');
    assert.equal(await runOff(p), true);
    assert.ok((await links(p)).includes('Open the plan'));
    await ctx.close(); assert.deepEqual(errors, []);
    /* a seal written by hand: the fingerprint does not match */
    const o = await open(b, P15, { sealed: { choice: { pFamily: 'screening' }, fake: true } });
    await openNa(o.p);
    const na2 = await o.p.$$eval('#result .trow.na', es => es.map(e => e.innerText)), r2 = na2.find(t => t.includes('Benjamini-Hochberg false discovery rate'));
    assert.ok(r2 && r2.includes('Needs a sealed plan that matches its fingerprint, and yours does not.'), r2);
    await o.ctx.close(); assert.deepEqual(o.errors, []);
  } finally { await b.close(); }
});

/* pictures only (STATS_G5S1_SHOTS): Hommel, and Storey's q-values on a plan sealed as screening (phase 2 of job stats-g5-s1) */
test('pictures: Hommel, and Storey q-values sealed as screening', { skip: !chromium || !SHOTS }, async () => {
  const b = await chromium.launch();
  try {
    for (const [name, file, sealed] of [['Hommel adjustment', 'hommel', null], ['Storey q-values', 'storey_q', { choice: { pFamily: 'screening' } }]]) {
      const { ctx, p, errors } = await open(b, P15, { sealed });
      await pick(p, name); await runIt(p); await shot(p, file);
      assert.match(await text(p), new RegExp(name.split(' ')[0]));
      await ctx.close(); assert.deepEqual(errors, []);
    }
  } finally { await b.close(); }
});

/* fix round 2: a whole-page refusal on the "You chose" page is an alert and takes the focus, so a screen reader says it */
test('fix round 2: the "You chose" refusal, and the reason page, are alerts that take the focus', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, P15, { sealed: { choice: {} } });
    await pick(p, 'Benjamini-Hochberg false discovery rate');
    const cant = () => p.evaluate(() => { const e = document.querySelector('#result [data-cannot]'); return e ? { role: e.getAttribute('role'), tab: e.getAttribute('tabindex'), focused: document.activeElement === e } : null; });
    assert.deepEqual(await cant(), { role: 'alert', tab: '-1', focused: true });
    await ctx.close(); assert.deepEqual(errors, []);
    /* the measurement unmarked while Holm is chosen: the refusal, said and focused */
    const o = await open(b, P15);
    await pick(o.p, 'Holm adjustment');
    await o.p.evaluate(() => { const t = TallyApp.table(); t.meta.labels = { cols: [{ role: 'id' }, { role: 'none' }], sheet: { layout: 'long' } }; TallyApp.changed(); TallyApp.show('result'); });
    const at = (q, sel) => q.evaluate(s => { const e = document.querySelector('#result ' + s); return e ? { role: e.getAttribute('role'), tab: e.getAttribute('tabindex'), focused: document.activeElement === e } : null; }, sel);
    assert.deepEqual(await at(o.p, '[data-cannot]'), { role: 'alert', tab: '-1', focused: true });
    /* new data not yet confirmed: the page with only the reason (reasonPage), said and focused */
    await o.p.setInputFiles('#fileIn', { name: 'more.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf([0.01, 0.02], true)) });
    await o.p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await o.p.evaluate(() => TallyApp.show('result'));
    const stop = await at(o.p, '[data-stop]');
    assert.ok(stop, 'the reason page is drawn: ' + await o.p.evaluate(() => document.querySelector('#result').innerText.slice(0, 300)));
    assert.deepEqual(stop, { role: 'alert', tab: '-1', focused: true });
    await o.ctx.close(); assert.deepEqual(o.errors, []);
  } finally { await b.close(); }
});
