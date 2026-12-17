// Survival engine against stored reference numbers (R survival coxph, survfit, survdiff, cox.zph;
// lifelines; statsmodels: numbers only, no code taken), the fly infection example with its stored
// R output, a second NumPy route (checks.json, made by make-checks.py) and deliberate-error checks.
// Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const byId = (file) => new Map(json(file).cases.map((c) => [c.id, c]));
const RV = '../../../docs/research/2026-11-16 R reference values/';
// the synthetic two-group set and its R output (rcheck.R, from a fixed seed; NOTES-DATA.md)
const RC = json('rcheck.json'), syn = { time: RC.syn.time, event: RC.syn.event, group: RC.syn.x }, two = RC.two;
const surv = byId(RV + 'refs-glmm-surv-svy-causal.json'), rules = byId(RV + 'refs-rules.json');
const checks = json('checks.json').checks;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const sv = createSurvival({ la, dist });

const close = (got, want, rel, abs = 0) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
const near = (label, got, want, rel, abs) => assert.ok(close(got, want, rel, abs), `${label}: got ${got}, expected ${want} (rel ${rel})`);
const far = (label, got, want, rel) => assert.ok(!close(got, want, rel), `${label}: ${got} should miss ${want} at rel ${rel}`);

// ---- the fly infection example (trial run 3); deaths at 3 hours or earlier removed, as its sealed rule and the R check
const FLY = '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv';
const fly = readFileSync(here(FLY), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','))
  .map((c) => ({ experiment: +c[1], vial: c[2], genotype: c[3], treatment: c[4], hours: +c[5], dead: +c[6] }))
  .filter((r) => !(r.hours <= 3 && r.dead === 1));
const pick = (rows, f) => rows.map(f), mutOf = (r) => +(r.genotype === 'Rel[E20]'), infOf = (r) => +(r.treatment === 'P. rettgeri');
const infected = fly.filter(infOf), sham = fly.filter((r) => !infOf(r));
const coxData = (rows, x) => ({ time: pick(rows, (r) => r.hours), event: pick(rows, (r) => r.dead), strata: pick(rows, (r) => r.experiment), cluster: pick(rows, (r) => r.vial), x });
const infData = coxData(infected, { mut: pick(infected, mutOf) });
const allData = coxData(fly, { mut: pick(fly, mutOf), infected: pick(fly, infOf), 'mut:infected': pick(fly, (r) => mutOf(r) * infOf(r)) });
const infFit = sv.cox(infData), allFit = sv.cox(allData);

test('fly example: the data are the rows the R check used', () => {
  assert.equal(fly.length, 314); assert.equal(infected.length, 158); assert.equal(infFit.nEvents, 130); assert.equal(allFit.nEvents, 141);
  assert.equal(new Set(pick(fly, (r) => r.vial)).size, 16);
});

