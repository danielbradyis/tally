// Job plan-novice L1c: the Plan's allocation section starts on the method the design needs (crossover, factorial, complete blocks,
// Latin square, stratified, else blocked), and the allocation it makes keeps balance in every block, cell, stratum and period.
// No browser: plan-allocation.js runs in Node with the real shared/allocation and a small stand-in for the page.
// Run from tally/: node --test tests/plan-allocation-method.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const AL = require('../../shared/allocation/allocation.js');
/* the Key stays in memory inside the page; a copy of makeKey keeps the last one, so the balance can be checked against the groups */
let lastKey = null;
globalThis.OscailAllocation = Object.assign({}, AL, { makeKey: (...x) => (lastKey = AL.makeKey(...x)) });
const groupOf = () => new Map(lastKey.rows.map(r => [r.unit, r.group]));
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
globalThis.TALLY_T = { tr: fill };
/* a stand-in element: enough for section() to be built and read */
function el(tag, attrs, ...kids) {
  const n = { tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(Boolean), value: '', textContent: (attrs && attrs.text) || '', addEventListener(e, f) { (this.on = this.on || {})[e] = f; }, replaceChildren(...k) { this.kids = k.filter(Boolean); } };
  if (attrs && attrs.value != null) n.value = attrs.value;
  return n;
}
globalThis.UI = { el };
globalThis.TallyPlan = {
  groupsOf: a => a.groups || [], unitIsHolder: () => false, subj: () => ({ one: 'mouse', many: 'mice' }),
  holderName: () => 'cage', render() {},
};
require('../source/web/plan-allocation.js');
const P = globalThis.TallyPlanAllocation;

const plan = (extra, choice, answers) => Object.assign({ groups: ['Leaf', 'Pellet'], n: 6, flow: { choice: choice || null, answers: answers || {} } }, extra);
const project = a => ({ id: 'p' + Math.random(), name: 't', plan: { answers: a, sealed: false } });
const count = (list, key) => list.reduce((m, x) => ((m[x[key]] = (m[x[key]] || 0) + 1), m), {});
const ctx = { save() {} };
const walk = n => [n, ...(n.kids || []).flatMap(walk)];

test('methodFor: each design gets the method that matches it', () => {
  assert.equal(P.methodFor(plan()), 'blocked');
  assert.equal(P.methodFor(plan({}, { id: 'xover', period: true })), 'crossover');
  assert.equal(P.methodFor(plan({}, { id: 'crossover3', factors: 'one' })), 'crossover');
  assert.equal(P.methodFor(plan({}, { id: 'twoway', factors: 'two', f2: 'second' }, { q_second: { id: 'yes', text: 'Light' }, q_second_n: { v: '3' }, q_second_mix: { id: 'yes' } })), 'factorial');
  /* a second thing used in only some combinations is not a factorial */
  assert.equal(P.methodFor(plan({}, { id: 'anova', factors: 'one' }, { q_second: { id: 'yes', text: 'Light' }, q_second_n: { v: '2' }, q_second_mix: { id: 'no' } })), 'blocked');
  assert.equal(P.methodFor(plan({}, null, { s_runs: { id: 'more', text: '3' } })), 'rcbd');
  /* two things that vary, each with as many levels as there are groups, and k x k units: a Latin square */
  assert.equal(P.methodFor(plan({ n: 2 }, null, { s_runs: { id: 'more', text: '2' }, s_batch: { id: 'more' } })), 'latin_square');
  assert.equal(P.methodFor(plan({ sex: 'both' })), 'stratified');
});

test('the method list names the design\'s method and the section starts on it; the user can still choose another', () => {
  const a = plan({}, { id: 'xover', period: true });
  const s = P.section(project(a), ctx, null);
  const select = walk(s).find(n => n.tag === 'select');
  assert.equal(select.value, 'crossover');
  const opts = select.kids.map(o => o.attrs.value);
  assert.ok(opts.includes('crossover') && opts.includes('blocked') && opts.includes('simple'), opts.join());
  assert.match(select.kids.find(o => o.attrs.value === 'crossover').attrs.text, /every treatment, in balanced orders/);   /* L1e U2: plain words, not "Crossover" */
});

