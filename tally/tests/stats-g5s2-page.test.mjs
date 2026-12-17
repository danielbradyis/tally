// Job stats-g5-s2 (10 Dec 2026): the tests of pairs of rows 5.3 (Dunnett), 5.12 (Nemenyi), 5.13 (T3, T2), 5.14 (Scheffe) and 5.22 (REGWQ, SNK,
// Duncan, GT2) on the real page, each from the dashboard (start-dashboard.mjs dashFirst): the sheet, a plan whose test is Tally's choice, the list,
// a pick from the list, Run test, the Result page with n per group, All the details, the Report and the Word file; no "Tally would have chosen" for a
// test only ever picked from the list; Duncan's and SNK's error rate said in plain words; a test that cannot run is refused on the shared page with
// role=alert and "Choose another test", never a dead end; a single-column sheet keeps the "Mark a group column" page. Every number is the referenced
// one (the files named in tests/stats-g5s2.test.mjs). Pictures at 1366 x 768 when STATS_G5S2_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g5s2-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const SHOTS = process.env.STATS_G5S2_SHOTS || '';
/* the viewport of the pictures: 1366 x 768 unless STATS_G5S2_VIEW gives another, as 1280x641 */
const VIEW = (([w, h]) => ({ width: w || 1366, height: h || 768 }))(String(process.env.STATS_G5S2_VIEW || '').split('x').map(Number));
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const json = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const RCHECK = json('../engine/lm/test/r-check.json').cases, B1 = json('../engine/results/test/refs-batch1.json').cases;
const STEP2 = json('../docs/research/2026-11-16 R reference values/refs-step2.json').cases, R522 = json('../docs/jobs/partly-finish/b/refs-5.22.json');
const RANKS2 = json('../engine/ranks/test/r_ranks2.json').cases;
const byId = (list, id) => list.find(x => x.id === id);
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const ids = n => Array.from({ length: n }, (_, i) => 'S' + String(i + 1).padStart(3, '0'));
const longSheet = (g, y, order) => ({ order, cols: [{ name: 'Sample', cells: ids(y.length) }, { name: 'Group', cells: g.map(String) }, { name: 'Weight (g)', cells: y.map(String) }],
  roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'g' }], sheet: { layout: 'long', differs: 'given', together: false } });
const fromGroups = (groups, names) => longSheet(groups.flatMap((v, i) => v.map(() => names[i])), groups.flat(), names);
const wideSheet = (rows, names) => ({ order: names, cols: names.map((n, j) => ({ name: n, cells: rows.map(r => String(r[j])) })), roles: names.map(() => ({ role: 'measure', unit: 'g' })),
  sheet: { layout: 'wide', differs: 'given', paired: true, together: false } });

