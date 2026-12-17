// Tests for the further options of ordinal2 (results/ordinal.mjs): a covariate, a start value, a block, holders.
// References: test/refs-ordinal-options.json from test/make_refs_ordinal_options.py (NumPy, SciPy; the fit checked there
// against statsmodels OrderedModel): likelihood-ratio tests by refitting, profile limits by root finding, and for holders
// the CR2 covariance, Bell-McCaffrey df, HTZ F and design df written out by brute force over pairs of holders.
// R 4.3.3 (ordinal 2023.12-4 clm, sandwich 3.1-0 vcovCL) for the same data: test/make_refs_ordinal_options.R ->
// test/r-ordinal-options.json (likelihood-ratio tests, profile limits, the plain clustered sandwich). Null size of the holder route: test/ordinal-sim.json (ordinal-sim.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, createOrdinal2, MIN_SMALL_DF, MAX_LEVERAGE } from '../ordinal.mjs';
import { load as loadResults } from '../results.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../../ordinal/ordinal.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('./refs-ordinal-options.json'))).cases;
const SIM = JSON.parse(readFileSync(here('./ordinal-sim.json')));
const O = await load();
const TOL = 1e-6;
const near = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);
const opts = (d, extra = {}) => ({ response: 'y', factor: 'A', by: 'B', levels: d.levels, control: d.control,
  ...(d.covariates.length ? { covariate: d.covariates[0] } : {}), ...(d.blocks.length ? { block: d.blocks[0] } : {}), ...(d.holder ? { holder: 'holder' } : {}), ...extra });
const tf = (link, v) => (link === 'logit' ? Math.exp(v) : v);

// One result block (interaction, contrasts, adjustedFor) of the independent-rows route against the reference.
function plainAgainst(block, ref, key, link, what, shift = 0) {
  near(block.interaction.value, ref.interaction.statistic + shift, TOL, what + ' interaction LR');
  assert.equal(block.interaction.df, ref.interaction.df);
  near(block.interaction.p, ref.interaction.p, TOL, what + ' interaction p');
  assert.equal(block.contrasts.length, ref[key].length, what + ' rows');
  block.contrasts.forEach((c, i) => {
    const q = ref[key][i], w = `${what} ${key} row ${i}`;
    assert.deepEqual(c.of, q.of); if (q.at != null) assert.equal(c.at.B, q.at);
    near(c.logEstimate, q.logEstimate, TOL, w + ' estimate'); near(c.se, q.se, TOL, w + ' se');
    near(c.ci[0], tf(link, q.lower), TOL, w + ' lower'); near(c.ci[1], tf(link, q.upper), TOL, w + ' upper');
    near(c.value, q.lr, TOL, w + ' LR'); near(c.p, q.p, TOL, w + ' p'); near(c.pHolm, q.pHolm, TOL, w + ' Holm');
    assert.equal(c.interval, 'profile');
  });
}

for (const name of ['cov_block', 'start_3x2']) {
  const d = R[name].data, ref = R[name].ref;
  test(`${name}: main result and probit sensitivity against the Python reference, both levels of reporting`, () => {
    const start = name === 'start_3x2', o = start ? { ...opts(d), covariate: undefined, start: 'x' } : opts(d);
    for (const each of [false, true]) {
      const res = O.ordinal2(d, { ...o, eachLevel: each });
      assert.equal(res.ok, true, res.reason);
      const key = res.effect.report === 'simple_effects' ? 'simple' : 'main';
      assert.equal(key, each || ref.logit.interaction.p < 0.05 ? 'simple' : 'main');
      plainAgainst({ interaction: res.interaction, contrasts: res.effect.contrasts }, ref.logit, key, 'logit', name + ' logit');
      plainAgainst(res.sensitivity.result, ref.probit, key, 'probit', name + ' probit');
      near(res.model.logLik, ref.logit.logLik, 1e-8, 'logLik');
      // Deliberate error: a reference shifted by 1e-5 is caught, and the averaged rows are not the simple ones.
      assert.throws(() => plainAgainst({ interaction: res.interaction, contrasts: res.effect.contrasts }, ref.logit, key, 'logit', 'shifted', 1e-5));
      assert.throws(() => plainAgainst({ interaction: res.interaction, contrasts: res.effect.contrasts }, ref.logit, key === 'main' ? 'simple' : 'main', 'logit', 'other level'));
      // the further terms
      assert.equal(res.adjustedFor.length, ref.logit.adjustedFor.length);
      res.adjustedFor.forEach((a, i) => {
        const q = ref.logit.adjustedFor[i];
        assert.equal(a.term, q.term); near(a.value, q.statistic, TOL, a.term + ' LR'); assert.equal(a.df, q.df); near(a.p, q.p, TOL, a.term + ' p');
        if (q.se != null) { near(a.logEstimate, q.logEstimate, TOL, a.term + ' slope'); near(a.se, q.se, TOL, a.term + ' se'); assert.equal(a.role, start ? 'start' : 'covariate'); } else assert.equal(a.role, 'block');
      });
      assert.deepEqual(res.model.terms, ['A', 'B', 'A:B', ...d.covariates, ...d.blocks]);
      assert.ok(res.sensitivityPartial.id === 'partial_proportional_odds' && res.sensitivityPartial.reason !== 'not_with_holders');
    }
  });
}

