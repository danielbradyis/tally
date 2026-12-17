// The four faults of the independent review of 28 Nov 2026, each as a test written before its fix.
// Run: node --test tools/test-reports/test/review-faults.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as lib from '../lib.mjs';
import { within, checkTolerance } from '../../../engine/reference/case-format.mjs';

const c = (caseId, fn = '', title = '', extra = {}) => ({ caseId, fn, title, method: title, call: '', label: '', ...extra });

test('fault 1: a case belongs to a statistic by its own id or fn, never by a word in a test title, a note or a call', () => {
  const all = [c('class.flowers', 'classify', 'R cross-check, set 4: repeated-measures MANOVA, QDA'), c('rm.trial.type2', 'rmManova'), c('uniform20.bonferroni', 'adjust', 'fixed-sequence beside Bonferroni')];
  assert.deepEqual(lib.checksForRow({ id: '7.14', name: 'RM MANOVA' }, all, 5).checks.map(x => x.caseId), ['rm.trial.type2']);
  assert.deepEqual(lib.checksForRow({ id: '5.7', name: 'Fixed-sequence' }, all, 2).checks, []);
  assert.deepEqual(lib.checksForRow({ id: '5.7', name: 'Fixed-sequence' }, all, 2, { match: 'fixed' }).checks, [], 'a hand rule reads id and fn only');
  assert.deepEqual(lib.checksForRow({ id: '5.1', name: 'Holm, Bonferroni, Sidak' }, all, 2).checks.map(x => x.caseId), ['uniform20.bonferroni']);
});
test("fault 1: the statistic's id inside a case's id or fn (2.1.x, template C2.1) picks the case; 12.1 or 2.10 do not", () => {
  const all = [c('2.1.welch'), c('cases.4', 'welchT C2.1'), c('12.1.km'), c('2.10.ratio'), c('cases.9', 'ratioT C2.10'), c('G2.1.x')];
  assert.deepEqual(lib.checksForRow({ id: '2.1', name: 'zzz' }, all, 3).checks.map(x => x.caseId), ['2.1.welch', 'cases.4']);
});
test('fault 1: a file that only one statistic names is not taken whole; a statistic with no case of its own has no checks', () => {
  const all = [c('split.plot.1', 'splitPlot'), c('G1.rcbd.1', 'rcbd')];
  assert.deepEqual(lib.checksForRow({ id: '3.7', name: 'Block fixed or random' }, all, 1).checks, []);
  assert.deepEqual(lib.checksForRow({ id: '3.7', name: 'Block fixed or random' }, all, 1, { match: 'rcbd' }).checks.map(x => x.caseId), ['G1.rcbd.1']);
});

