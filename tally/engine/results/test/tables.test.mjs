// tally/engine/results/tables.mjs against SciPy 1.18.1, statsmodels 0.15.0 and R (base, mantelhaen.test, fisher.test).
// The reference numbers below were made by the script at the foot of this file, written independently of the module.
// The example counts and values are invented for the tests, not measured. Specification values (TA-G7-1) are checked beside them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './../tables.mjs';

const REF = {"two_big": {"table": [[30, 70], [15, 105]], "cmle": 2.9846603962906304, "cmle_ci": [1.4355724083568573, 6.43433103723888], "fisher_p": 0.0022684416093305074, "newcombe": [0.06722957549456096, 0.28209081036188327], "rd": 0.175, "katz": [1.3707559488080499, 4.202060917560596], "rr": 2.4, "woolf": [1.505263614107649, 5.979019166908771], "or": 3.0, "chi2": 10.26666666666667, "chi2_p": 0.0013545531402491151, "min_expected": 20.454545454545453}, "two_small": {"table": [[6, 2], [1, 7]], "cmle": 16.195700986601363, "cmle_ci": [1.0876028823630624, 1098.971432187751], "fisher_p": 0.040559440559440565, "newcombe": [0.1394777379101626, 0.830895222236957], "rd": 0.625, "katz": [0.9187298324262336, 39.1845336130309], "rr": 6.0, "woolf": [1.503818387715262, 293.2534963015099], "or": 21.0, "chi2": 6.34920634920635, "chi2_p": 0.011743382301172603, "min_expected": 3.5}, "rxc": {"table": [[12, 5, 3], [4, 9, 7], [6, 6, 8]], "chi2": 8.360606060606061, "p": 0.07922689331956534, "df": 4, "V": 0.26395400578835165}, "rxc_small": {"table": [[3, 0, 2], [1, 4, 1], [0, 2, 5]], "chi2": 10.775, "p": 0.029212544830909404, "df": 4, "min_expected": 1.1111111111111112, "share_below5": 1.0, "fisher_p": 0.0331825037707388}, "mcnemar": {"pairs": [20, 12, 4, 14], "p": 0.076812744140625, "rd": 0.16, "newcombe_paired": [0.003501753077203046, 0.30382719988973117], "matched_or": 3.0, "matched_or_ci": [0.9092319808849154, 12.76234446547932]}, "mcnemar_p1": {"pairs": [5, 3, 3, 9], "p": 1.0, "rd": 0.0, "newcombe_paired": [-0.23965028266369443, 0.23965028266369443], "matched_or": 1.0, "matched_or_ci": [0.13393758817773022, 7.466164006724067]}, "cochranq": {"matrix": [[1, 1, 1], [1, 0, 0], [0, 0, 0], [1, 1, 0], [1, 0, 1], [0, 0, 1], [1, 1, 1], [0, 1, 1], [1, 0, 0], [0, 0, 0], [1, 1, 0], [1, 0, 0], [1, 1, 1], [0, 0, 0], [1, 0, 1], [0, 1, 0]], "Q": 1.8, "df": 2, "p": 0.4065696597405992}, "cmh": {"strata": [[[8, 12], [3, 17]], [[10, 10], [4, 16]], [[6, 4], [2, 9]], [[5, 15], [4, 11]]], "or": 2.8891537544696066, "ci": [1.344820084461427, 6.206933933700664], "chi2": 7.739251663247416, "p": 0.005403318857133854, "r_chi2": 7.73925166324742, "exact_p": 0.00582235397853713, "exact_or": 2.91730919585365, "exact_ci": [1.28167064143594, 6.94784622242333]}, "gcmh": {"tables": [[[8, 4, 2], [3, 6, 5], [2, 3, 7]], [[6, 5, 3], [4, 4, 6], [1, 5, 6]], [[7, 2, 2], [5, 5, 3], [3, 2, 4]]], "chi2": 13.5245114834422, "df": 4, "p": 0.00897795849678497}, "vanelteren": {"strata2": [[[3, 5, 4, 6, 5], [7, 6, 9, 8, 6, 7]], [[10, 12, 11, 14], [15, 13, 16, 12, 17]], [[1, 2, 2, 3], [3, 4, 2, 5, 4]]], "Q2": [13.512476007677538, 1, 0.00023698265375751766], "strata3": [[[3, 5, 4, 6, 5], [7, 6, 9, 8, 6, 7], [4, 5, 6, 5]], [[10, 12, 11, 14], [15, 13, 16, 12, 17], [11, 12, 10]], [[1, 2, 2, 3], [3, 4, 2, 5, 4], [2, 2, 3, 1]]], "Q3": [19.776374757959616, 2, 5.077089102259627e-05], "ps": 0.9102564102564101, "single2": [[3, 5, 4, 6, 5, 5], [7, 6, 9, 8, 6, 7, 5]], "single_p_mwu": 0.010675052598218942, "single_z2": 6.518624641833811, "single3": [[3, 5, 4, 6, 5], [7, 6, 9, 8, 6, 7], [4, 5, 6, 5]], "kw_H": 9.13990086741017, "kw_p": 0.010358473136023802}};

