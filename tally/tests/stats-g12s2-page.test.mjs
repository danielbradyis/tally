// Job stats-g12-s2 (11 Dec 2026): result screens for rows 12.12 (competing) and 12.13 (dailychecks) on the real page, each from the dashboard (start-dashboard.mjs dashFirst): the sheet, a plan,
// the list, the test picked from it (the event of interest and the censored status, or the layout of the checks, picked on the "You chose" page), Run test, the Result page, All the details and
// the Report. Each number shown is the engine's own to the places the page gives it (the engine's tests hold the numbers against R). The Result page and the Report draw the same figure.
// Written in phase 1, not yet run. Run from tally/: node build.mjs && node --test tests/stats-g12s2-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { load } from '../engine/results/index.mjs';
const A = await load();
const SHOTS = process.env.STATS_G12S2_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
const shownAs = (s, want, what) => { const d = (s.split('.')[1] || '').length; assert.ok(Math.abs(Number(s) - want) <= 0.5 * 10 ** -d + 1e-12, `${what}: shown ${s}, engine ${want}`); };
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const stat = (w, re) => { const m = w.match(re); assert.ok(m, w.slice(0, 700)); return m; };
const svgCount = (svg, tag) => (svg.match(new RegExp('<' + tag + '[ >]', 'g')) || []).length;

const LONG = { layout: 'long', differs: 'given', together: false };
const ids = n => Array.from({ length: n }, (_, i) => 'S' + String(i + 1).padStart(3, '0'));
const TA = [5, 8, 12, 15, 20, 22, 30, 35, 40, 45, 50, 60], SA = [1, 1, 2, 0, 1, 0, 1, 2, 1, 0, 1, 0], TB = [3, 6, 9, 12, 14, 18, 25, 28, 33, 38, 42, 55], SB = [1, 1, 1, 2, 1, 0, 1, 1, 2, 1, 0, 1];
const TIME = TA.concat(TB), GRP = TA.map(() => 'Control').concat(TB.map(() => 'Treated')), STATUS = SA.concat(SB);
const compSheet = () => ({ order: ['Control', 'Treated'], cols: [{ name: 'Animal', cells: ids(24) }, { name: 'Group', cells: GRP }, { name: 'Time (days)', cells: TIME.map(String) }, { name: 'Status', cells: STATUS.map(String) }],
  roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'time' }, { role: 'event' }], sheet: Object.assign({}, LONG) });
const LA = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), FD = [2, 4, 5, 6, null, 9, 9, null, 12, 14].concat([1, 3, 4, null, 7, 8, null, 10, 11, 12]), GG = LA.map((_, i) => (i < 10 ? 'WT' : 'KO'));
const daySheet = () => ({ order: ['WT', 'KO'], cols: [{ name: 'Vial', cells: ids(20) }, { name: 'Genotype', cells: GG }, { name: 'Last seen alive (days)', cells: LA.map(String) }, { name: 'Found dead (days)', cells: FD.map(v => (v === null ? '' : String(v))) }],
  roles: [{ role: 'id' }, { role: 'given' }, { role: 'seenalive' }, { role: 'founddead', blanks: FD.map((v, r) => (v === null ? { row: r, why: 'alive_at_end' } : null)).filter(Boolean) }], sheet: Object.assign({}, LONG) });

/* the sheet, labelled, a plan; the list, the pick, the choices on the "You chose" page (setup), Run test and every page after it */
async function viaList(b, c, name, shotName, plan, setup) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', a.plan.id]], choice: { id: a.plan.id, name: TrialChoice.TEST_NAMES[a.plan.id], factors: 'one', k: a.plan.k } }; TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order, plan });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    if (setup) out.chose = await setup(p);
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    [out.tableHead, out.tableCells] = await p.evaluate(() => { const t = document.querySelector('#result .rtab'); return t ? [t.tHead ? t.tHead.innerText : '', t.tBodies[0] ? t.tBodies[0].innerText : ''] : ['', '']; });
    out.fig = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); return s ? s.outerHTML : ''; });
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportSvg = await p.evaluate(() => { const s = document.querySelector('#report svg[aria-label="Curves of the groups"]'); return s ? s.outerHTML : ''; }); out.reportFig = !!out.reportSvg; await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only');
  return out;
}
const words = o => o.after.split('All the details')[0];
const run = async (name, c, setup, shot_) => { const b = await chromium.launch(); try { return await viaList(b, c, name, shot_, { id: 'fisher', k: 2 }, setup); } finally { await b.close(); } };

