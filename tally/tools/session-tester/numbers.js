/* Tally session tester: the optional numbers screen (plan step 3, 11 November 2026). After the usability scale and
   before the last screen, the trialist may give three numbers in their own unit: a typical value, the usual lowest and
   highest (or the ± if known) and the smallest difference that would matter. They shape the simulated dataset for the
   outside check. Blank boxes take the trialist's earlier answers (s_e_mean, s_e_pm, s_low, s_high, r_smallest);
   still blank, illustrative numbers are used and both files say they are not the trialist's own.
   The session file setting "numbers": "off" hides the boxes (for when the earlier numbers step is placed); the
   screen then keeps only the two file buttons. Not one of the questions being tried.
   Conversions copied from tally/tests/earlier.test.mjs (11 November 2026): sdRough, sdFromSe.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  const sdRough = ({ lowest, highest }) => (highest - lowest) / 4;
  const sdFromSe = ({ se, n }) => se * Math.sqrt(n);
  const MAX = 1e9;
  // The default share of variation between holders and how closely a later reading follows the first, from the
  // earlier numbers draft (tally/docs/design/2026-11-10 Earlier numbers step (draft for Daniel).md, section 4a).
  // Keyed by pack and measure; anything else takes the general fallback, 0.20 and 0.50.
  const ICC = { education: 0.25 }, RHO = { education: 0.75, 'sports.jump': 0.85, 'sports.sprint': 0.85, 'psychology.total': 0.65 };
  const ICC_RANGE = { education: [0.05, 0.60] }, RHO_RANGE = { education: [0.45, 0.95], 'sports.jump': [0.65, 0.95], 'sports.sprint': [0.40, 0.95], 'psychology.total': [0.40, 0.85] };
  function defaults(pack, measure) {
    // own entries only (security C): a pack named toString or __proto__ takes the general fallback
    const at = (o, k) => (typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
    const key = at(RHO, pack + '.' + measure) != null ? pack + '.' + measure : pack;
    // The cautious ranges of the same section, tried in the power runs (power.js).
    const or = (v, d) => (v != null ? v : d);
    return { icc: or(at(ICC, pack), 0.20), rho: or(at(RHO, key), 0.50), iccRange: at(ICC_RANGE, pack) || [0.05, 0.50], rhoRange: at(RHO_RANGE, key) || [0.20, 0.90] };
  }
  // Illustrative numbers, used only when a box and the earlier answers are both blank.
  const ILLUSTRATIVE = { number: { typical: 10, sd: 2, smallest: 1.6 }, count: { typical: 20, sd: 6, smallest: 5 }, score: { typical: 3, sd: 1, smallest: 1, lowest: 1, highest: 5 }, yesno: { typical: 30, smallest: 20 }, time: { typical: 10, smallest: 5 }, category: {} };
  const FIELDS = {
    number: ['typical', 'lowest', 'highest', 'pm', 'smallest'], count: ['typical', 'lowest', 'highest', 'pm', 'smallest'], score: ['typical', 'lowest', 'highest', 'pm', 'smallest'],
    yesno: ['typical', 'smallest'], time: ['typical', 'smallest'], category: [],
  };
  // Reads one box: blank is null; anything that is not a plain number, or is huge, is refused.
  function read(v) {
    if (v != null && typeof v !== 'string' && typeof v !== 'number') return { bad: 'is not a number' }; // a list or block from a damaged saved run (security C)
    const t = String(v == null ? '' : v).trim().replace(/,/g, '.');
    if (!t) return { v: null };
    if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(t)) return { bad: 'is not a number' };
    const n = Number(t);
    if (!Number.isFinite(n) || Math.abs(n) > MAX) return { bad: 'is too large' };
    return { v: n };
  }
  // The earlier answers in the questions, used for blank boxes.
  function earlier(A) {
    const n = id => { const a = A(id); const x = a && !a.nd ? read(a.v) : { v: null }; return x.v == null || x.bad ? null : x.v; };
    const kind = (A('s_e_pmkind') || {}).id, pm0 = n('s_e_pm'), en = n('s_e_n'), pm = pm0 != null && pm0 > 0 ? pm0 : null;
    // An unmarked ± is read the safer way, as SE (draft section 5): it gives the larger spread when n is known.
    const sd = pm == null ? null : kind === 'sd' ? pm : en && en >= 2 ? sdFromSe({ se: pm, n: en }) : null;
    const unmarked = pm != null && kind !== 'sd' && kind !== 'se';
    const sdHow = pm == null ? '' : kind === 'sd' ? `the earlier ± ${pm}, marked SD` : en && en >= 2 ? `the earlier ± ${pm} read as SE (${kind === 'se' ? 'marked SE' : 'not marked SD, so read the safer way'}), times the square root of ${en}` : '';
    /* Job M, audit 17 (two independent subagents, pipeline/tally-v1/QUESTIONS.md): how many stand behind the
       spread (k = n - 1 degrees of freedom, one set of readings: draft line 368), whether it is the lab's own or a
       paper's, and for an unmarked ± the other reading (as an SD). A ± that is not an SD and has no n cannot be
       used, and the files say so instead of dropping it in silence. */
    const src = (A('o_earlier') || {}).id;
    // k is capped at 100,000: the factor is then about 1.003, and a huge typed n cannot hold the page (review, job M)
    const info = sd == null ? null : { k: en && en >= 2 ? Math.min(1e5, Math.floor(en) - 1) : null, source: src === 'paper' ? 'paper' : 'own', unmarked, alt: unmarked ? pm : null, n: en };
    const noN = pm != null && sd == null ? (kind === 'se' ? 'SE' : 'unmarked') : null;
    // trial 6 fix 14: the smallest change may be typed in per cent; it becomes the measure's unit only with an earlier typical value
    const sm = A('r_smallest'), typ = n('s_e_mean'), smPct = !!(sm && sm.unit === '%');
    const smallest = smPct ? (typ != null && n('r_smallest') != null ? Number((Math.abs(typ) * n('r_smallest') / 100).toPrecision(6)) : null) : n('r_smallest');
    return { typical: typ, lowest: n('s_low'), highest: n('s_high'), sd, sdHow, sdInfo: info, noN, smallest };
  }
  // The numbers the dummy data use, where each came from, and any problems with what was typed.
  function resolve(kind, box, A) {
    const k = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(FIELDS, kind) ? kind : 'number', problems = [], used = {}, from = {};
    const NAMES = { typical: 'The typical value', lowest: 'The lowest', highest: 'The highest', pm: 'The ±', smallest: 'The smallest difference' };
    const b = {};
    for (const f of FIELDS[k]) { const r = read((box || {})[f]); if (r.bad) problems.push(`${NAMES[f]} ${r.bad}.`); else b[f] = r.v; }
    if (b.pm != null && b.pm <= 0) problems.push('The ± must be above zero.');
    if (b.smallest != null && b.smallest <= 0) problems.push('The smallest difference must be above zero.');
    if (b.lowest != null && b.highest != null && !(b.highest > b.lowest)) problems.push('The highest must be above the lowest.');
    if (k === 'yesno' && b.typical != null && !(b.typical > 0 && b.typical < 100)) problems.push('The share must be between 0 and 100.');
    if (k === 'time' && b.typical != null && !(b.typical > 0)) problems.push('The typical time must be above zero.');
    const e = A ? earlier(A) : {}, ill = ILLUSTRATIVE[k];
    let sdInfo = null;
    const take = (f, ev) => { if (b[f] != null && !problems.length) { from[f] = 'typed on the numbers screen'; return b[f]; } if (ev != null) { from[f] = 'from the earlier questions'; return ev; } if (ill[f] != null) { from[f] = 'illustrative'; return ill[f]; } return null; };
    if (k === 'category') return { kind: k, used, from, problems, illustrative: true };
    used.typical = take('typical', k === 'yesno' || k === 'time' ? null : e.typical);
    used.smallest = take('smallest', k === 'yesno' || k === 'time' ? null : e.smallest);
    if (k === 'number' || k === 'count' || k === 'score') {
      const lo = b.lowest != null && b.highest != null && !problems.length ? [b.lowest, b.highest, 'typed on the numbers screen'] : e.lowest != null && e.highest != null && e.highest > e.lowest ? [e.lowest, e.highest, 'from the earlier questions'] : null;
      if (b.pm != null && !problems.length) { used.sd = b.pm; from.sd = 'the ± typed on the numbers screen, read as the standard deviation'; }
      else if (lo) { used.sd = sdRough({ lowest: lo[0], highest: lo[1] }); from.sd = `(highest - lowest) / 4, from ${lo[0]} and ${lo[1]}, ${lo[2]}`; }
      else if (e.sd != null) { used.sd = e.sd; from.sd = e.sdHow; sdInfo = e.sdInfo; }
      else { used.sd = ill.sd; from.sd = 'illustrative'; }
      if (lo) { used.lowest = lo[0]; used.highest = lo[1]; }
      if (k === 'score') { if (used.lowest == null) { used.lowest = ill.lowest; used.highest = ill.highest; } }
      if (from.typical === 'illustrative' && lo) { used.typical = (lo[0] + lo[1]) / 2; from.typical = 'the middle of the lowest and highest'; }
    }
    const illustrative = Object.values(from).some(v => /illustrative/.test(v));
    // job 2c: only the listed answers count; anything else (an edited session file) is the usual assumption
    const sexsd = ['female', 'male', 'either'].includes(String((box || {}).sexsd || '')) && (k === 'number' || k === 'score') ? String(box.sexsd) : null;
    // the ± given earlier but not used (no n, or another spread took its place): said, never dropped in silence
    const notes = [];
    if (e.noN && (k === 'number' || k === 'count' || k === 'score')) notes.push(`The earlier ± (${e.noN === 'SE' ? 'marked SE' : 'not marked SD'}) was not used: Tally cannot work out the standard deviation from it without how many ${'{subjects}'} it came from. ${from.sd && /illustrative/.test(from.sd) ? 'An illustrative spread was used instead.' : 'The spread was taken from ' + from.sd + ' instead.'} Add how many if you can.`);
    if (sdInfo && sdInfo.unmarked) {
      notes.push('The ± was not marked, so Tally read it as a standard error, the safer reading. If it was really a standard deviation, the plan asks for more than it needs: check the paper if you can.');
      // a soft hint only, never a change to the figures (D5)
      if (used.typical > 0 && used.sd / used.typical > 1) notes.push('The ± may be an SD rather than an SE: read as an SE, the spread is larger than the typical value itself. Check the paper if you can.');
    }
    return { kind: k, used, from, problems, illustrative, sexsd, sdInfo: illustrative ? null : sdInfo, notes };
  }
  // The lower q point of chi-square with k degrees of freedom (bisection on the regularised gamma P of stats.js).
  function chi2Inv(q, k) {
    let lo = 0, hi = Math.max(10, k + 20 * Math.sqrt(2 * k));
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (G.Stats.gammaP(k / 2, mid / 2) < q) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  /* The spread the power is planned at (job M, audit 17; policy 3.1 and 3.2; Browne 1995, Stat Med 14:1933; agreed by two
     independent subagents in three rounds): with an n behind the spread, the one-sided upper 80% confidence limit
     s x sqrt(k / chi2_0.20(k)) leads, and for a paper's spread the larger of that and 1.5 times (Vickers 2003, J Clin
     Epidemiol 56:717); the power at s is given beside it, and no figure below s. Otherwise s leads, with 0.75 and 1.5
     times (Tally's own range when nothing better is known). */
  function spreadPlan(nums) {
    const s = nums && nums.used ? nums.used.sd : null, i = nums && nums.sdInfo;
    if (!(s > 0)) return null;
    if (!i || !(i.k >= 1)) return { lead: s, centre: null, range: [0.75 * s, 1.5 * s], how: '' };
    const f = Math.sqrt(i.k / chi2Inv(0.2, i.k)), up = s * f, lead = i.source === 'paper' ? Math.max(up, 1.5 * s) : up;
    return { lead, centre: s, range: null, factor: f, k: i.k, source: i.source, paperFloor: i.source === 'paper' && 1.5 * s > up,
      alt: i.alt ? i.alt * lead / s : null,
      how: `the one-sided upper 80% confidence limit of the SD, ${Number(s.toPrecision(6))} x sqrt(${i.k} / chi-square 0.20 point with ${i.k} df) = ${Number(up.toPrecision(6))} (${Number(f.toFixed(3))} times; Browne 1995)` + (i.source === 'paper' ? `; the spread comes from a paper, so the larger of that and 1.5 times is used (${Number(lead.toPrecision(6))})` : '') };
  }
  // The screen. esc escapes text; words: { measure, unit, given }.
  function screen(o, esc) {
    const k = FIELDS[o.kind] ? o.kind : 'number', v = o.box || {}, u = o.unit ? ` (${esc(o.unit)})` : '';
    const L = {
      typical: k === 'yesno' ? `Out of 100 without ${esc(o.given)}, how many would you expect to have a yes?` : k === 'time' ? `Without ${esc(o.given)}, how long does it usually take until it happens?${u}` : `A typical ${esc(o.measure)}${u}`,
      lowest: `The lowest ${esc(o.measure)} you usually see${u}`, highest: `The highest you usually see${u}`,
      pm: `If you know it: the ± (SD) of ${esc(o.measure)}${u}`, smallest: k === 'yesno' ? 'The smallest difference that would matter (out of 100)' : `The smallest difference that would matter${u}`,
    };
    // Job 2c (12 November 2026): one sex more variable (Drobniak and others 2024), off unless chosen; asked only when the
    // made-up data have a sex column and a number or a score (o.sexAsk). The value is kept with the boxes.
    const SEXSD = [['', 'No, or I do not know: both alike (the usual assumption)'], ['female', 'Yes, females vary more'], ['male', 'Yes, males vary more'], ['either', 'Yes, but I do not know which sex']];
    const sexAsk = o.on !== false && o.sexAsk && (k === 'number' || k === 'score') ? `<label class="field"><span class="fl">Might one sex vary more than the other in ${esc(o.measure)}?</span><select class="in" data-nb="sexsd">${SEXSD.map(([v, t]) => `<option value="${v}"${String((o.box || {}).sexsd || '') === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : '';
    const boxes = o.on === false ? '' : FIELDS[k].length ? `<div class="form">${FIELDS[k].map(f => `<label class="field"><span class="fl">${L[f]}</span><input class="in num" data-nb="${f}" inputmode="decimal" maxlength="20" value="${esc(v[f] || '')}"></label>`).join('')}</div>` : '<p class="soft">No numbers are needed for this kind of result.</p>';
    const lead = o.on === false ? 'Tally simulates a dataset shaped like your study, so that its choice of test can be checked by someone else. Save both files and send them with your results.' : 'This is not one of the questions being tried. Tally simulates a dataset shaped like your study, so that its choice of test can be checked by someone else. Blank boxes use your earlier answers, or simulated numbers that are marked as not yours.';
    // Stefan's trial (17 November 2026): "i don't know how im getting test scores". Say first that it can be skipped.
    const skip = o.on === false ? '' : '<p class="say" id="nb-skip">You can skip this screen. If you do not have these numbers, leave the boxes blank and click Next.</p>';
    return `<span class="where">Optional</span><h1>Numbers for a simulated dataset</h1>${skip}<p class="soft qlead">${esc(lead)}</p>${boxes}${sexAsk}<p class="soft small" id="nb-msg" aria-live="polite">${esc((o.problems || []).join(' '))}</p>
      <div class="row"><button class="btn" data-act="file1">Save file 1</button><button class="btn" data-act="file2">Save file 2</button></div>
      <div class="row"><button class="btn ghost" data-act="back"${o.canBack ? '' : ' disabled'}>Back</button><span class="grow"></span><button class="btn primary" data-act="next">Next</button></div>`;
  }
  // Keeps what is typed (as text, at most 20 characters) and shows any problem at once.
  function bind(get, set, check) {
    document.querySelectorAll('[data-nb]').forEach(e => e.oninput = () => {
      const a = Object.assign({}, get() || {}); a[e.dataset.nb] = String(e.value).slice(0, 20); set(a);
      const m = document.querySelector('#nb-msg'); if (m) m.textContent = check(a).join(' ');
    });
  }
  const api = { defaults, resolve, screen, bind, read, sdRough, sdFromSe, ILLUSTRATIVE, chi2Inv, spreadPlan };
  if (typeof window !== 'undefined') window.TrialNumbers = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialNumbers = api;
})();