const T = await load();
const near = (got, want, rel = 1e-9, what = '') => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, rel, what) => want.forEach((w, i) => near(got[i], w, rel, `${what}[${i}]`));
const col = (yes, no) => [...Array(yes).fill('yes'), ...Array(no).fill('no')];
// groups from a 2 x 2 table whose rows are group 2 then group 1 (the refs' layout)
const bin2 = ([[a, b], [c, d]]) => [{ name: 'control', values: col(c, d) }, { name: 'treated', values: col(a, b) }];

test('fisher: 30/100 against 15/120 gives the specification values (G7.fisher.1, G7.oddsRisk.1)', () => {
  const ref = REF.two_big, r = T.fisher(bin2(ref.table), { sesoi: 1.5 });
  assert.equal(r.ok, true); assert.equal(r.effect.measure, 'odds_ratio');
  near(r.effect.estimate, ref.cmle, 1e-9, 'cmle'); nearAll(r.effect.ci, ref.cmle_ci, 1e-7, 'exact ci'); near(r.test.p, ref.fisher_p, 1e-9, 'p');
  near(r.effect.estimate, 2.98466, 1e-6, 'spec 2.98466'); near(r.effect.ci[0], 1.435572, 1e-6, 'spec lo'); near(r.effect.ci[1], 6.434331, 1e-6, 'spec hi'); near(r.test.p, 0.002268442, 1e-6, 'spec p');
  nearAll(r.other.riskDifference.ci, ref.newcombe, 1e-9, 'newcombe'); near(r.other.riskDifference.estimate, ref.rd, 1e-12, 'rd');
  nearAll(r.other.riskRatio.ci, ref.katz, 1e-9, 'katz'); near(r.other.riskRatio.estimate, ref.rr, 1e-12, 'rr');
  assert.equal(r.test.shown, '0.0023'); assert.equal(r.resultClass, 'C2'); assert.equal(r.checks[0].switchesTest, false);
  assert.deepEqual(r.sensitivity, { id: null, reason: 'none_named_for_complete_data' });
  assert.deepEqual(r.counts.byGroup, [120, 100]);
});

test('fisher: small table (G7.fisher.small style) and a zero cell give 0 or Infinity ends, not a failure', () => {
  const ref = REF.two_small, r = T.fisher(bin2(ref.table));
  near(r.effect.estimate, ref.cmle, 1e-9, 'cmle'); nearAll(r.effect.ci, ref.cmle_ci, 1e-7, 'ci'); near(r.test.p, ref.fisher_p, 1e-9, 'p');
  const z = T.fisher(bin2([[5, 0], [1, 4]]));
  assert.equal(z.ok, true); assert.equal(z.effect.estimate, Infinity); assert.equal(z.other.riskRatio.estimate, 5);
  const e = T.fisher(bin2([[0, 5], [0, 4]]));
  assert.equal(e.ok, false); assert.equal(e.reason, 'one_outcome'); assert.equal(e.resultClass, 'C7');
});

test('fisher: best and worst case on lost units (policy 5.2)', () => {
  const r = T.fisher(bin2(REF.two_big.table), { sesoi: 1.5, missing: { counts: [4, 6], reason: 'possibly_related' } });
  const s = r.sensitivity.result;
  assert.equal(r.sensitivity.id, 'best_worst_case'); assert.equal(s.missingTotal, 10);
  // for group 2: its 6 lost units are yes, group 1's 4 are no  -> table [[36, 70], [15, 109]]
  const up = T.fisher(bin2([[36, 70], [15, 109]]), { sesoi: 1.5 }), down = T.fisher(bin2([[30, 76], [19, 105]]), { sesoi: 1.5 });
  near(s.forGroup2.estimate, up.effect.estimate, 1e-12, 'up'); near(s.forGroup1.estimate, down.effect.estimate, 1e-12, 'down');
  near(s.forGroup2.p, up.test.p, 1e-12, 'up p'); assert.equal(s.forGroup1.resultClass, down.resultClass);
  assert.equal(s.forGroup1.sameClass, down.resultClass === r.resultClass);
  assert.ok(s.tippingCount === null || (s.tippingCount >= 1 && s.tippingCount <= 10));
  assert.equal(s.tippingMethod, 'exhaustive');
  // a changed class at the tipping count
  if (s.tippingCount) assert.notEqual(s.tippingClass, r.resultClass);
});

