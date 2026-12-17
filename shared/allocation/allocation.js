/* Oscail Office shared/allocation/allocation.js
   Random allocation of units (or whole holders) to groups, with the places they sit in, a measuring order and neutral blinding
   codes. Pure functions: no page, no storage, no network. Same seed, same list.
   Global: OscailAllocation (and module.exports for Node tests). Depends on nothing; with shared/layout-grid it fills a layout.
   Refusals and warnings are returned as { id, vars } so the host can put them through its own tr().
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';

  const PRNG = Object.freeze({ name: 'mulberry32', version: 1 });
  const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';   /* no I, L or O: they read as 1 and 0 */
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const METHODS = Object.freeze(['simple', 'blocked', 'stratified', 'rcbd', 'latin_square', 'factorial', 'crossover']);

  /* ---- random numbers: a seed from the secure generator, then the same stream every time ---- */
  function newSeed() {
    const c = root.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : null);
    if (!c || typeof c.getRandomValues !== 'function') throw new Error('no secure random generator');
    return c.getRandomValues(new Uint32Array(1))[0] || 1;
  }
  function prng(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  const clean = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 80);
  const fail = (reason, vars, extra) => Object.assign({ ok: false, reason, vars: vars || {} }, extra || {});
  const sum = a => a.reduce((s, x) => s + x, 0);

  /* ---- the building block: group indices for n entities in permuted blocks ---- */
  function permutedBlocks(n, ratio, rnd, blockSize, vary) {
    const base = sum(ratio), out = [];
    const block = size => {
      const b = [];
      ratio.forEach((r, gi) => { for (let i = 0; i < (r * size) / base; i++) b.push(gi); });
      return shuffle(b, rnd);
    };
    const m0 = Math.max(1, Math.round(blockSize / base));
    while (out.length < n) {
      const pick = vary ? m0 * (1 + Math.floor(rnd() * 2)) : m0;   /* one or two blocks, chosen at random */
      const full = Math.floor((n - out.length) / base);   /* only a size that fits what is left, so no block is cut short */
      out.push(...block((full > 0 ? Math.min(pick, full) : 1) * base).slice(0, n - out.length));
    }
    return out;
  }
  /* exact group sizes (largest remainder), shuffled: complete randomisation with the sizes fixed */
  function simpleSizes(n, ratio, rnd) {
    const base = sum(ratio), exact = ratio.map(r => (n * r) / base), size = exact.map(Math.floor);
    let left = n - sum(size);
    exact.map((x, i) => [x - Math.floor(x), rnd(), i]).sort((p, q) => q[0] - p[0] || q[1] - p[1]).forEach(([, , i]) => { if (left > 0) { size[i]++; left--; } });
    const all = [];
    size.forEach((c, gi) => { for (let i = 0; i < c; i++) all.push(gi); });
    return shuffle(all, rnd);
  }

  /* groups for several cells (places, blocks, strata) at once: inside each cell only FULL blocks of sum(ratio) (several at a time when the
     block size is larger or varies, as long as they fit), so every group is in every cell that can hold one. The few left over in
     each cell (fewer than one block) are pooled by pool key and given out as one more permuted block, so overall group sizes stay
     within one (or within the ratio). cells: [{ idx: [entity indices], pool: key }]; fills groupOf. */
  function balanceCells(cells, ratio, rnd, groupOf, blockSize, vary) {
    const base = sum(ratio), m0 = Math.max(1, Math.round(blockSize / base)), left = new Map();
    const block = size => { const b = []; ratio.forEach((r, gi) => { for (let i = 0; i < (r * size) / base; i++) b.push(gi); }); return shuffle(b, rnd); };
    cells.forEach(cell => {
      const slots = shuffle(cell.idx, rnd);
      let full = Math.floor(slots.length / base), at = 0;
      while (full > 0) {
        const m = Math.min(full, vary ? m0 * (1 + Math.floor(rnd() * 2)) : m0);
        block(m * base).forEach(g => { groupOf[slots[at++]] = g; });
        full -= m;
      }
      if (at < slots.length) { if (!left.has(cell.pool)) left.set(cell.pool, []); left.get(cell.pool).push(...slots.slice(at)); }
    });
    left.forEach(slots => {
      const seq = [];
      while (seq.length < slots.length) seq.push(...block(base));
      shuffle(slots, rnd).forEach((i, j) => { groupOf[i] = seq[j]; });
    });
  }

  /* ---- Williams designs: sequences balanced for period and for what follows what ---- */
  function williams(k) {
    if (k === 2) return [[0, 1], [1, 0]];
    const first = [0];
    for (let lo = 1, hi = k - 1; first.length < k; ) { first.push(lo++); if (first.length < k) first.push(hi--); }
    const rows = Array.from({ length: k }, (_, i) => first.map(x => (x + i) % k));
    return k % 2 ? rows.concat(rows.map(r => r.slice().reverse())) : rows;
  }
  /* a Latin square drawn at random: filled cell by cell in random order of symbols (back-tracking), so it is not only the cyclic square;
     then rows, columns and symbols are permuted (Fisher and Yates 1938). Falls back to the cyclic square for a very large k. */
  function latinSquare(k, rnd) {
    const range = () => Array.from({ length: k }, (_, i) => i);
    const g = Array.from({ length: k }, () => Array(k).fill(-1));
    let steps = 0;
    const fill = pos => {
      if (pos === k * k) return true;
      if (++steps > 200000) return false;
      const r = Math.floor(pos / k), c = pos % k;
      for (const v of shuffle(range(), rnd)) {
        let ok = true;
        for (let j = 0; j < c && ok; j++) if (g[r][j] === v) ok = false;
        for (let i = 0; i < r && ok; i++) if (g[i][c] === v) ok = false;
        if (ok) { g[r][c] = v; if (fill(pos + 1)) return true; g[r][c] = -1; }
      }
      return false;
    };
    const base = fill(0) ? g : range().map(r => range().map(c => (r + c) % k));
    const rows = shuffle(range(), rnd), cols = shuffle(range(), rnd), sym = shuffle(range(), rnd);
    return rows.map(r => cols.map(c => sym[base[r][c]]));
  }

  /* ---- places: deal the entities into places, then balance the groups inside each place ---- */
  function dealToPlaces(n, places, rnd, k) {
    const total = sum(places.map(p => p.capacity));
    if (n > total) return fail('too-many-units', { n, capacity: total });
    if (places.some(p => p.capacity < k)) return fail('groups-exceed-places', { k, capacity: Math.min(...places.map(p => p.capacity)) }, { nearest: { minCapacity: k, places: Math.max(1, Math.min(places.length, Math.floor(n / k))) } });
    const size = places.map(() => Math.floor(n / places.length));
    let left = n - sum(size);
    for (const i of shuffle(places.map((_, i) => i), rnd)) if (left > 0 && size[i] < places[i].capacity) { size[i]++; left--; }
    while (left > 0) { const i = size.findIndex((s, j) => s < places[j].capacity); size[i]++; left--; }
    if (size.some(s => s > 0 && s < k)) {
      const fits = Math.floor(n / k);
      return fail('groups-exceed-places', { k, places: places.length, size: Math.min(...size.filter(s => s > 0)) }, { nearest: { places: Math.max(1, Math.min(places.length - 1, fits)), minCapacity: k } });
    }
    return { size };
  }

  const cellLabel = (r, c, style) => (style === 'alpha' ? `${ALPHA[r] || r + 1}${c + 1}` : `R${r + 1}C${c + 1}`);
  const isEdge = (r, c, rows, cols) => (rows <= 2 || cols <= 2) || r === 0 || r === rows - 1 || c === 0 || c === cols - 1;

  /* places from a layout grid state: every shelf, rack or plate is one place of rows x columns positions */
  function placesFromLayout(state) {
    const s = state || {}, layers = Number(s.layers) || 1, cap = (Number(s.rows) || 1) * (Number(s.cols) || 1);
    return Array.from({ length: layers }, (_, i) => ({ id: (s.layerNames && s.layerNames[i]) || `${s.layerPrefix || 'Shelf'} ${i + 1}`, label: (s.layerNames && s.layerNames[i]) || `${s.layerPrefix || 'Shelf'} ${i + 1}`, capacity: cap, layer: i }));
  }

  /* give every item a position on its shelf: positions chosen at random, then the groups dealt round the edge and the interior
     alike, so no group sits mostly on the rim */
  function fillLayout(list, state, groups, rnd) {
    const rows = state.rows, cols = state.cols, cells = {};
    const layers = placesFromLayout(state);
    layers.forEach(pl => {
      const here = list.filter(x => x.place === pl.id);
      if (!here.length) return;
      const spots = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) spots.push([r, c]);
      const chosen = shuffle(spots, rnd).slice(0, here.length).sort((p, q) => Number(isEdge(q[0], q[1], rows, cols)) - Number(isEdge(p[0], p[1], rows, cols)));
      const byGroup = {};
      shuffle(here, rnd).forEach(x => { (byGroup[x.group] = byGroup[x.group] || []).push(x); });
      const queues = shuffle(groups.filter(g => byGroup[g]), rnd);
      const order = [];
      while (order.length < here.length) queues.forEach(g => { if (byGroup[g].length) order.push(byGroup[g].shift()); });
      order.forEach((x, i) => {
        const [r, c] = chosen[i];
        x.position = cellLabel(r, c, state.rowStyle);
        cells[`${pl.layer},${r},${c}`] = { group: x.group, unit: String(x.id).slice(0, 40) };
      });
    });
    return Object.assign({}, state, { groups: groups.map(g => ({ id: g, name: g })), cells });
  }

  /* ---- the generator ----
     allocate({ method, groups, ratio, units, factors, treatments, blockSize, varyBlocks, places | layout, seed, date })
       units: ids, or { id, holder?, stratum?, block? }; a holder makes the holder the unit that is allocated, with its units nested.
     returns { ok: true, allocation, layout?, warnings } or { ok: false, reason, vars, nearest? } */
  function allocate(o) {
    o = o || {};
    const method = METHODS.includes(o.method) ? o.method : 'blocked';   /* recorded as 'blocked_varying' when the block size varies */
    const seed = Number.isInteger(o.seed) && o.seed > 0 ? o.seed >>> 0 : newSeed();
    const rnd = prng(seed), warnings = [];
    let groups = (Array.isArray(o.groups) ? o.groups : []).map(g => clean(g, 80)).filter(Boolean);
    let ratio = Array.isArray(o.ratio) && o.ratio.length === groups.length && o.ratio.every(r => Number.isInteger(r) && r > 0) ? o.ratio.slice() : null;
    let factors = null, treatments = null, seqs = null;

    if (method === 'factorial') {
      factors = (o.factors || []).map(f => ({ name: clean(f.name, 40), levels: (f.levels || []).map(l => clean(l, 40)).filter(Boolean) })).filter(f => f.levels.length >= 2);
      if (factors.length < 2) return fail('factors');
      groups = factors.reduce((cells, f) => cells.flatMap(c => f.levels.map(l => (c ? `${c}, ` : '') + (f.name ? `${f.name} ${l}` : l))), ['']);
    } else if (method === 'crossover') {
      treatments = (o.treatments || o.groups || []).map(g => clean(g, 80)).filter(Boolean);
      if (treatments.length < 2) return fail('groups');
      seqs = williams(treatments.length).map(r => r.map(i => treatments[i]));
      groups = seqs.map(s => s.join(' > '));
    }
    if (groups.length < 2 || new Set(groups).size !== groups.length) return fail('groups');
    if (!ratio || method === 'latin_square' || method === 'rcbd' || method === 'factorial' || method === 'crossover') ratio = groups.map(() => 1);
    const base = sum(ratio);

    /* entities: the units, or the holders that carry them */
    let raw = Array.isArray(o.units) ? o.units : Array.from({ length: Math.max(0, Number(o.n) || 0) }, (_, i) => `${o.prefix || 'U'}${String(i + 1).padStart(2, '0')}`);
    raw = raw.map(u => (u && typeof u === 'object' ? u : { id: u })).map(u => ({ id: clean(u.id, 60), holder: u.holder ? clean(u.holder, 60) : '', stratum: u.stratum != null ? clean(u.stratum, 60) : '', block: u.block != null ? clean(u.block, 60) : '' }));
    if (!raw.length) return fail('no-units');
    if (raw.some(u => !u.id) || new Set(raw.map(u => u.id)).size !== raw.length) return fail('unit-ids');
    const holders = raw.some(u => u.holder);
    let ents;
    if (holders) {
      const byH = new Map();
      raw.forEach(u => { const h = u.holder || u.id; if (!byH.has(h)) byH.set(h, { id: h, holder: h, units: [], stratum: u.stratum, block: u.block }); byH.get(h).units.push(u.id); });
      ents = [...byH.values()];
    } else ents = raw.map(u => ({ id: u.id, stratum: u.stratum, block: u.block }));
    const n = ents.length;

    let blockSize = Number.isInteger(o.blockSize) && o.blockSize > 0 ? o.blockSize : base;
    if (blockSize % base !== 0) return fail('block-size', { size: blockSize, groups: base });
    if (method === 'rcbd') blockSize = base;   /* a randomised complete block holds every group once: no larger, no varying */
    const vary = !!o.varyBlocks && method !== 'rcbd';

    const layout = o.layout && typeof o.layout === 'object' ? o.layout : null;
    const places = layout ? placesFromLayout(layout) : (Array.isArray(o.places) ? o.places.map(p => ({ id: clean(p.id, 60), label: clean(p.label || p.id, 60), capacity: Math.max(1, Math.floor(Number(p.capacity) || 1)) })).filter(p => p.id) : null);
    const blocks = [];
    let constrained = false, groupOf = null, extra = null, ran = method;

    /* strata (or complete blocks): full blocks inside each, the leftovers of a stratum pooled; with places the cells are stratum x place */
    const cellsBy = (key, poolKey) => {
      const sets = new Map();
      ents.forEach((e, i) => { const k = key(e, i); if (!sets.has(k)) sets.set(k, { idx: [], pool: poolKey(e, i) }); sets.get(k).idx.push(i); });
      return [...sets.values()];
    };
    const warnThin = cells => {
      if (cells.some(c => c.idx.length < 2 * base)) warnings.push({ id: 'strata-thin', vars: { strata: new Set(ents.map(e => e.stratum || '-')).size, groups: groups.length, n } });
      const strata = new Set(ents.map(e => e.stratum || '-')).size;
      if (strata * groups.length * 2 >= n / groups.length) warnings.push({ id: 'strata-many', vars: { strata, groups: groups.length, n, perArm: Math.round((n / groups.length) * 10) / 10 } });
    };

    if (method === 'latin_square') {
      const k = groups.length;
      if (n !== k * k) return fail('latin-size', { k, need: k * k, have: n });
      const sq = latinSquare(k, rnd);
      groupOf = ents.map((_, i) => sq[Math.floor(i / k)][i % k]);
      extra = ents.map((_, i) => ({ row: Math.floor(i / k), col: i % k }));
      blocks.push('row', 'column'); constrained = true;
    } else if (places) {
      if (method === 'rcbd') return fail('rcbd-places');
      if (!places.length) return fail('no-places');
      const dealt = dealToPlaces(n, places, rnd, base);
      if (dealt.ok === false) return dealt;
      /* the entities go to places at random (stratum by stratum when stratified, so each stratum is spread over the places) */
      const put = Array(n);
      const strat = method === 'stratified';
      const groupsOfEnts = strat ? cellsBy(e => e.stratum || '-', () => '').map(c => c.idx) : [ents.map((_, i) => i)];
      const slotsLeft = dealt.size.slice(), order = shuffle(places.map((_, i) => i), rnd);
      const pickPlace = () => { let best = -1; for (const pi of order) if (slotsLeft[pi] > 0 && (best < 0 || slotsLeft[pi] > slotsLeft[best])) best = pi; return best; };
      if (strat) groupsOfEnts.forEach(idx => shuffle(idx, rnd).forEach(i => { const pi = pickPlace(); slotsLeft[pi]--; put[i] = pi; }));
      else { const at = shuffle(ents.map((_, i) => i), rnd); let q = 0; order.forEach(pi => { for (let j = 0; j < dealt.size[pi]; j++) put[at[q++]] = pi; }); }
      groupOf = Array(n);
      const cells = cellsBy((e, i) => `${strat ? e.stratum || '-' : ''}|${put[i]}`, e => (strat ? e.stratum || '-' : ''));
      balanceCells(cells, ratio, rnd, groupOf, blockSize, vary);
      if (strat) warnThin(cells);
      extra = put.map(pi => ({ place: places[pi].id }));
      blocks.push('place'); constrained = true;
      ran = (strat ? 'stratified' : method === 'crossover' || method === 'factorial' ? method : 'blocked') + '_within_place';   /* the method that actually ran, whatever was asked for */
    } else if (method === 'simple') {
      groupOf = simpleSizes(n, ratio, rnd);
    } else if (method === 'rcbd') {
      const cells = cellsBy(e => e.block || '-', () => '');
      if (cells.some(c => c.idx.length % base)) return fail('block-incomplete', { groups: base });
      groupOf = Array(n); balanceCells(cells, ratio, rnd, groupOf, base, false);
      extra = ents.map(e => ({ place: e.block || '-' }));   /* the block each one is in, shown and measured as a place is */
      blocks.push('block'); constrained = true;
    } else if (method === 'stratified') {
      const cells = cellsBy(e => e.stratum || '-', e => e.stratum || '-');
      groupOf = Array(n); balanceCells(cells, ratio, rnd, groupOf, blockSize, vary);
      blocks.push('stratum'); constrained = true; warnThin(cells);
    } else {
      groupOf = permutedBlocks(n, ratio, rnd, blockSize, vary);
    }

    const list = ents.map((e, i) => {
      const item = { id: e.id, group: groups[groupOf[i]] };
      if (e.holder) { item.holder = e.holder; item.units = e.units.slice(); }
      if (e.stratum) item.stratum = e.stratum;
      if (extra && extra[i]) Object.assign(item, extra[i]);
      if (seqs) item.periods = seqs[groupOf[i]].slice();
      return item;
    });
    let layoutOut = null;
    if (layout && places) layoutOut = fillLayout(list, layout, groups, prng(seed ^ 0x9e3779b9));
    const date = /^\d{4}-\d{2}-\d{2}/.test(o.date || '') ? String(o.date).slice(0, 10) : new Date().toISOString().slice(0, 10);
    const allocation = { method: ran === 'blocked' && vary ? 'blocked_varying' : ran, groups, ratio, unitLevel: holders ? 'holders' : 'subjects', list, blocks, prng: PRNG.name, prngVersion: PRNG.version, seed, date, constrained, fingerprint: '' };
    if (places) allocation.balance = { allGroupsEveryPlace: places.every(pl => groups.every(g => list.some(x => x.place === pl.id && x.group === g)) || !list.some(x => x.place === pl.id)) };
    if (factors) allocation.factors = factors;
    if (treatments) allocation.treatments = treatments;
    return Object.assign({ ok: true, allocation, warnings }, layoutOut ? { layout: layoutOut } : {});
  }

  /* ---- measuring order: random, or every group once in each round ---- */
  function measureOrder(o) {
    const list = (o && o.list) || [], seed = Number.isInteger(o && o.seed) && o.seed > 0 ? o.seed >>> 0 : newSeed(), rnd = prng(seed);
    const method = o && (o.method === 'random' || o.method === 'by_block') ? o.method : 'balanced';
    const rounds = items => {   /* every group once in each round, rounds in random order inside */
      const by = new Map(), ids = [];
      shuffle(items, rnd).forEach(x => { if (!by.has(x.group)) by.set(x.group, []); by.get(x.group).push(x.id); });
      while (ids.length < items.length) shuffle([...by.values()].filter(q => q.length), rnd).forEach(q => ids.push(q.shift()));
      return ids;
    };
    let ids;
    if (method === 'random') ids = shuffle(list.map(x => x.id), rnd);
    else if (method === 'by_block') {
      /* one block (place) after another, so the whole of a block is measured together; inside a block random, or balanced when groups are known */
      const blocks = new Map(); list.forEach(x => { const k = x.place == null ? '' : x.place; if (!blocks.has(k)) blocks.set(k, []); blocks.get(k).push(x); });
      ids = shuffle([...blocks.keys()], rnd).flatMap(k => (blocks.get(k).every(x => x.group != null) ? rounds(blocks.get(k)) : shuffle(blocks.get(k).map(x => x.id), rnd)));
    } else ids = rounds(list);
    return { method, seed, list: ids.map((id, i) => ({ id, order: i + 1 })) };
  }

  /* ---- blinding codes: one per unit, random, neutral; the key is a separate file ---- */
  /* every thing that carries a code: each unit, and each holder as well when units sit in holders */
  function unitIds(list) { return list.flatMap(x => (x.units && x.units.length ? [x.id, ...x.units] : [x.id])); }
  function makeCodes(o) {
    const list = (o && o.list) || [], seed = Number.isInteger(o && o.seed) && o.seed > 0 ? o.seed >>> 0 : newSeed(), rnd = prng(seed);
    const ids = unitIds(list), groups = [...new Set(list.map(x => x.group))];
    const want = ids.length + (o && o.groupCodeForPreparations ? groups.length : 0);
    const len = want <= 200 ? 2 : want <= 5000 ? 3 : 4, used = new Set();
    const make = () => { for (;;) { let c = ''; for (let i = 0; i < len; i++) c += CODE_LETTERS[Math.floor(rnd() * CODE_LETTERS.length)]; if (!used.has(c)) { used.add(c); return c; } } };
    const codes = {};
    ids.forEach(id => { codes[id] = make(); });
    const out = { perUnit: true, groupCodeForPreparations: !!(o && o.groupCodeForPreparations), seed, codes };
    if (out.groupCodeForPreparations) { out.groupCodes = {}; groups.forEach(g => { out.groupCodes[g] = make(); }); }
    return out;
  }

  /* ---- files ---- */
  function csv(rows) {
    const cell = v => {
      let s = String(v == null ? '' : v);
      if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;   /* a spreadsheet must not run a typed formula */
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return rows.map(r => r.map(cell).join(',') + '\r\n').join('');
  }
  const flat = list => list.flatMap(x => (x.units && x.units.length ? x.units.map(u => Object.assign({}, x, { unit: u })) : [Object.assign({}, x, { unit: x.id })]));
  function allocationCsv(a, words) {
    const w = Object.assign({ unit: 'Unit', holder: 'Holder', group: 'Group', place: 'Place', position: 'Position', block: 'Block' }, words || {});
    const f = flat(a.list), has = k => f.some(x => x[k] != null && x[k] !== '');
    const cols = [['unit', w.unit], ...(has('holder') ? [['holder', w.holder]] : []), ['group', w.group], ...(has('place') ? [['place', w.place]] : []), ...(has('position') ? [['position', w.position]] : []), ...(has('row') ? [['row', 'Row'], ['col', 'Column']] : [])];
    return csv([cols.map(c => c[1]), ...f.map(x => cols.map(c => (c[0] === 'row' || c[0] === 'col') ? x[c[0]] + 1 : x[c[0]]))]);
  }
  function orderCsv(m, words) { const w = Object.assign({ order: 'Order', unit: 'Unit' }, words || {}); return csv([[w.order, w.unit], ...m.list.map(x => [x.order, x.id])]); }
  /* the sheet people see: a code per unit and nothing about groups */
  function codeSheetCsv(c, list, words) { const w = Object.assign({ unit: 'Unit', code: 'Code' }, words || {}); return csv([[w.unit, w.code], ...unitIds(list).map(id => [id, c.codes[id]])]); }
  /* the key: kept apart, opened only when the analysis starts */
  function keyCsv(c, list, words) {
    const w = Object.assign({ code: 'Code', unit: 'Unit', group: 'Group' }, words || {}), g = {};
    list.forEach(x => [x.id, ...(x.units || [])].forEach(u => { g[u] = x.group; }));
    const rows = unitIds(list).map(id => [c.codes[id], id, g[id]]);
    if (c.groupCodes) Object.entries(c.groupCodes).forEach(([grp, code]) => rows.push([code, '', grp]));
    return csv([[w.code, w.unit, w.group], ...rows]);
  }

  /* ---- fingerprint: the same SHA-256 the seal uses when the host passes its hasher, else the platform's ---- */
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v);
  }
  async function fingerprintOf(obj, hasher) {
    const copy = JSON.parse(JSON.stringify(obj));
    if (copy.allocation) delete copy.allocation.fingerprint;
    if (typeof hasher === 'function') { const r = await hasher(copy); return typeof r === 'string' ? r : r.sha256; }
    const subtle = (root.crypto && root.crypto.subtle) || (typeof require === 'function' ? require('node:crypto').webcrypto.subtle : null);
    const h = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(canon(copy))));
    return Array.from(h, b => b.toString(16).padStart(2, '0')).join('');
  }


  /* ---- plan and key apart (QUESTIONS.md, "where the allocation is stored", 10 Dec 2026) ----
     blind(): the part that may be shared with whoever measures: no group, no seed.
     makeKey(): the private file: code to group, the seed and a random 128-bit salt; its fingerprint covers all of it. */
  function newSalt() {
    const c = root.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : null);
    if (!c || typeof c.getRandomValues !== 'function') throw new Error('no secure random generator');
    return Array.from(c.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  }
  function blind(al, codes, order, extra) {
    const at = new Map(((order && order.list) || []).map(x => [x.id, x.order])), cell = (extra && extra.cells) || {};
    const list = al.list.map(x => {
      const item = { id: x.id };
      if (x.holder) { item.holder = x.holder; item.units = x.units.slice(); }
      if (x.place != null) item.place = x.place;
      if (x.position != null) item.position = x.position;
      if (x.stratum) item.stratum = x.stratum;
      if (cell[x.id]) item.cell = cell[x.id];
      if (at.has(x.id)) item.order = at.get(x.id);
      if (x.row != null) { item.row = x.row; item.col = x.col; }
      if (codes && codes.codes[x.id]) item.code = codes.codes[x.id];
      if (x.units && codes) item.unitCodes = Object.fromEntries(x.units.map(u => [u, codes.codes[u]]));
      return item;
    });
    const out = { method: al.method, groups: al.groups.slice(), k: al.groups.length, ratio: al.ratio.slice(), unitLevel: al.unitLevel, n: al.list.length, list, blocks: al.blocks.slice(), balance: al.balance || null, prng: al.prng, prngVersion: al.prngVersion, date: al.date, constrained: al.constrained };
    return out;
  }
  function makeKey(al, codes, salt) {
    const rows = [];
    al.list.forEach(x => { [x.id, ...(x.units || [])].forEach(u => rows.push({ code: codes.codes[u], unit: u, group: x.group })); });
    const key = { kind: 'tally-allocation-key', version: 1, prng: al.prng, prngVersion: al.prngVersion, seed: al.seed, salt: salt || newSalt(), date: al.date, groups: al.groups.slice(), rows: rows.sort((p, q) => (p.code < q.code ? -1 : p.code > q.code ? 1 : 0)) };
    if (codes.groupCodes) key.groupCodes = Object.assign({}, codes.groupCodes);
    return key;
  }
  const keyText = key => JSON.stringify(key, null, 2) + '\n';
  /* a key read back from a file, or null when it is not one (never trusted: every field checked) */
  function parseKey(text) {
    let k; try { k = JSON.parse(String(text)); } catch (e) { return null; }
    if (!k || typeof k !== 'object' || k.kind !== 'tally-allocation-key' || k.version !== 1) return null;
    if (!Array.isArray(k.rows) || !Array.isArray(k.groups) || typeof k.salt !== 'string' || !Number.isInteger(k.seed)) return null;
    if (!k.rows.every(r => r && typeof r.code === 'string' && typeof r.unit === 'string' && typeof r.group === 'string')) return null;
    return k;
  }
  const keyFingerprint = (key, hasher) => fingerprintOf({ key }, hasher);
  async function keyMatches(key, fingerprint, hasher) { return !!key && !!fingerprint && (await keyFingerprint(key, hasher)) === fingerprint; }

  const api = { newSalt, blind, makeKey, keyText, parseKey, keyFingerprint, keyMatches, PRNG, METHODS, CODE_LETTERS, newSeed, prng, shuffle, allocate, placesFromLayout, measureOrder, makeCodes, csv, allocationCsv, orderCsv, codeSheetCsv, keyCsv, fingerprintOf, unitIds };
  root.OscailAllocation = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
