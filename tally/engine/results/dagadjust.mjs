// Tally engine, results: confounder sets from causal statements (catalogue row 9.17; statistics batch 22, 9 Dec 2026).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published definitions and theorems only: Pearl (1995, 2009)
// back-door criterion; Lauritzen et al. (1990) d-separation by the moral graph of the ancestral set; Tian, Paz and Pearl
// (1998) minimal d-separators lie among the ancestors of the two ends; Textor and Liskiewicz (2011, UAI) and van der Zander,
// Liskiewicz and Textor (2019, Artificial Intelligence 270:1-40) reduction of adjustment to separation in the moralised
// ancestral back-door graph; Berry, Bordat and Cogis (1999) listing of all minimal a,b-separators of an undirected graph.
// No code from dagitty (GPL) was read or copied; dagitty may be compared against.
//
// adjustmentSets({ arrows, exposure, outcome, latent, adjust })
//   arrows: a list of statements 'A -> B', 'B <- A' or chains 'A -> B -> C', or pairs [from, to]; names are trimmed and
//   compared after Unicode NFC normalisation. latent: names not measured (never in a set). adjust: an optional set the user
//   plans to adjust for, which is checked.
//   1. The graph must be acyclic (else refused, with one cycle named).
//   2. Back-door criterion for the total effect of exposure X on outcome Y: Z is sufficient when no member of Z descends
//      from X and Z d-separates X and Y in the graph with the arrows out of X removed. Z then holds no mediator (a node on a
//      directed path X -> ... -> Y) and no other descendant of X.
//   3. Minimal sufficient sets (no proper subset sufficient), all of them: in the back-door graph, the ancestors A of {X, Y}
//      are moralised (parents of a common child joined, directions dropped); nodes that may not be adjusted (latent nodes and
//      descendants of X) are bypassed (their neighbours joined), and every minimal X,Y vertex separator of what is left is
//      listed by Berry, Bordat and Cogis's generation step: S0 = N(C) with C the component of Y after removing N(X), and
//      from each separator S and x in S not next to Y, S' = N(component of Y after removing S and N(x)). Exact and
//      deterministic; sets sorted by size, then by name.
//   4. Paths: every simple path between X and Y in the graph with directions ignored, its kind (causal: directed X to Y;
//      backdoor: starts with an arrow into X; other: the rest), its colliders, and whether it is open or blocked given the
//      checked set (the user's adjust set, or else the first minimal set), with the nodes that block it.
//   Output: { ok, analysis, exposure, outcome, nodes, sets (lists of names; [] in the list means no adjustment needed),
//     noSetExists, mediators (descendants of X that are ancestors of Y), descendantsOfExposure, colliders (colliders on any
//     listed path), checked: { set, source: 'user' | 'first_minimal', sufficient, minimal, descendantsOfExposure, openPaths },
//     paths (null when too many to list, with warning too_many_paths_not_listed), warnings }.
//   Warnings: outcome_not_descendant_of_exposure (the graph says the effect is zero), no_adjustment_set (no observed set
//   blocks every back-door path, e.g. an unmeasured confounder), too_many_paths_not_listed.
// Work caps (refused before the work): at most 60 names, 400 arrows, 200 characters per statement, 80 per name; while
//   listing: more than 500 minimal sets refused (too_much_work); paths: at most 500 listed and 200000 search steps, else not
//   listed. Refusals { ok: false, analysis: 'adjustment_sets', reason }: input_missing, arrows_missing, bad_arrow (with
//   index), bad_name, self_arrow, not_acyclic (with cycle), exposure_missing, outcome_missing, unknown_name (with name),
//   exposure_is_outcome, exposure_latent, outcome_latent, bad_list, adjust_has_exposure_or_outcome, adjust_latent,
//   too_large, too_much_work. Nothing throws; maps keyed by names are Map.
import { refuse, plain, isList } from './sbkit.mjs';
import { badLabel } from './sb21kit.mjs';

const ID = 'adjustment_sets';
const MAX_NODES = 60, MAX_ARROWS = 400, MAX_STMT = 200, MAX_SETS = 500, MAX_PATHS = 500, MAX_STEPS = 2e5;
const norm = s => s.normalize('NFC').trim();
const okName = s => !badLabel(s) && !/[\u0000-\u001f\u007f<>]/.test(s);

