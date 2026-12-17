// Studies for the graph-table tests (job figure-fix, 5 Dec 2026): one per row of table 4.3.4 the figure page reaches.
// Values are made up for drawing only; the dose study follows a four-parameter curve (bottom 2, top 10, EC50 1, Hill 1).
// MIT License, Copyright (c) 2026 Daniel Brady.
const seq = (n, a, s) => Array.from({ length: n }, (_, i) => +(a + s * ((i * 7) % n) / n).toFixed(3));
const study = (planned, groups, extra = {}) => Object.assign({ own: true, title: 'Test', xTitle: extra.xTitle || 'Group', groupCol: -1, grouped: true,
  counted: { level: 'one', n: groups[0][1].length, rows: groups[0][1].length, averaged: false, column: '', one: 'mouse', many: 'mice' },
  measures: [{ id: 'm1', name: 'Weight', unit: 'g', groups: groups.map(([name, values]) => ({ name, values })) }], skipped: [], lefts: [], paired: false, planned }, extra);
const dose = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100].map(c => [String(c) + ' µM', [0, 1, 2].map(k => +(2 + 8 / (1 + 1 / c) + (k - 1) * 0.15).toFixed(3))]);
export const STUDIES = {
  two: study('welch', [['Control', seq(12, 10, 4)], ['Treated', seq(12, 12, 4)]]),
  paired: study('pairedt', [['Before', seq(10, 10, 3)], ['After', seq(10, 11, 3)]], { paired: true }),
  pairedRank: study('wilcoxon', [['Before', seq(10, 10, 3)], ['After', seq(10, 11, 3)]], { paired: true }),
  three: study('anova', [['A', seq(10, 10, 3)], ['B', seq(10, 11, 3)], ['C', seq(10, 12, 3)]]),
  rank: study('mannwhitney', [['Control', seq(12, 1, 20)], ['Treated', seq(12, 2, 30)]]),
  dose: study('fourpl', dose, { xTitle: 'Dose (µM)' }),
  relate: study('pearson', [['1', [2.1, 2.3]], ['2', [3.9, 4.2]], ['3', [6.1, 5.8]]]),
};
/* the spec's default for each row (table 4.3.4, first of "Best"; TF-G-2 for medians); paired: Daniel 2 Dec 2026 (NOTES.md) */
export const DEFAULTS = { two: 'dots', paired: 'lines', pairedRank: 'linesMedian', three: 'dots', rank: 'median', dose: 'curve', relate: 'scatter', regress: 'fit' };
