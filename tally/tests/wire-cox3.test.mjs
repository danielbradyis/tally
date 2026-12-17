// The wire-three job (5 Dec 2026): the Cox model with three factors and every interaction from the sheet to the Result page.
// The numbers on the page equal R 4.3.3 survival::coxph and car::Anova (engine/results/test/refs-threefactor.json, times[0]:
// Type III likelihood-ratio tests, hazard ratios with profile limits, Holm by p.adjust).
// Run from tally/: node build.mjs && node --test tests/wire-cox3.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, COX } from './wire-three-data.mjs';
import { chromium, openResult, num, sig2, says, ratio, sayP, sayPP } from './wire-three-page.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"
const NAME = { A: 'Treatment', B: 'Sex', C: 'Diet' }, term = t => t.split(':').map(k => NAME[k]).join(' × ');

test('page: Cox model with three factors (R coxph): the interaction, each hazard ratio, its interval and Holm P are R\'s', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch();
  try {
    const r = await openResult(b, CASES.cox3());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    const top = COX.t3.find(q => q.term === 'A:B:C');
    says(assert, r.after, `depended on sex and diet together (P ${sayPP(top.p)})`, 'three-way interaction'); says(assert, r.details, `LR χ²(1) = ${num(top.value, 2)}`, 'LR χ² in All the details');   // plain words (6 Dec 2026)
    assert.equal(COX.contrasts.length, 4);
    for (const q of COX.contrasts) { says(assert, r.after, `In the ${q.atB} and ${q.atC} subgroup, the hazard `, 'subgroup ' + q.atB + q.atC); says(assert, r.after, `(hazard ratio ${ratio(Math.exp(q.logEstimate))}, 95% CI ${ratio(Math.exp(q.lower))} to ${ratio(Math.exp(q.upper))}; adjusted P ${sayPP(q.pHolm)})`, 'hazard ratio ' + q.atB + q.atC); }
    for (const q of COX.t3) says(assert, r.details, `${term(q.term)} ${q.df} ${num(q.value, 2)}`, 'Type III row ' + q.term);
    says(assert, r.details, 'Analysed 160 subjects', 'n');
    assert.ok(r.figure && r.figure.svgs === 4 && !r.figure.error, 'four panels: one for each sex and diet');
    says(assert, r.figure.caption, 'n = 20 subjects per group', 'n in the legend');
  } finally { await b.close(); }
});

test('page: a combination with no events is never a dead end: the reason, then the data described', { skip: !chromium && 'no browser' }, async () => {
  const c = CASES.cox3(), d = COX.data;
  c.cols[5] = { name: 'Died', cells: d.e.map((v, i) => (d.A[i] === 'trt' && d.B[i] === 'm' && d.C[i] === 'z' ? 'no' : v ? 'yes' : 'no')) };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []);
    says(assert, r.after, 'Your data, described', 'the described page'); says(assert, r.after, 'no event happened', 'the reason'); says(assert, r.after, 'Preliminary', 'labelled preliminary');
    says(assert, r.after, 'ctl 80', 'n of each group in the table');
  } finally { await b.close(); }
});

/* the words cite the interaction that decided where the ratios are given (science review, 5 Dec 2026: with only treatment × sex present the
   line cited the three-way term). A made-up engine result of that shape; wording only, no number is checked against a reference here */