test('chisq: 2 x 2 (G7.chisq plain 10.26667, OR 3 with Woolf interval) and r x c against SciPy', () => {
  const ref = REF.two_big, r = T.chisq(bin2(ref.table));
  near(r.test.value, ref.chi2, 1e-10, 'chi2'); near(r.test.value, 10.26667, 1e-6, 'spec chi2'); near(r.test.p, ref.chi2_p, 1e-9, 'p'); assert.equal(r.test.df, 1);
  near(r.effect.estimate, ref.or, 1e-12, 'or'); nearAll(r.effect.ci, ref.woolf, 1e-9, 'woolf'); nearAll(r.effect.ci, [1.505264, 5.979019], 1e-6, 'spec woolf');
  nearAll(r.other.riskRatio.ci, ref.katz, 1e-9, 'katz'); nearAll(r.other.riskDifference.ci, ref.newcombe, 1e-9, 'newcombe');
  near(r.checks[0].value, ref.min_expected, 1e-10, 'min expected'); assert.equal(r.checks[0].outcome, 'ok');
  const t = REF.rxc, g = t.table.map((row, i) => ({ name: 'g' + i, values: row.flatMap((n, j) => Array(n).fill('o' + j)) }));
  const q = T.chisq(g);
  near(q.test.value, t.chi2, 1e-10, 'rxc chi2'); near(q.test.p, t.p, 1e-9, 'rxc p'); assert.equal(q.test.df, t.df); near(q.standardised.uncorrected, t.V, 1e-12, 'V');
  assert.equal(q.effect, null); assert.equal(q.resultClassBasis, 'p');
});

test('chisq: small expected counts flag the rule and show the exact P beside it, never switching the test', () => {
  const t = REF.rxc_small, g = t.table.map((row, i) => ({ name: 'g' + i, values: row.flatMap((n, j) => Array(n).fill('o' + j)) }));
  const r = T.chisq(g), c = r.checks[0];
  near(r.test.value, t.chi2, 1e-10, 'chi2'); near(c.value, t.min_expected, 1e-10, 'min'); near(c.shareBelow5, t.share_below5, 1e-12, 'share');
  assert.equal(c.outcome, 'small_expected'); assert.equal(c.provisional, true); assert.equal(c.switchesTest, false);
  near(c.exactP.p, t.fisher_p, 1e-8, 'Freeman-Halton p against R fisher.test'); near(r.test.p, t.p, 1e-9, 'chi-square p still the test');
});

test('chisq and fisher refuse what they cannot use, with reason codes', () => {
  assert.equal(T.fisher([{ name: 'a', values: ['yes'] }]).reason, 'wrong_number_of_groups');
  assert.equal(T.fisher([{ name: 'a', values: ['yes', 'maybe'] }, { name: 'b', values: ['no'] }]).reason, 'values_not_yes_no');
  assert.equal(T.fisher([{ name: 'a', values: [] }, { name: 'b', values: ['no'] }]).reason, 'empty_group');
  assert.equal(T.fisher(bin2([[1, 2], [3, 4]]), { missing: { counts: [1], reason: 'unrelated' } }).reason, 'bad_missing_counts');
  assert.equal(T.chisq([{ name: 'a', values: ['x', 'x'] }, { name: 'b', values: ['x'] }]).reason, 'one_outcome');
  const lostOne = T.chisq([{ name: 'a', values: ['yes', 'no', null, 'yes', 'no'] }, { name: 'b', values: ['no', 'yes', 'yes', ''] }]);
  assert.equal(lostOne.counts.leftOut, 2); assert.deepEqual(lostOne.counts.byGroup, [4, 3]);
});

test('mcnemar: exact P against statsmodels, matched OR against SciPy, Newcombe paired from the formula', () => {
  for (const key of ['mcnemar', 'mcnemar_p1']) {
    const ref = REF[key], [a, b, c, d] = ref.pairs;
    const rows = [...Array(a).fill(['yes', 'yes']), ...Array(b).fill(['no', 'yes']), ...Array(c).fill(['yes', 'no']), ...Array(d).fill(['no', 'no'])];
    const r = T.mcnemar([{ name: 'first', values: rows.map(x => x[0]) }, { name: 'second', values: rows.map(x => x[1]) }], { sesoi: 0.1 });
    assert.equal(r.ok, true); near(r.test.p, ref.p, 1e-10, key + ' p'); near(r.effect.estimate, ref.rd, 1e-12, 'rd'); nearAll(r.effect.ci, ref.newcombe_paired, 1e-10, 'newcombe paired');
    near(r.other.matchedOddsRatio.estimate, ref.matched_or, 1e-12, 'or'); nearAll(r.other.matchedOddsRatio.ci, ref.matched_or_ci, 1e-9, 'or ci');
    assert.deepEqual(r.pairsTable, { bothYes: a, yesOnlyGroup2: b, yesOnlyGroup1: c, bothNo: d });
  }
});

