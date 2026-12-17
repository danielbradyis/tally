// Job stats-g5-s3 (10 Dec 2026): rows 5.9, 5.11, 5.15, 5.16, 5.17, 5.19 and 5.21 on the real page, each from the dashboard (start-dashboard.mjs dashFirst):
// the sheet, a plan whose test is Tally's choice, the list, a pick from the list, what is set before the data chosen on the "You chose" page (its field
// tied to its check row by aria-describedby and aria-invalid), Run test, the Result page with n per group, All the details, the Report and the Word file;
// no "Tally would have chosen" for a test only ever picked from the list; the graph of the graphical procedure read only from a sealed plan; a test
// that cannot run refused on the shared page with role=alert and "Choose another test", never a dead end. A single-column sheet keeps the "Mark a
// group column" page (tests/j6-110.test.mjs, unchanged: its values are not P values, so no test of this job can run on it). Every number is the
// referenced one (the files named in tests/stats-g5s3.test.mjs). Pictures at 1366 x 768 when STATS_G5S3_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g5s3-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const SHOTS = process.env.STATS_G5S3_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const json = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const SB3 = json('../engine/results/test/refs-sb3.json'), SB8 = json('../engine/results/test/refs-sb8.json'), SB14 = json('../engine/results/test/refs-sb14.json');
const SB19 = json('../engine/results/test/refs-sb19.json'), D19 = json('../docs/jobs/stats-batch-19-2026-12-09/data-sb19.json'), RCHECK = json('../engine/lm/test/r-check.json').cases;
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
const pSheet = ps => ({ order: [], cols: [{ name: 'Hypothesis', cells: ps.map((_, i) => 'H' + (i + 1)) }, { name: 'P value', cells: ps.map(String) }], roles: [{ role: 'id' }, { role: 'measure' }], sheet: { layout: 'long' } });
const field = (p, f, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [f, v]);
const fieldAria = (p, f) => p.evaluate(f => { const e = document.querySelector('#result [data-field="' + f + '"]'), d = e && e.getAttribute('aria-describedby'), t = d && document.getElementById(d);
  return e ? { invalid: e.getAttribute('aria-invalid'), row: t ? t.tagName + (t.classList.contains('bad') ? '.bad' : '') : null } : null; }, f);
const checkRow = (p, id) => p.evaluate(i => { const e = document.getElementById(i); return e ? { text: e.textContent, bad: e.classList.contains('bad') } : null; }, id).then(r => r && Object.assign(r, { text: flat(r.text) }));
const runOff = p => p.evaluate(() => { const b = [...document.querySelectorAll('#result button')].find(x => x.textContent === 'Run test'); return !b || b.disabled; });

/* the sheet, labelled as the right panel would, with a plan whose test is Tally's choice (sealed: its choice, sealed now with a real fingerprint); the list,
   the pick, what the page asks for (fill), Run test and every page after it */
