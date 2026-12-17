// Job stats-first-ui (8 Dec 2026, Daniel's mandate items 1 to 3): in the built page (Tally.html), in Chromium at 1366 x 768, the
// key path from opening Tally to a result: New Analysis opens the datasheet with no window; two pasted columns, Compare 2 groups,
// Welch's t-test, and the pane beside the sheet shows n, mean (SD), the difference with its 95% CI, t, df and the exact P, the
// figure under them and the one-line note on independent units; no field picker anywhere. Then the same with a group column and a
// measurement column (long), and a paired test. Every number checked here is the engine's own record (p.result), never recomputed.
// Run from tally/: node build.mjs && node --test tests/stats-first-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const C = [4.1, 3.9, 4.4, 4.0, 4.6, 4.2], T = [5.2, 5.8, 6.1, 5.5, 5.9, 6.3];
const WIDE = ['Control\tTreated', ...C.map((c, i) => `${c}\t${T[i]}`)].join('\n');
const LONG = ['Group\tMeasurement', ...C.map(c => `Control\t${c}`), ...T.map(t => `Treated\t${t}`)].join('\n');
const PAIRED = ['Before\tAfter', ...C.map((c, i) => `${c}\t${T[i]}`)].join('\n');

async function open() {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.getByRole('button', { name: 'New Analysis' }).click();
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  return { b, p, errors };
}
const pane = p => p.evaluate(() => document.getElementById('qpane').innerText);
const record = p => p.evaluate(() => { const r = window.TallyProjects.project().result; return r && r.ok ? { test: r.primary.test, res: r.primary.result } : null; });
async function choose(p, fam, name) {
  await p.click(`.tq-fam[data-fam="${fam}"]`);
  await p.getByRole('menuitem', { name, exact: true }).click();
  await p.waitForSelector('#qpane .qp-stat, #qpane .qp-why', { timeout: 20000 });
}
const noPicker = p => p.evaluate(() => ({ dialog: !!document.querySelector('dialog[open]'), field: /Which field of research|What do you work with|Life Sciences|Physical Sciences and Engineering|Social Sciences and Humanities/i.test(document.body.innerText) }));