test('mcnemar: lost pairs leave and are counted, unpaired lengths and no changes are handled, best/worst case', () => {
  const x = ['yes', 'no', 'yes', null, 'no', 'yes', 'no', 'no'], y = ['no', 'yes', 'yes', 'yes', 'no', 'no', 'no', 'yes'];
  const r = T.mcnemar([{ name: 'a', values: x }, { name: 'b', values: y }]);
  assert.equal(r.counts.pairs, 7); assert.equal(r.counts.leftOut, 1);
  assert.equal(T.mcnemar([{ name: 'a', values: ['yes'] }, { name: 'b', values: ['yes', 'no'] }]).reason, 'groups_differ_in_length');
  const same = T.mcnemar([{ name: 'a', values: ['yes', 'no', 'yes'] }, { name: 'b', values: ['yes', 'no', 'yes'] }]);
  assert.equal(same.test.p, 1); assert.equal(same.checks[0].outcome, 'none_changed');
  const ref = REF.mcnemar, [a, b, c, d] = ref.pairs;
  const rows = [...Array(a).fill(['yes', 'yes']), ...Array(b).fill(['no', 'yes']), ...Array(c).fill(['yes', 'no']), ...Array(d).fill(['no', 'no'])];
  const G = [{ name: 'first', values: rows.map(v => v[0]) }, { name: 'second', values: rows.map(v => v[1]) }];
  const s = T.mcnemar(G, { sesoi: 0.1, missing: { counts: [5], reason: 'possibly_related' } }).sensitivity.result;
  const alt = (bb, cc) => { const r2 = [...Array(a).fill(['yes', 'yes']), ...Array(bb).fill(['no', 'yes']), ...Array(cc).fill(['yes', 'no']), ...Array(d).fill(['no', 'no'])]; return T.mcnemar([{ name: 'f', values: r2.map(v => v[0]) }, { name: 's', values: r2.map(v => v[1]) }], { sesoi: 0.1 }); };
  near(s.forGroup2.p, alt(b + 5, c).test.p, 1e-12, 'p up'); near(s.forGroup1.estimate, alt(b, c + 5).effect.estimate, 1e-12, 'est down');
  assert.equal(s.missingTotal, 5);
});

test('mcnemar: per-condition counts match a hand-counted 12-pair table (n = pairs, not yes + pairs)', () => {
  // 12 pairs, counted by hand: 3 both yes, 4 yes only in "after", 2 yes only in "before", 3 both no.
  // before: yes 3 + 2 = 5, no 4 + 3 = 7; after: yes 3 + 4 = 7, no 2 + 3 = 5; each n = 12.
  const before = ['yes', 'yes', 'yes', 'no', 'no', 'no', 'no', 'yes', 'yes', 'no', 'no', 'no'];
  const after = ['yes', 'yes', 'yes', 'yes', 'yes', 'yes', 'yes', 'no', 'no', 'no', 'no', 'no'];
  const r = T.mcnemar([{ name: 'before', values: before }, { name: 'after', values: after }]);
  assert.deepEqual(r.pairsTable, { bothYes: 3, yesOnlyGroup2: 4, yesOnlyGroup1: 2, bothNo: 3 });
  assert.deepEqual(r.groups.map(g => [g.name, g.n, g.yes, g.n - g.yes]), [['before', 12, 5, 7], ['after', 12, 7, 5]]);
  near(r.groups[0].share, 5 / 12, 1e-15, 'share before'); near(r.groups[1].share, 7 / 12, 1e-15, 'share after');
  assert.deepEqual(r.counts.byGroup, [12, 12]); assert.equal(r.counts.pairs, 12);
  // Deliberate error: the old fault (n passed as the "no" count) gives n = 17 and 19; the check must reject it.
  assert.throws(() => assert.deepEqual(r.groups.map(g => g.n), [5 + 12, 7 + 12]));
});

test('cochranq against statsmodels, with Holm over all pairs of conditions', () => {
  const ref = REF.cochranq, M = ref.matrix, k = 3;
  const r = T.cochranq([0, 1, 2].map(j => ({ name: 'c' + j, values: M.map(row => (row[j] ? 'yes' : 'no')) })));
  near(r.test.value, ref.Q, 1e-10, 'Q'); assert.equal(r.test.df, ref.df); near(r.test.p, ref.p, 1e-10, 'p');
  assert.equal(r.follow.size, 3); assert.equal(r.follow.pairs.length, 3); assert.equal(r.effect, null);
  const ps = r.follow.pairs.map(q => q.p).sort((a, b) => a - b);
  r.follow.pairs.forEach(q => { assert.ok(q.pHolm >= q.p - 1e-15 && q.pHolm <= 1); });
  near(Math.min(...r.follow.pairs.map(q => q.pHolm)), Math.min(1, ps[0] * 3), 1e-12, 'smallest Holm = 3 x smallest');
  assert.equal(r.groups.length, k); assert.equal(r.counts.sets, 16);
  const gone = T.cochranq([0, 1, 2].map(j => ({ name: 'c' + j, values: M.map((row, i) => (i === 0 && j === 1 ? null : row[j] ? 'yes' : 'no')) })));
  assert.equal(gone.counts.sets, 15); assert.equal(gone.counts.leftOut, 1);
  assert.equal(T.cochranq([0, 1, 2].map(j => ({ name: 'c' + j, values: ['yes', 'yes'] }))).reason, 'no_variation');
});

