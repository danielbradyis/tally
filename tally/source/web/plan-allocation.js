/* Tally plan-allocation.js: one button on the Plan makes the blinded allocation list, the layout picture, the measuring order and the code
   sheet, each downloadable as CSV; the Key (which code is in which group, with the seed and a random salt) is a separate private file.
   The work is shared/allocation (OscailAllocation); this file is the screen, the answers it writes (a.allocation, a.measureOrder, a.codes)
   and the lines the seal lists. The plan holds no group and no seed (QUESTIONS.md, "where the allocation is stored", 10 Dec 2026): the Key
   is held in memory until it is saved and read back against its fingerprint; the plan cannot be sealed before that.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr } = root.TALLY_T;
  const AL = () => root.OscailAllocation, LG = () => root.OscailLayoutGrid || null, PL = () => root.TallyPlan;
  const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const MAX_UNITS = 5000;
  const KEYS = new Map();   /* project id -> { key, text }: only here and in the file the user saves, never in the plan */
  const NOTES = new Map();  /* project id -> { fp, text }: the notes from making the allocation, shown again whenever the Plan is drawn */

  /* the user's word for a place: their own (a.placeWord), else the layout's word, else a plain one */
  function placeWord(a) {
    const own = clip(a && a.placeWord, 30).toLowerCase();
    if (own) return own;
    const lay = a && a.layout && a.layout.layerPrefix, G = LG();
    return clip(lay, 30).toLowerCase() || (G ? G.preset('shelf').layerPrefix.toLowerCase() : tr('place'));
  }
  const holderWord = a => PL().holderName(a);
  /* sized for the whole study, not per group (a straight line over given amounts, correlation, partial correlation: the engine's k is 1,
     so perGroupFinal is the study's total). Named, not guessed from total === perGroup: paired designs (n pairs, one of each group in a
     pair) and a crossover (N in both) store the same number twice and are per group or handled by crossTotal. */
  const WHOLE = ['regression', 'correlation', 'partial_cor', 'spearman'];
  const wholeStudy = s => !!s && WHOLE.includes(s.design) && Number(s.totalFinal) > 0;
  const perGroup = a => {
    const g = PL().groupsOf(a).length;
    /* the total spread over the groups as evenly as possible: ceil(totalFinal / k) each, so the list holds at least totalFinal */
    if (g >= 2 && wholeStudy(a.sizing)) return Math.ceil(Number(a.sizing.totalFinal) / g);
    const z = Number(a.sizing && a.sizing.perGroupFinal), n = Number(a.n), t = Number(a.total);
    /* when the holder is the unit, a.total counts subjects (18 larvae), not holders: divide by the subjects in one holder (6 boxes of 3, not 18) */
    const h = PL().unitIsHolder(a) ? Math.max(1, Number(a.per) || 1) : 1, th = t / h;
    return z > 0 ? Math.ceil(z) : n > 0 ? n : (g >= 2 && th > 0 && Number.isInteger(th) && th % g === 0 ? th / g : 0);
  };
  const idPrefix = word => (clip(word, 30)[0] || 'U').toUpperCase();
  const pad = (i, n) => String(i).padStart(String(n).length < 2 ? 2 : String(n).length, '0');
  const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

  /* what the plan says varies between runs, batches, days or the people doing the work: each is a blocking factor and is recorded in
     a.allocation.blocks, so the report can say the analysis should include it (START-PROMPT M4). Only ONE can be balanced by the list (the
     first, or the places of a layout); the others are also listed as "varies, not balanced". The number of levels is asked (default: the
     number typed, else 2). */
  const BLOCK_WORDS = () => ({ run: tr('run'), batch: tr('batch'), day: tr('day'), operator: tr('person') });
  const BLOCK_PLURALS = () => ({ run: tr('runs'), batch: tr('batches'), day: tr('days'), operator: tr('people') });   /* whole words, never word + 's' (no "batchs") */
  const pluralOf = (name, L) => (L === 1 ? BLOCK_WORDS()[name] : BLOCK_PLURALS()[name]);
  function variesOf(a) {
    const A = (a.flow && a.flow.answers) || {}, id = q => (A[q] && A[q].id) || '', out = [];
    const typed = q => { const n = Number(String((A[q] && A[q].text) || '').trim()); return Number.isInteger(n) && n >= 2 && n <= 12 ? n : 2; };
    if (id('s_runs') === 'more' || id('s_runs_done') === 'both') out.push({ name: 'run', levels: id('s_runs') === 'more' ? typed('s_runs') : 2 });
    if (id('s_batch') === 'more') out.push({ name: 'batch', levels: 2 });
    /* started over several days, or measured over several days (a measuring day is a block as much as a start day) */
    const start = id('s_start') === 'several', meas = id('s_mday') === 'several' || id('s_mday_done') === 'yes';
    if (start || meas) out.push({ name: 'day', levels: start ? typed('s_start') : id('s_mday') === 'several' ? typed('s_mday') : 2 });
    if (id('s_giver') === 'several' || id('o_who') === 'part') out.push({ name: 'operator', levels: 2 });
    return out;
  }
  const blocksOf = variesOf;   /* the name the first version used */

  /* the method the design needs, from the plan's answers (job plan-novice L1c, 10 Dec 2026): each one gets every condition in turn
     (the chooser's crossover tests, or a period or in-turn flag) is a crossover; a second thing set on purpose in every combination
     (q_second, q_second_mix) is a factorial; two things that vary (runs, batches, days), each with as many levels as there are groups,
     and k x k units make a Latin square; one thing that varies makes complete blocks; both sexes are a stratum each; else blocked */
  const XOVER = ['xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3', 'crossovertime', 'clusteredcat'];
  function secondOf(a) {
    const A = (a.flow && a.flow.answers) || {};
    if (!A.q_second || A.q_second.id !== 'yes' || (A.q_second_mix && A.q_second_mix.id === 'no')) return null;
    const n = Math.round(Number(A.q_second_n && A.q_second_n.v)), L = Number.isFinite(n) && n >= 2 ? Math.min(6, n) : 2;
    const name = cap(clip(A.q_second.text, 30)) || tr('Second thing');
    return { name, levels: Array.from({ length: L }, (_, i) => `${name} ${i + 1}`) };
  }
  function methodFor(a) {
    if (!a) return 'blocked';
    const c = (a.flow && a.flow.choice) || {}, k = PL().groupsOf(a).length, v = variesOf(a);
    if (c.period || c.inTurn || XOVER.includes(c.id)) return 'crossover';
    if (secondOf(a)) return 'factorial';
    if (k >= 2 && v.length >= 2 && v[0].levels === k && v[1].levels === k && perGroup(a) === k) return 'latin_square';
    if (v.length) return 'rcbd';
    if (a.sex === 'both') return 'stratified';
    return 'blocked';
  }

  /* a crossover: each unit gets every condition, so the units are the sized total (plan-routing.js stores n per order in perGroupFinal
     and N in totalFinal; plan-seal.js stores N in both), not n x k; split equally across the Williams orders (k, or 2k for odd k > 2) */
  const ordersOf = k => (k > 2 && k % 2 ? 2 * k : k);
  function crossTotal(a, k) {
    const z = a.sizing || {}, t = Number(z.totalFinal), s = Number(a.sizeTotal);
    if (z.design === 'crossover' && t > 0) return Math.ceil(t);
    if (a.sizeDesign === 'crossover' && s > 0) return Math.ceil(s);
    return perGroup(a) * k;   /* not sized as a crossover: the total the plan holds */
  }
  /* the counts of each sex the flow was given (o_about nf, nm), as shares of the units; null when not given */
  function sexCounts(a, n) {
    const o = ((a.flow && a.flow.answers) || {}).o_about || {}, f = Number(o.nf), m = Number(o.nm);
    if (!(f > 0 && m > 0)) return null;
    const nf = Math.min(n - 1, Math.max(1, Math.round(n * f / (f + m))));
    return { female: nf, male: n - nf };
  }

  /* one group (nothing was given or compared: one-sample, agreement, correlations): there is nothing to share out between groups */
  const noGroups = a => !!(a && a.flow && a.flow.answers && a.flow.answers.o_differs && a.flow.answers.o_differs.id === 'no');
  const OWN_DESIGN = ['crossover', 'factorial', 'latin_square', 'rcbd'];
  /* what the allocator is given, from the plan's answers; or a plain reason it cannot run */
  function inputs(a, opts) {
    const groups = [...new Set(PL().groupsOf(a).map(g => clip(g, 80)).filter(Boolean))], per = perGroup(a);
    if (noGroups(a)) return { need: tr('With one group there is nothing to share out between groups.') };
    if (groups.length < 2) return { need: tr('Name at least two groups first.') };
    if (!per) return { need: tr('Choose the sample size first.') };
    const note = [];
    let nEnt = per * groups.length;
    if (opts.method === 'crossover') {
      const t = crossTotal(a, groups.length), o = ordersOf(groups.length);
      nEnt = Math.ceil(t / o) * o;
      if (nEnt !== t) note.push(tr('{n} rounded up to {m} so every order has the same number.', { n: t, m: nEnt }));
    }
    const holders = PL().unitIsHolder(a), perHolder = holders ? Math.max(1, Number(a.per) || 1) : 1;
    if (nEnt * perHolder > MAX_UNITS) return { need: tr('That is more than {max} units: too many to allocate here. Use fewer, or allocate in parts.', { max: MAX_UNITS }) };
    const hp = idPrefix(holderWord(a)), up = idPrefix(PL().subj(a).one);
    const units = [];
    /* stratified by sex: the counts the flow holds, else the first half (rounded up) female and the rest male; the list says which is which */
    const strat = opts.method === 'stratified' && a.sex === 'both', sc = strat ? sexCounts(a, nEnt) : null, nFem = sc ? sc.female : Math.ceil(nEnt / 2);
    const sex = strat ? i => (i <= nFem ? tr('female') : tr('male')) : null;
    for (let i = 1; i <= nEnt; i++) {
      if (holders) for (let k = 1; k <= perHolder; k++) units.push(Object.assign({ id: `${hp}${pad(i, nEnt)}-${k}`, holder: `${hp}${pad(i, nEnt)}` }, sex ? { stratum: sex(i) } : {}));
      else units.push(sex ? { id: `${up}${pad(i, nEnt)}`, stratum: sex(i) } : `${up}${pad(i, nEnt)}`);
    }
    return { groups, units, ratio: opts.ratio, note, sexHalf: strat && !sc };
  }
  const words = a => ({ unit: PL().unitIsHolder(a) ? tr('Unit') : cap(PL().subj(a).one), holder: cap(holderWord(a)), place: cap(placeWord(a)), position: tr('Position'), order: tr('Order'), code: tr('Code') });

  /* plain sentences for what the allocator refuses or warns about */
  function say(r, a) {
    const v = r.vars || {}, place = placeWord(a);
    if (r.reason === 'groups-exceed-places') return tr('A {place} must hold at least one of every group ({k}), but here some hold fewer.', { place, k: v.k }) + (r.nearest && r.nearest.places ? ' ' + tr('Use {n} {place} or fewer, each with room for {k}.', { n: r.nearest.places, place, k: v.k }) : '');
    if (r.reason === 'too-many-units') return tr('There are {n} to place but room for {capacity}. Add {place} or positions.', { n: v.n, capacity: v.capacity, place });
    if (r.reason === 'block-size') return tr('A block of {size} does not divide into {groups} equal parts.', { size: v.size, groups: v.groups });
    if (r.reason === 'groups') return tr('Name at least two groups first.');
    return tr('These answers cannot be allocated yet.');
  }
  const warn = w => (w.id === 'strata-thin' ? tr('{strata} strata with {groups} groups leave too few in each for {n} in all.', w.vars)
    : w.id === 'strata-many' ? tr('{strata} strata with {groups} groups is a lot for {n} in all ({perArm} in each group): consider fewer strata.', w.vars) : '');
  /* the methods offered: the one the design needs first, marked, then the plain ones; the user may still choose another */
  function METHODS(a) {
    const best = methodFor(a), v = a ? variesOf(a) : [], place = v.length ? BLOCK_WORDS()[v[0].name] : tr('block');
    const all = {
      crossover: tr('Each one gets every treatment, in balanced orders'),
      factorial: tr('Every combination is a group'),
      latin_square: tr('Each group once in every {a} and every {b}', { a: v[0] ? BLOCK_WORDS()[v[0].name] : '', b: v[1] ? BLOCK_WORDS()[v[1].name] : '' }),
      rcbd: tr('Every group in each {place}', { place }),
      stratified: tr('Equal numbers within each sex'),
      blocked: tr('Equal numbers in every small set'),
      simple: tr('Fixed group sizes, fully random order'),
    };
    const out = { [best]: all[best] + ' ' + tr('(recommended)') };
    if (!out.blocked) out.blocked = all.blocked;
    out.simple = all.simple;
    return out;
  }
  /* the method in plain words, for the summary line and the seal */
  function kindWord(m, word) {
    const w = String(word || '').toLowerCase();
    const kinds = { blocked: tr('equal numbers in every small set'), blocked_varying: tr('equal numbers in small sets of mixed size'), simple: tr('fixed group sizes, fully random order'), blocked_within_place: tr('equal numbers in each {place}', { place: w }),
      stratified_within_place: tr('equal numbers within each sex and {place}', { place: w }), stratified: tr('equal numbers within each sex'), rcbd: tr('every group in each {place}', { place: w || tr('set') }),
      latin_square: tr('each group once in every row and column'), factorial: tr('every combination is a group'), crossover: tr('balanced orders'),
      crossover_within_place: tr('balanced orders within each {place}', { place: w }), factorial_within_place: tr('every combination is a group, within each {place}', { place: w }) };
    return kinds[m] || m;
  }

  /* how many and in what: a crossover gives each one every treatment, so it says orders, never groups */
  function howMany(al, word) {
    const n = al.list.length, k = al.k || (al.groups || []).length, method = kindWord(al.method, word);
    if (/^crossover/.test(al.method)) return tr('{n}, each given all {t} treatments in {k} balanced orders', { n, t: String((al.groups || [])[0] || '').split(' > ').length, k });
    return tr('{n} in {k} groups, {method}', { n, k, method });
  }
  /* a small (i) that opens one plain sentence under its label (the one-page sheets are for tests; these need only a line) */
  function info(name, sentence) {
    const line = el('span', { class: 'alinfo', hidden: '', text: sentence });
    const icon = root.TallyIcons ? el('span', { class: 'i', svg: root.TallyIcons.svg('info') }) : el('span', { text: 'i' });
    const b = el('button', { type: 'button', class: 'opi alopi', 'aria-expanded': 'false', 'aria-label': tr('About {t}', { t: name }), title: tr('About {t}', { t: name }),
      onclick: e => { e.preventDefault(); line.hidden = !line.hidden; b.setAttribute('aria-expanded', line.hidden ? 'false' : 'true'); } }, icon);
    return { b, line };
  }
  /* sealing refused, in a few words beside "Review and seal" (plan.js shows it) */
  function sealShort(a) { return sealBlock(a) ? tr('Save the Key first.') : ''; }

  /* tables are built from row arrays (never by cutting a CSV back apart), and the CSV from the same rows */
  function table(rows) {
    return el('div', { class: 'altab' }, el('table', {}, el('thead', {}, el('tr', {}, rows[0].map(h => el('th', { text: h })))), el('tbody', {}, rows.slice(1).map(r => el('tr', {}, r.map(c => el('td', { text: String(c == null ? '' : c) })))))));
  }
  function print(title, nodes) {
    const sheet = el('div', { id: 'al-print' }, el('h1', { text: title }), ...nodes);
    document.body.append(sheet); document.body.classList.add('al-printing');
    const done = () => { document.body.classList.remove('al-printing'); sheet.remove(); root.removeEventListener('afterprint', done); };
    root.addEventListener('afterprint', done);
    root.print();
  }

  /* what is held */
  function stored(a) { return a.allocation && a.allocation.list && a.allocation.list.length ? a.allocation : null; }
  const flatList = al => al.list.flatMap(x => (x.units && x.units.length ? x.units.map(u => Object.assign({}, x, { unit: u, code: (x.unitCodes || {})[u] })) : [Object.assign({}, x, { unit: x.id })]));
  const hasher = () => (root.TallySeal ? rec => root.TallySeal.fingerprint(rec) : null);

  /* ---- make it: everything into a copy, assigned only after every await has succeeded ---- */
  async function make(p, ctx, opts) {
    const a = p.plan.answers, A = AL(), inp = inputs(a, opts);
    if (inp.need) return { error: inp.need };
    const G = LG(), saved = p.plan.layoutShape, varies = variesOf(a), note = inp.note.slice();
    let useLayout = !!(opts.useLayout && saved && G), layoutRoom = null;
    const nHold = inp.units.length && inp.units[0].holder ? new Set(inp.units.map(u => u.holder)).size : inp.units.length;
    if (useLayout) {   /* more than the layout can ever hold (grid limit): no layout, never fewer units */
      const room = saved.rows * saved.cols * G.LIMITS.maxLayers;
      if (nHold > room) { useLayout = false; layoutRoom = { capacity: room, n: nHold }; }   /* kept with the allocation and shown with it, so a redraw never loses it */
    }
    const o = { method: opts.method, groups: inp.groups, units: inp.units, varyBlocks: !!opts.vary, seed: A.newSeed() };
    if (opts.ratio) o.ratio = opts.ratio;
    const nEnt = inp.units.length && inp.units[0].holder ? new Set(inp.units.map(u => u.holder)).size : inp.units.length;
    let blocked = null, word = '', latin = null;
    const own = o.method === 'crossover' || o.method === 'factorial' || o.method === 'latin_square';   /* these balance by their own design, not by run */
    if (o.method === 'crossover') o.treatments = inp.groups;
    if (o.method === 'factorial') { const sec = secondOf(a); if (!sec) return { error: tr('Name the second thing and how many versions it has first.') }; o.factors = [{ name: '', levels: inp.groups }, { name: '', levels: sec.levels }]; }
    if (o.method === 'latin_square') {
      if (varies.length < 2 || nEnt !== inp.groups.length * inp.groups.length) return { error: tr('A Latin square needs {n} in all: one for each pair of {a} and {b}.', { n: inp.groups.length * inp.groups.length, a: varies[0] ? BLOCK_WORDS()[varies[0].name] : tr('row'), b: varies[1] ? BLOCK_WORDS()[varies[1].name] : tr('column') }) };
      latin = [varies[0].name, varies[1].name];
    }
    if (o.method === 'rcbd' && (opts.ratio || !varies.length || useLayout)) o.method = 'blocked';   /* complete blocks need equal groups and something to block on */
    if (o.method === 'rcbd') {
      /* the units in order are dealt to the runs (batches, days) in whole sets of one of every group */
      const b = varies[0], k = inp.groups.length, sets = Math.floor(nEnt / k), want = Math.max(2, Math.min(12, Number(opts.levels) || b.levels));
      const L = Math.max(1, Math.min(want, sets));
      if (L < want) note.push(tr('Only {l} {places} can each hold every group, so {l} are used instead of {want}.', { l: L, want, places: pluralOf(b.name, L) }));
      const ent = [...new Set(inp.units.map(u => (typeof u === 'object' ? u.holder || u.id : u)))];
      const blockOf = new Map(); let at = 0;
      for (let j = 0; j < L; j++) { const size = (Math.floor(sets / L) + (j < sets % L ? 1 : 0)) * k + (j === L - 1 ? nEnt - sets * k : 0); for (let q = 0; q < size; q++) blockOf.set(ent[at++], `${cap(BLOCK_WORDS()[b.name])} ${j + 1}`); }
      o.units = inp.units.map(u => (typeof u === 'object' ? Object.assign({}, u, { block: blockOf.get(u.holder || u.id) }) : { id: u, block: blockOf.get(u) }));
      word = BLOCK_WORDS()[b.name]; blocked = b.name;
    } else if (latin) {
      blocked = null;
    } else if (useLayout) {
      /* enough shelves, racks or plates for everything, up to the grid's limit; the user's own place word names them */
      const per = saved.rows * saved.cols, want = Math.min(G.LIMITS.maxLayers, Math.max(saved.layers, Math.ceil(nEnt / per)));
      /* every holder gets a cell first; then as few places as hold one of every group (6 boxes, 3 groups: 2 places), never fewer than the cells need */
      const need = Math.min(G.LIMITS.maxLayers, Math.ceil(nEnt / per)), cap = Math.floor(nEnt / Math.max(1, inp.groups.length));
      const layers = Math.max(1, need, Math.min(want, cap));
      const pw = placeWord(a);
      if (Math.floor(nEnt / layers) < inp.groups.length) note.push(tr('Not every {place} can hold every group here.', { place: pw }));
      else if (layers < want) note.push(tr('{l} of the {want} saved are used, so that each {place} holds every group.', { l: layers, want, place: pw }));
      const own = clip(a.placeWord, 30), prefix = own ? own[0].toUpperCase() + own.slice(1) : saved.layerPrefix;
      o.layout = G.createState(Object.assign({}, saved, { layers, layerPrefix: prefix, layerNames: undefined, cells: {}, groups: [] }));
      word = prefix.toLowerCase(); blocked = 'place';
    } else if (varies.length && !own) {
      const b = varies[0], base = opts.ratio ? opts.ratio.reduce((x, y) => x + y, 0) : inp.groups.length;
      const want = Math.max(2, Math.min(12, Number(opts.levels) || b.levels)), L = Math.max(1, Math.min(want, Math.floor(nEnt / base)));
      if (L < want) note.push(tr('Only {l} {places} can each hold every group, so {l} are used instead of {want}.', { l: L, want, places: pluralOf(b.name, L) }));
      o.places = Array.from({ length: L }, (_, i) => ({ id: `${cap(BLOCK_WORDS()[b.name])} ${i + 1}`, capacity: nEnt }));
      word = BLOCK_WORDS()[b.name]; blocked = b.name;
    }
    const r = A.allocate(o);
    if (!r.ok) return { error: say(r, a) };
    const al = r.allocation;
    const ord = A.measureOrder({ list: al.list, method: opts.order, seed: A.newSeed() });
    const cd = A.makeCodes({ list: al.list, seed: A.newSeed(), groupCodeForPreparations: !!opts.prep });
    const cells = {};
    if (r.layout) Object.entries(r.layout.cells).forEach(([k, v]) => { cells[v.unit] = k; });
    const plan = A.blind(al, cd, ord, { cells });
    /* the balanced block first (or the two of a Latin square), then every other blocking factor: all are blocks the analysis should include */
    const balanced = latin ? latin.slice() : blocked ? [blocked] : [];
    plan.varies = varies.map(v => v.name).filter(n => !balanced.includes(n));
    plan.blocks = [...balanced, ...plan.varies];
    if (word) plan.placeWord = word;
    if (layoutRoom) plan.layoutRoom = layoutRoom;
    if (inp.sexHalf) plan.sexHalf = true;
    if (r.layout) plan.layoutShape = { layers: r.layout.layers, rows: r.layout.rows, cols: r.layout.cols, rowStyle: r.layout.rowStyle, layerPrefix: r.layout.layerPrefix, layerNames: r.layout.layerNames };
    const key = A.makeKey(al, cd), h = hasher();
    plan.keyFingerprint = await A.keyFingerprint(key, h);
    plan.fingerprint = await A.fingerprintOf({ allocation: plan }, h);
    plan.keySaved = false;
    /* every await has succeeded: now, and only now, the plan changes */
    a.allocation = plan;
    a.measureOrder = { method: ord.method, list: ord.list };
    a.codes = { perUnit: true, groupCodeForPreparations: !!opts.prep, keyFile: 'key.json' };
    KEYS.set(p.id, { key, text: A.keyText(key) });
    ctx.save();
    return { warnings: [...note, ...r.warnings.map(warn).filter(Boolean)] };
  }

  /* ---- the Key: saved, read back, compared with the fingerprint ---- */
  /* any key that matches is accepted (used when the study is analysed too); the words are the ones the screen shows */
  async function keyCheck(a, text, sealed) {
    const A = AL(), al = a && stored(a), k = A.parseKey(text);
    if (!al) return { ok: false, message: tr('There is no allocation in this plan.') };
    if (!k) return { ok: false, message: tr('That is not a Tally Key file.') };
    const ok = await A.keyMatches(k, al.keyFingerprint, hasher());
    return { ok, key: ok ? k : null, message: ok ? (sealed ? tr('Key matches the sealed plan') : tr('Key matches this plan')) : (sealed ? tr('This key does not match the sealed plan') : tr('This key does not match this plan')) };
  }
  /* sealing is refused until the Key has been saved and read back (plan-seal.js asks this) */
  function sealBlock(a) {
    const al = a && stored(a);
    return al && !al.keySaved ? tr('Save the Key first: download it, then choose the file to check it. Without it nobody can find out which group each code is in.') : '';
  }

  function results(p, ctx, al, host, say2) {
    const a = p.plan.answers, w = words(a), name = (p.name || 'plan').replace(/[^\w -]+/g, '_'), A = AL(), G = LG();
    const ord = a.measureOrder || { list: [] }, sealed = !!p.plan.sealed, mem = KEYS.get(p.id);
    const word = cap(al.placeWord || placeWord(a));
    const fl = flatList(al);
    const dl = (file, rows) => el('button', { type: 'button', class: 'btn', text: tr('Download spreadsheet (CSV)'), onclick: () => ctx.A.saveFile(`${name} ${file}.csv`, A.csv(rows), 'text/csv') });
    const block = (title, rows, file) => el('div', { class: 'alblock' }, el('h2', { text: title }), table(rows), el('div', { class: 'alacts' }, dl(file, rows)));
    const hasHolder = fl.some(x => x.holder), hasPlace = fl.some(x => x.place), hasPos = fl.some(x => x.position), hasSex = fl.some(x => x.stratum);
    const rc = al.method === 'latin_square' && fl.some(x => x.row != null) ? (al.blocks || []).slice(0, 2).map(n => cap(BLOCK_WORDS()[n] || n)) : null;
    const listRows = [[w.unit, ...(hasHolder ? [w.holder] : []), ...(hasSex ? [tr('Sex')] : []), ...(hasPlace ? [word] : []), ...(rc || []), ...(hasPos ? [w.position] : [])],
      ...fl.map(x => [x.unit, ...(hasHolder ? [x.holder || ''] : []), ...(hasSex ? [x.stratum || ''] : []), ...(hasPlace ? [x.place || ''] : []), ...(rc ? [x.row + 1, x.col + 1] : []), ...(hasPos ? [x.position || ''] : [])])];
    const orderRows = [[w.order, w.unit], ...ord.list.map(x => [x.order, x.id])];
    const codeRows = [[w.unit, w.code], ...A.unitIds(al.list).map(id => [id, (flatList(al).find(x => x.unit === id) || {}).code || (al.list.find(x => x.id === id) || {}).code || ''])];
    let lay = null;
    if (G && al.layoutShape && hasPos) {
      const cells = {};
      al.list.forEach(x => { if (x.cell) cells[x.cell] = { group: 'u', unit: x.code || x.id }; });
      lay = G.createState(Object.assign({}, al.layoutShape, { groups: [{ id: 'u', name: tr('Unit'), colour: '#94a3b8' }], cells }));
    }
    const picture = () => el('div', { class: 'alsvg', svg: G.toSvg(lay, { noLegend: true, noGroupLabel: true }) });
    const mine = !!mem;
    const keyState = al.keySaved ? tr('Key saved and checked.') : mine ? tr('The Key is not saved yet.') : tr('The Key for this allocation was not saved, so it cannot be used. Make a new allocation.');
    const chooser = el('input', { type: 'file', accept: '.json,application/json', hidden: '', 'data-act': 'key-file' });
    chooser.addEventListener('change', async () => {
      const f = chooser.files && chooser.files[0]; chooser.value = '';
      if (!f) return;
      try {
        const res = await keyCheck(a, await f.text(), sealed);
        if (res.ok && !sealed && !al.keySaved) { al.keySaved = true; ctx.save(); if (host && PL().render) { PL().render(host, ctx); return; } }
        say2.textContent = res.message;
      } catch (e) { say2.textContent = tr('Could not read that file: {m}', { m: e && e.message || e }); }
    });
    const saveKey = () => ctx.A.saveFile(`${name} key.json`, mem.text, 'application/json');
    const keyBox = el('div', { class: 'alblock alkey' }, el('h2', { text: tr('Key') }),
      el('p', { text: tr('The Key shows which group each code is in: keep it private until measuring is finished, in two copies, as Tally cannot recreate it.') }),
      el('p', { class: 'alkeystate', 'data-key-saved': al.keySaved ? 'yes' : 'no', role: 'status', text: keyState }),
      el('div', { class: 'alacts' },
        mine && !sealed ? el('button', { type: 'button', class: al.keySaved ? 'btn' : 'btn primary', 'data-act': 'key-save', text: tr('Download key file'), onclick: saveKey }) : null,
        el('button', { type: 'button', class: 'btn', 'data-act': 'key-check', text: al.keySaved || sealed ? tr('Check a Key against this plan') : tr('Check the saved Key'), onclick: () => chooser.click() }),
        al.keySaved && mine && !sealed ? el('button', { type: 'button', class: 'btn', 'data-act': 'key-second', text: tr('Save a second copy'), onclick: saveKey }) : null),
      chooser);
    const caveats = [];
    if (al.varies && al.varies.length) {
      const ns = al.varies.map(n => BLOCK_WORDS()[n] || n), what = cap(ns.length > 1 ? tr('{a} and {b}', { a: ns.slice(0, -1).join(', '), b: ns[ns.length - 1] }) : ns[0]);
      caveats.push(al.varies.length === 1 ? tr('{what} varies and is not balanced: include it in the analysis.', { what }) : tr('{what} vary and are not balanced: include them in the analysis.', { what }));
    }
    const printAll = () => print(tr('Allocation'), [...(listRows[0].length > 1 ? [el('h2', { text: tr('Allocation list') }), table(listRows)] : []), ...(lay ? [el('h2', { text: tr('Layout') }), picture()] : []), el('h2', { text: tr('Measuring order') }), table(orderRows), el('h2', { text: tr('Code sheet') }), table(codeRows)]);
    return [
      el('p', { class: 'alsum', text: al.sexHalf ? tr('{line}, half female, half male.', { line: howMany(al, word) }) : tr('{line}.', { line: howMany(al, word) }) }),
      ...caveats.map(t => el('p', { class: 'almsg', text: t })),
      listRows[0].length > 1 ? block(tr('Allocation list'), listRows, 'allocation list') : null,
      lay ? el('div', { class: 'alblock' }, el('h2', { text: tr('Layout') }), picture()) : null,
      block(tr('Measuring order'), orderRows, 'measuring order'),
      block(tr('Code sheet'), codeRows, 'code sheet'),
      el('div', { class: 'alacts alprint' }, el('button', { type: 'button', class: 'btn', 'data-act': 'print-all', text: tr('Print all'), onclick: printAll }),
        root.TallyPlanSeal && root.TallyPlanSeal.printBlankSheet ? el('button', { type: 'button', class: 'btn', 'data-act': 'print-blank', text: tr('Print blank data sheet'), onclick: () => root.TallyPlanSeal.printBlankSheet(p) }) : null),
      keyBox,
    ];
  }

  /* the section the Plan shows under its layout */
  function section(p, ctx, host) {
    if (!AL() || !PL()) return null;
    const a = p.plan.answers, sealed = !!p.plan.sealed, saved = stored(a);
    const opts = { method: methodFor(a), order: 'balanced', vary: false, prep: false, useLayout: !!(a.layout || (p.plan.layoutShape && !variesOf(a).length)), ratio: null, levels: 0 };
    const msg = el('p', { class: 'almsg', role: 'status' }), out = el('div', { class: 'alout' });
    /* a label, or with an (i) a heading row of its own, so the (i) button is never inside the label of the control */
    const lab = (text, ctl, i, cls) => {
      if (!i) return el('label', { class: 'alf' + (cls ? ' ' + cls : '') }, el('span', { class: 'alft', text }), ctl);
      if (ctl.setAttribute) ctl.setAttribute('aria-label', text);
      return el('div', { class: 'alf' + (cls ? ' ' + cls : '') }, el('div', { class: 'alfh' }, el('span', { class: 'alft', text }), i.b), i.line, ctl);
    };
    const sel = (list, key, then) => { const s = el('select', { class: 'layctl' }, Object.entries(list).map(([v, t]) => el('option', { value: v, text: t }))); s.value = opts[key]; s.addEventListener('change', () => { opts[key] = s.value; if (then) then(); }); return s; };
    const chk = (label, key) => { const c = el('input', { type: 'checkbox' }); c.checked = !!opts[key]; c.addEventListener('change', () => { opts[key] = c.checked; }); return el('label', { class: 'alchk' }, c, el('span', { text: label })); };
    const ratio = el('input', { type: 'text', id: 'al-ratio', class: 'laynum alratio', value: '', placeholder: '1:1', 'aria-label': tr('Group sizes, for example 2:1'), maxlength: '20' });
    ratio.addEventListener('change', () => {
      const parts = ratio.value.split(/[:\/ ,]+/).filter(Boolean).map(Number), k = PL().groupsOf(a).length;
      const ok = !parts.length || (parts.length === k && parts.every(x => Number.isInteger(x) && x > 0));   /* empty is equal groups */
      opts.ratio = ok && !parts.every(x => x === parts[0]) ? parts : null;
      msg.textContent = !ok ? tr('Give one whole number for each group, for example 2:1.') : '';
    });
    const first = variesOf(a)[0];
    const levels = first && !opts.useLayout ? el('input', { type: 'number', class: 'laynum', min: '2', max: '12', value: String(first.levels), 'aria-label': tr('How many {places}', { places: pluralOf(first.name, 2) }) }) : null;
    if (levels) levels.addEventListener('change', () => { opts.levels = Number(levels.value) || 0; });
    if (noGroups(a)) return el('details', { class: 'laybox alloc', open: '' }, el('summary', { class: 'laysum', text: tr('Allocation, measuring order and codes') }), el('p', { class: 'almsg', 'data-act': 'one-group', text: tr('With one group there is nothing to share out between groups.') }));
    const go = el('button', { type: 'button', class: 'btn primary', 'data-act': 'allocate', text: saved ? tr('Make a new allocation') : tr('Make the allocation') });
    go.addEventListener('click', async () => {
      go.disabled = true; msg.textContent = '';
      try {
        /* a new allocation replaces the list, the order and every code anyone may already hold: asked first whenever there is one */
        const why = stored(a) && a.allocation.keySaved ? tr('This replaces the allocation, the measuring order and every code, and the Key you saved will no longer fit. Continue?') : tr('This replaces the allocation, the measuring order and every code. Continue?');
        if (stored(a) && !(ctx.A && typeof ctx.A.ask === 'function' && await ctx.A.ask(tr('Make a new allocation?'), why, tr('Make a new one')))) { go.disabled = false; return; }
        const r = await make(p, ctx, opts);
        if (r.error) { msg.textContent = r.error; go.disabled = false; return; }
        if (r.warnings.length) NOTES.set(p.id, { fp: a.allocation.fingerprint, text: r.warnings.join(' ') }); else NOTES.delete(p.id);
        if (host && PL().render) PL().render(host, ctx);   /* draws the Plan again: the results and the seal list now hold the allocation */
        else msg.textContent = r.warnings.join(' ');
      } catch (e) { msg.textContent = tr('Could not make the allocation: {m}', { m: e && e.message || e }); go.disabled = false; }
    });
    const place = placeWord(a);
    /* group sizes and mixed block sizes do nothing for these methods: hidden while one is chosen */
    const sizesInfo = info(tr('Group sizes'), tr('Ratio between treatment groups (leave blank or 1:1 for equal groups; e.g. 2:1 if one group is twice as large). This is the group ratio, not subjects per cage or container.'));
    const sizesLbl = el('label', { class: 'alft', for: 'al-ratio', text: tr('Group sizes') });
    const sizesWrap = el('div', { class: 'alf' }, el('div', { class: 'alfh' }, sizesLbl, sizesInfo.b), sizesInfo.line, ratio);
    const varyChk = chk(tr('Mix the set sizes'), 'vary');
    const varyInfo = info(tr('Mix the set sizes'), tr('Randomly varies small block sizes so nobody can predict the last assignment in a block.'));
    const varyWrap = el('div', { class: 'alf' }, el('div', { class: 'alfh' }, varyChk, varyInfo.b), varyInfo.line);
    const prepChk = chk(tr('Also give each group a code, for solutions or preparations'), 'prep');
    const prepInfo = info(tr('Group preparation codes'), tr('Generates blinded preparation codes (such as Preparation A and Preparation B) alongside individual unit codes.'));
    const prepWrap = el('div', { class: 'alf' }, el('div', { class: 'alfh' }, prepChk, prepInfo.b), prepInfo.line);
    const fit = () => {
      const off = OWN_DESIGN.includes(opts.method);
      sizesWrap.hidden = off; sizesLbl.hidden = off;
      varyWrap.hidden = off; varyChk.hidden = off;
    };
    fit();
    const bar = el('div', { class: 'alform' },
      lab(tr('Method'), sel(METHODS(a), 'method', fit), info(tr('Method'), tr('How Tally shares them out between the groups at random; the first choice fits your plan.')), 'almethod'),
      sizesWrap,
      levels ? lab(tr('How many {places}', { places: pluralOf(first.name, 2) }), levels) : null,
      lab(tr('Measure in order'), sel(Object.assign({ balanced: tr('Balanced across groups'), random: tr('Random') }, first || opts.useLayout ? { by_block: tr('One {place} after another', { place }) } : {}), 'order'), info(tr('Measure in order'), tr('Measuring in this order keeps the time of measuring from lining up with the groups.'))),
      varyWrap,
      prepWrap);
    const say2 = el('p', { class: 'almsg', role: 'status' });
    const kept = NOTES.get(p.id);
    /* the status line: the room note (from the stored allocation, so no redraw loses it), then this session's notes from making the list */
    const roomNote = saved && saved.layoutRoom ? tr('There is room for {capacity} in a layout, so these {n} are allocated without one.', { capacity: saved.layoutRoom.capacity, n: saved.layoutRoom.n }) : '';
    msg.textContent = [roomNote, saved && kept && kept.fp === saved.fingerprint ? kept.text : ''].filter(Boolean).join(' ');
    if (saved) out.replaceChildren(...results(p, ctx, saved, host, say2).filter(Boolean), say2);   /* replaceChildren writes a null as the word "null" */
    return el('details', { class: 'laybox alloc', ...(saved ? { open: '' } : {}) },
      el('summary', { class: 'laysum', text: tr('Allocation, measuring order and codes') }),
      sealed ? null : bar, sealed ? null : el('div', { class: 'alacts alrun' }, go), msg, out);
  }

  /* the lines the seal lists: how many, the method and the Key's fingerprint (no seed, no group) */
  function sealItems(a) {
    const al = a && stored(a);
    if (!al) return [];
    return [[tr('Allocation'), tr('{line}, list fingerprint {fp}', { line: howMany(al, al.placeWord || placeWord(a)), fp: String(al.fingerprint || '').slice(0, 12) })],
      ...(al.keySaved ? [[tr('Key'), tr('saved and checked, fingerprint {fp}', { fp: String(al.keyFingerprint || '').slice(0, 12) })]] : [])];   /* not saved: said once, beside the seal button */
  }

  root.TallyPlanAllocation = { section, sealItems, sealBlock, sealShort, keyCheck, noGroups, placeWord, inputs, perGroup, blocksOf, methodFor, make, MAX_UNITS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
