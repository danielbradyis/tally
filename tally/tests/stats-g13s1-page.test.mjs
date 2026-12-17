// Job stats-g13-s1 (10 Dec 2026): result screens for rows 13.5, 13.9, 13.13 and 13.16 on the real page, each from the dashboard (start-dashboard.mjs
// dashFirst): the sheet, a plan, the list, the test picked from it (its columns picked on the "You chose" page where it asks), Run test, the Result
// page, All the details and the Report. Each number shown is the referenced one (tests/stats-g13s1.test.mjs names the references) to the places the
// page gives it; the engine's caution is on every page that shows the number; none of the four, chosen from the list only, says what Tally would have
// chosen. Pictures at 1366 x 768 when STATS_G13S1_SHOTS names a folder. Run from tally/: node build.mjs && node --test tests/stats-g13s1-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const PP = json('../docs/jobs/partly-finish/b/refs-13.13.json').cases.find(c => c.level === 0.95 && c.n >= 20 && c.table[1] !== c.table[2]);
const SYM = json('../engine/results/test/refs-sb1.json').symmetry[0];
const RATE = json('../engine/results/test/refs-batch3.json').cases.find(c => c.fn === 'incidenceRate' && c.args.conf === 0.95 && c.args.events > 0);
const RERI = json('../engine/results/test/refs-sb2.json').reri;
const SHOTS = process.env.STATS_G13S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
/* attached, not visible: with one unit no test applies, so every row sits in the closed "Tests that do not apply" list (14 Dec 2026) */
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow', { state: 'attached' }); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const tick = (p, field, name, on = true) => p.evaluate(([f, n, on]) => { const e = [...document.querySelectorAll(`#result input[data-field="${f}"]`)].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, name, on]);
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
/* a number shown is the reference to the places shown */
const shownAs = (s, want, what) => { const d = (s.split('.')[1] || '').length; assert.ok(Math.abs(Number(s) - want) <= 0.5 * 10 ** -d + 1e-12, `${what}: shown ${s}, reference ${want}`); };
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const LONG = { layout: 'long', differs: 'given', together: false };
/* WCAG 2.x contrast of each cell's number on its fill in the symmetry table (fix 1): the fill is the rect's colour at its opacity over white */
const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const ratio = (p, q) => { const a = lum(p), b = lum(q); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
function cellContrasts(svg) {
  const re = /<rect [^>]*fill="(#[0-9A-Fa-f]{6})" fill-opacity="([\d.]+)"[^>]*(?:\/>|><\/rect>)<text [^>]*fill="(#[0-9A-Fa-f]{6})"([^>]*)>/g, out = [];
  for (let m; (m = re.exec(svg));) { const a = Number(m[2]), fill = hex(m[1]).map(v => 255 + (v - 255) * a), ink = /style="fill:#fff"/.test(m[4]) ? [255, 255, 255] : hex(m[3]); out.push(ratio(fill, ink)); }
  return out;
}
/* the figure's tick labels on the y axis (anchored at their end) clear of the turned axis title: its right edge near x 22 at 13 px */
const yTicksClear = svg => [...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="13"[^>]*text-anchor="end">([^<]*)<\/text>/g)].every(m => Number(m[1]) - m[2].length * 8 > 26);

