// Job stats-g12-s1 (11 Dec 2026): result screens for rows 12.6 to 12.9 (logrank-trend, weighted-logrank, life_table, parametric-survival) on the real page, each from the
// dashboard (start-dashboard.mjs dashFirst): the sheet, a plan, the list, the test picked from it (the order, weighting, width, distribution and share picked on the
// "You chose" page), Run test, the Result page, All the details and the Report. Each number shown is the independent reference (docs/jobs/g12-s1/refs-g12s1.json, made by
// make_refs_g12s1.py from numpy and scipy) to the places the page gives it. Pictures at 1366 x 768 when STATS_G12S1_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g12s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G12S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const tick = (p, field, name, on = true) => p.evaluate(([f, n, on]) => { const e = [...document.querySelectorAll(`#result input[data-field="${f}"]`)].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, name, on]);
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
/* a number shown is the reference to the places shown */
const shownAs = (s, want, what) => { const d = (s.split('.')[1] || '').length; assert.ok(Math.abs(Number(s) - want) <= 0.5 * 10 ** -d + 1e-12, `${what}: shown ${s}, reference ${want}`); };
const NUM = '(-?\\d+(?:\\.\\d+)?)';

const RF = json('../docs/jobs/g12-s1/refs-g12s1.json'), IN = json('../docs/jobs/g12-s1/inputs-g12s1.json');
const LONG = { layout: 'long', differs: 'given', together: false };
const ids = n => Array.from({ length: n }, (_, i) => 'S' + String(i + 1).padStart(3, '0'));
const sheet = grouped => { const d = IN.three;
  return { order: grouped ? IN.orders.three : [], cols: [{ name: 'Animal', cells: ids(d.time.length) }].concat(grouped ? [{ name: 'Dose', cells: d.group }] : [], [{ name: 'Time (days)', cells: d.time.map(String) }, { name: 'Died', cells: d.event.map(e => (e ? 'yes' : 'no')) }]),
    roles: [{ role: 'id' }].concat(grouped ? [{ role: 'given' }] : [], [{ role: 'measure', sort: 'time' }, { role: 'event' }]), sheet: Object.assign({}, LONG) }; };
const censored = () => ({ order: [], cols: [{ name: 'Animal', cells: ids(IN.censored.time.length) }, { name: 'Time (days)', cells: IN.censored.time.map(String) }, { name: 'Died', cells: IN.censored.event.map(e => (e ? 'yes' : 'no')) }],
  roles: [{ role: 'id' }, { role: 'measure', sort: 'time' }, { role: 'event' }], sheet: Object.assign({}, LONG) });
const pickOrder = async (p, order) => { for (let i = 0; i < order.length; i++) await p.evaluate(([i, v]) => { const e = document.querySelector('#result select[data-field="trendOrder"][data-slot="' + i + '"]'); if (!e) throw new Error('no slot ' + i); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [i, order[i]]); };
const stat = (w, re) => { const m = w.match(re); assert.ok(m, w.slice(0, 700)); return m; };

/* the sheet, labelled, a plan; the list, the pick, the columns picked (setup), Run test and every page after it */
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
    if (setup) { out.chose = await setup(p); }
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    [out.tableHead, out.tableCells] = await p.evaluate(() => { const t = document.querySelector('#result .rtab'); return t ? [t.tHead ? t.tHead.innerText : '', t.tBodies[0] ? t.tBodies[0].innerText : ''] : ['', '']; });
    out.fig = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); return s ? s.outerHTML : ''; });
    out.figcap = await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; });
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportFig = await p.evaluate(() => !!document.querySelector('#report svg, #report img')); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only, so no word of what Tally would have chosen');
  return out;
}
const words = o => o.after.split('All the details')[0];

const run = async (name, c, test, setup, shot_) => { const b = await chromium.launch(); try { return await viaList(b, c, name, shot_, { id: 'fisher', k: 2 }, setup); } finally { await b.close(); } };

