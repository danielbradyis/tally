// The repeated-measures tests run from the Result page (job results-r-1, 29 Nov 2026; finding N1 of
// docs/jobs/engine-review-2026-11-29/verify-out-result-pages-r/REPORT.md): "One value per animal" failed because each unit
// has one row per condition, so Run test stayed disabled for rmanova, logrmanova and friedman, long or wide sheet. Each
// case below is one of that review's data sets (cases rmanova/00, logrmanova/15, friedman/02 and friedman/09), opened
// through the file input, labelled and planned as the review did, and run with the Run test button; the numbers shown
// are R 4.3.3's (the review's result-pages-r.R: F from the sums of squares with the Huynh-Feldt-Lecoutre epsilon and
// pf(); friedman.test()), and in round 2 the same on case rmanova/04 with one reading missing. Run from tally/: node build.mjs && node --test tests/repeated-run-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

/* units x conditions, the review's values */
const CASES = {
  rm00: [[47.67, 60.57, 52.63], [48.11, 48.48, 49.18], [43.95, 56.98, 51.74]],
  log15: [[28.71, 28.71, 28.71], [46.05, 100.49, 47.25], [34.09, 149.07, 64.49], [48.56, 48.56, 48.56], [111.61, 285.59, 57.7], [42.32, 71.47, 25.69], [78.6, 78.6, 78.6], [11.02, 41.66, 6.21]],
  fr02: [[46.1, 55.17, 43.92, 47.36, 53.13], [47.95, 53.55, 53.74, 50.64, 69.62], [48.68, 66.16, 47.42, 68.09, 54.78], [53.75, 57.39, 60.44, 76.46, 57.51], [43.36, 49.05, 50.81, 69.2, 51.36]],
  /* rmanova/04 (7 units, 4 conditions); its unit U03 lacks the T1 reading in the round-2 case */
  rm04: [[54.22, 53.72, 53.94, 68.8], [41.66, 55.07, 42.67, 61.23], [53.85, 56.67, 53.13, 57.75], [52.79, 66.51, 52.6, 68.65], [38.93, 46.76, 32.15, 53.5], [50.66, 53.87, 52.27, 52.84], [40.72, 37.73, 35.94, 46.11]],
  fr09: [[42, 46, 44], [42, 50, 52], [56, 60, 40], [56, 62, 64], [42, 50, 56], [52, 64, 50], [46, 48, 38], [58, 64, 60], [42, 52, 58], [42, 56, 42], [44, 58, 42], [50, 58, 56], [48, 60, 36], [42, 60, 42], [52, 62, 44], [48, 60, 52], [38, 46, 38], [44, 52, 40], [50, 52, 54], [44, 56, 48]],
};
const ids = n => Array.from({ length: n }, (_, i) => 'U' + String(i + 1).padStart(2, '0'));
const times = k => Array.from({ length: k }, (_, j) => 'T' + j);
/* a long sheet (Unit, Time, Value (mM)), or a wide one (Unit, then one column per condition) */
function sheet(rows, wide) {   /* a null value is an empty cell, its row kept */
  const k = rows[0].length, T = times(k), U = ids(rows.length);
  if (wide) return { csv: ['Unit,' + T.join(',')].concat(rows.map((r, i) => [U[i], ...r.map(v => (v === null ? '' : v))].join(','))).join('\n') + '\n',
    labels: { cols: [{ role: 'id' }, ...T.map(() => ({ role: 'measure' }))], sheet: { layout: 'wide', differs: 'given', paired: true, together: false } }, units: [], groups: T };
  const out = ['Unit,Time,Value (mM)']; T.forEach((t, j) => rows.forEach((r, i) => out.push([U[i], t, r[j] === null ? '' : r[j]].join(','))));
  return { csv: out.join('\n') + '\n', labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'when', together: false } }, units: ['', '', 'mM'], groups: T };
}
async function run(b, id, rows, wide, names) {
  const p = await b.newPage({ viewport: { width: 1366, height: 900 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  const s = sheet(rows, wide); if (names) { s.csv = s.csv.replace(/^Unit,[^\n]*/, 'Unit,' + names.join(',')); s.groups = names; }
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.goto(PAGE);
  await p.setInputFiles('#fileIn', { name: id + '.csv', mimeType: 'text/csv', buffer: Buffer.from(s.csv) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  /* since PR 1208 (paste-in) an opened sheet asks which row holds the column names before anything else; the first row does */
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(c => { const t = TallyApp.table(); t.meta.labels = c.labels; c.units.forEach((u, j) => { if (u) t.meta.cols[j].unit = u; }); TallyApp.changed();
    const a = TallyProjects.project().plan.answers; a.groups = c.groups; a.measure = '';
    a.flow = { rows: [['Test', c.id]], choice: { id: c.id, name: TrialChoice.TEST_NAMES[c.id], factors: 'one', k: c.groups.length } };
    TallyProjects.save(); TallyApp.show('result'); }, Object.assign({ id }, s));
  await p.click('#result .trow');
  const conds = await p.evaluate(() => [...document.querySelectorAll('#result .conds li')].map(li => [li.className !== 'bad', li.textContent]));
  const enabled = await p.evaluate(() => { const x = document.querySelector('#result .btn.primary'); return !!x && !x.disabled; });
  if (!enabled) { await p.close(); return { conds, enabled, errors }; }
  await p.click('#result .btn.primary');
  await p.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent, null, { timeout: 30000 });
  const out = await p.evaluate(() => ({ text: (document.querySelector('#result .rtext') || {}).innerText || '', page: document.querySelector('#result').innerText,
    result: TallyProjects.project().result ? JSON.parse(JSON.stringify({ data: TallyProjects.project().result.data, handover: TallyProjects.project().result.handover, n: TallyProjects.project().result.primary.result.groups.map(g => g.n) })) : null, alert: (document.querySelector('#result [role=alert]') || {}).textContent || '',
    entered: TallyProjects.project().result ? TallyProjects.project().result.data.entered : null }));
  await p.close();
  return Object.assign(out, { conds, enabled, errors });
}

test('repeated-measures ANOVA, its log form and the Friedman test run from the Result page on long and wide sheets, with R\'s numbers', async () => {
  const b = await chromium.launch();
  try {
    /* rmanova/00, R: F = 4.1305, HF df 1.4212 and 2.8425, P = 0.14284 */
    for (const wide of [false, true]) {
      const r = await run(b, 'rmanova', CASES.rm00, wide);
      assert.deepEqual(r.conds[0], [true, 'One value per animal under each condition'], 'wide ' + wide);
      assert.equal(r.enabled, true, 'Run test can be pressed (wide ' + wide + ')');
      assert.equal(r.alert, '');
      assert.match(r.text, /ε = 0\.71: F\(1\.42, 2\.84\) = 4\.1, P = 0\.14\)/);
      assert.equal(r.entered, 3, 'three units entered, not nine rows');
      assert.deepEqual(r.errors, []);
    }
    /* logrmanova/15, R: F = 7.3553, HF df 1.8173 and 12.7214, P = 0.0086248 */
    const lg = await run(b, 'logrmanova', CASES.log15, false);
    assert.equal(lg.enabled, true); assert.equal(lg.alert, '');
    assert.match(lg.text, /on log values with Huynh-Feldt correction, ε = 0\.91: F\(1\.82, 12\.72\) = 7\.4, P = 0\.0086\)/);
    assert.equal(lg.entered, 8);
    /* friedman/02 (5 units, 5 conditions: the engine's exact permutation P), R: chi-square 8.8, Kendall's W 0.44 */
    const f2 = await run(b, 'friedman', CASES.fr02, false);
    assert.equal(f2.enabled, true); assert.equal(f2.alert, '');
    assert.match(f2.text, /Friedman test: χ²\(4\) = 8\.8, P = 0\.\d+ from the exact permutation test; Kendall’s W = 0\.44/);
    /* friedman/09 (20 units), R: chi-square 19.1948, P = 6.7905e-5, W 0.47987 */
    const f9 = await run(b, 'friedman', CASES.fr09, true);
    assert.equal(f9.enabled, true); assert.equal(f9.alert, '');
    assert.match(f9.text, /Friedman test: χ²\(2\) = 19\.2, P = 0\.000068 from the chi-square approximation; Kendall’s W = 0\.48/);
    assert.equal(f9.entered, 20);
  } finally { await b.close(); }
});

/* round 2: a unit with a missing reading. The review's R script (result-pages-r.R, R 4.3.3) on rmanova/04 without unit U03, 6 units:
   F = 11.4489, Huynh-Feldt epsilon 1 (capped), df 3 and 15, P = 0.00036654 */
test('a long sheet where one unit lacks one reading: that unit is left out and said so, the others give R\'s numbers', async () => {
  const b = await chromium.launch();
  try {
    const rows = CASES.rm04.map((r, i) => (i === 2 ? [r[0], null, r[2], r[3]] : r));
    const r = await run(b, 'rmanova', rows, false);
    assert.equal(r.enabled, true);
    assert.equal(r.alert, '', 'runs: no "rows read are not the rows shown"');
    assert.deepEqual(r.errors, []);
    assert.match(r.text, /ε = 1\.00: F\(3\.00, 15\.00\) = 11\.4, P = 0\.00037\)/);
    assert.deepEqual(r.result.n, [6, 6, 6, 6], 'six units in the test');
    assert.equal(r.result.data.entered, 7, 'seven units entered');
    assert.equal(r.result.handover.unit.leftMissing, 1, 'one unit left out for its missing value');
    assert.deepEqual(r.result.handover.left.find(x => x.why === 'incomplete').rows, [2, 16, 23], 'its three other readings are not read');
    const said = (r.page.split('\n').find(l => /left out/.test(l)) || '');
    assert.match(said, /\b1\b/, 'the page says one was left out: ' + said);
  } finally { await b.close(); }
});

/* round 3: a wide sheet (one column per condition) with missing cells: the unit is left out whole and counted, the others give R's numbers
   (R 4.3.3: the review's recipe for rmanova, friedman.test(), t.test(paired = TRUE), on the complete units only) */
const said1 = r => (r.page.split('\n').find(l => /left out/.test(l)) || '');
test('wide sheets with a missing reading run: rmanova, Friedman, two cells missing in one row, and a paired test with two conditions', async () => {
  const b = await chromium.launch();
  try {
    /* rmanova/04 wide, U03 lacks T1. R (6 units): F 11.4489, epsilon 1, df 3 and 15, P 0.00036654 */
    const a = await run(b, 'rmanova', CASES.rm04.map((r, i) => (i === 2 ? [r[0], null, r[2], r[3]] : r)), true);
    assert.equal(a.alert, ''); assert.deepEqual(a.errors, []);
    assert.match(a.text, /ε = 1\.00: F\(3\.00, 15\.00\) = 11\.4, P = 0\.00037\)/);
    assert.deepEqual(a.result.n, [6, 6, 6, 6]); assert.equal(a.result.handover.unit.leftMissing, 1); assert.match(said1(a), /\b1\b/);
    /* rmanova/04 wide, U05 lacks T1 and T2. R (6 units): F 7.9867, HF epsilon 0.9864, df 2.96 and 14.80, P 0.0021692 */
    const c = await run(b, 'rmanova', CASES.rm04.map((r, i) => (i === 4 ? [r[0], null, null, r[3]] : r)), true);
    assert.equal(c.alert, '');
    assert.match(c.text, /ε = 0\.99: F\(2\.96, 14\.80\) = 8\.0, P = 0\.0022\)/);
    assert.equal(c.result.handover.unit.leftMissing, 1); assert.match(said1(c), /\b1\b/);
    /* friedman/09 wide, U05 lacks T1. R (19 units): chi-square 19.4795, P 5.8897e-5, W 0.5126 */
    const f = await run(b, 'friedman', CASES.fr09.map((r, i) => (i === 4 ? [r[0], null, r[2]] : r)), true);
    assert.equal(f.alert, '');
    assert.match(f.text, /χ²\(2\) = 19\.5, P = 0\.000059 from the chi-square approximation; Kendall’s W = 0\.51/);
    assert.equal(f.result.handover.unit.leftMissing, 1);
    /* a paired t-test, two conditions wide, the third mouse lacks After. R (7 pairs): t(6) = 6.971, P = 0.000433 */
    const B = [112, 98, 105, 120, 101, 95, 110, 104], A = [121, 104, 109, 131, 110, 97, 118, 113];
    const t = await run(b, 'pairedt', B.map((x, i) => [x, i === 2 ? null : A[i]]), true, ['Before', 'After']);
    assert.equal(t.alert, ''); assert.deepEqual(t.errors, []);
    assert.match(t.text, /t\(6\)\s=\s6\.97/); assert.match(t.text, /P\s=\s0\.00043/);
    assert.equal(t.result.handover.unit.leftMissing, 1);
  } finally { await b.close(); }
});
/* round 3: fewer than 3 complete units once the incomplete ones are left out: said in words, with the count, and another test offered */
test('fewer than 3 complete units after leaving out a unit with a missing reading: the refusal is in words, never the engine code', async () => {
  const b = await chromium.launch();
  try {
    const r = await run(b, 'rmanova', CASES.rm00.map((x, i) => (i === 1 ? [x[0], null, x[2]] : x)), false);
    assert.doesNotMatch(r.page, /fewer_than|_units/);
    assert.match(r.alert || r.page, /No test was run: only 2 animals have a value under every condition, and this test needs at least 3\. 1 animal was left out for a missing value\./);
    assert.match(r.page, /Choose another test/);
    assert.equal(r.result, null);
  } finally { await b.close(); }
});
