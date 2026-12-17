// Tally engine: the "Not sure" routes (plan-novice M3, 10 Dec 2026). MIT, Copyright (c) 2026 Daniel Brady.
// Every "Not sure" ends in a number: a table of n over a sensible range with ONE marked planning value, labelled
// "a convention, not your field's evidence" (Lenth 2001, Am Stat 55:187). The marked value is returned as `marked` (an index); the page
// never preselects it. The target is the smallest effect that matters to the user, never an earlier study's observed effect
// (Kraemer et al 2006; Albers and Lakens 2018; Statistics policy line 124). Values and references: engine/planning/NOTES.md.
//
//   const N = createNovice(P, size);   P power, size = the sample-size front door (samplesize.mjs size)
//   N.convention({ family, k, alpha, power, ...context })   -> { ok, family, what, scale, label: 'convention', ref, table: [{ value, n, ... }], marked, planning }
//   N.sdTable({ design, difference, sds: [low, mid, high] }) the SD as a pure guess: n at each
//   N.pairedRTable({ sd, difference })    paired r 0.3, 0.5, 0.7 (marked 0.5): n pairs for the SD of the differences sqrt(2 sd^2 (1 - r))
//   N.iccTable({ sd, difference, m })     holders: n holders at ICC 0.05, 0.2, 0.5 (marked 0.2)
//   N.holderReturn({ sd, difference, icc, ms })  the diminishing return of more subjects per holder: holders and subjects per group for each m
//   N.detectableAt({ design, n, sd, ... })  the effect the user's n can find (never lowers power)
// families: two_groups, paired, one, holders, several, interaction, proportions, counts, survival, correlation, spearman, regression, equivalence.
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const LABEL = 'convention';
const GRID = {
  two_groups: { what: 'd', values: [0.3, 0.5, 0.8, 1.0], marked: 0.5, ref: 'Cohen 1988 (medium d); Lenth 2001' },
  paired: { what: 'dz', values: [0.3, 0.5, 0.8, 1.0], marked: 0.5, ref: 'Cohen 1988 (dz of the differences, never d); Lenth 2001' },
  one: { what: 'd', values: [0.3, 0.5, 0.8, 1.0], marked: 0.5, ref: 'Cohen 1988; Lenth 2001' },
  holders: { what: 'd', values: [0.3, 0.5, 0.8, 1.0], marked: 0.5, ref: 'Cohen 1988 on the individual scale, design effect after (Donner and Klar 2000)' },
  several: { what: 'f', values: [0.1, 0.25, 0.4], marked: 0.25, ref: 'Cohen 1988 (medium f)' },
  interaction: { what: 'difference_of_differences_sd', values: [0.25, 0.5, 0.75, 1.0], marked: 0.5, ref: 'a difference of differences of 0.5 SD; interactions need about four times the n of a main effect (Gelman 2018; Lenth 2001)' },
  proportions: { what: 'h', values: [0.2, 0.35, 0.5, 0.8], marked: 0.5, ref: 'Cohen 1988 (medium h)' },
  counts: { what: 'rate_ratio', values: [1.25, 1.5, 2.0], marked: 1.5, ref: 'a rate ratio of 1.5 (a convention; Lenth 2001)' },
  survival: { what: 'hazard_ratio', values: [0.4, 0.5, 0.7], marked: 0.5, ref: 'a hazard ratio of 0.5 (a convention; Lenth 2001)' },
  correlation: { what: 'r', values: [0.2, 0.3, 0.5], marked: 0.3, ref: 'Cohen 1988 (medium r)' },
  spearman: { what: 'rho', values: [0.2, 0.3, 0.5], marked: 0.3, ref: 'Cohen 1988 (medium r), Spearman by Bonett and Wright 2000' },
  regression: { what: 'f2', values: [0.02, 0.15, 0.35], marked: 0.15, ref: 'Cohen 1988 (medium f2 = 0.15, share explained 0.13)' },
  equivalence: { what: 'margin_sd', values: [0.3, 0.5, 0.8], marked: 0.5, ref: 'no convention exists: the margin is the user\'s; 0.5 SD as a worked example (Lakens 2017)' },
};
export const GRIDS = GRID;