test('the covariate changes the answer, and without options the result is what it was', () => {
  const d = R.cov_block.data, bare = O.ordinal2(d, { response: 'y', factor: 'A', by: 'B', levels: d.levels, control: d.control }), adj = O.ordinal2(d, opts(d));
  assert.equal(bare.adjustedFor, undefined); assert.equal(bare.warnings, undefined); assert.deepEqual(bare.model.terms, ['A', 'B', 'A:B']);
  assert.ok(Math.abs(bare.interaction.value - adj.interaction.value) > 1e-3);
  assert.ok(Math.abs(bare.effect.contrasts[0].logEstimate - adj.effect.contrasts[0].logEstimate) > 1e-3);
});

// The holder route against the brute-force reference.
function holderAgainst(res, ref, link, what, shift = 0) {
  const it = res.interaction, q = ref.interaction;
  if (q.leverage > MAX_LEVERAGE) { assert.equal(it.p, null); assert.equal(it.reason, 'holder_dominates'); near(it.leverage, q.leverage, TOL, what + ' leverage'); }
  else if (q.eta >= MIN_SMALL_DF && q.designDf * q.sizeFactor >= MIN_SMALL_DF) {
    near(it.sizeFactor, q.sizeFactor, TOL, what + ' size factor'); near(it.leverage, q.leverage, TOL, what + ' leverage');
    near(it.value, q.F + shift, TOL, what + ' interaction F'); assert.equal(it.df[0], q.df1); near(it.df[1], q.df2, TOL, what + ' df2');
    near(it.eta, q.eta, TOL, what + ' eta'); near(it.designDf, q.designDf, TOL, what + ' design eta'); near(it.p, q.p, TOL, what + ' interaction p');
  } else { assert.equal(it.p, null); assert.equal(it.reason, 'too_few_effective_clusters'); }
  const key = res.report === 'simple_effects' ? 'simple' : 'main';
  assert.equal(res.contrasts.length, ref[key].length);
  res.contrasts.forEach((c, i) => {
    const r = ref[key][i], w = `${what} ${key} row ${i}`;
    assert.deepEqual(c.of, r.of); if (r.at != null) assert.equal(c.at.B, r.at);
    near(c.logEstimate, r.logEstimate, TOL, w + ' estimate'); near(c.se, r.se, TOL, w + ' CR2 se'); near(c.seModel, r.seModel, TOL, w + ' model se');
    near(c.df, r.df, TOL, w + ' df'); near(c.designDf, r.designDf, TOL, w + ' design df');
    near(c.sizeFactor, r.sizeFactor, TOL, w + ' size factor');
    near(c.leverage, r.leverage, TOL, w + ' leverage');
    if (r.leverage > MAX_LEVERAGE) { assert.equal(c.p, null); assert.equal(c.ci, null); assert.equal(c.reason, 'holder_dominates'); assert.equal(c.resultClass, 'C7'); }
    else if (r.df >= MIN_SMALL_DF && r.designDf * r.sizeFactor >= MIN_SMALL_DF) {
      near(c.value, r.t, TOL, w + ' t'); near(c.p, r.p, TOL, w + ' p'); near(c.ci[0], tf(link, r.lower), TOL, w + ' lower'); near(c.ci[1], tf(link, r.upper), TOL, w + ' upper');
    } else { assert.equal(c.p, null); assert.equal(c.ci, null); assert.equal(c.value, null); assert.equal(c.reason, 'too_few_effective_clusters'); assert.equal(c.resultClass, 'C7'); }
  });
}

for (const name of ['holders_2x2_cov', 'holders_3x2_within_block']) {
  const d = R[name].data, ref = R[name].ref;
  test(`${name}: CR2 SE, Bell-McCaffrey df, HTZ interaction, design df, limits and P against the brute-force reference`, () => {
    for (const each of [false, true]) {
      const res = O.ordinal2(d, opts(d, { eachLevel: each }));
      assert.equal(res.ok, true, res.reason);
      assert.equal(res.model.variance, 'cluster_robust_cr2'); assert.equal(res.model.holders, ref.logit.holders); assert.equal(res.effect.interval, 'wald_t');
      holderAgainst({ interaction: res.interaction, contrasts: res.effect.contrasts, report: res.effect.report }, ref.logit, 'logit', name + ' logit');
      holderAgainst({ interaction: res.sensitivity.result.interaction, contrasts: res.sensitivity.result.contrasts, report: res.effect.report }, ref.probit, 'probit', name + ' probit');
      // Deliberate errors: a shifted reference is caught; the model-based SE and the plain sandwich SE are not the CR2 SE.
      assert.throws(() => holderAgainst({ interaction: res.interaction, contrasts: res.effect.contrasts, report: res.effect.report }, ref.logit, 'logit', 'shifted', 1e-5));
      const key = res.effect.report === 'simple_effects' ? 'simple' : 'main';
      res.effect.contrasts.forEach((c, i) => { assert.ok(Math.abs(c.se - ref.logit[key][i].seModel) > 1e-4); assert.ok(Math.abs(c.se - ref.logit[key][i].sePlain) > 1e-4); });
      // Holm over the family, from the reference P
      const ps = ref.logit[key].map(r => r.p), order = ps.map((p, i) => i).sort((a, b) => ps[a] - ps[b]); let run = 0;
      order.forEach((i, k) => { run = Math.max(run, (ps.length - k) * ps[i]); near(res.effect.contrasts[i].pHolm, Math.min(1, run), TOL, 'Holm ' + i); });
      // further terms
      res.adjustedFor.forEach((a, i) => {
        const q = ref.logit.adjustedFor[i]; assert.equal(a.term, q.term);
        if (q.F != null) { near(a.value, q.F, TOL, 'block F'); near(a.df[1], q.df2, TOL, 'block df2'); near(a.p, q.p, TOL, 'block p'); near(a.designDf, q.designDf, TOL, 'block design df'); }
        else { near(a.logEstimate, q.logEstimate, TOL, 'slope'); near(a.se, q.se, TOL, 'slope se'); near(a.df, q.df, TOL, 'slope df'); near(a.p, q.p, TOL, 'slope p'); }
      });
      assert.equal(res.sensitivityPartial.reason, 'not_with_holders');
      assert.equal(res.checks.find(c => c.id === 'proportional_odds').rows, 'independent');
      const ids = res.checks.map(c => c.id);
      for (const id of ['holders', 'holder_size', 'design_effect', 'effective_df']) assert.ok(ids.includes(id), id);
    }
  });
}

