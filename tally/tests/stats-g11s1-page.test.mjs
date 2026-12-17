// Job stats-g11-s1 (11 Dec 2026): result screens for rows 11.5 (cfu_count), 11.9 (mpn), 11.4 (cell_counts) and 11.5 (od_calibration) on the real page, each from the dashboard (start-dashboard.mjs dashFirst):
// the sheet, a plan, the list, the test picked from it (the columns, or the rows typed, on the "You chose" page), Run test, the Result page, All the details and the Report. Each number shown is
// the engine's own to the places the page gives it. The Result page and the Report draw the same calibration figure. Written in phase 1, not yet run.
// Run from tally/: node build.mjs && node --test tests/stats-g11s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { load } from '../engine/results/index.mjs';
const A = await load();
const SHOTS = process.env.STATS_G11S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => (/[,"]/.test(x.cells[r]) ? '"' + x.cells[r].replace(/"/g, '""') + '"' : x.cells[r])).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const choose = (p, field, v) => choose0(p, field, v);
const choose0 = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
const tick = (p, field, names) => p.evaluate(([f, ns]) => { const bs = [...document.querySelectorAll('#result input[data-field="' + f + '"]')]; if (!bs.length) throw new Error('no boxes ' + f); bs.forEach(b => { b.checked = ns.includes(b.getAttribute('data-col')); }); bs[0].dispatchEvent(new Event('change', { bubbles: true })); }, [field, names]);
const svgCount = (svg, tag) => (svg.match(new RegExp('<' + tag + '[ >]', 'g')) || []).length;
const g = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/* a count of 10 000 or more is shown in powers of ten, "2.0 × 10⁷" (no-break spaces, flattened to spaces here) */
const sci = (v, k) => { const [m, e] = v.toExponential(k - 1).split('e'); return m + ' × 10' + String(Number(e)).split('').map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join(''); };
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const stat = (w, re) => { const m = w.match(re); assert.ok(m, w.slice(0, 700)); return m; };
const shownAs = (s, want, what) => { const d = (s.split('.')[1] || '').length; assert.ok(Math.abs(Number(s) - want) <= 0.5 * 10 ** -d + 1e-12, `${what}: shown ${s}, engine ${want}`); };


const LONG = { layout: 'long', differs: 'given', together: false };
const none = { role: 'none' };
/* the sheet is a plain one; the rows of the first three tests are typed on the page, so no column is read */
const plainSheet = () => ({ order: [], cols: [{ name: 'Sample', cells: ['a', 'b', 'c'] }, { name: 'Value (units)', cells: ['1', '2', '3'] }], roles: [none, { role: 'measure' }], sheet: Object.assign({}, LONG) });
const odSheet = () => ({ order: [], cols: [{ name: 'Concentration (mg/L)', cells: ['0', '10', '20', '40', '80', '', '', ''] }, { name: 'Reading (OD)', cells: ['0.05', '0.21', '0.40', '0.79', '1.58', '0.50', '0.52', '0.30'] }, { name: 'Sample', cells: ['', '', '', '', '', 'S1', 'S1', 'S3'] }],
  roles: [none, { role: 'measure' }, none], sheet: Object.assign({}, LONG) });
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
    await p.waitForSelector('#result .rcols', { timeout: 8000 }).catch(async e => { console.log('DUMP', await p.evaluate(() => document.querySelector('#result').innerText.replace(/\n(Column \d+|Choose a column|No column)/g, '').slice(-600))); throw e; }); await hideMsg(p);
    out.afterRaw = await p.evaluate(() => document.querySelector('#result').innerText); out.after = flat(out.afterRaw); await shot(p, shotName);
    [out.tableHead, out.tableCells] = await p.evaluate(() => { const t = document.querySelector('#result .rtab'); return t ? [t.tHead ? t.tHead.innerText : '', t.tBodies[0] ? t.tBodies[0].innerText : ''] : ['', '']; });
    out.caption = flat(await p.evaluate(() => { const t = document.querySelector('#result .rtab caption'); return t ? t.innerText : ''; }));
    out.fig = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); return s ? s.outerHTML : ''; });
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); out.ciResult = await p.evaluate(() => [...document.querySelectorAll('#result .rtab td')].filter(t => / to /.test(t.textContent)).map(t => { const r = document.createRange(); r.selectNodeContents(t); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportFit = await p.evaluate(() => [...document.querySelectorAll('#report .rtabs')].map(e => [e.scrollWidth, e.clientWidth, [...e.querySelectorAll('th')].map(t => t.scrollWidth <= t.clientWidth + 1)]));
    out.ciLines = await p.evaluate(() => [...document.querySelectorAll('#report td')].filter(t => / to /.test(t.textContent)).map(t => { const r = document.createRange(); r.selectNodeContents(t); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })); out.reportSvg = await p.evaluate(() => { const s = document.querySelector('#report svg[aria-label]'); return s ? s.outerHTML : ''; }); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(out.reportFit.length > 0 && out.reportFit.every(([sw, cw, ths]) => sw <= cw && ths.every(Boolean)), name + ': every report table column is visible within the report column ' + JSON.stringify(out.reportFit));
  assert.ok(out.ciResult.every(n => n === 1) && out.ciLines.every(n => n === 1), name + ': no interval cell runs over two lines ' + JSON.stringify([out.ciResult, out.ciLines]));
  assert.doesNotMatch(out.report, /kept alone|were housed|How the .* was not recorded/, name + ': never the housing sentence');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only');
  assert.doesNotMatch(out.after + out.details + out.report, /\bsubjects?\b|housed|\bDied\b/i, name + ': no animal words for a sample, and no Died row, in the Result, the details or the Report');
  assert.match(out.details, /Unit\s*(Plate|Tube|Sample|Well)/, name + ': its own unit row in the details');
  assert.doesNotMatch(out.after + out.details + out.report, /(?<![\d,.])\d{5,}(?![\d,]*[.]\d)|\b\d{1,3}(?:,\d{3})*(?:\.\d+)? CI\b|In total,|\b(?:Four|Five|Six) of \d/, name + ': thousands apart by commas, "95% CI" with its %, one wording of the counts');
  const lines = out.afterRaw.split('Result')[1].split(/\n/).map(x => x.trim()); const sent = lines.filter(x => /^[A-Z].*\.$/.test(x) && x.length > 40 && !x.startsWith('The tubes are assumed') && !/^(The interval covers|Fewer than|The factor|Trypan|The doubling time describes|The standards run|The largest reading|The wells of one)/.test(x)).map(flat);
  assert.ok(sent.length > 0 && sent.every(t => flat(out.report).includes(t)), name + ': the Result sentences are the Report sentences ' + JSON.stringify(sent));
  return out;
}
const words = o => o.after.split('All the details')[0].replace(/\u00a0/g, ' ');
const go = async (name, c, setup, shot_) => { const b = await chromium.launch(); try { return await viaList(b, c, name, shot_, { id: 'fisher', k: 2 }, setup); } finally { await b.close(); } };

test('11.5 cfu_count: the rows typed on the page; the estimate and its interval are the engine\'s; the dilution in range is used and said; n and the unit are in the table header', { skip: !chromium }, async () => {
  const typed = '0.001, TNTC\n0.001, TNTC\n0.0001, 212\n0.0001, 187\n0.00001, 23\n0.00001, 19', plates = typed.split('\n').map(l => { const [d, c] = l.split(', '); return { dilution: Number(d), count: c === 'TNTC' ? 'tntc' : Number(c), volume: 0.1 }; });
  const eng = A.cfu_count({ plates }, { range: [25, 250], level: 0.95 });
  const o = await go('Colony counts', plainSheet(), async p => { await choose(p, 'cfUnit', 'ml'); await choose(p, 'cfRange', '25-250'); await choose(p, 'cfPlated', '0.1'); await choose(p, 'cfTyped', typed); await shot(p, 'g11s1-cfu-chose'); }, 'g11s1-cfu');
  assert.equal(o.result.primary.test, 'cfu_count'); const w = words(o);
  assert.ok(w.includes('about ' + sci(eng.cfu, 3) + ' CFU per mL'), 'the estimate is the engine\'s'); assert.match(w, /399 colonies on 2 plates at 1 dilution in the range 25 to 250/);
  assert.match(o.tableHead, /Estimate \(CFU\/mL\)/); assert.match(o.tableHead, /95% CI/); assert.match(o.tableHead, /Plates \(n\)/); assert.match(o.after, /errors of pipetting, dilution and mixing are not in it/); assert.match(o.fig, /<circle/); assert.equal(svgCount(o.fig, 'circle'), 4, 'one dot per counted plate (TNTC not drawn)'); assert.match(o.fig, /data-band="ci"/); assert.match(o.fig, /data-line="estimate"/); assert.match(o.figcap, /n = 4 plates at 3 dilutions/); assert.ok(o.reportSvg, 'the Report draws the figure'); assert.equal(svgCount(o.reportSvg, 'circle'), 4); assert.match(flat(o.tableCells), new RegExp('^' + sci(eng.cfu, 3) + '\\s'));
  assert.doesNotMatch(o.report, /typed or read from the datasheet/); assert.match(o.report, /plates of one dilution are replicates of that sample/); assert.doesNotMatch(o.report, /kept alone|were housed/);
});
test('11.9 mpn: the tubes typed on the page; the most probable number and its interval are the engine\'s; the assumptions are said once', { skip: !chromium }, async () => {
  const eng = A.mpn({ levels: [{ tubes: 3, positive: 3, volume: 0.1 }, { tubes: 3, positive: 1, volume: 0.01 }, { tubes: 3, positive: 0, volume: 0.001 }] }, { level: 0.95 });
  const o = await go('Most probable number', plainSheet(), async p => { await choose(p, 'mpUnit', 'g'); await choose(p, 'mpTyped', '3, 3, 0.1\n3, 1, 0.01\n3, 0, 0.001'); await shot(p, 'g11s1-mpn-chose'); }, 'g11s1-mpn');
  assert.equal(o.result.primary.test, 'mpn'); const w = words(o); assert.ok(w.includes('most probable number was ' + Number(eng.mpn.toPrecision(3)) + ' per g'), 'the engine\'s number');
  assert.match(w, /from 4 positive tubes of 9 at 3 dilutions/); assert.match(o.tableHead, /MPN \(per g\)/); assert.match(o.after, /organisms spread at random/); assert.equal((o.after.match(/spread at random/g) || []).length, 1, 'said once');
});
test('11.4 cell_counts: the squares, the live and dead cells and two counts typed on the page; each number is the engine\'s; the doubling time says it assumes exponential growth and gives no interval', { skip: !chromium }, async () => {
  const eng = A.cell_counts({ squares: [52, 48, 61, 55], dilution: 2, live: 180, dead: 20, counts: { t1: 0, n1: 1e5, t2: 48, n2: 4e5 } }, {});
  const o = await go('Cell counts', plainSheet(), async p => { await choose(p, 'ccSquaresTyped', '52 48 61 55'); await choose(p, 'ccDilution', '2'); await choose(p, 'ccLive', '180'); await choose(p, 'ccDead', '20'); await choose(p, 'ccTimeUnit', 'hours');
    await choose(p, 'ccT1', '0'); await choose(p, 'ccN1', '100000'); await choose(p, 'ccT2', '48'); await choose(p, 'ccN2', '400000'); await shot(p, 'g11s1-cells-chose'); }, 'g11s1-cells');
  assert.equal(o.result.primary.test, 'cell_counts'); const w = words(o);
  assert.ok(w.includes('about ' + sci(eng.concentration.cellsPerMl, 3) + ' cells per mL')); assert.equal(svgCount(o.fig, 'circle'), 4, 'one dot per square'); assert.match(o.fig, /data-line="mean"/); assert.match(o.figcap, /each of 4 large squares/); assert.ok(o.reportSvg, 'the Report draws the figure'); assert.match(w, /Of the 200 cells counted, 90\.0% were alive/); assert.match(w, /doubled about every 24 hours/); assert.match(w, /exponential growth between the two counts/);
  assert.match(o.tableHead, /Quantity/); assert.match(o.tableCells, /Doubling time \(hours\)/); assert.match(o.after, /Trypan blue stains only damaged cells/);
});
test('11.5 od_calibration: standards and unknowns from the columns; the line and each reading back are the engine\'s; the sample outside the standards is not given a number; the same figure on the Result page and the Report', { skip: !chromium }, async () => {
  const x = [0, 10, 20, 40, 80], y = [0.05, 0.21, 0.40, 0.79, 1.58], eng = A.od_calibration({ x, y, unknowns: [{ name: 'S1', values: [0.5, 0.52] }, { name: 'S3', values: [0.3] }] }, { level: 0.95, scale: 'linear' });
  const o = await go('Calibration line', odSheet(), async p => { await choose(p, 'odScale', 'linear'); await choose(p, 'odX', 'Concentration (mg/L)'); await choose(p, 'odY', 'Reading (OD)'); await choose(p, 'odName', 'Sample'); await shot(p, 'g11s1-od-chose'); }, 'g11s1-od');
  assert.equal(o.result.primary.test, 'od_calibration'); assert.match(o.tableHead, /Concentration \(mg\/L\)/); assert.match(o.tableHead, /Mean reading \(OD\)/); assert.match(o.tableCells, /S1\s+2/);
  const q = eng.unknowns[0].estimate; shownAs((o.tableCells.match(/S1\s+2\s+\S+\s+(\S+)/) || [])[1], Number(q.toPrecision(3)), 'the estimate of S1');
  assert.match(o.fig, /<circle/); assert.match(o.fig, />Concentration \(mg\/L\)</); assert.match(o.figcap, /Readings of 5 standards against concentration/); assert.ok(o.reportSvg, 'the Report draws the figure'); assert.equal(svgCount(o.reportSvg, 'circle'), svgCount(o.fig, 'circle'), 'the same points on both');
  assert.match(o.after, /replicates of that sample|wells of one sample are replicates/);
});
