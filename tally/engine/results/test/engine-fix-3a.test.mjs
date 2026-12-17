// Faults confirmed against R 4.3.3 in docs/jobs/engine-review-2026-11-29/verify-out-edge1/REPORT.md (rows named by
// the report's item), verify-out-eng2/REPORT.md (residualCheck) and verify-out-q88/REPORT.md (task 2). The R calls
// and their output are beside each report (*.R, *.out); the numbers below are R's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const near = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, R ${want}`);
const refused = (r, reason, label) => { assert.equal(r.ok, false, label + ' ok'); assert.equal(r.reason, reason, label); };
const A = await load();
const c1 = [0.1, 0.1, 0.1];

test('results.mjs no-spread guards: values that are all equal have no spread (R var 0; t.test "data are essentially constant")', () => {
  refused(A.welch([{ values: c1 }, { values: [0.3, 0.3, 0.3] }]), 'no_spread', 'welch');
  refused(A.bartlett([{ values: c1 }, { values: [1, 2, 3] }]), 'a_group_has_no_spread', 'bartlett');   // R: K-squared Inf
  refused(A.welchanova([{ values: c1 }, { values: [1, 2, 3] }, { values: [2, 4, 5] }]), 'a_group_has_no_spread', 'welchanova');   // R oneway.test: F NaN
  // one constant group against a spread one is still a Welch test, as in R: t.test(c(.1, .1, .1), c(1, 2, 3)): t -3.2909, df 2, p 0.08125
  const w = A.welch([{ values: c1 }, { values: [1, 2, 3] }]);
  assert.equal(w.ok, true); near(w.test.value, 3.290897, 1e-6, 't'); near(w.test.df, 2, 1e-9, 'df'); near(w.test.p, 0.08124249, 1e-7, 'p');
  assert.equal(w.groups[0].sd, 0);
});

test('results.mjs welchAnova: a control that is not the index of a group is refused (was read as "all pairs" or gave an empty family)', () => {
  const g3 = [{ values: [1, 2, 3, 4] }, { values: [2, 4, 5, 7] }, { values: [4, 6, 9, 8] }];
  for (const ctl of ['0', 0.5, 5, -1]) refused(A.welchanova(g3, { control: ctl }), 'bad_control', 'control ' + JSON.stringify(ctl));
  const r = A.welchanova(g3, { control: 0 });
  assert.equal(r.effect.family.size, 2); near(r.effect.pairs.find(q => q.of[0] === 2).pHolm, 0.04468, 1e-5, 'pHolm 2 v 0');   // p.adjust over the 2 control pairs
  assert.equal(A.welchanova(g3).effect.family.size, 3); assert.equal(A.welchanova(g3, { control: null }).effect.family.size, 3);
});

test('results.mjs ksTwo with shared values: the no-ties exact P is kept (recorded in the function header, as SciPy) and the result names the convention', () => {
  const k = A.kstwo([{ values: [1, 2, 2, 3, 3] }, { values: [1, 2, 3, 3, 4, 5, 6] }]);
  near(k.test.value, 0.428571, 1e-6, 'D'); near(k.test.p, 0.545455, 1e-6, 'p (psmirnov without ties)');
  assert.ok(k.test.p >= 0.242424, 'an upper bound of R ks.test(exact = TRUE) 0.242424');
  assert.equal(k.tiesConvention, 'exact_p_of_untied_values_upper_bound_not_r_conditional_on_ties');
  assert.ok(k.warnings.includes('ties_between_groups_p_conservative'));
  assert.equal('tiesConvention' in A.kstwo([{ values: [1, 2, 3] }, { values: [4, 5, 6] }]), false);
});

test('results.mjs worstRank: deaths rank strictly below every survivor above 2^53 (R wilcox.test with the death at -Inf: W 9, exact P 0.4)', () => {
  const x = [1e16, 2e16, 3e16], y = x.map(v => v + 5e15);
  const s = A.welch([{ values: x }, { values: y }], { missing: { reason: 'died', counts: [1, 0] } }).sensitivity.result;
  assert.equal(s.U, 9); near(s.p, 0.4, 1e-12, 'p');
  const hi = A.welch([{ values: x }, { values: y }], { missing: { reason: 'died', counts: [0, 1], worse: 'high' } }).sensitivity.result;
  near(hi.p, 0.4, 1e-12, 'worse high p');   // wilcox.test(c(y, Inf), x): W 9, p 0.4
  const m = A.welchanova([{ values: x }, { values: y }, { values: x.map(v => v + 1e16) }], { missing: { reason: 'died', counts: [1, 0, 0] } }).sensitivity.result;
  near(m.pairs.find(q => q.of[0] === 1 && q.of[1] === 0).p, 0.4, 1e-12, 'multi p');
});

