// refs-now (28 Nov 2026): entry points for the hand-written reference cases (cases-by-hand/). A case names an engine
// function by module and name; the parts of the engine that are built by a factory (createX({ la, dist })) cannot be named
// that way, so load() here builds them exactly as their own tests do and returns each function under a plain name. Wiring
// only: no number is worked out, changed or picked here beyond handing the stored arguments on and returning the result.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist, loadMvt } from '../lm/boost-dist.mjs';

let pending;
export function load() {
  if (!pending) pending = (async () => {
    const la = await loadLinalg(readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url)));
    const dist = await loadDist(), mvt = await loadMvt();
    const once = make => { let v; return () => (v ??= make()); };
    const part = (path, name, deps) => once(async () => (await import(path))[name](deps));
    const splitplot = part('../lm/splitplot.mjs', 'createSplitPlot', { la, dist });
    const wrappers = part('../lm/wrappers.mjs', 'createWrappers', { la, dist, mvt });
    const lm = part('../lm/lm.mjs', 'createLm', { la, dist });
    const glm = part('../glm/glm.mjs', 'createGlm', { la, dist });
    const nls = once(async () => { const nd = await (await import('../nls/boost-dist.mjs')).loadDist(); return (await import('../nls/nls.mjs')).createNls({ la, tInv: nd.tInv, fInv: nd.fInv, fSf: nd.fSf }); });
    const did = once(async () => (await import('../did/did.mjs')).createDid({ dist, lm: await lm(), glm: await glm() }));
    const power = once(async () => (await import('../power/power.mjs')).loadPower());
    const survival = part('../survival/survival.mjs', 'createSurvival', { la, dist });
    const qc = once(async () => (await import('../qc/index.mjs')).createQc({ dist: await (await import('../distributions/module/tally_dist.mjs')).load() }));
    const planning = once(async () => (await import('../planning/planning.mjs')).loadPlanning());
    const multivariate = part('../multivariate/multivariate.mjs', 'createMultivariate', { la, dist });
    const ordination = part('../multivariate/ordination.mjs', 'createOrdination', { la, dist });
    const emmiDispersion = once(() => createRequire(import.meta.url)('../../emmi/stats/dispersion.js'));
    return {
      // multivariate/multivariate.mjs: any of its functions by name (pca)
      multivariate: async (fn, ...args) => (await multivariate())[fn](...args),
      // multivariate/ordination.mjs: Box's M test of equal covariance matrices (rows of X, one group label per row)
      boxM: async (X, groups) => (await ordination()).boxM(X, groups),
      // emmi/stats/dispersion.js (refs-wire, 29 Nov 2026): Gries' DP (Gries 2008, not normalised) and Juilland's D of one
      // word; Emmi's own module, the one Tally ships, as it has no engine/ copy
      emmiDispersion: async (counts, sizes) => emmiDispersion().dispersion(counts, sizes),
      // planning/planning.mjs: any of its functions by name (sdFromSummary)
      planning: async (fn, ...args) => (await planning())[fn](...args),
      // qc/index.mjs: any function of createQc by name (capability, arl, the charts)
      qc: async (fn, ...args) => { const q = await qc(), f = fn.split('.').reduce((o, k) => o[k], q); return f(...args); },
      // did/did.mjs: any of its functions by name (goodmanBacon, attGt); and attGt followed by one aggregate
      did: async (fn, ...args) => (await did())[fn](...args),
      didAggregate: async (data, options, type, aggOptions) => { const d = await did(); return d.aggregate(d.attGt(data, options), type, aggOptions); },
      // power/power.mjs: any of its functions by name (one argument object)
      power: async (fn, ...args) => (await power())[fn](...args),
      // survival/survival.mjs: any of its functions by name; and per-transfer counts turned into rows, then Kaplan-Meier on them
      survival: async (fn, ...args) => (await survival())[fn](...args),
      transfersKm: async (input, options) => { const sv = await survival(), rows = sv.fromTransfers(input); return { totals: rows.totals, km: sv.km({ time: rows.rows.time, event: rows.rows.event, group: rows.rows.group }, options) }; },
      // nls/nls.mjs: a curve fit, the profile-likelihood interval of one parameter, the dose that gives p percent
      nlsFit: async (model, x, y, options) => (await nls()).fit(model, x, y, options),
      nlsProfile: async (model, x, y, options, name, profileOptions) => { const n = await nls(); return n.profile(n.fit(model, x, y, options), name, profileOptions); },
      nlsEd: async (model, x, y, options, p, edOptions) => { const n = await nls(); return n.ed(n.fit(model, x, y, options), p, edOptions); },
      // lm/lm.mjs and glm/glm.mjs: a smaller model tested against a larger one that contains it (F test; likelihood ratio)
      lmCompare: async (small, big, data) => { const m = await lm(); return m.compare(m.fit(small, data), m.fit(big, data)); },
      glmCompare: async (small, big, data) => { const m = await glm(); return m.compare(m.fit(small, data), m.fit(big, data)); },
      // lm/wrappers.mjs: Dunnett's comparisons with a control (the first list is the control)
      dunnett: async (groups, options) => (await wrappers()).dunnett(groups, options),
      // lm/lm.mjs: the linear model fit (coefficients with standard errors and intervals) and its ANOVA table
      lmFit: async (model, data) => (await lm()).fit(model, data),
      lmAnova: async (model, data, options) => { const m = await lm(); return m.anova(m.fit(model, data), options); },
      // lm/splitplot.mjs: aov with error strata
      splitPlotAov: async (model, data) => (await splitplot()).aov(model, data),
      // lm/wrappers.mjs: randomised complete blocks, block fixed (default) or random ({ random: true })
      rcbd: async (data, options) => (await wrappers()).rcbd(data, options),
      // results/superiority.mjs: the interval of the probability of superiority by a named method
      superiority: async (y, x, options) => (await import('../results/superiority.mjs')).superiorityInterval(y, x, options, { tInv: (p, df) => (df === Infinity ? dist.normInv(p) : dist.tInv(p, df)) }),
    };
  })();
  return pending;
}