test('the engine parts: shares add to the information, score sums to zero, plain sandwich against the reference', async () => {
  const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist(), ord = createOrdinal({ la, dist });
  for (const link of ['logit', 'probit']) {
    const d = R.holders_2x2_cov.data, ref = R.holders_2x2_cov.ref[link];
    const f = ord.fit({ response: 'y', link, levels: d.levels, terms: ['A', 'B', 'A:B', 'x'], factors: { A: ['ctl', 'trt'], B: ['f', 'm'] }, cluster: 'holder' }, d);
    assert.equal(f.ok, true); const c = f.cluster, P = f.cov.length;
    assert.equal(c.clusters, ref.holders); assert.equal(c.df, ref.holders - 1); assert.equal(c.variance, 'HC0-cadjust');
    // sum of shares x cov = identity; score sums add to zero; plain sandwich diagonal
    for (let a = 0; a < P; a++) {
      near(c.scoreSums.reduce((s, v) => s + v[a], 0), 0, 1e-7, 'score sum ' + a);
      for (let b = 0; b < P; b++) { let v = 0; for (let k = 0; k < P; k++) v += c.shares.reduce((s, O) => s + O[a][k], 0) * f.cov[k][b]; near(v, a === b ? 1 : 0, 1e-7, `shares x cov [${a}][${b}]`); }
      near(c.cov[a][a], ref.plainCovDiag[a], TOL, 'plain sandwich ' + a);
    }
    assert.deepEqual(c.covNames.slice(f.thresholds.length), ref.covNames.slice(f.thresholds.length));
    // the units of a covariate do not change a contrast's CR2 inference (parts are returned in the units given)
    const d2 = { ...d, x: d.x.map(v => 1000 + 37 * v) }, r1 = O.ordinal2(d, opts(d)), r2 = O.ordinal2(d2, opts(d));
    near(r2.effect.contrasts[0].se, r1.effect.contrasts[0].se, 1e-8, 'se under rescaling'); near(r2.effect.contrasts[0].df, r1.effect.contrasts[0].df, 1e-7, 'df under rescaling');
  }
  const few = ord.fit({ response: 'y', terms: ['A'], factors: { A: ['ctl', 'trt'] }, cluster: 'h' }, { y: [1, 2, 3, 1, 2, 3, 2, 1], A: ['ctl', 'trt', 'ctl', 'trt', 'ctl', 'trt', 'ctl', 'trt'], h: [1, 1, 2, 2, 3, 3, 4, 4] });
  assert.deepEqual([few.ok, few.reason, few.clusters], [false, 'too-few-clusters', 4]);
});

test('too few effective holders: P and limits withheld per contrast, class C7, Holm counts them as untested', () => {
  const d = R.holders_few.data, ref = R.holders_few.ref.logit, res = O.ordinal2(d, opts(d, { eachLevel: true }));
  assert.equal(res.ok, true, res.reason);
  holderAgainst({ interaction: res.interaction, contrasts: res.effect.contrasts, report: res.effect.report }, ref, 'logit', 'few');
  assert.ok(res.effect.contrasts.every(c => c.p == null && c.resultClass === 'C7' && Number.isFinite(c.estimate) && Number.isFinite(c.se)));
  // 2 holders a cell of 3 to 5 subjects: no holder is over the leverage limit in the design (largest 0.5), so the
  // interaction (df 3.9) is answered; the simple effects are not
  assert.ok(ref.interaction.leverage <= MAX_LEVERAGE && ref.interaction.leverage > 0.45 && ref.interaction.eta >= MIN_SMALL_DF);
  assert.ok(res.interaction.p > 0 && res.test != null && res.testReason === undefined);
  assert.equal(res.effect.reason, 'asked_each_level');
  const eff = res.checks.find(c => c.id === 'effective_df'); assert.equal(eff.withheld, 2); assert.equal(eff.outcome, 'few');
  const lev = res.checks.find(c => c.id === 'holder_leverage'); near(lev.value, ref.interaction.leverage, TOL, 'leverage check'); assert.deepEqual([lev.outcome, lev.withheld], ['ok', 0]);
  // default flow: the interaction is answered and not below 0.05, so the averaged effect is reported
  const main = O.ordinal2(d, opts(d));
  assert.equal(main.effect.report, 'main_effect'); assert.equal(main.effect.reason, 'no_interaction'); assert.ok(main.effect.contrasts[0].p > 0);
  // one simple effect answered, one withheld: the answered one keeps the multiplier 2
  const g = { y: [], A: [], B: [], holder: [] }; let id = 0;
  for (const [a, b, k] of [['ctl', 'f', 6], ['trt', 'f', 6], ['ctl', 'm', 2], ['trt', 'm', 2]]) for (let h = 0; h < k; h++) { id++; for (let i = 0; i < 4; i++) { g.y.push(1 + ((id * 7 + i * 3 + (a === 'trt' ? i : 0)) % 4)); g.A.push(a); g.B.push(b); g.holder.push(id); } }
  const mix = O.ordinal2(g, { response: 'y', factor: 'A', by: 'B', holder: 'holder', eachLevel: true });
  assert.equal(mix.ok, true, mix.reason);
  const [f, m] = mix.effect.contrasts;
  assert.ok(f.p != null && m.p == null); near(f.pHolm, Math.min(1, 2 * f.p), 1e-12, 'Holm with a withheld partner'); assert.equal(f.holmPartner, 'withheld');
});

