// tools/stats-status.mjs (job A, 30 Nov 2026): the status read from the code, and docs/STATS-LIST.md checked against it.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { status, rowMap, rowCheck, listRows, parseRows, check, summaryCounts, moduleProblem } from './stats-status.mjs';

const s = await status();

test('the script runs and finds the ids the questions choose and the result families show', () => {
  const out = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('./stats-status.mjs', import.meta.url)), '--json'], { encoding: 'utf8' }));
  assert.ok(out.counts.chosen >= 32, 'only ' + out.counts.chosen + ' BUILT ids');
  assert.ok(out.counts.screen >= 4, 'only ' + out.counts.screen + ' family ids');
  for (const id of ['welch', 'mannwhitney', 'welchanova', 'kruskal']) assert.ok(s.screen.has(id) && s.chosen.has(id), id);
  assert.equal(out.counts.chosen, s.chosen.size);
  assert.equal(out.counts.screen, s.screen.size);
});

test('every id the questions can choose, and every id a result screen shows, is registered in the engine', () => {
  for (const id of s.chosen) assert.ok(s.engine.has(id), `${id} is in BUILT but not in engine/results/index.mjs`);
  for (const id of s.screen) assert.ok(s.engine.has(id), `${id} has a result screen but is not in engine/results/index.mjs`);
});

test('STATS-LIST: no row says "not done" when an id mapped to it is registered in the engine', () => {
  const rows = listRows();
  assert.equal(rows.length, 469, 'STATS-LIST rows');
  assert.ok(rowMap(s.engine).size >= 40, 'too few catalogue rows mapped to ids');
  const stale = rowCheck(s.engine).filter(r => r.state === 'not done');
  assert.deepEqual(stale.map(r => `${r.row} ${r.name}: ${r.ids.join(', ')} (${r.sources.join(', ')})`), [],
    'rows to update in docs/STATS-LIST.md (node tally/tools/stats-status.mjs --rows)');
});

// --check, on small fixtures (not the real file)
const head = (d, p, n, nc, t) => `| state | rows |\n|---|---|\n| done | ${d} |\n| partly | ${p} |\n| not done | ${n} |\n| not checked | ${nc} |\n| total | ${t} |\n\n`;
const fix = (rows, h = head(1, 0, 1, 0, 2)) => h + '| id | statistic | state | proof | ids |\n|---|---|---|---|---|\n' + rows.join('\n') + '\n';
const ctx = (text, o = {}) => ({ text, registered: new Set(['alpha', 'beta', 'al']), aliases: { al: 'alpha' }, meta: ['alpha', 'beta'], named: () => false, noRow: [], ...o });
const good = fix(['| 1.1 | A | done | t.test.mjs | `alpha` |', '| 1.2 | B | not done |  | `beta` |']);

test('check: a clean fixture passes; rows parse with and without an ids column', () => {
  assert.deepEqual(check(ctx(good)).errors, []);
  assert.deepEqual(parseRows('| 1.1 | A | done | p | `x`, `y` |\n| 1.2 | B | partly | q |\n| 1.3 | C | not done |  |  |\n').map(r => r.ids), [['x', 'y'], [], []]);
  assert.deepEqual(summaryCounts(head(3, 2, 1, 0, 6)), { done: 3, partly: 2, 'not done': 1, 'not checked': 0, total: 6 });
});
test('check (a): a row citing an id that is not registered fails', () => {
  const r = check(ctx(fix(['| 1.1 | A | done | t | `nope` |', '| 1.2 | B | not done |  |  |'])));
  assert.equal(r.errors.length, 1); assert.match(r.errors[0], /1\.1.*nope.*not registered/);
});
test('check (b): done with no ids is a warning, an error under strict; not done with a registered, tested id fails', () => {
  const t = fix(['| 1.1 | A | done | t |  |', '| 1.2 | B | not done |  |  |']);
  const r = check(ctx(t));
  assert.deepEqual(r.errors, []); assert.ok(r.warnings.some(w => /1 rows say done but name no ids/.test(w)));
  assert.ok(check(ctx(t), true).errors.some(e => /1\.1.*done but names no ids/.test(e)));
  const stale = check(ctx(fix(['| 1.1 | A | done | t | `alpha` |', '| 1.2 | B | not done |  | `beta` |']), { named: id => id === 'beta' }));
  assert.equal(stale.errors.length, 1); assert.match(stale.errors[0], /1\.2.*not done.*beta/);
  assert.deepEqual(check(ctx(good)).errors, [], 'an id no test names does not make a not-done row stale');
});
test('check (c): summary counts that differ from the rows fail', () => {
  const r = check(ctx(fix(['| 1.1 | A | done | t | `alpha` |', '| 1.2 | B | not done |  |  |'], head(2, 0, 1, 0, 3))));
  assert.ok(r.errors.some(e => /done = 2, the rows give 1/.test(e)) && r.errors.some(e => /total = 3, the rows give 2/.test(e)));
  assert.equal(r.errors.length, 2);
});
test('check (d): a registered id no row cites is a warning, an error under strict, excused by the no-row list; an alias cites its id', () => {
  const t = fix(['| 1.1 | A | done | t | `al` |', '| 1.2 | B | not done |  |  |']);
  const r = check(ctx(t));
  assert.deepEqual(r.errors, []); assert.deepEqual(r.orphans, ['beta']);
  assert.ok(r.warnings.some(w => /beta/.test(w)) && !r.warnings.some(w => /alpha/.test(w)));
  assert.ok(check(ctx(t), true).errors.some(e => /beta/.test(e)));
  assert.deepEqual(check(ctx(t, { noRow: [{ id: 'beta', reason: 'helper' }] }), true).errors, []);
});

