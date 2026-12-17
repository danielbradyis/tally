// Job stats-g6-s1 (10 Dec 2026): Group 6 effect sizes on the real page (rows 6.1 to 6.5, 6.8, 6.9), each from the dashboard (start-dashboard.mjs
// dashFirst): the sheet, a plan whose test is Tally's choice, the list, the test picked from it, Run test, the Result page, All the details and the
// Report with its supplementary information. Each effect size is shown with its interval, and every number shown is the referenced one
// (tests/stats-g6s1-data.mjs) to the places the page gives it. The typical error, chosen from the list only, never says what Tally would have chosen.
// Pictures at 1366 x 768 when STATS_G6S1_SHOTS names a folder. Run from tally/: node build.mjs && node --test tests/stats-g6s1-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, studentSheet, anovaSheet, mwSheet, nestSheet, teSheet, groupsSheet, pairedSheet } from './stats-g6s1-data.mjs';
const SHOTS = process.env.STATS_G6S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
/* one space for any run of spaces, tabs and line ends (a label and its value sit on two lines in innerText), the minus as a hyphen */
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const NUM = '(-?\\d+(?:\\.\\d+)?)';
/* a number as the page shows it is the reference rounded to the places shown */
const shownAs = (s, want, what) => { const d = (s.split('.')[1] || '').length; assert.ok(Math.abs(Number(s) - want) <= 0.5 * 10 ** -d + 1e-12, `${what}: shown ${s}, reference ${want}`); };
/* "<label> x (95% CI lo to hi)" or "<label> x, 95% CI lo to hi" (a unit may follow x) in text t, each number the reference to its places */
function shows(t, label, want, what) {
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), m = t.match(new RegExp(esc + '[: ]*' + NUM + '(?: [A-Za-z%µ]+)?(?:,| \\() ?95% CI ' + NUM + ' to ' + NUM));
  assert.ok(m, `${what}: "${label}" with its 95% CI not found in: ${t.slice(0, 1500)}`);
  shownAs(m[1], want[0], what); shownAs(m[2], want[1][0], what + ' lower'); shownAs(m[3], want[1][1], what + ' upper');
}

/* the sheet, labelled as the right panel would, with a plan whose test is `plan`; the list, the pick, Run test and every page after it */
async function viaList(b, c, name, shotName, plan, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; a.roles.forEach((r, j) => { if (r.role === 'measure') t.meta.cols[j].unit = r.unit; }); TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', a.plan.id]], choice: { id: a.plan.id, name: TrialChoice.TEST_NAMES[a.plan.id], factors: 'one', k: a.plan.k } }; TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order, plan });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    /* a pick that cannot run (fix round 1): the page's reason and its way back, nothing run */
    if (opts.refused) { await hideMsg(p); out.refused = await text(p); out.cannot = await p.locator('#result [data-cannot], #result [role=alert]').count(); out.ran = await p.locator('#result .rcols').count(); await shot(p, shotName); assert.deepEqual(errors, [], name + ': no page errors'); return out; }
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Supplementary information')?.click());
    out.si = flat(await p.evaluate(() => document.querySelector('#report').innerText));
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  return out;
}
const words = o => o.after.split('All the details')[0];   /* the Result page above All the details */

test('6.1, 6.2 Student\'s t-test: the difference and Hedges\' g on the pooled SD, each with its 95% CI, on the Result page, in the details and the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.student, o = await viaList(b, studentSheet(), "Student's t-test", 'g6-student', { id: 'welch', k: 2 });
    assert.equal(o.result.primary.test, 'student');
    shows(words(o), 'Treated minus Control:', [x.diff, x.ci], 'difference');
    shows(words(o), "Hedges' g was", [x.g, x.gci], 'Result page g');
    shows(o.details, "Hedges' g (pooled SD)", [x.g, x.gci], 'details g');
    shows(o.si, "Hedges' g Weight", [x.g, x.gci], 'report g');
  } finally { await b.close(); }
});