test('refusals of the new options, each with its code', () => {
  const d = R.holders_2x2_cov.data, base = { response: 'y', factor: 'A', by: 'B', levels: d.levels };
  const code = (data, o) => { const r = O.ordinal2(data, { ...base, ...o }); assert.equal(r.ok, false); assert.equal(r.analysis, 'ordinal_two_way'); return r.reason; };
  assert.equal(code(d, { covariate: 'nope' }), 'bad_columns');
  assert.equal(code(d, { covariate: 'A' }), 'bad_columns');                       // a column used twice
  assert.equal(code(d, { holder: 'x', covariate: 'x' }), 'bad_columns');
  assert.equal(code({ ...d, x: d.x.slice(1) }, { covariate: 'x' }), 'columns_differ_in_length');
  assert.equal(code({ ...d, x: d.x.map((v, i) => (i === 3 ? null : v)) }, { covariate: 'x' }), 'missing_values');
  assert.equal(code({ ...d, holder: d.holder.map((v, i) => (i === 3 ? '' : v)) }, { holder: 'holder' }), 'missing_values');
  assert.equal(code({ ...d, x: d.x.map(String) }, { start: 'x' }), 'covariate_not_numbers');
  assert.equal(code({ ...d, x: d.x.map(() => 4) }, { covariate: 'x' }), 'covariate_has_no_spread');
  assert.equal(code({ ...d, blk: d.blk.map(() => 'p') }, { block: 'blk' }), 'block_has_one_level');
  const r5 = O.ordinal2({ ...d, holder: d.holder.map((v, i) => 'h' + (i % 4)) }, { ...base, holder: 'holder' });
  assert.deepEqual([r5.ok, r5.reason, r5.resultClass, r5.counts.holders, r5.minimum], [false, 'fewer_than_5_holders', 'C7', 4, 5]);
  // a block that repeats a factor is aliased
  assert.equal(code({ ...d, blk: d.B.map(v => 'k' + v) }, { block: 'blk' }), 'aliased_terms');
});

test('holders without the cluster rule loaded are refused, not analysed as independent rows', async () => {
  const base = await loadResults(), la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
  const bare = createOrdinal2({ ord: createOrdinal({ la, dist }), dist, holm: base.holm }), d = R.holders_2x2_cov.data;
  assert.equal(bare.ordinal2(d, opts(d)).reason, 'cluster_rule_not_loaded');
  assert.equal(bare.ordinal2(d, opts(d, { holder: undefined })).ok, true);
});

