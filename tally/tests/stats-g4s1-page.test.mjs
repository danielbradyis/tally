// Job stats-g4-s1 (10 Dec 2026): the screens of rows 4.1 (equivalence by two one-sided tests), 4.3 (average bioequivalence) and 4.4 (the washout
// check) on the real page, each from the dashboard (start-dashboard.mjs dashFirst): the sheet, a plan whose test is Tally's choice, the list, a pick
// from the list (the margins typed on the "You chose" page for the equivalence test), Run test, the Result page, All the details, the Report and the
// Word file. The margin boxes: an empty box or margins on one side is marked and names its check row, which turns into an alert when it goes bad.
// A sheet of one column keeps the old "Mark a group column" page. Every number is the stored reference's (tests/stats-g4s1-data.mjs), as the page
// rounds it. Pictures at 1366 x 768 when STATS_G4S1_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g4s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, tostSheet, ratioSheet, xoverSheet, ordersOf, oneColumn } from './stats-g4s1-data.mjs';
import { load } from '../engine/results/index.mjs';
const A = await load();
const SHOTS = process.env.STATS_G4S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const fx = (v, d) => v.toFixed(d).replace(/^-(0\.0*)$/, '$1');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const typeIn = (p, sel, v) => p.evaluate(([s, v]) => { const e = document.querySelector('#result ' + s); if (!e) throw new Error('no box ' + s); e.value = String(v); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
/* a box's state: aria-invalid, and the check row its aria-describedby names (its text, whether it is crossed, whether it is an alert) */
const boxState = (p, sel) => p.evaluate(s => { const e = document.querySelector('#result ' + s); if (!e) return null; const id = e.getAttribute('aria-describedby'), row = id ? document.getElementById(id) : null;
  return { invalid: e.getAttribute('aria-invalid') === 'true', row: row ? { text: row.textContent, bad: row.classList.contains('bad'), alert: row.getAttribute('role') === 'alert' } : null }; }, sel);

/* the sheet, labelled as the right panel would, with a plan whose test is `plan`; then the list, the pick (and fill), Run test and every page after it */
async function viaList(b, c, name, shotName, { plan, fill = null, na = false, unit = '' } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (a.unit) t.meta.cols[j].unit = a.unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', a.plan.id]], choice: Object.assign({ id: a.plan.id, name: TrialChoice.TEST_NAMES[a.plan.id], factors: 'one', k: 2 }, a.plan.more || {}) }; TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order, plan, unit });
    await toList(p);
    if (na) await openNa(p);
    if (SHOTS) { await p.locator('#result .trow', { hasText: name }).first().scrollIntoViewIfNeeded(); await shot(p, shotName + '-list'); }
    await p.locator('#result .trow', { hasText: name }).first().click();
    out.list = await text(p); await shot(p, shotName + '-chose');
    if (fill) { await fill(p); out.chose = await text(p); await shot(p, shotName + '-form'); }
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    /* the smallest text in the figure as drawn, in CSS px (font size in user units times the drawn width over the viewBox width) */
    out.tickPx = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); if (!s) return 0; const k = s.getBoundingClientRect().width / s.viewBox.baseVal.width;
      return Math.min(...[...s.querySelectorAll('text')].map(t => Number(t.getAttribute('font-size')) * k)); });
    await p.click('#result details.alld > summary'); out.details = await text(p);
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Supplementary information')?.click());
    out.si = flat(await p.evaluate(() => document.querySelector('#report').innerText));
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Report')?.click());
    await p.locator('#report button', { hasText: 'Export' }).first().click();
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#report button', { hasText: 'Word (.docx)' }).first().click()]);
    out.word = flat(fs.readFileSync(await d.path(), 'utf8').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  return out;
}

