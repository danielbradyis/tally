// Seeded null simulation of every clustered or holder-level method in results/ (not part of `npm test`).
//   node test/cluster-audit.mjs [runs] [names] > part.json   (names: a,b or prefix*; one JSON line per cell on stderr)
//   node test/cluster-audit.mjs join part1.json ... > test/cluster-audit.json
//   node test/cluster-audit.mjs dump <method> <cell index> <n> > sets.json   (data sets for make_refs_cluster_audit.R)
// Question: with no true effect, how often does the main P fall below 0.05, at 3, 5, 8 and 20 holders (clusters) a side?
// Stage 1: each cell runs until `runs` (1,000) results have a P (at most 5 x runs data sets; fewer: `underpowered`);
// refusals and withheld tests are counted (`refused`, `noP`, `reasons`), and `typeI` is rejections among results with a P
// (`typeIAll`: among all data sets). Stage 2: a cell at or above 0.055 is run again on a fresh seed (2,000 to 10,000
// results by speed) and judged on that rerun alone: `liberal` (typeI - 2 MC SE > 0.055), `ok` (typeI + 2 MC SE <= 0.06),
// else `inconclusive`; a cell under 0.055 in stage 1 is `not_flagged`. `icc` is the share of variance between holders
// on the scale in `iccScale`. Design reviewed once (independent reviewer, 19 November: unbalanced holder counts, unequal
// holder variance, rare outcomes, heavy censoring, skew, tied times, 50 units a holder and independent streams added).
// Very unequal holder sizes ('v') added the same day after another session found CR2 liberal with them.
// Left out (other sessions own them, 19 November): survival max-t (3+ groups), vialfrailty, clusteredcat, crossovertime
// with holders, threefactor.
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
const ARG = process.argv.slice(2), MODE = ['dump', 'join', 'probe'].includes(ARG[0]) ? ARG[0] : 'run';
const SEED = 20261119, ALPHA = 0.05, LINE = 0.055, OK_LINE = 0.06;
if (MODE === 'join') {   // parts: the JSON a run prints, or its stderr lines; the first row of a cell wins
  const seen = new Set(), cells = ARG.slice(1).flatMap(f => { const t = readFileSync(f, 'utf8').trim(); return t.startsWith('{"cells"') ? JSON.parse(t).cells : t.split('\n').filter(Boolean).map(l => JSON.parse(l)); })
    .filter(c => { const k = c.method + '#' + c.cell; if (seen.has(k)) return false; seen.add(k); return true; });
  const methods = {}; for (const c of cells) { methods[c.method] = { id: c.id, file: c.file, test: c.test, holderUnit: c.holderUnit, iccScale: c.iccScale }; for (const k of ['seconds', 'id', 'file', 'test', 'holderUnit', 'iccScale']) delete c[k]; }
  const by = v => cells.filter(c => c.verdict === v).map(c => c.method + '#' + c.cell);
  console.log(JSON.stringify({ made: 'cluster-audit.mjs', date: '2026-11-19', seed: SEED, alpha: ALPHA, line: LINE,
    rule: 'stage 2 rerun of every cell at or above the line; liberal when typeI - 2 mcse > line, ok when typeI + 2 mcse <= ' + OK_LINE,
    notes: ['mmrm cells 0 to 15 and mmrm_threshold cells 0 to 9 were run before repeated.mjs withheld the test (subjects - groups - covariates <= visits); the later cells after it, so a withheld cell there has no P',
      'stratlogrank_cluster was not run in full (the stratified route is being withheld and fixed by another session, strat-cr2); 400 data sets of its cell 0 through make_refs_cluster_audit.R gave 0.12',
      'holders and crossover3 got cautions after these runs; their P is unchanged'],
    liberal: by('liberal'), inconclusive: by('inconclusive'), methods }, null, 1).slice(0, -2) + ',\n "cells": [\n' + cells.map(c => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}');
  process.exit(0);
}
const A = await load();
const N = MODE === 'run' ? Number(ARG[0]) || 1000 : Number(ARG[3]) || 200, ONLY = MODE === 'run' ? ARG[1] || null : ARG[1];

// sfc32, seeded from a hash of (seed, method name, cell index, stage): one independent stream per cell and stage
function rng(key) {
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) { h = Math.imul(h ^ key.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  const next = () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^= h >>> 16) >>> 0; };
  let a = next(), b = next(), c = next(), d = next();
  const r = () => { a |= 0; b |= 0; c |= 0; d |= 0; const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 20; i++) r();
  return r;
}
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const pois = (r, mu) => { if (mu > 50) return Math.max(0, Math.round(mu + Math.sqrt(mu) * norm(r))); const L = Math.exp(-mu); let k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; };
const expo = (r, rate) => -Math.log(1 - r()) / rate;
// units in holder h of G: 'u' 3 to 15 at random; 'v' very unequal, the first quarter of a group's holders 25 and the rest 6 (at 8: 2 of 25, 6 of 6)
const size = (r, m, h, G) => (m === 'u' ? 3 + Math.floor(r() * 13) : m === 'v' ? (h < Math.ceil(G / 4) ? 25 : 6) : m);
const GS = [3, 5, 8, 20], ICCS = [0, 0.05, 0.3];
// holders in group j (`ratio`: the second group has ratio x G) and the holder ICC in group j (`het`: 0.3 in the first, smaller, group and 0.05 in the second)
const nH = (sc, j) => (j === 1 && sc.ratio ? sc.ratio * sc.G : sc.G), rho = (sc, j) => (sc.het ? (j === 0 ? 0.3 : 0.05) : sc.icc);
// SD of a normal holder effect on the logit scale for latent ICC x (residual variance pi^2 / 3; on the 0/1 scale about 0.03 and 0.2)
const tauLogit = x => Math.sqrt(x * (Math.PI * Math.PI / 3) / (1 - x));
// SD on the log mean of a count giving about that ICC of the counts at mean 4 to 6 (0.75: a heavy level, SD 0.6)
const tauCount = x => ({ 0: 0, 0.05: 0.09, 0.3: 0.27, 0.75: 0.6 })[x];
// SD of a normal log-frailty on the log hazard: none, small, large
const tauLog = x => ({ 0: 0, 0.05: 0.25, 0.3: 0.6 })[x];
const grid = (ms, extra = {}, iccs = ICCS) => { const c = []; for (const m of ms) for (const icc of iccs) for (const G of GS) c.push({ G, m, icc, ...extra }); return c; };
const main = res => (res && res.test && Number.isFinite(res.test.p) ? res.test.p : null);

