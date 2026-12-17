// Job stats-g2-s2 (10 Dec 2026): the screens of rows 2.9 (nested t-test, nested one-way ANOVA), 2.14 (z-test with a known SD), 2.15 (Brunner-Munzel)
// and 2.16 (tests from summary statistics) on the real page, each from the dashboard (start-dashboard.mjs dashFirst): the sheet, a plan whose test is
// Tally's choice, the list of tests, a pick from the list (with the numbers typed on the "You chose" page where the test asks for them), Run test, the
// Result page, All the details, the Report and the Word file. Then the test bar: the Paired switch says which test replaces one with no paired form and
// brings the picked test back, and a nested test picked from the bar finds the cage column itself. Every number is the referenced one
// (tests/stats-g2s2-data.mjs), as the page rounds it. Pictures at 1366 x 768 when STATS_G2S2_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g2s2-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, bmSheet, zSheet, nestSheet, summaryRows } from './stats-g2s2-data.mjs';
const SHOTS = process.env.STATS_G2S2_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[\u00a0\u202f]/g, ' ').replace(/−/g, '-');
const fx = (v, d) => v.toFixed(d).replace(/^-(0\.0*)$/, '$1');
const pTwo = p => (p < 0.001 ? 'P < 0.001' : 'P = ' + p.toPrecision(2));   /* two significant figures, a trailing zero kept (P = 0.0010), as the page writes it */
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
/* a typed number on the "You chose" page: the box's change, as the user's Tab out of it; the page is drawn again after each */
/* the error tied to its box: aria-invalid on the box, aria-describedby naming a sentence with role alert -> that sentence's text, or '' */
const tiedError = (p, sel) => p.evaluate(s => { const e = document.querySelector('#result ' + s); if (!e || e.getAttribute('aria-invalid') !== 'true') return '';
  const w = document.getElementById(e.getAttribute('aria-describedby') || ''); return w && w.getAttribute('role') === 'alert' ? w.textContent : ''; }, sel);
/* each heading of the summary form starts where the boxes under it start (one grid) */
const aligned = p => p.evaluate(() => { const hs = [...document.querySelectorAll('#result [data-summary] [data-head]')], row = [...document.querySelectorAll('#result [data-summary] [data-row="0"]')];
  return hs.length === 4 && row.length === 4 && hs.every((h, i) => Math.abs(h.getBoundingClientRect().left - row[i].getBoundingClientRect().left) < 3); });
const typeIn = (p, sel, v) => p.evaluate(([s, v]) => { const e = document.querySelector('#result ' + s); if (!e) throw new Error('no box ' + s); if (e.type === 'checkbox') e.checked = !!v; else e.value = String(v); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);

/* the sheet, labelled as the right panel would, with a plan whose test is `plan`; then the list, the pick (and fill, on the "You chose" page), Run test
   and every page after it. -> { list, chose, after, details, report, si, word, result } */
async function viaList(b, c, name, shotName, { plan = { id: 'welch', k: 2 }, fill = null, na = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); t.meta.cols[j].unit = 'g'; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', a.plan.id]], choice: Object.assign({ id: a.plan.id, name: TrialChoice.TEST_NAMES[a.plan.id], factors: 'one', k: a.plan.k }, a.plan.more || {}) }; TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order, plan });
    await toList(p);
    if (na) await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    out.list = await text(p); await shot(p, shotName + '-list');
    if (fill) { await fill(p); out.chose = await text(p); await shot(p, shotName + '-form'); }
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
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
  return out;
}

test('2.15 Brunner-Munzel: picked from the list, the chance, its interval, t, df and P as R brunnermunzel, on the page, in the details, the Report and the Word file', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.bm, e = x.r.bm_package_estimate, o = await viaList(b, bmSheet(), 'Brunner-Munzel test', 'brunnermunzel');
    assert.equal(o.result.primary.test, 'brunnermunzel');
    const line = `Values of weight tended to be higher in the Treated group than in the Control group (probability that a value in Treated is higher than one in Control, ties counted as half: ${fx(e, 2)}, 95% CI ${fx(x.ci[0], 2)} to ${fx(x.ci[1], 2)}; t(${fx(x.r.bm_package_df, 2)}) = ${fx(x.p.statistic, 2)}, ${pTwo(x.p.p)}).`;
    assert.ok(o.after.includes(line), o.after);
    if (x.ci[1] > 1) assert.ok(o.after.includes('The 95% CI is the estimate plus or minus a multiple of its standard error, so it can pass 0 or 1, which a chance cannot.'), 'the interval past 1 is said');
    assert.ok(o.details.includes('Brunner-Munzel test, two-sided') && o.details.includes(`t(${fx(x.r.bm_package_df, 2)}) = ${fx(x.p.statistic, 3)}`), o.details);
    assert.match(o.after, /Figure 1\. Weight \(g\) of each subject \(n = 7 to 15 subjects per group\)\. Each dot is one subject\./);
    assert.ok(o.report.includes('Weight was analysed with the Brunner-Munzel test in Tally'), o.report);
    assert.ok(o.report.includes(line), o.report);
    assert.ok(o.word.includes('the Brunner-Munzel test') && o.word.includes('Values of weight tended to be higher in the Treated group than in the Control group ('), 'the Word file has the Methods and Results sentences');
  } finally { await b.close(); }
});