/* the sheet, labelled as the right panel would, with a plan whose test is Tally's choice; then the list, the pick, Run test and every page after it */
async function viaList(b, c, name, shotName, { plan, na = false, report = true, before = null } = {}) {
  const ctx = await b.newContext({ viewport: VIEW, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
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
    if (SHOTS) { await p.locator('#result .trow', { hasText: name }).first().scrollIntoViewIfNeeded(); await shot(p, shotName + '-row'); }
    await p.locator('#result .trow', { hasText: name }).first().click();
    out.list = await text(p); await shot(p, shotName + '-list');
    if (before) { out.before = await before(p); await shot(p, shotName + '-chosen'); }
    /* a test that cannot run on this sheet is refused on its "You chose" page itself (no Run test button): the shared refusal, as every family */
    if (await p.locator('#result .btn.primary').count()) await p.locator('#result .btn.primary').first().click();
    await p.waitForFunction(() => document.querySelector('#result .rcols') || /Choose another test/.test(document.querySelector('#result').innerText), null, { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    if (SHOTS && await p.locator('#result ul.chk').count()) { await p.locator('#result ul.chk').first().scrollIntoViewIfNeeded(); await shot(p, shotName + '-checks'); await p.evaluate(() => window.scrollTo(0, 0)); }
    out.alert = await p.evaluate(() => [...document.querySelectorAll('#result [role=alert]')].map(e => e.textContent));
    out.focusAlert = await p.evaluate(() => !!document.activeElement && document.activeElement.getAttribute('role') === 'alert');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result || null)));
    if (report && out.result && out.result.primary && out.result.primary.result && out.result.primary.result.ok) {
      await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
      await p.evaluate(() => TallyApp.show('report'));
      await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
      out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
      await p.locator('#report button', { hasText: 'Export' }).first().click();
      const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#report button', { hasText: 'Word (.docx)' }).first().click()]);
      out.word = flat(fs.readFileSync(await d.path(), 'utf8').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
    }
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  return out;
}
/* what every run of the family shows: the test, n per group, no "would have chosen", no red, no code */
function common(o, id, name, ns) {
  assert.equal(o.result.primary.test, id, name);
  assert.equal(o.result.tallysChoice && o.result.tallysChoice.id !== id, true, name + ': Tally\'s choice is kept, never the test picked');
  assert.doesNotMatch(o.after, /Tally would have chosen|The list put/, name + ': picked from the list only, never set against Tally\'s choice');
  for (const n of ns) assert.match(o.after, new RegExp('\\t' + n + '\\t'), name + ': n per group in the table');
  assert.match(o.after, /P \(adjusted\)/, name + ': the comparisons table');
  assert.doesNotMatch(o.after + (o.details || ''), /undefined|NaN|_[a-z]+_/, name + ': no code on the page');
  if (o.report) assert.ok(o.report.includes(name.replace(/ against a control| after Friedman/, '')) || o.report.includes(name), name + ': named in the Report');
}

test('5.3 Dunnett: picked from the list, each group against a, the control; P adjusted as R; the Result page, the details, the Report and the Word file', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = byId(RCHECK, 'dunnett.balanced4'), order = ['a', 'b', 'c', 'd'];
    const o = await viaList(b, longSheet(c.data.g, c.data.y, order), "Dunnett's test against a control", 'dunnett', { plan: { id: 'anova', k: 4 } });
    common(o, 'dunnett', "Dunnett's test against a control", [7]);
    const pr = o.result.primary.result;
    assert.equal(pr.control, 'a');
    pr.comparisons.forEach((q, i) => assert.ok(Math.abs(q.pAdjusted - c.expect.pAdjusted[i]) <= 1e-6, 'P ' + i));
    assert.ok(o.after.includes('Average weight did not differ significantly between a, the control, and any other group') && o.after.includes('Each P was adjusted for all 3 comparisons.'), o.after);
    assert.ok(o.after.includes('b minus a') && o.after.includes('Figure 1. Weight (g) of each subject (n = 7 subjects per group).'), o.after);
    assert.ok(o.details.includes("Dunnett's test against a control, two-sided") && o.details.includes('exact multivariate t, shared control'), o.details);
    assert.ok(o.word.includes("Dunnett's test"), 'the Word file names the test');
  } finally { await b.close(); }
});

test('5.14 Scheffe and 5.13 T3 and T2: every pair with its simultaneous 95% CI, as DescTools and PMCMRplus', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = byId(STEP2, 'C5.14.scheffe.1'), names = ['G1', 'G2', 'G3', 'G4'];
    const o = await viaList(b, fromGroups(s.args.groups, names), "Scheffe's test", 'scheffe', { plan: { id: 'anova', k: 4 } });
    common(o, 'scheffe', "Scheffe's test", [6, 8, 5, 7]);
    const q = o.result.primary.result.comparisons.find(x => x.of[0] === 'G2' && x.of[1] === 'G1');
    assert.ok(Math.abs(q.pAdjusted - s.expect['c3.p']) <= 1e-8);
    assert.match(o.after, /95% CI \(g\)/);
    const w = byId(B1, 'B1.welchposthoc.2');
    for (const [id, name, pk] of [['dunnettt3', "Dunnett's T3 test", 'pT3'], ['tamhanet2', "Tamhane's T2 test", 'pT2']]) {
      const t = await viaList(b, fromGroups(w.args.groups, names), name, id, { plan: { id: 'welchanova', k: 4 } });
      common(t, id, name, [9, 6, 12, 5]);
      const pq = t.result.primary.result.effect.pairs.find(x => x.of[0] === 1 && x.of[1] === 0);
      assert.ok(Math.abs(pq.p - w.expect[pk + '.1v2']) <= 1e-8, id + ' P');
      assert.ok(t.details.includes('each pair its own (Welch)'), t.details);
    }
  } finally { await b.close(); }
});

