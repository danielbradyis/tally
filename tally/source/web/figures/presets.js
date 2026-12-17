/* Tally figures, journal presets (Oscail Office). Built from the publisher data file
   tally/docs/research/2026-11-12 figures/journal-figure-rules.json (TF-J-1 to TF-J-4).
   build(rules) turns each entry of rules.derived_presets into a preset. A value the publisher does not state is
   taken from Safe common and, where the publisher sets a range, moved inside it; every value records where it came
   from (`from`: 'stated', 'safe-common' or 'safe-common, moved into the stated range'), so the chooser can show
   "not stated" and "not yet checked" (unverified entries) rather than guess.
   tools/make-presets.mjs runs build() and writes presets.json, which is what Tally ships (the data file is not).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const isNum = v => typeof v === 'number' && Number.isFinite(v);

  function build(rules) {
    if (!rules || !Array.isArray(rules.publishers) || !Array.isArray(rules.derived_presets)) throw new Error('presets: the data file has no publishers or derived_presets');
    const byId = new Map(rules.publishers.map(p => [p.id, p]));
    const safe = byId.get('safe-common');
    if (!safe) throw new Error('presets: the data file has no safe-common entry');
    return rules.derived_presets.map(id => {
      const p = byId.get(id);
      if (!p) throw new Error(`presets: derived preset "${id}" has no entry`);
      return one(p, safe);
    });
  }

  function one(p, safe) {
    const from = {};
    // pick(stated value, safe-common value, [lo, hi]) records where the value came from
    const pick = (key, stated, fallback, lo, hi) => {
      if (isNum(stated) || (typeof stated === 'string' && stated) || typeof stated === 'boolean') { from[key] = 'stated'; return stated; }
      let v = fallback, moved = false;
      if (isNum(v) && isNum(lo) && v < lo) { v = lo; moved = true; }
      if (isNum(v) && isNum(hi) && v > hi) { v = hi; moved = true; }
      from[key] = moved ? 'safe-common, moved into the stated range' : 'safe-common';
      return v;
    };
    const first = v => (Array.isArray(v) ? v.find(isNum) : v);
    const w = p.widths_mm || {}, sw = safe.widths_mm, fs = p.font_size_pt || {}, sfs = safe.font_size_pt;
    const wMin = isNum(w.min) ? w.min : null, wMax = isNum(w.max) ? w.max : null;
    const fMin = isNum(fs.min) ? fs.min : null, fMax = isNum(fs.max) ? fs.max : null;
    const lineMin = isNum(p.min_line_pt) ? p.min_line_pt : null;
    const ld = p.line_defaults_pt || {}, sld = safe.line_defaults_pt;
    const pl = p.panel_letters || {}, spl = safe.panel_letters;
    const fontDefault = pick('font.default', fs.default, sfs.default, fMin, fMax);
    const preset = {
      id: p.id,
      name: p.name,
      verified: p.verified,
      covers: (p.covers || []).slice(),
      sources: (p.sources || []).map(s => ({ key: s.key, url: s.url, fetched: s.fetched, read: s.read })),
      widths: {
        single: pick('widths.single', w.single, sw.single, wMin, wMax),
        oneHalf: pick('widths.oneHalf', first(w.one_and_half), sw.one_and_half, wMin, wMax),
        double: pick('widths.double', w.double, sw.double, wMin, wMax),
        min: pick('widths.min', w.min, null),
        max: pick('widths.max', w.max, sw.max),
      },
      maxHeight: pick('maxHeight', p.max_height_mm, safe.max_height_mm),
      font: {
        family: 'Inter',
        default: fontDefault,
        min: pick('font.min', fs.min, sfs.min, null, fontDefault),
        max: pick('font.max', fs.max, null),
        title: pick('font.title', fs.title, null),   // axis titles, when the entry states their own size (the Poster preset, 5 Dec 2026); null: as default
      },
      lines: {
        min: pick('lines.min', p.min_line_pt, safe.min_line_pt),
        axis: pick('lines.axis', ld.axis, sld.axis, lineMin),
        tick: pick('lines.tick', ld.tick, sld.tick, lineMin),
        data: pick('lines.data', ld.data, sld.data, lineMin),
      },
      letters: {
        case: pick('letters.case', pl.case === 'either' ? null : pl.case, spl.case),
        size: pick('letters.size', pl.size_pt, Math.max(spl.size_pt, fontDefault + 1), fMin, fMax),
        bold: pick('letters.bold', pl.bold, spl.bold),
        brackets: pick('letters.brackets', pl.brackets, spl.brackets),
        position: pick('letters.position', pl.position, spl.position),
      },
      resolution: {
        lineArt: pick('resolution.lineArt', (p.resolution_dpi || {}).line_art, safe.resolution_dpi.line_art),
        halftone: pick('resolution.halftone', (p.resolution_dpi || {}).halftone, safe.resolution_dpi.halftone),
        combination: pick('resolution.combination', (p.resolution_dpi || {}).combination, safe.resolution_dpi.combination),
      },
      formats: {
        preferred: ((p.formats || {}).preferred || []).slice(),
        accepted: ((p.formats || {}).accepted || []).slice(),
        refused: ((p.formats || {}).refused || []).slice(),
      },
      colourMode: pick('colourMode', p.colour_mode, safe.colour_mode),
      textOutlined: pick('textOutlined', p.text_outlined, safe.text_outlined),
      from,
    };
    if (from['letters.size'] === 'safe-common') from['letters.size'] = 'safe-common (9 pt, or 1 pt above the text size when that is larger)';
    if (pl.case === 'either') preset.from['letters.case'] = 'safe-common (the publisher allows either case)';
    return preset;
  }

  /* The journal widths a menu offers: the widths of one preset, in mm, narrowest first. The only list of widths: the
     figure page, its A4 and journal sheets and the export all ask this, so no width is typed in twice. */
  function widthChoices(preset) {
    const w = preset && preset.widths && typeof preset.widths === 'object' ? preset.widths : {};
    return ['single', 'oneHalf', 'double'].filter(k => typeof w[k] === 'number' && isFinite(w[k])).map(k => ({ key: k, mm: w[k] }));
  }
  F.presets = { build, widthChoices };
})(typeof globalThis !== 'undefined' ? globalThis : this);
