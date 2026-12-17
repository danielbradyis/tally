// Job N (12 November 2026): the fixed cases of the stratified tests, crossovers with holders, three conditions in
// turn and counts over unequal exposure. Each: [name, facts for choice.js, spec for dummy.js]. Seeds from 3000.
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const two = ['side A', 'side B'], three = ['side A', 'side B', 'side C'];
const DL = [{ col: 'delivery', label: 'the delivery' }], DS = [{ col: 'delivery', share: 0.1 }];
const SX = { sexes: true, sexShare: 0.2 };
export const STRATA = [
  ['cmh', { kind: 'yesno', sexQ: 'allow' }, { kind: 'yesno', sides: two, effects: [0, 25], sizes: [22, 24], typical: 30, ...SX }],
  ['cmh-block', { kind: 'yesno', sexQ: 'allow', blocks: DL }, { kind: 'yesno', sides: two, effects: [0, 25], sizes: [26, 26], typical: 40, ...SX, blocks: DS }],
  ['gcmh-yesno-3', { kind: 'yesno', amounts: 'amounts', blocks: DL }, { kind: 'yesno', sides: three, effects: [0, 15, 30], sizes: [20, 20, 20], typical: 30, blocks: DS }],
  ['gcmh-category', { kind: 'category', sexQ: 'allow' }, { kind: 'category', sides: two, effects: [0, 0], sizes: [30, 30], ...SX }],
  ['gcmh-category-3', { kind: 'category', sexQ: 'allow', amounts: 'others', blocks: DL }, { kind: 'category', sides: three, effects: [0, 0, 0], sizes: [24, 24, 24], ...SX, blocks: DS }],
  ['vanelteren-score', { kind: 'score', sexQ: 'allow' }, { kind: 'score', sides: two, effects: [0, 1], sizes: [15, 16], typical: 3, sd: 1.2, lowest: 1, highest: 5, ...SX }],
  ['vanelteren-count', { kind: 'count', sexQ: 'allow', blocks: DL }, { kind: 'count', sides: two, effects: [0, 6], sizes: [16, 18], typical: 20, sd: 7, ...SX, blocks: DS }],
  ['vanelteren-3', { kind: 'score', sexQ: 'allow', amounts: 'amounts' },   // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): was 'ns', which now holds; the answer the old default stood for keeps the case's test and data
 { kind: 'score', sides: three, effects: [0, 0.5, 1], sizes: [14, 14, 14], typical: 4, sd: 1.5, lowest: 1, highest: 7, ...SX }],
  ['vanelteren-holders', { kind: 'count', sexQ: 'allow', sexApart: true, holders: { shared: true, perSide: 6, per: 3 } }, { kind: 'count', sides: two, effects: [0, 5], holders: [6, 6], per: 3, typical: 20, sd: 6, icc: 0.2, sexesApart: true, ...SX }],
  ['vanelteren-holders-within', { kind: 'score', sexQ: 'allow', blocks: DL, holders: { shared: true, perSide: 6, per: 4 } }, { kind: 'score', sides: two, effects: [0, 1], holders: [6, 6], per: 4, typical: 3, sd: 1.2, lowest: 1, highest: 5, icc: 0.2, ...SX, blocks: DS }],
  ['stratlogrank', { kind: 'time', sexQ: 'allow' }, { kind: 'time', sides: two, effects: [0, 6], sizes: [20, 20], typical: 10, followUp: 20, ...SX }],
  ['stratlogrank-3', { kind: 'time', sexQ: 'allow', amounts: 'amounts', blocks: DL }, { kind: 'time', sides: three, effects: [0, 3, 6], sizes: [18, 18, 18], typical: 10, followUp: 20, ...SX, blocks: DS }],
  ['nbreg', { kind: 'count', exposure: 'varies' }, { kind: 'count', exposure: true, sides: two, effects: [0, 8], sizes: [20, 20], typical: 20, sd: 9 }],
  ['nbreg-sex-block', { kind: 'count', exposure: 'varies', sexQ: 'allow', blocks: DL }, { kind: 'count', exposure: true, sides: two, effects: [0, 6], sizes: [24, 24], typical: 15, sd: 7, ...SX, blocks: DS }],
  ['nbreg-3', { kind: 'count', exposure: 'varies', amounts: 'amounts' }, { kind: 'count', exposure: true, sides: three, effects: [0, 4, 8], sizes: [18, 18, 18], typical: 20, sd: 9 }],
  ['cross-holders-t', { kind: 'number', cross: 'both', holders: { shared: true, H: 8, perSide: 4, per: 3 } }, { kind: 'number', cross: true, sides: two, effects: [0, 1], holders: [4, 4], per: 3, typical: 50, sd: 5, icc: 0.2, rho: 0.5 }],
  ['cross-holders-wilcoxon', { kind: 'score', cross: 'both', holders: { shared: true, H: 10, perSide: 5, per: 3 } }, { kind: 'score', cross: true, sides: two, effects: [0, 1], holders: [5, 5], per: 3, typical: 4, sd: 1.5, lowest: 1, highest: 7, icc: 0.2, rho: 0.5 }],
  ['cross-holders-share', { kind: 'yesno', cross: 'both', holders: { shared: true, H: 8, perSide: 4, per: 5 } }, { kind: 'yesno', cross: true, sides: two, effects: [0, 25], holders: [4, 4], per: 5, typical: 30, icc: 0.2, rho: 0.5 }],
  ['crossover3', { kind: 'number', cross: 'both', amounts: 'amounts' }, { kind: 'number', cross: true, sides: three, effects: [0, 1, 2], sizes: [18], typical: 50, sd: 4, rho: 0.6 }],
  ['friedman3', { kind: 'score', cross: 'both', amounts: 'others' }, { kind: 'score', cross: true, sides: three, effects: [0, 0.5, 1], sizes: [18], typical: 4, sd: 1.5, lowest: 1, highest: 7, rho: 0.5 }],
  ['cochranq3', { kind: 'yesno', cross: 'both', amounts: 'others' }, { kind: 'yesno', cross: true, sides: three, effects: [0, 15, 30], sizes: [30], typical: 30, rho: 0.5 }],
].map(([name, facts, spec], i) => ({ name, facts: { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, ...facts }, spec: { seed: 3000 + i, ...spec } }));