// ---- Kaplan-Meier
test('synthetic two groups: medians, log(-log) limits of the median, S(20) (R survfit)', () => {
  const k = sv.km(syn, { at: [20] });
  assert.equal(k.groups.length, 2);
  k.groups.forEach((g, i) => { // group 0 then 1; group 0 ends censored, so its median has no upper limit
    const r = two.km['group' + i];
    // the engine reports R's median directly (the midpoint of a flat stretch at exactly 0.5; `medianFlatTo` is its end)
    assert.equal(g.median, r.median[0]);
    assert.equal(g.medianLower, r.medianLower[0]); assert.equal(g.medianUpper, r.medianUpper[0]);
    near(`group ${i} S(20)`, g.at[0].survival, r.S20, 1e-13);
    assert.equal(g.at[0].atRisk, r.atRisk20); assert.equal(g.n, r.n); assert.equal(g.events, r.events);
  });
  assert.equal(k.groups[0].medianUpper, null); assert.equal(k.groups[0].medianFlatTo, null);
  assert.deepEqual([k.groups[1].median, k.groups[1].medianFlatTo], [25, 28]); // group 1: S = 0.5 from 22 to 28, R's median the midpoint 25
});
test('fly example, R survfit(conf.type = "log-log"): n, events, medians with limits, S(120)', () => {
  const k = sv.km({ time: pick(fly, (r) => r.hours), event: pick(fly, (r) => r.dead), group: pick(fly, (r) => r.genotype + ' / ' + r.treatment) }, { at: [120] });
  const R = { // output.txt, "Example 3"
    'Rel[E20] / P. rettgeri': [79, 75, 48, 48, 60, 0.02649278], 'Rel[E20] / sham': [79, 3, null, null, null, 0.95975783],
    'w1118 / P. rettgeri': [79, 55, 84, 72, 108, 0.28123396], 'w1118 / sham': [77, 8, null, null, null, 0.89365564],
  };
  assert.equal(k.groups.length, 4);
  for (const g of k.groups) {
    const [n, events, median, lo, hi, s120] = R[g.group];
    assert.deepEqual([g.n, g.events, g.median, g.medianLower, g.medianUpper], [n, events, median, lo, hi], g.group);
    near(g.group + ' S(120)', g.at[0].survival, s120, 0, 5e-9); // printed to 8 decimal places
  }
});
test('Kaplan-Meier curve, Greenwood SE and log(-log) limits: second route (NumPy), every time point', () => {
  const rows = infected.filter((r) => !mutOf(r)), c = checks['fly.km.w1118.infected'];
  const g = sv.km({ time: pick(rows, (r) => r.hours), event: pick(rows, (r) => r.dead) }).groups[0];
  assert.deepEqual(g.time, c.time);
  for (const key of ['survival', 'se', 'lower', 'upper']) g[key].forEach((v, i) => near(`${key}[${i}]`, v, c[key][i], 1e-12));
  assert.equal(g.atRisk[0], 79); assert.equal(g.nEvents.reduce((s, v) => s + v, 0), 55); assert.equal(g.nEvents.reduce((s, v) => s + v, 0) + g.nCensored.reduce((s, v) => s + v, 0), 79);
});
test('Kaplan-Meier by hand: 1 - d/n products, Greenwood, a flat median, delayed entry', () => {
  const g = sv.km({ time: [1, 2, 3, 4], event: [1, 1, 0, 1] }).groups[0];
  assert.deepEqual(g.survival, [0.75, 0.5, 0.5, 0]); assert.deepEqual(g.atRisk, [4, 3, 2, 1]);
  near('Greenwood at 2', g.se[1], 0.5 * Math.sqrt(1 / 12 + 1 / 6), 1e-14);
  assert.equal(g.median, 3); assert.equal(g.medianFlatTo, 4); // R's midpoint of the flat stretch 2 to 4 (cox2-r.test.mjs checks R)
  assert.ok(Number.isNaN(g.se[3]) && Number.isNaN(g.lower[3]));
  const late = sv.km({ start: [0, 0, 1.5, 1.5], time: [1, 2, 3, 4], event: [1, 1, 1, 1] }).groups[0];
  assert.deepEqual(late.atRisk, [2, 3, 2, 1]); [0.5, 1 / 3, 1 / 6, 0].forEach((v, i) => near('late S ' + i, late.survival[i], v, 1e-14, 1e-300));
});