test('New Analysis, paste two columns, Compare 2 groups, Welch\'s t-test: the summary, the figure and the note, from the engine', async () => {
  const { b, p, errors } = await open();
  try {
    assert.deepEqual(await noPicker(p), { dialog: false, field: false }, 'no window and no field picker on the way in');
    assert.equal(await p.evaluate(() => document.getElementById('data').hidden), false, 'straight into the datasheet');
    await p.evaluate(t => window.Grid.paste(t), WIDE);
    await choose(p, 'two', "Welch's t-test");
    const r = await record(p), text = await pane(p);
    assert.equal(r.test, 'welch');
    const g = r.res.groups, e = r.res.effect, t = r.res.test;
    assert.deepEqual(g.map(x => [x.name, x.n]), [['Control', 6], ['Treated', 6]]);
    assert.ok(Math.abs(g[0].mean - 4.2) < 1e-9 && Math.abs(g[1].mean - 5.8) < 1e-9, 'the means are the data\'s');
    /* n, mean and SD in the table; the difference with its 95% CI in the words; t, df and the exact P in one line */
    assert.match(text, /Control\s+6\s+4\.2\s+0\.3/);
    assert.match(text, /Treated\s+6\s+5\.8\s+0\.4/);
    assert.match(text, new RegExp(`Treated minus Control: ${e.estimate.toFixed(1)} \\(95% CI ${e.ci[0].toFixed(1)} to ${e.ci[1].toFixed(1)}\\)`));
    assert.ok(text.replace(/\u00a0/g, ' ').includes(`t = ${t.value.toFixed(2)}, df = ${t.df.toFixed(2)}, P < 0.001`), text);   /* P < 0.001 on the main line (docs/DECISIONS.md 7 Dec 2026) */
    assert.ok(text.includes(`Treated minus Control: ${e.estimate.toFixed(1)} (95% CI ${e.ci[0].toFixed(1)} to ${e.ci[1].toFixed(1)})`), 'the labelled difference line');
    assert.match(text, /Group\s+n\s+Mean\s+SD/, 'the count is headed n');
    /* the figure is drawn under the summary, whole inside the pane's width (manager review: no clipped axis title) */
    const fig = await p.evaluate(() => { const s = document.querySelector('#qpane .qp-res svg'), b = document.querySelector('#qpane .qp-body'); if (!s) return null; const r = s.getBoundingClientRect(), q = b.getBoundingClientRect(); return { left: r.left >= q.left - 1, right: r.right <= q.right + 1 }; });
    assert.deepEqual(fig, { left: true, right: true });
    assert.match(text, /Assumes each row is an independent unit\. Click 'Check which test to use' to check pairing, shared cages or containers, or study design\./);
    assert.deepEqual(await noPicker(p), { dialog: false, field: false });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a group column and a measurement column (long): the same result as side by side', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => window.Grid.paste(t), LONG);
    await choose(p, 'two', "Welch's t-test");
    const r = await record(p), text = await pane(p);
    assert.equal(r.test, 'welch');
    assert.deepEqual(r.res.groups.map(x => [x.name, x.n]), [['Control', 6], ['Treated', 6]]);
    assert.equal(r.res.test.shown, '0.000024', 'the same P as the side-by-side sheet');
    assert.match(text, /Group and measurement columns/);
    assert.equal(await p.evaluate(() => document.querySelector('#qpane .qp-seg button[aria-pressed="true"]').textContent), 'Group and measurement columns');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a paired test on Before and After, and the Independent and Paired switch in one click', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => window.Grid.paste(t), PAIRED);
    await choose(p, 'two', 'Paired t-test');
    let r = await record(p), text = await pane(p);
    assert.equal(r.test, 'pairedt');
    assert.equal(r.res.test.df, 5, 'six pairs: 5 degrees of freedom');
    assert.ok(text.replace(/\u00a0/g, ' ').includes(`t = ${r.res.test.value.toFixed(2)}, df = 5, P < 0.001`), text);
    assert.match(text, /measured under every condition/);
    /* one click back to independent groups: Welch's t-test on the same columns */
    await p.getByRole('button', { name: 'Independent', exact: true }).click();
    await p.waitForFunction(() => { const r = window.TallyProjects.project().result; return r && r.ok && r.primary.test === 'welch'; }, null, { timeout: 20000 });
    r = await record(p);
    assert.equal(r.res.test.shown, '0.000024');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('"Check which test to use" opens the guided questions on the same data, and the pane comes back', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => window.Grid.paste(t), WIDE);
    await choose(p, 'two', "Welch's t-test");
    await p.getByRole('button', { name: 'Check which test to use' }).click();
    assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('rpanel')).display !== 'none' && getComputedStyle(document.getElementById('qpane')).display === 'none'), true);
    assert.deepEqual(await p.evaluate(() => window.TallyApp.table().cols.slice(0, 2).map(c => c.cells.slice(0, 6).map(Number))), [C, T], 'the data are kept');
    await p.getByRole('button', { name: 'Check which test to use' }).click();
    assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('qpane')).display !== 'none'), true);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* Daniel, 8 Dec 2026 (tally/docs/design/raw/2026-12-08-daniel-main-unfrozen-four-bugs-release-audit-merge-*): four bugs from a live clickthrough */
const textNodes = (p, sel) => p.evaluate(s => { const out = [], w = document.createTreeWalker(document.querySelector(s), 4); for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n.nodeValue); return out; }, sel);

