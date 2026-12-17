// A result is never kept from data that changed while the test ran (polish-2, 28 Nov 2026; reviewer of polish-2:
// result.js run() set p.result after the engine returned without checking the sheet). A controlled clock: the engine's
// run waits until the test lets it finish, and the sheet is edited in between. Run Test and Run again both.
// Run from tally/: node build.mjs && node --test tests/result-stale-page.test.mjs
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

/* the run held after the engine, at its last wait (the fingerprint of the rows; the engine adapter is frozen), until
   window.__go() is called; free() gives the real fingerprint back */
const hold = p => p.evaluate(() => { const S = window.TallySeal; window.__real = window.__real || S.fingerprint; window.__held = 0; window.__go = null;
  S.fingerprint = (...a) => { window.__held++; return new Promise(ok => { window.__go = () => ok(window.__real.apply(S, a)); }); }; });
const free = p => p.evaluate(() => { window.TallySeal.fingerprint = window.__real; });
/* an edit of the sheet as the grid makes it: the first value of the analysed column (Cocoon) changed, then the app told */
const edit = p => p.evaluate(() => { const t = window.TallyApp.table(), c = t.cols.findIndex(x => /^Cocoon/.test(x.name));
  t.cols[c].cells[0] = String(Number(t.cols[c].cells[0]) + 7); window.TallyApp.changed(); });
async function runHeld(p) {
  await p.click('#result .btn.primary, #result button.primary');
  await p.waitForFunction(() => window.__held > 0 && typeof window.__go === 'function');
  await edit(p);
  await p.evaluate(() => { window.__go(); });
  await p.waitForFunction(() => document.querySelector('#result [role=alert]') && document.querySelector('#result [role=alert]').textContent || document.querySelector('#result .rcols'), null, { timeout: 30000 });
  await p.waitForTimeout(600);   // past the shell's save
  return p.evaluate(() => ({ result: window.TallyProjects.project().result, said: (document.querySelector('#result [role=alert]') || {}).textContent || '', shown: !!document.querySelector('#result .rcols'),
    button: !!document.querySelector('#result .btn.primary:not([disabled])') }));
}

test('the sheet is edited while the test runs: no result is kept or shown, the page says so, and the test can be run again on the new data', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await seedSilk(p); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result .trow');
    await hold(p);
    const first = await runHeld(p);
    assert.deepEqual([first.result, first.shown, first.said, first.button], [null, false, 'The sheet changed while the test ran; run it again.', true]);
    /* run again with nothing changed: the result is made from the edited sheet */
    await free(p);
    await p.click('#result .btn.primary');
    await p.waitForFunction(() => !!window.TallyProjects.project().result && !!document.querySelector('#result .rcols'), null, { timeout: 30000 });
    const made = await p.evaluate(() => window.TallyProjects.project().result.data.groups.flatMap(g => g.values).length);
    assert.equal(made, 18, 'the result of the run again holds all 18 values');
    /* "Run again" from the result, and an edit while that run waits: the same */
    await p.click('#result .lnk >> text="Run again"');
    await p.click('#result .trow');
    await hold(p);
    const again = await runHeld(p);
    assert.deepEqual([again.result, again.shown, again.said], [null, false, 'The sheet changed while the test ran; run it again.']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---- job run-again-b (28 Nov 2026), step 0: what "Run again" and the saved project do today ---- */
const KEY = 'tally.projects';
/* the stored value as the pages work on it: the new form (v 2, a project holds experiments) read as one record per
   project, the project with its first experiment (29 Nov 2026, move-on: the stored value is no longer the old form) */
const readStored = k => { const s = JSON.parse(localStorage.getItem(k));
  if (!s || s.v !== 2) return s;
  return { v: 1, folders: s.folders, projects: s.projects.map(p => { const e = (p.experiments || [])[0] || {}, o = Object.assign({}, e); delete o.id;
    for (const f of ['id', 'folder', 'name', 'at']) o[f] = p[f]; return o; }) }; };
async function open(b, saved) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
  if (saved) await c.addInitScript(([k, v]) => { if (!window.__seeded) { try { localStorage.setItem(k, v); } catch { /* no storage */ } window.__seeded = 1; } }, [KEY, saved]);
  const p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(String(e)));
  await seedSilk(p); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
  await p.evaluate(() => window.TallyApp.show('result'));
  return { p, errors };
}
const shown = p => p.waitForFunction(() => !!window.TallyProjects.project().result && !!document.querySelector('#result .rcols'), null, { timeout: 30000 });
async function runOnce(p) {
  await p.click('#result .trow');
  await p.click('#result .btn.primary');
  await shown(p);
  await p.waitForTimeout(600);   // past the shell's save
}
const again = p => p.click('#result .lnk >> text="Run again"');
const stored = p => p.evaluate(`(${readStored})(${JSON.stringify(KEY)}).projects.find(x => x.id === 'p-silk')`);