test('null simulation on file: every answered test of the holder route rejects at most 0.055 at 0.05', () => {
  assert.ok(SIM.reps >= 4000);
  const held = SIM.rows.filter(r => r.holder), plain = r => !r.start && !r.big && !r.adj && r.sd === 1;
  for (const h of [3, 5, 8, 20]) for (const [design, each] of [['nested', false], ['nested', true], ['within', false]]) assert.ok(held.some(r => r.h === h && r.design === design && r.each === each && plain(r) && r.reps >= 4000), `${design} ${h} ${each}`);
  for (const h of [3, 5, 8, 20]) assert.ok(held.some(r => r.h === h && r.big && r.design === 'nested' && !r.each), 'unequal holders ' + h);
  // every P the holder route gives, each at a level of reporting fixed in advance: the interaction, the contrast rows, their Holm
  // family, the same for the probit sensitivity, and the further terms
  // [name, rate, number answered]. From 1,000 answered tests the rate itself is held to 0.055. With fewer (a rule that withholds
  // most data sets leaves few), the rate may not be more than two binomial standard errors above 0.055.
  const rates = r => [['interaction', r.interaction.reject, r.interaction.n], ['contrast', r.contrast.reject, r.contrast.n], ['family', r.family.reject, r.family.n],
    ['probit interaction', r.probit.interaction, r.probit.interactionN], ['probit contrast', r.probit.contrast, r.probit.contrastN], ...(r.adjusted ? [['adjusted', r.adjusted.reject, r.adjusted.n]] : [])];
  let thin = 0;
  for (const r of held) for (const [k, v, n] of rates(r)) {
    if (v == null) continue;
    const w = `row ${r.index} ${r.design} h=${r.h} each=${r.each} big=${r.big} one=${r.one} ${k}: ${v} of ${n}`;
    if (n >= 1000) assert.ok(v <= 0.055, w);
    else { thin++; assert.ok(v <= 0.055 + 2 * Math.sqrt(0.055 * 0.945 / n), w); }
  }
  assert.ok(thin > 0);
  // a holder that dominates every cell whatever the other holders' sizes (its share of the cell over the limit even
  // when the others all have the most subjects, m[1]): nothing is answered. The gate is on the design, so this is exact.
  const all = held.filter(q => !q.oneCell && q.one / (q.one + (q.h - 1) * q.m[1]) > MAX_LEVERAGE); assert.ok(all.length >= 7);
  for (const r of all) assert.equal(r.interaction.n + r.contrast.n, 0, `row ${r.index}`);
  // just under the limit (rows 60 on): 1,000 or more answered tests of each kind, their leverage 0.45 to 0.6 on average
  // and never above the limit; with these rows every rate above is under the bar itself, not the two-standard-error allowance
  const edge = held.filter(q => q.index >= 60 && q.one > 0 && !(q.oneCell && q.each));
  assert.ok(edge.length >= 9 && edge.some(q => q.h === 8 && q.one >= 38) && edge.some(q => q.h === 5 && q.one >= 20) && edge.some(q => q.oneCell) && edge.some(q => q.design === 'within') && edge.some(q => q.sd === 1));
  for (const r of edge) {
    for (const [k, , n] of rates(r).filter(q => q[0] !== 'family')) assert.ok(n >= 1000, `row ${r.index} ${k}: ${n} answered`);
    for (const k of ['interaction', 'contrast']) assert.ok(r.leverage[k].mean >= 0.45 && r.leverage[k].max <= MAX_LEVERAGE, `row ${r.index} ${k} leverage ${JSON.stringify(r.leverage[k])}`);
  }
  // two holders a cell (leverage 0.5 when equal): the interaction and the averaged effect are answered, 1,000+ tests each
  const pair = held.filter(q => q.h === 2 && !q.each); assert.ok(pair.length >= 3);
  for (const r of pair) assert.ok(r.interaction.n >= 1000 && r.contrast.n >= 1000 && r.probit.contrastN >= 1000, `row ${r.index}`);
  // the dominant holder in one cell only: the interaction and the simple effect in its level of B are never answered;
  // the simple effect at the other level always is (the holder carries under 1% of it), at its own low leverage
  const lone = held.find(q => q.oneCell && q.each && q.one >= 60);
  assert.equal(lone.interaction.n, 0); assert.equal(lone.contrast.answered, 0.5); assert.ok(lone.contrast.n >= 1000 && lone.leverage.contrast.max < 0.45);
  assert.ok(held.some(q => q.one === 60 && q.h === 5) && held.some(q => q.one === 60 && q.h === 20 && q.interaction.answered === 1));
  assert.ok(held.filter(r => r.adj).length >= 3);
  // 2 holders a cell: no simple effect is answered at all (the design gate)
  const two = held.find(r => r.h === 2 && r.each); assert.equal(two.contrast.answered, 0);
  // Deliberate error: the plain sandwich on t(G - 1) fails the same bar at 3 and 5 holders a cell.
  for (const h of [3, 5]) assert.ok(held.find(r => r.design === 'nested' && r.h === h && r.each && plain(r)).plainSandwich.reject > 0.055);
  // The data-driven choice of level (the flow; outside the bar, QUESTIONS.md) adds no more with holders than with independent rows
  // (the `holder: false` rows, whose likelihood-ratio tests are not under this bar).
  const bench = Math.max(...SIM.rows.filter(r => !r.holder).map(r => r.flow.reject));
  for (const r of held) if (!r.each && r.flow.reject != null) assert.ok(r.flow.reject <= bench, `${r.design} h=${r.h} flow ${r.flow.reject} against ${bench}`);
});

test('a level label that spells another column is refused with holders, and analysed without', () => {
  const g = { y: [], A: [], B: [], holder: [] }; let id = 0;
  for (const a of ['c', 't', 't:Bm']) for (const b of ['f', 'm']) for (let h = 0; h < 3; h++) { id++; for (let i = 0; i < 4; i++) { g.y.push(1 + ((id * 5 + i * 3 + (a === 't:Bm' ? 2 * (i % 2) : 0)) % 4)); g.A.push(a); g.B.push(b); g.holder.push(id); } }
  const r = O.ordinal2(g, { response: 'y', factor: 'A', by: 'B', control: 'c', holder: 'holder' });
  assert.deepEqual([r.ok, r.reason], [false, 'columns_not_matched']);
  const u = O.ordinal2({ ...g, A: g.A.map(v => (v === 't:Bm' ? 'u' : v)) }, { response: 'y', factor: 'A', by: 'B', control: 'c', holder: 'holder' });
  assert.equal(u.ok, true, u.reason);
  assert.equal(O.ordinal2(g, { response: 'y', factor: 'A', by: 'B', control: 'c' }).ok, true);
});

