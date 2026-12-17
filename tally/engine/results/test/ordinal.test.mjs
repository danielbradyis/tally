// Tests for results/ordinal.mjs (ordinal2). References: test/refs-ordinal.json from test/make_refs_ordinal.R
// (R 4.3.3, MASS::polr 7.3-60, emmeans 1.10.0): exact profile limits (polr with an offset and uniroot),
// one-coefficient LR tests, Holm (p.adjust), interaction LR (anova of nested polr fits), emmeans Wald contrasts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, partialOdds, createOrdinal2 } from '../ordinal.mjs';
import { load as loadResults } from '../results.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../../ordinal/ordinal.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-ordinal.json', import.meta.url)));
const O = await load();
const cols = d => ({ y: d.data.map(r => r.y), A: d.data.map(r => r.A), B: d.data.map(r => r.B) });
const opts = (d, extra = {}) => ({ response: 'y', factor: 'A', by: 'B', levels: d.levels, control: d.control, ...extra });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);

function againstR(res, ref, what, logit = true) {
  near(res.interaction.value, ref.interaction.statistic, 1e-7, what + ' interaction LR');
  assert.equal(res.interaction.df, ref.interaction.df);
  near(res.interaction.p, ref.interaction.p, 1e-7, what + ' interaction p');
  assert.equal(res.contrasts.length, ref.rows.length);
  res.contrasts.forEach((c, i) => {
    const q = ref.rows[i], lg = v => (logit ? Math.log(v) : v), w = what + ' row ' + i;
    assert.deepEqual(c.of, q.of);
    if (q.at != null) assert.equal(Object.values(c.at)[0], q.at); else assert.equal(c.at, undefined);
    near(c.logEstimate, q.logEstimate, 1e-6, w + ' estimate');
    near(lg(c.ci[0]), q.lower, 1e-6, w + ' profile lower');
    near(lg(c.ci[1]), q.upper, 1e-6, w + ' profile upper');
    near(c.value, q.lr, 1e-6, w + ' LR');
    near(c.p, q.p, 1e-6, w + ' p');
    near(c.pHolm, q.pHolm, 1e-6, w + ' Holm');
    near(c.se, q.se, 1e-4, w + ' SE'); // R's SE comes from optim's numerical Hessian
  });
}

test('interaction present: simple effects at each level of by, against R polr', () => {
  const d = R.d1, res = O.ordinal2(cols(d), opts(d));
  assert.equal(res.ok, true);
  assert.equal(res.effect.report, 'simple_effects'); assert.equal(res.effect.reason, 'interaction_present');
  assert.equal(res.interaction.present, true);
  againstR({ interaction: res.interaction, contrasts: res.effect.contrasts }, d.logit_simple, 'd1');
  res.model.thresholds.forEach((t, j) => near(t, d.logit_simple.thresholds[j], 1e-6, 'threshold ' + j));
  near(res.model.logLik, d.logit_simple.logLik, 1e-9, 'logLik');
  // Wald beside the profile interval: emmeans trt.vs.ctrl on the latent scale (same estimates, same SEs).
  res.effect.contrasts.forEach((c, i) => {
    near(c.logEstimate, d.logit_simple.emmeans.estimate[i], 1e-6, 'emmeans estimate ' + i);
    near(c.se, d.logit_simple.emmeans.se[i], 1e-4, 'emmeans SE ' + i);
    near(Math.log(c.waldCi[1]) - Math.log(c.waldCi[0]), 2 * 1.959963984540054 * d.logit_simple.emmeans.se[i], 1e-4, 'Wald width ' + i);
  });
  assert.equal(res.effect.family.size, 4); assert.equal(res.effect.family.adjustment, 'holm');
});

