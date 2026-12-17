// Job field-words (fix round 3 Dec 2026; brief tally/docs/jobs/fix-round-3dec/BRIEF.md, faults 8, 9 and 10 of
// tally/docs/jobs/trial-walk/FAULTS.md). Step 0 tests what exists (Checking work 12); each fault then has a test that
// failed before its fix (Checking work 5).
// Run from tally/: node --test tests/field-words.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
const tester = f => path.join(here, '..', 'tools', 'session-tester', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js'));
const Report = require(web('report-page.js'));
const W = require(web('report-writer.js'));
const X = globalThis.TallySheet;
const A = await load();
globalThis.TallyEngineA = A;
/* the Plan's words (plan.js subj), as the page has them */
globalThis.UI = globalThis.UI || { el: () => ({}) };
globalThis.TallyIcons = globalThis.TallyIcons || { svg: () => '' };
require(web('plan.js'));

/* ---- the plant sheet of the trial walk: 12 plants, P1 to P12, Control and Fertiliser, height (cm) ---- */
const H = [10.2, 10.9, 11.1, 10.4, 9.9, 11.0, 12.6, 13.4, 12.2, 13.8, 13.1, 12.9];
function plants(together) {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const { Grid: G, TallyPanel: P } = ctx, C = P.columns;
  const t = { name: 't', rows: 12, cols: Array.from({ length: 3 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(12).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste(['Plant\tGroup\tHeight (cm)', ...H.map((h, i) => `P${i + 1}\t${i < 6 ? 'Control' : 'Fertiliser'}\t${h}`)].join('\n'));
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  /* "Did any plant share a pot or water tray with other plants?" answered No (panel.js C11): together is false */
  if (together === false) t.meta.labels.sheet.together = false;
  C.engineInto(t, { answers: {} });
  return { t, P };
}
const project = answers => ({ id: 'p', name: 'Quick analysis', title: 'Quick analysis', example: null, plan: { answers, sealed: null }, result: { ok: true, at: '2026-12-02T10:00:00.000Z', planned: { id: 'welch', control: '' }, primary: { test: 'welch' } } });
async function written(t, answers) {
  const c = await Report.compute(t, project(answers), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  return { c, R: W.text(W.report(c.plan, c.results, c.data)) };
}

/* ---- step 0: what exists ---- */
test('step 0: a plan whose answers name the plants and say each was kept alone gives a report on plants, kept alone', async () => {
  const { t } = plants(false), { c, R } = await written(t, { org: 'Plants', subject: 'plant', subjects: 'plants', share: 'no' });
  assert.deepEqual(c.plan.unit, { one: 'plant', many: 'plants' });
  assert.equal(c.plan.housing, 'alone');
  assert.match(R, /Twelve plants/);   // job figure-words: "don't start sentences with numbers"
  assert.doesNotMatch(R, /housed: not known/);
});
test('step 0: until the sheet says whether any shared a container, no report is written', async () => {
  const { t } = plants(), c = await Report.compute(t, project({}), A, Adapter, X);
  assert.match(String(c.reason), /does not say yet whether any shared a container/);
});
test('step 0: plan.js subj takes the field pack\'s own words, else the neutral ones', () => {
  const s = globalThis.TallyPlan.subj;
  assert.deepEqual(s({ subject: 'plant', subjects: 'plants' }), { one: 'plant', many: 'plants' });
  assert.deepEqual(s({}), { one: 'subject', many: 'subjects' });
});
test('step 0: the sample size line says the chosen number per group', () => {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
  for (const f of ['i18n.js', 'plan.js', 'plan-seal.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  assert.equal(ctx.TallyPlanSeal.sizeLine({ plan: { answers: { subject: 'plant', subjects: 'plants', n: '6', detect: '1.2', unit: 'cm', power: '90' } } }), '6 plants per group (90% power to detect 1.2 cm)');
});

/* ---- fault 9: every word a question's answer uses is filled for every field (no raw "{lost_item}") ---- */
test('fault 9: every slot in the answers of "Could any of these happen?" (r_other_excl) is a word of every pack, a word the engine fills itself, or shown only when the pack has it', () => {
  const Q = JSON.parse(fs.readFileSync(tester('questions.json'), 'utf8')), eng = fs.readFileSync(tester('engine.js'), 'utf8');
  const q = Q.screens.find(s => s.id === 'r_other_excl');
  const packs = fs.readdirSync(tester('packs')).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(tester('packs/' + f), 'utf8')));
  const packWords = new Set(packs.flatMap(p => Object.keys(p.words)));
  const missing = [];
  for (const o of q.options) {
    const guarded = new Set((o.when || []).filter(c => c && c.w).map(c => c.w));
    for (const m of String(o.label).matchAll(/\{([A-Za-z0-9_]+)\}/g)) {
      const name = m[1].charAt(0).toLowerCase() + m[1].slice(1);
      if (!packWords.has(name) || guarded.has(name) || new RegExp(`case '${name}':`).test(eng)) continue;
      for (const p of packs) if (!Object.prototype.hasOwnProperty.call(p.words, name)) missing.push(`${p.id}: {${name}} in "${o.label}"`);
    }
  }
  assert.deepEqual(missing, []);
});

/* ---- fault 8: the field's words and the user's housing answer reach the report ---- */
test('fault 8: the read-back confirmed (C17 Yes) keeps the field pack\'s words in an open plan, never over the plan\'s own and never in a sealed plan', () => {
  const { P } = plants(false), keep = P.keepWords;
  assert.equal(typeof keep, 'function');
  const words = { subject: 'plant', subjects: 'plants', holder: 'pot', holders: 'pots', neutral: false };
  const p = project({}); assert.equal(keep(p, words), true);
  assert.equal(p.plan.answers.subject, 'plant'); assert.equal(p.plan.answers.subjects, 'plants');
  const own = project({ subject: 'larva', subjects: 'larvae' }); assert.equal(keep(own, words), false); assert.equal(own.plan.answers.subject, 'larva');
  const org = project({ org: 'silkworm' }); assert.equal(keep(org, words), false); assert.equal(org.plan.answers.subject, undefined);   /* review note 1: the plan names its own organism */
  const sealed = project({}); sealed.plan.sealed = { at: 'x' }; assert.equal(keep(sealed, words), false); assert.equal(sealed.plan.answers.subject, undefined);
  const neutral = project({}); assert.equal(keep(neutral, Object.assign({}, words, { subject: 'one you measured', subjects: 'ones you measured', neutral: true })), false); assert.equal(neutral.plan.answers.subject, undefined);
});
test('fault 8: no plan answers, the sheet says no plant shared a pot, the field words kept: the report says plants, each kept alone', async () => {
  const { t } = plants(false), { c, R } = await written(t, { subject: 'plant', subjects: 'plants' });
  assert.deepEqual(c.plan.unit, { one: 'plant', many: 'plants' });
  assert.equal(c.plan.housing, 'alone');
  assert.match(R, /Twelve plants/);   // job figure-words: "don't start sentences with numbers"
  assert.doesNotMatch(R, /\bunits\b/);
  assert.doesNotMatch(R, /housed: not known/);
});
test('fault 8 (guard, passes before and after): the plan\'s own housing answer wins over the sheet', async () => {
  const { t } = plants(false), { c } = await written(t, { subject: 'plant', subjects: 'plants', share: 'yes' });
  assert.equal(c.plan.housing, 'shared');
});
