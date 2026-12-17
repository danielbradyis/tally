// Job stats-g3-s5 (10 Dec 2026): the screens of rows 3.18, 3.20, 3.27, 3.28 and 3.29 on the real page, each from the dashboard (start-dashboard.mjs
// dashFirst) with no plan from the questions. A test of groups (Brown-Forsythe, trend contrasts, Tukey's non-additivity): the sheet with its group
// column, the list, the test picked, Tukey's second factor chosen on the "You chose" page (the box marked and tied to its crossed check row before
// it is chosen), Run test. A test of picked columns (AUDPS, dispersion effects, conjoint): the sheet with a measurement and no group column, the list
// under the reason, the test picked, its columns chosen (a column that does not fit marked beside its box), Run test. Then the Result page, All the
// details and the Report: every number the referenced one (tests/stats-g3s5-data.mjs), n in the legend, never "Tally would have chosen".
// Pictures at 1366 x 768 when STATS_G3S5_SHOTS names a folder. Run from tally/: node build.mjs && node --test tests/stats-g3s5-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, TUKEY_T, DISP_FACTORS, sig, bfSheet, trendSheet, tukeySheet, audpsSheet, dispSheet, cjSheet } from './stats-g3s5-data.mjs';
const SHOTS = process.env.STATS_G3S5_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[   ]/g, ' ').replace(/−/g, '-');
const fsig = (v, k) => flat(sig(v, k));
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r] === undefined ? '' : x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const tick = (p, field, name, on = true) => p.evaluate(([f, n, on]) => { const e = [...document.querySelectorAll(`#result input[data-field="${f}"]`)].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, name, on]);
const pick = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
/* the form's state: the crossed check rows, and each field marked invalid with the check row it points to (that row's class, role and words) */
const form = p => p.evaluate(() => ({ crossed: document.querySelectorAll('#result .conds li.bad').length,
  invalid: [...document.querySelectorAll('#result [aria-invalid="true"]')].map(e => { const r = document.getElementById(e.getAttribute('aria-describedby') || ''); return [e.getAttribute('data-col') || e.getAttribute('data-field'), r ? r.className : null, r ? r.textContent : null]; }) }));