test('2.14 z-test with a known SD: the plan\'s reference value shown, the known SD typed, then the mean, z and P as SciPy, in the Report and the Word file', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.z, ex = x.expect;
    const o = await viaList(b, zSheet(), 'One-sample z-test with a known SD', 'zknown', { plan: { id: 'onesample', k: 1, more: { fixed: x.mu } }, na: true,
      fill: async p => {
        assert.equal(await p.inputValue('#result [data-field="zValue"]'), String(x.mu), 'the plan\'s reference value is in its box');
        assert.ok(await p.isDisabled('#result .btn.primary'), 'no run before the known SD is typed');
        assert.equal(await tiedError(p, '[data-field="knownSd"]'), 'Enter the known SD, above zero.', 'the empty Known SD box is marked, with its sentence');
        assert.equal(await tiedError(p, '[data-field="zValue"]'), '', 'the reference value is fine');
        await shot(p, 'zknown-form-empty');
        await typeIn(p, '[data-field="knownSd"]', x.sigma);
      } });
    assert.ok(/Known SD/.test(o.chose) && /Reference value/.test(o.chose), o.chose);
    assert.equal(o.result.primary.test, 'zknown');
    const line = `The mean of weight did not differ significantly from the reference value of ${fx(x.mu, 3)} g (mean ${fx(ex.mean, 3)} g, 95% CI ${fx(ex['ci.0'], 3)} to ${fx(ex['ci.1'], 3)} g; known SD ${fx(x.sigma, 3)} g; z = ${fx(ex.statistic, 2)}, ${pTwo(ex.p)}).`;
    assert.ok(o.after.includes(line), o.after);
    assert.ok(o.details.includes('One-sample z-test with a known SD, two-sided') && o.details.includes(`z = ${fx(ex.statistic, 3)}`), o.details);
    assert.ok(o.report.includes('one-sample z-test with a known SD') && o.report.includes(line), o.report);
    assert.ok(o.word.includes('The mean of weight did not differ significantly from the reference value'), 'the Word file has the Results sentence');
  } finally { await b.close(); }
});

test('2.9 nested t-test, 6 and 6 cages: n = 12 cages, the model\'s t, df, P and interval as R, the cage means drawn, in the Report and the Word file', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const d = REF.nestD, c = d.ref.con, o = await viaList(b, nestSheet('nestD', ['ctrl', 'drug']), 'Nested t-test', 'nestedt');
    assert.equal(o.result.primary.test, 'nestedt');
    assert.deepEqual([o.result.handover.unit.level, o.result.handover.unit.n, o.result.handover.unit.rows], ['holder', 12, 42], '42 mice are 12 cages');
    const line = `The mean of weight was higher in the drug group than in the ctrl group (mean difference, drug minus ctrl: ${fx(c.est, 3)} g, 95% CI ${fx(c.lo, 3)} to ${fx(c.hi, 3)} g; t(${fx(c.df, 2)}) = ${fx(Math.sqrt(d.ref.F.F), 2)}, ${pTwo(c.p)}).`;
    assert.ok(o.after.includes(line), o.after);
    assert.match(o.after, /Group\tCages \(n\)\tSubjects\tMean \(g\)\nctrl\t6\t/);
    assert.match(o.after, /Figure 1\. Weight \(g\), the mean of each cage \(n = 6 cages per group\)\. Each dot is one cage\./);
    assert.ok(o.details.includes('Units counted\n12 cages (42 values)') && o.details.includes('Kenward-Roger'), o.details);
    assert.ok(o.report.includes('Weight was analysed with a nested t-test in Tally') && o.report.includes(line), o.report);
    assert.ok(o.si.includes('The cage is the unit') || o.si.includes('12 cages in all'), o.si);
    assert.ok(o.word.includes('nested t-test') && o.word.includes('The mean of weight was higher in the drug group than in the ctrl group ('), 'the Word file has the Methods and Results sentences');
  } finally { await b.close(); }
});