// ---- log-rank
test('synthetic two groups and the fly example: log-rank, pooled and stratified (R survdiff)', () => {
  const r = sv.logrank(syn);
  near('synthetic chisq', r.statistic, two.logrank.chisq, 1e-12); near('synthetic p', r.p, two.logrank.p, 1e-10); assert.equal(r.df, 1);
  const lr = (rows, strat) => sv.logrank({ time: pick(rows, (x) => x.hours), event: pick(rows, (x) => x.dead), group: pick(rows, mutOf), ...(strat ? { strata: pick(rows, (x) => x.experiment) } : {}) });
  near('infected', lr(infected, false).statistic, 42.22801, 5e-7); near('infected, stratified', lr(infected, true).statistic, 41.35325, 5e-7); // output.txt lines 441, 442
  near('sham', lr(sham, false).statistic, 2.379662, 5e-7); near('sham, stratified', lr(sham, true).statistic, 2.340518, 5e-7);
  const s = lr(sham, false); // survdiff table: N, observed, expected
  assert.deepEqual(s.groups.map((g) => [g.group, g.n, g.observed]), [[0, 77, 8], [1, 79, 3]]);
  near('expected, mut = 0', s.groups[0].expected, 5.45, 2e-3); near('expected, mut = 1', s.groups[1].expected, 5.55, 2e-3);
  near('p, infected stratified', lr(infected, true).p, 1e-10, 0.5); // printed to one figure
});
test('log-rank with three groups and two strata equals the Cox score test when no times are tied (second route)', () => {
  const c = checks['logrank.three']; assert.equal(new Set(c.time).size, c.time.length);
  const r = sv.logrank({ time: c.time, event: c.event, group: c.group, strata: c.strata });
  assert.equal(r.df, 2); near('chisq', r.statistic, c.coxScore, 1e-10);
  const f = sv.cox({ time: c.time, event: c.event, strata: c.strata, x: { g1: c.group.map((g) => +(g === 1)), g2: c.group.map((g) => +(g === 2)) } });
  near('module score test', f.tests.score.statistic, c.coxScore, 1e-10);
});

