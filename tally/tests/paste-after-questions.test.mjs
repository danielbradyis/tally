// Paste after the plan's facts are known: pasting, confirming column names, choosing columns, then engineInto with
// a given facts object (as the Plan would hand it) and TallyHandover reach a clean handover. The Plan questions
// themselves are not loaded here; the facts are written by hand (review, 7 Dec 2026).
// Run from tally/: node --test tests/paste-after-questions.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = (f) => path.join(here, '..', 'source', 'web', f);

function makeEnv() {
  const store = new Map();
  const ctx = vm.createContext({
    console,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
  });
  ctx.globalThis = ctx;
  ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js', 'handover.js']) {
    vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

const { TallySheet: X, Grid: G, TallyPanel: P, TallyHandover: H } = makeEnv();
const C = P.columns;
const plain = (v) => JSON.parse(JSON.stringify(v));
const fresh = (cols = 4, rows = 20) => ({
  name: 'Trial',
  rows,
  cols: Array.from({ length: cols }, (_, j) => ({ name: `Column ${j + 1}`, cells: new Array(rows).fill('') })),
});
function bind(t) {
  const calls = { changed: 0, columns: 0 };
  G._bind({ table: () => t, setTable: (o) => { t = o; }, changed: () => calls.changed++, columnsChanged: () => calls.columns++, say: () => {} });
  G.reset();
  return { calls, t: () => t };
}

test('two-group sheet pasted after Plan questions reads the given plan facts and hands over cleanly', () => {
  const t = fresh();
  bind(t);
  assert.equal(P.card(t).id, 'P0');

  // Pre-existing Plan answers (answered before pasting data)
  const planFacts = {
    answers: {
      o_org: { id: 'mice' },
      o_given: 'Drug',
      o_kind: { id: 'number' },
      o_when: { id: 'end' },
      s_repeat_any: { id: 'no' },
    },
    groups: true,
    copy: false,
  };

  // User pastes a sheet with a title line above headers
  const tsv = [
    'Experiment 12: mouse tumour weights',
    'Mouse\tDrug\tWeight (g)',
    'M1\tControl\t1.12',
    'M2\tControl\t1.08',
    'M3\tControl\t1.21',
    'M4\tControl\t1.15',
    'M5\tDrug\t0.84',
    'M6\tDrug\t0.91',
    'M7\tDrug\t0.79',
    'M8\tDrug\t0.88',
  ].join('\n');

  G.paste(tsv);
  assert.equal(X.pending(t), true, 'pasted sheet waits for header confirmation');
  assert.equal(P.card(t).id, 'P2');
  assert.equal(X.namesRow(t), 1, 'title line above headers is suggested as left out');

  X.confirm(t);
  assert.equal(X.pending(t), false);
  assert.equal(P.card(t).id, 'P1');
  assert.deepEqual(plain(t.meta.above), [['Experiment 12: mouse tumour weights']]);

  // User picks measurement (Weight) and ID (Mouse); engineInto applies earlier Plan answers
  C.setRole(t, 2, 'measure');
  C.setRole(t, 0, 'id');
  const L = C.engineInto(t, planFacts);

  assert.equal(L.cols[2].role, 'measure');
  assert.equal(L.cols[2].sort, 'number', 'Plan o_kind preserved into measurement column');
  assert.equal(L.cols[1].role, 'given', 'group column matched from Plan o_given');
  assert.equal(L.sheet.readings, 'one', 'Plan s_repeat_any preserved');

  const rb = C.readback(t);
  assert.equal(rb.n, 8);
  assert.equal(rb.k, 8);
  assert.deepEqual(plain(rb.groups), [{ name: 'Control', count: 4 }, { name: 'Drug', count: 4 }]);
});

test('shared-holder sheet pasted after Plan questions reads o_reach = shared and counts holders as units', () => {
  const t = fresh();
  bind(t);

  const planFacts = {
    answers: {
      o_given: 'Diet',
      o_kind: { id: 'number' },
      o_reach: { id: 'shared' },
      s_repeat_any: { id: 'no' },
    },
    groups: true,
    copy: false,
  };

  const tsv = [
    'Mouse\tCage\tDiet\tWeight (g)',
    'M1\tC1\tA\t21.0',
    'M2\tC1\tA\t22.1',
    'M3\tC2\tA\t20.5',
    'M4\tC2\tA\t21.8',
    'M5\tC3\tB\t24.2',
    'M6\tC3\tB\t25.0',
    'M7\tC4\tB\t23.9',
    'M8\tC4\tB\t24.6',
  ].join('\n');

  G.paste(tsv);
  X.confirm(t);

  C.setRole(t, 3, 'measure');
  C.setRole(t, 0, 'id');
  C.ownHolder(t, 1);
  C.labelsOf(t).sheet.together = true;
  const L = C.engineInto(t, planFacts);

  assert.equal(L.sheet.reached, 'holder', 'Plan o_reach=shared sets reached=holder');
  assert.equal(L.cols[2].role, 'given', 'Diet column detected as group');
  const rb = C.readback(t);
  assert.equal(rb.n, 8, '8 mice total');
  assert.equal(rb.k, 4, '4 cages counted as experimental units');
  assert.equal(rb.shared, true);
});

test('long-format repeated-over-time sheet pasted after Plan questions detects Day as date, not group', () => {
  const t = fresh();
  bind(t);

  const planFacts = {
    answers: {
      o_given: 'Sex',
      o_kind: { id: 'number' },
      o_when: { id: 'daily' },
      s_repeat_any: { id: 'no' },
    },
    groups: true,
    copy: false,
  };

  const tsv = [
    'Larva\tSex\tDay\tWeight (mg)',
    'L1\tF\t1\t10.2',
    'L1\tF\t2\t14.5',
    'L2\tM\t1\t11.0',
    'L2\tM\t2\t15.1',
  ].join('\n');

  G.paste(tsv);
  X.confirm(t);
  C.setRole(t, 3, 'measure');
  C.setRole(t, 0, 'id');
  const L = C.engineInto(t, planFacts);

  assert.equal(L.cols[2].role, 'date', 'Day column assigned as date when Plan o_when=daily');
  assert.equal(L.cols[1].role, 'given', 'Sex column assigned as group');
  assert.equal(L.cols[3].sort, 'number');
});

test('undo and redo of a sheet pasted after Plan questions restores clean empty sheet and re-applies cleanly', () => {
  const t = fresh();
  const h = bind(t);
  G.paste('Mouse\tGroup\tWeight (g)\nM1\tA\t10.2\nM2\tB\t11.4');
  assert.equal(X.pending(h.t()), true);
  G.undo();
  assert.equal(X.pending(h.t()), false);
  assert.equal(P.card(h.t()).id, 'P0');
  G.redo();
  assert.equal(h.t().cols[2].name, 'Weight (g)');
  assert.equal(h.t().meta.cols[2].unit, 'g');
});