test('basic.mjs no-spread guards: constant groups are refused (R t.test "data are essentially constant"), not given t near 1e16', () => {
  refused(A.onesample([{ values: c1 }], { value: 0 }), 'no_spread', 'onesample');
  refused(A.student([{ values: c1 }, { values: [0.2, 0.2, 0.2] }]), 'no_spread', 'student');
  refused(A.anova([{ values: c1 }, { values: [0.2, 0.2, 0.2] }, { values: [0.7, 0.7, 0.7] }]), 'no_spread', 'anova');
});

test('basic.mjs anova: the family size counts the pairs among the groups in the test (R TukeyHSD after dropping the empty level: 3)', () => {
  const an = A.anova([{ values: [1, 2, 3] }, { values: [2, 4, 5] }, { values: [4, 6, 9] }, { values: [] }]);
  assert.equal(an.effect.family.size, 3); assert.equal(an.effect.pairs.filter(q => !q.reason).length, 3);
});

test('basic.mjs grubbs: the bound min(1, 2 n tail) is kept (recorded in the outliers header) and named in the result; R grubbs.test two.sided gives 0.3094011', () => {
  const o = A.outliers([{ values: [-1, -1, 1, 1] }], { method: 'grubbs' });
  assert.equal(o.rule.p, 'bound_min_1_2n_tail');
  const txt = JSON.stringify(o); assert.ok(/"G":0\.86602/.test(txt), 'G 0.86603'); assert.ok(/"p":1[,}]/.test(txt), 'bound 1');
});

test('basic.mjs residualCheck: Shapiro-Wilk on value minus group mean, as scipy shapiro(residuals) (SciPy 1.18.1); groups too small to judge are not run', () => {
  const sw = r => r.checks.find(c => c.id === 'residual_shape');
  const G = ls => ls.map(values => ({ values }));
  const a = sw(A.student(G([[6.69, 4.53, 5.03, 5.41, 4.21, 5.0, 5.0, 3.25, 6.02, 5.6, 4.37, 4.83, 5.51], [6.74, 6.76, 5.55, 7.55, 7.12, 7.27, 5.47, 8.65, 7.15, 6.61, 9.03, 6.95, 5.55]]))), b = sw(A.student(G([[2.59, 0.71, 4.05, 2.58, 2.26, 4.07, 1.35, 3.54, 0.94, 2.34, 1.8, 4.46, 4.77], [5.32, 17.13, 6.17, 13.04, 3.48, 1.34, 1.22, 10.84, 69.94, 9.67, 4.37, 50.0, 9.37]])));
  near(a.value, 0.9632299568706986, 1e-6, 'W set 1'); near(a.p, 0.4590684735512006, 1e-5, 'p set 1');
  near(b.value, 0.6456025702454817, 1e-6, 'W set 2'); near(b.p, 1.0375901388411152e-06, 1e-4, 'p set 2');
  assert.equal(a.on, 'residuals_from_group_means');
  // anova, 3 groups of 9 (residual df 24): pooled residuals on one scale
  const k = sw(A.anova(G([[5.1, 5.25, 4.87, 4.69, 3.57, 5.5, 4.91, 6.19, 4.63], [3.09, 4.9, 6.7, 4.62, 4.11, 3.81, 3.95, 4.7, 3.82], [6.5, 4.72, 5.11, 6.44, 6.5, 4.79, 5.33, 5.74, 4.81]]))); near(k.value, 0.9619915366472659, 1e-6, 'anova W'); near(k.p, 0.40982298287780816, 1e-5, 'anova p');
  // 10 groups of 3 are not run (never the data-free W of the earlier per-group standardising)
  assert.equal(sw(A.anova(Array.from({ length: 10 }, (_, i) => ({ values: [i, i + 1.5, i * 2 + 1] })))).outcome, 'not_run');
});