// ---- Cox
test('synthetic two groups, Efron and Breslow: coefficient, SE, HR, Wald limits, P (R coxph)', () => {
  for (const ties of ['efron', 'breslow']) {
    const f = sv.cox({ time: syn.time, event: syn.event, x: { x: syn.group } }, { ties }), want = two.cox[ties];
    assert.equal(f.ok, true); assert.equal(f.ties, ties);
    const got = { coef: f.coefficients[0], se: f.se[0], HR: f.hr[0], HRlo: f.lower[0], HRhi: f.upper[0], p: f.p[0] };
    assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort());
    for (const key of Object.keys(want)) near(ties + ' ' + key, got[key], want[key], 1e-9);
  }
});
test('G6.coxTv.1: counting-process rows with a covariate that changes (R coxph, Efron), at 1e-8', () => {
  const c = surv.get('G6.coxTv.1'), a = c.args[0], f = sv.cox({ start: a.start, stop: a.stop, event: a.event, x: { trt: a.trt } });
  const got = { coef: f.coefficients[0], se: f.se[0], hr: f.hr[0], 'hr.ci.0': f.lower[0], 'hr.ci.1': f.upper[0], logLik: f.logLik, 'logLik.null': f.logLikNull, z: f.z[0], p: f.p[0] };
  assert.deepEqual(Object.keys(got).sort(), Object.keys(c.expect).sort());
  for (const key of Object.keys(c.expect)) near(key, got[key], c.expect[key], 1e-8); // the stored tolerance is 1e-6
});
test('G6.coxCluster.few.1: model, robust (as coxph) and scaled few-cluster results, every stored field at 1e-8', () => {
  const c = rules.get('G6.coxCluster.few.1'), i = c.inputs;
  const f = sv.cox({ time: i.hours, event: i.dead, strata: i.experiment, cluster: i.vial, x: { mut: i.mut, infected: i.infected, 'mut:infected': i.mut.map((m, k) => m * i.infected[k]) } }, { ties: c.args.ties });
  assert.equal(f.cluster.G, c.expect.G); assert.equal(f.inference, 'cluster-scaled'); assert.equal(f.cluster.scaled.df, 15);
  near('loglik', f.logLik, c.expect.loglik, 1e-12);
  assert.ok(f.cluster.scoreSum.reduce((s, v) => s + Math.abs(v), 0) < 1e-9, 'score residuals sum to zero');
  let seen = 2; // G, loglik
  f.names.forEach((name, a) => {
    const got = {
      coef: f.coefficients[a], 'model.se': f.se[a], 'robust.se': f.cluster.se[a], 'robust.z': f.cluster.z[a], 'robust.p': f.cluster.p[a],
      'robust.hr.lo': f.cluster.lower[a], 'robust.hr.hi': f.cluster.upper[a], 'scaled.se': f.cluster.scaled.se[a], 'scaled.t': f.cluster.scaled.t[a],
      'scaled.p': f.cluster.scaled.p[a], 'scaled.hr': f.hr[a], 'scaled.hr.lo': f.cluster.scaled.lower[a], 'scaled.hr.hi': f.cluster.scaled.upper[a],
    };
    for (const [key, v] of Object.entries(got)) { near(name + '.' + key, v, c.expect[name + '.' + key], 1e-8); seen++; }
  });
  assert.equal(seen + 1, Object.keys(c.expect).length); // all but scoreSumAbs, checked above as a bound
  near('interaction: not claimed at 0.05, and not "no evidence"', f.cluster.scaled.p[2], 0.055, 0.01);
});
test('fly example, R coxph(cluster = vial): printed output of both models', () => {
  near('coef', infFit.coefficients[0], 1.167961, 5e-7); near('model SE', infFit.se[0], 0.1891338, 5e-7); near('robust SE', infFit.cluster.se[0], 0.1397384, 5e-7); // chk.out line 23
  near('HR', infFit.hr[0], 3.2154, 2e-5); near('robust z', infFit.cluster.z[0], 8.358, 2e-4);
  near('robust lower', infFit.cluster.lower[0], 2.445, 3e-4); near('robust upper', infFit.cluster.upper[0], 4.228, 3e-4);
  near('model lower', infFit.lower[0], 2.219465, 5e-7); near('model upper', infFit.upper[0], 4.658329, 5e-7);
  near('likelihood ratio', infFit.tests.lr.statistic, 38.98, 2e-4); near('score', infFit.tests.score.statistic, 41.64, 2e-4);
  near('robust Wald', infFit.cluster.wald.statistic, 69.86, 2e-4); near('null log-likelihood (coxme)', infFit.logLikNull, -480.9034, 2e-7);
  near('LR p', infFit.tests.lr.p, 4e-10, 0.13); near('score p', infFit.tests.score.p, 1e-10, 0.5);
  const b = sv.cox(infData, { ties: 'breslow' }); // chk.out line 24
  near('Breslow coef', b.coefficients[0], 1.08496, 5e-6); near('Breslow robust SE', b.cluster.se[0], 0.1301834, 5e-7); near('Breslow model SE', b.se[0], 0.1887772, 5e-7);
  near('3 df likelihood ratio', allFit.tests.lr.statistic, 250.7, 3e-4); near('3 df score', allFit.tests.score.statistic, 283.5, 3e-4); near('3 df robust Wald', allFit.cluster.wald.statistic, 155.5, 4e-4);
  [[0.9922216, 0.6770767], [0.3404081, 0.3804704], [1.005655, 0.7026431]].forEach(([rob, model], a) => { near('robust SE ' + a, allFit.cluster.se[a], rob, 6e-7); near('model SE ' + a, allFit.se[a], model, 5e-7); }); // chk.out line 95
});
test('likelihood-ratio, score and Wald tests agree with their definitions', () => {
  near('Wald = z squared with one coefficient', infFit.tests.wald.statistic, infFit.z[0] ** 2, 1e-10);
  near('LR', allFit.tests.lr.statistic, 2 * (allFit.logLik - allFit.logLikNull), 1e-14);
  near('LR p', allFit.tests.lr.p, dist.chi2Sf(allFit.tests.lr.statistic, 3), 1e-14);
  near('second route: coefficients', allFit.coefficients[2], checks['fly.interaction'].coef[2], 1e-9); near('second route: log-likelihood', allFit.logLik, checks['fly.interaction'].logLik, 1e-12);
});
test('a subject cut into two rows, or rows in another order, gives the same fit', () => {
  const start = [], stop = [], event = [], strata = [], cluster = [], mut = [];
  infected.forEach((r, k) => {
    const cut = k % 3 === 0 && r.hours > 30 ? 27 : null; // 27 h is between two checks
    for (const [a, b, e] of cut ? [[0, cut, 0], [cut, r.hours, r.dead]] : [[0, r.hours, r.dead]]) { start.push(a); stop.push(b); event.push(e); strata.push(r.experiment); cluster.push(r.vial); mut.push(mutOf(r)); }
  });
  const order = stop.map((_, i) => i).reverse(), re = (c) => order.map((i) => c[i]);
  const f = sv.cox({ start: re(start), stop: re(stop), event: re(event), strata: re(strata), cluster: re(cluster), x: { mut: re(mut) } });
  assert.ok(f.n > infFit.n);
  near('coef', f.coefficients[0], infFit.coefficients[0], 1e-10); near('se', f.se[0], infFit.se[0], 1e-10); near('robust se', f.cluster.se[0], infFit.cluster.se[0], 1e-9); near('logLik', f.logLik, infFit.logLik, 1e-12);
  near('zph', sv.zph(f, { transform: 'identity' }).global.statistic, sv.zph(infFit, { transform: 'identity' }).global.statistic, 1e-8);
});