test('4.1 tost: the margins typed in mg, each box marked until it is right; the 90% CI and P as G1.tost.1; no "would have chosen" line; Report and Word', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const e = REF.tost.expect, ny = REF.tost.args[1].length, nx = REF.tost.args[0].length;
    const o = await viaList(b, tostSheet(), 'Equivalence test (two one-sided tests)', 'tost', { plan: { id: 'welch' }, na: true, unit: 'mg', fill: async p => {
      let lo = await boxState(p, '[data-field="equivLower"]');
      assert.ok(lo.invalid && lo.row && lo.row.bad && lo.row.text === 'Lower margin: enter it', 'the empty lower box names its crossed row');
      await typeIn(p, '[data-field="equivLower"]', '0.2'); await typeIn(p, '[data-field="equivUpper"]', '0.5');
      lo = await boxState(p, '[data-field="equivLower"]');
      /* review round 1: the crossed row says how to put it right; both boxes marked and named to it; the shot with the first bad box focused */
      assert.ok(lo.invalid && lo.row.text === 'The lower margin must be below 0 and the upper margin above 0.' && lo.row.bad && lo.row.alert, 'margins on one side: the order row, announced as it turns bad: ' + JSON.stringify(lo));
      const hi = await boxState(p, '[data-field="equivUpper"]');
      assert.ok(hi.invalid && hi.row && hi.row.text === lo.row.text, 'the upper box too');
      await p.focus('#result [data-field="equivLower"]');
      assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-field')), 'equivLower');
      await shot(p, 'tost-form-bad');
      assert.equal(await p.evaluate(() => document.querySelector('#result .btn.primary').disabled), true, 'Run test waits for the margins');
      await typeIn(p, '[data-field="equivLower"]', '-0.5');
      lo = await boxState(p, '[data-field="equivLower"]');
      assert.ok(!lo.invalid, 'right now: no longer marked');
      assert.equal(await p.evaluate(() => document.querySelectorAll('#result [data-equiv] p').length), 2, 'one box per line');
    } });
    assert.equal(o.result.primary.test, 'tost');
    const pr = o.result.primary.result;
    assert.ok(Math.abs(pr.effect.ci[0] - e['ci90.lo']) < 1e-10 && Math.abs(pr.test.p - e['p.tost']) < 1e-10, 'the run is the reference');
    assert.ok(o.after.includes(`mean difference, X minus Y: ${fx(e.diff, 2)} mg, 90% CI ${fx(e['ci90.lo'], 2)} to ${fx(e['ci90.hi'], 2)} mg; two one-sided tests, P`), o.after);
    assert.ok(o.after.includes('within the margins -0.5 to 0.5 mg'), 'the margins, as typed, in mg');
    assert.ok(o.after.includes(`(n = ${ny} subjects in Y, ${nx} in X)`) || o.after.includes(`in Y, ${nx} in X)`), 'n per group in the legend');
    assert.doesNotMatch(o.after, /would have chosen|no difference|the same/i);
    assert.doesNotMatch(o.after + o.report, /is the difference between/, 'review round 1: no explanatory minus sentence');
    assert.ok(o.tickPx >= 11, 'review round 1: tick labels 11 px or more on the page: ' + o.tickPx);
    assert.ok(o.details.includes('Lower test') && o.details.includes('Upper test'), o.details);
    assert.ok(o.report.includes('90% CI') && /equivalent in Y and X/.test(o.word), 'the Report and the Word file'); assert.ok(o.si.includes('Schuirmann 1987'), 'the test named in the supplementary information');
  } finally { await b.close(); }
});

test('4.1 logtost: the ratio margins typed, the ratio of geometric means and its 90% CI as G1.tost.ratio.1; not shown to be equivalent', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = ratioSheet(), e = REF.ratio.expect;
    const o = await viaList(b, s, 'Equivalence test on log values (two one-sided tests)', 'logtost', { plan: { id: 'logwelch' }, na: true, unit: 'MPa', fill: async p => {
      await typeIn(p, '[data-field="equivRatioLower"]', String(s.margins[0])); await typeIn(p, '[data-field="equivRatioUpper"]', String(s.margins[1]));
      assert.equal(await p.evaluate(() => document.querySelector('#result .btn.primary').disabled), false, 'Run test once both ratio margins are in');
    } });
    assert.equal(o.result.primary.test, 'logtost');
    const pr = o.result.primary.result;
    assert.ok(Math.abs(pr.effect.estimate - e.estimate) < 1e-10 && Math.abs(pr.effect.ci[0] - e['ci.lo']) < 1e-10 && Math.abs(pr.effect.ci[1] - e['ci.hi']) < 1e-10, 'the run is the reference');
    assert.ok(o.after.includes(`ratio of geometric means, test over reference: ${fx(e.estimate, 2)}, 90% CI ${fx(e['ci.lo'], 2)} to ${fx(e['ci.hi'], 2)};`), o.after);
    assert.ok(o.after.includes('not shown to be equivalent in reference and test within the ratio margins 0.8 to 1.25'), 'the ratio margins, as typed');
    assert.doesNotMatch(o.after, /would have chosen|no difference|the same/i);
  } finally { await b.close(); }
});