const mk = (name, want, got, tol, extra = {}) => ({ caseKey: 'f#A', caseId: 'A', name, want, got, ok: true, tol, method: 'm', fn: '', data: { storedIn: 'engine/x/refs.json', at: '/a' }, tool: { kind: 'R', tool: 'R', version: 'R 4.3.3' }, call: 'f(x)', stored: { storedIn: 'engine/x/refs.json', at: '/a' }, file: 'engine/x/test/a.test.mjs', testFile: 'engine/x/test/a.test.mjs', line: 7, ...extra });
test('fault 2: every row is judged again by its printed tolerance; a row outside it, or with no tolerance that can be judged, is never a pass', () => {
  const built = lib.buildCaseFile({ id: '1.1', name: 'Alpha' }, [mk('inside', 0.0966495559818309, 0.0966495559818310, { rel: 1e-10, abs: 1e-12 }), mk('outside', 0.0966495559818309, 0.0966466036113498, { rel: 1e-10, abs: 1e-12 }),
    mk('asTested', 2.5000001, 2.5, { asTested: 1e-6 }), mk('unstated', 2.5000001, 2.5, {})]);
  assert.deepEqual(built.obtained[0].map(o => o.verdict), ['pass', 'not judged', 'not judged', 'not judged']);
  assert.equal(built.obtained[0].filter(o => o.ok).length, 1);
});
test('fault 2: the same expected value checked twice with different results or tolerances stays two rows', () => {
  const built = lib.buildCaseFile({ id: '1.1', name: 'Alpha' }, [mk('sigma', 0.0966495559818309, 0.0966495559818309, { rel: 1e-10 }), mk('sigma', 0.0966495559818309, 0.0966466036113498, { rel: 1e-3 })]);
  assert.equal(built.file.cases[0].expected.length, 2); assert.deepEqual(built.obtained[0].map(o => o.verdict), ['pass', 'pass']);
  assert.deepEqual(built.file.cases[0].expected.map(e => e.tolerance), [{ rel: 1e-10 }, { rel: 1e-3 }]);
});
test('fault 2: the tolerance is read from the way the helper applies it; a way that cannot be read is "as tested"', () => {
  const P = (...n) => n.map(name => (typeof name === 'string' ? { name } : name));
  const f = (body, params, args) => lib.toleranceOf(params, args, lib.toleranceForm(body, params));
  assert.deepEqual(f('assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `x`)', P('got', 'want', 'tol', 'what'), [1, 1, { rel: 1e-9, abs: 1e-12 }, 'x']), { rel: 1e-9, abs: 1e-12 });
  assert.deepEqual(f('typeof want === "number" ? Math.abs(got - want) <= (t.abs ?? 0) + (t.rel ?? 0) * Math.abs(want) : got === want', P('got', 'want', 't'), [1, 1, { rel: 1e-3 }]), { rel: 1e-3, abs: 0 });
  assert.deepEqual(f('assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `x`)', P('got', 'want', { name: 'rel', default: 1e-9 }, 'what'), [1, 1]), { rel: 1e-9, relFloor: 1 });
  assert.deepEqual(f('assert.ok(Math.abs(got - want) <= rel * Math.abs(want))', P('got', 'want', 'rel'), [1, 1, 1e-10]), { rel: 1e-10 });
  assert.deepEqual(f('assert.ok(Math.abs(got - want) <= tol, label)', P('got', 'want', 'tol', 'label'), [1, 1, 1e-6, 'x']), { abs: 1e-6 });
  assert.deepEqual(f('assert.ok(Math.abs(got - want) > tol, label)', P('got', 'want', 'tol', 'label'), [1, 1, 1e-6, 'x']), { asTested: 1e-6 });
  assert.deepEqual(f('assert.equal(Number(got.toPrecision(digits)), Number(want.toPrecision(digits)))', P('got', 'want', { name: 'digits', default: 7 }), [1, 1]), {});
  assert.equal(within(1e-10, 0, { rel: 1e-9, relFloor: 1 }), true); assert.equal(within(1e-8, 0, { rel: 1e-9, relFloor: 1 }), false); assert.equal(within(1000.0000005, 1000, { rel: 1e-9, relFloor: 1 }), true);
  assert.deepEqual(checkTolerance({ rel: 1e-9, relFloor: 1 }, 't'), []);
});
test('fault 2: a page whose values could not be judged is "not judged", never "pass"', () => {
  const built = lib.buildCaseFile({ id: '1.1', name: 'Alpha' }, [mk('asTested', 2.5000001, 2.5, { asTested: 1e-6 })]);
  assert.equal(lib.pageResult(built, false), 'NOT JUDGED');
  assert.equal(lib.pageResult(lib.buildCaseFile({ id: '1.1', name: 'Alpha' }, [mk('v', 2.5, 2.5, { abs: 1e-9 })]), false), 'PASS');
  assert.equal(lib.pageResult(lib.buildCaseFile({ id: '1.1', name: 'Alpha' }, [mk('v', 2.5, 2.5, { abs: 1e-9 })]), true), 'FAIL');
  assert.equal(lib.pageResult(null, false), 'NO OUTSIDE REFERENCE FOUND');
});