// ---- the few-cluster rule
test('few clusters: no robust P or interval below 5 clusters; a joint test of more than G - 1 coefficients refused', () => {
  const four = new Map([...new Set(infData.cluster)].map((v, k) => [v, 'c' + (k % 4)]));
  const f4 = sv.cox({ ...infData, cluster: infData.cluster.map((v) => four.get(v)) });
  assert.equal(f4.cluster.G, 4); assert.equal(f4.inference, 'cluster-refused');
  assert.deepEqual(f4.cluster.scaled, { ok: false, reason: 'too-few-clusters', minimum: 5 }); assert.deepEqual(f4.cluster.wald, { ok: false, reason: 'too-few-clusters' });
  for (const key of ['se', 'z', 'p', 'lower', 'upper', 'cov']) assert.equal(f4.cluster[key], null, 'no robust ' + key + ' below 5 clusters');
  const one = sv.cox({ ...infData, cluster: infData.cluster.map(() => 'a') }); // one cluster: the robust SE would be zero and P 0
  assert.equal(one.ok, true); assert.equal(one.cluster.G, 1); assert.equal(one.inference, 'cluster-refused');
  for (const key of ['se', 'z', 'p', 'lower', 'upper']) assert.equal(one.cluster[key], null);
  assert.equal(infFit.cluster.wald.information, true); assert.equal(infFit.cluster.wald.basis, 'unscaled-chi-squared');
  near('the model-based fit is still given', f4.se[0], infFit.se[0], 1e-12);
  const five = new Map([...new Set(infData.cluster)].map((v, k) => [v, 'c' + (k % 5)]));
  const f5 = sv.cox({ ...infData, cluster: infData.cluster.map((v) => five.get(v)) });
  assert.equal(f5.cluster.scaled.ok, true); assert.equal(f5.cluster.scaled.df, 4); near('factor', f5.cluster.scaled.factor, Math.sqrt(5 / 4), 1e-15);
  near('t reference', f5.cluster.scaled.p[0], dist.tTwoSided(f5.coefficients[0] / (f5.cluster.se[0] * Math.sqrt(5 / 4)), 4), 1e-12);
  const x = { ...allData.x, a: fly.map((_, k) => Math.sin(k)), b: fly.map((_, k) => Math.cos(3 * k)) }; // 5 coefficients, 5 clusters
  const five2 = new Map([...new Set(allData.cluster)].map((v, k) => [v, 'c' + (k % 5)]));
  const wide = sv.cox({ ...allData, cluster: allData.cluster.map((v) => five2.get(v)), x });
  assert.equal(wide.ok, true); assert.deepEqual(wide.cluster.wald, { ok: false, reason: 'more-coefficients-than-clusters' }); assert.equal(wide.cluster.scaled.ok, true);
});