test('unequal holders lower the df: the factor is 1 for equal holders and below 1 otherwise, never above', () => {
  const d = R.holders_2x2_cov.data, res = O.ordinal2(d, opts(d));
  assert.ok(res.effect.contrasts.every(c => c.sizeFactor > 0 && c.sizeFactor < 1) && res.interaction.sizeFactor < 1);
  const g = { y: [], A: [], B: [], holder: [] }; let id = 0;
  for (const a of ['c', 't']) for (const b of ['f', 'm']) for (let h = 0; h < 4; h++) { id++; for (let i = 0; i < 5; i++) { g.y.push(1 + ((id * 7 + i * 3) % 4)); g.A.push(a); g.B.push(b); g.holder.push(id); } }
  const eq = O.ordinal2(g, { response: 'y', factor: 'A', by: 'B', holder: 'holder', eachLevel: true });
  assert.equal(eq.ok, true, eq.reason); near(eq.interaction.sizeFactor, 1, 1e-12, 'equal holders');
  // one holder of 40 among them: the interaction's df falls by more than the factor of the equal design
  let k = 0; const big = { y: [...g.y], A: [...g.A], B: [...g.B], holder: [...g.holder] };
  for (let i = 0; i < 35; i++) { big.y.push(1 + (i * 3) % 4); big.A.push('c'); big.B.push('f'); big.holder.push(1); k++; }
  const un = O.ordinal2(big, { response: 'y', factor: 'A', by: 'B', holder: 'holder', eachLevel: true });
  assert.equal(un.ok, true, un.reason); assert.ok(un.interaction.sizeFactor < 0.8, 'factor ' + un.interaction.sizeFactor);
});

// R: ordinal::clm (likelihood-ratio tests, profile limits) and sandwich::vcovCL on the clm fit (the engine's plain sandwich).
const RR = JSON.parse(readFileSync(here('./r-ordinal-options.json'))).cases;
test('R ordinal::clm, logit and probit: interaction, further terms, simple effects with profile limits', () => {
  for (const name of ['cov_block', 'start_3x2']) {
    const d = R[name].data, res = O.ordinal2(d, opts(d, { eachLevel: true }));
    for (const link of ['logit', 'probit']) {
      const q = RR[name][link], blk = link === 'logit' ? { interaction: res.interaction, contrasts: res.effect.contrasts } : res.sensitivity.result, w = `${name} ${link}`;
      assert.ok(q.gradMax < 1e-9, w + ' R converged');
      if (link === 'logit') near(res.model.logLik, q.logLik, TOL, w + ' logLik');
      const ps = q.simple.map(r => r.p), order = ps.map((_, i) => i).sort((x, y) => ps[x] - ps[y]), hm = []; let run = 0;   // Holm from R's own P
      order.forEach((i, k) => { run = Math.max(run, (ps.length - k) * ps[i]); hm[i] = Math.min(1, run); });
      const rq = { ...q, simple: q.simple.map((r, i) => ({ ...r, pHolm: hm[i] })) };
      plainAgainst(blk, rq, 'simple', link, w + ' (R)');
      assert.throws(() => plainAgainst(blk, rq, 'simple', link, 'shifted', 1e-5));   // deliberate error
      if (link === 'logit') res.adjustedFor.forEach((a2, i) => { near(a2.value, q.adjustedFor[i].statistic, TOL, w + ' ' + a2.term + ' LR'); assert.equal(a2.df, q.adjustedFor[i].df); near(a2.p, q.adjustedFor[i].p, TOL, w + ' ' + a2.term + ' p'); });
    }
  }
});

test('R sandwich::vcovCL(type = "HC0", cadjust = TRUE) on clm: the whole plain clustered covariance of ord.fit', async () => {
  const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist(), ord = createOrdinal({ la, dist });
  for (const name of ['holders_2x2_cov', 'holders_3x2_within_block', 'holders_few']) for (const link of ['logit', 'probit']) {
    const d = R[name].data, q = RR[name][link], lvA = [d.control, ...[...new Set(d.A)].filter(v => v !== d.control).sort()];
    const f = ord.fit({ response: 'y', link, levels: d.levels, terms: ['A', 'B', 'A:B', ...d.covariates, ...d.blocks], factors: { A: lvA, B: ['f', 'm'], ...(d.blocks.length ? { blk: ['p', 'q', 'r'] } : {}) }, cluster: 'holder' }, d);
    assert.equal(f.ok, true, name); assert.equal(f.cluster.clusters, q.holders); near(f.logLik, q.logLik, 1e-8, name + ' logLik');
    const at = q.covNames.map(n2 => f.cluster.covNames.indexOf(n2)); assert.ok(at.every(i => i >= 0), name + ' names ' + f.cluster.covNames);
    let worst = 0;
    q.plainCov.forEach((row, a2) => row.forEach((v, b2) => { const got = f.cluster.cov[at[a2]][at[b2]]; worst = Math.max(worst, Math.abs(got - v) / (1e-12 + Math.sqrt(q.plainCov[a2][a2] * q.plainCov[b2][b2]))); }));
    assert.ok(worst < TOL, `${name} ${link}: plain sandwich off by ${worst}`);
    assert.ok(Math.abs(f.cluster.cov[at[0]][at[0]] - f.cov[at[0]][at[0]]) > 1e-6 * f.cov[at[0]][at[0]]);   // deliberate error: not the model covariance
  }
});

