// samplesize-other.mjs against the independent reference (samplesize-other.ref.py: SciPy 1.18.1, statsmodels 0.15.0; output in
// samplesize-other.ref.json). The engine's answers were committed (samplesize-other.engine.json) before the reference was run.
// Whole numbers agree exactly. Run from tally/: node --test engine/results/test/samplesize-other.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../../power/power.mjs';
import { createSizer, DESIGNS } from '../samplesize-other.mjs';
const J = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const cases = J('./samplesize-other.cases.json'), ref = J('./samplesize-other.ref.json');
const P = await loadPower(), S = createSizer(P, null);

test('every design id against the reference', () => {
  for (const [name, plan] of Object.entries(cases)) {
    const r = S.size(plan), f = ref[name];
    assert.ok(f, 'no reference for ' + name);
    assert.equal(r.ok, true, name + ': ' + r.reason);
    assert.equal(r.perGroup, f.perGroup, name + ' perGroup');
    assert.equal(r.total, f.nTotalExact !== undefined ? f.nTotalExact : f.total, name + ' total');
    if (f.events !== undefined) assert.ok(Math.abs(r.events - f.events) <= (Number.isInteger(f.events) ? 0 : 1e-5 * f.events), name + ' events ' + r.events + ' ' + f.events);
  }
  for (const d of DESIGNS) assert.ok(Object.values(cases).some((c) => c.design === d), 'no case for ' + d);
});

test('result shape and units', () => {
  for (const [name, plan] of Object.entries(cases)) {
    const r = S.size(plan);
    assert.equal(r.analysis, 'samplesize'); assert.equal(r.design, plan.design);
    assert.ok(['subjects', 'holders', 'events', 'pairs'].includes(r.unit), name);
    assert.ok(typeof r.method === 'string' && Array.isArray(r.assumes) && Array.isArray(r.notes), name);
    assert.ok(r.convention === null || (r.convention.what && r.convention.value !== undefined && r.convention.ref), name);
  }
  assert.equal(S.size(cases.cluster_prop).unit, 'holders');
  assert.equal(S.size(cases.equivalence_paired).unit, 'pairs');
  assert.equal(S.size(cases.survival_accrual).lossIncluded, true);
  assert.equal(S.size({ ...cases.survival_accrual, dropoutHazard: 0 }).lossIncluded, false);
  assert.equal(S.size(cases.rank2_d05).lossIncluded, undefined);
});

test('"Not sure" gives the convention of the rule, and says so', () => {
  const conv = (plan) => S.size(plan).conventions.map((c) => c.what + '=' + c.value).join(';');
  assert.equal(S.size({ design: 'rank2' }).perGroup, S.size({ design: 'rank2', sd: 3, difference: 1.5 }).perGroup);
  assert.match(conv({ design: 'rank2' }), /d=0\.5/);
  assert.match(conv({ design: 'spearman' }), /r=0\.3/);
  assert.equal(S.size({ design: 'spearman' }).perGroup, S.size({ design: 'spearman', r: 0.3 }).perGroup);
  assert.equal(S.size({ design: 'counts', rate1: 4 }).perGroup, S.size({ design: 'counts', rate1: 4, rateRatio: 1.5 }).perGroup);
  assert.match(conv({ design: 'counts', rate1: 4 }), /rate ratio=1\.5/);
  assert.match(conv({ design: 'survival_k', k: 3 }), /hazard ratio=0\.5/);
  assert.match(conv({ design: 'survival_k', k: 3 }), /share with the event=0\.5/);
  assert.equal(S.size({ design: 'survival_k', controlDead: 0.4 }).perGroup, S.size({ design: 'survival_k', controlDead: 0.4, hazardRatio: 0.5 }).perGroup);
  assert.match(conv({ design: 'equivalence' }), /margin=0\.5/);
  assert.equal(S.size({ design: 'equivalence', sd: 4 }).perGroup, S.size({ design: 'equivalence', sd: 4, margin: 2 }).perGroup);
  assert.equal(S.size({ design: 'equivalence', sd: 4, margin: 2 }).convention, null);
  assert.match(conv({ design: 'cluster_prop', m: 5 }), /ICC=0\.2/);
  assert.match(conv({ design: 'cluster_prop', m: 5 }), /h=0\.5/);
  assert.match(conv({ design: 'cluster_prop', m: 5, sizesVary: true }), /cv\)=0\.4/);
  assert.match(conv({ design: 'counts', rate1: 3, varyALot: true }), /dispersion/);
  assert.match(conv({ design: 'chisq', rows: 3, cols: 3 }), /w=0\.3/);
  assert.match(conv({ design: 'kappa' }), /kappa that matters=0\.6/);
});