test('paired.mjs logpairedt and logxover: a raw-scale sensitivity that is refused no longer crashes the log analysis', () => {
  // R: t.test(log(b), log(a), paired = TRUE): t 3.83725306, p 0.06169566, ratio 1.58740105
  const r = A.logpairedt([{ values: [1, 2, 3] }, { values: [2, 3, 4] }]);
  assert.equal(r.ok, true, r.detail); near(r.test.value, 3.83725306, 1e-7, 't'); near(r.test.p, 0.06169566, 1e-7, 'p'); near(r.effect.estimate, 1.58740105, 1e-7, 'ratio');
  assert.deepEqual(r.sensitivity, { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: 'no_spread' });   // R on the raw pairs: "data are essentially constant"
  // R: t.test(dB, dA, var.equal = TRUE) on the log period differences: t 5.45882147, p 0.03195847, ratio 1.49534878
  const x = A.logxover([{ values: [1, 2, 3, 4] }, { values: [2, 3, 4, 5] }], { first: [0, 0, 1, 1] });
  assert.equal(x.ok, true, x.detail); near(x.test.value, 5.45882147, 1e-7, 't'); near(x.test.p, 0.03195847, 1e-7, 'p'); near(x.effect.estimate, 1.49534878, 1e-7, 'ratio');
  assert.equal(x.sensitivity.id, 'raw_scale'); assert.equal(x.sensitivity.result, null); assert.equal(typeof x.sensitivity.reason, 'string');
});

test('superiority.mjs signedRankSums: differences that overflow to +Inf and -Inf tie (R midranks of |d|: T+ 3.5, T- 2.5, r 0.1666667)', async () => {
  const S = await import('../superiority.mjs');
  const q = S.signedRankSums([Infinity, -Infinity, 1]);
  assert.equal(q.plus, 3.5); assert.equal(q.minus, 2.5);
  const r = A.rankbiserialpaired([{ values: [-1.7e308, 1.7e308, 0] }, { values: [1.7e308, -1.7e308, 1] }]);
  assert.equal(r.ok, true, r.reason); near(r.effect.estimate, 1 / 6, 1e-12, 'r'); assert.deepEqual(r.signedRanks, { positive: 3.5, negative: 2.5 });
  // finite differences: unchanged (wilcox.test(c(1.5, -2, 3, -0.5, 2.5)): V 11)
  assert.equal(S.signedRankSums([1.5, -2, 3, -0.5, 2.5]).plus, 11);
});

// R cor.test gives 0.9827076, P 0.0172924 at scales 1, 1e-90, 1e80 and 1e150; at 1e-160 R itself underflows (0.9825230, P 0.0174770).
// The correlation does not depend on the unit, so the engine gives the true value 0.9827076 there too.
test('assoc.mjs pearson and ccc at extreme scales: the true value 0.9827076, P 0.0172924 (R cor.test at scale 1) at every scale; ccc 0.9285714', () => {
  const x = [1, 2, 3, 4], y = [1, 2, 3, 5];
  for (const k of [1, 1e-90, 1e80, 1e-160, 1e150]) {
    const p = A.pearson([{ values: x.map(v => v * k) }, { values: y.map(v => v * k) }]), c = A.ccc([{ values: x.map(v => v * k) }, { values: y.map(v => v * k) }]);
    assert.equal(p.ok, true, 'pearson at ' + k); near(p.effect.estimate, 0.98270763, 1e-8, 'r at ' + k); near(p.test.p, 0.01729237, 1e-8, 'P at ' + k);
    assert.ok(p.effect.ci.every(Number.isFinite), 'r limits at ' + k);
    assert.equal(p.checks[0].outcome !== 'not_computable', true, 'residual check at ' + k);
    assert.equal(c.ok, true, 'ccc at ' + k + ': ' + c.reason); near(c.effect.estimate, 0.9285714, 1e-7, 'ccc at ' + k); assert.ok(c.effect.ci.every(Number.isFinite), 'ccc limits at ' + k);
  }
  const a = A.ccc([{ values: x }, { values: y }]), b = A.ccc([{ values: x.map(v => v * 1e80) }, { values: y.map(v => v * 1e80) }]);
  near(b.effect.ci[0], a.effect.ci[0], 1e-12, 'ccc lower'); near(b.locationShift, a.locationShift, 1e-12, 'location shift'); near(b.biasCorrection, a.biasCorrection, 1e-12, 'bias correction');
});

test('assoc.mjs spearman with ties, 9 pairs or fewer: the exact permutation P is kept (recorded above spearman()) and labelled; R cor.test gives the t approximation 0.0048182', () => {
  const s = A.spearman([{ values: [1, 2, 3, 4, 5] }, { values: [1, 2, 2, 3, 4] }]);
  near(s.test.p, 0.03333333, 1e-8, 'P (exhaustive permutation in R: 0.03333333)'); assert.equal(s.test.method, 'exact_permutation_with_ties');
});