async function viaList(b, c, name, shotName, { plan, na = false, report = true, fill = null, sealed = null } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(async a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed();
      const x = TallyProjects.project(), an = x.plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', a.plan.id]], choice: Object.assign({ id: a.plan.id, name: TrialChoice.TEST_NAMES[a.plan.id], factors: 'one', k: a.plan.k }, a.sealed ? a.sealed.choice : {}) };
      if (a.sealed) { const record = { kind: 'tally-plan', answers: JSON.parse(JSON.stringify(an)), dataEntered: a.sealed.dataEntered || 0, sealedAt: '2026-12-10T10:00:00.000Z' };
        x.plan.sealed = { record, sha256: (await TallySeal.fingerprint(record)).sha256, at: '2026-12-10T10:00:00.000Z' };
        /* the seal checked against its fingerprint before the page reads it (result.js sealWait once job stats-g5-s1 is in) */
        for (const id of ['williams_trend', 'graphical_procedure']) { const w = TallyResultFamilies.of(id).checkSeal(x); if (w) await w; } }
      TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet, order: c.order, plan, sealed });
    await toList(p);
    if (na) await openNa(p);
    if (SHOTS && shotName === 'williams') { await p.locator('#result .trow', { hasText: name }).first().scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 200)); await shot(p, 'list'); }
    await p.locator('#result .trow', { hasText: name }).first().click(); await hideMsg(p);
    out.chose = await text(p); await shot(p, shotName + '-chose');
    if (fill) await fill(p, out);
    out.off = await runOff(p);
    if (out.off) { out.after = await text(p); out.alert = await p.evaluate(() => [...document.querySelectorAll('#result [role=alert]')].map(e => e.textContent)); await shot(p, shotName); return out; }
    await p.locator('#result .btn.primary').first().click();
    await p.waitForFunction(() => document.querySelector('#result .rcols') || /Choose another test/.test(document.querySelector('#result').innerText), null, { timeout: 90000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    out.alert = await p.evaluate(() => [...document.querySelectorAll('#result [role=alert]')].map(e => e.textContent));
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result || null)));
    if (report && out.result && out.result.primary && out.result.primary.result && out.result.primary.result.ok) {
      await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
      await p.evaluate(() => TallyApp.show('report'));
      await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 60000 });
      out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
      await p.locator('#report button', { hasText: 'Export' }).first().click();
      const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#report button', { hasText: 'Word (.docx)' }).first().click()]);
      /* the Word file's text, unzipped (a part may be stored or compressed) */
      out.word = flat(execFileSync('python3', ['-I', '-c', 'import sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', await d.path()], { encoding: 'utf8' }).replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
    }
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  return out;
}
/* what every run shows: the test, n per group, no "would have chosen", no code on the page */
function common(o, id, name, ns = []) {
  assert.equal(o.result.primary.test, id, name);
  assert.doesNotMatch(o.after, /Tally would have chosen|The list put/, name + ': picked from the list only, never set against Tally\'s choice');
  for (const n of ns) assert.match(o.after, new RegExp('\\t' + n + '\\t'), name + ': n per group in the table');
  assert.doesNotMatch(o.after + (o.details || ''), /undefined|NaN|_[a-z]+_/, name + ': no code on the page');
  /* in the Methods sentence a name that is not a person's starts in lower case ("with an analysis of means") */
  if (o.report) assert.ok(o.report.includes(name) || o.report.includes(name.charAt(0).toLowerCase() + name.slice(1)), name + ': named in the Report');
}

test('5.15 Williams: the direction asked before the run (field tied to its check row), the steps from the top dose, n per dose, details, Report and Word', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const R = SB14.williams, names = ['control', 'd1', 'd2', 'd3', 'd4'];
    const o = await viaList(b, fromGroups(R.groups, names), "Williams' trend test against a control", 'williams', { plan: { id: 'anova', k: 5 }, na: true, fill: async (p, out) => {
      out.before = await fieldAria(p, 'trendDirection'); out.row = await checkRow(p, 'g5s3-chk-trendDirection'); out.offBefore = await runOff(p);
      await field(p, 'trendDirection', 'increase'); await hideMsg(p); out.rowAfter = await checkRow(p, 'g5s3-chk-trendDirection'); } });
    assert.deepEqual(o.before, { invalid: 'true', row: 'LI.bad' }, 'the field names its check row'); assert.equal(o.offBefore, true, 'no run until the direction is chosen');
    assert.deepEqual(o.rowAfter, { text: 'Expected change with dose: Values rise with dose', bad: false });
    common(o, 'williams_trend', "Williams' trend test against a control", [8, 6, 7]);
    assert.match(o.after, /From d2 upwards, the doses raised weight above the control group\./);
    assert.match(o.after, /The direction \(a rise with dose\) was chosen after the data were entered, so it was tested at 0\.025, the same as a two-sided test\./);
    assert.equal(o.result.primary.result.level, 0.025); assert.doesNotMatch(o.after, /one-sided 0\.0/, 'the level said once');
    assert.doesNotMatch(o.chose, /before looking at the data/, 'no instruction that cannot be enforced');
    assert.match(o.report, /chosen after the data were entered, so it was tested at 0\.025/);
    assert.ok(o.details.includes('100000 simulations of the Williams distribution, seed 1'), o.details);
    assert.ok(o.word.includes("Williams' trend test against a control"), 'the Word file names the test');
  } finally { await b.close(); }
});

test('5.15 Williams with the direction sealed in the plan before the data: no field, the check row and the Result say it was sealed', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const R = SB14.williams, names = ['control', 'd1', 'd2', 'd3', 'd4'];
    const o = await viaList(b, fromGroups(R.groups, names), "Williams' trend test against a control", 'williams-sealed', { plan: { id: 'anova', k: 5 }, na: true, report: false, sealed: { choice: { trendDirection: 'increase' } } });
    assert.match(o.chose, /Expected change with dose: Values rise with dose, set in the sealed plan/);
    assert.match(o.after, /The direction \(a rise with dose\) was set in the plan, sealed before the data were entered\./);
    assert.deepEqual(o.result.handover.unit.g5s3, { trendDirection: 'sealed', alphaUsed: 0.05 }); assert.equal(o.result.primary.result.level, 0.05, 'a sealed direction keeps the one-sided level');
    assert.match(o.after, /at the one-sided 0\.05 level/);
  } finally { await b.close(); }
});

