// Job 2c (12 November 2026): one sex more variable (Drobniak and others 2024). Tally's analysis (analyse.js
// twowayBySex) against statsmodels and SciPy (fixtures/sexsd-refs.json, from make_sexsd_refs.py), the generator's
// per-sex spread (dummy.js), the option's figures (power.js) against an independent NumPy simulation, and the words.
// Run from tally/:  node --test tools/session-tester/test/sexsd.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, D, A, PW, N, P, S } = load(), fx = resolve(import.meta.dirname, 'fixtures');
const cases = JSON.parse(readFileSync(resolve(fx, 'sexsd-cases.json'), 'utf8')), refs = JSON.parse(readFileSync(resolve(fx, 'sexsd-refs.json'), 'utf8'));
const close = (g, w, what, rel = 1e-6) => [].concat(g).forEach((x, i) => { const y = [].concat(w)[i]; assert.ok(Math.abs(x - y) <= Math.max(1e-9, rel * Math.abs(y)), `${what}: Tally ${x}, reference ${y}`); });
const sides = ['side A', 'side B'], W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const facts = x => Object.assign({ differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, kind: 'number' }, x);

for (const [name, c] of Object.entries(cases)) test(`${name}: each contrast against statsmodels (OLS for each sex, and WLS on the cells)`, () => {
  const m = A.twowayBySex(c.cells), f = refs.cases[name];
  assert.ok(m.ok, m.message);
  close(m.sd, f.sd, 'SD of each sex'); close(m.dfSex, f.dfSex, 'df of each sex');
  for (const [k, r] of [['side', f.side], ['side', f.side_wls], ['inter', f.inter], ['inter', f.inter_wls], ['sex', f.sex]]) {
    close(m[k].est, r.est, k + ' estimate'); close(m[k].se, r.se, k + ' SE'); close(m[k].df, r.df, k + ' df'); close(m[k].t, r.t, k + ' t'); close(m[k].p, r.p, k + ' p');
  }
});
test('run(): the two-way choice with sexSpread gives the per-sex lines, and the side p first', () => {
  const ch = Object.assign(C.choose(facts({ sexQ: 'yes' })), { sexSpread: true });
  assert.equal(ch.id, 'twoway');
  const d = D.make({ kind: 'number', sides, effects: [0, 2], sizes: [8, 8], sexes: true, typical: 30, sd: 3, seed: 9, sexSd: PW.sexSdOf(1.73, true, 'female') });
  const r = A.run(d, sides, ch, 'sex');
  assert.ok(r.ok, r.message); assert.match(r.test, /spread of its own for each sex/);
  assert.equal(PW.pOf(r), r.lines.find(l => l[0] === 'p')[1]);
  assert.ok(r.lines.some(l => /df \(Satterthwaite\)/.test(l[0])));
  // without the flag: the usual two-way ANOVA, unchanged
  assert.ok(A.run(d, sides, Object.assign({}, ch, { sexSpread: false }), 'sex').lines.some(l => l[0] === 'side: F, df, p'));
});
test('twowayBySex refuses what it cannot measure', () => {
  assert.equal(A.twowayBySex([[[1], [2]], [[3], [4]]]).ok, false);           // one value a cell: no spread for either sex
  assert.equal(A.twowayBySex([[[1, 1], [2, 3]], [[1, 1], [4, 6]]]).ok, false); // females with no spread at all
  assert.equal(A.twowayBySex([[[1, 2], []], [[3, 4], [5, 6]]]).ok, false);     // an empty cell
});
test('dummy.js: without the option, or with 1 and 1, the data are exactly as before', () => {
  for (const spec of [{ kind: 'number', sides, effects: [0, 2], sizes: [9, 10], sexes: true, sexShare: 0.2, typical: 30, sd: 3, seed: 5 },
    { kind: 'number', start: true, sides, effects: [0, 2], sizes: [9, 10], sexes: true, typical: 30, sd: 3, rho: 0.6, seed: 6 },
    { kind: 'score', sides, effects: [0, 1], holders: [4, 4], per: 4, icc: 0.2, sexes: true, typical: 3, sd: 1, lowest: 1, highest: 5, seed: 7 }]) {
    assert.equal(JSON.stringify(D.make(Object.assign({}, spec, { sexSd: { female: 1, male: 1 } }))), JSON.stringify(D.make(spec)));
  }
});
test('dummy.js: the spread of each sex is as asked, the average variance held, the holder part untouched', () => {
  const sdOf = (d, sex) => { const xi = d.columns.indexOf('sex'), vi = d.columns.indexOf('value'); return S.sd(d.rows.filter(r => r[xi] === sex).map(r => r[vi])); };
  const big = { kind: 'number', sides, effects: [0, 0], sizes: [20000, 20000], sexes: true, typical: 0, sd: 1, digits: 6, seed: 11 };
  const held = D.make(Object.assign({}, big, { sexSd: PW.sexSdOf(1.73, true, 'female') })), f = sdOf(held, 'female'), m = sdOf(held, 'male');
  assert.ok(Math.abs(f / m - 1.73) < 0.03, `ratio ${f / m}`); assert.ok(Math.abs((f * f + m * m) / 2 - 1) < 0.02, `average variance ${(f * f + m * m) / 2}`);
  const raised = D.make(Object.assign({}, big, { sexSd: PW.sexSdOf(1.44, false, 'male') }));
  assert.ok(Math.abs(sdOf(raised, 'female') - 1) < 0.02 && Math.abs(sdOf(raised, 'male') - 1.44) < 0.03);
  // with holders: the holders' means vary as before (the share between holders is not scaled)
  const H = { kind: 'number', sides, effects: [0, 0], holders: [3000, 3000], per: 2, icc: 0.5, sexes: true, typical: 0, sd: 1, digits: 6, seed: 12 };
  const hm = d => { const hi = d.columns.indexOf('holder'), vi = d.columns.indexOf('value'), by = {}; d.rows.forEach(r => (by[r[hi]] = by[r[hi]] || []).push(r[vi])); return Object.values(by).map(S.mean); };
  const v0 = S.sd(hm(D.make(H))) ** 2, v1 = S.sd(hm(D.make(Object.assign({}, H, { sexSd: PW.sexSdOf(1.73, true, 'female') })))) ** 2;
  // a holder mean of one female and one male: 0.5 + (0.5 / 4) x (f^2 + m^2) = 0.75 for both, the average variance held
  assert.ok(Math.abs(v0 - 0.75) < 0.04 && Math.abs(v1 - 0.75) < 0.04, `${v0} ${v1}`);
});
test('sexSdOf: the held average and the raised setting', () => {
  const h = PW.sexSdOf(1.44, true, 'male'); close((h.female ** 2 + h.male ** 2) / 2, 1, 'average variance'); close(h.male / h.female, 1.44, 'ratio');
  const r = PW.sexSdOf(1.73, false, 'female'); assert.deepEqual([r.female, r.male], [1.73, 1]);
});
test('power: the option adds its figures only when asked, and the pooled null only for the two-way model', () => {
  const spec = { kind: 'number', sides, effects: [0, 1.5], sizes: [8, 8], sexes: true, typical: 30, sd: 3, seed: 31, digits: 6 };
  const two = Object.assign(C.choose(facts({ sexQ: 'yes' })), { sexSpread: true }), add = C.choose(facts({ sexQ: 'allow' }));
  const keys = pl => pl.points.map(p => p.key);
  assert.ok(!keys(PW.plan({ spec, sides, choice: add, f2: 'sex', analysisOk: true })).includes('sexsd'));
  assert.ok(!keys(PW.plan({ spec, sides, choice: add, f2: 'sex', analysisOk: true, sexMore: 'female' })).includes('sexsd'), 'no sexSd in the spec: nothing added');
  const sp = Object.assign({}, spec, { sexSd: PW.sexSdOf(1.73, true, 'female') });
  const ka = keys(PW.plan({ spec: sp, sides, choice: add, f2: 'sex', analysisOk: true, sexMore: 'female' })), kt = keys(PW.plan({ spec: sp, sides, choice: two, f2: 'sex', analysisOk: true, sexMore: 'female' }));
  assert.equal(ka.filter(k => k === 'sexsd').length, 4); assert.ok(!ka.includes('sexnull')); assert.ok(kt.includes('sexnull'));
});
// Monte Carlo agreement: within 3 x sqrt(SE1^2 + SE2^2), as the files state.
const agree = (a, b, what) => { const tol = 3 * Math.sqrt(a.se ** 2 + b.se ** 2); assert.ok(Math.abs(a.power - b.power) <= tol, `${what}: Tally ${a.power}, NumPy ${b.power}, allowed ${tol.toFixed(4)}`); };
test('power: the per-sex analysis against an independent NumPy simulation (alike, held 1.73, raised 1.73; the nulls at 5 a side)', () => {
  const two = Object.assign(C.choose(facts({ sexQ: 'yes' })), { sexSpread: true });
  for (const r of refs.power) {
    const spec = { kind: 'number', sides, effects: [0, r.effect], sizes: [r.n, r.n], sexes: true, typical: 30, sd: r.sd, digits: 6, seed: 4242, sexSd: { female: r.sdFemale, male: r.sdMale } };
    const ch = r.analysis === 'pooled' ? Object.assign({}, two, { sexSpread: false }) : two;
    // the reference alternates the sexes over the whole dataset, as the generator does (with an odd n: 3 and 2 on one side, 2 and 3 on the other)
    const t = PW.share(spec, sides, ch, 'sex', 4000, PW.baseSeed(4242));
    assert.equal(t.failed, 0); agree(t, r, `${r.analysis}, n ${r.n}, SDs ${r.sdFemale.toFixed(3)} and ${r.sdMale.toFixed(3)}, effect ${r.effect}`);
  }
});
test('numbers.js: the question is offered only for a number or a score with a sex column, and only listed answers count', () => {
  const esc = s => String(s);
  assert.match(N.screen({ kind: 'number', box: {}, measure: 'weight', given: 'x', sexAsk: true }, esc), /data-nb="sexsd"/);
  assert.doesNotMatch(N.screen({ kind: 'number', box: {}, measure: 'weight', given: 'x', sexAsk: false }, esc), /sexsd/);
  assert.doesNotMatch(N.screen({ kind: 'yesno', box: {}, measure: 'weight', given: 'x', sexAsk: true }, esc), /sexsd/);
  assert.equal(N.resolve('number', { sexsd: 'male' }).sexsd, 'male');
  assert.equal(N.resolve('number', { sexsd: '<b>x' }).sexsd, null);
  assert.equal(N.resolve('yesno', { sexsd: 'male' }).sexsd, null);
});
test('the interaction rule: per-level effects, the averaged effect and the difference with intervals, against statsmodels', () => {
  const two = Object.assign(C.choose(facts({ sexQ: 'yes' })), {}), lines = r => Object.fromEntries(r.lines.map(l => [l[0], l[1]]));
  assert.equal(two.planned2, true); assert.match(two.why, /No interaction p value decides/); assert.doesNotMatch(two.why, /first, whether/);
  for (const [name, c] of Object.entries(cases)) {
    const f = refs.cases[name], m = A.twowayBySex(c.cells);
    m.within.forEach((w, i) => { close(w.est, f.within[i].est, name + ' within est'); close(w.ci, f.within[i].ci, name + ' within ci'); close(w.p, f.within[i].p, name + ' within p'); });
    // the pooled two-way, through run() on a dataset built from the same cells
    const rows = [], cols = ['id', 'side', 'sex', 'value']; let id = 0;
    c.cells.forEach((rw, i) => rw.forEach((cell, j) => cell.forEach(v => rows.push(['S' + (++id), sides[i], ['female', 'male'][j], v]))));
    const r = A.run({ columns: cols, rows }, sides, two, 'sex'), L = lines(r), k = Object.keys(L);
    assert.ok(r.ok, r.message);
    const get = re => L[k.find(x => re.test(x))];
    close([get(/averaged over the levels/)[0], ...get(/averaged over the levels/)[1]], [f.pooled.avg.est, ...f.pooled.avg.ci], name + ' averaged');
    close([get(/within sex female/)[0], ...get(/within sex female/)[1]], [f.pooled.within[0].est, ...f.pooled.within[0].ci], name + ' female');
    close([get(/within sex male/)[0], ...get(/within sex male/)[1]], [f.pooled.within[1].est, ...f.pooled.within[1].ci], name + ' male');
    const d = get(/the interaction\)/); close([d[0], ...d[1], d[2]], [f.pooled.inter.est, ...f.pooled.inter.ci, f.pooled.inter.p], name + ' interaction');
    // one calculation: the interaction p equals the two-way F test's, and "excludes zero" agrees with p below 0.05
    close(d[2], L['interaction: F, df, p'][2], name + ' interaction p against F');
    assert.equal(d[1][0] > 0 || d[1][1] < 0, d[2] < 0.05);
    const reading = get(/reading of the difference/);
    assert.equal(/EXPLORATORY/.test(reading), d[2] < 0.05, name + ': ' + reading);
    assert.equal('warning' in L, L[k.find(x => /within sex female/.test(x))][0] * L[k.find(x => /within sex male/.test(x))][0] < 0);
  }
});
test('the interaction rule: not planned, no claim; opposite effects, a warning', () => {
  const two = Object.assign(C.choose(facts({ sexQ: 'yes' })), { planned2: false });
  const rows = []; let id = 0; const put = (s, x, vs) => vs.forEach(v => rows.push(['S' + (++id), s, x, v]));
  put('side A', 'female', [10, 11, 10.5, 9.5]); put('side B', 'female', [20, 21, 20.5, 19.5]); put('side A', 'male', [20, 21, 20.5, 19.5]); put('side B', 'male', [10, 11, 10.5, 9.5]);
  const L = Object.fromEntries(A.run({ columns: ['id', 'side', 'sex', 'value'], rows }, sides, two, 'sex').lines);
  assert.match(L['reading of the difference (fixed before the data; no p value switches it)'], /^no claim: the interval of the difference excludes zero, but sex was not asked about/);
  assert.match(L.warning, /opposite ways/);
});
// Job X (12 November 2026; job G2's real fault): with several results, the family's choices were copied before the
// flag was set, so runSeveral took the pooled ANOVA. Each result of the family, flagged as engine.js now flags it,
// against statsmodels (the per-sex OLS of make_sexsd_refs.py, and multipletests' Holm).
test('several results: each result of the family gives each sex a spread of its own, against statsmodels', () => {
  const sev = JSON.parse(readFileSync(resolve(fx, 'sexsd-several.json'), 'utf8')).dataset;
  const items = [{ label: 'body weight', kind: 'number', role: 'main' }, { label: 'fat mass', kind: 'number', role: 'main' }];
  const ch = C.choose(facts({ sexQ: 'yes', several: { rule: 'one', items } }));
  assert.equal(ch.family.items.length, 2); assert.ok(ch.family.items.every(it => it.choice.id === 'twoway'));
  const flag = on => Object.assign({}, ch.family, { items: ch.family.items.map(it => Object.assign({}, it, { choice: Object.assign({}, it.choice, { sexSpread: on }) })) });
  const r = A.runSeveral(sev, sides, flag(true), 'sex'), pooled = A.runSeveral(sev, sides, flag(false), 'sex');
  assert.ok(r.ok, r.message);
  ['body weight', 'fat mass'].forEach(l => assert.ok(r.lines.some(x => x[0] === `${l}: test` && /spread of its own for each sex/.test(x[1])), l));
  assert.ok(!r.lines.some(x => /side: F, df, p/.test(x[0])), 'no pooled F line');
  close(r.family.ps, refs.several.p, 'side p of each result'); close(r.family.adj, refs.several.holm, 'Holm-adjusted p');
  assert.ok(pooled.family.ps.every((p, i) => Math.abs(p - refs.several.p[i]) > 1e-4), 'the pooled analysis differs');
});
test('several results: the walked mice-sexsd files analyse each result with a spread for each sex (FILESDIR)', { skip: !process.env.FILESDIR }, () => {
  const t = readFileSync(resolve(process.env.FILESDIR, 'tally-T01-mice-sexsd-prompt2.txt'), 'utf8');
  assert.doesNotMatch(t, /side: F, df, p/); assert.match(t, /spread of its own for each sex/);
});
test('power: the pooled null clears the per-sex flag on every result of a family, and leaves the choice as it was (job X)', () => {
  const items = [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'result 2', kind: 'number', role: 'main' }];
  const ch = C.choose(facts({ sexQ: 'yes', several: { rule: 'one', items } }));
  ch.sexSpread = true; ch.family.items.forEach(it => { it.choice = Object.assign({}, it.choice, { sexSpread: true }); });
  const outcomes = items.map(it => ({ col: it.label, role: 'main', kind: 'number', typical: 30, sd: 3, effects: [0, 1.5] }));
  const spec = { kind: 'number', sides, effects: [0, 1.5], sizes: [8, 8], sexes: true, typical: 30, sd: 3, seed: 31, digits: 6, rOut: 0.5, outcomes, sexSd: PW.sexSdOf(1.73, true, 'female') };
  const pt = PW.plan({ spec, sides, choice: ch, f2: 'sex', analysisOk: true, sexMore: 'female' }).points.find(p => p.key === 'sexnull');
  assert.ok(pt, 'a sexnull point'); assert.equal(pt.choice.sexSpread, false);
  assert.ok(pt.choice.family.items.every(it => it.choice.sexSpread === false), 'every result pooled');
  assert.ok(ch.sexSpread && ch.family.items.every(it => it.choice.sexSpread === true), 'the original choice untouched');
});
