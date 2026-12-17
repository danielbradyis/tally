// results/geeslope.mjs against R 4.3.3: gee::gee 4.13-26 (fit, alpha, dispersion), geesmv::GEE.var.md 1.3
// (Mancl-DeRouen variances), a base-R Mancl-DeRouen covariance written from the paper (slopes, joint test),
// geepack::geeglm 1.3.10 (coefficients and robust SE with its own alpha held fixed). Numbers in
// refs-geeslope.json, made by make_refs_geeslope.R on invented data. Run: npm test (from tally/engine/results).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../geeslope.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../../gee/gee.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-geeslope.json', import.meta.url)));
const S = await load();
const gee = createGee({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist: await loadDist() });
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const arr = v => [].concat(v);                    // R's JSON writes a length-one vector as a number
const OPT = { response: 'y', group: 'g', time: 't', subject: 's' };
const colsOf = d => ({ y: d.y, g: d.group, t: d.time, s: d.subject });
const outOf = c => (c.family === 'binomial' ? 'binary' : 'count');

for (const c of REF.cases) {
  const k = c.levels.length, it = c.names.map((n, i) => (n.endsWith(':time') ? i : -1)).filter(i => i >= 0);
  test(`${c.id}: group x time ratio, MD interval and P against gee::gee + geesmv`, () => {
    const r = S.geeslope(colsOf(c.data), { outcome: outOf(c), ...OPT, control: 'control' });
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.model.names, c.names);
    c.gee.coefficients.forEach((b, i) => near(r.model.coefficients[i], b, 1e-8, `coefficient ${i}`));
    near(r.model.alpha, c.gee.alpha, 1e-7, 'alpha'); near(r.model.dispersion, c.gee.dispersion, 1e-7, 'dispersion');
    assert.equal(r.model.df, c.geesmv.df); assert.equal(r.model.subjects, new Set(c.data.subject).size);
    const I = c.geesmv.interaction, pairs = k === 2 ? [{ ...r.effect, p: r.test.p, df: r.test.df }] : r.effect.pairs;
    assert.equal(r.effect.measure, c.family === 'binomial' ? 'odds_ratio_per_unit_time_ratio' : 'rate_ratio_per_unit_time_ratio');
    assert.equal(r.effect.method, 'gee_exchangeable_md');
    pairs.forEach((q, j) => {
      near(Math.log(q.estimate), c.gee.coefficients[it[j]], 1e-8, `log ratio ${j}`);
      near(q.se, arr(I.se)[j], 1e-7, `MD se (geesmv) ${j}`); near(q.se, c.mdBaseR.se[it[j]], 1e-8, `MD se (base R) ${j}`);
      near(Math.log(q.ci[0]), arr(I.lower)[j], 1e-7, `lower ${j}`); near(Math.log(q.ci[1]), arr(I.upper)[j], 1e-7, `upper ${j}`);
      near(q.p, arr(I.p)[j], 1e-6, `P ${j}`);
    });
    // Per-group odds (rate) ratio per unit time: control = time; group j = time + group_j:time.
    r.groups.forEach((g, j) => { const s = c.geesmv.slopes[j];
      near(Math.log(g.perUnitTime.estimate), s.logEstimate, 1e-8, `slope ${j}`); near(g.perUnitTime.se, s.se, 1e-7, `slope se ${j}`);
      near(Math.log(g.perUnitTime.ci[0]), s.lower, 1e-7, `slope lower ${j}`); near(Math.log(g.perUnitTime.ci[1]), s.upper, 1e-7, `slope upper ${j}`);
      near(g.perUnitTime.p, s.p, 1e-6, `slope P ${j}`); assert.equal(g.perUnitTime.role, 'information'); });
    if (k > 2) {
      near(r.test.value, c.geesmv.wald.F, 1e-6, 'Wald F'); assert.deepEqual(r.test.df, [c.geesmv.wald.df1, c.geesmv.wald.df2]);
      near(r.test.p, c.geesmv.wald.p, 1e-6, 'Wald P'); assert.equal(r.test.role, 'information');
      const ps = arr(I.p), m = ps.length, ord = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]); let run = 0; const h = [];
      ord.forEach(([p, i], q) => { run = Math.max(run, Math.min(1, (m - q) * p)); h[i] = run; });
      pairs.forEach((q, j) => near(q.pHolm, h[j], 1e-6, `Holm ${j}`));
      const own = pairs.map(q => q.p), o2 = own.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]); let r2 = 0;   // Holm exact on the wrapper's own P
      o2.forEach(([p, i], q) => { r2 = Math.max(r2, Math.min(1, (own.length - q) * p)); near(pairs[i].pHolm, r2, 1e-14, `Holm exact ${i}`); });
      assert.equal(r.resultClass, undefined);
    } else assert.ok(typeof r.resultClass === 'string');
    assert.equal(r.sensitivity.id, 'independence_working_correlation'); assert.ok(r.sensitivity.result);
    assert.equal(r.validated, 'reference');
    if (new Set(c.data.subject).size < 10) assert.ok(r.checks.some(x => x.id === 'few_subjects'));
    assert.equal(r.checks.some(x => x.id === 'few_df'), r.model.df < 5);
  });
  test(`${c.id}: engine with geeglm's alpha held fixed gives geeglm's coefficients and robust SE`, () => {
    const f = gee.fit({ response: 'y', terms: ['group', 'time', 'group:time'], factors: { group: c.levels }, family: c.family,
      cluster: 's', correlation: 'exchangeable', alpha: c.geepack.alpha }, { y: c.data.y, group: c.data.group, time: c.data.time, s: c.data.subject });
    assert.ok(f.ok, f.reason);
    c.geepack.coefficients.forEach((b, i) => near(f.coefficients[i], b, 1e-6, `geeglm coefficient ${i}`));
    c.geepack.robustSE.forEach((s, i) => near(Math.sqrt(f.covLZ[i][i]), s, 1e-5, `geeglm robust se ${i}`));
  });
}

