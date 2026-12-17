// Catalogue 26.5, review of 26 Nov 2026 (tally/docs/jobs/generators/REVIEW.md), findings 8 and 9.
// 8: one seed used in two generators must not give the same uniforms (the reviewer found generateCorrelated seed 8
//    variable a and generateSurvival seed 8 group 0 with identical ranks over 1000 rows): every generator has its own
//    block of streams. generate and generateGroups keep streams 0 upward, so their values are unchanged.
// 9: ar1 correlates by position, so numeric times that are not equally spaced are refused.
// Run: node --test tally/engine/resampling/test/generatestreams.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load as loadGenerate } from '../generate.mjs';
import { load as loadNested, STREAM_BASE_NESTED, STREAM_BASE_REPEATED } from '../generatenested.mjs';
import { load as loadCorrelated, STREAM_BASE_CORRELATED, STREAM_BASE_BINARY } from '../generatecorrelated.mjs';
import { load as loadSurvival, STREAM_BASE_SURVIVAL } from '../generatesurvival.mjs';
import { streamWalker } from '../generatestreams.mjs';
import { createRng } from '../rng.mjs';

const G = await loadGenerate(), N = await loadNested(), C = await loadCorrelated(), S = await loadSurvival();
const n = 1000, seed = 8;
const ranks = x => { const order = x.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r = new Array(x.length); order.forEach(([, i], k) => { r[i] = k; }); return r; };
// Spearman correlation of two series: 1 when they come from the same uniforms, near 0 (SE 1/sqrt(n - 1) = 0.032) when independent
const spearman = (a, b) => { const ra = ranks(a), rb = ranks(b), m = (a.length - 1) / 2; let sab = 0, saa = 0; for (let i = 0; i < a.length; i++) { sab += (ra[i] - m) * (rb[i] - m); saa += (ra[i] - m) ** 2; } return sab / saa; };