test('5.19 ANOM and 5.16 letters: the decision chart around the grand mean; the letters over every value, shared letters not shown to differ', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = D19.anom[0], names = c.groups.map(g => g.name);
    const o = await viaList(b, fromGroups(c.groups.map(g => g.values), names), 'Analysis of means (ANOM)', 'anom', { plan: { id: 'anova', k: 4 } });
    common(o, 'anom', 'Analysis of means (ANOM)', [5]);
    assert.ok(Math.abs(o.result.primary.result.centre - SB19.anom[0].centre) < 1e-12);
    assert.match(o.after, /group means of weight lay outside the decision lines around the grand mean/);
    assert.match(o.after, /The solid line is the grand mean; the dashed lines are the decision lines at α = 0\.05\./);
    const t = RCHECK.find(x => x.id === 'tukey.unbalanced5'), order = [...new Set(t.data.g)];
    const l = await viaList(b, longSheet(t.data.g, t.data.y, order), 'Compact letter display of Tukey-Kramer pairs', 'letters', { plan: { id: 'anova', k: 5 } });
    common(l, 'compact_letters', 'Compact letter display of Tukey-Kramer pairs', [5, 9]);
    assert.match(l.after, /Every pair was compared by the Tukey-Kramer method \(α = 0\.05\)\./);
    assert.match(l.after, /groups that share a letter did not differ significantly\./);
    assert.equal(l.after.match(/share a letter/gi).length, 1, 'what a shared letter means is said once, in the figure legend');
    assert.match(l.after, /\tLetters\n/); assert.match(l.after, /P \(adjusted\)/);
  } finally { await b.close(); }
});

test('5.21 Hsu MCB: which is best sealed before the data gives intervals as SciPy; chosen on the page, 97.5% intervals, said once; the verdict for each group', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = SB3.mcb[0], names = c.groups.map((_, i) => 'G' + (i + 1));
    const s = await viaList(b, fromGroups(c.groups, names), "Hsu's comparisons with the best (MCB)", 'hsu-sealed', { plan: { id: 'anova', k: 4 }, na: true, report: false, sealed: { choice: { bestIs: 'largest' } } });
    common(s, 'hsu_mcb', "Hsu's comparisons with the best (MCB)", [6]);
    s.result.primary.result.groups.forEach((g, i) => assert.ok(Math.abs(g.upper - c.upper[i]) <= 2e-4 * Math.max(1, Math.abs(c.upper[i])), 'upper ' + i));
    assert.match(s.after, /The direction \(the largest mean is best\) was set in the plan, sealed before the data were entered\./); assert.match(s.after, /simultaneous 95% intervals/);
    const o = await viaList(b, fromGroups(c.groups, names), "Hsu's comparisons with the best (MCB)", 'hsu', { plan: { id: 'anova', k: 4 }, na: true, fill: async p => { await field(p, 'bestIs', 'largest'); await hideMsg(p); } });
    common(o, 'hsu_mcb', "Hsu's comparisons with the best (MCB)", [6]);
    assert.equal(o.result.primary.result.level, 0.975);
    assert.match(o.after, /The direction \(the largest mean is best\) was chosen after the data were entered, so the intervals are at the 97\.5% level, the same as a two-sided test\./);
    assert.match(o.after, /97\.5% interval \(g\)/); assert.doesNotMatch(o.after, /simultaneous 9/, 'the level said once');
    assert.match(o.report, /chosen after the data were entered, so the intervals are at the 97\.5% level/);
    assert.match(o.after, /Verdict/); assert.match(o.after, /Not the best/);
  } finally { await b.close(); }
});

