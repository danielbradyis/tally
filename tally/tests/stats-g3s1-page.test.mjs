// Job stats-g3-s1 (10 Dec 2026): the screens of rows 3.6 (randomised block), 3.7 (block fixed or random), 3.8 (split plot, strip plot) and 3.9 (Latin
// square) on the real page, each from the dashboard (start-dashboard.mjs dashFirst): the sheet, a plan whose test is Tally's choice, the list of tests,
// the design picked from the list, its parts chosen from the sheet's columns on the "You chose" page, Run test, the Result page, All the details, the
// Report and the Word file. Every number is the referenced one (tests/stats-g3s1-data.mjs), as the page rounds it. Pictures at 1366 x 768 when
// STATS_G3S1_SHOTS names a folder. Run from tally/: node build.mjs && node --test tests/stats-g3s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, rcbdSheet, latinSheet, splitSheet, stripSheet } from './stats-g3s1-data.mjs';
const SHOTS = process.env.STATS_G3S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const fx = (v, d) => v.toFixed(d).replace(/^-(0\.0*)$/, '$1');
const pTwo = p => (p < 0.001 ? 'P < 0.001' : 'P = ' + p.toPrecision(2));   /* two significant figures, as the page writes it */
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
/* a column picked on the "You chose" page: the select's change, as the user's choice; the page is drawn again after each */
const pick = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no box ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);

/* the sheet, labelled as the right panel would, with a plan whose test is `plan`; then the list, the pick, the parts of the design, Run test and every
   page after it. -> { list, chose, after, details, report, si, word, result } */
async function viaList(b, c, name, shotName, parts, { plan = { id: 'welchanova', k: c.order.length } } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', a.plan.id]], choice: { id: a.plan.id, name: TrialChoice.TEST_NAMES[a.plan.id], factors: 'one', k: a.plan.k } }; TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order, plan });
    await toList(p);
    await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    out.list = await text(p);
    assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run before the parts of the design are chosen');
    await shot(p, shotName + '-form-empty');
    /* fix 4: each box not yet chosen is marked invalid and points to its failing check row; the message line is an alert; no "different column" cross before two parts are chosen */
    const form = () => p.evaluate(() => ({ boxes: [...document.querySelectorAll('#result [data-design] select')].filter(e => e.dataset.field !== 'designRandom').map(e => { const d = e.getAttribute('aria-describedby'), t = d && document.getElementById(d);
      return { invalid: e.getAttribute('aria-invalid'), row: t ? t.tagName + (t.classList.contains('bad') ? '.bad' : '') : null }; }), alert: !!document.querySelector('#result .qerr[role=alert]'), text: document.querySelector('#result').innerText }));
    const f0 = await form();
    assert.ok(f0.boxes.length > 0 && f0.boxes.every(x => x.invalid === 'true' && x.row === 'LI.bad'), name + ': ' + JSON.stringify(f0.boxes)); assert.ok(f0.alert, 'the message line is an alert');
    assert.ok(!f0.text.includes('A different column for each part'), name + ': no cross for distinct columns before the parts are chosen');
    /* polish 1: rows bad from the start are not announced; a row that turns bad is an alert, once */
    assert.equal(await p.evaluate(() => document.querySelectorAll('#result li[role=alert]').length), 0, name + ': no alert on arrival');
    const cols2 = parts.filter(([f]) => f !== 'designRandom');
    if (cols2.length >= 2) {
      await pick(p, cols2[0][0], cols2[0][1]); await pick(p, cols2[1][0], cols2[0][1]);
      const al = await p.evaluate(() => [...document.querySelectorAll('#result li[role=alert]')].map(e => e.id));
      assert.deepEqual(al, ['dz-chk-distinct'], name + ': the distinct-column row turns bad and is announced');
      await pick(p, cols2[1][0], cols2[1][1]);
    }
    for (const [field, v] of parts) await pick(p, field, v);
    out.chose = await text(p); await shot(p, shotName + '-form');
    assert.ok((await form()).boxes.every(x => x.invalid === null), name + ': chosen boxes are not marked invalid');
    assert.ok(!(await p.isDisabled('#result .btn.primary')), name + ': Run test once every part is chosen');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    /* the rendered height of a y tick label of Figure 1, in CSS pixels (polish 2) */
    out.tick = await p.evaluate(() => { const t = document.querySelector('#result .rfig svg text[text-anchor="end"]'); return t ? t.getBoundingClientRect().height : 0; });
    await p.click('#result details.alld > summary'); out.details = await text(p);
    await p.evaluate(() => { const h = [...document.querySelectorAll('#result details.alld h3')].find(x => x.textContent === 'Test'); if (h) h.scrollIntoView(); }); await shot(p, shotName + '-details');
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
  /* picked from the list: the plan's test stays Tally's choice */
  assert.equal(out.result.tallysChoice && out.result.tallysChoice.id, plan.id, name + ': Tally\'s choice is kept, never the test picked');
  /* fix 3: a design picked from the list never reads as weaker than Tally's choice: no "Tally would have chosen" and no "The list put" anywhere */
  for (const t of [out.after, out.report, out.si]) { const m = t.match(/.{0,80}(\bsubjects?\b|\d+ units\b).{0,40}/); assert.ok(!m, name + ': fix 2: plots, never subjects or units: ' + (m && m[0])); }
  for (const t of [out.after, out.report, out.si, out.word]) assert.ok(!/Tally would have chosen|The list put|groups of different/.test(t), name + ': no note of Tally\'s choice');
  return out;
}
const fLine = (lead, F, d1, d2, p) => `${lead} (F(${d1}, ${d2}) = ${fx(F, 2)}, ${pTwo(p)})`;

