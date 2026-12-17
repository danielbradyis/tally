// Sex and gender in studies with people (sexgender.js). Run from tally/:
//   node --test tools/session-tester/test/sexgender.test.mjs
// References: test/fixtures/weaker-refs.json (statsmodels OLS and NumPy; make_weaker_refs.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const here = import.meta.dirname, { G, A, D, C } = load();
const J = f => JSON.parse(readFileSync(resolve(here, f), 'utf8'));
const plain = o => JSON.parse(JSON.stringify(o));

test('every wording carries a source and who objects, and no combined item is offered', () => {
  assert.equal(G.VARIANTS.length, 10);
  for (const v of G.VARIANTS) { for (const k of ['id', 'who', 'label', 'wording', 'source', 'objects']) assert.ok(v[k] && v[k].length > 2, v.id + ' ' + k); assert.match(G.note(v), /Source: .+ Who objects: /); assert.doesNotMatch(G.note(v), /—/); }
  // NASEM, the UK standard of October 2026, Sullivan and the Irish Census 2027 pilot are there
  for (const id of ['nasem', 'gss', 'sullivan', 'cso']) assert.ok(G.variant(id));
  assert.doesNotMatch(JSON.stringify(G.VARIANTS), /Mark all that apply|sex\/gender/i);   // OMB's single combined item
  assert.equal(G.variant('boygirl_child').id, 'boygirl'); assert.equal(G.variant('nope'), null); assert.equal(G.variant(null), null);
});

test('the screens in questions.json and the full session are the ones made from the list', () => {
  for (const f of ['../questions.json', '../examples/full-session.json']) {
    const q = J(f), s = id => q.screens.find(x => x.id === id);
    assert.deepEqual(s('h_form').options, plain(G.formOptions()), f);
    for (const id of ['h_concept', 'h_age', 'h_form', 'h_seen']) assert.deepEqual(s(id).when[0], { f: 'consent' });
    assert.deepEqual(s('h_seen').when.slice(1), [{ a: 'h_concept', is: ['gender', 'both'] }, { a: 'h_age', is: ['teen', 'child'] }]);
    // Job 1: the lot screen says "cannot give a fair comparison" only for fewer than two holders a side
    const x = s('x_s_lot'), note = x.options.find(o => o.id === 'cant').note;
    assert.doesNotMatch(x.text + x.lead, /cannot/); assert.match(note, /at least two on each side\. With fewer, Tally cannot give a fair comparison/);
    assert.deepEqual(s('o_donor_sex').options.map(o => o.id), ['f', 'm', 'my', 'both', 'no', 'later']);
  }
  // age bands: children are never offered an adult or a gender wording; 11 to 15 never an adult one
  const by = w => plain(G.formOptions().filter(o => o.when && o.when[0].is.includes(w)).map(o => o.id));
  assert.deepEqual(by('child'), ['boygirl_child', 'record']); assert.deepEqual(by('teen'), ['hbsc', 'yrbs', 'boygirl_teen']);
  assert.deepEqual(by('adult'), ['nasem', 'gss', 'sullivan', 'cso', 'usfed', 'lancet']); assert.deepEqual(by('nd'), by('adult'));
  for (const p of ['psychology', 'education', 'sports']) { const k = J(`../packs/${p}.json`).features; assert.equal(k.sexes, true); assert.equal(k.consent, true); }
  assert.equal(J('../packs/cells.json').features.donor_sex, true);
});

test('small categories: a term from 6 people, nobody dropped or renamed', () => {
  let r = G.terms({ woman: 20, man: 18, 'another term': 2 });
  assert.deepEqual(plain(r), { min: 6, term: ['woman', 'man'], described: ['another term'], inComparison: 40, dropped: 0 });
  r = G.terms({ woman: 6, man: 5 }); assert.deepEqual(plain(r.term), []); assert.deepEqual(plain(r.described), ['woman', 'man']);   // one category left: no term at all
  r = G.terms({ a: 6, b: 6, c: 6, d: 0 }); assert.deepEqual(plain(r.term), ['a', 'b', 'c']); assert.deepEqual(plain(r.described), []);
  r = G.terms({ a: 5, b: 9, c: 9 }, 5); assert.deepEqual(plain(r.term), ['a', 'b', 'c']); assert.equal(r.inComparison, 23);
  for (const bad of [null, [], {}, { a: -1 }, { a: 1.5 }, { a: '3' }]) assert.throws(() => G.terms(bad));
  assert.throws(() => G.terms({ a: 3 }, 0)); assert.throws(() => G.terms({ a: 3 }, 2.5));
});

