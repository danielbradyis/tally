// Job dead-ends (5 Dec 2026): the negative binomial, proportional-odds and logistic models with three factors and every
// interaction, from the sheet to the Result page. The numbers on the page equal R 4.3.3 (engine/results/test/refs-threefactor.json:
// counts[0] MASS::glm.nb, scores[0] ordinal::clm, yesno[0] glm with car::Anova Type III likelihood-ratio tests; ratios with
// profile limits, Holm by p.adjust). nbthreeway: the engine withholds every P and interval, so only the rate ratios are checked.
// Run from tally/: node build.mjs && node --test tests/wire-threefactors.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, openResult, num, sig2, says, ratio, sayP, sayPP } from './wire-three-page.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"
const here = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-threefactor.json'), 'utf8'));
const NAME = { A: 'Treatment', B: 'Sex', C: 'Diet' }, term = t => t.split(':').map(k => NAME[k]).join(' × ');
/* a P as the page writes it ("0.62", "0.0000013", "3.4 × 10⁻⁷") as a number */
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };
/* job figure-words (6 Dec 2026): below 0.001 the text is "< 0.001 [0.00032]" (Daniel 5 Dec 2026: "you can give the < 0.001 in the main and the actual number in brackets"); the value read is the bracket's */
const pOf = t => { t = String(t).replace(/^\s*=\s*/, ''); const b = /^<\s*0\.001\s*[\[(]([^\])]+)/.exec(t); if (b) t = b[1]; const m = /^\s*([0-9.]+)(?:\s*×\s*10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))?/.exec(t); return m ? Number(m[1]) * (m[2] ? Math.pow(10, Number([...m[2]].map(c => SUP[c]).join(''))) : 1) : NaN; };
/* wording job (7 Dec 2026): the page shows "< 0.001" alone; the exact value is in All the details */
const sameP = (shown, ref, msg) => { if (/^\s*=?\s*<\s*0\.001\s*$/.test(String(shown))) assert.ok(ref < 0.001, msg); else assert.equal(sig2(pOf(shown)), sig2(ref), msg); };
const ids = (n, p) => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));

export function threeCase(id) {
  const d = id === 'nbthreeway' ? REF.counts[0] : id === 'ordinal3' ? REF.scores[0] : REF.yesno[0], x = d.data, n = x.y.length;
  const y = id === 'logit3' ? x.y.map(v => (v ? 'yes' : 'no')) : x.y.map(String);
  const role = id === 'nbthreeway' ? { role: 'measure', sort: 'count' } : id === 'ordinal3' ? { role: 'measure', sort: 'category', order: d.scoreLevels.slice() } : { role: 'measure', sort: 'yesno' };
  const yName = id === 'nbthreeway' ? 'Eggs laid' : id === 'ordinal3' ? 'Pain' : 'Climbed';
  return { id, ref: d, order: [d.control, ...[...new Set(x.A)].filter(v => v !== d.control)],
    cols: [{ name: 'Subject', cells: ids(n, 'S') }, { name: 'Treatment', cells: x.A.slice() }, { name: 'Sex', cells: x.B.slice() }, { name: 'Diet', cells: x.C.slice() }, { name: yName, cells: y }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'given' }, role], choice: { f3: true, factors: 'two' } };
}