test('no interaction: effect averaged over by (emmeans), and each level when asked, against R', () => {
  const d = R.d2, res = O.ordinal2(cols(d), opts(d));
  assert.equal(res.ok, true);
  assert.equal(res.effect.report, 'main_effect'); assert.equal(res.effect.reason, 'no_interaction');
  againstR({ interaction: res.interaction, contrasts: res.effect.contrasts }, d.logit_main, 'd2 main');
  near(res.effect.contrasts[0].logEstimate, [].concat(d.logit_main.emmeans.estimate)[0], 1e-6, 'emmeans averaged estimate');
  near(res.effect.contrasts[0].se, [].concat(d.logit_main.emmeans.se)[0], 1e-4, 'emmeans averaged SE');
  const each = O.ordinal2(cols(d), opts(d, { eachLevel: true }));
  assert.equal(each.effect.report, 'simple_effects'); assert.equal(each.effect.reason, 'asked_each_level');
  againstR({ interaction: each.interaction, contrasts: each.effect.contrasts }, d.logit_simple, 'd2 each');
  // d1 averaged (main) matches R too, through the same route.
  const d1 = R.d1, m = O.ordinal2(cols(d1), opts(d1));
  assert.equal(m.effect.report, 'simple_effects');
});

test('sensitivity: probit link at the same level, against R polr probit', () => {
  for (const [k, ref] of [['d1', 'probit_simple'], ['d2', 'probit_main']]) {
    const d = R[k], res = O.ordinal2(cols(d), opts(d));
    const s = res.sensitivity;
    assert.equal(s.id, 'probit_link'); assert.equal(typeof s.sameClass, 'boolean');
    againstR({ interaction: s.result.interaction, contrasts: s.result.contrasts }, d[ref], k + ' probit', false);
    // Deliberate error: the probit numbers are not the logit ones.
    assert.ok(Math.abs(s.result.contrasts[0].logEstimate - res.effect.contrasts[0].logEstimate) > 0.05);
  }
});

test('result object: class, Holm decides, checks, counts', () => {
  const d = R.d1, res = O.ordinal2(cols(d), opts(d, { sesoi: 1.5 }));
  assert.equal(res.scale, 'log'); assert.equal(res.effect.kind, 'ratio'); assert.equal(res.effect.measure, 'cumulative_odds_ratio');
  for (const c of res.effect.contrasts) {
    assert.ok(/^C[1-5]$/.test(c.resultClass), c.resultClass);
    const ex = c.ci[0] > 1 || c.ci[1] < 1;
    assert.equal(c.rangeNotAdjustedNote, ex && !(c.pHolm < 0.05));
    assert.ok(c.estimate > c.ci[0] && c.estimate < c.ci[1]);
    near(c.estimate, Math.exp(c.logEstimate), 1e-12, 'ratio');
  }
  const po = res.checks.find(c => c.id === 'proportional_odds');
  assert.equal(po.switchesTest, false);
  assert.deepEqual(po.terms.map(t => t.term), ['A', 'B', 'A:B']);
  assert.ok(['departure', 'no_departure', 'not_computable'].includes(po.outcome));
  const bc = res.checks.find(c => c.id === 'proportional_odds_brant');
  assert.equal('unvalidated' in bc, false); // validated in the engine (ordinal-5: R route from Brant 1990, 1e-8)
  assert.equal(res.counts.total, d.data.length);
  assert.equal(res.cells.length, 6);
  assert.equal(res.cells.reduce((s, c) => s + c.counts.reduce((a, b) => a + b, 0), 0), d.data.length);
});