test("fault 3: the tool and its version come from the case's own source text, each tool with its own version", () => {
  const a = lib.classifyTool('Probability-of-superiority interval (superiority.mjs) against R: brunnermunzel 2.0 (Brunner-Munzel t interval and df), pROC 1.19.1 (DeLong standard error)');
  assert.equal(a.kind, 'R'); assert.ok(a.version.includes('brunnermunzel 2.0') && a.version.includes('pROC 1.19.1')); assert.ok(!/scipy/i.test(a.tool + a.version));
  const b = lib.classifyTool('make_reference.py, statsmodels 0.15.0, numpy 2.5.3, scipy 1.18.1');
  assert.ok(b.version.includes('statsmodels 0.15.0') && b.version.includes('SciPy 1.18.1')); assert.ok(!/statsmodels[^0-9]*1\.18/.test(b.tool + ' ' + b.version));
  assert.equal(lib.classifyTool('R BayesFactor 0.9.12.4.7 anovaBF and oneWayAOV.Fstat').kind, 'R');
  assert.equal(lib.classifyTool('R 4.3.3, car::leveneTest(center = mean), car 3.1.2').version, 'R 4.3.3, car 3.1.2');
  assert.equal(lib.classifyTool('SciPy 1.18.1 mannwhitneyu(method=\'exact\')').kind, 'SciPy');
  assert.ok(!/tolerance/.test(lib.classifyTool('SciPy 1.18.1 ks_2samp, tolerance 0.02').tool)); assert.equal(lib.classifyTool('make_reference.py, statsmodels 0.15.0, numpy 2.5.3, scipy 1.18.1').kind, 'Python');
  // the own text wins over what the file says about itself
  assert.equal(lib.toolOf('R BayesFactor 0.9.12.4.7 correlationBF', 'SciPy 1.18.1, NumPy 2.5.3', '').kind, 'R');
  assert.equal(lib.toolOf('', 'SciPy 1.18.1, NumPy 2.5.3', '').kind, 'SciPy');
});
test('fault 4: numbers worked out by code written for the check are not a library, whatever numeric package the code used', () => {
  for (const t of ['brute force, every allocation to the groups, exact fractions', 'brute force permutation mean and variance with ties (checks the tie-corrected variance formula)',
    "SciPy 1.18.1, NumPy 2.5.3; matrix algebra on the individuals' covariance, not the closed formulas", 'Python fractions with SciPy 1.18.1 comb(exact=True); small cases also by brute-force listing of every draw',
    'NumPy: determinants and traces of sequential residual SSCP matrices', 'base R, dense matrices, own REML (Fisher scoring)', 'base R: integrate + uniroot (own integral over S)',
    'R base: exact enumeration of within-block rank permutations (permutation Page test); no package implements it', 'mpmath 60 digits on the double inputs; see make_mv8_mp.py',
    'make_refs_omegaci.py, Python 3.13, NumPy 2.5.3, SciPy 1.18.1. The reference is weak: the same bootstrap worked a second way', 'make_refs_omegaci.py, Python 3.13, NumPy 2.5.3, SciPy 1.18.1', 'own NumPy/SciPy code (Dunnett 1980; Tamhane 1979)']) assert.equal(lib.classifyTool(t).kind, 'independent code', t);
  for (const t of ['R irr::kappam.fleiss(ratings, detail=TRUE) irr 0.85; independent formula route asserted equal to 1e-12', 'R t.test(x, mu=mu0) on stored raw data; formula route asserted', 'statsmodels Logit and OLS; influence function by hand in NumPy', 'SciPy 1.18.1 friedmanchisquare (tie-corrected); W = chi2 / (n (k - 1))']) assert.notEqual(lib.classifyTool(t).kind, 'independent code', t);
});
test('fault 4: the page says "outside tool" only for a library or tool', () => {
  const hand = lib.buildCaseFile({ id: '1.1', name: 'Alpha' }, [mk('v', 2.5, 2.5, { abs: 1e-9 }, { tool: { kind: 'independent code', tool: 'code written for the check', version: 'not recorded' } })]);
  assert.equal(lib.pageResult(hand, false), 'HAND-WRITTEN CHECK');
  const page = lib.renderPage({ row: { id: '1.1', name: 'Alpha' }, result: 'HAND-WRITTEN CHECK', caseFile: hand.file, obtained: hand.obtained, recorded: hand.recorded, runs: [], searched: [], how: [] }, { date: 'd', commit: 'c', node: 'n' });
  assert.ok(!page.split('\n')[2].includes('outside tool')); assert.ok(page.split('\n')[2].includes('code written for the check')); assert.ok(!page.split('\n')[2].includes('**PASS**'));
});