test('5.9 multiple t tests: Welch per column with Holm, the volcano plot, never unadjusted', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const R = SB8.multit, rows = R.rows.slice(0, 6), n1 = rows[0].group1.length, n2 = rows[0].group2.length, g = Array(n1).fill('A').concat(Array(n2).fill('B'));
    const c = { order: ['A', 'B'], cols: [{ name: 'Sample', cells: ids(n1 + n2) }, { name: 'Group', cells: g }].concat(rows.map(r => ({ name: r.name, cells: r.group1.concat(r.group2).map(String) }))),
      roles: [{ role: 'id' }, { role: 'given' }].concat(rows.map(() => ({ role: 'measure' }))), sheet: { layout: 'long', differs: 'given', together: false } };
    const o = await viaList(b, c, 'Multiple t tests with Holm adjustment (volcano plot)', 'multit', { plan: { id: 'welch', k: 2 } });
    common(o, 'multiple_t_tests', "Welch's t test for each measurement");
    const pr = o.result.primary.result;
    assert.equal(pr.adjust, 'holm'); pr.rows.forEach((x, i) => assert.ok(Math.abs(x.p - R.welch.p[i]) <= 1e-9 * Math.max(1, R.welch.p[i]), 'P ' + i));
    assert.match(o.after, /after Holm's adjustment \(family-wise α = 0\.05\)/);
    assert.match(o.after, /Each dot is one measurement \(n = 6 measurements\)/);
  } finally { await b.close(); }
});

test('5.11 co-primary on a sheet of P values: every endpoint at the full alpha, said plainly; 5.17 the graph only from a sealed plan', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, pSheet(D19.coP[1].p), 'Co-primary endpoints: every one must succeed', 'co_primary', { plan: { id: 'welch', k: 2 } });
    assert.equal(o.result.primary.test, 'co_primary'); assert.equal(o.result.primary.result.p, SB19.coP[1].p);
    assert.match(o.after, /Not every co-primary endpoint succeeded at α = 0\.05 \(H2 did not\), so the study did not meet its co-primary aim\./);
    assert.match(o.after, /Each endpoint was tested at the full α = 0\.05 with no adjustment; the study succeeds only if every endpoint does/);
    assert.doesNotMatch(o.after, /Tally would have chosen/);
    /* not sealed: the graph is typed, the check row says to seal the plan, and Run test stays off */
    const gc = D19.graphs[0], wt = gc.weights.join(', '), tt = gc.transitions.map(r => r.join(' ')).join('; ');
    const n = await viaList(b, pSheet(gc.p), 'Graphical procedure for several hypotheses', 'graph-unsealed', { plan: { id: 'welch', k: 2 }, report: false, fill: async (p, out) => {
      await field(p, 'graphWeights', wt); await hideMsg(p); await field(p, 'graphTransitions', tt); await hideMsg(p); out.row = await checkRow(p, 'pf-chk-graph'); out.aria = await fieldAria(p, 'graphWeights'); } });
    assert.equal(n.off, true, 'no run without a sealed graph');
    assert.deepEqual(n.row, { text: 'Graph: seal the plan before the data are entered', bad: true });
    assert.equal(n.aria.invalid, null, 'the typed graph itself is valid'); assert.equal(n.aria.row, 'LI.bad');
    /* sealed before the data with the graph: runs, adjusted P as the reference */
    const s = await viaList(b, pSheet(gc.p), 'Graphical procedure for several hypotheses', 'graph', { plan: { id: 'welch', k: 2 }, sealed: { choice: { graphWeights: wt, graphTransitions: tt } } });
    assert.equal(s.result.primary.test, 'graphical_procedure');
    s.result.primary.result.adjusted.forEach((a, j) => assert.ok(Math.abs(a - SB19.graphs[0].adjusted[j]) <= 1e-12, 'adjusted ' + j));
    assert.match(s.after, /Following the graph set in the plan before the data, 4 of 4 hypotheses were rejected at a family-wise α of 0\.05/);
    assert.match(s.report, /with a graph set in the plan before the data, were tested/);
    assert.match(s.word, /with a graph set in the plan before the data, were tested/, 'the Word file says so');
  } finally { await b.close(); }
});

test('a test of this job that cannot run is refused on the shared page: role=alert, "Choose another test", no red blame', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, fromGroups([[1.2, 2.3, 3.1, 2.2], [4.0, 5.2, 6.1, 5.5]], ['Control', 'Treated']), 'Compact letter display of Tukey-Kramer pairs', 'letters-refused', { plan: { id: 'welch', k: 2 }, na: true, report: false });
    assert.match(o.after, /Choose another test/, 'never a dead end');
    assert.ok(o.alert.length >= 1, 'the refusal is an alert'); assert.match(o.after, /Needs 3 or more groups, you have 2\./);
    assert.doesNotMatch(o.after, /wrong|mistake|should not/i, 'no blame');
  } finally { await b.close(); }
});