test('2.9 nested t-test, 5 and 10 cages: Welch on the cage means beside the model said on the page and in the Report; 2.9 nested one-way ANOVA: F, df and P as R', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const h = await viaList(b, nestSheet('nestH1', ['ctrl', 'drug']), 'Nested t-test', 'nestedt-welch');
    const rule = "The groups have different numbers of cages, so Welch's t-test on the cage means was worked out beside the model and the larger P is given";
    assert.ok(h.after.includes(rule), h.after); assert.ok(h.report.includes(rule), h.report);
    assert.equal(h.result.handover.unit.n, 15);
    /* fix round 1: few holders said in a line; the holder column's own name, in its plural */
    const x = await viaList(b, nestSheet('nestH3', ['ctrl', 'drug'], 'g', 'Box'), 'Nested t-test', 'nestedt-boxes');
    assert.match(x.after, /Group\tBoxes \(n\)\t/);
    assert.ok(x.after.includes('ctrl has only 2 boxes and drug only 3 boxes; with so few, the spread between boxes is poorly known, so the interval and P rest on little.'), x.after);
    assert.match(x.after, /the mean of each box \(n = 2 to 3 boxes per group\)\. Each dot is one box\./);
    const d = REF.nestE, e = await viaList(b, nestSheet('nestE', ['veh', 'hi', 'lo']), 'Nested one-way ANOVA', 'nestedanova', { plan: { id: 'welchanova', k: 3 } });
    assert.equal(e.result.primary.test, 'nestedanova');
    assert.ok(e.after.includes(`The mean of weight did not differ significantly among the groups (F(2, ${fx(d.ref.F.ddf, 2)}) = ${fx(d.ref.F.F, 2)}, ${pTwo(d.ref.F.p)}).`), e.after);
    assert.ok(e.after.includes(`in hi the mean was ${fx(d.ref.con.est[0], 3)} g higher than in veh (95% CI of the difference, hi minus veh: ${fx(d.ref.con.lo[0], 3)} to ${fx(d.ref.con.hi[0], 3)} g`), e.after);
    assert.ok(e.report.includes('Weight was analysed with nested one-way ANOVA in Tally') && e.report.includes('the cage was the unit of analysis (15 cages)') && !e.report.includes('analysed as one independent value'), e.report);
  } finally { await b.close(); }
});

test('2.16 from summary statistics: the form, a refusal in a sentence, then Welch\'s t as R from the numbers typed, in the Report and the Word file', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const rows = summaryRows('sum2').rows, x = REF.sum2.expect.welch;
    const o = await viaList(b, bmSheet(), 'Tests from summary statistics', 'fromsummary', { na: true,
      fill: async p => {
        for (const [i, r] of rows.entries()) for (const k of ['name', 'mean', 'sd', 'n']) await typeIn(p, `[data-row="${i}"][data-field="${k}"]`, r[k]);
        assert.match(flat(await text(p)), /No test was run: confirm that each n counts independent units, not repeated readings of the same ones\./);
        assert.ok(await p.isDisabled('#result .btn.primary'), 'no run before the yes');
        await typeIn(p, '[data-field="units"]', true);
        await typeIn(p, '[data-row="1"][data-field="n"]', 1);
        assert.match(flat(await text(p)), /No test was run: "Treated" has an n of 1, and each group needs at least 2\./);
        assert.match(await tiedError(p, '[data-row="1"][data-field="n"]'), /"Treated" has an n of 1/, 'the n box of Treated is marked, tied to the sentence');
        assert.equal(await tiedError(p, '[data-row="0"][data-field="n"]'), '', 'the other boxes are not marked');
        assert.ok(await aligned(p), 'headings line up with the boxes');
        assert.match(flat(await text(p)), /SD \(not SEM\)/);
        assert.ok(await p.isDisabled('#result .btn.primary'), 'no run while a number is wrong');
        await shot(p, 'fromsummary-refusal');
        await typeIn(p, '[data-row="1"][data-field="n"]', rows[1].n);
        assert.doesNotMatch(flat(await text(p)), /No test was run/);
      } });
    assert.equal(o.result.primary.test, 'fromsummary'); assert.equal(o.result.primary.result.analysis, 'summarywelch');
    const line = `The mean of measurement was higher in Treated than in Control (mean difference, Treated minus Control: ${fx(-x.diff, 2)}, 95% CI ${fx(-x.upper, 2)} to ${fx(-x.lower, 2)}; t(${fx(x.df, 2)}) = ${fx(-x.t, 2)}, ${pTwo(x.p)}).`;
    assert.ok(o.after.includes(line), o.after);
    assert.ok(o.after.includes('The shape of the values and any outliers cannot be checked from summaries.') && o.after.includes('Each n was taken as the number of independent units, as you confirmed.'), 'the engine\'s notes are said');
    assert.ok(o.details.includes('Entered\n2 groups') && o.details.includes('Analysed\n27 units, from the summary numbers'), 'the units typed are counted: ' + o.details);
    assert.match(o.after, /Group\tn\tMean\tSD\nControl\t12\t10\.05\t1\.78\nTreated\t15\t13\.46\t3\.45/);
    assert.ok(o.report.includes(line) && o.report.includes('The shape of the values and any outliers cannot be checked from summaries.'), o.report);
    assert.ok(o.word.includes('The mean of measurement was higher in Treated than in Control ('), 'the Word file has the Results sentence');
  } finally { await b.close(); }
});

