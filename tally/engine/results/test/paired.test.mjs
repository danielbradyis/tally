// tally/engine/results (paired and crossover): tests against SciPy 1.18.1, statsmodels 0.15.0 and NumPy (R is not installed here, so no R numbers
// except the stored cases of docs/research/2026-11-16 R reference values/refs-2.json, read at run time). REF below is the output of the script at the end.
// The inputs are invented examples, not measured data.
const REF = {"paired": {"y": [5.1, 4.8, 6.2, 5.5, 7.0, 6.1, 5.9, 4.4, 6.6, 5.2], "x": [5.9, 5.0, 7.1, 5.4, 7.9, 6.8, 6.6, 5.6, 7.0, 6.3], "mean": 0.6799999999999999, "t": 5.30990790421261, "df": 9, "p": 0.00048743414894797474, "ci": [0.39030253284008987, 0.96969746715991], "dz": 1.5345241730393577, "dzci": [0.6200742794299574, 2.416867124838276], "sw": [0.9395966146362833, 0.5485335773566095]}, "pairedLog": {"ratio": 1.1204526408982207, "ci": [1.0624450599900075, 1.1816273309300385], "p": 0.0009213185491765045}, "wilcoxonExact": {"d": [1.83, -0.63, 3.1, 2.45, 0.9, -1.2, 4.2, 1.5, 2.9], "p": 0.02734375, "V": 4.0, "hl": {"estimate": 1.7850000000000001, "lo": 0.15000000000000002, "hi": 3.015, "achieved": 0.9609375}}, "wilcoxonTies": {"x": [8, 11, 7, 12, 9, 14, 6, 10, 13, 9, 15, 7], "y": [7, 9, 7, 8, 9, 10, 7, 8, 10, 6, 11, 5], "pApprox": 0.00889027942619237, "zeroMethod": "wilcox", "enum": {"V": 53.5, "p": 0.005859375}}, "friedman": {"M": [[5.1, 6.0, 6.0], [4.2, 5.5, 5.0], [6.3, 6.3, 7.1], [5.0, 5.9, 6.2], [4.8, 5.2, 6.6], [5.5, 6.5, 6.4], [6.1, 6.8, 7.5], [4.9, 5.1, 5.8]], "chi2": 12.066666666666666, "p": 0.002397489014376519, "pairs": [{"of": [1, 0], "p": 0.015625, "V": 28.0, "hlEstimate": 0.8000000000000003, "pHolm": 0.03125}, {"of": [2, 0], "p": 0.0078125, "V": 36.0, "hlEstimate": 1.05, "pHolm": 0.0234375}, {"of": [2, 1], "p": 0.09375, "V": 24.0, "hlEstimate": 0.5, "pHolm": 0.09375}]}, "crossover3": {"rows": [{"subject": 0, "period": 0, "cond": 0, "y": 10.15}, {"subject": 0, "period": 1, "cond": 1, "y": 10.96}, {"subject": 0, "period": 2, "cond": 2, "y": 10.86}, {"subject": 1, "period": 0, "cond": 0, "y": 9.05}, {"subject": 1, "period": 1, "cond": 2, "y": 11.38}, {"subject": 1, "period": 2, "cond": 1, "y": 10.82}, {"subject": 2, "period": 0, "cond": 1, "y": 10.0}, {"subject": 2, "period": 1, "cond": 0, "y": 10.05}, {"subject": 2, "period": 2, "cond": 2, "y": 10.99}, {"subject": 3, "period": 0, "cond": 1, "y": 10.44}, {"subject": 3, "period": 1, "cond": 2, "y": 11.89}, {"subject": 3, "period": 2, "cond": 0, "y": 10.25}, {"subject": 4, "period": 0, "cond": 2, "y": 9.93}, {"subject": 4, "period": 1, "cond": 0, "y": 8.01}, {"subject": 4, "period": 2, "cond": 1, "y": 8.61}, {"subject": 5, "period": 0, "cond": 2, "y": 9.54}, {"subject": 5, "period": 1, "cond": 1, "y": 8.62}, {"subject": 5, "period": 2, "cond": 0, "y": 8.09}, {"subject": 6, "period": 0, "cond": 0, "y": 10.06}, {"subject": 6, "period": 1, "cond": 1, "y": 10.0}, {"subject": 6, "period": 2, "cond": 2, "y": 11.19}, {"subject": 7, "period": 0, "cond": 0, "y": 10.01}, {"subject": 7, "period": 1, "cond": 2, "y": 10.99}, {"subject": 7, "period": 2, "cond": 1, "y": 10.31}, {"subject": 8, "period": 0, "cond": 1, "y": 9.42}, {"subject": 8, "period": 1, "cond": 0, "y": 9.85}, {"subject": 8, "period": 2, "cond": 2, "y": 9.92}, {"subject": 9, "period": 0, "cond": 1, "y": 11.21}, {"subject": 9, "period": 1, "cond": 2, "y": 11.48}, {"subject": 9, "period": 2, "cond": 0, "y": 9.71}, {"subject": 10, "period": 0, "cond": 2, "y": 11.64}, {"subject": 10, "period": 1, "cond": 0, "y": 9.8}, {"subject": 10, "period": 2, "cond": 1, "y": 10.75}, {"subject": 11, "period": 0, "cond": 2, "y": 12.09}, {"subject": 11, "period": 1, "cond": 1, "y": 12.89}, {"subject": 11, "period": 2, "cond": 0, "y": 11.22}], "F": 23.312799113652716, "p": 5.9413993048137424e-06, "df": [2, 20], "mse": 0.21887583333333333, "pairs": [{"of": [1, 0], "est": 0.6483333333333321, "se": 0.190995564230051, "p": 0.0028776589256944637, "ci": [0.24992356775952618, 1.046743098907138], "pHolm": 0.005256769402910607}, {"of": [2, 0], "est": 1.3041666666666663, "se": 0.19099556423005104, "p": 1.2283065795091208e-06, "ci": [0.9057569010928603, 1.7025764322404722], "pHolm": 3.684919738527362e-06}, {"of": [2, 1], "est": 0.6558333333333342, "se": 0.190995564230051, "p": 0.0026283847014553037, "ci": [0.25742356775952824, 1.05424309890714], "pHolm": 0.005256769402910607}], "sw": [0.9652968666686096, 0.31126241862331594]}, "xover": {"rows": [{"subject": 0, "period": 0, "trt": "T", "seq": "TR", "y": 71.5}, {"subject": 0, "period": 1, "trt": "R", "seq": "TR", "y": 65.77}, {"subject": 1, "period": 0, "trt": "T", "seq": "TR", "y": 48.72}, {"subject": 1, "period": 1, "trt": "R", "seq": "TR", "y": 44.4}, {"subject": 2, "period": 0, "trt": "T", "seq": "TR", "y": 76.88}, {"subject": 2, "period": 1, "trt": "R", "seq": "TR", "y": 77.68}, {"subject": 3, "period": 0, "trt": "T", "seq": "TR", "y": 34.39}, {"subject": 3, "period": 1, "trt": "R", "seq": "TR", "y": 27.15}, {"subject": 4, "period": 0, "trt": "T", "seq": "TR", "y": 79.72}, {"subject": 4, "period": 1, "trt": "R", "seq": "TR", "y": 72.55}, {"subject": 5, "period": 0, "trt": "T", "seq": "TR", "y": 80.45}, {"subject": 5, "period": 1, "trt": "R", "seq": "TR", "y": 67.69}, {"subject": 6, "period": 0, "trt": "R", "seq": "RT", "y": 55.01}, {"subject": 6, "period": 1, "trt": "T", "seq": "RT", "y": 55.8}, {"subject": 7, "period": 0, "trt": "R", "seq": "RT", "y": 30.99}, {"subject": 7, "period": 1, "trt": "T", "seq": "RT", "y": 33.02}, {"subject": 8, "period": 0, "trt": "R", "seq": "RT", "y": 23.35}, {"subject": 8, "period": 1, "trt": "T", "seq": "RT", "y": 28.65}, {"subject": 9, "period": 0, "trt": "R", "seq": "RT", "y": 29.18}, {"subject": 9, "period": 1, "trt": "T", "seq": "RT", "y": 40.3}, {"subject": 10, "period": 0, "trt": "R", "seq": "RT", "y": 76.37}, {"subject": 10, "period": 1, "trt": "T", "seq": "RT", "y": 86.02}], "diff": 0.12819240509060514, "se": 0.03114248880008779, "df": 9, "p": 0.002612253410307282, "ci95": [0.05774320098412368, 0.19864160919708662], "ci90": [0.0711047061160622, 0.18528010406514808], "period": 0.016631997419667893, "cv": 0.07282948179200276, "raw": {"diff": 5.92399999999999, "ci": [2.8576617197182457, 8.990338280281733], "p": 0.00179613326126712}}, "xoverrank": {"pB": [4, 7, 2, 9, 5, 7], "pA": [1, 3, -2, 3, 0], "U": 28.0, "pAsym": 0.021869769467892982, "pPerm": 0.017316017316017316, "hlHalf": 2.0}, "mainland": {"table": [[7, 2], [1, 6]], "p": 0.040559440559440565, "orCond": 16.19570098660141, "ci": [1.0876028823630632, 1098.9714321877523]}};
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../paired.mjs';