test('step 0: Run again goes back to "What would you like to do?", and the next run shows a result of a later time', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await runOnce(p);
    const first = await p.evaluate(() => window.TallyProjects.project().result);
    assert.equal(first.primary.test, 'welchanova');
    await p.waitForTimeout(20);
    await again(p);
    assert.equal(await p.textContent('#result h1'), 'What would you like to do?');
    assert.equal(await p.evaluate(() => window.TallyProjects.project().result), null, 'no result is shown or kept as the result while the test waits to be run again');
    await runOnce(p);
    const second = await p.evaluate(() => window.TallyProjects.project().result);
    assert.ok(second.at > first.at, 'the shown result is the later run');
    assert.equal(second.primary.result.test.p, first.primary.result.test.p, 'the same data and test give the same P');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 0: a project saved before this job (a result, no list of runs) still opens and shows its result', async () => {
  const b = await chromium.launch();
  try {
    const one = await open(b);
    await runOnce(one.p);
    const s = await one.p.evaluate(`(${readStored})(${JSON.stringify(KEY)})`);
    assert.equal(await one.p.evaluate(k => JSON.parse(localStorage.getItem(k)).v, KEY), 2, 'saved work is stored in the project form');
    for (const x of s.projects) delete x.runs;   // as saved before the list of runs existed
    assert.ok(s.projects.find(x => x.id === 'p-silk').result.ok);
    const old = await open(b, JSON.stringify(s));
    await shown(old.p);
    assert.equal(await old.p.textContent('#result h1'), 'Result');
    assert.equal(await old.p.evaluate(() => window.TallyProjects.project().result.at), s.projects.find(x => x.id === 'p-silk').result.at, 'the saved result is the one shown');
    assert.deepEqual(old.errors, []);
  } finally { await b.close(); }
});

/* ---- job run-again-b: every run is kept in order; the page says a run again or a change of test in one line ---- */
/* the plan changed to another test, as the question flow writes it (qflow.js: a.flow.choice from the chooser's names) */
const planTest = (p, id) => p.evaluate(id => { const a = window.TallyProjects.project().plan.answers; a.groups = ['Leaf', 'Blend', 'Pellet'];
  a.flow = { rows: [['Test', id]], choice: { id, name: window.TrialChoice.TEST_NAMES[id], factors: 'one', k: 3 } }; window.TallyProjects.save(); window.TallyApp.show('result'); }, id);
const runsOf = p => p.evaluate(() => window.TallyProjects.project().runs || null);
const line = p => p.evaluate(() => [...document.querySelectorAll('#result [data-runs]')].map(x => x.textContent));
const everyRun = p => p.evaluate(() => [...document.querySelectorAll('#result .alld .runs tbody tr')].map(r => [...r.children].map(c => c.textContent)));