// ---- profile likelihood
test('profile-likelihood limits and one-coefficient likelihood-ratio tests: second route (NumPy bisection)', () => {
  for (const [fit, id] of [[infFit, 'fly.infected'], [allFit, 'fly.interaction']]) {
    const pr = sv.profile(fit);
    pr.forEach((r) => {
      const c = checks[id].profile[r.name];
      near(id + ' ' + r.name + ' lower', r.lower, c.lower, 1e-8, 1e-9); near(id + ' ' + r.name + ' upper', r.upper, c.upper, 1e-8, 1e-9); near(id + ' ' + r.name + ' LR', r.lr.statistic, c.lr, 1e-9);
      assert.equal(r.lowerOpen || r.upperOpen || r.lowerFailed || r.upperFailed, false); near('HR scale', r.hrUpper, Math.exp(r.upper), 1e-15);
    });
  }
  const one = sv.profile(infFit)[0]; near('one coefficient: its LR test is the model LR test', one.lr.statistic, infFit.tests.lr.statistic, 1e-12);
  assert.deepEqual(sv.profile(allFit, { which: ['infected'] }).map((r) => r.name), ['infected']);
  const wide = sv.profile(infFit, { level: 0.99 })[0]; assert.ok(wide.lower < one.lower && wide.upper > one.upper);
  // profile likelihood ignores the cluster column: information only for a clustered fit, not for an unclustered one
  assert.equal(one.information, true); assert.equal(one.basis, 'ignores-clustering');
  const plain = sv.profile(sv.cox({ ...infData, cluster: undefined }))[0]; assert.equal(plain.information, false); assert.equal('basis' in plain, false);
  near('same limits with and without the cluster column', plain.lower, one.lower, 1e-12);
});

// ---- proportional hazards
test('proportional-hazards check, fly example: the score test, as R cox.zph(transform = "rank")', () => {
  const z = sv.zph(infFit, { transform: 'rank' });
  near('chisq', z.global.statistic, 0.3377014, 5e-7); near('p', z.global.p, 0.561159, 5e-6); // settle/zph.out
  assert.equal(z.global.df, 1); near('one column: its test is the global test', z.table[0].statistic, z.global.statistic, 1e-12); assert.equal(z.method, 'score');
  // cox.zph's own time axis (zph.out): the mid-rank of each time among all rows' end times
  const axis = new Map(z.schoenfeld.time.map((t, i) => [t, z.schoenfeld.g[i]]));
  assert.deepEqual([...axis].sort((a, b) => a[0] - b[0]), [[6, 1.5], [12, 4], [18, 7], [24, 10.5], [30, 17], [36, 27.5], [42, 38.5], [48, 51], [60, 70], [72, 90], [84, 106.5], [96, 118.5], [108, 125], [120, 143]]);
  near('Breslow ties', sv.zph(sv.cox(infData, { ties: 'breslow' }), { transform: 'rank' }).global.statistic, 0.4657045, 5e-7);
});
test('proportional-hazards check: identity, km and rank transforms, per column and global (second route: full score test with x g(t) columns)', () => {
  for (const [fit, id] of [[infFit, 'fly.infected'], [allFit, 'fly.interaction']]) for (const tr of ['identity', 'km', 'rank']) {
    const z = sv.zph(fit, { transform: tr }), c = checks[id].zph[tr];
    near(`${id} ${tr} global`, z.global.statistic, c.global, 1e-8); assert.equal(z.global.df, fit.names.length);
    z.table.forEach((row) => { near(`${id} ${tr} ${row.name}`, row.statistic, c[row.name], 1e-8); assert.equal(row.df, 1); near('p', row.p, dist.chi2Sf(row.statistic, 1), 1e-14); });
  }
  const id = sv.zph(allFit, { transform: 'identity' }), moved = sv.zph(allFit, { transform: (t) => 7 - 3 * t });
  near('unchanged when g is shifted and rescaled', moved.global.statistic, id.global.statistic, 1e-8);
  assert.throws(() => sv.zph(allFit, { transform: 'sqrt' }), TypeError);
});
test('proportional-hazards check, transform "log": R cox.zph(transform = "log", terms = FALSE), R 4.3.3, survival 3.5.8', () => {
  // Run here 19 November 2026 on the fits of test/rcheck.R (fly fits with cluster = vial; cox.zph ignores the cluster)
  const R = {
    'fly.infected': [infFit, { mut: 0.00025913768250835853, GLOBAL: 0.00025913768250835853 }],
    'fly.interaction': [allFit, { mut: 0.018210952228306869, infected: 0.81869137986915974, 'mut:infected': 0.067171134592296691, GLOBAL: 0.81986534429479807 }],
  };
  for (const [id, [fit, r]] of Object.entries(R)) {
    const z = sv.zph(fit, { transform: 'log' }); assert.equal(z.transform, 'log');
    near(id + ' log global', z.global.statistic, r.GLOBAL, 1e-8);
    z.table.forEach((row) => near(id + ' log ' + row.name, row.statistic, r[row.name], 1e-8));
  }
  near('fly.interaction log global P', sv.zph(allFit, { transform: 'log' }).global.p, 0.84470984192190435, 1e-8);
});
test('Schoenfeld residuals: one row per death, summing to zero; scaled residuals centre on the coefficient', () => {
  const z = sv.zph(allFit, { transform: 'identity' }), s = z.schoenfeld;
  assert.equal(s.residuals.length, 141); assert.equal(s.scaled.length, 141);
  for (let a = 0; a < 3; a++) {
    assert.ok(Math.abs(s.residuals.reduce((t, r) => t + r[a], 0)) < 1e-9);
    near('mean scaled residual', s.scaled.reduce((t, r) => t + r[a], 0) / 141, allFit.coefficients[a], 1e-9);
  }
});

