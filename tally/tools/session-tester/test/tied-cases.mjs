// Tied to one side (12 November 2026): the fixed cases. Each: [name, facts for choice.js, spec for dummy.js, change].
// The first twelve get no test and are described; the last two are the partial cases that keep a test.
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const two = ['side A', 'side B'], three = ['side A', 'side B', 'side C'], room = [{ label: 'the room', col: 'room', kept: true }];
const H = { shared: true, perSide: 5, per: 4 };
export const TIED = [
  ['number', { kind: 'number' }, { kind: 'number', sides: two, effects: [0, 1.5], sizes: [11, 13], typical: 20, sd: 2 }],
  ['number-3', { kind: 'number', amounts: 'amounts' }, { kind: 'number', sides: three, effects: [0, 1, 2], sizes: [10, 12, 9], typical: 5, sd: 1.2 }],
  ['number-start', { kind: 'number', when: 'startend' }, { kind: 'number', start: true, sides: two, effects: [0, 2], sizes: [12, 12], typical: 25, sd: 2, rho: 0.6 }],
  ['holders-mean', { kind: 'number', holders: H }, { kind: 'number', sides: two, effects: [0, 1], holders: [5, 5], per: 4, typical: 10, sd: 2, icc: 0.2 }],
  ['holders-share', { kind: 'yesno', holders: H }, { kind: 'yesno', sides: two, effects: [0, 25], holders: [5, 5], per: 4, typical: 30, icc: 0.2 }],
  ['holders-median', { kind: 'count', holders: H }, { kind: 'count', sides: two, effects: [0, 5], holders: [5, 5], per: 4, typical: 20, sd: 6, icc: 0.2 }],
  ['yesno', { kind: 'yesno' }, { kind: 'yesno', sides: two, effects: [0, 30], sizes: [20, 22], typical: 30 }],
  ['category', { kind: 'category' }, { kind: 'category', sides: two, effects: [0, 0], sizes: [40, 40] }],
  ['time', { kind: 'time' }, { kind: 'time', sides: two, effects: [0, 6], sizes: [20, 20], typical: 10, followUp: 20 }],
  ['cross-number', { kind: 'number', cross: 'both' }, { kind: 'number', cross: true, sides: two, effects: [0, 1], sizes: [14], typical: 50, sd: 5, rho: 0.6 }],
  ['cross-yesno', { kind: 'yesno', cross: 'both' }, { kind: 'yesno', cross: true, sides: two, effects: [0, 25], sizes: [40], typical: 40, rho: 0.5 }],
  ['score', { kind: 'score' }, { kind: 'score', sides: two, effects: [0, 1], sizes: [15, 14], typical: 3, sd: 1, lowest: 1, highest: 5 }],
  // several rooms on each side, each with one side only: the room is the unit (the holder column is renamed to room)
  ['unit', { kind: 'number', tied: [{ label: 'the room', col: 'room', levels: [4, 4] }] }, { kind: 'number', sides: two, effects: [0, 1], holders: [4, 4], per: 5, typical: 10, sd: 2, icc: 0.1 }, 'rename'],
  // room 1 holds both sides, room 2 only side A: the additive model, in which only room 1 carries the comparison
  ['partial', { kind: 'number', tied: [{ label: 'the room', col: 'room', levels: [2, 1], shared: 1 }] }, { kind: 'number', sides: two, effects: [0, 1.5], sizes: [16, 16], blocks: [{ col: 'room', share: 0.1 }], typical: 20, sd: 2 }, 'drop'],
].map(([name, facts, spec, change], i) => ({ name, change, facts: { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, tied: room, ...facts }, spec: { seed: 3000 + i, tiedCols: change ? [] : ['room'], ...spec } }));
export function dataset(D, c) {
  const d = D.make(c.spec);
  if (c.change === 'rename') d.columns[d.columns.indexOf('holder')] = 'room';
  if (c.change === 'drop') { const s = d.columns.indexOf('side'), r = d.columns.indexOf('room'); d.rows = d.rows.filter(q => !(q[s] === 'side B' && q[r] === 'room 2')); }
  return d;
}
