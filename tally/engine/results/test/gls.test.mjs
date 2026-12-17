// gls.mjs (twowayvar, logtwowayvar) against R: nlme 3.1.164 gls(weights = varIdent(form = ~1 | sex), REML),
// anova(type = 'marginal'), emmeans 1.10.0 (mode = 'satterthwaite', joint_tests), mvtnorm (Dunnett). The exact
// Satterthwaite df come from an independent R implementation of -2 REML with Richardson derivatives (numDeriv), since
// emmeans' df use nlme's finite-difference apVar (about 1e-4 off); emmeans' own df are checked to 1e-3.
// Refs: test/make_refs_gls.R -> refs-gls.json (three seeded fly-style sets: A balanced, B unbalanced, C unbalanced with a block).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../gls.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-gls.json', import.meta.url)));
const G = await load();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearP = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${what}: ${got} vs ${want}`);   // P values: relative
const input = s => ({ y: s.data.y, line: s.data.line, sex: s.data.sex, ...(s.block ? { vial: s.data.vial } : {}) });
const opts = (s, log) => ({ response: 'y', factor: 'line', by: 'sex', ...(s.block ? { block: 'vial' } : {}), control: 'ctrl', log });

for (const k of ['A', 'B', 'C']) for (const sc of ['raw', 'log']) {
  test(`set ${k}, ${sc}: spreads, Type III, contrasts and Dunnett as R at 1e-6`, () => {
    const s = R[k], ref = s[sc], log = sc === 'log', back = v => (log ? Math.log(v) : v);
    const r = G.twoWayVar(input(s), { ...opts(s, log), eachLevel: true });
    assert.equal(r.ok, true, r.reason); assert.equal(r.fallback, null); assert.equal(r.scale, sc);
    ref.sigma.forEach((v, i) => near(r.spread.sd[['F', 'M'][i]], v, 1e-6, 'sd'));
    ref.sigmaNlme.forEach((v, i) => near(r.spread.sd[['F', 'M'][i]], v, 1e-5, 'sd vs nlme'));
    near(r.model.minus2RemlNoConstant, ref.m2reml, 1e-8, '-2 REML');
    near(r.spread.lr.statistic, ref.lrVar.stat, 1e-6, 'LR of equal spreads'); nearP(r.spread.lr.p, ref.lrVar.p, 1e-6, 'LR p');
    assert.equal(r.test.rows.length, ref.type3.length);
    for (const t of ref.type3) {
      const x = r.test.rows.find(z => z.term === t.term);
      assert.ok(x, t.term); assert.equal(x.df, t.numDF);
      near(x.F, t.F, 1e-6, t.term + ' F'); near(x.F, t.Fnlme, 1e-6, t.term + ' F vs anova.gls');
      near(x.ddf, t.ddf, 1e-6, t.term + ' ddf'); nearP(x.p, t.p, 1e-6, t.term + ' p');
      near(x.ddf, t.ddfEmmeans, 1e-3, t.term + ' ddf vs joint_tests'); near(x.p, t.pEmmeans, 1e-3, t.term + ' p vs joint_tests');
      assert.equal(x.ddfResidual, t.denDFnlme); nearP(x.pResidual, t.pNlme, 1e-5, t.term + ' p vs anova.gls (nlme stops about 1e-7 short of the optimum)');
    }
    assert.equal(r.effect.report, 'simple_effects');
    ref.simple.estimate.forEach((e, i) => {
      const c = r.effect.contrasts[i];
      assert.equal(c.at.sex, ref.simple.sex[i]); assert.equal(c.of[0], ref.simple.contrast[i].split(' - ')[0]);
      near(back(c.estimate), e, 1e-6, 'estimate'); near(c.se, ref.simple.se[i], 1e-6, 'se'); near(c.df, ref.simple.df[i], 1e-6, 'df');
      near(c.df, ref.simple.dfEmmeans[i], 1e-3, 'df vs emmeans'); near(c.se, ref.simple.seEmmeans[i], 1e-6, 'se vs emmeans');
      near(c.t, ref.simple.t[i], 1e-6, 't'); nearP(c.p, ref.simple.p[i], 1e-6, 'p');
      near(back(c.ci[0]), ref.simple.lower[i], 1e-6, 'lower'); near(back(c.ci[1]), ref.simple.upper[i], 1e-6, 'upper');
      if (ref.dunnett) { near(c.pDunnett, ref.dunnett[i], 1e-6, 'Dunnett p'); assert.equal(c.dunnettMethod, 'quadrature'); assert.equal(c.unvalidated, undefined); }
      else assert.deepEqual(c.unvalidated, ['pDunnett', 'simultaneousCi']);
      assert.ok(c.simultaneousCi[0] <= c.ci[0] && c.simultaneousCi[1] >= c.ci[1]);
    });
    const m = G.twoWayVar(input(s), opts(s, log));
    if (m.effect.report === 'main_effect') ref.main.estimate.forEach((e, i) => {
      const c = m.effect.contrasts[i];
      near(back(c.estimate), e, 1e-6, 'main estimate'); near(c.se, ref.main.se[i], 1e-6, 'main se'); near(c.df, ref.main.df[i], 1e-6, 'main df');
      nearP(c.p, ref.main.p[i], 1e-6, 'main p'); near(back(c.ci[0]), ref.main.lower[i], 1e-6, 'main lower');
    });
    assert.equal(m.effect.report === 'simple_effects', m.interaction.p < 0.05);
  });
}

test('rule each: intersection-union lines, Holm across the levels of by; sensitivity is the equal-spread twoWay', () => {
  const s = R.B, r = G.twoWayVar(input(s), { ...opts(s, false), line: 'lineA', controls: ['ctrl', 'lineB'], rule: 'each', eachLevel: true });
  assert.equal(r.effect.lines.length, 2);
  for (const l of r.effect.lines) { const g = r.effect.contrasts.filter(c => c.at.sex === l.at.sex); assert.equal(l.p, Math.max(...g.map(c => c.p))); }
  assert.equal(r.sensitivity.id, 'equal_spread'); assert.equal(typeof r.sensitivity.sameClass, 'boolean');
  assert.equal(r.sensitivity.result.effect.contrasts.length, r.effect.contrasts.length);
  // Set B: the males' spread is three times the females'; one spread for all hides both female differences.
  const e = G.twoWayVar(input(s), { ...opts(s, false), eachLevel: true });
  assert.equal(e.sensitivity.sameClass, false);
  assert.equal(e.checks.find(c => c.id === 'spread_by_level').switchesTest, false);
});

test('the units of y change nothing but the scale of estimates, SEs and SDs (1e-9 to 1e9)', () => {
  const s = R.A, base = G.twoWayVar(input(s), { ...opts(s, false), eachLevel: true });
  for (const m of [1e-9, 1e-6, 1e-3, 1e3, 1e6, 1e9]) {
    const r = G.twoWayVar({ ...input(s), y: s.data.y.map(v => v * m) }, { ...opts(s, false), eachLevel: true });
    assert.equal(r.analysis, 'two_way_var', String(m)); assert.equal(r.fallback, null);
    r.effect.contrasts.forEach((c, i) => { const b = base.effect.contrasts[i]; near(c.t, b.t, 1e-8, 't'); near(c.df, b.df, 1e-8, 'df'); near(c.estimate / m, b.estimate, 1e-8, 'estimate'); near(c.se / m, b.se, 1e-8, 'se'); });
    near(r.spread.sd.F / m, base.spread.sd.F, 1e-8, 'sd'); near(r.spread.lr.statistic, base.spread.lr.statistic, 1e-8, 'LR');
    r.test.rows.forEach((t, i) => { near(t.F, base.test.rows[i].F, 1e-8, 'F'); near(t.ddf, base.test.rows[i].ddf, 1e-8, 'ddf'); });
  }
  // Line effects 1e6 times the residual SD: the same contrasts' SEs and df as without them.
  const big = G.twoWayVar({ ...input(s), y: s.data.y.map((v, i) => v + 1e6 * ['ctrl', 'lineA', 'lineB'].indexOf(s.data.line[i])) }, { ...opts(s, false), eachLevel: true });
  assert.equal(big.fallback, null);
  big.effect.contrasts.forEach((c, i) => { near(c.se, base.effect.contrasts[i].se, 1e-6, 'se, large effects'); near(c.df, base.effect.contrasts[i].df, 1e-6, 'df, large effects'); });
});

test('fallback to twoWay only when the model cannot be fitted; refusals', () => {
  const s = R.A, d = input(s), keep = d.y.map((_, i) => i).filter(i => d.sex[i] === 'F' || (d.line[i] === 'ctrl' ? d.sex[i] === 'M' && i % 8 < 2 : d.sex[i] === 'M' && i % 8 < 1));
  const small = { y: keep.map(i => d.y[i]), line: keep.map(i => d.line[i]), sex: keep.map(i => d.sex[i]) };   // males: 4 units in 3 cells
  const f = G.twoWayVar(small, opts(s, false));
  assert.equal(f.ok, true); assert.equal(f.analysis, 'two_way'); assert.deepEqual(f.fallback, { from: 'two_way_var', to: 'two_way', reason: 'too_few_units_in_a_level' });
  const flat = d.y.map((v, i) => (d.sex[i] === 'F' ? { ctrl: 50, lineA: 54, lineB: 47 }[d.line[i]] : v));   // no spread among the females
  assert.equal(G.twoWayVar({ ...d, y: flat }, opts(s, false)).fallback.reason, 'no_spread');
  assert.equal(G.twoWayVar({ ...d, y: d.y.map(v => -v) }, opts(s, true)).reason, 'log_needs_positive_values');
  assert.equal(G.twoWayVar(d, { ...opts(s, false), control: 'none' }).reason, 'bad_control');
  assert.equal(G.twoWayVar(d, { response: 'y', factor: 'line', by: 'line' }).reason, 'bad_columns');
  assert.equal(G.twoWayVar({ ...d, sex: d.sex.map(() => 'F') }, opts(s, false)).reason, 'a_factor_has_one_level');
  assert.equal(G.twoWayVar({ ...d, y: d.y.map((v, i) => (i ? v : NaN)) }, opts(s, false)).reason, 'values_not_numbers');
  const noCtrlM = d.y.map((_, i) => i).filter(i => !(d.line[i] === 'ctrl' && d.sex[i] === 'M'));
  assert.equal(G.twoWayVar({ y: noCtrlM.map(i => d.y[i]), line: noCtrlM.map(i => d.line[i]), sex: noCtrlM.map(i => d.sex[i]) }, opts(s, false)).reason, 'empty_cell');
});
