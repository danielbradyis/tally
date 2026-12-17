// Job N (12 November 2026): stratified tests (coverage rows 62 to 64), crossovers with holders, three conditions in
// turn and counts over unequal exposure, against SciPy 1.18.1 and statsmodels 0.15.0 (fixtures/strata-refs.json,
// made by make_strata_refs.py from fixtures/strata-cases.json). Run from tally/:
//   node --test tools/session-tester/test/strata.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { STRATA } from './strata-cases.mjs';
const { C, D, A, T } = load(), fx = resolve(import.meta.dirname, 'fixtures');
const stored = JSON.parse(readFileSync(resolve(fx, 'strata-cases.json'), 'utf8')).cases, refs = JSON.parse(readFileSync(resolve(fx, 'strata-refs.json'), 'utf8')).cases;
const close = (got, want, what, rel = 1e-6) => { const g = [].concat(got).flat(), w = [].concat(want).flat(); assert.equal(g.length, w.length, what); g.forEach((x, i) => assert.ok(Math.abs(x - w[i]) <= Math.max(1e-9, rel * Math.abs(w[i])), `${what}: Tally ${x}, reference ${w[i]}`)); };
const line = (r, start) => { const l = r.lines.find(l => l[0] === start) || r.lines.find(l => l[0].startsWith(start)); assert.ok(l, `no line "${start}"`); return l[1]; };

