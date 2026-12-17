// Security C (19 November 2026): names, answers and pasted values a user types, fed as hostile keys and shapes through
// every lookup keyed by user text and every entry point that takes user input. Run from tally/:
//   node --test tools/session-tester/test/security-c.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, CASES } from './load.mjs';
const { C, D, A, P, N, O } = load();
const root = resolve(import.meta.dirname, '..'), read = f => readFileSync(resolve(root, f), 'utf8');
const PROTO = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', 'isPrototypeOf'];
const NAMES = PROTO.concat(['', 'x'.repeat(5000), '‮\u0000ab\u0007‏', '1', '0', 'NaN', 'Infinity', '-1e400']);

// The result of an analysis with the side names put back to plain ones: keys renamed, numbers only.
const sig = (r, h, last) => (r.ok ? JSON.stringify(r.lines.map(l => l[1]), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a === h ? last : a, b]).sort()) : v)) : 'refused');

test('every analysis gives the same numbers whatever the last side is called', () => {
  for (const c of CASES) {
    const ch = C.choose(c.facts), last = c.spec.sides.at(-1), want = sig(A.run(D.make(c.spec), c.spec.sides, ch, c.f2), null, last);
    for (const h of NAMES) {
      const sides = c.spec.sides.slice(0, -1).concat(h);
      if (new Set(sides).size < sides.length) continue;
      assert.equal(sig(A.run(D.make({ ...c.spec, sides }), sides, ch, c.f2), h, last), want, `${c.name}, side ${JSON.stringify(h.slice(0, 20))}`);
    }
  }
});

test('several results in turn: a side typed as __proto__ keeps its columns (dummy.js, finding 1)', () => {
  const outcomes = [{ col: 'r1', kind: 'number', typical: 10, sd: 2 }, { col: 'r2', kind: 'number', typical: 10, sd: 2 }];
  const make = s => D.makeSeveral({ kind: 'number', cross: true, sides: ['A', s], effects: [0, 0], sizes: [6], typical: 10, sd: 2, seed: 9, rOut: 0.5, rho: 0.5, outcomes });
  const plain = make('B');
  for (const s of PROTO.concat(['1', '0'])) {
    const d = make(s);
    assert.deepEqual(d.columns, plain.columns.map(c => c.replace(/ B$/, ' ' + s)), s);
    assert.deepEqual(d.rows, plain.rows.map(r => r.map(x => (x === 'B' ? s : x))), s);
    d.results.forEach((r, j) => { assert.ok(Object.prototype.hasOwnProperty.call(r.columns, s), s); assert.equal(r.columns[s], `r${j + 1} ${s}`); });
  }
});

test('numbers: a pack or kind named like a built-in takes the general fallback (numbers.js, findings 2 and 3)', () => {
  const general = N.defaults('nosuchpack', 'x');
  for (const p of PROTO) { assert.deepEqual(N.defaults(p, 'x'), general, p); assert.deepEqual(N.defaults('sports', p), general, 'sports.' + p); }
  assert.equal(N.defaults('education', 'x').icc, 0.25);
  for (const k of PROTO.concat([null, 5, {}])) { const r = N.resolve(k, { typical: '5' }); assert.equal(r.kind, 'number', String(k)); assert.equal(r.used.typical, 5); }
});

test('numbers: a box holding a list or a block is refused in words, never read as a number (finding 4)', () => {
  for (const v of [[5], ['1', '2'], { a: 1 }, true, NaN, Infinity, '1e400', 'Infinity', '0x10', '1,2,3']) {
    const r = N.read(v); assert.ok(r.bad && /^is /.test(r.bad), JSON.stringify(v));
  }
  const j = v => JSON.stringify(v);
  assert.equal(j(N.read(' 12,5 ')), j({ v: 12.5 })); assert.equal(j(N.read(3)), j({ v: 3 })); assert.equal(j(N.read(null)), j({ v: null }));
  assert.equal(j(N.resolve('number', { typical: [7] }).problems), j(['The typical value is not a number.']));
});

test('typed shares, file names and fenced text take any shape without throwing', () => {
  for (const v of [{}, [3, 1], 5, null, undefined, NaN, '3:1'.repeat(30), '‮3:1', 'toString', '__proto__']) { const r = O.parseShare(v); assert.equal(typeof r.ok, 'boolean'); if (!r.ok) assert.match(r.why, /\.$/); }
  for (const v of NAMES.concat([null, {}, 5])) { const s = P.safeCode(v); assert.match(s, /^[A-Za-z0-9_-]{1,40}$/, JSON.stringify(String(v).slice(0, 20))); }
  for (const v of NAMES) assert.equal(typeof P.data(v), 'string');
});