test('bug a: the pane holds no text "null" anywhere, in every state', async () => {
  const { b, p, errors } = await open();
  try {
    assert.ok(!(await textNodes(p, '#qpane')).some(t => /\bnull\b/.test(t)), 'ready state');
    await p.evaluate(t => window.Grid.paste(t), WIDE);
    await choose(p, 'two', "Welch's t-test");
    assert.ok(!(await textNodes(p, '#qpane')).some(t => /\bnull\b/.test(t)), 'result');
    assert.ok(!(await textNodes(p, '.tq-bar')).some(t => /\bnull\b/.test(t)), 'bar');
    await p.click('.tq-fam[data-fam="desc"]'); await p.getByRole('menuitem', { name: 'Summary table', exact: true }).click(); await p.waitForSelector('#qpane .ds-table');
    assert.ok(!(await textNodes(p, '#qpane')).some(t => /\bnull\b/.test(t)), 'descriptives');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('bug b: Control and Treated typed in row 1 over numbers in rows 2 to 9 (titles still A and B): Welch\'s t-test in two clicks, both means and the figure', async () => {
  const { b, p, errors } = await open();
  const A8 = [4.1, 3.9, 4.4, 4.0, 4.6, 4.2, 4.3, 3.8], B8 = [5.2, 5.8, 6.1, 5.5, 5.9, 6.3, 5.6, 6.0];
  try {
    await p.evaluate(([a, bb]) => { const t = window.TallyApp.table(); t.cols[0].cells[0] = 'Control'; t.cols[1].cells[0] = 'Treated'; a.forEach((v, i) => { t.cols[0].cells[i + 1] = String(v); t.cols[1].cells[i + 1] = String(bb[i]); }); window.TallyApp.changed(); window.Grid.render(true); }, [A8, B8]);
    assert.deepEqual(await p.evaluate(() => [0, 1].map(j => window.TallySheet.title(window.TallyApp.table(), j)[0])), ['', ''], 'no titles yet');
    await choose(p, 'two', "Welch's t-test");   /* click 1: the family; click 2: the test */
    const r = await record(p), text = await pane(p);
    assert.equal(r && r.test, 'welch', text);
    assert.deepEqual(r.res.groups.map(g => [g.name, g.n]), [['Control', 8], ['Treated', 8]]);
    const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
    assert.ok(Math.abs(r.res.groups[0].mean - mean(A8)) < 1e-9 && Math.abs(r.res.groups[1].mean - mean(B8)) < 1e-9);
    assert.match(text, new RegExp(`Control\\s+8\\s+${mean(A8).toFixed(1)}`)); assert.match(text, new RegExp(`Treated\\s+8\\s+${mean(B8).toFixed(1)}`));
    assert.ok(await p.evaluate(() => !!document.querySelector('#qpane .qp-res svg')), 'the figure');
    assert.deepEqual(await p.evaluate(() => [0, 1].map(j => window.TallyApp.table().cols[j].name)), ['Control', 'Treated'], 'row 1 became the titles');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('bug c: a double-click on a cell opens its editor, as Enter does', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => window.Grid.paste(t), WIDE);
    await p.dblclick('#data .gc[data-r="2"][data-c="1"]');
    assert.equal(await p.evaluate(() => { const e = document.querySelector('#data .gedit'); return e ? e.value : null; }), '6.1');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('bug d: the Figures page selects show one arrow (the drawn chevron, no engine arrow), and the page logs no console error', async () => {
  const { b, p, errors } = await open();
  const logged = []; p.on('console', m => { if (m.type() === 'error') logged.push(m.text()); });
  try {
    await p.evaluate(t => window.Grid.paste(t), WIDE);
    await choose(p, 'two', "Welch's t-test");
    await p.click('#qpane [data-go="figures"]');
    await p.waitForSelector('#figures select.box');
    const sels = await p.evaluate(() => [...document.querySelectorAll('#figures select.box')].map(s => { const cs = getComputedStyle(s), pa = s.parentElement;
      return { appearance: cs.appearance, webkit: cs.webkitAppearance, chevron: /^url\(/.test(cs.backgroundImage) && cs.backgroundRepeat === 'no-repeat', after: getComputedStyle(pa, '::after').content, before: getComputedStyle(pa, '::before').content, text: /[▾▼⌄˅]/.test(s.textContent) }; }));
    assert.ok(sels.length >= 3, 'the Measure, Mark and Place selects');
    for (const x of sels) assert.deepEqual(x, { appearance: 'none', webkit: 'none', chevron: true, after: 'none', before: 'none', text: false });
    assert.deepEqual([errors, logged], [[], []]);
  } finally { await b.close(); }
});