/* the sheet, labelled as the right panel would, with no plan; then the list, the pick, the parts asked for, Run test and every page after it */
async function viaList(b, c, name, shotName, { ticks = [], more = [], bad = null, unpicked = null, ready = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (j >= 0) t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p);
    out.list = await text(p); await shot(p, shotName + '-list');
    await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    if (unpicked) {   /* a part not yet chosen: Run test waits, the field marked and tied to its crossed check row */
      const f = await form(p);
      assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run before the part is chosen');
      assert.ok(f.invalid.some(q => q[0] === unpicked && q[1] === 'bad'), name + ': the unchosen field points to its crossed row: ' + JSON.stringify(f.invalid));
      await shot(p, shotName + '-form-empty');
    } else if (ready) {   /* a test of groups with nothing to pick (Brown-Forsythe, trend contrasts): Run test is offered at once */
      assert.equal(await p.isDisabled('#result .btn.primary'), false, name + ': nothing to pick, so Run test is offered');
      const e = await form(p); assert.deepEqual([e.crossed, e.invalid], [0, []], name + ': nothing crossed or marked');
    } else {
      assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run before the columns are picked');
      const e = await form(p); assert.deepEqual([e.crossed, e.invalid], [0, []], name + ': nothing crossed or marked before anything is picked');
    }
    if (bad) {
      for (const [f, n] of bad.ticks) await tick(p, f, n);
      const f = await form(p);
      assert.ok(f.invalid.length >= 1 && f.invalid.every(q => q[1] === 'bad'), name + ': each marked field points to a crossed check row: ' + JSON.stringify(f.invalid));
      assert.ok(f.invalid.some(q => bad.re.test(flat(q[2] || ''))), name + ': ' + JSON.stringify(f.invalid));
      assert.equal(await p.evaluate(() => document.querySelectorAll('#result .conds li.bad[role=alert]').length >= 1), true, name + ': the row that turned bad is an alert');
      assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run while a column does not fit');
      await shot(p, shotName + '-form-error');
      for (const [f, n] of bad.ticks.slice().reverse()) await tick(p, f, n, false);
    }
    for (const [f, n] of ticks) await tick(p, f, n);
    for (const [field, v] of more) await pick(p, field, v);
    out.chose = await text(p); await shot(p, shotName + '-form');
    /* targets of at least 24 px (WCAG 2.5.8): each box's label and each select or number field; boxes apart by a gap */
    out.sizes = await p.evaluate(() => { const ls = [...document.querySelectorAll('#result [data-design] label:has(input[type=checkbox])')].map(e => e.getBoundingClientRect());
      return { labels: ls.map(r => r.height), gaps: ls.slice(1).map((r, i) => Math.max(r.top - ls[i].bottom, r.left - ls[i].right)),
        fields: [...document.querySelectorAll('#result [data-design] :is(select, input[type=number])')].map(e => e.getBoundingClientRect().height) }; });
    assert.deepEqual((await form(p)).invalid, [], name + ': nothing marked once the parts fit');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    out.figure = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); if (!s) return null; const v = s.getBoundingClientRect(), ts = [...s.querySelectorAll('text')];
      return { inside: ts.every(t => { const q = t.getBoundingClientRect(); return q.left >= v.left - 1 && q.right <= v.right + 1 && q.top >= v.top - 1 && q.bottom <= v.bottom + 1; }), texts: ts.map(t => t.textContent) }; });
    await p.click('#result details.alld > summary'); out.details = await text(p);
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(out.sizes.labels.every(h => h >= 24) && out.sizes.fields.every(h => h >= 24), name + ': targets of at least 24 px: ' + JSON.stringify(out.sizes));
  assert.ok(out.sizes.gaps.every(g => g >= 4), name + ': the boxes apart: ' + JSON.stringify(out.sizes.gaps));
  for (const t of [out.after, out.report]) assert.doesNotMatch(t, /would have chosen|The list put/, name + ': picked from the list, never set against Tally\'s choice');
  for (const t of [out.after, out.details, out.report]) assert.doesNotMatch(t, /[a-z]_[a-z]|undefined|NaN/, name + ': no code names');
  assert.equal(out.figure && out.figure.inside, true, name + ': no text past the figure edge');
  return out;
}

test('3.28 Brown-Forsythe from the list: F* as statsmodels, n per group in the legend', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.bf.raw, o = await viaList(b, bfSheet(), 'Brown-Forsythe test of means', 'brownforsythe', { ready: true });
    assert.equal(o.result.primary.test, 'brownforsythe');
    assert.ok(o.after.includes(`Brown-Forsythe F*(2, ${fsig(x.df[1], 3)}) = ${fsig(x.F, 3)}`), o.after);
    assert.ok(o.after.includes('(n = 5 to 12 per group)'), 'n in the legend');
    assert.ok(o.report.includes('Brown and Forsythe 1974'), 'the method named in the Report');
  } finally { await b.close(); }
});

test('3.18 trend contrasts from the list: the doses as the spacing, said before the run and with the result; each contrast as R', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = REF.trend2, o = await viaList(b, trendSheet(c), 'Polynomial trend contrasts', 'trend_contrasts', { ready: true });
    assert.ok(o.chose.includes('Spacing: the group names as numbers (0, 1, 2, 4, 8)'), o.chose);
    assert.match(o.after, /Trend\tEstimate \(cm\)\tSE \(cm\)\tt\tP\nLinear\t/);
    assert.ok(o.after.includes(fsig(c.expect['linear.estimate'])), 'the linear estimate as R');
    assert.ok(o.after.includes('which are unequally spaced; the contrasts use that spacing.'), 'the spacing said');
    assert.ok(o.report.includes('which are unequally spaced; the contrasts use that spacing.'), 'and in the Report');
  } finally { await b.close(); }
});