// ---- generators: each returns [input, options] for the id ------------------------------------------------------
// clustered (gee.mjs): units in holders, k groups. `rare`: yes about 8%, or counts with mean 0.5; `skew`: exp of the measure
function genClustered(r, sc) {
  const { m, outcome, k = 2 } = sc, groups = Array.from({ length: k }, (_, j) => 'g' + j), rows = [];
  for (let j = 0; j < k; j++) for (let h = 0; h < nH(sc, j); h++) {
    const z = norm(r), n = size(r, m, h, nH(sc, j)), x = rho(sc, j);
    for (let i = 0; i < n; i++) {
      let value;
      if (outcome === 'measure') { value = Math.sqrt(x) * z + Math.sqrt(1 - x) * norm(r); if (sc.skew) value = Math.exp(value); }
      else if (outcome === 'binary') value = +(r() < 1 / (1 + Math.exp(-((sc.rare ? -2.44 : -0.4) + tauLogit(x) * z))));
      else value = pois(r, (sc.rare ? 0.5 : 6) * Math.exp(tauCount(x) * z));
      rows.push({ group: groups[j], holder: 'h' + j + '_' + h, value });
    }
  }
  return [{ groups, rows }, { outcome }];
}
function genHolders(r, sc) {
  const [{ rows }] = genClustered(r, { ...sc, outcome: 'measure' });
  return [{ y: rows.map(q => q.value), g: rows.map(q => q.group), h: rows.map(q => q.holder) }, { response: 'y', group: 'g', holder: 'h' }];
}
// subjects measured at T times: random intercept and, with `slopeSd`, a random slope per unit of time; a common time trend
function genLong(r, sc, value) {
  const { m: T, slopeSd = 0, k = 2 } = sc, y = [], g = [], t = [], s = [];
  for (let j = 0; j < k; j++) for (let i = 0; i < nH(sc, j); i++) {
    const z = norm(r), b = slopeSd * norm(r);
    for (let v = 0; v < T; v++) { y.push(value(z, b, v, rho(sc, j))); g.push('g' + j); t.push(v); s.push('s' + j + '_' + i); }
  }
  return { y, g, t, s };
}
const genGeeslope = (r, sc) => [genLong(r, sc, sc.outcome === 'binary'
  ? (z, b, v, x) => +(r() < 1 / (1 + Math.exp(-((sc.rare ? -2.2 : -0.6) + 0.3 * v + tauLogit(x) * z + b * v))))
  : (z, b, v, x) => pois(r, (sc.rare ? 0.5 : 4) * Math.exp(0.15 * v + tauCount(x) * z + b * v))), { outcome: sc.outcome, response: 'y', group: 'g', time: 't', subject: 's' }];