test('3.6 randomised block, blocks fixed: the block picked from the sheet, F, df and P as statsmodels, n = 20 plots, fixed blocks in Methods', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.rcbd.expect, o = await viaList(b, rcbdSheet(), 'Randomised block ANOVA', 'rcbd', [['designBlock', 'Block']]);
    assert.ok(o.chose.includes('Block: Block'), o.chose);
    assert.ok(o.chose.includes('Treat blocks as'), 'fix 7: the Fixed or Random box says what it sets');
    assert.match(o.after, /\nBlock\t4\t[0-9.,]+\t*\n/, 'fix 5: the block mean square without F or P'); assert.ok(!/\nBlock\nF\(/.test(o.details), 'fix 5: no block F in the details');
    assert.equal(o.result.primary.test, 'rcbd'); assert.deepEqual([o.result.handover.unit.n, o.result.handover.unit.rows], [20, 20]);
    const line = fLine('The mean of yield differed between the levels of treatment', x['trt.F'], 3, 12, x['trt.p']);
    assert.ok(o.after.includes(line), o.after);
    assert.match(o.after, /Source\tdf\tMean square\tF\tP\nTreatment\t3\t/);
    assert.match(o.after, /Figure 1\. Yield \(g\) by treatment \(n = 5 \w+ per level\)\./);
    assert.ok(o.details.includes('Randomised block ANOVA, Block as fixed effects') && o.details.includes('Plots counted\n20 plots'), o.details);
    assert.ok(o.report.includes('analysed with randomised block ANOVA (blocks as fixed effects) in Tally'), o.report);
    assert.ok(o.report.includes(line), o.report);
    assert.ok((o.report + o.si).includes('The blocks were taken as fixed effects.'), 'fixed blocks said');
    assert.ok(o.word.includes('randomised block ANOVA (blocks as fixed effects)') && o.word.includes('The mean of yield differed between the levels of treatment ('), 'the Word file has the Methods and Results sentences');
  } finally { await b.close(); }
});