test('finding 8: the same seed in different generators gives unrelated values; generate and generateGroups are unchanged', () => {
  const series = {
    generate: G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n, seed }).values,
    generateGroups: G.generateGroups([{ name: 'a', n: 5, dist: 'normal', parameters: { mean: 0, sd: 1 } }, { name: 'b', n, dist: 'normal', parameters: { mean: 0, sd: 1 } }], { seed }).groups[1].values,
    nestedTop: N.generateNested({ groups: [{ name: 'a', mean: 0 }], levels: [{ name: 'cage', count: n, sd: 1 }, { name: 'animal', count: 1, sd: 0 }], seed }).columns.value,
    nestedLower: N.generateNested({ groups: [{ name: 'a', mean: 0 }], levels: [{ name: 'cage', count: n, sd: 0 }, { name: 'animal', count: 1, sd: 1 }], seed }).columns.value,
    repeatedSubjects: N.generateRepeated({ groups: [{ name: 'a', n, means: [0] }], sdBetween: 1, sdWithin: 0, seed }).columns.value,
    repeatedErrors: N.generateRepeated({ groups: [{ name: 'a', n, means: [0] }], sdBetween: 0, sdWithin: 1, seed }).columns.value,
    correlated: C.generateCorrelated({ variables: [{ name: 'a', mean: 0, sd: 1 }, { name: 'b', mean: 0, sd: 1 }], correlation: [[1, 0], [0, 1]], n, seed }).columns.a,
    correlatedSecond: C.generateCorrelated({ variables: [{ name: 'a', mean: 0, sd: 1 }, { name: 'b', mean: 0, sd: 1 }], correlation: [[1, 0], [0, 1]], n, seed }).columns.b,
    survivalTimes: S.generateSurvival({ groups: [{ name: 'a', n, dist: 'exponential', parameters: { rate: 1 } }], seed }).columns.time,
    survivalSecondGroup: S.generateSurvival({ groups: [{ name: 'a', n: 5, dist: 'exponential', parameters: { rate: 1 } }, { name: 'b', n, dist: 'exponential', parameters: { rate: 1 } }], seed }).columns.time.slice(5),
  };
  const names = Object.keys(series);
  for (const k of names) assert.equal(series[k].length, n, k);
  for (let i = 0; i < names.length; i++) for (let j = 0; j < i; j++) {
    const r = spearman(series[names[i]], series[names[j]]);
    assert.ok(Math.abs(r) < 0.16, `${names[j]} and ${names[i]} move together: Spearman ${r.toFixed(3)}`);   // 5 SE of an independent pair; shared uniforms give 1
  }
  // the yes/no generator cuts its own normals, not those of generateCorrelated: with the same seed the two disagree like independent draws
  const y = C.generateCorrelatedBinary({ variables: [{ name: 'a', p: 0.5 }, { name: 'b', p: 0.5 }], correlation: [[1, 0], [0, 1]], n, seed }).columns.a;
  const agree = y.reduce((s, v, i) => s + (v === (series.correlated[i] <= 0 ? 1 : 0) ? 1 : 0), 0) / n;
  assert.ok(Math.abs(agree - 0.5) < 5 * 0.5 / Math.sqrt(n), `yes/no and normal outcomes of one seed agree in ${agree} of rows`);
  // the blocks do not overlap each other or the streams of generateGroups (0 to 999)
  const blocks = [[0, 999], [STREAM_BASE_NESTED, STREAM_BASE_NESTED + 1000 * 5 - 1], [STREAM_BASE_REPEATED, STREAM_BASE_REPEATED + 2 * 1000 - 1], [STREAM_BASE_CORRELATED, STREAM_BASE_CORRELATED + 49],
    [STREAM_BASE_BINARY, STREAM_BASE_BINARY + 49], [STREAM_BASE_SURVIVAL, STREAM_BASE_SURVIVAL + 2 * 1000 - 1]].sort((a, b) => a[0] - b[0]);
  blocks.forEach((b, i) => { assert.ok(Number.isInteger(b[0]) && b[1] <= 65535); if (i) assert.ok(b[0] > blocks[i - 1][1], 'blocks overlap'); });
  // unchanged: the first values of generate at seed 8, stream 0, as before this change (pinned from main)
  assert.deepEqual(G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 3, seed: 8 }).values, PINNED);
});
test('streamWalker gives the generators of createRng(seed, first), first + 1, ... draw for draw', () => {
  const next = streamWalker(77, 5);
  for (let k = 5; k < 9; k++) { const a = next(), b = createRng(77, k); assert.deepEqual(a.state(), b.state()); for (let i = 0; i < 20; i++) assert.equal(a.uniform(), b.uniform()); assert.equal(a.below(1000), b.below(1000)); }
  const z = streamWalker(0, 0)(); assert.deepEqual(z.state(), createRng(0, 0).state());
});

const PINNED = [0.5527222190159837,1.2404035980727928,-0.30609955005323936];

test('finding 9: ar1 refuses numeric times that are not equally spaced; equal steps and labels are taken', () => {
  const base = { groups: [{ name: 'a', n: 4, means: [0, 0, 0] }], sdBetween: 1, sdWithin: 1, structure: 'ar1', rho: 0.5, seed: 1 };
  for (const times of [[0, 1, 28], [0, 7, 15], [3, 2, 1], [0, 2, 1]]) {
    const r = N.generateRepeated({ ...base, times });
    assert.equal(r.ok, false, JSON.stringify(times)); assert.equal(r.reason, 'ar1_needs_equally_spaced_times'); assert.equal(r.analysis, 'generate_repeated');
  }
  for (const times of [[0, 7, 14], [1, 2, 3], [0.1, 0.2, 0.3], ['day 0', 'day 7', 'day 28'], undefined]) assert.equal(N.generateRepeated({ ...base, times }).ok, true, JSON.stringify(times));
  assert.equal(N.generateRepeated({ ...base, structure: 'compound', rho: undefined, times: [0, 1, 28] }).ok, true, 'compound symmetry does not use the spacing');
  assert.match(N.generateRepeated({ ...base, times: [0, 7, 14] }).conventions.ar1, /equally spaced/);
});
