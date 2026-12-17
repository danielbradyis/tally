/* Tally Home (Oscail Office), design home H2 (released 22 Nov 2026), its main area replaced on 1 Dec 2026 by the dashboard (dashboard.js; Tally opens straight on it, no card screen): the project list at the left (find, New with
   New project and New folder, folders that open and close, a "..." menu on each folder and project) and three ways
   in. With no project at all, the first-open page (H-1) shows the three ways in alone.
   Left out of the trial: Today (no source for its tasks) and Specialist analyses (Emmi is not in the trial).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr, trn } = root.TALLY_T, I = root.TallyIcons, P = root.TallyProjects;
  const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: I.svg(n) });
  const COLOURS = ['#009E73', '#0072B2', '#D55E00', '#CC79A7', '#E69F00', '#56B4E9'];
  /* the public beta notice: Home and About Tally show it (app.js reads it from here) */
  root.TALLY_BETA_NOTICE = 'Tally v1.0-beta (Public Beta): built at Oscail Institute, a vibe coding institute opening barriers so everyone can access the software they need. Every statistical calculation is verified against R and SciPy with automated tests. As a public beta, Tally is ready to use and actively shaped by its community: verify critical publication results, test your own workflows, and help us make it even better.';
  let ui = { open: null, query: '', newPop: false, naming: null, confirm: null };

  function render(host, ctx) {
    const s = P.load(), A = ctx.A, again = () => render(host, ctx);
    const colour = p => COLOURS[Math.max(0, s.projects.indexOf(p)) % COLOURS.length];
    const create = (kind, name, folder) => {
      name = String(name || '').trim().slice(0, 120); if (!name) return;
      if (kind === 'folder') { P.addFolder(name); ui.naming = null; return again(); }
      if (kind === 'rename') { const f = s.folders.find(x => x.id === folder); if (f) f.name = name; P.save(); ui.naming = null; return again(); }
      const p = P.addProject(name, folder || null); ui.naming = null; ctx.openProject(p.id, 'plan');
    };
    /* the three ways in: a new plan; a table from a file; an empty datasheet */
    const ways = [
      /* a new study opens in Plan at once, named there (Daniel, 8 Dec 2026: never a blank name box in the left list) */
      ['design', tr('Experimental Design'), () => { ui.naming = null; ui.newPop = false; create('project', tr('New experiment')); setTimeout(() => { const n = root.document && root.document.querySelector('#questions .qf-name input'); if (n && n.offsetParent) { n.focus(); n.select(); } }); }],
      /* the field of research is asked here once, when none is set (field.js; Daniel, 27 Nov 2026); a field that is one
         of the question packs starts the sheet with that pack's words */
      ['stats', tr('New Analysis'), () => { const start = () => { const p = P.addProject(tr('Quick analysis'), null); if (root.TallyField) root.TallyField.apply(p.id); ctx.openProject(p.id, 'data'); }; start(); }],   /* no field of research window first (Daniel, 8 Dec 2026): straight into the datasheet, plain words */
    ];
    const help = el('button', { type: 'button', class: 'helpb', text: tr('Help'), onclick: e => A.menu(e.clientX, e.clientY, [[tr('Your name…'), () => { root.TallyDash.askName(); again(); }], [tr('Open a table…'), A.openFile], [tr('Learn statistics'), () => A.show('learn')], [tr('Shortcuts and tips'), A.shortcuts], [tr('About Tally'), A.about], ...(root.TallyHelpExtra ? root.TallyHelpExtra.items() : [])]) });
    /* the same navy top bar as a project's pages (Daniel, 8 Dec 2026), with the page's own built-in logo */
    const logo = root.document && root.document.querySelector('#brand .logo');
    const brand = el('header', { class: 'htop' }, (() => { const m = el('span', { class: 'tbmark', 'aria-hidden': 'true' }); if (logo) m.append(...[...logo.childNodes].map(n => n.cloneNode(true))); return m; })(), el('b', { class: 'hbrand', text: 'Tally' }));
    document.body.classList.remove('hfirst');

    const q = ui.query.toLowerCase(), hit = p => !q || p.name.toLowerCase().includes(q);
    const more = (label, items) => el('button', { type: 'button', class: 'more', 'aria-label': label, onclick: e => { e.stopPropagation(); A.menu(e.clientX, e.clientY, items); } }, ic('dots'));
    const nameRow = (kind, folder, value) => {
      const inp = el('input', { value: value || '', class: 'nmi', 'aria-label': kind === 'rename' ? tr('New name of the folder') : kind === 'folder' ? tr('Name of the new folder') : tr('Name of the new project'), placeholder: kind !== 'project' ? tr('Folder name') : tr('Project name'), maxlength: '120' });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') create(kind, inp.value, folder); if (e.key === 'Escape') { ui.naming = null; again(); } });
      setTimeout(() => inp.focus());
      return el('div', { class: 'row kid naming' }, ic(kind === 'project' ? 'plus' : 'folder'), inp);
    };
    const D = root.TallyDash;
    /* Daniel, 1 Dec 2026: a project clicked in the left panel "should show the project page of experiments first"; an experiment opens from there */
    const showPage = p => { if (D) { D.show(p.id); again(); } else ctx.openProject(p.id); };
    const projRow = (p, kid) => el('div', { class: 'row' + (kid ? ' kid' : ''), 'data-project': p.id, role: 'button', tabindex: '0', onclick: () => showPage(p), onkeydown: e => { if (e.key === 'Enter') showPage(p); }, 'aria-current': D && D.current() === p.id ? 'page' : null },
      el('span', { class: 'dotc', style: '--c:' + colour(p) }), el('b', { text: p.name }),
      more(tr('More for {name}', { name: p.name }), [[tr('Open'), () => ctx.openProject(p.id)], [tr('Delete project…'), () => { ui.confirm = { kind: 'project', id: p.id }; again(); }]]));
    const confirmRow = () => {
      const c = ui.confirm; if (!c) return null;
      const f = c.kind === 'folder' ? s.folders.find(x => x.id === c.id) : null, p = c.kind === 'project' ? s.projects.find(x => x.id === c.id) : null;
      const n = f ? s.projects.filter(x => x.folder === f.id).length : 0;
      const text = f ? trn(n, 'Delete {name}? Its project stays in All projects.', 'Delete {name}? Its {n} projects stay in All projects.', { name: f.name }) : tr('Delete {name} and everything in it? This cannot be undone.', { name: p ? p.name : '' });
      const go = () => { if (f) P.removeFolder(f.id); else if (p) { s.projects = s.projects.filter(x => x.id !== p.id); P.save(); } ui.confirm = null; again(); };
      return el('div', { class: 'conf' }, el('b', { text }), el('div', { class: 'cb' }, el('button', { type: 'button', class: 'btn dl', text: f ? tr('Delete folder') : tr('Delete project'), onclick: go }), el('button', { type: 'button', class: 'btn q', text: tr('Keep'), onclick: () => { ui.confirm = null; again(); } })));
    };
    const tree = [];
    if (D) tree.push(el('div', { class: 'row all', role: 'button', tabindex: '0', 'aria-current': D.current() ? null : 'page', onclick: () => { D.show(null); again(); }, onkeydown: e => { if (e.key === 'Enter') { D.show(null); again(); } } }, ic('grid', 'fic'), el('b', { text: tr('All projects') })));
    for (const f of s.folders) {
      const kids = s.projects.filter(p => p.folder === f.id && hit(p));
      const open = q ? kids.length > 0 : f.open;
      if (ui.naming && ui.naming.kind === 'rename' && ui.naming.folder === f.id) tree.push(nameRow('rename', f.id, f.name)); else
      tree.push(el('div', { class: 'row fol', 'data-folder': f.id, role: 'button', tabindex: '0', 'aria-expanded': String(!!open), onclick: () => { f.open = !f.open; P.save(); again(); } },
        ic(open ? 'chevd' : 'chevr', 'chv'), ic('folder', 'fic'), el('b', { text: f.name }),
        more(tr('More for {name}', { name: f.name }), [
          [tr('Rename'), () => { ui.naming = { kind: 'rename', folder: f.id }; again(); }],
          [tr('New project here'), () => { f.open = true; ui.naming = { kind: 'project', folder: f.id }; again(); }],
          [tr('Delete folder, keep projects'), () => { ui.confirm = { kind: 'folder', id: f.id }; again(); }]])));
      if (ui.confirm && ui.confirm.id === f.id) tree.push(confirmRow());
      if (open) for (const p of kids) { tree.push(projRow(p, true)); if (ui.confirm && ui.confirm.id === p.id) tree.push(confirmRow()); }
      if (open && ui.naming && ui.naming.kind === 'project' && ui.naming.folder === f.id) tree.push(nameRow('project', f.id));
    }
    for (const p of s.projects.filter(p => !p.folder && hit(p))) { tree.push(projRow(p, false)); if (ui.confirm && ui.confirm.id === p.id) tree.push(confirmRow()); }
    if (ui.naming && !ui.naming.folder) tree.push(nameRow(ui.naming.kind, null));

    const find = el('input', { placeholder: tr('Find a project'), 'aria-label': tr('Find a project or experiment'), value: ui.query });
    find.addEventListener('input', () => { ui.query = find.value; const at = find.selectionStart; again(); const f2 = host.querySelector('.srch input'); f2.focus(); f2.setSelectionRange(at, at); });
    const newPop = ui.newPop ? el('div', { class: 'popn', role: 'menu' },
      el('button', { type: 'button', role: 'menuitem', onclick: () => { ui.newPop = false; ui.naming = { kind: 'project', folder: null }; again(); } }, ic('plus'), tr('New project')),
      el('button', { type: 'button', role: 'menuitem', onclick: () => { ui.newPop = false; ui.naming = { kind: 'folder', folder: null }; again(); } }, ic('folder'), tr('New folder'))) : null;
    host.replaceChildren(el('div', { class: 'hwrap' }, brand,
      el('nav', { class: 'hpanel', 'aria-label': tr('Projects') },
        el('label', { class: 'srch' }, ic('search'), find),
        el('div', { class: 'newwrap' }, el('button', { type: 'button', class: 'newp' + (ui.newPop ? ' on' : ''), 'aria-expanded': String(ui.newPop), onclick: () => { ui.newPop = !ui.newPop; again(); } }, ic('plus'), tr('New')), newPop),
        el('div', { class: 'tree' }, tree),
        el('div', { class: 'help' }, help)),
      el('div', { class: 'hmain' }, root.TallyDash.render(host, { A, ways, hit, again, openProject: ctx.openProject }), el('p', { class: 'betanote', text: root.TALLY_BETA_NOTICE }))));
  }
  root.TallyHome = { render, startNew: () => { ui.naming = { kind: 'project', folder: null }; ui.newPop = false; } };   /* startNew: the file list's New project (item 7) */
})(typeof globalThis !== 'undefined' ? globalThis : this);
