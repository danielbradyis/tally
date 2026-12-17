// Audit items 2 and 3 (12 November 2026): what counts as one. A parent treated (the litter or the father is the
// unit), pooled readings (the pool), readings for a whole holder (the holder), pools inside shared holders (the
// holder). Every case against pandas, SciPy and statsmodels (fixtures/units-refs.json, made by make_units_refs.py),
// every branch of the rule in choice.js, power against a NumPy simulation, and the extra power figures.
// Run from tally/:   node --test tools/session-tester/test/units.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { UNITS } from './units-cases.mjs';
const { C, D, A, PW } = load(), fx = resolve(import.meta.dirname, 'fixtures');
const stored = JSON.parse(readFileSync(resolve(fx, 'units-cases.json'), 'utf8')).cases, refs = JSON.parse(readFileSync(resolve(fx, 'units-refs.json'), 'utf8'));
const close = (got, want, what, rel = 1e-6) => { const g = [got].flat(3), w = [want].flat(3); assert.equal(g.length, w.length, what); g.forEach((x, i) => assert.ok(Math.abs(x - w[i]) <= Math.max(1e-9, rel * Math.abs(w[i])), `${what}: Tally ${x}, reference ${w[i]}`)); };
const get = (r, start) => { const l = r.lines.find(l => l[0].startsWith(start)); assert.ok(l, `no line "${start}"`); return Array.isArray(l[1]) || typeof l[1] !== 'object' ? l[1] : Object.values(l[1]); };
const choose = c => { const ch = C.choose(c.facts); if (ch.summary && c.spec.holderCol) ch.unitCol = c.spec.holderCol; return ch; };

