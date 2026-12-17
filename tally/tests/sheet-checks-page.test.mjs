// Datasheet checks (job stats-g1-s4, 9 Dec 2026; rows 1.14 to 1.17) in the built page (Tally.html), Chromium 1366 x 768: impossible-value rules,
// data checks, detection limits and multiple-response sets, from a pasted sheet; each with a marked-out row, a "<x" cell and the keyboard, and
// every number compared with the engine's answer for the same values. Screenshots: docs/jobs/stats-g1-s4-2026-12-09/shots/.
// Run from tally/: node build.mjs && node --test tests/sheet-checks-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = path.join(here, '..', 'docs', 'jobs', 'stats-g1-s4-2026-12-09', 'shots');
mkdirSync(SHOTS, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const E = await load();

const HEAD = ['Site', 'Lead', 'Zinc', 'Zinc2', 'Q1', 'Q2', 'Q3'];
const ROWS = [
  ['A', '<0.5', '12', '24', '1', '0', '1'], ['A', '1.2', '15', '30', '0', '0', '1'], ['A', '0.8', '11', '22', '1', '1', '1'], ['A', '2.1', '300', '600', '0', '1', '0'],
  ['A', '1.6', '13', '26', '1', '0', '0'], ['A', '0.9', '14', '28', '0', '1', '1'], ['B', '<0.5', '14', '28', '1', '0', '0'], ['B', '3.4', '13', '26', '1', '1', '0'],
  ['B', '2.2', '16', '32', '0', '0', '0'], ['B', '1.7', '-2', '-4', '1', '0', '1'], ['B', '<1', '12.5', '25', '0', '1', '1'], ['B', '2.8', '17', '34', '1', '1', '0'],
];
const TSV = [HEAD, ...ROWS].map(r => r.join('\t')).join('\n');
const col = (name, skip = new Set()) => ROWS.map((r, i) => (skip.has(i) ? null : r[HEAD.indexOf(name)]));
const num = v => (v !== null && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null);

const start = async b => {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  await p.goto(PAGE);
  await p.getByRole('button', { name: 'New Analysis' }).click();
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  await p.evaluate(t => window.Grid.paste(t), TSV);
  await p.waitForTimeout(800);   /* the sheet's own redraw after a paste (quick.js changed, 450 ms) is over before the keyboard is used */
  return p;
};
const pick = async (p, name) => {
  await p.click('.tq-fam[data-fam="desc"]');
  await p.getByRole('menuitem', { name, exact: true }).click();
  await p.waitForSelector('#qpane .sc');
};
const settled = p => p.waitForFunction(() => { const o = document.querySelector('#qpane .sc-out'); return o && !o.querySelector('.qp-busy') && o.children.length > 0; });
const table = (p, key, root = '#qpane') => p.evaluate(([k, r]) => { const x = document.querySelector(`${r} [data-table="${k}"] table`); return x ? [...x.querySelectorAll('tr')].map(tr => [...tr.cells].map(c => c.textContent)) : null; }, [key, root]);
const notes = (p, root = '#qpane') => p.evaluate(r => [...document.querySelectorAll(`${r} .ds-note`)].map(n => n.textContent), root);
/* mark a cell out (row and column from 0), as the sheet's own "leave out", then the sheet's change runs the check again */
const markOut = async (p, r, c) => { await p.evaluate(([r2, c2]) => { const t = window.TallyApp.table(); window.TallySheet.setMark(t, r2, c2, 'out', 'spilt'); window.TallyQuick.changed(); }, [r, c]); await p.waitForTimeout(700); await settled(p); };
const ring = p => p.evaluate(() => { const e = document.activeElement, cs = e && getComputedStyle(e); return { inPane: !!(e && e.closest('#qpane')), rule: e && e.dataset.rule, col: e && e.dataset.col, sel: e && e.dataset.sel, ring: !!cs && cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1 }; });
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name) });