test('gee.mjs residual_shape: holder-mean deviations on one common scale (scipy shapiro(h - ave(h, g)), SciPy 1.18.1); 2 groups of 18 holders (residual df 34; normrule.mjs needs 33 for GEE)', () => {
  const rows = []; const data = [[[2.55, 2.67, 2.43], [2.98, 2.78, 2.93], [6.06, 5.63, 5.57], [4.67, 4.64, 4.34], [5.07, 4.38, 3.77], [3.1, 3.72, 3.72], [2.8, 2.27, 3.27], [5.02, 3.93, 4.01], [4.83, 4.58, 3.68], [4.19, 3.97, 3.86], [5.55, 5.32, 6.07], [4.09, 4.52, 4.37], [4.84, 4.5, 4.05], [3.35, 3.52, 3.48], [4.95, 4.71, 5.12], [3.9, 4.2, 3.61], [5.4, 5.1, 5.63], [2.9, 3.3, 3.05]], [[5.38, 5.74, 5.1], [4.21, 3.5, 3.19], [6.02, 6.62, 6.11], [4.26, 4.62, 4.74], [5.04, 4.41, 5.18], [4.11, 4.55, 4.75], [6.94, 8.09, 8.32], [6.52, 7.19, 7.91], [4.74, 5.06, 4.15], [6.05, 6.18, 6.17], [6.15, 6.67, 5.72], [6.35, 6.15, 5.21], [6.43, 6.86, 6.82], [5.5, 5.9, 5.2], [7.3, 6.8, 7.1], [4.9, 5.3, 5.6], [6.6, 6.2, 6.9], [5.8, 5.4, 6.1]]]; let h = 0;
  ['a', 'b'].forEach((g, gi) => data[gi].forEach(vals => { h++; vals.forEach(v => rows.push({ group: g, holder: 'h' + h, value: v })); }));
  const c = A.clustered({ groups: ['a', 'b'], rows }, { outcome: 'measure' }).checks.find(x => x.id === 'residual_shape');
  near(c.value, 0.9822963413587188, 1e-7, 'W'); near(c.p, 0.8199338300814615, 1e-6, 'p');   // SciPy 1.18.1 on the 36 holder means; was 13 holders a group, now below the rule of normrule.mjs (GEE_DF_MIN 33)
  assert.equal(c.on, 'holder_mean_residuals_from_group_means');
});

test('fits.mjs plateauCorner with x on a large offset: R QR of the Jacobian, larger of the two sides: SE b 0.0282843, plateau 0.0365148 at every offset; SE a 2828.47 (1e5), 28284.31 (1e6)', () => {
  const y = [1, 2, 3, 4, 5, 5.1, 4.9, 5], rel = (got, want, tol, label) => assert.ok(Math.abs(got / want - 1) <= tol, `${label}: got ${got}, R ${want}`);
  for (const [off, seA] of [[0, 0.0529150262], [1e4, 282.885141], [1e5, 2828.46955], [3e5, 8485.3238], [1e6, 28284.3137]]) {
    const r = A.linearplateau({ x: y.map((_, i) => off + i), y }), se = nm => r.parameters.find(q => q.name === nm).se;
    assert.equal(r.ok, true); rel(se('b'), 0.0282842712, 1e-8, 'SE b at ' + off); rel(r.derived.plateau.se, 0.03651484, 1e-6, 'SE plateau at ' + off); rel(se('a'), seA, 1e-8, 'SE a at ' + off);
  }
});

test('groups.mjs thetaLowerLimit: R fixed-mean negative binomial profile (dnbinom, optimize, uniroot), 2 x drop = 1: lower limits 0.9039199 (side a) and 1.22972 (side b)', () => {
  const y = [1, 1, 2, 5, 1, 0, 1, 1, 0, 0, 0, 1, 3, 8, 1, 12, 5, 0, 7, 15, 2, 6, 9, 4], side = y.map((_, i) => (i < 12 ? 0 : 1));
  const r = A.nbreg({ sides: ['a', 'b'], y, side, exposure: y.map(() => 1) });
  assert.equal(r.ok, true, r.reason);
  const m = JSON.stringify(r).match(/"thetas":\[([^\]]+)\]/), th = m[1].split(',').map(Number);
  near(th[0], 0.9039199, 2e-6, 'side a'); near(th[1], 1.22972, 2e-6, 'side b');
});

