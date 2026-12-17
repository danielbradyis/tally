// Tally engine, multiplicity (STATS-LIST 5.5 to 5.8, 8.4). Nothing in Tally loads this yet.
// The P value adjustments need no load(); partial correlation needs the distributions module (see partial.mjs).
export { checkFamily, benjaminiHochberg, hochberg, hommel, fixedSequence, benjaminiYekutieli, benjaminiKriegerYekutieli, storeyQ,
  holm, bonferroni, sidak } from './adjust.mjs';   // holm, bonferroni, sidak: job stats-g5-s1 (10 Dec 2026), adjustP's numbers
export { adjustP } from '../lm/emm.mjs';
export { partialCorrelation, loadDist } from './partial.mjs';
