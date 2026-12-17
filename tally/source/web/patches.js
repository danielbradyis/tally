/* Tally Patches (Oscail Office): safe, data-only patch importer, kept strictly separate from spreadsheet Open.
   Supports Format 1 Tally Patches (manifest, validated question session via TrialSession.check, allow-listed built-in
   analysis method ids, optional words) and custom field word-list packs (via TallyField.ownAdd).
   Nothing from a patch file ever executes: it is parsed as JSON only, checked for prototype pollution, size/depth/node
   limits and code-like keys or strings in linear time, and every text reaches the page via textContent only.
   Storage keys: localStorage "tally.addins" and "tally.addins.log" (local only, never sent anywhere).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (x, v) => (root.TALLY_T ? root.TALLY_T.tr(x, v) : String(x).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m)));
  const KEY = 'tally.addins', LOG_KEY = 'tally.addins.log';
  const FORMAT = 1, MAX_BYTES = 2 * 1024 * 1024, MAX_DEPTH = 16, MAX_NODES = 60000, MAX_ADDINS = 20, MAX_LOG = 100;
  const MAX_METHODS = 30, MAX_WORDS = 200, MAX_TEXT = 4000, MAX_KEY = 200;
  const KINDS = ['module', 'questions'], CHANNELS = ['release', 'test'];
  /* Built-in analysis method ids that a verified Format 1 patch may reference */
  const METHODS = [
    'circadian.cosinor', 'circadian.rayleigh', 'circadian.circular-mean', 'circadian.watson-williams',
    'emmi.keyness', 'emmi.collocation', 'emmi.dispersion', 'emmi.agreement', 'emmi.correspondence', 'emmi.contingency',
  ];
  const ID = /^[a-z][a-z0-9-]{1,39}$/, WORD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  const VERSION = /^\d{1,4}(?:\.\d{1,4}){0,2}$/, SIGNER = /^[A-Za-z0-9._:@+\/=-]{1,200}$/;
  const LINE = (s, max) => typeof s === 'string' && s.length <= max && s.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(s);
  const NEVER = ['prototype'].concat(Object.getOwnPropertyNames(Object.prototype));
  const CODE_KEYS = ['code', 'script', 'scripts', 'html', 'css', 'wasm', 'js', 'javascript', 'eval', 'function', 'module_code'];
  /* Linear-time checks on bounded strings: no overlapping quantifiers */
  const CODE_URL = /\.(?:m?js|cjs|wasm|css|html?|svg)$/i;
  const CODE_TEXT = [
    /<\s*(?:\/\s*)?(?:script|iframe|style|object|embed|link|meta|base|form|svg|math|frame|frameset|applet|template)\b/i,
    /(?:java|vb)script\s*:/i, /\bon[a-z]{2,30}\s*=/i, /\burl\s*\(/i, /[@]import\b/i,
    /\bdata\s*:\s*[a-z]{1,30}\/[a-z0-9.+-]{1,100}[;,]/i,
    /\bimport\s*\(/i, /\brequire\s*\(/i,
    { test: s => s.split(/\s/).some(w => { const i = w.search(/https?:\/\//i); return i >= 0 && CODE_URL.test(w.slice(i).split(/[?#]/)[0]); }) },
  ];
  const RESERVED = ['tally', 'oscail', 'core', 'built-in', 'builtin', 'own', 'own-lists', 'neutral', 'general', 'start', 'sus', 'finish',
    'end', 'saved', 'numbers', 'addin', 'addins', 'patch', 'patches', 'test', 'release'];
  const SPEC = {
    format: FORMAT, maxBytes: MAX_BYTES, maxDepth: MAX_DEPTH, maxNodes: MAX_NODES, maxMethods: MAX_METHODS, maxWords: MAX_WORDS,
    kinds: KINDS, channels: CHANNELS, methods: METHODS, reserved: RESERVED, codeKeys: CODE_KEYS, never: NEVER,
    id: ID.source, version: VERSION.source, signer: SIGNER.source, wordKey: WORD_KEY.source,
    need: ['format', 'id', 'name', 'version', 'kind', 'tally_min', 'channel', 'session', 'methods'],
    may: ['key_id', 'delegated_by', 'words'],
  };

  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const clone = v => JSON.parse(JSON.stringify(v));
  const cut = (s, n) => String(s).slice(0, n);
  function bytes(s) {
    if (s.length > MAX_BYTES) return s.length;
    let b = 0;
    for (const ch of s) { const c = ch.codePointAt(0); b += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
    return b;
  }
  const verParts = v => String(v || '').replace(/-.*$/, '').split('.').map(Number);
  function older(a, b) {
    const x = verParts(a), y = verParts(b);
    for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0; }
    return false;
  }
  const no = why => ({ ok: false, why });

  function takenIds() {
    const out = new Set(RESERVED);
    const F = root.TallyField; if (F && typeof F.NEUTRAL_ID === 'string') out.add(F.NEUTRAL_ID);
    if (isObj(root.TRIAL_PACKS)) Object.keys(root.TRIAL_PACKS).forEach(k => out.add(k));
    const T = root.OSCAIL_FIELD_TREE;
    if (isObj(T) && Array.isArray(T.domains)) {
      for (const d of T.domains) {
        if (!isObj(d)) continue;
        out.add(d.id);
        for (const p of Array.isArray(d.panels) ? d.panels : []) {
          if (!isObj(p)) continue;
          out.add(p.id);
          for (const s of Array.isArray(p.studies) ? p.studies : []) if (isObj(s)) out.add(s.id);
        }
      }
    }
    return out;
  }

  function scan(data) {
    let nodes = 0;
    const stack = [[data, 0, '']];
    while (stack.length) {
      const [v, depth, where] = stack.pop();
      if (++nodes > MAX_NODES) return tr('This Tally Patch has too many entries to be read safely.');
      if (depth > MAX_DEPTH) return tr('This Tally Patch is nested too deeply to be read safely.');
      if (typeof v === 'string') {
        if (v.length > MAX_TEXT) return tr('This Tally Patch has text that is too long (at {where}).', { where: where || 'the top' });
        if (CODE_TEXT.some(re => re.test(v))) return tr('This Tally Patch was refused because it holds something that looks like code (at {where}). Patches may hold data and words only.', { where: where || 'the top' });
        continue;
      }
      if (!v || typeof v !== 'object') continue;
      const arr = Array.isArray(v);
      for (const k of Object.keys(v)) {
        const at = where ? where + '.' + cut(k, 40) : cut(k, 40);
        if (k.length > MAX_KEY) return tr('This Tally Patch has a key name that is too long (at {where}).', { where: at });
        if (!arr) {
          if (NEVER.includes(k)) return tr('This Tally Patch uses a key name that is not allowed ("{k}").', { k: cut(k, 40) });
          if (CODE_KEYS.includes(k.toLowerCase()) || CODE_TEXT.some(re => re.test(k))) return tr('This Tally Patch was refused because it holds something that looks like code (at {where}). Patches may hold data and words only.', { where: at });
        }
        stack.push([v[k], depth + 1, at]);
      }
    }
    return '';
  }

  function check(text, opts) {
    const o = opts || {};
    if (typeof text !== 'string') return no(tr('This file could not be read.'));
    if (bytes(text) > MAX_BYTES) return no(tr('This file is too big to be a Tally Patch (over 2 MB).'));
    let data, bad = '';
    try { data = JSON.parse(text, function (k, v) { if (!bad && NEVER.includes(k)) bad = k; return v; }); }
    catch { return no(tr('This file is not a Tally Patch (could not be read as JSON). Spreadsheets belong under Open, not Tally Patch.')); }
    if (bad) return no(tr('This Tally Patch uses a key name that is not allowed ("{k}").', { k: bad }));
    const s = scan(data); if (s) return no(s);
    if (!isObj(data)) return no(tr('This file is not a Tally Patch: it must be a JSON object.'));
    if (data.format === undefined) return no(tr('This file is not a Tally Patch: it has no format number.'));
    if (data.format !== FORMAT) return no(tr('This Tally Patch uses format {n}, which this version of Tally cannot read.', { n: cut(JSON.stringify(data.format), 20) }));
    if (typeof data.id !== 'string' || !ID.test(data.id) || NEVER.includes(data.id)) return no(tr('This Tally Patch needs an "id" of 2 to 40 lowercase letters, digits or hyphens, starting with a letter.'));
    if (!LINE(data.name, 80)) return no(tr('This Tally Patch needs a single-line "name" (up to 80 characters).'));
    if (typeof data.version !== 'string' || !VERSION.test(data.version)) return no(tr('This Tally Patch needs a "version" such as 1.0.0.'));
    if (!KINDS.includes(data.kind)) return no(tr('This Tally Patch needs a "kind": one of {list}.', { list: KINDS.join(', ') }));
    if (typeof data.tally_min !== 'string' || !VERSION.test(data.tally_min)) return no(tr('This Tally Patch needs a "tally_min" version, such as 1.0.0.'));
    if (!CHANNELS.includes(data.channel)) return no(tr('This Tally Patch needs a "channel": one of {list}.', { list: CHANNELS.join(', ') }));
    const allowTest = o.testBuild !== undefined ? !!o.testBuild : root.TALLY_ADDIN_TEST === true;
    if (data.channel === 'test' && !allowTest) return no(tr('This is a test-channel patch and cannot be installed in a release build of Tally.'));
    const curVer = o.tallyVersion !== undefined ? o.tallyVersion : (root.TALLY_VERSION || '1.0.0');
    if (curVer && VERSION.test(String(curVer).replace(/-.*$/, '')) && older(curVer, data.tally_min)) return no(tr('This Tally Patch requires Tally {need} or newer (this copy is {have}).', { need: data.tally_min, have: curVer }));
    const taken = o.taken instanceof Set ? o.taken : takenIds();
    if (taken.has(data.id) && o.replacing !== data.id) return no(tr('Tally already uses the id "{id}", so this patch cannot replace it.', { id: cut(data.id, 40) }));
    for (const k of ['key_id', 'delegated_by']) if (data[k] !== undefined && data[k] !== null && (typeof data[k] !== 'string' || !SIGNER.test(data[k]))) return no(tr('In this Tally Patch, "{k}" must be a single token (up to 200 characters).', { k }));
    if (!Array.isArray(data.methods)) return no(tr('This Tally Patch needs "methods", a list of built-in calculations it uses.'));
    if (data.methods.length > MAX_METHODS) return no(tr('This Tally Patch lists more than {n} calculations.', { n: MAX_METHODS }));
    const seen = new Set();
    for (const m of data.methods) {
      if (typeof m !== 'string') return no(tr('Each calculation in "methods" must be text.'));
      if (!METHODS.includes(m)) return no(tr('This Tally Patch asks for a calculation this version of Tally does not have ("{m}").', { m: cut(m, 60) }));
      if (seen.has(m)) return no(tr('This Tally Patch lists "{m}" more than once.', { m: cut(m, 60) }));
      seen.add(m);
    }
    if (data.words !== undefined) {
      if (!isObj(data.words)) return no(tr('In this Tally Patch, "words" must be a JSON object.'));
      const ks = Object.keys(data.words);
      if (ks.length > MAX_WORDS) return no(tr('This Tally Patch defines more than {n} words.', { n: MAX_WORDS }));
      for (const k of ks) {
        if (!WORD_KEY.test(k) || !LINE(data.words[k], 200)) return no(tr('In this Tally Patch, the word entry "{k}" is not valid.', { k: cut(k, 40) }));
      }
    }
    const sessCheck = typeof o.sessionCheck === 'function' ? o.sessionCheck : (root.TrialSession && typeof root.TrialSession.check === 'function' ? root.TrialSession.check : null);
    if (!sessCheck) return no(tr('Tally cannot check question sessions right now, so this patch was not installed.'));
    if (!isObj(data.session)) return no(tr('This Tally Patch needs a "session" object.'));
    const sr = sessCheck(data.session);
    if (sr && Array.isArray(sr.errors) && sr.errors.length) {
      const p = String(sr.errors[0]);
      return no(tr('This Tally Patch has a problem in its questions: {why}.', { why: cut(p.charAt(0).toLowerCase() + p.slice(1), 160) }));
    }
    const packs = data.session.packs ? (Array.isArray(data.session.packs) ? data.session.packs : Object.values(data.session.packs)) : [];
    for (const p of packs) {
      if (isObj(p) && typeof p.id === 'string' && isObj(root.TRIAL_PACKS) && has(root.TRIAL_PACKS, p.id) && !(o.ownPacks || new Set()).has(p.id)) {
        return no(tr('Tally already has a built-in word list called "{id}", so this patch cannot use that id.', { id: cut(p.id, 60) }));
      }
    }
    const addin = {};
    for (const k of SPEC.need.concat(SPEC.may)) if (data[k] !== undefined) addin[k] = clone(data[k]);
    return { ok: true, addin };
  }

  function store() { try { return root.localStorage; } catch { return null; } }
  function readRaw() {
    let o = null;
    try { const L = store(); o = JSON.parse((L && L.getItem(KEY)) || 'null'); } catch { o = null; }
    return isObj(o) && o.v === 1 && isObj(o.addins) ? o.addins : {};
  }
  function read(opts) {
    const raw = readRaw(), out = {};
    for (const k of Object.keys(raw)) {
      if (Object.keys(out).length >= MAX_ADDINS) break;
      const a = raw[k]; if (!ID.test(k) || !isObj(a) || a.id !== k) continue;
      const r = check(JSON.stringify(a), Object.assign({ replacing: k }, opts || {}));
      if (r.ok) out[k] = r.addin;
    }
    return out;
  }
  function write(addins) { try { store().setItem(KEY, JSON.stringify({ v: 1, addins })); return true; } catch { return false; } }
  function log() {
    let a = null;
    try { a = JSON.parse((store() && store().getItem(LOG_KEY)) || 'null'); } catch { a = null; }
    return Array.isArray(a) ? a.filter(isObj).slice(-MAX_LOG) : [];
  }
  function note(what, fields) {
    const e = Object.assign({ at: new Date().toISOString(), what }, fields);
    for (const k of ['id', 'name', 'version', 'why']) if (e[k] !== undefined) e[k] = cut(e[k], 200);
    try { const L = store(); if (L) L.setItem(LOG_KEY, JSON.stringify(log().concat(e).slice(-MAX_LOG))); } catch { /* log is best-effort */ }
  }
  function sync(opts) {
    const kept = read(opts), out = {};
    for (const [id, a] of Object.entries(kept)) out[id] = { id, name: a.name, version: a.version, kind: a.kind, methods: a.methods.slice(), session: clone(a.session) };
    root.TALLY_ADDIN_SESSIONS = out;
    return Object.keys(out).length;
  }

  /* Add either a Format 1 Tally Patch or a data-only Field Word List pack (after passing our strict code scan) */
  function add(text, opts) {
    const rawText = String(text == null ? '' : text);
    if (bytes(rawText) > MAX_BYTES) {
      const why = tr('This file is too big to be a Tally Patch (over 2 MB).');
      note('refuse', { why }); return { ok: false, why };
    }
    /* Detect a custom Field Patch JSON (format 1 or omitted, no session/methods, has words + id + name) and route safely through scan() + TallyField.ownAdd */
    let parsed = null, badKey = '';
    try { parsed = JSON.parse(rawText, function (k, v) { if (!badKey && NEVER.includes(k)) badKey = k; return v; }); } catch { parsed = null; }
    if (badKey) {
      const why = tr('This Tally Patch uses a key name that is not allowed ("{k}").', { k: badKey });
      note('refuse', { why }); return { ok: false, why };
    }
    if (isObj(parsed) && parsed.session === undefined && parsed.methods === undefined && isObj(parsed.words) && root.TallyField && typeof root.TallyField.ownAdd === 'function') {
      const bad = scan(parsed);
      if (bad) { note('refuse', { why: bad }); return { ok: false, why: bad }; }
      const r = root.TallyField.ownAdd(rawText);
      if (r.ok) { note('install', { id: r.id, name: r.name, version: 'pack' }); return { ok: true, id: r.id, name: r.name, kind: 'field' }; }
      note('refuse', { why: r.why }); return { ok: false, why: r.why };
    }
    const kept = read(opts);
    const id = isObj(parsed) && typeof parsed.id === 'string' && has(kept, parsed.id) ? parsed.id : null;
    const r = check(rawText, Object.assign({ replacing: id }, opts || {}));
    if (r.ok && !has(kept, r.addin.id) && Object.keys(kept).length >= MAX_ADDINS) {
      r.ok = false; r.why = tr('Only {n} Tally Patches can be installed. Remove one first.', { n: MAX_ADDINS });
    }
    if (r.ok) {
      kept[r.addin.id] = r.addin;
      if (!write(kept)) { r.ok = false; r.why = tr('This browser could not keep the Tally Patch.'); }
    }
    if (!r.ok) { note('refuse', { why: r.why }); return { ok: false, why: r.why }; }
    note('install', { id: r.addin.id, name: r.addin.name, version: r.addin.version });
    sync(opts);
    return { ok: true, id: r.addin.id, name: r.addin.name, kind: r.addin.kind };
  }

  function remove(id, opts) {
    const raw = readRaw(); if (typeof id !== 'string' || !has(raw, id)) return false;
    const name = isObj(raw[id]) && typeof raw[id].name === 'string' ? raw[id].name : '';
    delete raw[id]; write(raw); note('remove', { id, name }); sync(opts);
    return true;
  }

  function list(opts) {
    const patches = Object.values(read(opts)).map(a => ({
      id: a.id, name: a.name, version: a.version,
      kind: a.kind === 'module' ? 'module' : 'questions',
      kindLabel: a.kind === 'module' ? tr('Analysis patch') : tr('Question patch'),
      source: tr('From file'),
    }));
    const fields = root.TallyField && typeof root.TallyField.own === 'function'
      ? root.TallyField.own().map(f => ({
        id: f.id, name: f.name, version: '', kind: 'field', kindLabel: tr('Field Patch'), source: tr('Saved locally'),
      }))
      : [];
    return patches.concat(fields);
  }

  const PATCH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 4a2.2 2.2 0 1 1 4.4 0h3.6a1.5 1.5 0 0 1 1.5 1.5v3.6a2.2 2.2 0 1 1 0 4.4v3.6a1.5 1.5 0 0 1-1.5 1.5h-4.1a2.2 2.2 0 1 0-4.4 0H5.5A1.5 1.5 0 0 1 4 17.1v-3.6a2.2 2.2 0 1 0 0-4.4V5.5A1.5 1.5 0 0 1 5.5 4h4z" fill="#dbeafe" stroke="#1b56a8" stroke-width="1.6" stroke-linejoin="round"/><circle cx="17.5" cy="17.5" r="4" fill="#009E73" stroke="#ffffff" stroke-width="1.4"/><path d="M17.5 15.7v3.6M15.7 17.5h3.6" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/></svg>';

  let win = null;
  function open() {
    const U = root.UI, doc = root.document; if (!U || !doc) return;
    if (win) { if (!win.open && typeof win.showModal === 'function') win.showModal(); return; }
    const el = (...a) => U.el(...a);
    const msg = el('p', { class: 'patch-msg', role: 'status', hidden: true });
    const countEl = el('span', { class: 'patch-cnt' });
    const rows = el('div', { class: 'patch-list' });

    const setMsg = (text, kind) => {
      msg.textContent = text || '';
      msg.hidden = !text;
      msg.className = 'patch-msg' + (kind ? ' ' + kind : '');
    };
    const show = () => {
      const items = list();
      countEl.textContent = items.length === 1 ? tr('1 patch installed') : tr('{n} patches installed', { n: items.length });
      if (!items.length) {
        rows.replaceChildren(el('div', { class: 'patch-empty' },
          el('strong', { text: tr('No Tally Patches installed yet.') }),
          el('span', { text: tr('Click Import Tally Patch above to add a verified question pack, analysis patch, or custom field word list (.json).') })));
        return;
      }
      rows.replaceChildren(...items.map(a => el('div', { class: 'patch-row', 'data-id': a.id },
        el('div', { class: 'patch-info' },
          el('div', { class: 'patch-name-row' },
            el('b', { text: a.name }),
            el('span', { class: 'patch-badge ' + a.kind, text: a.kindLabel }),
            a.version ? el('span', { class: 'patch-ver', text: 'v' + a.version }) : null),
          el('span', { class: 'patch-src', text: a.source })),
        el('button', {
          type: 'button', class: 'btn', 'data-act': 'patch-remove',
          text: tr('Remove'), 'aria-label': tr('Remove {name}', { name: a.name }),
          onclick: () => {
            if (a.kind === 'field' && root.TallyField && root.TallyField.ownRemove) root.TallyField.ownRemove(a.id);
            else remove(a.id);
            setMsg(tr('Removed "{name}".', { name: a.name }), 'ok');
            show();
          },
        }))));
    };

    const pick = el('input', { type: 'file', accept: '.json,.tallypatch,application/json', 'data-act': 'patch-file', hidden: true });
    pick.addEventListener('change', async () => {
      const f = pick.files && pick.files[0]; pick.value = ''; if (!f) return;
      if (/\.(?:xlsx?|csv|tsv|ods)$/i.test(f.name || '')) {
        const why = tr('"{name}" is a spreadsheet. Open data files with Open in the ribbon; Tally Patch is strictly for verified patch files.', { name: cut(f.name, 60) });
        note('refuse', { why }); setMsg(why, 'err'); return;
      }
      if (f.size > MAX_BYTES) {
        const why = tr('This file is too big to be a Tally Patch (over 2 MB).');
        note('refuse', { why: 'too big' }); setMsg(why, 'err'); return;
      }
      let text = '';
      try { text = await f.text(); } catch { text = ''; }
      const r = add(text);
      if (r.ok) setMsg(tr('Installed "{name}".', { name: r.name }), 'ok');
      else setMsg(r.why, 'err');
      show();
    });

    const ic = el('span', { class: 'patch-hd-ic', 'aria-hidden': 'true' });
    ic.innerHTML = PATCH_SVG;
    const head = el('div', { class: 'patch-head' },
      el('div', { class: 'patch-htitle' }, ic, el('h2', { id: 'patches-h', text: tr('Tally Patches') })),
      el('button', { type: 'button', class: 'patch-x', 'aria-label': tr('Close'), text: '\u00d7', onclick: () => d.close() }));

    const noteBox = el('div', { class: 'patch-banner' },
      el('strong', { text: tr('Data-only patches, separate from spreadsheets') }),
      el('p', { text: tr('Tally Patches add verified field word lists, question packs, or analysis modules without running untrusted code. Keep data spreadsheets (.xlsx, .csv, .tsv) under Open so a data file can never change how Tally behaves.') }));

    const bar = el('div', { class: 'patch-bar' },
      el('button', { type: 'button', class: 'btn primary', 'data-act': 'patch-import', text: tr('Import Tally Patch\u2026'), onclick: () => pick.click() }),
      countEl);

    const d = el('dialog', { class: 'dlg patches-dlg', 'aria-labelledby': 'patches-h' },
      head, noteBox, bar, msg, rows, pick,
      el('div', { class: 'btns end' },
        el('button', { type: 'button', class: 'btn', text: tr('Close'), onclick: () => d.close() })));
    d.addEventListener('close', () => { d.remove(); win = null; if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail(); });
    win = d; show(); doc.body.append(d);
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }

  const api = { FORMAT, SPEC, KEY, LOG_KEY, MAX_BYTES, MAX_ADDINS, METHODS, check, scan, read, add, remove, list, log, sync, open, takenIds };
  root.TallyPatches = api;
  root.TallyAddin = api;
  if (root.document && typeof root.document.addEventListener === 'function') {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => sync());
    else setTimeout(() => sync(), 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