test('the stored datasets are made again exactly from their seeds, and the choice is the stored one', () => {
  STRATA.forEach((c, i) => { assert.equal(JSON.stringify(D.make(c.spec)), JSON.stringify(stored[i].dataset), c.name); assert.equal(C.choose(c.facts).label, stored[i].choice.label, c.name); });
});
for (const [i, c] of STRATA.entries()) test(`${c.name}: Tally against the reference`, () => {
  const ch = C.choose(c.facts), r = A.run(stored[i].dataset, c.spec.sides, ch, 'second'), f = refs[c.name], id = ch.id;
  assert.ok(r.ok, r.message);
  if (id === 'vanelteren' || id === 'vanelteren3') { close(line(r, 'chi-square'), f.Q, 'Q'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); close(f.one_stratum, f.kruskal, 'NumPy one stratum = SciPy Kruskal-Wallis'); }
  if (id === 'cmh') { close(line(r, 'chi-square'), f.sm_chi2, 'chi2'); close(line(r, 'p'), f.sm_p, 'p'); close(line(r, 'common odds ratio'), f.or, 'OR'); close(line(r, '95% interval'), f.ci, 'RBG'); close(f.Q, f.sm_chi2, 'NumPy = statsmodels'); }
  if (id === 'gcmh') { close(line(r, 'chi-square'), f.Q, 'Q'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'cmh' || id === 'gcmh') close(f.one_stratum, f.pearson_scaled, 'NumPy one stratum = SciPy Pearson x (N-1)/N');
  if (id === 'stratlogrank') { close(line(r, 'stratified log-rank'), f.chi2, 'chi2'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'nbreg') { close(line(r, 'likelihood-ratio'), f.lr, 'LR', 1e-5); close(line(r, 'p'), f.p, 'p', 1e-5); close(line(r, 'alpha'), f.alpha, 'alpha', 1e-4); close(r.lines.filter(l => l[0].startsWith('rate ratio')).map(l => l[1]), f.rr, 'rate ratio', 1e-6); close(r.lines.filter(l => l[0].startsWith('95% interval')).map(l => l[1]), f.ci, 'Wald interval', 1e-5); }
  if (id === 'pairedt') { close(line(r, 'one value per holder'), f.holders, 'holders'); close(line(r, 'mean difference'), f['mean difference'], 'diff'); close(line(r, '95% interval'), f.ci, 'ci'); close(line(r, 't'), f.t, 't'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'wilcoxon') { close(line(r, 'W+'), f['W+'], 'W+'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'crossover3') { close(line(r, 'F for condition'), f.F, 'F'); close(line(r, 'df without the correction'), f.df, 'df'); close(line(r, 'p without the correction'), f.p, 'p'); close(f.F, f.F_typ2, 'drop-one F = statsmodels Type II F'); }
  if (id === 'friedman') { close(line(r, 'chi-square (Friedman'), f.chi2, 'chi2'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'cochranq') { close(line(r, "Cochran's Q"), f.Q, 'Q'); close(line(r, 'p'), f.p, 'p'); }
});
test('every case says why, and the stratified rows name what is allowed for', () => {
  for (const c of STRATA) { const ch = C.choose(c.facts); assert.ok(ch.id && ch.why.length > 80, c.name); if (/^C6[234]|then C63/.test(ch.label)) assert.match(ch.name, /stratified by/, c.name); }
});
test('the refusals: holders with a time or a category, three in turn with holders, few holders in a crossover, a category in turn, adjusted survival, exposure with holders', () => {
  const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' }, b = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W }, pick = f => C.choose({ ...b, ...f });
  const h = { shared: true, perSide: 4, per: 3, H: 8 };
  // 19 November 2026 (statistics manager): a time with shared holders now gets the share with the event by the end per holder
  { const r = pick({ kind: 'time', holders: h }); assert.ok(r.id && r.timeShare); }
  // engine wiring 2: a category with shared holders, not a crossover, goes to clusteredcat (CHOOSER-GAPS.md pattern 5)
  assert.equal(pick({ kind: 'category', holders: h }).id, 'clusteredcat');
  // tester wiring 4a: a time in turn with holders is refused unless it can happen again (then crossovertime)
  assert.match(pick({ kind: 'time', cross: 'both', holders: h }).unsupported, /cannot be measured again under the next condition/);
  { const r = pick({ kind: 'number', cross: 'both', amounts: 'amounts', holders: h }); assert.equal(r.id, 'crossover3'); assert.equal(r.summary, 'mean'); }   // tester wiring 4a
  assert.match(pick({ kind: 'score', cross: 'both', holders: { ...h, H: 5 } }).unsupported, /0\.0625/);
  assert.equal(pick({ kind: 'score', cross: 'both', holders: { ...h, H: 6 } }).id, 'wilcoxon');
  assert.match(pick({ kind: 'number', cross: 'both', holders: { ...h, H: 2 } }).unsupported, /At least 3/);
  assert.match(pick({ kind: 'number', cross: 'both', holders: { ...h, H: 4 } }).cautions.join(' '), /6 or more are advised/);
  assert.match(pick({ kind: 'number', cross: 'both', holders: h }).cautions.join(' '), /Hills and Armitage 1979/);
  assert.equal(pick({ kind: 'category', cross: 'both', amounts: 'others' }).id, 'gcmh');   // tester wiring 4a: each one a stratum
  assert.match(pick({ kind: 'score', cross: 'both', amounts: 'others' }).cautions.join(' '), /drawn by lot and balanced/);
  assert.match(pick({ kind: 'number', cross: 'both', amounts: 'amounts' }).cautions.join(' '), /No carry-over/);
  assert.match(pick({ kind: 'time', covariate: true }).unsupported, /Efron ties/);
  assert.match(pick({ kind: 'count', exposure: 'varies', holders: h }).unsupported, /not built/);
  assert.match(pick({ kind: 'count', exposure: 'varies' }).cautions.join(' '), /9\.1% at 6 a side/);
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): before, sex "not sure" gave the test with its not-sure line once; now it holds
  { const s = pick({ kind: 'count', exposure: 'varies', sexQ: 'ns' }); assert.equal(s.id, null); assert.equal(s.assumed.length, 0); assert.ok(s.open.includes('q_sex')); }
  const ws = pick({ kind: 'score', sexQ: 'allow', holders: { shared: true, perSide: 6, per: 4 } }); assert.match(ws.why, /mean of its females/, 'job D: the holder mean for scores too');
  assert.equal(pick({ kind: 'count' }).id, 'mannwhitney', 'counts with the same exposure keep the rank test');
  // two things varied still ignore a block, as before (coverage row 33)
  assert.match(pick({ kind: 'score', sexQ: 'allow', second: 'yes' }).cautions.join(' '), /ignores/);
});
test('job M direction rule: the ratios of C62 and C55 give the sign', () => {
  const { PW } = load();
  for (const name of ['cmh', 'nbreg']) { const i = STRATA.findIndex(c => c.name === name), c = STRATA[i], r = A.run(stored[i].dataset, c.spec.sides, C.choose(c.facts), 'second');
    const v = r.lines.find(l => /^(common odds ratio|rate ratio)/.test(l[0]))[1]; assert.equal(PW.signOf(r, stored[i].dataset, c.spec.sides), Math.sign(Math.log(v)), name); }
});
test('the core: strata with one side add nothing; no information is refused; the count model reduces to Poisson at alpha 0', () => {
  const a = T.gcmh([[[3, 2], [1, 4]], [[5, 0], [0, 0]]], 'general'), b = T.gcmh([[[3, 2], [1, 4]]], 'general');
  close(a.Q, b.Q, 'one-sided stratum adds nothing');
  assert.equal(T.gcmh([[[3, 0], [0, 0]]], 'general').ok, false);
  assert.equal(T.cmh2([[[2, 0], [0, 0]]]).ok, false);
  const rows = []; for (let i = 0; i < 40; i++) rows.push({ y: [3, 4, 5, 4, 3, 5, 4, 4][i % 8] + (i % 2), exposure: 1, side: i % 2, b: {} });
  const m = T.nbCompare(rows, 2, []); assert.ok(m.ok); assert.equal(m.poisson, true, 'underdispersed counts: alpha at zero, Poisson');
  assert.equal(T.nbCompare([{ y: 1.5, exposure: 1, side: 0, b: {} }, ...rows], 2, []).ok, false, 'a non-whole count is refused');
  // security review: a huge count is refused at once; a side with no counts is refused; an outcome seen nowhere is dropped
  const t0 = Date.now(); assert.match(T.nbCompare([{ y: 1e9, exposure: 1, side: 0, b: {} }, ...rows], 2, []).message, /1,000,000/); assert.ok(Date.now() - t0 < 1000);
  assert.match(T.nbCompare(rows.map(o => ({ ...o, y: o.side ? o.y : 0 })), 2, []).message, /Every count on one side is 0/);
  // security review round 2: twenty counts near a million (all under the cap) return quickly, and large counts give a fit
  const t1 = Date.now(), big = Array.from({ length: 20 }, (_, i) => ({ y: 800000 + 5000 * i + (i % 2) * 40000, exposure: 1, side: i % 2, b: {} }));
  assert.ok(T.nbCompare(big, 2, []).ok); assert.ok(Date.now() - t1 < 2000, 'took ' + (Date.now() - t1) + ' ms');
  const g3 = T.gcmh([[[3, 2, 0], [1, 4, 0]]], 'general'); assert.equal(g3.df, 1); close(g3.Q, T.gcmh([[[3, 2], [1, 4]]], 'general').Q, 'empty outcome dropped');
});
