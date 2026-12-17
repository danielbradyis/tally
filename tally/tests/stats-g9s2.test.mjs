// Job stats-g9-s2 (Dec 2026): rows 9.13 (interaction_interval), 9.14 (conjoint_amce) and 8.23 (mediation, mediation_parallel, mediation_serial, moderated_mediation, moderated_mediation_second), node part:
// the hand-over and the engine adapter's run of each test held against the engine called directly; refusals in words (no raw code, no em dash); the figure's marks equal the table; the words rules;
// the help text states the default moderator values and the restricted-AMCE weights; the list, the chooser and the lessons are wired. The engine's labelling points of 10 Dec 2026 (batch 24b) are in
// engine/results/test/sb24b.test.mjs. Decisions: docs/jobs/g9-s2/DECISIONS.md. Run from tally/: node --test tests/stats-g9s2.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/interactions.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g9-s2/datasets.json', import.meta.url), 'utf8'));
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['interaction_interval', 'conjoint_amce', 'mediation', 'mediation_parallel', 'mediation_serial', 'moderated_mediation', 'moderated_mediation_second'];
const DASH = /[–—]/;
const Cn = (name, v) => ({ name, cells: v.map(String) });
const build = (id, cols, picks, options = {}) => H.build({ cols, labels: { cols: cols.map((c, i) => ({ role: i === 0 ? 'measure' : 'none' })), sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), w); assert.match(w, re); };
const M = D.mediation, X = D.interaction.group_cont, cj = D.amce.choice;
const ixCols = [Cn('y', X.y), Cn('x', X.x), Cn('grp', X.group), Cn('age', X.covariates.age)];
const IX = { ixOutcome: 'y', ixOutcomeKind: 'continuous', ixX: 'x', ixXKind: 'numbers', ixMod: 'grp', ixModKind: 'groups' };
const cjCols = [Cn('choice', cj.outcome), Cn('resp', cj.respondent)].concat(Object.keys(cj.attributes).map(n => Cn(n, cj.attributes[n])));
const CJ = { cjOutcome: 'choice', cjRespondent: 'resp', cjAttributes: Object.keys(cj.attributes) };
const mdCols = [Cn('x', M.x), Cn('c', M.c), Cn('w', M.w), Cn('m1', M.m1), Cn('m2', M.m2), Cn('m3', M.m3), Cn('y', M.y), Cn('mw', M.mw), Cn('yw', M.yw)];
const MD = { mdX: 'x', mdOutcome: 'y', mdMediators: ['m1'] };

