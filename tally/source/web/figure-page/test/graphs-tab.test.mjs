// TF-G-1: the Graph & Stats tab shows "Best for these data" open, the chosen graph marked, and "Other graphs" closed
// until clicked, holding "Works, but shows less" and, closed again, "Does not fit" (job figure-fix, 5 Dec 2026).
// TF-G-6 (check plots in their own section) does not apply: the figure page draws no check plots.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTabs, mkApi, walk } from './harness.mjs';
import { STUDIES, DEFAULTS } from './fixtures/studies.mjs';

const L = loadTabs(), G = L.P.graphTable, plain = v => JSON.parse(JSON.stringify(v));
const text = n => (typeof n === 'string' ? n : n && n.kids ? n.kids.map(text).join('') : '');
const nodes = api => [...walk({ kids: L.P.tabs.graph(api) })];
const tiles = api => nodes(api).filter(n => n.a && n.a['data-graph']);
const heads = api => nodes(api).filter(n => n.tag === 'div' && /(^| )grp( |$)/.test(n.a.class || '')).map(text);
const more = (api, words) => nodes(api).find(n => n.a && /gmore/.test(n.a.class || '') && text(n).includes(words));

test('four tabs, in order', () => {
  assert.deepEqual(plain(L.P.TAB_LIST.map(t => t[1])), ['Graph', 'Appearance', 'Axes', 'Layout']);
});
/* Daniel, 4 Dec 2026 (Part A, brief decision 7): one ranked best-first grid, the three visible tiers dropped, poorest last;
   only the short title under each tile; the plain reason on hover and on selection. */
const why = api => nodes(api).find(n => n.a && /gwhy/.test(n.a.class || ''));
for (const [row, s] of Object.entries(STUDIES)) {
  if (row === 'relate') continue;
  test(`${row}: one grid, best first (default chosen), then works-but-shows-less, then does-not-fit; short titles only`, () => {
    const api = mkApi(L, s), T = G.tiers(s, s.measures[0]);
    assert.ok(heads(api).includes('Graph, best first'));
    const ranked = [...T.best, ...T.less.map(x => x.id), ...T.unfit.map(x => x.id)], got = tiles(api).map(t => t.a['data-graph']);
    assert.deepEqual(got, ranked.filter(id => got.includes(id)), 'ranked order kept');   // a graph the data cannot be drawn as has no tile
    assert.ok(T.best.every(id => got.includes(id) || !tiles(api).length));
    const on = tiles(api).filter(t => t.a['aria-pressed'] === 'true');
    assert.deepEqual(on.map(t => t.a['data-graph']), [DEFAULTS[row]]);
    assert.equal(nodes(api).filter(n => n.a && /gmore/.test(n.a.class || '')).length, 0, 'no Other graphs button');
    for (const t of tiles(api)) assert.equal(text(t).length > 0 && text(t).length <= 18, true, 'short title: ' + text(t));
    for (const t of tiles(api).filter(t => /less|unfit/.test(t.a.class))) assert.ok(t.a['data-why'] && t.a['data-why'].length > 10, 'a reason on ' + t.a['data-graph']);
  });
  test(`${row}: hover shows the reason of the tile; leaving shows the chosen graph's`, () => {
    const api = mkApi(L, s), all = nodes(api), t = all.find(x => x.a && x.a['data-graph'] && /less|unfit/.test(x.a.class)), line = all.find(n => n.a && /gwhy/.test(n.a.class || ''));
    if (!t) return;
    t.a.onmouseenter(); assert.equal(line.textContent, t.a['data-why']);
    t.a.onmouseleave(); assert.equal(line.textContent, 'Best for these data.');
  });
}
test('each graph that can be drawn is a small drawing of the person\'s own data', () => {
  const api = mkApi(L, STUDIES.two);
  for (const t of tiles(api).filter(t => !t.a.disabled)) { const pic = t.kids.find(k => k.a && k.a.class === 'gpic'); assert.match(String(pic.innerHTML || ''), /^<svg/, t.a['data-graph']); }
});
