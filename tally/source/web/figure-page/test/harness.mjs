// A page api without a screen, for testing the right panel's tabs in Node (job figure-fix, 5 Dec 2026).
// h() makes plain records { tag, a, kids }; labels() lists every word a person can see or hear on a control.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here } from './load.mjs';

export function loadTabs() {
  const L = load();
  for (const f of ['tabs.js']) { const p = path.join(here, f); if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), L.ctx, { filename: f }); }
  return L;
}
const flat = kids => kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false);
export function h(tag, a, ...kids) { const e = { tag, a: a || {}, kids: flat(kids), classList: { add(c) { e.a.class = (e.a.class ? e.a.class + ' ' : '') + c; } }, style: {}, setAttribute(k, v) { e.a[k] = v; } }; return e; }
export function mkApi(L, study, set = {}) {
  const page = L.P.model.start(study);
  const ui = Object.assign({ view: 'screen', zoom: 100, tab: 'graph', axis: 'y', panel: 0 }, set.ui);
  let last = null, renders = 0;
  const fig = () => page.figures[page.current];
  const api = { h, icon: () => h('i'), tr: L.T.tr, page, fig, ui, study, F: () => L.F, M: () => L.P.model, host: null, names: null,
    change(fn) { fn(); last = L.P.model.draw(fig(), study, L.F); api.render(); },
    render() { renders++; }, last: () => last || (last = L.P.model.draw(fig(), study, L.F)), len: () => 0, get renders() { return renders; } };
  if (set.fig) set.fig(fig(), api);
  return api;
}
/* every node of a tree, depth first */
export function* walk(n) { if (!n || typeof n !== 'object') return; yield n; for (const k of n.kids || []) yield* walk(k); }
const text = n => (typeof n === 'string' ? n : n && n.kids ? n.kids.map(text).join('') : '');
/* the words of the controls: row names, group heads, aria-labels, button words */
export function labels(nodes) {
  const out = new Set();
  for (const r of nodes) for (const n of walk(r)) {
    if (typeof n !== 'object') continue;
    const c = String(n.a.class || '');
    if (n.a['aria-label']) out.add(String(n.a['aria-label']));
    if (n.tag === 'span' && /(^| )l( |$)/.test(c) && text(n)) out.add(text(n));
    if (n.tag === 'div' && /(^| )grp( |$)/.test(c)) out.add(text(n));
    if (n.tag === 'button' && text(n) && !/^[×]$/.test(text(n))) out.add(text(n));
    if (n.tag === 'option' && text(n)) out.add(text(n));
  }
  return out;
}
export const fixture = name => path.join(here, 'test', 'fixtures', name);