test('identities that must hold', () => {
  const per = (p) => S.size(p).perGroup;
  // non-inferiority at margin m equals a one-sided test at alpha / 2: the same n as TOST with the far limit removed (tostN, margin 1e3 SD)
  const ni = S.size({ design: 'noninferiority', sd: 10, margin: 5, alpha: 0.05 }), t = P.tostN({ diff: 0, lower: -5, upper: 1e4, sd: 10, alpha: 0.025 });
  assert.equal(ni.perGroup, t.n);
  // overdispersion raises n, an icc raises holders, a wider spread of holder sizes raises them again
  assert.ok(per({ design: 'counts', rate1: 4, rateRatio: 1.5, dispersion: 2 }) > per({ design: 'counts', rate1: 4, rateRatio: 1.5 }));
  assert.ok(per({ design: 'cluster_prop', p1: 0.3, p2: 0.5, m: 6, icc: 0.2 }) > per({ design: 'cluster_prop', p1: 0.3, p2: 0.5, m: 6, icc: 0.05 }));
  assert.ok(per({ design: 'cluster_prop', p1: 0.3, p2: 0.5, m: 6, icc: 0.1, sizeCv: 0.6 }) >= per({ design: 'cluster_prop', p1: 0.3, p2: 0.5, m: 6, icc: 0.1 }));
  // the design effect with sizes of that spread equals the function's own (Eldridge)
  const sizes = [2, 4, 6, 8, 10], mean = 6, cv = Math.sqrt(sizes.reduce((a, v) => a + (v - mean) ** 2, 0) / 5) / mean;
  assert.ok(Math.abs(P.designEffect({ sizes, icc: 0.1 }).deff - (1 + ((cv * cv + 1) * mean - 1) * 0.1)) < 1e-12);
  // k = 2 survival_k is a two-group log-rank: its events are within 1 of Schoenfeld (the closed form drops the far tail)
  const e2 = S.size({ design: 'survival_k', k: 2, hazardRatio: 0.5, controlDead: 0.5 }).events, sf = P.survivalEvents({ hazardRatio: 0.5 }).events;
  assert.ok(Math.abs(e2 - sf) <= 1, e2 + ' ' + sf);
  // a loss share in a survival design becomes a dropout hazard and raises n
  assert.ok(S.size({ ...cases.survival_accrual, dropoutHazard: undefined, loss: 0.2 }).total > S.size({ ...cases.survival_accrual, dropoutHazard: 0 }).total);
  // a rank test needs more than the t test
  assert.ok(per({ design: 'rank2', sd: 1, difference: 0.5 }) > P.tN({ design: 'two-sample', d: 0.5 }).n);
  // more groups, more power, a smaller effect never need fewer
  assert.ok(per({ design: 'chisq', rows: 3, cols: 3, w: 0.2 }) > per({ design: 'chisq', rows: 3, cols: 3, w: 0.3 }));
  assert.ok(per({ design: 'spearman', r: 0.3, power: 0.9 }) > per({ design: 'spearman', r: 0.3 }));
});

test('the novice walk references (walk-refs.json, SciPy) before loss', () => {
  assert.equal(S.size({ design: 'counts', rate1: 5, rate2: 7.5 }).perGroup, 16);
  assert.equal(S.size(cases.survival_k3_share).perGroup, 61);
  assert.ok(Math.abs(S.size(cases.survival_accrual_median).perGroup - 64) <= 4);
  assert.equal(S.size({ design: 'equivalence' }).perGroup, 70);
  // spearman: the walk reference is the Bonett-Wright published n (89); spearmanN uses the null variance 1 and gives 87 (reported to the manager)
  assert.equal(S.size({ design: 'spearman' }).perGroup, 87);
});

test('refusals are plain codes, never a throw', () => {
  const why = (p) => S.size(p).reason;
  assert.equal(why(null), 'plan_not_an_object');
  assert.equal(why({ design: 'groups' }), 'design_not_sized');
  assert.equal(why({ design: 'spearman', r: 1.2 }), 'r');
  assert.equal(why({ design: 'counts' }), 'rate1');
  assert.equal(why({ design: 'cluster_prop' }), 'm');
  assert.equal(why({ design: 'cluster_prop', m: 5, icc: 1 }), 'icc');
  assert.equal(why({ design: 'equivalence', sd: 1, margin: 0.5, diff: 0.6 }), 'true_difference_outside_margin');
  assert.equal(why({ design: 'equivalence', margin: 0.5 }), 'sd');
  assert.equal(why({ design: 'survival_nph' }), 'duration');
  assert.equal(why({ design: 'chisq', rows: 3 }), 'table');
  assert.equal(why({ design: 'rank2', alpha: 2 }), 'alpha');
});

