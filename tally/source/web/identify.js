/* Tally visual "Identify my data" pop-up modal + "Summary table" pop-up modal (Pass 9; Daniel, 13 Dec 2026):
   - Identify my data:
       Top:    Step 1 interactive Data Preview Table with bulletproof Include/Exclude checkboxes (never dimmed/disabled),
               Include all / Clear all / Reset buttons, Ratio / % auto-annotation, inline unit entry, and smart
               4-row cap (never explodes even with 10+ groups).
       Left:   Goal filter buckets + clean visual graph cards + colour-scaled SVG Heatmap overview.
       Right:  Large live Figure Viewer + concise 1-line read-back + optional missing-header completion +
               required validity checks + pinned Run analysis / Full walkthrough / Study checklist footer.
   - Summary table modal (openSummary):
       Spacious pop-up with visual Group x Outcome heatmap, Group-by selector, heatmap tint toggle,
       publication-ready summary table (n, Missing, Mean, SD, Median, IQR, Min to Max), Copy table,
       and link to full Descriptives / normality pane.
   100% blind and domain-general (zero hardcoded dataset assumptions).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const doc = root.document;
  const tr = (x, v) => (root.TALLY_T ? root.TALLY_T.tr(x, v) : x);
  const A = () => root.TallyApp;
  const P = () => root.TallyProjects;
  const X = () => root.TallySheet;
  const Q = () => root.TallyQuick;

  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const el = (tag, attrs, ...kids) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'svg') e.innerHTML = String(v);
      else if (k === 'class') e.className = v;
      else if (k === 'checked') e.checked = !!v;
      else if (k === 'value') e.value = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const k of kids.flat()) {
      if (k === null || k === undefined || k === false) continue;
      e.append(typeof k === 'string' ? doc.createTextNode(k) : k);
    }
    return e;
  };

  let open = false;
  let dlg = null;
  let sumDlg = null;
  let selectedKey = '';
  let hoverKey = '';
  let activeBucket = 'suggested';
  let outcomeFilter = 'all';
  let figureHintOn = false;
  let showSampleRows = false;
  let activeGoal = null;
  let colsDrawerOpen = false;
  let drawerExpandTime = false;

  const mem = new Map();
  function stateFor() {
    const p = P() && P().project ? P().project() : null;
    const key = p ? p.id : '_default';
    if (!mem.has(key)) mem.set(key, { excluded: new Set(), roles: {}, housing: null, assigned: null, swappedPairs: new Set(), splitGroup: 'auto', assocTest: 'regression', tcExcluded: new Set() });
    const st = mem.get(key);
    if (!st.swappedPairs) st.swappedPairs = new Set();
    if (!st.tcExcluded) st.tcExcluded = new Set();
    if (st.splitGroup === undefined) st.splitGroup = 'auto';
    if (!st.assocTest) st.assocTest = 'regression';
    const t = A() && A().table ? A().table() : null;
    const S = t && t.meta && t.meta.labels && t.meta.labels.sheet;
    if (st.housing === null && S && typeof S.together === 'boolean') st.housing = S.together ? 'shared' : 'alone';
    if (st.housing === null && p && p.plan && p.plan.answers && (p.plan.answers.share === 'yes' || p.plan.answers.share === 'no')) {
      st.housing = p.plan.answers.share === 'yes' ? 'shared' : 'alone';
    }
    if (st.assigned === null && S && typeof S.differs === 'boolean') st.assigned = S.differs ? 'treatment' : 'observed';
    return st;
  }

  const RATIO_RE = /(?<![a-z0-9])(ratio|proportion|percent|percentage|fraction|rate|share)(?![a-z0-9])|%|‰/i;

  function colName(t, j) {
    const raw = (t.cols[j] && String(t.cols[j].name || '').trim()) || '';
    if (raw && !(X() && X().defaultName && X().defaultName(raw, j))) return raw;
    return X() && X().letter ? tr('Column {c}', { c: X().letter(j) }) : 'Col ' + (j + 1);
  }
  function isDefaultColName(t, j) {
    const raw = (t.cols[j] && String(t.cols[j].name || '').trim()) || '';
    return !raw || !!(X() && X().defaultName && X().defaultName(raw, j));
  }
  function colUnit(t, j) {
    const m = t && t.meta && t.meta.cols && t.meta.cols[j];
    if (m && m.unit) return String(m.unit).trim();
    const raw = colName(t, j);
    const um = /\(([^()]{1,20})\)\s*$/.exec(raw);
    return um ? um[1].trim() : '';
  }
  function isRatioCol(t, j, name, unit) {
    const m = t && t.meta && t.meta.cols && t.meta.cols[j];
    if (m && m.info && m.info.sort === 'ratio') return true;
    if (unit === '%' || unit === '\u2030') return true;
    return RATIO_RE.test(String(name || ''));
  }
  function baseTitle(t, j) {
    const raw = colName(t, j);
    const um = /^(.*?)\s+\([^()]{1,24}\)\s*$/.exec(raw);
    return um && um[1] ? um[1].trim() : raw;
  }
  function setColUnit(t, j, unit) {
    if (!t) return;
    const clean = String(unit || '').replace(/[\r\n<>]/g, '').trim().slice(0, 24);
    if (X() && X().ensure) X().ensure(t);
    if (t.meta && t.meta.cols && t.meta.cols[j]) {
      t.meta.cols[j].unit = clean;
      if (clean === '%' || clean === '\u2030') {
        t.meta.cols[j].info = Object.assign({}, t.meta.cols[j].info, { holds: 'measure', sort: 'ratio' });
      }
    }
    if (A() && A().changed) A().changed();
    if (root.Grid && root.Grid.render) root.Grid.render(true);
  }
  function setColName(t, j, name) {
    if (!t || !t.cols[j]) return;
    const clean = String(name || '').replace(/[\r\n<>]/g, '').trim().slice(0, 80);
    if (!clean) return;
    t.cols[j].name = clean;
    if (A() && A().changed) A().changed();
    if (root.Grid && root.Grid.render) root.Grid.render(true);
  }
  /* missing tokens and decimal commas: the same rule as handover.js and figure-page/study.js (tests/quick-routing-audit.test.mjs keeps the three equal) */
  const MISSING_TOKEN_RE = /^\s*(na|n\/a|#n\/a|nd|n\.d\.|blq|bloq|nan|null|missing|lod|loq|<\s*lod|<\s*loq|<\s*\d+(?:[.,]\d+)?|\.|-|\u2014|\u2013)\s*$/i;
  /* the same without the dot and the dashes: a group may be called "-" (as in "+" and "-"), but "NA" or "<LOD" is never a group */
  const GROUP_MISSING_RE = /^\s*(na|n\/a|#n\/a|nd|n\.d\.|blq|bloq|nan|null|missing|lod|loq|<\s*lod|<\s*loq|<\s*\d+(?:[.,]\d+)?)\s*$/i;
  const EU_CELL = /^\s*[-+]?\d+,\d+\s*$/, EU_THOUS = /^\s*[-+]?[1-9]\d{0,2},\d{3}\s*$/, EU_DOT = /^\s*[-+]?(?:\d+\.\d+|\.\d+)(?:[eE][-+]?\d+)?\s*$/, EU_WHOLE = /^\s*[-+]?\d+\s*$/;
  function colUsesEuroDecimal(cells) {
    if (!Array.isArray(cells)) return false;
    let sure = 0;
    for (const v of cells) {
      if (typeof v === 'number') { if (!Number.isInteger(v)) return false; continue; }
      if (typeof v !== 'string' || v.trim() === '' || MISSING_TOKEN_RE.test(v)) continue;
      if (EU_DOT.test(v)) return false;
      if (EU_CELL.test(v)) { if (!EU_THOUS.test(v)) sure++; }
      else if (!EU_WHOLE.test(v)) return false;
    }
    return sure >= 1;
  }
  const lostDigits = (s, v) => (v === 0 ? /[1-9]/.test(s.replace(/[eE].*$/, '')) : (Math.abs(v) > Number.MAX_SAFE_INTEGER && /^[+-]?\d+$/.test(s) && BigInt(s.replace(/^\+/, '')) !== BigInt(v)));
  function numVal(v, euro) {
    if (v === null || v === undefined || v === '') return NaN;
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    const s = String(v).trim();
    if (!s || MISSING_TOKEN_RE.test(s)) return NaN;
    const c = euro && EU_CELL.test(s) ? s.replace(',', '.') : s;
    const n = Number(c);
    return Number.isFinite(n) && !lostDigits(c, n) ? n : NaN;
  }
  const cellNumbers = cells => { const eu = colUsesEuroDecimal(cells); return cells.map(v => numVal(v, eu)); };
  function strVal(v) {
    return v === null || v === undefined ? '' : String(v).trim();
  }
  function isIdCol(t, j, vals) {
    const nonEmpty = vals.filter(Boolean);
    if (nonEmpty.length < 3) return false;
    const uniq = new Set(nonEmpty);
    if (uniq.size === nonEmpty.length) return true;
    const nm = colName(t, j).toLowerCase();
    if (/^(id|subject|person|fly|mouse|mice|animal|sample|plant|code|participant|patient)(?![a-z0-9])/.test(nm) && uniq.size >= nonEmpty.length * 0.85) return true;
    return false;
  }
  function isHolderCol(t, j, vals, groupCols) {
    const nonEmpty = vals.filter(Boolean);
    const uniq = new Set(nonEmpty);
    if (uniq.size < 2 || uniq.size >= nonEmpty.length) return false;
    const nm = colName(t, j).toLowerCase();
    if (/(class|school|team|store|clinic|site|factory|machine|cage|box|tube|vial|pot|tray|tank|pen|plot|block|plate|litter|batch|lot|replicate|rep|rack|shelf|holder|container|room|incubator|cluster)/.test(nm)) return true;
    if (uniq.size >= 4 && groupCols.length) {
      for (const gc of groupCols) {
        if (gc.j === j) continue;
        const map = new Map();
        let nested = true;
        for (let r = 0; r < t.rows; r++) {
          const h = strVal(t.cols[j].cells[r]), g = strVal(t.cols[gc.j].cells[r]);
          if (!h || !g) continue;
          if (map.has(h) && map.get(h) !== g) { nested = false; break; }
          map.set(h, g);
        }
        if (nested && map.size >= 4) return true;
      }
    }
    return false;
  }

  /* ---- Crisp SVG plot & Heatmap renderers ---- */
  const PAL = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9'];
  function fmtTick(v) {
    if (!Number.isFinite(v)) return '';
    const a = Math.abs(v);
    if (a === 0) return '0';
    if (a >= 100) return String(Math.round(v));
    if (a >= 10) return Number(v.toFixed(1)).toString();
    return Number(v.toFixed(2)).toString();
  }
  function sampleEven(arr, maxN) {
    if (arr.length <= maxN) return arr;
    const out = [], step = arr.length / maxN;
    for (let i = 0; i < maxN; i++) out.push(arr[Math.floor(i * step)]);
    return out;
  }
  /* Diverging colourblind-safe cool-blue -> light neutral -> warm orange heatmap colour for z in [-1, 1] */
  function heatColor(z) {
    const c = Math.max(-1, Math.min(1, z));
    let r, g, b;
    if (c < 0) {
      const t = -c;
      r = Math.round(248 - t * (248 - 43));
      g = Math.round(250 - t * (250 - 131));
      b = Math.round(252 - t * (252 - 186));
    } else {
      const t = c;
      r = Math.round(248 - t * (248 - 213));
      g = Math.round(250 - t * (250 - 94));
      b = Math.round(252 - t * (252 - 0));
    }
    return `rgb(${r},${g},${b})`;
  }
  function heatInk(z) {
    return Math.abs(z) > 0.62 ? '#ffffff' : '#1e293b';
  }
  function meanOf(arr) {
    if (!arr.length) return NaN;
    let s = 0;
    for (const v of arr) s += v;
    return s / arr.length;
  }
  function sdOf(arr) {
    if (arr.length < 2) return NaN;
    const m = meanOf(arr);
    let ss = 0;
    for (const v of arr) ss += (v - m) * (v - m);
    return Math.sqrt(ss / (arr.length - 1));
  }
  function quantileOf(sorted, q) {
    if (!sorted.length) return NaN;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos), hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }
  function corrOf(xs, ys) {
    const px = [], py = [];
    for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
      if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) { px.push(xs[i]); py.push(ys[i]); }
    }
    if (px.length < 3) return NaN;
    const mx = meanOf(px), my = meanOf(py);
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < px.length; i++) {
      const a = px[i] - mx, b = py[i] - my;
      num += a * b; dx += a * a; dy += b * b;
    }
    return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : 0;
  }

  /* Wrap a column title cleanly onto 2 lines at word boundaries so similar titles stay distinct */
  function wrapTwoLines(text, maxCh) {
    const s = String(text || '').trim();
    if (s.length <= maxCh) return [s];
    const words = s.split(/\s+/);
    let l1 = '', l2 = '';
    for (const w of words) {
      if (!l1 || (l1.length + 1 + w.length <= maxCh)) l1 = l1 ? l1 + ' ' + w : w;
      else l2 = l2 ? l2 + ' ' + w : w;
    }
    if (!l2) return [s.slice(0, maxCh)];
    return [l1, l2.length > maxCh ? l2.slice(0, maxCh - 1) + '\u2026' : l2];
  }

  /* Visual Group x Outcome Heatmap OR Correlation Matrix Heatmap */
  function svgHeatmap(t, numCols, groupCol, big, wide) {
    const W = wide ? 680 : (big ? 404 : 244);
    const H = wide ? 162 : (big ? 184 : 114);
    const cols = numCols.slice(0, wide ? 7 : (big ? 5 : 4));
    if (!cols.length) return '';

    /* Mode 1: Group x Outcome means heatmap (z-scored per column so mixed units like g and % compare cleanly!) */
    if (groupCol && groupCol.uniq.length >= 2) {
      const grps = groupCol.uniq.slice(0, big || wide ? 6 : 4);
      const padL = wide ? 92 : (big ? 74 : 52);
      const padT = wide ? 40 : (big ? 40 : 26);
      const padB = wide ? 24 : (big ? 24 : 10);
      const padR = 10;
      const cellW = (W - padL - padR) / cols.length;
      const cellH = (H - padT - padB) / grps.length;

      /* Compute per-column overall mean and SD for colour scaling */
      const colStats = cols.map(c => {
        const vals = c.nums.filter(Number.isFinite);
        return { mean: meanOf(vals), sd: sdOf(vals) || 1 };
      });
      let cells = '';
      cols.forEach((c, ci) => {
        const x = padL + ci * cellW;
        const maxCh = wide ? 18 : (big ? 14 : 11);
        const lines = wrapTwoLines(c.base, maxCh);
        const unitSuffix = c.unit ? ` (${c.unit})` : '';
        if (wide || big) {
          if (lines.length === 2) {
            cells += `<text x="${(x + cellW / 2).toFixed(1)}" y="${(padT - 23).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="600" fill="#334155">${esc(lines[0])}</text>`;
            cells += `<text x="${(x + cellW / 2).toFixed(1)}" y="${(padT - 13).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="600" fill="#334155">${esc(lines[1])}</text>`;
          } else {
            cells += `<text x="${(x + cellW / 2).toFixed(1)}" y="${(padT - 15).toFixed(1)}" text-anchor="middle" font-size="9.2" font-weight="600" fill="#334155">${esc(lines[0])}</text>`;
          }
          if (unitSuffix) {
            cells += `<text x="${(x + cellW / 2).toFixed(1)}" y="${(padT - 3).toFixed(1)}" text-anchor="middle" font-size="8" fill="#64748b">${esc(unitSuffix.trim())}</text>`;
          }
        } else {
          const shortLbl = lines.length === 2 ? lines[1] : lines[0];
          cells += `<text x="${(x + cellW / 2).toFixed(1)}" y="${(padT - 8).toFixed(1)}" text-anchor="middle" font-size="7.6" font-weight="600" fill="#334155">${esc(shortLbl.slice(0, 11))}</text>`;
        }
      });
      grps.forEach((gName, ri) => {
        const y = padT + ri * cellH;
        cells += `<text x="${padL - 7}" y="${(y + cellH / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="${wide || big ? 10 : 8.2}" font-weight="600" fill="#1e293b">${esc(String(gName).slice(0, wide ? 14 : 10))}</text>`;
        cols.forEach((c, ci) => {
          const vals = [];
          for (let r = 0; r < t.rows; r++) {
            if (groupCol.strs[r] === gName && Number.isFinite(c.nums[r])) vals.push(c.nums[r]);
          }
          const m = meanOf(vals);
          const z = Number.isFinite(m) ? Math.max(-1, Math.min(1, (m - colStats[ci].mean) / (1.4 * colStats[ci].sd))) : 0;
          const x = padL + ci * cellW;
          cells += `<rect x="${(x + 1.5).toFixed(1)}" y="${(y + 1.5).toFixed(1)}" width="${Math.max(4, cellW - 3).toFixed(1)}" height="${Math.max(4, cellH - 3).toFixed(1)}" rx="4" fill="${heatColor(z)}" stroke="#ffffff" stroke-width="1"/>`;
          if (Number.isFinite(m)) {
            const valTxt = fmtTick(m) + (c.unit === '%' ? '%' : '');
            cells += `<text x="${(x + cellW / 2).toFixed(1)}" y="${(y + cellH / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="${wide || big ? 10.5 : 8.2}" font-weight="600" fill="${heatInk(z)}">${esc(valTxt)}</text>`;
          }
        });
      });
      let leg = '';
      if (big || wide) {
        const ly = H - 10;
        const lx = padL;
        leg = `<text x="${lx}" y="${ly}" font-size="8.5" fill="#64748b">${esc(tr('Lower than average'))}</text>`
          + [-0.9, -0.45, 0, 0.45, 0.9].map((zv, i) => `<rect x="${lx + 96 + i * 16}" y="${ly - 8}" width="14" height="9" rx="2" fill="${heatColor(zv)}" stroke="#cbd5e1" stroke-width="0.6"/>`).join('')
          + `<text x="${lx + 180}" y="${ly}" font-size="8.5" fill="#64748b">${esc(tr('Higher than average'))}</text>`;
        if (groupCol.uniq.length > grps.length) {
          leg += `<text x="${W - 8}" y="${ly}" text-anchor="end" font-size="8.5" fill="#64748b">+${groupCol.uniq.length - grps.length} ${esc(tr('more groups'))}</text>`;
        }
      }
      return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${cells}${leg}</svg>`;
    }

    /* Mode 2: Correlation heatmap across numeric columns (when no grouping column exists) */
    const n = cols.length;
    const padL = wide ? 114 : (big ? 98 : 62);
    const padT = wide ? 34 : (big ? 34 : 20);
    const padB = wide || big ? 18 : 6;
    const cellW = (W - padL - 10) / n;
    const cellH = (H - padT - padB) / n;
    let body = '';
    cols.forEach((c, ci) => {
      const x = padL + ci * cellW;
      const lines = wrapTwoLines(c.base, big || wide ? 14 : 10);
      if ((big || wide) && lines.length === 2) {
        body += `<text x="${(x + cellW / 2).toFixed(1)}" y="${padT - 16}" text-anchor="middle" font-size="8.6" font-weight="600" fill="#334155">${esc(lines[0])}</text>`;
        body += `<text x="${(x + cellW / 2).toFixed(1)}" y="${padT - 6}" text-anchor="middle" font-size="8.6" font-weight="600" fill="#334155">${esc(lines[1])}</text>`;
      } else {
        body += `<text x="${(x + cellW / 2).toFixed(1)}" y="${padT - 7}" text-anchor="middle" font-size="${big || wide ? 9 : 7.5}" font-weight="600" fill="#334155">${esc(lines[0])}</text>`;
      }
      const y = padT + ci * cellH;
      body += `<text x="${padL - 6}" y="${(y + cellH / 2 + 3).toFixed(1)}" text-anchor="end" font-size="${big || wide ? 8.8 : 7.5}" font-weight="600" fill="#334155">${esc(c.base.slice(0, big || wide ? 18 : 11))}</text>`;
      cols.forEach((c2, cj) => {
        const r = ci === cj ? 1 : corrOf(c.nums, c2.nums);
        const z = Number.isFinite(r) ? r : 0;
        const cx = padL + cj * cellW;
        body += `<rect x="${(cx + 1).toFixed(1)}" y="${(y + 1).toFixed(1)}" width="${Math.max(4, cellW - 2).toFixed(1)}" height="${Math.max(4, cellH - 2).toFixed(1)}" rx="3" fill="${heatColor(z)}" stroke="#fff" stroke-width="1"/>`;
        if (Number.isFinite(r)) {
          body += `<text x="${(cx + cellW / 2).toFixed(1)}" y="${(y + cellH / 2 + 3).toFixed(1)}" text-anchor="middle" font-size="${big || wide ? 9.5 : 7.5}" font-weight="600" fill="${heatInk(z)}">${r.toFixed(2)}</text>`;
        }
      });
    });
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${body}</svg>`;
  }

  function olsSummary(pts) {
    const n = pts.length;
    if (n < 3) return null;
    let sx = 0, sy = 0;
    for (const [x, y] of pts) { sx += x; sy += y; }
    const mx = sx / n, my = sy / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (const [x, y] of pts) {
      const dx = x - mx, dy = y - my;
      sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
    }
    if (!(sxx > 0)) return null;
    const slope = sxy / sxx, intercept = my - slope * mx;
    const sse = Math.max(0, syy - slope * sxy);
    const r2 = syy > 0 ? Math.max(0, 1 - sse / syy) : 1;
    const r = syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
    return { n, slope, intercept, r2, r };
  }

  function svgScatter(xs, ys, xLbl, yLbl, big, groupStrs) {
    const W = big ? 416 : 244, H = big ? 196 : 114;
    const padL = big ? 50 : 26, padR = big ? 14 : 10, padB = big ? 36 : 22;
    const seriesMap = new Map();
    const allPts = [];
    const nRows = Math.min(xs.length, ys.length);
    for (let i = 0; i < nRows; i++) {
      if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
      const gName = Array.isArray(groupStrs) ? (String(groupStrs[i] || '').trim() || '') : '';
      if (Array.isArray(groupStrs) && !gName) continue;
      const key = Array.isArray(groupStrs) ? gName : '_all';
      if (!seriesMap.has(key)) seriesMap.set(key, []);
      seriesMap.get(key).push([xs[i], ys[i]]);
      allPts.push([xs[i], ys[i]]);
    }
    if (!allPts.length) return '';
    const series = [...seriesMap.entries()].filter(([, arr]) => arr.length >= 1).slice(0, 6);
    const grouped = Array.isArray(groupStrs) && series.length >= 2;
    const padT = big ? (grouped ? 24 : 12) : (grouped ? 16 : 8);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of allPts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 === x0) { x0 -= 1; x1 += 1; }
    if (y1 === y0) { y0 -= 1; y1 += 1; }
    const padX = (x1 - x0) * 0.04, padY = (y1 - y0) * 0.06;
    x0 -= padX; x1 += padX; y0 -= padY; y1 += padY;
    const sx = v => padL + ((v - x0) / (x1 - x0)) * (W - padL - padR);
    const sy = v => H - padB - ((v - y0) / (y1 - y0)) * (H - padT - padB);
    let dotsSvg = '', linesSvg = '', legSvg = '';
    const r = big ? 3.1 : 2.1;
    const capPerGrp = grouped ? Math.max(24, Math.floor((big ? 280 : 120) / series.length)) : (big ? 260 : 110);
    series.forEach(([name, pts], gi) => {
      const col = grouped ? PAL[gi % PAL.length] : '#0072B2';
      const lineCol = grouped ? col : '#D55E00';
      const shown = sampleEven(pts, capPerGrp);
      dotsSvg += shown.map(([x, y]) =>
        `<circle cx="${sx(x).toFixed(1)}" cy="${sy(y).toFixed(1)}" r="${r}" fill="${col}" fill-opacity="0.6" stroke="${col}" stroke-width="0.65"/>`
      ).join('');
      const fit = olsSummary(pts);
      if (fit) {
        let gx0 = Infinity, gx1 = -Infinity;
        for (const [x] of pts) { if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; }
        const ly0 = Math.max(padT, Math.min(H - padB, sy(fit.intercept + fit.slope * gx0)));
        const ly1 = Math.max(padT, Math.min(H - padB, sy(fit.intercept + fit.slope * gx1)));
        linesSvg += `<line x1="${sx(gx0).toFixed(1)}" y1="${ly0.toFixed(1)}" x2="${sx(gx1).toFixed(1)}" y2="${ly1.toFixed(1)}" stroke="${lineCol}" stroke-width="${big ? 2.2 : 1.5}" stroke-linecap="round"/>`;
      }
    });
    if (grouped) {
      const maxLeg = big ? 5 : 3;
      const items = series.slice(0, maxLeg);
      let lx = padL + 4;
      const ly = big ? 13 : 10;
      items.forEach(([name], gi) => {
        const col = PAL[gi % PAL.length];
        const lbl = String(name).slice(0, big ? 14 : 9);
        legSvg += `<line x1="${lx}" y1="${ly - 3}" x2="${lx + 11}" y2="${ly - 3}" stroke="${col}" stroke-width="2" stroke-linecap="round"/>`
          + `<circle cx="${lx + 5.5}" cy="${ly - 3}" r="${big ? 2.6 : 2}" fill="${col}"/>`
          + `<text x="${lx + 14}" y="${ly}" font-size="${big ? 9.5 : 7.8}" font-weight="600" fill="#1e293b">${esc(lbl)}</text>`;
        lx += 18 + lbl.length * (big ? 5.8 : 4.8) + 8;
      });
    }
    let ticks = '';
    if (big) {
      for (const frac of [0, 0.5, 1]) {
        const yv = y0 + (y1 - y0) * frac, yy = sy(yv);
        ticks += `<line x1="${padL - 4}" y1="${yy.toFixed(1)}" x2="${padL}" y2="${yy.toFixed(1)}" stroke="#64748b" stroke-width="1"/>`
          + `<text x="${padL - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#475569">${esc(fmtTick(yv))}</text>`;
        const xv = x0 + (x1 - x0) * frac, xx = sx(xv);
        ticks += `<line x1="${xx.toFixed(1)}" y1="${H - padB}" x2="${xx.toFixed(1)}" y2="${H - padB + 4}" stroke="#64748b" stroke-width="1"/>`
          + `<text x="${xx.toFixed(1)}" y="${H - padB + 14}" text-anchor="middle" font-size="9.5" fill="#475569">${esc(fmtTick(xv))}</text>`;
      }
    }
    const cleanY = yLbl.replace(/\s*\([^)]*\)$/, '');
    const cleanX = xLbl.replace(/\s*\([^)]*\)$/, '');
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      ${legSvg}
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#64748b" stroke-width="1.1"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#64748b" stroke-width="1.1"/>
      ${ticks}
      ${dotsSvg}
      ${linesSvg}
      <text x="${(padL + W - padR) / 2}" y="${H - (big ? 5 : 5)}" text-anchor="middle" font-size="${big ? 10.5 : 8.5}" font-weight="${big ? 600 : 400}" fill="#334155">${esc((big ? xLbl : cleanX).slice(0, big ? 44 : 24))}</text>
      <text x="${big ? 13 : 9}" y="${(padT + H - padB) / 2}" text-anchor="middle" font-size="${big ? 10.5 : 8.2}" font-weight="${big ? 600 : 400}" fill="#334155" transform="rotate(-90 ${big ? 13 : 9} ${(padT + H - padB) / 2})">${esc((big ? yLbl : cleanY).slice(0, big ? 34 : 18))}</text>
    </svg>`;
  }

  function svgGroups(groups, yLbl, big) {
    const W = big ? 404 : 244, H = big ? 176 : 112;
    const padL = big ? 48 : 26, padR = big ? 14 : 8, padT = big ? 12 : 8, padB = big ? 32 : 22;
    const all = groups.flatMap(g => g.vals);
    if (!all.length) return '';
    let y0 = Math.min(...all), y1 = Math.max(...all);
    if (y1 === y0) { y0 -= 1; y1 += 1; }
    const padY = (y1 - y0) * 0.08; y0 -= padY; y1 += padY;
    const sy = v => H - padB - ((v - y0) / (y1 - y0)) * (H - padT - padB);
    const k = Math.min(groups.length, 6), slot = (W - padL - padR) / k;
    let body = '', ticks = '';
    if (big) {
      for (const frac of [0, 0.5, 1]) {
        const yv = y0 + (y1 - y0) * frac, yy = sy(yv);
        ticks += `<line x1="${padL - 4}" y1="${yy.toFixed(1)}" x2="${padL}" y2="${yy.toFixed(1)}" stroke="#64748b" stroke-width="1"/>`
          + `<text x="${padL - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#475569">${esc(fmtTick(yv))}</text>`;
      }
    }
    for (let i = 0; i < k; i++) {
      const g = groups[i], cx = padL + slot * (i + 0.5), col = PAL[i % PAL.length];
      const sorted = g.vals.slice().sort((a, b) => a - b);
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const med = sorted[Math.floor(sorted.length * 0.5)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const lo = sorted[Math.floor(sorted.length * 0.05)];
      const hi = sorted[Math.floor(sorted.length * 0.95)];
      const bw = Math.min(big ? 42 : 24, slot * 0.42);
      body += `<line x1="${cx.toFixed(1)}" y1="${sy(hi).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${sy(lo).toFixed(1)}" stroke="${col}" stroke-width="1.2" stroke-opacity="0.72"/>`;
      body += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${sy(q3).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, sy(q1) - sy(q3)).toFixed(1)}" fill="${col}" fill-opacity="0.18" stroke="${col}" stroke-width="1.4"/>`;
      body += `<line x1="${(cx - bw / 2).toFixed(1)}" y1="${sy(med).toFixed(1)}" x2="${(cx + bw / 2).toFixed(1)}" y2="${sy(med).toFixed(1)}" stroke="#1e293b" stroke-width="${big ? 2.2 : 1.7}"/>`;
      const pts = sampleEven(g.vals, big ? 95 : 36);
      pts.forEach((v, idx) => {
        const jx = (((idx * 7) % 9) - 4) * (bw * 0.095);
        body += `<circle cx="${(cx + jx).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="${big ? 2.7 : 2}" fill="${col}" fill-opacity="0.65" stroke="${col}" stroke-width="0.4"/>`;
      });
      const maxCh = k > 4 ? 8 : k > 3 ? 10 : 16;
      const shortNm = String(g.name).length > maxCh ? String(g.name).slice(0, maxCh - 1) + '\u2026' : String(g.name);
      const lbl = big ? (k > 4 ? shortNm : `${shortNm} (n=${g.vals.length})`) : String(g.name).slice(0, k > 3 ? 9 : 14);
      body += `<text x="${cx.toFixed(1)}" y="${H - (big ? 8 : 5)}" text-anchor="middle" font-size="${big ? 10 : 8.4}" font-weight="${big ? 600 : 400}" fill="#334155">${esc(lbl)}</text>`;
    }
    const cleanY = (yLbl || '').replace(/\s*\([^)]*\)$/, '');
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#64748b" stroke-width="1.1"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#64748b" stroke-width="1.1"/>
      ${ticks}
      ${yLbl ? `<text x="${big ? 12 : 9}" y="${(padT + H - padB) / 2}" text-anchor="middle" font-size="${big ? 10.5 : 8.2}" font-weight="${big ? 600 : 400}" fill="#334155" transform="rotate(-90 ${big ? 12 : 9} ${(padT + H - padB) / 2})">${esc((big ? yLbl : cleanY).slice(0, big ? 30 : 18))}</text>` : ''}
      ${body}
    </svg>`;
  }

  function svgPaired(aVals, bVals, aLbl, bLbl, big) {
    const W = big ? 404 : 244, H = big ? 176 : 112;
    const padL = big ? 48 : 24, padR = big ? 24 : 20, padT = big ? 12 : 8, padB = big ? 32 : 22;
    const pairs = [];
    for (let i = 0; i < Math.min(aVals.length, bVals.length); i++) {
      if (Number.isFinite(aVals[i]) && Number.isFinite(bVals[i])) pairs.push([aVals[i], bVals[i]]);
    }
    if (!pairs.length) return '';
    const all = pairs.flat();
    let y0 = Math.min(...all), y1 = Math.max(...all);
    if (y1 === y0) { y0 -= 1; y1 += 1; }
    const sy = v => H - padB - ((v - y0) / (y1 - y0)) * (H - padT - padB);
    const x1 = padL + (big ? 80 : 44), x2 = W - padR - (big ? 80 : 44);
    const shown = sampleEven(pairs, big ? 60 : 32);
    const lines = shown.map(([a, b]) =>
      `<line x1="${x1}" y1="${sy(a).toFixed(1)}" x2="${x2}" y2="${sy(b).toFixed(1)}" stroke="#64748b" stroke-opacity="0.45" stroke-width="1.1"/>`
      + `<circle cx="${x1}" cy="${sy(a).toFixed(1)}" r="${big ? 3.1 : 2.3}" fill="#0072B2"/>`
      + `<circle cx="${x2}" cy="${sy(b).toFixed(1)}" r="${big ? 3.1 : 2.3}" fill="#D55E00"/>`
    ).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#64748b" stroke-width="1.1"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#64748b" stroke-width="1.1"/>
      ${lines}
      <text x="${x1}" y="${H - (big ? 8 : 5)}" text-anchor="middle" font-size="${big ? 10 : 8.4}" font-weight="${big ? 600 : 400}" fill="#334155">${esc(aLbl.replace(/\s*\([^)]*\)$/, '').slice(0, big ? 22 : 14))}</text>
      <text x="${x2}" y="${H - (big ? 8 : 5)}" text-anchor="middle" font-size="${big ? 10 : 8.4}" font-weight="${big ? 600 : 400}" fill="#334155">${esc(bLbl.replace(/\s*\([^)]*\)$/, '').slice(0, big ? 22 : 14))}</text>
    </svg>`;
  }

  /* ---- Column profiling (field-neutral + Ratio / % auto-annotation) ---- */
  const ROLES = [
    ['outcome', 'Outcome'],
    ['ratio', 'Ratio / %'],
    ['group', 'Group'],
    ['container', 'Cluster / batch'],
    ['id', 'ID'],
  ];
  const isNumericRole = role => role === 'outcome' || role === 'ratio';

  const FACTOR_NAME_RE = /^(dose|dosage|group|grp|treatment|trt|condition|cond|arm|cohort|day|days|week|weeks|wk|time|timepoint|hour|hours|visit|session|trial|genotype|strain|supp|level|sex|gender|diet|genotype)$/i;
  const TIME_FACTOR_RE = /^(day|days|week|weeks|wk|time|timepoint|hour|hours|hr|visit|session|trial|month|months|minute|minutes)$/i;
  const base0 = (t, j) => baseTitle(t, j);
  function isNumericFactor(base, uniq, nNum) {
    if (!FACTOR_NAME_RE.test(String(base || '').trim()) || uniq.length < 2 || uniq.length > 12) return false;
    return nNum >= uniq.length * 2;
  }
  function inspectColumns(t, st) {
    if (!t || !t.cols || !t.cols.length) return [];
    const rawCols = [];
    for (let j = 0; j < t.cols.length; j++) {
      const raw = t.cols[j].cells.slice(0, t.rows);
      const euro = colUsesEuroDecimal(raw);
      const nums = raw.map(v => numVal(v, euro));
      let strs = raw.map(strVal);
      const nNum = nums.filter(Number.isFinite).length;
      if (strs.filter(Boolean).length < 2) continue;
      const nNonMissing = strs.filter(s => s && !MISSING_TOKEN_RE.test(s)).length;
      const kind = nNum >= Math.max(2, (nNonMissing || strs.filter(Boolean).length) * 0.8) ? 'number' : 'text';
      /* "NA", "ND" and "<LOD" in a text column are missing, never a group label */
      if (kind === 'text') strs = strs.map(s => (GROUP_MISSING_RE.test(s) ? '' : s));
      const nStr = strs.filter(Boolean).length;
      if (nStr < 2) continue;
      const uniq = [...new Set(strs.filter(Boolean))];
      const name = colName(t, j), unit = colUnit(t, j);
      rawCols.push({
        j, name, base: baseTitle(t, j), unit,
        defaultName: isDefaultColName(t, j),
        isRatio: kind === 'number' && isRatioCol(t, j, name, unit),
        kind, nums, strs, nNum, nStr, uniq,
        /* a few whole or simple values repeated under a factor-like title (dose 0.5, 1, 2; group 1, 2; Day 1 to 6): a factor, never a measurement */
        numFactor: kind === 'number' && isNumericFactor(base0(t, j), uniq, nNum),
      });
    }
    const textCols = rawCols.filter(c => c.kind === 'text');
    const idGuess = new Set(textCols.filter(c => isIdCol(t, c.j, c.strs)).map(c => c.j));
    const grpCand = textCols.filter(c => !idGuess.has(c.j) && c.uniq.length >= 2 && c.uniq.length <= 20);
    /* Only auto-classify a column as Cluster / batch when at least one other grouping column exists */
    /* a cluster column may have any number of clusters (30 cages): it needs one OTHER grouping column to sit inside */
    const holdGuess = new Set(textCols.filter(c => !idGuess.has(c.j) && grpCand.some(g => g.j !== c.j) && isHolderCol(t, c.j, c.strs, grpCand.filter(g => g.j !== c.j))).map(c => c.j));
    for (const c of rawCols) {
      const metaHolds = t && t.meta && t.meta.cols && t.meta.cols[c.j] && t.meta.cols[c.j].info && t.meta.cols[c.j].info.holds;
      /* Never let a copied or accidental Sex/Group/ID role turn a continuous numeric outcome column into a group,
         and recognise explicit numeric ID columns (Subject_ID, Animal_ID, Sample_ID, ID) with unique integer values */
      const isContinuousNum = c.kind === 'number' && c.uniq.length > 10;
      const isNamedIntCol = c.kind === 'number' && /(?:^|[\s_-])(id|code|subject|animal|mouse|mice|larva|fly|sample|patient|participant|cage|box|plate|well|batch|lot|litter|cluster)(?:[\s_-]?(id|code|no|num))?(?:$|[\s_-])/i.test(c.name) && c.strs.every(v => !v || /^\d+$/.test(v));
      const isNamedNumId = isNamedIntCol && c.uniq.length >= c.nStr * 0.9;
      const isNamedNumCluster = isNamedIntCol && c.uniq.length >= 2 && c.uniq.length < c.nStr * 0.9;
      const asFactor = c.numFactor && !isNamedIntCol;
      const isBinTextVals = c.kind === 'text' && c.uniq.length === 2 && c.uniq.every(v => /^(yes|no|true|false|pass|fail|passed|failed|alive|dead|present|absent|positive|negative|success|failure|event|none|0|1)$/i.test(String(v).trim()));
      const isStatusCol = c.kind === 'text' && !isBinTextVals && /(?<![a-z0-9])(status|outcome|note|notes|comment|comments|remark|fate|reason)(?![a-z0-9])/i.test(c.name);
      const autoRole = isNamedNumId
        ? 'id'
        : isNamedNumCluster
        ? 'container'
        : !isContinuousNum && (metaHolds === 'sex' || metaHolds === 'group')
        ? 'group'
        : asFactor && metaHolds !== 'measure'
        ? 'group'
        : !isContinuousNum && metaHolds === 'id'
          ? 'id'
          : c.kind === 'number'
        ? (c.isRatio ? 'ratio' : 'outcome')
        : idGuess.has(c.j) ? 'id' : isStatusCol ? 'id' : holdGuess.has(c.j) ? 'container' : 'group';
      c.autoRole = autoRole;
      c.isSex = metaHolds === 'sex' || /^(sex|gender)$/i.test(c.base) || (c.uniq.length === 2 && c.uniq.every(v => /^(f|m|female|male|females|males|♀|♂)$/i.test(v)));
      c.role = (st && st.roles && st.roles[c.j]) || autoRole;
      c.excluded = !!(st && st.excluded && st.excluded.has(c.j));
    }
    markRepeatedDesign(rawCols, st);
    return rawCols;
  }
  /* A long table where the same subject appears once under each level of a factor (R's sleep: extra, group 1/2, ID 1 to 10; Mouse_ID with Day 1 to 6): the repeated
     subject column is the row label, and that factor is measured within each subject (paired or repeated), never a set of independent groups. */
  const SUBJECT_NAME_RE = /(?<![a-z0-9])(id|subject|subj|animal|mouse|mice|patient|participant|person|rat|fly|larva|plant|individual|donor|case)(?![a-z0-9])/i;
  function markRepeatedDesign(cols, st) {
    const userSet = j => !!(st && st.roles && st.roles[j]);
    for (const c of cols) {
      if (c.excluded || !SUBJECT_NAME_RE.test(c.base) || c.uniq.length < 3 || c.uniq.length >= c.nStr || userSet(c.j) || c.kind === 'number' && !c.strs.every(v => !v || /^\d+$/.test(v))) continue;
      const nRows = Math.min(c.strs.length, ...cols.map(x => x.strs.length));
      let best = null;
      for (const f of cols) {
        if (f === c || f.excluded || f.role !== 'group' || f.uniq.length < 2 || f.uniq.length > 12) continue;
        const seen = new Set(), levelsOf = new Map();
        let rowsBoth = 0;
        for (let r = 0; r < nRows; r++) {
          const u = c.strs[r], l = f.strs[r];
          if (!u || !l) continue;
          rowsBoth++; seen.add(u + '\u0001' + l);
          if (!levelsOf.has(u)) levelsOf.set(u, new Set());
          levelsOf.get(u).add(l);
        }
        if (seen.size !== rowsBoth || !rowsBoth) continue;
        const full = [...levelsOf.values()].filter(v => v.size === f.uniq.length).length;
        if (full < Math.max(3, 0.7 * levelsOf.size)) continue;
        const timeish = TIME_FACTOR_RE.test(f.base) ? 1 : 0;
        if (!best || timeish > best.timeish || (timeish === best.timeish && f.uniq.length < best.f.uniq.length)) best = { f, timeish };
      }
      if (best) {
        c.autoRole = 'id'; c.role = 'id';
        c.repeated = { factorJ: best.f.j, levels: best.f.uniq.length };
        best.f.withinFactor = true;
        if (best.f.kind === 'number' && !userSet(best.f.j)) { best.f.autoRole = 'group'; best.f.role = 'group'; }
      }
    }
  }

  /* Smart capped preview rows (max 4 data rows total, NEVER explodes even with 10+ groups!) */
  function sampleRowIndices(t, allCols) {
    const usedRows = [];
    for (let r = 0; r < t.rows; r++) {
      if (allCols.some(c => c.strs[r])) usedRows.push(r);
    }
    if (usedRows.length <= 4) return { rows: usedRows.map(r => ({ r, gap: false })), extraGroups: null };
    const gCol = allCols.find(c => !c.excluded && c.role === 'group' && c.uniq.length >= 2);
    if (gCol) {
      const nG = gCol.uniq.length;
      const shownLvls = nG <= 4 ? gCol.uniq : gCol.uniq.slice(0, 3);
      const perGrp = nG === 2 ? 2 : 1;
      const picks = [];
      for (const lvl of shownLvls) {
        let taken = 0;
        for (const r of usedRows) {
          if (gCol.strs[r] === lvl) {
            picks.push(r);
            if (++taken >= perGrp) break;
          }
        }
      }
      picks.sort((a, b) => a - b);
      const extraGroups = nG > 4 ? { col: gCol.base, hidden: nG - 3, total: nG, names: gCol.uniq.slice(3, 7) } : null;
      return { rows: picks.map((r, i) => ({ r, gap: i > 0 && r > picks[i - 1] + 1 })), extraGroups };
    }
    const first = usedRows.slice(0, 2), last = usedRows.slice(-2);
    const out = first.map(r => ({ r, gap: false }));
    last.forEach((r, i) => out.push({ r, gap: i === 0 && r > first[first.length - 1] + 1 }));
    return { rows: out, extraGroups: null };
  }

  const TIME_COL_RE = /^(day|days|d|wk|week|weeks|hr|hour|hours|hrs|min|mins|minute|minutes|month|months|mo|yr|year|years|t|time|tp|visit|session|stage|instar|point|timepoint|trial|rep)[\s._#:-]*\d+|^\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours|min|mins|minutes|d|day|days|w|wk|wks|week|weeks|mo|month|months|y|yr|yrs|year|years)$/i;
  const isTimeNamed = c => TIME_COL_RE.test(String(c.base || '').trim()) || !!(X() && X().dateOf && X().dateOf(String(c.name || '')));
  function splitTimeCols(cols) {
    const raw = cols.map(c => String(c.base || '').trim());
    if (raw.length < 2) return { xLabel: '', ticks: raw };
    const re = /^(day|days|week|weeks|wk|hour|hours|hr|hrs|minute|minutes|min|month|months|year|years|yr|timepoint|time|t|d|w|h|visit|session|stage|instar|trial|point)\s*[-_#:]?\s*([0-9]+(?:\.[0-9]+)?)$/i;
    /* headers that start with the number: 0h, 24h, 48h; 1 wk, 2 wk */
    const reN = /^([0-9]+(?:\.[0-9]+)?)\s*(h|hr|hrs|hour|hours|min|mins|minutes|d|day|days|w|wk|wks|week|weeks|mo|month|months|y|yr|yrs|year|years)$/i;
    const NUNIT = { h: 'Hour', hr: 'Hour', hrs: 'Hour', hour: 'Hour', hours: 'Hour', min: 'Minute', mins: 'Minute', minutes: 'Minute', d: 'Day', day: 'Day', days: 'Day', w: 'Week', wk: 'Week', wks: 'Week', week: 'Week', weeks: 'Week', mo: 'Month', month: 'Month', months: 'Month', y: 'Year', yr: 'Year', yrs: 'Year', year: 'Year', years: 'Year' };
    const n0 = reN.exec(raw[0]);
    if (n0) {
      const lab = NUNIT[n0[2].toLowerCase()], tk = [];
      for (const sx of raw) { const m = reN.exec(sx); if (!m || NUNIT[m[2].toLowerCase()] !== lab) return { xLabel: '', ticks: raw }; tk.push(m[1]); }
      return { xLabel: lab, ticks: tk };
    }
    const m0 = re.exec(raw[0]);
    if (!m0) return { xLabel: '', ticks: raw };
    const p0 = m0[1].toLowerCase().replace(/s$/, ''), ticks = [];
    for (const s of raw) {
      const m = re.exec(s);
      if (!m || m[1].toLowerCase().replace(/s$/, '') !== p0) return { xLabel: '', ticks: raw };
      ticks.push(m[2]);
    }
    const NICE = { day: 'Day', week: 'Week', wk: 'Week', hour: 'Hour', hr: 'Hour', minute: 'Minute', min: 'Minute', month: 'Month', year: 'Year', yr: 'Year', timepoint: 'Timepoint', time: 'Time', t: 'Time', d: 'Day', w: 'Week', h: 'Hour', visit: 'Visit', session: 'Session', stage: 'Stage', instar: 'Instar', trial: 'Trial', point: 'Point' };
    return { xLabel: NICE[p0] || (p0[0].toUpperCase() + p0.slice(1)), ticks };
  }
  function cellMarkedOut(t, r, j) {
    if (!t || !X() || !X().mark) return false;
    const mk = X().mark(t, r, j);
    return !!(mk && (mk.kind === 'out' || mk.kind === 'died'));
  }
  function svgTimeCourse(t, cols, groupCol, big) {
    if (!cols || cols.length < 2) return '';
    const W = big ? 404 : 244, H = big ? 204 : 122;
    const nRows = t ? t.rows : Math.max(...cols.map(c => c.nums.length));
    const by = new Map();
    if (groupCol) {
      for (let r = 0; r < nRows; r++) {
        const gn = groupCol.strs[r];
        if (!gn) continue;
        if (!by.has(gn)) by.set(gn, []);
        by.get(gn).push(r);
      }
    }
    const entries = groupCol ? [...by.entries()].filter(([, rs]) => rs.length >= 1).slice(0, 6) : [[tr('All data'), Array.from({ length: nRows }, (_, r) => r)]];
    const grouped = !!groupCol && entries.length >= 2;
    const split = splitTimeCols(cols);
    const hasXTitle = !!(big && split.xLabel);
    const padL = big ? 52 : 26, padR = big ? 16 : 10, padT = grouped ? (big ? 26 : 18) : (big ? 12 : 8), padB = big ? (hasXTitle ? 42 : 30) : (split.xLabel ? 28 : 22);
    const tCrit = df => [12.71, 4.30, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.20, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.10, 2.09, 2.09][df - 1] || 1.96;
    const series = entries.map(([name, rows], gi) => {
      const pts = [];
      for (let ci = 0; ci < cols.length; ci++) {
        const col = cols[ci], vals = [];
        for (const r of rows) {
          if (cellMarkedOut(t, r, col.j)) continue;
          const v = col.nums[r];
          if (Number.isFinite(v)) vals.push(v);
        }
        if (!vals.length) continue;
        const m = vals.reduce((a, b) => a + b, 0) / vals.length;
        let half = 0;
        if (vals.length >= 2) {
          const v2 = vals.reduce((a, b) => a + (b - m) * (b - m), 0) / (vals.length - 1);
          half = tCrit(vals.length - 1) * Math.sqrt(v2 / vals.length);
        }
        pts.push({ ci, mean: m, lo: m - half, hi: m + half, n: vals.length });
      }
      return { name, colour: PAL[gi % PAL.length], pts, rows };
    }).filter(s => s.pts.length > 0);
    if (!series.length) return '';
    let yMin = Infinity, yMax = -Infinity;
    for (const s of series) for (const p of s.pts) { if (p.lo < yMin) yMin = p.lo; if (p.hi > yMax) yMax = p.hi; }
    if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) return '';
    const rawLo = yMin >= 0 && yMin < yMax * 0.45 ? 0 : yMin;
    const span0 = (yMax - rawLo) || Math.abs(yMax) || 1;
    const mag = Math.pow(10, Math.floor(Math.log10(span0 / 4)));
    const norm = (span0 / 4) / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    const y0 = Math.floor(rawLo / step) * step;
    const y1 = Math.ceil((yMax + step * 0.15) / step) * step;
    const k = cols.length;
    const sx = ci => padL + (k === 1 ? (W - padL - padR) / 2 : (ci / (k - 1)) * (W - padL - padR));
    const sy = v => H - padB - ((v - y0) / (y1 - y0)) * (H - padT - padB);
    /* Clean publication L-axes: exterior tick marks only, ZERO horizontal gridlines */
    let ticks = '';
    if (big) {
      const nSteps = Math.max(1, Math.min(8, Math.round((y1 - y0) / step)));
      for (let ti = 0; ti <= nSteps; ti++) {
        const yv = y0 + ti * step;
        if (yv > y1 + step * 0.01) break;
        const yy = sy(yv);
        ticks += `<line x1="${padL - 4}" y1="${yy.toFixed(1)}" x2="${padL}" y2="${yy.toFixed(1)}" stroke="#475569" stroke-width="1"/>`
          + `<text x="${padL - 7}" y="${(yy + 3.2).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#334155">${esc(fmtTick(yv))}</text>`;
      }
    }
    let body = '';
    /* faint individual tracks when unsplit and big */
    if (!grouped && big) {
      const sampleRows = sampleEven(series[0].rows, 40);
      for (const r of sampleRows) {
        let d = '', first = true;
        for (let ci = 0; ci < k; ci++) {
          if (cellMarkedOut(t, r, cols[ci].j)) { first = true; continue; }
          const v = cols[ci].nums[r];
          if (!Number.isFinite(v)) { first = true; continue; }
          d += `${first ? 'M' : 'L'}${sx(ci).toFixed(1)} ${sy(v).toFixed(1)}`;
          first = false;
        }
        if (d) body += `<path d="${d}" fill="none" stroke="#94a3b8" stroke-opacity="0.28" stroke-width="0.9"/>`;
      }
    }
    const dodge = grouped ? (big ? 2.6 : 1.4) : 0;
    series.forEach((s, gi) => {
      const dx = (gi - (series.length - 1) / 2) * dodge;
      const cap = big ? 3.2 : 1.8;
      for (const p of s.pts) {
        if (p.hi <= p.lo) continue;
        const px = sx(p.ci) + dx, yL = sy(p.lo), yH = sy(p.hi);
        body += `<line x1="${px.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${px.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${s.colour}" stroke-width="${big ? 1.4 : 1}" stroke-opacity="0.85"/>`
          + `<line x1="${(px - cap).toFixed(1)}" y1="${yH.toFixed(1)}" x2="${(px + cap).toFixed(1)}" y2="${yH.toFixed(1)}" stroke="${s.colour}" stroke-width="${big ? 1.2 : 0.9}"/>`
          + `<line x1="${(px - cap).toFixed(1)}" y1="${yL.toFixed(1)}" x2="${(px + cap).toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${s.colour}" stroke-width="${big ? 1.2 : 0.9}"/>`;
      }
      if (s.pts.length >= 2) {
        const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${(sx(p.ci) + dx).toFixed(1)} ${sy(p.mean).toFixed(1)}`).join('');
        body += `<path d="${d}" fill="none" stroke="${s.colour}" stroke-width="${big ? 2.2 : 1.6}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      for (const p of s.pts) {
        body += `<circle cx="${(sx(p.ci) + dx).toFixed(1)}" cy="${sy(p.mean).toFixed(1)}" r="${big ? 3.2 : 2.1}" fill="${s.colour}" stroke="#fff" stroke-width="0.7"/>`;
      }
    });
    const stepLbl = k > (big ? 10 : 8) ? Math.ceil(k / (big ? 9 : 6)) : 1;
    let xLabs = '';
    for (let ci = 0; ci < k; ci++) {
      const xx = sx(ci);
      if (big) xLabs += `<line x1="${xx.toFixed(1)}" y1="${H - padB}" x2="${xx.toFixed(1)}" y2="${H - padB + 4}" stroke="#475569" stroke-width="1"/>`;
      if (ci % stepLbl !== 0 && ci !== k - 1) continue;
      const lbl = String(split.ticks[ci] || cols[ci].base).slice(0, big ? 10 : 7);
      xLabs += `<text x="${xx.toFixed(1)}" y="${H - padB + (big ? 15 : 11)}" text-anchor="middle" font-size="${big ? 9.8 : 8}" fill="#334155">${esc(lbl)}</text>`;
    }
    if (split.xLabel) {
      xLabs += `<text x="${(padL + W - padR) / 2}" y="${H - (big ? 5 : 4)}" text-anchor="middle" font-size="${big ? 10.5 : 8.2}" font-weight="600" fill="#1e293b">${esc(split.xLabel)}</text>`;
    }
    let legend = '';
    if (grouped) {
      let lx = padL;
      const ly = big ? 14 : 10;
      for (const s of series) {
        const nm = s.name.slice(0, big ? 14 : 10);
        legend += `<line x1="${lx}" y1="${ly - 3}" x2="${lx + (big ? 14 : 9)}" y2="${ly - 3}" stroke="${s.colour}" stroke-width="2"/>`
          + `<circle cx="${lx + (big ? 7 : 4.5)}" cy="${ly - 3}" r="${big ? 2.8 : 2}" fill="${s.colour}"/>`
          + `<text x="${lx + (big ? 18 : 12)}" y="${ly}" font-size="${big ? 9.5 : 7.8}" font-weight="600" fill="#1e293b">${esc(nm)}</text>`;
        lx += (big ? 28 : 18) + nm.length * (big ? 6 : 4.6);
      }
    }
    const units = [...new Set(cols.map(c => c.unit).filter(Boolean))];
    const yUnit = units.length === 1 ? units[0] : '';
    const yWord = (() => {
      for (const c of cols) {
        const m = t && t.meta && t.meta.cols && t.meta.cols[c.j] && t.meta.cols[c.j].info && t.meta.cols[c.j].info.measured;
        if (m && String(m).trim()) return String(m).trim();
      }
      if (/^(pg|ng|µg|ug|mg|g|kg)$/i.test(yUnit)) return tr('Mass');
      return '';
    })();
    const yLbl = yWord ? (yUnit ? `${yWord} (${yUnit})` : yWord) : (yUnit ? `(${yUnit})` : '');
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#475569" stroke-width="1.2"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#475569" stroke-width="1.2"/>
      ${ticks}${body}${xLabs}${legend}
      ${big && yLbl ? `<text x="14" y="${(padT + H - padB) / 2}" text-anchor="middle" font-size="10.2" font-weight="600" fill="#1e293b" transform="rotate(-90 14 ${(padT + H - padB) / 2})">${esc(yLbl)}</text>` : ''}
    </svg>`;
  }

  const BUCKETS = [
    ['suggested', 'Suggested'],
    ['repeated', 'Over time'],
    ['two', '2 groups'],
    ['three', '3+ groups'],
    ['twofactor', '2 factors'],
    ['assoc', 'Association'],
    ['paired', 'Paired'],
    ['desc', 'Summary & heatmap'],
    ['all', 'All'],
  ];

  function detectCandidates(t, st) {
    const allCols = inspectColumns(t, st);
    const active = allCols.filter(c => !c.excluded);
    const numCols = active.filter(c => isNumericRole(c.role) && c.nNum >= 2);
    const TREAT_RE = /(?<![a-z0-9])(group|treat|treatment|diet|dose|condition|arm|drug|interv|strain|genotype|supp)(?![a-z0-9])/i;
    const grpScore = c => TREAT_RE.test(c.name) ? 3 : c.isSex ? 2 : 1;
    /* a Yes/No outcome (Survived, Responder) is counted with Fisher or chi-square below, never the group of a mean comparison */
    const OUTCOME_NAME_RE = /(?<![a-z0-9])(outcome|status|surviv\w*|alive|dead|died|death|event|response|responder|success|fail\w*|pass\w*|result|positive|infected|relapse|recurrence|cure|remission)(?![a-z0-9])/i;
    const isBinOutcomeText = c => c.kind === 'text' && c.uniq.length === 2 && !c.isSex && OUTCOME_NAME_RE.test(c.name) && c.uniq.every(v => /^(yes|no|true|false|pass|fail|passed|failed|alive|dead|present|absent|positive|negative|success|failure|event|none|0|1)$/i.test(String(v).trim()));
    const groupCols = active.filter(c => c.role === 'group' && c.uniq.length >= 2 && c.uniq.length <= 20 && !isBinOutcomeText(c))
      .sort((a, b) => grpScore(b) - grpScore(a));
    const holderCol = active.find(c => c.role === 'container') || null;
    const repCol = active.find(c => c.role === 'id' && c.repeated) || null;
    const idCol = repCol || active.find(c => c.role === 'id') || null;
    const withinCol = repCol ? (active.find(c => c.j === repCol.repeated.factorJ) || null) : null;
    /* groups of independent units: the factor measured within each subject is not one of them */
    const betweenCols = groupCols.filter(g => !(withinCol && g.j === withinCol.j));
    /* subjects measured more than once: a plain group comparison would count every repeat as a subject, so the repeated-measures cards stand in */
    const compareCols = repCol ? [] : betweenCols;
    const sharedHousing = !!holderCol && !!st && (st.housing === 'shared' || st.housing === null);
    const cands = [];

    const holderNote = holderCol ? tr('Cluster: {col} ({n})', { col: holderCol.base, n: holderCol.uniq.length }) : '';
    const extraAmber = [idCol ? idCol.j : -1, holderCol ? holderCol.j : -1].filter(j => j >= 0);

    /* 0. Multi-timepoint / repeated-measures growth curve across ALL timepoints (only when 3+ time-named columns OR explicitly paired same-unit columns, NEVER mixed-unit unrelated measurements like mass + ratio %) */
    if (numCols.length >= 3) {
      const timeNamed = numCols.filter(isTimeNamed);
      const uniqueUnits = [...new Set(numCols.map(c => String(c.unit || '').trim().toLowerCase()))];
      const mixedRoles = numCols.some(c => c.role === 'ratio') && numCols.some(c => c.role === 'outcome');
      const explicitPaired = !!(t && t.meta && t.meta.labels && t.meta.labels.sheet && (t.meta.labels.sheet.paired === true || t.meta.labels.sheet.timeCourse));
      const sameUnitRepeated = !mixedRoles && uniqueUnits.length === 1 && (explicitPaired || !!splitTimeCols(numCols).xLabel);
      const tcPool = timeNamed.length >= 3 ? timeNamed : (sameUnitRepeated ? numCols : []);
      if (tcPool.length >= 3) {
      const tcExcluded = (st && st.tcExcluded) ? st.tcExcluded : new Set();
      const tcActive = tcPool.filter(c => !tcExcluded.has(c.j));
      const chosenTc = tcActive.length >= 2 ? tcActive : tcPool;
      const splitCol = (() => {
        if (!betweenCols.length) return null;
        if (st && st.splitGroup === 'none') return null;
        if (st && typeof st.splitGroup === 'number') return betweenCols.find(g => g.j === st.splitGroup) || null;
        return betweenCols[0];
      })();
      const tcGroupStats = (() => {
        const nR = t ? t.rows : Math.max(...chosenTc.map(c => c.nums.length));
        const groups = splitCol
          ? [...new Set(splitCol.strs.filter(Boolean))].slice(0, 6).map((nm, gi) => ({
              name: nm, colour: PAL[gi % PAL.length],
              rows: Array.from({ length: nR }, (_, r) => r).filter(r => splitCol.strs[r] === nm),
            }))
          : [{ name: tr('All data'), colour: PAL[0], rows: Array.from({ length: nR }, (_, r) => r) }];
        const firstC = chosenTc[0], lastC = chosenTc[chosenTc.length - 1];
        const meanOf = (rows, col) => {
          const vs = rows.filter(r => !cellMarkedOut(t, r, col.j)).map(r => col.nums[r]).filter(Number.isFinite);
          return vs.length ? { n: vs.length, mean: vs.reduce((a, b) => a + b, 0) / vs.length } : null;
        };
        return groups.map(g => {
          const a = meanOf(g.rows, firstC), b = meanOf(g.rows, lastC);
          return a && b ? { name: g.name, colour: g.colour, nStart: a.n, nEnd: b.n, mStart: a.mean, mEnd: b.mean, firstLbl: firstC.base, lastLbl: lastC.base } : null;
        }).filter(Boolean);
      })();
      const tcTitle = splitCol
        ? tr('Over time: {a} to {b} by {g}', { a: chosenTc[0].base, b: chosenTc[chosenTc.length - 1].base, g: splitCol.base })
        : tr('Over time: {a} to {b} ({k} points)', { a: chosenTc[0].base, b: chosenTc[chosenTc.length - 1].base, k: chosenTc.length });
      const tcStmt = splitCol
        ? tr('Track all {k} timepoints ({a} to {b}) and compare {g} curves over time (repeated measures + per-timepoint comparison).', { k: chosenTc.length, a: chosenTc[0].base, b: chosenTc[chosenTc.length - 1].base, g: splitCol.base })
        : tr('Track all {k} repeated columns ({a} to {b}) on the same subjects (repeated-measures ANOVA).', { k: chosenTc.length, a: chosenTc[0].base, b: chosenTc[chosenTc.length - 1].base });
      cands.push({
        key: 'timecourse:all',
        isTimeCourse: true,
        tcPool,
        tcActive: chosenTc,
        splitCol,
        tcGroupStats,
        bucket: 'repeated',
        outcomeJ: chosenTc[0].j,
        involvedCols: splitCol ? [...chosenTc.map(c => c.j), splitCol.j] : chosenTc.map(c => c.j),
        title: tcTitle,
        tag: tr('{k} timepoints', { k: chosenTc.length }),
        statement: tcStmt,
        holderNote,
        needsChecks: true,
        svgMini: () => svgTimeCourse(t, chosenTc, splitCol, false),
        svgBig: () => svgTimeCourse(t, chosenTc, splitCol, true),
        hl: { y: chosenTc.map(c => c.j), g: splitCol ? [splitCol.j] : [], x: extraAmber },
        action: {
          layout: 'wide',
          cols: chosenTc.map(c => c.j),
          test: 'rmanova',
          paired: true,
          splitGroup: splitCol ? splitCol.j : -1,
          timeCourse: true,
          guidedCols: chosenTc.map(c => c.j),
        },
        priority: timeNamed.length >= 3 ? 13 : 7.5,
      });
      }
    }

    const groupStats = (gCol, yCol) => {
      const m = new Map();
      for (let r = 0; r < t.rows; r++) {
        const g = gCol.strs[r], y = yCol.nums[r];
        if (!g || !Number.isFinite(y)) continue;
        if (!m.has(g)) m.set(g, []);
        m.get(g).push(y);
      }
      return [...m.entries()].map(([name, vals]) => ({ name, vals })).filter(x => x.vals.length >= 1);
    };

    /* 1. Two factors on each numeric outcome */
    if (compareCols.length >= 2 && numCols.length >= 1) {
      const f1 = compareCols[0], f2 = compareCols[1];
      for (const yCol of numCols.slice(0, 6)) {
        const combos = new Map();
        for (let r = 0; r < t.rows; r++) {
          const a = f1.strs[r], b = f2.strs[r], y = yCol.nums[r];
          if (!a || !b || !Number.isFinite(y)) continue;
          const key = a + ' / ' + b;
          if (!combos.has(key)) combos.set(key, []);
          combos.get(key).push(y);
        }
        const grpList = [...combos.entries()].map(([name, vals]) => ({ name, vals }));
        if (grpList.length >= 4 && grpList.length <= 8) {
          cands.push({
            key: `tf:${f1.j}:${f2.j}:${yCol.j}`,
            bucket: 'twofactor',
            outcomeJ: yCol.j,
            involvedCols: [yCol.j, f1.j, f2.j],
            title: tr('{y} by {a} & {b}', { y: yCol.name, a: f1.base, b: f2.base }),
            tag: tr('2 factors'),
            statement: tr('Compare {y} across {k} subgroups of {a} and {b} (two-way ANOVA, n = {n}).', { y: yCol.name, k: grpList.length, a: f1.base, b: f2.base, n: yCol.nNum }),
            holderNote,
            needsChecks: true,
            svgMini: () => svgGroups(grpList, yCol.name, false),
            svgBig: () => svgGroups(grpList, yCol.name, true),
            hl: { y: [yCol.j], g: [f1.j, f2.j], x: extraAmber },
            action: { layout: 'long', group: f1.j, group2: f2.j, groups: [f1.j, f2.j], measure: yCol.j, test: 'twoway', paired: false, guidedCols: [yCol.j] },
            priority: 11,
          });
        }
      }
    }

    const isBinary01 = col => {
      const vs = col.nums.filter(Number.isFinite);
      if (vs.length < 4) return false;
      const u = new Set(vs);
      return u.size === 2 && u.has(0) && u.has(1);
    };
    const isBinaryText = col => col.role !== 'id' && !isNumericRole(col.role) && col.uniq.length === 2 && col.uniq.every(v => /^(yes|no|true|false|pass|fail|passed|failed|alive|dead|present|absent|positive|negative|success|failure|event|none|0|1)$/i.test(String(v).trim()));
    const binaryCols = [
      ...numCols.filter(isBinary01),
      ...active.filter(isBinaryText),
    ];

    /* 2. Single grouping column vs EVERY included numeric outcome (skip 0/1 binary outcomes; those route to Fisher / Chi-square below) */
    for (const yCol of numCols.filter(c => !isBinary01(c)).slice(0, 8)) {
      for (const gCol of compareCols.slice(0, 4)) {
        const grps = groupStats(gCol, yCol);
        if (grps.length < 2) continue;
        const isTwo = grps.length === 2;
        /* rows that share a cage, litter or plate are read as nested (the cluster column is handed on), not as separate subjects */
        const nested = sharedHousing && holderCol.j !== gCol.j && holderCol.j !== yCol.j;
        const testLabel = nested ? (isTwo ? tr('Nested t-test') : tr('Nested ANOVA')) : (isTwo ? tr("Welch's t-test") : tr("Welch's ANOVA"));
        cands.push({
          key: `grp:${gCol.j}:${yCol.j}`,
          bucket: isTwo ? 'two' : 'three',
          outcomeJ: yCol.j,
          involvedCols: [yCol.j, gCol.j],
          title: tr('{y} by {g}', { y: yCol.name, g: gCol.base }),
          tag: isTwo ? tr('2 groups') : tr('{k} groups', { k: grps.length }),
          statement: tr('Compare {list} using {t}.', {
            list: grps.slice(0, 4).map(x => `${x.name} (n=${x.vals.length})`).join(' vs ') + (grps.length > 4 ? ` (+${grps.length - 4} more)` : ''),
            t: testLabel,
          }),
          holderNote,
          needsChecks: true,
          svgMini: () => svgGroups(grps, yCol.name, false),
          svgBig: () => svgGroups(grps, yCol.name, true),
          hl: { y: [yCol.j], g: [gCol.j], x: extraAmber },
          action: Object.assign({ layout: 'long', group: gCol.j, measure: yCol.j, test: nested ? (isTwo ? 'nestedt' : 'nestedanova') : (isTwo ? 'welch' : 'welchanova'), paired: false, guidedCols: [yCol.j] }, nested ? { holder: holderCol.j } : null),
          priority: isTwo ? 9 : 10,
        });
      }
    }

    /* 2b. Binary / proportion outcomes (Yes/No or 0/1) vs grouping column -> Fisher's exact (2x2) or Chi-square (RxC) */
    for (const bCol of binaryCols.slice(0, 4)) {
      for (const gCol of groupCols.filter(g => g.j !== bCol.j && !isBinaryText(g)).slice(0, 3)) {
        const gVals = gCol.uniq;
        if (gVals.length < 2 || gVals.length > 8) continue;
        const is2x2 = gVals.length === 2;
        const testId = is2x2 ? 'fisher' : 'chisq';
        const testLabel = is2x2 ? tr("Fisher's exact test") : tr('Chi-square test');
        const grps = gVals.map(gn => {
          const rowsG = [];
          for (let r = 0; r < t.rows; r++) {
            if (gCol.strs[r] !== gn) continue;
            const raw = bCol.strs[r];
            if (raw !== '') rowsG.push(raw);
          }
          return { name: gn, vals: rowsG.map(v => (/^(1|yes|true|pass|passed|alive|present|positive|success|event)$/i.test(v) ? 1 : 0)) };
        }).filter(x => x.vals.length >= 1);
        if (grps.length < 2) continue;
        cands.push({
          key: `bin:${gCol.j}:${bCol.j}`,
          bucket: is2x2 ? 'two' : 'three',
          outcomeJ: bCol.j,
          involvedCols: [bCol.j, gCol.j],
          title: tr('{y} by {g} (counts / proportions)', { y: bCol.name, g: gCol.base }),
          tag: is2x2 ? tr('2x2 proportions') : tr('Proportions'),
          statement: tr('Compare proportions of {y} across {g} using {t}.', { y: bCol.name, g: gCol.base, t: testLabel }),
          holderNote,
          needsChecks: true,
          svgMini: () => svgGroups(grps, bCol.name, false),
          svgBig: () => svgGroups(grps, bCol.name, true),
          hl: { y: [bCol.j], g: [gCol.j], x: extraAmber },
          action: { layout: 'long', group: gCol.j, measure: bCol.j, test: testId, paired: false, guidedCols: [bCol.j] },
          priority: 11.5,
        });
      }
    }

    /* 2c. Long table, the same subject under every level of one factor (sleep: ID repeated over group 1/2; Mouse_ID over Day 1 to 6):
       two levels are a paired t-test, three or more a repeated-measures ANOVA (a mixed ANOVA when a second factor splits the subjects) */
    if (repCol && withinCol) {
      const lvls = withinCol.uniq.slice();
      const numLvl = lvls.every(v => Number.isFinite(Number(v)));
      if (numLvl) lvls.sort((a, b) => Number(a) - Number(b));
      const subjectsOf = c => { const m = new Map(); for (let r = 0; r < t.rows; r++) { const u = repCol.strs[r], l = withinCol.strs[r], v = c.nums[r]; if (!u || !l || !Number.isFinite(v)) continue; if (!m.has(u)) m.set(u, new Map()); m.get(u).set(l, v); } return m; };
      const between = betweenCols.find(g => {
        if (g.j === repCol.j || g.j === withinCol.j) return false;
        const by = new Map();
        for (let r = 0; r < t.rows; r++) { const u = repCol.strs[r], v = g.strs[r]; if (!u || !v) continue; if (by.has(u) && by.get(u) !== v) return false; by.set(u, v); }
        return by.size >= 3 && g.uniq.length >= 2 && g.uniq.length <= 6;
      }) || null;
      for (const yCol of numCols.filter(c => !isBinary01(c) && c.j !== withinCol.j).slice(0, 4)) {
        const subj = subjectsOf(yCol);
        const complete = [...subj.values()].filter(m => lvls.every(l => m.has(l)));
        if (complete.length < 3) continue;
        if (lvls.length === 2) {
          const a = complete.map(m => m.get(lvls[0])), b = complete.map(m => m.get(lvls[1]));
          cands.push({
            key: `lpair:${withinCol.j}:${repCol.j}:${yCol.j}`,
            bucket: 'paired',
            longRepeated: true,
            outcomeJ: yCol.j,
            involvedCols: [yCol.j, withinCol.j, repCol.j],
            title: tr('{y} by {g} (paired)', { y: yCol.name, g: withinCol.base }),
            tag: tr('Paired'),
            goalSub: tr('Compare {y} between {a} and {b} for the same {k} subjects?', { y: yCol.base, a: lvls[0], b: lvls[1], k: complete.length }),
            statement: tr('Compare {y} between {a} and {b} measured on the same {n} subjects (paired t-test).', { y: yCol.name, a: lvls[0], b: lvls[1], n: complete.length }),
            holderNote,
            needsChecks: true,
            svgMini: () => svgPaired(a, b, lvls[0], lvls[1], false),
            svgBig: () => svgPaired(a, b, lvls[0], lvls[1], true),
            hl: { y: [yCol.j], g: [withinCol.j], x: [repCol.j] },
            action: { layout: 'long', group: withinCol.j, id: repCol.j, measure: yCol.j, test: 'pairedt', paired: true, guidedCols: [yCol.j] },
            priority: 13,
          });
        } else {
          const grps = lvls.map(l => ({ name: l, vals: complete.map(m => m.get(l)) }));
          const mixed = !!between;
          cands.push({
            key: `lrm:${withinCol.j}:${repCol.j}:${yCol.j}`,
            bucket: 'repeated',
            longRepeated: true,
            tcPool: [],
            tcActive: [yCol],
            outcomeJ: yCol.j,
            involvedCols: between ? [yCol.j, withinCol.j, repCol.j, between.j] : [yCol.j, withinCol.j, repCol.j],
            title: tr('{y} over {g}', { y: yCol.name, g: withinCol.base }),
            tag: tr('{k} timepoints', { k: lvls.length }),
            goalSub: tr('How does {y} change across {g} {a} to {b}?', { y: yCol.base, g: withinCol.base, a: lvls[0], b: lvls[lvls.length - 1] }),
            statement: mixed
              ? tr('Follow the same {k} subjects across {n} levels of {g} and compare {b} groups (mixed ANOVA).', { k: complete.length, n: lvls.length, g: withinCol.base, b: between.base })
              : tr('Follow the same {k} subjects across {n} levels of {g} (repeated-measures ANOVA).', { k: complete.length, n: lvls.length, g: withinCol.base }),
            holderNote,
            needsChecks: true,
            svgMini: () => svgGroups(grps, yCol.name, false),
            svgBig: () => svgGroups(grps, yCol.name, true),
            hl: { y: [yCol.j], g: between ? [withinCol.j, between.j] : [withinCol.j], x: [repCol.j] },
            action: mixed
              ? { layout: 'long', group: between.j, date: withinCol.j, id: repCol.j, measure: yCol.j, test: 'mixedanova', paired: true, guidedCols: [yCol.j] }
              : { layout: 'long', group: withinCol.j, id: repCol.j, measure: yCol.j, test: 'rmanova', paired: true, guidedCols: [yCol.j] },
            priority: 13,
          });
        }
      }
    }

    /* 3. Visual Heatmap & Summary overview (always prominent and visual!) */
    if (numCols.length >= 1) {
      const gMain = groupCols[0] || null;
      const isMatrix = numCols.length >= 2 || (gMain && numCols.length >= 1);
      cands.push({
        key: 'desc:summary',
        bucket: 'desc',
        outcomeJ: -1,
        involvedCols: numCols.map(c => c.j),
        title: gMain ? tr('Overview heatmap & summary by {g}', { g: gMain.base }) : tr('Overview heatmap & summary ({k} columns)', { k: numCols.length }),
        tag: tr('Heatmap & summary'),
        statement: tr('Visual overview and publication summary table (n, mean, SD, median, IQR, range) across {k} included columns.', { k: numCols.length }),
        holderNote: '',
        needsChecks: false,
        isSummary: true,
        svgMini: () => isMatrix ? svgHeatmap(t, numCols, gMain, false, false) : svgGroups([{ name: numCols[0].base, vals: numCols[0].nums.filter(Number.isFinite) }], numCols[0].name, false),
        svgBig: () => isMatrix ? svgHeatmap(t, numCols, gMain, true, false) : svgGroups([{ name: numCols[0].base, vals: numCols[0].nums.filter(Number.isFinite) }], numCols[0].name, true),
        hl: { y: numCols.map(c => c.j), g: groupCols.map(c => c.j), x: extraAmber },
        action: { test: 'desc:summary', guidedCols: numCols.map(c => c.j) },
        priority: 8.5,
      });
    }

    /* 4. Association & Paired across numeric outcome pairs (supports X/Y swap & split by group!) */
    if (numCols.length >= 2) {
      const pairs = [];
      for (let a = 0; a < Math.min(numCols.length, 5); a++) {
        for (let b = a + 1; b < Math.min(numCols.length, 5); b++) pairs.push([numCols[a], numCols[b]]);
      }
      const splitCol = (() => {
        if (!betweenCols.length) return null;
        if (st && st.splitGroup === 'none') return null;
        if (st && typeof st.splitGroup === 'number') return betweenCols.find(g => g.j === st.splitGroup) || null;
        return betweenCols[0];
      })();
      const chosenAssocTest = (st && st.assocTest === 'pearson') ? 'pearson' : 'regression';
      for (const [colA, colB] of pairs.slice(0, 10)) {
        const pairKey = `${colA.j}:${colB.j}`;
        const swapped = !!(st && st.swappedPairs && st.swappedPairs.has(pairKey));
        const xCol = swapped ? colB : colA;
        const yCol = swapped ? colA : colB;
        const pairedN = xCol.nums.filter((v, i) => Number.isFinite(v) && Number.isFinite(yCol.nums[i])).length;
        if (pairedN < 4) continue;
        const groupStatsList = (() => {
          if (!splitCol) {
            const pts = [];
            for (let i = 0; i < Math.min(xCol.nums.length, yCol.nums.length); i++) {
              if (Number.isFinite(xCol.nums[i]) && Number.isFinite(yCol.nums[i])) pts.push([xCol.nums[i], yCol.nums[i]]);
            }
            const f = olsSummary(pts);
            return f ? [{ name: tr('All data'), colour: '#0072B2', ...f }] : [];
          }
          const by = new Map();
          for (let i = 0; i < Math.min(xCol.nums.length, yCol.nums.length); i++) {
            const g = splitCol.strs[i];
            if (!g || !Number.isFinite(xCol.nums[i]) || !Number.isFinite(yCol.nums[i])) continue;
            if (!by.has(g)) by.set(g, []);
            by.get(g).push([xCol.nums[i], yCol.nums[i]]);
          }
          return [...by.entries()].slice(0, 6).map(([name, pts], gi) => {
            const f = olsSummary(pts);
            return f ? { name, colour: PAL[gi % PAL.length], ...f } : null;
          }).filter(Boolean);
        })();
        const stmt = splitCol
          ? tr('Fit trend lines for {y} (Y) against {x} (X), split by {g} (n = {n}).', { y: yCol.name, x: xCol.name, g: splitCol.base, n: pairedN })
          : tr('Fit a trend line and correlation for {y} (Y) against {x} (X) (n = {n}).', { y: yCol.name, x: xCol.name, n: pairedN });
        cands.push({
          key: `assoc:${pairKey}`,
          pairKey,
          isAssoc: true,
          xCol,
          yCol,
          splitCol,
          groupStatsList,
          bucket: 'assoc',
          outcomeJ: yCol.j,
          involvedCols: splitCol ? [xCol.j, yCol.j, splitCol.j] : [xCol.j, yCol.j],
          title: tr('{y} vs {x}', { y: yCol.base, x: xCol.base }),
          tag: splitCol ? tr('Trend by {g}', { g: splitCol.base }) : tr('Association'),
          statement: stmt,
          holderNote,
          needsChecks: true,
          svgMini: () => svgScatter(xCol.nums, yCol.nums, xCol.name, yCol.name, false, splitCol ? splitCol.strs : null),
          svgBig: () => svgScatter(xCol.nums, yCol.nums, xCol.name, yCol.name, true, splitCol ? splitCol.strs : null),
          hl: { y: [yCol.j], g: splitCol ? [splitCol.j] : [], x: [xCol.j, ...extraAmber] },
          action: {
            layout: 'wide',
            cols: [xCol.j, yCol.j],
            test: chosenAssocTest,
            paired: true,
            splitGroup: splitCol ? splitCol.j : -1,
            showLine: true,
            showBand: true,
            guidedCols: [xCol.j, yCol.j],
          },
          priority: betweenCols.length === 0 ? 10 : (betweenCols.length === 1 && numCols.length === 2 ? 10 : 6),
        });
        const PAIRED_NAME_RE = /(?<![a-z0-9])(before|after|pre|post|baseline|follow-?up|initial|final|start|end|t0|t1|day\s*0|day\s*1|week\s*0)(?![a-z0-9])/i;
        const looksPaired = PAIRED_NAME_RE.test(colA.base) && PAIRED_NAME_RE.test(colB.base);
        cands.push({
          key: `pair:${colA.j}:${colB.j}`,
          bucket: 'paired',
          outcomeJ: colB.j,
          involvedCols: [colA.j, colB.j],
          title: tr('{a} vs {b} (paired)', { a: colA.base, b: colB.base }),
          tag: tr('Paired'),
          statement: tr('Compare {a} and {b} measured on the same {n} rows (paired t-test).', { n: pairedN, a: colA.name, b: colB.name }),
          holderNote,
          needsChecks: true,
          svgMini: () => svgPaired(colA.nums, colB.nums, colA.name, colB.name, false),
          svgBig: () => svgPaired(colA.nums, colB.nums, colA.name, colB.name, true),
          hl: { y: [colA.j, colB.j], g: [], x: extraAmber },
          action: { layout: 'wide', cols: [colA.j, colB.j], test: 'pairedt', paired: true, guidedCols: [colA.j, colB.j] },
          priority: looksPaired ? 12.5 : (groupCols.length === 0 ? 9 : 2),
        });
      }
    }

    /* 5. Wide independent columns (when no grouping column exists) */
    if (groupCols.length === 0 && numCols.length >= 2) {
      const grps = numCols.slice(0, 6).map(c => ({ name: c.base, vals: c.nums.filter(Number.isFinite) }));
      const isTwo = grps.length === 2;
      const unequalN = new Set(grps.map(g => g.vals.length)).size > 1;
      const WIDE_GRP_RE = /(?<![a-z0-9])(control|ctrl|untreated|vehicle|placebo|sham|wild[- ]?type|wt|mutant|ko|treated|treatment|drug|low|medium|high|group|arm)(?![a-z0-9])/i;
      const looksLikeWideGroups = unequalN || numCols.slice(0, 6).some(c => WIDE_GRP_RE.test(c.base)) || (grps.length >= 3 && new Set(numCols.slice(0, 6).map(c => String(c.unit || '').trim().toLowerCase())).size === 1 && !!numCols[0].unit);
      cands.push({
        key: 'wide:ind',
        bucket: isTwo ? 'two' : 'three',
        outcomeJ: numCols[0].j,
        involvedCols: numCols.slice(0, 6).map(c => c.j),
        title: tr('Compare {k} columns as groups', { k: grps.length }),
        tag: tr('{k} columns', { k: grps.length }),
        statement: tr('Treat each numeric column as its own independent group ({t}).', {
          t: isTwo ? tr("Welch's t-test") : tr("Welch's ANOVA"),
        }),
        holderNote,
        needsChecks: true,
        svgMini: () => svgGroups(grps, '', false),
        svgBig: () => svgGroups(grps, '', true),
        hl: { y: numCols.slice(0, 6).map(c => c.j), g: [], x: extraAmber },
        action: { layout: 'wide', cols: numCols.slice(0, 6).map(c => c.j), test: isTwo ? 'welch' : 'welchanova', paired: false, guidedCols: numCols.slice(0, 6).map(c => c.j) },
        priority: looksLikeWideGroups ? 11.5 : 8,
      });
    }

    cands.sort((a, b) => (b.priority || 5) - (a.priority || 5));
    return { allCols, numCols, groupCols, holderCol, cands };
  }

  /* ---- Live Excel-style highlighting inside BOTH the modal preview table AND the main sheet ---- */
  function clearHighlight() {
    if (!doc) return;
    doc.querySelectorAll('.id-hl-y, .id-hl-g, .id-hl-x, .id-hl-excl').forEach(n => n.classList.remove('id-hl-y', 'id-hl-g', 'id-hl-x', 'id-hl-excl'));
  }
  function applyHighlight(cand, st) {
    clearHighlight();
    if (!doc) return;
    const mark = (cols, cls) => {
      for (const j of cols || []) {
        doc.querySelectorAll(`[data-idcol="${j}"], #data .gh[data-c="${j}"], #data .gc[data-c="${j}"]`).forEach(n => n.classList.add(cls));
      }
    };
    if (st && st.excluded) mark([...st.excluded], 'id-hl-excl');
    if (!cand || !cand.hl) return;
    mark(cand.hl.x, 'id-hl-x');
    mark(cand.hl.g, 'id-hl-g');
    mark(cand.hl.y, 'id-hl-y');
  }

  function persistAnswers(t, st, allCols, holderCol) {
    const p = P() && P().project ? P().project() : null;
    if (p && p.plan && p.plan.answers) {
      if (st.housing === 'shared') p.plan.answers.share = 'yes';
      else if (st.housing === 'alone' && p.plan.answers.share === 'yes') delete p.plan.answers.share;
      if (st.assigned) p.plan.answers.studyType = st.assigned;
      P().save();
    }
    if (t) {
      if (X() && X().ensure) X().ensure(t);
      for (const c of allCols || []) {
        if (c.role === 'ratio' && t.meta && t.meta.cols && t.meta.cols[c.j]) {
          t.meta.cols[c.j].info = Object.assign({}, t.meta.cols[c.j].info, { holds: 'measure', sort: 'ratio' });
        }
      }
      t.meta.labels = t.meta.labels || { cols: [], sheet: {} };
      t.meta.labels.sheet = t.meta.labels.sheet || {};
      if (st.housing) t.meta.labels.sheet.together = st.housing === 'shared';
      if (st.assigned) t.meta.labels.sheet.differs = st.assigned === 'treatment';
      if (holderCol) {
        while (t.meta.labels.cols.length <= holderCol.j) t.meta.labels.cols.push({ role: 'none' });
        t.meta.labels.cols[holderCol.j] = Object.assign({}, t.meta.labels.cols[holderCol.j], { role: 'holder' });
      }
    }
  }

  /* ---- Direct "Make figure only" (no statistical test required; Daniel, 13 Dec 2026) ---- */
  function openFigureOnly(spec) {
    const t = A() && A().table ? A().table() : null;
    const p = P() && P().project ? P().project() : null;
    if (!t || !p || !spec || !Array.isArray(spec.cols) || !spec.cols.length) return false;
    if (X() && X().pending && X().pending(t)) X().confirm(t);
    if (X() && X().ensure) X().ensure(t);
    const prev = t.meta && t.meta.labels && typeof t.meta.labels === 'object' ? t.meta.labels : { sheet: {}, cols: [] };
    const prevSheet = prev.sheet && typeof prev.sheet === 'object' ? Object.assign({}, prev.sheet) : {};
    delete prevSheet.relate;
    delete prevSheet.timeCourse;
    prevSheet.plotSpec = {
      mode: spec.mode || 'groups',
      cols: [...new Set(spec.cols.filter(j => Number.isInteger(j) && j >= 0 && j < t.cols.length))],
      group: Number.isInteger(spec.group) && spec.group >= 0 && spec.group < t.cols.length ? spec.group : -1,
      group2: Number.isInteger(spec.group2) && spec.group2 >= 0 && spec.group2 < t.cols.length && spec.group2 !== spec.group ? spec.group2 : -1,
      paired: spec.paired === true,
      chartChoice: typeof spec.chartChoice === 'string' ? spec.chartChoice : '',
      figureOnly: true,
    };
    const prevCols = Array.isArray(prev.cols) ? prev.cols.slice() : [];
    while (prevCols.length < t.cols.length) prevCols.push({ role: 'none' });
    t.meta.labels = { sheet: prevSheet, cols: prevCols };
    /* Clear active quick test without deleting saved analyses, and unmount any open Figures page before clearing stale layout */
    if (root.TallyShell && root.TallyShell.clearFigures) root.TallyShell.clearFigures();
    if (Q() && Q().clear) Q().clear();
    p.figures = { page: null, edited: false };
    if (A() && A().changed) A().changed();
    if (root.TallyShell && root.TallyShell.flush) root.TallyShell.flush();
    close();
    if (root.TallyShell && root.TallyShell.go) root.TallyShell.go('figures');
    else if (A() && A().show) A().show('figures');
    return true;
  }

  function openFigureFromCandidate(cand, st, allCols) {
    if (!cand) return false;
    const t = A() && A().table ? A().table() : null;
    if (t && allCols) {
      if (X() && X().ensure) X().ensure(t);
      for (const c of allCols) {
        if (c.role === 'ratio' && t.meta && t.meta.cols && t.meta.cols[c.j]) {
          t.meta.cols[c.j].info = Object.assign({}, t.meta.cols[c.j].info, { holds: 'measure', sort: 'ratio' });
        }
      }
    }
    const act = cand.action || {};
    if (cand.isTimeCourse && Array.isArray(act.cols) && act.cols.length >= 2) {
      return openFigureOnly({
        mode: act.cols.length >= 3 ? 'timecourse' : 'wideGroups',
        cols: act.cols,
        group: Number.isInteger(act.splitGroup) ? act.splitGroup : -1,
        paired: true,
      });
    }
    if (cand.isAssoc && Array.isArray(act.cols) && act.cols.length >= 2) {
      return openFigureOnly({
        mode: 'scatter',
        cols: act.cols.slice(0, 2),
        group: Number.isInteger(act.splitGroup) ? act.splitGroup : -1,
        paired: false,
      });
    }
    if (act.layout === 'long' && Number.isInteger(act.measure)) {
      return openFigureOnly({
        mode: Number.isInteger(act.group) && act.group >= 0 ? 'groups' : 'single',
        cols: [act.measure],
        group: Number.isInteger(act.group) ? act.group : -1,
        group2: Number.isInteger(act.group2) ? act.group2 : -1,
        paired: false,
      });
    }
    if (act.layout === 'wide' && Array.isArray(act.cols) && act.cols.length >= 2) {
      return openFigureOnly({
        mode: act.cols.length >= 3 && act.paired ? 'timecourse' : 'wideGroups',
        cols: act.cols,
        group: -1,
        paired: act.paired === true,
      });
    }
    const nums = (allCols || []).filter(c => !c.excluded && isNumericRole(c.role) && c.nNum >= 2);
    if (nums.length) return openFigureOnly({ mode: 'single', cols: [nums[0].j], group: -1, paired: false });
    return false;
  }

  let gallerySelectedKey = '', galleryOutcomeJ = -1, galleryXJ = -1, galleryGroupJ = -2;
  const gallerySvgCache = new Map();

  function renderGallerySvg(t, spec) {
    const FP = root.TallyFigurePage, F = root.TallyFigures;
    if (!FP || !FP.study || !FP.model || !F || !F.make) return null;
    if (!F.make.preset && root.TALLY_FIGURE_PRESET) F.make.preset = root.TALLY_FIGURE_PRESET;
    const sheetMeta = t && t.meta && t.meta.labels && t.meta.labels.sheet ? t.meta.labels.sheet : {};
    const info = t && t.meta && Array.isArray(t.meta.cols) ? t.meta.cols.map(c => c && c.info) : [];
    const study = FP.study.fromSheet({
      cols: t.cols,
      labels: { sheet: Object.assign({}, sheetMeta, { plotSpec: spec }), cols: [] },
      info,
      plotSpec: spec,
      paired: spec.paired === true,
      planned: 'figure_only',
      table: t,
    });
    if (!study || !study.ok) return null;
    const fig = FP.model.newFigure(study, 1);
    const drawn = FP.model.draw(fig, study, F);
    if (!drawn || !drawn.ok || !drawn.svg) return null;
    return { svg: drawn.svg, study, fig };
  }

  function buildFigureGalleryOptions(t, allCols) {
    const included = allCols.filter(c => !c.excluded);
    const numCols = included.filter(c => isNumericRole(c.role) && c.nNum >= 2);
    const groupCols = included.filter(c => c.role === 'group' && c.uniq.length >= 2 && c.uniq.length <= 20);
    if (!numCols.length) return { options: [], numCols, groupCols, activeOutcome: null, activeGroup: null };

    const activeOutcome = numCols.find(c => c.j === galleryOutcomeJ) || numCols[0];
    const explicitX = numCols.length >= 2 ? (numCols.find(c => c.j === galleryXJ && c.j !== activeOutcome.j) || null) : null;
    const inFirstTwo = !explicitX && numCols.length >= 2 && (numCols[0].j === activeOutcome.j || numCols[1].j === activeOutcome.j);
    const scatterX = explicitX || (numCols.length >= 2 ? (inFirstTwo ? numCols[0] : numCols.find(c => c.j !== activeOutcome.j)) : null);
    const scatterY = explicitX ? activeOutcome : (numCols.length >= 2 ? (inFirstTwo ? numCols[1] : activeOutcome) : activeOutcome);
    const activeGroup = galleryGroupJ === -1 ? null : (groupCols.find(c => c.j === galleryGroupJ) || groupCols[0] || null);
    const timeNamed = numCols.filter(isTimeNamed);
    const opts = [];
    const add = (key, title, badge, why, spec, involvedCols) => {
      const fullSpec = Object.assign({ figureOnly: true }, spec);
      opts.push({ key, title, badge, why, spec: fullSpec, involvedCols: involvedCols || fullSpec.cols.concat(fullSpec.group >= 0 ? [fullSpec.group] : []) });
    };

    const gJ = activeGroup ? activeGroup.j : -1;
    const gLabel = activeGroup ? activeGroup.base : '';
    const yJ = activeOutcome.j;
    const yLabel = activeOutcome.base;

    const tcUniqUnits = [...new Set(numCols.map(c => c.unit).filter(Boolean))];
    const tcMixedTypes = numCols.some(c => c.role === 'ratio') && numCols.some(c => c.role !== 'ratio');
    /* several same-unit columns are a time-course only when the sheet says paired / time-course or the titles read as times (3 genes by qPCR are not) */
    const tcExplicit = !!(t && t.meta && t.meta.labels && t.meta.labels.sheet && (t.meta.labels.sheet.paired === true || t.meta.labels.sheet.timeCourse));
    if (timeNamed.length >= 3 || (numCols.length >= 3 && tcUniqUnits.length <= 1 && !tcMixedTypes && (tcExplicit || !!splitTimeCols(numCols).xLabel))) {
      const tcCols = timeNamed.length >= 3 ? timeNamed : numCols;
      const tcJs = tcCols.map(c => c.j);
      const isTime = timeNamed.length >= 3;
      add('tc:' + tcJs.join(',') + ':' + gJ,
        gJ >= 0 ? tr('Time-course trajectory (by {g})', { g: gLabel }) : tr('Line / time-course trajectory'),
        isTime ? tr('Recommended') : tr('Trend'),
        tr('Plots the mean trajectory across {n} columns{s}.', { n: tcCols.length, s: gJ >= 0 ? tr(' split by {g}', { g: gLabel }) : '' }),
        { mode: 'timecourse', cols: tcJs, group: gJ, paired: true, chartChoice: 'timecourse' });
    }

    if (gJ >= 0) {
      const base = { mode: 'groups', cols: [yJ], group: gJ, paired: false };
      add('grp:dots:' + yJ + ':' + gJ, tr('Dots with mean & 95% CI'), timeNamed.length < 3 ? tr('Recommended') : tr('Compare'),
        tr('Shows every data point in {y} across {g} with the group mean and 95% confidence interval.', { y: yLabel, g: gLabel }),
        Object.assign({}, base, { chartChoice: 'dots' }));
      add('grp:median:' + yJ + ':' + gJ, tr('Dots with median & IQR'), tr('Compare'),
        tr('Best when values are skewed or contain outliers: shows individual points with median and interquartile range.'),
        Object.assign({}, base, { chartChoice: 'median' }));
      add('grp:box:' + yJ + ':' + gJ, tr('Box and dots'), tr('Compare'),
        tr('Shows the median, quartiles, whiskers, and individual observations for each group.'),
        Object.assign({}, base, { chartChoice: 'box' }));
      add('grp:violin:' + yJ + ':' + gJ, tr('Violin and dots'), tr('Distribution'),
        tr('Shows the density outline and individual points per group (most informative with 10+ values per group).'),
        Object.assign({}, base, { chartChoice: 'violin' }));
      add('grp:bardots:' + yJ + ':' + gJ, tr('Bar of means with dots'), tr('Classic'),
        tr('Mean bars overlaid with individual observations; note that bars imply a zero baseline.'),
        Object.assign({}, base, { chartChoice: 'bardots' }));
      add('grp:hist:' + yJ + ':' + gJ, tr('Histogram'), tr('Distribution'),
        tr('Displays the frequency distribution of values across bins.'),
        Object.assign({}, base, { chartChoice: 'hist' }));
    }

    if (numCols.length >= 2 && scatterX && scatterY) {
      /* X and Y follow the user's chosen columns in the gallery bar (any pair of numeric columns) */
      const cA = scatterX, cB = scatterY;
      const noGrp = gJ < 0;
      add('scat:scatter:' + cA.j + ':' + cB.j + ':' + gJ,
        gJ >= 0 ? tr('Scatter: {a} vs {b} (by {g})', { a: cA.base, b: cB.base, g: gLabel }) : tr('Scatter: {a} vs {b}', { a: cA.base, b: cB.base }),
        noGrp && numCols.length === 2 ? tr('Recommended') : tr('Relationship'),
        tr('Plots each observation as an X-Y point to reveal correlation, clusters, or non-linear trends.'),
        { mode: 'scatter', cols: [cA.j, cB.j], group: gJ, paired: false, chartChoice: 'scatter' });
      add('scat:fit:' + cA.j + ':' + cB.j + ':' + gJ,
        gJ >= 0 ? tr('Scatter with trend line (by {g})', { g: gLabel }) : tr('Scatter with fitted line & 95% band'),
        noGrp && numCols.length === 2 ? tr('Recommended') : tr('Relationship'),
        tr('Adds a linear trend line and 95% confidence band to the X-Y scatter plot.'),
        { mode: 'scatter', cols: [cA.j, cB.j], group: gJ, paired: false, chartChoice: 'fit' });

      if (noGrp) {
        const wJs = numCols.slice(0, 8).map(c => c.j);
        add('wide:dots:' + wJs.join(','), tr('Dots with mean & 95% CI (columns as groups)'),
          numCols.length >= 3 && timeNamed.length < 3 ? tr('Recommended') : tr('Compare'),
          tr('Treats each selected numeric column as a separate group and plots all values with means and 95% CIs.'),
          { mode: 'wideGroups', cols: wJs, group: -1, paired: false, chartChoice: 'dots' });
        add('wide:box:' + wJs.join(','), tr('Box and dots (columns as groups)'), tr('Compare'),
          tr('Compares medians, quartiles, and individual values across the selected columns.'),
          { mode: 'wideGroups', cols: wJs, group: -1, paired: false, chartChoice: 'box' });
        add('wide:violin:' + wJs.join(','), tr('Violin and dots (columns as groups)'), tr('Distribution'),
          tr('Shows the full distribution shape and individual values for each numeric column.'),
          { mode: 'wideGroups', cols: wJs, group: -1, paired: false, chartChoice: 'violin' });
        add('wide:bardots:' + wJs.join(','), tr('Bar of means with dots (columns as groups)'), tr('Classic'),
          tr('Mean bars overlaid with individual observations across the selected columns.'),
          { mode: 'wideGroups', cols: wJs, group: -1, paired: false, chartChoice: 'bardots' });
        add('wide:pairs:' + cA.j + ':' + cB.j, tr('Before-and-after paired lines'), tr('Paired'),
          tr('Connects each row across {a} and {b} so individual changes are visible.', { a: cA.base, b: cB.base }),
          { mode: 'wideGroups', cols: [cA.j, cB.j], group: -1, paired: true, chartChoice: 'pairs' });
      }
    }

    if (numCols.length === 1 && gJ < 0) {
      const base = { mode: 'single', cols: [yJ], group: -1, paired: false };
      add('one:dots:' + yJ, tr('Dots with mean & 95% CI'), tr('Recommended'),
        tr('Shows every value in {y} together with the mean and 95% confidence interval.', { y: yLabel }),
        Object.assign({}, base, { chartChoice: 'dots' }));
      add('one:box:' + yJ, tr('Box and dots'), tr('Distribution'),
        tr('Shows the median, interquartile range, whiskers, and individual observations.'),
        Object.assign({}, base, { chartChoice: 'box' }));
      add('one:violin:' + yJ, tr('Violin and dots'), tr('Distribution'),
        tr('Shows the estimated distribution shape alongside individual observations.'),
        Object.assign({}, base, { chartChoice: 'violin' }));
      add('one:hist:' + yJ, tr('Histogram'), tr('Distribution'),
        tr('Displays the frequency distribution of {y} across bins.', { y: yLabel }),
        Object.assign({}, base, { chartChoice: 'hist' }));
    }

    const sig = t.cols.map(c => c.name + ':' + (c.cells || []).slice(0, 12).join(',')).join('|');
    const valid = [];
    for (const opt of opts) {
      const ck = sig + '||' + opt.key;
      let res = gallerySvgCache.get(ck);
      if (res === undefined) {
        res = renderGallerySvg(t, opt.spec) || false;
        if (gallerySvgCache.size > 160) gallerySvgCache.clear();
        gallerySvgCache.set(ck, res);
      }
      if (res && res.svg) valid.push(Object.assign({}, opt, { svg: res.svg }));
    }
    return { options: valid, numCols, groupCols, activeOutcome, activeX: scatterX, scatterY, activeGroup };
  }

  function makeFigureFromSelection() {
    const t = A() && A().table ? A().table() : null;
    if (!t || !Array.isArray(t.cols)) return false;
    if (X() && X().pending && X().pending(t)) X().confirm(t);
    const st = stateFor();
    const allCols = inspectColumns(t, st);
    const anyNum = allCols.filter(c => isNumericRole(c.role) && c.nNum >= 2);
    if (!anyNum.length) {
      if (A() && A().say) A().say(tr('Paste or type numbers into the datasheet first, then click Make figure.'), 'warn');
      return false;
    }
    const G = root.Grid;
    const selCols = G && G.selectedCols ? G.selectedCols() : [];
    const rng = G && G.selectedRange ? G.selectedRange() : null;
    const passiveA1 = !rng || (rng.r0 === 0 && rng.r1 === 0 && rng.c0 === 0 && rng.c1 === 0 && selCols.length <= 1);
    const pickedNum = allCols.filter(c => selCols.includes(c.j) && isNumericRole(c.role) && c.nNum >= 2);
    if (!passiveA1 && pickedNum.length >= 1 && selCols.length < allCols.length) {
      st.excluded.clear();
      /* one measurement picked: the grouping columns stay, so the figure still splits by them */
      const keepGroups = pickedNum.length === 1;
      for (const c of allCols) if (!selCols.includes(c.j) && !(keepGroups && c.role === 'group' && c.uniq.length >= 2 && c.uniq.length <= 20)) st.excluded.add(c.j);
    } else {
      st.excluded.clear();
    }
    gallerySelectedKey = '';
    galleryOutcomeJ = -1;
    galleryXJ = -1;
    galleryGroupJ = -2;
    show({ figureHint: true });
    return true;
  }

  function plotSpecFromCandidate(cand, allCols) {
    if (!cand) return null;
    const act = cand.action || {};
    if (cand.isTimeCourse && Array.isArray(act.cols) && act.cols.length >= 2) {
      return {
        mode: act.cols.length >= 3 ? 'timecourse' : 'wideGroups',
        cols: act.cols.slice(),
        group: Number.isInteger(act.splitGroup) ? act.splitGroup : -1,
        paired: true,
        figureOnly: true,
      };
    }
    if (cand.isAssoc && Array.isArray(act.cols) && act.cols.length >= 2) {
      return {
        mode: 'scatter',
        cols: act.cols.slice(0, 2),
        group: Number.isInteger(act.splitGroup) ? act.splitGroup : -1,
        paired: false,
        figureOnly: true,
      };
    }
    if (act.layout === 'long' && Number.isInteger(act.measure)) {
      return {
        mode: Number.isInteger(act.group) && act.group >= 0 ? 'groups' : 'single',
        cols: [act.measure],
        group: Number.isInteger(act.group) ? act.group : -1,
        group2: Number.isInteger(act.group2) ? act.group2 : -1,
        paired: false,
        figureOnly: true,
      };
    }
    if (act.layout === 'wide' && Array.isArray(act.cols) && act.cols.length >= 2) {
      return {
        mode: act.cols.length >= 3 && act.paired ? 'timecourse' : 'wideGroups',
        cols: act.cols.slice(),
        group: -1,
        paired: act.paired === true,
        figureOnly: true,
      };
    }
    const nums = (allCols || []).filter(c => !c.excluded && isNumericRole(c.role) && c.nNum >= 2);
    if (nums.length) return { mode: 'single', cols: [nums[0].j], group: -1, paired: false, figureOnly: true };
    return null;
  }
  function rememberCandidateSelection(cand, allCols) {
    const t = A() && A().table ? A().table() : null;
    const p = P() && P().project ? P().project() : null;
    if (!t || !cand || cand.isSummary) return;
    const spec = plotSpecFromCandidate(cand, allCols);
    if (!spec) return;
    if (X() && X().ensure) X().ensure(t);
    t.meta.labels = t.meta.labels || { sheet: {}, cols: [] };
    t.meta.labels.sheet = Object.assign({}, t.meta.labels.sheet, { chosenPlotSpec: spec });
    /* If no analysis has run yet and no custom figure edit exists, clear stale default figure state so Figures shows THIS exact choice */
    if (p && !p.result && !(p.figures && p.figures.edited)) p.figures = { page: null, edited: false };
    if (root.TallyShell && root.TallyShell.flush) root.TallyShell.flush();
  }
  async function applyCandidate(cand, mode, allCols, holderCol) {
    if (!cand) return;
    const t = A() && A().table ? A().table() : null;
    const st = stateFor();
    rememberCandidateSelection(cand, allCols);
    if (mode === 'figure') {
      openFigureFromCandidate(cand, st, allCols);
      return;
    }
    persistAnswers(t, st, allCols, holderCol);
    close();
    if (mode === 'guide') {
      if (Q() && Q().guide) Q().guide(true);
      return;
    }
    if (mode === 'checklist') {
      if (root.TallyChecklist && root.TallyChecklist.show) root.TallyChecklist.show();
      return;
    }
    if (cand.isSummary) {
      openSummary();
      return;
    }
    if (!Q()) return;
    const act = Object.assign({}, cand.action || {}, { goTo: 'result' });
    if (st.housing === 'shared' && holderCol && act.layout === 'long') {
      if (act.test === 'welch') act.test = 'nestedt';
      else if (act.test === 'welchanova') act.test = 'nestedanova';
      act.holder = holderCol.j;
    }
    if (act.test && Q().pick) await Q().pick(act.test, act);
  }

  const DRAWER_ROLES = [
    ['id', 'Label for each row'],
    ['group', 'Group'],
    ['outcome', 'Measurement'],
    ['ratio', 'Ratio or percentage'],
    ['container', 'Cluster or batch'],
  ];

  function render() {
    if (!dlg) return;
    const t = A() && A().table ? A().table() : null;
    const st = stateFor();
    const { allCols, numCols, groupCols, holderCol, cands } = detectCandidates(t, st);
    if (holderCol && st.housing === null) st.housing = 'shared';

    const totalUsedRows = allCols.length ? Math.max(...allCols.map(c => c.nStr)) : 0;
    const includedCount = allCols.filter(c => !c.excluded).length;

    /* Partition detected candidates into clean human goals (max 3 or 4 cards on Screen 1) */
    const overtimeCands = cands.filter(c => c.bucket === 'repeated');
    const compareCands = cands.filter(c => c.bucket === 'two' || c.bucket === 'three' || c.bucket === 'twofactor');
    const assocCands = cands.filter(c => c.bucket === 'assoc');
    const pairedCands = cands.filter(c => c.bucket === 'paired');
    const summaryCands = cands.filter(c => c.bucket === 'desc');

    const goals = [];
    if (overtimeCands.length) {
      const tc0 = overtimeCands[0];
      const units = [...new Set((tc0.tcActive || []).map(c => c.unit).filter(Boolean))];
      const yWord = (() => {
        for (const col of tc0.tcActive || []) {
          const mv = t && t.meta && t.meta.cols && t.meta.cols[col.j] && t.meta.cols[col.j].info && String(t.meta.cols[col.j].info.measured || '').trim();
          if (mv) return mv.toLowerCase();
        }
        return units.length === 1 && /^(pg|ng|µg|ug|mg|g|kg)$/i.test(units[0]) ? tr('mass') : tr('values');
      })();
      const a0 = tc0.tcActive[0].base, b0 = tc0.tcActive[tc0.tcActive.length - 1].base;
      goals.push({
        id: 'overtime',
        title: tr('Track change over time'),
        sub: tc0.goalSub ? tc0.goalSub : yWord === 'values'
          ? tr('How do values change from {a} to {b}?', { a: a0, b: b0 })
          : tr('How does {y} change from {a} to {b}?', { y: yWord, a: a0, b: b0 }),
        cands: overtimeCands,
      });
    }
    const pairedFirst = pairedCands.length && !overtimeCands.length && (!compareCands.length || (pairedCands[0].priority || 0) > (compareCands[0].priority || 0));
    const pushPaired = () => {
      if (pairedCands.length && !overtimeCands.length) {
        const p0 = pairedCands[0];
        const a0 = p0 && p0.involvedCols && allCols.find(c => c.j === p0.involvedCols[0]);
        const b0 = p0 && p0.involvedCols && allCols.find(c => c.j === p0.involvedCols[1]);
        goals.push({
          id: 'paired',
          title: tr('Compare paired readings'),
          sub: p0.goalSub ? p0.goalSub : a0 && b0
            ? tr('Compare {a} and {b} from the same row?', { a: a0.base, b: b0.base })
            : tr('Compare two readings from each row?'),
          cands: pairedCands,
        });
      }
    };
    if (pairedFirst) pushPaired();
    if (compareCands.length) {
      const g0 = groupCols[0];
      const sub = g0 && g0.uniq.length === 2
        ? tr('Is {a} different from {b}?', { a: g0.uniq[0], b: g0.uniq[1] })
        : g0
          ? tr('Compare across {n} {g} groups?', { n: g0.uniq.length, g: g0.base })
          : tr('Compare your groups side by side?');
      goals.push({
        id: 'compare',
        title: tr('Compare groups'),
        sub,
        cands: compareCands,
      });
    }
    if (!pairedFirst) pushPaired();
    if (assocCands.length) {
      goals.push({
        id: 'assoc',
        title: tr('Check a relationship'),
        sub: tr('Do two measurements rise together?'),
        cands: assocCands,
      });
    }
    if (summaryCands.length) {
      goals.push({
        id: 'summary',
        title: tr('Just summarise my table'),
        sub: tr('Averages for every measurement.'),
        cands: summaryCands,
      });
    }

    if (activeGoal && !goals.some(g => g.id === activeGoal)) activeGoal = null;
    const curGoal = activeGoal ? goals.find(g => g.id === activeGoal) : null;
    const goalCands = curGoal ? curGoal.cands : cands;
    if (!goalCands.some(c => c.key === selectedKey)) selectedKey = goalCands[0] ? goalCands[0].key : '';
    const sel = goalCands.find(c => c.key === selectedKey) || goalCands[0] || null;
    if (!figureHintOn && sel && !sel.isSummary && curGoal) rememberCandidateSelection(sel, allCols);

    const curProj = P() && P().project ? P().project() : null;
    const sealedBanner = !figureHintOn && curProj && curProj.plan && curProj.plan.sealed && root.TallyPlanSeal && root.TallyPlanSeal.runSealedPlan
      ? el('div', { class: 'idf-sealed-bar' },
          el('span', { text: tr('This project already has a sealed plan.') }),
          el('button', { type: 'button', class: 'btn primary', onclick: () => { close(); root.TallyPlanSeal.runSealedPlan(curProj); }, text: tr('Run sealed plan') }))
      : null;
    /* Calm white modal header (Fable direction C) */
    const header = el('div', { class: 'idf-hd' },
      el('h2', { text: figureHintOn ? tr('Make a figure') : tr('Identify my data') }),
      (figureHintOn || curGoal) ? el('button', { type: 'button', class: 'idf-link idf-hd-cols', onclick: () => { colsDrawerOpen = true; render(); }, text: tr('Edit columns') }) : null,
      el('button', { type: 'button', class: 'idf-x', 'aria-label': tr('Close'), onclick: close, text: '\u00d7' }));

    if (!allCols.length) {
      dlg.replaceChildren(header, el('div', { class: 'idm-empty', text: tr('Your datasheet is empty. Paste or open a spreadsheet first, then click Identify my data.') }));
      return;
    }

    /* Quiet bottom footer bar: Full walkthrough + Study checklist */
    const openWalkthrough = () => {
      const target = sel || cands[0];
      if (target) applyCandidate(target, 'guide', allCols, holderCol);
      else { close(); if (Q() && Q().guide) Q().guide(true); }
    };
    const openChecklist = () => {
      const target = sel || cands[0];
      if (target) applyCandidate(target, 'checklist', allCols, holderCol);
      else { close(); if (root.TallyChecklist && root.TallyChecklist.show) root.TallyChecklist.show(); }
    };
    const footer = el('div', { class: 'idf-foot' },
      el('div', { class: 'idf-fleft' },
        el('button', { type: 'button', class: 'idf-link', onclick: openWalkthrough, text: tr('Full walkthrough') }),
        root.TallyChecklist ? el('button', { type: 'button', class: 'idf-link', onclick: openChecklist, text: tr('Study checklist') }) : null));

    /* Column summary sentence for Screen 1 ("Using Sex to group 8 days of measurements from 60 rows. Edit columns") */
    const tcAll = overtimeCands[0] ? overtimeCands[0].tcPool : [];
    const tcSplit = tcAll.length >= 3 ? splitTimeCols(tcAll) : { xLabel: '' };
    const measPhrase = tcAll.length >= 3 && tcSplit.xLabel
      ? tr('{n} {xs} of measurements', { n: tcAll.length, xs: tcSplit.xLabel.toLowerCase() + 's' })
      : tr('{n} {w}', { n: numCols.length, w: numCols.length === 1 ? tr('measurement') : tr('measurements') });
    const gPrimary = groupCols[0];
    const colSentence = el('p', { class: 'idf-sent' },
      ...(gPrimary
        ? [tr('Using '), el('b', { text: gPrimary.base }), tr(' to group '), el('b', { text: measPhrase }), tr(' from {r} rows. ', { r: totalUsedRows })]
        : [tr('Found '), el('b', { text: measPhrase }), tr(' from {r} rows. ', { r: totalUsedRows })]),
      el('button', { type: 'button', class: 'idf-link', onclick: () => { colsDrawerOpen = true; render(); }, text: tr('Edit columns') }));

    /* Main body:
       - Make a figure (figureHintOn === true): Excel-style live Chart Gallery with hover preview
       - Identify my data (figureHintOn === false): Fable calm 2-step flow (Screen 1 goals -> Screen 2 figure + 2 checks) */
    let mainEl;
    if (figureHintOn) {
      const gal = buildFigureGalleryOptions(t, allCols);
      const opts = gal.options;
      if (!opts.some(o => o.key === gallerySelectedKey)) gallerySelectedKey = opts[0] ? opts[0].key : '';
      const activeOpt = opts.find(o => o.key === gallerySelectedKey) || opts[0] || null;

      const mapBar = (gal.numCols.length > 1 || gal.groupCols.length > 0) ? el('div', { class: 'idm-figbar' },
        gal.numCols.length > 1 ? el('label', { class: 'idm-splitlbl' },
          el('span', { text: tr('Outcome (Y):') }),
          (() => {
            const s = el('select', { class: 'idm-splitsel', 'aria-label': tr('Choose Y / outcome column'), onchange: e => {
              const prevY = gal.scatterY ? gal.scatterY.j : (gal.activeOutcome ? gal.activeOutcome.j : -1);
              const nextY = Number(e.target.value);
              if (gal.activeX && nextY === gal.activeX.j && prevY >= 0 && prevY !== nextY) galleryXJ = prevY;
              else if (gal.activeX) galleryXJ = gal.activeX.j;
              galleryOutcomeJ = nextY;
              render();
            } },
              ...gal.numCols.map(c => el('option', { value: String(c.j), text: c.base })));
            if (gal.activeOutcome) s.value = String(gal.activeOutcome.j);
            return s;
          })()) : null,
        gal.numCols.length > 1 && gal.activeX ? el('label', { class: 'idm-splitlbl' },
          el('span', { text: tr('Against (X):') }),
          (() => {
            const s = el('select', { class: 'idm-splitsel', 'aria-label': tr('Choose X column for scatter'), onchange: e => {
              const prevX = gal.activeX ? gal.activeX.j : -1;
              const nextX = Number(e.target.value);
              if (gal.activeOutcome && nextX === gal.activeOutcome.j) {
                galleryOutcomeJ = gal.scatterY && gal.scatterY.j !== nextX ? gal.scatterY.j : (prevX >= 0 && prevX !== nextX ? prevX : gal.numCols.find(c => c.j !== nextX).j);
              }
              galleryXJ = nextX;
              render();
            } },
              ...gal.numCols.map(c => el('option', { value: String(c.j), text: c.base })));
            s.value = String(gal.activeX.j);
            return s;
          })()) : null,
        gal.groupCols.length > 0 ? el('label', { class: 'idm-splitlbl' },
          el('span', { text: tr('Group by:') }),
          (() => {
            const s = el('select', { class: 'idm-splitsel', 'aria-label': tr('Choose grouping column'), onchange: e => { galleryGroupJ = Number(e.target.value); render(); } },
              ...gal.groupCols.map(g => el('option', { value: String(g.j), text: g.base })),
              el('option', { value: '-1', text: tr('None (treat numeric columns as groups / X-Y)') }));
            s.value = gal.activeGroup ? String(gal.activeGroup.j) : '-1';
            return s;
          })()) : null) : null;

      const bigPreview = el('div', { class: 'idm-figviewer' });
      const prevTitle = el('h3', {});
      const prevBadge = el('span', { class: 'id-ctag' });
      const prevWhy = el('p', { class: 'idm-vstmt' });
      const prevCols = el('p', { class: 'idm-figcols' });
      let shownOpt = activeOpt;
      const showPreview = opt => {
        if (!opt) return;
        shownOpt = opt;
        bigPreview.replaceChildren(el('div', { class: 'idm-figsvg', svg: opt.svg }));
        prevTitle.textContent = opt.title;
        prevBadge.textContent = opt.badge;
        prevBadge.className = 'id-ctag' + (opt.badge === tr('Recommended') ? ' is-rec' : '');
        prevWhy.textContent = opt.why;
        const names = (opt.involvedCols || []).map(j => (allCols.find(c => c.j === j) || {}).base).filter(Boolean);
        prevCols.textContent = names.length ? tr('Columns used: {c}', { c: names.join(', ') }) : '';
        applyHighlight({ hl: { y: ((opt.spec && opt.spec.cols) || []).slice(), g: opt.spec && opt.spec.group >= 0 ? [opt.spec.group] : [], x: [] } }, st);
      };

      const figList = opts.length
        ? el('div', { class: 'idm-figlist', role: 'listbox', 'aria-label': tr('Available chart types') },
            ...opts.map(opt => el('button', {
              type: 'button',
              role: 'option',
              'aria-selected': String(opt.key === gallerySelectedKey),
              class: 'idm-figcard' + (opt.key === gallerySelectedKey ? ' on' : ''),
              onmouseenter: () => showPreview(opt),
              onfocus: () => showPreview(opt),
              onmouseleave: () => { if (activeOpt) showPreview(activeOpt); },
              onclick: () => { gallerySelectedKey = opt.key; render(); },
              ondblclick: () => openFigureOnly(opt.spec),
            },
              el('div', { class: 'idm-figthumb', svg: opt.svg }),
              el('div', { class: 'idm-figmeta' },
                el('b', { class: 'idm-figt', text: opt.title }),
                el('span', { class: 'id-ctag' + (opt.badge === tr('Recommended') ? ' is-rec' : ''), text: opt.badge })))))
        : el('div', { class: 'idm-nocands' },
            el('p', { text: tr('Open Edit columns to include at least one numeric column.') }),
            el('button', { type: 'button', class: 'btn primary', onclick: () => { st.excluded.clear(); render(); }, text: tr('Include all columns') }));

      const figRight = activeOpt
        ? el('div', { class: 'idm-right idm-figright' },
            el('div', { class: 'idm-rscroll' },
              el('div', { class: 'idm-vhead' }, prevTitle, prevBadge),
              bigPreview,
              prevWhy,
              prevCols),
            el('div', { class: 'idm-vacts' },
              el('button', { type: 'button', class: 'btn primary', 'data-act': 'open-figure-editor', onclick: () => openFigureOnly((activeOpt || shownOpt).spec), text: tr('Open in Figure editor') }),
              el('button', { type: 'button', class: 'btn', 'data-act': 'switch-to-identify', onclick: () => { figureHintOn = false; activeGoal = null; render(); }, text: tr('Identify & run a test instead') })))
        : el('div', { class: 'idm-right idm-rempty' }, el('p', { text: tr('Include numeric columns in Edit columns to scan live chart previews.') }));

      if (activeOpt) showPreview(activeOpt);
      mainEl = el('div', { class: 'idm-split idm-figsplit' }, el('div', { class: 'idm-left' }, mapBar, figList), figRight);
    } else if (!curGoal) {
      if (!goals.length) {
        mainEl = el('div', { class: 'idf-main idf-center' },
          el('h3', { class: 'idf-big', text: tr('No columns are selected yet') }),
          el('p', { class: 'idf-sent', text: tr('Open Edit columns to include your measurements and groups.') }),
          el('button', { type: 'button', class: 'idf-btn primary', onclick: () => { st.excluded.clear(); render(); }, text: tr('Include all columns') }));
      } else {
        const cards = el('div', { class: 'idf-cards', 'data-count': String(goals.length) },
          ...goals.map(g => {
            const firstC = g.cands[0];
            const pic = el('div', { class: 'idf-cpic' });
            pic.innerHTML = firstC.svgMini();
            return el('button', {
              type: 'button',
              class: 'idf-card',
              'data-goal': g.id,
              onmouseenter: () => applyHighlight(firstC, st),
              onmouseleave: () => clearHighlight(),
              onclick: () => {
                activeGoal = g.id;
                selectedKey = firstC.key;
                render();
              },
            },
            pic,
            el('span', { class: 'idf-ct', text: g.title }),
            el('span', { class: 'idf-csub', text: g.sub }));
          }));
        mainEl = el('div', { class: 'idf-main idf-center' },
          el('h3', { class: 'idf-big', text: tr('What would you like to find out?') }),
          colSentence,
          cards);
      }
    } else if (sel) {
      const backRow = el('div', { class: 'idf-backrow' },
        el('button', { type: 'button', class: 'idf-link idf-back', onclick: () => { activeGoal = null; render(); }, text: '\u2190 ' + tr('Change what I want to find out') }));

      /* Goal-specific instant clickable pills right above the large figure (no slow dropdown) */
      let selectorRow = null;
      if ((curGoal.id === 'compare' || curGoal.id === 'paired') && goalCands.length > 1) {
        selectorRow = el('div', { class: 'idf-mpills', role: 'tablist', 'aria-label': curGoal.id === 'paired' ? tr('Pair') : tr('Measurement') },
          ...goalCands.slice(0, 8).map(c => el('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(c.key === sel.key),
            class: 'idf-mpill' + (c.key === sel.key ? ' on' : ''),
            onclick: () => { selectedKey = c.key; render(); },
            text: c.title,
          })));
      } else if (curGoal.id === 'assoc') {
        const selEl = goalCands.length > 1 ? (() => {
          const s = el('select', { class: 'idf-sel', 'aria-label': tr('Pair of measurements'), onchange: e => { selectedKey = e.target.value; render(); } },
            ...goalCands.map(c => el('option', { value: c.key, text: c.title })));
          s.value = sel.key;
          return s;
        })() : null;
        selectorRow = el('div', { class: 'idf-mrow wrap' },
          selEl,
          el('button', {
            type: 'button', class: 'idm-mini idm-swap', title: tr('Exchange the X and Y axes'),
            onclick: () => {
              if (st.swappedPairs.has(sel.pairKey)) st.swappedPairs.delete(sel.pairKey);
              else st.swappedPairs.add(sel.pairKey);
              render();
            }, text: tr('Swap X \u2194 Y'),
          }),
          groupCols.length ? el('label', { class: 'idm-splitlbl' },
            el('span', { text: tr('Split by:') }),
            (() => {
              const s = el('select', { class: 'idm-splitsel', 'aria-label': tr('Split trend lines by group'), onchange: e => { st.splitGroup = e.target.value === 'none' ? 'none' : Number(e.target.value); render(); } },
                el('option', { value: 'none', text: tr('All together') }),
                ...groupCols.map(g => el('option', { value: String(g.j), text: g.base })));
              s.value = sel.splitCol ? String(sel.splitCol.j) : 'none';
              return s;
            })()) : null,
          el('div', { class: 'idm-tseg', role: 'group', 'aria-label': tr('Association method') },
            el('button', { type: 'button', class: 'idm-mini' + (st.assocTest !== 'pearson' ? ' on' : ''), onclick: () => { st.assocTest = 'regression'; render(); }, text: tr('Trend line & R\u00b2') }),
            el('button', { type: 'button', class: 'idm-mini' + (st.assocTest === 'pearson' ? ' on' : ''), onclick: () => { st.assocTest = 'pearson'; render(); }, text: tr('Correlation (r)') })));
      } else if (curGoal.id === 'overtime') {
        const splitSel = groupCols.length ? el('label', { class: 'idm-splitlbl' },
          el('span', { text: tr('Split by:') }),
          (() => {
            const s = el('select', { class: 'idm-splitsel', 'aria-label': tr('Split growth curves by group'), onchange: e => { st.splitGroup = e.target.value === 'none' ? 'none' : Number(e.target.value); render(); } },
              el('option', { value: 'none', text: tr('All together') }),
              ...groupCols.map(g => el('option', { value: String(g.j), text: g.base })));
            s.value = sel.splitCol ? String(sel.splitCol.j) : 'none';
            return s;
          })()) : null;
        const curM = (() => {
          for (const col of sel.tcActive || []) {
            const mv = t && t.meta && t.meta.cols && t.meta.cols[col.j] && t.meta.cols[col.j].info && String(t.meta.cols[col.j].info.measured || '').trim();
            if (mv) return mv;
          }
          return '';
        })();
        const units = [...new Set((sel.tcActive || []).map(c => c.unit).filter(Boolean))];
        const u = units.length === 1 ? units[0] : '';
        const sug = /^(pg|ng|µg|ug|mg|g|kg)$/i.test(u) ? tr('Mass') : /^(µm|um|mm|cm|m)$/i.test(u) ? tr('Length') : /^(µl|ul|ml|l)$/i.test(u) ? tr('Volume') : '';
        const saveM = val => {
          const clean = String(val || '').replace(/[\r\n<>]/g, '').trim().slice(0, 80);
          if (!clean || !t) return;
          if (X() && X().ensure) X().ensure(t);
          for (const col of sel.tcPool || sel.tcActive) {
            if (t.meta && t.meta.cols && t.meta.cols[col.j]) {
              t.meta.cols[col.j].info = Object.assign({}, t.meta.cols[col.j].info, { holds: 'measure', measured: clean });
            }
          }
          t.meta.figure = Object.assign({}, t.meta.figure, { y: u ? `${clean} (${u})` : clean });
          if (A() && A().changed) A().changed();
          render();
        };
        const mIn = el('input', {
          type: 'text', class: 'idf-min', value: curM,
          placeholder: sug ? tr('{s} (or type label)', { s: sug }) : tr('Y-axis label'),
          'aria-label': tr('What was measured (y-axis label)'),
          onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); saveM(e.target.value); } },
          onblur: e => { if (e.target.value.trim() && e.target.value.trim() !== curM) saveM(e.target.value); },
        });
        selectorRow = el('div', { class: 'idf-tcwrap' },
          el('div', { class: 'idf-mrow wrap' },
            splitSel,
            el('label', { class: 'idm-splitlbl' }, el('span', { text: tr('Measured:') }), mIn)),
          el('div', { class: 'idm-tcchips', role: 'group', 'aria-label': tr('Timepoints included') },
            ...(sel.tcPool || []).map(col => {
              const on = sel.tcActive.some(x => x.j === col.j);
              return el('button', {
                type: 'button', class: 'idm-mini' + (on ? ' on' : ''), 'aria-pressed': String(on),
                onclick: () => {
                  if (on && sel.tcActive.length <= 2) return;
                  if (on) st.tcExcluded.add(col.j);
                  else st.tcExcluded.delete(col.j);
                  render();
                },
                text: col.base,
              });
            })));
      }

      const bigBox = el('div', { class: 'idf-viewer idm-viewer' });
      bigBox.innerHTML = sel.svgBig();

      const statsStrip = sel.isAssoc && Array.isArray(sel.groupStatsList) && sel.groupStatsList.length
        ? el('div', { class: 'idm-rstats' }, ...sel.groupStatsList.map(gs =>
          el('div', { class: 'idm-rrow' },
            el('span', { class: 'idm-rdot', style: { backgroundColor: gs.colour } }),
            el('b', { text: gs.name }),
            el('span', { text: `n=${gs.n}  \u00b7  slope=${fmtTick(gs.slope)}  \u00b7  R\u00b2=${gs.r2.toFixed(3)}  \u00b7  r=${gs.r.toFixed(2)}` }))))
        : sel.isTimeCourse && Array.isArray(sel.tcGroupStats) && sel.tcGroupStats.length
          ? el('div', { class: 'idm-rstats' }, ...sel.tcGroupStats.map(gs =>
            el('div', { class: 'idm-rrow' },
              el('span', { class: 'idm-rdot', style: { backgroundColor: gs.colour } }),
              el('b', { text: gs.name }),
              el('span', { text: `${gs.firstLbl}: ${fmtTick(gs.mStart)} (n=${gs.nStart}) \u2192 ${gs.lastLbl}: ${fmtTick(gs.mEnd)} (n=${gs.nEnd})` }))))
          : null;

      const leftCol = el('div', { class: 'idf-left' },
        el('h3', { class: 'idf-gtitle', text: curGoal.title }),
        selectorRow,
        bigBox,
        statsStrip);

      /* Right column: Fable's clean Figure-only vs 2-numbered-questions card */
      let rightCol;
      if (sel.isSummary) {
        rightCol = el('div', { class: 'idf-right idf-right-sum' },
          el('h4', { text: tr('Summary table & heatmap') }),
          el('p', { class: 'idf-note', text: tr('See sample size (n), mean, SD, median, IQR, and range for every measurement, ready to copy into Word or Excel.') }),
          el('button', { type: 'button', class: 'idf-btn primary', onclick: () => applyCandidate(sel, 'run', allCols, holderCol), text: tr('Open the summary table') }));
      } else {
        const sharedMissingCol = st.housing === 'shared' && !holderCol;
        /* a relationship between two measurements with nothing to split by has no groups to assign, so the second question is not asked */
        const askAssigned = !(sel.isAssoc && !sel.splitCol);
        const nNeed = askAssigned ? 2 : 1;
        const nAns = (st.housing ? 1 : 0) + (askAssigned && st.assigned ? 1 : 0);
        const ready = nAns === nNeed && !sharedMissingCol;
        const runLabel = sharedMissingCol
          ? tr('Pick your cluster column in Edit columns')
          : nAns === nNeed
            ? tr('Run the test')
            : nNeed === 1
              ? tr('Answer 1 question to run a test')
              : nAns === 1
              ? tr('Answer 1 more question to run a test')
              : tr('Answer 2 questions to run a test');
        const mkNumQ = (num, qText, curVal, opts2, extraEl) => {
          const done = !!curVal;
          return el('div', { class: 'idf-q' },
            el('div', { class: 'idf-qh' },
              el('span', { class: 'idf-num' + (done ? ' done' : ''), text: done ? '\u2713' : String(num) }),
              el('span', { text: qText })),
            el('div', { class: 'idf-ans' },
              ...opts2.map(([val, lbl, tip, setFn]) => el('button', {
                type: 'button',
                class: 'idf-choice id-qopt' + (curVal === val ? ' on' : ''),
                'aria-pressed': String(curVal === val),
                title: tip || null,
                onclick: () => { setFn(val); render(); },
                text: lbl,
              }))),
            extraEl);
        };
        const sharedWarn = sharedMissingCol ? el('p', { class: 'idf-qnote' },
          tr('Tell Tally which column groups shared rows: '),
          el('button', { type: 'button', class: 'idf-link', onclick: () => { colsDrawerOpen = true; render(); }, text: tr('Edit columns') })) : null;
        rightCol = el('div', { class: 'idf-right' },
          el('div', { class: 'idf-sec' },
            el('h4', { text: tr('Just want the picture?') }),
            el('button', {
              type: 'button',
              class: 'idf-btn secondary',
              'data-act': 'make-figure-only',
              onclick: () => applyCandidate(sel, 'figure', allCols, holderCol),
              text: tr('Make the figure only'),
            })),
          el('div', { class: 'idf-sec idf-sec-test' },
            el('h4', { text: tr('Quick check before running your test') }),
            el('p', { class: 'idf-note', text: askAssigned ? tr('Confirm two things about how your study was done so Tally picks the right test.') : tr('Confirm one thing about how your study was done so Tally picks the right test.') }),
            mkNumQ(1, tr('Does each row stand on its own?'), st.housing, [
              ['alone', tr('Yes, every row is separate'), tr('Each row is an independent subject or observation.'), v => { st.housing = v; }],
              ['shared', tr('No, some belong together'), tr('Rows share a cage, tank, litter, plot, batch, or subject.'), v => { st.housing = v; }],
            ], sharedWarn),
            askAssigned ? mkNumQ(2, tr('Did you decide who went into each group?'), st.assigned, [
              ['treatment', tr('Yes, I chose'), tr('You assigned individuals to each treatment, diet, or dose.'), v => { st.assigned = v; }],
              ['observed', tr('No, they already were'), tr('Existing or natural groups such as sex, age, species, or site.'), v => { st.assigned = v; }],
            ], null) : null,
            el('button', {
              type: 'button',
              class: 'idf-btn primary idf-run',
              'data-act': 'run-test',
              disabled: !ready ? true : null,
              onclick: () => applyCandidate(sel, 'run', allCols, holderCol),
              text: runLabel,
            })));
      }

      mainEl = el('div', { class: 'idf-main idf-step2' },
        backRow,
        el('div', { class: 'idf-grid2' }, leftCol, rightCol));
    }

    /* Slide-out "Your columns" drawer (Fable Picture 3, with smart time-column folding + sample rows toggle) */
    let drawerOverlay = null;
    if (colsDrawerOpen) {
      const timeCols = allCols.filter(isTimeNamed);
      const foldTime = timeCols.length >= 4 && !drawerExpandTime;
      const timeSet = foldTime ? new Set(timeCols.map(c => c.j)) : new Set();
      let foldedEmitted = false;
      const sampleEx = c => c.strs.filter(Boolean).slice(0, 3).join(', ');
      const drawerRows = [];
      for (const c of allCols) {
        if (timeSet.has(c.j)) {
          if (foldedEmitted) continue;
          foldedEmitted = true;
          const allTimeIncl = timeCols.every(x => !st.excluded.has(x.j));
          const u0 = [...new Set(timeCols.map(x => x.unit).filter(Boolean))];
          const spanLabel = `${timeCols[0].base} to ${timeCols[timeCols.length - 1].base}` + (u0.length === 1 ? ` (${u0[0]})` : '');
          drawerRows.push(el('div', { class: 'idf-cer' + (!allTimeIncl ? ' off' : '') },
            el('div', { class: 'idf-cnwrap' },
              el('label', { class: 'idf-cn' },
                el('input', {
                  type: 'checkbox', checked: allTimeIncl,
                  onchange: () => {
                    for (const tc of timeCols) { if (allTimeIncl) st.excluded.add(tc.j); else st.excluded.delete(tc.j); }
                    render();
                  },
                }),
                el('span', { class: 'idf-cn-txt' },
                  el('span', { class: 'idf-nm', text: spanLabel }),
                  el('span', { class: 'idf-ex', text: tr('{n} repeated measurements', { n: timeCols.length }) }))),
              el('button', { type: 'button', class: 'idf-link idf-sm', onclick: () => { drawerExpandTime = true; render(); }, text: tr('Show each column') })),
            el('span', { class: 'idf-role-tag', text: tr('Measurements') })));
          continue;
        }
        const roleSel = el('select', {
          class: 'idf-rsel',
          'aria-label': tr('Role for {c}', { c: c.name }),
          onchange: e => {
            const val = e.target.value;
            st.excluded.delete(c.j);
            st.roles[c.j] = val;
            if (val === 'container') st.housing = 'shared';
            if (val === 'ratio' && t && X() && X().ensure) {
              X().ensure(t);
              if (t.meta.cols[c.j]) t.meta.cols[c.j].info = Object.assign({}, t.meta.cols[c.j].info, { holds: 'measure', sort: 'ratio' });
            }
            render();
          },
        }, ...DRAWER_ROLES.map(([id, lbl]) => el('option', { value: id, text: tr(lbl) })));
        roleSel.value = c.role;
        drawerRows.push(el('div', { class: 'idf-cer' + (c.excluded ? ' off' : '') },
          el('label', { class: 'idf-cn' },
            el('input', {
              type: 'checkbox', checked: !c.excluded,
              onchange: () => { if (st.excluded.has(c.j)) st.excluded.delete(c.j); else st.excluded.add(c.j); render(); },
            }),
            el('span', { class: 'idf-cn-txt' },
              el('span', { class: 'idf-nm', text: c.base + (c.unit ? ` (${c.unit})` : '') }),
              el('span', { class: 'idf-ex', text: sampleEx(c) }))),
          roleSel));
      }

      const { rows: sRows } = sampleRowIndices(t, allCols);
      const sampleTbl = showSampleRows ? el('div', { class: 'idf-dprev' },
        el('table', { class: 'idm-tbl' },
          el('thead', {}, el('tr', {}, el('th', { class: 'idm-rn-h', text: '#' }), ...allCols.map(c => el('th', { text: c.base })))),
          el('tbody', {}, ...sRows.map(({ r }) => el('tr', {}, el('td', { class: 'idm-rn', text: String(r + 1) }), ...allCols.map(c => el('td', { text: c.strs[r] || '' }))))))) : null;

      drawerOverlay = el('div', { class: 'idf-scrim', onclick: e => { if (e.target === e.currentTarget) { colsDrawerOpen = false; render(); } } },
        el('div', { class: 'idf-drawer', role: 'dialog', 'aria-label': tr('Your columns') },
          el('div', { class: 'idf-dhd' },
            el('h3', { text: tr('Your columns') }),
            el('div', { class: 'idf-dacts' },
              includedCount < allCols.length ? el('button', { type: 'button', class: 'idf-link idf-sm', onclick: () => { st.excluded.clear(); render(); }, text: tr('Include all') }) : null,
              el('button', { type: 'button', class: 'idf-link idf-sm', onclick: () => { st.excluded.clear(); st.roles = {}; drawerExpandTime = false; render(); }, text: tr('Reset') }))),
          el('div', { class: 'idf-ceh' }, el('span', { text: tr('Column') }), el('span', { text: tr('Tally reads it as') })),
          el('div', { class: 'idf-dlist' }, ...drawerRows,
            el('button', { type: 'button', class: 'idf-link idf-rowlink', onclick: () => { showSampleRows = !showSampleRows; render(); }, text: showSampleRows ? tr('Hide sample rows') : tr('Show the first 5 rows') }),
            sampleTbl),
          el('div', { class: 'idf-dfoot' },
            el('button', { type: 'button', class: 'idf-btn primary idf-done', onclick: () => { colsDrawerOpen = false; render(); }, text: tr('Done') }))));
    }

    dlg.replaceChildren(...[header, sealedBanner, mainEl, !figureHintOn ? footer : null, drawerOverlay].filter(Boolean));
    if (!figureHintOn) {
      if (curGoal && sel) applyHighlight(sel, st);
      else clearHighlight();
    }
  }

  /* ---- Spacious "Summary table" Pop-Up Modal with Visual Heatmap (Daniel, 13 Dec 2026) ---- */
  function closeSummary() {
    if (sumDlg) {
      if (sumDlg.open) sumDlg.close();
      sumDlg.remove();
      sumDlg = null;
    }
  }
  function openSummary() {
    if (!doc || !doc.body) return;
    close();
    if (root.TallyChecklist && root.TallyChecklist.close) root.TallyChecklist.close();
    closeSummary();
    const t = A() && A().table ? A().table() : null;
    const st = stateFor();
    const allCols = inspectColumns(t, st);
    const numCols = allCols.filter(c => isNumericRole(c.role) && c.nNum >= 1);
    const grpCols = allCols.filter(c => c.role === 'group' && c.uniq.length >= 2 && c.uniq.length <= 20);
    let grpIdx = grpCols.length ? grpCols[0].j : -1;
    let heatOn = true;

    sumDlg = el('dialog', { class: 'dlg sum-dlg', 'aria-label': tr('Summary table') });
    sumDlg.addEventListener('mousedown', e => {
      if (e.target !== sumDlg) return;
      const r = sumDlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSummary();
    });
    sumDlg.addEventListener('cancel', e => { e.preventDefault(); closeSummary(); });
    doc.body.append(sumDlg);

    function renderSummary() {
      if (!sumDlg) return;
      const gCol = grpCols.find(g => g.j === grpIdx) || null;
      const totalRows = allCols.length ? Math.max(...allCols.map(c => c.nStr)) : 0;

      const head = el('div', { class: 'idm-head' },
        el('div', { class: 'idm-htitle' },
          el('h2', { text: tr('Summary table') }),
          el('span', { class: 'idm-sub', text: numCols.length ? tr('{r} rows across {k} numeric columns.', { r: totalRows, k: numCols.length }) : tr('Paste or open numeric data to build a summary table.') })),
        el('button', { type: 'button', class: 'id-close', 'aria-label': tr('Close'), onclick: closeSummary, text: '\u00d7' }));

      if (!numCols.length) {
        sumDlg.replaceChildren(head, el('div', { class: 'idm-empty', text: tr('No numeric columns found yet. Paste or open a datasheet with numbers first.') }),
          el('div', { class: 'sum-foot' }, el('button', { type: 'button', class: 'btn', onclick: closeSummary, text: tr('Close') })));
        return;
      }

      /* Controls strip: Group by + Heatmap toggle */
      const grpSel = el('select', { class: 'id-osel', 'aria-label': tr('Group summary by'), onchange: e => { grpIdx = Number(e.target.value); renderSummary(); } },
        el('option', { value: '-1', text: tr('All rows combined (no split)') }),
        ...grpCols.map(g => el('option', { value: String(g.j), text: g.name })));
      grpSel.value = String(grpIdx);
      const heatCb = el('input', { type: 'checkbox', checked: heatOn, onchange: e => { heatOn = e.target.checked; renderSummary(); } });
      const bar = el('div', { class: 'sum-bar' },
        el('label', { class: 'sum-ctrl' }, el('span', { text: tr('Group by:') }), grpSel),
        el('label', { class: 'sum-ctrl' }, heatCb, el('span', { text: tr('Show heatmap colour scale') })));

      /* Visual heatmap overview */
      const heatWrap = el('div', { class: 'sum-heat' });
      heatWrap.innerHTML = svgHeatmap(t, numCols, gCol, true, true);

      /* Build summary rows + TSV */
      const tableRows = [];
      const tsvLines = [[tr('Outcome'), ...(gCol ? [gCol.base] : []), 'n', tr('Missing'), tr('Mean'), tr('SD'), tr('Median'), tr('IQR (Q1 to Q3)'), tr('Min to Max')].join('\t')];

      for (const c of numCols) {
        const allVals = c.nums.filter(Number.isFinite);
        const colMean = meanOf(allVals), colSd = sdOf(allVals) || 1;
        const groups = gCol
          ? gCol.uniq.map(lv => {
              const vals = [];
              let miss = 0;
              for (let r = 0; r < t.rows; r++) {
                if (gCol.strs[r] !== lv) continue;
                if (Number.isFinite(c.nums[r])) vals.push(c.nums[r]); else miss++;
              }
              return { label: lv, vals, miss };
            })
          : [{ label: tr('All rows'), vals: allVals, miss: Math.max(0, totalRows - allVals.length) }];

        groups.forEach((g, gi) => {
          const s = g.vals.slice().sort((a, b) => a - b);
          const m = meanOf(s), sd = sdOf(s);
          const med = quantileOf(s, 0.5), q1 = quantileOf(s, 0.25), q3 = quantileOf(s, 0.75);
          const lo = s.length ? s[0] : NaN, hi = s.length ? s[s.length - 1] : NaN;
          const z = Number.isFinite(m) && gCol ? Math.max(-1, Math.min(1, (m - colMean) / (1.5 * colSd))) : 0;
          const iqrTxt = Number.isFinite(q1) && Number.isFinite(q3) ? `${fmtTick(q1)} to ${fmtTick(q3)}` : '';
          const rngTxt = Number.isFinite(lo) && Number.isFinite(hi) ? `${fmtTick(lo)} to ${fmtTick(hi)}` : '';
          const mTxt = Number.isFinite(m) ? fmtTick(m) : '';
          const sdTxt = Number.isFinite(sd) ? fmtTick(sd) : '';
          const medTxt = Number.isFinite(med) ? fmtTick(med) : '';
          tsvLines.push([c.name, ...(gCol ? [g.label] : []), String(s.length), String(g.miss), mTxt, sdTxt, medTxt, iqrTxt, rngTxt].join('\t'));

          const meanCellStyle = heatOn && gCol && Number.isFinite(m) ? { backgroundColor: heatColor(z * 0.65), color: heatInk(z * 0.65), fontWeight: '600' } : null;
          tableRows.push(el('tr', { class: gi === 0 ? 'sum-first' : null },
            el('th', { scope: 'row', class: 'sum-col', text: gi === 0 ? c.name : '' }),
            gCol ? el('td', { class: 'sum-grp', text: g.label }) : null,
            el('td', { text: String(s.length) }),
            el('td', { class: g.miss ? 'sum-miss' : null, text: String(g.miss) }),
            el('td', { style: meanCellStyle, text: mTxt || '-' }),
            el('td', { text: sdTxt || '-' }),
            el('td', { text: medTxt || '-' }),
            el('td', { text: iqrTxt || '-' }),
            el('td', { text: rngTxt || '-' })));
        });
      }

      const tblWrap = el('div', { class: 'sum-twrap' },
        el('table', { class: 'sum-tbl' },
          el('thead', {}, el('tr', {},
            el('th', { class: 'sum-col', text: tr('Outcome') }),
            gCol ? el('th', { class: 'sum-grp', text: gCol.base }) : null,
            el('th', { text: 'n' }),
            el('th', { text: tr('Missing') }),
            el('th', { text: tr('Mean') }),
            el('th', { text: tr('SD') }),
            el('th', { text: tr('Median') }),
            el('th', { text: tr('IQR (Q1 to Q3)') }),
            el('th', { text: tr('Min to Max') }))),
          el('tbody', {}, ...tableRows)));

      const copyStatus = el('span', { class: 'sum-copied', 'aria-live': 'polite' });
      const foot = el('div', { class: 'sum-foot' },
        el('button', {
          type: 'button', class: 'btn primary',
          onclick: () => {
            const text = tsvLines.join('\r\n');
            if (A() && A().copy) A().copy(text);
            else if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) root.navigator.clipboard.writeText(text).catch(() => {});
            copyStatus.textContent = tr('Copied table (ready to paste into Word or Excel).');
          }, text: tr('Copy table (Word / Excel)'),
        }),
        el('button', {
          type: 'button', class: 'btn',
          onclick: () => { closeSummary(); if (Q() && Q().pick) Q().pick('desc:summary'); },
          text: tr('Full descriptives & normality'),
        }),
        copyStatus,
        el('button', { type: 'button', class: 'btn sum-close', onclick: closeSummary, text: tr('Close') }));

      const body = el('div', { class: 'sum-body' }, heatOn ? heatWrap : null, tblWrap);
      sumDlg.replaceChildren(head, bar, body, foot);
    }

    renderSummary();
    sumDlg.showModal();
  }

  function show(opts) {
    if (!doc || !doc.body) return;
    figureHintOn = !!(opts && opts.figureHint);
    if (!doc.body.classList.contains('ondata') && A() && A().show) A().show('data');
    if (Q() && Q().guide) Q().guide(false);
    if (root.TallyChecklist && root.TallyChecklist.close) root.TallyChecklist.close();
    closeSummary();
    if (!dlg) {
      dlg = el('dialog', { class: 'dlg id-dlg', 'aria-label': tr('Identify my data') });
      dlg.addEventListener('mousedown', e => {
        if (e.target !== dlg) return;
        const r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      });
      dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
      doc.body.append(dlg);
    }
    open = true;
    hoverKey = '';
    activeGoal = null;
    colsDrawerOpen = false;
    drawerExpandTime = false;
    showSampleRows = false;
    render();
    if (!dlg.open) dlg.showModal();
  }

  function close() {
    open = false;
    figureHintOn = false;
    hoverKey = '';
    activeGoal = null;
    colsDrawerOpen = false;
    clearHighlight();
    if (dlg) {
      if (dlg.open) dlg.close();
      dlg.remove();
      dlg = null;
    }
  }

  function toggle() { if (open) close(); else show(); }

  root.TallyIdentify = { show, close, toggle, openSummary, closeSummary, makeFigureFromSelection, openFigureOnly, openFigureFromCandidate, isOpen: () => open, detectCandidates, inspectColumns, cellNumbers, splitTimeCols, buildFigureGalleryOptions, BUCKETS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
