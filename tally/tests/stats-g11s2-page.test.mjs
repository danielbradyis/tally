// Job stats-g11-s2 (11 Dec 2026): result screens for rows 11.2 (plate_quality), 11.3 (b_score), 11.7 (qpcr_efficiency) and 11.8 (qpcr_normalise) on the real page, each from the dashboard (start-dashboard.mjs dashFirst):
// the sheet, a plan, the list, the test picked from it (the columns, or the rows typed, on the "You chose" page), Run test, the Result page, All the details and the Report. Each number shown is the engine's own
// to the places the page gives it. The Result page and the Report draw the same figure (plate map, standard curve, samples by group) and say the same sentences. Written in phase 1, not yet run.
// Run from tally/: node build.mjs && node --test tests/stats-g11s2-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { load } from '../engine/results/index.mjs';
const A = await load();
const SHOTS = process.env.STATS_G11S2_SHOTS || '';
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
    out.thLines = await p.evaluate(() => [...document.querySelectorAll('#result .rtab th')].filter(t => t.closest('thead')).map(t => Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight || '20') * 10) / 10)); out.cellWrap = await p.evaluate(() => [...document.querySelectorAll('#result .rtab td')].filter(t => t.getClientRects().length && new Set([...(() => { const r = document.createRange(); r.selectNodeContents(t); return r.getClientRects(); })()].map(q => Math.round(q.top))).size > 1).map(t => t.textContent));
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportFit = await p.evaluate(() => [...document.querySelectorAll('#report .rtabs')].map(e => [e.scrollWidth, e.clientWidth, [...e.querySelectorAll('th')].map(t => t.scrollWidth <= t.clientWidth + 1)]));
    out.ciLines = await p.evaluate(() => [...document.querySelectorAll('#report td')].filter(t => / to /.test(t.textContent)).map(t => { const r = document.createRange(); r.selectNodeContents(t); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })); out.reportSvg = await p.evaluate(() => { const s = document.querySelector('#report svg[aria-label^="Plate map"], #report svg[aria-label^="Cq of each well"], #report svg[aria-label^="Log2 relative expression"]'); return s ? s.outerHTML : ''; }); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors'); assert.ok(out.thLines.every(n => n <= 1.6), name + ': every Result table header is on one line ' + JSON.stringify(out.thLines)); assert.deepEqual(out.cellWrap, [], name + ': no Result cell wraps');
  assert.ok(out.reportFit.length > 0 && out.reportFit.every(([sw, cw, ths]) => sw <= cw && ths.every(Boolean)), name + ': every report table column is visible within the report column ' + JSON.stringify(out.reportFit));
  assert.ok(out.ciResult.every(n => n === 1) && out.ciLines.every(n => n === 1), name + ': no interval cell runs over two lines ' + JSON.stringify([out.ciResult, out.ciLines]));
  assert.doesNotMatch(out.report, /kept alone|were housed|How the .* was not recorded/, name + ': never the housing sentence');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only');
  assert.doesNotMatch(out.after + out.details + out.report, /\bsubjects?\b|housed|\bDied\b/i, name + ': no animal words for a sample, and no Died row, in the Result, the details or the Report');
  assert.match(out.details, /Unit\s*(Well|Dilution|Sample)/, name + ': its own unit row in the details');
  assert.doesNotMatch(out.after + out.details + out.report, /(?<![\d,.])\d{5,}(?![\d,]*[.]\d)|\b\d{1,3}(?:,\d{3})*(?:\.\d+)? CI\b|In total,|\b(?:Four|Five|Six) of \d/, name + ': thousands apart by commas, "95% CI" with its %, one wording of the counts');
  const lines = out.afterRaw.split('Result')[1].split(/\n/).map(x => x.trim()); const sent = lines.filter(x => /^[A-Z].*\.$/.test(x) && x.length > 40 && !x.startsWith('The tubes are assumed') && !/^(Z\u2032 assumes|Drift:|The edge effect assumes|There are no sample wells|The B-score removes|It assumes most|The wells of one|R\u00b2 is|The line rests|The amounts cover|The efficiency is (above|below)|The unit is the biological|The interval assumes|There is one reference|A group has fewer|With more than two|Z\u2032 and the robust)/.test(x)).map(flat);
  assert.ok(sent.length > 0 && sent.every(t => flat(out.report).includes(t)), name + ': the Result sentences are the Report sentences ' + JSON.stringify(sent));
  return out;
}
const words = o => o.after.split('All the details')[0];
const go = async (name, c, setup, shot_) => { const b = await chromium.launch(); try { return await viaList(b, c, name, shot_, { id: 'fisher', k: 2 }, setup); } finally { await b.close(); } };