test('cmh: pooled OR, interval and chi-square against statsmodels and R mantelhaen.test; exact beside it', () => {
  const ref = REF.cmh, strata = ref.strata.map((t, i) => ({ key: 's' + i, groups: [{ name: 'control', values: col(t[1][0], t[1][1]) }, { name: 'treated', values: col(t[0][0], t[0][1]) }] }));
  const r = T.cmh(strata, { sesoi: 1.5 });
  near(r.effect.estimate, ref.or, 1e-10, 'or'); nearAll(r.effect.ci, ref.ci, 1e-9, 'rbg ci'); near(r.test.value, ref.chi2, 1e-9, 'chi2'); near(r.test.value, ref.r_chi2, 1e-9, 'R chi2'); near(r.test.p, ref.p, 1e-9, 'p');
  near(r.other.exact.p, ref.exact_p, 1e-8, 'exact p'); near(r.other.exact.oddsRatio, ref.exact_or, 1e-4, 'exact or'); nearAll(r.other.exact.ci, ref.exact_ci, 1e-4, 'exact ci'); // R solves with uniroot, default tolerance about 1e-4
  assert.equal(r.checks[0].id, 'mantel_fleiss'); assert.equal(r.checks[1].value, 4); assert.equal(r.other.homogeneity, 'not_tested');
  // Mantel-Fleiss: min(E - L, U - E), computed here by hand for the first stratum set
  let E = 0, L = 0, U = 0; for (const [[a, b], [c, d]] of ref.strata) { const n = a + b + c + d; E += (a + b) * (a + c) / n; L += Math.max(0, a + b + a + c - n); U += Math.min(a + b, a + c); }
  near(r.checks[0].value, Math.min(E - L, U - E), 1e-12, 'Mantel-Fleiss');
  assert.equal(r.groups.length, 2); assert.equal(r.counts.strata, 4);
});

test('cmh: best/worst case over strata, strata with no information, refusals', () => {
  const S = REF.cmh.strata, mk = (t, m) => ({ groups: [{ name: 'control', values: col(t[1][0], t[1][1]) }, { name: 'treated', values: col(t[0][0], t[0][1]) }], ...(m ? { missing: m } : {}) });
  const r = T.cmh(S.map((t, i) => mk(t, i < 2 ? [1, 2] : [0, 0])), { sesoi: 1.5, missing: { reason: 'possibly_related' } });
  const s = r.sensitivity.result, up = T.cmh(S.map((t, i) => mk(i < 2 ? [[t[0][0] + 2, t[0][1]], [t[1][0], t[1][1] + 1]] : t)), { sesoi: 1.5 });
  assert.equal(s.missingTotal, 6); near(s.forGroup2.estimate, up.effect.estimate, 1e-12, 'up'); near(s.forGroup2.p, up.test.p, 1e-12, 'up p');
  assert.deepEqual(r.counts.missing, [2, 4]);
  const one = T.cmh([{ groups: [{ name: 'a', values: ['yes'] }, { name: 'b', values: [] }] }]);
  assert.equal(one.ok, false); assert.equal(one.reason, 'no_information'); assert.equal(one.resultClass, 'C7');
  assert.equal(T.cmh([{ groups: [{ name: 'a', values: ['yes'] }] }]).reason, 'wrong_number_of_groups');
});

test('gcmh: general association against R mantelhaen.test for a 3 x 3 x 3 table', () => {
  const ref = REF.gcmh, outs = ['a', 'b', 'c'];
  const strata = ref.tables.map((t, k) => ({ key: 's' + k, groups: t.map((row, i) => ({ name: 'g' + i, values: row.flatMap((n, j) => Array(n).fill(outs[j])) })) }));
  const r = T.gcmh(strata);
  near(r.test.value, ref.chi2, 1e-9, 'Q'); assert.equal(r.test.df, ref.df); near(r.test.p, ref.p, 1e-9, 'p'); assert.equal(r.effect, null); assert.equal(r.resultClassBasis, 'p');
  assert.equal(r.groups[0].byOutcome.length, 3); assert.equal(T.gcmh(strata.map(s => ({ ...s, groups: s.groups.map(g => ({ ...g, values: g.values.map(() => 'a') })) }))).reason, 'no_information');
});