test('fault 2: more ways a helper applies its tolerance are read exactly', () => {
  const P = (...n) => n.map(name => (typeof name === 'string' ? { name } : name));
  const f = (body, params, args, want = 1, limit) => lib.toleranceOf(params, args, lib.toleranceForm(body, params), want, limit);
  const glw = P('got', 'want', 'rel', 'label'), abw = P('a', 'b', 'tol', 'what');
  assert.deepEqual(f('{ const d = Math.abs(got - want), scale = Math.max(Math.abs(want), 1e-300); assert.ok(d / scale <= rel || d <= floor, `x`); }', P('got', 'want', 'rel', 'floor'), [1, 1, 1e-9, 1e-12]), { rel: 1e-9, relFloor: 1e-12 / 1e-9 });
  assert.deepEqual(f('assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `x`)', abw, [1, 1, 1e-8, 'x']), { rel: 1e-8, abs: 1e-8 });
  assert.deepEqual(f('{ compared++; assert.ok(Math.abs(got - want) <= rel * Math.max(Math.abs(want), 1e-300), `x`); }', glw, [1, 1, 1e-9, 'x']), { rel: 1e-9, relFloor: 1e-300 });
  assert.deepEqual(f('{ const err = Math.abs(got - want) / Math.max(Math.abs(want), 1e-300); assert.ok(err <= rel, `x`); }', glw, [1, 1, 1e-9, 'x']), { rel: 1e-9, relFloor: 1e-300 });
  const zero = '{ const e = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want); assert.ok(e <= tol, `x`); }';
  assert.deepEqual(f(zero, P('got', 'want', 'tol', 'what'), [1, 1, 1e-9, 'x'], 1), { rel: 1e-9 }); assert.deepEqual(f(zero, P('got', 'want', 'tol', 'what'), [0, 0, 1e-9, 'x'], 0), { abs: 1e-9 });
  const zero2 = '{ if (want === 0) { assert.ok(Math.abs(got) <= 1e-12, `x`); return; } const d = Math.abs(got - want) / Math.abs(want); assert.ok(d <= rel, `x`); }';
  assert.deepEqual(f(zero2, glw, [1, 1, 1e-9, 'x'], 1), { rel: 1e-9 }); assert.deepEqual(f(zero2, glw, [0, 0, 1e-9, 'x'], 0), { abs: 1e-12 });
  assert.deepEqual(f('{ const G = flat(got), W = flat(want); W.forEach((w, i) => assert.ok(Number.isFinite(G[i]) && Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `x`)); }', P('got', 'want', 'tol', 'what'), [[1], [1], 1e-9, 'x']), { rel: 1e-9, relFloor: 1 });
  const pat = [{ name: 'got' }, { name: 'want' }, { name: 'tol', pattern: true, fields: { rtol: 1e-9, atol: 1e-12 } }];
  assert.deepEqual(f('got === want || (Number.isFinite(got) && Math.abs(got - want) <= atol + rtol * Math.abs(want))', pat, [1, 1]), { rel: 1e-9, abs: 1e-12 });
  assert.deepEqual(f('got === want || (Number.isFinite(got) && Math.abs(got - want) <= atol + rtol * Math.abs(want))', pat, [1, 1, { rtol: 1e-6 }]), { rel: 1e-6, abs: 1e-12 });
  // a helper that only returns the ratio: the limit is the one at the place of the call
  assert.deepEqual(f('Math.abs(got - ref) / Math.max(Math.abs(ref), 1e-300)', P('got', 'ref'), [1, 1], 1, 1e-9), { rel: 1e-9, relFloor: 1e-300 });
  assert.deepEqual(f('Math.abs(got - want) / Math.abs(want)', P('got', 'want'), [1, 1], 1, 1e-9), { rel: 1e-9 });
  assert.deepEqual(f('Math.abs(got - want) / Math.abs(want)', P('got', 'want'), [1, 1], 1, undefined), {});
  // not readable: stays "as tested"
  assert.deepEqual(f('{ let d = Math.abs(got - want) % period; d = Math.min(d, period - d); assert.ok(d <= tol * period, `x`); }', P('got', 'want', 'tol', 'period'), [1, 1, 1e-9, 24]), { asTested: 1e-9 });
});
test('fault 2: a helper that returns the difference is judged at the place of its call; "> limit" is a must-differ check', async () => {
  const { findHelpers, findJudgedCalls, instrument } = await import('../instrument.mjs');
  const src = 'const rel = (got, ref) => Math.abs(got - ref) / Math.max(Math.abs(ref), 1e-300);\nassert.ok(rel(a.t, r.t) < 1e-9, "t"); assert.ok(rel(x, y) > 0.1); const worst = rel(u, v);';
  const helpers = findHelpers(src), calls = findJudgedCalls(src, helpers);
  assert.deepEqual(calls.map(c => [c.kind, c.limit]), [['judge', '1e-9'], ['differs', undefined]]);
  const out = instrument(src, helpers, calls);
  assert.ok(out.includes('globalThis.__tallyEvidence.judge(rel(a.t, r.t), (1e-9), true)')); assert.ok(out.includes('globalThis.__tallyEvidence.differs(rel(x, y)) > 0.1')); assert.ok(out.includes('const worst = rel(u, v);'));
});
test('fault 2: a helper that changes the numbers before comparing them is never judged from the pair it was given', () => {
  const P = (...n) => n.map(name => ({ name }));
  assert.equal(lib.toleranceForm('{ const a = unit(got), b = unit(want); a.forEach((u, i) => assert.ok(Math.abs(u - b[i]) <= tol, `x`)); }', P('got', 'want', 'what', 'tol')), null);
  assert.notEqual(lib.toleranceForm('Object.entries(got).filter(([k, v]) => !(Math.abs(v - want[k]) <= rel * Math.abs(want[k]))).map(([k]) => k)', P('got', 'want', 'rel')), null);
  assert.notEqual(lib.toleranceForm('{ const G = flat(got), W = flat(want); W.forEach((w, i) => assert.ok(Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `x`)); }', P('got', 'want', 'tol', 'what')), null);
});
test('fault 2: named numbers of the test file, a floor chosen by a condition, a trailing absolute part, a switch between ratio and difference', () => {
  const P = (...n) => n.map(name => (typeof name === 'string' ? { name } : name));
  const f = (body, params, args, env, want = 1, limit) => lib.toleranceOf(params, args, lib.toleranceForm(body, params, env), want, limit);
  assert.deepEqual(f('{ const d = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want); worst = Math.max(worst, d); assert.ok(d <= TOL, `x`); }', P('got', 'want', 'what'), [1, 1, 'x'], { consts: { TOL: 1e-9 } }), { rel: 1e-9 });
  assert.deepEqual(f('assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1) + 1e-12, `x`)', P('a', 'b', 'what', { name: 'tol', default: 1e-9 }), [1, 1, 'x']), { rel: 1e-9, abs: 1e-12, relFloor: 1 });
  assert.deepEqual(f('assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want) + 1e-300, `x`)', P('got', 'want', 'rel', 'what'), [1, 1, 1e-10, 'x']), { rel: 1e-10, abs: 1e-300 });
  // the floor depends on the label: judged with the smaller floor, never looser than the test
  assert.deepEqual(f('{ count++; const floor = /p/.test(what) ? 1e-300 : 1; if (!(typeof got === "number" && Math.abs(got - want) <= tol * Math.max(Math.abs(want), floor))) out.push(what); }', P('got', 'want', 'tol', 'what', 'out'), [1, 1, 1e-9, 'x', []]), { rel: 1e-9, relFloor: 1e-300 });
  const misses = '{ const bad = []; let worst = 0; for (const [k, want] of Object.entries(expect)) { const got = get(out, k); const d = typeof got === "number" ? (got === want ? 0 : Math.abs(got - want) / Math.max(Math.abs(want), 1)) : Infinity; worst = Math.max(worst, d); if (!(d <= tol)) bad.push(k); } return { bad, worst }; }';
  assert.deepEqual(f(misses, P('out', 'expect', 'tol'), [{}, {}, 1e-9]), { rel: 1e-9, relFloor: 1 });
  const sib = { siblings: { rel: { body: 'Math.abs(got - want) / Math.abs(want)', params: P('got', 'want') } } };
  const sw = "{ const err = kind === 'rel' ? rel(got, want) : Math.abs(got - want); assert.ok(err <= tol, `x`); }";
  assert.deepEqual(f(sw, P('got', 'want', 'tol', 'label', 'kind'), [1, 1, 1e-6, 'x', 'rel'], sib), { rel: 1e-6 }); assert.deepEqual(f(sw, P('got', 'want', 'tol', 'label', 'kind'), [1, 1, 1e-6, 'x', 'abs'], sib), { abs: 1e-6 });
  assert.deepEqual(f("{ const err = kind === 'rel' ? rel(wrong, want) : Math.abs(wrong - want); assert.ok(err > tol, `x`); }", P('wrong', 'want', 'tol', 'label', 'kind'), [1, 1, 1e-6, 'x', 'rel'], sib), { asTested: 1e-6 });
  assert.deepEqual(f('want.reduce((w, v, i) => Math.max(w, Math.abs(got[i] - v)), 0)', P('got', 'want'), [[1], [1]], {}, 1, 1e-12), { abs: 1e-12 });
});
test('fault 2: a difference kept in a name and compared on a later line is judged there, also for a helper brought in from another file', async () => {
  const { findHelpers, findJudgedCalls, instrument } = await import('../instrument.mjs');
  const src = "import { ref, maxDiff } from './common.mjs';\ntest('x', () => {\n  const d = maxDiff(out.adjusted, c.adjusted);\n  worst = Math.max(worst, d);\n  assert.ok(d <= TOL, `max diff ${d}`);\n});";
  const calls = findJudgedCalls(src, findHelpers(src));
  assert.deepEqual(calls.map(c => [c.kind, c.call, c.limit]), [['judge', 'd', 'TOL']]);
  assert.ok(instrument(src, [], calls).includes('assert.ok(globalThis.__tallyEvidence.judge(d, (TOL), false) , `max diff ${d}`);'));
});