test('5.22 Duncan, SNK, REGWQ, GT2: the pairs that differ; Duncan and SNK say plainly that they do not keep the error rate, REGWQ does not', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const d = R522.datasets.balanced5, names = Object.keys(d.data), sheet = fromGroups(names.map(n => d.data[n]), names);
    const du = await viaList(b, sheet, "Duncan's multiple range test", 'duncan', { plan: { id: 'anova', k: 5 } });
    common(du, 'duncan', "Duncan's multiple range test", [6]);
    const say = "Duncan's test does not keep the chance of any false difference among the pairs at 0.05; with 5 groups that chance is higher.";
    assert.ok(du.after.includes(say) && du.report.includes(say), 'said on the page and in the Report');
    assert.doesNotMatch(du.after, /95% CI/, 'a step-down test gives no interval');
    const sn = await viaList(b, sheet, 'Student-Newman-Keuls test', 'snk', { plan: { id: 'anova', k: 5 }, report: false });
    assert.ok(sn.after.includes('only for up to 3 groups'), sn.after);
    const rw = await viaList(b, sheet, 'REGWQ test', 'regwq', { plan: { id: 'anova', k: 5 }, report: false });
    assert.doesNotMatch(rw.after, /does not keep|only for up to 3 groups/);
    /* fix round 1 (10 Dec 2026), items 5 and 6: the rule in plain words; each pair joined by "vs", so a list of pairs never runs together */
    for (const x of [du, rw]) assert.ok(x.after.includes('A pair was counted as different only if every run of neighbouring averages containing both also differed.'), x.after);
    const gt = await viaList(b, sheet, "Hochberg's GT2 test", 'gt2', { plan: { id: 'anova', k: 5 }, report: false });
    assert.match(gt.after, /95% CI \(g\)/);
    for (const x of [sn, rw, gt]) assert.doesNotMatch(x.after, /Tally would have chosen/);
    for (const x of [du, sn, rw, gt]) { const m = /differed significantly in \d+ of the \d+ pairs of groups: ([^\n]+)/.exec(x.after); assert.ok(m, x.after);
      assert.doesNotMatch(m[1], /\b[A-Za-z0-9]+ and [A-Za-z0-9]+ and\b/, 'no "d and b and d and c"'); assert.match(m[1], /^[^,]+ vs [^,]+(, [^,]+ vs [^,]+)*( and [^,]+ vs [^,.]+)?\.?/); }
    /* the unit is stated to the engine: no caution that it cannot know it */
    for (const x of [du, sn, rw, gt]) assert.ok(!(x.result.primary.result.warnings || []).includes('assumes_each_value_is_a_separate_unit'));
  } finally { await b.close(); }
});

test('5.12 Nemenyi after Friedman: the same units under four conditions, n = units, P as the R formula', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = byId(RANKS2, 'posthoc.12x4.nemenyi'), names = ['W1', 'W2', 'W3', 'W4'];
    const o = await viaList(b, wideSheet(c.args.data, names), 'Nemenyi test after Friedman', 'nemenyi', { plan: { id: 'friedman', k: 4 } });
    common(o, 'nemenyi', 'Nemenyi test after Friedman', [12]);
    o.result.primary.result.comparisons.forEach((q, i) => assert.ok(Math.abs(q.pAdjusted - c.expect.p[i]) <= 1e-8, 'P ' + i));
    assert.match(o.after, /Mean rank/); assert.match(o.after, /Difference in mean rank/);
    assert.equal(o.result.handover.unit.n, 12);
  } finally { await b.close(); }
});