test('6.3 one-way ANOVA: omega squared with the 95% CI of the population value on the Result page, beside eta squared in the details, in the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.anova, o = await viaList(b, anovaSheet(), 'One-way ANOVA', 'g6-anova', { id: 'welchanova', k: 3 }), v = o.result.primary.result.variance;
    assert.equal(o.result.primary.test, 'anova');
    shows(words(o), 'Omega squared was', [v.omegaSquared, x.ci], 'Result page omega');
    shows(o.details, 'Omega squared', [v.omegaSquared, x.ci], 'details omega');
    /* fix round 1: eta squared a plain row, its interval said once, with omega squared */
    const eta = o.details.match(new RegExp('Eta squared ' + NUM + '\\b(?! ?,? ?\\(?95% CI)')); assert.ok(eta, 'details eta, a plain row'); shownAs(eta[1], v.etaSquared, 'details eta');
    assert.doesNotMatch(o.details, /runs high/);
    shows(o.si, 'Omega squared Weight', [v.omegaSquared, x.ci], 'report omega');
  } finally { await b.close(); }
});

test('6.4, 6.5 Mann-Whitney: the rank-biserial correlation (Cliff\'s delta) and the probability of superiority, each with its 95% CI, on every page', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.mw, o = await viaList(b, mwSheet(), 'Mann-Whitney test', 'g6-mannwhitney', { id: 'welch', k: 2 }), rb = [x.rb.r_from_U, x.newcombe_5_bm.map(t => 2 * t - 1)], ps = [x.estimate, x.newcombe_5_bm];
    assert.equal(o.result.primary.test, 'mannwhitney'); assert.equal(o.result.primary.rankBiserial.test, 'rankbiserial', 'kept with the result');
    shows(words(o), "Rank-biserial correlation was", rb, 'Result page r');
    shows(words(o), 'Probability of superiority was', ps, 'Result page PS');
    shows(o.details, "Rank-biserial correlation (Cliff's delta)", rb, 'details r'); shows(o.details, 'Probability of superiority', ps, 'details PS');
    shows(o.si, "Rank-biserial correlation (Cliff's delta)", rb, 'report r'); shows(o.si, 'Probability of superiority', ps, 'report PS');
  } finally { await b.close(); }
});

test('6.9 nested t-test: Hedges\' g for clustered data with its 95% CI, the model\'s cage ICC said, n = cages', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, nestSheet(), 'Nested t-test', 'g6-nested', { id: 'welch', k: 2 }), q = o.result.primary.clusterG && o.result.primary.clusterG.result, ref = REF.nest.ref;
    assert.equal(o.result.primary.test, 'nestedt'); assert.ok(q && q.ok, 'the cluster g is kept with the result');
    const g = [q.estimate, q.ci], icc = ref.varHolder / (ref.varHolder + ref.sigma2);
    shows(words(o), 'Effect size: Hedges’ g for clustered data', g, 'Result page');
    shows(o.details, 'Hedges’ g for clustered data', g, 'details');
    /* decision 12: the ICC estimated from these data and treated as known, the same words in the details and the Report; never "no more than chance" */
    const m = o.details.match(/The cage ICC, (\d\.\d+), was estimated from these data and treated as known\./); assert.ok(m, 'the ICC is said'); shownAs(m[1], icc, 'ICC as R');
    assert.ok(o.si.includes(m[0]), 'the Report says the ICC in the same words'); assert.doesNotMatch(words(o) + o.details + o.si, /no more than chance/);
    shows(o.si, 'Hedges’ g for clustered data drug minus ctrl', g, 'report');
    assert.deepEqual(q.clusters, o.result.primary.result.groups.slice().reverse().map(x => x.holders), 'clusters = the cages of each group');
  } finally { await b.close(); }
});