test('4.3 average_bioequivalence and 4.4 washout_check: picked from the crossover list, the subject the unit, n per order, the 90% CI against 80% to 125%; the caution once', { skip: !chromium }, async () => {
  const b = await chromium.launch(), e = REF.xover.expect, n = ordersOf();
  try {
    const o = await viaList(b, xoverSheet(), 'Average bioequivalence', 'average_bioequivalence', { plan: { id: 'logxover', more: { period: true, log: true } }, unit: 'ng h/mL', fill: async p => {
      assert.equal(await p.evaluate(() => document.querySelector('#result [data-field="equivReference"]').value), 'R', 'the reference shown, the first condition');
    } });
    assert.equal(o.result.primary.test, 'average_bioequivalence');
    assert.ok(o.after.includes(`ratio ${fx(100 * e.ratio, 2)}%, 90% CI ${fx(100 * e['ratio.ci90.lo'], 2)}% to ${fx(100 * e['ratio.ci90.hi'], 2)}%)`), o.after);
    assert.ok(o.after.includes('lay within 80.00% to 125.00%, so average bioequivalence was shown'), 'the limits and the decision said');
    assert.doesNotMatch(o.after, /Orders:/, 'review round 1: the count by order is not a check');
    assert.ok(/\bsubjects\b/.test(o.report) && !/\b(units|Twelve units)\b/.test(o.report), 'review round 1: one noun on the page and in the Report: ' + o.report);
    assert.ok(o.after.includes(`with R first, ${n.T} with T first`), 'n per order in the legend');
    assert.doesNotMatch(o.after, /would have chosen/i);
    assert.ok(o.report.includes('80.00% to 125.00%') && o.si.includes('FDA 2001; EMA 2010'), 'the Report names the limits, the supplementary information their source');
    const w = await viaList(b, xoverSheet('washout_check'), 'Carry-over check of a 2 × 2 crossover', 'washout_check', { plan: { id: 'xover', more: { period: true } }, unit: 'ng h/mL' });
    assert.equal(w.result.primary.test, 'washout_check');
    const caution = 'This check has little power and does not choose the analysis.';
    assert.equal(w.after.split(caution).length - 1, 1, 'the caution once on the Result page');
    assert.equal(w.details.split('little power').length - 1, 1, 'review round 1: still once with All the details open');
    assert.equal(w.report.split('little power').length - 1, 1, 'review round 1: once in the Report');
    assert.doesNotMatch(w.si, /Use of this check/, 'review round 1: not repeated in the supplementary information'); assert.ok(w.si.split('little power').length - 1 <= 1);
    assert.doesNotMatch(w.after + w.report, /is the difference between/, 'review round 1: no explanatory minus sentence');
    /* the screen runs on the values as typed and the stored case is on logs: P is the engine's own on the same values (job stats-g4-s1 phase 2) */
    const d = REF.xover.args[0], ids = [...new Set(d.subject)], at = (sj, k) => d.subject.findIndex((v, i) => v === sj && d[k.key][i] === k.v);
    const raw = await A.washout_check(['R', 'T'].map(t => ({ name: t, values: ids.map(sj => d.y[at(sj, { key: 'treatment', v: t })]) })), { first: ids.map(sj => (d.treatment[at(sj, { key: 'period', v: 'P1' })] === 'T' ? 1 : 0)) });
    assert.equal(raw.ok, true, raw.reason);
    assert.ok(w.after.includes(`P = ${raw.carryOver.p.toPrecision(2)}`), 'Grizzle P, the engine\'s own on the values as typed: ' + raw.carryOver.p);
    assert.ok(w.si.includes('Freeman 1989'), 'the supplementary information says why it never chooses the analysis');
  } finally { await b.close(); }
});

test('one measurement column: the old "Mark a group column" page stays (tests/j6-110.test.mjs), no margin form', { skip: !chromium }, async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage();
  try {
    /* the route of tests/j6-110.test.mjs: one column pasted, no group column marked (job stats-g4-s1 phase 2: the phase 1 route marked the column a
       measurement with the extra labels on, which reaches the designed-experiment list of job stats-g3-s2, not this page) */
    const c = oneColumn();
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('One column', null); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#rpanel', { state: 'attached' });
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), [c.cols[0].name].concat(c.cols[0].cells).join('\n'));
    await p.evaluate(() => window.TallyShell.go('result'));
    await p.waitForSelector('#result h1');
    await hideMsg(p);
    const s = await text(p);
    assert.match(s, /Mark a group column/); assert.doesNotMatch(s, /margin/i);
  } finally { await ctx.close(); await b.close(); }
});