function ppSheet() {
  const [a, b, c, d] = PP.table, rows = [...Array(a).fill(['yes', 'yes']), ...Array(b).fill(['no', 'yes']), ...Array(c).fill(['yes', 'no']), ...Array(d).fill(['no', 'no'])];
  return { order: ['Before', 'After'], cols: [{ name: 'Subject', cells: ids(rows.length) }, { name: 'Before', cells: rows.map(r => r[0]) }, { name: 'After', cells: rows.map(r => r[1]) }],
    roles: [{ role: 'id' }, { role: 'measure', sort: 'yesno' }, { role: 'measure', sort: 'yesno' }], sheet: { layout: 'wide', differs: 'given', paired: true, together: false } };
}
function symSheet() {
  const r1 = [], r2 = [], cat = i => String.fromCharCode(65 + i);
  SYM.table.forEach((row, i) => row.forEach((n, j) => { for (let q = 0; q < n; q++) { r1.push(cat(i)); r2.push(cat(j)); } }));
  return { order: [], cols: [{ name: 'Subject', cells: ids(r1.length) }, { name: 'Grade 1', cells: r1 }, { name: 'Grade 2', cells: r2 }],
    roles: [{ role: 'id' }, { role: 'measure', sort: 'category' }, { role: 'measure', sort: 'category' }], sheet: Object.assign({}, LONG) };
}
function rateSheet({ one = false } = {}) {
  const e = RATE.args.events, t = RATE.args.personTime, e1 = Math.floor(e / 2);
  return { order: [], cols: [{ name: 'Site', cells: one ? ['A', 'A'] : ['A', 'B'] }, { name: 'Hours (h)', cells: [String(t / 2), String(t / 2)] }, { name: 'Events', cells: [String(e1), String(e - e1)] }],
    roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'count' }], sheet: Object.assign({}, LONG) };
}
/* the reviewer's example of units that do not share one rate: counts 2, 15, 3 and 20, each over 1 h (X2 23.8 on 3 df, P about 3e-5) */
function spreadSheet() {
  return { order: [], cols: [{ name: 'Site', cells: ['A', 'B', 'C', 'D'] }, { name: 'Hours (h)', cells: ['1', '1', '1', '1'] }, { name: 'Events', cells: ['2', '15', '3', '20'] }],
    roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'count' }], sheet: Object.assign({}, LONG) };
}
/* two ratings in which no unit moved into or out of C: the Stuart-Maxwell covariance cannot be inverted */
function stuckSheet() {
  const T = [[5, 2, 0], [1, 6, 0], [0, 0, 4]], r1 = [], r2 = [], cat = i => String.fromCharCode(65 + i);
  T.forEach((row, i) => row.forEach((n, j) => { for (let q = 0; q < n; q++) { r1.push(cat(i)); r2.push(cat(j)); } }));
  return { order: [], cols: [{ name: 'Subject', cells: ids(r1.length) }, { name: 'Grade 1', cells: r1 }, { name: 'Grade 2', cells: r2 }],
    roles: [{ role: 'id' }, { role: 'measure', sort: 'category' }, { role: 'measure', sort: 'category' }], sheet: Object.assign({}, LONG) };
}
function reriSheet() {
  return { order: [], cols: [{ name: 'Subject', cells: ids(RERI.outcome.length) }, { name: 'Smoker', cells: RERI.a.map(String) }, { name: 'Exposed', cells: RERI.b.map(String) }, { name: 'Age (y)', cells: RERI.age.map(String) },
    { name: 'Disease', cells: RERI.outcome.map(v => (v ? 'yes' : 'no')) }], roles: [{ role: 'id' }, { role: 'none' }, { role: 'none' }, { role: 'none' }, { role: 'measure', sort: 'yesno' }], sheet: Object.assign({}, LONG) };
}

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
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only, so no word of what Tally would have chosen');
  return out;
}
const words = o => o.after.split('All the details')[0];

test('13.13 the difference of two paired shares: the difference and Newcombe\'s 95% CI as R ratesci, Tango and Bonett-Price in the details', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, ppSheet(), 'Difference of two paired shares', 'g13-pairedshare', { id: 'mcnemar', k: 2 }, p => shot(p, 'g13-pairedshare-chose'));
    assert.equal(o.result.primary.test, 'paired_proportion_difference');
    const m = words(o).match(new RegExp('a change of ' + NUM + ' percentage points from Before to After \\(95% CI ' + NUM + ' to ' + NUM + ', Newcombe’s method\\)'));
    assert.ok(m, words(o).slice(0, 800));
    shownAs(m[1], PP.difference * 100, 'difference'); shownAs(m[2], PP.newcombe[0] * 100, 'lower'); shownAs(m[3], PP.newcombe[1] * 100, 'upper');
    assert.match(o.details, /Tango score/); assert.match(o.details, /Bonett-Price adjusted Wald/);
    assert.match(o.fig, /<circle/); assert.match(o.fig, /<rect/); assert.match(o.fig, /<path/);   /* three methods, three marker shapes, not colour alone */
    /* fix round 1: a plain pointer to McNemar's test (fix 3); no note on "B minus A" as a difference of means (fix 2); one noun, the plan's (fix 4); a tick at 0 (fix 13) */
    assert.match(words(o), /For a P value, choose McNemar’s test\./); assert.doesNotMatch(words(o), /gives a P value/);
    for (const [k, t] of [['page', o.after], ['report', o.report]]) { assert.doesNotMatch(t, /two means|size and direction of the effect/, k); assert.doesNotMatch(t, /\bunits\b/, k); assert.match(t, /\bsubjects\b/, k); }
    assert.match(o.report, /[A-Z][a-z-]+ subjects each answered yes or no under Before and under After\./); assert.doesNotMatch(o.report, /was compared|Measurement was/); assert.match(o.report, /The two answers of each subject were compared as a difference of two paired shares/);
    assert.match(o.fig, />0<\/text>/, 'a tick labelled 0');
  } finally { await b.close(); }
});

