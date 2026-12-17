// Job learn-engine (1 Dec 2026): the statistics the Learn lessons show, from the old page engine (source/web/stats.js)
// and from the main engine (engine/results/index.mjs load()), on each lesson's own starting dots and on moved dots.
// The main engine's answers are computed first and are only then set beside the old ones. Shared by the compare test and
// by the report script; run alone: node tests/learn-engine-compare.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { load } from '../engine/results/index.mjs';
import { readFileSync } from 'node:fs';
await import('../source/web/stats.js');
globalThis.TALLY_EXAMPLES = { silkworm: readFileSync(new URL('../source/web/examples/silkworm.csv', import.meta.url), 'utf8') };
await import('../source/web/data.js');
const S = globalThis.Stats, D = globalThis.TallyData, r1 = v => D.round(v, 1);
export const A = await load();

const grp = (...lists) => lists.map((v, i) => ({ name: 'g' + i, values: v.slice() }));
/* what the engine says (computed first), in the form the lesson shows it */
export function fromEngine(a, b) {
  const w = A.welch(grp(a, b), {}), s = A.student(grp(a, b), {}), m = A.mannwhitney(grp(a, b), {});
  return { welch: { t: w.test.value, df: w.test.df, p: w.test.p, se: w.test.se, diff: w.effect.estimate, ci: w.effect.ci },
    student: { t: s.test.value, df: s.test.df, p: s.test.p, se: s.test.se },
    mw: { U: m.test.value, p: m.test.p, how: m.test.method, ps: m.superiority.estimate } };
}
export const oldOf = (a, b) => { const w = S.welch(b, a), s = S.studentT(b, a), m = S.mannWhitney(b, a);
  return { welch: { t: w.t, df: w.df, p: w.p, se: w.se, diff: w.diff, ci: w.ci }, student: { t: s.t, df: s.df, p: s.p, se: s.se }, mw: { U: m.U1, p: m.p, how: m.how, ps: m.ps } }; };
export function one(v) {
  const o = A.onesample([{ name: 'x', values: v }], { value: 0 }), k = v.length > 2 ? A.skewness([{ name: 'x', values: v }], {}) : null, g = o.groups[0];
  return { n: g.n, mean: g.mean, sd: g.sd, sem: o.test.se, ci: o.effect.ci, median: g.median, skew: k && k.ok ? k.skewness.G1 : null };
}
export const oneOld = v => { const d = S.describe(v); return { n: d.n, mean: d.mean, sd: d.sd, sem: d.sem, ci: d.ci, median: d.median, skew: d.skewness }; };
export const aovEng = G => { const a = A.anova(grp(...G), {}), t = a.test, ssw = t.mse * t.df[1], ssb = t.value * t.mse * t.df[0]; return { F: t.value, p: t.p, df1: t.df[0], df2: t.df[1], msw: t.mse, ssw, ssb, sst: ssb + ssw }; };
export const aovOld = G => { const a = S.anova(G); return { F: a.F, p: a.p, df1: a.df1, df2: a.df2, msw: a.msw, ssw: a.ssw, ssb: a.ssb, sst: a.sst }; };
export const pearEng = (x, y) => { const r = A.pearson(grp(x, y), {}); return { r: r.effect.estimate, p: r.test.p }; };
export const pearOld = (x, y) => { const r = S.pearson(x, y); return { r: r.r, p: r.p }; };