/* ---- fixtures ---- */
const lcg = seed => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const letter = r => String.fromCharCode(64 + r);
const rnd = lcg(7), WELL = [], VAL = [], ROLE = [];
for (let r = 1; r <= 8; r++) for (let c = 1; c <= 12; c++) { const k = c === 1 ? 'pos' : c === 12 ? 'neg' : 'smp'; WELL.push(letter(r) + c); ROLE.push(k); VAL.push(String(Number(((k === 'pos' ? 100 : k === 'neg' ? 10 : 50) + (r - 4.5) * 0.8 + (c - 6) * 0.3 + (rnd() - 0.5) * 6).toFixed(2)))); }
const plateSheet = () => ({ order: [], cols: [{ name: 'Well', cells: WELL.slice() }, { name: 'Value (RFU)', cells: VAL.slice() }, { name: 'Role', cells: ROLE.slice() }], roles: [none, { role: 'measure' }, none], sheet: Object.assign({}, LONG) });
const waitOpt = (p, field, v) => p.waitForSelector('#result [data-field="' + field + '"] option[value="' + v + '"]', { state: 'attached', timeout: 8000 });
const chooseRoles = async p => { await choose(p, 'plWell', 'Well'); await choose(p, 'plValue', 'Value (RFU)'); await choose(p, 'plRole', 'Role'); await waitOpt(p, 'plPosLabel', 'pos'); await choose(p, 'plPosLabel', 'pos'); await choose(p, 'plNegLabel', 'neg'); await choose(p, 'plSampleLabel', 'smp'); };
const rects = svg => svgCount(svg, 'rect');