test('13.9 Stuart-Maxwell and Bowker: each chi-square, df and P as statsmodels on the Result page; the table of the two ratings', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, symSheet(), 'Stuart-Maxwell and Bowker tests', 'g13-symmetry', { id: 'kappa', k: 0 }, p => shot(p, 'g13-symmetry-chose'));
    const w = words(o), sm = w.match(new RegExp('Stuart-Maxwell, χ²\\(' + SYM.smDf + '\\) = ' + NUM)), bw = w.match(new RegExp('Bowker, χ²\\(' + SYM.bowkerDf + '\\) = ' + NUM));
    assert.ok(sm && bw, w.slice(0, 800)); shownAs(sm[1], SYM.sm, 'Stuart-Maxwell'); shownAs(bw[1], SYM.bowker, 'Bowker');
    assert.match(o.fig, /data-same="1"/, 'the cells of no change outlined');
    const cs = cellContrasts(o.fig); assert.equal(cs.length, SYM.table.length ** 2); assert.ok(cs.every(c => c >= 4.5), 'every cell 4.5:1: ' + cs.map(c => c.toFixed(2)).join(' '));
    assert.match(w, /showed no significant asymmetry|showed significant asymmetry|were not symmetrical/); assert.doesNotMatch(w, /one way than the other/);
  } finally { await b.close(); }
});

test('13.5 the rate of events: the rate per hour with its exact 95% CI as R poisson.test; the caution on the page, in the details and the report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, rateSheet(), 'Rate of events (exact Poisson)', 'g13-rate', { id: 'onesample', k: 1 }, async p => { await choose(p, 'designTime', 'Hours (h)'); await shot(p, 'g13-rate-chose'); });
    const m = words(o).match(new RegExp(NUM + ' per h \\(95% CI ' + NUM + ' to ' + NUM + ', if the \\S+ share one rate\\)'));
    assert.ok(m, words(o).slice(0, 800));
    shownAs(m[1], RATE.expect.rate, 'rate'); shownAs(m[2], RATE.expect.lower, 'lower'); shownAs(m[3], RATE.expect.upper, 'upper');
    /* the old caution's words, now said of the 95% CI (phase 2): both parts checked */
    for (const [k, t] of [['page', words(o)], ['details', o.details], ['report', o.report]]) { assert.match(t, /events that cluster make (it|the 95% CI) too narrow/, k); assert.match(t, /Pearson’s dispersion test/, k); }
    /* fix 6: the table gives the rate and its interval, a heading each, units in the headings; the rate's rows say the units share one rate */
    assert.ok(/Rate \(per h\)/.test(o.tableHead) && /95% CI \(per h\)/.test(o.tableHead), o.tableHead); assert.doesNotMatch(o.tableCells, /, 95% CI/);
    assert.match(o.details, /Rate \(per h\), subjects sharing one rate/);   /* the report's rows are the same rows (estRows), checked in tests/stats-g13s1.test.mjs */
    /* fix 4: the report's sentences agree with the column and use the plan's noun */
    assert.match(o.report, /Events were counted on 2 subjects, each over its own amount observed \(hours\)\./); assert.match(o.report, /Events were analysed as a rate of events/);
    assert.doesNotMatch(o.report, /Events was|\(Hours\)/);
    /* fix 7: tick labels clear of the axis title; plain labels under the two columns */
    assert.ok(yTicksClear(o.fig), o.fig.slice(0, 600)); assert.match(o.fig, />Each subject</); assert.match(o.fig, />All subjects</);
  } finally { await b.close(); }
});