test('a test of pairs on two groups is refused on the shared page: role=alert, "Choose another test", no red blame', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, fromGroups([[1.2, 2.3, 3.1, 2.2], [4.0, 5.2, 6.1, 5.5]], ['Control', 'Treated']), "Scheffe's test", 'scheffe-refused', { plan: { id: 'welch', k: 2 }, na: true, report: false });
    assert.match(o.after, /Choose another test/, 'never a dead end');
    assert.ok(o.alert.length >= 1, 'the refusal is an alert');
    assert.ok(o.focusAlert, 'the refusal takes focus');
    assert.match(o.after, /Needs 3 or more groups, you have 2\./, 'says why in one plain line');
    assert.doesNotMatch(o.after, /wrong|mistake|should not/i, 'no blame');
    /* one column of values keeps the old page that asks for a group column: tests/j6-110.test.mjs, unchanged (no test of pairs fits one column) */
  } finally { await b.close(); }
});

/* phase 2, step 3: Dunnett's control is chosen on the "You chose" page, before the result: one select of the sheet's groups, the first chosen
   until the user picks; the Result sentence, the details and the Report name the chosen one; the numbers are R's with that control */
test('5.3 Dunnett\'s control chosen on the "You chose" page: c, as R with control c; named on the Result page, the details and the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = byId(RCHECK, 'dunnett.unbalanced5.ctrl.c'), order = ['a', 'b', 'c', 'd', 'e'];
    const o = await viaList(b, longSheet(c.data.g, c.data.y, order), "Dunnett's test against a control", 'dunnett-control', { plan: { id: 'anova', k: 5 },
      before: async p => {
        const sel = p.locator('#result select[data-field="dunnettControl"]');
        const first = { value: await sel.inputValue(), options: await sel.locator('option').allTextContents(), label: await p.locator('#result label:has(select[data-field="dunnettControl"]) > span').innerText() };
        await sel.selectOption('c'); await p.waitForFunction(() => document.querySelector('#result select[data-field="dunnettControl"]').value === 'c'); await hideMsg(p);
        return first;
      } });
    assert.deepEqual(o.before.options, order); assert.equal(o.before.value, 'a', 'the first group until the user picks');
    assert.match(flat(o.before.label), /^Control\b/);
    common(o, 'dunnett', "Dunnett's test against a control", []);
    const pr = o.result.primary.result;
    assert.equal(pr.control, 'c'); assert.equal(o.result.planned.control, 'c');
    pr.comparisons.forEach((q, i) => { assert.deepEqual(q.of, c.expect.contrast[i].split(' - ')); assert.ok(Math.abs(q.pAdjusted - c.expect.pAdjusted[i]) <= 1e-6, 'P ' + i); });
    assert.match(o.after, /between c, the control,/);
    assert.match(o.details, /\nControl\nc\n/); assert.match(o.details, /each group against c, the control, adjusted by Dunnett/);
    assert.match(o.report, /between c, the control,/); assert.match(o.word, /between c, the control,/);
  } finally { await b.close(); }
});

/* phase 2, step 4: one-way ANOVA with "each group against a control" (the Analyse page, wizard.js; lessons.json anova.methodsControl) runs
   Dunnett's test (Dunnett 1955; Hsu 1996), exact and more powerful than Holm on Student's t-tests: the engine's dunnett routine, the same
   control rule (the group the user chose, else the first). P as R emmeans with mvtnorm (r-check.json dunnett.balanced4, control a) */