test('level order: number labels go by value, as R factor() (default control 2, not "10"): threefactor, ancova, gls', () => {
  // logit3, dose 2/10/50 x sex, 120 rows (verify-out-edge1/15-logit3-data.csv): R levels "2", "10", "50"
  let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const dose = [], sex = [], y = [];
  for (const d of [2, 10, 50]) for (const x of ['f', 'm']) for (let r = 0; r < 20; r++) { dose.push(d); sex.push(x); y.push(rnd() < (d === 2 ? 0.3 : d === 10 ? 0.5 : 0.7) ? 1 : 0); }
  const t = A.logit3({ y, dose, sex }, { response: 'y', factor: 'dose', by: 'sex' });
  assert.equal(t.ok, true, t.reason); assert.equal(t.effect.family.control, '2'); assert.deepEqual(t.levels.dose, ['2', '10', '50']);
  assert.deepEqual(t.effect.contrasts.map(q => q.of), [['10', '2'], ['50', '2']]);
  // ancova: R lm(y ~ group + x), group = factor(c(5, 10, 50)): levels "5", "10", "50"; 10 - 5 = 1.7, 50 - 5 = 3.8
  const a = A.ancova({ y: [5.1, 4.8, 5.5, 6.9, 7.2, 6.6, 9.1, 8.7, 9.4], x: [1, 2, 3, 2, 3, 4, 3, 4, 5], group: [5, 5, 5, 10, 10, 10, 50, 50, 50] }, {});
  assert.deepEqual(a.levels, ['5', '10', '50']);
  const c = a.effect.contrasts; assert.deepEqual(c.map(q => q.of), [['10', '5'], ['50', '5']]); near(c[0].estimate, 1.7, 1e-9, '10 - 5'); near(c[1].estimate, 3.8, 1e-9, '50 - 5');
  // twowayvar: R levels(factor(c(2, 4, 8, 16))) = "2", "4", "8", "16"
  s = 13; const y2 = [], d2 = [], x2 = [];
  for (const d of [2, 4, 8, 16]) for (const x of ['f', 'm']) for (let r = 0; r < 4; r++) { d2.push(d); x2.push(x); y2.push(10 + Math.log2(d) + (x === 'm' ? 1 : 0) + (x === 'm' ? 2 : 0.5) * (rnd() - 0.5)); }
  const g = A.twowayvar({ y: y2, dose: d2, sex: x2 }, { response: 'y', factor: 'dose', by: 'sex' }), j = JSON.stringify(g);
  assert.equal(g.ok, true, g.reason); assert.ok(j.includes('"control":"2"'), 'control 2'); assert.equal(j.includes('"control":"16"'), false);
  // text labels keep their order; mixed labels are text
  const b = A.ancova({ y: [5.1, 4.8, 5.5, 6.9, 7.2, 6.6, 9.1, 8.7, 9.4], x: [1, 2, 3, 2, 3, 4, 3, 4, 5], group: ['b', 'b', 'b', 'a', 'a', 'a', '10', '10', '10'] }, {});
  assert.deepEqual(b.levels, ['10', 'a', 'b']);
});

test('ancova.mjs HC3 sensitivity: a covariate named "group1" is not taken for level 1 of "group" (R lm: group2 2.959091, HC3 SE 0.3038286)', () => {
  const r = A.ancova({ y: [1.2, 2.1, 2.9, 4.2, 5.1, 6.3, 6.8, 8.1], group: [1, 1, 1, 1, 2, 2, 2, 2], group1: [1, 2, 3, 4, 2, 3, 4, 6] }, { covariate: 'group1' });
  near(r.effect.estimate, 2.959091, 1e-6, 'estimate');
  const h = r.sensitivity.result.contrasts[0];
  near(h.estimate, 2.959091, 1e-6, 'HC3 estimate'); near(h.se, 0.3038286, 1e-6, 'HC3 SE');
});

test('ancova2 on logs: the raw-scale sensitivity keeps the log analysis layout (R: group:sex P 0.318189 on logs, 4.768933e-12 raw; raw b - a averaged over sex 8.78239411, SE 0.336167143)', () => {
  const d = readFileSync(new URL('../../../docs/jobs/engine-review-2026-11-29/verify-out-edge1/18-ancova2-data.csv', import.meta.url), 'utf8').trim().split('\n').slice(1).map(l => l.split(','));
  const r = A.logancova2({ y: d.map(q => +q[0]), x: d.map(q => +q[1]), group: d.map(q => q[2]), sex: d.map(q => q[3]) }, { by: 'sex' });
  near(r.interaction.p, 0.318189, 1e-6, 'log interaction P'); assert.equal(r.effect.report, 'main_effect'); assert.equal(r.effect.contrasts.length, 1);
  const raw = r.sensitivity.result;
  near(raw.interaction.p, 4.768933e-12, 1e-17, 'raw interaction P'); assert.equal(raw.effect.report, 'main_effect'); assert.equal(raw.effect.reason, 'layout_of_the_log_analysis');
  assert.equal(raw.effect.contrasts.length, 1); near(raw.effect.contrasts[0].estimate, 8.78239411, 1e-7, 'raw b - a'); near(raw.effect.contrasts[0].se, 0.336167143, 1e-7, 'raw SE');
  assert.equal(r.sensitivity.sameClass, true);
});