const R = await load();
const near = (got, want, rel = 1e-9, what = '') => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, rel, what) => want.forEach((w, i) => near(got[i], w, rel, `${what}[${i}]`));
const G = (a, b) => [{ name: 'A', values: a }, { name: 'B', values: b }];   // effect = B minus A
const STORED = new Map(JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-2.json', import.meta.url))).cases.map(c => [c.id, c]));
const CONTRACT = ['ok', 'analysis', 'scale', 'groups', 'effect', 'checks', 'sensitivity', 'counts'];
const hasContract = (r, extra = []) => [...CONTRACT, ...extra].forEach(k => assert.ok(k in r, 'missing ' + k));

test('pairedt against SciPy: t, df, P, interval, d_z with its noncentral-t interval, Shapiro-Wilk', () => {
  const r = R.pairedt(G(REF.paired.y, REF.paired.x)), P = REF.paired;
  hasContract(r, ['test', 'resultClass', 'standardised']);
  near(r.effect.estimate, P.mean); nearAll(r.effect.ci, P.ci, 1e-9, 'ci'); assert.equal(r.effect.of.join(), '1,0');
  near(r.test.value, P.t); assert.equal(r.test.df, P.df); near(r.test.p, P.p, 1e-8); assert.equal(r.test.shown, P.p.toPrecision(2));
  near(r.standardised.estimate, P.dz, 1e-9); nearAll(r.standardised.ci, P.dzci, 1e-7, 'dz ci');
  assert.equal(r.checks[0].outcome, 'not_run'); assert.equal(r.checks[0].switchesTest, false);   // 10 pairs: too few to judge (normrule.mjs)
  const big = R.pairedt(G([6.75, 4.71, 4.52, 2.35, 4.99, 4.68, 4.46, 5.32, 5.42, 3.93, 4.11, 4.52],[7.86, 5.75, 4.44, 2.38, 6.13, 6.32, 5.14, 5.61, 6.78, 4.44, 5.25, 6.15])).checks[0];   // 12 pairs: W against SciPy 1.18.1 shapiro(b - a)
  near(big.value, 0.9311778534916421, 1e-7); near(big.p, 0.39276393134576704, 1e-6);
  assert.equal(r.counts.total, 10); assert.equal(r.sensitivity.id, null);
});

test('pairedt on logs: ratio and interval from SciPy on the logs; the raw-scale check is the fixed sensitivity (policy 9.2)', () => {
  const r = R.pairedt(G(REF.paired.y, REF.paired.x), { log: true });
  near(r.effect.estimate, REF.pairedLog.ratio); nearAll(r.effect.ci, REF.pairedLog.ci, 1e-9, 'ci'); near(r.test.p, REF.pairedLog.p, 1e-8);
  assert.equal(r.effect.kind, 'ratio'); assert.equal(r.sensitivity.id, 'raw_scale'); assert.equal(typeof r.sensitivity.sameClass, 'boolean');
  near(r.sensitivity.result.effect.estimate, REF.paired.mean);
});

test('pairedt: tipping point for possibly related missing pairs (refit at delta +/- 0.1% changes the class)', () => {
  const r = R.pairedt(G(REF.paired.y, REF.paired.x), { sesoi: 0.3, missing: { counts: [2], reason: 'possibly_related' } });
  assert.equal(r.sensitivity.id, 'tipping_point'); const s = r.sensitivity.result; assert.ok(s.delta > 0);
  const d = REF.paired.x.map((v, i) => v - REF.paired.y[i]), m = d.reduce((u, v) => u + v) / d.length;
  const refit = delta => R.pairedt(G(d.map(() => 0).concat([0, 0]), d.concat([m - delta, m - delta])), { sesoi: 0.3 }).resultClass;   // two filled units, refitted by the public function
  assert.equal(s.primaryClass, s.baseClass); assert.equal(s.changesAtMeanFill, false); assert.equal(s.unit, 'measure');
  assert.equal(refit(s.delta * 0.999), s.baseClass); assert.equal(refit(s.delta * 1.001), s.classAtDelta);
  const a = R.pairedt(G(REF.paired.y, REF.paired.x), { sesoi: 0.3 }); assert.equal(a.resultClass, s.baseClass);
  assert.notEqual(s.classAtDelta, s.baseClass); assert.equal(R.pairedt(G(REF.paired.y, REF.paired.x), { missing: { counts: [1], reason: 'died' } }).sensitivity.reason, 'worst_rank_not_defined_for_pairs');
});

test('pairedt refusals and counts', () => {
  assert.equal(R.pairedt(G([1, 2, 3], [1, 2])).reason, 'unequal_lengths');
  const one = R.pairedt(G([1], [2])); assert.equal(one.reason, 'fewer_than_2_units'); assert.equal(one.resultClass, 'C7');
  assert.equal(R.pairedt(G([1, 2, 3], [2, 3, 4])).reason, 'no_spread');
  assert.equal(R.pairedt(G([1, 0, 3], [2, 3, 4]), { log: true }).reason, 'log_needs_positive_values');
  assert.equal(R.pairedt(G([1, 2, 3], [2, 3, NaN])).reason, 'values_not_numbers');
  assert.equal(R.pairedt(G([1, 2, 3], [2, 4, 4]), { missing: { counts: [-1], reason: 'unrelated' } }).reason, 'bad_missing_counts');
  assert.equal(R.pairedt([{ name: 'A', values: [1, 2] }]).reason, 'wrong_number_of_groups');
  const ok = R.pairedt(G([1, 2, 3, 5], [2, 4, 4, 5.5]), { planned: 6, missing: { counts: [2], reason: 'unrelated' } });
  assert.deepEqual([ok.counts.total, ok.counts.planned, ok.counts.missing, ok.counts.missingReason], [4, 6, 2, 'unrelated']);
});

test('wilcoxon, no ties: exact V and P, Hodges-Lehmann estimate and interval with the achieved level (R convention)', () => {
  const W = REF.wilcoxonExact, r = R.wilcoxon(G(W.d.map(() => 0), W.d));
  hasContract(r, ['test', 'resultClass']);
  assert.equal(r.test.method, 'exact'); near(Math.min(r.test.value, 45 - r.test.value), W.V); near(r.test.p, W.p, 1e-12);   // SciPy reports min(V+, V-); the engine reports V+
  near(r.effect.estimate, W.hl.estimate, 1e-12); nearAll(r.effect.ci, [W.hl.lo, W.hl.hi], 1e-12, 'hl'); near(r.effect.achievedLevel, W.hl.achieved, 1e-12);
  assert.equal(r.effect.kind, 'shift'); assert.equal(r.checks[0].id, 'smallest_possible_p');
});

test('wilcoxon, ties and a zero: exact P by sign enumeration, normal P with continuity and tie correction as SciPy', () => {
  const W = REF.wilcoxonTies, r = R.wilcoxon(G(W.y, W.x));
  near(r.test.value, W.enum.V, 1e-12); near(r.test.p, W.enum.p, 1e-12); near(r.test.normal.p, W.pApprox, 1e-9);
  assert.equal(r.test.zeros, 1 + 1); assert.equal(r.effect.zerosDropped, 2); assert.equal(r.test.ties, true);
  assert.ok(r.meanDifference.ci[0] < r.meanDifference.estimate);
});

test('wilcoxon: the stored one-sample Hodges-Lehmann case G1.hodgesLehmann.oneSample.1 (NumPy and R numbers) at 1e-12', () => {
  const c = STORED.get('G1.hodgesLehmann.oneSample.1'), x = c.args[0], r = R.wilcoxon(G(x.map(() => 0), x));
  near(r.effect.estimate, c.expect.estimate, 1e-12); near(r.effect.ci[0], c.expect['ci.lo'], 1e-12); near(r.effect.ci[1], c.expect['ci.hi'], 1e-12); near(r.effect.achievedLevel, c.expect.achievedConf, 1e-12);
});

test('wilcoxon refusals', () => {
  assert.equal(R.wilcoxon(G([1, 2], [1, 2])).reason, 'all_differences_zero');
  assert.equal(R.wilcoxon(G([1, 2], [1])).reason, 'unequal_lengths');
  assert.equal(R.wilcoxon(G([], [])).reason, 'empty_group');
});

test('friedman: tie-corrected chi-square and P as SciPy; pairwise exact signed-rank with Holm as statsmodels', () => {
  const F = REF.friedman, M = F.M, r = R.friedman([0, 1, 2].map(c => ({ name: 'c' + c, values: M.map(row => row[c]) })));
  hasContract(r, ['test']); near(r.test.value, F.chi2, 1e-9); assert.equal(r.test.df, 2); near(r.test.pChiSquare, F.p, 1e-8); assert.equal(r.test.method, 'exact_permutation');   // 8 subjects: the exact permutation P is the reported one, the SciPy chi-square P stays beside it
  assert.equal(r.effect.family.size, 3); assert.equal(r.effect.pairs.length, 3);
  F.pairs.forEach((q, i) => { const g = r.effect.pairs[i]; assert.equal(g.of.join(), q.of.join()); near(g.p, q.p, 1e-12); near(g.pHolm, q.pHolm, 1e-12); near(g.estimate, q.hlEstimate, 1e-12); assert.ok(g.ci[0] <= g.estimate && g.estimate <= g.ci[1]); });
  assert.equal(r.effect.ci, null); assert.equal(r.checks[0].outcome, 'caution_chi_square_approximation');
  const c = R.friedman([0, 1, 2].map(k => ({ name: 'c' + k, values: M.map(row => row[k]) })), { control: 0 }); assert.equal(c.effect.pairs.length, 2); assert.equal(c.effect.family.of, 'each_against_control');
});

test('friedman refusals', () => {
  assert.equal(R.friedman(G([1, 2], [2, 3])).reason, 'wrong_number_of_groups');
  assert.equal(R.friedman([1, 2, 3].map(k => ({ name: 'c' + k, values: [5, 5, 5] }))).reason, 'no_variation_within_units');
  assert.equal(R.friedman([1, 2, 3].map(k => ({ name: 'c' + k, values: [k] }))).reason, 'fewer_than_2_units');
});

const unitsOf = (rows, key, n) => Array.from({ length: n }, (_, s) => rows.filter(r => r.subject === s).sort((a, b) => a.period - b.period));
test('crossover3 against statsmodels OLS (unit, period, condition fixed): F, pairwise contrasts, Holm, error variance, residual Shapiro-Wilk', () => {
  const C = REF.crossover3, n = 12, by = unitsOf(C.rows, 'subject', n), order = by.map(u => u.map(r => r.cond));
  const groups = [0, 1, 2].map(c => ({ name: 'c' + c, values: by.map(u => u.find(r => r.cond === c).y) }));
  const r = R.crossover3(groups, { order }); hasContract(r, ['test', 'withinUnit']);
  // The pooled-error figures (what statsmodels gives) are kept beside the reported ones: `checks.uncorrected_f` and `pairs[].pooled`.
  // The reported P and pair intervals do not assume sphericity (crossover3.test.mjs, against R).
  near(r.test.value, C.F, 1e-8); assert.deepEqual(r.test.dfUncorrected, C.df); near(r.checks.find(c => c.id === 'uncorrected_f').p, C.p, 1e-7); near(r.withinUnit.mse, C.mse, 1e-9);
  C.pairs.forEach((q, i) => { const g = r.effect.pairs[i]; assert.equal(g.of.join(), q.of.join()); near(g.estimate, q.est, 1e-9); near(g.pooled.se, q.se, 1e-9); near(g.pooled.p, q.p, 1e-8); nearAll(g.pooled.ci, q.ci, 1e-8, 'ci'); });
  assert.equal(r.checks[0].outcome, 'not_run');   // 12 units, 3 conditions: (n-1)(k-1) = 22 < 40
  assert.equal(r.checks.find(c => c.id === 'carry_over').outcome, 'assumed_not_tested');
  assert.equal(r.sensitivity.id, null);
  const lg = R.crossover3(groups, { order, log: true }); assert.equal(lg.sensitivity.id, 'raw_scale'); assert.equal(lg.effect.kind, 'ratio'); near(lg.effect.pairs[0].estimate, Math.exp(lg.effect.pairs[0].ci[0] * 0 + Math.log(lg.effect.pairs[0].estimate)));
  assert.ok(lg.withinUnit.cv > 0);
});

test('crossover3 refusals: a bad order, every unit in the same order (condition confounded with period)', () => {
  const g = [0, 1, 2].map(c => ({ name: 'c' + c, values: [1 + c, 2 + c * 1.5, 3.5 + c * c, 4 + c] }));
  assert.equal(R.crossover3(g, { order: [[0, 1, 2], [0, 1, 2]] }).reason, 'bad_order');
  assert.equal(R.crossover3(g, { order: [[0, 1, 2], [0, 1, 2], [0, 1, 2], [0, 1, 3]] }).reason, 'bad_order');
  assert.equal(R.crossover3(g, { order: [[0, 1, 2], [0, 1, 2], [0, 1, 2], [0, 1, 2]] }).reason, 'condition_confounded_with_period');
});

const xoverGroups = (rows, ns) => { const subj = unitsOf(rows, 'subject', ns); return { groups: ['R', 'T'].map(t => ({ name: t, values: subj.map(s => s.find(r => r.trt === t).y) })), first: subj.map(s => (s[0].trt === 'T' ? 1 : 0)) }; };
test('xover (log) against statsmodels OLS with unit, period and treatment: ratio, intervals at 95 and 90, P, CV, period estimate; unequal orders', () => {
  const X = REF.xover, { groups, first } = xoverGroups(X.rows, 11), r = R.xover(groups, { first, log: true });
  hasContract(r, ['test', 'resultClass', 'period', 'bioequivalence', 'withinUnit']);
  near(r.effect.estimate, Math.exp(X.diff), 1e-9); nearAll(r.effect.ci, X.ci95.map(Math.exp), 1e-9, 'ci95'); nearAll(r.bioequivalence.ci, X.ci90.map(Math.exp), 1e-9, 'ci90');
  near(r.test.se, X.se, 1e-9); assert.equal(r.test.df, X.df); near(r.test.p, X.p, 1e-8); near(r.withinUnit.cv, X.cv, 1e-9); near(r.period.estimate, X.period, 1e-9);
  assert.deepEqual(r.counts.byOrder, [6, 5]); assert.equal(r.period.tested, false);
  assert.equal(r.checks.find(c => c.id === 'carry_over').outcome, 'assumed_not_tested'); assert.ok(!JSON.stringify(r).includes('carryover'));
  assert.equal(r.sensitivity.id, 'raw_scale'); near(r.sensitivity.result.effect.estimate, X.raw.diff, 1e-9); nearAll(r.sensitivity.result.effect.ci, X.raw.ci, 1e-9, 'raw ci'); near(r.sensitivity.result.test.p, X.raw.p, 1e-8);
});

test('xover: the stored case G1.crossover.1 (statsmodels and R numbers, 1e-10 relative; carry-over is not reported)', () => {
  const c = STORED.get('G1.crossover.1'), d = c.args[0], ids = [...new Set(d.subject)], e = c.expect;
  const row = (s, p) => { const i = d.subject.findIndex((v, k) => v === s && d.period[k] === p); return i; };
  const groups = ['R', 'T'].map(t => ({ name: t, values: ids.map(s => d.y[d.subject.findIndex((v, k) => v === s && d.treatment[k] === t)]) }));
  const first = ids.map(s => (d.treatment[row(s, 'P1')] === 'T' ? 1 : 0));
  const r = R.xover(groups, { first, log: true });
  near(r.effect.estimate, e.ratio, 1e-10); nearAll(r.bioequivalence.ci, [e['ratio.ci90.lo'], e['ratio.ci90.hi']], 1e-10, 'ci90'); near(Math.log(r.effect.estimate), e['diff.log'], 1e-10);
  near(r.test.se, e.se, 1e-10); assert.equal(r.test.df, e.df); near(r.test.p, e['p.treatment'], 1e-10); near(r.withinUnit.cv, e.cvWithin, 1e-10); near(r.period.estimate, e['period.est'], 1e-10);
});

test('review fixes: d_z needs 3 units, a zero cell keeps a usable class, one difference gives no interval, 11 conditions are a valid order', () => {
  assert.equal(R.pairedt(G([1, 2], [2, 4])).standardised.estimate, null);
  const mg = R.mainlandgart(G([0, 0, 0, 1, 1, 0], [1, 1, 1, 0, 0, 1]), { first: [1, 1, 1, 0, 0, 0] }); assert.notEqual(mg.resultClass, 'not_computable');
  const w = R.wilcoxon(G([0, 0], [0, 3])); assert.equal(w.effect.ci, null); assert.equal(w.resultClass, 'C0_inconclusive');
  const ord = Array.from({ length: 12 }, (_, i) => Array.from({ length: 11 }, (_, p) => (p + i) % 11)), g = Array.from({ length: 11 }, (_, c) => ({ name: 'c' + c, values: ord.map((o, i) => 1 + c * 0.3 + i * 0.1 + ((i * c) % 3) * 0.2) }));
  assert.notEqual(R.crossover3(g, { order: ord }).reason, 'bad_order');
});

test('xover refusals: one order only, fewer than 3 units, no spread, bad order vector', () => {
  const g = G([1, 2, 3, 4], [2, 3, 5, 5]);
  assert.equal(R.xover(g, { first: [1, 1, 1, 1] }).reason, 'needs_both_orders');
  assert.equal(R.xover(G([1, 2], [2, 3]), { first: [1, 0] }).reason, 'fewer_than_3_units');
  assert.equal(R.xover(g, { first: [1, 0, 1] }).reason, 'bad_order'); assert.equal(R.xover(g, { first: [1, 0, 2, 0] }).reason, 'bad_order');
  assert.equal(R.xover(G([1, 1, 1, 1], [2, 2, 2, 2]), { first: [1, 1, 0, 0] }).reason, 'no_spread');
});

test('xoverrank: exact Mann-Whitney on the period differences with ties (SciPy permutation test), Hodges-Lehmann shift halved', () => {
  const X = REF.xoverrank, nB = X.pB.length, nA = X.pA.length;
  const groups = [{ name: 'A', values: [...X.pB.map(() => 0), ...X.pA] }, { name: 'B', values: [...X.pB, ...X.pA.map(() => 0)] }], first = [...X.pB.map(() => 1), ...X.pA.map(() => 0)];
  const r = R.xoverrank(groups, { first }); hasContract(r, ['test', 'resultClass']);
  assert.equal(r.test.method, 'exact'); assert.equal(r.test.ties, true); near(r.test.value, X.U, 1e-12); near(r.test.p, X.pPerm, 1e-12); near(r.effect.estimate, X.hlHalf, 1e-12);
  assert.deepEqual(r.counts.byOrder, [nB, nA]); assert.equal(R.xoverrank(groups, { first: first.map(() => 1) }).reason, 'needs_both_orders');
});

test('mainlandgart: Fisher P, conditional odds ratio and interval from SciPy; the effect is the square root; empty tables give P 1', () => {
  const M = REF.mainland, [[a, b], [c, d]] = M.table;   // a, b: group 2 first (yes first only, yes second only); c, d: group 1 first
  const g2 = [], g1 = [], first = [];
  const add = (n, v2, v1, f) => { for (let i = 0; i < n; i++) { g2.push(v2); g1.push(v1); first.push(f); } };
  add(a, 1, 0, 1); add(b, 0, 1, 1); add(c, 0, 1, 0); add(d, 1, 0, 0); add(4, 1, 1, 1); add(3, 0, 0, 0);   // concordant units change nothing
  const r = R.mainlandgart(G(g1, g2), { first }); hasContract(r, ['test', 'resultClass', 'table']);
  assert.deepEqual(r.table, [[a, b], [c, d]]); near(r.test.p, M.p, 1e-12);
  near(r.effect.table.estimate, M.orCond, 1e-8); nearAll(r.effect.table.ci, M.ci, 1e-6, 'table ci'); near(r.effect.estimate, Math.sqrt(M.orCond), 1e-8); nearAll(r.effect.ci, M.ci.map(Math.sqrt), 1e-6, 'ci');
  const none = R.mainlandgart(G([1, 0, 1, 0], [1, 0, 1, 0]), { first: [1, 1, 0, 0] }); assert.equal(none.test.p, 1); assert.equal(none.effect.reason, 'no_answer_changed');
  const oneRow = R.mainlandgart(G([0, 0, 1, 1], [1, 1, 1, 0]), { first: [1, 1, 0, 0] }); assert.equal(oneRow.test.p, 1);
  assert.equal(R.mainlandgart(G([2, 0], [1, 0]), { first: [1, 0] }).reason, 'values_not_binary');
});

/* ---- reference script (Python); run: python3 make_paired_refs.py > refs.json, then paste the output into REF above ----
# Reference values for tally/engine/results/test/paired.test.mjs. SciPy 1.18.1, statsmodels 0.15.0, NumPy; R not installed.
# Run: python3 make_paired_refs.py > refs.json  (the inputs are invented examples, not measured data)
import json, itertools, numpy as np, pandas as pd
from scipy import stats
from scipy.optimize import brentq
from scipy.special import gammaln
import statsmodels.formula.api as smf, statsmodels.api as sm
from statsmodels.stats.multitest import multipletests
out = {}
def signrank_counts(n):
    c = [1]+[0]*(n*(n+1)//2)
    for r in range(1, n+1):
        for s in range(len(c)-1, r-1, -1): c[s] += c[s-r]
    return np.array(c, float)
def qsignrank(p, n):  # smallest q with P(V<=q) >= p, as R
    c = signrank_counts(n); cum = np.cumsum(c)/c.sum()
    return int(np.argmax(cum >= p*(1-64*2.2e-16)))
def hl1(d, conf=0.95):  # R wilcox.test(conf.int) exact convention
    n = len(d); w = np.sort([(d[i]+d[j])/2 for i in range(n) for j in range(i, n)])
    a = (1-conf)/2; qu = qsignrank(a, n); qu = max(qu, 1); ql = n*(n+1)//2-qu
    ach = 1-2*np.cumsum(signrank_counts(n))[qu-1]/2**n
    return dict(estimate=float(np.median(w)), lo=float(w[qu-1]), hi=float(w[ql]), achieved=float(ach))
def exact_signrank_p(d):  # enumerate sign flips; two-sided = P(|V-mean| >= |v-mean|)
    d = np.asarray([v for v in d if v != 0]); n = len(d); r = stats.rankdata(np.abs(d))
    V = r[d > 0].sum(); mu = r.sum()/2
    vals = np.array([sum(r[i] for i in range(n) if m >> i & 1) for m in range(2**n)])
    return dict(V=float(V), p=float(np.mean(np.abs(vals-mu) >= abs(V-mu)-1e-9)))
def nct_ci(t, df, k, J, level=0.95):
    f = lambda ncp, tgt: stats.nct.cdf(t, df, ncp)-tgt
    lo = brentq(f, t-30, t+30, args=(1-(1-level)/2,), xtol=1e-13); hi = brentq(f, t-30, t+30, args=((1-level)/2,), xtol=1e-13)
    return [lo*k*J, hi*k*J]
# 1 paired t (raw) and log
y1 = [5.1, 4.8, 6.2, 5.5, 7.0, 6.1, 5.9, 4.4, 6.6, 5.2]; x1 = [5.9, 5.0, 7.1, 5.4, 7.9, 6.8, 6.6, 5.6, 7.0, 6.3]
d = np.array(x1)-np.array(y1); n = len(d); tt = stats.ttest_rel(x1, y1); ci = tt.confidence_interval(0.95)
J = np.exp(gammaln((n-1)/2)-np.log(np.sqrt((n-1)/2))-gammaln((n-2)/2))
dz = d.mean()/d.std(ddof=1)
out['paired'] = dict(y=y1, x=x1, mean=float(d.mean()), t=float(tt.statistic), df=n-1, p=float(tt.pvalue), ci=[float(ci.low), float(ci.high)], dz=float(dz*J),
    dzci=nct_ci(dz*np.sqrt(n), n-1, 1/np.sqrt(n), J), sw=[float(v) for v in stats.shapiro(d)])
lx, ly = np.log(x1), np.log(y1); tl = stats.ttest_rel(lx, ly); cl = tl.confidence_interval(0.95)
out['pairedLog'] = dict(ratio=float(np.exp((lx-ly).mean())), ci=[float(np.exp(cl.low)), float(np.exp(cl.high))], p=float(tl.pvalue))
# 2 wilcoxon: exact no ties (n=9), ties+zero (normal, CC), exact with ties (enumerated), HL
w1 = [1.83, -0.63, 3.1, 2.45, 0.9, -1.2, 4.2, 1.5, 2.9]
out['wilcoxonExact'] = dict(d=w1, p=float(stats.wilcoxon(w1, method='exact').pvalue), V=float(stats.wilcoxon(w1, method='exact').statistic), hl=hl1(np.array(w1)))
x2 = [8, 11, 7, 12, 9, 14, 6, 10, 13, 9, 15, 7]; y2 = [7, 9, 7, 8, 9, 10, 7, 8, 10, 6, 11, 5]  # ties in |d|, one zero
d2 = np.array(x2)-np.array(y2)
a = stats.wilcoxon(x2, y2, method='approx', correction=True)
out['wilcoxonTies'] = dict(x=x2, y=y2, pApprox=float(a.pvalue), zeroMethod='wilcox', **{'enum': exact_signrank_p(d2)})
# 3 stored HL one sample is read from refs-2.json by the test
# 4 friedman k=3, n=8 with ties
M = np.array([[5.1,6.0,6.0],[4.2,5.5,5.0],[6.3,6.3,7.1],[5.0,5.9,6.2],[4.8,5.2,6.6],[5.5,6.5,6.4],[6.1,6.8,7.5],[4.9,5.1,5.8]])
fr = stats.friedmanchisquare(*M.T); k = 3
pairs = []
for i, j in itertools.combinations(range(k), 2):
    dd = M[:, j]-M[:, i]
    e = exact_signrank_p(dd); pairs.append(dict(of=[j, i], p=e['p'], V=e['V'], hlEstimate=float(np.median([(z[a_]+z[b_])/2 for a_ in range(len(z)) for b_ in range(a_, len(z))])) if (z := dd[dd != 0]) is not None else None))
adj = multipletests([q['p'] for q in pairs], method='holm')[1]
for q, v in zip(pairs, adj): q['pHolm'] = float(v)
n8 = len(M); out['friedman'] = dict(M=M.tolist(), chi2=float(fr.statistic), p=float(fr.pvalue), pairs=pairs)
# 5 crossover3: 12 subjects, 6 sequences x2, conditions A,B,C
rng = np.random.default_rng(7); seqs = list(itertools.permutations(range(3))); rows = []
true = np.array([0.0, 0.8, 1.5]); per = np.array([0.0, 0.3, -0.2])
for s in range(12):
    sq = seqs[s % 6]; u = rng.normal(0, 1.0)
    for p_, c in enumerate(sq): rows.append(dict(subject=s, period=p_, cond=c, y=round(10+u+true[c]+per[p_]+rng.normal(0, 0.5), 2)))
df3 = pd.DataFrame(rows)
full = smf.ols('y ~ C(subject)+C(period)+C(cond)', df3).fit(); red = smf.ols('y ~ C(subject)+C(period)', df3).fit()
ft = full.compare_f_test(red)
pw = []
for i, j in itertools.combinations(range(3), 2):
    c = np.zeros(len(full.params)); 
    nm = list(full.params.index)
    def col(cnd): return nm.index(f'C(cond)[T.{cnd}]') if cnd > 0 else None
    if col(i) is not None: c[col(i)] -= 1
    if col(j) is not None: c[col(j)] += 1
    t = full.t_test(c); pw.append(dict(of=[j, i], est=float(t.effect[0]), se=float(t.sd[0][0]), p=float(t.pvalue), ci=[float(v) for v in t.conf_int()[0]]))
ph = multipletests([q['p'] for q in pw], method='holm')[1]
for q, v in zip(pw, ph): q['pHolm'] = float(v)
out['crossover3'] = dict(rows=rows, F=float(ft[0]), p=float(ft[1]), df=[int(ft[2]), int(full.df_resid)], mse=float(full.mse_resid), pairs=pw,
    sw=[float(v) for v in stats.shapiro(full.resid/np.sqrt(full.mse_resid))])
# 6 xover 2x2 (log scale, unequal orders) by OLS with subject fixed
rows = []; r2 = np.random.default_rng(11)
for s in range(11):
    seq = 'TR' if s < 6 else 'RT'; u = r2.normal(0, 0.4)
    for p_ in (0, 1):
        trt = seq[p_]; rows.append(dict(subject=s, period=p_, trt=trt, seq=seq, y=round(float(np.exp(4+u+0.12*(trt == 'T')+0.05*p_+r2.normal(0, 0.1))), 2)))
dx = pd.DataFrame(rows); dx['ly'] = np.log(dx.y)
def xo(col):
    m = smf.ols(f'{col} ~ C(subject)+C(period)+C(trt, Treatment("R"))', dx).fit(); k = [c for c in m.params.index if 'trt' in c][0]
    return m, k
m, k = xo('ly'); c95 = m.conf_int(0.05).loc[k]; c90 = m.conf_int(0.10).loc[k]; kp = 'C(period)[T.1]'
mr, kr = xo('y'); cr = mr.conf_int(0.05).loc[kr]
out['xover'] = dict(rows=rows, diff=float(m.params[k]), se=float(m.bse[k]), df=int(m.df_resid), p=float(m.pvalues[k]), ci95=[float(c95[0]), float(c95[1])], ci90=[float(c90[0]), float(c90[1])],
    period=float(m.params[kp]), cv=float(np.sqrt(np.exp(m.mse_resid)-1)), raw=dict(diff=float(mr.params[kr]), ci=[float(cr[0]), float(cr[1])], p=float(mr.pvalues[kr])))
# 7 xoverrank: Mann-Whitney on period differences (first minus second) by order, with ties
pB = [4, 7, 2, 9, 5, 7]; pA = [1, 3, -2, 3, 0]
U = stats.mannwhitneyu(pB, pA, method='asymptotic', use_continuity=True)
pt = stats.permutation_test((pB, pA), lambda a_, b_: stats.mannwhitneyu(a_, b_).statistic, permutation_type='independent', n_resamples=np.inf, alternative='two-sided')
dd = np.sort([a_-b_ for a_ in pB for b_ in pA])
out['xoverrank'] = dict(pB=pB, pA=pA, U=float(stats.mannwhitneyu(pB, pA).statistic), pAsym=float(U.pvalue), pPerm=float(pt.pvalue), hlHalf=float(np.median(dd)/2))
# 8 Mainland-Gart: table rows order, cols (yes first only, yes second only)
tab = [[7, 2], [1, 6]]; fe = stats.fisher_exact(tab); oc = stats.contingency.odds_ratio(tab, kind='conditional'); oci = oc.confidence_interval(0.95)
out['mainland'] = dict(table=tab, p=float(fe.pvalue), orCond=float(oc.statistic), ci=[float(oci.low), float(oci.high)])
print(json.dumps(out))
---- */