// module:<path> entries (engine-only code with a test, no front-door id)
const fsx = { exists: p => ['engine/lm', 'engine/none-tested'].includes(p), sources: p => (p === 'engine/lm' ? ['doe.mjs'] : ['lonely.mjs']), corpus: "import x from '../doe.mjs'" };
const modText = fix(['| 1.1 | A | done | t | `module:engine/lm` |', '| 1.2 | B | not done |  |  |']);

test('module: a module entry is kept apart from the ids and satisfies a done row', () => {
  const r = parseRows(modText)[0];
  assert.deepEqual(r.ids, []);
  assert.deepEqual(r.modules, ['engine/lm']);
  const c = check(ctx(modText, { moduleProblem: m => moduleProblem(m, fsx) }), true);
  assert.ok(!c.errors.some(e => /1\.1/.test(e)), 'done with a module is not "names no ids"');
});
test('module: a done row with neither an id nor a module is still the strict error', () => {
  const c = check(ctx(fix(['| 1.1 | A | done | t |  |', '| 1.2 | B | not done |  |  |'])), true);
  assert.ok(c.errors.some(e => /1\.1.*done but names no ids or module/.test(e)));
});
test('module: a path that does not exist, is outside engine/, or no test names fails', () => {
  assert.match(moduleProblem('engine/missing', fsx), /does not exist/);
  assert.match(moduleProblem('../secret', fsx), /under tally/);
  assert.match(moduleProblem('/etc/passwd', fsx), /under tally/);
  assert.match(moduleProblem('engine/../x', fsx), /under tally/);
  assert.match(moduleProblem('source/web', fsx), /does not exist/);
  assert.equal(moduleProblem('emmi/stats', { ...fsx, exists: () => true, sources: () => ['doe.mjs'] }), '', 'a path outside engine is allowed when it exists and a test names it');
  assert.match(moduleProblem('engine/none-tested', fsx), /no test file names/);
  assert.equal(moduleProblem('engine/lm', fsx), '');
  const bad = fix(['| 1.1 | A | done | t | `module:engine/missing` |', '| 1.2 | B | not done |  |  |']);
  assert.ok(check(ctx(bad, { moduleProblem: m => moduleProblem(m, fsx) })).errors.some(e => /1\.1.*module:engine\/missing.*does not exist/.test(e)));
});
test('module: an entry is never counted as a registered id (no orphan cover, no row map, no unregistered-id error)', () => {
  const t = fix(['| 1.1 | A | done | t | `module:engine/lm`, `alpha` |', '| 1.2 | B | not done |  |  |']);
  const c = check(ctx(t, { moduleProblem: () => '' }), true);
  assert.ok(!c.errors.some(e => /module:engine\/lm.*not registered/.test(e)));
  assert.ok(c.errors.some(e => /beta/.test(e)), 'beta is still uncited');
  assert.ok(!rowMap(s.engine).has('module:engine/lm') && !s.engine.has('module:engine/lm'));
});