import { createRequire } from 'node:module';
test('words: with only the treatment × sex interaction present, the line cites it, not the three-way term', () => {
  const Fam = createRequire(import.meta.url)('../source/web/families/registry.js');
  const tr = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && k in o ? o[k] : m)), el = (t, a, ...c) => ({ t, a, c });
  const row = (term, value, p) => ({ term, df: 1, value, p, shown: String(Number(p.toPrecision(2))), belowFloor: false });
  const con = b => ({ of: ['trt', 'ctl'], at: { B: b }, estimate: b === 'f' ? 0.5 : 2, ci: [0.3, 3], ciOpen: [false, false], df: 1, value: 4, p: 0.04, pHolm: 0.08, pHolmShown: '0.08' });
  const pr = { ok: true, factors: { factor: 'factor', by: ['B', 'C'] }, levels: { factor: ['ctl', 'trt'], B: ['f', 'm'], C: ['x', 'z'] }, cells: [], counts: { total: 80, byCell: [10, 10, 10, 10, 10, 10, 10, 10] },
    test: { type: 3, alpha: 0.05, rows: [row('A:B:C', 0.7, 0.4), row('A:B', 11.9, 0.00056), row('A:C', 0.1, 0.78)] }, interaction: row('A:B:C', 0.7, 0.4),
    effect: { report: 'simple_effects', at: ['B'], reason: 'interaction_present', family: { adjustment: 'holm', rule: 'each_against_control', control: 'ctl' }, contrasts: [con('f'), con('m')] }, checks: [], model: { events: 60 } };
  const p = { result: { primary: { test: 'cox3', result: pr }, robustness: [], data: { groupCol: 'Treatment', measureCol: 'Survival (days)', measure: 'Survival', decimals: 1, groups: [{ fac: ['Treatment', 'Sex', 'Diet'] }] } }, plan: { answers: {} } };
  const kit = { el, tr, list: xs => xs.join(' and '), PL: () => ({ subj: () => ({ many: 'flies', one: 'fly' }) }), root: {}, editLink: () => null };
  const w = Fam.of('cox3').view(p, kit).words.join(' ').replace(/\s+/g, ' ');
  assert.ok(w.includes('The effect of treatment on survival depended on sex'), w);
  /* plain words (job plain-words, 6 Dec 2026): each interaction by its P on the page; the LR χ² in All the details */
  assert.ok(w.replace(/\u00a0/g, ' ').includes('depended on sex (P < 0.001 [0.00056]). There was no significant interaction between treatment, sex and diet (P = 0.4).'), w);
  const d = JSON.stringify(Fam.of('cox3').details(p, Object.assign({}, kit, { kv: rows => rows, trn: (n, a, b, o) => tr(n === 1 ? a : b, Object.assign({ n }, o)) }))).replace(/\\u00a0|\u00a0/g, ' ');
  assert.ok(d.includes('LR χ²(1) = 0.70') && d.includes('11.90'), d);
});

/* science review, 6 Dec 2026: with three factors the P on the page is the three-way term's, so the words say "and ... together";
   the two-factor models keep "depended on {b}" */
test('words: three factors say the three-way term is "together"; two factors keep "depended on" one factor', () => {
  const Fam = createRequire(import.meta.url)('../source/web/families/registry.js');
  const tr = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && k in o ? o[k] : m)), el = (t, a, ...c) => ({ t, a, c });
  const row = (term, value, p) => ({ term, df: 1, value, p, shown: String(Number(p.toPrecision(2))), belowFloor: false });
  const con = (b, c) => ({ of: ['trt', 'ctl'], at: c ? { B: b, C: c } : { B: b }, estimate: 2, ci: [0.3, 3], ciOpen: [false, false], df: 1, value: 4, p: 0.04, pHolm: 0.08, pHolmShown: '0.08' });
  const kit = { el, tr, list: xs => xs.join(' and '), PL: () => ({ subj: () => ({ many: 'flies', one: 'fly' }) }), root: {}, editLink: () => null };
  const three = (id, reason, report, top) => {
    const pr = { ok: true, factors: { factor: 'factor', by: ['B', 'C'] }, levels: { factor: ['ctl', 'trt'], B: ['f', 'm'], C: ['x', 'z'] }, cells: [], counts: { total: 80, byCell: [10, 10, 10, 10, 10, 10, 10, 10] },
      test: { type: 3, alpha: 0.05, rows: [row('A:B:C', 5.3, top), row('A:B', 0.2, 0.6), row('A:C', 0.1, 0.78)] }, interaction: row('A:B:C', 5.3, top),
      effect: { report, at: report === 'simple_effects' ? ['B', 'C'] : undefined, reason, family: { adjustment: 'holm', rule: 'each_against_control', control: 'ctl' }, contrasts: [con('f', 'x'), con('m', 'z')] }, checks: [], model: { events: 60 } };
    const p = { result: { primary: { test: id, result: pr }, robustness: [], data: { groupCol: 'Treatment', measureCol: 'Survival (days)', measure: 'Survival', decimals: 1, groups: [{ fac: ['Treatment', 'Sex', 'Diet'] }] } }, plan: { answers: {} } };
    return Fam.of(id).view(p, kit).words.join(' ').replace(/\s+/g, ' ');
  };
  for (const id of ['cox3', 'logit3']) {
    const on = id === 'cox3' ? 'survival' : 'survival';
    assert.ok(three(id, 'three_way_interaction_present', 'simple_effects', 0.021).includes(`depended on sex and diet together (P = 0.021).`), id + ': ' + three(id, 'three_way_interaction_present', 'simple_effects', 0.021));
    const asked = three(id, 'asked_each_level', 'simple_effects', 0.4);
    if (id === 'cox3') assert.ok(asked.includes(`on ${on} is given in each combination of sex and diet (treatment × sex × diet interaction, P = 0.4).`), id + ': ' + asked);
    const none = three(id, 'no_interaction', 'main_effects', 0.4);
    assert.match(none, /There was no significant interaction between treatment, sex and diet( for survival)? \(P = 0\.4\)/, id + ': ' + none);
    assert.ok(asked.includes('adjusted P = 0.08'), id + ': an adjusted P says so: ' + asked);
  }
});