test('12.6 logrank-trend: the order picked on the page, chi-squared and P as the reference (Tarone 1975), n and events per group, the Kaplan-Meier figure with numbers at risk', { skip: !chromium }, async () => {
  const o = await run('Log-rank test for a trend across ordered groups', sheet(true), 'logrank-trend', async p => { await pickOrder(p, IN.orders.three); await shot(p, 'g12-trend-chose'); }, 'g12-trend');
  assert.equal(o.result.primary.test, 'logrank-trend'); assert.deepEqual(o.result.handover ? o.result.handover.unit.design.order : IN.orders.three, IN.orders.three);
  const w = words(o), m = stat(w, new RegExp('χ²\\(1\\) = ' + NUM + ', P (?:= ' + NUM + '|< 0\\.001)')); shownAs(m[1], RF.trend.statistic, 'chi-squared'); if (m[2]) shownAs(m[2], Number(RF.trend.p.toPrecision(2)), 'P');
  assert.match(o.tableHead, /Dose/); assert.match(o.tableHead, /Expected events/); assert.match(o.fig, /<svg/); assert.match(o.after + o.details, /Number at risk|at risk/);
  assert.match(o.after, /Censoring is assumed to say nothing/); assert.match(o.after, /competing events/); assert.match(o.details, /Low < Mid < High/); assert.equal(o.reportFig, true, 'the Report draws the figure'); assert.match(o.report, /χ²\(1\) = [\d.]+, P [=<]/, 'the report names the P'); assert.doesNotMatch(o.report, /Could not draw the figure/); assert.match(o.figcap, /Low 7, Mid 10, High 10/, 'events per group in the legend'); assert.doesNotMatch(o.tableHead, /Score/, 'the score rule is in the Methods sentence, not a column'); assert.match(o.report, /log-rank test for trend/);
});
test('12.7 weighted-logrank: each weighting picked on the page gives the reference chi-squared; the words say what it emphasises; the details name Peto-Peto (Prentice)', { skip: !chromium }, async () => {
  for (const [w, label, re] of [['gehan-breslow', 'Gehan-Breslow', /number still at risk/], ['peto-prentice', 'Peto-Peto', /count less as survival falls/]]) {
    const o = await run('Weighted log-rank test', sheet(true), 'weighted-logrank', async p => { await choose(p, 'survWeight', w); await shot(p, 'g12-weighted-chose' + (w === 'peto-prentice' ? '' : '-gb')); }, 'g12-weighted' + (w === 'peto-prentice' ? '' : '-gb'));
    const t = words(o), m = stat(t, new RegExp('with ' + label + ' weights: χ²\\(2\\) = ' + NUM)); shownAs(m[1], RF.weighted[w].statistic, w); assert.match(t + ' ' + o.details, re);   /* what the weighting emphasises is in All the details (job prose, 13 Dec 2026) */ assert.match(o.after, /Choose the weighting before looking at the data/);
    if (w === 'peto-prentice') assert.match(o.details, /Peto-Peto \(Prentice\)/); assert.match(o.fig, /<svg/); assert.match(o.tableHead, /Events/); assert.equal(o.reportFig, true, w + ' report figure'); assert.doesNotMatch(o.report, /Could not draw the figure/); assert.match(o.figcap, /Low \d+, Mid \d+, High \d+/);
  }
});
test('12.8 life_table: the width typed on the page (unit in the label), survival at the end of each interval as the Cutler-Ederer reference, the median, a curve', { skip: !chromium }, async () => {
  const o = await run('Life table', sheet(false), 'life_table', async p => { await choose(p, 'lifeWidth', '10'); await shot(p, 'g12-life-chose'); }, 'g12-life');
  assert.equal(o.result.primary.test, 'life_table'); assert.match(o.tableHead, /Interval \(days\)/); const rows = o.tableCells.split('\n').map(l => l.split('\t')).filter(r => r.length > 4), ref = RF.life['10'].rows;
  assert.equal(rows.length, ref.length); rows.forEach((r, j) => shownAs(r[4], Number(ref[j].S.toPrecision(3)), 'S ' + j));
  const med = RF.life['10'].median; if (med !== null) { const m = stat(words(o), new RegExp('Median time was ' + NUM)); shownAs(m[1], med, 'median'); }
  assert.match(o.fig, /<polyline/); assert.match(o.fig, />Time \(days\)</); assert.match(o.after, /half of it/); assert.match(o.report, /life table/);
});
test('12.9 parametric-survival: the distribution and share picked on the page, the time with its likelihood-ratio 95% CI as the reference, circles and a fitted line, no best-model claim', { skip: !chromium }, async () => {
  const o = await run('Parametric survival model', censored(), 'parametric-survival', async p => { await choose(p, 'survFamily', 'weibull'); await choose(p, 'survShare', '0.1'); await shot(p, 'g12-param-chose'); }, 'g12-param');
  const q = RF.parametric.weibull.quantiles['0.1'], m = stat(words(o), new RegExp('Under the Weibull model, the estimated time by which 10% had the event was ' + NUM + ' days \\(95% CI ' + NUM + ' to ' + NUM + '\\)'));
  shownAs(m[1], q.estimate, 'time'); shownAs(m[2], q.lower, 'lower'); shownAs(m[3], q.upper, 'upper');
  assert.match(o.fig, /<circle/); assert.match(o.fig, /<polyline/); assert.match(o.fig, />Time \(days\)</); assert.doesNotMatch(o.after, /curve below/); assert.match(o.after, /no single number says the distribution is right/); assert.doesNotMatch(o.after + o.details, /best (model|fit)|AIC/i);
  assert.match(o.tableHead + o.tableCells, /σ \(scale of log time\)|Shape/); assert.match(o.after, /Censoring is assumed/);
});