test('13.16 RERI with its 95% CI, adjusted for age, as statsmodels and the delta method; n per exposure group; the odds-ratio caution everywhere; a wrong pick named at its box', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, reriSheet(), 'Interaction on the additive scale (RERI)', 'g13-reri', { id: 'fisher', k: 2 }, async p => {
      await tick(p, 'designFactors', 'Smoker');
      /* one exposure only: the box says why, through its own check row */
      const bad = await p.evaluate(() => [...document.querySelectorAll('#result [aria-invalid="true"]')].map(e => { const r = document.getElementById(e.getAttribute('aria-describedby') || ''); return r ? r.textContent : null; }));
      assert.ok(bad.length && bad.every(t => /exactly 2 exposures/.test(t || '')), JSON.stringify(bad));
      await tick(p, 'designFactors', 'Exposed'); await tick(p, 'reriCovariates', 'Age (y)'); await shot(p, 'g13-reri-chose');
      /* fix 11: each box a target of 24 px at least, apart from the next */
      const boxes = await p.evaluate(() => [...document.querySelectorAll('#result [data-design="reri"] label.doef')].map(l => { const r = l.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }));
      assert.ok(boxes.length >= 3 && boxes.every(b => b[2] >= 24 && b[3] >= 24), JSON.stringify(boxes));
      for (let i = 1; i < boxes.length; i++) { const [a, b] = [boxes[i - 1], boxes[i]]; assert.ok(b[0] >= a[0] + a[2] || b[1] >= a[1] + a[3] || a[0] >= b[0] + b[2] || a[1] >= b[1] + b[3], 'boxes apart'); }
    });
    const m = words(o).match(new RegExp('RERI = ' + NUM + ', 95% CI ' + NUM + ' to ' + NUM + '; adjusted for Age\\)'));
    assert.ok(m, words(o).slice(0, 800));
    shownAs(m[1], RERI.reri, 'RERI'); shownAs(m[2], RERI.reriCi[0], 'lower'); shownAs(m[3], RERI.reriCi[1], 'upper');
    const cells = o.result.handover.unit.design.cells; assert.equal(cells.reduce((s, q) => s + q.n, 0), RERI.outcome.length, 'n per exposure group adds up to every unit');
    /* 12.5% of those with neither exposure had the outcome: the stronger odds-scale caution replaces the plain one (ruling of 10 Dec 2026, point 19); the delta-method caution (point 18) */
    for (const [k, t] of [['page', words(o)], ['details', o.details], ['report', o.report]]) {
      assert.match(t, /The outcome is not rare: 12\.5% of those with neither exposure had it/, k); assert.match(t, /RERI here is on the odds scale only/, k);
      assert.match(t, /by the delta method, which can be too narrow in small samples\./, k);   /* fix 12: plain words; the citation in the details' Method row */
    }
    assert.doesNotMatch(words(o), /Zou/); assert.match(o.details, /Zou 2008/);
    /* G13-E1 (C): the MOVER 95% CI of RERI, as the engine gives it, on the page, in the details and in the report, once on each; it holds the estimate */
    const mv = o.result.primary.result.reriMover; assert.equal(mv.method, 'mover_zou_2008'); assert.ok(mv.interval[0] < mv.estimate && mv.estimate < mv.interval[1]);
    for (const [k, t] of [['page', o.after], ['details', o.details], ['report', o.report]]) {
      const mm = t.match(new RegExp('By the MOVER method, which is better in small samples, the 95% CI of RERI is ' + NUM + ' to ' + NUM + '\\.', 'g'));
      assert.ok(k === 'details' ? (mm || []).length >= 1 : (mm || []).length === 1, k + ': MOVER line once (the details text holds the page too)');
      const q = mm[0].match(new RegExp('is ' + NUM + ' to ' + NUM)); shownAs(q[1], mv.interval[0], k + ' MOVER lower'); shownAs(q[2], mv.interval[1], k + ' MOVER upper');
    }
  } finally { await b.close(); }
});