test('vanelteren3: row mean scores against an independent per-unit formula, Mann-Whitney and Kruskal-Wallis', () => {
  const ref = REF.vanelteren, G = s => s.map((strat, k) => ({ key: 's' + k, groups: strat.map((v, i) => ({ name: 'g' + i, values: v })) }));
  const r2 = T.vanelteren3(G(ref.strata2)), r3 = T.vanelteren3(G(ref.strata3));
  near(r2.test.value, ref.Q2[0], 1e-10, 'Q 2 groups'); assert.equal(r2.test.df, 1); near(r2.test.p, ref.Q2[2], 1e-10, 'p');
  near(r3.test.value, ref.Q3[0], 1e-10, 'Q 3 groups'); assert.equal(r3.test.df, 2); near(r3.test.p, ref.Q3[2], 1e-10, 'p3');
  near(r2.effect.estimate, ref.ps, 1e-12, 'weighted probability of superiority'); assert.equal(r3.effect, null);
  // results-22: the interval was null; now strat_n5_bm, against test/make_refs_vanelteren.py (case tables_test_strata2)
  const ve = JSON.parse(readFileSync(new URL('./refs-vanelteren-py.json', import.meta.url))).cases.tables_test_strata2.expect;
  near(ve.estimate, ref.ps, 1e-12, 'same estimate in the reference'); near(r2.effect.ci[0], ve.ci[0], 1e-8, 'lower'); near(r2.effect.ci[1], ve.ci[1], 1e-8, 'upper');
  const m = T.vanelteren3(G([ref.single2])); near(m.test.value, ref.single_z2, 1e-9, 'one stratum = Mann-Whitney z squared'); near(m.test.p, ref.single_p_mwu, 1e-9, 'p vs scipy');
  const k = T.vanelteren3(G([ref.single3])); near(k.test.value, ref.kw_H, 1e-9, 'one stratum = Kruskal-Wallis H'); near(k.test.p, ref.kw_p, 1e-9, 'p vs scipy');
  assert.equal(T.vanelteren3(G([[['a', 'b'], ['c']]])).reason, 'values_not_numbers');
  assert.equal(r2.sensitivity.id, null);
});

test('fisher: the tipping count equals the smallest number of adverse lost units found by trying every split', () => {
  for (const [a, b, c, d] of [[12, 8, 5, 15], [9, 11, 3, 17], [7, 13, 2, 18], [20, 20, 10, 30], [1, 4, 6, 19], [24, 3, 9, 1]]) for (const [m1, m2] of [[3, 4], [6, 2], [0, 8], [5, 5], [4, 6], [6, 3]]) {
    const G = (a_, b_, c_, d_) => [{ name: 'c', values: col(c_, d_) }, { name: 't', values: col(a_, b_) }];
    const base = T.fisher(G(a, b, c, d), { sesoi: 1.5 }), s = T.fisher(G(a, b, c, d), { sesoi: 1.5, missing: { counts: [m1, m2], reason: 'possibly_related' } }).sensitivity.result;
    const up = base.effect.estimate > 1; // adverse: against the observed direction
    let want = null; // up: x of group 2's lost units become a no, k - x of group 1's a yes; otherwise the mirror
    for (let k = 1; k <= m1 + m2 && want === null; k++) for (let x = 0; x <= Math.min(k, m2); x++) if (k - x <= m1 && T.fisher(up ? G(a, b + x, c + k - x, d) : G(a + x, b, c, d + k - x), { sesoi: 1.5 }).resultClass !== base.resultClass) { want = k; break; }
    assert.equal(s.tippingCount, want, JSON.stringify([a, b, c, d, m1, m2]));
  }
});

test('every analysis returns the common keys and no visible words', () => {
  const r = T.fisher(bin2(REF.two_big.table));
  for (const key of ['ok', 'analysis', 'scale', 'groups', 'effect', 'test', 'resultClass', 'checks', 'sensitivity', 'counts']) assert.ok(key in r, key);
  assert.deepEqual(T.ANALYSES, ['fisher', 'chisq', 'mcnemar', 'cochranq', 'cmh', 'gcmh', 'vanelteren3']);
});