export function createNovice(P, size) {
  const alphaOf = (o) => (o.alpha === undefined ? 0.05 : o.alpha), powerOf = (o) => (o.power === undefined ? 0.8 : o.power);
  const nOf = (r) => (r && r.ok && num(r.perGroup) ? r.perGroup : (r && num(r.n) ? r.n : NaN));
  const hToP2 = (p1, h) => {   // Cohen's h = 2 asin sqrt(p2) - 2 asin sqrt(p1); the direction that stays inside 0 to 1
    const phi = Math.asin(Math.sqrt(p1)) + h / 2, down = Math.asin(Math.sqrt(p1)) - h / 2;
    return phi <= Math.PI / 2 ? Math.sin(phi) ** 2 : Math.sin(Math.max(down, 0)) ** 2;
  };
  const rowFor = {
    two_groups: (v, o) => nOf(size({ design: 'groups', k: o.k || 2, sd: 1, difference: v, alpha: alphaOf(o), power: powerOf(o), comparisons: o.comparisons, rank: o.rank })),
    paired: (v, o) => nOf(size({ design: 'paired', k: 2, sdDiff: 1, difference: v, alpha: alphaOf(o), power: powerOf(o), rank: o.rank })),
    one: (v, o) => nOf(size({ design: 'one', sd: 1, difference: v, alpha: alphaOf(o), power: powerOf(o), rank: o.rank })),
    holders: (v, o) => nOf(size({ design: 'holders', k: o.k || 2, sd: 1, difference: v, m: o.m, icc: o.icc, cv: o.cv === undefined ? 0.4 : o.cv, alpha: alphaOf(o), power: powerOf(o) })),
    several: (v, o) => P.anovaN({ k: o.k, f: v, alpha: alphaOf(o), power: powerOf(o) }).n,
    interaction: (v, o) => P.interactionN({ difference: v, sd: 1, alpha: alphaOf(o), power: powerOf(o) }).n,
    proportions: (v, o) => nOf(size({ design: 'proportions', k: o.k || 2, p1: o.p1 || 0.5, p2: hToP2(o.p1 || 0.5, v), alpha: alphaOf(o), power: powerOf(o), comparisons: o.comparisons })),
    counts: (v, o) => P.poissonRatesN({ rate1: o.rate1 || 1, rate2: (o.rate1 || 1) * v, alpha: alphaOf(o), power: powerOf(o), dispersion: o.dispersion }).n1,
    survival: (v, o) => { const c = o.controlDead || 0.5; return nOf(size({ design: 'survival', k: 2, controlDead: c, treatedDead: 1 - (1 - c) ** v, alpha: alphaOf(o), power: powerOf(o) })); },
    correlation: (v, o) => nOf(size({ design: 'correlation', r: v, alpha: alphaOf(o), power: powerOf(o) })),
    spearman: (v, o) => P.spearmanN({ r: v, alpha: alphaOf(o), power: powerOf(o) }).n,
    regression: (v, o) => P.regressionN({ p: o.p || 1, u: o.u || o.p || 1, f2: v, alpha: alphaOf(o), power: powerOf(o) }).n,
    equivalence: (v, o) => P.tostN({ design: 'parallel', diff: 0, margin: v, sd: 1, alpha: alphaOf(o), power: powerOf(o) }).n,
  };
  const extra = {
    proportions: (v, o) => ({ p2: hToP2(o.p1 || 0.5, v), p1: o.p1 || 0.5 }),
    survival: (v, o) => ({ treatedDead: 1 - (1 - (o.controlDead || 0.5)) ** v, controlDead: o.controlDead || 0.5 }),
    counts: (v, o) => ({ rate2: (o.rate1 || 1) * v }),
    regression: (v) => ({ shareExplained: v / (1 + v) }),   // R2 = f2 / (1 + f2)
  };
  function convention(o = {}) {
    const g = GRID[o.family], fn = rowFor[o.family];
    if (!g) return { ok: false, why: 'family' };
    if (o.family === 'holders' && !(Number.isInteger(o.m) && o.m >= 1 && num(o.icc))) return { ok: false, why: 'm_icc' };
    if (o.family === 'several' && !(Number.isInteger(o.k) && o.k >= 3)) return { ok: false, why: 'k' };
    if (o.family === 'proportions' && o.p1 !== undefined && !(o.p1 > 0 && o.p1 < 1)) return { ok: false, why: 'p1' };
    const table = g.values.map((value) => { const n = fn(value, o); return { value, n, ...(extra[o.family] ? extra[o.family](value, o) : {}) }; });
    if (!table.every((r) => num(r.n))) return { ok: false, why: 'not_computed' };
    const marked = g.values.indexOf(g.marked);
    return { ok: true, family: o.family, what: g.what, label: LABEL, ref: g.ref, table, marked, planning: { what: g.what, value: g.marked, n: table[marked].n }, alpha: alphaOf(o), power: powerOf(o),
      assumes: ['convention_not_evidence', 'target_is_smallest_effect_that_matters'] };
  }
  // The SD as a pure guess: n at a low, middle and high SD. The middle one is marked: with the smallest difference known, an SD of twice that
  // difference is d 0.5, the same convention as the d table (NOTES.md; the science reviewer may prefer the high one).
  function sdTable(o = {}) {
    const d = o.design === 'paired' ? 'paired' : o.design === 'one' ? 'one' : 'groups';
    if (!(num(o.difference) && o.difference > 0) || !Array.isArray(o.sds) || o.sds.length !== 3 || !o.sds.every((s) => num(s) && s > 0)) return { ok: false, why: 'input' };
    const table = o.sds.map((sd) => ({ sd, n: nOf(size({ design: d, k: o.k || 2, [d === 'paired' ? 'sdDiff' : 'sd']: sd, difference: o.difference, alpha: alphaOf(o), power: powerOf(o), comparisons: o.comparisons })) }));
    return { ok: true, label: LABEL, table, marked: 1, ref: 'the middle spread is d 0.5 when the SD is twice the difference (Cohen 1988); a pilot or a paper is better' };
  }
  function pairedRTable(o = {}) {
    if (!(num(o.sd) && o.sd > 0) || !(num(o.difference) && o.difference > 0)) return { ok: false, why: 'input' };
    const table = [0.3, 0.5, 0.7].map((r) => { const sdDiff = o.sd * Math.sqrt(2 * (1 - r)); return { r, sdDiff, n: nOf(size({ design: 'paired', k: 2, sdDiff, difference: o.difference, alpha: alphaOf(o), power: powerOf(o) })) }; });
    return { ok: true, label: LABEL, table, marked: 1, ref: 'r 0.5; a higher true r needs fewer pairs (sd_d = sd sqrt(2 (1 - r)))' };
  }
  function iccTable(o = {}) {
    if (!(num(o.sd) && o.sd > 0) || !(num(o.difference) && o.difference > 0) || !(Number.isInteger(o.m) && o.m >= 1)) return { ok: false, why: 'input' };
    const table = [0.05, 0.2, 0.5].map((icc) => ({ icc, n: nOf(size({ design: 'holders', k: o.k || 2, sd: o.sd, difference: o.difference, m: o.m, icc, cv: o.cv === undefined ? 0.4 : o.cv, alpha: alphaOf(o), power: powerOf(o) })) }));
    return { ok: true, label: LABEL, table, marked: 1, ref: 'ICC 0.2 (a convention; Adams 2004 found most between 0.01 and 0.1 in primary care, higher in animal and school work)' };
  }
  function holderReturn(o = {}) {
    if (!(num(o.sd) && o.sd > 0) || !(num(o.difference) && o.difference > 0) || !(num(o.icc) && o.icc >= 0 && o.icc < 1)) return { ok: false, why: 'input' };
    const ms = Array.isArray(o.ms) ? o.ms : [1, 2, 3, 5, 10, 20, 50];
    const rows = ms.map((m) => { const r = size({ design: 'holders', k: o.k || 2, sd: o.sd, difference: o.difference, m, icc: o.icc, cv: o.cv === undefined ? 0.4 : o.cv, alpha: alphaOf(o), power: powerOf(o) }); return { m, holders: nOf(r), subjects: r && r.ok ? r.subjectsPerGroup : NaN }; });
    return { ok: true, rows, floor: Math.min(...rows.map((r) => r.holders)) };
  }
  function detectableAt(o = {}) {
    const alpha = alphaOf(o), power = powerOf(o), n = o.n;
    if (!(Number.isInteger(n) && n >= 2)) return { ok: false, why: 'n' };
    if (['groups', 'holders'].includes(o.design) || o.design === undefined) {
      const sd = o.design === 'holders' && o.m ? o.sd * Math.sqrt((1 + ((((o.cv || 0) ** 2) + 1) * o.m - 1) * o.icc) / o.m) : o.sd;
      const r = P.tDetectable({ n, sd, alpha, comparisons: o.comparisons || 1, power });
      return r.ok ? { ok: true, detectable: r.detectable[0], unit: 'difference' } : { ok: false, why: r.reason };
    }
    if (o.design === 'paired' || o.design === 'one') {
      const at = (d) => P.tPower({ design: o.design === 'paired' ? 'paired' : 'one-sample', n, d, alpha }).power;
      let lo = 0, hi = 1; while (at(hi) < power && hi < 1e6) hi *= 2;
      for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) { const mid = (lo + hi) / 2; if (at(mid) >= power) hi = mid; else lo = mid; }
      return { ok: true, detectable: hi * (o.design === 'paired' ? o.sdDiff : o.sd), unit: 'difference' };
    }
    if (o.design === 'proportions') {
      const at = (p2) => P.propPower({ p1: o.p1, p2, n, alpha: alpha / (o.comparisons || 1) }).power;
      const up = o.p1 < 0.5; let lo = o.p1, hi = up ? 1 - 1e-9 : 1e-9;
      if (!(at(hi) >= power)) return { ok: false, why: 'beyond_range' };
      for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (at(mid) >= power) hi = mid; else lo = mid; }
      return { ok: true, detectable: Math.abs(hi - o.p1), p2: hi, unit: 'share' };
    }
    if (o.design === 'correlation') {
      let lo = 1e-6, hi = 0.999;
      if (!(P.corPower({ r: hi, n, alpha }).power >= power)) return { ok: false, why: 'beyond_range' };
      for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (P.corPower({ r: mid, n, alpha }).power >= power) hi = mid; else lo = mid; }
      return { ok: true, detectable: hi, unit: 'r' };
    }
    return { ok: false, why: 'design' };
  }
  return { convention, sdTable, pairedRTable, iccTable, holderReturn, detectableAt, GRIDS: GRID };
}
