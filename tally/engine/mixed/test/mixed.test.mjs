// Linear mixed model against reference numbers (numbers only, no code taken): the stored cases of
// tally/docs/research/2026-11-16 R reference values (refs-mixed.json, refs-2.json: NumPy from the
// papers, each checked against R lme4, lmerTest, pbkrtest) and r-refs.json (make-r-refs.R: R 4.3.3,
// lme4 1.1-35.1, lmerTest 3.1-3, pbkrtest 0.5.2, plus a dense-matrix profile coded in R).
// Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';

const here = p => new URL(p, import.meta.url);
const refDir = '../../../docs/research/2026-11-16 R reference values/';
const stored = new Map(['refs-mixed.json', 'refs-2.json'].flatMap(f => JSON.parse(readFileSync(here(refDir + f), 'utf8')).cases).map(c => [c.id, c]));
const R = JSON.parse(readFileSync(here('r-refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const mixed = createMixed({ la, dist });

// Collects misses; fails once with all of them.
function checker(label) {
  const out = []; let count = 0;
  const near = (name, got, want, rel, abs = 1e-12) => { count++; if (!(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want))) out.push(`${label} ${name}: got ${got}, expected ${want} (rel ${rel})`); };
  return { near, done: () => { assert.deepEqual(out, []); return count; } };
}
const row = (p, j) => { const r = new Array(p).fill(0); r[j] = 1; return r; };
const fitOk = (model, data) => { const f = mixed.fit(model, data); assert.equal(f.ok, true, f.reason); return f; };

test('G2.lmm.kr.1: unbalanced random intercepts, Kenward-Roger and Satterthwaite differ', () => {
  const c = stored.get('G2.lmm.kr.1'), e = c.expect, { rel, relDf } = c.tol, k = checker(c.id);
  const f = fitOk({ response: 'y', terms: ['group', 'time'], random: [{ group: 'subj' }] }, c.args[0]);
  ['b0', 'bGroupB', 'bTime'].forEach((n, j) => k.near(n, f.coefficients[j], e[n], rel));
  ['se0', 'seGroupB', 'seTime'].forEach((n, j) => k.near(n, f.se[j], e[n], rel));
  ['seAdj0', 'seAdjGroupB', 'seAdjTime'].forEach((n, j) => k.near(n, f.seAdj[j], e[n], rel));
  k.near('varSubj', f.varcomp[0].cov[0][0], e.varSubj, rel); k.near('varResid', f.sigma2, e.varResid, rel);
  for (const [term, j] of [['group', 1], ['time', 2]]) for (const [m, df] of [['kr', 'kenward-roger'], ['sat', 'satterthwaite']]) {
    const t = mixed.test(f, [row(3, j)], { df });
    assert.equal(t.method, df); assert.equal(t.fallback, null);
    k.near(`${m}.${term}.F`, t.F, e[`${m}.${term}.F`], rel); k.near(`${m}.${term}.ndf`, t.ndf, 1, 0);
    k.near(`${m}.${term}.ddf`, t.ddf, e[`${m}.${term}.ddf`], Math.min(rel, relDf)); k.near(`${m}.${term}.p`, t.p, e[`${m}.${term}.p`], rel, 0);
  }
  assert.ok(Math.abs(mixed.test(f, [row(3, 1)]).ddf - mixed.test(f, [row(3, 1)], { df: 'satterthwaite' }).ddf) > 0.01, 'the two df methods must differ');
  assert.equal(f.tests[1].method, 'kenward-roger'); // the default
  k.near('row t', f.tests[1].t ** 2, e['kr.group.F'], rel); k.near('row se', f.tests[1].se, e.seAdjGroupB, rel);
  assert.equal(f.singular, false);
  console.log(`  ${c.id}: ${k.done()} values`);
});

test('G2.lmm.kr.singular: a variance at zero is named; Kenward-Roger keeps the containment df', () => {
  const c = stored.get('G2.lmm.kr.singular'), e = c.expect, { rel } = c.tol, k = checker(c.id);
  const f = fitOk({ response: 'y', terms: ['treat'], random: [{ group: 'cage' }] }, c.args[0]);
  assert.equal(f.singular, true); assert.deepEqual(f.varcomp[0].zeroVariance, [true]);
  assert.equal(f.varcomp[0].cov[0][0], 0); assert.equal(f.convergence.startsAgree, true);
  k.near('bTreated', f.coefficients[1], e.bTreated, rel); k.near('varResid', f.sigma2, e.varResid, rel); k.near('se', f.se[1], e.se, rel);
  const kr = mixed.test(f, [row(2, 1)]), st = mixed.test(f, [row(2, 1)], { df: 'satterthwaite' });
  assert.equal(kr.method, 'kenward-roger'); // Tally follows Kenward-Roger at the boundary (decision of 17 November)
  k.near('kr.F', kr.F, e['kr.F'], rel); k.near('kr.ddf', kr.ddf, e['kr.ddf'], rel); k.near('kr.p', kr.p, e['kr.p'], rel, 0);
  k.near('sat.F', st.F, e['sat.F'], rel); k.near('sat.ddf', st.ddf, e['sat.ddf'], rel); k.near('sat.p', st.p, e['sat.p'], rel, 0);
  assert.equal(mixed.containmentDf(f, 0), e['containment.ddf']);
  k.near('containment.p', dist.fSf(kr.F, 1, mixed.containmentDf(f, 0)), e['containment.p'], rel, 0);
  const pr = mixed.profile(f)[0];
  assert.equal(pr.lower, 0); assert.equal(pr.lowerAtZero, true); assert.ok(pr.upper > 0 && Number.isFinite(pr.upper));
  console.log(`  ${c.id}: ${k.done()} values`);
});

test('G1.nested.kr.1 (mixed route) and G1.nested.mixed.kr (balanced)', () => {
  let c = stored.get('G1.nested.kr.1'), e = c.expect, k = checker(c.id), rel = c.tol.rel;
  let f = fitOk({ response: 'y', terms: ['group'], random: [{ group: 'animal' }] }, c.args[0]);
  k.near('mix.diff', f.coefficients[1], e['mix.diff'], rel); k.near('mix.varAnimal', f.varcomp[0].cov[0][0], e['mix.varAnimal'], rel);
  k.near('mix.varResid', f.sigma2, e['mix.varResid'], rel); k.near('mix.se', f.se[1], e['mix.se'], rel); k.near('mix.seAdj', f.seAdj[1], e['mix.seAdj'], rel);
  let kr = mixed.test(f, [row(2, 1)]), st = mixed.test(f, [row(2, 1)], { df: 'satterthwaite' });
  k.near('kr.F', kr.F, e['kr.F'], rel); k.near('kr.ddf', kr.ddf, e['kr.ddf'], rel); k.near('kr.p', kr.p, e['kr.p'], rel, 0);
  k.near('sat.t', Math.sqrt(st.F), e['sat.t'], rel); k.near('sat.ddf', st.ddf, e['sat.ddf'], rel); k.near('sat.p', st.p, e['sat.p'], rel, 0);
  let n = k.done();
  c = stored.get('G1.nested.mixed.kr'); e = c.expect; k = checker(c.id); rel = c.tol.rel;
  f = fitOk({ response: 'y', terms: ['trt'], random: [{ group: 'animal' }] }, c.args[0]);
  kr = mixed.test(f, [row(2, 1)]); st = mixed.test(f, [row(2, 1)], { df: 'satterthwaite' });
  [['b0', f.coefficients[0]], ['btrt', f.coefficients[1]], ['se.b0', f.se[0]], ['se.btrt', f.se[1]], ['krSE.b0', f.seAdj[0]], ['krSE.btrt', f.seAdj[1]],
    ['var.animal', f.varcomp[0].cov[0][0]], ['var.resid', f.sigma2], ['trt.krF', kr.F], ['trt.krDdf', kr.ddf], ['trt.krScale', kr.scale], ['trt.krP', kr.p],
    ['trt.satT', Math.sqrt(st.F)], ['trt.satDf', st.ddf], ['trt.satP', st.p]].forEach(([name, got]) => k.near(name, got, e[name], rel, 0));
  assert.equal(f.singular, false);
  console.log(`  G1.nested.kr.1 and G1.nested.mixed.kr: ${n + k.done()} values`);
});

test('G1.rcbd.1, G1.latinSquare.1, G1.splitPlot.1: balanced designs equal the classical ANOVA (1e-10)', () => {
  let n = 0;
  for (const [id, random, vars] of [['G1.rcbd.1', [{ group: 'block' }], ['mixed.var.block']], ['G1.latinSquare.1', [{ group: 'row' }, { group: 'col' }], ['mixed.var.row', 'mixed.var.col']]]) {
    const c = stored.get(id), e = c.expect, k = checker(id), rel = c.tol.rel;
    const f = fitOk({ response: 'y', terms: ['trt'], random }, c.args[0]);
    const a = mixed.anova(f)[0], s = mixed.anova(f, { df: 'satterthwaite' })[0];
    k.near('mixed.trt.F', a.F, e['mixed.trt.F'], rel); k.near('mixed.trt.ddf', a.ddf, e['mixed.trt.ddf'], rel); k.near('mixed.trt.p', a.p, e['mixed.trt.p'], rel, 0);
    k.near('scale', a.scale, 1, rel); k.near('sat ddf', s.ddf, e['mixed.trt.ddf'], 1e-8); k.near('sat F', s.F, e['mixed.trt.F'], rel);
    vars.forEach((v, i) => k.near(v, f.varcomp[i].cov[0][0], e[v], rel)); k.near('mixed.var.resid', f.sigma2, e['mixed.var.resid'], rel);
    n += k.done();
  }
  const c = stored.get('G1.splitPlot.1'), e = c.expect, k = checker(c.id), rel = c.tol.rel;
  const f = fitOk({ response: 'y', terms: ['forage', 'N', 'forage:N'], contrasts: 'sum', random: [{ group: 'block' }, { group: ['block', 'forage'] }] }, c.args[0]);
  const an = mixed.anova(f), sa = mixed.anova(f, { df: 'satterthwaite' });
  [['forage', 0, 2], ['N', 1, 3], ['forageN', 2, 6]].forEach(([name, i, ndf]) => {
    assert.equal(an[i].ndf, ndf); assert.equal(an[i].method, 'kenward-roger');
    k.near(`mixed.${name}.F`, an[i].F, e[`mixed.${name}.F`], rel); k.near(`mixed.${name}.ddf`, an[i].ddf, e[`mixed.${name}.ddf`], rel); k.near(`mixed.${name}.p`, an[i].p, e[`mixed.${name}.p`], rel, 0);
    k.near(`sat ${name} ddf`, sa[i].ddf, e[`mixed.${name}.ddf`], 1e-8); k.near(`sat ${name} F`, sa[i].F, e[`mixed.${name}.F`], rel);
  });
  k.near('var.block', f.varcomp[0].cov[0][0], e['var.block'], rel); k.near('var.mainPlot', f.varcomp[1].cov[0][0], e['var.mainPlot'], rel); k.near('var.resid', f.sigma2, e['var.resid'], rel);
  console.log(`  three balanced designs: ${n + k.done()} values`);
});

test('R: random slopes with unstructured covariance (lme4, lmerTest, pbkrtest), BLUPs, ML and the likelihood-ratio test', () => {
  const r = R.slopes, k = checker('slopes'), v = r.varcomp;
  const model = { response: 'y', terms: ['day'], random: [{ group: 'subj', slopes: ['day'] }] };
  const f = fitOk(model, r.data), cov = f.varcomp[0].cov;
  f.coefficients.forEach((b, j) => { k.near('fixef' + j, b, r.fixef[j], 1e-7); k.near('se' + j, f.se[j], r.se[j], 1e-6); k.near('seAdj' + j, f.seAdj[j], r.seAdj[j], 1e-6); });
  k.near('var int', cov[0][0], v['subj.(Intercept)'], 1e-6); k.near('var slope', cov[1][1], v['subj.day'], 1e-6); k.near('cov', cov[1][0], v['subj.(Intercept).day'], 1e-6);
  k.near('var resid', f.sigma2, v['Residual.NA'], 1e-6); k.near('criterion', f.criterion, r.remlCrit, 1e-10);
  const kr = mixed.test(f, [row(2, 1)]), st = mixed.test(f, [row(2, 1)], { df: 'satterthwaite' });
  k.near('kr F', kr.F, r['kr.day'].F, 1e-6); k.near('kr ddf', kr.ddf, r['kr.day'].ddf, 1e-6); k.near('kr scale', kr.scale, r['kr.day'].scale, 1e-6); k.near('kr p', kr.p, r['kr.day'].p, 1e-6, 0);
  k.near('sat F', st.F, r['sat.day'].F, 1e-6); k.near('sat ddf', st.ddf, r['sat.day'].ddf, 1e-4); k.near('sat p', st.p, r['sat.day'].p, 1e-4, 0);
  k.near('sat df intercept', mixed.test(f, [row(2, 0)], { df: 'satterthwaite' }).ddf, r['sat.df'][0], 1e-4);
  const re = mixed.ranef(f)[0];
  r.ranef.levels.forEach((lev, i) => {
    const l = re.levels.indexOf(lev); assert.ok(l >= 0);
    k.near('blup int ' + lev, re.values[l][0], r.ranef.int[i], 1e-6, 1e-9); k.near('blup slope ' + lev, re.values[l][1], r.ranef.slope[i], 1e-6, 1e-9);
    k.near('condSd int ' + lev, re.condSd[l][0], r.ranef.condSdInt[i], 1e-6); k.near('condSd slope ' + lev, re.condSd[l][1], r.ranef.condSdSlope[i], 1e-6);
    assert.ok(re.predSd[l][0] >= re.condSd[l][0]);
  });
  const ml = fitOk({ ...model, method: 'ML' }, r.data), mv = r.ml.varcomp;
  ml.coefficients.forEach((b, j) => k.near('ml fixef' + j, b, r.ml.fixef[j], 1e-7));
  k.near('ml var int', ml.varcomp[0].cov[0][0], mv['subj.(Intercept)'], 1e-6); k.near('ml var slope', ml.varcomp[0].cov[1][1], mv['subj.day'], 1e-6);
  k.near('ml cov', ml.varcomp[0].cov[1][0], mv['subj.(Intercept).day'], 1e-6); k.near('ml resid', ml.sigma2, mv['Residual.NA'], 1e-6);
  k.near('ml deviance', ml.criterion, r.ml.deviance, 1e-10); k.near('ml logLik', ml.logLik, r.ml.logLik, 1e-10); k.near('aic', ml.aic, r.ml.aic, 1e-10); k.near('bic', ml.bic, r.ml.bic, 1e-10);
  assert.equal(mixed.test(ml, [row(2, 1)]).reason, 'ml-fit'); // tests of fixed effects come from REML only
  const lrt = mixed.compare(fitOk({ response: 'y', terms: ['day'], random: [{ group: 'subj' }], method: 'ML' }, r.data), ml);
  k.near('lrt chi2', lrt.chi2, r.lrt.chi2, 1e-8); k.near('lrt df', lrt.df, r.lrt.df, 0); k.near('lrt p', lrt.p, r.lrt.p, 1e-7, 0); assert.equal(lrt.conservative, true);
  const d = r.diagonal, g = fitOk({ response: 'y', terms: ['day'], random: [{ group: 'subj', slopes: ['day'], covariance: 'diagonal' }] }, r.data);
  g.coefficients.forEach((b, j) => { k.near('diag fixef' + j, b, d.fixef[j], 1e-7); k.near('diag seAdj' + j, g.seAdj[j], d.seAdj[j], 1e-6); });
  k.near('diag var int', g.varcomp[0].cov[0][0], d.varcomp['subj.(Intercept)'], 1e-6); k.near('diag var slope', g.varcomp[1].cov[0][0], d.varcomp['subj.1.day'], 1e-6);
  k.near('diag criterion', g.criterion, d.remlCrit, 1e-10);
  const gk = mixed.test(g, [row(2, 1)]), gs = mixed.test(g, [row(2, 1)], { df: 'satterthwaite' });
  k.near('diag kr F', gk.F, d['kr.day'].F, 1e-6); k.near('diag kr ddf', gk.ddf, d['kr.day'].ddf, 1e-6); k.near('diag sat ddf', gs.ddf, d['sat.day'].ddf, 1e-4);
  // Profile limits. Uncorrelated slopes against the dense-matrix profile coded in R; the unstructured ML fit against
  // lme4's profile (SD scale; spline, 2e-3); and the route that moves an effect to the front of its block against the same
  // model written with that effect first.
  const gp = mixed.profile(g), order = d.vcovOrder.map(s => (s.endsWith('day') ? 1 : s.startsWith('Residual') ? 2 : 0));
  d.profileReml.forEach((lim, i) => { k.near('diag profile lower ' + i, gp[order[i]].lower, lim.lower, 1e-6, 1e-9); k.near('diag profile upper ' + i, gp[order[i]].upper, lim.upper, 1e-6); });
  const mp = mixed.profile(ml), ci = r.ml.ciSd; // lme4 order: sd intercept, correlation, sd slope, sigma
  [[0, 0], [1, 2], [2, 3]].forEach(([mine, theirs]) => { k.near('ml sd lower ' + ci.names[theirs], mp[mine].sdLower, ci.lower[theirs], 2e-3); k.near('ml sd upper ' + ci.names[theirs], mp[mine].sdUpper, ci.upper[theirs], 2e-3); });
  const swapped = fitOk({ response: 'y', terms: ['day'], random: [{ group: 'subj', intercept: false, slopes: ['day', 'one'] }] }, { ...r.data, one: r.data.y.map(() => 1) });
  k.near('swapped criterion', swapped.criterion, f.criterion, 1e-12);
  const pa = mixed.profile(f), pb = mixed.profile(swapped);
  [[0, 1], [1, 0], [2, 2]].forEach(([i, j]) => { k.near('swap lower ' + i, pa[i].lower, pb[j].lower, 1e-7); k.near('swap upper ' + i, pa[i].upper, pb[j].upper, 1e-7); assert.ok(pa[i].lower < pa[i].variance && pa[i].variance < pa[i].upper); });
  console.log(`  slopes: ${k.done()} values`);
});

test('R: crossed random effects, a 2-df F (Fai-Cornelius), profile limits; three levels', () => {
  const r = R.crossed, k = checker('crossed'), v = r.varcomp;
  const model = { response: 'y', terms: ['cond'], random: [{ group: 'subj' }, { group: 'item' }] };
  const f = fitOk(model, r.data);
  f.coefficients.forEach((b, j) => { k.near('fixef' + j, b, r.fixef[j], 1e-7); k.near('se' + j, f.se[j], r.se[j], 1e-6); k.near('seAdj' + j, f.seAdj[j], r.seAdj[j], 1e-6); });
  k.near('var subj', f.varcomp[0].cov[0][0], v['subj.(Intercept)'], 1e-6); k.near('var item', f.varcomp[1].cov[0][0], v['item.(Intercept)'], 1e-5);
  k.near('var resid', f.sigma2, v['Residual.NA'], 1e-6); k.near('criterion', f.criterion, r.remlCrit, 1e-10);
  const kr = mixed.anova(f)[0], st = mixed.anova(f, { df: 'satterthwaite' })[0];
  ['F', 'ndf', 'ddf', 'scale', 'p'].forEach(n => k.near('kr ' + n, kr[n], r['kr.cond'][n], 1e-6, 0));
  // Several numerator df: lmerTest contestMD on the two coefficient rows, and pbkrtest SATmodcomp. (lmerTest's
  // anova table takes another basis of the same hypothesis and gives 6.005 here: Fai-Cornelius depends on it.)
  k.near('sat F', st.F, r.satMD.F, 1e-6); k.near('sat ddf', st.ddf, r.satMD.ddf, 1e-4); k.near('sat ddf pbkrtest', st.ddf, r.satMD['pbkrtest.ddf'], 1e-4); k.near('sat p', st.p, r.satMD.p, 1e-4, 0);
  const mixedRows = mixed.test(f, [[0, 2, 0], [0, 1, -3]], { df: 'satterthwaite' }); // the same hypothesis in another basis
  k.near('sat ddf, other basis', mixedRows.ddf, st.ddf, 1e-10); k.near('sat F, other basis', mixedRows.F, st.F, 1e-10);
  f.tests.forEach((t, j) => { k.near('kr df row' + j, t.df, r['kr.df'][j], 1e-6); k.near('kr t row' + j, t.t, r['kr.t'][j], 1e-6); k.near('sat df row' + j, mixed.test(f, [row(3, j)], { df: 'satterthwaite' }).ddf, r['sat.df'][j], 1e-4); });
  // Profile limits of the REML fit against a dense-matrix profile coded in R (optimise, uniroot).
  const pr = mixed.profile(f), pe = r.profileReml;
  [['subj', 0], ['item', 1], ['residual', 2]].forEach(([name, i]) => { k.near('profile lower ' + name, pr[i].lower, pe[name].lower, 1e-6, 1e-9); k.near('profile upper ' + name, pr[i].upper, pe[name].upper, 1e-6); });
  assert.equal(pr[1].lowerAtZero, true); assert.equal(pr[0].lowerAtZero, false); assert.equal(pr[0].criterion, 'REML');
  // ML: the item variance is at zero; profile limits (SD scale) against lme4's profile (spline: 1e-3).
  const ml = fitOk({ ...model, method: 'ML' }, r.data), ci = r.ml.ciSd, pm = mixed.profile(ml);
  assert.equal(ml.singular, true); assert.equal(ml.varcomp[1].cov[0][0], 0);
  k.near('ml var subj', ml.varcomp[0].cov[0][0], r.ml.varcomp['subj.(Intercept)'], 1e-6); k.near('ml resid', ml.sigma2, r.ml.varcomp['Residual.NA'], 1e-6); k.near('ml deviance', ml.criterion, r.ml.deviance, 1e-10);
  [['subj', 0], ['item', 1], ['residual', 2]].forEach(([name, i]) => { k.near('ml profile lower ' + name, pm[i].lower, r.profileMl[name].lower, 1e-6, 1e-9); k.near('ml profile upper ' + name, pm[i].upper, r.profileMl[name].upper, 1e-6); });
  // lme4 interpolates its profile with a spline, which is coarse for a parameter estimated at zero (.sig01, item): 1e-2 there.
  [[1, 0, 1e-2], [0, 1, 1e-3], [2, 2, 1e-3]].forEach(([mine, theirs, tol]) => { k.near('ml sd lower ' + ci.names[theirs], pm[mine].sdLower, ci.lower[theirs], tol, 1e-9); k.near('ml sd upper ' + ci.names[theirs], pm[mine].sdUpper, ci.upper[theirs], tol); });
  const t = R.threeLevel, g = fitOk({ response: 'y', terms: ['trt'], random: [{ group: 'school' }, { group: ['school', 'class'] }] }, t.data);
  g.coefficients.forEach((b, j) => { k.near('3 fixef' + j, b, t.fixef[j], 1e-7); k.near('3 se' + j, g.se[j], t.se[j], 1e-6); k.near('3 seAdj' + j, g.seAdj[j], t.seAdj[j], 1e-6); });
  k.near('3 var school', g.varcomp[0].cov[0][0], t.varcomp['school.(Intercept)'], 1e-6); k.near('3 var class', g.varcomp[1].cov[0][0], t.varcomp['school:class.(Intercept)'], 1e-6);
  k.near('3 resid', g.sigma2, t.varcomp['Residual.NA'], 1e-6); k.near('3 criterion', g.criterion, t.remlCrit, 1e-10);
  const tk = mixed.test(g, [row(2, 1)]), ts = mixed.test(g, [row(2, 1)], { df: 'satterthwaite' });
  k.near('3 kr F', tk.F, t['kr.trt'].F, 1e-6); k.near('3 kr ddf', tk.ddf, t['kr.trt'].ddf, 1e-6); k.near('3 kr p', tk.p, t['kr.trt'].p, 1e-6, 0);
  k.near('3 sat F', ts.F, t['sat.trt'].F, 1e-6); k.near('3 sat ddf', ts.ddf, t['sat.trt'].ddf, 1e-4);
  assert.equal(mixed.containmentDf(g, 0), 6); // 8 schools minus intercept and treatment
  console.log(`  crossed and three levels: ${k.done()} values`);
});

test('the exact gradient and Hessian agree with finite differences (REML and ML, slopes)', () => {
  const r = R.slopes; let n = 0;
  for (const method of ['REML', 'ML']) {
    const f = fitOk({ response: 'y', terms: ['day'], method, random: [{ group: 'subj', slopes: ['day'] }] }, r.data);
    const psi = [0.9, 0.2, 0.5, 0.7], e = mixed.evaluate(f, psi), k = checker(method);
    psi.forEach((_, j) => {
      const at = h => { const up = psi.slice(), dn = psi.slice(); up[j] += h; dn[j] -= h; return [mixed.evaluate(f, up, 1), mixed.evaluate(f, dn, 1), h]; };
      // Central differences at h and h/2, Richardson-extrapolated (error of order h^4).
      const rich = pick => { const d = ([u, l, h]) => (pick(u) - pick(l)) / (2 * h); return (4 * d(at(5e-4)) - d(at(1e-3))) / 3; };
      k.near('gradient ' + j, e.g[j], rich(x => x.crit), 1e-8, 1e-8);
      psi.forEach((_, i) => k.near(`hessian ${i},${j}`, e.H[i][j], rich(x => x.g[i]), 1e-8, 1e-8));
    });
    n += k.done();
  }
  console.log(`  derivatives: ${n} values`);
});

test('lmm.dfFallback: Satterthwaite with its reason, never silently; refusals', () => {
  const c = stored.get('G2.lmm.kr.1'), model = { response: 'y', terms: ['group', 'time'], random: [{ group: 'subj' }] };
  const f = fitOk(model, c.args[0]), t = mixed.test(f, [row(3, 1)], { krLimit: 0 });
  assert.equal(t.method, 'satterthwaite'); assert.deepEqual(t.fallback, { from: 'kenward-roger', reason: 'table-over-size-limit' });
  assert.ok(Math.abs(t.ddf - c.expect['sat.group.ddf']) < 1e-6);
  assert.equal(mixed.test(f, [row(3, 1)]).fallback, null);
  const d = c.args[0], one = { ...d, g1: d.y.map(() => 'a'), id: d.y.map((_, i) => 'r' + i) };
  assert.deepEqual(mixed.fit({ ...model, random: [{ group: 'g1' }] }, one), { ok: false, reason: 'one-level', term: 'g1' });
  assert.equal(mixed.fit({ ...model, random: [{ group: 'id' }] }, one).reason, 'too-few-rows-per-level');
  assert.deepEqual(mixed.fit({ ...model, random: [{ group: 'subj' }, { group: 'subj' }] }, d), { ok: false, reason: 'duplicate-random-term', term: 'subj' });
  assert.throws(() => mixed.fit({ ...model, random: [] }, d), TypeError);
  assert.throws(() => mixed.fit({ ...model, random: [{ group: 'nope' }] }, d), TypeError);
  assert.throws(() => mixed.fit({ ...model, method: 'GLS' }, d), TypeError);
  assert.throws(() => mixed.test({}, [row(3, 1)]), TypeError);
  const al = fitOk({ response: 'y', terms: ['group', 'time', 't2'], random: [{ group: 'subj' }] }, { ...d, t2: d.time.map(v => 2 * v) });
  assert.equal(al.aliased.length, 1); assert.equal(mixed.test(al, [row(4, al.names.indexOf(al.aliased[0]))]).reason, 'contrast-not-estimable');
});

test('speed: 2,000 rows, 100 subjects, random intercepts (TA-N-2 asks for under 2 s on the reference PC)', () => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const u = Array.from({ length: 100 }, norm), d = { y: [], subj: [], x: [], g: [] };
  for (let i = 0; i < 2000; i++) { const s = i % 100, x = (i % 20) / 4; d.subj.push('s' + s); d.x.push(x); d.g.push(s % 2 ? 'a' : 'b'); d.y.push(3 + 0.5 * x + (s % 2) + u[s] + 0.8 * norm()); }
  const t0 = performance.now(), f = fitOk({ response: 'y', terms: ['g', 'x'], random: [{ group: 'subj' }] }, d), ms = performance.now() - t0;
  assert.equal(f.tests[1].ok, true);
  console.log(`  2,000 rows: ${ms.toFixed(0)} ms on this machine`);
  assert.ok(ms < 20000);
});