// ---- deliberate errors: each wrong method, computed here, must miss the reference the module meets
test('deliberate error: score residuals that take tied deaths one at a time (Breslow form) miss R’s robust SE', () => {
  const { time, event, strata, cluster, x } = infData, b = infFit.coefficients[0], n = time.length, L = new Array(n).fill(0);
  let info = 0; // the Breslow information at the Efron estimate, as the stored wrong value used
  for (const s of new Set(strata)) for (const t of new Set(time.filter((v, i) => event[i] && strata[i] === s))) {
    let S0 = 0, S1 = 0, d = 0; // x is 0 or 1, so the second moment S2 equals S1
    for (let i = 0; i < n; i++) if (strata[i] === s && time[i] >= t) { const r = Math.exp(b * x.mut[i]); S0 += r; S1 += r * x.mut[i]; if (time[i] === t && event[i]) d++; }
    info += d * (S1 / S0 - (S1 / S0) ** 2);
    for (let i = 0; i < n; i++) if (strata[i] === s && time[i] >= t) { L[i] -= d * Math.exp(b * x.mut[i]) * (x.mut[i] - S1 / S0) / S0; if (time[i] === t && event[i]) L[i] += x.mut[i] - S1 / S0; }
  }
  const sums = new Map(); cluster.forEach((c, i) => sums.set(c, (sums.get(c) || 0) + L[i] / info));
  const wrong = Math.sqrt([...sums.values()].reduce((s, v) => s + v * v, 0));
  near('the wrong value is the one in settle/cox.out', wrong, 0.13656154279606517, 1e-6); near('and its model SE', Math.sqrt(1 / info), 0.19022456340813498, 1e-6);
  far('wrong robust SE', wrong, 0.1397384, 1e-3); near('module', infFit.cluster.se[0], 0.1397384, 5e-7);
});
test('deliberate errors: Breslow for Efron, pooled for stratified, z for t, Wald for profile, plain-log for log(-log), 1994 approximation for the score test', () => {
  far('Breslow fit against the Efron reference', sv.cox({ time: syn.time, event: syn.event, x: { x: syn.group } }, { ties: 'breslow' }).coefficients[0], two.cox.efron.coef, 1e-3);
  far('pooled log-rank against the stratified value', sv.logrank({ time: infData.time, event: infData.event, group: infData.x.mut }).statistic, 41.35325, 1e-3);
  far('unstratified Cox against the stratified coefficient', sv.cox({ time: infData.time, event: infData.event, x: infData.x }).coefficients[0], 1.167961, 1e-3);
  const few = rules.get('G6.coxCluster.few.1').expect;
  far('normal P for the scaled t P', allFit.cluster.p[2], few['mut:infected.scaled.p'], 0.1); far('unscaled SE for the scaled SE', allFit.cluster.se[2], few['mut:infected.scaled.se'], 1e-2);
  const pr = sv.profile(allFit)[2]; far('Wald for profile limit', Math.log(allFit.lower[2]), pr.lower, 1e-2);
  // plain-log limits (lifelines' default) put the control median limits at 84 to 120, not 72 to 108 (output.txt)
  const rows = infected.filter((r) => !mutOf(r)), g = sv.km({ time: pick(rows, (r) => r.hours), event: pick(rows, (r) => r.dead) }).groups[0];
  const plainLower = g.survival.map((s, i) => s * Math.exp(-1.959963984540054 * g.se[i] / s)), plainUpper = g.survival.map((s, i) => s * Math.exp(1.959963984540054 * g.se[i] / s));
  assert.deepEqual([g.time[plainLower.findIndex((v) => v <= 0.5)], g.time[plainUpper.findIndex((v) => v <= 0.5)]], [84, 120]); assert.deepEqual([g.medianLower, g.medianUpper], [72, 108]);
  // Grambsch and Therneau's 1994 approximation on cox.zph's axis gives 0.3049185 (zph.out), the score test 0.3377014
  const z = sv.zph(infFit, { transform: 'rank' }), s = z.schoenfeld, d = s.g.length, gbar = s.g.reduce((t, v) => t + v, 0) / d;
  const num = s.g.reduce((t, v, i) => t + (v - gbar) * s.scaled[i][0], 0) ** 2, den = d * infFit.cov[0][0] * s.g.reduce((t, v) => t + (v - gbar) ** 2, 0);
  near('the approximation, from the scaled residuals', num / den, 0.3049185, 5e-7); far('approximation against the score test', num / den, 0.3377014, 1e-2);
});