test('shared tables: cells under 10 hidden under one mark, and more while they could be worked out', () => {
  let r = G.shared({ woman: 20, man: 18, 'another term': 2 });
  assert.deepEqual(plain(r.cells), [['woman', 20], ['man', 'not shown'], ['another term', 'not shown']]); assert.equal(r.total, 40); assert.equal(r.warn, true);
  r = G.shared({ a: 30, b: 12 }); assert.equal(r.warn, false); assert.deepEqual(plain(r.cells), [['a', 30], ['b', 12]]);
  r = G.shared({ a: 4, b: 3, c: 40 }); assert.deepEqual(plain(r.hidden), ['a', 'b']);   // two hidden already: no third
  r = G.shared({ a: 4, b: 0, c: 40 }); assert.deepEqual(plain(r.cells), [['a', 'not shown'], ['b', 0], ['c', 'not shown']]); assert.equal(r.total, 44);
  r = G.shared({ a: 4 }); assert.deepEqual(plain(r.hidden), ['a']); assert.equal(r.total, 'not shown');   // nothing left to hide: no total
  r = G.shared({ a: 1, b: 1, c: 40, d: 50 }); assert.deepEqual(plain(r.hidden), ['a', 'b', 'c']);   // two ones are given away by their sum
  r = G.shared({ a: 1, b: 1 }); assert.equal(r.total, 'not shown'); r = G.shared({ a: 1, b: 2, c: 40 }); assert.deepEqual(plain(r.hidden), ['a', 'b']);
  r = G.shared({ a: 4, b: 30 }, 5); assert.deepEqual(plain(r.cells), [['a', 'not shown'], ['b', 'not shown']]); assert.equal(r.total, 34);
  // the science review's cases: no mark tells a small cell from a further hidden one
  for (const c of [{ woman: 20, man: 10, other: 1 }, { a: 9, b: 9, c: 40 }, { a: 1, b: 10 }]) assert.ok(G.shared(c).cells.every(x => typeof x[1] === 'number' || x[1] === 'not shown'));
  assert.throws(() => G.shared({ a: 1 }, 0)); assert.throws(() => G.shared({ a: NaN }));
});

test('shared tables, every table of three cells from 0 to 25: no hidden cell can be worked out', () => {
  // The reader has the shown cells, the total when given, the mark, and that a hidden cell holds 1 or more.
  // Counted here by listing every way the hidden cells could add up, not by the rule's own shortcut.
  const ways = (sum, parts) => (parts === 1 ? (sum >= 1 ? 1 : 0) : Array.from({ length: Math.max(0, sum - 1) }, (_, i) => ways(sum - 1 - i, parts - 1)).reduce((a, b) => a + b, 0));
  let hiddenTables = 0;
  for (const t of [5, 10]) for (let a = 0; a <= 25; a++) for (let b = 0; b <= 25; b++) for (let c = 0; c <= 25; c++) {
    const r = G.shared({ a, b, c }, t), v = [a, b, c], h = r.cells.map((x, i) => (x[1] === 'not shown' ? i : -1)).filter(i => i >= 0);
    v.forEach((n, i) => { if (n > 0 && n < t) assert.ok(h.includes(i), `a cell of ${n} shown at ${t}`); if (n === 0) assert.ok(!h.includes(i)); });
    if (!h.length) { assert.equal(r.total, a + b + c); continue; }
    hiddenTables++;
    if (r.total === 'not shown') { assert.equal(h.length, v.filter(n => n > 0).length); continue; }   // only when nothing was left to hide
    assert.ok(ways(h.reduce((s, i) => s + v[i], 0), h.length) > 1, JSON.stringify([t, v]));
  }
  assert.ok(hiddenTables > 10000);
});

test('the weaker comparison: both figures against statsmodels and NumPy', () => {
  const cases = J('fixtures/weaker-cases.json'), refs = J('fixtures/weaker-refs.json');
  assert.equal(refs.versions.statsmodels, '0.15.0');
  for (const [name, c] of Object.entries(cases)) {
    const w = G.weaker(c.g0, c.g1), ref = refs.cases[name];
    for (const k of ['adjusted', 'slope', 'change', 'startGap']) assert.ok(Math.abs(w[k] - ref[k]) < 1e-9, `${name} ${k}: ${w[k]} against ${ref[k]}`);
  }
  assert.equal(G.weaker([{ x: 1, y: 2 }], [{ x: 1, y: 2 }, { x: 2, y: 3 }]), null);   // one on a side: nothing
  assert.equal(G.weaker(null, []), null); assert.equal(G.weaker([{ x: 1, y: NaN }, { x: 2, y: 1 }], [{ x: 1, y: 2 }, { x: 2, y: 3 }]), null);
  const flat = G.weaker([{ x: 5, y: 1 }, { x: 5, y: 2 }], [{ x: 5, y: 3 }, { x: 5, y: 5 }]);   // no spread at the start: no slope, said in words
  assert.equal(flat.flat, true); assert.equal(flat.change, 2.5); assert.equal(flat.adjusted, undefined);
  // 0.1 and 0.3 leave a rounding crumb in the sum of squares: still flat (science review)
  const crumb = G.weaker([0.1, 0.1, 0.1].map((x, i) => ({ x, y: [1, 2, 4][i] })), [0.3, 0.3, 0.3].map((x, i) => ({ x, y: [3, 5, 9][i] })));
  assert.equal(crumb.flat, true); assert.ok(Math.abs(crumb.change - (17 / 3 - 0.3 - (7 / 3 - 0.1))) < 1e-12); assert.equal(crumb.adjusted, undefined);
  assert.equal(G.weaker([{ x: 5, y: 1 }, { x: 5, y: 2 }], [{ x: 5, y: 3 }, { x: 6, y: 5 }]).flat, undefined);   // one side varies: a slope exists
});