const genGrowth = (r, sc) => [genLong(r, sc, (z, b, v, x) => { const e = 0.5 * v + Math.sqrt(x) * z + b * v + Math.sqrt(1 - x) * norm(r); return sc.skew ? Math.exp(e / 2) : e; }),
  { response: 'y', group: 'g', time: 't', subject: 's', slope: !!sc.fitSlope }];   // slope: false is the intercept model these cells were run with (the default before 19 November 2026)
// mmrm: T visits, truth AR(1) (rho 0, 0.3, 0.7 for icc 0, 0.05, 0.3) with the SD rising with the visit
function genMmrm(r, sc) {
  const { m: T, icc } = sc, a = icc === 0 ? 0 : icc === 0.05 ? 0.3 : 0.7, y = [], g = [], t = [], s = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < nH(sc, j); i++) {
    let e = norm(r);
    for (let v = 0; v < T; v++) { if (v) e = a * e + Math.sqrt(1 - a * a) * norm(r); y.push(10 + 0.5 * v + (1 + 0.25 * v) * e); g.push('g' + j); t.push('v' + v); s.push('s' + j + '_' + i); }
  }
  return [{ y, g, t, s }, { response: 'y', group: 'g', time: 't', subject: 's' }];
}
// survival in vials: log-normal vial frailty, deaths from day 15, median about 32, end of follow-up at day `end` (70: about 11%
// alive at the end; 30: about 55%); `ties`: deaths recorded on whole days
const deathDay = (r, lin) => 15 + expo(r, 0.04 * Math.exp(lin));
const seen = (d, sc) => { const end = sc.end || 70, t = sc.ties ? Math.ceil(d) : d; return [Math.min(t, end), +(t < end)]; };
function genKm(r, sc) {
  const { m, strata = 0 } = sc, time = [], event = [], group = [], cluster = [], st = [];
  for (let j = 0; j < 2; j++) for (let h = 0; h < nH(sc, j); h++) {
    const z = tauLog(rho(sc, j)) * norm(r), n = size(r, m, h, nH(sc, j)), block = strata ? h % strata : 0;
    for (let i = 0; i < n; i++) { const [t, e] = seen(deathDay(r, z + 0.5 * block), sc); time.push(t); event.push(e); group.push('g' + j); cluster.push('v' + j + '_' + h); st.push('b' + block); }
  }
  return [{ time, event, group, cluster, ...(strata ? { strata: st } : {}) }, {}];
}
// line x treatment in vials (G vials a cell), no interaction; main effects 0.4 and 0.3 (`noMain`: none): exact times
// (coxinteraction) or daily checks (icluster)
function genInter(r, sc) {
  const { G, m, icc, daily } = sc, end = sc.end || 70, time = [], event = [], la = [], fd = [], treatment = [], within = [], cluster = [];
  for (let w = 0; w < 2; w++) for (let a = 0; a < 2; a++) for (let h = 0; h < G; h++) {
    const z = tauLog(icc) * norm(r), n = size(r, m, h, G);
    for (let i = 0; i < n; i++) {
      const d = deathDay(r, z + (sc.noMain ? 0 : 0.4 * w + 0.3 * a)), [t, e] = seen(d, sc);
      time.push(t); event.push(e); la.push(d < end ? Math.ceil(d) - 1 : end); fd.push(d < end ? Math.ceil(d) : null);
      treatment.push('t' + a); within.push('w' + w); cluster.push('v' + w + a + '_' + h);
    }
  }
  return daily ? [{ lastAlive: la, foundDead: fd, treatment, within, cluster }, {}] : [{ time, event, treatment, within, cluster }, {}];
}
// crossovertime without holders: G subjects in each of the orders AB and BA, a time to an event in each period, a period effect
function genXtime(r, sc) {
  const { G, icc } = sc, end = sc.end || 30, time = [], event = [], subject = [], condition = [], period = [];
  for (let o = 0; o < 2; o++) for (let i = 0; i < G; i++) {
    const z = tauLog(icc) * 2 * norm(r);
    for (let p = 0; p < 2; p++) { const d = expo(r, 0.1 * Math.exp(z + 0.3 * p)); time.push(Math.min(d, end)); event.push(+(d < end)); subject.push('s' + o + '_' + i); condition.push(p === o ? 'A' : 'B'); period.push(p + 1); }
  }
  return [{ time, event, subject, condition, period }, { order: ['A', 'B'] }];
}
// splitsex (groups.mjs): both sexes in every holder, m of each sex; a holder effect (variance icc) and a holder x sex effect (icc / 2)
function genSplitsex(r, sc) {
  const { m } = sc, rows = [];
  for (let j = 0; j < 2; j++) for (let h = 0; h < nH(sc, j); h++) {
    const x = rho(sc, j), z = Math.sqrt(x) * norm(r);
    for (const sex of ['f', 'm']) { const zs = Math.sqrt(x / 2) * norm(r), n = size(r, m, h, nH(sc, j)); for (let i = 0; i < n; i++) { const v = (sex === 'f' ? 1 : 0) + z + zs + Math.sqrt(1 - x) * norm(r); rows.push({ side: 's' + j, holder: 'h' + j + '_' + h, sex, value: sc.skew ? Math.exp(v) : v }); } }
  }
  return [{ sides: ['s0', 's1'], rows }, {}];
}
// G subjects, 3 conditions in turn in the order LATIN[i % 6]: a subject effect, a period effect of 0.3 a period and, with
// `nonspherical`, condition SDs 0.5, 1, 2.5; `binary`: yes/no through a logit (cochranq)
const LATIN = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]];
function genRm(r, sc) {
  const { G, icc } = sc, sd = sc.nonspherical ? [0.5, 1, 2.5] : [1, 1, 1], groups = sd.map((_, c) => ({ name: 'c' + c, values: [] })), order = [];
  for (let i = 0; i < G; i++) {
    const z = norm(r), ord = LATIN[i % 6]; order.push(ord);
    sd.forEach((s, c) => { const v = 0.3 * ord.indexOf(c) + Math.sqrt(icc) * z + s * Math.sqrt(1 - icc) * norm(r); groups[c].values.push(sc.binary ? +(r() < 1 / (1 + Math.exp(-(tauLogit(icc) * z + 0.3 * ord.indexOf(c))))) : sc.skew ? Math.exp(v) : v); });
  }
  return [groups, order];
}
// 2 x 2 crossover: G subjects in each order, a subject effect and a period effect; `binary` for mainlandgart
function genXover(r, sc) {
  const { G, icc } = sc, groups = [{ name: 'A', values: [] }, { name: 'B', values: [] }], first = [];
  for (let o = 0; o < 2; o++) for (let i = 0; i < G; i++) {
    const z = norm(r); first.push(o);
    for (let c = 0; c < 2; c++) { const per = c === o ? 0 : 1; groups[c].values.push(sc.binary ? +(r() < 1 / (1 + Math.exp(-(tauLogit(icc) * z + 0.5 * per)))) : Math.exp(0.3 * per + Math.sqrt(icc) * z + Math.sqrt(1 - icc) * norm(r))); }
  }
  return [groups, { first }];
}
// icc (assoc.mjs): G units by 3 raters, no agreement beyond chance (the F test of rho = 0)
const genIcc = (r, { G }) => [[0, 1, 2].map(c => ({ name: 'r' + c, values: Array.from({ length: G }, () => 0.3 * c + norm(r)) })), {}];

