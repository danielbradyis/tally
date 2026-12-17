/* The opening, round 3: "Let's start light". One screen; the question changes in place. Reads window.OPENING and window.ART.
   A trial, not program code. MIT, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const O = window.OPENING, ART = window.ART || {};
  const $ = s => document.querySelector(s), esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const KEY = 'tally.opening.r3';
  let F = {}; try { F = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(F)); } catch (e) { } };
  let bubble = false, notes = {}; try { notes = JSON.parse(localStorage.getItem(KEY + '.notes') || '{}'); } catch (e) { }
  const org = () => O.organisms.find(o => o.id === F.organism);
  const isAnimal = () => org() && ['mice', 'rats', 'flies', 'zebrafish', 'worms'].includes(org().id);
  const fill = t => t.replace(/\{many\}/g, org() ? org().many : 'animals').replace(/\{one\}/g, org() ? org().one : 'animal').replace(/\{what\}/g, F.what || 'it');

  const order = () => ['organism', ...O.steps.filter(s => !(s.when && !Object.entries(s.when).every(([k, v]) => v.includes(F[k])))).map(s => s.id)];
  let at = F._at && order().includes(F._at) ? F._at : 'organism';
  const go = id => { at = id; F._at = id; save(); render(true); };
  const next = () => { const o = order(), i = o.indexOf(at); go(o[Math.min(i + 1, o.length - 1)]); };
  const back = () => { const o = order(), i = o.indexOf(at); go(o[Math.max(i - 1, 0)]); };

  // ---------- the chart: drawing and chips ----------
  function chips() {
    const o = org(); if (!o) return ''; const c = []; const add = (id, t) => c.push(`<span class="chip" data-go="${id}">${esc(t)}</span>`);
    add('organism', o.name + (F.strain ? ' · ' + F.strain : ''));
    if (F.total) add('details', `${F.total} in total`); if (F.female || F.male) add('details', `${F.female || '?'} female · ${F.male || '?'} male`); if (F.age) add('details', `${F.age} ${F.age_unit || 'weeks'} old`); if (F.related && F.related !== "I don't know") add('details', F.related);
    const lab = (id) => { const st = O.steps.find(s => s.id === id); const opt = st && st.options && st.options.find(x => x.id === F[id]); return opt ? fill(opt.label) : ''; };
    if (F.source && !['unknown', 'undecided'].includes(F.source)) add('source', lab('source').toLowerCase());
    (F.measures || []).forEach(m => add('measure', m.name + (m.of ? ` (${m.of})` : '')));
    if (F.differ === 'yes' && F.what) add('what', `some get ${F.what}`); if (F.differ === 'no') add('differ', 'all kept the same');
    if (F.others === 'same_without') add('others', `others: the same, without ${F.what || 'it'}`); if (F.others === 'something' && F.others_what) add('others', `others: ${F.others_what}`);
    if (F.duration) add('duration', `${F.duration} ${F.duration_unit || 'weeks'}`);
    Object.entries(F.more || {}).forEach(([k, v]) => { if (v) add('more', `${O.steps.find(s => s.id === 'more').items.find(i => i.id === k).label.toLowerCase()}: ${v}`); });
    return c.join('');
  }
  function chart() { const o = org(); if (!o) return ''; return `<div class="art-wrap"><div class="art" title="Click to add details">${ART[o.art] || ''}</div><button class="plus" id="plus">+</button><span class="tag" id="tag">more details</span></div><div class="chips">${chips()}</div>`; }

  // ---------- the question, one at a time ----------
  function question() {
    if (at === 'organism') { const q = F._typed || ''; const ql = q.toLowerCase(); const hits = q.length ? O.organisms.filter(o => o.name.toLowerCase().startsWith(ql) || o.match.some(m => m.startsWith(ql) || ql.includes(m))).slice(0, 5) : [];
      return `<div class="open"><h1 class="fade f1">${esc(O.title)}</h1><p class="fade f2">${esc(O.intro[0])}</p><p class="fade f2 small">${esc(O.intro[1])}</p>
        <div class="fade f3"><label class="ask" for="org-in">I work with …</label><input id="org-in" class="input big" autocomplete="off" value="${esc(q)}">
        <div class="hits">${hits.map(o => `<div class="hit" data-org="${o.id}">${esc(o.name)}</div>`).join('')}</div>
        ${org() ? `<div class="btnrow"><button class="btn primary" data-act="next">Next</button></div>` : ''}</div></div>`; }
    const st = O.steps.find(s => s.id === at); const chosen = F[at];
    const nav = (label) => `<div class="btnrow"><button class="btn quiet" data-act="back">Back</button><button class="btn ${chosen || label === 'Next' ? 'primary' : 'quiet'}" data-act="next">${label}</button></div>`;
    if (st.type === 'done') return `<h1>${esc(st.text)}</h1><p class="small">${esc(st.note)}</p><div class="btnrow"><button class="btn quiet" data-act="back">Back</button><button class="btn primary" data-act="restart">Start again</button></div>`;
    if (st.type === 'measure') return measureQ(st);
    if (st.type === 'text') return `<h1>${esc(fill(st.text))}</h1><input id="text-in" class="input big" value="${esc(F[at] || '')}" placeholder="${esc(st.example || '')}">${nav(F[at] ? 'Next' : 'Skip')}`;
    if (st.type === 'duration') return `<h1>${esc(fill(st.text))}</h1><div class="row"><input id="dur-in" class="input num" inputmode="numeric" value="${esc(F.duration || '')}"><select id="dur-unit" class="input">${st.units.map(u => `<option ${(F.duration_unit || 'weeks') === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>${nav(F.duration ? 'Next' : 'Skip')}`;
    if (st.type === 'more') { const m = F.more || {}; const open = F._moreOpen; const it = st.items.find(i => i.id === open);
      if (it) return `<h1>${esc(it.ask || it.label)}</h1>${it.options ? it.options.map(x => `<div class="ans ${m[it.id] === x ? 'on' : ''}" data-more-opt="${esc(x)}">${esc(x)}</div>`).join('') : `<input id="more-in" class="input big" value="${esc(m[it.id] || '')}">`}<div class="btnrow"><button class="btn primary" data-act="more-done">Done</button></div>`;
      return `<h1>${esc(st.text)}</h1><div class="taps">${st.items.map(i => `<div class="ans ${m[i.id] ? 'on' : ''}" data-more="${i.id}">${esc(i.label)}${m[i.id] ? `<span class="val">${esc(m[i.id])}</span>` : ''}</div>`).join('')}</div><div class="btnrow"><button class="btn quiet" data-act="back">Back</button><button class="btn primary" data-act="next">That's enough for now</button></div>`; }
    const opt = st.options.find(x => x.id === chosen);
    if (opt && opt.type === 'type') return `<h1>${esc(fill(st.text))}</h1><div class="ans on" data-opt="${opt.id}">${esc(fill(opt.label))}</div><label class="ask">${esc(fill(opt.ask))}</label><input id="what-in" class="input big" value="${esc(F[at + '_what'] || '')}">${nav('Next')}`;
    const help = st.help_unknown && chosen === 'unknown' ? `<p class="help">${esc(fill(st.help_unknown))}</p>` : '';
    return `<h1>${esc(fill(st.text))}</h1>${st.options.map(x => `<div class="ans ${chosen === x.id ? 'on' : ''} ${x.last ? 'last' : ''}" data-opt="${x.id}">${esc(fill(x.label))}</div>`).join('')}${help}${nav(chosen ? 'Next' : 'Skip')}`;
  }
  function measureQ(st) {
    const q = F._mtyped || '', ql = q.toLowerCase().trim(); let hits = ql ? st.library.filter(m => m.split(' ').some(w => w.startsWith(ql)) || m.startsWith(ql)).sort((a, b) => (a === ql ? -1 : b === ql ? 1 : a.startsWith(ql) ? -1 : b.startsWith(ql) ? 1 : 0)).slice(0, 5) : []; if (ql.length > 2 && !hits.includes(ql)) hits.push('add: ' + q); const list = F.measures || [];
    const c = F._clar; if (c) { const cl = st.clarify[c.key]; const opt = cl.options.find(x => x.id === c.opt); return `<h1>${esc(fill(cl.text))}</h1><p class="small">${esc(c.name)}</p>${cl.options.map(x => `<div class="ans ${c.opt === x.id ? 'on' : ''}" data-clar="${x.id}">${esc(fill(x.label))}</div>`).join('')}${opt && opt.type === 'type' ? `<input id="clar-in" class="input big" value="${esc(c.text || '')}" placeholder="${esc(opt.ask)}">` : ''}<div class="btnrow"><button class="btn primary" data-act="clar-ok" ${opt ? '' : 'disabled'}>Add it</button></div>`; }
    return `<h1>${esc(fill(st.text))}</h1><input id="m-in" class="input big" autocomplete="off" value="${esc(q)}"><div class="hits">${hits.map(m => `<div class="hit" data-m="${esc(m)}">${esc(m)}</div>`).join('')}</div>
      ${list.length ? `<div class="chips small-chips">${list.map((m, i) => `<span class="chip">${esc(m.name)}${m.of ? ` (${esc(m.of)})` : ''} <b data-rm="${i}">×</b></span>`).join('')}</div>` : ''}
      <div class="btnrow"><button class="btn quiet" data-act="back">Back</button><button class="btn ${list.length ? 'primary' : 'quiet'}" data-act="next">${list.length ? 'Next' : 'Skip'}</button></div>`;
  }
  function details() { const o = org(), d = O.details;
    return `<div class="bubble"><h2>${esc(fill(d.title))}</h2>${d.fields.filter(f => !f.animals || isAnimal()).map(f => { if (f.type === 'select-type') return `<label class="field"><span>${esc(f.label)}</span><input id="f-strain" class="input" list="strains" value="${esc(F.strain || '')}"><datalist id="strains">${o.strains.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>`;
      if (f.type === 'number') return `<label class="field"><span>${esc(fill(f.label))}</span><input id="f-${f.id}" class="input num" inputmode="numeric" value="${esc(F[f.id] || '')}"></label>`;
      if (f.type === 'age') return `<label class="field"><span>${esc(f.label)}</span><span class="row"><input id="f-age" class="input num" inputmode="numeric" value="${esc(F.age || '')}"><select id="f-age_unit" class="input">${f.units.map(u => `<option ${(F.age_unit || 'weeks') === u ? 'selected' : ''}>${u}</option>`).join('')}</select></span></label>`;
      if (f.type === 'select') return `<label class="field"><span>${esc(f.label)}</span><select id="f-related" class="input wide"><option value=""></option>${f.options.map(x => `<option ${F.related === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`; return ''; }).join('')}
      <div class="btnrow"><button class="btn primary" data-act="bubble-close">Done</button></div></div>`; }

  // ---------- render ----------
  function render(animate) {
    const qn = $('#q'); qn.innerHTML = question(); qn.classList.remove('in'); if (animate) { void qn.offsetWidth; qn.classList.add('in'); clearTimeout(window._inT); window._inT = setTimeout(() => qn.classList.remove('in'), at === 'organism' ? 1700 : 600); }
    const ch = $('#chart'); const keep = $('#bubble'); ch.innerHTML = chart(); ch.prepend(keep); const bb = keep; bb.innerHTML = bubble ? details() : ''; bb.hidden = !bubble;
    const tag = $('#tag'); if (tag) tag.hidden = !!(F.strain || F.total || F.female || F.male);
    $('#note').value = notes[at] || ''; $('#note-id').textContent = at;
    bind(); const inp = $('#org-in') || $('#m-in') || $('#text-in') || $('#what-in') || $('#clar-in') || $('#more-in'); if (inp && !bubble) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
  function bind() {
    const on = (sel, ev, fn) => document.querySelectorAll(sel).forEach(el => el[ev] = fn.bind(null, el));
    on('#org-in', 'oninput', el => { F._typed = el.value; save(); render(false); }); on('#org-in', 'onkeydown', (el, e) => { if (e.key === 'Enter') { const h = $('.hit'); if (h) h.click(); else if (org()) next(); } });
    on('[data-org]', 'onclick', el => { F.organism = el.dataset.org; F._typed = ''; save(); render(false); });
    on('#m-in', 'oninput', el => { F._mtyped = el.value; save(); render(false); }); on('#m-in', 'onkeydown', (el, e) => { if (e.key === 'Enter') { const h = $('.hit'); if (h) h.click(); else if ((F.measures || []).length) next(); } });
    on('[data-m]', 'onclick', el => { const st = O.steps.find(s => s.id === 'measure'); let name = el.dataset.m.replace(/^add: /, ''); const key = Object.keys(st.clarify).find(k => name.toLowerCase() === k); F._mtyped = ''; if (key) F._clar = { key, name }; else (F.measures = F.measures || []).push({ name }); save(); render(false); });
    on('[data-clar]', 'onclick', el => { F._clar.opt = el.dataset.clar; save(); render(false); }); on('#clar-in', 'oninput', el => { F._clar.text = el.value; save(); });
    on('[data-rm]', 'onclick', el => { F.measures.splice(+el.dataset.rm, 1); save(); render(false); });
    on('[data-opt]', 'onclick', el => { const st = O.steps.find(s => s.id === at); const same = F[at] === el.dataset.opt; F[at] = el.dataset.opt; const opt = st.options.find(x => x.id === F[at]); if (!(opt && opt.type === 'type')) delete F[at + '_what']; save(); if (same && opt && opt.type === 'type') { delete F[at]; } render(false); });
    on('#what-in', 'oninput', el => { F[at + '_what'] = el.value; save(); const _b = $('#bubble'); $('#chart').innerHTML = chart(); $('#chart').prepend(_b); bindChart(); });
    on('#text-in', 'oninput', el => { F[at] = el.value.trim(); save(); const _b = $('#bubble'); $('#chart').innerHTML = chart(); $('#chart').prepend(_b); bindChart(); }); on('#text-in', 'onkeydown', (el, e) => { if (e.key === 'Enter') next(); });
    on('#dur-in', 'oninput', el => { F.duration = el.value.trim(); save(); const _b = $('#bubble'); $('#chart').innerHTML = chart(); $('#chart').prepend(_b); bindChart(); }); on('#dur-unit', 'onchange', el => { F.duration_unit = el.value; save(); const _b = $('#bubble'); $('#chart').innerHTML = chart(); $('#chart').prepend(_b); bindChart(); });
    on('[data-more]', 'onclick', el => { F._moreOpen = el.dataset.more; save(); render(false); }); on('[data-more-opt]', 'onclick', el => { (F.more = F.more || {})[F._moreOpen] = el.dataset.moreOpt; save(); render(false); }); on('#more-in', 'oninput', el => { (F.more = F.more || {})[F._moreOpen] = el.value.trim(); save(); }); on('#more-in', 'onkeydown', (el, e) => { if (e.key === 'Enter') { delete F._moreOpen; save(); render(false); } });
    on('[data-act]', 'onclick', el => { const a = el.dataset.act; if (a === 'next') next(); else if (a === 'back') back(); else if (a === 'restart') { F = {}; save(); go('organism'); } else if (a === 'clar-ok') { const c = F._clar, st = O.steps.find(s => s.id === 'measure'), opt = st.clarify[c.key].options.find(x => x.id === c.opt); (F.measures = F.measures || []).push({ name: c.name, of: opt.type === 'type' ? (c.text || '') : fill(opt.label).toLowerCase() }); delete F._clar; save(); render(false); } else if (a === 'bubble-close') { bubble = false; render(false); } else if (a === 'more-done') { delete F._moreOpen; save(); render(false); } });
    ['strain', 'total', 'female', 'male', 'age', 'age_unit', 'related'].forEach(k => on('#f-' + k, k === 'age_unit' || k === 'related' ? 'onchange' : 'oninput', el => { F[k] = el.value.trim(); if (k === 'total' && F.total && F.female && !F.male) { } save(); const _b = $('#bubble'); $('#chart').innerHTML = chart(); $('#chart').prepend(_b); bindChart(); }));
    bindChart();
  }
  function bindChart() { const open = () => { bubble = true; render(false); }; const p = $('#plus'); if (p) p.onclick = open; const a = $('.art'); if (a) a.onclick = open; document.querySelectorAll('[data-go]').forEach(el => el.onclick = () => { const g = el.dataset.go; if (g === 'details') open(); else if (g === 'organism' || order().includes(g)) { bubble = false; go(g); } }); }
  // notes: a small draggable tab
  const nb = $('#notes'); $('#note-tab').onclick = () => { nb.classList.add('open'); }; $('#note-close').onclick = () => { nb.classList.remove('open'); };
  (function drag() { const h = $('#note-head'); let sx, sy, ox, oy, on = false; h.onpointerdown = e => { on = true; sx = e.clientX; sy = e.clientY; const r = nb.getBoundingClientRect(); ox = r.left; oy = r.top; h.setPointerCapture(e.pointerId); }; h.onpointermove = e => { if (!on) return; nb.style.left = (ox + e.clientX - sx) + 'px'; nb.style.top = (oy + e.clientY - sy) + 'px'; nb.style.right = 'auto'; nb.style.bottom = 'auto'; }; h.onpointerup = () => { on = false; }; })();
  $('#note').oninput = () => { notes[at] = $('#note').value; try { localStorage.setItem(KEY + '.notes', JSON.stringify(notes)); } catch (e) { } };
  $('#copy-notes').onclick = () => { const t = Object.entries(notes).filter(([, v]) => v.trim()).map(([k, v]) => `[${k}] ${v.trim()}`).join('\n') || '(no notes yet)'; const b = $('#notes-out'); b.value = t; b.hidden = false; b.select(); try { navigator.clipboard.writeText(t).catch(() => { }); } catch (e) { } };
  $('#night').onclick = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'night' ? 'day' : 'night'; };
  render(true);
})();