for (const [id, model] of [['ordinal3', 'Proportional-odds model'], ['logit3', 'Logistic model']]) {
  test(`page: ${model} with three factors (R): the three-way interaction, each ratio, its interval and Holm P are R's`, { skip: !chromium && 'no browser' }, async () => {
    const c = threeCase(id), d = c.ref, b = await chromium.launch();
    try {
      const r = await openResult(b, c);
      assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
      assert.equal(r.result && r.result.primary && r.result.primary.test, id);
      const top = d.t3.find(q => q.term === 'A:B:C');
      /* plain words (job plain-words, 6 Dec 2026): the model, its term and LR χ² in All the details, the P on the page */
      says(assert, r.details, model, 'the model'); says(assert, r.details, `Treatment × Sex × Diet`, 'three-way term');
      says(assert, r.details, `LR χ²(1) = ${num(top.value, 2)}, P ${sayP(top.p, false)}`, 'three-way interaction'); says(assert, r.after, `(P ${sayPP(top.p)})`, 'three-way P on the page');
      assert.deepEqual(d.at, [1, 2], 'the reference gives the ratio in each combination');
      for (const q of d.contrasts) {
        const head = `${ratio(Math.exp(q.logEstimate))} in ${q.atB} and ${q.atC} (95% CI ${ratio(Math.exp(q.lower))} to ${ratio(Math.exp(q.upper))}, adjusted P `;   // an adjusted P says so (review, 6 Dec 2026)
        says(assert, r.after, head, 'ratio ' + q.atB + q.atC);
        const at = r.after.replace(/\s+/g, ' ').indexOf(head.replace(/\s+/g, ' ')), shown = r.after.replace(/\s+/g, ' ').slice(at + head.length).split(')')[0];
        sameP(shown, q.pHolm, 'Holm P ' + q.atB + q.atC + ': ' + shown);
      }
      for (const q of d.t3) says(assert, r.details, `${term(q.term)} ${q.df} ${num(q.value, 2)}`, 'Type III row ' + q.term);
      says(assert, r.details, `Analysed ${d.data.y.length}`, 'n');
      assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
      says(assert, r.figure.caption, 'per group', 'n in the legend');
    } finally { await b.close(); }
  });
}