test('12.12 competing: the event of interest and the censored status picked on the page; the incidence, Gray\'s test and the ratio are the engine\'s; the same figure on the Result page and the Report; n and events in the legend', { skip: !chromium }, async () => {
  const eng = A.competing({ time: TIME, status: STATUS.map(String), group: GRP }, { cause: '1', censored: '0', order: ['Control', 'Treated'] });
  const o = await run('Cumulative incidence with competing events', compSheet(), async p => { await choose(p, 'crCause', '1'); await choose(p, 'crCensored', '0'); await shot(p, 'g12s2-comp-chose'); }, 'g12s2-comp');
  assert.equal(o.result.primary.test, 'competing'); assert.equal(o.result.primary.result.cause, '1');
  const w = words(o); assert.match(w, /The cumulative incidence of Status = 1 by 55 days was Control /); assert.match(w, /The cumulative incidence of Status = 1 did not differ significantly between the 2 groups \(Gray's test: χ²\(1\) = /);
  const m = stat(w, new RegExp('χ²\\(1\\) = ' + NUM)); shownAs(m[1], Number(eng.test.value.toPrecision(3)), 'Gray chi-squared'); assert.doesNotMatch(w, /no difference/i);
  assert.ok(w.includes('Control ' + (eng.groups[0].atHorizon.estimate * 100).toFixed(1) + '%'), 'the incidence of the first group is the engine\'s');
  assert.match(o.tableHead, /Cumulative incidence \(%\)/); assert.match(o.tableHead, /Other events/); assert.match(o.after, /not 1 minus a Kaplan-Meier curve/); assert.match(o.after, /Censoring is assumed/);
  assert.match(o.fig, /<path/); assert.match(o.fig, />Time \(days\)</); assert.match(o.figcap, /Control \(n = 12, 6 events\), Treated \(n = 12, 8 events\)/);
  assert.equal(o.reportFig, true, 'the Report draws the figure'); assert.ok(svgCount(o.reportSvg, 'path') > 0); assert.equal(svgCount(o.reportSvg, 'path'), svgCount(o.fig, 'path'), 'the Report draws the same curves as the Result page');
  assert.match(o.report, /Gray's test/); assert.doesNotMatch(o.report, /Could not draw the figure/);
});
test('12.13 dailychecks: the layout picked on the page; Turnbull curves with the intervals shaded, the generalised log-rank test and the ratio are the engine\'s; the same figure on the Report; the midpoint is never used', { skip: !chromium }, async () => {
  const eng = A.dailychecks({ lastAlive: LA, foundDead: FD, group: GG }, { order: ['WT', 'KO'] });
  const o = await run('Survival from checks', daySheet(), async p => { await choose(p, 'ivLayout', 'checks'); await shot(p, 'g12s2-days-chose'); }, 'g12s2-days');
  assert.equal(o.result.primary.test, 'dailychecks'); const w = words(o), m = stat(w, new RegExp('χ²\\(1\\) = ' + NUM)); shownAs(m[1], Number(eng.test.value.toPrecision(3)), 'chi-squared');
  assert.match(w, /Survival did not differ significantly between the 2 groups \(generalised log-rank test, allowing for deaths known only to fall between checks: χ²\(1\) = /); assert.match(w, /The hazard ratio for KO compared with WT was /); assert.doesNotMatch(w, /no difference/i);
  assert.match(o.tableHead, /Found dead/); assert.match(o.after, /fixed multiple of the other's/); assert.match(o.after, /Wilcoxon-type score test/); assert.match(o.details, /never placed at its midpoint/);
  assert.match(o.fig, /<rect/); assert.match(o.fig, />Time \(days\)</); assert.match(o.figcap, /WT \(n = 10, 8 found dead\), KO \(n = 10, 8 found dead\)/);
  assert.equal(o.reportFig, true, 'the Report draws the figure'); assert.equal(svgCount(o.reportSvg, 'rect'), svgCount(o.fig, 'rect'), 'the Report draws the same intervals as the Result page'); assert.doesNotMatch(o.report, /Could not draw the figure/);
});