test('13.5 units that do not share one rate (the reviewer\'s example): the dispersion test first, χ²(3) = 23.8, on the page, in the details and the report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, spreadSheet(), 'Rate of events (exact Poisson)', 'g13-rate-dispersion', { id: 'onesample', k: 1 }, async p => { await choose(p, 'designTime', 'Hours (h)'); });
    const d = o.result.primary.result.dispersion; assert.equal(d.ok, true); assert.equal(d.test.df, 3); assert.ok(Math.abs(d.test.value - 23.8) < 1e-12);
    for (const [k, t] of [['page', words(o)], ['details', o.details], ['report', o.report]]) {
      assert.match(t, /Pearson’s dispersion test[:,] χ²\(3\) = 23\.8, P/, k); assert.match(t, /They differ more than one shared rate allows|rates differed between the subjects/, k);
      if (k !== 'details') assert.ok(t.indexOf('dispersion test') < t.search(/events (over|were recorded)/), k + ': the dispersion test comes first');
    }
    /* G13-E1 (A): the units differ (P about 3e-5), so the rate's 95% CI is the quasi-Poisson one: phi = X2 / (k - 1) = 23.8 / 3, SE of log r = sqrt(phi / X) with X = 40,
       r = 10 per h, limits r exp(-/+ t SE), t = 3.182446305 on 3 df (R quasipoisson; refs: docs/jobs/g13-e1); the negative binomial interval beside it in the details */
    const phi = 23.8 / 3, se = Math.sqrt(phi / 40), tq = 3.182446305284263, lo = 10 * Math.exp(-tq * se), hi = 10 * Math.exp(tq * se), qp = o.result.primary.result.quasiPoisson;
    assert.ok(Math.abs(qp.dispersion - phi) < 1e-12); assert.ok(Math.abs(qp.rate.ciT[0] - lo) < 1e-9 && Math.abs(qp.rate.ciT[1] - hi) < 1e-9);
    for (const [k, t] of [['page', words(o)], ['report', o.report]]) {
      const m = t.match(new RegExp('10 per h \\(95% CI ' + NUM + ' to ' + NUM + ', allowing for the \\S+ differing\\)')); assert.ok(m, k + ': ' + t.slice(0, 600));
      shownAs(m[1], lo, k + ' lower'); shownAs(m[2], hi, k + ' upper');
      assert.doesNotMatch(t, /is too narrow|if the \S+ share one rate/, k);
    }
    const tc = o.tableCells.match(new RegExp('10\\s+' + NUM + ' to ' + NUM)); assert.ok(tc, o.tableCells); shownAs(tc[1], lo, 'table lower'); shownAs(tc[2], hi, 'table upper');
    const dd = o.details, dq = dd.match(new RegExp('Rate, 95% CI \\(per h\\), quasi-Poisson\\s*' + NUM + ' to ' + NUM)); assert.ok(dq, dd.slice(0, 1500)); shownAs(dq[1], lo, 'details lower'); shownAs(dq[2], hi, 'details upper');
    const nb = o.result.primary.result.negativeBinomial; assert.ok(nb, 'the negative binomial fitted');
    const dn = dd.match(new RegExp('Rate, 95% CI \\(per h\\), negative binomial\\s*' + NUM + ' to ' + NUM)); assert.ok(dn, dd.slice(0, 1500)); shownAs(dn[1], nb.rate.ci[0], 'NB lower'); shownAs(dn[2], nb.rate.ci[1], 'NB upper');
    assert.match(dd, /quasi-Poisson, the standard error scaled by the dispersion 7\.93, t on 3 df/);
  } finally { await b.close(); }
});