test('crossval.mjs logistic: quasi-separated training rows are flagged (R glm: slope 19.57, SE 5377, no finite fit), not fitted with slope 33', () => {
  const x = [0, 0, 0, 0, 1, 1, 1, 1, 1, 0], y = [0, 1, 0, 1, 1, 1, 1, 1, 0, 0], fold = ['b', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'a', 'a'];
  const r = A.crossvalidation({ y, x, fold }, { model: 'logistic' }), fa = r.perFold.find(f => f.fold === 'a');
  assert.equal(fa.flagged, 'training_rows_separate_the_classes_perfectly'); assert.ok(r.flaggedFolds.includes('a'));
});

test('crossval.mjs logistic: one far row fitted at 1 does not stop the fit, in either coding of y (R glm slope 1.219594 and -1.219594)', () => {
  const x = [-2, -1.5, -1, -1, -0.5, 0, 0, 0.5, 1, 1, 1.5, 2, 80, 0.2, -0.2], y = [0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0], fold = x.map((_, i) => (i < 13 ? 'b' : 'a'));
  for (const [yy, slope] of [[y, 1.219594], [y.map(v => 1 - v), -1.219594]]) {
    const fa = A.crossvalidation({ y: yy, x, fold }, { model: 'logistic' }).perFold.find(f => f.fold === 'a');
    assert.equal(fa.flagged, null); near(fa.coefficients[1], slope, 1e-5, 'slope'); near(fa.coefficients[0], 0, 1e-8, 'intercept');
  }
});

// icluster data of verify-out-edge1/04-08-icluster.mjs: 96 flies in 16 vials (seed 7)
function flies() {
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, rate = [0.15, 0.25, 0.2, 0.35];
  const d = { lastAlive: [], foundDead: [], treatment: [], within: [], cluster: [] }; let vial = 0;
  for (let c = 0; c < 4; c++) for (let v = 0; v < 4; v++) { vial++; const fr = Math.exp(0.3 * (rnd() - 0.5));
    for (let f = 0; f < 6; f++) { const T = -Math.log(rnd()) / (rate[c] * fr), day = Math.ceil(T);
      if (day > 10) { d.lastAlive.push(10); d.foundDead.push(null); } else { d.lastAlive.push(day - 1); d.foundDead.push(day); }
      d.treatment.push(c % 2 ? 'drug' : 'ctl'); d.within.push(c < 2 ? 'L1' : 'L2'); d.cluster.push(vial); } }
  return d;
}

test('icluster.mjs: a fly lost at time 0 changes nothing (R survreg refuses the row; without it the fit is that of the base data: ratio 0.69310, P 0.37182, scaled P 0.25817)', () => {
  const base = flies(), r0 = A.icluster(base);
  near(r0.effect.estimate, 0.6931048851627689, 1e-9, 'ratio'); near(r0.test.p, 0.37182277474556163, 1e-9, 'P');
  const add = vial => ({ lastAlive: [0, ...base.lastAlive], foundDead: [null, ...base.foundDead], treatment: ['ctl', ...base.treatment], within: ['L1', ...base.within], cluster: [vial, ...base.cluster] });
  for (const vial of [1, 99]) {
    const r = A.icluster(add(vial));
    assert.deepEqual(r.leftOut, { rows: 1, reason: 'last_seen_alive_at_time_0_never_found_dead' });
    const { leftOut, ...rest } = r; assert.deepEqual(rest, r0, 'every number as the base data, vial ' + vial);
  }
  assert.equal(r0.counts.clusters, 16); assert.equal('leftOut' in r0, false);
});

test('icluster.mjs: vial 1 written as 1 and "1" is one vial (R: length(unique(c(1, "1"))) = 1): 16 clusters, P 0.37182', () => {
  const base = flies(), r0 = A.icluster(base), r = A.icluster({ ...base, cluster: base.cluster.map((v, i) => (v === 1 && i % 2 ? String(v) : v)) });
  assert.equal(r.counts.clusters, 16); near(r.effect.estimate, r0.effect.estimate, 1e-12, 'ratio'); near(r.test.p, r0.test.p, 1e-12, 'P');
});