// The leverage gate (MAX_LEVERAGE, LEVERAGE_SHARE). Data without random numbers: A x B, h holders a cell of m0 subjects;
// the first holder of every cell (or of the first cell only) has `big` subjects; `xBig` gives the first holder an extreme
// value of the holder-level covariate xh; `lab` names the levels of B (the first in sorted order is the reference).
function gateData({ nB = 2, h = 8, big = 0, firstOnly = false, m0 = 4, xBig = 0, lab = b => 'b' + b }) {
  const d = { y: [], A: [], B: [], holder: [], xh: [] }; let id = 0, cell = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < nB; b++) {
    for (let k = 0; k < h; k++) {
      id++; const m = k === 0 && big && (!firstOnly || cell === 0) ? big : m0;
      for (let i = 0; i < m; i++) { d.y.push(1 + ((id * 7 + i * 3 + (a ? i : 0) + (i * i * id) % 5) % 4)); d.A.push('a' + a); d.B.push(lab(b)); d.holder.push(id); d.xh.push(id === 1 && xBig ? xBig : ((id * 37) % 11) / 10); }
    }
    cell++;
  }
  return d;
}
const gateOpts = (more = {}) => ({ response: 'y', factor: 'A', by: 'B', levels: [1, 2, 3, 4], holder: 'holder', ...more });
const check = (res, id) => res.checks.find(c => c.id === id);

test('leverage gate: the same design just under the limit gets a P, just over it none; the probit follows the main test', () => {
  const under = O.ordinal2(gateData({ big: 41 }), gateOpts()), over = O.ordinal2(gateData({ big: 43 }), gateOpts());
  // 8 holders a cell, seven of 4 subjects: the large one holds 41 / 69 = 0.594 or 43 / 71 = 0.606 of its cell, which is
  // its leverage in the design (no outcome enters: the same for any scores)
  near(under.interaction.leverage, 41 / 69, 1e-9, 'under'); near(over.interaction.leverage, 43 / 71, 1e-9, 'over');
  assert.ok(41 / 69 <= MAX_LEVERAGE && 43 / 71 > MAX_LEVERAGE);
  const other = gateData({ big: 43 }); other.y = other.y.map((v, i) => 1 + ((v + i) % 4));
  near(O.ordinal2(other, gateOpts()).interaction.leverage, 43 / 71, 1e-9, 'other scores, same design');
  assert.ok(under.interaction.p > 0 && under.interaction.reason == null && under.test != null);
  assert.deepEqual([check(under, 'holder_leverage').outcome, check(under, 'holder_leverage').withheld], ['ok', 0]);
  assert.deepEqual([over.interaction.p, over.interaction.reason, over.test, over.testReason, over.resultClass], [null, 'holder_dominates', null, 'holder_dominates', 'C7']);
  assert.ok(Number.isFinite(over.interaction.eta) && over.interaction.eta >= MIN_SMALL_DF);   // not for want of df
  assert.ok(over.effect.contrasts.length === 2 && over.effect.contrasts.every(c => c.p == null && c.reason === 'holder_dominates' && c.resultClass === 'C7' && Number.isFinite(c.se)));
  // the checks name the cause: no 'too_few' when every withheld test is withheld for the dominating holder
  const lev = check(over, 'holder_leverage'), eff = check(over, 'effective_df');
  assert.deepEqual([lev.outcome, lev.withheld, lev.threshold, eff.outcome, eff.withheld, eff.value], ['dominates', 3, MAX_LEVERAGE, 'holder_dominates', 3, null]);
  assert.equal(lev.value, over.interaction.leverage);
  // probit: the gate is on the design, so the sensitivity has a P exactly where the main test has one
  for (const res of [under, over]) {
    const pb = res.sensitivity.result;
    assert.equal(pb.interaction.leverage, res.interaction.leverage); assert.equal(pb.interaction.p == null, res.interaction.p == null);
    pb.contrasts.forEach((c, i) => { assert.equal(c.leverage, res.effect.contrasts[i].leverage); assert.equal(c.reason === 'holder_dominates', res.effect.contrasts[i].reason === 'holder_dominates'); });
  }
  assert.deepEqual([over.sensitivity.result.interaction.p, over.sensitivity.result.interaction.reason], [null, 'holder_dominates']);
  assert.ok(over.sensitivity.result.contrasts.every(c => c.p == null && c.ci == null && c.reason === 'holder_dominates' && c.resultClass === 'C7'));
});

test('leverage gate: a dominating holder counts only in the tests it carries more than 1% of', () => {
  // one holder of 44 in the first cell (a0, b0): the interaction and the simple effect at b0 involve it, the one at b1 does not
  const res = O.ordinal2(gateData({ big: 44, firstOnly: true }), gateOpts({ eachLevel: true })), [at0, at1] = res.effect.contrasts;
  assert.deepEqual([at0.at.B, at1.at.B], ['b0', 'b1']);
  assert.ok(res.interaction.leverage > MAX_LEVERAGE && res.interaction.reason === 'holder_dominates');
  assert.ok(at0.leverage === res.interaction.leverage && at0.p == null && at0.reason === 'holder_dominates');
  assert.ok(at1.p > 0 && at1.ci != null && at1.holmPartner === 'withheld'); near(at1.leverage, 1 / 8, 1e-9, 'equal holders at b1');
  const lev = check(res, 'holder_leverage'), eff = check(res, 'effective_df');
  assert.deepEqual([lev.outcome, lev.withheld, eff.withheld], ['dominates', 2, 2]); assert.equal(lev.value, res.interaction.leverage);
  assert.ok(eff.outcome === 'ok' || eff.outcome === 'few');
  // probit: the same pattern, row by row
  const pb = res.sensitivity.result; assert.deepEqual(pb.contrasts.map(c => c.p == null), [true, false]); assert.equal(pb.interaction.p, null);
});