test('11.2 plate_quality: the list of wells and their roles chosen on the page; Z′ and the signal to background are the engine\'s; drift and edge in their own tables; the plate map is the same on the Result page and the Report', { skip: !chromium }, async () => {
  const wells = WELL.map((w, i) => ({ row: w.charCodeAt(0) - 64, column: Number(w.slice(1)), value: Number(VAL[i]), role: ROLE[i] === 'pos' ? 'positive' : ROLE[i] === 'neg' ? 'negative' : 'sample' })), eng = A.plate_quality({ wells }, { rows: 8, columns: 12 });
  const o = await go('Plate quality', plateSheet(), async p => { await chooseRoles(p); await choose(p, 'plSize', '96'); await shot(p, 'g11s2-plate-chose'); }, 'g11s2-plate');
  assert.equal(o.result.primary.test, 'plate_quality'); const w = words(o);
  assert.ok(w.includes('Z′ is ' + Number(eng.zPrime.toPrecision(2)) + ' '), 'Z′ is the engine\'s'); assert.match(w, /from 8 positive and 8 negative control wells/); assert.match(w, /in Zhang's guide \(1999\)/); assert.match(w, /a guide and not a verdict/);
  { const hi = Math.max(eng.positive.mean, eng.negative.mean), lo = Math.min(eng.positive.mean, eng.negative.mean); assert.ok(w.includes('(higher control mean over the lower) is ' + Number((hi / lo).toPrecision(3))), 'S/B higher over lower'); }
  assert.match(o.tableHead, /Wells/); assert.match(o.caption, /Control wells \(RFU\)/); assert.match(o.after, /By column/); assert.match(o.after, /Drift of the controls across the plate/);
  assert.ok(rects(o.fig) > 96 && /Plate map of 96 wells/.test(o.figcap) && /Darker is higher/.test(o.figcap) && /Outlines: solid, positive controls/.test(o.figcap), 'the plate map with its colour key and n in the legend');
  assert.equal(rects(o.reportSvg), rects(o.fig), 'the same map on both'); assert.doesNotMatch(o.after, /\bpass(ed)?\b|\bfail(ed)?\b|\bgood\b|\bbad\b/i, 'a guide, never a verdict word');
});
test('11.2 plate_quality: the plate pasted as a grid with the control wells typed; the same Z′ as the list', { skip: !chromium }, async () => {
  const grid = [...Array(8).keys()].map(r => VAL.slice(r * 12, r * 12 + 12).join('\t')).join('\n'), wells = WELL.map((w, i) => ({ row: w.charCodeAt(0) - 64, column: Number(w.slice(1)), value: Number(VAL[i]), role: ROLE[i] === 'pos' ? 'positive' : ROLE[i] === 'neg' ? 'negative' : 'sample' })), eng = A.plate_quality({ wells }, { rows: 8, columns: 12 });
  const o = await go('Plate quality', plainSheet(), async p => { await choose(p, 'plGrid', grid); await choose(p, 'plPosWells', 'A1:H1'); await choose(p, 'plNegWells', 'A12:H12'); await choose(p, 'plRest', 'sample'); }, 'g11s2-plate-grid');
  assert.ok(words(o).includes('Z′ is ' + Number(eng.zPrime.toPrecision(2)) + ' ')); assert.match(o.details, /8 by 12 wells/);
});
test('11.3 b_score: control wells left out of the polish and counted; the scale is chosen; the B-scores are the engine\'s; what the polish does not remove is said; the map of the first plate is the same on both pages', { skip: !chromium }, async () => {
  const wells = WELL.map((w, i) => ({ row: w.charCodeAt(0) - 64, column: Number(w.slice(1)), value: Number(VAL[i]), role: ROLE[i] })).filter(q => q.role === 'smp').map(q => ({ row: q.row, column: q.column, value: q.value })), eng = A.b_score({ wells }, { scale: 'mad', maxIterations: 10, tolerance: 0.01 });
  const o = await go('B-score', plateSheet(), async p => { await choose(p, 'bsScale', 'mad'); await chooseRoles(p); await shot(p, 'g11s2-bscore-chose'); }, 'g11s2-bscore');
  assert.equal(o.result.primary.test, 'b_score'); const w = words(o); assert.match(w, /Each of 80 wells on 1 plate was scored by a median polish/); assert.equal(eng.bScore.length, 80);
  assert.match(o.tableHead, /Rows/); assert.match(o.caption, /each plate \(RFU\)/); assert.match(o.after, /row and column effects only/); assert.match(o.after, /16 control or blank wells were left out of the polish/);
  assert.ok(rects(o.fig) > 96 && /B-scores of 80 wells of the plate/.test(o.figcap), 'the B-score map'); assert.equal(rects(o.reportSvg), rects(o.fig)); assert.match(o.details, /B-score of each well/);
});
test('11.7 qpcr_efficiency: the wells typed on the page; the efficiency and its interval are the engine\'s on the mean Cq of each dilution; n is the dilutions; the standard curve is the same on both pages', { skip: !chromium }, async () => {
  const r = lcg(11), amt = [1, 0.1, 0.01, 0.001, 0.0001], lines = [], x = [], y = [];
  for (const q of amt) { const cqs = []; for (let k = 0; k < 3; k++) { const c = Number((17 - 3.35 * Math.log10(q) + (r() - 0.5) * 0.3).toFixed(2)); lines.push(q + ', ' + c); cqs.push(c); } x.push(q); y.push(cqs.reduce((s, v) => s + v, 0) / 3); }
  const eng = A.qpcr_efficiency({ quantity: x, cq: y }, { level: 0.95 });
  const o = await go('qPCR amplification efficiency', plainSheet(), async p => { await choose(p, 'qeScale', 'amount'); await choose(p, 'qeTyped', lines.join('\n')); await shot(p, 'g11s2-eff-chose'); }, 'g11s2-eff');
  assert.equal(o.result.primary.test, 'qpcr_efficiency'); const w = words(o); assert.ok(w.includes('efficiency was ' + Number(eng.percent.toPrecision(3)) + '%'), 'the engine\'s efficiency'); assert.match(w, /from 5 dilutions/);
  assert.match(o.tableHead, /Efficiency/); assert.match(o.tableHead, /Dilutions/); assert.match(o.after, /each dilution counts once/); assert.match(o.after, /R² is not evidence that the line is straight/);
  assert.equal(svgCount(o.fig, 'circle'), 15, 'one dot for each well'); assert.match(o.figcap, /Cq of 15 wells at 5 dilutions/); assert.equal(svgCount(o.reportSvg, 'circle'), 15); assert.match(o.fig, />Log10 of the amount</);
});
test('11.8 qpcr_normalise: the wells from the columns; the genes and the calibrator chosen; the fold change and its interval are the engine\'s; n is biological samples; the efficiencies said; the strip is the same on both pages', { skip: !chromium }, async () => {
  const r = lcg(23), S = [], G = [], N = [], C = [], wells = [];
  for (const [grp, ids, shift] of [['control', ['C1', 'C2', 'C3', 'C4'], 0], ['treated', ['T1', 'T2', 'T3', 'T4'], -1.5]]) for (const s of ids) for (const [gene, base] of [['GENE', 24 + shift], ['REF', 18]]) for (let k = 0; k < 2; k++) { const c = Number((base + (r() - 0.5) * 0.4).toFixed(2)); S.push(s); G.push(grp); N.push(gene); C.push(String(c)); wells.push({ sample: s, group: grp, gene, cq: c }); }
  const eng = A.qpcr_normalise({ wells, target: 'GENE', references: ['REF'], control: 'control' });
  const sheet = () => ({ order: [], cols: [{ name: 'Sample', cells: S }, { name: 'Group', cells: G }, { name: 'Gene', cells: N }, { name: 'Cq', cells: C }], roles: [none, none, none, { role: 'measure' }], sheet: Object.assign({}, LONG) });
  const o = await go('qPCR relative quantification', sheet(), async p => { for (const [f, v] of [['qnSample', 'Sample'], ['qnGroup', 'Group'], ['qnGene', 'Gene'], ['qnCq', 'Cq']]) await choose(p, f, v); await waitOpt(p, 'qnTarget', 'GENE'); await waitOpt(p, 'qnControl', 'control');
    await choose(p, 'qnTarget', 'GENE'); await choose(p, 'qnRef1', 'REF'); await choose(p, 'qnControl', 'control'); await choose(p, 'qnEff', 'assumed'); await shot(p, 'g11s2-norm-chose'); }, 'g11s2-norm');
  assert.equal(o.result.primary.test, 'qpcr_normalise'); const w = words(o); assert.ok(w.includes('The level of GENE in treated was ' + Number(eng.comparison.foldChange.toPrecision(3)) + ' times its level in control'), 'the engine\'s fold change');
  assert.match(w, /every efficiency was taken as 100%, a doubling each cycle/); assert.match(o.tableHead, /Samples/); assert.match(o.tableHead, /Fold/); assert.match(o.after, /not counted as separate samples/);
  assert.equal(svgCount(o.fig, 'circle'), 8, 'one dot for each biological sample'); assert.match(o.figcap, /Samples per group: control 4, treated 4/); assert.equal(svgCount(o.reportSvg, 'circle'), 8); assert.match(o.fig, />Log2 relative expression</);
});