async function bar(b, rows) {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.getByRole('button', { name: 'New Analysis' }).click();
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  await p.evaluate(t => window.Grid.paste(t), rows.join('\n'));
  return { p, errors };
}
const pane = p => p.evaluate(() => document.getElementById('qpane').innerText).then(flat);
const C = [4.1, 3.9, 4.4, 4.0, 4.6, 4.2], T = [5.2, 5.8, 6.1, 5.5, 5.9, 6.3], WIDE = ['Before\tAfter', ...C.map((v, i) => v + '\t' + T[i])];

test('the test bar: Paired says which test replaces one with no paired form, and Independent brings the picked test back (Brunner-Munzel and Yuen)', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    for (const [name, toName, line] of [['Brunner-Munzel test', 'Wilcoxon signed-rank test', 'Brunner-Munzel test has no paired form; the Wilcoxon signed-rank test is used.'],
      ["Yuen's test of trimmed means", 'Paired t-test', "Yuen's test of trimmed means has no paired form; the paired t-test is used."]]) {
      const { p, errors } = await bar(b, WIDE);
      await p.click('.tq-fam[data-fam="two"]');
      await p.getByRole('menuitem', { name, exact: true }).click();
      await p.waitForFunction(n => document.querySelector('#qpane').innerText.startsWith(n), name, { timeout: 20000 });
      await p.click('#qpane .qp-seg[aria-label="Independent or paired"] button:text-is("Paired")');
      await p.waitForFunction(n => document.querySelector('#qpane').innerText.startsWith(n), toName, { timeout: 20000 });
      assert.ok((await pane(p)).includes(line), await pane(p));
      assert.equal(await p.getAttribute('#qpane [data-swap]', 'role'), 'status', 'the line is read out when it appears');
      if (/Brunner/.test(name)) await shot(p, 'brunnermunzel-paired-switch');
      await p.click('#qpane .qp-seg[aria-label="Independent or paired"] button:text-is("Independent")');
      await p.waitForFunction(n => document.querySelector('#qpane').innerText.startsWith(n), name, { timeout: 20000 });
      assert.ok(!(await pane(p)).includes('has no paired form'), 'the line goes with the switch back');
      assert.deepEqual(errors, []);
      await p.close();
    }
  } finally { await b.close(); }
});

test('the test bar: the nested t-test finds the cage column itself and counts cages (n = 12 of 42)', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const d = REF.nestD.data, { p, errors } = await bar(b, ['Group\tCage\tWeight', ...d.y.map((y, i) => d.g[i] + '\t' + d.h[i] + '\t' + y)]);
    await p.click('.tq-fam[data-fam="two"]');
    await p.getByRole('menuitem', { name: 'Nested t-test', exact: true }).click();
    await p.waitForFunction(() => /minus ctrl/.test(document.getElementById('qpane').innerText), null, { timeout: 30000 });
    const r = await p.evaluate(() => ({ roles: TallyApp.table().meta.labels.cols.map(c => c.role), unit: TallyProjects.project().result.handover.unit }));
    assert.deepEqual(r.roles.slice(0, 3), ['given', 'holder', 'measure']);
    assert.deepEqual([r.unit.n, r.unit.rows], [12, 42]);
    await shot(p, 'nestedt-test-bar');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
