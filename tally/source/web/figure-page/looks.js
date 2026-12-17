/* Tally figure page, saved looks (Daniel, 28 Nov 2026: "if a user designs their graph they way they like, they should
   be able to save the settings and apply them directly to new graphs and different graph types to share the colours
   and style (border and line thickness, symbols etc)"; SPEC TF-E-10 and TF-S-4).
   A look is data only: the figure's text sizes, point size, line weight, letters and key style, and each panel's
   symbols, overlap, colours, outlines and see-through per group (by group order), interval mark and group width.
   It never carries a measure, a graph type, an axis range, typed titles, labels or hidden points, so it fits any graph.
   TallyFigurePage.looks:
   - of(figure, panelIndex) -> look;  apply(figure, look) changes the figure in place (every panel);
   - clean(value) -> { ok, look } or { ok: false, reason }: the strict reader for anything from storage or a file
     (TF-S-4: unknown fields dropped, numbers moved into range, colours only #rrggbb, a name with markup or url( refused,
     64 KB at most);
   - store(storage): list(), save(name, look), remove(name) in the browser's own storage under the new key
     'tally.figures.looks' (no existing key is touched, AGENTS.md rule 8);
   - toFile(look) -> JSON text;  fromFile(text) -> clean(...).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const KEY = 'tally.figures.looks', MAX_BYTES = 64 * 1024, MAX_LOOKS = 50, MAX_GROUPS = 32;
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const clamp = (v, lo, hi) => (fin(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
  const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'plus', 'cross', 'star'];
  const R = { text: [5, 24], point: [0.4, 8], alpha: [0.2, 1], line: [0.25, 4], letter: [6, 24], mark: [0.2, 10], outlineWidth: [0, 5], see: [0, 1], groupWidth: [8, 60] };
  const oneOf = (v, list) => (list.includes(v) ? v : undefined);
  const prune = o => { for (const k of Object.keys(o)) if (o[k] === undefined || (isObj(o[k]) && !Object.keys(o[k]).length)) delete o[k]; return o; };

  /* a name: plain text, 1 to 60 characters, no markup and no url( (TF-S-4) */
  function nameOf(v) {
    if (typeof v !== 'string') return null;
    const t = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (!t || t.length > 60 || /[<>]/.test(t) || /url\s*\(/i.test(t)) return null;
    return t;
  }
  /* every string anywhere in the value: none may carry markup or url( */
  function hostile(v, depth = 0) {
    if (depth > 8) return true;
    if (typeof v === 'string') return /[<>]/.test(v) || /url\s*\(/i.test(v) || /javascript:/i.test(v);
    if (Array.isArray(v)) return v.some(x => hostile(x, depth + 1));
    if (isObj(v)) return Object.keys(v).some(k => hostile(k, depth + 1) || hostile(v[k], depth + 1));
    return false;
  }
  function colour(v, bad) { if (v === undefined) return undefined; if (typeof v === 'string' && (HEX.test(v) || v === 'none')) return v.toLowerCase(); bad.push('colour'); return undefined; }
  function mark(m, bad) {
    if (!isObj(m)) return undefined;
    return prune({ shape: oneOf(m.shape, SHAPES), size: clamp(m.size, ...R.mark), fill: colour(m.fill, bad), outline: colour(m.outline, bad), outlineWidth: clamp(m.outlineWidth, ...R.outlineWidth), alpha: clamp(m.alpha, ...R.see), outlineAlpha: clamp(m.outlineAlpha, ...R.see) });
  }

  /* The strict reader: a fresh look built from known fields only. */
  function clean(v) {
    if (!isObj(v)) return { ok: false, reason: 'not-a-look' };
    let size = 0; try { size = JSON.stringify(v).length; } catch (e) { return { ok: false, reason: 'not-a-look' }; }
    if (size > MAX_BYTES) return { ok: false, reason: 'too-large' };
    if (hostile(v)) return { ok: false, reason: 'markup' };
    const name = nameOf(v.name);
    if (!name) return { ok: false, reason: 'name' };
    const bad = [], s = isObj(v.style) ? v.style : {}, p = isObj(v.panel) ? v.panel : {};
    const look = { tally: 'look', v: 1, name };
    look.style = prune({ text: clamp(s.text, ...R.text), tick: clamp(s.tick, ...R.text), group: clamp(s.group, ...R.text), title: clamp(s.title, ...R.text), point: clamp(s.point, ...R.point), alpha: clamp(s.alpha, ...R.alpha), line: clamp(s.line, ...R.line) });
    if (isObj(v.letters)) look.letters = prune({ on: typeof v.letters.on === 'boolean' ? v.letters.on : undefined, size: clamp(v.letters.size, ...R.letter) });
    if (isObj(v.key)) look.key = prune({ show: typeof v.key.show === 'boolean' ? v.key.show : undefined, place: oneOf(v.key.place, ['right', 'below', 'inside']), size: clamp(v.key.size, ...R.text), frame: typeof v.key.frame === 'boolean' ? v.key.frame : undefined, order: oneOf(v.key.order, ['graph', 'az']) });
    const groups = {};
    if (isObj(p.groups)) for (const k of Object.keys(p.groups).slice(0, MAX_GROUPS)) { if (/^\d{1,2}$/.test(k)) { const m = mark(p.groups[k], bad); if (m && Object.keys(m).length) groups[k] = m; } }
    look.panel = prune({
      shape: oneOf(p.shape, ['circle', 'square', 'triangle', 'diamond']), spread: oneOf(p.spread, ['swarm', 'jitter', 'none', 'ties']),
      interval: isObj(p.interval) ? prune({ shape: oneOf(p.interval.shape, ['bracket', 'caps', 'slim', 'gap']), place: oneOf(p.interval.place, ['beside', 'over', 'behind']) }) : undefined,
      bold: typeof p.bold === 'boolean' ? p.bold : undefined, groupWidth: clamp(p.groupWidth, ...R.groupWidth), groups,
    });
    if (bad.length) return { ok: false, reason: 'colour' };
    prune(look);
    return { ok: true, look };
  }

  /* The look of a figure: the figure-wide style and the picked panel's own (by group order). */
  function of(fig, i, name) {
    const st = isObj(fig.style) ? fig.style : {}, p = fig.panels[Math.max(0, Math.min(i || 0, fig.panels.length - 1))], d = p.d || {};
    const mg = d.marks && isObj(d.marks.groups) ? d.marks.groups : {}, groups = {};
    for (const k of Object.keys(mg)) groups[k] = Object.assign({}, mg[k]);
    const L = isObj(fig.legend) ? fig.legend : {};
    return clean({ name: name || 'Look', style: { text: st.text, tick: st.tick, group: st.group, title: st.title, point: st.point, alpha: st.alpha, line: st.line },
      letters: fig.letters, key: { show: fig.key && fig.key.show === true, place: L.place, size: L.size, frame: L.frame, order: L.order },
      panel: { shape: d.points && d.points.shape, spread: d.points && d.points.spread, interval: d.interval, bold: !(d.groupNames && d.groupNames.bold === false), groupWidth: d.size && d.size.groupWidth, groups } });
  }

  /* Lays a (clean) look on every panel of a figure; what the look does not hold goes back to the default, so a look
     applied and saved again gives the same look. Graph type, measure, axes, titles, labels and hidden points stay. */
  function apply(fig, look) {
    const s = look.style || {}, lp = look.panel || {};
    fig.style = Object.assign({}, prune({ text: s.text, tick: s.tick, group: s.group, title: s.title, point: s.point, alpha: s.alpha, line: s.line }));
    fig.letters = Object.assign({ on: true, size: 12 }, look.letters);
    const k = look.key || {};
    fig.key = Object.assign({}, fig.key, { show: k.show === true });
    const names = isObj(fig.legend) && Array.isArray(fig.legend.names) ? fig.legend.names : null;
    fig.legend = prune({ place: k.place, size: k.size, frame: k.frame, order: k.order, names: names || undefined });
    for (const p of fig.panels) {
      const d = p.d = Object.assign({}, p.d);
      d.points = prune(Object.assign({}, d.points, { shape: lp.shape, spread: lp.spread }));
      if (lp.interval) d.interval = Object.assign({}, lp.interval); else delete d.interval;
      d.groupNames = Object.assign({}, d.groupNames, { bold: lp.bold !== false });
      d.size = prune(Object.assign({}, d.size, { groupWidth: lp.groupWidth }));
      const own = d.marks && isObj(d.marks.points) ? d.marks.points : null, groups = {};
      for (const g of Object.keys(lp.groups || {})) groups[g] = Object.assign({}, lp.groups[g]);
      d.marks = prune({ groups: Object.keys(groups).length ? groups : undefined, points: own || undefined });
      if (!d.marks) delete d.marks;
      if (!Object.keys(d.points).length) delete d.points;
      if (!Object.keys(d.size).length) delete d.size;
    }
    return fig;
  }

  /* The saved looks in the browser's storage: a list of clean looks, newest first; a name used again replaces the old. */
  function store(storage) {
    const read = () => { try { const v = JSON.parse(storage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.map(clean).filter(r => r.ok).map(r => r.look) : []; } catch (e) { return []; } };
    const write = list => { try { storage.setItem(KEY, JSON.stringify(list.slice(0, MAX_LOOKS))); return true; } catch (e) { return false; } };
    return {
      list: read,
      save(name, look) { const c = clean(Object.assign({}, look, { name })); if (!c.ok) return c; const list = read().filter(x => x.name !== c.look.name); list.unshift(c.look); return write(list) ? c : { ok: false, reason: 'storage' }; },
      remove(name) { return write(read().filter(x => x.name !== name)); },
    };
  }
  const toFile = look => JSON.stringify(look, null, 2);
  function fromFile(text) {
    if (typeof text !== 'string' || text.length > MAX_BYTES) return { ok: false, reason: 'too-large' };
    let v; try { v = JSON.parse(text); } catch (e) { return { ok: false, reason: 'not-a-look' }; }
    if (!isObj(v) || v.tally !== 'look') return { ok: false, reason: 'not-a-look' };
    return clean(v);
  }


  /* My default style (Daniel, 4 Dec 2026: "the user should be able to set their default design styles that always default
     new graphs and figures"): looks only, kept on this computer in the browser's storage under one new key
     'tally.figures.mine' (AGENTS.md rule 8: never renamed). Journal, text sizes, line widths, colours (custom too), point
     shape, size and spread, legend place, width and panel letter size. A bad or old stored value is no default at all
     (read gives null), so every figure starts from Tally's own. */
  const MINE_KEY = 'tally.figures.mine';
  const ID = /^[A-Za-z0-9_-]{1,40}$/;
  const inside = (v, lo, hi) => (fin(v) && v >= lo && v <= hi ? v : undefined);   // a value out of range is dropped, not moved: a bad default is no default
  function cleanMine(v) {
    if (!isObj(v) || v.v !== 1) return null;
    let size = 0; try { size = JSON.stringify(v).length; } catch (e) { return null; }
    if (size > 8 * 1024 || hostile(v)) return null;
    const out = { v: 1 }, s = isObj(v.style) ? v.style : {}, ln = isObj(v.lines) ? v.lines : {}, pt = isObj(v.points) ? v.points : {};
    if (typeof v.journal === 'string' && ID.test(v.journal)) out.journal = v.journal;
    out.style = prune({ text: inside(s.text, 5, 24), tick: inside(s.tick, 5, 24), group: inside(s.group, 5, 24), title: inside(s.title, 5, 24), p: inside(s.p, 5, 24), point: inside(s.point, ...R.point), alpha: inside(s.alpha, ...R.alpha), line: inside(s.line, ...R.line) });
    out.lines = prune({ axis: inside(ln.axis, ...R.line), data: inside(ln.data, ...R.line) });
    out.points = prune({ shape: oneOf(pt.shape, ['circle', 'square', 'triangle', 'diamond']), spread: oneOf(pt.spread, ['swarm', 'jitter', 'none', 'ties']) });
    if (Array.isArray(v.colours)) { const c = v.colours.slice(0, 12).filter(x => typeof x === 'string' && HEX.test(x)).map(x => x.toLowerCase()); if (c.length) out.colours = c; }
    if (isObj(v.legend) && ['right', 'below', 'inside'].includes(v.legend.place)) out.legend = { place: v.legend.place };
    const w = inside(v.width, 20, 300); if (w !== undefined) out.width = w;
    const l = inside(v.letters && v.letters.size, ...R.letter); if (l !== undefined) out.letters = { size: l };
    prune(out);
    return Object.keys(out).length > 1 ? out : null;
  }
  /* what the figure looks like now, as a default */
  function captureMine(fig) {
    const st = isObj(fig.style) ? fig.style : {}, d = (fig.panels[0] && fig.panels[0].d) || {}, g = d.marks && isObj(d.marks.groups) ? d.marks.groups : {};
    let colours = Array.isArray(d.colours) ? d.colours.slice() : [];
    if (!colours.length) { const n = Object.keys(g).length ? Math.max(...Object.keys(g).map(Number)) + 1 : 0; for (let i = 0; i < n && i < 12; i++) { const f = g[i] && g[i].fill; if (typeof f !== 'string' || !HEX.test(f)) { colours = []; break; } colours.push(f); } }
    return cleanMine({ v: 1, journal: fig.journal, style: { text: st.text, tick: st.tick, group: st.group, title: st.title, p: st.p, point: st.point, alpha: st.alpha, line: st.line },
      lines: d.lines, points: { shape: d.points && d.points.shape, spread: d.points && d.points.spread }, colours,
      legend: { place: fig.legend && fig.legend.place }, width: fig.layout && fig.layout.width, letters: { size: fig.letters && fig.letters.size } });
  }
  const mine = {
    KEY: MINE_KEY, clean: cleanMine, capture: captureMine,
    read(storage) { try { const t = storage && storage.getItem(MINE_KEY); return t ? cleanMine(JSON.parse(t)) : null; } catch (e) { return null; } },
    save(storage, m) { const c = cleanMine(m); if (!c) return false; try { storage.setItem(MINE_KEY, JSON.stringify(c)); return true; } catch (e) { return false; } },
    clear(storage) { try { storage.removeItem(MINE_KEY); return true; } catch (e) { return false; } },
    /* lays a default on a new figure (in place); the graph type, error bars and P values stay the design's own */
    apply(fig, m) {
      if (!m) return fig;
      const M = NS.model, J = M && M.journals ? M.journals() : [];
      if (m.journal && J.some(p => p.id === m.journal)) M.applyJournal(fig, m.journal);
      const s = m.style || {};
      if (s.text !== undefined) fig.style = M.withText(fig.style, s.text);
      for (const k of ['tick', 'group', 'title', 'p', 'point', 'alpha', 'line']) if (s[k] !== undefined) fig.style = Object.assign({}, fig.style, { [k]: s[k] });
      if (m.width !== undefined) fig.layout.width = m.width;
      if (m.letters) fig.letters = Object.assign({}, fig.letters, { size: m.letters.size });
      if (m.legend) fig.legend = Object.assign({}, fig.legend, { place: m.legend.place });
      for (const p of fig.panels) {
        const d = p.d = Object.assign({}, p.d);
        if (m.lines) d.lines = Object.assign({}, d.lines, m.lines);
        if (m.points) d.points = Object.assign({}, d.points, m.points);
        if (m.colours) d.colours = m.colours.slice();
      }
      return fig;
    },
    /* the parts of a description and of the layout style that a default gives a figure drawn from an analysis (report, Print, Word) */
    forReport(m) {
      if (!m) return null;
      const s = m.style || {}, text = {};
      for (const k of ['tick', 'group', 'title', 'p']) { const v = s[k] !== undefined ? s[k] : s.text; if (v !== undefined) text[k] = v; }
      return { journal: m.journal || null, d: prune({ lines: m.lines, points: m.points, colours: m.colours }), style: prune({ text, point: s.point, alpha: s.alpha, line: s.line }), letterSize: m.letters ? m.letters.size : undefined };
    },
  };
  /* Several figures from one analysis (Daniel, 4 Dec 2026): the look of one figure laid on the others, so one style runs
     through the report: journal, width, text sizes, letters, key place, line widths, point shape and spread, and each
     group's colour (the same group keeps the same colour in every figure). */
  function shareLook(page, from) {
    const src = page.figures[from === undefined ? page.current : from];
    if (!src || !src.panels.length) return page;
    const sd = src.panels[0].d || {}, sg = sd.marks && isObj(sd.marks.groups) ? sd.marks.groups : {};
    for (const f of page.figures) {
      if (f === src) continue;
      if (src.journal) f.journal = src.journal; else delete f.journal;
      f.layout.width = src.layout.width;
      f.style = JSON.parse(JSON.stringify(src.style || {}));
      f.letters = Object.assign({}, f.letters, { size: src.letters.size, case: src.letters.case, bold: src.letters.bold, brackets: src.letters.brackets });
      for (const k of ['case', 'bold', 'brackets']) if (src.letters[k] === undefined) delete f.letters[k];
      f.legend = Object.assign({}, f.legend); if (src.legend && src.legend.place) f.legend.place = src.legend.place; else delete f.legend.place;
      for (const p of f.panels) {
        const d = p.d = Object.assign({}, p.d);
        if (sd.lines) d.lines = Object.assign({}, sd.lines); else delete d.lines;
        const pts = Object.assign({}, d.points); for (const k of ['shape', 'spread']) { if (sd.points && sd.points[k] !== undefined) pts[k] = sd.points[k]; else delete pts[k]; }
        if (Object.keys(pts).length) d.points = pts; else delete d.points;
        if (Array.isArray(sd.colours)) d.colours = sd.colours.slice(); else delete d.colours;
        const groups = Object.assign({}, d.marks && d.marks.groups);
        for (const i of Object.keys(sg)) { if (sg[i] && sg[i].fill !== undefined) groups[i] = Object.assign({}, groups[i], { fill: sg[i].fill }); }
        if (Object.keys(groups).length) d.marks = Object.assign({}, d.marks, { groups });
      }
    }
    return page;
  }
  /* One y axis for the figures of the same measure: the widest range of their own (each figure drawn alone first), kept
     in fig.sharedY by measure and used by the drawing. */
  function sameY(page, study, F) {
    const M = NS.model;
    for (const f of page.figures) delete f.sharedY;
    const by = {};
    page.figures.forEach(f => { const r = M.draw(f, study, F); if (!r.ok) return; f.panels.forEach((p, i) => { const a = r.items[i] && r.items[i].axisNow; if (a && Number.isFinite(a.from) && Number.isFinite(a.to)) (by[p.measure] = by[p.measure] || []).push(a); }); });
    for (const id of Object.keys(by)) {
      if (by[id].length < 2) continue;
      const a = by[id], one = { from: Math.min(...a.map(x => x.from)), to: Math.max(...a.map(x => x.to)), step: Math.max(...a.map(x => x.step)) };
      for (const f of page.figures) if (f.panels.some(p => p.measure === id)) f.sharedY = Object.assign(f.sharedY || {}, { [id]: one });
    }
    return page;
  }

  const NS = root.TallyFigurePage = root.TallyFigurePage || {};
  NS.looks = { KEY, MAX_BYTES, of, apply, clean, store, toFile, fromFile };
  NS.mine = mine;
  NS.share = { look: shareLook, sameY };
})(typeof window !== 'undefined' ? window : globalThis);