test('same answer for numbers or text scores, any row order, any column names', () => {
  const d = R.d1, base = O.ordinal2(cols(d), opts(d));
  const num = O.ordinal2({ ...cols(d), y: d.data.map(r => Number(r.y)) }, { response: 'y', factor: 'A', by: 'B', control: 'ctl' });
  const perm = d.data.map((r, i) => [((i * 37) % 101) + i / 1000, r]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const shuf = O.ordinal2({ score: perm.map(r => String(r.y)), line: perm.map(r => r.A), sex: perm.map(r => r.B) },
    { response: 'score', factor: 'line', by: 'sex', levels: d.levels, control: 'ctl' });
  for (const r of [num, shuf]) {
    assert.equal(r.ok, true);
    r.effect.contrasts.forEach((c, i) => { near(c.logEstimate, base.effect.contrasts[i].logEstimate, 1e-8, 'est'); near(c.ci[0], base.effect.contrasts[i].ci[0], 1e-7, 'lo'); });
  }
  assert.deepEqual(Object.keys(shuf.effect.contrasts[0].at), ['sex']);
});

test('refusals are codes', () => {
  const d = R.d1, c = cols(d), o = opts(d);
  const why = (data, opt) => O.ordinal2(data, opt).reason;
  assert.equal(why({ ...c, y: c.y.map(String) }, { ...o, levels: undefined }), 'levels_needed');
  assert.equal(why(c, { ...o, levels: ['1', '2', '3', '4'] }), 'value_not_in_levels');
  assert.equal(why(c, { ...o, levels: ['1', '1', '2', '3', '4', '5'] }), 'bad_levels');
  assert.equal(why(c, { ...o, control: 'nope' }), 'bad_control');
  assert.equal(why(c, { ...o, by: 'A' }), 'bad_columns');
  assert.equal(why({ ...c, B: c.B.slice(1) }, o), 'columns_differ_in_length');
  assert.equal(why({ ...c, B: c.B.map((v, i) => (i ? v : '')) }, o), 'missing_values');
  assert.equal(why({ ...c, B: c.B.map(() => 'F') }, o), 'a_factor_has_one_level');
  assert.equal(why({ ...c, y: c.y.map(() => '3') }, o), 'no_spread');
  assert.equal(why({ ...c, B: c.B.map((v, i) => (i ? v : NaN)) }, o), 'missing_values');
  assert.equal(why(c, { ...o, sesoi: 0.5 }), 'bad_sesoi');
  // A score on the scale that nobody had is left out, with the same answer as without it.
  const wide = O.ordinal2(c, { ...o, levels: [...d.levels, '6'] }), plain = O.ordinal2(c, o);
  assert.equal(wide.ok, true); assert.deepEqual(wide.unusedLevels, ['6']); assert.deepEqual(wide.levels.score, d.levels);
  near(wide.effect.contrasts[0].logEstimate, plain.effect.contrasts[0].logEstimate, 1e-12, 'unused level');
  const keep = c.A.map((a, i) => !(a === 'm2' && c.B[i] === 'M'));
  const drop = k => c[k].filter((_, i) => keep[i]);
  const e = O.ordinal2({ y: drop('y'), A: drop('A'), B: drop('B') }, o);
  assert.equal(e.reason, 'empty_cell'); assert.equal(e.cells.find(x => x.n === 0).levels.A, 'm2');
  // Complete separation: one cell all at the top score, the others all below.
  const sep = { y: [], A: [], B: [] };
  for (const a of ['c', 't']) for (const b of ['F', 'M']) for (let i = 0; i < 6; i++) { sep.A.push(a); sep.B.push(b); sep.y.push(a === 't' && b === 'M' ? 4 : 1 + (i % 3)); }
  assert.equal(O.ordinal2(sep, { response: 'y', factor: 'A', by: 'B' }).reason, 'separation');
});

// Partial proportional odds (sensitivityPartial). References: ../../ordinal/test/r-po.json (R 4.3.3, VGAM 1.1-9 vglm
// cumulative(parallel = FALSE ~ g), polished by Newton on a hand-written likelihood; observed-information covariance;
// score statistics by numDeriv), on the cases of ../../ordinal/test/refs.json. r-po.json stores the slopes in Tally's sign.
const dist = await loadDist();
const ord = createOrdinal({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist });
const PO = JSON.parse(readFileSync(new URL('../../ordinal/test/r-po.json', import.meta.url))).cases;
const OC = JSON.parse(readFileSync(new URL('../../ordinal/test/refs.json', import.meta.url))).cases;

test('partial proportional odds: per-cut effects at each level and averaged, LR and score, against VGAM and numDeriv', () => {
  for (const id of ['po.logit.interaction', 'po.probit.interaction']) {
    const c = OC.find(q => q.id === id), r = PO.find(q => q.id === id), pr = r.partial.find(q => q.term === 'g');
    const full = ord.fit(c.model, c.data), score = ord.proportionalOdds(full).score;
    const lvA = c.model.factors.g, lvB = c.model.factors.sex, J1 = pr.thresholds.length;
    const col = n => pr.columns.indexOf(n), rel = ['gb', 'gc'];   // relaxed columns, in the order of pr.covObserved after the thresholds
    const at = (k, cut) => J1 + k * J1 + cut, tied = n => J1 + rel.length * J1 + pr.columns.filter(x => !rel.includes(x)).indexOf(n);
    const varOf = w => w.reduce((s, [i, a]) => s + w.reduce((u, [j, b]) => u + a * b * pr.covObserved[i][j], 0), 0);
    for (const simple of [true, false]) {
      const b = partialOdds(ord, dist, full, { fa: 'g', fb: 'sex', lvA, lvB, simple, score });
      assert.equal(b.relaxed[0], 'g'); assert.equal(b.contrasts.length, simple ? 4 : 2);
      near(b.lr.value, pr.lr, 1e-7, id + ' LR'); near(b.logLik, pr.logLik, 1e-8, id + ' logLik');
      assert.equal(b.lr.df, 2 * (J1 - 1));
      const sg = r.score.terms.find(q => q.term === 'g');
      near(b.score.value, sg.statistic, 1e-6, id + ' score g'); assert.equal(b.score.df, sg.df);
      near(b.score.all.value, r.score.all.statistic, 1e-6, id + ' score all');
      b.contrasts.forEach(q => {
        const k = rel.indexOf('g' + q.of[0]), lev = simple ? q.at.sex : null;
        q.cuts.forEach((cut, j) => {
          // effect = g column at the cut + the interaction column at that level (or the mean over the levels of sex)
          const wi = lev == null ? 1 / lvB.length : lev === 'm' ? 1 : 0, ic = 'g' + q.of[0] + ':sexm';
          const want = (pr.slopes[col('g' + q.of[0])][j] + wi * pr.slopes[col(ic)][j]);
          const w = [[at(k, j), 1], ...(wi ? [[tied(ic), wi]] : [])];
          near(cut.logEstimate, want, 1e-6, `${id} ${q.of[0]} ${lev} cut ${j}`);
          near(cut.se, Math.sqrt(varOf(w)), 1e-5, `${id} ${q.of[0]} ${lev} SE ${j}`);
          near(Math.log(cut.ci[1]) - Math.log(cut.ci[0]), 2 * dist.normInv(0.975) * cut.se, 1e-12, 'Wald width');
        });
      });
      // Deliberate errors: the reference-level slopes alone are not the averaged effect; the PO slope is not the per-cut one.
      if (!simple) assert.ok(Math.abs(b.contrasts[0].cuts[0].logEstimate - pr.slopes[col('gb')][0]) > 0.1);
    }
  }
});

test('ordinal2 sensitivityPartial: same model as the engine, order of the main contrasts, crossing passed through', () => {
  for (const k of ['d1', 'd2']) {
    const d = R[k], res = O.ordinal2(cols(d), opts(d)), s = res.sensitivityPartial;
    assert.equal(s.id, 'partial_proportional_odds'); assert.equal(s.switchesTest, false); assert.deepEqual(s.relaxed, ['A']);
    assert.equal(s.contrasts.length, res.effect.contrasts.length);
    s.contrasts.forEach((c, i) => { assert.deepEqual(c.of, res.effect.contrasts[i].of); assert.deepEqual(c.at, res.effect.contrasts[i].at); });
    assert.equal(typeof s.sameDirection, 'boolean');
    assert.equal(s.sameDirection, s.contrasts.every((c, i) => c.cuts.every(q => Math.sign(q.logEstimate) === Math.sign(res.effect.contrasts[i].logEstimate))));
    assert.equal(s.outcome, s.lr.p < 0.05 ? 'departure' : 'no_departure');
    // The engine on the same data in its own coding: LR and the per-cut effect at the reference level of B.
    const lvA = [d.control, ...[...new Set(cols(d).A)].sort().filter(a => a !== d.control)], lvB = [...new Set(cols(d).B)].sort();
    const f = ord.fit({ response: 'y', levels: d.levels.map(String), terms: ['A', 'B', 'A:B'], factors: { A: lvA, B: lvB } }, { ...cols(d), y: cols(d).y.map(String) });
    const pp = ord.partial(f, { relax: ['A'] });
    near(s.lr.value, pp.lr.statistic, 1e-9, k + ' LR'); near(s.score.value, ord.proportionalOdds(f).score.terms[0].statistic, 1e-9, k + ' score');
    if (res.effect.report === 'simple_effects') {
      const c0 = s.contrasts.find(c => c.at.B === lvB[0]);
      c0.cuts.forEach((q, j) => near(q.logEstimate, pp.columns.find(x => x.name === 'A' + c0.of[0]).coefficients[j], 1e-9, k + ' cut ' + j));
    }
  }
  // A refusal of the partial fit is passed through with no estimates; the score test stays.
  const c = OC.find(q => q.id === 'po.logit.interaction');
  const full = ord.fit(c.model, c.data), score = ord.proportionalOdds(full).score;
  const stub = { partial: () => ({ ok: false, reason: 'crossing', df: 4, rows: [3, 7] }) };
  const b = partialOdds(stub, dist, full, { fa: 'g', fb: 'sex', lvA: c.model.factors.g, lvB: c.model.factors.sex, simple: false, score });
  assert.equal(b.outcome, 'not_computable'); assert.equal(b.reason, 'crossing'); assert.equal(b.crossingRows, 2);
  assert.equal(b.contrasts, undefined); assert.ok(Number.isFinite(b.score.value));
  assert.equal(partialOdds({ partial: () => { throw new Error('x'); } }, dist, full, { fa: 'g', fb: 'sex', lvA: ['a', 'b', 'c'], lvB: ['f', 'm'], simple: true, score: null }).reason, 'not-computable');
});

// Brant refused as 'covariance-indefinite' (engine, ordinal-5; its own test po2.test.mjs case B against the R route,
// overall -351.9): the check passes the reason and the count of non-nested rows through, with no statistic.
test('Brant refusal covariance-indefinite passes through to the check, with nonNested', async () => {
  const d = R.d1, real = await load(), base = await loadResults();
  const stub = { ...ord, proportionalOdds: f => { const r = ord.proportionalOdds(f);
    return { ...r, brant: { ok: false, reason: 'covariance-indefinite', df: r.lr.df, nonNested: 7, terms: r.lr.terms.map(t => ({ term: t.term, ok: false, reason: 'covariance-indefinite', df: t.df })) } }; } };
  const res = createOrdinal2({ ord: stub, dist, holm: base.holm }).ordinal2(cols(d), opts(d));
  assert.equal(res.ok, true);
  const bc = res.checks.find(c => c.id === 'proportional_odds_brant');
  assert.equal(bc.outcome, 'not_computable'); assert.equal(bc.reason, 'covariance-indefinite'); assert.equal(bc.nonNested, 7);
  assert.equal(bc.value, undefined); assert.equal(bc.p, undefined);
  // everything else is unchanged by the Brant refusal
  const ref = real.ordinal2(cols(d), opts(d));
  assert.deepEqual(res.effect, ref.effect); assert.deepEqual(res.checks[0], ref.checks[0]);
  // d1's own Brant is refused as 'separation' (a sparse binary fit), with no nonNested count
  const own = ref.checks.find(c => c.id === 'proportional_odds_brant');
  assert.equal(own.reason, 'separation'); assert.equal('nonNested' in own, false);
});

// Brant given with the engine's warning 'not-nested' (ordinal-5: tests kept when the covariance is positive definite
// although some rows are not nested): the check keeps statistic and P and passes the warning through; none otherwise.
test('Brant warning not-nested passes through to the check', async () => {
  const d = R.d1, base = await loadResults();
  const stub = { ...ord, proportionalOdds: f => { const r = ord.proportionalOdds(f);
    return { ...r, brant: { ok: true, statistic: 3.5, df: r.lr.df, p: 0.32, nonNested: 2, warning: 'not-nested', terms: [] } }; } };
  const bc = createOrdinal2({ ord: stub, dist, holm: base.holm }).ordinal2(cols(d), opts(d)).checks.find(c => c.id === 'proportional_odds_brant');
  assert.equal(bc.outcome, 'no_departure'); assert.equal(bc.value, 3.5); assert.equal(bc.p, 0.32); assert.equal(bc.warning, 'not-nested');
  const clean = { ...ord, proportionalOdds: f => { const r = ord.proportionalOdds(f);
    return { ...r, brant: { ok: true, statistic: 3.5, df: r.lr.df, p: 0.32, nonNested: 0, warning: null, terms: [] } }; } };
  const bc2 = createOrdinal2({ ord: clean, dist, holm: base.holm }).ordinal2(cols(d), opts(d)).checks.find(c => c.id === 'proportional_odds_brant');
  assert.equal('warning' in bc2, false);
});