test('6.8 typical error: picked from the list on a sheet of the same units measured twice; the typical error, CV and smallest worthwhile change, with intervals', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const x = REF.te, o = await viaList(b, teSheet(), 'Typical error (test-retest)', 'g6-typicalerror', { id: 'pairedt', k: 2 });
    assert.equal(o.result.primary.test, 'typical_error'); assert.equal(o.result.tallysChoice && o.result.tallysChoice.id, 'pairedt', 'Tally\'s choice is kept');
    assert.ok(!/would have chosen/i.test(o.after + o.report), 'chosen from the list only: no "would have chosen"');
    const m = words(o).match(new RegExp('The typical error was ' + NUM + '(?: g)? \\(95% CI ' + NUM + ' to ' + NUM));
    assert.ok(m, words(o)); shownAs(m[1], x.te, 'TE'); shownAs(m[2], x.ci[0], 'TE lower'); shownAs(m[3], x.ci[1], 'TE upper');
    assert.match(words(o), /smallest worthwhile change of /);
    /* each fact once on the Result page: the typical error and the smallest worthwhile change are in the sentence, the table beside it has the CV and the change */
    const head = o.after.split('All the details')[0];
    shows(head, 'Typical error as a CV (%)', [x.cv, x.cvCi], 'table CV'); assert.doesNotMatch(head, /Typical error \(g\)|Smallest worthwhile change \(g\)/, 'not repeated in the table');
    const w = words(o).match(new RegExp('smallest worthwhile change of ' + NUM)); assert.ok(w, 'SWC in the sentence'); shownAs(w[1], x.swc, 'SWC sentence');
    shows(o.details, 'Typical error (g)', [x.te, x.ci], 'details TE');
    const s = o.details.match(new RegExp('Smallest worthwhile change \\(g\\) ' + NUM)); assert.ok(s, 'SWC row'); shownAs(s[1], x.swc, 'SWC');
    shows(o.report + ' ' + o.si, 'Typical error (g)', [x.te, x.ci], 'report TE');
  } finally { await b.close(); }
});

/* fix round 1 (science review): what the engine says of how each interval was checked goes wherever the interval is shown */
const SIM = 'interval checked by simulation only', FEW = 'with fewer than 15 pairs the interval may cover less';
test('fix round 1: Mann-Whitney, the rank-biserial correlation and the probability of superiority each say their interval was checked by simulation only, on every page', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, groupsSheet('mannwhitney', [['Control', [1, 2, 2, 3, 5, 7]], ['Treated', [2, 4, 4, 6, 8, 9, 10, 11]]]), 'Mann-Whitney test', 'g6-mannwhitney-sim', { id: 'welch', k: 2 });
    const e = o.result.primary.rankBiserial.result.effect; assert.equal(e.validation, 'interval_validated_by_simulation_only', 'the engine labels it');
    const lab = "Rank-biserial correlation \\(Cliff's delta\\):? -?\\d\\.\\d\\d,? \\(?95% CI -?\\d\\.\\d\\d to -?\\d\\.\\d\\d; " + SIM;
    for (const [w, t] of [['Result', words(o)], ['details', o.details], ['Report', o.report + ' ' + o.si], ['supplementary information', o.si]]) {
      assert.match(t, new RegExp(w === 'Result' ? "Rank-biserial correlation was -?\\d\\.\\d\\d \\(95% CI -?\\d\\.\\d\\d to -?\\d\\.\\d\\d; Cliff's delta; " + SIM : lab), w + ': rank-biserial labelled');
    }
    assert.match(words(o), new RegExp('Probability of superiority was -?\\d\\.\\d\\d \\(95% CI [\\d.]+ to [\\d.]+; ' + SIM), 'Result: PS labelled');
  } finally { await b.close(); }
});
test('fix round 1: Wilcoxon, the matched-pairs rank-biserial says simulation only and, with 10 pairs, that the interval may cover less; the effect size follows the words', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const d = [0, 1.5, -0.5, 2, 2, 3, -1, 4, 0.7, 1.1], o = await viaList(b, pairedSheet('wilcoxon', d.map(() => 0), d), 'Wilcoxon signed-rank test', 'g6-wilcoxon-sim', { id: 'pairedt', k: 2 });
    const e = o.result.primary.rankBiserial.result.effect; assert.equal(e.validation, 'interval_validated_by_simulation_only'); assert.equal(e.caution, 'fewer_than_15_pairs_interval_may_cover_less');
    for (const [w, t] of [['Result', words(o)], ['details', o.details], ['Report', o.si]]) assert.ok(t.includes(SIM + '; ' + FEW), w + ': both said, in order: ' + t.slice(0, 1500));
  } finally { await b.close(); }
});
test('fix round 1: the typical error picked for two trials of unequal size, of different units, is refused with a way back: "Choose another test"', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, groupsSheet('typical_error', [['Trial 1', [10.1, 11.2, 9.8, 10.5, 12.0]], ['Trial 2', [10.4, 11.0, 10.1, 10.9]]]), 'Typical error (test-retest)', 'g6-typicalerror-refused', { id: 'welch', k: 2 }, { refused: true });
    assert.equal(o.ran, 0, 'nothing run'); assert.ok(o.cannot > 0, 'the reason is said'); assert.match(o.refused, /Choose another test/);
  } finally { await b.close(); }
});