test('Run again keeps the earlier run: both are in the project in order, the line says so, All the details lists them, and they are still there after the page is opened again', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await runOnce(p);
    const first = await p.evaluate(() => window.TallyProjects.project().result);
    assert.deepEqual(await line(p), [], 'one run: nothing is said');
    assert.deepEqual(await everyRun(p), []);
    assert.equal((await runsOf(p)).length, 1);
    await p.waitForTimeout(20);
    await again(p);
    assert.equal((await runsOf(p))[0].at, first.at, 'the first run is kept while the test waits to be run again');
    await p.click('#result .trow');
    assert.equal(await p.textContent('#result label.why span'), 'Reason for running again (optional)');
    await p.fill('#result label.why input', 'Checked the <b>weights</b> again');
    await p.click('#result .btn.primary');
    await shown(p); await p.waitForTimeout(600);
    const runs = await runsOf(p), second = await p.evaluate(() => window.TallyProjects.project().result);
    assert.equal(runs.length, 2);
    assert.deepEqual(runs.map(r => r.at), [first.at, second.at], 'oldest first; the shown result is the last');
    assert.deepEqual(runs.map(r => [r.test, r.alpha, r.pairs, r.control]), [['welchanova', 0.05, 3, ''], ['welchanova', 0.05, 3, '']]);
    assert.ok(runs.every(r => /^Welch's ANOVA, then Welch's t-test for each pair/.test(r.name) && r.p === first.primary.result.test.p && r.dataSha === first.dataSha));
    assert.deepEqual(runs.map(r => r.reason), ['', 'Checked the <b>weights</b> again']);
    const said = await line(p);
    assert.equal(said.length, 1, 'said once');
    assert.match(said[0], /^Welch's ANOVA was run 2 times, first on .+ and last on .+\. The result reported is the last run\. Reason given: Checked the <b>weights<\/b> again\.$/);
    assert.equal(await p.locator('#result [data-runs] b, #result .runs td b').count(), 0, 'the reason reaches the page as text only');
    const rows = await everyRun(p);
    assert.deepEqual(rows.map(r => r[0]), ['1', '2']);
    assert.equal(rows[1][rows[1].length - 1], 'Checked the <b>weights</b> again');
    assert.equal(await p.textContent('#result .alld .runs h3'), 'Every run');
    /* saved: the same list when the page is opened again */
    const saved = await p.evaluate(k => localStorage.getItem(k), KEY);
    const re = await open(b, saved);
    await shown(re.p);
    assert.deepEqual(await runsOf(re.p), runs);
    assert.deepEqual(await line(re.p), said);
    assert.deepEqual(errors.concat(re.errors), []);
  } finally { await b.close(); }
});