// Rule from the R simulation in docs/jobs/engine-review-2026-11-29/verify-out-smallnorm/REPORT.md (324 cells, 20,000 normal data sets
// each): within-group standardised residuals reject about 0.062 at n = 2k for every k and about 0.05 from n = 4k; two groups of 2
// always reject; raw residuals reject up to 0.997 when the SDs differ, so Welch models keep the standardising.
test('residual check with within-group standardising (welch, welchanova, Welch tost): not computable unless every group has 4k values; pooled tost uses raw residuals as R', () => {
  const sw = r => r.checks.find(c => c.id === 'residual_shape'), small = 'too_few_per_group_for_shape';
  // two groups of 2: was W 0.728634, p 0.023857 for any data
  for (const [a, b] of [[[1, 2], [5, 9]], [[3, 3.5], [10, 40]]]) {
    const w = sw(A.welch([{ values: a }, { values: b }]));
    assert.equal(w.outcome, 'not_computable'); assert.equal(w.reason, small); assert.equal(w.needsPerGroup, 8); assert.equal(w.smallestGroup, 2); assert.equal('value' in w, false);
    // tost follows normrule.mjs (smallest group >= 4 and residual df >= max(24, 12 + k)): not run, with the counts
    const t = sw(A.tost([{ values: a }, { values: b }], { margins: [-50, 50] }));
    assert.equal(t.outcome, 'not_run'); assert.equal(t.reason, 'too_few_to_judge'); assert.equal(t.smallest, 2);
  }
  // pooled tost (normrule.mjs: residual df >= 24, so two groups of 13): SciPy 1.18.1 shapiro(residuals from the group means): W 0.9589811638012212, p 0.37188389577117165
  const a13 = [1, 2, 4, 7, 11, 12, 14, 19, 21, 22, 25, 30, 33], b13 = [3, 5, 6, 9, 15, 16, 18, 26, 27, 29, 34, 40, 45];
  const p1 = sw(A.tost([{ values: a13 }, { values: b13 }], { margins: [-50, 50], welch: false }));
  near(p1.value, 0.9589811638012212, 1e-7, 'W'); near(p1.p, 0.37188389577117165, 1e-6, 'p'); assert.equal(p1.on, 'residuals_from_group_means');
  assert.equal(sw(A.tost([{ values: a13 }, { values: b13.slice(1) }], { margins: [-50, 50], welch: false })).outcome, 'not_run');   // df 23
  // welchanova, groups of 3 (10 such groups were always "departure", W 0.893146): 4 groups need 16 each
  const g3 = A.welchanova([[1, 2, 4], [3, 5, 6], [2, 4, 9], [5, 6, 8]].map(v => ({ values: v })));
  assert.equal(sw(g3).reason, small); assert.equal(sw(g3).needsPerGroup, 16);
  // at the threshold the check runs: 2 groups of 8 (welch, Welch tost), 3 groups of 12 (welchanova); one value fewer and it does not
  const a8 = [1, 2, 4, 7, 11, 12, 14, 19], b8 = [3, 5, 6, 9, 15, 16, 18, 26], w8 = sw(A.welch([{ values: a8 }, { values: b8 }]));
  assert.equal(w8.n, 16); assert.ok(w8.value > 0 && w8.value <= 1); assert.equal(w8.on, 'residuals_standardised_within_group');
  // R: z <- c((a - mean(a)) / sd(a), (b - mean(b)) / sd(b)); shapiro.test(z): W 0.9248153, p 0.2015542
  near(w8.value, 0.9248153, 1e-6, 'W, 2 groups of 8'); near(w8.p, 0.2015542, 1e-6, 'p, 2 groups of 8');
  assert.equal(sw(A.tost([{ values: a8 }, { values: b8 }], { margins: [-50, 50] })).outcome, 'not_run');   // Welch tost follows normrule.mjs: residual df 14 < 24
  assert.equal(sw(A.tost([{ values: a13 }, { values: b13 }], { margins: [-50, 50] })).n, 26);
  assert.equal(sw(A.welch([{ values: a8 }, { values: b8.slice(1) }])).reason, small);
  const c12 = [a8.concat([21, 22, 25, 30]), b8.concat([27, 29, 33, 40]), [2, 4, 5, 8, 9, 20, 21, 23, 24, 28, 31, 35]];
  assert.equal(sw(A.welchanova(c12.map(v => ({ values: v })))).n, 36);
  assert.equal(sw(A.welchanova(c12.map((v, i) => ({ values: i ? v : v.slice(1) })))).reason, small);
});