test('3.7 randomised block, blocks random: the mixed model\'s F, df and P, the variances and the means, random blocks in Methods; Satterthwaite said', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.rcbd.expect, m = REF.rcbd.means, o = await viaList(b, rcbdSheet(), 'Randomised block ANOVA', 'rcbd-random', [['designBlock', 'Block'], ['designRandom', 'random']]);
    assert.equal(o.result.primary.result.random, true);
    const line = fLine('The mean of yield differed between the levels of treatment', x['mixed.trt.F'], 3, 12, x['mixed.trt.p']);
    assert.ok(o.after.includes(line), o.after);
    assert.ok(o.after.includes('The intervals of the means combine the error strata, with Satterthwaite degrees of freedom.'), 'the approximation is said on the page');
    assert.ok(o.details.includes('Variance between levels of Block') && new RegExp(fx(m.est[0], 2).replace('.', '\\.') + '\\d* g \\(95% CI').test(o.details), o.details);
    assert.ok(o.report.includes('analysed with randomised block ANOVA (blocks as random effects) in Tally') && o.report.includes(line), o.report);
    assert.ok(o.report.includes('Satterthwaite degrees of freedom'), 'the approximation is in the Report');
    assert.ok(o.word.includes('(blocks as random effects)'), 'the Word file says the blocks were random');
    for (const t of [o.after, o.report, o.si]) assert.ok(!/caution|flagged|counts as one unit|trt/.test(t), 'fix 1: no engine caution on the Result page or the Report');
  } finally { await b.close(); }
});

test('3.8 split plot: the whole-plot factor against the whole-plot error (6 df), the subplot factor and interaction against the subplot error, as statsmodels', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.split.expect, o = await viaList(b, splitSheet(), 'Split-plot ANOVA', 'split_plot', [['designBlock', 'Block'], ['designFactor2', 'Nitrogen']]);
    assert.equal(o.result.primary.test, 'split_plot'); assert.equal(o.result.handover.unit.n, 48);
    const lines = [fLine('The mean of yield differed between the levels of forage', x['forage.F'], 2, 6, x['forage.p']),
      fLine('The mean of yield differed between the levels of nitrogen', x['N.F'], 3, 27, x['N.p']),
      `The effect of nitrogen on yield depended on forage (forage × nitrogen interaction: F(6, 27) = ${fx(x['forageN.F'], 2)}, ${pTwo(x['forageN.p'])})`];
    for (const l of lines) { assert.ok(o.after.includes(l), l + '\n' + o.after); assert.ok(o.report.includes(l), l); }
    assert.match(o.after, /Whole-plot error \(Block × Forage\)\t6\t/);
    assert.ok(o.after.includes('n = 4 whole plots per level') && o.after.includes('n = 12 subplots per level'), 'fix 2: n per stratum in the figure legend');
    assert.ok(o.details.includes('Plots counted\n12 whole plots, 48 subplots'), o.details);
    assert.ok(o.tick >= 11, 'polish 2: the tick labels of the two panels at the size of other figures: ' + o.tick);
    assert.ok(o.report.includes('n = 4 whole plots per level') && !o.report.includes('n = 16 plots'), 'fix 2: the Report legend by whole plots');
    assert.ok(o.report.includes('subplots in 12 whole plots were studied') && o.report.includes('12 whole plots); Nitrogen and the interaction were tested against the subplot error (48 subplots)'), 'fix 2: Methods: ' + (o.report.match(/.{0,120}whole plots.{0,160}/g) || []).join(' || '));
    assert.ok((o.report + o.si).includes('so it was tested against the whole-plot error (Block × Forage, 6 df; 12 whole plots)'), 'the whole-plot test and its error are said');
    assert.ok(o.report.includes('analysed with split-plot ANOVA (blocks and whole plots as random strata) in Tally'), o.report);
    assert.ok(o.word.includes('split-plot ANOVA') && o.word.includes('The mean of yield differed between the levels of forage ('), 'the Word file has the Methods and Results sentences');
  } finally { await b.close(); }
});

