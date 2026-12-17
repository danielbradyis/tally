// Job last-routes (6 Dec 2026; Daniel 5 Dec: "the user cannot do all the work, end up there and be told 'cannot run it yet'"):
// the chooser's whole answer space, walked exhaustively. Every combination of the question flow's facts (the chooser grid of
// tools/session-tester/test/grid.mjs, plus the facts that reach the rare routes, as docs/jobs/dead-ends-2026-12-05/REACH.md
// listed them: holders in turn and their number, a named line with one or two controls, matched pairs) is given to
// TrialChoice.choose (tools/session-tester/choice.js, the chooser the app runs). For each test it reaches, the plan is built
// (source/web/plan.js, as the Plan page builds it); none may say "cannot run this test yet", and each id must have a family.
// Run from tally/: node --test tests/no-dead-ends.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { G, skip, facts } from '../tools/session-tester/test/grid.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
const FAMILIES = ['registry.js', ...fs.readdirSync(path.join(tally, 'source/web/families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'tools/session-tester/choice.js', ...FAMILIES, 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const P = ctx.TallyPlan, C = ctx.TrialChoice, Reg = ctx.TallyResultFamilies;
/* the choice as the question flow saves it for the Plan page and the hand-over: qflow.js chosen(), taken from its source text */
const QF = fs.readFileSync(path.join(tally, 'source/web/qflow.js'), 'utf8'), at = QF.indexOf('const chosen = ch => ({'), end = QF.indexOf('\n  });', at);
const chosen = vm.runInContext('(() => { const chosen = ' + QF.slice(at + 'const chosen = '.length, end + 5).replace(/;\s*$/, '') + '; return chosen; })()', ctx);   /* named, as several results call it for each result */

/* the rare routes on top of the grid: how many shared holders (in turn they need several in every order), a named line with 1 or 2 controls */
const HOLDERS = [{ shared: true, H: 20, perSide: 10, per: 4 }, { shared: true, H: 6, perSide: 3, per: 4 }, { shared: true, H: 12, perSide: 6, per: 5 }];
const LINES = [null, { count: 2, named: true, each: true, q: 'yes', names: ['mut', 'ctrlA'] }, { count: 3, named: true, each: true, q: 'yes', names: ['mut', 'ctrlA', 'ctrlB'] }];
const EXTRA = { holderSet: [0, 1, 2], named: [0, 1, 2] };
function* paths() {
  const keys = Object.keys(G);
  function* walk(i, a) {
    if (i < keys.length) { for (const v of G[keys[i]]) yield* walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (skip(a)) return;
    for (const hs of EXTRA.holderSet) for (const nl of EXTRA.named) {
      if (hs && a.unit !== 'shared') continue;
      if (nl && a.lineQ !== 'yes') continue;
      const f = facts(a);
      if (a.unit === 'shared') f.holders = Object.assign({}, HOLDERS[hs]);
      if (nl) f.lines = Object.assign({}, LINES[nl]);
      yield f;
    }
  }
  yield* walk(0, {});
}
const groupsOf = k => Array.from({ length: Math.max(2, k || 2) }, (_, i) => 'g' + (i + 1));

/* every path: the chooser's choice as the question flow saves it, and the plan the Plan page builds from it */
function walkAll() {
  let total = 0; const reached = new Map(), dead = new Map(), noFamily = new Set();
  for (const f of paths()) {
    total++;
    const ch = C.choose(f);
    if (!ch || !ch.id || ch.describe) continue;
    reached.set(ch.id, (reached.get(ch.id) || 0) + 1);
    if (!Reg.of(ch.id)) { noFamily.add(ch.id); continue; }
    const c = chosen(ch), r = P.analysis({ groups: groupsOf(ch.k), flow: { rows: { work: [], question: [], groups: [] }, choice: c } });
    if (!r || r.canRun === false || /cannot run this test yet/.test((r.lines || []).join(' | '))) {
      const key = c.id + (c.family ? ' [several results]' : '') + (c.summary ? ` [${c.summary}]` : '') + (c.blocks ? ' [allowing for]' : '') + (c.start ? ' [start]' : '') + (c.slope ? ' [rate]' : '') + (c.factors === 'two' ? ' [two questions]' : '');
      if (!dead.has(key)) dead.set(key, { n: 0, name: c.name, choice: c });
      dead.get(key).n++;
    }
  }
  return { total, reached, dead, noFamily };
}
const W = walkAll();
const ids = [...W.reached.keys()].sort();
console.log(`no-dead-ends: ${W.total} paths walked; ${ids.length} ids reached: ${ids.join(', ')}`);
console.log(`no-dead-ends: ${[...W.dead.values()].reduce((s, d) => s + d.n, 0)} paths end at "cannot run this test yet", in ${W.dead.size} kinds:\n` + [...W.dead].sort().map(([k, d]) => `  ${k}: ${d.n}`).join('\n'));

test('the whole grid is walked, and every id the chooser reaches has a family', () => {
  assert.ok(W.total > 90000, 'the whole grid was walked');
  assert.deepEqual([...W.noFamily], [], 'ids with no family');
});

/* the three routes of job last-routes, with the chooser's own names: every path to them runs (one result each, not several) */
test('last routes: crossover3 with shared holders, clusteredcat in turn, coxinteraction against each control never end at "cannot run this test yet"', () => {
  const ours = [...W.dead.entries()].filter(([, d]) => !d.choice.family && ((d.choice.id === 'crossover3' && d.choice.summary === 'mean') || (d.choice.id === 'clusteredcat' && d.choice.inTurn)
    || (d.choice.id === 'coxinteraction' && d.choice.controls >= 2 && !d.choice.blocks)));
  assert.deepEqual(ours.map(([k, d]) => k + ': ' + d.name), []);
  for (const id of ['crossover3', 'clusteredcat', 'coxinteraction']) assert.ok(W.reached.has(id), id + ' reached');
});

/* every other path (job dead-paths, 6 Dec 2026; was a SKIP): a snapshot of the kinds that still end at "cannot run this test yet", each with a
   case waiting for the science checks (docs/jobs/dead-paths-2026-12-06/NOTES.md: a share per holder, a rate per unit, chi-square or Fisher with
   two questions, two-way ANOVA with a start value or blocks, coxinteraction stratified, gcmh in turn, two-way on holder means; and several
   results whose other result is one of those). Any kind not listed fails: a new dead end. A listed kind that runs now fails too, so the list
   only shrinks; when it is empty this is the hard check that no plan says it. */
const STILL_DEAD = [
];
test('the whole answer space: no plan says "cannot run this test yet" but the listed kinds waiting for science checks', () => {
  const now = [...W.dead.keys()].sort(), listed = new Set(STILL_DEAD);
  assert.deepEqual(now.filter(k => !listed.has(k)), [], 'new kinds of plan that end at "cannot run this test yet"');
  assert.deepEqual(STILL_DEAD.filter(k => !W.dead.has(k)), [], 'listed kinds that run now: take them off STILL_DEAD');
});