test('clusteredcat: a holder written as 1 and "1" is one holder, as in icluster (R factor() after as.character: one level)', () => {
  let s = 5; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const g = [], h = [], y = [];
  for (let k = 1; k <= 24; k++) for (let j = 0; j < 4; j++) { h.push(k); g.push(k % 2 ? 'A' : 'B'); y.push(rnd() < (k % 2 ? 0.35 : 0.6) ? 'x' : 'y'); }
  const r0 = A.clusteredcat({ g, h, y }, { group: 'g', holder: 'h', outcome: 'y' });
  const r = A.clusteredcat({ g, h: h.map((v, i) => (v === 1 && i % 2 ? '1' : v)), y }, { group: 'g', holder: 'h', outcome: 'y' });
  assert.equal(r0.ok, true, r0.reason); assert.deepEqual(r, r0);
});

test('mixed and repeated order number labels by the one rule of units.mjs (sortLevels)', async () => {
  const { sortLevels } = await import('../units.mjs');
  assert.deepEqual(sortLevels(['10', '2', '50']), ['2', '10', '50']); assert.deepEqual(sortLevels(['1e1', '2', '-3', '.5']), ['-3', '.5', '2', '1e1']);
  assert.deepEqual(sortLevels(['10', '5', 'a']), ['10', '5', 'a']); assert.deepEqual(sortLevels(['0x10', '2', '10']), ['0x10', '10', '2']);   // not a plain number: text order
  for (const f of ['mixed.mjs', 'repeated.mjs']) { const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8'); assert.ok(src.includes('return sortLevels(set);'), f); assert.equal(/Number\(a\) - Number\(b\)/.test(src), false, f); }
});

test('crossval.mjs logistic: an ordinary fit with x near 10 and a spread of 0.001 is not called separated by the drift rule (R glm: intercept -81.543204, slope 8.135020, converged)', () => {
  const x = [10.0015, 10.0015, 9.9985, 9.9985, 9.9995, 9.9995, 10, 9.997, 9.9995, 10.0005, 10.0005, 10, 10.0025, 10, 9.9965, 10.0015, 10.0005, 10.009, 9.9985, 10, 10, 9.999, 10.0005, 10.0025, 10.0005, 9.999, 9.9885, 10, 10.0005, 9.9995, 10.0005];
  const y = [1, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0];
  const r = A.crossvalidation({ y: [...y, 0, 1], x: [...x, x[0], x[1]], fold: [...y.map(() => 'b'), 'a', 'a'] }, { model: 'logistic' }), fa = r.perFold.find(f => f.fold === 'a');
  assert.equal(fa.flagged, null); near(fa.coefficients[1], 8.135020082, 1e-4, 'slope'); near(fa.coefficients[0], -81.543204257, 1e-3, 'intercept');
});

// The old small case of engine/reference/cases-by-hand/1.7.json (6 v 7; R W 0.945838, p 0.536768 on the standardised residuals): under the
// 4k rule the engine does not run the check, and "not computable" is Tally's own rule, not an R result, so it is tested here
// (docs/jobs/engine-review-2026-11-29/verify-out-refs-1.7/REPORT.md).
test('welch 6 v 7: the shape check is not computable, needs 8 per group, smallest group 6; welchanova 6, 7, 8 needs 12', () => {
  const a = [4.1, 5.2, 6.3, 5.5, 4.8, 6.9], b = [7.2, 9.9, 8.1, 6.6, 9.4, 8.8, 7.7], c = [5.9, 6.1, 7.3, 8.4, 6.2, 5.0, 7.0, 6.4];
  const r = A.welch([{ values: a }, { values: b }]), k = r.checks.find(x => x.id === 'residual_shape');
  assert.equal(r.ok, true); assert.equal(k.outcome, 'not_computable'); assert.equal(k.reason, 'too_few_per_group_for_shape'); assert.equal(k.needsPerGroup, 8); assert.equal(k.smallestGroup, 6);
  assert.equal('value' in k, false); assert.equal('p' in k, false); assert.ok(Number.isFinite(r.test.p), 'the result itself stands');
  const k3 = A.welchanova([a, b, c].map(v => ({ values: v }))).checks.find(x => x.id === 'residual_shape');
  assert.equal(k3.reason, 'too_few_per_group_for_shape'); assert.equal(k3.needsPerGroup, 12); assert.equal(k3.smallestGroup, 6);
});
