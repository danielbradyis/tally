// Power by simulation for any engine analysis (catalogue 26.4, rest): a seeded runner over a grid of
// sample sizes, on top of power.mjs (binomial estimate of a rejection rate; Wilson interval).
//   createPlannedPower({ dist }).run({ generate(n, rng, tools), analyse(data, tools), pick, alpha,
//     seed, sims, ns, maxFailed })
// generate(n, ...) makes one data set of size n (the caller says what n counts: per group, rows ...).
// analyse(data) calls an engine analysis and returns its result object as is.
// pick: how to read the decision from that result: a function (result -> P value | {p} | {reject}),
//   or a path string such as 'p' or 'coefficients.1.p' (dots step into objects and arrays).
// Failures: a throw, a result with a non-null `reason` (the engine's refusal code), or a P value that
//   is not a number in [0, 1] is a failed analysis: not a rejection, counted in `failed` and by code
//   in `reasons` (error.code, result.reason, or 'no-p-value'). Power is over all sims (a failure is
//   a study that gives no result). A row with failed / sims above maxFailed (default 0.05) gets
//   warning 'many-failed-analyses'.
// Fixed N only (sims, default 2,500: Monte Carlo SE at most 0.01): the published power is never from
//   a sequential stopping rule (see power.mjs). Every n starts from the same seed (reproducible), but
//   the rows are not common random numbers: each sim uses a different number of draws per n.
//   ns is sorted ascending. A throw inside pick is noted as 'pick-error'; pick may return a boolean
//   (true = reject).
// Result: { rows: [{ n, power, mcSe, interval, sims, rejections, failed, reasons, warning }], alpha,
//   seed, generator, level, firstReaching(target) }; firstReaching gives the first n whose power
//   estimate reaches target, and `clear` false when that n's interval still contains the target.
import { createPower } from './power.mjs';

const bad = m => { throw new Error('plannedPower: ' + m); };

export function pickPath(result, path) {
  let v = result;
  for (const k of String(path).split('.')) { if (v == null) return undefined; v = v[k]; }
  return v;
}

export function createPlannedPower({ dist } = {}) {
  const pw = createPower({ dist });
  function run(o = {}) {
    const { generate, analyse, pick = 'p' } = o;
    if (typeof generate !== 'function' || typeof analyse !== 'function') bad('generate and analyse must be functions');
    if (typeof pick !== 'function' && typeof pick !== 'string') bad('pick must be a function or a path such as "p"');
    const ns = o.ns ?? bad('ns (the sample sizes) is needed');
    if (!Array.isArray(ns) || ns.length === 0 || ns.some(n => !Number.isInteger(n) || n < 1)) bad('ns must be whole numbers of at least 1');
    const grid = [...new Set(ns)].sort((a, b) => a - b);
    const sims = o.sims ?? 2500, seed = o.seed ?? 1, alpha = o.alpha ?? 0.05, level = o.level ?? 0.95, maxFailed = o.maxFailed ?? 0.05;
    let generator = null;
    const rows = grid.map(n => {
      const reasons = {};
      const note = code => { reasons[code] = (reasons[code] ?? 0) + 1; };
      const r = pw.run({
        alpha, level, seed, sims,
        generate: (rng, tools) => generate(n, rng, tools),
        analyse: (data, tools) => {
          let res;
          try { res = analyse(data, tools); } catch (e) { note(e && e.code ? String(e.code) : 'error'); return NaN; }
          if (res && typeof res === 'object' && res.reason != null) { note(String(res.reason)); return NaN; }
          let v;
          try { v = typeof pick === 'function' ? pick(res) : pickPath(res, pick); } catch (e) { note('pick-error'); return NaN; }
          if (typeof v === 'boolean') return { reject: v };
          const p = typeof v === 'number' ? v : v && typeof v === 'object' ? v.p : undefined;
          if (v && typeof v === 'object' && typeof v.reject === 'boolean') return v;
          if (!(Number.isFinite(p) && p >= 0 && p <= 1)) { note('no-p-value'); return NaN; }
          return p;
        },
      });
      generator = r.generator;
      return { n, power: r.power, mcSe: r.mcSe, interval: r.interval, sims: r.sims, rejections: r.rejections, failed: r.failed, reasons,
        warning: r.failed / r.sims > maxFailed ? 'many-failed-analyses' : null };
    });
    const firstReaching = target => {
      const row = rows.find(x => x.power >= target);
      return row ? { n: row.n, power: row.power, clear: row.interval.lower >= target } : null;
    };
    return { rows, alpha, seed, generator, level, sims, firstReaching };
  }
  return { run };
}