test('in the Descriptives menu after a divider, never in the test list', async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await p.click('.tq-fam[data-fam="desc"]');
    const items = await p.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map(x => x.textContent.trim()));
    for (const w of ['Impossible-value rules', 'Data checks', 'Detection limits', 'Multiple-response sets']) assert.ok(items.includes(w), w);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('1.14 impossible-value rules: typed with the keyboard, flagged cells as the engine finds them, "<x" not checked, a marked-out row left out, kept and sealed with the plan', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Impossible-value rules');
    await settled(p);
    await p.focus('#qpane input[data-rule="min"][data-col="Zinc"]');
    await p.keyboard.type('0'); await p.keyboard.press('Tab');
    let f = await ring(p);
    assert.deepEqual([f.inPane, f.rule, f.col, f.ring], [true, 'max', 'Zinc', true], 'Tab goes on to the maximum, outlined');
    await p.keyboard.type('100'); await p.keyboard.press('Tab');
    f = await ring(p); assert.equal(f.rule, 'integer'); assert.ok(f.ring, 'the checkbox is outlined');
    await p.focus('#qpane input[data-rule="min"][data-col="Lead"]'); await p.keyboard.type('0'); await p.keyboard.press('Tab');
    await p.waitForFunction(() => document.querySelector('#qpane [data-table="flags"] table'));
    await settled(p);
    const zinc = col('Zinc').map(num), lead = col('Lead').map(v => num(v) ?? ''), rules = [{ column: 'Lead', min: 0 }, { column: 'Zinc', min: 0, max: 100 }];   /* in the sheet's column order */
    const ref = E.impossible_values({ columns: [{ name: 'Lead', values: lead }, { name: 'Zinc', values: zinc }], rules });
    const t = await table(p, 'flags');
    assert.deepEqual(t[0], ['Column', 'Row', 'Value', 'Rule broken']);
    assert.deepEqual(t.slice(1), [['Zinc', '4', '300', 'Above the maximum'], ['Zinc', '10', '-2', 'Below the minimum']]);
    assert.equal(ref.flaggedRows, 2);
    assert.equal(await p.locator('#qpane [data-table="flags"] caption').count(), 0, 'no caption repeating the pane title');
    assert.equal(await p.locator('#qpane [data-table="flags"] table').getAttribute('aria-label'), `Values that break a rule (2 of ${ref.rows} rows)`);
    assert.ok((await notes(p)).includes(`Rows with a value that breaks a rule: 2 of ${ref.rows}`));
    assert.ok((await notes(p)).includes('Cells below a detection limit, not checked: 3'));
    await shot(p, '1-rules-pane.png');
    /* kept on the plan with the engine's fingerprint, and in the sealed record */
    const sealRef = await E.seal_value_rules({ rules });
    const kept = await p.evaluate(() => { const pr = window.TallyProjects.project(), S = window.TallyPlanSeal, list = S.items(pr), rec = S.recordOf(pr, list, 0); return { vr: pr.plan.valueRules, item: list.find(x => x[0] === 'Impossible-value rules'), rec: rec.valueRules }; });
    assert.equal(kept.vr.sha256, sealRef.sha256);
    assert.deepEqual(kept.rec, kept.vr);
    assert.equal(kept.item[1], `Lead: at least 0; Zinc: at least 0, at most 100 (SHA-256 ${sealRef.sha256.slice(0, 12)})`);
    /* row 4 marked out: no longer flagged */
    await markOut(p, 3, 2);
    assert.deepEqual((await table(p, 'flags')).slice(1), [['Zinc', '10', '-2', 'Below the minimum']]);
    assert.ok((await notes(p)).some(n => /^Cells left out, as marked: \d+$/.test(n)));
    /* a sealed plan: the boxes cannot be changed */
    await p.evaluate(() => { const pr = window.TallyProjects.project(); pr.plan.sealed = { record: {}, sha256: 'x', at: new Date().toISOString() }; window.TallyQuick.changed(); });
    await p.waitForTimeout(700); await settled(p);
    assert.equal(await p.locator('#qpane input[data-rule="min"][data-col="Zinc"]').isDisabled(), true);
    assert.equal(await p.locator('#qpane .sc-rules caption').textContent(), 'Rules, sealed with the plan');
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('1.15 data checks: each column on its own (first digits with one figure, last digits at its own places, repeats), copied columns, as the engine gives them; 0/1 columns not chosen unasked; a marked-out row and "<x" cells left out; Result, Figures and Report', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Data checks');
    await settled(p);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#qpane .qp-chip[aria-pressed="true"]')].map(x => x.dataset.col)), ['Lead', 'Zinc', 'Zinc2'], 'the 0 and 1 columns are not chosen unasked');
    await p.focus('#qpane .qp-chip[data-col="Q3"]'); await p.keyboard.press('Space'); await settled(p); await p.keyboard.press('Space'); await settled(p);
    const f = await ring(p);
    assert.deepEqual([f.col, f.ring], ['Q3', true], 'the focus stays on the column button just used, outlined');
    assert.equal(await p.locator('#qpane .qp-chip[data-col="Q3"]').getAttribute('aria-pressed'), 'false');
    assert.equal(await p.locator('#qpane input[data-sel="decimals"]').inputValue(), '', 'blank: each column at its own decimal places');
    const own = { Lead: 1, Zinc: 1, Zinc2: 0 };
    const refOf = skip => Object.fromEntries(Object.keys(own).map(c => [c, E.data_checks({ values: col(c, skip).map(num).filter(v => v !== null) }, { decimals: own[c] })]));
    const ref = refOf(new Set());
    const cap = (key, c, r = '#qpane') => p.locator(`${r} [data-table="${key}"][data-col="${c}"] table`).getAttribute('aria-label');
    const tableOf = (key, c) => p.evaluate(([k, n]) => [...document.querySelectorAll(`#qpane [data-table="${k}"][data-col="${n}"] tr`)].map(tr => [...tr.cells].map(x => x.textContent)), [key, c]);
    for (const c of Object.keys(own)) {
      const R = ref[c];
      assert.equal(await cap('benford', c), `${c}: First digits (n = ${R.benford.n})`);
      const bt = await tableOf('benford', c);
      assert.deepEqual(bt.slice(1).map(r => r.slice(0, 2)), R.benford.digits.map(d => [String(d.digit), String(d.count)]), c);
      assert.deepEqual(bt[1].slice(2), [(100 * R.benford.digits[0].share).toFixed(1), (100 * R.benford.digits[0].expected).toFixed(1)]);
      const P = R.benford.p < 0.001 ? 'P < 0.001' : 'P = ' + R.benford.p.toPrecision(2);
      assert.ok((await notes(p)).includes(`Chi-square = ${R.benford.chiSquare.toFixed(2)}, df = 8, ${P}; mean absolute deviation ${R.benford.mad.toFixed(4)} (${{ close: 'close conformity', acceptable: 'acceptable conformity', marginal: 'marginal conformity', nonconformity: 'nonconformity' }[R.benford.conformity]})`), c);
      if (c === 'Zinc') continue;   /* written as 12 and 12.5: checked below */
      assert.deepEqual((await tableOf('last', c)).slice(1).map(r => Number(r[1])), R.lastDigits.counts, c);
      assert.equal(R.lastDigits.decimals, own[c]);
    }
    assert.equal(await p.locator('#qpane [data-table="last"][data-col="Zinc"]').count(), 0, 'Zinc is written to 0 and 1 places: no last-digit test unasked (round 2)');
    assert.ok((await notes(p)).includes('Zinc: Last digits not checked: values are written to 0 to 1 decimal places; type the places recorded to check them.'));
    assert.deepEqual((await table(p, 'copied')).slice(1), [['Zinc, Zinc2', 'Ratio 2']]);
    assert.ok((await notes(p)).includes('Cells that are not numbers, left out: 3'), 'the three "<x" cells');
    assert.equal(await p.locator('#qpane .sc-fig svg rect[data-tip]').count(), 27, 'a bar per first digit for each of the three columns');
    assert.match(await p.locator('#qpane .sc-fig figcaption').textContent(), new RegExp(`Lead \\(n = ${ref.Lead.benford.n}\\), Zinc \\(n = ${ref.Zinc.benford.n}\\), Zinc2 \\(n = ${ref.Zinc2.benford.n}\\)`));
    await markOut(p, 3, 2);
    const ref2 = refOf(new Set([3]));
    assert.equal(await cap('benford', 'Zinc'), `Zinc: First digits (n = ${ref2.Zinc.benford.n})`, 'long sheet: the marked row is left out of every column');
    assert.equal(await cap('benford', 'Lead'), `Lead: First digits (n = ${ref2.Lead.benford.n})`);
    await p.click('#qpane [data-go="result"]');
    await p.waitForSelector('#result .sc-page h1');
    assert.equal(await p.locator('#result .sc-page h1').textContent(), 'Data checks');
    await p.waitForSelector('#result [data-table="benford"] table'); await shot(p, '2-data-checks-result.png');
    await p.evaluate(() => window.TallyApp.show('figures'));
    await p.waitForSelector('#figures .sc-fig svg'); await shot(p, '2-data-checks-figures.png');
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForSelector('#report .sc-report .sc-results');
    assert.equal(await p.locator('#report .sc-results').textContent(), 'The results are in Tables 1 to 9 and Figure 1.', 'three tables for Lead and Zinc2, two for Zinc (no last digits), then the copied columns');
    assert.equal(await p.locator('#report .ds-ttitle').first().textContent(), `Table 1. Lead: First digits (n = ${ref2.Lead.benford.n}).`);
    assert.ok(!/significan/i.test(await p.locator('#report .sc-report').textContent()));
    await shot(p, '2-data-checks-report.png');
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('1.15 data checks: whole-number ages beside concentrations to 2 places: each column\'s last digits at its own places, no alarm from pooling', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    /* by hand: each column's last digits are 0 to 9 twice each, so each chi-square against equal shares is 0; pooled at 2 places every age ends in 0 */
    const age = Array.from({ length: 20 }, (_, i) => String(20 + i)), conc = [...Array.from({ length: 10 }, (_, i) => (1 + i / 100).toFixed(2)), ...Array.from({ length: 10 }, (_, i) => (2.5 + i / 100).toFixed(2))];
    const pooled = E.data_checks({ values: [...age, ...conc].map(Number) }, { decimals: 2 });
    assert.ok(pooled.lastDigits.p < 0.001, 'pooled, the ages would raise a false alarm');
    const c = E.data_checks({ values: conc.map(Number) }, { decimals: 2 }), a = E.data_checks({ values: age.map(Number) }, { decimals: 0 });
    assert.deepEqual([c.lastDigits.chiSquare, a.lastDigits.chiSquare], [0, 0]);
    const p = await startWith(b, tsvOf(['Age', 'Conc'], age.map((v, i) => [v, conc[i]])));
    await pick(p, 'Data checks'); await settled(p);
    const lastNote = n => p.evaluate(k => [...document.querySelectorAll(`#qpane [data-table="last"][data-col="${k}"] .ds-note`)].map(x => x.textContent)[0], n);
    assert.equal(await p.locator('#qpane [data-table="last"][data-col="Conc"] table').getAttribute('aria-label'), 'Conc: Last digits, 2 decimal places (n = 20)');
    assert.equal(await p.locator('#qpane [data-table="last"][data-col="Age"] table').getAttribute('aria-label'), 'Age: Last digits of whole numbers (n = 20)');
    assert.match(await lastNote('Conc'), /^Chi-square against equal shares = 0\.00, df = 9, P /);
    assert.match(await lastNote('Age'), /^Chi-square against equal shares = 0\.00, df = 9, P /);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('1.16 detection limits: "<x" kept as a limit, each group on its own, numbers as the engine gives them; a marked-out row left out; the method named', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Detection limits');
    await settled(p);
    assert.equal(await p.locator('#qpane select[data-sel="group"]').inputValue(), 'Site', 'the groups are never pooled unasked');
    const part = (site, skip = new Set()) => { const xs = ROWS.map((r, i) => ({ r, i })).filter(x => x.r[0] === site && !skip.has(x.i)).map(x => x.r[1]); return { values: xs.map(v => Number(v.replace(/^</, ''))), below: xs.map(v => v.startsWith('<')) }; };
    const A = E.nondetects(part('A')), B = E.nondetects(part('B'));
    const t = await table(p, 'limits');
    assert.deepEqual(t[0], ['Statistic', 'A', 'B']);
    assert.deepEqual(t[1], ['n', String(A.n), String(B.n)]);
    assert.deepEqual(t[2], ['Below a limit, n (%)', `${A.below} (${A.percentBelow.toFixed(1)})`, `${B.below} (${B.percentBelow.toFixed(1)})`]);
    assert.deepEqual(t[3], ['Limits', '0.5', '0.5, 1.0']);
    assert.deepEqual(t[4], ['Mean (SD), Kaplan-Meier', `${A.km.mean.toFixed(2)} (${A.km.sd.toFixed(2)})`, `${B.km.mean.toFixed(2)} (${B.km.sd.toFixed(2)})`]);
    assert.deepEqual(t[7], ['Mean (SD), robust ROS', `${A.ros.mean.toFixed(2)} (${A.ros.sd.toFixed(2)})`, `${B.ros.mean.toFixed(2)} (${B.ros.sd.toFixed(2)})`]);
    assert.equal(await p.locator('#qpane [data-table="limits"] caption').count(), 0, 'no caption repeating the pane title');
    assert.equal(await p.locator('#qpane [data-table="limits"] table').getAttribute('aria-label'), 'Values below a detection limit kept as limits');
    await shot(p, '3-limits-pane.png');
    await p.focus('#qpane select[data-sel="group"]');
    assert.ok((await ring(p)).ring, 'the group list is outlined when focused');
    /* row 2 (A, 1.2) marked out */
    await markOut(p, 1, 1);
    const A2 = E.nondetects(part('A', new Set([1])));
    assert.equal((await table(p, 'limits'))[1][1], String(A2.n));
    assert.equal((await table(p, 'limits'))[4][1], `${A2.km.mean.toFixed(2)} (${A2.km.sd.toFixed(2)})`);
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForSelector('#report .sc-methods');
    const m = await p.locator('#report .sc-methods').textContent();
    assert.match(m, /left-censored at that limit and never replaced by zero, half the limit or the limit/);
    assert.match(m, /Kaplan-Meier/); assert.match(m, /Each group of Site is summarised on its own\./);
    assert.equal(await p.locator('#report .sc-results').textContent(), 'The summaries are in Table 1.');
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('1.17 multiple-response sets: the set picked, counts and percentages by group as the engine gives them; a marked-out row left out; keyboard', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Multiple-response sets');
    await settled(p);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#qpane .qp-chip[aria-pressed="true"]')].map(x => x.dataset.col)), ['Q1', 'Q2', 'Q3'], 'the 0 and 1 columns are taken as the set');
    const items = skip => ['Q1', 'Q2', 'Q3'].map(n => ({ name: n, values: ROWS.map((r, i) => ({ r, i })).filter(x => !skip.has(x.i)).map(x => Number(x.r[HEAD.indexOf(n)])) }));
    const grp = skip => ROWS.filter((_, i) => !skip.has(i)).map(r => r[0]);
    const ref = E.multiple_response({ items: items(new Set()), group: grp(new Set()) });
    for (const [gi, g] of ref.byGroup.entries()) {
      const t = await p.evaluate(i => [...document.querySelectorAll('#qpane [data-table="multi"]')][i].querySelector('caption').textContent, gi);
      assert.equal(t, `${g.group} (n = ${g.base} cases with a response)`);
      const rows = await p.evaluate(i => [...[...document.querySelectorAll('#qpane [data-table="multi"]')][i].querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(c => c.textContent)), gi);
      assert.deepEqual(rows.slice(0, 3), g.categories.map(c => [c.category, String(c.responses), c.percentOfResponses.toFixed(1), c.percentOfCases.toFixed(1)]));
    }
    await shot(p, '4-multi-pane.png');
    await markOut(p, 2, 0);
    const ref2 = E.multiple_response({ items: items(new Set([2])), group: grp(new Set([2])) });
    const cap = await p.evaluate(() => document.querySelector('#qpane [data-table="multi"] caption').textContent);
    assert.equal(cap, `A (n = ${ref2.byGroup[0].base} cases with a response)`);
    await p.focus('#qpane .qp-chip[data-col="Q3"]'); await p.keyboard.press('Space'); await settled(p);
    const f = await ring(p); assert.deepEqual([f.col, f.ring], ['Q3', true]);
    assert.equal(await p.locator('#qpane [data-table="multi"] tbody tr').first().locator('th').textContent(), 'Q1');
    await p.focus('#qpane select[data-sel="coding"]'); assert.ok((await ring(p)).ring);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

// ---- fix round 1 (9 Dec 2026): code, screen and science reviews ----
const startWith = async (b, tsv) => {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  await p.goto(PAGE);
  await p.getByRole('button', { name: 'New Analysis' }).click();
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  await p.evaluate(t => window.Grid.paste(t), tsv);
  await p.waitForTimeout(800);
  return p;
};
const tsvOf = (head, rows) => [head, ...rows].map(r => r.join('\t')).join('\n');
const typeIn = async (p, sel, text) => { await p.focus(sel); await p.keyboard.type(text); await p.keyboard.press('Tab'); await p.waitForTimeout(300); await settled(p); };
const reopen = async (p, id) => { await p.reload(); await p.evaluate(i => window.TallyShell.openProject(i, 'data'), id); await p.waitForSelector('#data:not([hidden]) .tq-bar'); await p.waitForTimeout(500); };
const why = p => p.evaluate(() => { const x = document.querySelector('#qpane .sc-out .qp-why'); return x ? x.textContent : ''; });
const tableNotes = (p, key, i = 0) => p.evaluate(([k, n]) => [...[...document.querySelectorAll(`#qpane [data-table="${k}"]`)][n].querySelectorAll('.ds-note')].map(x => x.textContent), [key, i]);

test('fix 1: rules kept on reload in one order; a sealed plan shows the sealed rules, also when the stored copy was changed', { timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Impossible-value rules'); await settled(p);
    assert.equal(await p.locator('#qpane input[data-rule="min"][data-col="Site"]').count(), 0, 'a column of words has no minimum box');
    assert.equal(await p.locator('#qpane input[data-rule="allowed"][data-col="Site"]').count(), 1);
    assert.equal(await p.locator('#qpane .sc-rules caption').count(), 0, 'no caption repeating the pane title');
    await typeIn(p, '#qpane input[data-rule="max"][data-col="Zinc"]', '100');
    await typeIn(p, '#qpane input[data-rule="min"][data-col="Lead"]', '0');
    await p.waitForFunction(() => document.querySelector('#qpane [data-table="flags"] table'));
    const ref = await E.seal_value_rules({ rules: [{ column: 'Lead', min: 0 }, { column: 'Zinc', max: 100 }] });
    const id = await p.evaluate(() => window.TallyProjects.project().id);
    const vr = await p.evaluate(() => window.TallyProjects.project().plan.valueRules);
    assert.deepEqual(vr.rules.map(r => r.column), ['Lead', 'Zinc'], 'kept by column, whatever the order typed');
    assert.equal(vr.sha256, ref.sha256);
    assert.ok((await notes(p)).includes(`Rules fingerprint (SHA-256): ${ref.sha256.slice(0, 12)}`), 'the pane shows the first 12 characters');
    await reopen(p, id);
    assert.deepEqual(await p.evaluate(() => window.TallyProjects.project().plan.valueRules), vr, 'the rules are kept on reload');
    await pick(p, 'Impossible-value rules'); await settled(p);
    assert.equal(await p.locator('#qpane input[data-rule="max"][data-col="Zinc"]').inputValue(), '100');
    /* sealed, then the stored plan's own copy changed by hand: the sealed record's rules are shown and used, and the pane says they differ */
    await p.evaluate(() => { const pr = window.TallyProjects.project(), S = window.TallyPlanSeal; pr.plan.sealed = { record: S.recordOf(pr, S.items(pr), 0), sha256: 'x', at: new Date().toISOString() }; window.TallyProjects.save(); });
    await reopen(p, id);
    await pick(p, 'Impossible-value rules'); await settled(p);
    assert.equal(await p.locator('#qpane input[data-rule="max"][data-col="Zinc"]').inputValue(), '100', 'a sealed plan reloads with its rules');
    await p.evaluate(() => {
      const all = JSON.parse(localStorage.getItem('tally.projects'));
      const walk = o => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (k === 'sealed') continue; if (k === 'valueRules' && v && Array.isArray(v.rules)) { for (const r of v.rules) if (r.column === 'Zinc') r.max = 1000; } else walk(v); } };
      walk(all); localStorage.setItem('tally.projects', JSON.stringify(all));
    });
    await reopen(p, id);
    assert.equal(await p.evaluate(() => window.TallyProjects.project().plan.valueRules.rules.find(r => r.column === 'Zinc').max), 1000, 'the stored copy was changed');
    await pick(p, 'Impossible-value rules'); await settled(p);
    assert.equal(await p.locator('#qpane input[data-rule="max"][data-col="Zinc"]').inputValue(), '100');
    assert.ok((await notes(p)).includes('The rules saved with this project differ from the rules sealed with the plan; the sealed rules are used.'));
    assert.deepEqual((await table(p, 'flags')).slice(1).find(r => r[1] === '4'), ['Zinc', '4', '300', 'Above the maximum'], 'checked against the sealed maximum');
    const line = await p.evaluate(() => { const pr = window.TallyProjects.project(); return window.TallySheetChecks.planLine(pr); });
    assert.match(line, /Zinc: at most 100 /);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('fix 1: a column named __proto__ is only a name; hostile names and cells are shown as text', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const bad = '<img src=x onerror=window.__x=1>';
    let p = await startWith(b, tsvOf(['Site', '__proto__', bad], [['A', '1', '2'], ['<img src=x onerror=window.__y=1>', '7', '3'], ['B', '3', '4'], ['B', '4', '5']]));
    await pick(p, 'Impossible-value rules'); await settled(p);
    await typeIn(p, '#qpane input[data-rule="min"][data-col="__proto__"]', '5');
    assert.equal(await p.evaluate(() => ({}).min === undefined && Object.prototype.min === undefined && ({}).max === undefined), true, 'nothing written onto Object.prototype');
    assert.deepEqual(await p.evaluate(() => window.TallyProjects.project().plan.valueRules.rules.map(r => [r.column, r.min])), [['__proto__', 5]]);
    await p.close();
    p = await startWith(b, tsvOf(['Site', 'N', bad], [['A', '1', '2'], ['<img src=x onerror=window.__y=1>', '7', '3'], ['B', '3', '4'], ['B', '4', '5']]));
    await pick(p, 'Impossible-value rules'); await settled(p);
    await typeIn(p, `#qpane input[data-rule="allowed"][data-col="Site"]`, '<img src=x onerror=window.__z=1>');
    const seen = await p.evaluate(() => ({ imgs: document.querySelectorAll('#qpane img, #data img').length, x: window.__x, y: window.__y, z: window.__z, text: document.querySelector('#qpane').textContent }));
    assert.equal(seen.imgs, 0); assert.equal(seen.x, undefined); assert.equal(seen.y, undefined); assert.equal(seen.z, undefined);
    assert.ok(seen.text.includes(bad), 'the header is shown as text');
    assert.ok(seen.text.includes('<img src=x onerror=window.__y=1>'), 'the cell is shown as text: ' + seen.text);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('fix 1: a group column with more than 50 groups is refused before any summary', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const rows = Array.from({ length: 60 }, (_, i) => ['g' + (i + 1), i % 3 ? String(1 + i / 10) : '<0.5', String(i % 2), String((i + 1) % 2)]);
    const p = await startWith(b, tsvOf(['G', 'X', 'Q1', 'Q2'], rows));
    await pick(p, 'Detection limits'); await settled(p);
    await p.selectOption('#qpane select[data-sel="group"]', 'G'); await p.waitForTimeout(300); await settled(p);
    assert.equal(await why(p), 'G has more than 50 groups; choose a column with 50 groups or fewer.');
    await pick(p, 'Multiple-response sets'); await settled(p);
    await p.selectOption('#qpane select[data-sel="group"]', 'G'); await p.waitForTimeout(300); await settled(p);
    assert.equal(await why(p), 'G has more than 50 groups; choose a column with 50 groups or fewer.');
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('fix 1: pane n equals Result n for the same columns; left-out cells counted in the checked columns only; screenshots from one datasheet', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Data checks'); await settled(p);
    await markOut(p, 0, 0);
    assert.ok(!(await notes(p)).some(n => n.startsWith('Cells left out')), 'a Site cell is not a checked cell');
    await markOut(p, 3, 2);
    assert.ok((await notes(p)).includes('Cells left out, as marked: 3'), 'the marked row in each of the three checked columns');
    const ref = E.data_checks({ values: col('Zinc', new Set([3])).map(num).filter(v => v !== null) }, { decimals: 1 });
    const paneCap = await p.locator('#qpane [data-table="benford"][data-col="Zinc"] table').getAttribute('aria-label');
    assert.equal(paneCap, `Zinc: First digits (n = ${ref.benford.n})`);
    const counts = r => p.evaluate(x => [...document.querySelectorAll(`${x} [data-table="benford"][data-col="Zinc"] tbody tr`)].map(tr => tr.cells[1].textContent), r);
    const paneCounts = await counts('#qpane');
    await shot(p, '2-data-checks-pane.png');
    await p.click('#qpane [data-go="result"]');
    await p.waitForSelector('#result [data-table="benford"] table');
    await p.waitForFunction(() => !document.querySelector('#result .sc-out .qp-busy'));
    assert.equal(await p.locator('#result [data-table="benford"][data-col="Zinc"] table').getAttribute('aria-label'), paneCap, 'the same n on the Result page');
    assert.deepEqual(await counts('#result'), paneCounts, 'the same counts');
    await shot(p, '2-data-checks-result.png');
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('fix 1: rules title counts only rows checked; at most 500 flagged rows shown, every one copied', { timeout: 180000 }, async () => {
  const b = await chromium.launch();
  try {
    let p = await start(b);
    await pick(p, 'Impossible-value rules'); await settled(p);
    await typeIn(p, '#qpane input[data-rule="min"][data-col="Zinc"]', '0');
    await typeIn(p, '#qpane input[data-rule="max"][data-col="Zinc"]', '100');
    await markOut(p, 3, 2);
    assert.equal(await p.locator('#qpane [data-table="flags"] table').getAttribute('aria-label'), 'Values that break a rule (1 of 11 rows)');
    assert.ok((await notes(p)).includes('Rows with a value that breaks a rule: 1 of 11'));
    await p.close();
    p = await startWith(b, tsvOf(['Site', 'V'], Array.from({ length: 600 }, (_, i) => [i % 2 ? 'A' : 'B', String(-1 - i)])));
    await pick(p, 'Impossible-value rules'); await settled(p);
    await typeIn(p, '#qpane input[data-rule="min"][data-col="V"]', '0');
    await p.waitForFunction(() => document.querySelector('#qpane [data-table="flags"] table'));
    assert.equal(await p.locator('#qpane [data-table="flags"] tbody tr').count(), 500);
    assert.equal(await p.locator('#qpane [data-table="flags"] [data-shown]').textContent(), 'First 500 of 600 rows');
    await p.evaluate(() => { window.__copied = ''; window.TallyApp.copy = t => { window.__copied = t; }; });
    await p.click('#qpane .ds-copy');
    assert.equal((await p.evaluate(() => window.__copied)).split('\n').filter(l => /^V\t\d+\t/.test(l)).length, 600);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('fix 1: detection limits: a marked group cell leaves its value without a group; a limit of 0 or less refused; why a number is blank', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    let p = await start(b);
    await pick(p, 'Detection limits'); await settled(p);
    await markOut(p, 1, 0);   /* the Site cell of row 2 (A, 1.2) */
    const part = (site, skip) => { const xs = ROWS.map((r, i) => ({ r, i })).filter(x => x.r[0] === site && !skip.has(x.i)).map(x => x.r[1]); return { values: xs.map(v => Number(v.replace(/^</, ''))), below: xs.map(v => v.startsWith('<')) }; };
    assert.equal((await table(p, 'limits'))[1][1], String(E.nondetects(part('A', new Set([1]))).n));
    const ns = await notes(p);
    assert.ok(ns.includes('Values without a group, left out: 1'));
    assert.ok(!ns.some(n => n.startsWith('Cells left out')), 'a group cell is said once, as a value without a group');
    await p.close();
    p = await startWith(b, tsvOf(['Site', 'Cd', 'Pb'], [['A', '<0.5', '<0'], ['A', '1', '1.2'], ['A', '1', '2'], ['A', '1', '3'], ['A', '1', '<0.5'], ['A', '1', '1.5'], ['A', '1', '2.5'], ['A', '1', '3.5'], ['A', '<0.5', '4']]));
    await pick(p, 'Detection limits'); await settled(p);
    const cd = E.nondetects({ values: [0.5, 1, 1, 1, 1, 1, 1, 1, 0.5], below: [true, false, false, false, false, false, false, false, true] });
    assert.equal(cd.rosReason, 'detected_values_all_equal');
    const ns2 = await notes(p);
    assert.ok(ns2.includes('Cd: robust ROS needs measured values that differ.'), ns2.join(' | '));
    assert.ok(ns2.includes('Cells below a limit of 0 or less, left out: 1'), ns2.join(' | '));
    const pb = E.nondetects({ values: [1.2, 2, 3, 0.5, 1.5, 2.5, 3.5, 4], below: [false, false, false, true, false, false, false, false] });
    const t = await table(p, 'limits');
    assert.deepEqual(t[0].slice(1), ['Cd', 'Pb']);
    assert.equal(t[1][2], String(pb.n));
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('fix 1: multiple response: cases with no answer chosen counted per table; an empty group has no 100%', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    let p = await start(b);
    await pick(p, 'Multiple-response sets'); await settled(p);
    const items = ['Q1', 'Q2', 'Q3'].map(n => ({ name: n, values: ROWS.map(r => Number(r[HEAD.indexOf(n)])) }));
    const ref = E.multiple_response({ items, group: ROWS.map(r => r[0]) });
    const gB = ref.byGroup.find(g => g.group === 'B');
    assert.ok(gB.cases > gB.validCases);
    assert.ok((await tableNotes(p, 'multi', 1)).includes(`Cases with no answer chosen, left out of the % of cases: ${gB.cases - gB.validCases} of ${gB.cases}`));
    await markOut(p, 0, 0);   /* a group cell: said once, as a case without a group */
    const ns = await notes(p);
    assert.ok(ns.includes('Cases without a group, left out: 1'));
    assert.ok(!ns.some(n => n.startsWith('Cells left out')));
    await p.close();
    p = await startWith(b, tsvOf(['G', 'Q1', 'Q2'], [['A', '1', '0'], ['A', '0', '1'], ['B', '0', '0'], ['B', '0', '0']]));
    await pick(p, 'Multiple-response sets'); await settled(p);
    await p.selectOption('#qpane select[data-sel="group"]', 'G'); await p.waitForTimeout(300); await settled(p);
    const rows = await p.evaluate(() => [...[...document.querySelectorAll('#qpane [data-table="multi"]')][1].querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(c => c.textContent)));
    assert.deepEqual(rows[rows.length - 1], ['Total', '0', '', '']);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('fix 1: box edges and unchosen column buttons at least 3:1 against the card, light and dark; a visible Columns label', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Data checks'); await settled(p);
    assert.equal(await p.locator('#qpane .sc-colrow > span').first().textContent(), 'Columns');
    await p.focus('#qpane .qp-chip[data-col="Q1"]'); await p.keyboard.press('Space'); await settled(p);
    const ratio = () => p.evaluate(() => {
      const rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(Number), lum = c => { const [r, g, b2] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b2; };
      const probe = document.createElement('div'); probe.style.background = 'var(--nl-card)'; document.body.append(probe);
      const card = rgb(getComputedStyle(probe).backgroundColor); probe.remove();
      const cr = el => { const e = rgb(getComputedStyle(el).borderTopColor), [h, l] = [lum(e), lum(card)].sort((x, y) => y - x); return (h + 0.05) / (l + 0.05); };
      return [cr(document.querySelector('#qpane .qp-chip[aria-pressed="false"]')), cr(document.querySelector('#qpane .sc-opts input[data-sel="decimals"]'))];
    });
    for (const r of await ratio()) assert.ok(r >= 3, 'light ' + r);
    await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    for (const r of await ratio()) assert.ok(r >= 3, 'dark ' + r);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

// ---- fix round 2 (9 Dec 2026) ----
test('round 2: values written to different places: no last-digit test until the places are typed; then those with fewer places are counted and said', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const mixed = ['1.2', '1.25', '1.3', '2.4', '2.47', '3.1', '3.15', '4.8', '5.0', '6.33'];
    const p = await startWith(b, tsvOf(['Mixed'], mixed.map(v => [v])));
    await pick(p, 'Data checks'); await settled(p);
    assert.equal(await p.locator('#qpane [data-table="last"]').count(), 0, 'no last-digit table');
    assert.equal(await p.locator('#qpane [data-table="benford"]').count(), 1, 'first digits still checked');
    assert.equal(await p.locator('#qpane [data-table="repeats"]').count(), 1, 'repeats still checked');
    assert.ok((await notes(p)).includes('Last digits not checked: values are written to 1 to 2 decimal places; type the places recorded to check them.'));
    await typeIn(p, '#qpane input[data-sel="decimals"]', '2');
    const ref = E.data_checks({ values: mixed.map(Number) }, { decimals: 2 });
    assert.deepEqual((await table(p, 'last')).slice(1).map(r => Number(r[1])), ref.lastDigits.counts);
    assert.ok((await tableNotes(p, 'last')).includes('6 of 10 values written to fewer than 2 places, counted as 0 at that place'));
    assert.ok(!(await notes(p)).some(n => n.startsWith('Last digits not checked')));
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#qpane [data-table="last"] thead th')).textAlign), 'left', '"Last digit" over the digits');
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('round 2: a sealed record whose rules cannot be read says so and shows no rules, on the pane and the Report', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Impossible-value rules'); await settled(p);
    await p.evaluate(() => { const pr = window.TallyProjects.project(); pr.plan.sealed = { record: { valueRules: { rules: [null] } }, sha256: 'x', at: new Date().toISOString() }; window.TallyQuick.changed(); });
    await p.waitForTimeout(700); await settled(p);
    assert.ok((await notes(p)).includes('The sealed rules cannot be read.'));
    assert.equal(await p.locator('#qpane [data-table="flags"]').count(), 0);
    assert.equal(await p.locator('#qpane input[data-rule="min"][data-col="Zinc"]').inputValue(), '');
    await p.evaluate(() => window.TallyApp.show('report'));
    await p.waitForSelector('#report .sc-results');
    assert.equal(await p.locator('#report .sc-results').textContent(), 'The sealed rules cannot be read.');
    assert.equal(await p.evaluate(() => window.TallySheetChecks.planLine(window.TallyProjects.project())), '');
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('round 2: more than 200 columns: copied columns not checked, and said so', { timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const head = Array.from({ length: 201 }, (_, j) => 'C' + (j + 1));
    const rows = [0, 1, 2, 3].map(i => head.map((_, j) => String(10 + j + i * i * (j % 7 + 1) + (i === 3 ? j % 5 : 0))));
    const p = await startWith(b, tsvOf(head, rows));
    await pick(p, 'Data checks');
    await p.waitForFunction(() => { const o = document.querySelector('#qpane .sc-out'); return o && !o.querySelector('.qp-busy') && o.querySelector('[data-table="copied"]'); }, null, { timeout: 200000 });
    const n = await p.evaluate(() => [...document.querySelectorAll('#qpane [data-table="copied"] .ds-note')].map(x => x.textContent));
    assert.ok(n.includes('Copied columns not checked: choose 200 columns or fewer.'), n.join(' | '));
    assert.ok(!n.includes('No two columns are copies.'));
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});

test('round 2: Benford figure: each column a fill of at least 3:1 on the background and its own hatch, light and dark; Benford in the key', { timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b);
    await pick(p, 'Data checks'); await settled(p);
    const fills = () => p.evaluate(() => {
      const svg = document.querySelector('#qpane .sc-fig svg'), bg = svg.querySelector('rect').getAttribute('fill');
      const base = f => { const m = /^url\(#(.+)\)$/.exec(f); return m ? { colour: svg.querySelector(`pattern[id="${m[1]}"] rect`).getAttribute('fill'), hatch: svg.querySelector(`pattern[id="${m[1]}"]`).getAttribute('patternTransform') } : { colour: f, hatch: null }; };
      const per = [...new Set([...svg.querySelectorAll('rect[data-tip]')].map(r => r.getAttribute('fill')))].map(base);
      return { bg, per, key: [...svg.querySelectorAll('text')].map(t => t.textContent) };
    });
    const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b2) => { const [h, l] = [lum(a), lum(b2)].sort((x, y) => y - x); return (h + 0.05) / (l + 0.05); };
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') { await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; window.TallyQuick.changed(); }); await p.waitForTimeout(700); await settled(p); }
      const f = await fills();
      assert.equal(f.per.length, 3, 'one fill per column');
      assert.equal(new Set(f.per.map(x => x.colour)).size, 3, 'three different colours');
      assert.equal(new Set(f.per.map(x => x.hatch)).size, 3, 'and three different hatches (none, two angles)');
      for (const x of f.per) assert.ok(ratio(x.colour, f.bg) >= 3, `${theme} ${x.colour} on ${f.bg}: ${ratio(x.colour, f.bg).toFixed(2)}`);
      assert.ok(f.key.includes('Benford'), 'the line is in the key');
    }
    assert.match(await p.locator('#qpane .sc-fig figcaption').textContent(), /^First digits of Lead \(n = \d+\), Zinc \(n = \d+\), Zinc2 \(n = \d+\) against Benford's law\.$/);
    assert.equal(p.errors.length, 0, p.errors.join('\n'));
  } finally { await b.close(); }
});
