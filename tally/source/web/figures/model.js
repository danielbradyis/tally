/* Tally figures, the figure and panel records (Oscail Office). Specification section 7.1 (field names fixed from
   version 1, AGENTS.md rule 8), TF-D-1 to TF-D-3, TF-E-9 and section 8 (imported records are untrusted input).
   - newFigure / newPanel make records with every default taken from a preset (or Safe common).
   - validateFigure / validatePanel check a parsed object field by field and return a fresh copy built only from
     known fields: { ok: true, value } or { ok: false, errors: [{ path, code }] }. Numbers outside their range are
     moved into it (sizes 1 to 500 mm, text 2 to 72 pt); wrong types, unknown fields, over-long text, control
     characters and result-like text in titles and notes are refused. Codes, not sentences: the screen that shows
     them (block F4 onwards) words them through tr().
   - toJSON / fromJSON save and load the plain JSON that goes into the project file.
   Sizes are in mm; text sizes and line weights in pt.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};

  /* Okabe and Ito (2008) colours, yellow last (TF-E-3; the order of the F1 pictures). */
  const OKABE_ITO = ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#56b4e9', '#d55e00', '#000000', '#f0e442'];
  const LIMITS = { mm: [1, 500], pt: [2, 72], line: [0.05, 20], gap: [0, 50], tickLen: [0, 10], pointMm: [0.2, 10], alpha: [0, 1], axisValue: [-1e15, 1e15] };
  const MAX_TEXT = 500, MAX_NAME = 200, MAX_ITEMS = 8, MAX_NOTES = 50, MAX_OVERRIDES = 200, MAX_GROUPS = 100, MAX_COLOURS = 32;
  const ID = /^[A-Za-z0-9_-]{1,64}$/;
  const ELEMENT = /^[a-z][a-z0-9-]{0,39}$/;
  const WORD = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const COLOUR = /^#[0-9a-fA-F]{6}$/;
  const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
  const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/;

  /* TF-E-9: text that looks like a result is refused (results come only from tests Tally ran). */
  const RESULT_LIKE = [
    /(^|[^A-Za-z])p[\s-]*(val(ue)?)?\s*(<=|>=|[=<>\u2264\u2265])/i,   // "P = 0.01", "p<0.05", "p-value < 0.05", "pval=0.2"
    /(^|[^A-Za-z])p[\s-]*val(ue)?s?\s*(of\s*)?[0-9.]/i,                 // "P value 0.03"
    /(^|[^A-Za-z])n\.\s?s\.?(?![A-Za-z])/i,           // "n.s."
    /^\s*ns\s*$/i,                                    // "ns" alone
    /(^|[^*])\*{1,4}(?!\*)/,                          // one to four stars
  ];
  const MAX_MARKS = 5000;   // styled points in one figure
  const looksLikeResult = s => RESULT_LIKE.some(r => r.test(s));

  /* Values the drawing code accepts (F3 tasks 1 and 2, graphs.js and graphs-more.js); anything else is refused with
     'bad-value'. style.interval is optional: a record without it is drawn as task 1 drew it (beside, plain line). */
  const INTERVAL = { place: ['beside', 'over', 'behind'], shape: ['caps', 'bracket', 'gap', 'cross', 'diamond', 'slim'] };
  // style.marks may use three more shapes than style.points.shape (editor, 19 November 2026)
  const POINT_SHAPES = ['circle', 'square', 'triangle', 'diamond', 'plus', 'cross', 'star'];
  const OPTION_VALUES = { average: ['mean', 'median', 'geometric'], intervals: ['ci95', 'sd', 'quartiles', 'none'], spread: ['columns'] };

  /* ---------- defaults ---------- */
  function presetOrSafe(preset) {
    if (preset && preset.widths && preset.font && preset.lines && preset.letters) return preset;
    throw new Error('figure: a preset object is needed (from presets.json)');
  }
  function defaultStyle(preset) {
    const p = presetOrSafe(preset), t = p.font.default;
    const axis = { from: null, to: null, step: null, scale: 'linear', dir: 'out', len: 1.2 };
    return {
      font: 'Inter',
      colours: OKABE_ITO.slice(),
      sizes: { tick: t, axis: t, title: t, legend: t, letter: p.letters.size, note: t },
      lines: { axis: p.lines.axis, tick: p.lines.tick, data: p.lines.data, bar: p.lines.data, fit: p.lines.data },
      points: { shape: 'circle', size: 1.6, fill: 'group', outline: 'surface', alpha: 1, spread: 'swarm' },
      ticks: { x: Object.assign({}, axis), y: Object.assign({}, axis) },
      grid: { x: false, y: false },
      legend: { show: true, place: 'right', order: [], frame: false },
      letter: { case: p.letters.case, bold: p.letters.bold, brackets: p.letters.brackets },
    };
  }
  /* A new figure: single-column width of its preset, height 0.7 of the width (rounded to 1 mm). */
  function newFigure(o) {
    const p = presetOrSafe(o.preset), w = p.widths.single;
    const now = o.now || new Date().toISOString();
    return {
      id: o.id, analysis: o.analysis, name: o.name || '', graph: o.graph,
      options: { marks: null, intervals: null, average: null, bar: null, spread: null, fit: null, band: null, order: [], ratio: null, second: null },
      data: { result: (o.data && o.data.result) || null, groups: ((o.data && o.data.groups) || []).slice(), measure: (o.data && o.data.measure) || null, by: (o.data && o.data.by) || null },
      size: { w, h: Math.round(w * 0.7), plotW: null, plotH: null },
      preset: p.id,
      style: defaultStyle(p),
      overrides: {},
      notes: [],
      created: now, changed: now, saved: null,
    };
  }
  function newPanel(o) {
    const p = presetOrSafe(o.preset), now = o.now || new Date().toISOString();
    return {
      id: o.id, name: o.name || '', preset: p.id, width: p.widths.double, height: 60,
      items: [], letters: { on: true, start: p.letters.case === 'lower' ? 'a' : 'A', fixed: {} },
      shared: { axisTitles: false, legend: false }, gap: 4, created: now, changed: now, saved: null,
    };
  }

  /* ---------- validation ---------- */
  function checker() {
    const errors = [];
    const fail = (path, code) => { errors.push({ path, code }); return undefined; };
    const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
    const obj = (v, path, keys, optional) => {
      if (!isObj(v)) return fail(path, 'not-an-object');
      for (const k of Object.keys(v)) if (!keys.includes(k) && !(optional || []).includes(k)) fail(path + '.' + k, 'unknown-field');
      for (const k of keys) if (!(k in v)) fail(path + '.' + k, 'missing');
      return v;
    };
    const num = (v, path, [lo, hi], nullable) => {
      if (v === null && nullable) return null;
      if (typeof v !== 'number' || !Number.isFinite(v)) return fail(path, 'not-a-number');
      return Math.min(hi, Math.max(lo, v));
    };
    const str = (v, path, max, nullable) => {
      if (v === null && nullable) return null;
      if (typeof v !== 'string') return fail(path, 'not-text');
      if (v.length > max) return fail(path, 'too-long');
      if (CONTROL.test(v)) return fail(path, 'control-character');
      return v;
    };
    const pattern = (v, path, re, nullable) => {
      if (v === null && nullable) return null;
      if (typeof v !== 'string' || !re.test(v)) return fail(path, 'bad-value');
      return v;
    };
    const oneOf = (v, path, list, nullable) => {
      if (v === null && nullable) return null;
      if (!list.includes(v)) return fail(path, 'bad-value');
      return v;
    };
    const bool = (v, path) => (typeof v === 'boolean' ? v : fail(path, 'not-true-or-false'));
    const arr = (v, path, max, each) => {
      if (!Array.isArray(v)) return fail(path, 'not-a-list');
      if (v.length > max) return fail(path, 'too-many');
      return v.map((x, i) => each(x, `${path}[${i}]`));
    };
    const date = (v, path, nullable) => pattern(v, path, DATE, nullable);
    return { errors, fail, isObj, obj, num, str, pattern, oneOf, bool, arr, date };
  }

  function axisTicks(c, v, path) {
    if (!c.obj(v, path, ['from', 'to', 'step', 'scale', 'dir', 'len'], ['cut', 'offset', 'decimals'])) return undefined;
    const out = {
      from: c.num(v.from, path + '.from', LIMITS.axisValue, true),
      to: c.num(v.to, path + '.to', LIMITS.axisValue, true),
      step: v.step === null ? null : (typeof v.step === 'number' && v.step > 0 && Number.isFinite(v.step) ? v.step : c.fail(path + '.step', 'bad-value')),
      scale: c.oneOf(v.scale, path + '.scale', ['linear', 'log']),
      dir: c.oneOf(v.dir, path + '.dir', ['in', 'out']),
      len: c.num(v.len, path + '.len', LIMITS.tickLen),
    };
    // F4: cut (optional). true: the axis ends may hide values, which are cut off and the axis marked with a break;
    // false: such ends are refused (axis-hides-data). Absent or null: as before F4 (values outside warned of only).
    if ('cut' in v) out.cut = v.cut === null ? null : c.bool(v.cut, path + '.cut');
    // Editor (19 November 2026): offset (optional, mm). On the y axis of a graph of groups: how far the first group
    // stands in from the axis line (more than zero) or is drawn nearer to it (less than zero). Absent or 0: as before.
    if ('offset' in v) out.offset = v.offset === null ? null : c.num(v.offset, path + '.offset', [-20, 60]);
    // Figure page (22 November 2026): decimals (optional), the fewest decimal places the axis numbers show (0 to 6).
    if ('decimals' in v) out.decimals = v.decimals === null ? null : c.num(v.decimals, path + '.decimals', [0, 6]);
    return out;
  }
  function style(c, s, path) {
    if (!c.obj(s, path, ['font', 'colours', 'sizes', 'lines', 'points', 'ticks', 'grid', 'legend', 'letter'], ['interval', 'marks'])) return undefined;
    const out = {};
    // Editor (19 November 2026): marks (optional), the person's own look for one group or one point. Keys: a group
    // index, or "<group index>:<point index>". Absent: every point is drawn from style.points, as before.
    if ('marks' in s && c.obj(s.marks, path + '.marks', [], ['groups', 'points'])) {
      out.marks = {};
      for (const part of ['groups', 'points']) {
        if (!(part in s.marks)) continue;
        const src = s.marks[part], key = part === 'groups' ? /^\d{1,3}$/ : /^\d{1,3}:\d{1,6}$/, p0 = `${path}.marks.${part}`;
        if (!c.isObj(src)) { c.fail(p0, 'not-an-object'); continue; }
        const keys = Object.keys(src);
        if (keys.length > MAX_MARKS) { c.fail(p0, 'too-many'); continue; }
        out.marks[part] = {};
        for (const k of keys) {
          if (!key.test(k)) { c.fail(p0, 'bad-key'); continue; }
          const v = src[k], pk = `${p0}.${k}`;
          if (!c.obj(v, pk, [], ['shape', 'size', 'fill', 'outline', 'outlineWidth', 'dx', 'alpha', 'outlineAlpha', 'hidden', 'ring'])) continue;
          const o = {}, paintOf = (x, pp) => (x === 'none' ? x : c.pattern(x, pp, COLOUR));
          if ('shape' in v) o.shape = c.oneOf(v.shape, pk + '.shape', POINT_SHAPES);
          if ('size' in v) o.size = c.num(v.size, pk + '.size', LIMITS.pointMm);
          if ('fill' in v) o.fill = paintOf(v.fill, pk + '.fill');
          if ('outline' in v) o.outline = paintOf(v.outline, pk + '.outline');
          if ('outlineWidth' in v) o.outlineWidth = c.num(v.outlineWidth, pk + '.outlineWidth', [0, 5]);
          if ('dx' in v) o.dx = c.num(v.dx, pk + '.dx', [-5, 5]);   // editor revision: a sideways nudge in mm, drawing only
          // figure menu (28 Nov 2026): fill and outline see-through on their own (1 solid), a point hidden from view or ringed
          if ('alpha' in v) o.alpha = c.num(v.alpha, pk + '.alpha', LIMITS.alpha);
          if ('outlineAlpha' in v) o.outlineAlpha = c.num(v.outlineAlpha, pk + '.outlineAlpha', LIMITS.alpha);
          if ('hidden' in v) o.hidden = c.bool(v.hidden, pk + '.hidden');
          if ('ring' in v) o.ring = c.bool(v.ring, pk + '.ring');
          out.marks[part][k] = o;
        }
      }
    }
    if ('interval' in s && c.obj(s.interval, path + '.interval', ['shape', 'place'], ['band'])) {
      out.interval = {
        shape: c.oneOf(s.interval.shape, path + '.interval.shape', INTERVAL.shape, true),
        place: c.oneOf(s.interval.place, path + '.interval.place', INTERVAL.place),
      };
      // F4: band (optional): behind the points, true draws the light band (the default there), false the shape
      if ('band' in s.interval) out.interval.band = s.interval.band === null ? null : c.bool(s.interval.band, path + '.interval.band');
    }
    out.font = c.oneOf(s.font, path + '.font', ['Inter']);
    out.colours = c.arr(s.colours, path + '.colours', MAX_COLOURS, (x, p) => c.pattern(x, p, COLOUR));
    if (Array.isArray(s.colours) && !s.colours.length) c.fail(path + '.colours', 'empty');
    if (c.obj(s.sizes, path + '.sizes', ['tick', 'axis', 'title', 'legend', 'letter', 'note'])) {
      out.sizes = {}; for (const k of ['tick', 'axis', 'title', 'legend', 'letter', 'note']) out.sizes[k] = c.num(s.sizes[k], `${path}.sizes.${k}`, LIMITS.pt);
    }
    if (c.obj(s.lines, path + '.lines', ['axis', 'tick', 'data', 'bar', 'fit'])) {
      out.lines = {}; for (const k of ['axis', 'tick', 'data', 'bar', 'fit']) out.lines[k] = c.num(s.lines[k], `${path}.lines.${k}`, LIMITS.line);
    }
    const pt = s.points;
    if (c.obj(pt, path + '.points', ['shape', 'size', 'fill', 'outline', 'alpha', 'spread'])) {
      const paint = (v, p) => (v === 'group' || v === 'none' || v === 'surface' ? v : c.pattern(v, p, COLOUR));
      out.points = {
        shape: c.oneOf(pt.shape, path + '.points.shape', ['circle', 'square', 'triangle', 'diamond']),
        size: c.num(pt.size, path + '.points.size', LIMITS.pointMm),
        fill: paint(pt.fill, path + '.points.fill'),
        outline: paint(pt.outline, path + '.points.outline'),
        alpha: c.num(pt.alpha, path + '.points.alpha', LIMITS.alpha),
        spread: c.oneOf(pt.spread, path + '.points.spread', ['swarm', 'jitter', 'none', 'ties']),
      };
    }
    if (c.obj(s.ticks, path + '.ticks', ['x', 'y'])) out.ticks = { x: axisTicks(c, s.ticks.x, path + '.ticks.x'), y: axisTicks(c, s.ticks.y, path + '.ticks.y') };
    if (c.obj(s.grid, path + '.grid', ['x', 'y'])) out.grid = { x: c.bool(s.grid.x, path + '.grid.x'), y: c.bool(s.grid.y, path + '.grid.y') };
    if (c.obj(s.legend, path + '.legend', ['show', 'place', 'order', 'frame'])) out.legend = {
      show: c.bool(s.legend.show, path + '.legend.show'),
      place: c.oneOf(s.legend.place, path + '.legend.place', ['right', 'top', 'bottom', 'inside']),
      order: c.arr(s.legend.order, path + '.legend.order', MAX_GROUPS, (x, p) => c.pattern(x, p, ID)),
      frame: c.bool(s.legend.frame, path + '.legend.frame'),
    };
    if (c.obj(s.letter, path + '.letter', ['case', 'bold', 'brackets'])) out.letter = {
      case: c.oneOf(s.letter.case, path + '.letter.case', ['upper', 'lower']),
      bold: c.bool(s.letter.bold, path + '.letter.bold'),
      brackets: c.bool(s.letter.brackets, path + '.letter.brackets'),
    };
    return out;
  }
  function override(c, id, v, path) {
    if (!c.obj(v, path, [], ['text', 'size', 'colour', 'x', 'y', 'hidden', 'bold', 'runs'])) return undefined;
    const o = {};
    if ('text' in v) {
      if (/^bracket-/.test(id)) c.fail(path + '.text', 'result-text-not-editable');
      else {
        const t = c.str(v.text, path + '.text', MAX_TEXT);
        if (typeof t === 'string' && looksLikeResult(t)) c.fail(path + '.text', 'looks-like-a-result');
        else o.text = t;
      }
    }
    if ('size' in v) o.size = c.num(v.size, path + '.size', LIMITS.pt);
    if ('colour' in v) o.colour = c.pattern(v.colour, path + '.colour', COLOUR);
    if ('x' in v) o.x = c.num(v.x, path + '.x', [-500, 500]);
    if ('y' in v) o.y = c.num(v.y, path + '.y', [-500, 500]);
    if ('hidden' in v) o.hidden = c.bool(v.hidden, path + '.hidden');
    /* formatted words (Part B, 5 Dec 2026): runs for a title, or a list of runs (one per group name) for x-labels; never result text */
    if ('runs' in v) {
      const R = F.rich, one = r => { const x = R ? R.clean(r) : null; if (x && looksLikeResult(R.plain(x))) { c.fail(path + '.runs', 'looks-like-a-result'); return null; } return x; };
      if (!Array.isArray(v.runs) || /^bracket-/.test(id)) c.fail(path + '.runs', 'bad-runs');
      else o.runs = id === 'x-labels' ? v.runs.slice(0, 200).map(r => (Array.isArray(r) ? one(r) : null)) : one(v.runs);
    }
    if ('bold' in v) o.bold = c.bool(v.bold, path + '.bold');   // editor, 19 November 2026: drawn for x-labels (bold group names)
    return o;
  }
  const optionValue = (c, v, p) => (v === null || typeof v === 'boolean' ? v : c.pattern(v, p, WORD));

  function validateFigure(input) {
    const c = checker(), P = 'figure';
    if (!c.obj(input, P, ['id', 'analysis', 'name', 'graph', 'options', 'data', 'size', 'preset', 'style', 'overrides', 'notes', 'created', 'changed', 'saved'])) return { ok: false, errors: c.errors };
    const v = input, out = {};
    out.id = c.pattern(v.id, P + '.id', ID);
    out.analysis = c.pattern(v.analysis, P + '.analysis', ID);
    out.name = c.str(v.name, P + '.name', MAX_NAME);
    out.graph = c.pattern(v.graph, P + '.graph', WORD);
    const OPT = ['marks', 'intervals', 'average', 'bar', 'spread', 'fit', 'band', 'order', 'ratio', 'second'];
    if (c.obj(v.options, P + '.options', OPT)) {
      out.options = {};
      for (const k of OPT) out.options[k] = k === 'order' ? c.arr(v.options.order, P + '.options.order', MAX_GROUPS, (x, p) => c.pattern(x, p, ID)) : optionValue(c, v.options[k], `${P}.options.${k}`);
      for (const k of Object.keys(OPTION_VALUES)) if ((typeof out.options[k] === 'string' || typeof out.options[k] === 'boolean') && !OPTION_VALUES[k].includes(out.options[k])) out.options[k] = c.fail(`${P}.options.${k}`, 'bad-value');
    }
    if (c.obj(v.data, P + '.data', ['result', 'groups', 'measure', 'by'])) out.data = {
      result: c.pattern(v.data.result, P + '.data.result', ID, true),
      groups: c.arr(v.data.groups, P + '.data.groups', MAX_GROUPS, (x, p) => c.pattern(x, p, ID)),
      measure: c.pattern(v.data.measure, P + '.data.measure', ID, true),
      by: c.pattern(v.data.by, P + '.data.by', ID, true),
    };
    if (c.obj(v.size, P + '.size', ['w', 'h', 'plotW', 'plotH'])) out.size = {
      w: c.num(v.size.w, P + '.size.w', LIMITS.mm), h: c.num(v.size.h, P + '.size.h', LIMITS.mm),
      plotW: c.num(v.size.plotW, P + '.size.plotW', LIMITS.mm, true), plotH: c.num(v.size.plotH, P + '.size.plotH', LIMITS.mm, true),
    };
    out.preset = c.pattern(v.preset, P + '.preset', WORD);
    out.style = style(c, v.style, P + '.style');
    if (c.isObj(v.overrides)) {
      const keys = Object.keys(v.overrides);
      if (keys.length > MAX_OVERRIDES) c.fail(P + '.overrides', 'too-many');
      else {
        out.overrides = {};
        for (const k of keys) {
          if (!ELEMENT.test(k)) { c.fail(`${P}.overrides.${k.slice(0, 40)}`, 'bad-element-id'); continue; }
          out.overrides[k] = override(c, k, v.overrides[k], `${P}.overrides.${k}`);
        }
      }
    } else c.fail(P + '.overrides', 'not-an-object');
    out.notes = c.arr(v.notes, P + '.notes', MAX_NOTES, (n, p) => {
      if (!c.obj(n, p, ['id', 'text', 'x', 'y', 'size'])) return undefined;
      const t = c.str(n.text, p + '.text', MAX_TEXT);
      if (typeof t === 'string' && looksLikeResult(t)) c.fail(p + '.text', 'looks-like-a-result');
      return { id: c.pattern(n.id, p + '.id', ID), text: t, x: c.num(n.x, p + '.x', [-500, 500]), y: c.num(n.y, p + '.y', [-500, 500]), size: c.num(n.size, p + '.size', LIMITS.pt) };
    });
    out.created = c.date(v.created, P + '.created');
    out.changed = c.date(v.changed, P + '.changed');
    out.saved = c.date(v.saved, P + '.saved', true);
    return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value: out };
  }

  function validatePanel(input) {
    const c = checker(), P = 'panel';
    if (!c.obj(input, P, ['id', 'name', 'preset', 'width', 'height', 'items', 'letters', 'shared', 'gap', 'created', 'changed', 'saved'])) return { ok: false, errors: c.errors };
    const v = input, out = {};
    out.id = c.pattern(v.id, P + '.id', ID);
    out.name = c.str(v.name, P + '.name', MAX_NAME);
    out.preset = c.pattern(v.preset, P + '.preset', WORD);
    out.width = c.num(v.width, P + '.width', LIMITS.mm);
    out.height = c.num(v.height, P + '.height', LIMITS.mm);
    out.items = c.arr(v.items, P + '.items', MAX_ITEMS, (it, p) => (c.obj(it, p, ['figure', 'x', 'y'])
      ? { figure: c.pattern(it.figure, p + '.figure', ID), x: c.num(it.x, p + '.x', [-500, 500]), y: c.num(it.y, p + '.y', [-500, 500]) } : undefined));
    if (c.obj(v.letters, P + '.letters', ['on', 'start', 'fixed'])) {
      const L = v.letters, letter = (x, p) => c.pattern(x, p, /^[A-Za-z]$/);
      out.letters = { on: c.bool(L.on, P + '.letters.on'), start: letter(L.start, P + '.letters.start'), fixed: {} };
      if (c.isObj(L.fixed)) {
        const keys = Object.keys(L.fixed);
        if (keys.length > MAX_ITEMS) c.fail(P + '.letters.fixed', 'too-many');
        else for (const k of keys) {
          if (!ID.test(k) || k === '__proto__') { c.fail(`${P}.letters.fixed.${k.slice(0, 64)}`, 'bad-value'); continue; }
          out.letters.fixed[k] = letter(L.fixed[k], `${P}.letters.fixed.${k}`);
        }
      } else c.fail(P + '.letters.fixed', 'not-an-object');
    }
    if (c.obj(v.shared, P + '.shared', ['axisTitles', 'legend'])) out.shared = { axisTitles: c.bool(v.shared.axisTitles, P + '.shared.axisTitles'), legend: c.bool(v.shared.legend, P + '.shared.legend') };
    out.gap = c.num(v.gap, P + '.gap', LIMITS.gap);
    out.created = c.date(v.created, P + '.created');
    out.changed = c.date(v.changed, P + '.changed');
    out.saved = c.date(v.saved, P + '.saved', true);
    return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value: out };
  }

  /* ---------- save and load ---------- */
  const MAX_JSON = 2 * 1024 * 1024;
  function toJSON(record) { return JSON.stringify(record); }
  function fromJSON(text, kind) {
    if (typeof text !== 'string') return { ok: false, errors: [{ path: kind, code: 'not-text' }] };
    if (text.length > MAX_JSON) return { ok: false, errors: [{ path: kind, code: 'too-long' }] };
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { return { ok: false, errors: [{ path: kind, code: 'not-json' }] }; }
    return kind === 'panel' ? validatePanel(parsed) : validateFigure(parsed);
  }

  F.model = { OKABE_ITO, LIMITS, INTERVAL, OPTION_VALUES, POINT_SHAPES, newFigure, newPanel, defaultStyle, validateFigure, validatePanel, toJSON, fromJSON, looksLikeResult };
})(typeof globalThis !== 'undefined' ? globalThis : this);