function parseArrows(list) {
  if (!isList(list) || !list.length) return { reason: 'arrows_missing' };
  if (list.length > MAX_ARROWS) return { reason: 'too_large' };
  const pairs = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (Array.isArray(a)) {
      if (a.length !== 2 || typeof a[0] !== 'string' || typeof a[1] !== 'string') return { reason: 'bad_arrow', index: i };
      pairs.push([norm(a[0]), norm(a[1])]);
      continue;
    }
    if (typeof a !== 'string' || !a.length || a.length > MAX_STMT) return { reason: a && a.length > MAX_STMT ? 'too_large' : 'bad_arrow', index: i };
    const parts = a.split(/(->|<-)/);
    if (parts.length < 3 || parts.length % 2 === 0) return { reason: 'bad_arrow', index: i };
    for (let k = 1; k < parts.length; k += 2) {
      const l = norm(parts[k - 1]), r = norm(parts[k + 1]);
      pairs.push(parts[k] === '->' ? [l, r] : [r, l]);
      if (pairs.length > MAX_ARROWS) return { reason: 'too_large' };
    }
  }
  for (const [f, t] of pairs) {
    if (!okName(f) || !okName(t)) return { reason: 'bad_name' };
    if (f === t) return { reason: 'self_arrow', name: f };
  }
  return { pairs };
}

function nameList(v, idx) {
  if (v === undefined || v === null) return { ids: [] };
  if (!isList(v) || v.length > MAX_NODES) return { reason: 'bad_list' };
  const ids = [];
  for (const s of v) {
    if (typeof s !== 'string') return { reason: 'bad_list' };
    const k = norm(s);
    if (!idx.has(k)) return { reason: 'unknown_name', name: k.slice(0, 80) };
    if (!ids.includes(idx.get(k))) ids.push(idx.get(k));
  }
  return { ids };
}

export function adjustmentSets(input) {
  try { return run(input); } catch (e) { return refuse(ID, 'internal_error', { detail: String((e && e.message) || e).slice(0, 200) }); }
}

