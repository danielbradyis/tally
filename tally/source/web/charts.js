/* Tally charts (Oscail Office): small SVG builders for the plots Tally draws on screen and exports, and a
   canvas 3D view. Each builder takes data and a theme ({surface, ink, muted, grid, series[]}) and returns
   { svg, x, y }: the SVG markup and its scales (y.inv turns a position back into a value, for dragging).
   Statistics come from Stats (stats.js); nothing is calculated here except where to draw it.
   Marks follow tally/docs/log.md: thin marks, 2 px lines, dots of radius 4 or more with a 2 px ring in
   the surface colour, hairline solid gridlines, hover text on every mark (data-tip), no top or right frame.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const S = root.Stats;
  let clipId = 0;
  /* text into SVG markup: characters XML 1.0 forbids (controls, U+FFFE, U+FFFF, lone surrogates) are dropped,
     as figures/core.js does, so an exported figure always opens; then & < > " ' are escaped */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = v => Math.round(v * 10) / 10;
  /* Smallest and largest by a loop: spreading a long column into Math.min overflows the call stack. */
  const minOf = a => { let m = Infinity; for (const v of a) { if (v !== v) return NaN; if (v < m) m = v; } return m; };
  const maxOf = a => { let m = -Infinity; for (const v of a) { if (v !== v) return NaN; if (v > m) m = v; } return m; };

  /* Light and dark group colours: the dataviz reference palette, validated for colour-blind readers in both modes. */
  const SERIES = {
    light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
    dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
  };
  const THEMES = {
    light: { surface: '#ffffff', ink: '#1e1f22', muted: '#5f6368', grid: '#e9ecef', series: SERIES.light, font: 'Segoe UI, Arial, sans-serif' },
    dark: { surface: '#1b1d21', ink: '#e8e9ea', muted: '#a4a8ad', grid: '#33363b', series: SERIES.dark, font: 'Segoe UI, Arial, sans-serif' },
  };
  /* fixed: theme values go into chart markup unescaped in many places, so nothing may change them */
  for (const k of ['light', 'dark']) { Object.freeze(SERIES[k]); Object.freeze(THEMES[k]); }

  /* ---------- scales, ticks and numbers ---------- */

  function linear(d0, d1, r0, r1) {
    const span = d1 - d0 || 1, k = (r1 - r0) / span;
    const f = v => r0 + (v - d0) * k;
    f.inv = p => d0 + (p - r0) / k;
    f.domain = [d0, d1];
    return f;
  }
  function niceStep(span, count) {
    const raw = span / Math.max(1, count), mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }
  function ticks(lo, hi, count = 5) {
    if (!(hi > lo)) { hi = lo + 1; lo -= 1; }
    const step = niceStep(hi - lo, count), out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return { values: out, step };
  }
  /* A padded, rounded domain that includes every value (and zero when asked). */
  function domainOf(values, { zero = false, pad = 0.06 } = {}) {
    let lo = minOf(values), hi = maxOf(values);
    if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (!(hi > lo)) { const d = Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
    const span = hi - lo, step = niceStep(span, 5);
    let a = zero && lo >= 0 ? 0 : Math.floor((lo - span * pad) / step) * step;
    let b = Math.ceil((hi + span * pad) / step) * step;
    if (zero && lo >= 0) a = 0;
    return [a, b];
  }
  /* British number formatting: grouping commas, digits by size or by the tick step. */
  function num(v, digits) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    if (digits === undefined) {
      const a = Math.abs(v);
      digits = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : 3;
      if (a !== 0 && a < 0.001) return v.toExponential(2).replace(/^-/, '−');
    }
    digits = Math.max(0, Math.min(20, digits));   /* number formatting allows at most 20 */
    /* a true minus sign, which reads better than a hyphen in tables and on axes */
    return v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/^-/, '−');
  }
  const tickText = (v, step) => num(v, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
  /* p values as journals print them */
  function pText(p) {
    if (p === null || p === undefined || !Number.isFinite(p)) return '–';
    if (p < 0.0001) return '< 0.0001';
    if (p < 0.001) return p.toFixed(4);
    return p.toFixed(p < 0.01 ? 3 : 3).replace(/0+$/, '').replace(/\.$/, '.0').replace(/^0\.(\d)$/, '0.$10');
  }

  /* ---------- frame: axes and gridlines ---------- */

  function frame(w, h, { l = 56, r = 14, t = 14, b = 40 } = {}) {
    return { w, h, l, r, t, b, x0: l, x1: w - r, y0: h - b, y1: t };
  }
  function open(fr, th, label) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fr.w} ${fr.h}" width="${fr.w}" height="${fr.h}" role="img" aria-label="${esc(label || 'chart')}" font-family="${esc(th.font)}" font-size="12">` +
      `<rect width="${fr.w}" height="${fr.h}" fill="${th.surface}"/>`;
  }
  /* Y axis with gridlines; returns markup. */
  function yAxis(fr, y, th, title, count = 5) {
    const tk = ticks(y.domain[0], y.domain[1], count);
    let s = '';
    for (const v of tk.values) {
      const p = r1(y(v));
      if (p < fr.y1 - 0.5 || p > fr.y0 + 0.5) continue;
      s += `<line x1="${fr.x0}" x2="${fr.x1}" y1="${p}" y2="${p}" stroke="${th.grid}" stroke-width="1"/>` +
        `<line x1="${fr.x0 - 5}" x2="${fr.x0}" y1="${p}" y2="${p}" stroke="${th.muted}" stroke-width="1"/>` +
        `<text x="${fr.x0 - 8}" y="${p + 4}" text-anchor="end" fill="${th.muted}">${tickText(v, tk.step)}</text>`;
    }
    s += `<line x1="${fr.x0}" x2="${fr.x0}" y1="${fr.y1}" y2="${fr.y0}" stroke="${th.muted}" stroke-width="1"/>`;
    if (title) s += `<text transform="translate(${14},${(fr.y0 + fr.y1) / 2}) rotate(-90)" text-anchor="middle" fill="${th.ink}" font-size="12.5">${esc(title)}</text>`;
    return s;
  }
  /* whole: a count or an order on the axis, so only whole-number ticks (job stats-g5-s3 polish round) */
  function xAxis(fr, x, th, title, count = 6, whole = false) {
    const tk = ticks(x.domain[0], x.domain[1], count);
    if (whole && tk.step < 1) { tk.values = tk.values.filter(v => Math.abs(v - Math.round(v)) < 1e-9); tk.step = 1; }
    let s = `<line x1="${fr.x0}" x2="${fr.x1}" y1="${fr.y0}" y2="${fr.y0}" stroke="${th.muted}" stroke-width="1"/>`;
    for (const v of tk.values) {
      const p = r1(x(v));
      if (p < fr.x0 - 0.5 || p > fr.x1 + 0.5) continue;
      s += `<line x1="${p}" x2="${p}" y1="${fr.y0}" y2="${fr.y0 + 5}" stroke="${th.muted}"/><text x="${p}" y="${fr.y0 + 18}" text-anchor="middle" fill="${th.muted}">${tickText(v, tk.step)}</text>`;
    }
    if (title) s += `<text x="${(fr.x0 + fr.x1) / 2}" y="${fr.h - 4}" text-anchor="middle" fill="${th.ink}" font-size="12.5">${esc(title)}</text>`;
    return s;
  }
  function xCategories(fr, names, centre, th) {
    let s = `<line x1="${fr.x0}" x2="${fr.x1}" y1="${fr.y0}" y2="${fr.y0}" stroke="${th.muted}" stroke-width="1"/>`;
    names.forEach((n, i) => { s += `<text x="${r1(centre(i))}" y="${fr.y0 + 18}" text-anchor="middle" fill="${th.ink}">${esc(n)}</text>`; });
    return s;
  }
  /* A dot with its surface ring, and a larger invisible target carrying the hover text. */
  function dot(cx, cy, color, th, tip, extra = '', r = 4.5) {
    return `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r}" fill="${color}" stroke="${th.surface}" stroke-width="2"${extra}/>` +
      (tip ? `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="10" fill="transparent" data-tip="${esc(tip)}"${extra}/>` : '');
  }

  /* Deterministic beeswarm: each value takes the first sideways slot that does not overlap a placed dot. */
  function swarm(ys, r, maxHalf) {
    const order = ys.map((v, i) => i).sort((i, j) => ys[i] - ys[j]), xs = new Array(ys.length), placed = [];
    const d = 2 * r + 1;
    for (const i of order) {
      let off = 0;
      for (let k = 0; k < 400; k++) {
        off = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * d * 0.62;
        if (Math.abs(off) > maxHalf) { off = ((i * 7919) % 100 / 100 - 0.5) * 2 * maxHalf; break; }
        if (!placed.some(p => Math.abs(p.y - ys[i]) < d && Math.abs(p.x - off) < d)) break;
      }
      xs[i] = off;
      placed.push({ x: off, y: ys[i] });
      if (placed.length > 60) placed.shift();
    }
    return xs;
  }

  /* ---------- one-dimensional group plots ---------- */

  /* Shared layout for group plots: categories along x, values along y. */
  function groupLayout(groups, w, h, opts) {
    const all = groups.flatMap(g => g.values);
    const fr = frame(w, h, opts.margin);
    const dom = opts.domain || domainOf(all.length ? all : [0, 1], { zero: !!opts.zero });
    const y = linear(dom[0], dom[1], fr.y0, fr.y1);
    const band = (fr.x1 - fr.x0) / Math.max(1, groups.length);
    const centre = i => fr.x0 + band * (i + 0.5);
    return { fr, y, band, centre };
  }

  /* Summary marks: mean with SD, SEM or 95% CI; median with IQR. */
  function summaryOf(values, kind) {
    const d = S.describe(values);
    if (!d.n) return null;
    if (kind === 'median-iqr') return { mid: d.median, lo: d.q1, hi: d.q3, label: `median ${num(d.median)}, IQR ${num(d.q1)} to ${num(d.q3)}` };
    if (d.n < 2) return { mid: d.mean, lo: d.mean, hi: d.mean, label: `mean ${num(d.mean)} (one value)` };
    if (kind === 'mean-sem') return { mid: d.mean, lo: d.mean - d.sem, hi: d.mean + d.sem, label: `mean ${num(d.mean)} ± SEM ${num(d.sem)}` };
    if (kind === 'mean-ci') return { mid: d.mean, lo: d.ci[0], hi: d.ci[1], label: `mean ${num(d.mean)}, 95% CI ${num(d.ci[0])} to ${num(d.ci[1])}` };
    return { mid: d.mean, lo: d.mean - d.sd, hi: d.mean + d.sd, label: `mean ${num(d.mean)} ± SD ${num(d.sd)}` };
  }
  const SUMMARY_NAME = { 'mean-sd': 'mean ± SD', 'mean-sem': 'mean ± SEM', 'mean-ci': 'mean and 95% CI', 'median-iqr': 'median and interquartile range' };

  /* Dot plot (every value), optionally over a bar, with a summary line and error bars.
     opts: { summary, bar, yTitle, drag, zero, domain, unit } */
  function dotPlot(groups, th, w = 420, h = 300, opts = {}) {
    const L = groupLayout(groups, w, h, Object.assign({ zero: !!opts.bar }, opts)), { fr, y, band, centre } = L;
    let s = open(fr, th, opts.label || 'Dot plot') + yAxis(fr, y, th, opts.yTitle);
    groups.forEach((g, gi) => {
      const c = centre(gi), col = esc(g.color || th.series[gi % th.series.length]), sm = opts.summary ? summaryOf(g.values, opts.summary) : null;
      if (opts.bar && sm) {
        const bw = Math.min(24 * 1.6, band * 0.5), top = y(sm.mid), base = y(Math.max(y.domain[0], 0));
        const hgt = Math.max(0, base - top), rr = Math.min(4, hgt / 2);
        s += `<path d="M${r1(c - bw / 2)},${r1(base)} V${r1(top + rr)} Q${r1(c - bw / 2)},${r1(top)} ${r1(c - bw / 2 + rr)},${r1(top)} H${r1(c + bw / 2 - rr)} Q${r1(c + bw / 2)},${r1(top)} ${r1(c + bw / 2)},${r1(top + rr)} V${r1(base)} Z" fill="${col}" fill-opacity="0.28" data-tip="${esc(g.name + ': ' + sm.label)}"/>`;
      }
      const half = Math.min(band * 0.32, 60), ys = g.values.map(v => y(v)), xs = swarm(ys, 4.5, half);
      g.values.forEach((v, i) => {
        const tip = `${g.name}: ${num(v)}${opts.unit ? ' ' + opts.unit : ''}${g.ids ? ' (' + g.ids[i] + ')' : ''}`;
        s += dot(c + xs[i], ys[i], g.colors ? g.colors[i] : col, th, tip, opts.drag ? ` data-drag="${gi}:${i}" style="cursor:ns-resize"` : '');
      });
      if (opts.normalCurves && g.values.length > 1) {   /* the bell the t test assumes: same mean and SD, drawn sideways */
        const m = S.mean(g.values), sdv = S.sd(g.values), x0 = c + half + 8, wmax = Math.min(46, band * 0.22), pts = [];
        for (let k = 0; k <= 60; k++) {
          const t = -3.5 + 7 * k / 60, v = m + t * sdv;
          if (v < y.domain[0] || v > y.domain[1]) continue;
          pts.push(`${r1(x0 + wmax * Math.exp(-0.5 * t * t))},${r1(y(v))}`);
        }
        if (pts.length > 1) s += `<polyline points="${r1(x0)},${pts[0].split(',')[1]} ${pts.join(' ')} ${r1(x0)},${pts[pts.length - 1].split(',')[1]}" fill="${col}" fill-opacity="0.18" stroke="${col}" stroke-width="2" stroke-linejoin="round" data-tip="${esc(`${g.name}: the normal curve with mean ${num(m)} and SD ${num(sdv)}`)}"/>`;
      }
      if (sm && !opts.bar) {
        s += `<line x1="${r1(c - half - 8)}" x2="${r1(c + half + 8)}" y1="${r1(y(sm.mid))}" y2="${r1(y(sm.mid))}" stroke="${th.ink}" stroke-width="2" stroke-linecap="round" data-tip="${esc(g.name + ': ' + sm.label)}"/>`;
      }
      if (sm && sm.hi > sm.lo && !opts.normalCurves) {
        const x = opts.bar ? c : c + half + 14;
        s += `<g stroke="${th.ink}" stroke-width="1.6" stroke-linecap="round"><line x1="${r1(x)}" x2="${r1(x)}" y1="${r1(y(sm.lo))}" y2="${r1(y(sm.hi))}"/>` +
          `<line x1="${r1(x - 5)}" x2="${r1(x + 5)}" y1="${r1(y(sm.lo))}" y2="${r1(y(sm.lo))}"/><line x1="${r1(x - 5)}" x2="${r1(x + 5)}" y1="${r1(y(sm.hi))}" y2="${r1(y(sm.hi))}"/></g>`;
        if (opts.bar) s += `<line x1="${r1(c - 9)}" x2="${r1(c + 9)}" y1="${r1(y(sm.mid))}" y2="${r1(y(sm.mid))}" stroke="${th.ink}" stroke-width="2"/>`;
      }
    });
    s += xCategories(fr, groups.map(g => g.name), centre, th);
    if (opts.summary && opts.caption !== false) s += `<text x="${fr.x1}" y="${fr.y1 + 2}" text-anchor="end" fill="${th.muted}" font-size="11">Lines: ${SUMMARY_NAME[opts.summary]}</text>`;
    return { svg: s + '</svg>', y, centre };
  }

  /* Bar chart of means with error bars only: what many papers show, which hides the values. */
  function barOnly(groups, th, w = 420, h = 300, opts = {}) {
    const L = groupLayout(groups, w, h, Object.assign({ zero: true }, opts)), { fr, y, band, centre } = L;
    let s = open(fr, th, 'Bar chart') + yAxis(fr, y, th, opts.yTitle);
    groups.forEach((g, gi) => {
      const sm = summaryOf(g.values, opts.summary || 'mean-sd'); if (!sm) return;
      const c = centre(gi), col = esc(g.color || th.series[gi % th.series.length]), bw = Math.min(40, band * 0.5);
      const top = y(sm.mid), base = y(0), rr = Math.min(4, Math.max(0, base - top) / 2);
      s += `<path d="M${r1(c - bw / 2)},${r1(base)} V${r1(top + rr)} Q${r1(c - bw / 2)},${r1(top)} ${r1(c - bw / 2 + rr)},${r1(top)} H${r1(c + bw / 2 - rr)} Q${r1(c + bw / 2)},${r1(top)} ${r1(c + bw / 2)},${r1(top + rr)} V${r1(base)} Z" fill="${col}" data-tip="${esc(g.name + ': ' + sm.label)}"/>`;
      s += `<g stroke="${th.ink}" stroke-width="1.6" stroke-linecap="round"><line x1="${r1(c)}" x2="${r1(c)}" y1="${r1(y(sm.mid))}" y2="${r1(y(sm.hi))}"/><line x1="${r1(c - 6)}" x2="${r1(c + 6)}" y1="${r1(y(sm.hi))}" y2="${r1(y(sm.hi))}"/></g>`;
    });
    s += xCategories(fr, groups.map(g => g.name), centre, th);
    return { svg: s + '</svg>', y };
  }

  /* Proportions as bars on a 0 to 100% scale, each with its interval: groups [{ name, est, lo, hi, tip }]. */
  function propBars(groups, th, w = 420, h = 300, opts = {}) {
    const L = groupLayout(groups.map(g => ({ values: [] })), w, h, Object.assign({}, opts, { domain: [0, 100] })), { fr, y, band, centre } = L;
    let s = open(fr, th, opts.label || 'Proportions') + yAxis(fr, y, th, opts.yTitle || 'Percent');
    groups.forEach((g, gi) => {
      const c = centre(gi), col = th.series[gi % th.series.length], bw = Math.min(40, band * 0.5), top = y(100 * g.est), base = y(0), rr = Math.min(4, Math.max(0, base - top) / 2);
      s += `<path d="M${r1(c - bw / 2)},${r1(base)} V${r1(top + rr)} Q${r1(c - bw / 2)},${r1(top)} ${r1(c - bw / 2 + rr)},${r1(top)} H${r1(c + bw / 2 - rr)} Q${r1(c + bw / 2)},${r1(top)} ${r1(c + bw / 2)},${r1(top + rr)} V${r1(base)} Z" fill="${col}" fill-opacity="0.55" data-tip="${esc(g.tip || g.name)}"/>`;
      if (g.hi > g.lo) s += `<g stroke="${th.ink}" stroke-width="1.6" stroke-linecap="round"><line x1="${r1(c)}" x2="${r1(c)}" y1="${r1(y(100 * g.lo))}" y2="${r1(y(100 * g.hi))}"/>` +
        `<line x1="${r1(c - 6)}" x2="${r1(c + 6)}" y1="${r1(y(100 * g.lo))}" y2="${r1(y(100 * g.lo))}"/><line x1="${r1(c - 6)}" x2="${r1(c + 6)}" y1="${r1(y(100 * g.hi))}" y2="${r1(y(100 * g.hi))}"/></g>`;
    });
    s += xCategories(fr, groups.map(g => g.name), centre, th);
    if (opts.caption !== false) s += `<text x="${fr.x1}" y="${fr.y1 + 2}" text-anchor="end" fill="${th.muted}" font-size="11">Lines: 95% Wilson interval</text>`;
    return { svg: s + '</svg>', y };
  }

  /* Kaplan-Meier curves: one step line per group from (0, 100%) to its last follow-up, its interval as a light
     band, and a tick at each censored time. curves: [{ name, steps: [{ t, surv, ci }], censored: [{ t, surv }], end }]. */
  function survival(curves, th, w = 480, h = 320, opts = {}) {
    const rows = curves.length + (opts.caption !== false ? 1 : 0), H = h + 18 * rows;
    const fr = frame(w, H, Object.assign({ r: 16, b: 48 + 18 * rows }, opts.margin)), tMax = curves.reduce((m, c) => Math.max(m, c.end), 0) || 1;
    const DASH = ['', '7 4', '2 3', '9 3 2 3', '4 4', '12 4'];   /* each group also has its own line pattern, so colour is not the only cue */
    const x = linear(0, tMax, fr.x0, fr.x1), y = linear(0, 100, fr.y0, fr.y1);
    let s = open(fr, th, opts.label || 'Survival curves') + yAxis(fr, y, th, opts.yTitle || 'Percent surviving');
    curves.forEach((c, gi) => {
      const col = th.series[gi % th.series.length];
      if (opts.bands !== false) {
        const up = [], lo = [];
        let pu = 100, pl = 100, pt = 0, stop = c.end;
        for (const st of c.steps) {
          if (!st.ci) { stop = st.t; break; }
          up.push([pt, pu], [st.t, pu]); lo.push([pt, pl], [st.t, pl]);
          pu = 100 * st.ci[1]; pl = 100 * st.ci[0]; pt = st.t;
        }
        if (pt > 0) { up.push([pt, pu], [stop, pu]); lo.push([pt, pl], [stop, pl]); }   /* the last interval holds until the next step or the end */
        if (up.length) {
          const pts = [...up, ...lo.reverse()].map(([a, b]) => `${r1(x(a))},${r1(y(b))}`).join(' ');
          s += `<polygon points="${pts}" fill="${col}" fill-opacity="0.16" stroke="${col}" stroke-opacity="0.6" stroke-width="0.8"/>`;
        }
      }
      let d = `M${r1(x(0))},${r1(y(100))}`;
      for (const st of c.steps) d += ` H${r1(x(st.t))} V${r1(y(100 * st.surv))}`;
      d += ` H${r1(x(c.end))}`;
      const dash = DASH[gi % DASH.length] ? ` stroke-dasharray="${DASH[gi % DASH.length]}"` : '';
      s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"${dash} data-tip="${esc(c.tip || c.name)}"/>`;
      for (const m of c.censored) s += `<line x1="${r1(x(m.t))}" x2="${r1(x(m.t))}" y1="${r1(y(100 * m.surv) - 7)}" y2="${r1(y(100 * m.surv) + 7)}" stroke="${col}" stroke-width="2.2" data-tip="${esc(`${c.name}: censored at ${num(m.t)}${m.n > 1 ? ` (${m.n})` : ''}`)}"/>`;
      const ly = fr.y0 + 58 + 18 * gi;
      s += `<line x1="${fr.x0}" x2="${fr.x0 + 28}" y1="${ly - 4}" y2="${ly - 4}" stroke="${col}" stroke-width="2.6"${dash}/><text x="${fr.x0 + 36}" y="${ly}" fill="${th.ink}" font-size="12">${esc(c.name)}</text>`;
    });
    s += xAxis(fr, x, th, null) + `<text x="${(fr.x0 + fr.x1) / 2}" y="${fr.y0 + 34}" text-anchor="middle" fill="${th.ink}" font-size="12.5">${esc(opts.xTitle || 'Time')}</text>`;   /* the title under the ticks, the legend below it */
    if (opts.caption !== false) s += `<text x="${fr.x0}" y="${fr.y0 + 58 + 18 * curves.length}" fill="${th.muted}" font-size="11.5">Shaded band: 95% confidence interval. Vertical tick: an individual censored at that time.</text>`;
    return { svg: s + '</svg>', x, y };
  }

  /* Bland-Altman plot: each individual's difference (b − a) against the mean of the two methods, with lines at
     the bias and the limits of agreement. r: the result of Stats.blandAltman; tips: one label per individual. */
  function blandAltmanPlot(r, th, w = 480, h = 320, opts = {}) {
    const fr = frame(w, h, Object.assign({ r: 120 }, opts.margin)), ys = [...r.differences, ...r.loa, ...r.loaCi.flat()];
    const xd = domainOf(r.means), yd = domainOf(ys.concat([0]));
    const x = linear(xd[0], xd[1], fr.x0, fr.x1), y = linear(yd[0], yd[1], fr.y0, fr.y1);
    let s = open(fr, th, opts.label || 'Bland-Altman plot') + yAxis(fr, y, th, opts.yTitle || 'Difference');
    const hline = (v, col, dash, label) => { s += `<line x1="${fr.x0}" x2="${fr.x1}" y1="${r1(y(v))}" y2="${r1(y(v))}" stroke="${col}" stroke-width="1.6"${dash ? ' stroke-dasharray="5 4"' : ''}/>`;
      if (label) s += `<text x="${fr.x1 + 6}" y="${r1(y(v) + 4)}" fill="${th.ink}" font-size="11.5">${esc(label)}</text>`; };
    hline(0, th.grid, false, '');
    hline(r.bias, th.ink, false, `Bias ${num(r.bias)}`);
    hline(r.loa[0], th.series[1], true, `${num(r.loa[0])}`);
    hline(r.loa[1], th.series[1], true, `${num(r.loa[1])}`);
    r.differences.forEach((d, i) => { s += dot(x(r.means[i]), y(d), th.series[0], th, `${opts.tips ? opts.tips[i] + ': ' : ''}mean ${num(r.means[i])}, difference ${num(d)}`); });
    s += xAxis(fr, x, th, opts.xTitle || 'Mean of the two methods');
    if (opts.caption !== false) s += `<text x="${fr.x1 + 6}" y="${r1(fr.y1 + 12)}" fill="${th.muted}" font-size="11">Dashed: 95% limits</text>`;
    return { svg: s + '</svg>', x, y };
  }

  /* Dose-response: the points on a log concentration axis (ticks at powers of ten) and the fitted curve, with a
     marker at the EC50. r: the result of Stats.fourPL. */
  function doseResponse(r, th, w = 480, h = 320, opts = {}) {
    const fr = frame(w, h, opts.margin), xd = [r.xRange[0] - 0.15 * (r.xRange[1] - r.xRange[0] || 1), r.xRange[1] + 0.15 * (r.xRange[1] - r.xRange[0] || 1)];
    const yd = domainOf([...r.y, r.bottom, r.top]), x = linear(xd[0], xd[1], fr.x0, fr.x1), y = linear(yd[0], yd[1], fr.y0, fr.y1);
    let s = open(fr, th, opts.label || 'Dose-response curve') + yAxis(fr, y, th, opts.yTitle || 'Response');
    const pts = [];
    for (let k = 0; k <= 200; k++) { const lx = xd[0] + (xd[1] - xd[0]) * k / 200, f = r.bottom + (r.top - r.bottom) / (1 + Math.pow(10, (r.logEC50 - lx) * r.hill)); pts.push(`${r1(x(lx))},${r1(y(f))}`); }
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${th.series[0]}" stroke-width="2.2" stroke-linejoin="round"/>`;
    const mid = (r.bottom + r.top) / 2;
    s += `<line x1="${r1(x(r.logEC50))}" x2="${r1(x(r.logEC50))}" y1="${r1(y(mid))}" y2="${fr.y0}" stroke="${th.muted}" stroke-dasharray="4 4"/>`;
    r.x.forEach((lx, i) => { s += dot(x(lx), y(r.y[i]), th.series[1], th, `${num(Math.pow(10, lx))}: ${num(r.y[i])}`); });
    /* x axis: powers of ten */
    s += `<line x1="${fr.x0}" x2="${fr.x1}" y1="${fr.y0}" y2="${fr.y0}" stroke="${th.ink}"/>`;
    for (let e = Math.ceil(xd[0]); e <= Math.floor(xd[1]); e++) {
      s += `<line x1="${r1(x(e))}" x2="${r1(x(e))}" y1="${fr.y0}" y2="${fr.y0 + 5}" stroke="${th.ink}"/><text x="${r1(x(e))}" y="${fr.y0 + 18}" text-anchor="middle" fill="${th.ink}" font-size="11.5">${esc(e >= -3 && e <= 4 ? String(+Math.pow(10, e).toPrecision(1)) : '1e' + e)}</text>`;
    }
    s += `<text x="${r1((fr.x0 + fr.x1) / 2)}" y="${fr.y0 + 34}" text-anchor="middle" fill="${th.ink}" font-size="12.5">${esc(opts.xTitle || 'Concentration')} (log scale)</text>`;
    return { svg: s + '</svg>', x, y };
  }

  /* Box plot: median, quartiles (type 7), whiskers to the furthest value within 1.5 IQR, the rest as dots. */
  function boxPlot(groups, th, w = 420, h = 300, opts = {}) {
    const L = groupLayout(groups, w, h, opts), { fr, y, band, centre } = L;
    let s = open(fr, th, 'Box plot') + yAxis(fr, y, th, opts.yTitle);
    groups.forEach((g, gi) => {
      if (!g.values.length) return;
      const d = S.describe(g.values), c = centre(gi), col = esc(g.color || th.series[gi % th.series.length]), bw = Math.min(56, band * 0.45);
      const lo = d.q1 - 1.5 * d.iqr, hi = d.q3 + 1.5 * d.iqr, inside = g.values.filter(v => v >= lo && v <= hi);
      const wl = minOf(inside), wh = maxOf(inside);
      const tip = `${g.name}: median ${num(d.median)}, quartiles ${num(d.q1)} and ${num(d.q3)}, whiskers ${num(wl)} to ${num(wh)}, n = ${d.n}`;
      s += `<g stroke="${th.ink}" stroke-width="1.4"><line x1="${r1(c)}" x2="${r1(c)}" y1="${r1(y(wl))}" y2="${r1(y(d.q1))}"/><line x1="${r1(c)}" x2="${r1(c)}" y1="${r1(y(d.q3))}" y2="${r1(y(wh))}"/>` +
        `<line x1="${r1(c - bw / 4)}" x2="${r1(c + bw / 4)}" y1="${r1(y(wl))}" y2="${r1(y(wl))}"/><line x1="${r1(c - bw / 4)}" x2="${r1(c + bw / 4)}" y1="${r1(y(wh))}" y2="${r1(y(wh))}"/></g>`;
      s += `<rect x="${r1(c - bw / 2)}" y="${r1(y(d.q3))}" width="${r1(bw)}" height="${r1(Math.max(1, y(d.q1) - y(d.q3)))}" rx="4" fill="${col}" fill-opacity="0.3" stroke="${col}" stroke-width="2" data-tip="${esc(tip)}"/>`;
      s += `<line x1="${r1(c - bw / 2)}" x2="${r1(c + bw / 2)}" y1="${r1(y(d.median))}" y2="${r1(y(d.median))}" stroke="${th.ink}" stroke-width="2.4" data-tip="${esc(tip)}"/>`;
      g.values.forEach((v, i) => { if (v < lo || v > hi) s += dot(c, y(v), col, th, `${g.name}: ${num(v)}, beyond 1.5 × IQR${g.ids ? ' (' + g.ids[i] + ')' : ''}`); });
    });
    s += xCategories(fr, groups.map(g => g.name), centre, th);
    return { svg: s + '</svg>', y };
  }

  /* Violin: a kernel density mirrored about the centre, cut at the smallest and largest value, with quartiles. */
  function violin(groups, th, w = 420, h = 300, opts = {}) {
    const L = groupLayout(groups, w, h, opts), { fr, y, band, centre } = L;
    let s = open(fr, th, 'Violin plot') + yAxis(fr, y, th, opts.yTitle);
    groups.forEach((g, gi) => {
      if (g.values.length < 2) return;
      const d = S.describe(g.values), c = centre(gi), col = esc(g.color || th.series[gi % th.series.length]), half = Math.min(60, band * 0.36);
      const at = Array.from({ length: 60 }, (_, i) => d.min + (d.max - d.min) * i / 59), dens = S.kde(g.values, at), mx = Math.max(...dens) || 1;
      const right = at.map((v, i) => `${r1(c + half * dens[i] / mx)},${r1(y(v))}`), left = at.map((v, i) => `${r1(c - half * dens[i] / mx)},${r1(y(v))}`).reverse();
      s += `<path d="M${right.join(' L')} L${left.join(' L')} Z" fill="${col}" fill-opacity="0.3" stroke="${col}" stroke-width="2" stroke-linejoin="round" data-tip="${esc(`${g.name}: n = ${d.n}, median ${num(d.median)}; smoothing bandwidth ${num(S.bandwidth(g.values))}`)}"/>`;
      s += `<line x1="${r1(c)}" x2="${r1(c)}" y1="${r1(y(d.q1))}" y2="${r1(y(d.q3))}" stroke="${th.ink}" stroke-width="4" stroke-linecap="round"/>`;
      s += dot(c, y(d.median), th.surface, th, `${g.name}: median ${num(d.median)}`, '', 3.5).replace(`stroke="${th.surface}"`, `stroke="${th.ink}"`);
      if (opts.points !== false) g.values.forEach(v => { s += `<circle cx="${r1(c + half + 10)}" cy="${r1(y(v))}" r="2.5" fill="${col}"/>`; });
    });
    s += xCategories(fr, groups.map(g => g.name), centre, th);
    return { svg: s + '</svg>', y };
  }

  /* Histogram, with an optional normal curve of the same mean and SD (scaled to counts). Bins by the
     Freedman-Diaconis rule unless given; the rule is named in the hover text. */
  function histogram(values, th, w = 420, h = 300, opts = {}) {
    const fr = frame(w, h, opts.margin), n = values.length, d = S.describe(values);
    let bins = opts.bins, rule = 'set by hand';
    if (!bins) {
      const fd = d.iqr > 0 ? 2 * d.iqr / Math.cbrt(n) : 0;
      bins = fd > 0 ? Math.ceil((d.max - d.min) / fd) : Math.ceil(Math.log2(n) + 1);
      rule = fd > 0 ? 'Freedman-Diaconis rule' : "Sturges' rule";
      bins = Math.max(3, Math.min(40, bins));
    }
    const dom = opts.domain || domainOf(values.length ? values : [0, 1]), x = linear(dom[0], dom[1], fr.x0, fr.x1);
    const lo = opts.domain ? dom[0] : d.min, width = ((opts.domain ? dom[1] : d.max) - lo) / bins || 1, counts = new Array(bins).fill(0);
    for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / width)))]++;
    const ymax = Math.max(...counts, opts.curve && d.sd ? n * width * S.normPdf(0) / d.sd : 0) * 1.12 || 1;
    const y = linear(0, opts.yMax || ymax, fr.y0, fr.y1);
    const col = esc(opts.color || th.series[0]);
    let s = open(fr, th, 'Histogram') + yAxis(fr, y, th, opts.yTitle || 'Count', 4);
    counts.forEach((c, i) => {
      if (!c) return;
      const a = x(lo + i * width) + 1, b = x(lo + (i + 1) * width) - 1, top = y(c), rr = Math.min(3, (y(0) - top) / 2, (b - a) / 2);
      s += `<path d="M${r1(a)},${r1(y(0))} V${r1(top + rr)} Q${r1(a)},${r1(top)} ${r1(a + rr)},${r1(top)} H${r1(b - rr)} Q${r1(b)},${r1(top)} ${r1(b)},${r1(top + rr)} V${r1(y(0))} Z" fill="${col}" fill-opacity="0.85" data-tip="${esc(`${num(lo + i * width)} to ${num(lo + (i + 1) * width)}: ${c} value${c === 1 ? '' : 's'} (${bins} bins, ${rule})`)}"/>`;
    });
    if (opts.curve && d.sd > 0) {
      const pts = Array.from({ length: 80 }, (_, i) => { const v = dom[0] + (dom[1] - dom[0]) * i / 79; return `${r1(x(v))},${r1(y(n * width * S.normPdf((v - d.mean) / d.sd) / d.sd))}`; });
      s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${th.ink}" stroke-width="2" stroke-linejoin="round" data-tip="${esc(`A normal curve with the same mean (${num(d.mean)}) and SD (${num(d.sd)})`)}"/>`;
    }
    s += xAxis(fr, x, th, opts.xTitle);
    return { svg: s + '</svg>', x, y };
  }

  /* Cumulative distribution (ECDF) steps for each group. */
  function ecdf(groups, th, w = 420, h = 300, opts = {}) {
    const fr = frame(w, h, opts.margin), all = groups.flatMap(g => g.values), dom = opts.domain || domainOf(all);
    const x = linear(dom[0], dom[1], fr.x0, fr.x1), y = linear(0, 1, fr.y0, fr.y1);
    let s = open(fr, th, 'Cumulative distribution') + yAxis(fr, y, th, opts.yTitle || 'Fraction at or below', 4);
    groups.forEach((g, gi) => {
      const v = Array.from(g.values).sort((a, b) => a - b), n = v.length, col = esc(g.color || th.series[gi % th.series.length]);
      if (!n) return;
      let p = `M${r1(x(dom[0]))},${r1(y(0))}`;
      v.forEach((val, i) => { p += ` H${r1(x(val))} V${r1(y((i + 1) / n))}`; });
      p += ` H${r1(x(dom[1]))}`;
      s += `<path d="${p}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>`;
      v.forEach((val, i) => { s += `<circle cx="${r1(x(val))}" cy="${r1(y((i + 1) / n))}" r="10" fill="transparent" data-tip="${esc(`${g.name}: ${i + 1} of ${n} values (${Math.round(100 * (i + 1) / n)}%) are ${num(val)} or less`)}"/>`; });
    });
    s += xAxis(fr, x, th, opts.xTitle);
    return { svg: s + '</svg>', x, y };
  }

  /* Normal Q-Q plot: each sorted value against where it would sit in a normal sample (Blom's positions),
     with a line through the quartiles. Points on the line: shaped like a normal distribution. */
  function qq(values, th, w = 300, h = 260, opts = {}) {
    const fr = frame(w, h, Object.assign({ l: 52, b: 38 }, opts.margin)), v = Array.from(values).sort((a, b) => a - b), n = v.length;
    const zs = v.map((_, i) => S.normInv((i + 1 - 0.375) / (n + 0.25)));
    const zd = domainOf(zs.length ? zs : [-2, 2], { pad: 0.08 }), vd = opts.domain || domainOf(v.length ? v : [0, 1]);
    const x = linear(zd[0], zd[1], fr.x0, fr.x1), y = linear(vd[0], vd[1], fr.y0, fr.y1);
    const col = esc(opts.color || th.series[0]);
    let s = open(fr, th, 'Normal Q-Q plot') + yAxis(fr, y, th, opts.yTitle || 'Value', 4);
    if (n >= 2) {
      const q1 = S.quantile(v, 0.25), q3 = S.quantile(v, 0.75), z1 = S.normInv(0.25), z3 = S.normInv(0.75);
      const slope = (q3 - q1) / (z3 - z1) || 1e-12, icpt = q1 - slope * z1;
      /* the line only inside the frame: where it leaves the value range first, it stops there (it ran into the axis labels) */
      const at = v => (v - icpt) / slope, lo = Math.min(vd[0], vd[1]), hi = Math.max(vd[0], vd[1]);
      let za = zd[0], zb = zd[1];
      if (slope > 0) { za = Math.max(za, at(lo)); zb = Math.min(zb, at(hi)); } else { za = Math.max(za, at(hi)); zb = Math.min(zb, at(lo)); }
      if (zb > za) s += `<line x1="${r1(x(za))}" x2="${r1(x(zb))}" y1="${r1(y(icpt + slope * za))}" y2="${r1(y(icpt + slope * zb))}" stroke="${th.muted}" stroke-width="1.5"/>`;
    }
    /* a thin ring (was 2 px of the page colour): where many points crowd together the fills stay visible (Daniel's live test, 8 Dec 2026) */
    v.forEach((val, i) => { s += dot(x(zs[i]), y(val), col, th, `${num(val)}: expected near ${num(zs[i], 2)} SD from the middle if the shape were normal`, '', 3.5).replace(/ stroke-width="2"/, ' stroke-width="0.5"'); });
    s += xAxis(fr, x, th, opts.xTitle || (w < 280 ? 'Expected (SDs from middle)' : 'Normal quantile (SDs from the middle)'), 5);
    return { svg: s + '</svg>', x, y };
  }

  /* XY scatter, with an optional least-squares line and its 95% confidence band. */
  function scatter(pts, th, w = 420, h = 300, opts = {}) {
    const fr = frame(w, h, opts.margin), xd = opts.xDomain || domainOf(pts.map(p => p.x)), yd = opts.yDomain || domainOf(pts.map(p => p.y));
    const x = linear(xd[0], xd[1], fr.x0, fr.x1), y = linear(yd[0], yd[1], fr.y0, fr.y1);
    let s = open(fr, th, 'Scatter plot') + yAxis(fr, y, th, opts.yTitle) + xAxis(fr, x, th, opts.xTitle, 6, !!opts.xWhole);
    if (opts.fit && pts.length >= 3) {
      const fit = S.linreg(pts.map(p => p.x), pts.map(p => p.y));
      if (fit.ok) {
        const tc = S.tInv(0.975, fit.df), band = [], line = [];
        for (let i = 0; i <= 40; i++) {
          const xv = xd[0] + (xd[1] - xd[0]) * i / 40, yv = fit.intercept + fit.slope * xv, se = fit.s * Math.sqrt(1 / fit.n + (xv - fit.mx) * (xv - fit.mx) / fit.sxx);
          band.push([xv, yv - tc * se, yv + tc * se]); line.push(`${r1(x(xv))},${r1(y(yv))}`);
        }
        s += `<path d="M${band.map(b => `${r1(x(b[0]))},${r1(y(b[2]))}`).join(' L')} L${band.slice().reverse().map(b => `${r1(x(b[0]))},${r1(y(b[1]))}`).join(' L')} Z" fill="${th.muted}" fill-opacity="0.14"/>`;
        s += `<polyline points="${line.join(' ')}" fill="none" stroke="${th.ink}" stroke-width="2" data-tip="${esc(`Fitted line: y = ${num(fit.intercept)} + ${num(fit.slope)} × x; R² = ${num(fit.r2, 3)}`)}"/>`;
      }
    }
    pts.forEach((p, i) => { s += dot(x(p.x), y(p.y), esc(p.color || th.series[p.g || 0]), th, p.tip || `(${num(p.x)}, ${num(p.y)})`, opts.drag ? ` data-drag="0:${i}" style="cursor:move"` : '', opts.r || 4.5); });
    return { svg: s + '</svg>', x, y };
  }

  /* A curve or several (densities, null distributions), with optional shaded tails and marker lines.
     curves: [{ pts: [[x, y]...], color, fill }]; marks: [{ x, label, color }]; shade: [{ from, to, curve }] */
  function curves(list, th, w = 420, h = 240, opts = {}) {
    const fr = frame(w, h, opts.margin), xs = list.flatMap(c => c.pts.map(p => p[0])), ys = list.flatMap(c => c.pts.map(p => p[1]));
    const xd = opts.xDomain || [minOf(xs), maxOf(xs)], yd = opts.yDomain || [0, maxOf(ys) * 1.1 || 1];
    const x = linear(xd[0], xd[1], fr.x0, fr.x1), y = linear(yd[0], yd[1], fr.y0, fr.y1);
    let s = open(fr, th, opts.label || 'Curve') + (opts.noY ? `<line x1="${fr.x0}" x2="${fr.x0}" y1="${fr.y1}" y2="${fr.y0}" stroke="${th.grid}"/>` : yAxis(fr, y, th, opts.yTitle, 4));
    for (const sh of opts.shade || []) {
      const c = list[sh.curve || 0], seg = c.pts.filter(p => p[0] >= sh.from && p[0] <= sh.to);
      if (seg.length > 1) s += `<path d="M${r1(x(seg[0][0]))},${r1(y(0))} L${seg.map(p => `${r1(x(p[0]))},${r1(y(p[1]))}`).join(' L')} L${r1(x(seg[seg.length - 1][0]))},${r1(y(0))} Z" fill="${esc(sh.color || th.series[1])}" fill-opacity="0.45"/>`;
    }
    list.forEach((c, i) => {
      const col = esc(c.color || th.series[i % th.series.length]);
      if (c.bars) {
        const bw = Math.max(1, (x(c.pts[1] ? c.pts[1][0] : c.pts[0][0] + 1) - x(c.pts[0][0])) - 1);
        c.pts.forEach(p => { if (p[1] > 0) s += `<rect x="${r1(x(p[0]) - bw / 2)}" y="${r1(y(p[1]))}" width="${r1(bw)}" height="${r1(y(0) - y(p[1]))}" fill="${p[2] || col}" fill-opacity="0.8"${p[3] ? ` data-tip="${esc(p[3])}"` : ''}/>`; });
      } else {
        s += `<polyline points="${c.pts.map(p => `${r1(x(p[0]))},${r1(y(p[1]))}`).join(' ')}" fill="${c.fill ? col : 'none'}" fill-opacity="${c.fill ? 0.2 : 0}" stroke="${col}" stroke-width="2" stroke-linejoin="round"${c.dash ? ` stroke-dasharray="${esc(c.dash)}"` : ''}${c.tip ? ` data-tip="${esc(c.tip)}"` : ''}/>`;
        /* opt in: a marker at each point, its shape the curve's own (circle, square, triangle, diamond), so colour is not the only cue */
        if (c.marker) c.pts.forEach(p => { s += marker(c.marker, x(p[0]), y(p[1]), col, th); });
      }
    });
    /* opt in: each curve named at its right end (c.end), nudged apart so two labels never overlap; the margin on the right holds them */
    const ends = list.filter(c => c.end && !c.bars && c.pts.length).map((c, i) => { const p = c.pts[c.pts.length - 1]; return { t: c.end, x: x(p[0]), y: y(p[1]) + 4 }; }).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    for (const e of ends) s += `<text x="${r1(e.x + 8)}" y="${r1(e.y)}" fill="${th.ink}" font-size="12">${esc(e.t)}</text>`;
    for (const m of opts.marks || []) {
      const px = r1(x(m.x));
      s += `<line x1="${px}" x2="${px}" y1="${fr.y1}" y2="${fr.y0}" stroke="${esc(m.color || th.ink)}" stroke-width="2"/>`;
      if (m.label) s += `<text x="${px + (m.left ? -5 : 5)}" y="${fr.y1 + 12}" text-anchor="${m.left ? 'end' : 'start'}" fill="${th.ink}" font-size="11.5">${esc(m.label)}</text>`;
    }
    s += opts.xTicks ? xAxisAt(fr, x, th, opts.xTitle, opts.xTicks) : xAxis(fr, x, th, opts.xTitle, 6, !!opts.xWhole);
    return { svg: s + '</svg>', x, y };
  }
  /* the x axis with ticks at the values given (the times observed), each value as written */
  function xAxisAt(fr, x, th, title, values) {
    let s = `<line x1="${fr.x0}" x2="${fr.x1}" y1="${fr.y0}" y2="${fr.y0}" stroke="${th.muted}" stroke-width="1"/>`;
    for (const t of values) {
      const v = Array.isArray(t) ? t[0] : t, p = r1(x(v));   /* a tick is a value, or [position, words] for a category */
      if (p < fr.x0 - 0.5 || p > fr.x1 + 0.5) continue;
      s += `<line x1="${p}" x2="${p}" y1="${fr.y0}" y2="${fr.y0 + 5}" stroke="${th.muted}"/><text x="${p}" y="${fr.y0 + 18}" text-anchor="middle" fill="${th.muted}">${esc(String(Array.isArray(t) ? t[1] : t))}</text>`;
    }
    if (title) s += `<text x="${(fr.x0 + fr.x1) / 2}" y="${fr.h - 4}" text-anchor="middle" fill="${th.ink}" font-size="12.5">${esc(title)}</text>`;
    return s;
  }
  function marker(kind, cx, cy, col, th) {
    const a = r1(cx), b = r1(cy), k = String(kind);
    if (k === 'square') return `<rect x="${r1(cx - 4)}" y="${r1(cy - 4)}" width="8" height="8" fill="${col}" stroke="${th.surface}" stroke-width="1"/>`;
    if (k === 'triangle') return `<path d="M${a},${r1(cy - 5)} L${r1(cx + 5)},${r1(cy + 4)} L${r1(cx - 5)},${r1(cy + 4)} Z" fill="${col}" stroke="${th.surface}" stroke-width="1"/>`;
    if (k === 'diamond') return `<path d="M${a},${r1(cy - 5.5)} L${r1(cx + 5.5)},${b} L${a},${r1(cy + 5.5)} L${r1(cx - 5.5)},${b} Z" fill="${col}" stroke="${th.surface}" stroke-width="1"/>`;
    return `<circle cx="${a}" cy="${b}" r="4.5" fill="${col}" stroke="${th.surface}" stroke-width="1"/>`;
  }

  /* Literal squares: each value's distance from a centre line drawn as a square, so a sum of squares is an
     area you can see. groups: [{ name, values, color }]; mode 'total' (from the grand mean), 'within' (from
     each group's mean) or 'between' (each group mean from the grand mean, once per value). */
  function squares(groups, th, w = 520, h = 320, opts = {}) {
    const L = groupLayout(groups, w, h, opts), { fr, y, band, centre } = L;
    const all = groups.flatMap(g => g.values), grand = S.mean(all), means = groups.map(g => S.mean(g.values));
    const unit = (fr.y0 - fr.y1) / (y.domain[1] - y.domain[0]);   /* pixels per unit: squares share the y scale */
    const clip = 'sq' + (++clipId);
    let s = open(fr, th, 'Sums of squares') + yAxis(fr, y, th, opts.yTitle);
    s += `<clipPath id="${clip}"><rect x="${fr.x0}" y="${fr.y1}" width="${fr.x1 - fr.x0}" height="${fr.y0 - fr.y1}"/></clipPath><g clip-path="url(#${clip})">`;
    s += `<line x1="${fr.x0}" x2="${fr.x1}" y1="${r1(y(grand))}" y2="${r1(y(grand))}" stroke="${th.ink}" stroke-width="1.5" data-tip="${esc('Grand mean ' + num(grand))}"/>`;
    groups.forEach((g, gi) => {
      const c = centre(gi), col = esc(g.color || th.series[gi % th.series.length]), m = means[gi], n = g.values.length;
      const step = Math.min(18, (band * 0.8) / Math.max(1, n)), x0 = c - step * (n - 1) / 2;
      s += `<line x1="${r1(c - band * 0.42)}" x2="${r1(c + band * 0.42)}" y1="${r1(y(m))}" y2="${r1(y(m))}" stroke="${col}" stroke-width="2" data-tip="${esc(g.name + ' mean ' + num(m))}"/>`;
      g.values.forEach((v, i) => {
        const px = x0 + i * step;
        const from = opts.mode === 'within' ? m : grand, to = opts.mode === 'between' ? m : v;
        const side = Math.abs(to - from) * unit, top = Math.min(y(from), y(to));
        if (side > 0.3) s += `<rect x="${r1(px)}" y="${r1(top)}" width="${r1(side)}" height="${r1(side)}" fill="${col}" fill-opacity="0.16" stroke="${col}" stroke-width="1" data-tip="${esc(`(${num(to)} − ${num(from)})² = ${num((to - from) * (to - from))}`)}"/>`;
        s += dot(px, y(v), col, th, `${g.name}: ${num(v)}`, opts.drag ? ` data-drag="${gi}:${i}" style="cursor:ns-resize"` : '', 4);
      });
    });
    s += `</g><text x="${fr.x0 + 6}" y="${r1(y(grand)) - 5}" fill="${th.ink}" font-size="11">grand mean</text>`;
    s += xCategories(fr, groups.map(g => g.name), centre, th);
    return { svg: s + '</svg>', y };
  }

  /* ---------- 3D (canvas) ---------- */

  /* A rotatable 3D bar histogram of (x, y) pairs: seen from above it is the scatter plot; from the side,
     the bars stack into the histogram of one measurement. Drag to turn it. */
  class Bars3D {
    constructor(canvas, onTurn) {
      this.c = canvas; this.yaw = -0.75; this.pitch = 0.62; this.cells = []; this.k = 12; this.pts = [];
      let drag = null;
      canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch }; canvas.setPointerCapture(e.pointerId); });
      canvas.addEventListener('pointermove', e => {
        if (!drag) return;
        this.yaw = drag.yaw + (e.clientX - drag.x) * 0.01;
        this.pitch = Math.max(0, Math.min(Math.PI / 2, drag.pitch + (e.clientY - drag.y) * 0.01));
        this.draw(); if (onTurn) onTurn();
      });
      const end = () => { drag = null; };
      canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
      canvas.tabIndex = 0;
      canvas.addEventListener('keydown', e => {
        const k = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
        if (!k) return; e.preventDefault();
        this.yaw += k[0]; this.pitch = Math.max(0, Math.min(Math.PI / 2, this.pitch + k[1])); this.draw(); if (onTurn) onTurn();
      });
    }
    /* pts: [{x, y}], domains [lo, hi] for each axis */
    set(pts, xd, yd, th, labels) {
      this.pts = pts; this.xd = xd; this.yd = yd; this.th = th; this.labels = labels || ['X', 'Y'];
      const k = this.k, grid = Array.from({ length: k }, () => new Array(k).fill(0));
      for (const p of pts) {
        const i = Math.min(k - 1, Math.max(0, Math.floor((p.x - xd[0]) / (xd[1] - xd[0]) * k)));
        const j = Math.min(k - 1, Math.max(0, Math.floor((p.y - yd[0]) / (yd[1] - yd[0]) * k)));
        grid[i][j]++;
      }
      this.grid = grid; this.max = Math.max(1, maxOf(grid.flat()));
      this.draw();
    }
    view(yaw, pitch) {   /* animate to a preset view */
      const a = { yaw: this.yaw, pitch: this.pitch }, t0 = performance.now();
      const step = now => {
        const t = Math.min(1, (now - t0) / 600), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        this.yaw = a.yaw + (yaw - a.yaw) * e; this.pitch = a.pitch + (pitch - a.pitch) * e; this.draw();
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    draw() {
      const c = this.c, th = this.th; if (!th || !this.grid) return;
      const dpr = root.devicePixelRatio || 1, W = c.clientWidth || 420, H = c.clientHeight || 320;
      if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = th.surface; g.fillRect(0, 0, W, H);
      const k = this.k, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      /* world: x, y in [-0.5, 0.5], z up in [0, zs]; rotate about z, then tilt. One scale that fits the box at
         every angle (its widest views are the floor's diagonal and the diagonal plus the height), so turning
         never zooms; the middle of the box stays at the middle of the canvas. */
      const zs = 0.75, scale = Math.min(0.92 * W / Math.SQRT2, 0.9 * H / Math.sqrt(2 + zs * zs)), midY = H / 2 + zs / 2 * cp * scale;
      const P = (x, y, z) => { const rx = x * cy - y * sy, ry = x * sy + y * cy; return [W / 2 + rx * scale, midY + (ry * sp - z * cp) * scale, ry * cp + z * sp]; };
      const cells = [];
      for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
        /* world y runs opposite to the data, so from above (yaw 0) larger values sit higher, as on a scatter plot */
        const x0 = -0.5 + i / k, y0 = 0.5 - (j + 1) / k, dep = (x0 + 0.5 / k) * sy + (y0 + 0.5 / k) * cy;
        cells.push({ i, j, x0, y0, n: this.grid[i][j], dep });
      }
      cells.sort((a, b) => a.dep - b.dep);
      /* floor grid */
      g.strokeStyle = th.grid; g.lineWidth = 1;
      for (let t = 0; t <= k; t += k / 4) {
        const a = P(-0.5 + t / k, -0.5, 0), b = P(-0.5 + t / k, 0.5, 0), cc = P(-0.5, -0.5 + t / k, 0), d = P(0.5, -0.5 + t / k, 0);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.moveTo(cc[0], cc[1]); g.lineTo(d[0], d[1]); g.stroke();
      }
      const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; }, base = rgb(th.series[0]), surf = rgb(th.surface);
      const shade = f => `rgb(${base.map(v => Math.round(Math.min(255, v * f))).join(',')})`;
      /* a top from the surface colour (few values) to the full series colour (the most) */
      const tint = t => `rgb(${base.map((v, i) => Math.round(surf[i] + (v - surf[i]) * (0.18 + 0.82 * t))).join(',')})`;
      const quad = (pts, fill) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = th.surface; g.lineWidth = 0.6; g.stroke(); };
      for (const cell of cells) {
        if (!cell.n) continue;
        const h = zs * cell.n / this.max, a = cell.x0 + 0.004, b = cell.x0 + 1 / k - 0.004, e = cell.y0 + 0.004, f = cell.y0 + 1 / k - 0.004;
        const v = [[a, e], [b, e], [b, f], [a, f]];   /* anticlockwise seen from above */
        /* the side faces turned towards the viewer (who sits on the +ry side), then the top */
        for (let s = 0; s < 4; s++) {
          const p = v[s], q = v[(s + 1) % 4], nx = q[1] - p[1], ny = p[0] - q[0];   /* outward normal */
          if (nx * sy + ny * cy > 0) quad([P(p[0], p[1], 0), P(q[0], q[1], 0), P(q[0], q[1], h), P(p[0], p[1], h)], shade(s % 2 ? 0.62 : 0.78));
        }
        /* tops darker where more values fall, so the view from above reads as a density map */
        quad(v.map(p => P(p[0], p[1], h)), tint(cell.n / this.max));
      }
      /* the raw values fade in as the view turns overhead: the scatter plot */
      const fade = (this.pitch - 1.15) / (Math.PI / 2 - 1.15);
      if (fade > 0) {
        g.globalAlpha = Math.min(1, fade) * 0.55; g.fillStyle = th.ink;
        for (const p of this.pts) {
          const q = P((p.x - this.xd[0]) / (this.xd[1] - this.xd[0]) - 0.5, 0.5 - (p.y - this.yd[0]) / (this.yd[1] - this.yd[0]), zs * 1.01);
          g.beginPath(); g.arc(q[0], q[1], 1.1, 0, 2 * Math.PI); g.fill();
        }
        g.globalAlpha = 1;
      }
      /* axis labels on the floor edges */
      g.fillStyle = th.muted; g.font = `12px ${th.font}`; g.textAlign = 'center';
      const lx = P(0, 0.64, 0), ly = P(-0.64, 0, 0);
      g.fillText(this.labels[0], lx[0], lx[1] + 4); g.fillText(this.labels[1], ly[0], ly[1] + 4);
    }
  }

  /* Values a chart can draw: finite, within 1e100 of zero either way (and not below 1e-100 unless 0), and not so
     close together that the axis steps vanish in rounding (16-digit ids that differ by 1). Anything else is
     drawn as a plain message instead of a figure full of NaN, or an error. Non-numbers are left to the chart. */
  function drawable(values) {
    let lo = Infinity, hi = -Infinity;
    for (const v of values) {
      if (typeof v !== 'number') continue;
      const a = Math.abs(v);
      if (!Number.isFinite(v) || a > 1e100 || (a !== 0 && a < 1e-100)) return false;
      if (v < lo) lo = v; if (v > hi) hi = v;
    }
    return !(hi > lo) || hi - lo > Math.max(Math.abs(lo), Math.abs(hi)) * 1e-12;
  }
  const CANNOT_DRAW = 'These values are too large, too small or too close together to draw.';
  function cannotDraw(th, w = 420, h = 300) {
    const fr = frame(w, h);
    return { svg: open(fr, th, CANNOT_DRAW) + `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" fill="${th.muted}">${esc(CANNOT_DRAW)}</text></svg>`, cannotDraw: true,
      x: linear(0, 1, fr.x0, fr.x1), y: linear(0, 1, fr.y0, fr.y1), centre: () => w / 2 };
  }
  const groupValues = groups => groups.flatMap(g => g.values || []);
  const guard = (fn, values) => (data, th, w, h, opts) => (drawable(values(data || [])) ? fn(data, th, w, h, opts) : cannotDraw(th, w, h));
  dotPlot = guard(dotPlot, groupValues); barOnly = guard(barOnly, groupValues); boxPlot = guard(boxPlot, groupValues); violin = guard(violin, groupValues);
  ecdf = guard(ecdf, groupValues); histogram = guard(histogram, v => v); qq = guard(qq, v => v); scatter = guard(scatter, pts => pts.flatMap(p => [p.x, p.y]));

  root.Charts = { THEMES, SERIES, linear, ticks, domainOf, num, pText, dotPlot, barOnly, propBars, survival, blandAltmanPlot, doseResponse, boxPlot, violin, histogram, ecdf, qq, scatter, curves, squares, Bars3D, SUMMARY_NAME, esc, minOf, maxOf, drawable, CANNOT_DRAW };
})(typeof globalThis !== 'undefined' ? globalThis : this);