test('the description carries the weaker figures only when asked, and never a test', () => {
  const sides = ['side A', 'side B'], d = D.make({ seed: 77, kind: 'number', start: true, sides, effects: [0, 3], sizes: [15, 15], typical: 50, sd: 8, rho: 0.6, tiedCols: ['site'] });
  const ch = C.choose({ differs: 'yes', kind: 'number', when: 'startend', words: {}, holders: {}, blocks: [], tied: [{ col: 'site', label: 'the site', kept: true }] });
  assert.equal(ch.describe, true); assert.equal(ch.start, true);
  const off = A.run(d, sides, ch), on = A.run(d, sides, Object.assign({}, ch, { weaker: true }));
  const labels = r => r.lines.map(l => l[0]);
  assert.ok(!labels(off).some(l => /allowing for the start value/.test(l))); assert.equal(off.weaker, undefined);
  assert.ok(labels(on).some(l => /^end-value difference allowing for the start value, side B minus side A .*described, not tested/.test(l)));
  assert.ok(labels(on).some(l => /^difference at the start/.test(l)));
  assert.equal(on.id, null); assert.equal(on.describeOnly, true); assert.equal(on.p, undefined);
  assert.doesNotMatch(JSON.stringify(on), /"p"|interval|standard error/i);
  const three = ['a', 'b', 'c'], d3 = D.make({ seed: 78, kind: 'number', start: true, sides: three, effects: [0, 1, 2], sizes: [8, 8, 8], typical: 50, sd: 8, rho: 0.6 });
  assert.equal(A.run(d3, three, Object.assign({}, ch, { k: 3, weaker: true })).weaker, undefined);   // two sides only
});

test('"Not sure" at h_concept plans sex as one question (L4c, 10 Dec 2026: the SAGER minimum) and opens the age and wording screens, not h_seen', () => {
  const s = G.summary({ people: true, concept: 'ns', age: 'adult', form: 'nasem' }).join('\n');
  assert.match(s, /The study needs: sex, as one question \(the answer was "Not sure"/);
  assert.match(s, /Wording chosen for the form/);
  assert.doesNotMatch(s, /special category data|Analysis: gender/);
  const Q = J('../questions.json'), when = id => Q.screens.find(x => x.id === id).when.find(w => w.a === 'h_concept').is;
  assert.ok(when('h_form').includes('ns')); assert.ok(when('h_age').includes('ns')); assert.ok(!when('h_seen').includes('ns'));
  assert.match(Q.screens.find(x => x.id === 'h_concept').more, /"Not sure" plans to ask their sex, as one question\. You can change this before the stamp\./);
});

test('the lines for file 2', () => {
  const s = f => G.summary(f).join('\n');
  assert.equal(G.summary({ people: false }).length, 0);
  assert.match(s({ people: false, donor: 'm' }), /cannot be analysed/); assert.match(s({ donor: 'my' }), /Y chromosome not checked/);
  assert.match(s({ donor: 'later' }), /will be determined/); assert.match(s({ donor: 'both' }), /independent donors/); assert.match(s({ donor: 'no' }), /not known;/);
  assert.equal(G.summary({ people: true }).length, 0);   // nothing answered
  assert.match(s({ people: true, concept: 'none' }), /neither sex nor gender.*must say why/);
  let t = s({ people: true, concept: 'sex', age: 'adult', form: 'gss' });
  assert.match(t, /UK statistics standard/); assert.match(t, /takes no side/); assert.doesNotMatch(t, /Analysis: gender|CAUTION/);
  t = s({ people: true, concept: 'both', age: 'teen', form: 'hbsc', seen: 'parent' });
  assert.match(t, /about 11 to 15/); assert.match(t, /CAUTION: someone other than/); assert.match(t, /given as "not shown"/); assert.match(t, /only from 6 people/); assert.match(t, /work out who is trans/);
  t = s({ people: true, concept: 'gender', age: 'child', form: 'record', seen: 'nd' });
  assert.match(t, /CAUTION: a gender question is planned for children under about 11/); assert.match(t, /not decided\./); assert.doesNotMatch(t, /who is trans|special category/);
  assert.match(s({ people: true, concept: 'gender', age: 'adult', form: 'sullivan' }), /asks about trans status or identity directly/);
  assert.doesNotMatch(s({ people: true, concept: 'gender', age: 'teen', form: 'yrbs', seen: 'anon' }), /CAUTION/);
  assert.match(s({ people: true, concept: 'sex', age: 'nd', form: 'own' }), /the trialist's own/); assert.match(s({ people: true, concept: 'sex', form: 'nd' }), /not decided\.\n/);
});
