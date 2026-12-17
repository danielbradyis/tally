// The wire-three job (5 Dec 2026): the additive model (groups allowing for blocks, no interaction) from the sheet to the
// Result page. The numbers on the page equal the statsmodels 0.15.0 references of engine/results/test/ancova.test.mjs
// (REF.additive: OLS, anova_lm typ 2, t_test). Run from tally/: node build.mjs && node --test tests/wire-additive.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CASES, REF } from './wire-three-data.mjs';
import { chromium, openResult, num, sig2, says, holm, sayP, sayPP } from './wire-three-page.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"
import { load } from '../engine/results/index.mjs';
const H = createRequire(import.meta.url)('../source/web/handover.js'), A = await load();

test('hand-over: additive takes the blocks by name, the start value and the plan\'s control', () => {
  const c = CASES.additive(), b = H.build({ cols: c.cols, labels: { cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } }, chosen: Object.assign({ id: 'additive', k: 3, factors: 'one' }, c.choice), options: { order: ['B', 'A', 'C'], control: 'B' }, engine: A });
  assert.equal(b.ok, true, b.reason);
  assert.deepEqual(b.columns.blocks, ['Sex', 'Batch']); assert.equal(b.options.start, 'start'); assert.equal(b.options.control, 'B');
});
test('page: additive model (REF.additive): every number on the Result page is statsmodels\'', { skip: !chromium && 'no browser' }, async () => {
  const R = REF.additive, hp = holm([R.B.p, R.C.p]), b = await chromium.launch();
  try {
    const r = await openResult(b, CASES.additive());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    says(assert, r.after, 'Allowing for sex, batch and the start weight, end weight differed between the groups', 'plain sentence');
    says(assert, r.after, `differed between the groups (P ${sayPP(R.p)})`, 'P'); says(assert, r.details, `F(2, ${R.dfRes}) = ${num(R.F, 2)}`, 'F in All the details');   // plain words (6 Dec 2026)
    says(assert, r.after, `B minus A: ${num(R.B.est, 2)} g, 95% CI ${num(R.B.lo, 2)} to ${num(R.B.hi, 2)} g,`, 'B minus A'); says(assert, r.after, `P ${sayPP(hp[0])})`, 'Holm P B');
    says(assert, r.after, `C minus A: ${num(R.C.est, 2)} g, 95% CI ${num(R.C.lo, 2)} to ${num(R.C.hi, 2)} g,`, 'C minus A'); says(assert, r.after, `P ${sayPP(hp[1])}).`, 'Holm P C');
    for (const g of ['A', 'B', 'C']) says(assert, r.after, num(R.adjMeans[g], 2) + ' (', 'adjusted mean ' + g);
    says(assert, r.details, `Sex: difference, M minus F (allowed for, not tested) ${num(R.sexM, 2)} g`, 'sex difference'); says(assert, r.details, `Slope on start weight ${num(R.slope, 3)}`, 'slope');
    says(assert, r.details, 'Analysed 24 subjects', 'n');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'a figure'); says(assert, r.figure.caption, 'averaged over sex and batch', 'legend');
  } finally { await b.close(); }
});

test('page: a block that went with one group only (fully confounded) is never a dead end: the reason, then the data described', { skip: !chromium && 'no browser' }, async () => {
  const c = CASES.additive(); c.cols[3] = { name: 'Batch', cells: c.cols[1].cells.map(g => 'b-' + g) };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []);
    says(assert, r.after, 'Your data, described', 'the described page'); says(assert, r.after, 'went with one group only', 'the reason'); says(assert, r.after, 'Preliminary', 'labelled preliminary');
    assert.ok(!/P\s*=/.test(r.after), 'no P value');
  } finally { await b.close(); }
});
