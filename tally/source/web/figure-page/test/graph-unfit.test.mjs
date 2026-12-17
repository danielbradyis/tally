// TF-G-4: choosing a graph that does not fit asks once; "Use it anyway" draws it and adds a note naming the problem,
// as text in the figure (so in every export, which writes the figure's SVG), and the note can be deleted; "Keep the
// current graph" changes nothing (job figure-fix, 5 Dec 2026). MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTabs, mkApi, walk } from './harness.mjs';
import { STUDIES } from './fixtures/studies.mjs';

const L = loadTabs(), G = L.P.graphTable;
const open = api => { for (let k = 0; k < 2; k++) { const m = [...walk({ kids: L.P.tabs.graph(api) })].find(n => n.a && /gmore/.test(n.a.class || '') && n.a['aria-expanded'] === 'false'); if (m) m.a.onclick(); } };
const tileOf = (api, id) => [...walk({ kids: L.P.tabs.graph(api) })].find(n => n.a && n.a['data-graph'] === id);

test('two groups, joined dots: asks once; Keep changes nothing', () => {
  const api = mkApi(L, STUDIES.two); open(api);
  const before = JSON.stringify(api.fig());
  tileOf(api, 'lines').a.onclick();
  assert.equal(api.ui.ask.id, 'lines'); assert.equal(api.ui.ask.why, G.REASONS.noneTwice);
  assert.equal(JSON.stringify(api.fig()), before, 'nothing changed while asking');
  L.P.unfitAnswer(api, false);
  assert.equal(api.ui.ask, null); assert.equal(JSON.stringify(api.fig()), before);
});
test('Use it anyway: the graph is drawn and the note is in the figure\'s SVG; Delete takes it away', () => {
  const api = mkApi(L, STUDIES.two); open(api);
  tileOf(api, 'lines').a.onclick(); L.P.unfitAnswer(api, true);
  const f = api.fig();
  assert.equal(f.panels[0].d.unitLines, true);
  assert.equal(f.notes.length, 1);
  assert.equal(f.notes[0].text, 'Joined dots with mean and 95% CI: this graph does not fit these data. No one was measured in more than one group.');
  const r = L.P.model.draw(f, STUDIES.two, L.F);
  assert.equal(r.ok, true);
  assert.match(r.svg, /data-el="note"/); assert.match(r.svg, /does not fit/);
  const plainH = L.P.model.draw(Object.assign({}, f, { notes: undefined }), STUDIES.two, L.F).h;
  assert.ok(r.h > plainH, 'the page grows to hold the note');
  const del = [...walk({ kids: L.P.tabs.graph(api) })].find(n => n.a && n.a['aria-label'] === 'Delete the note');
  assert.ok(del, 'a Delete button for the note'); del.a.onclick();
  assert.equal(api.fig().notes, undefined);
  assert.doesNotMatch(L.P.model.draw(api.fig(), STUDIES.two, L.F).svg, /data-el="note"/);
  assert.equal(api.fig().panels[0].d.unitLines, true, 'the graph stays');
});
test('the note goes when the panel takes a graph that fits; a text with markup is escaped', () => {
  const api = mkApi(L, STUDIES.two); open(api);
  tileOf(api, 'pairs').a.onclick(); L.P.unfitAnswer(api, true);
  assert.equal(api.fig().notes.length, 1);
  tileOf(api, 'box').a.onclick();
  assert.equal(api.fig().notes, undefined);
  const f = api.fig(); f.notes = [{ panel: 0, graph: 'pairs', text: '<script>x</script> & "q"' }];
  const r = L.P.model.draw(f, STUDIES.two, L.F);
  assert.doesNotMatch(r.svg, /<script>/); assert.match(r.svg, /&lt;script&gt;/);
});
test('every graph that does not fit in any row asks before it is drawn', () => {
  for (const [row, s] of Object.entries(STUDIES)) {
    if (row === 'relate') continue;
    const T = G.tiers(s, s.measures[0]);
    for (const u of T.unfit) {
      const api = mkApi(L, s); open(api);
      const t = tileOf(api, u.id);
      if (!t || t.a.disabled) continue;   // these data cannot be drawn this way: the tile says so and cannot be chosen
      t.a.onclick();
      assert.equal(api.ui.ask && api.ui.ask.id, u.id, `${row}/${u.id}`);
    }
  }
});
/* bug found 5 Dec 2026: before-and-after lines chosen for groups that are not paired drew brackets with the paired
   t-test's P (figure.js uses pairedT for the pairs graph) under the caption's Welch words. Joined readings never carry a bracket. */
test('joined readings never carry a P bracket, whatever the study', () => {
  const three = Object.assign({}, STUDIES.three, { planned: '' });   // no test known: the figure's own Welch brackets are allowed
  for (const [s, id] of [[three, 'pairs'], [three, 'lines'], [STUDIES.two, 'pairs'], [STUDIES.two, 'lines']]) {
    const api = mkApi(L, s); open(api);
    tileOf(api, id).a.onclick(); L.P.unfitAnswer(api, true);
    const r = L.P.model.draw(api.fig(), s, L.F);
    assert.equal(r.ok, true);
    assert.ok(r.items.every(it => !(Array.isArray(it.pairs) && it.pairs.length)), id + ': no bracket');
    assert.doesNotMatch(r.caption.map(c => c.text).join(''), /Welch/, id + ': no Welch words');
  }
});