test('crossover: AB and BA, equal numbers in each order', async () => {
  const p = project(plan({}, { id: 'xover', period: true }));
  const r = await P.make(p, ctx, { method: 'crossover', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.method, 'crossover');
  assert.deepEqual(al.groups.slice().sort(), ['Leaf > Pellet', 'Pellet > Leaf']);
  assert.equal(al.list.length, 12);
  assert.deepEqual(Object.values(count(al.list.map(x => ({ g: groupOf().get(x.id) })), 'g')), [6, 6]);
  assert.ok(P.sealItems(p.plan.answers)[0][1].includes('balanced orders'));   /* L1e U2: plain words, not "crossover" */
});

test('crossover with three conditions: Williams sequences, balanced for period', async () => {
  const p = project(plan({ groups: ['A', 'B', 'C'], n: 4 }, { id: 'crossover3', period: true }));
  const r = await P.make(p, ctx, { method: 'crossover', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.groups.length, 6);
  for (let t = 0; t < 3; t++) { const firsts = count(al.groups.map(g => ({ g: g.split(' > ')[t] })), 'g'); assert.deepEqual(Object.values(firsts), [2, 2, 2]); }
});

test('factorial: every combination is a group with equal numbers', async () => {
  const p = project(plan({ n: 8 }, { id: 'twoway', factors: 'two', f2: 'second' }, { q_second: { id: 'yes', text: 'Light' }, q_second_n: { v: '2' }, q_second_mix: { id: 'yes' } }));
  const r = await P.make(p, ctx, { method: 'factorial', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.method, 'factorial');
  assert.deepEqual(al.groups.slice().sort(), ['Leaf, Light 1', 'Leaf, Light 2', 'Pellet, Light 1', 'Pellet, Light 2']);
  assert.equal(al.list.length, 16);
  assert.deepEqual(Object.values(count(al.list.map(x => ({ g: groupOf().get(x.id) })), 'g')), [4, 4, 4, 4]);
});

test('complete blocks: every run holds every group equally; no unit lost or repeated', async () => {
  const p = project(plan({}, null, { s_runs: { id: 'more', text: '3' } }));
  const r = await P.make(p, ctx, { method: 'rcbd', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.method, 'rcbd');
  assert.deepEqual(Object.values(count(al.list, 'place')), [4, 4, 4]);
  assert.equal(new Set(al.list.map(x => x.id)).size, 12);
  const g = groupOf();
  for (const run of new Set(al.list.map(x => x.place))) assert.deepEqual(Object.values(count(al.list.filter(x => x.place === run).map(x => ({ g: g.get(x.id) })), 'g')), [2, 2]);
});

test('Latin square: every group once in each row and each column', async () => {
  const p = project(plan({ n: 2 }, null, { s_runs: { id: 'more', text: '2' }, s_batch: { id: 'more' } }));
  const r = await P.make(p, ctx, { method: 'latin_square', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.method, 'latin_square');
  assert.equal(al.list.length, 4);
  assert.ok(al.list.every(x => x.row != null && x.col != null));
  const g = groupOf();
  for (const k of ['row', 'col']) for (const v of [0, 1]) assert.equal(new Set(al.list.filter(x => x[k] === v).map(x => g.get(x.id))).size, 2);
});

test('stratified: the units carry their sex and the method is recorded', async () => {
  const p = project(plan({ sex: 'both', n: 8 }));
  const r = await P.make(p, ctx, { method: 'stratified', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.method, 'stratified');
  assert.deepEqual(count(al.list, 'stratum'), { female: 8, male: 8 });
  const g = groupOf();
  for (const sx of ['female', 'male']) assert.deepEqual(Object.values(count(al.list.filter(x => x.stratum === sx).map(x => ({ g: g.get(x.id) })), 'g')), [4, 4]);
});

/* ---- L1d (10 Dec 2026): crossover unit count, sex counts, controls that do nothing, the recommended mark ---- */
const ids = al => al.list.map(x => x.id);
test('crossover sized by the routing (n per order, N in all): N units, equal in each of the six orders', async () => {
  /* plan-routing.js stores a crossover as perGroupFinal = n per sequence, totalFinal = N subjects; three treatments give 6 Williams orders */
  const sizing = { design: 'crossover', unit: 'subjects', perGroup: 4, total: 24, perGroupFinal: 4, totalFinal: 24 };
  const p = project(plan({ groups: ['A', 'B', 'C'], n: 4, sizing, sizeDesign: 'crossover', sizeTotal: '24' }, { id: 'crossover3', period: true }));
  const r = await P.make(p, ctx, { method: 'crossover', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.list.length, 24);
  assert.equal(new Set(ids(al)).size, 24);
  assert.deepEqual(Object.values(count(al.list.map(x => ({ g: groupOf().get(x.id) })), 'g')), [4, 4, 4, 4, 4, 4]);
});

test('crossover sized as one total (perGroupFinal = totalFinal): that total, not n x k', async () => {
  /* plan-seal.js stores groupsN = 1 for a crossover, so perGroupFinal = totalFinal = the paired n */
  const sizing = { design: 'crossover', unit: 'subjects', perGroup: 12, total: 12, perGroupFinal: 12, totalFinal: 12 };
  const p = project(plan({ n: 12, sizing, sizeDesign: 'crossover', sizeTotal: '12' }, { id: 'xover', period: true }));
  const r = await P.make(p, ctx, { method: 'crossover', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.equal(al.list.length, 12);
  assert.deepEqual(Object.values(count(al.list.map(x => ({ g: groupOf().get(x.id) })), 'g')), [6, 6]);
});

test('crossover: a total that does not split equally is rounded up to the next equal split, and says so', async () => {
  const sizing = { design: 'crossover', perGroupFinal: 11, totalFinal: 11 };
  const p = project(plan({ n: 11, sizing }, { id: 'xover', period: true }));
  const r = await P.make(p, ctx, { method: 'crossover', order: 'balanced' });
  assert.ok(!r.error, r.error);
  assert.equal(p.plan.answers.allocation.list.length, 12);
  assert.ok(r.warnings.some(w => /11/.test(w) && /12/.test(w)), r.warnings.join('|'));
});

test('stratified: the counts of each sex from the flow are used', async () => {
  const p = project(plan({ sex: 'both', n: 8 }, null, { o_about: { n: '16', nf: '6', nm: '10' } }));
  const r = await P.make(p, ctx, { method: 'stratified', order: 'balanced' });
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  assert.deepEqual(count(al.list, 'stratum'), { female: 6, male: 10 });
  assert.ok(!al.sexHalf);
});

test('stratified without counts: half and half, and the summary says so', async () => {
  const p = project(plan({ sex: 'both', n: 8 }));
  await P.make(p, ctx, { method: 'stratified', order: 'balanced' });
  assert.equal(p.plan.answers.allocation.sexHalf, true);
  const s = P.section(p, ctx, null);
  const sum = walk(s).find(n => n.attrs && n.attrs.class === 'alsum');
  assert.match(sum.textContent, /half female, half male/);
});

const control = (s, text) => walk(s).find(n => n.tag === 'label' && walk(n).some(k => k.textContent && k.textContent.startsWith(text)));
test('Group sizes and Mix the set sizes are hidden for methods that do not use them, and shown again', () => {
  const s = P.section(project(plan({}, { id: 'xover', period: true })), ctx, null);
  const select = walk(s).find(n => n.tag === 'select');
  for (const t of ['Group sizes', 'Mix the set sizes']) assert.equal(control(s, t).hidden, true, t);
  for (const m of ['blocked', 'simple']) {
    select.value = m; select.on.change();
    for (const t of ['Group sizes', 'Mix the set sizes']) assert.equal(control(s, t).hidden, false, `${t} ${m}`);
  }
  select.value = 'crossover'; select.on.change();
  assert.equal(control(s, 'Group sizes').hidden, true);
  for (const [choice, ans, m] of [[{ id: 'twoway', factors: 'two' }, { q_second: { id: 'yes', text: 'Light' }, q_second_mix: { id: 'yes' } }, 'factorial'],
    [null, { s_runs: { id: 'more', text: '3' } }, 'rcbd'], [null, { s_runs: { id: 'more', text: '2' }, s_batch: { id: 'more' } }, 'latin_square']]) {
    const t = P.section(project(plan(m === 'latin_square' ? { n: 2 } : {}, choice, ans)), ctx, null);
    assert.equal(walk(t).find(n => n.tag === 'select').value, m);
    for (const x of ['Group sizes', 'Mix the set sizes']) assert.equal(control(t, x).hidden, true, `${x} ${m}`);
  }
  const b = P.section(project(plan()), ctx, null);
  for (const t of ['Group sizes', 'Mix the set sizes']) assert.equal(control(b, t).hidden, false, t);
});

/* ---- L1e (10 Dec 2026): checkpoint A review S2, U2, U3 ---- */
const texts = s => walk(s).map(n => [n.textContent, n.attrs && n.attrs.text, n.attrs && n.attrs['aria-label']].filter(Boolean).join(' ')).join('\n');
test('L1e S2: plurals are whole words, never word + s ("batchs")', async () => {
  const p = project(plan({ n: 2 }, null, { s_batch: { id: 'more' } }));
  const r = await P.make(p, ctx, { method: 'rcbd', order: 'balanced', levels: 5 });
  assert.ok(!r.error, r.error);
  assert.ok(r.warnings.some(w => /Only 2 batches can each hold every group/.test(w)), r.warnings.join('|'));
  const s = P.section(project(plan({}, null, { s_batch: { id: 'more' } })), ctx, null);
  assert.match(texts(s), /How many batches/);
  assert.doesNotMatch(texts(s), /batchs|dayss|runss/);
  const r2 = await P.make(project(plan({ n: 2 }, null, { s_runs: { id: 'more', text: '5' } })), ctx, { method: 'blocked', order: 'balanced' });
  assert.ok(!r2.error, r2.error);
  assert.ok(r2.warnings.some(w => /Only 2 runs can/.test(w)), r2.warnings.join('|'));
});

test('L1e U2: a crossover says orders and how many treatments, never groups, on the screen and on the seal', async () => {
  const sizing = { design: 'crossover', unit: 'subjects', perGroup: 3, total: 18, perGroupFinal: 3, totalFinal: 18 };
  const p = project(plan({ groups: ['Leaf', 'Blend', 'Pellet'], n: 3, sizing, sizeDesign: 'crossover', sizeTotal: '18' }, { id: 'crossover3', period: true }));
  await P.make(p, ctx, { method: 'crossover', order: 'balanced' });
  const sum = walk(P.section(p, ctx, null)).find(n => n.attrs && n.attrs.class === 'alsum').textContent;
  assert.equal(sum, '18, each given all 3 treatments in 6 balanced orders.');
  const seal = P.sealItems(p.plan.answers)[0][1];
  assert.match(seal, /^18, each given all 3 treatments in 6 balanced orders, list fingerprint [0-9a-f]{12}$/);
  assert.doesNotMatch(sum + seal, /groups/);
});

test('L1e U2, U3: methods in plain words, an (i) on Method, Measure and Key, no repeated sentence, no grey help', async () => {
  const p = project(plan());
  const s0 = P.section(p, ctx, null), t0 = texts(s0);
  const opts = walk(s0).find(n => n.tag === 'select').kids.map(o => o.attrs.text);
  assert.deepEqual(opts, ['Equal numbers in every small set (recommended)', 'Fixed group sizes, fully random order']);
  const xo = walk(P.section(project(plan({}, { id: 'xover', period: true })), ctx, null)).find(n => n.tag === 'select').kids.map(o => o.attrs.text);
  assert.equal(xo[0], 'Each one gets every treatment, in balanced orders (recommended)');
  assert.doesNotMatch(t0, /The plan will hold|1:1 is equal groups|The units are spread|Blocked:|Random allocation rule|Crossover in|makes the next group harder/);
  assert.equal(walk(s0).filter(n => n.attrs && n.attrs.class === 'alhelp').length, 0);
  assert.equal(walk(s0).find(n => n.attrs && /alratio/.test(n.attrs.class || '')).attrs.placeholder, '1:1');
  for (const t of ['Method', 'Measure in order']) assert.ok(walk(s0).some(n => n.tag === 'button' && n.attrs['aria-label'] === `About ${t}`), t);
  await P.make(p, ctx, { method: 'blocked', order: 'balanced' });
  const s1 = P.section(p, ctx, null), t1 = texts(s1);
  assert.ok(!walk(s1).some(n => n.tag === 'button' && n.attrs['aria-label'] === 'About Key'), 'L1h: the Key box says its one sentence itself, no (i)');
  assert.match(t1, /Download spreadsheet \(CSV\)/); assert.doesNotMatch(t1, /Download CSV/);
  assert.ok(walk(s1).filter(n => n.attrs && n.attrs.text === 'Download spreadsheet (CSV)').every(n => n.attrs.class === 'btn'));
  /* the Key box: what each file is, kept private, two copies; said once */
  const key = walk(s1).find(n => n.attrs && /alkey/.test(n.attrs.class || ''));
  const paras = walk(key).filter(n => n.tag === 'p' && !/alkeystate/.test(n.attrs.class || ''));
  assert.equal(paras.length, 1);
  assert.doesNotMatch(texts(key), /Anyone who has it/);
  assert.equal(P.sealShort(p.plan.answers), 'Save the Key first.');
  p.plan.answers.allocation.keySaved = true;
  assert.equal(P.sealShort(p.plan.answers), '');
});

/* ---- L1g (10 Dec 2026): saved layout, every holder gets a cell and each place holds every group where it can ---- */
globalThis.OscailLayoutGrid = require('../../shared/layout-grid/layout-grid.js');
const layoutRun = async (n, rows, cols, layers, groups, wantError) => {
  const p = project(plan({ n, groups }, null, {}));
  p.plan.layoutShape = { layers, rows, cols, rowStyle: 'letters', layerPrefix: 'Shelf' };
  const r = await P.make(p, ctx, { method: 'blocked', order: 'balanced', useLayout: true });
  if (wantError) return { r, text: r.error || '' };
  if (wantError) return { r, text: r.error || '' };
  assert.ok(!r.error, r.error);
  const al = p.plan.answers.allocation;
  return { r, al, shape: al.layoutShape, cells: Object.values(al.list).length, text: r.warnings.join('|') };
};
test('L1g: 2 cells per place, 6 holders, 2 groups: every holder is placed, 3 places', async () => {
  const x = await layoutRun(3, 1, 2, 1, ['A', 'B']);
  assert.equal(x.shape.layers, 3);
  assert.equal(x.al.list.length, 6);
  assert.ok(!/instead of|so that each|Not every/.test(x.text), x.text);
});
test('L1g: 2 cells per place, 6 holders, 3 groups: cannot both hold, said plainly, no false claim', async () => {
  const x = await layoutRun(2, 1, 2, 1, ['A', 'B', 'C'], true);
  assert.ok(x.r.error, 'the allocator refuses');
  assert.match(x.text, /must hold at least one of every group/);
  assert.doesNotMatch(x.text, /can each hold every group/);
});
test('L1g: 3 shelves saved, 6 holders, 3 groups: 2 used, plural note', async () => {
  const x = await layoutRun(2, 3, 3, 3, ['A', 'B', 'C']);
  assert.equal(x.shape.layers, 2);
  assert.match(x.text, /2 of the 3 saved are used, so that each shelf holds every group/);
});
test('L1g: more groups than a place can hold: said plainly', async () => {
  const x = await layoutRun(1, 1, 2, 1, ['A', 'B', 'C', 'D', 'E', 'F'], true);
  assert.match(x.text, /must hold at least one of every group/);
});