// ---- refusals and bad input
test('refusals are codes: no events, an aliased or constant column, a coefficient with no finite estimate', () => {
  const t = [1, 2, 3, 4, 5, 6, 7, 8], x = [0, 1, 0, 1, 0, 1, 0, 1];
  assert.equal(sv.cox({ time: t, event: t.map(() => 0), x: { x } }).reason, 'no-events');
  const twin = sv.cox({ time: t, event: t.map(() => 1), x: { x, y: x.map((v) => 2 * v + 1) } }); assert.equal(twin.ok, false); assert.equal(twin.reason, 'rank-lost');
  const flat = sv.cox({ time: t, event: t.map(() => 1), strata: x, x: { x, w: [3, 1, 4, 1, 5, 9, 2, 6] } }); assert.equal(flat.reason, 'rank-lost'); assert.deepEqual(flat.columns, ['x']); // constant inside each stratum
  const mono = sv.cox({ time: t, event: x, x: { x } }); // every death has x = 1, and none of the others dies
  assert.equal(mono.ok, false); assert.equal(mono.reason, 'monotone-likelihood'); assert.deepEqual(mono.diverging, ['x']);
  assert.equal(sv.logrank({ time: t, event: t.map(() => 0), group: x }).reason, 'no-events'); assert.equal(sv.logrank({ time: t, event: x, group: t.map(() => 'a') }).reason, 'one-group');
});
test('bad input is refused with a TypeError', () => {
  const ok = { time: [1, 2, 3], event: [1, 0, 1], x: { x: [0, 1, 0] } };
  assert.throws(() => sv.cox({ ...ok, event: [1, 2, 1] }), TypeError); assert.throws(() => sv.cox({ ...ok, time: [1, NaN, 3] }), TypeError);
  assert.throws(() => sv.cox({ ...ok, x: { x: [0, 1] } }), TypeError); assert.throws(() => sv.cox({ ...ok, x: { x: [0, null, 1] } }), TypeError);
  assert.throws(() => sv.cox({ ...ok, start: [0, 2, 0] }), TypeError); assert.throws(() => sv.cox(ok, { ties: 'exact' }), TypeError);
  assert.throws(() => sv.cox({ ...ok, cluster: ['a', null, 'b'] }), TypeError); assert.throws(() => sv.km({ time: [], event: [] }), TypeError);
  assert.throws(() => sv.km(ok, { level: 1.5 }), TypeError); assert.throws(() => sv.logrank({ time: [1, 2], event: [1, 1] }), TypeError);
  assert.throws(() => sv.profile({}), TypeError); assert.throws(() => sv.zph({}), TypeError); assert.throws(() => createSurvival({}), TypeError);
});
