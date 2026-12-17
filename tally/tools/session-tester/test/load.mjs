// Loads Tally's stats.js and the tester's outside-check files into one sandbox, as the page does. For the node tests.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
const root = resolve(import.meta.dirname, '..'), tally = resolve(root, '..', '..');
// The statistics engine (engine wiring 2): the Mann-Whitney test comes from it only, as on the page (TallyEngineA).
const { load: loadEngine } = await import(pathToFileURL(resolve(tally, 'engine/results/index.mjs')).href);
export const ENGINE = await loadEngine();
export function load() {
  const ctx = { console, TallyEngineA: ENGINE, TrialBlockerWords: JSON.parse(readFileSync(resolve(root, 'blockers-words.json'), 'utf8')) }; vm.createContext(ctx);
  for (const f of [resolve(tally, 'source/web/stats.js'), ...['choice.js', 'observed.js', 'numbers.js', 'dummy.js', 'sexgender.js', 'scope.js', 'strata.js', 'analyse.js', 'conduct.js', 'power.js', 'prompts.js'].map(x => resolve(root, x))]) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
  return { S: ctx.Stats, C: ctx.TrialChoice, N: ctx.TrialNumbers, D: ctx.TrialDummy, A: ctx.TrialAnalyse, P: ctx.TrialPrompts, PW: ctx.TrialPowerSim, G: ctx.TrialSexGender, SC: ctx.TrialScope, CD: ctx.TrialConduct, T: ctx.TrialStrata, O: ctx.TrialObserved };
}
// The fixed cases for the analysis references: one per test the tester can choose, with C35 and C38.
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const two = ['control', 'treated'], three = ['control', 'low', 'high'];
const BL = [{ col: 'delivery', label: 'the delivery' }, { col: 'measuring day', label: 'the measuring day' }], BS = BL.map(b => ({ col: b.col, share: 0.1 }));
export const CASES = [
  ['welch', { kind: 'number' }, { kind: 'number', sides: two, effects: [0, 1.5], sizes: [11, 13], typical: 20, sd: 2 }],
  ['mannwhitney', { kind: 'score' }, { kind: 'score', sides: two, effects: [0, 1], sizes: [15, 14], typical: 3, sd: 1, lowest: 1, highest: 5 }],
  ['mannwhitney-count', { kind: 'count' }, { kind: 'count', sides: two, effects: [0, 6], sizes: [16, 16], typical: 20, sd: 7 }],
  ['pairedt', { kind: 'number', cross: 'both' }, { kind: 'number', cross: true, sides: two, effects: [0, 1], sizes: [14], typical: 50, sd: 5, rho: 0.6 }],
  ['wilcoxon', { kind: 'score', cross: 'both' }, { kind: 'score', cross: true, sides: two, effects: [0, 0.6], sizes: [30], typical: 4, sd: 1.5, lowest: 1, highest: 7, rho: 0.5 }],
  ['welchanova', { kind: 'number', amounts: 'amounts' }, { kind: 'number', sides: three, effects: [0, 1, 2], sizes: [10, 12, 9], typical: 5, sd: 1.2 }],
  ['kruskal', { kind: 'score', amounts: 'others' }, { kind: 'score', sides: three, effects: [0, 0.5, 1], sizes: [12, 12, 12], typical: 3, sd: 1, lowest: 1, highest: 5 }],
  ['twoway', { kind: 'number', sexQ: 'yes' }, { kind: 'number', sides: two, effects: [0, 2], sizes: [12, 12], sexes: true, typical: 30, sd: 3 }, 'sex'],
  ['twoway-second', { kind: 'number', second: 'yes', amounts: 'amounts' }, { kind: 'number', sides: three, effects: [0, 1, 2], sizes: [10, 10, 11], factor2: ['level 1', 'level 2'], typical: 30, sd: 3 }, 'second'],
  ['fisher', { kind: 'yesno' }, { kind: 'yesno', sides: two, effects: [0, 30], sizes: [20, 22], typical: 30 }],
  ['chisq', { kind: 'category' }, { kind: 'category', sides: two, effects: [0, 0], sizes: [40, 40] }],
  ['mcnemar', { kind: 'yesno', cross: 'both' }, { kind: 'yesno', cross: true, sides: two, effects: [0, 25], sizes: [40], typical: 40, rho: 0.5 }],
  ['kaplanmeier', { kind: 'time' }, { kind: 'time', sides: two, effects: [0, 6], sizes: [20, 20], typical: 10, followUp: 20 }],
  ['ancova', { kind: 'number', when: 'startend' }, { kind: 'number', start: true, sides: two, effects: [0, 2], sizes: [12, 12], typical: 25, sd: 2, rho: 0.6 }],
  ['ancova-3', { kind: 'number', when: 'weekly', course: 'last', amounts: 'amounts' }, { kind: 'number', start: true, sides: three, effects: [0, 1, 2], sizes: [9, 10, 9], typical: 25, sd: 2, rho: 0.6 }],
  ['c38-welch', { kind: 'number', holders: { shared: true, perSide: 5, per: 4 } }, { kind: 'number', sides: two, effects: [0, 1], holders: [5, 5], per: 4, typical: 10, sd: 2, icc: 0.2 }],
  ['c38-median', { kind: 'count', holders: { shared: true, perSide: 6, per: 3 } }, { kind: 'count', sides: two, effects: [0, 5], holders: [6, 6], per: 3, typical: 20, sd: 6, icc: 0.2 }],
  ['c38-share', { kind: 'yesno', holders: { shared: true, perSide: 6, per: 5 } }, { kind: 'yesno', sides: two, effects: [0, 25], holders: [6, 6], per: 5, typical: 30, icc: 0.2 }],
  ['c38-welchanova', { kind: 'number', amounts: 'amounts', holders: { shared: true, perSide: 4, per: 3 } }, { kind: 'number', sides: three, effects: [0, 1, 2], holders: [4, 4, 4], per: 3, typical: 10, sd: 2, icc: 0.2 }],
  ['c38-twoway', { kind: 'number', sexQ: 'yes', sexApart: true, holders: { shared: true, perSide: 6, per: 4 } }, { kind: 'number', sides: two, effects: [0, 2], holders: [6, 6], per: 4, sexes: true, sexesApart: true, typical: 25, sd: 2, icc: 0.2 }, 'sex'],
  ['c38-twoway-second', { kind: 'number', second: 'yes', holders: { shared: true, perSide: 6, per: 3 } }, { kind: 'number', sides: two, effects: [0, 1.5], holders: [6, 6], per: 3, factor2: ['level 1', 'level 2'], typical: 10, sd: 2, icc: 0.2 }, 'second'],
  ['c38-ancova', { kind: 'number', when: 'startend', holders: { shared: true, perSide: 5, per: 4 } }, { kind: 'number', start: true, sides: two, effects: [0, 2], holders: [5, 5], per: 4, typical: 25, sd: 2, icc: 0.2, rho: 0.5 }],
  // C32 (11 November 2026): sex or a block allowed for without being tested. Added at the end, so the seeds above stay.
  ['c32-sex', { kind: 'number', sexQ: 'allow' }, { kind: 'number', sides: two, effects: [0, 1.5], sizes: [12, 13], sexes: true, sexShare: 0.2, typical: 20, sd: 2 }],
  ['c32-sex-start', { kind: 'number', sexQ: 'allow', when: 'startend' }, { kind: 'number', start: true, sides: two, effects: [0, 2], sizes: [12, 12], sexes: true, sexShare: 0.2, typical: 25, sd: 2, rho: 0.6 }],
  ['c32-sex-3', { kind: 'number', sexQ: 'allow', amounts: 'amounts' },   // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): was 'ns', which now holds; the answer the old default stood for keeps the case's test and data
 { kind: 'number', sides: three, effects: [0, 1, 2], sizes: [10, 11, 9], sexes: true, sexShare: 0.2, typical: 5, sd: 1.2 }],
  ['c32-blocks', { kind: 'number', sexQ: 'allow', blocks: BL }, { kind: 'number', sides: two, effects: [0, 1.5], sizes: [14, 13], sexes: true, sexShare: 0.2, blocks: BS, typical: 20, sd: 2 }],
  ['c32-blocks-start-3', { kind: 'number', blocks: BL, when: 'weekly', course: 'last', amounts: 'others' }, { kind: 'number', start: true, sides: three, effects: [0, 1, 2], sizes: [9, 10, 9], blocks: BS, typical: 25, sd: 2, rho: 0.6 }],
  ['c38-c32-apart', { kind: 'number', sexQ: 'allow', sexApart: true, holders: { shared: true, perSide: 6, per: 4 } }, { kind: 'number', sides: two, effects: [0, 2], holders: [6, 6], per: 4, sexes: true, sexesApart: true, sexShare: 0.2, typical: 25, sd: 2, icc: 0.2 }],
  ['c38-c32-apart-start', { kind: 'number', sexQ: 'allow', sexApart: true, when: 'startend', holders: { shared: true, perSide: 6, per: 4 } }, { kind: 'number', start: true, sides: two, effects: [0, 2], holders: [6, 6], per: 4, sexes: true, sexesApart: true, sexShare: 0.2, typical: 25, sd: 2, icc: 0.2, rho: 0.5 }],
  ['c38-c32-within', { kind: 'number', sexQ: 'allow', holders: { shared: true, perSide: 6, per: 3 } }, { kind: 'number', sides: two, effects: [0, 2], holders: [6, 6], per: 3, sexes: true, sexShare: 0.2, typical: 25, sd: 2, icc: 0.2 }],
  ['c38-c32-within-start', { kind: 'number', sexQ: 'allow', when: 'startend', holders: { shared: true, perSide: 5, per: 5 } }, { kind: 'number', start: true, sides: two, effects: [0, 2], holders: [5, 5], per: 5, sexes: true, sexShare: 0.2, typical: 25, sd: 2, icc: 0.2, rho: 0.5 }],
  ['c38-c32-within-block', { kind: 'number', sexQ: 'allow', blocks: [BL[0]], holders: { shared: true, perSide: 6, per: 3 } }, { kind: 'number', sides: two, effects: [0, 2], holders: [6, 6], per: 3, sexes: true, sexShare: 0.2, blocks: [BS[0]], typical: 25, sd: 2, icc: 0.2 }],
  ['c38-c32-share', { kind: 'yesno', sexQ: 'allow', sexApart: true, holders: { shared: true, perSide: 6, per: 5 } }, { kind: 'yesno', sides: two, effects: [0, 25], holders: [6, 6], per: 5, sexes: true, sexesApart: true, sexShare: 0.2, typical: 30, icc: 0.2 }],
  ['c38-c32-share-within', { kind: 'yesno', sexQ: 'allow', holders: { shared: true, perSide: 6, per: 5 } }, { kind: 'yesno', sides: two, effects: [0, 25], holders: [6, 6], per: 5, sexes: true, sexShare: 0.2, typical: 30, icc: 0.2 }],
].map(([name, facts, spec, f2], i) => ({ name, facts: { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, ...facts, amounts: facts.amounts || (spec.sides.length === 3 ? 'amounts' : 'one') }, spec: { seed: 1000 + i, ...spec }, f2: f2 || 'second' }));
// The fixed cases for the follow-up comparisons and several results (audit items 4 and 5, 11 November 2026).
// follow: the choice choice.js makes from the facts (each against the control for different amounts, every pair for
// other things), on a dataset with that many sides; several: a family of results from makeSeveral.
const W3 = ['control', 'low', 'high'], W4 = ['control', 'low', 'middle', 'high'];
const F0 = { differs: 'yes', cross: 'one', when: 'end', words: W };
const fam = (facts, spec) => ({ facts, spec });
export const FAMILY = [
  ['f-welch-control', { kind: 'number', amounts: 'amounts' }, { kind: 'number', sides: W3, effects: [0, 1, 2], sizes: [10, 8, 9], typical: 5, sd: 1.2 }],
  ['f-welch-control-equal', { kind: 'number', amounts: 'amounts' }, { kind: 'number', sides: W3, effects: [0, 0.8, 1.2], sizes: [12, 12, 12], typical: 5, sd: 1 }],
  ['f-welch-control-4', { kind: 'number', amounts: 'amounts' }, { kind: 'number', sides: W4, effects: [0, 0.5, 1, 1.5], sizes: [9, 9, 10, 8], typical: 5, sd: 1 }],
  ['f-gh-pairs', { kind: 'number', amounts: 'others' }, { kind: 'number', sides: W3, effects: [0, 1, 2.5], sizes: [10, 12, 9], typical: 5, sd: 1.5 }],
  ['f-gh-pairs-4', { kind: 'number', amounts: 'others' }, { kind: 'number', sides: W4, effects: [0, 1, 0.5, 2], sizes: [8, 9, 10, 11], typical: 5, sd: 1.2 }],
  ['f-mw-control', { kind: 'score', amounts: 'amounts' }, { kind: 'score', sides: W3, effects: [0, 0.5, 1], sizes: [9, 9, 8], typical: 3, sd: 1, lowest: 1, highest: 5 }],
  ['f-mw-pairs-count', { kind: 'count', amounts: 'others' }, { kind: 'count', sides: W3, effects: [0, 5, 10], sizes: [20, 20, 20], typical: 20, sd: 7 }],
  ['f-fisher-control', { kind: 'yesno', amounts: 'amounts' }, { kind: 'yesno', sides: W3, effects: [0, 20, 35], sizes: [20, 20, 20], typical: 30 }],
  ['f-chisq-pairs', { kind: 'category', amounts: 'others' }, { kind: 'category', sides: W3, effects: [0, 0, 0], sizes: [40, 40, 40] }],
  ['f-logrank-control', { kind: 'time', amounts: 'amounts' }, { kind: 'time', sides: W3, effects: [0, 4, 8], sizes: [20, 20, 20], typical: 10, followUp: 20 }],
  ['f-c38-control', { kind: 'number', amounts: 'amounts', holders: { shared: true, perSide: 5, per: 3 } }, { kind: 'number', sides: W3, effects: [0, 1, 2], holders: [5, 5, 5], per: 3, typical: 10, sd: 2, icc: 0.2 }],
  ['f-additive-control', { kind: 'number', amounts: 'amounts', sexQ: 'allow' }, { kind: 'number', sides: W3, effects: [0, 1, 2], sizes: [10, 11, 9], sexes: true, sexShare: 0.2, typical: 5, sd: 1.2 }],
  ['f-additive-pairs-blocks', { kind: 'number', amounts: 'others', blocks: BL }, { kind: 'number', sides: W3, effects: [0, 1, 2], sizes: [12, 12, 12], blocks: BS, typical: 5, sd: 1.2 }],
  ['f-ancova-pairs', { kind: 'number', amounts: 'others', when: 'startend' }, { kind: 'number', start: true, sides: W3, effects: [0, 1, 2], sizes: [9, 10, 9], typical: 25, sd: 2, rho: 0.6 }],
].map(([name, facts, spec], i) => ({ name, type: 'follow', facts: { ...F0, ...facts }, spec: { seed: 3000 + i, ...spec } }))
  .concat([
    ['s-holm-two', 'one', [['result 1', 'number', 'main'], ['result 2', 'number', 'main'], ['also 1', 'yesno', 'secondary']], {}],
    ['s-all-three', 'all', [['result 1', 'number', 'main'], ['result 2', 'score', 'main'], ['result 3', 'yesno', 'main']], {}],
    ['s-ns-holders', 'one', [   // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): was 'ns', which now holds; the answer the old default stood for keeps the case's test and data (the id stays: the stored references are keyed by it)
['result 1', 'number', 'main'], ['result 2', 'count', 'main'], ['also 1', 'number', 'secondary']], { holders: { shared: true, perSide: 6, per: 3 } }],
    ['s-ancova', 'one', [['result 1', 'number', 'main'], ['result 2', 'number', 'main']], { when: 'startend' }],
    ['s-cross', 'one', [['result 1', 'number', 'main'], ['result 2', 'number', 'main'], ['also 1', 'yesno', 'secondary']], { cross: 'both' }],
  ].map(([name, rule, list, extra], i) => {
    const several = { rule, items: list.map(([label, kind, role]) => ({ label, kind, role })) };
    const ILL = { number: { typical: 10, sd: 2, e: 1.6 }, count: { typical: 20, sd: 6, e: 5 }, score: { typical: 3, sd: 1, e: 1, lowest: 1, highest: 5 }, yesno: { typical: 30, e: 20 } };
    const start = extra.when === 'startend', holders = extra.holders;
    const outcomes = list.map(([col, kind, role]) => ({ col, kind, role, typical: ILL[kind].typical, sd: ILL[kind].sd, lowest: ILL[kind].lowest, highest: ILL[kind].highest, effects: [0, ILL[kind].e], start: start && kind === 'number' }));
    const cross = extra.cross === 'both';
    const spec = { seed: 4000 + i, kind: 'number', sides: ['control', 'treated'], effects: [0, 1.6], typical: 10, sd: 2, rOut: 0.5, rho: 0.6, start, cross, outcomes, ...(holders ? { holders: [6, 6], per: 3, icc: 0.2 } : cross ? { sizes: [14] } : { sizes: [12, 13] }) };
    return { name, type: 'several', facts: { ...F0, kind: 'number', amounts: 'one', ...extra, several }, spec };
  }));