test('registry: the seven tests are one listOnly family, each an engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'interactions', id); assert.equal(Reg.of(id).listOnly, true, id); assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0].startsWith('effects that differ'))[1], IDS);
});
test('the run of each test through the hand-over and the adapter equals the engine called directly on the same input', async () => {
  for (const [id, cols, picks, o] of [['interaction_interval', ixCols, IX, {}], ['conjoint_amce', cjCols, CJ, {}], ['mediation', mdCols, MD, {}], ['mediation_parallel', mdCols, { mdX: 'x', mdOutcome: 'y', mdMediators: ['m1', 'm3'] }, {}],
    ['mediation_serial', mdCols, { mdX: 'x', mdOutcome: 'y', mdFirst: 'm1', mdSecond: 'm2' }, {}], ['moderated_mediation', mdCols, { mdX: 'x', mdOutcome: 'yw', mdMediators: ['mw'], mdModerator: 'w' }, {}], ['moderated_mediation_second', mdCols, { mdX: 'x', mdOutcome: 'yw', mdMediators: ['mw'], mdModerator: 'w' }, {}]]) {
    const b = build(id, cols, picks, o), r = await run(b); assert.deepEqual(r.primary.result, plain(A[id](b.input, b.options)), id);
    if (id.includes('mediation')) { assert.equal(b.options.seed, 1); assert.equal(b.options.B, 5000); }
  }
});
test('refusals are in plain words: nothing chosen, a column that is gone, one column in two roles, an event or a reference that is not in the data, bad typed values, wrong mediator counts', () => {
  said(build('interaction_interval', ixCols, {}), /outcome/);
  said(build('interaction_interval', ixCols, Object.assign({}, IX, { ixOutcome: 'nope' })), /nope|column/i);
  said(build('interaction_interval', ixCols, Object.assign({}, IX, { ixX: 'y' })), /two jobs/);
  { const d = D.interaction.group_binary; said(build('interaction_interval', [Cn('y', d.y.map(v => (v ? 'yes' : 'no'))), Cn('x', d.x), Cn('grp', d.group)], Object.assign({}, IX, { ixOutcomeKind: 'binary', ixEvent: 'zzz' })), /zzz/); }
  const mc = [Cn('y', D.interaction.moderator_cont.y), Cn('x', D.interaction.moderator_cont.x), Cn('w', D.interaction.moderator_cont.moderator)];
  said(build('interaction_interval', mc, { ixOutcome: 'y', ixOutcomeKind: 'continuous', ixX: 'x', ixXKind: 'numbers', ixMod: 'w', ixModKind: 'number', ixAt: '1, two' }), /two/);
  said(build('conjoint_amce', cjCols, {}), /outcome/);
  said(build('conjoint_amce', cjCols, Object.assign({}, CJ, { cjBaselines: [['Price', 'Nothing']] })), /Nothing/);
  said(build('mediation', mdCols, {}), /cause|column/i);
  said(build('mediation', mdCols, { mdX: 'x', mdOutcome: 'y', mdMediators: ['m1', 'm2'] }), /mediator/i);
  said(build('mediation_parallel', mdCols, { mdX: 'x', mdOutcome: 'y', mdMediators: ['m1'] }), /mediator/i);
});
test('a serial chain of two exactly collinear mediators is refused as collinear mediators, not as a perfect fit', async () => {
  const cols = [Cn('x', M.x), Cn('m1', M.m1), Cn('m2', M.m1.map(v => 2 * v + 1)), Cn('y', M.y)], b = build('mediation_serial', cols, { mdX: 'x', mdOutcome: 'y', mdFirst: 'm1', mdSecond: 'm2' });
  const r = await E.run(A, b); assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.engineReason, 'mediators_collinear');
  const w = E.stopWords({ ok: false, reason: r.primary.result.reason, detail: null }, tr, { one: 'row', many: 'rows' }); assert.match(w, /mediators/i); assert.ok(!DASH.test(w), w);
});
test('the figure: every plotted mark equals a number of the table, for each test', async () => {
  const F = Reg.of('interaction_interval');
  for (const [id, cols, picks] of [['interaction_interval', ixCols, IX], ['conjoint_amce', cjCols, CJ], ['mediation', mdCols, MD], ['mediation_serial', mdCols, { mdX: 'x', mdOutcome: 'y', mdFirst: 'm1', mdSecond: 'm2' }], ['moderated_mediation', mdCols, { mdX: 'x', mdOutcome: 'yw', mdMediators: ['mw'], mdModerator: 'w' }]]) {
    const b = build(id, cols, picks), r = await run(b), x = { pr: r.primary.result, T: id, unit: b.unit, g: b.unit.design, n: b.unit.n, rows: b.unit.rows || 0, left: 0 };
    const m = F.modelOf(x, tr), svg = F.forestSvg(m, tr), marks = [...svg.matchAll(/data-est="([^"]*)" data-lo="([^"]*)" data-hi="([^"]*)"/g)].map(q => [q[1], q[2], q[3]].map(Number));
    assert.equal(marks.length, m.forest.rows.length, id); const cells = m.tables.flatMap(t => t.rows.flat()).join(' ').replace(/−/g, '-');
    const nums = (cells.match(/-?\d[\d,]*\.?\d*(?:e-?\d+)?/g) || []).map(s => Number(s.replace(/,/g, '')));
    for (const [e, lo, hi] of marks) for (const v of [e, lo, hi]) assert.ok(nums.some(w => Math.abs(v - w) <= Math.abs(w) * 0.006 + 1e-9), id + ': plotted ' + v + ' is in the table');
    assert.ok(m.words.every(s => !DASH.test(s) && !/^\d/.test(s) && !/Oscail Office/.test(s)), id + ': the sentences');
  }
});
test('the help text states the default moderator values and the restricted-AMCE weights', () => {
  const src = readFileSync(new URL('../source/web/families/interactions.js', import.meta.url), 'utf8');
  assert.match(src, /the mean and one standard deviation below and above it/); assert.match(src, /Hayes 2013/);
  assert.match(src, /weighted by the share of all profiles with that level and renormalised over the shared levels/);
  assert.ok(!DASH.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'no em or en dash in the family file code');
});
test('lessons: the seven ids each have a lesson entry', () => {
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8')), txt = JSON.stringify(les);
  for (const id of IDS) assert.ok(txt.includes('"' + id + '"'), id + ' has a lesson');
});