// plan-novice l3h (10 Dec 2026; QUESTIONS.md "survival defaults"): the walk references of walk-refs.py (SciPy, written from the papers)
test('l3h: survival conventions and staggered entry against walk-refs.json', () => {
  const W = J('./walk-refs.json').walks, near = (got, r, what) => assert.ok(Math.abs(got - r.perGroup) <= (r.tol || 0), `${what}: ${got} against ${r.perGroup}`);
  // "Not sure" on the share: the comparison group's share is 0.5 and each treated group's follows from the hazard ratio
  const k3 = S.size({ design: 'survival_k', k: 3, power: 0.9 });
  assert.equal(k3.perGroup, S.size({ design: 'survival_k', k: 3, power: 0.9, hazardRatio: 0.5, controlDead: 0.5 }).perGroup);
  near(k3.perGroup, W.survival_k, 'survival_k');
  assert.match(k3.conventions.map((c) => c.what + '=' + c.value).join(';'), /share with the event=0\.5/);
  // staggered entry, the page's plan ("Not sure" everywhere, losses 10%): Lachin-Foulkes 1986, dropout modelled once, no n / (1 - loss) after it
  // round 2 (two science reviewers): the log hazard ratio scale, the engine's default, is the Plan's scale; the paper's difference scale stays an option
  const acc = { design: 'survival_accrual', power: 0.9, duration: 24, controlMedian: 12, accrual: 12, hazardRatio: 0.5 };
  const withLoss = S.size({ ...acc, loss: 0.1 });
  near(withLoss.perGroup, W.survival_accrual, 'survival_accrual with dropout');
  assert.equal(withLoss.lossIncluded, true);
  near(S.size(acc).perGroup, W.survival_accrual_nodrop, 'survival_accrual without dropout');
  // a loss share is reached by the shortest follow-up (duration - accrual): the same as a dropout hazard of -ln(0.9) / 12 here
  assert.equal(withLoss.perGroup, S.size({ ...acc, dropoutHazard: -Math.log(0.9) / 12 }).perGroup);
  assert.equal(withLoss.method, 'lachin_foulkes_log_hr');
  near(S.size({ ...acc, scale: 'difference', loss: 0.1 }).perGroup, W.survival_accrual_difference, 'survival_accrual, difference scale');
  assert.equal(S.size({ ...acc, scale: 'difference' }).method, 'lachin_foulkes_difference');
  // sibling: no staggered entry (accrual 0), the comparison group's share 0.5 by the end, HR 0.5: the two-group survival reference (111)
  near(S.size({ design: 'survival_accrual', power: 0.9, duration: 24, accrual: 0, controlDead: 0.5, hazardRatio: 0.5 }).perGroup, { ...W.survival, tol: 1 }, 'survival_accrual with accrual 0 against survival');
  assert.equal(S.size({ ...acc, accrual: 30 }).reason, 'accrual');
  // counts in holders (rate ratio 1.5, control mean 5, m 10, ICC 0.2): within the walk's tolerance
  near(S.size({ design: 'cluster_counts', power: 0.9, m: 10, rate1: 5 }).perGroup, W.cluster_counts, 'cluster_counts');
  near(S.size({ design: 'cluster_prop', power: 0.9, m: 25 }).perGroup, W.cluster_prop, 'cluster_prop');
});

// round 2: holders designs follow one rule, a t test on holder-level means with df 2 (holders - 1) (Hayes and Moulton 2009 ch. 7; Donner and Klar 2000)
test('l3h: cluster_prop and cluster_counts reach the power on the t distribution of holder means', () => {
  const tp = (c, d) => P.tPower({ design: 'two-sample', d, n: c, alpha: 0.05 }).power;
  const pr = S.size({ design: 'cluster_prop', power: 0.9, m: 25 }), p1 = 0.5, p2 = pr.p2, de = 1 + 24 * 0.2;
  const dp = Math.abs(p1 - p2) / Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / 2 * de / 25);
  assert.ok(tp(pr.perGroup, dp) >= 0.9 && tp(pr.perGroup - 1, dp) < 0.9, 'cluster_prop ' + pr.perGroup);
  const cc = S.size({ design: 'cluster_counts', power: 0.9, m: 10, rate1: 5 }), dc = 2.5 / Math.sqrt((5 + 7.5) / 2 * 2.8 / 10);
  assert.ok(tp(cc.perGroup, dc) >= 0.9 && tp(cc.perGroup - 1, dc) < 0.9, 'cluster_counts ' + cc.perGroup);
});