// ---- review round 2 (28 Nov 2026): a row that names several statistics, and a method text taken from another test's title
test('round 2: a row naming several statistics is judged part by part; a part with no case of its own is "no outside reference found" and the row is not a full pass', () => {
  const checks = [mk('chi', 2.5, 2.5, { abs: 1e-9 }, { caseKey: 'f#kendallW', caseId: 'kendallW', fn: 'kendallW' })];
  const parts = lib.partResults({ id: '6.7', name: 'Epsilon squared, Kendall W' }, checks, { 'Epsilon squared': 'epsilon', 'Kendall W': 'kendallW' }, false);
  assert.deepEqual(parts.map(p => [p.name, p.result, p.cases]), [['Epsilon squared', 'NO OUTSIDE REFERENCE FOUND', 0], ['Kendall W', 'PASS', 1]]);
  assert.equal(lib.rowResult('PASS', parts), 'PASS IN PART');
  assert.equal(lib.rowResult('PASS', [{ result: 'PASS' }, { result: 'PASS' }]), 'PASS');
  assert.equal(lib.rowResult('PASS', [{ result: 'PASS' }, { result: 'HAND-WRITTEN CHECK' }]), 'PASS IN PART');
  assert.equal(lib.rowResult('HAND-WRITTEN CHECK', [{ result: 'HAND-WRITTEN CHECK' }, { result: 'NO OUTSIDE REFERENCE FOUND' }]), 'HAND-WRITTEN CHECK');
  assert.equal(lib.rowResult('PASS', undefined), 'PASS');
  // a part may also be shown by the name of a checked value inside a case of the row
  const byValue = lib.partResults({ id: '1.3', name: 'Skewness, kurtosis' }, [mk('skewness', 2.5, 2.5, { abs: 1e-9 }), mk('se', 1.5, 1.5, { abs: 1e-9 })], { Skewness: 'skew', kurtosis: 'kurt' }, false);
  assert.deepEqual(byValue.map(p => [p.result, p.values]), [['PASS', 1], ['NO OUTSIDE REFERENCE FOUND', 0]]);
});
test('round 2: the page and the index name each part with its own result', () => {
  const built = lib.buildCaseFile({ id: '6.7', name: 'Epsilon squared, Kendall W' }, [mk('chi', 2.5, 2.5, { abs: 1e-9 }, { caseKey: 'f#kendallW', caseId: 'kendallW', fn: 'kendallW' })]);
  const parts = [{ name: 'Epsilon squared', result: 'NO OUTSIDE REFERENCE FOUND', cases: 0, values: 0 }, { name: 'Kendall W', result: 'PASS', cases: 1, values: 1 }];
  const page = lib.renderPage({ row: { id: '6.7', name: 'Epsilon squared, Kendall W' }, result: 'PASS IN PART', parts, caseFile: built.file, obtained: built.obtained, recorded: built.recorded, runs: [], searched: [], how: [] }, { date: 'd', commit: 'c', node: 'n' });
  assert.ok(page.split('\n')[2].startsWith('**PASS IN PART**: 1 of 2 parts')); assert.ok(!page.split('\n')[2].startsWith('**PASS**'));
  assert.ok(page.includes('| Epsilon squared | no outside reference found |')); assert.ok(page.includes('| Kendall W | pass |'));
  const index = lib.renderIndex({ '6.7': { id: '6.7', name: 'Epsilon squared, Kendall W', result: 'PASS IN PART', reference: 'R 4.3.3', cases: 1, values: 1, notJudged: 0, parts } }, { date: 'd', commit: 'c' }, [{ id: '6.7', name: 'Epsilon squared, Kendall W' }]);
  assert.ok(index.includes('| pass in part | 1 |')); assert.ok(index.includes('pass in part: Kendall W pass; Epsilon squared no outside reference found'));
});
test("round 2: a case's method is what the stored case says about itself, never the title of the test that happened to read it", () => {
  assert.equal(lib.methodText({ fn: 'share' }, 'scatter: line, bands, Pearson and Spearman match statsmodels', 'holder.3'), 'share');
  assert.equal(lib.methodText({}, 'scatter: line, bands, Pearson and Spearman', 'holder.3'), 'holder.3');
});
