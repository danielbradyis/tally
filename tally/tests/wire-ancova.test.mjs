// The wire-three job (5 Dec 2026): ANCOVA (the end value allowing for the start value) from the sheet to the Result page.
// Node part: the hand-over gives the engine the plan's control group (a bug found on 5 Dec 2026: no control was passed, so
// the engine compared every group with the alphabetically first). Page part (needs the build: node build.mjs): the numbers
// on the Result page equal the stored references of engine/results/test/ancova.test.mjs: R 4.3.3 car and emmeans for the
// F, P, slope, slopes check and adjusted means (refs-2.json G7.ancova.1), statsmodels 0.15.0 for the contrasts (REF.g7hc3).
// Run from tally/: node build.mjs && node --test tests/wire-ancova.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CASES, G7, REF } from './wire-three-data.mjs';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const A = await load();
const labels = c => ({ cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } });
const build = (c, order, extra = {}) => H.build({ cols: c.cols, labels: labels(c), chosen: Object.assign({ id: c.id, k: c.order.length, factors: 'one' }, c.choice), options: Object.assign({ order, control: order[0] }, extra), engine: A });

test('hand-over: ancova compares each group with the plan\'s control, not the alphabetically first group', async () => {
  const b = build(CASES.ancova(), ['C', 'A', 'B']);
  assert.equal(b.ok, true, b.reason);
  assert.equal(b.options.control, 'C');
  const r = await A.ancova(b.input, b.options);
  assert.equal(r.ok, true); assert.equal(r.effect.family.control, 'C');
  assert.deepEqual(r.effect.contrasts.map(c => c.of), [['A', 'C'], ['B', 'C']]);
  /* A minus C is minus C minus A of the reference (statsmodels, REF.g7hc3) */
  assert.ok(Math.abs(r.effect.contrasts[0].estimate + REF.g7hc3.C.est) < 1e-9);
});

/* ---------------- the page (Chromium, the built Tally.html) ---------------- */
import { chromium, openResult, num, sig2, says, holm, sayP, sayPP } from './wire-three-page.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"
import { ancovaCagesCase, ancovaTwoCase } from './wire-three-data.mjs';
const T20 = 2.085963447265837;   /* qt(0.975, 20) in R 4.3.3: the adjusted means' 95% CI from emmeans' SE */
const g7Expect = () => {
  const e = G7.checks.find(c => /^R /.test(c.source)).values, x = G7.expect, hp = holm([REF.g7hc3.B.pOls, REF.g7hc3.C.pOls]);
  const adj = [0, 1, 2].map(i => `${num(x['adjMean.' + i], 2)} (${num(x['adjMean.' + i] - T20 * x['adjMean.se.' + i], 2)} to ${num(x['adjMean.' + i] + T20 * x['adjMean.se.' + i], 2)})`);
  return { e, x, hp, adj };
};
function g7Page(r, unitWord) {
  const { e, x, hp, adj } = g7Expect();
  assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
  says(assert, r.after, `(P ${sayPP(e['g.p'])})`, 'P (R car)'); says(assert, r.details, `F(2, 20) = ${num(e['g.F'], 2)}`, 'F in All the details (R car)');   // plain words (6 Dec 2026)
  says(assert, r.after, `B minus A: ${num(REF.g7hc3.B.est, 2)} g`, 'B minus A (statsmodels)'); says(assert, r.after, `P ${sayPP(hp[0])})`, 'Holm P of B minus A');
  says(assert, r.after, `C minus A: ${num(REF.g7hc3.C.est, 2)} g`, 'C minus A (statsmodels)'); says(assert, r.after, `P ${sayPP(hp[1])}).`, 'Holm P of C minus A');
  adj.forEach((a, i) => says(assert, r.after, a, 'adjusted mean ' + i + ' (R emmeans)'));
  says(assert, r.after, `(F(2, 18) = ${num(e['slopes.F'], 2)}, P = ${num(e['slopes.p'], 2)})`, 'homogeneity of slopes (R)');
  says(assert, r.details, `Start weight 1 ${num(e['x.F'], 2)}`, 'covariate F (R)'); says(assert, r.details, `Slope on start weight ${num(e.slope, 3)}`, 'slope (R)');
  says(assert, r.details, `Analysed 24 ${unitWord}`, 'n');
  assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'a figure');
}
test('page: ANCOVA, three groups (G7.ancova.1): every number on the Result page is R\'s or statsmodels\'', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch();
  try { const r = await openResult(b, CASES.ancova(), { shot: process.env.WIRE_SHOTS ? process.env.WIRE_SHOTS + '/ancova-result.png' : '' }); g7Page(r, 'subjects');
    says(assert, r.figure.caption, 'n = 7 to 9 subjects per group', 'n in the legend'); } finally { await b.close(); }
});
test('page: ANCOVA on mice in cages: the cage is the unit (24 cages from 48 mice), and the numbers are still G7\'s', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch();
  try { const r = await openResult(b, ancovaCagesCase()); g7Page(r, 'cages');
    says(assert, r.figure.caption, 'n = 7 to 9 cages per group', 'cages counted in the legend'); says(assert, r.after, 'from 7 to 9 cages per group', 'cages in the checks'); } finally { await b.close(); }
});
test('page: ANCOVA, two groups: the adjusted difference and its interval are statsmodels\' (REF.ancovaLog.raw)', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch(), R0 = REF.ancovaLog.raw;
  try { const r = await openResult(b, ancovaTwoCase());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    says(assert, r.after, `trt minus ctl: ${num(R0.est, 2)} g, 95% CI ${num(R0.lo, 2)} to ${num(R0.hi, 2)} g,`, 'two groups');
    assert.ok(r.figure && r.figure.svgs === 1); } finally { await b.close(); }
});

test('page: each group in a room of its own (J6 tie) is never a dead end: the reason, then the data described', { skip: !chromium && 'no browser' }, async () => {
  const c = CASES.ancova();
  c.cols.splice(1, 0, { name: 'Room', cells: c.cols[1].cells.map(g => 'R' + g) }); c.roles.splice(1, 0, { role: 'above' });
  c.sheet = { layout: 'long', differs: 'given', together: false, conduct: { rooms: 'several' } };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []);
    const text = r.pick + ' ' + r.after;
    says(assert, text, 'Your data, described', 'the described page'); says(assert, text, 'every room held one treatment group only', 'the reason'); says(assert, text, 'Preliminary', 'labelled preliminary');
  } finally { await b.close(); }
});
