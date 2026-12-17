// Quality control engine, step 3 part 1 (catalogue 22.1 to 22.6). Needs the distributions module:
//   const dist = await loadDist(); const qc = createQc({ dist });
import { createConstants, c4 } from './constants.mjs';
import { createCharts } from './charts.mjs';
import { createCapability } from './capability.mjs';
import { runRules, RULE_SETS, DEFAULT_RULE_SET } from './rules.mjs';
import { pareto } from './pareto.mjs';
import { createShortRun } from './shortrun.mjs';
import { multiVari } from './multivari.mjs';
import { createTrend } from './trend.mjs';
import { dissolution, createDissolution } from './dissolution.mjs';
import { createMsd } from './msd.mjs';
import { contentUniformity, referenceValue } from './uniformity.mjs';
import { proficiencyScores } from './proficiency.mjs';
import { algorithmA, robustProficiency } from './robust.mjs';
import { createTimeWeighted, CUSUM_DEFAULTS, EWMA_DEFAULTS } from './timeweighted.mjs';
import { createArl } from './arl.mjs';
import { createGauge, GAUGE_DEFAULTS } from './gauge.mjs';

export function createQc({ dist, constants = createConstants(dist) }) {
  const charts = createCharts(constants);
  const { sigmaWithin, ...chartFns } = charts;
  const { cusum, ewma, cusumPhase2, ewmaPhase2 } = createTimeWeighted({ sigmaWithin });
  const diss = createDissolution({ dist });
  return { constants, ...chartFns, cusum, ewma, cusumPhase2, ewmaPhase2, arl: createArl({ dist }), gaugeRR: createGauge({ dist, constants }).gaugeRR, capability: createCapability({ dist, constants }), shortRun: createShortRun({ charts: chartFns, constants }), multiVari, trend: createTrend({ dist }), dissolution: diss.dissolution, msd: diss.msd, contentUniformity, proficiencyScores, algorithmA, robustProficiency, runRules, pareto, RULE_SETS, DEFAULT_RULE_SET };
}
export { dissolution, createDissolution, createMsd, contentUniformity, referenceValue, proficiencyScores, algorithmA, robustProficiency, multiVari, createShortRun, createTrend };
export { createTimeWeighted, createArl, createGauge, CUSUM_DEFAULTS, EWMA_DEFAULTS, GAUGE_DEFAULTS };
export { createConstants, c4, runRules, pareto, RULE_SETS, DEFAULT_RULE_SET };