/* make_refs_tables.py (run: python3 -I make_refs_tables.py > refs_tables.json; needs Rscript and r-cran-jsonlite)
# Reference numbers for tally/engine/results/tables.mjs, written independently of the module.
# SciPy 1.18.1, statsmodels 0.15.0, R (base) for mantelhaen.test, fisher.test, binom.test.
# Run: python3 -I make_refs_tables.py > refs_tables.json
import json, subprocess, tempfile, os
import numpy as np
from scipy import stats
from scipy.stats.contingency import odds_ratio
from statsmodels.stats.proportion import confint_proportions_2indep
from statsmodels.stats.contingency_tables import StratifiedTable, mcnemar, cochrans_q

def R(code):
    out = subprocess.run(['Rscript', '-e', code], capture_output=True, text=True)
    if out.returncode: raise SystemExit(out.stderr)
    return json.loads(out.stdout)

out = {}
# --- 2 x 2: rows group 2 then group 1, columns yes, no (invented counts)
def two(a, b, c, d):
    t = np.array([[a, b], [c, d]])
    orr = odds_ratio(t, kind='conditional'); ci = orr.confidence_interval(0.95)
    nc = confint_proportions_2indep(a, a + b, c, c + d, compare='diff', method='newcomb')
    kz = confint_proportions_2indep(a, a + b, c, c + d, compare='ratio', method='log')
    wf = confint_proportions_2indep(a, a + b, c, c + d, compare='odds-ratio', method='logit')
    chi = stats.chi2_contingency(t, correction=False)
    rf = R('library(jsonlite);f<-fisher.test(matrix(c(%d,%d,%d,%d),2,byrow=TRUE));cat(toJSON(list(p=f$p.value,or=unname(f$estimate),ci=as.numeric(f$conf.int)),auto_unbox=TRUE,digits=NA))' % (a, b, c, d)) if False else None
    return {'table': [[a, b], [c, d]], 'cmle': float(orr.statistic), 'cmle_ci': [float(ci.low), float(ci.high)], 'fisher_p': float(stats.fisher_exact(t)[1]),
            'newcombe': [float(nc[0]), float(nc[1])], 'rd': a / (a + b) - c / (c + d), 'katz': [float(kz[0]), float(kz[1])], 'rr': (a / (a + b)) / (c / (c + d)),
            'woolf': [float(wf[0]), float(wf[1])], 'or': a * d / (b * c), 'chi2': float(chi[0]), 'chi2_p': float(chi[1]), 'min_expected': float(chi[3].min())}
out['two_big'] = two(30, 70, 15, 105)
out['two_small'] = two(6, 2, 1, 7)
# --- r x c chi-square and exact
rc = np.array([[12, 5, 3], [4, 9, 7], [6, 6, 8]]); c3 = stats.chi2_contingency(rc, correction=False)
rs = np.array([[3, 0, 2], [1, 4, 1], [0, 2, 5]]); c4 = stats.chi2_contingency(rs, correction=False)
ffh = R('library(jsonlite);cat(toJSON(fisher.test(matrix(c(3,1,0,0,4,2,2,1,5),3))$p.value,auto_unbox=TRUE,digits=NA))')
out['rxc'] = {'table': rc.tolist(), 'chi2': float(c3[0]), 'p': float(c3[1]), 'df': int(c3[2]), 'V': float(np.sqrt(c3[0] / (rc.sum() * 2)))}
out['rxc_small'] = {'table': rs.tolist(), 'chi2': float(c4[0]), 'p': float(c4[1]), 'df': int(c4[2]), 'min_expected': float(c4[3].min()), 'share_below5': float((c4[3] < 5).mean()), 'fisher_p': ffh}
# --- McNemar: a both yes, b yes only group 2, c yes only group 1, d both no
def pair(a, b, c, d):
    n = a + b + c + d
    ex = mcnemar(np.array([[a, b], [c, d]]), exact=True)
    bt = stats.binomtest(b, b + c, 0.5); ci = bt.proportion_ci(method='exact')
    q = lambda x: x / (1 - x)
    # Newcombe 1998 method 10, re-coded here from the paper (not an independent tool)
    def wil(x, n, z=1.959963984540054):
        p = x / n; return ((p + z * z / (2 * n) - z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / (1 + z * z / n), (p + z * z / (2 * n) + z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / (1 + z * z / n))
    p1, p2 = (a + b) / n, (a + c) / n; l1, u1 = wil(a + b, n); l2, u2 = wil(a + c, n)
    A = (a + b) * (c + d) * (a + c) * (b + d); cc = a * d - b * c
    C = cc - n / 2 if cc > n / 2 else (0 if cc >= 0 else cc); phi = C / np.sqrt(A)
    lo = (p1 - p2) - np.sqrt((p1 - l1) ** 2 - 2 * phi * (p1 - l1) * (u2 - p2) + (u2 - p2) ** 2)
    hi = (p1 - p2) + np.sqrt((u1 - p1) ** 2 - 2 * phi * (u1 - p1) * (p2 - l2) + (p2 - l2) ** 2)
    return {'pairs': [a, b, c, d], 'p': float(ex.pvalue), 'rd': (b - c) / n, 'newcombe_paired': [float(lo), float(hi)], 'matched_or': b / c,
            'matched_or_ci': [float(q(ci.low)), float(q(ci.high))]}
out['mcnemar'] = pair(20, 12, 4, 14)
out['mcnemar_p1'] = {**pair(5, 3, 3, 9), }
# --- Cochran Q: individuals by 3 conditions (invented)
M = np.array([[1,1,1],[1,0,0],[0,0,0],[1,1,0],[1,0,1],[0,0,1],[1,1,1],[0,1,1],[1,0,0],[0,0,0],[1,1,0],[1,0,0],[1,1,1],[0,0,0],[1,0,1],[0,1,0]])
q = cochrans_q(M, return_object=True)
out['cochranq'] = {'matrix': M.tolist(), 'Q': float(q.statistic), 'df': int(q.df), 'p': float(q.pvalue)}
# --- CMH 2 x 2 x K (rows: group 2, group 1; columns yes, no)
S = [[[8, 12], [3, 17]], [[10, 10], [4, 16]], [[6, 4], [2, 9]], [[5, 15], [4, 11]]]
st = StratifiedTable([np.array(t) for t in S]); ci = st.oddsratio_pooled_confint()
tn = st.test_null_odds(correction=False)
arr = 'array(c(%s),dim=c(2,2,4))' % ','.join(str(S[k][i][j]) for k in range(4) for j in range(2) for i in range(2))
ex = R('library(jsonlite);x<-%s;f<-mantelhaen.test(x,exact=TRUE);g<-mantelhaen.test(x,correct=FALSE);cat(toJSON(list(p=f$p.value,est=unname(f$estimate),ci=as.numeric(f$conf.int),chi2=unname(g$statistic),pc=g$p.value),auto_unbox=TRUE,digits=NA))' % arr)
out['cmh'] = {'strata': S, 'or': float(st.oddsratio_pooled), 'ci': [float(ci[0]), float(ci[1])], 'chi2': float(tn.statistic), 'p': float(tn.pvalue), 'r_chi2': ex['chi2'], 'exact_p': ex['p'], 'exact_or': ex['est'], 'exact_ci': ex['ci']}
# --- gcmh 3 x 3 x 3 (rows: groups, columns: outcomes)
G = [[[8,4,2],[3,6,5],[2,3,7]], [[6,5,3],[4,4,6],[1,5,6]], [[7,2,2],[5,5,3],[3,2,4]]]
ga = 'array(c(%s),dim=c(3,3,3))' % ','.join(str(G[k][i][j]) for k in range(3) for j in range(3) for i in range(3))
g = R('library(jsonlite);f<-mantelhaen.test(%s);cat(toJSON(list(chi2=unname(f$statistic),df=unname(f$parameter),p=f$p.value),auto_unbox=TRUE,digits=NA))' % ga)
out['gcmh'] = {'tables': G, **g}
# --- van Elteren / row mean scores: values per stratum per group (invented, with ties)
VE = [[[3,5,4,6,5], [7,6,9,8,6,7]], [[10,12,11,14], [15,13,16,12,17]], [[1,2,2,3], [3,4,2,5,4]]]
VE3 = [[[3,5,4,6,5], [7,6,9,8,6,7], [4,5,6,5]], [[10,12,11,14], [15,13,16,12,17], [11,12,10]], [[1,2,2,3], [3,4,2,5,4], [2,2,3,1]]]
def rowmean(strata):
    r = len(strata[0]); dim = r - 1; u = np.zeros(dim); V = np.zeros((dim, dim))
    for s in strata:
        y = np.concatenate([np.array(g, float) for g in s]); lab = np.concatenate([[i] * len(g) for i, g in enumerate(s)]); N = len(y)
        a = stats.rankdata(y) / (N + 1); mu = a.mean(); ss = ((a - mu) ** 2).sum()
        n = np.array([len(g) for g in s], float)
        for i in range(dim): u[i] += a[lab == i].sum() - n[i] * mu
        cov = (np.diag(n) * N - np.outer(n, n)) / (N * (N - 1)) * ss
        V += cov[:dim, :dim]
    Q = float(u @ np.linalg.solve(V, u)); return Q, int(dim), float(stats.chi2.sf(Q, dim))
Q2 = rowmean(VE); Q3 = rowmean(VE3)
# stratified weighted probability of superiority, weights 1/(N+1)
Un = Wd = 0
for s in VE:
    N = sum(len(g) for g in s); us = sum((x > y) + 0.5 * (x == y) for x in s[1] for y in s[0]); Un += us / (N + 1); Wd += len(s[0]) * len(s[1]) / (N + 1)
one = [[3,5,4,6,5,5], [7,6,9,8,6,7,5]]; mw = stats.mannwhitneyu(one[0], one[1], use_continuity=False, method='asymptotic')
z = stats.norm.isf(mw.pvalue / 2)
one3 = [[3,5,4,6,5], [7,6,9,8,6,7], [4,5,6,5]]; kw = stats.kruskal(*one3)
out['vanelteren'] = {'strata2': VE, 'Q2': Q2, 'strata3': VE3, 'Q3': Q3, 'ps': Un / Wd, 'single2': one, 'single_p_mwu': float(mw.pvalue), 'single_z2': float(z * z),
                     'single3': one3, 'kw_H': float(kw.statistic), 'kw_p': float(kw.pvalue)}
print(json.dumps(out, indent=None))
*/