function run(input) {
  if (!plain(input)) return refuse(ID, 'input_missing');
  const P = parseArrows(input.arrows);
  if (P.reason) return refuse(ID, P.reason, P.index !== undefined ? { index: P.index } : P.name !== undefined ? { name: P.name.slice(0, 80) } : {});
  const idx = new Map(), names = [];
  const add = s => { if (!idx.has(s)) { idx.set(s, names.length); names.push(s); } return idx.get(s); };
  const edgeSeen = new Set(), E = [];
  for (const [f, t] of P.pairs) {
    const a = add(f), b = add(t);
    if (names.length > MAX_NODES) return refuse(ID, 'too_large');
    const key = a + ',' + b;
    if (!edgeSeen.has(key)) { edgeSeen.add(key); E.push([a, b]); }
  }
  const V = names.length, ch = Array.from({ length: V }, () => []), pa = Array.from({ length: V }, () => []);
  for (const [a, b] of E) { ch[a].push(b); pa[b].push(a); }
  // 1. acyclic (Kahn); a cycle is named by walking parents among the nodes left
  const indeg = pa.map(p => p.length), queue = [], order = [];
  for (let v = 0; v < V; v++) if (!indeg[v]) queue.push(v);
  while (queue.length) { const v = queue.shift(); order.push(v); for (const c of ch[v]) if (--indeg[c] === 0) queue.push(c); }
  if (order.length < V) {
    const left = new Set(); for (let v = 0; v < V; v++) if (indeg[v] > 0) left.add(v);
    let v = [...left][0]; const seen = new Map(), walk = [];
    while (!seen.has(v)) { seen.set(v, walk.length); walk.push(v); v = pa[v].find(p => left.has(p)); }
    const cyc = walk.slice(seen.get(v)).reverse();
    return refuse(ID, 'not_acyclic', { cycle: [...cyc, cyc[0]].map(i => names[i]) });
  }
  // exposure, outcome, latent, adjust
  for (const [k, why] of [['exposure', 'exposure_missing'], ['outcome', 'outcome_missing']])
    if (typeof input[k] !== 'string' || !input[k].trim()) return refuse(ID, why);
  const xs = norm(input.exposure), ys = norm(input.outcome);
  if (!idx.has(xs)) return refuse(ID, 'unknown_name', { name: xs.slice(0, 80) });
  if (!idx.has(ys)) return refuse(ID, 'unknown_name', { name: ys.slice(0, 80) });
  const X = idx.get(xs), Y = idx.get(ys);
  if (X === Y) return refuse(ID, 'exposure_is_outcome');
  const Lt = nameList(input.latent, idx);
  if (Lt.reason) return refuse(ID, Lt.reason, Lt.name ? { name: Lt.name } : {});
  const latent = new Set(Lt.ids);
  if (latent.has(X)) return refuse(ID, 'exposure_latent');
  if (latent.has(Y)) return refuse(ID, 'outcome_latent');
  let user = null;
  if (input.adjust !== undefined && input.adjust !== null) {
    const U = nameList(input.adjust, idx);
    if (U.reason) return refuse(ID, U.reason, U.name ? { name: U.name } : {});
    if (U.ids.includes(X) || U.ids.includes(Y)) return refuse(ID, 'adjust_has_exposure_or_outcome');
    if (U.ids.some(v => latent.has(v))) return refuse(ID, 'adjust_latent');
    user = U.ids;
  }
  // descendants of X; ancestors in the back-door graph (arrows out of X removed)
  const reach = (starts, next) => { const s = new Set(starts), st = [...starts]; while (st.length) { const v = st.pop(); for (const w of next(v)) if (!s.has(w)) { s.add(w); st.push(w); } } return s; };
  const deX = reach([X], v => ch[v]); deX.delete(X);
  // in the back-door graph a node's parents are its parents except X (the arrows out of X are removed)
  const bdPa = v => pa[v].filter(p => p !== X);
  const ancOf = set => reach(set, v => bdPa(v));
  // d-separation of X and Y given Z in the back-door graph (moral graph of the ancestral set of X, Y and Z)
  const moral = A => {
    const adj = new Map(); for (const v of A) adj.set(v, new Set());
    for (const v of A) { const ps = bdPa(v); for (const p of ps) { adj.get(v).add(p); adj.get(p).add(v); }
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { adj.get(ps[i]).add(ps[j]); adj.get(ps[j]).add(ps[i]); } }
    return adj;
  };
  const separated = Z => {
    const zs = new Set(Z), A = ancOf([X, Y, ...Z]), adj = moral(A), seen = new Set([X]), st = [X];
    while (st.length) { const v = st.pop(); if (v === Y) return false; for (const w of adj.get(v)) if (!seen.has(w) && !zs.has(w)) { seen.add(w); st.push(w); } }
    return true;
  };
  // 3. minimal sets: H = the moral graph of the ancestors of {X, Y}, forbidden nodes bypassed
  const A = ancOf([X, Y]), M = moral(A), allowed = new Set([...A].filter(v => v !== X && v !== Y && !deX.has(v) && !latent.has(v)));
  const keep = [...A].filter(v => v === X || v === Y || allowed.has(v)), H = new Map();
  for (const u of keep) {
    const nb = new Set(), seen = new Set([u]), st = [u];
    while (st.length) { const v = st.pop(); for (const w of M.get(v)) if (!seen.has(w)) { seen.add(w); if (keep.includes(w)) nb.add(w); else st.push(w); } }
    H.set(u, nb);
  }
  const comp = (start, removed) => { const s = new Set([start]), st = [start]; while (st.length) { const v = st.pop(); for (const w of H.get(v)) if (!s.has(w) && !removed.has(w)) { s.add(w); st.push(w); } } return s; };
  const nbOf = C => { const s = new Set(); for (const v of C) for (const w of H.get(v)) if (!C.has(w)) s.add(w); return s; };
  const sortIds = a => [...a].sort((p, q) => (names[p] < names[q] ? -1 : names[p] > names[q] ? 1 : 0));
  const sets = [];
  let noSet = H.get(X).has(Y);
  if (!noSet) {
    const key = S => sortIds(S).join(','), seen = new Set(), queue2 = [];
    const push = S => { const k = key(S); if (!seen.has(k)) { seen.add(k); queue2.push(S); sets.push(S); } };
    push(nbOf(comp(Y, H.get(X))));
    for (let qi = 0; qi < queue2.length; qi++) {
      if (sets.length > MAX_SETS) return refuse(ID, 'too_much_work', { max: MAX_SETS });
      const S = queue2[qi];
      for (const x of S) {
        if (H.get(Y).has(x)) continue;
        const T = new Set(S); for (const w of H.get(x)) T.add(w);
        push(nbOf(comp(Y, T)));
      }
    }
    if (sets.length > MAX_SETS) return refuse(ID, 'too_much_work', { max: MAX_SETS });
  }
  const joined = a => a.map(i => names[i]).join('\u0000');
  const setList = sets.map(sortIds).sort((p, q) => p.length - q.length || (joined(p) < joined(q) ? -1 : joined(p) > joined(q) ? 1 : 0));
  // mediators and colliders
  const anY = reach([Y], v => pa[v]);
  const mediators = sortIds([...deX].filter(v => anY.has(v) && v !== Y));
  // 4. paths between X and Y, directions ignored
  const nb = Array.from({ length: V }, (_, v) => [...ch[v].map(w => [w, 1]), ...pa[v].map(w => [w, -1])]);   // 1: v -> w, -1: v <- w
  const checkedIds = user || (setList.length ? setList[0] : null);
  const zs = new Set(checkedIds || []);
  const deOf = v => reach([v], u => ch[u]);
  let paths = [], steps = 0, tooMany = false;
  const onPath = new Uint8Array(V), cur = [X], dirs = [];
  const dfs = v => {
    if (tooMany) return;
    if (++steps > MAX_STEPS) { tooMany = true; return; }
    if (v === Y) { if (paths.length >= MAX_PATHS) { tooMany = true; return; } paths.push([cur.slice(), dirs.slice()]); return; }
    for (const [w, d] of nb[v]) if (!onPath[w]) { onPath[w] = 1; cur.push(w); dirs.push(d); dfs(w); cur.pop(); dirs.pop(); onPath[w] = 0; }
  };
  onPath[X] = 1; dfs(X);
  const colliders = new Set();
  const listed = tooMany ? null : paths.map(([p, d]) => {
    const kind = d.every(s => s === 1) ? 'causal' : d[0] === -1 ? 'backdoor' : 'other';
    const col = [], blockers = [];
    for (let i = 1; i < p.length - 1; i++) {
      const isCol = d[i - 1] === 1 && d[i] === -1;
      if (isCol) { col.push(p[i]); colliders.add(p[i]); if (![...deOf(p[i])].some(u => zs.has(u))) blockers.push(p[i]); }
      else if (zs.has(p[i])) blockers.push(p[i]);
    }
    let text = names[p[0]];
    for (let i = 1; i < p.length; i++) text += (d[i - 1] === 1 ? ' -> ' : ' <- ') + names[p[i]];
    return { path: p.map(i => names[i]), text, kind, colliders: col.map(i => names[i]), open: blockers.length === 0, blockedBy: blockers.map(i => names[i]) };
  });
  const warnings = [];
  if (!deX.has(Y)) warnings.push('outcome_not_descendant_of_exposure');
  if (noSet) warnings.push('no_adjustment_set');
  if (tooMany) warnings.push('too_many_paths_not_listed');
  let checked = null;
  if (checkedIds) {
    const inDe = checkedIds.filter(v => deX.has(v)), sep = separated(checkedIds), suff = !inDe.length && sep;
    const k = sortIds(checkedIds).join(',');
    checked = { set: sortIds(checkedIds).map(i => names[i]), source: user ? 'user' : 'first_minimal', sufficient: suff,
      minimal: suff && setList.some(s => s.join(',') === k), descendantsOfExposure: sortIds(inDe).map(i => names[i]),
      openPaths: listed ? listed.filter(r => r.kind !== 'causal' && r.open).map(r => r.text) : null };
  }
  return { ok: true, analysis: ID, criterion: 'backdoor', exposure: names[X], outcome: names[Y], nodes: names.slice(),
    sets: setList.map(s => s.map(i => names[i])), noSetExists: noSet, mediators: mediators.map(i => names[i]),
    descendantsOfExposure: sortIds(deX).map(i => names[i]), colliders: listed ? sortIds(colliders).map(i => names[i]) : null,
    checked, paths: listed, warnings };
}