// ---- methods: name, id, file, main test, cells, generator, P ---------------------------------------------------
const at = (cells, f) => cells.filter(f), hi = c => c.icc === 0.3;
const minHolm = res => { const ps = res.effect.pairs.map(e => e.pHolm).filter(Number.isFinite); return ps.length ? Math.min(...ps) : null; };
const KM = 'log_frailty_sd_0_0.25_0.6', SUBJ = 'subjects a group';
const METHODS = [
  ...['measure', 'binary', 'count'].map(outcome => ({ name: 'clustered_' + outcome, id: 'clustered', file: 'gee.mjs', test: 'GEE exchangeable, Mancl-DeRouen, t on G - p',
    iccScale: outcome === 'measure' ? 'outcome' : outcome === 'binary' ? 'latent_logit' : 'counts_about',
    cells: [...grid([4, 10], { outcome }, outcome === 'count' ? [0, 0.05, 0.3, 0.75] : ICCS), ...grid(['u'], { outcome }, [0.3]), ...grid([4], { outcome, ratio: 2, ...(outcome === 'measure' ? { het: true } : {}) }, [0.3]),
      ...(outcome === 'measure' ? [...grid([4], { outcome, skew: true }, [0.3]), ...grid([50], { outcome }, [0.05, 0.3])] : outcome === 'binary' ? [...grid([10], { outcome, rare: true }, [0.3]), ...grid([50], { outcome }, [0.05, 0.3])] : grid([10], { outcome, rare: true }, [0.3])), ...grid(['v'], { outcome }, [0.3])], gen: genClustered })),
  ...['measure', 'binary'].map(outcome => ({ name: 'clustered_' + outcome + '_3groups', id: 'clustered', file: 'gee.mjs', test: 'GEE, smallest Holm P of 2 against control', iccScale: outcome === 'measure' ? 'outcome' : 'latent_logit', cells: grid([4], { outcome, k: 3 }), gen: genClustered, p: minHolm })),
  ...['binary', 'count'].map(outcome => ({ name: 'geeslope_' + outcome, id: 'geeslope', file: 'geeslope.mjs', test: 'GEE group x time, Mancl-DeRouen, t on G - 4', iccScale: outcome === 'binary' ? 'latent_logit' : 'counts_about', unit: SUBJ,
    cells: [...grid([4, 6], { outcome }), ...grid([4], { outcome, slopeSd: 0.15 }, [0.3]), ...grid([4], { outcome, ratio: 2 }, [0.3]), ...grid([6], { outcome, rare: true }, [0.3])], gen: genGeeslope })),
  { name: 'geeslope_binary_3groups', id: 'geeslope', file: 'geeslope.mjs', test: 'GEE group x time, smallest Holm P of 2 against control', iccScale: 'latent_logit', unit: SUBJ, cells: grid([4], { outcome: 'binary', k: 3 }, [0.3]), gen: genGeeslope, p: minHolm },
  { name: 'holders', id: 'holders', file: 'mixed.mjs', test: 'REML random intercept, Kenward-Roger t', iccScale: 'outcome',
    cells: [...grid([4, 10]), ...grid(['u'], {}, [0.3]), ...grid([4], { ratio: 2, het: true }, [0.3]), ...grid([4], { skew: true }, [0.3]), ...grid([50], {}, [0.05, 0.3]), ...grid(['v'], {}, [0.3])], gen: genHolders },
  { name: 'holders_3groups', id: 'holders', file: 'mixed.mjs', test: 'REML random intercept, Kenward-Roger F', iccScale: 'outcome', cells: grid([4], { k: 3 }), gen: genHolders },
  { name: 'growth', id: 'growth', file: 'mixed.mjs', test: 'REML random intercept, Kenward-Roger F group x time', iccScale: 'outcome', unit: SUBJ,
    cells: [...grid([4, 6]), ...grid([4], { ratio: 2, het: true }, [0.3]), ...grid([4], { skew: true }, [0.3]), ...grid([4], { k: 3 }, [0.3])], gen: genGrowth },
  { name: 'growth_true_slopes_fit_intercept', id: 'growth', file: 'mixed.mjs', test: 'as growth; MISSPECIFIED: the data have subject slopes the default model leaves out', iccScale: 'outcome', unit: SUBJ, cells: grid([4, 6], { slopeSd: 0.3 }, [0.3]), gen: genGrowth },
  { name: 'growth_slope_option', id: 'growth', file: 'mixed.mjs', test: 'REML random intercept and slope, Kenward-Roger F group x time', iccScale: 'outcome', unit: SUBJ, cells: grid([4], { slopeSd: 0.3, fitSlope: true }, [0.3]), gen: genGrowth },
  { name: 'mmrm', id: 'mmrm', file: 'repeated.mjs', test: 'REML unstructured, Kenward-Roger (linear) F group x visit (a sensitivity)', iccScale: 'ar1_rho_0_0.3_0.7', unit: SUBJ, cells: [...grid([4]), ...grid([4], { ratio: 2 }, [0.3])], gen: genMmrm },
  // where the mmrm rule starts to hold: subjects a group by visits (the withhold rule of repeated.mjs rests on these cells;
  // with fewer than visits + 2 subjects in all the model cannot be fitted)
  ...[['mmrm_threshold', null], ['mmrm_threshold_last_visit_pair', res => { const q = res.effect.pairs[res.effect.atLastTime.pairs[0]]; return q && Number.isFinite(q.p) ? q.p : null; }]].map(([name, p]) => ({ name, id: 'mmrm', file: 'repeated.mjs',
    test: p ? 'Kenward-Roger t, group difference at the last visit (unadjusted)' : 'as mmrm', iccScale: 'ar1_rho_0_0.3_0.7', unit: SUBJ, cells: [3, 4, 6].flatMap(T => [3, 4, 5, 6, 8].filter(G => 2 * G - 2 >= T).map(G => ({ G, m: T, icc: 0.3 }))), gen: genMmrm, ...(p ? { p } : {}) })),
  { name: 'icluster', id: 'icluster', file: 'icluster.mjs', test: 'GEE cloglog on daily checks, CR2 t on Bell-McCaffrey df (interaction)', iccScale: KM, unit: 'vials a cell',
    cells: [...at(grid([10], { daily: true }), c => c.G < 20), ...at(grid([10], { daily: true }, [0.3]), c => c.G === 20), ...at(grid([10], { daily: true, noMain: true }, [0.3]), c => c.G < 20), ...at(grid(['u'], { daily: true, end: 30 }, [0.3]), c => c.G < 20), ...at(grid(['v'], { daily: true }, [0.3]), c => c.G < 20)], gen: genInter },
  { name: 'kaplanmeier_cluster', id: 'kaplanmeier', file: 'survival.mjs', test: 'Cox, cluster.small (CR2 t), 2 groups', iccScale: KM,
    cells: [...grid([10, 20]), ...grid(['u'], {}, [0.3]), ...grid([10], { ratio: 2, het: true }, [0.3]), ...grid([10], { ties: true }, [0.3]), ...grid([10], { end: 30 }, [0.3]), ...grid(['v'], {}, [0.3])], gen: genKm },
  { name: 'stratlogrank_cluster', id: 'stratlogrank', file: 'survival.mjs', test: 'stratified Cox, cluster.small (CR2 t), 2 groups, 2 strata', iccScale: KM, cells: [...grid([10], { strata: 2 }), ...grid([10], { strata: 2, ties: true }, [0.3])], gen: genKm },
  { name: 'coxinteraction_cluster', id: 'coxinteraction', file: 'survival.mjs', test: 'Cox interaction, cluster.small (CR2 t)', iccScale: KM, unit: 'vials a cell',
    cells: [...grid([10], { daily: false }), ...grid([10], { daily: false, noMain: true, ties: true }, [0.3]), ...grid(['u'], { daily: false, end: 30 }, [0.3]), ...grid(['v'], { daily: false }, [0.3])], gen: genInter },
  { name: 'crossovertime_subjects', id: 'crossovertime', file: 'survival3.mjs', test: 'Cox stratified by subject, likelihood-ratio test (no holders)', iccScale: 'log_frailty_sd_0_0.5_1.2', unit: 'subjects an order', cells: [...grid([2]), ...grid([2], { end: 8 }, [0.3])], gen: genXtime },
  { name: 'splitsex_main', id: 'splitsex', file: 'groups.mjs', test: 'Welch t on holder means of the two sex means', iccScale: 'holder_variance', cells: [...grid([5]), ...grid(['u'], { ratio: 2, het: true }, [0.3]), ...grid([5], { skew: true }, [0.3])], gen: genSplitsex, p: res => main(res.main) },
  { name: 'splitsex_interaction', id: 'splitsex', file: 'groups.mjs', test: 'Welch t on holder female minus male differences', iccScale: 'holder_variance', cells: [...grid([5]), ...grid(['u'], { ratio: 2, het: true }, [0.3]), ...grid([5], { skew: true }, [0.3])], gen: genSplitsex, p: res => main(res.interaction) },
  { name: 'rmanova', id: 'rmanova', file: 'factorial.mjs', test: 'repeated measures F, Huynh-Feldt-Lecoutre, subject as block', iccScale: 'outcome', unit: 'subjects',
    cells: [...grid([3]), ...grid([3], { nonspherical: true }, [0.3])], gen: (r, sc) => [genRm(r, sc)[0], {}] },
  { name: 'crossover3', id: 'crossover3', file: 'paired.mjs', test: 'crossover F (subject, period, condition)', iccScale: 'outcome', unit: 'subjects',
    cells: [...grid([3], {}, [0.3]), ...grid([3], { nonspherical: true }, [0.3])], gen: (r, sc) => { const [g, order] = genRm(r, sc); return [g, { order }]; } },
  { name: 'friedman', id: 'friedman', file: 'paired.mjs', test: 'Friedman chi-squared, 3 conditions', iccScale: 'outcome', unit: 'subjects', cells: grid([3], { nonspherical: true }, [0.3]), gen: (r, sc) => [genRm(r, sc)[0], {}] },
  { name: 'cochranq', id: 'cochranq', file: 'tables.mjs', test: 'Cochran Q, 3 conditions', iccScale: 'latent_logit', unit: 'subjects', cells: grid([3], { binary: true }, [0.3]), gen: (r, sc) => [genRm(r, sc)[0], {}] },
  { name: 'xoverrank', id: 'xoverrank', file: 'paired.mjs', test: 'rank test of period differences, 2 x 2 crossover', iccScale: 'outcome', unit: 'subjects an order', cells: grid([2], {}, [0.3]), gen: genXover },
  { name: 'mainlandgart', id: 'mainlandgart', file: 'paired.mjs', test: 'Mainland-Gart, 2 x 2 crossover, yes/no', iccScale: 'latent_logit', unit: 'subjects an order', cells: grid([2], { binary: true }, [0.3]), gen: genXover },
  { name: 'icc', id: 'icc', file: 'assoc.mjs', test: 'F test of ICC = 0 (units as clusters)', iccScale: 'none', unit: 'units', cells: GS.map(G => ({ G, m: 3, icc: 0 })), gen: genIcc },
];

