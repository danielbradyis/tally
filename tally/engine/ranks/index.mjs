// Tally engine, ranks (RT core and its cheap wrappers). Nothing in Tally loads this yet.
//   const R = await load();   // also loads the distributions module, which the large-sample P values need
// Exact and Monte Carlo results need no load(): import the functions directly (friedmanPosthoc needs load()).
import { loadDist } from './core.mjs';
import { signedRank, mannWhitney } from './wilcoxon.mjs';
import { fisherFreemanHalton, mantelHaenszel, hardyWeinberg } from './tables.mjs';
import { hodgesLehmann, jonckheere, cochranArmitage, page, kendallW } from './trend.mjs';
import { ordinalAssociation, kendallTauB } from './assoc.mjs';
import { mannKendall, theilSen, pettitt } from './series.mjs';
import { quade, friedmanExact, friedmanPosthoc, loadMvt } from './blocks.mjs';
import { breslowDay } from './strata.mjs';

export { RanksError, subsetSumDist, signSumDist, makeRng } from './core.mjs';
export { signedRank, mannWhitney, fisherFreemanHalton, mantelHaenszel, hardyWeinberg, hodgesLehmann, jonckheere, cochranArmitage, page, kendallW,
  ordinalAssociation, kendallTauB, mannKendall, theilSen, pettitt, quade, friedmanExact, friedmanPosthoc, breslowDay };

export async function load(source) {
  await loadDist(source);
  await loadMvt(source);
  return { signedRank, mannWhitney, fisherFreemanHalton, mantelHaenszel, hardyWeinberg, hodgesLehmann, jonckheere, cochranArmitage, page, kendallW,
  ordinalAssociation, kendallTauB, mannKendall, theilSen, pettitt, quade, friedmanExact, friedmanPosthoc, breslowDay };
}
