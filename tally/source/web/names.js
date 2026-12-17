/* Tally names (Oscail Office): the one source of every label a figure, a table, the report and the Word file show
   (Daniel, 1 Dec 2026: "the figure axis labels are to come from the subject headline bar ... Everything's meant to
   be connected. The user is not meant to type the same information in screen after screen.").
   - A measure: its name is the column's title as the user typed it, less the unit's brackets; its unit the title's
     own (table.meta.cols[j].unit), else the right panel's (table.meta.labels.cols[j].unit); the axis title is
     "name (unit)".
   - The x axis: the group column's title, with its unit when it has one ("Dose (mg/kg)").
   - A group: the value in the group column, unless the user renamed it (table.meta.cols[g].shown, kept with the
     sheet), or it is the control the user named in the plan, shown as the user typed it. Tally adds no words.
   Edits made on the Figures page (or any page) come back here: a title goes into the sheet's title row (as if typed
   there), a group's new name into table.meta.cols[g].shown. A renamed group keeps its cell value, so every match
   by name (the plan's groups and control, a sealed plan, the hand-over) is unchanged and no data value moves.
   Display text only: whoever draws it escapes it. No page code; tested in Node (tests/connected-labels.test.mjs).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const own = (o, k) => isRec(o) && Object.prototype.hasOwnProperty.call(o, k);
  const S = () => root.TallySheet;
  /* text a user typed: no control or bidirectional characters, spaces collapsed (as sheet.js put) */
  const clean = v => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f؜‎‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
  /* a group's key: the hand-over's name of it (NFC, trimmed, inner spaces collapsed; handover.js rule 5a) */
  const key = v => clean(v).normalize('NFC');
  const short = u => { const m = /\(([^()]+)\)/.exec(u || ''); return clean(m ? m[1] : u); };   // "gram (g)" -> "g", as plan.js unitShort
  const metaOf = (t, j) => (t && t.meta && Array.isArray(t.meta.cols) && isRec(t.meta.cols[j]) ? t.meta.cols[j] : {});
  const panelOf = (t, j) => (t && t.meta && isRec(t.meta.labels) && Array.isArray(t.meta.labels.cols) && isRec(t.meta.labels.cols[j]) ? t.meta.labels.cols[j] : {});
  const typedName = (t, j) => { const c = t && t.cols && t.cols[j]; if (!c) return ''; const n = clean(c.name); return S() && S().defaultName && S().defaultName(n, j) ? '' : n; };
  const inBrackets = n => { const m = /\(([^()]{1,60})\)\s*$/.exec(n); return m ? m[1].trim() : ''; };

  /* the unit of column j: the title's, else the right panel's, else brackets that hold a unit (sheet.js isUnit) */
  function unitOf(t, j) {
    const m = metaOf(t, j), L = panelOf(t, j), b = inBrackets(typedName(t, j));
    return short(m.unit || L.unit || (b && S() && S().isUnit && S().isUnit(b) ? b : ''));
  }
  /* the name of column j less its unit: brackets go only when they hold the unit ("Weight (before)" keeps its words).
     A sheet's old record (the examples: meta.cols[j].what of a measurement, "cocoon weight") names it until a title is
     typed from another page (setTitle clears it), so the figure, the report and the Word file always say the same. */
  function nameOf(t, j) {
    const m = metaOf(t, j), w = m.holds === 'Measurement' && typeof m.what === 'string' ? clean(m.what) : '';
    if (w) return w.charAt(0).toUpperCase() + w.slice(1);
    const n = typedName(t, j), b = inBrackets(n), u = unitOf(t, j);
    return b && u && (short(b) === u || (S() && S().isUnit && S().isUnit(b))) ? n.replace(/\s*\([^()]*\)\s*$/, '') : n;
  }
  /* a measure column: { name, unit, title } */
  function measure(t, j) { const name = nameOf(t, j), unit = unitOf(t, j); return { name, unit, title: unit && name ? name + ' (' + unit + ')' : name }; }
  /* the x axis title: the group column's title (its unit with it), '' when there is no group column or it has no name */
  function given(t, g) { return Number.isInteger(g) && g >= 0 ? measure(t, g).title : ''; }

  /* the control the user named in the plan, matched to a group as result.js sheetGroup does (capitals and spaces aside) */
  const same = (a, b) => key(a).toLowerCase() === key(b).toLowerCase();
  /* the name a group is shown by: renamed by the user, else the control as the user named it, else its value */
  function group(t, g, value, control) {
    const sh = metaOf(t, g).shown, k = key(value);
    if (own(sh, k) && typeof sh[k] === 'string' && clean(sh[k])) return clean(sh[k]).slice(0, 60);
    const c = clean(control);
    if (c && same(c, value)) return c.slice(0, 60);
    return String(value === undefined || value === null ? '' : value);
  }
  /* the control the user named in the plan's questions (o_usual, o_usual_replace; qflow.js controlNamed), '' when none */
  function controlOf(answers) {
    const a = isRec(answers) ? answers : {}, P = root.TallyPlan;
    if (!a.flow || !a.flow.choice || a.flow.choice.controlNamed !== true || !P || typeof P.analysis !== 'function') return '';
    try { const an = P.analysis(a); return an && typeof an.control === 'string' ? clean(an.control) : ''; } catch { return ''; }
  }
  /* the name the user gave a group by renaming it, '' when none (the sheet and the right panel show it beside the value) */
  function renamed(t, g, value) { const sh = metaOf(t, g).shown, k = key(value); return k && own(sh, k) && typeof sh[k] === 'string' ? clean(sh[k]).slice(0, 60) : ''; }
  /* every group whose shown name differs from its value: Map value -> shown name */
  function groupMap(t, g, values, control) {
    const out = new Map();
    if (!Number.isInteger(g) || g < 0) return out;
    for (const v of values || []) { const s = group(t, g, v, control); if (s !== String(v)) out.set(String(v), s); }
    return out;
  }
  /* a copy of a result with its groups' names shown as the user named them: only the names of `groups` lists, the
     `order` list and the `control`; every number, every other text and the record itself are left as they are */
  function relabel(x, map) {
    if (!map || !map.size) return x;
    const to = v => (typeof v === 'string' && map.has(v) ? map.get(v) : v);
    const walk = (o, k) => {
      if (Array.isArray(o)) return o.map(v => (k === 'order' ? to(v) : walk(v, k === 'groups' ? 'group' : '')));
      if (!isRec(o)) return k === 'control' ? to(o) : o;
      const out = {};
      for (const [kk, v] of Object.entries(o)) out[kk] = kk === 'name' && k === 'group' ? to(v) : walk(v, kk);
      return out;
    };
    return walk(x, '');
  }

  /* ---- what a result was made from: everything but the words ----
     A result is kept when only a title or a group's name changed (Daniel, 1 Dec 2026: an edit shows everywhere and the user
     never does work twice). The key covers the values, the roles and labels (the right panel's and the label rows'), the
     units, the marks and the calculations; it leaves out the titles' words, the dates read from them, the old record's
     words, the groups' names, widths and copy marks. Two hashes of 53 bits each (cyrb53), so a large sheet keeps a short key. */
  function hash(str, seed) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function contentKey(t) {
    if (!t || !Array.isArray(t.cols)) return '';
    const rows = Number.isInteger(t.rows) ? t.rows : 0, meta = isRec(t.meta) ? t.meta : {};
    const cols = t.cols.map((c, j) => { const m = metaOf(t, j), info = Object.assign({}, isRec(m.info) ? m.info : null); delete info.measured;
      return { cells: (c.cells || []).slice(0, rows).map(v => (v === undefined || v === null ? '' : String(v))), holds: m.holds || '', unit: unitOf(t, j), calc: m.calc || null, info }; });
    const text = JSON.stringify({ rows, cols, labels: meta.labels === undefined ? null : meta.labels, marks: meta.marks || {} });
    return 'k' + hash(text, 1) + '.' + hash(text, 7);
  }
  /* a kept result's words, from the sheet as it is now (its columns by place; nothing else in it changes) */
  function retitle(result, t) {
    const d = result && result.data;
    if (!d || !Number.isInteger(d.measureAt) || !Number.isInteger(d.groupAt) || !t.cols[d.measureAt] || !t.cols[d.groupAt]) return false;
    /* the other measure columns and the holder column are kept by place too; a result without their places is not kept */
    const others = Array.isArray(d.others) ? d.others : [], at = i => Number.isInteger(i) && i >= 0 && !!t.cols[i];
    if (others.length && !(Array.isArray(d.othersAt) && d.othersAt.length === others.length && d.othersAt.every(at))) return false;
    if (d.holder && !at(d.holderAt)) return false;
    const m = measure(t, d.measureAt);
    d.measureCol = t.cols[d.measureAt].name; d.groupCol = t.cols[d.groupAt].name;
    if (others.length) d.others = d.othersAt.map(i => t.cols[i].name);
    if (d.holder) d.holder = String(t.cols[d.holderAt].name).replace(/\s*\([^)]*\)\s*$/, '');   /* as result.js keeps it: the title less its brackets */
    if (m.name) d.measure = m.name;
    return true;
  }

  /* ---- edits from other pages, back into the one source ---- */
  /* a column's title typed on another page ("Body weight (g)"): into the title row as if typed there, unit and date
     read from it by the sheet (sheet.js setTitles). Refused (false) when empty or when another column has that name. */
  function setTitle(t, j, text) {
    const v = clean(text).slice(0, 300);
    if (!v || !t || !t.cols || !t.cols[j] || !S() || !S().setTitles) return false;
    if (t.cols.some((c, i) => i !== j && clean(c.name) === v)) return false;
    if (clean(t.cols[j].name) === v) return false;
    const L = panelOf(t, j), had = unitOf(t, j);
    S().setTitles(t, j, [v]);
    if (t.meta && Array.isArray(t.meta.cols) && isRec(t.meta.cols[j]) && t.meta.cols[j].what) t.meta.cols[j].what = '';   /* the title typed is now the name */
    /* the right panel's own unit follows the title, so the two never disagree */
    if (L.unit !== undefined && own(t.meta.labels.cols, j)) { const u = unitOf(t, j); if (u !== had || !metaOf(t, j).unit) t.meta.labels.cols[j].unit = metaOf(t, j).unit || inBrackets(v) || ''; }
    return true;
  }
  /* a group's name typed on another page: kept beside its value (never in the cells); its own value or '' undoes it */
  function setGroup(t, g, value, text) {
    if (!t || !Number.isInteger(g) || !t.cols || !t.cols[g] || !S() || !S().ensure) return false;
    const m = S().ensure(t).cols[g], k = key(value), v = clean(text).slice(0, 60);
    if (!k) return false;
    const sh = Object.assign({}, isRec(m.shown) ? m.shown : null);
    if (!v || v === k) delete sh[k]; else sh[k] = v;
    if (Object.keys(sh).length) m.shown = sh; else delete m.shown;
    return true;
  }
  /* the stored record of renamed groups, read back safely (sheet.js cleanMeta): text keys and values only */
  function cleanShown(o) {
    if (!isRec(o)) return null;
    const out = {};
    for (const [k, v] of Object.entries(o).slice(0, 500)) if (k.length <= 300 && typeof v === 'string' && clean(v) && v.length <= 60) Object.defineProperty(out, k, { value: clean(v), enumerable: true, writable: true, configurable: true });
    return Object.keys(out).length ? out : null;
  }

  root.TallyNames = { contentKey, retitle, renamed, controlOf, measure, given, group, groupMap, relabel, setTitle, setGroup, cleanShown, unitOf, nameOf, key };
  if (typeof module === 'object' && module.exports) module.exports = root.TallyNames;
})(typeof globalThis !== 'undefined' ? globalThis : this);
