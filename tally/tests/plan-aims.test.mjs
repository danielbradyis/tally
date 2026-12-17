// Background and aims on the plan (job plan-aims, 1 Dec 2026; Daniel, 28 Nov: "the background ... it can all be written up
// already and be ready for the reports too"): kept in the plan's answers, inside the sealed record, the same text in the
// report, the Word file and ARRIVE items 12a and 13; a plan made before they existed seals to the same fingerprint.
// Run from tally/: node --test tests/plan-aims.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as Seal from '../seal/seal.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), T = path.join(here, '..') + '/';
const require = createRequire(import.meta.url);
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } }); ctx.globalThis = ctx;
const FAM = ['registry.js', ...fs.readdirSync(T + 'source/web/families').filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'tools/session-tester/choice.js', ...FAM, 'source/web/plan.js', 'source/web/plan-seal.js']) vm.runInContext(fs.readFileSync(T + f, 'utf8'), ctx, { filename: f });
const PL = ctx.TallyPlan, PS = ctx.TallyPlanSeal;
const mk = extra => ({ id: 'p1', name: 'Silk', title: 'Diets', plan: { answers: Object.assign({ groups: ['Leaf', 'Blend', 'Pellet'], org: 'silkworm', subject: 'larva', subjects: 'larvae', measure: 'Silk productivity', unit: 'percent (%)', smallest: '2', n: '6', share: 'no', alpha: 0.05 }, extra) } });
const fp = async p => { const rec = PS.recordOf(p, PS.items(p), 0); rec.sealedAt = '2026-11-30T10:00:00.000Z'; return { rec, sha: (await Seal.fingerprint(JSON.parse(JSON.stringify(rec)))).sha256 }; };

test('kept: the plan reads the two texts trimmed, empty when absent, never longer than 2000 characters', () => {
  assert.deepEqual({ ...PL.story({}) }, { background: '', aims: '' });
  assert.deepEqual({ ...PL.story({ background: '  Silk is costly.  ', aims: 'Find the best diet.\n' }) }, { background: 'Silk is costly.', aims: 'Find the best diet.' });
  assert.equal(PL.story({ background: 'x'.repeat(5000) }).background.length, 2000);
  assert.deepEqual({ ...PL.story({ background: 12, aims: null }) }, { background: '', aims: '' }, 'a non-text value is ignored');
});

test('an old plan (no background, no aims) seals to the very same fingerprint as before this change', async () => {
  const { rec, sha } = await fp(mk({}));
  assert.equal(PS.items(mk({})).length, 8);
  assert.equal('background' in rec.answers || 'aims' in rec.answers, false);
  assert.equal(sha, '7b4e50c9ca353e2d2f32cf45e1f84504cf6b9dfba0f785ed5654771d040f0ca8', 'pinned from the code before the change');
  // an empty or blank text adds nothing either
  assert.equal((await fp(mk({ background: '   ', aims: '' }))).sha, sha);
});

test('sealed: the texts are in the sealed record and change the fingerprint; the sealed file still verifies', async () => {
  const p = mk({ background: 'Silk is costly.', aims: 'Find the best diet.' });
  const items = PS.items(p);
  assert.deepEqual(JSON.parse(JSON.stringify(items.slice(0, 2))), [['Background', 'Silk is costly.'], ['Aims', 'Find the best diet.']]);
  const { rec, sha } = await fp(p);
  assert.equal(rec.plan.Background, 'Silk is costly.'); assert.equal(rec.answers.aims, 'Find the best diet.');
  assert.notEqual(sha, (await fp(mk({}))).sha);
});

test('old sealed plan file still verifies (seal/record.mjs, a record made without the new keys)', async () => {
  const R = await import('../seal/record.mjs');
  const fixtures = fs.readdirSync(T + 'seal/test/fixtures');
  assert.ok(fixtures.length > 0);
  const rec = R.planRecord({ program: { version: '0.4.0' }, questionSet: { id: 'tally-core', version: '2026-11-18' }, installation: 'ABCDEFGHJKMNPQRSTVWXYZ01', date: '2026-11-18', serial: 1,
    answers: { q_question: 'Does treatment A change wing length?', s_unit: 'fly', s_groups: ['control', 'treatment A'], r_pick: 'tally', r_codes: 'codes' },
    derived: { unit: 'one fly', n: 24, perGroup: 12, countsAsOne: 'Each fly is measured once.', mainMeasure: 'wing length', direction: 'two-sided', policy: '1', treeRow: 'T2' } });
  const file = await R.sealFile(rec);
  const v = await R.verifyFile(file);
  assert.ok(v && v.ok !== false, JSON.stringify(v));
});

const W = require('../source/web/report-writer.js');
require('../source/web/arrive.js');
const D = require('../source/web/report-docx.js');
const basePlan = { title: 'Silkworm diets', species: 'silkworm', unit: { one: 'larva', many: 'larvae' }, measures: [] };

test('report: Background and aims come first, word for word, from the plan; none written, no section', () => {
  const none = W.report(basePlan, {}, {});
  assert.equal(none.sections.some(s => s.id === 'story'), false);
  const r = W.report({ ...basePlan, background: 'Silk is costly.', aims: 'Find the best diet.' }, {}, {});
  assert.equal(r.sections[0].id, 'story');
  assert.deepEqual([...r.sections[0].paragraphs], ['Silk is costly.', 'Aims: Find the best diet.']);
  const onlyAims = W.report({ ...basePlan, aims: 'Find the best diet.' }, {}, {});
  assert.equal(onlyAims.sections[0].heading, 'Aims');
});

test('ARRIVE 12a and 13 carry the same text, through the same plan fields', () => {
  const rows = W.arrive({ ...basePlan, background: 'Silk is costly', aims: 'Find the best diet' }, {}, {});
  const get = id => rows.find(x => x.id === id);
  assert.match(get('12a').text, /Silk is costly\./);
  assert.match(get('13').text, /Aims: Find the best diet\./);
  const bare = W.arrive(basePlan, {}, {});
  assert.doesNotMatch(bare.find(x => x.id === '12a').text, /Silk is costly/);
  assert.equal(W.arriveState({ ...basePlan, background: 'B', aims: 'A' }, {}, {}).A.background, 'B');
});

test('escaping: markup in the texts reaches the Word file escaped, never as XML', () => {
  const evil = '<script>alert(1)</script> & "x" ]]> <w:p>';
  const r = W.report({ ...basePlan, background: evil, aims: evil }, {}, {});
  assert.ok(r.sections[0].paragraphs[0] === evil, 'the writer keeps the text exactly as typed');
  const src = fs.readFileSync(T + 'source/web/report-docx.js', 'utf8');
  assert.match(src, /const esc = s/, 'the Word writer escapes every text');
  const x = D.esc(evil);
  assert.ok(!x.includes('<') && !x.includes('>') && x.includes('&lt;script&gt;') && x.includes('&amp;'), x);
});