if (MODE === 'dump') {
  const M = METHODS.find(q => q.name === ONLY), ci = Number(ARG[2]), sc = M.cells[ci], r = rng([SEED, M.name, ci, 'dump'].join('|')), sets = [];
  for (let it = 0; it < N; it++) { const [input, options] = M.gen(r, sc), res = A[M.id](input, options); sets.push({ input, p: res.ok ? (M.p || main)(res) : null, reason: res.ok ? null : res.reason }); }
  console.log(JSON.stringify({ method: M.name, cell: sc, sets }));
  process.exit(0);
}
if (MODE === 'probe') {
  for (const M of METHODS) for (const sc of [M.cells[0], M.cells[M.cells.length - 1]]) { const [input, options] = M.gen(rng('probe'), sc), res = A[M.id](input, options); console.log(M.name, JSON.stringify(sc), res.ok, res.reason || '', 'P=', res.ok ? (M.p || main)(res) : null); }
  console.log('cells', METHODS.reduce((s, M) => s + M.cells.length, 0));
  process.exit(0);
}
// one stage of one cell: until `want` results have a P, at most 5 x want data sets
function stage(M, sc, ci, label, want) {
  const r = rng([SEED, M.name, ci, label].join('|')), reasons = {}, t0 = Date.now();
  let runs = 0, withP = 0, rej = 0, refused = 0, noP = 0;
  while (withP < want && runs < 5 * want) {
    runs++;
    const [input, options] = M.gen(r, sc), res = A[M.id](input, options);
    if (!res.ok) { refused++; reasons[res.reason] = (reasons[res.reason] || 0) + 1; continue; }
    const p = (M.p || main)(res);
    if (p == null) { noP++; const why = res.testReason || (res.effect && res.effect.reason) || 'no_p'; reasons[why] = (reasons[why] || 0) + 1; continue; }
    withP++; if (p < ALPHA) rej++;
  }
  const p = withP ? rej / withP : null, se = withP ? Math.sqrt(p * (1 - p) / withP) : null;
  return { runs, refused, noP, withP, typeI: withP ? +p.toFixed(4) : null, mcse: withP ? +se.toFixed(4) : null, typeIAll: +(rej / runs).toFixed(4), ...(withP < 0.9 * want ? { underpowered: true } : {}),
    ...(Object.keys(reasons).length ? { reasons } : {}), seconds: +((Date.now() - t0) / 1000).toFixed(1) };
}
const out = [];
for (const M of METHODS) {
  if (ONLY && !ONLY.split(',').some(f => M.name === f || (f.endsWith('*') && M.name.startsWith(f.slice(0, -1))))) continue;
  M.cells.forEach((sc, ci) => {
    if ((ARG[2] && ARG[2] !== '-' && String(sc.m) !== ARG[2]) || ci < (Number(ARG[3]) || 0)) return;   // third argument: only the cells with this units-per-holder code ('-': any); fourth: from this cell index
    const { G, m, icc, ...rest } = sc, s1 = stage(M, sc, ci, 'stage1', N);
    const row = { method: M.name, id: M.id, file: M.file, test: M.test, cell: ci, holders: G, holderUnit: M.unit || 'holders a group', unitsPerHolder: m === 'u' ? '3-15' : m === 'v' ? '25_in_a_quarter_6_in_the_rest' : m, icc, iccScale: M.iccScale, ...rest, ...s1 };
    if (s1.typeI != null && s1.typeI >= LINE) {
      const per = s1.seconds / s1.runs, s2 = stage(M, sc, ci, 'stage2', Math.max(2 * N, Math.min(10 * N, Math.round(300 / per / 100) * 100)));
      row.stage1 = { typeI: s1.typeI, mcse: s1.mcse, withP: s1.withP }; Object.assign(row, s2);
      row.verdict = s2.typeI - 2 * s2.mcse > LINE ? 'liberal' : s2.typeI + 2 * s2.mcse <= OK_LINE ? 'ok' : 'inconclusive';
    } else row.verdict = s1.typeI == null ? 'no_p' : 'not_flagged';
    out.push(row); console.error(JSON.stringify(row));
  });
}
console.log(JSON.stringify({ cells: out }));
