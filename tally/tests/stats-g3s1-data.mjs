// Data for the screens of job stats-g3-s1 (10 Dec 2026): one sheet per design, each from the engine's own reference files, so the node and page tests
// are held against the referenced numbers, never the engine's output.
//   rcbd   3.6 and 3.7 randomised block: docs/research/2026-11-16 R reference values/refs-2.json case G1.rcbd.1 (statsmodels 0.15 anova_lm, blocks fixed;
//          the mixed-model F, df, P and variances), engine/lm/test/lm4-refs.json rcbd.aov.trt (R emmeans on aov with Error(block), blocks random)
//   latin  3.9 and 3.7 Latin square: refs-2.json G1.latinSquare.1 (statsmodels anova_lm; mixed model), lm4-refs.json latin.trt (R lmer, Kenward-Roger)
//   split  3.8 split plot: refs-2.json G1.splitPlot.1 (statsmodels sums of squares, strata F), lm4-refs.json sp.aov.forage and sp.aov.N (R emmeans on aov
//          with Error(block/forage))
//   strip  3.8 strip plot: engine/lm/test/data/gomez-stripplot.json (Gomez and Gomez 1984 Table 3.11, via agridat) and stripplot-refs.json (statsmodels
//          0.15 OLS with the strata as terms; MixedLM REML standard errors of differences)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync } from 'node:fs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const R2 = new Map(json('../docs/research/2026-11-16 R reference values/refs-2.json').cases.map(c => [c.id, c]));
const LM4 = json('../engine/lm/test/lm4-refs.json').cases;
const GOMEZ = json('../engine/lm/test/data/gomez-stripplot.json').data, STRIP = json('../engine/lm/test/stripplot-refs.json');

export const REF = {
  rcbd: { data: R2.get('G1.rcbd.1').args[0], expect: R2.get('G1.rcbd.1').expect, means: LM4['rcbd.aov.trt'] },
  latin: { data: R2.get('G1.latinSquare.1').args[0], expect: R2.get('G1.latinSquare.1').expect, means: LM4['latin.trt'] },
  split: { data: R2.get('G1.splitPlot.1').args[0], expect: R2.get('G1.splitPlot.1').expect, whole: LM4['sp.aov.forage'], sub: LM4['sp.aov.N'] },
  strip: { data: GOMEZ, table: STRIP.ols_table, sed: STRIP.mixedlm.sed },
};
const first = a => [...new Set(a.map(String))];
const ids = (n, p = 'P') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(2, '0'));
const LONG = { layout: 'long', differs: 'given', together: false };
/* a sheet: a plot code, the treatment (the group column), the other parts of the design (no label: picked on the "You chose" page), the measurement */
function sheet(id, n, trt, parts, y, unit) {
  const cols = [{ name: 'Plot', cells: ids(n) }, { name: trt[0], cells: trt[1].map(String) }].concat(parts.map(([name, v]) => ({ name, cells: v.map(String) })), [{ name: 'Yield (' + unit + ')', cells: y.map(String) }]);
  return { id, order: first(trt[1]), cols, roles: [{ role: 'id' }, { role: 'given' }].concat(parts.map(() => ({ role: 'none' })), [{ role: 'measure', unit }]), sheet: Object.assign({}, LONG) };
}
export const rcbdSheet = (unit = 'g') => { const d = REF.rcbd.data; return sheet('rcbd', d.y.length, ['Treatment', d.trt], [['Block', d.block]], d.y, unit); };
export const latinSheet = (unit = 'g') => { const d = REF.latin.data; return sheet('latin_square', d.y.length, ['Treatment', d.trt], [['Day', d.row], ['Position', d.col]], d.y, unit); };
export const splitSheet = (unit = 'g') => { const d = REF.split.data; return sheet('split_plot', d.y.length, ['Forage', d.forage], [['Block', d.block], ['Nitrogen', d.N]], d.y, unit); };
export const stripSheet = (unit = 'kg') => { const d = REF.strip.data; return sheet('strip_plot', d.yield.length, ['Variety', d.gen], [['Rep', d.rep], ['Nitrogen', d.nitro]], d.yield, unit); };
/* the parts picked on the "You chose" page for each sheet, as the plan's choice keeps them */
export const PICK = { rcbd: { designBlock: 'Block' }, latin_square: { designRow: 'Day', designCol: 'Position' }, split_plot: { designBlock: 'Block', designFactor2: 'Nitrogen' },
  strip_plot: { designBlock: 'Rep', designFactor2: 'Nitrogen' } };