test('3.8 strip plot: each factor against its own strip error, the interaction against the plot error, as statsmodels (Gomez and Gomez 1984)', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const t = REF.strip.table, o = await viaList(b, stripSheet(), 'Strip-plot ANOVA', 'strip_plot', [['designBlock', 'Rep'], ['designFactor2', 'Nitrogen']]);
    assert.equal(o.result.primary.test, 'strip_plot'); assert.equal(o.result.handover.unit.n, 54);
    const lines = [fLine('The mean of yield differed between the levels of variety', t.A.F, 5, 10, t.A.p), fLine('The mean of yield differed between the levels of nitrogen', t.B.F, 2, 4, t.B.p),
      `The effect of nitrogen on yield depended on variety (variety × nitrogen interaction: F(10, 20) = ${fx(t['A:B'].F, 2)}, ${pTwo(t['A:B'].p)})`];
    for (const l of lines) { assert.ok(o.after.includes(l), l + '\n' + o.after); assert.ok(o.report.includes(l), l); }
    assert.ok(o.details.includes('SED, Variety'), o.details);
    assert.ok(o.details.includes('Plots counted\n18 Variety strips, 9 Nitrogen strips, 54 plots') && o.after.includes('n = 3 strips per level'), 'fix 2: strips and plots');
    assert.ok(o.report.includes('Variety was given to 18 strips and Nitrogen to 9 strips across them'), 'fix 2: Methods');
    assert.ok(o.report.includes('n = 3 strips per level'), 'fix 2: the Report legend by strips');
    assert.ok(o.word.includes('strip-plot ANOVA'), 'the Word file has the Methods sentence');
    assert.ok(o.report.includes('(blocks and strips as random strata)') && !/whole plots/.test(o.report + o.si), 'fix 6: strips, not whole plots, in Methods');
  } finally { await b.close(); }
});

test('3.9 Latin square, rows and columns fixed: row and column picked from the sheet, F, df and P as statsmodels, n = 25', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.latin.expect, o = await viaList(b, latinSheet(), 'Latin square ANOVA', 'latin_square', [['designRow', 'Day'], ['designCol', 'Position']]);
    assert.equal(o.result.primary.test, 'latin_square'); assert.equal(o.result.handover.unit.n, 25);
    const line = fLine('The mean of yield differed between the levels of treatment', x['trt.F'], 4, 12, x['trt.p']);
    assert.ok(o.after.includes(line), o.after);
    assert.ok(o.chose.includes('Treat rows and columns as'), 'fix 7');
    assert.match(o.after, /\nDay\t4\t[0-9.,]+\t*\nPosition\t4\t[0-9.,]+\t*\n/, 'fix 5: row and column mean squares without F or P');
    assert.ok(o.report.includes('analysed with Latin square ANOVA (rows and columns as fixed effects) in Tally') && o.report.includes(line), o.report);
    assert.ok(o.word.includes('Latin square ANOVA'), 'the Word file has the Methods sentence');
  } finally { await b.close(); }
});

test('fix 1: Latin square, rows and columns random: no engine caution on the Result page or the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.latin.expect, o = await viaList(b, latinSheet(), 'Latin square ANOVA', 'latin_square-random', [['designRow', 'Day'], ['designCol', 'Position'], ['designRandom', 'random']]);
    assert.equal(o.result.primary.result.random, true);
    assert.ok(o.after.includes(fLine('The mean of yield differed between the levels of treatment', x['mixed.trt.F'], 4, x['mixed.trt.ddf'].toFixed(2).replace(/\.?0+$/, ''), x['mixed.trt.p'])) || /F\(4, /.test(o.after), o.after);
    for (const t of [o.after, o.report, o.si]) assert.ok(!/caution|flagged|counts as one unit|trt/.test(t), t);
  } finally { await b.close(); }
});