test("3.29 Tukey's non-additivity from the list: the second factor chosen on the form (marked until then), F as statsmodels, n = 20 combinations", { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.tukey, o = await viaList(b, tukeySheet(), "Tukey's test of non-additivity", 'tukey_nonadditivity', { unpicked: 'designFactor2', more: [['designFactor2', 'Day']] });
    assert.ok(o.chose.includes('Second factor: Day'), o.chose);
    assert.equal(o.result.handover.unit.n, 20);
    assert.ok(o.after.includes(`F(1, 11) = ${fsig(x.F, 3)}`), o.after);
    assert.ok(o.after.includes('(n = 20 combinations)'), 'n in the legend');
    assert.match(o.details, /Entered\s+20 rows\s[\s\S]*Analysed\s+20 combinations\s+Unit\s+Combination\s/, 'the rows shown are the hand-over\'s rows; the unit is the combination');
    for (const t of TUKEY_T) assert.ok(o.details.includes(t) || o.after.includes(t), t);
  } finally { await b.close(); }
});

test('3.20 AUDPS from the list, two plots read weekly: the areas as NumPy, n = 2 units in the legend, the largest reading given', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = REF.audps[0], s = audpsSheet({ two: true });
    const o = await viaList(b, s, 'Area under the progress curve', 'audps', { more: [['designTime', s.time], ['designMax', String(s.max)]] });
    assert.ok(o.chose.includes('Time: Day (d)') && o.chose.includes('One curve for each Plot'), o.chose);
    assert.match(o.after, /Unit\tAUDPS \(%·d\)\tAUDPC \(%·d\)\tRelative AUDPS\n/);
    assert.ok(o.after.includes('P1\t' + fsig(c.audps)) && o.after.includes('P2\t' + fsig(2 * c.audps)), o.after);
    assert.ok(o.after.includes('(n = 2 units, 4 readings each)'), 'n in the legend');
    assert.match(o.details, /Entered\s+8 rows\s[\s\S]*Analysed\s+2 units\s+Unit\s+Plot\s/, 'the rows shown are the hand-over\'s rows; the unit is the id column');
    assert.doesNotMatch(o.after + o.report, /disease/i, 'said for every field');
  } finally { await b.close(); }
});

test('3.27 dispersion effects from the list, 8 runs of 4 repeats: ln s effects as NumPy; a factor with more than 2 settings marked beside its box', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const R = REF.disp, s = dispSheet({ reps: true });
    s.cols.splice(3, 0, { name: 'Batch', cells: s.cols[0].cells.map((_, i) => String(i % 3)) }); s.roles.splice(3, 0, { role: 'none' });
    const o = await viaList(b, s, 'Dispersion effects', 'dispersion_effects', { ticks: s.factors.map(n => ['designFactors', n]), bad: { ticks: [['designFactors', 'Batch']], re: /Batch has 3 settings; each factor needs exactly 2\./ } });
    assert.equal(o.result.handover.unit.n, 8);
    assert.ok(o.after.includes(DISP_FACTORS[0] + '\t' + fsig(R.effects[0], 3)), o.after);
    assert.ok(o.after.includes('These effects have no P value; judge them by their size against each other.'));
    assert.ok(o.after.includes('(n = 8 runs, 32 rows)'), 'n in the legend');
    assert.match(o.details, /Entered\s+32 rows\s[\s\S]*Analysed\s+8 runs\s+Unit\s+Run\s/, 'the rows shown are the hand-over\'s rows');
  } finally { await b.close(); }
});

test('3.29 conjoint from the list: the respondent from the id column, importances as statsmodels with effects coding', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = cjSheet(), x = REF.cj, o = await viaList(b, s, 'Conjoint analysis', 'conjoint', { ticks: s.factors.map(n => ['designFactors', n]) });
    assert.ok(o.chose.includes('Ratings grouped by Respondent'), o.chose);
    assert.ok(o.after.includes('Importance (%)\tMean across respondents (%)'), o.after);
    assert.ok(o.after.includes(fsig(x.importance[0], 3)), 'the first importance as statsmodels');
    assert.match(o.after, /\(n = \d+ ratings from \d+ respondents\)/, 'n in the legend');
    assert.match(o.details, /Entered\s+72 rows\s[\s\S]*Analysed\s+72 ratings from 4 respondents\s+Unit\s+Respondent\s/, 'the rows shown are the hand-over\'s rows; the unit is the respondent');
  } finally { await b.close(); }
});

