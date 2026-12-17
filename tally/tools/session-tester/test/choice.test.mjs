// The tester's copy of Tally's test choice (choice.js) against the original in source/web/test-chooser.js, side by side
// over every combination of answers, plus the tester's own map and the two added coverage rows, C35 and C38.
// Run from tally/: node --test tools/session-tester/test/choice.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
const here = import.meta.dirname, root = resolve(here, '..'), tally = resolve(root, '..', '..');
const wiz = readFileSync(resolve(tally, 'source/web/test-chooser.js'), 'utf8').split('\n');
const from = wiz.findIndex(l => l.startsWith('  const BUILT = new Set')), to = wiz.findIndex((l, i) => i > from && l.startsWith('  const api = {'));
const original = vm.runInNewContext(`(function(){${wiz.slice(from, to).join('\n')}\nreturn { decide, recommendFor };})()`);
const ctx = {}; vm.createContext(ctx); vm.runInContext(readFileSync(resolve(root, 'choice.js'), 'utf8'), ctx);
const C = ctx.TrialChoice;

test('the copied block is the same text as test-chooser.js', () => {
  const copy = readFileSync(resolve(root, 'choice.js'), 'utf8').split('\n');
  const a = copy.findIndex(l => l.includes('---- COPY START')), b = copy.findIndex(l => l.includes('---- COPY END'));
  assert.equal(copy.slice(a + 1, b).join('\n'), wiz.slice(from, to).join('\n'), 'choice.js has drifted from source/web/test-chooser.js: copy the block again and re-run the tests');
});

test('copy and original agree on every combination of answers (rows 1 to 39)', () => {
  const V = { question: ['compare', 'predict', 'dose', 'surv', 'agree', 'relate', 'expected', 'known', 'prop'], design: ['paired', 'independent'], factors: ['one', 'two'], contrast: ['control', 'pairs', undefined], kind: ['continuous', 'ordinal', 'counts', 'binary', 'categories'], growth: ['yes', 'no'], focus: ['ranks', 'means', undefined], exposure: ['yes', 'no'], covariates: [true, false] };
  const keys = Object.keys(V); let n = 0; const rows = new Set();
  const walk = (i, a) => {
    if (i === keys.length) {
      for (const k of [1, 2, 3, 4]) for (const positive of [true, false]) for (const outcomes of [2, 3]) {
        const x = { k, positive, outcomes };
        const o = original.recommendFor({ ...a }, { ...x }), c = C.recommendFor({ ...a }, { ...x });
        assert.equal(JSON.stringify(c), JSON.stringify(o), `differs for ${JSON.stringify(a)} ${JSON.stringify(x)}`);
        rows.add(o.row); n++;
      }
      return;
    }
    for (const v of V[keys[i]]) walk(i + 1, { ...a, [keys[i]]: v });
  };
  walk(0, {});
  assert.ok(n > 200000, `only ${n} combinations`);
  for (let r = 1; r <= 39; r++) if (![4, 13].includes(r)) assert.ok(rows.has(r), `row ${r} never reached`); // 4 (Student) and 13 (ordinary ANOVA) are alternatives only
});