test('page: negative binomial model with three factors (R glm.nb): the rate ratio of every combination, no P and no interval (withheld)', { skip: !chromium && 'no browser' }, async () => {
  const c = threeCase('nbthreeway'), d = c.ref, b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.equal(r.result && r.result.primary && r.result.primary.test, 'nbthreeway');
    says(assert, r.after, 'without P values or intervals', 'why there is no P');
    assert.deepEqual(d.at, [1, 2]);
    for (const q of d.contrasts) says(assert, r.after, `${ratio(Math.exp(q.logEstimate))} in ${q.atB} and ${q.atC}`, 'rate ratio ' + q.atB + q.atC);
    assert.ok(!/P = /.test(r.after.split('All the details')[0]), 'no P on the Result page');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

/* the two-factor models of the same family (families/factormodels.js): logit2 against R glm (refs-threefactor.json yesno[2]), ordinal2
   against R ordinal::clm (refs-ordinal.json d1), nbtwoway against R MASS::glm.nb (refs-counts.json sets[0]; estimates only, withheld) */
const RO = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-ordinal.json'), 'utf8'));
const RC = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-counts.json'), 'utf8'));
export function twoCase(id) {
  const x = id === 'logit2' ? REF.yesno[2].data : id === 'nbtwoway' ? RC.sets[0].data : { A: RO.d1.data.map(r => r.A), B: RO.d1.data.map(r => r.B), y: RO.d1.data.map(r => r.y) };
  const n = x.y.length, y = id === 'logit2' ? x.y.map(v => (v ? 'yes' : 'no')) : x.y.map(String), control = 'ctl';
  const role = { role: 'measure', sort: id === 'logit2' ? 'yesno' : id === 'nbtwoway' ? 'count' : 'score' };
  return { id, order: [control, ...[...new Set(x.A)].filter(v => v !== control)],
    cols: [{ name: 'Subject', cells: ids(n, 'S') }, { name: 'Treatment', cells: x.A.slice() }, { name: 'Sex', cells: x.B.slice() }, { name: id === 'nbtwoway' ? 'Eggs laid' : id === 'logit2' ? 'Climbed' : 'Pain', cells: y }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, role], choice: { factors: 'two', f2: 'second' } };
}
const holdsRatio = (assert, text, head, pH) => {
  says(assert, text, head, head);
  const t = text.replace(/\s+/g, ' '), at = t.indexOf(head.replace(/\s+/g, ' ')), shown = t.slice(at + head.length).split(')')[0];
  if (pH !== undefined) sameP(shown, pH, 'Holm P after ' + head + ': ' + shown);
};

test('page: logistic model with two factors (R glm): the interaction and the odds ratio, its interval and P are R\'s', { skip: !chromium && 'no browser' }, async () => {
  const d = REF.yesno[2], b = await chromium.launch();
  try {
    const r = await openResult(b, twoCase('logit2'));
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'logit2');
    const top = d.t3.find(q => q.term === 'A:B');
    says(assert, r.after, 'There was no significant interaction between treatment and sex', 'interaction'); says(assert, r.after, `(P ${sayPP(top.p)})`, 'interaction P'); says(assert, r.details, `LR χ²(${top.df}) = ${num(top.value, 2)}, P ${sayP(top.p, false)}`, 'LR χ² in All the details');
    const q = d.contrasts[0];
    holdsRatio(assert, r.after, `${ratio(Math.exp(q.logEstimate))} (95% CI ${ratio(Math.exp(q.lower))} to ${ratio(Math.exp(q.upper))}, P `, q.pHolm);
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

test('page: proportional-odds model with two factors (R clm): the interaction and each cumulative odds ratio, interval and Holm P are R\'s', { skip: !chromium && 'no browser' }, async () => {
  const d = RO.d1.logit_simple, b = await chromium.launch();
  try {
    const r = await openResult(b, twoCase('ordinal2'));
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'ordinal2');
    says(assert, r.after, `depended on sex (P ${sayPP(d.interaction.p)})`, 'interaction'); says(assert, r.details, `LR χ²(${d.interaction.df}) = ${num(d.interaction.statistic, 2)}, P ${sayP(d.interaction.p, false)}`, 'LR χ² in All the details');
    for (const q of d.rows) holdsRatio(assert, r.after, `${ratio(Math.exp(q.logEstimate))} in ${q.at} (95% CI ${ratio(Math.exp(q.lower))} to ${ratio(Math.exp(q.upper))}, adjusted P `, q.pHolm);
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

test('page: negative binomial model with two factors (R glm.nb): the rate ratio at each level, no P and no interval (withheld)', { skip: !chromium && 'no browser' }, async () => {
  const d = RC.sets[0], b = await chromium.launch();
  try {
    const r = await openResult(b, twoCase('nbtwoway'));
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.equal(r.result.primary.test, 'nbtwoway');
    says(assert, r.after, 'without P values or intervals', 'why there is no P');
    for (const q of d.contrasts) says(assert, r.after, `${ratio(Math.exp(q.logEstimate))} in ${q.at}`, 'rate ratio ' + q.target + q.at);
    assert.ok(!/P = /.test(r.after.split('All the details')[0]), 'no P on the Result page');
    assert.ok(r.figure && r.figure.svgs === 1 && !r.figure.error, 'the figure');
  } finally { await b.close(); }
});

/* counts that vary less than a Poisson model expects: the engine fits the Poisson model (model.fallback) and the main text names it, not only
   the checks (review of job dead-ends, 5 Dec 2026) */
test('page: negative binomial model fallen back to Poisson: the main text names the Poisson model', { skip: !chromium && 'no browser' }, async () => {
  const base = { ctl: { f: [5, 5, 6, 5, 6, 5], m: [7, 8, 7, 7, 8, 7] }, drug: { f: [9, 9, 10, 9, 10, 9], m: [4, 4, 5, 4, 5, 4] } }, A = [], B = [], y = [];
  for (const a of ['ctl', 'drug']) for (const s of ['f', 'm']) for (const v of base[a][s]) { A.push(a); B.push(s); y.push(String(v)); }
  const c = { id: 'nbtwoway', order: ['ctl', 'drug'], cols: [{ name: 'Subject', cells: ids(24, 'S') }, { name: 'Treatment', cells: A }, { name: 'Sex', cells: B }, { name: 'Eggs laid', cells: y }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'measure', sort: 'count' }], choice: { factors: 'two', f2: 'second' } };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.result.primary.test, 'nbtwoway');
    assert.equal(r.result.primary.result.model.fallback.to, 'poisson');
    const main = r.after.split('Checks')[0];
    says(assert, main, 'Poisson model (', 'the fitted model named in the main text');
    assert.ok(!/Negative binomial model with/.test(main), 'the main text does not name the model that was not fitted');
  } finally { await b.close(); }
});