test('one-way ANOVA, each group against a control: Dunnett\'s test, as R; the table, the check and the methods say Dunnett, never Holm', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    const c = byId(RCHECK, 'dunnett.balanced4'), sheet = longSheet(c.data.g, c.data.y, ['a', 'b', 'c', 'd']);
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(sheet)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(() => { TallyApp.show('analyse'); Object.assign(Wizard.state, { question: 'compare', design: 'independent', layout: 'long', value: 2, group: 1, subject: 0, filters: [], levels: null,
      contrast: 'control', control: 'a', kind: 'continuous', growth: 'no', focus: 'means', chosen: 'anova' }); Wizard.render(); });
    await p.waitForFunction(() => [...document.querySelectorAll('#analyse table.pairs thead')].some(h => /p, Dunnett/.test(h.textContent)), null, { timeout: 30000 }); await hideMsg(p);
    const rows = await p.evaluate(() => [...[...document.querySelectorAll('#analyse table.pairs')].find(t => /p, Dunnett/.test(t.tHead.textContent)).tBodies[0].rows].map(r => [...r.children].map(x => x.textContent)));
    assert.deepEqual(rows.map(r => r[0]), ['b vs a', 'c vs a', 'd vs a']);
    rows.forEach((r, i) => assert.ok(Math.abs(Number(r[2].replace(/^p\s*[=<]\s*/, '')) - c.expect.pAdjusted[i]) <= 5e-4, 'P ' + r[2] + ' against ' + c.expect.pAdjusted[i]));
    const t = flat(await p.evaluate(() => document.querySelector('#analyse').innerText));
    assert.match(t, /One-way ANOVA, followed by Dunnett's test of each group against a, two-sided/i);
    assert.match(t, /each group against a, corrected with Dunnett's method/);
    assert.doesNotMatch(t, /Holm/);
    await p.evaluate(() => [...document.querySelectorAll('#analyse table.pairs')].find(t => /p, Dunnett/.test(t.tHead.textContent)).closest('section, .card, div').scrollIntoView({ block: 'start' }));
    await shot(p, 'anova-control');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});

/* fix round 1 (10 Dec 2026), the Analyse page: the "Working…" line while Dunnett's test is worked out is a status (WCAG 4.1.3); the
   Difference column names its unit; a control that is no longer a group is said in an alert beside an invalid box, and nothing is run
   (never a silent first group, as families/posthoc.js screen) */
test('Analyse page, one-way ANOVA against a control: "Working…" is a status, the Difference column has its unit, a stale control is refused', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    const c = byId(RCHECK, 'dunnett.balanced4'), sheet = longSheet(c.data.g, c.data.y, ['a', 'b', 'c', 'd']);
    sheet.cols[2].name = 'Dose (mg)';
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(sheet)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(() => {
      window.__working = [];
      new MutationObserver(() => { for (const x of document.querySelectorAll('#analyse p')) if (/^Working/.test(x.textContent)) window.__working.push(x.getAttribute('role')); }).observe(document.body, { subtree: true, childList: true });
      TallyApp.show('analyse'); Object.assign(Wizard.state, { question: 'compare', design: 'independent', layout: 'long', value: 2, group: 1, subject: 0, filters: [], levels: null,
        contrast: 'control', control: 'b', kind: 'continuous', growth: 'no', focus: 'means', chosen: 'anova' }); Wizard.render(); });
    await p.waitForFunction(() => [...document.querySelectorAll('#analyse table.pairs thead')].some(h => /p, Dunnett/.test(h.textContent)), null, { timeout: 30000 }); await hideMsg(p);
    const seen = await p.evaluate(() => window.__working);
    assert.ok(seen.length >= 1, 'the Working line was shown'); assert.ok(seen.every(r => r === 'status'), 'role=status: ' + seen.join());
    const head = await p.evaluate(() => [...[...document.querySelectorAll('#analyse table.pairs')].find(t => /p, Dunnett/.test(t.tHead.textContent)).tHead.rows[0].cells].map(x => x.textContent));
    assert.equal(head[1], 'Difference (mg, simultaneous 95% CI)');
    /* the control is no longer a group: an alert, an invalid box, nothing run */
    await p.evaluate(() => { Wizard.state.control = 'zz'; Wizard.render(); });
    const stale = await p.evaluate(() => ({ alert: [...document.querySelectorAll('#analyse [role=alert]')].map(x => x.textContent),
      invalid: [...document.querySelectorAll('#analyse select')].filter(s => s.getAttribute('aria-invalid') === 'true').length,
      tables: [...document.querySelectorAll('#analyse table.pairs')].length }));
    assert.ok(stale.alert.some(t => /zz is not a group in this datasheet\. Choose the control\./.test(t)), stale.alert.join(' | '));
    assert.equal(stale.invalid, 1); assert.equal(stale.tables, 0, 'nothing run');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});