const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const base = { differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', words: W };
const pick = f => C.choose({ ...base, ...f });
test('the map from the tester\'s answers (choice-map.md)', () => {
  const cases = [
    [{}, 'row 1', 'welch'], [{ kind: 'score' }, 'row 3', 'mannwhitney'], [{ kind: 'count' }, 'row 3', 'mannwhitney'],
    [{ cross: 'both' }, 'row 5 with the period as a term', 'xover'], [{ cross: 'both', kind: 'score' }, 'row 7 with the period as a term', 'xoverrank'], [{ amounts: 'amounts' }, 'row 11', 'welchanova'], [{ amounts: 'others' }, 'row 8', 'welchanova'],
    [{ amounts: 'others', kind: 'score' }, 'row 10', 'kruskal'], [{ sexQ: 'yes' }, 'row 17', 'twoway'], [{ second: 'yes' }, 'row 17', 'twoway'],
    [{ kind: 'yesno' }, 'row 24', 'fisher'], [{ kind: 'category' }, 'row 25', 'chisq'], [{ kind: 'yesno', amounts: 'amounts' }, 'row 25', 'chisq'],
    [{ kind: 'yesno', cross: 'both' }, 'row 26 with the period as a term', 'mainlandgart'], [{ kind: 'time' }, 'row 34', 'kaplanmeier'],
    [{ kind: 'score', sexQ: 'yes' }, 'row 19, by the engine', 'ordinal2'], [{ kind: 'count', sexQ: 'yes' }, 'row 19, by the engine', 'nbtwoway'], [{ cross: 'both', sexQ: 'yes' }, 'row 5 with the period as a term', 'xover'],
  ];
  for (const [f, label, id] of cases) { const r = pick(f); assert.equal(r.label, label, JSON.stringify(f)); assert.equal(r.id, id, JSON.stringify(f)); }
  assert.match(pick({ differs: 'no' }).unsupported, /one more question/);
  assert.match(pick({ kind: 'ask' }).unsupported, /one more question/);
  assert.equal(pick({ when: 'weekly', course: 'speed' }).label, 'C40, then row 1');
  // wiring 4b: a yes or no with sex asked is the two-factor logistic model, so sex is tested
  { const r = pick({ kind: 'yesno', sexQ: 'yes' }); assert.equal(r.id, 'logit2'); assert.doesNotMatch(r.cautions.join(' '), /is not tested/); }
  assert.doesNotMatch(pick({ kind: 'time', when: 'weekly', course: 'last' }).cautions.join(' '), /last reading/);
  // 19 November 2026 (statistics manager): not sure which reading: the last, allowing for the start value, stated
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): "not sure" which reading now holds; the last reading, answered, keeps the test allowing for the start value
  { const r = pick({ when: 'weekly', course: 'ns' }); assert.equal(r.id, null); assert.equal(r.assumed.length, 0); assert.ok(r.open.includes('q_course')); const l = pick({ when: 'weekly', course: 'last' }); assert.ok(l.id && l.start); }
});
test('C35: the end value allowing for the start value', () => {
  for (const f of [{ when: 'startend' }, { when: 'startend', course: 'last' }, { when: 'weekly', course: 'last' }, { when: 'daily', course: 'last', amounts: 'amounts' }]) {
    const r = pick(f); assert.equal(r.label, 'C35'); assert.equal(r.id, 'ancova'); assert.equal(r.start, true); assert.equal(r.row, null);
  }
  assert.equal(pick({ when: 'startend', kind: 'score' }).label, 'row 3', 'a score: end values only');
  assert.match(pick({ when: 'startend', kind: 'score' }).cautions.join(' '), /start value is not allowed for/);
  // gap 7 (job L): two things varied with a start value: the two-way model with the start value as a term
  const g7 = pick({ when: 'startend', sexQ: 'yes' }); assert.equal(g7.label, 'row 17 with C35'); assert.equal(g7.id, 'twoway'); assert.equal(g7.start, true); assert.equal(g7.f2, 'sex');
});
test('job L: strains, the second thing named, covariates, the amount', () => {
  const W = { subjects: 'mice', subject: 'mouse', line_one: 'strain' };
  const a = pick({ lines: { count: 3, q: 'allow' }, words: W }); assert.equal(a.id, 'additive'); assert.equal(JSON.stringify(a.blocks.map(b => [b.col, b.levels])), '[["strain",3]]');
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): "not sure" now holds (before: additive)
  { const s = pick({ lines: { count: 3, q: 'ns' }, words: W }); assert.equal(s.id, null); assert.equal(s.assumed.length, 0); assert.ok(s.open.includes('q_line')); }
  const y = pick({ lines: { count: 3, q: 'yes' }, words: W }); assert.equal(y.id, 'twoway'); assert.equal(y.f2, 'strain'); assert.equal(y.f2levels, 3); assert.match(y.why, /F test of whether the effect differs among the levels/);
  assert.equal(pick({ lines: { count: 1, q: 'yes' }, words: W }).id, 'welch', 'one strain: nothing to compare');
  assert.match(pick({ lines: { count: 2, q: 'yes' }, sexQ: 'yes', words: W }).unsupported, /three things/);
  const s = pick({ second: 'yes', secondInfo: { name: 'temperature', levels: 3, crossed: 'yes' } }); assert.equal(s.id, 'twoway'); assert.equal(s.f2levels, 3); assert.match(s.why, /Holm/);
  const n = pick({ second: 'yes', secondInfo: { name: 'temperature', levels: 2, crossed: 'no' } }); assert.equal(n.k, 3); assert.equal(n.factors, 'one'); assert.equal(n.id, 'welchanova'); assert.equal(n.follow, 'pairs', 'combinations: every pair (both subagents), as other things');
  const d = pick({ second: 'yes' }); assert.equal(d.id, 'twoway'); assert.equal(d.f2levels, 2); assert.ok(d.assumed.some(x => /2 used/.test(x)));
  const c = pick({ covariates: [{ col: 'age', label: 'age' }] }); assert.equal(c.id, 'additive'); assert.equal(C.extraTerms(c), 1);
  assert.equal(C.extraTerms(pick({ lines: { count: 3, q: 'allow' }, sexQ: 'allow', words: W })), 3);
});
test('C38: one value per holder, then the usual test', () => {
  const h = { shared: true, perSide: 3, per: 4 };
  assert.equal(pick({ holders: h }).label, 'C38, then row 1'); assert.equal(pick({ holders: h }).summary, 'mean');
  assert.equal(pick({ holders: h, kind: 'score' }).summary, 'mean'); assert.equal(pick({ holders: h, kind: 'count' }).summary, 'mean'); assert.equal(pick({ holders: h, kind: 'score' }).id, 'mannwhitney');
  assert.equal(pick({ holders: h, kind: 'yesno' }).summary, 'share'); assert.equal(pick({ holders: h, kind: 'yesno' }).id, 'welch');
  assert.equal(pick({ holders: h, amounts: 'amounts' }).label, 'C38, then row 11');
  assert.equal(pick({ holders: h, when: 'startend' }).label, 'C38, then C35');
  assert.match(pick({ holders: h }).name, /One value per cage/);
  assert.match(pick({ holders: { shared: true, perSide: 1 } }).unsupported, /fewer than 2 cages/);
  // 19 November 2026 (statistics manager): a time with shared holders: the share with the event by the end per holder
  { const r = pick({ holders: h, kind: 'time' }); assert.ok(r.id && r.timeShare && r.valueCol === 'event' && r.summary === 'share'); } assert.equal(pick({ holders: h, kind: 'category' }).id, 'clusteredcat');   // engine wiring 2: CHOOSER-GAPS.md pattern 5
  assert.match(pick({ holders: { ...h, assumed: true } }).assumed.join(' '), /How many cages/);
});
test('C32: sex or a block allowed for without being tested (the additive model)', () => {
  const h = { shared: true, perSide: 3, per: 4 }, B = [{ col: 'delivery', label: 'the delivery' }];
  let r = pick({ sexQ: 'allow' });
  assert.equal(r.label, 'C32'); assert.equal(r.id, 'additive'); assert.equal(r.row, null); assert.equal(r.blocks.map(b => b.col).join(), 'sex'); assert.equal(r.sexWithin, false);
  assert.match(r.name, /allowing for sex \(no interaction\)/); assert.match(r.why, /Karp and Reavey 2019/); assert.doesNotMatch(r.cautions.join(' '), /ignores/);
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): "not sure" now holds (before: additive, "not sure; both sexes")
  r = pick({ sexQ: 'ns' }); assert.equal(r.id, null); assert.equal(r.assumed.length, 0); assert.ok(r.open.includes('q_sex'));
  assert.equal(pick({ sexQ: 'allow', when: 'startend' }).label, 'C32 with C35'); assert.equal(pick({ sexQ: 'allow', when: 'startend' }).start, true);
  assert.match(pick({ sexQ: 'allow', when: 'startend' }).name, /sex and the start value/);
  assert.equal(pick({ sexQ: 'allow', amounts: 'amounts' }).id, 'additive'); assert.equal(pick({ sexQ: 'allow', amounts: 'amounts' }).k, 3);
  // the blocks: with or without sex
  r = pick({ blocks: B }); assert.equal(r.label, 'C32'); assert.equal(r.blocks.map(b => b.col).join(), 'delivery'); assert.match(r.assumed.join(' '), /levels of the delivery: not asked; 2 used/);
  r = pick({ sexQ: 'allow', blocks: B }); assert.equal(r.blocks.map(b => b.col).join(), 'sex,delivery'); assert.match(r.name, /sex and the delivery/);
  // holders: sexes in separate holders are a term for the holders; both sexes in one holder are averaged inside it
  r = pick({ sexQ: 'allow', sexApart: true, holders: h }); assert.equal(r.label, 'C38, then C32'); assert.equal(r.summary, 'mean'); assert.equal(r.sexWithin, false); assert.match(r.why, /term for the cages/);
  assert.equal(pick({ sexQ: 'allow', sexApart: true, holders: h, when: 'startend' }).label, 'C38, then C32 with C35');
  r = pick({ sexQ: 'allow', holders: h }); assert.equal(r.label, 'C38 with C32, then row 1'); assert.equal(r.id, 'welch'); assert.equal(r.sexWithin, true); assert.equal(r.blocks.length, 0); assert.match(r.name, /the sexes averaged/); assert.match(r.why, /both sexes count equally/);
  assert.equal(pick({ sexQ: 'allow', holders: h, when: 'startend' }).label, 'C38 with C32, then C35');
  r = pick({ sexQ: 'allow', holders: h, blocks: B }); assert.equal(r.id, 'additive'); assert.equal(r.sexWithin, true); assert.equal(r.blocks.map(b => b.col).join(), 'delivery');
  assert.equal(pick({ sexQ: 'allow', holders: { ...h, per: 1 } }).sexWithin, false, 'one to a holder: sex is a term');
  r = pick({ sexQ: 'allow', sexApart: true, holders: h, kind: 'yesno' }); assert.equal(r.id, 'additive'); assert.equal(r.summary, 'share');
  // job N (12 November 2026): counts, scores, yes or no, categories and times are stratified (coverage rows 62 to 64); two things varied stay as before
  for (const [f, id, label] of [[{ kind: 'score' }, 'vanelteren', 'C63'], [{ kind: 'count' }, 'vanelteren', 'C63'], [{ kind: 'count', amounts: 'others' }, 'vanelteren3', 'C63'], [{ kind: 'yesno' }, 'cmh', 'C62'], [{ kind: 'yesno', amounts: 'amounts' }, 'gcmh', 'C62 (generalised)'], [{ kind: 'time' }, 'stratlogrank', 'C64 (stratified)'], [{ kind: 'category' }, 'gcmh', 'C62 (generalised)'], [{ kind: 'count', sexApart: true, holders: h }, 'vanelteren', 'C38, then C63']]) {
    r = pick({ sexQ: 'allow', ...f }); assert.equal(r.id, id, JSON.stringify(f)); assert.equal(r.label, label, JSON.stringify(f)); assert.doesNotMatch(r.cautions.join(' '), /ignores/); assert.equal(r.blocks.map(b => b.col).join(), 'sex'); assert.ok(!r.coverage.includes('C32'));
  }
  r = pick({ sexQ: 'allow', kind: 'count', holders: h }); assert.equal(r.id, 'mannwhitney'); assert.equal(r.sexWithin, true, 'both sexes in a holder: sex inside the holder value');
  // coverage row 33 (19 November 2026, Daniel's fly study): sex is now a further term of the two-way model, not ignored
  r = pick({ sexQ: 'allow', second: 'yes' }); assert.equal(r.id, 'twoway'); assert.equal(r.twoBlocks.map(b => b.col).join(), 'sex'); assert.ok(r.coverage.includes('C33')); assert.match(r.name, /allowing for sex/); assert.doesNotMatch(r.cautions.join(' '), /ignores it/);
  r = pick({ sexQ: 'allow', second: 'yes', kind: 'score' }); assert.match(r.cautions.join(' '), /coverage row 33/); assert.match(r.cautions.join(' '), /ignores it/);
  r = pick({ sexQ: 'allow', cross: 'both' }); assert.equal(r.id, 'xover'); assert.match(r.cautions.join(' '), /cancels out/);
  // asked about (yes): two-way with the interaction, as before; no sex question at all: as before
  assert.equal(pick({ sexQ: 'yes' }).id, 'twoway'); assert.equal(pick({}).id, 'welch'); assert.equal(pick({}).coverage.length, 0);
  // tied to one side: no test since 12 November 2026 (test/tied.test.mjs holds every branch)
  assert.equal(pick({ blocksCant: ['the room'] }).id, null); assert.equal(pick({ blocksCant: ['the room'] }).describe, true);
});
