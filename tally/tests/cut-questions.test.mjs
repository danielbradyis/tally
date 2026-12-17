// Job cut-questions (ROAD row 18, 1 Dec 2026). Daniel, 1 Dec: "several questions still need cutting, and group should read
// treatment group. Fine."; 28 Nov: "We'll say treatment group instead of just group."; 18 Nov: "Simulated data", never "made up".
// Pins: the cut question is gone and nothing points at it; the questions that name the treated groups say "treatment group";
// no question text and no user-visible line of the tester engine says "made up" or "made-up".
// Run from tally/: node --test tests/cut-questions.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const here = new URL('../', import.meta.url);
const Q = JSON.parse(readFileSync(new URL('tools/session-tester/questions.json', here), 'utf8'));
const byId = new Map(Q.screens.map(s => [s.id, s]));
const MADE_UP = /made[- ]?up|\bmakes? up\b|\bmaking up\b/i;

const strings = (v, out = []) => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach(x => strings(x, out)); else if (v && typeof v === 'object') Object.values(v).forEach(x => strings(x, out)); return out; };

test('the cut screens are gone', () => {
  for (const id of ['s_each']) assert.equal(byId.has(id), false, `${id} must stay cut`);
});

test('no screen waits on an answer from a screen that does not exist', () => {
  const dangling = [];
  const walk = (v, where) => {
    if (Array.isArray(v)) v.forEach(x => walk(x, where));
    else if (v && typeof v === 'object') {
      if (typeof v.a === 'string' && !byId.has(v.a)) dangling.push(`${where}: a=${v.a}`);
      Object.values(v).forEach(x => walk(x, where));
    }
  };
  Q.screens.forEach(s => walk(s, s.id));
  assert.deepEqual(dangling, []);
});

test('the questions about the treated groups say "treatment group"', () => {
  const need = [
    ['n_groups', 'Which treatment groups do you want to compare?'],
  ];
  for (const [id, text] of need) assert.ok(strings(byId.get(id)).includes(text) || strings(byId.get(id)).some(t => t.includes(text)), `${id}: ${text}`);
  const all = strings(Q.screens).join('\n');
  for (const t of ['rise or fall faster in some treatment groups?', 'change differently over time in some treatment groups?',
    'every treatment group is in every run', 'each person measures every treatment group',
    'know which treatment group each {holder} is in?', 'happen more often in some treatment groups?', 'be lost from some treatment groups?',
    'different treatment groups of {subjects} get different lots', 'different treatment groups of {subjects} got different lots']) assert.ok(all.includes(t), t);
  assert.ok(!all.includes('Which groups do you want to compare?'));
});

test('no question text says "made up" or "made-up"', () => {
  const hits = strings(Q.screens).filter(t => MADE_UP.test(t));
  assert.deepEqual(hits, []);
});

test('no line the user sees in the tester engine or the page says "made up" or "made-up" (comments excepted)', () => {
  const files = ['analyse.js', 'choice.js', 'conduct.js', 'dummy.js', 'engine.js', 'numbers.js', 'observed.js', 'power.js'].map(f => 'tools/session-tester/' + f).concat('source/web/stats.js');
  const hits = [];
  for (const f of files) readFileSync(new URL(f, here), 'utf8').split('\n').forEach((l, i) => {
    const st = l.trim();
    if (st.startsWith('//') || st.startsWith('/*') || st.startsWith('*')) return;
    const code = l.split(' // ')[0];
    if (MADE_UP.test(code)) hits.push(`${f}:${i + 1}`);
  });
  assert.deepEqual(hits, []);
});
