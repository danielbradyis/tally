/* Tally figures, drawing core (Oscail Office): true-size SVG in millimetres and points.
   Specification: tally/docs/design/2026-11-12 Figures (specification).md, TF-D-3, TF-E-1, TF-X-2 (SVG), section 7.
   - One SVG user unit is one point (1 pt = 25.4 / 72 mm). The root carries width and height in mm and a viewBox in
     pt, so every font-size and stroke-width in the file reads directly in points, and resizing a figure changes the
     viewBox and the plot area, never a text size or a line weight.
   - Text is measured with Inter 4.x advance widths (font-metrics.js); no page or canvas is needed.
     Kerning is not applied, so a measured width can be up to about 2% wide; layout keeps a gap for it.
   - Every text from a file is escaped here (AGENTS.md rule 6). No inline style attributes (strict CSP): presentation
     attributes only. Every group carries data-el with a stable element id (section 7.1).
   - Look values that are not in the figure record (gaps, ink, background) come from a "look" object, so the
     signature style can replace them without touching the record (DEFAULT_LOOK below).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};

  /* ---------- units ---------- */
  const MM_PER_PT = 25.4 / 72;
  const units = {
    MM_PER_PT,
    PT_PER_MM: 72 / 25.4,
    ptToMm: pt => pt * MM_PER_PT,
    mmToPt: mm => mm / MM_PER_PT,
  };

  /* Numbers written into SVG: rounded to 0.001 (of a point), no exponent, no "-0". */
  function num(v) {
    if (!Number.isFinite(v)) throw new Error('figure: a coordinate is not a finite number');
    let s = (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
    if (s === '-0') s = '0';
    return s;
  }

  /* ---------- text ---------- */
  /* Every attribute is written in double quotes, so &, <, > and " are enough. */
  /* Characters XML 1.0 does not allow (C0 controls except tab and newlines, U+FFFE, U+FFFF, lone surrogates) are
     dropped, so a name from a data file can never make the file unreadable. */
  const esc = s => String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function face(bold) {
    const m = F.fontMetrics;
    if (!m) throw new Error('figure: font-metrics.js is not loaded');
    return bold ? m.bold : m.regular;
  }
  const text = {
    /* Width in pt of a string at a size in pt. */
    width(str, sizePt, bold) {
      const f = face(bold); let w = 0;
      for (const ch of String(str)) { const v = f.widths[ch.codePointAt(0)]; w += v === undefined ? f.missing : v; }
      return w / f.upm * sizePt;
    },
    /* Characters the font metrics do not cover (TF-C-9 warns about them later). */
    unsupported(str) {
      const f = face(false), out = [];
      for (const ch of String(str)) if (f.widths[ch.codePointAt(0)] === undefined && !out.includes(ch)) out.push(ch);
      return out;
    },
    capHeight: (sizePt, bold) => face(bold).capHeight / face(bold).upm * sizePt,
    ascent: (sizePt, bold) => face(bold).ascender / face(bold).upm * sizePt,
    descent: (sizePt, bold) => -face(bold).descender / face(bold).upm * sizePt,
  };

  /* ---------- scales ---------- */
  function linear(d0, d1, r0, r1) {
    if (!(Number.isFinite(d0) && Number.isFinite(d1)) || d0 === d1) throw new Error('figure: a linear scale needs two different finite ends');
    const k = (r1 - r0) / (d1 - d0);
    const f = v => r0 + (v - d0) * k;
    f.inv = p => d0 + (p - r0) / k;
    f.type = 'linear'; f.domain = [d0, d1]; f.range = [r0, r1];
    return f;
  }
  function log(d0, d1, r0, r1) {
    if (!(d0 > 0 && d1 > 0) || d0 === d1 || !Number.isFinite(d0) || !Number.isFinite(d1)) throw new Error('figure: a log scale needs two different ends above zero');
    const l0 = Math.log10(d0), k = (r1 - r0) / (Math.log10(d1) - l0);
    const f = v => { if (!(v > 0)) throw new Error('figure: a log scale cannot place zero or a negative value'); return r0 + (Math.log10(v) - l0) * k; };
    f.inv = p => Math.pow(10, l0 + (p - r0) / k);
    f.type = 'log'; f.domain = [d0, d1]; f.range = [r0, r1];
    return f;
  }
  /* Categories spread evenly; each gets a band and a centre. */
  function band(categories, r0, r1) {
    const n = categories.length;
    if (!n) throw new Error('figure: a band scale needs at least one category');
    const w = (r1 - r0) / n;
    const f = i => r0 + w * (i + 0.5);
    f.type = 'band'; f.bandwidth = Math.abs(w); f.domain = categories.slice(); f.range = [r0, r1];
    return f;
  }

  /* ---------- ticks ---------- */
  const MINUS = '\u2212';
  function decimalsOf(step) {
    for (let d = 0; d <= 12; d++) if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-9 * 10 ** d) return d;
    return 12;
  }
  function formatTick(v, decimals) {
    let s = v.toFixed(decimals);
    if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
    return s.replace('-', MINUS);
  }
  function niceStep(span, count) {
    const raw = span / Math.max(1, count), mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  }
  /* Linear ticks: from, to and step may be given (style.ticks); missing ones are chosen (about `count` ticks, step 1, 2
     or 5 times a power of ten) and the ends are widened to whole steps. Returns { from, to, step, ticks: [{value, label}] }. */
  function linearTicks(lo, hi, opt = {}) {
    if (!(Number.isFinite(lo) && Number.isFinite(hi))) throw new Error('figure: ticks need finite ends');
    if (lo > hi) [lo, hi] = [hi, lo];
    if (lo === hi) { lo -= Math.abs(lo) / 2 || 1; hi += Math.abs(hi) / 2 || 1; }
    // the person's ends are used only when they make a range (from below to); a step only when it gives 1 to 200 ticks
    if (!(Number.isFinite(opt.from) && Number.isFinite(opt.to) && opt.from < opt.to)) {
      if (Number.isFinite(opt.from) && opt.from >= hi) opt = Object.assign({}, opt, { from: null });
      if (Number.isFinite(opt.to) && opt.to <= (Number.isFinite(opt.from) ? opt.from : lo)) opt = Object.assign({}, opt, { to: null });
    }
    const from0 = Number.isFinite(opt.from) ? opt.from : lo, to0 = Number.isFinite(opt.to) ? opt.to : hi;
    const span = to0 - from0;
    if (!Number.isFinite(span) || span <= 0) throw new Error('figure: the axis range is not usable');
    const step = opt.step > 0 && span / opt.step <= 200 && span / opt.step >= 1 ? opt.step : niceStep(span, opt.count || 5);
    const from = Number.isFinite(opt.from) ? opt.from : Math.floor(from0 / step + 1e-9) * step;
    const to = Number.isFinite(opt.to) ? opt.to : Math.ceil(to0 / step - 1e-9) * step;
    const dec = Number.isInteger(opt.decimals) && opt.decimals >= 0 && opt.decimals <= 6 ? Math.max(decimalsOf(step), opt.decimals) : decimalsOf(step), out = [];   // decimals: at least that many (figure page, 22 Nov 2026)
    const first = Math.ceil(from / step - 1e-9);
    for (let i = first; i * step <= to + step * 1e-9 && out.length < 200; i++) {
      const v = Number((i * step).toFixed(Math.min(dec + 2, 15)));
      out.push({ value: v, label: formatTick(v, dec) });
    }
    return { from, to, step, ticks: out };
  }
  /* THE value-axis rule (job y-axis, Daniel 2 Dec 2026: "starts at 0 for bars and for data near zero; a close range otherwise";
     the paired figure's empty gap above 14 "looks dumb"). One place for every graph that has the axis chosen for the person.
     lo, hi: the lowest and highest SHOWN value (points, means and interval ends). opt:
       bars: the mark is a length from the base: the axis starts (or, all below zero, ends) at 0, always.
       from, to, step: the person's own limits; each one wins over the rule (a crop).
       max: a ceiling the axis never passes when the data do not (percentages).
     Other graphs, all values >= 0: from 0 when lo <= hi / 2, else from the nice tick at or below lo (mirrored for values <= 0);
     data across 0 always show 0. The top is the first nice tick at or above hi, so the space above the data is under one step;
     the step (1, 2 or 5 times a power of ten) gives 4 to 6 ticks, the one that leaves the least empty space first.
     Returns { from, to, step }, or null when there is no range to choose from (the caller keeps its own). Log axes do not come here. */
  function valueAxis(lo, hi, opt = {}) {
    const fin = Number.isFinite, tidy = v => Number(v.toPrecision(12));
    if (!(fin(lo) && fin(hi))) return null;
    if (lo > hi) [lo, hi] = [hi, lo];
    const uFrom = fin(opt.from) ? opt.from : null, uTo = fin(opt.to) ? opt.to : null, uStep = opt.step > 0 ? opt.step : null;
    if (uFrom !== null && uTo !== null) return uFrom < uTo ? { from: uFrom, to: uTo, step: uStep || niceStep(uTo - uFrom, 5) } : null;
    if (lo === hi && !opt.bars) return null;                           // one value: the caller's own widening
    const down = hi <= 0 && lo < 0;                                    // every value below zero: the mirror image
    const zeroLow = !down && lo >= 0 && (!!opt.bars || lo <= hi / 2), zeroHigh = down && (!!opt.bars || hi >= lo / 2);
    const cands = [];
    // the step's decade comes from the data's own span (from the base or the person's end to the far end), so every scale gets 4 to 6 ticks
    const farTop = uTo !== null ? uTo : zeroHigh ? 0 : hi, farBot = uFrom !== null ? uFrom : zeroLow ? 0 : lo;
    const ref = Math.max(farTop - farBot, hi - lo, zeroLow ? hi : 0, zeroHigh ? -lo : 0);
    if (!(ref > 0) || !Number.isFinite(ref)) return null;
    const kc = Math.floor(Math.log10(ref));
    if (uStep) cands.push(uStep); else for (let k = kc - 2; k <= kc + 1; k++) for (const m of [1, 2, 5]) cands.push(m * Math.pow(10, k));
    let best = null;
    for (const step of cands) {
      /* no data point on the axis start or its end (Daniel, 5 Dec 2026: "your y-axis starts at 1.6 and there's a value on 1.6, so it should not start
         at 1.6 but 1.5. So you can fully see the data point"; the value was 1.601): a value on a nice tick, or within a tenth of a step of it (where a
         point of 1.7 mm would touch the axis line), takes the axis further; a base of 0 stays */
      const on = (v, t) => Math.abs(v - t) <= step * 0.1;
      let from0 = uFrom !== null ? uFrom : uTo !== null ? uTo - Math.ceil((uTo - lo) / step - 1e-9) * step : zeroLow ? 0 : Math.floor(lo / step + 1e-9) * step;
      const downStep = uFrom === null && !zeroLow && on(lo, from0) && !(from0 - step < 0 && lo >= 0);
      if (downStep) from0 -= step;
      let to0 = uTo !== null ? uTo : uFrom !== null ? uFrom + Math.ceil((hi - uFrom) / step - 1e-9) * step : zeroHigh ? 0 : Math.ceil(hi / step - 1e-9) * step;
      /* at the top half a step, with no tick of its own: the point shows whole and no empty band comes back (Daniel, 2 Dec 2026: the gap above 14 "looks dumb") */
      if (uTo === null && !zeroHigh && on(hi, to0) && !(to0 + step > 0 && hi <= 0)) to0 += step / 2;
      let from = tidy(from0);
      let to = tidy(to0);
      if (fin(opt.max) && uTo === null && to > opt.max && hi <= opt.max) to = opt.max;
      if (!(to > from)) continue;
      let ticks = Math.floor((to - from) / step + 1e-6) + 1;
      /* a step down that would make more than 6 ticks: half a step, with no tick of its own, as at the top */
      if (downStep && ticks > 6) { from = tidy(from + step / 2); ticks = Math.floor((to - from) / step + 1e-6) + 1; }
      const off = ticks >= 4 && ticks <= 6 ? 0 : ticks >= 3 && ticks <= 7 ? 1 : 2 + Math.abs(ticks - 5);   // 4 to 6 ticks first
      /* the space left at the open end, and at a start that is not 0 (an axis started a step below the data leaves the least room: 1.5 to 2.0, not 1.4 to 2.0) */
      const empty = ((down ? lo - from : to - hi) + (down ? (zeroHigh ? 0 : to - hi) : (zeroLow ? 0 : lo - from))) / (to - from);
      /* Prefer clean decade increments (e.g. 0, 10, 20, 30, 40, 50, 60) over coarse 20-step 4-tick scales when bounds are identical */
      const isPow10 = v => v > 0 && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9;
      const skipCoarse = best && best.off === 1 && best.ticks === 7 && off === 0 && best.from === from && best.to === to && Math.abs(step - best.step * 2) < 1e-9 && isPow10(best.step);
      const decadeRefines = best && off === 1 && ticks === 7 && best.off === 0 && best.from === from && best.to === to && Math.abs(best.step - step * 2) < 1e-9 && isPow10(step);
      const better = !skipCoarse && (!best || decadeRefines || off < best.off || (off === best.off && empty < best.empty - 1e-9));
      if (better) best = { off, empty, from, to, step: tidy(step), ticks };
    }
    return best ? { from: best.from, to: best.to, step: best.step } : null;
  }
  const SUP = { '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079', '-': '\u207b' };
  function powerLabel(k) {
    if (k >= -3 && k <= 4) return formatTick(Number('1e' + k), Math.max(0, -k));
    return '10' + String(k).split('').map(c => SUP[c]).join('');
  }
  /* Log ticks. Over two decades or more: whole decades, the ends widened to decades. Over less: 1, 2 and 5 times
     each power of ten, the ends widened to the nearest such value. */
  function logTicks(lo, hi) {
    if (!(lo > 0 && hi > 0) || !Number.isFinite(lo) || !Number.isFinite(hi)) throw new Error('figure: log ticks need finite values above zero');
    if (lo > hi) [lo, hi] = [hi, lo];
    const k0 = Math.floor(Math.log10(lo) + 1e-9), k1 = Math.ceil(Math.log10(hi) - 1e-9), out = [];
    const label = (m, k) => (k >= -3 && k <= 4 ? formatTick(Number(m + 'e' + k), Math.max(0, -k)) : m === 1 ? powerLabel(k) : m + '\u00d7' + powerLabel(k));
    if (Math.log10(hi / lo) >= 2 || k1 - k0 > 3) {
      for (let k = k0; k <= k1 && out.length < 200; k++) out.push({ value: Number('1e' + k), label: label(1, k) });
      return { from: Number('1e' + k0), to: Number('1e' + k1), step: null, ticks: out };
    }
    const all = [];
    for (let k = k0 - 1; k <= k1; k++) for (const m of [1, 2, 5]) all.push({ value: Number(m + 'e' + k), label: label(m, k) });
    let a = all.length - 1, b = 0;
    while (a > 0 && all[a].value > lo * (1 + 1e-9)) a--;
    while (b < all.length - 1 && all[b].value < hi * (1 - 1e-9)) b++;
    const ticks = all.slice(a, b + 1);
    return { from: ticks[0].value, to: ticks[ticks.length - 1].value, step: null, ticks };
  }

  /* ---------- SVG pieces (coordinates in pt) ---------- */
  const DEFAULT_LOOK = {
    ink: '#000000',          // axes, ticks and text
    background: '#ffffff',   // figures are exported on white (TF-C-8)
    surface: '#ffffff',      // the ring around filled points
    gapTick: 3.5,            // pt between a tick's end and its label (Daniel, 5 Dec 2026: "the x-axis labels are too close to the line"; was 2)
    gapWrapped: 5,           // pt more between names on several lines and the x title, so the title does not read as one more line
    gapTitle: 3,             // pt between tick labels and the axis title
    margin: 2,               // pt kept clear at the figure's edges
    textSafety: 1.03,        // measured widths are widened by 3% for kerning and font substitution
    yTitleFit: false,        // the y title fills the axis height (Daniel, 22 Nov: "if it's not ridiculous"); F.make turns it on
    yTitleGrow: 1,           // no growing: the y title is the size of the x title (Daniel, 1 Dec: "consistent size", "x-axis labels the same as the y"; was 1.25 from 22 Nov); long titles still wrap
    yTitleFill: 0.9,         // ... to this share of the axis height
  };
  function attrs(o) {
    let s = '';
    for (const k of Object.keys(o)) { const v = o[k]; if (v === undefined || v === null || v === false) continue; s += ` ${k}="${typeof v === 'number' ? num(v) : esc(v)}"`; }
    return s;
  }
  /* ---------- formatted words (Part B, Daniel 5 Dec 2026: one Word-style format bar on any selected text) ----------
     A run is { text, bold, italic, underline, sup, sub, colour ('#rrggbb'), size (pt) }, the shape the caption and the
     report already use. Runs are drawn only while their words are the words drawn (a title changed in the sheet drops
     its old formatting instead of drawing stale words). */
  const RUN_HEX = /^#[0-9a-f]{6}$/i;
  const rich = {
    /* a clean copy, or null: only known fields, text without control characters, at most 400 runs of 400 characters */
    clean(runs) {
      if (!Array.isArray(runs)) return null;
      const out = [];
      for (const r of runs.slice(0, 400)) {
        if (!r || typeof r !== 'object' || typeof r.text !== 'string') continue;
        const t = r.text.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 400); if (!t) continue;
        const o = { text: t };
        for (const k of ['bold', 'italic', 'underline', 'strike']) if (r[k] === true) o[k] = true;
        if (r.sup === true) o.sup = true; else if (r.sub === true) o.sub = true;
        if (typeof r.colour === 'string' && RUN_HEX.test(r.colour)) o.colour = r.colour.toLowerCase();
        if (Number.isFinite(r.size) && r.size >= 4 && r.size <= 48) o.size = Math.round(r.size * 2) / 2;
        const last = out[out.length - 1];
        if (last && rich.same(last, o)) last.text += t; else out.push(o);
      }
      return out;
    },
    same: (a, b) => ['bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'colour', 'size'].every(k => a[k] === b[k]),
    plain: runs => (Array.isArray(runs) ? runs.map(r => (r && typeof r.text === 'string' ? r.text : '')).join('') : ''),
    formatted: runs => Array.isArray(runs) && runs.some(r => r && ['bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'colour', 'size'].some(k => r[k] !== undefined && r[k] !== false)),
    /* the runs for these words, or null (not formatted, or not these words) */
    fits(runs, str) { const c = rich.clean(runs); return c && rich.formatted(c) && rich.plain(c) === str ? c : null; },
    /* white space as words are kept (review, 5 Dec 2026): a no-break space or any run of spaces is one space, across runs,
       and none at the ends, so plain(runs) is the tidied words */
    squash(runs) {
      const out = []; let space = true;
      for (const r of runs || []) {
        let t = '';
        for (const ch of String(r.text || '').replace(/\s/g, ' ')) { if (ch === ' ') { if (!space) t += ch; space = true; } else { t += ch; space = false; } }
        if (t) out.push(Object.assign({}, r, { text: t }));
      }
      for (let i = out.length - 1; i >= 0; i--) { out[i].text = out[i].text.replace(/ +$/, ''); if (out[i].text) break; out.pop(); }
      return out.filter(r => r.text);
    },
    /* the part of the runs from character a to b */
    slice(runs, a, b) {
      const out = []; let at = 0;
      for (const r of runs || []) { const s = at, e = at + r.text.length; at = e; const x = Math.max(a, s), y = Math.min(b, e); if (y > x) out.push(Object.assign({}, r, { text: r.text.slice(x - s, y - s) })); }
      return out;
    },
    /* lines of a wrapped text (each a piece of str, in order) as runs */
    lines(runs, str, lines) {
      let from = 0;
      return lines.map(l => { const i = str.indexOf(l, from); if (i < 0) return null; from = i + l.length; return rich.slice(runs, i, i + l.length); });
    },
  };
  /* a run as tspan attributes; sup and sub are smaller and raised or lowered by dy, put back by the next run */
  function tspans(runs, size) {
    let out = '', shift = 0;
    for (const r of runs) {
      const sz = r.size || size, small = r.sup || r.sub ? sz * 0.7 : null, want = r.sup ? -sz * 0.35 : r.sub ? sz * 0.2 : 0;
      const td = [r.underline ? 'underline' : '', r.strike ? 'line-through' : ''].filter(Boolean).join(' ') || null;
      const a = { dy: want !== shift ? want - shift : null, 'font-size': small || (r.size && r.size !== size ? r.size : null), 'font-weight': r.bold ? 'bold' : null, 'font-style': r.italic ? 'italic' : null, 'text-decoration': td, fill: r.colour || null };
      shift = want;
      out += `<tspan${attrs(a)}>${esc(r.text)}</tspan>`;
    }
    return out;
  }
  const svg = {
    esc, num, attrs, tspans,
    line: (x1, y1, x2, y2, stroke, width, extra) => `<line${attrs({ x1, y1, x2, y2, stroke, 'stroke-width': width, ...extra })}/>`,
    circle: (cx, cy, r, extra) => `<circle${attrs({ cx, cy, r, ...extra })}/>`,
    group: (el, body, extra) => `<g${attrs({ 'data-el': el, ...extra })}>${body}</g>`,
    /* One <text> per label, no <tspan>, an explicit baseline (y), rotation by transform (spec 7.4). */
    text(x, y, str, o = {}) {
      const a = { x, y, 'font-size': o.size, 'text-anchor': o.anchor && o.anchor !== 'start' ? o.anchor : null,
        'font-weight': o.bold ? 'bold' : null, 'font-style': o.italic ? 'italic' : null, fill: o.colour || null,
        transform: o.rotate ? `rotate(${num(o.rotate)} ${num(x)} ${num(y)})` : null };
      const runs = o.runs ? rich.fits(o.runs, String(str)) : null;   // formatted words: tspans inside the one <text> (Part B)
      return `<text${attrs(a)}>${runs ? tspans(runs, o.size || 16) : esc(str)}</text>`;
    },
    /* The root: width and height in mm, viewBox in pt, a title and description for readers (TF-A-2), a white page. */
    doc(wMm, hMm, body, o = {}) {
      const w = units.mmToPt(wMm), h = units.mmToPt(hMm), font = `'${String(o.font || 'Inter').replace(/['"\\<>&]/g, '')}', Arial, sans-serif`;
      return `<svg xmlns="http://www.w3.org/2000/svg"${attrs({ width: num(wMm) + 'mm', height: num(hMm) + 'mm', viewBox: `0 0 ${num(w)} ${num(h)}`, 'font-family': font })}>`
        + `<title>${esc(o.title || '')}</title><desc>${esc(o.desc || '')}</desc>`
        + `<rect${attrs({ width: w, height: h, fill: o.background || DEFAULT_LOOK.background })}/>`
        + body + '</svg>';
    },
  };

  /* ---------- axes ---------- */
  /* Text of an element after the person's overrides (section 7.1): { text, size, colour, hidden }. */
  function over(fig, id) { return (fig && fig.overrides && fig.overrides[id]) || {}; }

  function widest(labels, size, look, bold) { let w = 0; for (const l of labels) w = Math.max(w, text.width(l, size, bold) * look.textSafety); return w; }

  /* The y title to fit the axis height (figure page, 22 Nov 2026): a title shorter than the axis grows towards it,
     never beyond look.yTitleGrow times its size; one longer than the axis goes on two lines, split at the space
     nearest its middle (one word stays one line). Returns { size, lines: [text] }. */
  /* Axis titles (Daniel, 2 Dec 2026: "Maximum 2 rows. And just make the text smaller for both if you have to. Also make the
     y-axis numbers one size smaller as well, relative to what the title is going to be"): a y title too long for the axis is
     drawn whichever way gives the larger text: on one line, smaller, or on two lines, split where the longer line is shortest
     (a short title, SHORT characters or fewer, always on one line). Sizes step down by half a point to TITLE_FLOOR (pt).
     Never more than two lines; the title's words are never changed. plotArea makes the x title the same size and the numbers
     smaller. */
  const TITLE_FLOOR = 8, SHORT = 20;   /* 8 pt, the journal size; a title of up to 20 characters ("Cocoon weight (g)") stays whole */
  /* one size smaller: the next size down on the usual ladder (16 to 14, 12 to 11, 8 to 7) */
  const LADDER = [5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36];
  const stepBelow = s => { let b = s - 1; for (const v of LADDER) if (v < s - 1e-9) b = v; return b; };
  function fitYTitle(title, size, plotH, look, bold) {
    const len = (t, s) => text.width(t, s, bold) * look.textSafety, full = len(title, size);
    if (!title || !(plotH > 0)) return { size, lines: [title] };
    // wrap-only mode (a page that already chose one grown size for all its figures): a title up to 12% over the axis stays on one line, as it fitted alone
    if (full > plotH * (look.yTitleFit && look.yTitleGrow === 1 ? 1.12 : 1)) {
      const down = s => Math.round((s - 0.5) * 10) / 10, low = Math.min(size, TITLE_FLOOR) - 1e-9;
      let one = null, two = null;
      for (let s = size; s >= low; s = down(s)) if (len(title, s) <= plotH) { one = { size: s, lines: [title] }; break; }
      const cuts = [];
      for (let i = 0; i < title.length; i++) if (title[i] === ' ') cuts.push(i);
      const split = s => cuts.map(c => [title.slice(0, c), title.slice(c + 1)]).reduce((best, x) => (Math.max(len(x[0], s), len(x[1], s)) < Math.max(len(best[0], s), len(best[1], s)) ? x : best));
      if (cuts.length && !(one && title.length <= SHORT)) for (let s = size; s >= low; s = down(s)) { const lines = split(s); if (lines.every(t => len(t, s) <= plotH)) { two = { size: s, lines }; break; } }
      if (one && (!two || one.size >= two.size)) return one;
      if (two) return two;
      /* not even two lines at the floor (a title of a whole sentence): more lines at the floor, never past the axis */
      const s = Math.min(size, TITLE_FLOOR), more = []; let cur = '';
      for (const w of title.split(' ')) { const t = cur ? cur + ' ' + w : w; if (cur && len(t, s) > plotH) { more.push(cur); cur = w; } else cur = t; }
      more.push(cur);
      return { size: s, lines: more, over: true };
    }
    if (!look.yTitleFit) return { size, lines: [title] };
    const grown = Math.min(size * look.yTitleGrow, size * plotH * look.yTitleFill / full);
    return { size: Math.max(size, Math.round(grown * 10) / 10), lines: [title] };
  }
  /* A group name wider than its slot goes on more lines, split at spaces, every line at most the slot less one space
     (Daniel, 1 Dec 2026: label sizes consistent; names never touch their neighbours). A single long word stays whole. */
  function wrapName(label, size, slot, look, bold) {
    const sp = text.width(' ', size, bold) * look.textSafety, max = slot - sp, len = t => text.width(t, size, bold) * look.textSafety;
    if (!(slot > 0) || len(label) <= max) return [label];
    const lines = []; let cur = '';
    for (const w of String(label).split(' ')) {
      const t = cur ? cur + ' ' + w : w;
      if (cur && len(t) > max) { lines.push(cur); cur = w; } else cur = t;
    }
    lines.push(cur);
    return lines;
  }
  /* Wrap an x-axis title so every line fits inside maxW (splitting at spaces, and hard-breaking unbroken identifiers if needed). */
  function wrapXTitle(title, size, maxW, look, bold) {
    const len = t => text.width(t, size, bold) * look.textSafety;
    if (!title || !(maxW > 0) || len(title) <= maxW) return [title];
    const breakWord = w => {
      if (len(w) <= maxW) return [w];
      const out = []; let cur = '';
      for (const ch of String(w)) {
        if (cur && len(cur + ch) > maxW) { out.push(cur); cur = ch; } else cur += ch;
      }
      if (cur) out.push(cur);
      return out;
    };
    const lines = []; let cur = '';
    for (const raw of String(title).split(' ')) {
      for (const w of breakWord(raw)) {
        const t = cur ? cur + ' ' + w : w;
        if (cur && len(t) > maxW) { lines.push(cur); cur = w; } else cur = t;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [title];
  }
  const titleLines = (y, look) => (y.fit ? y.fit.lines.length : 1);
  const lineStep = size => (text.ascent(size) + text.descent(size)) * 1.1;

  /* Space the y axis needs to the left of the plot, and the x axis below it, in pt. */
  /* the gaps beside numbers, names and titles grow with text above 9 pt, as a poster's (round 2, 5 Dec 2026: on A0 the numbers sat close to the axis) */
  const gapT = (look, size) => look.gapTick * Math.max(1, (size > 0 ? size : 9) / 9), gapL = (look, size) => look.gapTitle * Math.max(1, (size > 0 ? size : 9) / 9);
  function axisSpace(spec, style, look) {
    const len = mm => units.mmToPt(mm);
    const out = d => (d.dir === 'in' ? 0 : len(d.len));
    const y = spec.y, x = spec.x;
    const yLab = widest(y.labels, y.labelSize, look);
    const tSize = y.fit ? y.fit.size : y.titleSize, more = titleLines(y, look) - 1;
    const left = out(y.tick) + (y.labels.length ? gapT(look, y.labelSize) + yLab : 0) + (y.title ? gapL(look, tSize) + text.ascent(tSize) + text.descent(tSize) + more * lineStep(tSize) : 0);
    const xMore = x.lines ? Math.max(0, ...x.lines.map(l => l.length)) - 1 : 0;
    const SIN = Math.SQRT1_2, xW = x.angle && x.labels.length ? Math.max(...x.labels.map(l => text.width(String(l), x.labelSize, x.bold) * look.textSafety)) : 0;
    const xLabH = !x.labels.length ? 0 : x.angle ? xW * SIN + text.capHeight(x.labelSize) * SIN + text.descent(x.labelSize) : text.capHeight(x.labelSize) + text.descent(x.labelSize) + xMore * lineStep(x.labelSize);
    const xTitleMore = x.titleLines && x.titleLines.length > 1 ? x.titleLines.length - 1 : 0;
    const bottom = out(x.tick) + (x.labels.length ? gapT(look, x.labelSize) + xLabH : 0) + (x.title ? gapL(look, x.titleSize) + (xMore > 0 ? look.gapWrapped : 0) + text.ascent(x.titleSize) + text.descent(x.titleSize) + xTitleMore * lineStep(x.titleSize) : 0);
    // the end labels overhang the plot by half their width (x) or half a cap height (y)
    const lastX = !x.labels.length ? 0 : x.angle ? text.capHeight(x.labelSize) : Math.max(...(x.lines ? x.lines[x.lines.length - 1] : [x.labels[x.labels.length - 1]]).map(l => text.width(l, x.labelSize, x.bold) * look.textSafety / 2));
    const topY = y.labels.length ? text.capHeight(y.labelSize) / 2 : 0;
    const firstW = x.angle && x.labels.length ? text.width(String(x.labels[0]), x.labelSize, x.bold) * look.textSafety * SIN : 0;
    return { left: Math.max(left, firstW - (x.band > 0 ? 0 : 0)), bottom, right: lastX, top: topY };
  }

  /* The plot rectangle (pt) inside a figure of wMm x hMm. size.plotW / plotH (mm), when set, fix the plot's size
     and the plot sits at the bottom right, so axis lines of figures with equal plot sizes can line up (TF-P-3). */
  function plotArea(size, spec, look) {
    const W = units.mmToPt(size.w), H = units.mmToPt(size.h), m = look.margin;
    for (const a of [spec.x, spec.y]) { if (a.title0 === undefined) a.title0 = a.titleSize; if (a.label0 === undefined) a.label0 = a.labelSize; }
    let sp = axisSpace(spec, null, look);
    // group names wrap to their slot, which depends on the width; the y title (its lines) takes width and depends on the height: go round until nothing changes
    /* if four rounds do not settle (the numbers a size below the title change the axis height, and the title's fit follows the height: it can go round between two sizes), the loop is run again with the title held at the smaller of the sizes it went round (Inter's wider letters showed it, 2 Dec 2026: the title ended 0.3 pt too long for the axis) */
    let cap = Infinity, seen = Infinity, settled = false;
    for (let round = 0; round < 8 && !settled; round++) {
      if (round === 4) { cap = seen; if (!(cap < Infinity)) break; }
      const before = JSON.stringify([spec.x.lines, spec.x.titleLines, spec.y.fit, spec.x.titleSize, spec.y.labelSize]);
      if (spec.x.band > 0 && spec.x.labels.length) {
        const off = Math.max(0, Math.min((W - 2 * m) / 2, units.mmToPt(spec.x.offset || 0)));
        const slot = (W - m - sp.right - (m + sp.left) - off) / spec.x.band;
        spec.x.lines = spec.x.labels.map(l => wrapName(l, spec.x.labelSize, slot, look, spec.x.bold));
        /* a single word wider than its slot (it cannot wrap) would touch its neighbour (Daniel, 1 Dec 2026: names never touch): the names step down,
           at most to three quarters of their size and never below the journal's least size (5 Dec 2026: "Blend" and "Pellet" ran together on a narrow poster panel) */
        const gapW = text.width(' ', spec.x.labelSize, spec.x.bold) * look.textSafety, over = () => spec.x.lines.some(ls => ls.some(l => text.width(l, spec.x.labelSize, spec.x.bold) * look.textSafety > slot - gapW));
        const P = F.make && F.make.preset, floor = Math.max(spec.x.label0 * 0.75, P && P.font && P.font.min > 0 ? Math.min(P.font.min, spec.x.label0) : 0);   /* never below the journal's least size */
        while (look.nameFit !== false && slot > 0 && over() && spec.x.labelSize - 0.5 >= floor - 1e-9) { spec.x.labelSize = Math.round((spec.x.labelSize - 0.5) * 10) / 10; spec.x.nameCap = spec.x.labelSize; spec.x.lines = spec.x.labels.map(l => wrapName(l, spec.x.labelSize, slot, look, spec.x.bold)); }
        /* still touching at the least size: the names go at 45 degrees, each ending at its tick (fix round, 5 Dec 2026: no text may touch on any preset) */
        if ((look.nameAngle === true || (look.nameFit !== false && slot > 0 && over())) && !spec.x.angle) spec.x.angle = 45;
        if (spec.x.angle) spec.x.lines = spec.x.labels.map(l => [String(l)]);
        sp = axisSpace(spec, null, look);
      }
      if (look.yTitleFit && spec.y.title) {   // the axis height does not depend on the y title: fit the title to it, then measure again
        let t = m + Math.max(sp.top, spec.topSpace || 0), b = H - m - sp.bottom;
        if (size.plotH > 0) t = Math.max(t, b - units.mmToPt(size.plotH));
        spec.y.fit = fitYTitle(spec.y.title, Math.min(spec.y.titleSize, cap), b - t, look, spec.y.titleBold);
        if (round >= 2 && round < 4 && spec.y.fit.size < seen) seen = spec.y.fit.size;
      }
      /* both titles at one size when either had to shrink, and the numbers one size (stepBelow) below the titles */
      /* (titles.fit false, a figure drawn as before the figure page, keeps its sizes) */
      if (look.yTitleFit) { const x = spec.x, y = spec.y, cx0 = (m + sp.left + (W - m - sp.right)) / 2, room = Math.max(1, 2 * Math.min(cx0 - m, W - m - cx0));   /* the title is centred on the plot, so it may reach only as far as the nearer page edge allows (a long x title was cut at the left edge) */
        let xs = x.title0;
        const xMaxW = Math.max(1, W - 2 * m);
        while (x.title && xs > TITLE_FLOOR && text.width(x.title, xs, x.titleBold) * look.textSafety > room) xs = Math.round((xs - 0.5) * 10) / 10;
        const ys = y.fit ? y.fit.size : y.titleSize, shrunk = Math.min(x.title ? xs : Infinity, y.title && ys < y.titleSize ? ys : Infinity);
        x.titleSize = Number.isFinite(shrunk) && x.title ? Math.min(xs, shrunk) : x.title0;
        x.titleLines = x.title ? wrapXTitle(x.title, x.titleSize, xMaxW, look, x.titleBold) : null;
        if (y.fit && Number.isFinite(shrunk) && shrunk < y.fit.size) y.fit = { size: shrunk, lines: y.fit.lines };
        const tSize = Math.min(y.title ? (y.fit ? y.fit.size : y.titleSize) : Infinity, x.title ? x.titleSize : Infinity);
        /* only when a title had to shrink: sizes the person set, and titles that fit, are left as they are */
        y.labelSize = y.label0; x.labelSize = x.label0;
        if (Number.isFinite(tSize) && Number.isFinite(shrunk)) { y.labelSize = Math.min(y.label0, stepBelow(tSize)); x.labelSize = x.band ? Math.min(x.label0, tSize) : Math.min(x.label0, stepBelow(tSize)); }   /* group names: the titles' size (Daniel, 1 Dec: one size) */
        if (x.nameCap > 0) x.labelSize = Math.min(x.labelSize, x.nameCap);   /* names that had to step down to stay apart keep that size */
      }
      sp = axisSpace(spec, null, look);
      if (JSON.stringify([spec.x.lines, spec.x.titleLines, spec.y.fit, spec.x.titleSize, spec.y.labelSize]) === before) settled = true;
    }
    let left = m + sp.left, right = W - m - sp.right, top = m + Math.max(sp.top, spec.topSpace || 0), bottom = H - m - sp.bottom;
    if (size.plotW > 0) left = Math.max(left, right - units.mmToPt(size.plotW));
    if (size.plotH > 0) top = Math.max(top, bottom - units.mmToPt(size.plotH));
    /* ensure x-axis title lines fit strictly inside [m, W - m] (even when look.yTitleFit is false) and shift toward centre if needed */
    if (spec.x.title) {
      const xMaxW = Math.max(1, W - 2 * m);
      if (!spec.x.titleLines) spec.x.titleLines = wrapXTitle(spec.x.title, spec.x.titleSize, xMaxW, look, spec.x.titleBold);
      const tw = Math.max(...spec.x.titleLines.map(ln => text.width(ln, spec.x.titleSize, spec.x.titleBold) * look.textSafety)), cx = (left + right) / 2;
      let shift = 0;
      if (cx - tw / 2 < m) shift = m + tw / 2 - cx; else if (cx + tw / 2 > W - m) shift = W - m - tw / 2 - cx;
      if (tw > xMaxW) shift = W / 2 - cx;
      spec.x.titleShift = shift;
    }
    const ok = right - left >= 1 && bottom - top >= 1;
    return { x: left, y: top, w: right - left, h: bottom - top, W, H, ok };
  }

  /* Draws one axis. side: 'left' or 'bottom'. positions: tick positions in pt along the axis (from the scale).
     a: { labels[], labelSize, title, titleSize, tick: { dir, len (mm) }, line (pt), tickLine (pt) }. */
  function drawAxis(side, plot, positions, a, look, ids) {
    const ink = look.ink, tl = units.mmToPt(a.tick.len), dir = a.tick.dir === 'in' ? -1 : 1, outLen = a.tick.dir === 'in' ? 0 : tl;
    let line = '', labels = '', title = '';
    if (side === 'left') {
      const x = plot.x;
      line += svg.line(x, plot.y, x, plot.y + plot.h, ink, a.line, { 'stroke-linecap': 'square' });
      positions.forEach(p => { line += svg.line(x - dir * tl, p, x, p, ink, a.tickLine); });
      if (!a.labelsHidden) positions.forEach((p, i) => { labels += svg.text(x - outLen - gapT(look, a.labelSize), p + text.capHeight(a.labelSize) / 2, a.labels[i], { size: a.labelSize, anchor: 'end', colour: a.labelColour }); });
      if (a.title && !a.titleHidden) {
        const lw = widest(a.labels, a.labelSize, look);
        const fit = a.fit || { size: a.titleSize, lines: [a.title] }, ts = fit.size, n = fit.lines.length;
        const tx = x - outLen - (a.labels.length && !a.labelsHidden ? gapT(look, a.labelSize) + lw : 0) - gapL(look, ts) - text.descent(ts);
        const tr_ = a.titleRuns ? rich.lines(a.titleRuns, a.title, fit.lines) : [];
        fit.lines.forEach((line, i) => { title += svg.text(tx - (n - 1 - i) * lineStep(ts), plot.y + plot.h / 2, line, { size: ts, anchor: 'middle', rotate: -90, colour: a.titleColour, bold: a.titleBold, runs: tr_[i] }); });
      }
    } else {
      const y = plot.y + plot.h;
      line += svg.line(plot.x, y, plot.x + plot.w, y, ink, a.line, { 'stroke-linecap': 'square' });
      positions.forEach(p => { line += svg.line(p, y + dir * tl, p, y, ink, a.tickLine); });
      const ly = y + outLen + gapT(look, a.labelSize) + text.capHeight(a.labelSize);
      const nLines = a.lines ? Math.max(1, ...a.lines.map(l => l.length)) : 1;
      if (!a.labelsHidden && a.angle) positions.forEach((p, i) => { const c = text.capHeight(a.labelSize), x0 = p + c * 0.35, y0 = y + outLen + gapT(look, a.labelSize) + c * 0.65; const lr = a.labelRuns && a.labelRuns[i] ? rich.lines(a.labelRuns[i], String(a.labels[i]), [String(a.labels[i])]) : []; labels += svg.text(x0, y0, String(a.labels[i]), { size: a.labelSize, anchor: 'end', colour: a.labelColour, bold: a.labelBold, rotate: -a.angle, runs: lr[0] }); });
      else if (!a.labelsHidden) positions.forEach((p, i) => { const ls = a.lines ? a.lines[i] : [a.labels[i]], lr = a.labelRuns && a.labelRuns[i] ? rich.lines(a.labelRuns[i], String(a.labels[i]), ls) : []; ls.forEach((ln1, k) => { labels += svg.text(p, ly + k * lineStep(a.labelSize), ln1, { size: a.labelSize, anchor: 'middle', colour: a.labelColour, bold: a.labelBold, runs: lr[k] }); }); });
      if (a.title && !a.titleHidden) {
        const angledH = a.angle ? Math.max(...a.labels.map(l => text.width(String(l), a.labelSize, a.labelBold) * look.textSafety)) * Math.SQRT1_2 + text.capHeight(a.labelSize) * Math.SQRT1_2 : 0;
        const ty = (a.labels.length && !a.labelsHidden ? (a.angle ? y + outLen + gapT(look, a.labelSize) + angledH + text.descent(a.labelSize) : ly + (nLines - 1) * lineStep(a.labelSize) + text.descent(a.labelSize)) : y + outLen) + gapL(look, a.titleSize) + (nLines > 1 ? look.gapWrapped : 0) + text.ascent(a.titleSize);
        const tls = Array.isArray(a.titleLines) && a.titleLines.length ? a.titleLines : [a.title];
        const tr_ = a.titleRuns && tls.length > 1 ? rich.lines(a.titleRuns, a.title, tls) : null;
        tls.forEach((ln, k) => {
          title += svg.text(plot.x + plot.w / 2 + (a.titleShift || 0), ty + k * lineStep(a.titleSize), ln, { size: a.titleSize, anchor: 'middle', colour: a.titleColour, bold: a.titleBold, runs: tr_ ? tr_[k] : (tls.length === 1 ? a.titleRuns : null) });
        });
      }
    }
    return svg.group(ids.axis, line) + (labels ? svg.group(ids.labels, labels) : '') + (title ? svg.group(ids.title, title) : '');
  }

  /* ---------- a figure frame ---------- */
  /* Builds the axes of a figure record and returns everything a graph needs to draw inside them.
     content: { x: { type: 'band', categories[] } or { type: 'linear'|'log', lo, hi },
                y: { type: 'linear'|'log', lo, hi }, xTitle, yTitle, topSpace (pt kept above the plot) }.
     The record supplies sizes (mm), text sizes and line weights (pt), tick settings and overrides. */
  function frame(fig, content, lookIn) {
    const look = Object.assign({}, DEFAULT_LOOK, lookIn || {});
    const st = fig.style, sz = st.sizes, ln = st.lines;
    const axisTicks = (c, t) => {
      if (c.type === 'band') return null;
      const scaleType = t.scale === 'log' || c.type === 'log' ? 'log' : 'linear';
      return scaleType === 'log' ? Object.assign(logTicks(Number.isFinite(t.from) && t.from > 0 ? t.from : c.lo, Number.isFinite(t.to) && t.to > 0 ? t.to : c.hi), { scale: 'log' })
        : Object.assign(linearTicks(c.lo, c.hi, { from: t.from, to: t.to, step: t.step, decimals: t.decimals }), { scale: 'linear' });
    };
    const yt = axisTicks(content.y, st.ticks.y), xt = axisTicks(content.x, st.ticks.x);
    const xLabels = content.x.type === 'band' ? content.x.categories.map(String) : xt.ticks.map(t => t.label);
    const ov = id => over(fig, id);
    const titleOf = (id, dflt) => (typeof ov(id).text === 'string' ? ov(id).text : dflt || '');
    const yTitle = titleOf('y-title', content.yTitle), xTitle = titleOf('x-title', content.xTitle);
    const spec = {
      y: { labels: ov('y-labels').hidden ? [] : yt.ticks.map(t => t.label), labelSize: ov('y-labels').size || sz.tick, title: ov('y-title').hidden ? '' : yTitle, titleBold: ov('y-title').bold === true, titleSize: ov('y-title').size || sz.axis, tick: st.ticks.y },
      x: { labels: ov('x-labels').hidden ? [] : xLabels, labelSize: ov('x-labels').size || sz.tick, title: ov('x-title').hidden ? '' : xTitle, titleBold: ov('x-title').bold === true, titleSize: ov('x-title').size || sz.axis, tick: st.ticks.x,
        band: content.x.type === 'band' ? content.x.categories.length : 0, offset: content.x.type === 'band' && Number.isFinite(st.ticks.y.offset) ? st.ticks.y.offset : 0, bold: ov('x-labels').bold === true },
      topSpace: content.topSpace || 0,
    };
    const plot = plotArea(fig.size, spec, look);
    if (!plot.ok) return { ok: false, reason: 'too-small', plot };
    const yScale = (yt.scale === 'log' ? log : linear)(yt.from, yt.to, plot.y + plot.h, plot.y);
    // editor (19 November 2026): style.ticks.y.offset (mm) moves the groups in from, or nearer to, the y axis line
    const off = content.x.type === 'band' && Number.isFinite(st.ticks.y.offset) ? Math.max(-plot.w / 4, Math.min(plot.w / 2, units.mmToPt(st.ticks.y.offset))) : 0;
    const xScale = content.x.type === 'band' ? band(content.x.categories, plot.x + off, plot.x + plot.w)
      : (xt.scale === 'log' ? log : linear)(xt.from, xt.to, plot.x, plot.x + plot.w);
    const xPos = content.x.type === 'band' ? content.x.categories.map((_, i) => xScale(i)) : xt.ticks.map(t => xScale(t.value));
    let grid = '';
    if (st.grid.y) grid += svg.group('grid-y', yt.ticks.map(t => svg.line(plot.x, yScale(t.value), plot.x + plot.w, yScale(t.value), look.grid || '#d9d9d9', ln.tick / 2)).join(''));
    if (st.grid.x && content.x.type !== 'band') grid += svg.group('grid-x', xt.ticks.map(t => svg.line(xScale(t.value), plot.y, xScale(t.value), plot.y + plot.h, look.grid || '#d9d9d9', ln.tick / 2)).join(''));
    const yAxis = ov('y-axis').hidden ? '' : drawAxis('left', plot, yt.ticks.map(t => yScale(t.value)),
      { labels: spec.y.labels, labelSize: spec.y.labelSize, title: spec.y.title, titleBold: spec.y.titleBold, titleSize: spec.y.titleSize, fit: spec.y.fit, tick: st.ticks.y, line: ln.axis, tickLine: ln.tick, labelColour: ov('y-labels').colour, titleColour: ov('y-title').colour, titleRuns: ov('y-title').runs }, look, { axis: 'y-axis', labels: 'y-labels', title: 'y-title' });
    const xAxis = ov('x-axis').hidden ? '' : drawAxis('bottom', plot, xPos,
      { labels: spec.x.labels, lines: spec.x.lines, angle: spec.x.angle || 0, labelSize: spec.x.labelSize, title: spec.x.title, titleLines: spec.x.titleLines, titleBold: spec.x.titleBold, titleSize: spec.x.titleSize, tick: st.ticks.x, line: ln.axis, tickLine: ln.tick, labelColour: ov('x-labels').colour, labelBold: ov('x-labels').bold === true, titleShift: spec.x.titleShift || (off / 2), titleColour: ov('x-title').colour, titleRuns: ov('x-title').runs, labelRuns: Array.isArray(ov('x-labels').runs) ? ov('x-labels').runs : null }, look, { axis: 'x-axis', labels: 'x-labels', title: 'x-title' });
    return { ok: true, plot, x: xScale, y: yScale, xTicks: xt, yTicks: yt, look, axes: grid + yAxis + xAxis, yTitle: spec.y.fit || null,
      xExtra: spec.x.lines ? (Math.max(1, ...spec.x.lines.map(l => l.length)) - 1) * lineStep(spec.x.labelSize) + (spec.x.title && spec.x.lines.some(l => l.length > 1) ? look.gapWrapped : 0) : 0 };   // pt the wrapped group names add below the plot
  }

  F.units = units;
  F.text = text;
  F.scale = { linear, log, band };
  F.ticks = { linear: linearTicks, log: logTicks, valueAxis, format: formatTick, MINUS };
  F.svg = svg;
  F.rich = rich;
  F.axis = { space: axisSpace, plotArea, draw: drawAxis };
  F.frame = frame;
  F.DEFAULT_LOOK = DEFAULT_LOOK;
})(typeof globalThis !== 'undefined' ? globalThis : this);
