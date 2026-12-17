/* Tally trusted time (job stamp-trial, 30 Nov 2026). Daniel, 30 Nov: "The timestamp should be included. Otherwise, a
   user can just change the time on their computer and have any data input." A time from a certified outside service
   for the sealed plan (plan-seal.js) and for the Word file of the report (report-page.js), and the check of either.
   - Nothing is sent without the person's yes (AGENTS.md rule 5): consent() asks first, then the desktop command
     tsa_request (src-tauri/src/seal_net.rs: its own allow-list and its own consent dialog) carries the request.
   - The request is only what seal/seal.mjs buildRequest makes: the SHA-512 fingerprint and a random number. Never
     the plan, the report or any data.
   - The services, their order, the 15 s gap and every reply check are seal/services.mjs; the sealed file and its
     check are seal/record.mjs (window.TallyStamp, packed by build.mjs). The file is tally-seal version 2: the signed
     version 3 needs the person's own key, which no screen makes yet.
   - In a browser there is no desktop host: nothing is sent, the page says so, and the computer's clock is never
     offered instead. A time that does not pass the checks against the services' own certificates is never shown
     as genuine.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (x, v) => root.TALLY_T.tr(x, v);
  const L = () => root.TallyStamp;
  const bridge = () => root.__TAURI_INTERNALS__;
  const desktop = () => !!(bridge() && typeof bridge().invoke === 'function');
  const hexBytes = h => Uint8Array.from(String(h).match(/../g) || [], x => parseInt(x, 16));
  const serviceName = id => { const s = L() && L().SERVICES.find(x => x.id === id); return s ? s.name : ''; };
  const version = () => (root.Stats && typeof root.Stats.VERSION === 'string' ? root.Stats.VERSION : 'trial');
  /* a time as the page shows the seal's own: local day and hour; an unreadable time is never printed */
  function when(t) {
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  /* ---------- asking ---------- */
  /* one request to one service: the desktop command, with the person's yes, carrying only the request bytes */
  const send = (service, der) => bridge().invoke('tsa_request', { url: service.url, derRequest: L().toBase64(der), consent: true });
  /* the same pace with every service (services.mjs MIN_GAP_MS), counted from the end of the call before */
  const ended = {};
  const before = s => new Promise(ok => setTimeout(ok, Math.max(0, (ended[s.id] || 0) + L().MIN_GAP_MS - Date.now())));
  const log = a => { ended[a.service] = a.started + (a.ms || 0); };

  /* The sealed plan (p.plan.sealed: { record, sha256, at }) inside a tally-seal plan record, stamped. The plan goes in
     as its canonical text, the exact bytes whose SHA-256 is the fingerprint on the page: its answers hold the chosen
     test as { id, name }, a field name record.mjs's guard against personal fields refuses inside a record's objects.
     The guard reads field names of objects, never text, so the plan's own field names go through it first
     (personal(), stamp-review round 3, SR2-3): a plan holding one is not stamped and nothing is asked. ask() is the
     consent question; nothing is sent before it says yes. Returns { ok: true, file, service, time } or
     { ok: false, reason: 'desktop' | 'changed' | 'personal-field' | 'declined' | requestStamp's reason, code, service }. */
  /* Does the plan hold a field name record.mjs refuses ("nothing personal goes in a seal")? The guard itself is asked
     (planRecord on a copy of the plan as an object), so its list is never copied here: every field name at any depth,
     never a value. Two names are let through when they hold text: answers.flow.choice.name, the chosen test's name, and
     the top-level person, the name typed at "Your name" that plan-seal.js recordOf seals into the plan (job stamp-name,
     3 Dec 2026: Daniel, 1 Dec, "Their name is on it already"; only the fingerprint is ever sent, AGENTS.md rule 5). */
  function personal(X, base, plan) {
    const copy = JSON.parse(X.canonicalText(plan)), c = copy && copy.answers && copy.answers.flow && copy.answers.flow.choice;
    if (c && typeof c === 'object' && !Array.isArray(c) && typeof c.name === 'string') delete c.name;
    if (copy && typeof copy === 'object' && !Array.isArray(copy) && typeof copy.person === 'string') delete copy.person;
    try { X.planRecord({ ...base, answers: {}, derived: { plan: copy } }); return false; }
    catch (e) { if (e && e.code === 'personal-field') return true; throw e; }
  }
  async function stampPlan(sealed, ask) {
    if (!desktop()) return { ok: false, reason: 'desktop' };
    const X = L();
    /* only a sealed plan that still matches its fingerprint is stamped: one changed on this computer is refused */
    if (typeof sealed.sha256 !== 'string' || (await X.fingerprint(sealed.record)).sha256 !== sealed.sha256) return { ok: false, reason: 'changed' };
    const base = { program: { version: version() }, questionSet: { id: 'tally-plan-trial', version: '1' }, installation: X.newInstallationCode(), date: String(sealed.at).slice(0, 10), serial: 1 };
    if (personal(X, base, sealed.record)) return { ok: false, reason: 'personal-field' };
    const record = X.planRecord({ ...base, answers: {}, derived: { plan: X.canonicalText(sealed.record), sha256: sealed.sha256 } });
    const fp = await X.fingerprint(record);
    if (!(await ask())) return { ok: false, reason: 'declined' };
    const r = await X.requestStamp({ hash: hexBytes(fp.sha512), send, before, log });
    if (!r.ok) return r;
    return { ok: true, file: await X.sealFile(record, { reply: r.reply, nonce: r.nonce, roots: r.roots }), service: r.service, time: r.time };
  }
  /* A file's bytes (the Word file), stamped. Returns requestStamp's answer (reply: the proof file's bytes) or
     { ok: false, reason: 'desktop' | 'declined' }. */
  async function stampBytes(bytes, ask) {
    if (!desktop()) return { ok: false, reason: 'desktop' };
    const X = L(), hash = await X.digest('SHA-512', bytes);
    if (!(await ask())) return { ok: false, reason: 'declined' };
    return X.requestStamp({ hash, send, before, log });
  }
  /* why there is no trusted time yet, in plain words */
  function notYet(r) {
    if (r.reason === 'desktop') return tr('Stamping with a trusted time needs the desktop app.');
    if (r.reason === 'declined' || r.reason === 'stopped') return tr('Nothing was sent.');
    if (r.reason === 'bad-reply') return tr("The reply from {service} did not pass Tally's checks, so it was not kept. Try again later.", { service: serviceName(r.service) });
    if (r.reason === 'changed') return tr('The sealed plan was changed on this computer after it was sealed, so Tally does not stamp it.');
    if (r.reason === 'personal-field') return tr("The sealed plan holds a field for a person's details, so Tally does not stamp it.");
    if (r.reason === 'unreachable') return tr('Tally could not reach a time service. Try again when you are online.');
    return tr('Something went wrong, so no time was kept. Try again later.');
  }

  /* ---------- checking ---------- */
  /* the certificates Tally trusts, each with its service (services.mjs, hashed again before use) */
  async function trusted() {
    const X = L(), out = [];
    for (const s of X.SERVICES) for (const der of await X.anchorsOf(s)) out.push({ der, service: s.id });
    return out;
  }
  /* the SHA-256 (hex) of a text's UTF-8 bytes: the plan's fingerprint when the text is its canonical form */
  const sha256 = async text => L().toHex(await L().digest('SHA-256', new TextEncoder().encode(text)));
  /* A sealed plan file (text): { level: 'verified' | 'stamped' | 'none' | 'changed' | 'unreadable', text, time, service }.
     verifyFile does every check; the trial record inside must also match the fingerprint it names. */
  async function checkPlan(text) {
    const X = L(), roots = await trusted();
    const v = await X.verifyFile(text, { roots: roots.map(r => r.der) });
    if (v.level === 'unreadable') {
      let o = null; try { o = JSON.parse(text); } catch { o = null; }
      return o && typeof o === 'object' && o.kind === 'tally-plan' && o.trial === true ? { level: 'none', text: tr('This sealed plan has no trusted time yet, so there is no time to check.') }
        : { level: 'unreadable', text: tr('Tally cannot read this file as a sealed plan.') };
    }
    if (v.level === 'local') return { level: 'none', text: tr('This sealed plan has no trusted time yet, so there is no time to check.') };
    const inner = X.parseFileText(text).record.derived;
    const innerOk = !(inner && 'plan' in inner) || (typeof inner.plan === 'string' && typeof inner.sha256 === 'string' && await sha256(inner.plan) === inner.sha256);
    /* a sound time for this unchanged file whose signer Tally does not trust: not confirmed, never genuine */
    if (v.level === 'changed' && innerOk && v.checks.record === 'unchanged' && v.checks.token === 'matches' && v.failed.every(k => k === 'root' || k === 'storedRoot'))
      return { level: 'stamped', text: tr('The sealed plan is unchanged, but Tally cannot confirm who gave its time, so the time is not confirmed.') };
    if (v.level === 'changed' || !innerOk) return { level: 'changed', text: tr('This sealed plan was changed after its time was given, or the time does not belong to it. Do not rely on it.') };
    if (v.level === 'verified' && roots[v.anchorIndex]) {
      const service = serviceName(roots[v.anchorIndex].service);
      return { level: 'verified', time: v.time, service, text: tr('The time is genuine and the sealed plan is unchanged: it existed on {time}, as {service} confirms.', { time: when(v.time), service }) };
    }
    return { level: 'stamped', text: tr('The sealed plan is unchanged, but Tally cannot confirm who gave its time, so the time is not confirmed.') };
  }
  /* A Word file with its proof file (bytes): the same levels. */
  async function checkReport(doc, proof) {
    const X = L(), roots = await trusted(), hash = await X.digest('SHA-512', doc);
    try { await X.readResponse(proof, { hash, alg: 'SHA-512', roots: false }); }
    catch (e) {
      if (!(e instanceof X.SealError)) throw e;
      return e.code === 'imprint-mismatch' ? { level: 'changed', text: tr('This Word file is not the one the proof file was made for: it was changed, or the two files do not belong together.') }
        : { level: 'unreadable', text: tr('The proof file is damaged or is not a proof of time, so there is no time to check.') };
    }
    try {
      const t = await X.readResponse(proof, { hash, alg: 'SHA-512', roots: roots.map(r => r.der) });
      const service = serviceName(roots[t.anchorIndex].service);
      return { level: 'verified', time: t.time, service, text: tr('The time is genuine and the Word file is unchanged: it existed on {time}, as {service} confirms.', { time: when(t.time), service }) };
    } catch (e) {
      if (!(e instanceof X.SealError)) throw e;
      return { level: 'stamped', text: tr('The Word file matches the proof file, but Tally cannot confirm who gave its time, so the time is not confirmed.') };
    }
  }
  /* files: [{ name, bytes }] as the person chose them */
  async function checkFiles(files) {
    const ext = f => (/\.([a-z0-9]+)$/i.exec(f.name) || [])[1] || '', of = e => files.filter(f => ext(f).toLowerCase() === e);
    if (files.length === 1 && of('json').length === 1) return checkPlan(new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes));
    if (files.length === 2 && of('tsr').length === 1 && of('docx').length === 1) return checkReport(of('docx')[0].bytes, of('tsr')[0].bytes);
    return { level: 'choose', text: tr('Choose a sealed plan, or a Word file together with its proof file.') };
  }
  /* The stored stamp of the plan on this computer, checked again before it is shown: the file must verify against the
     services' certificates and hold exactly this sealed plan. { ok, time, service } */
  async function checkStored(sealed) {
    const st = sealed && sealed.stamp;
    if (!st || !st.file || !L()) return { ok: false };
    try {
      const X = L(), roots = await trusted(), v = await X.verifyFile(st.file, { roots: roots.map(r => r.der) });
      const d = st.file.record && st.file.record.derived;
      if (v.level !== 'verified' || !roots[v.anchorIndex] || !d || d.sha256 !== sealed.sha256 || d.plan !== X.canonicalText(sealed.record) || await sha256(d.plan) !== d.sha256) return { ok: false };
      return { ok: true, time: v.time, service: serviceName(roots[v.anchorIndex].service) };
    } catch { return { ok: false }; }
  }

  /* ---------- on screen ---------- */
  /* The consent question: what is sent, to whom; resolves true only on "Send the fingerprint". */
  function consent(what) {
    const { el } = root.UI, S = L().SERVICES.map(s => s.name);
    return new Promise(done => {
      let yes = false;
      const d = el('dialog', { class: 'sealdlg ttdlg', 'aria-label': tr('Stamp with a trusted time') },
        el('h2', { text: tr('Stamp with a trusted time?') }),
        el('p', { text: what === 'report'
          ? tr('Tally sends only the fingerprint of the Word file, a short code worked out from it, to {service}, a certified time service, and saves the time it sends back as a small proof file beside the Word file. The report and your data stay on this computer.', { service: S[0] })
          : tr('Tally sends only the fingerprint of the sealed plan, a short code worked out from it, to {service}, a certified time service, and keeps the time it sends back with the plan. The plan and your data stay on this computer.', { service: S[0] }) }),
        el('p', { text: tr('If {first} cannot be reached, Tally asks {second}, then {third}.', { first: S[0], second: S[1], third: S[2] }) }),
        el('div', { class: 'acts' },
          el('button', { type: 'button', class: 'btn primary big', text: tr('Send the fingerprint'), onclick: () => { yes = true; d.close(); } }),
          el('button', { type: 'button', class: 'lnk', text: tr('Not now'), onclick: () => d.close() })));
      d.addEventListener('close', () => { d.remove(); done(yes); });
      document.body.append(d); d.showModal();
    });
  }
  /* "Check this stamp": the person chooses the file (or the Word file and its proof file); the answer in a dialog */
  function check() {
    const { el } = root.UI;
    const input = el('input', { type: 'file', multiple: '', accept: '.json,.docx,.tsr', class: 'tt-pick', hidden: '' });
    input.addEventListener('change', async () => {
      const chosen = [...(input.files || [])].slice(0, 3);
      input.remove();
      let r;
      try { r = await checkFiles(await Promise.all(chosen.map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })))); }
      catch { r = { level: 'unreadable', text: tr('Tally could not check these files.') }; }
      const d = el('dialog', { class: 'sealdlg ttdlg', 'aria-label': tr('Check this stamp') },
        el('h2', { text: tr('Check this stamp') }),
        el('p', { class: 'tt-answer', 'data-level': r.level, text: r.text }),
        el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn primary big', text: tr('Close'), onclick: () => d.close() })));
      d.addEventListener('close', () => d.remove());
      document.body.append(d); d.showModal();
    });
    document.body.append(input); input.click();
  }

  root.TallyTrustedTime = { desktop, stampPlan, stampBytes, notYet, checkPlan, checkReport, checkFiles, checkStored, consent, check, when, serviceName };
})(typeof globalThis !== 'undefined' ? globalThis : this);