test('the stored datasets are those the generator makes today', () => {
  UNITS.forEach((c, i) => assert.equal(JSON.stringify(D.make(c.spec).rows), JSON.stringify(stored[i].dataset.rows), c.name));
});
test('every case agrees with pandas, SciPy and statsmodels', () => {
  UNITS.forEach((c, i) => {
    const ch = choose(c), r = A.run(D.make(c.spec), c.spec.sides, ch, 'second'), f = refs.cases[c.name];
    assert.ok(r.ok, c.name); assert.equal(ch.id, stored[i].choice.id, c.name);
    if (ch.id === 'welch') { close(get(r, 'n by side'), f.n, c.name + ' n'); close(get(r, 'difference in means'), f.diff, c.name + ' diff'); close(get(r, '95% interval'), f.ci, c.name + ' ci'); close(get(r, 't'), f.t, c.name + ' t'); close(get(r, 'df (Welch)'), f.df, c.name + ' df'); close(get(r, 'p'), f.p, c.name + ' p'); }
    else if (ch.id === 'welchanova') { close(get(r, 'F (Welch)'), f.F, c.name + ' F'); close(get(r, 'df'), f.df, c.name + ' df'); close(get(r, 'p'), f.p, c.name + ' p'); close(get(r, 'n by side'), f.n, c.name + ' n'); }
    else if (ch.id === 'mannwhitney') { close(get(r, 'U ('), f.U, c.name + ' U'); close(get(r, 'p'), f.p, c.name + ' p'); }
    else if (ch.id === 'ancova' || ch.id === 'additive') { close(get(r, 'adjusted difference'), f.diff, c.name + ' diff'); close(get(r, '95% interval'), f.ci, c.name + ' ci'); close(get(r, 't'), f.t, c.name + ' t'); close(get(r, 'df'), f.df, c.name + ' df'); close(get(r, 'p'), f.p, c.name + ' p'); }
    else if (ch.id === 'fisher') { assert.equal(JSON.stringify(get(r, 'table')), JSON.stringify(f.table), c.name); close(get(r, 'p'), f.p, c.name + ' p'); }
    else assert.fail('no reference for ' + ch.id);
  });
});
test('the rule: the litter or father is the holder, a row is a unit, and what cannot be done is refused', () => {
  const by = n => UNITS.find(c => c.name === n), ch = n => choose(by(n));
  // a parent treated: one value per litter, both sexes averaged inside it (the mice cage rule does not apply to litters)
  let r = ch('litter-mean'); assert.equal(r.label, 'C38 with C32, then row 1'); assert.equal(r.sexWithin, true); assert.match(r.name, /^One value per litter \(the sexes averaged\)/);
  assert.match(ch('father-count').name, /^One value per father/); assert.equal(ch('father-count').summary, 'mean', 'the C38 rule since job D: the mean for counts too');
  assert.equal(ch('litter-ancova').label, 'C38 with C32, then C35'); assert.equal(ch('litter-share').summary, 'share');
  // a time until something happens, with litters: no method in Tally (no frailty model), so no test
  // 19 November 2026: a time with the litter as holder: the share with the event by the end per litter
  assert.ok(C.choose({ ...by('litter-mean').facts, kind: 'time' }).timeShare);
  // a row is one unit: the label and the name say so
  r = ch('pool-welch'); assert.equal(r.label, 'one value per pool, then row 1'); assert.match(r.name, /^One reading per pool, then Welch/);
  r = ch('whole-c32-start'); assert.equal(r.label, 'C43, then C32 with C35'); assert.ok(r.coverage.includes('C43')); assert.equal(JSON.stringify(r.blocks.map(b => b.col)), '["sex"]');
  // a whole holder with both sexes: sex cannot be allowed for inside one reading; said, and left out
  r = ch('whole-mixed'); assert.equal(r.id, 'welch'); assert.match(r.cautions.join(' '), /Sex is not allowed for: each reading is for a whole team/);
  // a pooled yes or no is group testing: no test
  r = C.choose({ ...by('pool-welch').facts, kind: 'yesno' }); assert.equal(r.id, null); assert.match(r.unsupported, /A pooled yes or no says whether any of the mice in the pool had it/);
  assert.equal(ch('whole-yesno').id, 'fisher', 'a whole-cage yes or no is one reading per cage, not pooled');
  // fewer than 2 units a side: no test; fewer than 4: a caution
  r = C.choose({ ...by('pool-welch').facts, rowUnit: { ...by('pool-welch').facts.rowUnit, perSide: 1 } }); assert.equal(r.id, null); assert.match(r.unsupported, /fewer than 2 pools on each side/);
  r = C.choose({ ...by('pool-welch').facts, rowUnit: { ...by('pool-welch').facts.rowUnit, perSide: 3 } }); assert.match(r.cautions.join(' '), /Only 3 pools on each side.*fewer than 4/);
  // the engine's notes: the reason starts with what counts as one; assumptions and cautions are carried
  r = C.choose({ ...by('litter-mean').facts, unitNote: 'NOTE.', unitAssumed: ['ASSUMED.'], unitCautions: ['CAUTION.'] });
  assert.match(r.why, /^NOTE\. /); assert.ok(r.assumed.includes('ASSUMED.')); assert.ok(r.cautions.includes('CAUTION.'));
  // a crossover ignores the row unit (each one is its own comparison)
  assert.equal(C.choose({ ...by('pool-welch').facts, cross: 'both' }).id, 'xover');   // job J: the crossover with the period as a term
});
// Tally's power against the reference: within 3 combined Monte Carlo standard errors
const agree = (got, n, want, runs, what) => { const se = Math.sqrt(got * (1 - got) / n + want * (1 - want) / runs); assert.ok(Math.abs(got - want) <= 3 * se, `${what}: Tally ${got}, reference ${want} (3 SE ${(3 * se).toFixed(3)})`); };
const litterSpec = (m, d) => ({ kind: 'number', sides: ['side A', 'side B'], effects: [0, d], holders: [m, m], per: 4, typical: 0, sd: 1, digits: 6, icc: 0.45, holderCol: 'litter', holderPrefix: 'L', seed: 77 });
const litterCh = m => { const c = C.choose({ differs: 'yes', cross: 'one', amounts: 'one', when: 'end', kind: 'number', sexApart: false, holders: { shared: true, H: 2 * m, perSide: m, per: 4 }, words: { subjects: 'mice', subject: 'mouse', holder: 'litter', holders: 'litters' } }); c.unitCol = 'litter'; return c; };
test('power with litters as the unit agrees with a NumPy simulation; counting pups as units gives false alarms several times too often', () => {
  const N = 4000, P = refs.power, sides = ['side A', 'side B'];
  let s = PW.share(litterSpec(6, 1.2), sides, litterCh(6), 'second', N, 11); agree(s.power, N, P['litter_6x4_d1.2'].power, P['litter_6x4_d1.2'].runs, '6 litters of 4, d 1.2');
  s = PW.share(litterSpec(10, 1.0), sides, litterCh(10), 'second', N, 12); agree(s.power, N, P['litter_10x4_d1'].power, P['litter_10x4_d1'].runs, '10 litters of 4, d 1');
  s = PW.share(litterSpec(6, 0), sides, litterCh(6), 'second', N, 13); agree(s.power, N, P['litter_6x4_d1.2'].null, P['litter_6x4_d1.2'].runs, 'null, 6 litters');
  // the error the change removes: the same litters, every pup counted (Welch's t on the rows)
  const pups = C.choose({ differs: 'yes', cross: 'one', amounts: 'one', when: 'end', kind: 'number' });
  s = PW.share(litterSpec(6, 0), sides, pups, 'second', N, 14); agree(s.power, N, P.pups_6x4.null, P.pups_6x4.runs, 'pups as units, null'); assert.ok(s.power > 0.15, 'several times 5%');
  s = PW.share({ ...litterSpec(6, 0), per: 8 }, sides, pups, 'second', N, 15); agree(s.power, N, P.pups_6x8.null, P.pups_6x8.runs, 'pups as units, 8 a litter, null');
});
test('pooled readings: the optimistic figure with the SD of single subjects agrees with the noncentral t', () => {
  const N = 4000, spec = { kind: 'number', sides: ['side A', 'side B'], effects: [0, 1], sizes: [6, 6], typical: 0, sd: 0.5, digits: 6, idPrefix: 'P', seed: 78 };
  const ch = C.choose(UNITS.find(c => c.name === 'pool-welch').facts), s = PW.share(spec, spec.sides, ch, 'second', N, 21), want = refs.power.pools_6_sd_half_d1.power;
  // Welch's t against Student's at equal n: allow 1.5 points for the test, beyond the Monte Carlo error
  assert.ok(Math.abs(s.power - want) <= 3 * Math.sqrt(s.power * (1 - s.power) / N) + 0.015, `Tally ${s.power}, SciPy ${want}`);
});
test('the extra figures: an answer not given gets its own power figure; with the pool size not decided, only those', () => {
  const c = UNITS.find(x => x.name === 'pool-welch'), ch = C.choose(c.facts), spec = { ...c.spec, typical: 20, sd: 2 };
  const alts = [2, 3, 5].map(m => ({ key: 'pool' + m, title: 'with pools of ' + m, choice: ch, spec: { ...spec, sizes: [Math.floor(24 / m), Math.floor(24 / m)] } }));
  let pl = PW.plan({ spec, sides: spec.sides, choice: ch, f2: 'second', illustrative: false, analysisOk: true, alts, noMain: 'No power statement for the study as planned: the pool size.', sims: 200 });
  assert.equal(pl.ok, false); assert.equal(pl.points.length, 3);
  let w = PW.run(pl); assert.equal(w.ok, false); assert.match(w.why, /pool size/); assert.equal(w.alts.map(a => a.key).join(), 'pool2,pool3,pool5');
  assert.ok(w.alts[0].power > w.alts[2].power, 'more pools, more power');
  // illustrative numbers: no figure at all
  assert.equal(PW.plan({ spec, sides: spec.sides, choice: ch, illustrative: true, alts, noMain: 'x' }).points, undefined);
  // with a main figure: the alts are extra figures beside it
  pl = PW.plan({ spec, sides: spec.sides, choice: ch, f2: 'second', illustrative: false, analysisOk: true, alts: alts.slice(0, 1), sims: 200 });
  w = PW.run(pl); assert.equal(w.ok, true); assert.equal(w.alts.length, 1); assert.ok(w.main.power >= 0);
});
// The walked files (outside.mjs passes FILESDIR): the litter, pool and whole-cage walks say what counts as one.
const dir = process.env.FILESDIR;
test('the walked files say what counts as one, and file 1 stays blind', { skip: (!dir || !existsSync(dir)) && 'needs FILESDIR (set by outside.mjs after the walks)' }, () => {
  const read = n => readFileSync(resolve(dir, n), 'utf8');
  const want = { 'mice-litter': [/Row: C38 with C32, then C35/, /their mother does\. Every mouse of one litter shares/, /each litter counts as one\. You will have 6 litters/, /id\tside\tlitter\tsex\t/, /share of the variation between litters 0\.45/],
    'mice-pool': [/Row: one value per pool, then C32 with C35/, /Each pooled reading counts as one: 4 mice to a pool/, /Power if the SD stated is that of single mice/, /\nP001\t/],
    'mice-whole': [/Row: C43, then C32 with C35/, /taken for each whole cage, so each cage counts as one/, /\nH001\t/, /which cages get/] };
  for (const [tag, res] of Object.entries(want)) {
    const two = read(`tally-T01-${tag}-prompt2.txt`), one = read(`tally-T01-${tag}.txt`);
    res.forEach(re => assert.match(two, re, tag + ' ' + re));
    assert.doesNotMatch(one, /Row: |Welch|ANCOVA|additive model|Lazic/, tag + ': file 1 names no test');
    assert.ok(readdirSync(dir).includes(`context-${tag}.json`));
  }
  // the pool size not decided: no figure of what the study can show, anywhere (science review, 12 November)
  const u1 = read('tally-T01-mice-undecided.txt'), u2 = read('tally-T01-mice-undecided-prompt2.txt');
  for (const t of [u1, u2]) assert.doesNotMatch(t, /It can show a change/);
  assert.match(u2, /P1\. Power with pools of 2: 12 pooled readings on each side/); assert.doesNotMatch(u2, /if a parent gets it/);
  // not sure about whole-cage readings, cages drawn: the figure "if for each" keeps the cages as the unit
  assert.match(read('tally-T01-mice-whole-prompt2.txt'), /if body weight is taken for each mouse: the cages are still what is drawn[^\n]*: \d+\.\d%, about/, 'a figure, not only a title');
});
