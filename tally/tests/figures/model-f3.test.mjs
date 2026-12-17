// Figures block F3 task 3, part A: the figure record accepts what F3 tasks 1 and 2 draw (style.interval { shape, place },
// options average, intervals and spread), checked as untrusted input: unknown values refused with a code.
// Run from tally/:  npm test
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { tally, src, FILES, fixtureFigure, DATA } from './load.mjs';

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...FILES, 'graphs.js', 'graphs-more.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures, G = F.graphs, M = F.model;
const clone = o => JSON.parse(JSON.stringify(o));
const codes = r => (r.ok ? [] : clone(r.errors).map(e => `${e.path}:${e.code}`));

test('the record lists match what the drawing code accepts', () => {
  assert.deepEqual([...M.INTERVAL.shape], [...G.SHAPES]);
  assert.deepEqual([...M.INTERVAL.place], [...G.PLACES]);
});

test('style.interval: every shape and place is kept, and the kept record draws', () => {
  for (const place of M.INTERVAL.place) for (const shape of [null, ...M.INTERVAL.shape]) {
    const f = clone(fixtureFigure(F)); f.style.interval = { shape, place };
    const r = M.validateFigure(f);
    assert.ok(r.ok, `${shape} ${place}: ${codes(r)}`);
    assert.deepEqual(clone(r.value.style.interval), { shape, place });
    const d = G.dots(r.value, DATA);
    assert.ok(d.ok, `${shape} ${place}: ${d.reason}`);
  }
});

test('style.interval absent: the record is as before (no field added) and draws as task 1 did', () => {
  const r = M.validateFigure(clone(fixtureFigure(F)));
  assert.ok(r.ok);
  assert.ok(!('interval' in r.value.style));
  assert.equal(G.dots(r.value, DATA).svg, G.dots(fixtureFigure(F), DATA).svg);
});

test('style.interval: unknown values, wrong types and extra fields are refused with a code', () => {
  const cases = [
    [{ shape: 'star', place: 'beside' }, 'figure.style.interval.shape:bad-value'],
    [{ shape: null, place: 'under' }, 'figure.style.interval.place:bad-value'],
    [{ shape: null, place: null }, 'figure.style.interval.place:bad-value'],
    [{ shape: 'caps' }, 'figure.style.interval.place:missing'],
    [{ shape: 'caps', place: 'over', colour: 'red' }, 'figure.style.interval.colour:unknown-field'],
    [{ shape: '__proto__', place: 'over' }, 'figure.style.interval.shape:bad-value'],
    [['caps', 'over'], 'figure.style.interval:not-an-object'],
    [null, 'figure.style.interval:not-an-object'],
    ['over', 'figure.style.interval:not-an-object'],
  ];
  for (const [iv, code] of cases) {
    const f = clone(fixtureFigure(F)); f.style.interval = iv;
    const r = M.validateFigure(f);
    assert.ok(!r.ok && codes(r).includes(code), `${JSON.stringify(iv)}: ${codes(r)}`);
  }
});

test('options average, intervals and spread: the drawn values pass, others are refused', () => {
  for (const [k, vals] of Object.entries(M.OPTION_VALUES)) for (const v of vals) {
    const f = clone(fixtureFigure(F)); f.options[k] = v;
    assert.ok(M.validateFigure(f).ok, `${k} ${v}`);
  }
  const bad = [['average', 'mode'], ['intervals', 'sem'], ['intervals', 'ci99'], ['spread', 'swarm'], ['spread', true], ['average', false]];
  for (const [k, v] of bad) {
    const f = clone(fixtureFigure(F)); f.options[k] = v;
    assert.deepEqual(codes(M.validateFigure(f)), [`figure.options.${k}:bad-value`], `${k} ${v}`);
  }
  // Options not yet drawn keep the general word check (no list is invented before their graph exists).
  const f = clone(fixtureFigure(F)); f.options.fit = 'smooth'; f.options.second = 'differences';
  assert.ok(M.validateFigure(f).ok);
});

test('a saved record with every new field survives toJSON and fromJSON unchanged, and hostile JSON is refused', () => {
  const f = clone(fixtureFigure(F));
  Object.assign(f.options, { average: 'median', intervals: 'quartiles', spread: 'columns' });
  f.style.interval = { shape: 'bracket', place: 'over' };
  f.data.by = 'sex';
  const r = M.fromJSON(M.toJSON(f), 'figure');
  assert.ok(r.ok, codes(r));
  assert.deepEqual(clone(r.value), f);
  const hostile = M.toJSON(f).replace('"place":"over"', '"place":"over","__proto__":{"polluted":1}');
  const h = M.fromJSON(hostile, 'figure');
  assert.ok(!h.ok && codes(h).includes('figure.style.interval.__proto__:unknown-field'), codes(h));
  assert.equal(({}).polluted, undefined);
});