const base = REF.cases[0], bin = { outcome: 'binary', ...OPT };
const cut = (d, keep) => { const i = d.y.map((_, j) => j).filter(keep); return { y: i.map(j => d.y[j]), g: i.map(j => d.group[j]), t: i.map(j => d.time[j]), s: i.map(j => d.subject[j]) }; };

test('control chosen by name: the other way round gives the reciprocal ratio and the same P', () => {
  const a = S.geeslope(colsOf(base.data), { ...bin, control: 'control' }), b = S.geeslope(colsOf(base.data), { ...bin, control: 'treated' });
  near(b.effect.estimate, 1 / a.effect.estimate, 1e-8, 'reciprocal'); near(b.test.p, a.test.p, 1e-8, 'same P');
  assert.equal(b.groups[0].name, 'treated');
  assert.equal(S.geeslope(colsOf(base.data), { ...bin, control: 'nobody' }).reason, 'control_not_found');
  assert.equal(S.geeslope(colsOf(base.data), { ...bin, levels: ['control', 'treated'], control: 'treated' }).reason, 'control_not_first_level');
});

test('refusals: codes and C7, never an estimate', () => {
  const d = colsOf(base.data), subs = [...new Set(base.data.subject)];
  const few = cut(base.data, j => [subs[0], subs[1], subs[10], subs[11]].includes(base.data.subject[j]));
  const r1 = S.geeslope(few, bin); assert.equal(r1.reason, 'fewer_than_5_subjects'); assert.equal(r1.resultClass, 'C7'); assert.equal(r1.effect, undefined);
  const two = { ...d, s: d.s.map((s, j) => (j === 0 ? d.s[d.s.length - 1] : s)) };   // first row moved to a treated subject
  assert.equal(S.geeslope(two, bin).reason, 'subject_in_two_groups');
  const flat = { ...d, t: d.t.map((t, j) => (d.g[j] === 'treated' ? 2 : t)) };
  const r3 = S.geeslope(flat, bin); assert.equal(r3.reason, 'time_has_no_variation'); assert.deepEqual(r3.groups, [1]);
  const sep = { ...d, y: d.y.map((v, j) => (d.g[j] === 'control' ? 0 : v)) };
  const r4 = S.geeslope(sep, bin); assert.equal(r4.reason, 'separation'); assert.equal(r4.resultClass, 'C7');
  assert.equal(S.geeslope({ ...d, y: d.y.map((v, j) => (d.g[j] === 'control' ? 0 : v + 1)) }, { ...bin, outcome: 'count' }).reason, 'outcome_constant_in_a_group');
  // Three groups on 6 subjects: G - p = 0.
  const six = cut(base.data, j => subs.slice(0, 2).concat(subs.slice(10, 14)).includes(base.data.subject[j]));
  six.g = six.g.map((g, j) => (g === 'treated' && [subs[12], subs[13]].includes(six.s[j]) ? 'third' : g));
  assert.equal(S.geeslope(six, bin).reason, 'too_few_subjects_for_groups');
  for (const r of [r3, r4, S.geeslope(two, bin), S.geeslope(six, bin)]) assert.ok(!r.ok && r.effect === undefined && r.test === undefined && r.groups?.[0]?.perUnitTime === undefined);
  assert.equal(S.geeslope(d, { ...OPT, outcome: 'score' }).reason, 'bad_outcome');
  assert.equal(S.geeslope({ ...d, y: d.y.map(v => v * 2) }, bin).reason, 'binary_needs_0_or_1');
  assert.equal(S.geeslope({ ...d, y: d.y.map(v => -v) }, { ...bin, outcome: 'count' }).reason, 'count_needs_whole_numbers');
  assert.equal(S.geeslope({ ...d, t: d.t.map((t, j) => (j ? t : 'a')) }, bin).reason, 'times_not_numbers');
  assert.equal(S.geeslope({ ...d, s: d.s.map((s, j) => (j ? s : '')) }, bin).reason, 'missing_subject');
  assert.equal(S.geeslope(d, { ...bin, subject: 'y' }).reason, 'bad_columns');
  assert.equal(S.geeslope({ ...d, y: d.y.slice(1) }, bin).reason, 'columns_differ_in_length');
  assert.equal(S.geeslope(d, { ...bin, theta: 2 }).reason, 'bad_theta');
  assert.equal(S.geeslope({ ...d, g: d.g.map(() => 'control') }, bin).reason, 'wrong_number_of_groups');
});

test('counts with a fixed theta: negative binomial, marked selfOnly', () => {
  const c = REF.cases[1], r = S.geeslope(colsOf(c.data), { outcome: 'count', ...OPT, theta: 5 });
  assert.ok(r.ok, r.reason); assert.equal(r.family, 'negativeBinomial'); assert.equal(r.validated, 'selfOnly');
  assert.deepEqual(r.unvalidatedBecause, ['negative-binomial']); assert.ok(!r.checks.some(x => x.id === 'overdispersion'));
});
