// Audit items 2 and 3 (12 November 2026): the fixed cases for "what counts as one". Each: [name, facts for
// choice.js, spec for dummy.js]. Litters (a parent treated), fathers, pools, readings for a whole holder, and pools
// inside shared holders. The facts are those engine.js outsideUnit() gives for each.
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages', origin: 'litter', origins: 'litters' };
const LW = { ...W, holder: 'litter', holders: 'litters' }, FW = { ...W, holder: 'father', holders: 'fathers' };
const two = ['side A', 'side B'], three = ['side A', 'side B', 'side C'];
const lit = (perSide, per) => ({ sexApart: false, holders: { shared: true, H: 2 * perSide, perSide, per }, words: LW });
const row = (kind, one, many, perSide, extra) => ({ holders: { shared: false }, rowUnit: { kind, one, many, perSide, label: kind === 'whole' ? 'C43' : kind === 'pool' ? 'one value per pool' : 'C38', coverage: kind === 'whole' ? 'C43' : undefined, pooled: kind === 'pool', ...extra } });
const L = { holderCol: 'litter', holderPrefix: 'L', holderMany: 'litters' };
export const UNITS = [
  ['litter-mean', { kind: 'number', sexQ: 'allow', ...lit(6, 4) }, { kind: 'number', sides: two, effects: [0, 2], holders: [6, 6], per: 4, sexes: true, sexShare: 0.2, typical: 25, sd: 4, icc: 0.45, ...L }],
  ['litter-ancova', { kind: 'number', sexQ: 'allow', when: 'startend', ...lit(7, 4) }, { kind: 'number', start: true, sides: two, effects: [0, 2], holders: [7, 7], per: 4, sexes: true, sexShare: 0.2, typical: 25, sd: 3, icc: 0.45, rho: 0.5, ...L }],
  ['litter-share', { kind: 'yesno', ...lit(8, 5) }, { kind: 'yesno', sides: two, effects: [0, 25], holders: [8, 8], per: 5, typical: 30, icc: 0.45, ...L }],
  ['litter-3', { kind: 'number', amounts: 'amounts', ...lit(5, 3) }, { kind: 'number', sides: three, effects: [0, 1, 2], holders: [5, 5, 5], per: 3, typical: 10, sd: 2, icc: 0.45, ...L }],
  ['father-count', { kind: 'count', sexApart: false, holders: { shared: true, H: 12, perSide: 6, per: 4 }, words: FW }, { kind: 'count', sides: two, effects: [0, 6], holders: [6, 6], per: 4, typical: 20, sd: 6, icc: 0.45, holderCol: 'father', holderPrefix: 'F', holderMany: 'fathers' }],
  ['pool-welch', { kind: 'number', ...row('pool', 'pool', 'pools', 6) }, { kind: 'number', sides: two, effects: [0, 1.5], sizes: [6, 6], typical: 20, sd: 2, idPrefix: 'P' }],
  ['pool-mw', { kind: 'score', ...row('pool', 'pool', 'pools', 5) }, { kind: 'score', sides: two, effects: [0, 1], sizes: [5, 5], typical: 3, sd: 1, lowest: 1, highest: 5, idPrefix: 'P' }],
  ['whole-c32-start', { kind: 'number', sexQ: 'allow', sexApart: true, when: 'startend', ...row('whole', 'cage', 'cages', 6, { mixedSex: false }) }, { kind: 'number', start: true, sides: two, effects: [0, 2], sizes: [6, 6], sexes: true, sexShare: 0.2, typical: 25, sd: 2, rho: 0.5, idPrefix: 'H' }],
  ['whole-mixed', { kind: 'number', sexQ: 'allow', ...row('whole', 'team', 'teams', 7, { mixedSex: true }) }, { kind: 'number', sides: two, effects: [0, 2], sizes: [7, 7], typical: 25, sd: 3, idPrefix: 'H' }],
  ['whole-yesno', { kind: 'yesno', ...row('whole', 'cage', 'cages', 12) }, { kind: 'yesno', sides: two, effects: [0, 30], sizes: [12, 12], typical: 30, idPrefix: 'H' }],
  ['poolheld', { kind: 'number', holders: { shared: true, H: 12, perSide: 6, per: 2 } }, { kind: 'number', sides: two, effects: [0, 1.5], holders: [6, 6], per: 2, typical: 20, sd: 2, icc: 0.2 }],
].map(([name, facts, spec], i) => ({ name, facts: { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, ...facts, amounts: facts.amounts || 'one' }, spec: { seed: 5000 + i, ...spec } }));