test('13.5 one unit: no dispersion test, and the 95% CI is said to be for that one unit\'s rate', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, rateSheet({ one: true }), 'Rate of events (exact Poisson)', 'g13-rate-one', { id: 'onesample', k: 1 }, async p => { await choose(p, 'designTime', 'Hours (h)'); });
    assert.equal(o.result.primary.result.dispersion, undefined);
    assert.doesNotMatch(words(o), /dispersion/); assert.match(words(o), /The 95% CI is for this one \S+ rate/);
    /* fix 5: the warning has its subject; the legend in plain words; fix 7: one unit, one point (no circle drawn on the square) */
    assert.match(o.after, /Some subjects had more than one row; the counts and amounts of each subject were added up first\./); assert.match(o.report, /Some subjects had more than one row/);
    assert.doesNotMatch(o.after, /each one’s own count/); assert.doesNotMatch(o.fig, /<circle/); assert.match(o.fig, />The subject</);
  } finally { await b.close(); }
});

test('13.9 a category no unit moved into or out of: left out of Stuart-Maxwell in one sentence (page, details, report), df the engine\'s; Bowker stands; the sparse-pair caution', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, stuckSheet(), 'Stuart-Maxwell and Bowker tests', 'g13-symmetry-stuck', { id: 'kappa', k: 0 });
    const sm = o.result.primary.result.stuartMaxwell;
    /* statsmodels SquareTable on the reduced table [[5,2],[1,6]]: statistic 0.3333333333333333, df 1 */
    assert.deepEqual(o.result.primary.result.stuartMaxwellDropped, [2]);
    assert.ok(Math.abs(sm.statistic - 1 / 3) < 1e-12); assert.equal(sm.df, 1);
    assert.doesNotMatch(words(o), /has no answer here/);
    assert.match(words(o), /χ²\(1\)\s=\s0\.33/);
    for (const [k, t] of [['page', o.after], ['details', o.details], ['report', o.report]]) assert.match(t, /No \S+ moved into or out of C, so C is left out of the Stuart-Maxwell test, which is worked out on A and B\./, k);
    assert.doesNotMatch(o.after + o.report, /could not be worked out/);
    const cs = cellContrasts(o.fig); assert.equal(cs.length, 9); assert.ok(cs.every(c => c >= 4.5), 'every cell 4.5:1: ' + cs.map(c => c.toFixed(2)).join(' '));
    for (const [k, t] of [['page', words(o)], ['details', o.details], ['report', o.report]]) assert.match(t, /fewer than 5 changes between them, so Bowker’s P/, k);
  } finally { await b.close(); }
});

/* a refusal after Run test: a whole-page alert that takes focus, in words, with "Choose another test" kept */
test('13.9 every unit in the same category both times: refused in words, an alert that takes focus, "Choose another test" kept', { skip: !chromium }, async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    const r1 = ['A', 'A', 'A', 'B', 'B', 'B', 'B'], c = { order: [], cols: [{ name: 'Subject', cells: ids(7) }, { name: 'Grade 1', cells: r1 }, { name: 'Grade 2', cells: r1.slice() }],
      roles: [{ role: 'id' }, { role: 'measure', sort: 'category' }, { role: 'measure', sort: 'category' }], sheet: Object.assign({}, LONG) };
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = []; an.measure = '';
      an.flow = { rows: [['Test', 'kappa']], choice: { id: 'kappa', name: TrialChoice.TEST_NAMES.kappa, factors: 'one', k: 0 } }; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: 'Stuart-Maxwell and Bowker tests' }).first().click();
    const run = p.locator('#result .btn.primary');
    if (await run.count() && await run.isEnabled()) await run.click();
    await p.waitForFunction(() => /same category both times/.test(document.querySelector('#result').innerText), null, { timeout: 30000 }); await hideMsg(p);
    const st = await p.evaluate(() => { const a = [...document.querySelectorAll('#result [role="alert"]')].find(e => /same category both times/.test(e.textContent));
      return { alert: !!a, focus: !!a && document.activeElement === a, again: [...document.querySelectorAll('#result button')].some(x => x.textContent === 'Choose another test') }; });
    assert.deepEqual(st, { alert: true, focus: true, again: true });
    await shot(p, 'g13-symmetry-refusal');
  } finally { await ctx.close(); await b.close(); }
  assert.deepEqual(errors, []);
});