test("3.29 Tukey's non-additivity: a combination with two values is marked beside the second factor's box, tied to its crossed row, and Run test waits", { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), c = tukeySheet({ repeat: true }), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (j >= 0) t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: "Tukey's test of non-additivity" }).first().click();
    await pick(p, 'designFactor2', 'Day');
    const f = await form(p), want = 'A combination of Treatment and Day has more than one value; this test takes one, and a two-way ANOVA with the interaction tests it directly.';
    assert.deepEqual(f.invalid.map(q => [q[0], q[1], flat(q[2] || '')]), [['designFactor2', 'bad', want]]);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#result .conds li.bad[role=alert]').length), 1, 'the row that turned bad is an alert');
    assert.ok(await p.isDisabled('#result .btn.primary'), 'no run while the second factor does not fit');
    /* only columns with data are offered as the second factor */
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#result [data-field="designFactor2"] option')].map(o => o.value)), ['', 'Day']);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});

/* review round 1 (10 Dec 2026): on a sheet of two factors (a group column and another column with data), Tukey's test is in the open list, under
   the tests that ask for more on the next page, with its Good for and Not good for lines; never only under the tests that do not apply */
test("Tukey's non-additivity is in the open list on two-factor data, with Good for and Not good for", { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), c = tukeySheet(), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (j >= 0) t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p);
    const row = await p.evaluate(() => { const r = [...document.querySelectorAll('#result .trow')].find(x => /Tukey's test of non-additivity/.test(x.textContent));
      if (!r) return null; const tier = [...document.querySelectorAll('#result .tier')].filter(h => h.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
      return { na: !!r.closest('.na'), tier: tier ? tier.textContent : '', good: r.querySelector('.tg.good').textContent, not: r.querySelector('.tg.not').textContent }; });
    assert.ok(row, 'the row is in the list');
    assert.equal(row.na, false, 'not only under the tests that do not apply');
    assert.equal(row.tier, 'Tests that ask for more on the next page');
    assert.equal(row.good, 'Good for Whether the effects of two factors add up or combine in another way, when each combination was measured once.');
    assert.equal(row.not, 'Not good for Combinations measured more than once, where a two-way ANOVA with the interaction tests this directly.');
    await p.evaluate(() => [...document.querySelectorAll('#result .trow')].find(x => /Tukey's test of non-additivity/.test(x.textContent)).scrollIntoView({ block: 'center' }));
    await shot(p, 'list-two-factors');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});

/* review round 1: a refusal after Run test is never a dead end: the reason is an alert, and "Choose another test" leads back to the list
   (result.js resultPage, shared by every family without describeRefusal) */
test('a refused conjoint (two attributes that change together) says why as an alert and leads back to the list', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), c = cjSheet(), errors = [];
    const a0 = c.cols.find(x => x.name === c.factors[0]);
    c.cols.splice(c.cols.length - 1, 0, { name: 'Colour', cells: a0.cells.map(v => 'c-' + v) }); c.roles.splice(c.roles.length - 1, 0, { role: 'none' });
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (j >= 0) t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: 'Conjoint analysis' }).first().click();
    for (const n of c.factors.concat(['Colour'])) await tick(p, 'designFactors', n);
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .qerr', { timeout: 60000 }); await hideMsg(p);
    assert.equal(await p.locator('#result .qerr').getAttribute('role'), 'alert');
    assert.match(flat(await p.locator('#result .qerr').textContent()), /^No test was run: two attributes change together in every profile/);
    await shot(p, 'refusal-conjoint');
    await p.locator('#result .lnk', { hasText: 'Choose another test' }).click();
    await p.waitForSelector('#result .trow');
    assert.ok(await p.locator('#result .trow', { hasText: 'Conjoint analysis' }).count() >= 1, 'the list is back');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});
