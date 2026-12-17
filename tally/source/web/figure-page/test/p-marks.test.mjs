// Job p-marks-layout (5 Dec 2026). DECISIONS 5 Dec: "P on figures: user picks Exact, Stars (* to ****) or Off; only typed fake P
// blocked". Daniel, 5 Dec 2026: "label rows and columns". The choice on Graph & Stats, saved with the figure (old files: Exact),
// the stars from the bracket's own P with their levels in the caption, Off with no brackets; the layout boxes named.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTabs, mkApi, walk, labels } from './harness.mjs';
import { STUDIES } from './fixtures/studies.mjs';

const L = loadTabs(), M = L.P.model, F = L.F;
const words = c => c.map(x => x.text).join('');
const marks = svg => [...svg.matchAll(/<g data-el="pairs">(.*?)<\/g>/g)].flatMap(m => [...m[1].matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(t => t[1].replace(/<[^>]+>/g, '').replace(/ /g, ' ')));
const seg = api => [...walk({ kids: L.P.tabs.graph(api) })].find(n => n.a && n.a.class === 'sg' && n.kids.some(b => b.kids && b.kids[0] === 'Stars'));
const press = (api, w) => seg(api).kids.find(b => b.kids[0] === w).a.onclick();
const on = api => seg(api).kids.find(b => b.a['aria-pressed'] === 'true').kids[0];
const three = Object.assign({}, STUDIES.three, { planned: 'welch' });
const KEY = ' * P < 0.05, ** P < 0.01, *** P < 0.001, **** P < 0.0001; ns, P ≥ 0.05.';

test('the four star levels, each below its threshold; 0.05 or more is ns', () => {
  const s = F.make.starOf;
  assert.deepEqual([0.00009, 0.0001, 0.0009, 0.001, 0.009, 0.01, 0.049, 0.05, 0.5].map(s), ['****', '***', '***', '**', '**', '*', '*', 'ns', 'ns']);
});

test('Exact P, Stars, Off on Graph & Stats, beside Bracket ends: Exact at first; old files without pMarks open as Exact', () => {
  for (const study of [L.S, STUDIES.two, three]) {
    const api = mkApi(L, study);
    assert.deepEqual(seg(api).kids.map(b => b.kids[0]), ['Exact P', 'Stars', 'Off']);
    assert.equal(on(api), 'Exact P');
    const ws = [...labels(L.P.tabs.graph(api))];
    assert.equal(ws.indexOf('P value brackets') + 1, ws.indexOf('Exact P'), 'the choice is the P value brackets row');
    assert.ok(ws.indexOf('Bracket ends') > ws.indexOf('Off'));
    assert.equal(api.fig().panels[0].d.pMarks, undefined);
  }
});

test('Stars: each bracket shows the stars of its own P (Welch, Holm-adjusted), the levels in the caption; Exact again restores P', () => {
  for (const study of [L.S, STUDIES.two, three]) {
    const api = mkApi(L, study), exact = M.draw(api.fig(), study, F);
    const ps = exact.items.flatMap(it => it.pairs || []).map(p => p.p);
    assert.ok(ps.length, 'brackets drawn');
    press(api, 'Stars');
    assert.ok(api.fig().panels.every(p => p.d.pMarks === 'stars'), 'saved with the figure, every panel');
    const r = M.draw(api.fig(), study, F);
    assert.deepEqual(marks(r.svg).sort(), JSON.parse(JSON.stringify(r.items.flatMap(it => it.pairs || []).map(p => F.make.starOf(p.p)))).sort());
    assert.ok(!/P\s*[=<]/.test(marks(r.svg).join(' ')), 'no P text above the brackets');
    assert.ok(words(r.caption).endsWith(KEY), words(r.caption));
    assert.ok(r.caption.some(x => x.italic && x.text === 'P'), 'P in italic in the key');
    /* saved and opened again: a copy of the figure draws the same */
    const copy = JSON.parse(JSON.stringify(api.fig()));
    assert.equal(M.draw(copy, study, F).svg, r.svg);
    press(api, 'Exact P');
    assert.equal(api.fig().panels[0].d.pMarks, undefined);
    const back = M.draw(api.fig(), study, F);
    assert.equal(back.svg, exact.svg);
    assert.ok(!words(back.caption).includes('****'));
  }
});

test('Off: no brackets, no P, no stars key; the choice shows Off and comes back on Exact or Stars', () => {
  const api = mkApi(L, L.S);
  press(api, 'Stars'); press(api, 'Off');
  assert.equal(on(api), 'Off');
  const r = M.draw(api.fig(), L.S, F);
  assert.ok(!r.svg.includes('data-el="pairs"'));
  assert.ok(!/Brackets above|\*/.test(words(r.caption)), words(r.caption));
  assert.ok(![...labels(L.P.tabs.graph(api))].includes('Bracket ends'), 'no bracket ends without brackets');
  press(api, 'Stars');
  assert.equal(on(api), 'Stars');
  assert.ok(marks(M.draw(api.fig(), L.S, F).svg).length);
});

test('own data, two groups and three: the stars sentence of the Result page with the levels', () => {
  const a = mkApi(L, STUDIES.two); press(a, 'Stars');
  assert.match(words(M.draw(a.fig(), STUDIES.two, F).caption), /The stars above are from Welch's t-test: \* P < 0\.05, .*; ns, P ≥ 0\.05\.$/);
  const b = mkApi(L, three); press(b, 'Stars');
  assert.match(words(M.draw(b.fig(), three, F).caption), /Stars above are from Welch's t-test for each pair, Holm-adjusted: \* P < 0\.05/);
});

test('no choice where no Welch bracket is drawn: paired, ranks, ANOVA', () => {
  for (const k of ['paired', 'rank', 'three']) assert.equal(seg(mkApi(L, STUDIES[k])), undefined, k);
});

test('stars text is escaped and measured: the bracket text box is the stars, not "P = ..."', () => {
  const api = mkApi(L, L.S); press(api, 'Stars');
  const svg = M.draw(api.fig(), L.S, F).svg;
  assert.ok(/data-mark="stars"/.test(svg));
  assert.ok(!/<g data-el="pairs">[^]*?<tspan font-style="italic">P<\/tspan>/.test(svg));
});

test('layout boxes labelled Rows and Columns (no bare "1 × 2"); Line up axes in plain words', () => {
  const api = mkApi(L, L.S, { ui: { tab: 'page' } }), ws = [...labels(L.P.tabs.page(api))];
  for (const w of ['Rows', 'Columns', 'Line up axes']) assert.ok(ws.includes(w), w);
  const sel = [...walk({ kids: L.P.tabs.page(api) })].find(n => n.tag === 'select' && n.a['aria-label'] === 'Line up axes');
  assert.deepEqual([...walk(sel)].filter(n => n.tag === 'option').map(o => o.kids.join('')), ['Rows and columns', 'Rows only', 'Not lined up']);
  for (const w of ['Layout', 'Origin 0, 0', '×']) assert.ok(!ws.includes(w), w);
  const rows = [...walk({ kids: L.P.tabs.page(api) })].filter(n => n.a && (n.a['data-row'] === 'Rows' || n.a['data-row'] === 'Columns'));
  assert.equal(rows.length, 2, 'one row each');
  for (const r of rows) assert.equal([...walk(r)].filter(n => n.tag === 'input').length, 1);
});