test('leverage gate: the joint test does not depend on which level is the reference', () => {
  // A x B with three levels of B (interaction on 2 df) and a holder with an extreme covariate value in cell (a0, first B).
  // The holder's share is taken over the span of the interaction's rows, not row by row (row by row, on the fitted
  // model, one reference gave a leverage of 0.288 and a P, the other two 0.618 and none).
  const runs = [0, 1, 2].map(s => O.ordinal2(gateData({ nB: 3, h: 6, m0: 3, xBig: 3, lab: b => 'b' + ((b + s) % 3) }), gateOpts({ covariate: 'xh' })));
  for (const r of runs) {
    assert.equal(r.ok, true, r.reason);
    near(r.interaction.leverage, runs[0].interaction.leverage, 1e-8, 'leverage across references');
    assert.deepEqual([r.interaction.p, r.interaction.reason], [null, 'holder_dominates']);
  }
  assert.ok(runs[0].interaction.leverage > MAX_LEVERAGE);
  // a design the gate lets through: the same leverage and the same F and P whatever the reference
  const free = [0, 1, 2].map(s => O.ordinal2(gateData({ nB: 3, h: 6, m0: 3, xBig: 2, lab: b => 'b' + ((b + s) % 3) }), gateOpts({ covariate: 'xh' })));
  for (const r of free) { near(r.interaction.leverage, free[0].interaction.leverage, 1e-8, 'leverage'); assert.ok(r.interaction.p > 0); near(r.interaction.value, free[0].interaction.value, 1e-6, 'F'); }
  assert.ok(free[0].interaction.leverage < MAX_LEVERAGE && free[0].interaction.leverage > 0.4);
});

test('leverage gate: a holder at exactly the limit is answered, whatever the reference level', () => {
  // 2 x 2, two holders a cell of sizes [6, 4], [5, 5], [4, 4], [3, 3]: the holder of 6 has exactly 0.6 of its cell. The
  // eigenvalue comes out as 0.6 give or take 1e-15, on a different side for different references; without a tolerance
  // one reference answered the interaction and another gave holder_dominates.
  const tie = (sizes, swapB, control) => {
    const d = { y: [], A: [], B: [], holder: [] }; let id = 0, cell = 0;
    for (const a of ['a0', 'a1']) for (const b of [0, 1]) { for (const m of sizes[cell]) { id++; for (let i = 0; i < m; i++) { d.y.push(1 + ((id * 7 + i * 3 + (a === 'a1' ? i : 0) + (i * i * id) % 5) % 4)); d.A.push(a); d.B.push('b' + (swapB ? 1 - b : b)); d.holder.push(id); } } cell++; }
    return O.ordinal2(d, gateOpts({ control }));
  };
  for (const [sizes, answered] of [[[[6, 4], [5, 5], [4, 4], [3, 3]], true], [[[24, 3, 3, 4, 6], [4, 4, 4, 4, 4], [5, 5, 5, 5, 5], [3, 4, 5, 6, 3]], true], [[[7, 4], [5, 5], [4, 4], [3, 3]], false]]) {
    const runs = [[false, 'a0'], [true, 'a0'], [false, 'a1'], [true, 'a1']].map(([swapB, control]) => tie(sizes, swapB, control));
    for (const r of runs) {
      assert.equal(r.ok, true, r.reason);
      near(r.interaction.leverage, answered ? 0.6 : 7 / 11, 1e-9, 'leverage');
      assert.equal(r.interaction.reason === 'holder_dominates', !answered, JSON.stringify(sizes) + ' ' + r.interaction.leverage);
      assert.equal(check(r, 'holder_leverage').outcome, answered ? 'ok' : 'dominates');
    }
  }
});

test('leverage gate: a further term withheld for a dominating holder shows in the holder_leverage check', () => {
  // the first holder has an extreme covariate value: it dominates the covariate's slope and carries under 1% of the rest
  const res = O.ordinal2(gateData({ nB: 3, h: 8, m0: 3, xBig: 30 }), gateOpts({ covariate: 'xh' })), cov = res.adjustedFor[0];
  assert.deepEqual([cov.term, cov.p, cov.reason], ['xh', null, 'holder_dominates']); assert.ok(cov.leverage > 0.9);
  assert.ok(res.interaction.p > 0 && res.effect.contrasts.every(c => c.p != null && c.leverage < 0.2));
  const lev = check(res, 'holder_leverage'), eff = check(res, 'effective_df');
  assert.equal(lev.value, cov.leverage); assert.deepEqual([lev.outcome, lev.withheld], ['dominates', 1]);
  assert.ok(lev.value > Math.max(res.interaction.leverage, ...res.effect.contrasts.map(c => c.leverage)));   // deliberate error: not the main tests' largest
  assert.equal(eff.withheld, 0); assert.notEqual(eff.outcome, 'too_few'); assert.notEqual(res.resultClass, 'C7');
});
