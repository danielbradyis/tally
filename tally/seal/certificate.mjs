/* Tally seal: the printable certificate of a trusted time on a sealed plan (job stamp-cert, 2 Dec 2026).
   Makes no network call and reads no file: it prints what the page already holds. No import, so build.mjs can pack it.
   certificateContent(input, tr): input = { title, project, fingerprint (SHA-256 hex), sealedAt, state, time, service, token }
     state: 'verified' (the stored time passed Tally's check just now), 'unchecked' (a time is kept but did not pass), 'none'.
     token: true when a timestamp token is held. Returns { title, state, rows: [[label, value]], notes: [text], steps: [text] }.
   A certificate says only what the token proves: this fingerprint existed at that time, as that service confirms.
   It never says who wrote the plan, and a clock time is never offered as proof.
   printCertificate(content, doc, win): the same document drawn on the page and printed (body class, window.print()). */

const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f؜‎‏‪-‮⁦-⁩]+/g, ' ').trim();
const groups = hex => clean(hex).toLowerCase().replace(/(.{8})(?=.)/g, '$1 ');
const stampedAt = t => { const d = new Date(t); return Number.isNaN(d.getTime()) ? '' : d.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC'); };

export function certificateContent(input, tr) {
  if (typeof tr !== 'function') throw new TypeError('certificateContent needs tr.');
  const i = input && typeof input === 'object' ? input : {};
  const proven = i.state === 'verified' && i.token === true && !!stampedAt(i.time) && !!clean(i.service);
  const state = proven ? 'verified' : i.state === 'none' || !i.token ? 'none' : 'unchecked';
  const rows = [
    [tr('Plan'), clean(i.title) || clean(i.project)],
    [tr('Fingerprint (SHA-256)'), groups(i.fingerprint)],
    [tr('Sealed on this computer'), stampedAt(i.sealedAt)],
  ];
  const notes = [], steps = [];
  if (state === 'verified') {
    rows.push([tr('Trusted time'), stampedAt(i.time)], [tr('Time service'), clean(i.service)], [tr('Timestamp token'), tr('Held, and checked against the service\'s certificates')]);
    notes.push(tr('{service} signed a statement that a record with this fingerprint existed at the trusted time. If the plan is changed, its fingerprint changes and the statement no longer fits.', { service: clean(i.service) }),
      tr('This does not show who wrote the plan.'));
    steps.push(tr('In Tally, choose Check this stamp.'), tr('Open the saved sealed plan file (.json).'), tr('Tally checks the file against the time service\'s certificates and says whether the time is genuine and the plan unchanged.'));
  } else if (state === 'unchecked') {
    rows.push([tr('Timestamp token'), tr('Held, but it did not pass the check')]);
    notes.push(tr('The time kept with this plan did not pass the check, so no trusted time is certified.'));
  } else {
    rows.push([tr('Timestamp token'), tr('None')]);
    notes.push(tr('Not time-stamped. The time above is this computer\'s clock, which is not proof of time.'));
  }
  return { title: tr('Certificate of trusted time'), state, rows, notes, steps };
}

const CSS = '#stamp-cert{display:none}@media print{body.sc-printing{display:block!important;height:auto!important;overflow:visible!important;background:#fff!important}body.sc-printing>*:not(#stamp-cert){display:none!important}body.sc-printing #stamp-cert{display:block!important;box-sizing:border-box;width:100%;font:12pt/1.45 sans-serif;color:#000;background:#fff;padding:20mm}'
  + '#stamp-cert h1{font-size:20pt;margin:0 0 8mm}#stamp-cert table{border-collapse:collapse;width:100%;margin-bottom:6mm}#stamp-cert th{text-align:left;font-weight:600;width:55mm;vertical-align:top;padding:1.5mm 3mm 1.5mm 0}#stamp-cert td{padding:1.5mm 0;word-break:break-all}#stamp-cert ol{padding-left:6mm}}';

export function drawCertificate(c, doc) {
  const mk = (tag, text) => { const n = doc.createElement(tag); if (text != null) n.textContent = text; return n; };
  const root = mk('div'); root.id = 'stamp-cert';
  root.append(mk('h1', c.title));
  const table = mk('table');
  for (const [k, v] of c.rows) { const tr = mk('tr'); tr.append(mk('th', k), mk('td', v)); table.append(tr); }
  root.append(table);
  for (const n of c.notes) root.append(mk('p', n));
  if (c.steps.length) { const ol = mk('ol'); for (const s of c.steps) ol.append(mk('li', s)); root.append(ol); }
  return root;
}

export function printCertificate(c, doc, win) {
  if (!doc.getElementById('stamp-cert-css')) { const s = doc.createElement('style'); s.id = 'stamp-cert-css'; s.textContent = CSS; doc.head.append(s); }
  const old = doc.getElementById('stamp-cert'); if (old) old.remove();
  doc.body.append(drawCertificate(c, doc));
  doc.body.classList.add('sc-printing');
  const done = () => { doc.body.classList.remove('sc-printing'); const n = doc.getElementById('stamp-cert'); if (n) n.remove(); win.removeEventListener('afterprint', done); };
  win.addEventListener('afterprint', done);
  win.print();
}