test('the test is changed in the plan after a result was seen: the new run is added, and the line names the first test, the test changed to and the reason', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await runOnce(p);
    await planTest(p, 'kruskal');
    assert.equal(await p.textContent('#result .chosen h2'), 'You chose: Kruskal-Wallis test', 'the plan changed: the planned test waits to be run, the old result is not shown');
    assert.equal(await p.locator('#result .rcols').count(), 0);
    assert.equal((await runsOf(p)).length, 1, 'the earlier run stays in the project');
    assert.equal(await p.textContent('#result label.why span'), 'Reason for changing the test (optional)');
    await p.fill('#result label.why input', 'One diet is far from bell-shaped');
    await p.click('#result .btn.primary');
    await shown(p); await p.waitForTimeout(600);
    const runs = await runsOf(p);
    assert.deepEqual(runs.map(r => r.test), ['welchanova', 'kruskal']);
    assert.equal(await p.evaluate(() => window.TallyProjects.project().result.primary.test), 'kruskal', 'the shown result is the last run');
    assert.notEqual(runs[0].p, runs[1].p);
    const said = await line(p);
    assert.match(said[0], /^The test was changed after a result had been seen: first Welch's ANOVA \(.+\), then Kruskal-Wallis test \(.+\)\. Reason given: One diet is far from bell-shaped\.$/);
    assert.deepEqual((await everyRun(p)).map(r => r[2]), [runs[0].name, runs[1].name]);
    /* run again after the change: three runs, the change still said */
    await again(p); await runOnce(p);
    assert.equal((await runsOf(p)).length, 3);
    assert.match((await line(p))[0], /^The test was changed after a result had been seen: first Welch's ANOVA \(.+\), then Kruskal-Wallis test/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a project saved before the list of runs existed: its result is the first run once the test is run again; a damaged list is dropped, never trusted', async () => {
  const b = await chromium.launch();
  try {
    const one = await open(b);
    await runOnce(one.p);
    const s = await one.p.evaluate(`(${readStored})(${JSON.stringify(KEY)})`), mine = s.projects.find(x => x.id === 'p-silk');
    delete mine.runs;
    const old = await open(b, JSON.stringify(s));
    await shown(old.p);
    assert.deepEqual(await line(old.p), []);
    await old.p.waitForTimeout(20);
    await again(old.p); await runOnce(old.p);
    const runs = await runsOf(old.p);
    assert.equal(runs.length, 2);
    assert.equal(runs[0].at, mine.result.at, 'the old result is the first run');
    assert.equal(runs[0].p, mine.result.primary.result.test.p);
    /* damaged lists */
    for (const bad of ['x', { length: 3 }, [null, 7, 'run', { at: 5, test: 'welch' }, { at: '2026-11-20T12:00:00.000Z' }, { at: '2026-11-20T12:00:00.000Z', test: 'welch', p: 'NaN', alpha: {}, reason: ['x'], name: 9 }]]) {
      mine.runs = bad;
      const d = await open(b, JSON.stringify(s));
      await shown(d.p);
      const got = await runsOf(d.p);
      assert.deepEqual(got, Array.isArray(bad) ? [{ at: '2026-11-20T12:00:00.000Z', test: 'welch', name: '', alpha: null, control: '', pairs: null, p: null, shown: '', dataSha: null, planSha: null, reason: '' }] : []);
      assert.equal(await d.p.textContent('#result h1'), 'Result');
      assert.deepEqual(d.errors, []);
    }
    assert.deepEqual(one.errors.concat(old.errors), []);
  } finally { await b.close(); }
});

/* ---- job run-again-b2 (29 Nov 2026) ---- */
const wordLines = p => p.evaluate(async () => {
  const pr = window.TallyProjects.project(), A = await window.TallyEngine.ready, W = window.TallyReportWriter;
  const c = await window.TallyReport.compute(window.TallyApp.table(), pr, A, window.TallyEngineAdapter, window.TallySheet);
  const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  const blocks = await window.TallyReport.wordBlocks(d, 'report', pr);
  return blocks.filter(b => b.kind === 'para').map(b => [].concat(b.runs).flat(9).map(r => (typeof r === 'string' ? r : r && r.text || '')).join(''));
});

test('the Report page, its print (A4) page and the Word output carry the line when the test was run again or changed; one run says nothing', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await runOnce(p);
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForSelector('#report .rp-tabs', { timeout: 30000 }).catch(() => {});
    await p.waitForFunction(() => /Methods/.test(document.body.innerText), null, { timeout: 30000 });
    assert.equal(/was run \d+ times|The test was changed/.test(await p.evaluate(() => document.body.innerText)), false, 'one run: the report says nothing');
    assert.equal((await wordLines(p)).filter(x => /was run \d+ times/.test(x)).length, 0);
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.waitForTimeout(20);
    await again(p); await runOnce(p);
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForFunction(() => /was run 2 times/.test(document.body.innerText), null, { timeout: 30000 });
    assert.equal(await p.evaluate(() => (document.body.innerText.match(/Welch's ANOVA was run 2 times/g) || []).length), 1, 'said once on the Report page');
    await p.screenshot({ path: process.env.RUN_AGAIN_B2_SHOT || path.join(here, '..', 'test-results', 'report-line.png') }).catch(() => {});
    const word = (await wordLines(p)).filter(x => /was run 2 times/.test(x));
    assert.equal(word.length, 1, 'the Word output carries the line once');
    /* the print page: the A4 view of the same report */
    await p.evaluate(() => { const bt = [...document.querySelectorAll('button')].find(x => /^Export$/.test(x.textContent.trim())); if (bt) bt.click(); });
    await p.waitForFunction(() => /was run 2 times/.test(document.body.innerText), null, { timeout: 30000 });
    assert.ok(await p.evaluate(() => (document.body.innerText.match(/was run 2 times/g) || []).length) >= 1);
    /* the test changed: the report line follows at once (the cache is keyed by the runs) */
    await p.evaluate(() => window.TallyApp.show('result'));
    await planTest(p, 'kruskal'); await p.click('#result .btn.primary'); await shown(p); await p.waitForTimeout(600);
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForFunction(() => /The test was changed after a result had been seen/.test(document.body.innerText), null, { timeout: 30000 });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a project with a result and no list of runs: an edit of the sheet keeps the result as the first run', async () => {
  const b = await chromium.launch();
  try {
    const one = await open(b);
    await runOnce(one.p);
    const s = await one.p.evaluate(`(${readStored})(${JSON.stringify(KEY)})`), mine = s.projects.find(x => x.id === 'p-silk');
    delete mine.runs;
    const old = await open(b, JSON.stringify(s));
    await shown(old.p);
    await edit(old.p);
    assert.equal(await old.p.evaluate(() => window.TallyProjects.project().result), null);
    const runs = await runsOf(old.p);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].at, mine.result.at);
    assert.equal(runs[0].p, mine.result.primary.result.test.p);
    /* a project with runs already: the list is left alone */
    await old.p.waitForTimeout(600);
    assert.deepEqual(old.errors.concat(one.errors), []);
  } finally { await b.close(); }
});

test('the 1000 cap keeps run 1 and the latest 999, when a test is run and when Run again is pressed; the table words the test from its id when no name was kept', async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await open(b);
    await runOnce(p);
    const fake = n => ({ at: new Date(Date.UTC(2026, 10, 1, 0, 0, n)).toISOString(), test: 'welchanova', name: '', alpha: 0.05, control: '', pairs: 3, p: 0.5, shown: '0.5', dataSha: null, planSha: null, reason: 'r' + n });
    await p.evaluate(rs => { window.TallyProjects.project().runs = rs; }, Array.from({ length: 1000 }, (_, i) => fake(i + 1)));
    await again(p);
    assert.equal((await runsOf(p)).length, 1000, 'Run again with 1000 kept: nothing lost yet');
    await runOnce(p);
    const runs = await runsOf(p);
    assert.equal(runs.length, 1000);
    assert.equal(runs[0].reason, 'r1', 'run 1 is kept');
    assert.equal(runs[1].reason, 'r3', 'the oldest after it went');
    assert.notEqual(runs[999].reason, 'r1000', 'the new run is last');
    assert.equal(runs[999].test, 'welchanova');
    /* more than 1000 when Run again is pressed */
    await p.evaluate(rs => { window.TallyProjects.project().runs = rs; }, Array.from({ length: 1200 }, (_, i) => fake(i + 1)));
    await again(p);
    const kept = await runsOf(p);
    assert.equal(kept.length, 1000);
    assert.equal(kept[0].reason, 'r1'); assert.equal(kept[1].reason, 'r202'); assert.equal(kept[999].reason, 'r1200');
    /* a record with only the test id (no name) is worded from the id; a record with a name keeps its name */
    await p.evaluate(rs => { window.TallyProjects.project().runs = rs; }, [fake(1), Object.assign(fake(2), { test: 'kruskal' }), Object.assign(fake(3), { name: "Welch's ANOVA, then pairs" })]);
    await p.click('#result .trow'); await p.click('#result .btn.primary'); await shown(p);
    const cells = (await everyRun(p)).map(r => r[2]);
    assert.deepEqual(cells.slice(0, 3), ["Welch's ANOVA", 'Kruskal-Wallis test', "Welch's ANOVA, then pairs"]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the reason label and its input have a gap', async () => {
  const b = await chromium.launch();
  try {
    const { p } = await open(b);
    await runOnce(p); await again(p); await p.click('#result .trow');
    const g = await p.evaluate(() => { const l = document.querySelector('#result label.why'), s = l.querySelector('span').getBoundingClientRect(), i = l.querySelector('input').getBoundingClientRect(); return i.left - s.right; });
    assert.ok(g >= 8, 'gap ' + g);
  } finally { await b.close(); }
});