// session.js as the page runs it, with a fake localStorage.
function boot() {
  const win = { TRIAL_QUESTIONS: JSON.parse(read('questions.json')), TRIAL_PACKS: { builtin: { id: 'builtin' } } };
  vm.runInNewContext(read('session.js'), { window: win, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
  return win.TrialSession;
}
const S = boot(), base = JSON.parse(read('examples/three-screens.json'));
const withPack = x => JSON.stringify({ ...base, packs: [{ id: 'x', name: 'X', words: {}, features: {}, ...x }] });
const edit = f => { const b = JSON.parse(JSON.stringify(base)); f(b); return JSON.stringify(b); };

test('session file: a key or id named like a built-in is refused in words (session.js, findings 5 to 7)', () => {
  assert.ok(S.check(JSON.stringify(base)).ok);
  const files = [];
  for (const p of ['toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'toLocaleString', '__defineGetter__']) {
    files.push([`pack field ${p}`, withPack({ [p]: 'x' })], [`pack id ${p}`, withPack({ id: p })], [`word ${p}`, withPack({ words: { [p]: 'x' } })],
      [`feature ${p}`, withPack({ features: { [p]: true } })], [`measure id ${p}`, withPack({ measures: [{ id: p, label: 'W', kind: 'number' }] })],
      [`override ${p}`, withPack({ overrides: { [p]: {} } })], [`setting ${p}`, JSON.stringify({ ...base, settings: { [p]: 'x' } })],
      [`unit name ${p}`, JSON.stringify({ ...base, unit_names: { [p]: 'x' } })],
      [`screen id ${p}`, edit(b => { b.screens[1].id = p; })],
      [`section id ${p}`, edit(b => { const s0 = b.sections[0].id; b.sections[0].id = p; b.screens.forEach(q => { if (q.section === s0) q.section = p; }); })],
      [`option id ${p}`, edit(b => { b.screens.find(q => Array.isArray(q.options)).options[0].id = p; })]);
  }
  for (const [what, text] of files) {
    const r = S.check(text); assert.equal(r.ok, false, what);
    assert.ok(r.problems.length && r.problems.every(x => typeof x === 'string' && x.length < 400), what);
  }
  assert.match(S.check(withPack({ toString: 'x' })).problems[0], /not allowed \("toString"\)/);
});

test('saved run: marks, visit counts and ratings of the wrong shape, and built-in names, are dropped (finding 8)', () => {
  const fresh = { visits: [], answers: {}, notes: {}, rec: {}, visitN: {}, sus: {} };
  const r = S.cleanState({ visits: [], answers: { toString: 'x', valueOf: { id: 'a' }, q1: { id: 'a' } }, notes: { hasOwnProperty: 'n', q1: 'ok' }, rec: { q1: true, q2: 'yes', toString: true }, visitN: { q1: 2, q2: 'z', q3: -1, q4: 1.5 }, sus: { 1: 5, 2: 'bad', 3: 9, 4: 0 } }, fresh);
  assert.deepEqual(JSON.parse(JSON.stringify(r.answers)), { q1: { id: 'a' } });
  assert.deepEqual(JSON.parse(JSON.stringify(r.notes)), { q1: 'ok' });
  assert.deepEqual(JSON.parse(JSON.stringify(r.rec)), { q1: true });
  assert.deepEqual(JSON.parse(JSON.stringify(r.visitN)), { q1: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(r.sus)), { 1: 5 });
});

test('the engine reads own answers and own typed units only (engine.js, findings 9 and 10)', () => {
  const src = read('engine.js');
  assert.match(src, /const A = id => \(hasKey\(st\.answers, id\) \? st\.answers\[id\] : undefined\)/);
  assert.match(src, /const set = Object\.create\(null\); \/\/ keyed by measure id/);
  // round 2 (security review): a unit or id from an answer, typed or saved, is looked up as an own entry only
  assert.doesNotMatch(src, /DAYS\[/); for (const bad of ["weekly: 7 }[w]", "logged: 1 }[w]", "}[we.id]", "({ plan: 'all' })["]) assert.ok(!src.includes(bad), bad);
  assert.equal((src.match(/pick\(DAYS, le\.unit\)/g) || []).length, 4);
});

test('saved run: a screen visit with counts of the wrong shape is dropped', () => {
  const fresh = { visits: [], answers: {}, notes: {}, rec: {}, visitN: {}, sus: {} };
  const cur = { screen: 'q1', start: 1, last: 2, active: 0, idle: 0, back: 0, next: 0, anyway: 0, rage: 0, vals: [], rageOn: [], unclear: [], confusing: [] };
  assert.ok(S.cleanState({ visits: [], cur }, fresh).cur);
  for (const k of ['back', 'next', 'anyway', 'rage']) assert.equal(S.cleanState({ visits: [], cur: { ...cur, [k]: {} } }, fresh).cur, undefined, k);
});