/* each lesson's starting dots, as learn.js makes them */
export function dots() {
  const out = {};
  out.pictures = [D.sample('normal', 30, S.rng(7), 100, 15).map(r1)];
  { const g = S.rng(21); out.param = [D.sample('normal', 8, g, 100, 15).map(r1), D.sample('normal', 8, g, 115, 15).map(r1)]; }
  { const g = S.rng(5); out.squares = [100, 115, 107.5].map(m => D.sample('normal', 5, g, m, 15).map(r1)); }
  { const r = S.rng(31); out.pvalue = [D.sample('normal', 8, r, 100, 15).map(r1), D.sample('normal', 8, r, 115, 15).map(r1)]; }
  out.paramSilk = [D.silk('Male', 'Control', 12).values.slice(), D.silk('Male', 'Compound X', 12).values.slice()];
  out.outliers = [D.silk('Male', 'Control', 6).values.slice(), D.silk('Male', 'Compound X', 6).values.slice()];
  { const g = S.rng(3), xs = [], ys = [], rho = 0.6; for (let i = 0; i < 800; i++) { const z1 = g.normal(), z2 = g.normal(), yz = rho * z1 + Math.sqrt(1 - rho * rho) * z2; xs.push(r1(30 + 4 * z1)); ys.push(r1(100 + 15 * yz)); } out.threed = [xs, ys]; }
  { const g = S.rng(42), mk = () => [0, 1].map(() => Array.from({ length: 6 }, () => { const e = 100 + 15 * g.normal(); return Array.from({ length: 3 }, () => r1(e + 4.5 * g.normal())); })); out.independence = mk(); }
  { const g = S.rng(61); out.variance = [Array.from({ length: 20 }, () => r1(100 + 10 * g.normal())), Array.from({ length: 5 }, () => r1(100 + 30 * g.normal()))]; }
  return out;
}
/* a few moved dots per lesson: one dot far away, one dot made a tie, the first value moved a little */
export const moved = a => { const m = a.map(v => v.slice()); m[0][0] = r1(m[0][0] + 40); const last = m[m.length - 1]; last[1] = last[0]; m[0][m[0].length - 1] = r1(m[0][1]); return m; };

const rel = (x, y) => (x === y ? 0 : Math.abs(x - y) / Math.max(1e-300, Math.abs(x), Math.abs(y)));
export function diffs(newer, older, path = '', tol = 1e-9) {
  const out = [];
  if (Array.isArray(newer)) newer.forEach((v, i) => out.push(...diffs(v, older[i], path + '[' + i + ']', tol)));
  else if (newer && typeof newer === 'object') for (const k of Object.keys(newer)) out.push(...diffs(newer[k], older[k], path + '.' + k, tol));
  else if (typeof newer === 'number' && typeof older === 'number') { if (rel(newer, older) > tol && Math.abs(newer - older) > 1e-12) out.push({ path, engine: newer, old: older }); }
  else if (newer !== older) out.push({ path, engine: newer, old: older });
  return out;
}
export function everything() {
  const d = dots(), rows = [];
  const add = (lesson, kind, label, engine, old) => rows.push({ lesson, kind, label, diffs: diffs(engine, old) });
  for (const [tag, set] of [['start', d], ['moved', Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v[0][0]) ? v.map((g, i) => g.map((l, j) => (i === 0 && j === 0 ? l.map((x, k) => (k === 0 ? r1(x + 40) : x)) : l))) : moved(v)]))]]) {
    add('pictures', tag, 'one sample', one(set.pictures[0]), oneOld(set.pictures[0]));
    add('generate', tag, 'one sample of 400', one(Array.from({ length: 400 }, (_, i) => 100 + 10 * Math.sin(i * 7.3) + (i % 11) ** 1.5)), oneOld(Array.from({ length: 400 }, (_, i) => 100 + 10 * Math.sin(i * 7.3) + (i % 11) ** 1.5)));
    for (const k of ['param', 'paramSilk', 'pvalue', 'outliers', 'variance']) add(k, tag, 'two groups', fromEngine(...set[k]), oldOf(...set[k]));
    add('squares', tag, 'three groups', aovEng(set.squares), aovOld(set.squares));
    add('threed', tag, 'Pearson r', pearEng(...set.threed), pearOld(...set.threed));
    const ex = set.independence;
    add('independence', tag, 'every weighing', fromEngine(ex[0].flat(), ex[1].flat()), oldOf(ex[0].flat(), ex[1].flat()));
    const av = e => e.map(l => l.reduce((s, v) => s + v, 0) / l.length);
    add('independence', tag, 'one per larva', fromEngine(av(ex[0]), av(ex[1])), oldOf(av(ex[0]), av(ex[1])));
  }
  return rows;
}
if (process.argv[1] && process.argv[1].endsWith('learn-engine-compare.mjs')) {
  for (const r of everything()) console.log(r.lesson, r.kind, r.label, r.diffs.length ? JSON.stringify(r.diffs) : 'same');
}
