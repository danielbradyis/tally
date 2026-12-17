/* Oscail Office shared/layout-grid/layout-grid.js
   Generic 2D/3D spatial layout component (rows x columns x shelves/plates) for Tally and Plate.
   Zero external dependencies; strict-CSP safe; host-owned state and translations.
   Global: OscailLayoutGrid (and module.exports for Node tests).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';

  const LIMITS = Object.freeze({ maxLayers: 20, maxRows: 26, maxCols: 36, maxName: 80, maxUnit: 40 });
  const DEFAULT_COLOURS = ['#2563eb', '#d97706', '#059669', '#7c3aed', '#db2777', '#0891b2', '#65a30d', '#dc2626'];
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  const WORDS = Object.freeze([
    'Shelf', 'Plate', 'Clear', 'Randomise', 'Show edges', 'Empty',
    'Every active {place} holds all groups.',
    'Some {places} do not hold every group.',
    'Warning: groups are on separate {places}, so {place} differences cannot be separated from group differences.',
    'Note: some groups sit mostly on the outer edges.',
    '{n} positions assigned across {layers}.',
  ]);

  const clampInt = (v, lo, hi, fallback) => {
    const n = Number(v);
    return Number.isInteger(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const cleanStr = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
  const keyOf = (layer, r, c) => `${layer},${r},${c}`;
  const parseKey = (k) => {
    const m = /^(\d+),(\d+),(\d+)$/.exec(String(k));
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  };

  function rowLabel(r, style) {
    return style === 'alpha' && r >= 0 && r < ALPHA.length ? ALPHA[r] : String(r + 1);
  }
  function colLabel(c) { return String(c + 1); }
  function cellLabel(r, c, style) {
    return style === 'alpha' ? `${rowLabel(r, 'alpha')}${colLabel(c)}` : `R${r + 1}C${c + 1}`;
  }
  function isEdge(r, c, rows, cols) {
    if (rows <= 2 || cols <= 2) return true;
    return r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
  }

  function cleanGroups(groups) {
    if (!Array.isArray(groups)) return [];
    const seen = new Set();
    const out = [];
    groups.forEach((g, idx) => {
      if (!g || typeof g !== 'object') return;
      const id = cleanStr(g.id, 40);
      if (!id || seen.has(id)) return;
      seen.add(id);
      const colour = /^#[0-9a-fA-F]{3,8}$/.test(String(g.colour || '')) ? String(g.colour) : DEFAULT_COLOURS[idx % DEFAULT_COLOURS.length];
      out.push({ id, name: cleanStr(g.name || id, LIMITS.maxName), colour });
    });
    return out;
  }

  function createState(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const layers = clampInt(o.layers, 1, LIMITS.maxLayers, 1);
    const rows = clampInt(o.rows, 1, LIMITS.maxRows, 3);
    const cols = clampInt(o.cols, 1, LIMITS.maxCols, 4);
    const rowStyle = o.rowStyle === 'alpha' ? 'alpha' : 'number';
    const layerPrefix = cleanStr(o.layerPrefix || 'Shelf', 30) || 'Shelf';
    const layerNames = Array.from({ length: layers }, (_, i) =>
      Array.isArray(o.layerNames) && o.layerNames[i] ? cleanStr(o.layerNames[i], 40) : `${layerPrefix} ${i + 1}`
    );
    const groups = cleanGroups(o.groups);
    const validGroup = new Set(groups.map((g) => g.id));
    const cells = {};
    if (o.cells && typeof o.cells === 'object') {
      for (const [k, v] of Object.entries(o.cells)) {
        const pos = parseKey(k);
        if (!pos || pos[0] >= layers || pos[1] >= rows || pos[2] >= cols) continue;
        if (!v || typeof v !== 'object') continue;
        const gid = cleanStr(v.group, 40);
        if (gid && validGroup.size && !validGroup.has(gid)) continue;
        const entry = {};
        if (gid) entry.group = gid;
        const u = cleanStr(v.unit, LIMITS.maxUnit);
        if (u) entry.unit = u;
        const sub = Number(v.subunits);
        if (Number.isInteger(sub) && sub > 0 && sub <= 10000) entry.subunits = sub;
        if (Object.keys(entry).length) cells[k] = entry;
      }
    }
    return { v: 1, layers, rows, cols, rowStyle, layerPrefix, layerNames, groups, cells };
  }

  const PRESETS = Object.freeze({
    shelf: { layers: 3, rows: 3, cols: 4, rowStyle: 'number', layerPrefix: 'Shelf' },
    plate96: { layers: 1, rows: 8, cols: 12, rowStyle: 'alpha', layerPrefix: 'Plate' },
    plate24: { layers: 1, rows: 4, cols: 6, rowStyle: 'alpha', layerPrefix: 'Plate' },
    plate12: { layers: 1, rows: 3, cols: 4, rowStyle: 'alpha', layerPrefix: 'Plate' },
    plate6: { layers: 1, rows: 2, cols: 3, rowStyle: 'alpha', layerPrefix: 'Plate' },
  });

  function preset(name, overrides) {
    const base = PRESETS[name] || PRESETS.shelf;
    return createState(Object.assign({}, base, overrides || {}));
  }

  function cloneState(state) {
    return createState(state);
  }

  function setCells(state, keys, patch) {
    const next = cloneState(state);
    const validGroup = new Set(next.groups.map((g) => g.id));
    for (const k of keys || []) {
      const pos = parseKey(k);
      if (!pos || pos[0] >= next.layers || pos[1] >= next.rows || pos[2] >= next.cols) continue;
      const cur = Object.assign({}, next.cells[k] || {});
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'group')) {
        const gid = cleanStr(patch.group, 40);
        if (!gid) delete cur.group;
        else if (!validGroup.size || validGroup.has(gid)) cur.group = gid;
      }
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'unit')) {
        const u = cleanStr(patch.unit, LIMITS.maxUnit);
        if (u) cur.unit = u; else delete cur.unit;
      }
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'subunits')) {
        const sub = Number(patch.subunits);
        if (Number.isInteger(sub) && sub > 0 && sub <= 10000) cur.subunits = sub; else delete cur.subunits;
      }
      if (Object.keys(cur).length) next.cells[k] = cur;
      else delete next.cells[k];
    }
    return next;
  }

  function clearCells(state, keys) {
    const next = cloneState(state);
    for (const k of keys || []) delete next.cells[k];
    return next;
  }

  /* Design balance & confounding check:
     - shelfConfounded: >= 2 groups placed across >= 2 active layers, and NO layer holds more than one group
     - edgeImbalance: >= 2 groups with >= 2 cells each, grid has interior cells (rows >= 3 && cols >= 3),
       and max(edgeShare) - min(edgeShare) >= 0.40 */
  function analyse(state) {
    const s = createState(state);
    const countsByGroup = {};
    const edgeByGroup = {};
    const layersByGroup = {};
    const countsByLayer = Array.from({ length: s.layers }, () => ({}));
    const unitsByGroup = {};
    let totalAssigned = 0;
    let totalSubunits = 0;

    for (const [k, cell] of Object.entries(s.cells)) {
      if (!cell.group) continue;
      const pos = parseKey(k);
      if (!pos) continue;
      const [l, r, c] = pos;
      const g = cell.group;
      totalAssigned++;
      totalSubunits += cell.subunits || 1;
      countsByGroup[g] = (countsByGroup[g] || 0) + 1;
      if (!edgeByGroup[g]) edgeByGroup[g] = { edge: 0, interior: 0 };
      if (isEdge(r, c, s.rows, s.cols)) edgeByGroup[g].edge++;
      else edgeByGroup[g].interior++;
      if (!layersByGroup[g]) layersByGroup[g] = new Set();
      layersByGroup[g].add(l);
      countsByLayer[l][g] = (countsByLayer[l][g] || 0) + 1;
      if (cell.unit) {
        if (!unitsByGroup[g]) unitsByGroup[g] = new Set();
        unitsByGroup[g].add(cell.unit);
      }
    }

    const activeGroups = Object.keys(countsByGroup);
    const expectedGroups = s.groups.length ? s.groups.map((g) => g.id) : activeGroups;
    const activeLayers = countsByLayer.filter((m) => Object.keys(m).length > 0);
    const sharedLayers = countsByLayer.filter((m) => Object.keys(m).length >= 2).length;
    const shelfConfounded = activeGroups.length >= 2 && activeLayers.length >= 2 && sharedLayers === 0;
    const allGroupsEveryLayer = expectedGroups.length >= 2 && activeLayers.length >= 2
      && activeLayers.every((m) => expectedGroups.every((g) => (m[g] || 0) > 0));

    const edgeShareByGroup = {};
    const shares = [];
    for (const g of activeGroups) {
      const e = edgeByGroup[g];
      const sh = e.edge / (e.edge + e.interior);
      edgeShareByGroup[g] = Math.round(sh * 1000) / 1000;
      if (countsByGroup[g] >= 2) shares.push(sh);
    }
    const hasInterior = s.rows >= 3 && s.cols >= 3;
    const edgeSpread = shares.length >= 2 ? Math.max(...shares) - Math.min(...shares) : 0;
    const edgeImbalance = hasInterior && edgeSpread >= 0.4;

    const nestedUnits = {};
    for (const g of activeGroups) nestedUnits[g] = unitsByGroup[g] ? unitsByGroup[g].size : countsByGroup[g];

    return {
      totalSlots: s.layers * s.rows * s.cols,
      totalAssigned,
      totalSubunits,
      activeGroups,
      countsByGroup,
      nestedUnits,
      countsByLayer,
      sharedLayers,
      shelfConfounded,
      allGroupsEveryLayer,
      edgeShareByGroup,
      edgeImbalance,
    };
  }

  /* Deterministic PRNG (Mulberry32) for reproducible randomisation in sealed Experimental Design plans */
  function mulberry32(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* a fresh seed from the browser's or Node's secure generator, never the clock */
  function newSeed() {
    const c = root.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : null);
    if (!c || typeof c.getRandomValues !== 'function') throw new Error('no secure random generator');
    return c.getRandomValues(new Uint32Array(1))[0] || 1;
  }
  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  /* Randomises group placement across layers while balancing groups within each layer
     and (when balanceEdges !== false) balancing edge vs interior positions. */
  function randomise(state, opts) {
    const s = cloneState(state);
    const o = opts && typeof opts === 'object' ? opts : {};
    const groups = s.groups.map((g) => g.id);
    if (!groups.length) return s;
    const rnd = mulberry32(o.seed != null ? o.seed : newSeed());   /* never a fixed seed: a draw without a recorded seed is still a fresh one */
    const balanceEdges = o.balanceEdges !== false;
    s.cells = {};

    for (let l = 0; l < s.layers; l++) {
      const edgePos = [];
      const intPos = [];
      for (let r = 0; r < s.rows; r++) {
        for (let c = 0; c < s.cols; c++) {
          if (isEdge(r, c, s.rows, s.cols)) edgePos.push([r, c]);
          else intPos.push([r, c]);
        }
      }
      const assignPool = (pool, offset) => {
        const spots = shuffle(pool, rnd);
        const order = shuffle(groups, rnd);
        spots.forEach(([r, c], idx) => {
          const g = order[(idx + offset) % order.length];
          s.cells[keyOf(l, r, c)] = { group: g };
        });
      };
      if (balanceEdges && intPos.length > 0) {
        assignPool(edgePos, l);
        assignPool(intPos, l);
      } else {
        assignPool(edgePos.concat(intPos), l);
      }
    }
    return s;
  }

  const escXml = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* Clean standalone inline SVG diagram of all layers/shelves for Word/PDF reports */
  function toSvg(state, opts) {
    const s = createState(state);
    const o = opts && typeof opts === 'object' ? opts : {};
    const cellW = clampInt(o.cellW, 24, 90, 60);
    const cellH = clampInt(o.cellH, 20, 70, 42);
    const gap = 4, pad = 16, hdrW = 28, hdrH = 22, titleH = 22, layerGap = 22;
    const groupMap = Object.fromEntries(s.groups.map((g) => [g.id, g]));
    const gridW = hdrW + s.cols * (cellW + gap);
    const gridH = titleH + hdrH + s.rows * (cellH + gap);
    const legendH = s.groups.length && !o.noLegend ? 28 : 0;
    const width = pad * 2 + gridW;
    const height = pad * 2 + s.layers * gridH + (s.layers - 1) * layerGap + legendH;

    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Layout grid">`,
      `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`,
    ];

    for (let l = 0; l < s.layers; l++) {
      const oy = pad + l * (gridH + layerGap);
      parts.push(`<text x="${pad}" y="${oy + 15}" font-family="sans-serif" font-size="13" font-weight="600" fill="#1e293b">${escXml(s.layerNames[l])}</text>`);
      for (let c = 0; c < s.cols; c++) {
        const cx = pad + hdrW + c * (cellW + gap) + cellW / 2;
        parts.push(`<text x="${cx}" y="${oy + titleH + 14}" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#475569">${escXml(colLabel(c))}</text>`);
      }
      for (let r = 0; r < s.rows; r++) {
        const cy = oy + titleH + hdrH + r * (cellH + gap);
        parts.push(`<text x="${pad + hdrW - 6}" y="${cy + cellH / 2 + 4}" text-anchor="end" font-family="sans-serif" font-size="12" fill="#475569">${escXml(rowLabel(r, s.rowStyle))}</text>`);
        for (let c = 0; c < s.cols; c++) {
          const cx = pad + hdrW + c * (cellW + gap);
          const cell = s.cells[keyOf(l, r, c)];
          const g = cell && cell.group ? groupMap[cell.group] : null;
          const fill = g ? g.colour : '#f8fafc';
          const fillOp = g ? '0.20' : '1';
          const stroke = g ? g.colour : '#7b8794';   /* an empty cell's edge at least 3:1 against its fill (WCAG 1.4.11) */
          const dash = o.showEdges && isEdge(r, c, s.rows, s.cols) ? ' stroke-dasharray="3 2"' : '';
          parts.push(`<rect x="${cx}" y="${cy}" width="${cellW}" height="${cellH}" rx="4" fill="${escXml(fill)}" fill-opacity="${fillOp}" stroke="${escXml(stroke)}" stroke-width="1.2"${dash}/>`);
          if (g && !o.noGroupLabel) {
            const label = g.name.length > 7 ? g.name.slice(0, 6) + '\u2026' : g.name;
            parts.push(`<text x="${cx + cellW / 2}" y="${cy + (cell.unit ? 15 : cellH / 2 + 4)}" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="600" fill="#0f172a">${escXml(label)}</text>`);
          }
          if (cell && cell.unit) {
            const u = cell.unit.length > 8 ? cell.unit.slice(0, 7) + '\u2026' : cell.unit;
            parts.push(`<text x="${cx + cellW / 2}" y="${o.noGroupLabel ? cy + cellH / 2 + 4 : cy + cellH - 6}" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#334155">${escXml(u)}</text>`);
          }
        }
      }
    }

    if (s.groups.length && !o.noLegend) {
      let lx = pad;
      const ly = height - pad - 8;
      for (const g of s.groups) {
        parts.push(`<rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${escXml(g.colour)}"/>`);
        parts.push(`<text x="${lx + 14}" y="${ly}" font-family="sans-serif" font-size="12" fill="#1e293b">${escXml(g.name)}</text>`);
        lx += 24 + g.name.length * 7.5;
      }
    }

    parts.push('</svg>');
    return parts.join('\n');
  }

  /* The place word is the layer prefix ("Shelf", "Plate", or the user's own word); the status sentences use it, so nothing says
     "shelf" about a fume hood. One copy for the widget and for the Plan's summary. */
  function placeWords(state, tr) {
    const t = typeof tr === 'function' ? tr : (x, v) => String(x).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? String(v[k]) : m));
    const one = String(state.layerPrefix || 'Shelf').toLowerCase();
    const many = one === 'shelf' ? t('shelves') : one === 'plate' ? t('plates') : /(s|x|ch|sh)$/.test(one) ? one + 'es' : /[^aeiou]y$/.test(one) ? one.slice(0, -1) + 'ies' : one + 's';
    return { one, many };
  }
  function statusNotes(state, report, tr) {
    const t = typeof tr === 'function' ? tr : (x, v) => String(x).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? String(v[k]) : m));
    const w = placeWords(state, t), v = { place: w.one, places: w.many };
    const layerLabel = state.layers === 1 ? `1 ${w.one}` : `${state.layers} ${w.many}`;
    const notes = [t('{n} positions assigned across {layers}.', { n: report.totalAssigned, layers: layerLabel })];
    if (report.shelfConfounded) notes.push(t('Warning: groups are on separate {places}, so {place} differences cannot be separated from group differences.', v));
    else if (report.allGroupsEveryLayer) notes.push(t('Every active {place} holds all groups.', v));
    else if (state.layers > 1 && report.activeGroups.length >= 2) notes.push(t('Some {places} do not hold every group.', v));
    if (report.edgeImbalance) notes.push(t('Note: some groups sit mostly on the outer edges.'));
    return notes;
  }

  /* Interactive DOM widget: OscailLayoutGrid.create({ state, tr, onChange, readOnly }) */
  function create(options) {
    const doc = (options && options.document) || (typeof document !== 'undefined' ? document : null);
    if (!doc) throw new Error('OscailLayoutGrid.create requires a DOM document');
    const tr = (options && typeof options.tr === 'function')
      ? options.tr
      : (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? String(v[k]) : m));
    let state = createState(options && options.state);
    const readOnly = !!(options && options.readOnly);
    const onChange = options && typeof options.onChange === 'function' ? options.onChange : null;

    let activeLayer = 0;
    let activeGroup = state.groups[0] ? state.groups[0].id : '';
    let showEdges = false;
    let selected = new Set();
    let dragStart = null;
    let isDragging = false;
    let lastSeed = null;

    const el = doc.createElement('div');
    el.className = 'olg-root';

    const emit = () => {
      if (onChange) onChange(cloneState(state), analyse(state));
    };

    const rectKeys = (l, r0, c0, r1, c1) => {
      const out = [];
      for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++) {
        for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) out.push(keyOf(l, r, c));
      }
      return out;
    };

    const applyTo = (keys, groupId) => {
      if (readOnly || !keys.length) return;
      state = groupId ? setCells(state, keys, { group: groupId }) : clearCells(state, keys);
      emit();
      render();
    };

    function mkBtn(text, opts2) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'olg-btn';
      if (opts2 && opts2.swatch) {
        const sw = doc.createElement('span');
        sw.className = 'olg-swatch';
        sw.style.background = opts2.swatch;
        b.appendChild(sw);
      }
      b.appendChild(doc.createTextNode(text));
      if (opts2 && opts2.pressed != null) b.setAttribute('aria-pressed', String(!!opts2.pressed));
      if (opts2 && opts2.selected != null) b.setAttribute('aria-selected', String(!!opts2.selected));
      if (opts2 && opts2.onClick) b.addEventListener('click', opts2.onClick);
      return b;
    }

    function render() {
      el.replaceChildren();
      const groupMap = Object.fromEntries(state.groups.map((g) => [g.id, g]));

      const bar = doc.createElement('div');
      bar.className = 'olg-bar';

      // Layer / shelf tabs
      if (state.layers > 1) {
        const tabs = doc.createElement('div');
        tabs.className = 'olg-tabs';
        tabs.setAttribute('role', 'tablist');
        state.layerNames.forEach((name, idx) => {
          const b = mkBtn(name, {
            selected: idx === activeLayer,
            onClick: () => { activeLayer = idx; selected.clear(); render(); },
          });
          b.setAttribute('role', 'tab');
          tabs.appendChild(b);
        });
        bar.appendChild(tabs);
      }

      // Group palette
      if (!readOnly && state.groups.length) {
        const pal = doc.createElement('div');
        pal.className = 'olg-palette';
        state.groups.forEach((g) => {
          pal.appendChild(mkBtn(g.name, {
            swatch: g.colour,
            pressed: activeGroup === g.id,
            onClick: () => {
              activeGroup = g.id;
              if (selected.size) { applyTo([...selected], g.id); selected.clear(); }
              else render();
            },
          }));
        });
        pal.appendChild(mkBtn(tr('Clear'), {
          pressed: activeGroup === '',
          onClick: () => {
            activeGroup = '';
            if (selected.size) { applyTo([...selected], ''); selected.clear(); }
            else render();
          },
        }));
        bar.appendChild(pal);
      }

      // Utility actions
      const actions = doc.createElement('div');
      actions.className = 'olg-actions';
      actions.appendChild(mkBtn(tr('Show edges'), {
        pressed: showEdges,
        onClick: () => { showEdges = !showEdges; render(); },
      }));
      if (!readOnly && state.groups.length && !!(options && options.randomise === true)   /* off unless asked: a host that has its own recorded randomiser (shared/allocation) must not offer a second, unrecorded one */) {
        actions.appendChild(mkBtn(tr('Randomise'), {
          onClick: () => {
            lastSeed = newSeed();
            state = randomise(state, { seed: lastSeed, balanceEdges: true });
            selected.clear();
            emit();
            render();
          },
        }));
      }
      bar.appendChild(actions);
      el.appendChild(bar);

      // 2D CSS Grid
      const wrap = doc.createElement('div');
      wrap.className = 'olg-grid-wrap';
      const grid = doc.createElement('div');
      grid.className = 'olg-grid';
      grid.setAttribute('role', 'grid');
      grid.style.gridTemplateColumns = `28px repeat(${state.cols}, minmax(44px, 1fr))`;

      const corner = doc.createElement('div');
      corner.className = 'olg-hdr';
      grid.appendChild(corner);
      for (let c = 0; c < state.cols; c++) {
        const ch = doc.createElement('div');
        ch.className = 'olg-hdr';
        ch.textContent = colLabel(c);
        grid.appendChild(ch);
      }

      for (let r = 0; r < state.rows; r++) {
        const rh = doc.createElement('div');
        rh.className = 'olg-hdr';
        rh.textContent = rowLabel(r, state.rowStyle);
        grid.appendChild(rh);

        for (let c = 0; c < state.cols; c++) {
          const k = keyOf(activeLayer, r, c);
          const cellData = state.cells[k];
          const g = cellData && cellData.group ? groupMap[cellData.group] : null;
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'olg-cell';
          btn.dataset.key = k;
          btn.dataset.row = String(r);
          btn.dataset.col = String(c);
          btn.setAttribute('aria-label', `${state.layerNames[activeLayer]} ${cellLabel(r, c, state.rowStyle)}: ${g ? g.name : tr('Empty')}`);
          if (showEdges && isEdge(r, c, state.rows, state.cols)) btn.classList.add('is-edge-shown');
          if (selected.has(k)) btn.classList.add('is-selected');
          if (g) {
            btn.style.background = `${g.colour}22`;
            btn.style.borderColor = g.colour;
            const gn = doc.createElement('span');
            gn.className = 'olg-cell-group';
            gn.textContent = g.name;
            btn.appendChild(gn);
          }   /* an empty cell shows nothing: its position is in the row and column headings and in its label */
          if (cellData && cellData.unit) {
            const un = doc.createElement('span');
            un.className = 'olg-cell-unit';
            un.textContent = cellData.unit;
            btn.appendChild(un);
          }

          btn.addEventListener('pointerdown', (e) => {
            if (readOnly) return;
            e.preventDefault();
            if (e.shiftKey && dragStart) {
              selected = new Set(rectKeys(activeLayer, dragStart[0], dragStart[1], r, c));
              applyTo([...selected], activeGroup);
              selected.clear();
              return;
            }
            dragStart = [r, c];
            isDragging = true;
            selected = new Set([k]);
          });
          btn.addEventListener('pointerenter', () => {
            if (!isDragging || !dragStart) return;
            selected = new Set(rectKeys(activeLayer, dragStart[0], dragStart[1], r, c));
            grid.querySelectorAll('.olg-cell').forEach((node) => {
              node.classList.toggle('is-selected', selected.has(node.dataset.key));
            });
          });
          btn.addEventListener('keydown', (e) => {
            if (readOnly) return;
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              applyTo([k], activeGroup);
            }
          });
          grid.appendChild(btn);
        }
      }
      wrap.appendChild(grid);
      el.appendChild(wrap);

      // Live design status bar
      const report = analyse(state);
      const status = doc.createElement('div');
      status.className = 'olg-status' + (report.shelfConfounded || report.edgeImbalance ? ' is-warn' : '');
      const notes = statusNotes(state, report, tr);
      status.textContent = notes.join(' ');
      el.appendChild(status);
    }

    const onUp = () => {
      if (!isDragging) return;
      isDragging = false;
      const keys = [...selected];
      selected.clear();
      if (keys.length) applyTo(keys, activeGroup);
    };
    if (doc.addEventListener) doc.addEventListener('pointerup', onUp);

    render();

    return {
      el,
      getState: () => cloneState(state),
      setState: (next) => { state = createState(next); activeLayer = Math.min(activeLayer, state.layers - 1); selected.clear(); render(); },
      analyse: () => analyse(state),
      lastSeed: () => lastSeed,
      toSvg: (opts2) => toSvg(state, opts2),
      destroy: () => { if (doc.removeEventListener) doc.removeEventListener('pointerup', onUp); el.replaceChildren(); },
    };
  }

  const api = {
    VERSION: '1.0',
    LIMITS,
    PRESETS,
    words: () => WORDS.slice(),
    rowLabel,
    colLabel,
    cellLabel,
    isEdge,
    createState,
    preset,
    setCells,
    clearCells,
    analyse,
    randomise,
    toSvg,
    placeWords,
    statusNotes,
    mulberry32,
    newSeed,
    create,
  };

  root.OscailLayoutGrid = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
