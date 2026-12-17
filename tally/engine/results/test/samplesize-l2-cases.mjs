// Plan-novice L2 (10 Dec 2026): cases for the unit-of-experiment rule (M0) and the loss allowance (M9). Engine numbers come from
// samplesize-l2-engine.mjs; the independent numbers from samplesize-l2-ref.py (SciPy). Same names in both.
export const CASES = {
  loss_groups_10: { design: 'groups', k: 2, sd: 1, difference: 1, power: 0.8, loss: 0.1 },
  loss_groups_15_90: { design: 'groups', k: 3, sd: 2, difference: 1.5, power: 0.9, loss: 0.15 },
  loss_paired_20: { design: 'paired', k: 2, sdDiff: 1, difference: 0.5, power: 0.8, loss: 0.2 },
  loss_props_10: { design: 'proportions', k: 2, p1: 0.3, p2: 0.5, power: 0.8, loss: 0.1 },
  holders_props: { design: 'proportions', k: 2, p1: 0.3, p2: 0.5, power: 0.8, unitHolder: true, m: 25, icc: 0.05 },
  holders_props_cv: { design: 'proportions', k: 2, p1: 0.3, p2: 0.5, power: 0.8, unitHolder: true, m: 25, icc: 0.05, cv: 0.4 },
  holders_survival: { design: 'survival', k: 2, controlDead: 0.5, treatedDead: 0.25, power: 0.8, unitHolder: true, m: 6, icc: 0.2 },
  three_level_props: { design: 'proportions', k: 2, p1: 0.4, p2: 0.6, power: 0.8, unitHolder: true, levels: { n1: 5, n2: 4, rho1: 0.3, rho2: 0.1 } },
  holders_floor: { design: 'holders', k: 2, sd: 1, difference: 3, m: 5, icc: 0.1, power: 0.8, minHolders: 4 },
  holders_loss: { design: 'holders', k: 2, sd: 1, difference: 1, m: 4, icc: 0.2, power: 0.8, loss: 0.1 },
};
