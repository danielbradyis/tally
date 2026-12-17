/* The Plan questions player (a trial, not the program). Reads window.QUESTIONS (questions.json), window.DATASETS (the real data) and
   window.Stats (Tally's engine) and runs the question session, with a Note box on every screen whose notes Daniel copies back.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const Q = window.QUESTIONS, D = window.DATASETS, S = window.Stats;
  const $ = s => document.querySelector(s), esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const state = { at: 'intake', facts: {}, answers: {}, history: [], notes: {}, data: {}, intake: {} };
  try { const n = localStorage.getItem('tally.player.notes'); if (n) state.notes = JSON.parse(n); } catch (e) { }
  const fmt = (v, d = 2) => Number.isFinite(v) ? (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(d)) : '';
  const pf = p => p < 0.0001 ? 'p < 0.0001' : p < 0.001 ? 'p = ' + p.toFixed(4) : 'p = ' + p.toFixed(p < 0.01 ? 3 : 2);

  // ---------- the intake: a local phrase matcher over the question file's own vocabulary ----------
  function matchIntake() {
    const text = Object.values(state.intake).join(' ').toLowerCase(); const V = Q.intake.vocabulary; const found = {};
    for (const [k, words] of Object.entries(V.subject)) if (words.some(w => text.includes(w))) { found.subject = k; break; }
    for (const [k, words] of Object.entries(V.goal)) if (words.some(w => text.includes(w))) { found.goal = k; break; }
    for (const [k, words] of Object.entries(V.groups)) if (words.some(w => text.includes(w))) { found.groups = k; break; }
    for (const [k, words] of Object.entries(V.measure)) if (words.some(w => text.includes(w))) { found.measure = k; break; }
    const n = text.match(/\b(\d{1,4})\b/); if (n) found.count = n[1];
    if (state.intake.aim) found.aim = state.intake.aim;
    return found;
  }
  const label = (qid, oid) => { const q = Q.questions[qid]; const o = q && q.options && q.options.find(o => o.id === oid); return o ? o.label.split(':')[0].split(' (')[0] : oid; };

  // ---------- rendering ----------
  function render() {
    const main = $('#main'); const q = Q.questions[state.at]; const sec = state.at === 'intake' ? 'Aim' : q.section;
    $('#secs').innerHTML = Q.sections.map(s => { const i = Q.sections.indexOf(s), cur = Q.sections.indexOf(sec); return `<div class="sec ${i < cur ? 'done' : i === cur ? 'on' : ''}">${s}${i < cur ? '<span class="tick">✓</span>' : ''}</div>`; }).join('');
    $('#line').innerHTML = Q.sections.map((s, i) => { const cur = Q.sections.indexOf(sec); const st = i < cur ? 'done' : i === cur ? 'now' : 'todo'; return `<div class="node ${st}"><span class="dot">${st === 'done' ? '✓' : i + 1}</span><span class="w">${s}</span></div>`; }).join('');
    let h = '';
    const short = { aim: 'Aim', subject: 'Studying', goal: 'Doing', groups: 'Groups', unit: 'Unit', paired: 'Individuals', repeated: 'Measured', measure: 'Kind', measure_name: 'Measure', effect: 'Smallest difference', measures: 'Measures', relation: 'Asking' };
    const rolled = state.history.filter(id => Q.questions[id] && Q.questions[id].fact && state.answers[id] !== undefined).map(id => { const v = Q.questions[id].type === 'single' ? label(id, state.answers[id]) : state.answers[id]; return `<span class="chip-r" title="${esc(Q.questions[id].text)}"><i>${esc(short[id] || id)}</i>${esc(String(v).length > 42 ? String(v).slice(0, 40) + '…' : v)}</span>`; }).join('');
    if (rolled && state.at !== 'intake') h += `<div class="rolled">${rolled}</div>`;
    if (state.at === 'intake') h += renderIntake();
    else if (q.type === 'single') h += renderSingle(q);
    else if (q.type === 'text') h += renderText(q);
    else if (q.type === 'check') h += renderCheck();
    else if (q.type === 'data') h += renderData();
    else if (q.type === 'analyse') h += renderAnalyse();
    else if (q.type === 'result') h += renderResult();
    else if (q.type === 'report') h += renderReport();
    main.innerHTML = h;
    $('#note').value = state.notes[state.at] || ''; $('#note-id').textContent = state.at;
    bind();
  }
  function renderIntake() {
    const f = matchIntake(); const under = [];
    if (f.subject) under.push(label('subject', f.subject)); if (f.count) under.push(f.count); if (f.groups) under.push(f.groups === 'two' ? 'two groups' : 'three or more groups'); if (f.goal) under.push(label('goal', f.goal).toLowerCase()); if (f.measure) under.push(label('measure', f.measure).toLowerCase());
    return `<span class="where">0 · BEFORE WE START</span><h1>Tell me what you know</h1><p class="you">You tell Tally</p><p class="lead">${esc(Q.intake.intro)}</p>
      ${Q.intake.prompts.map(p => `<label class="prompt"><span>${esc(p.text)}</span><input id="in-${p.id}" maxlength="${p.max}" value="${esc(state.intake[p.id] || '')}" placeholder="${esc(p.example)}"></label>`).join('')}
      <div class="understood">${under.length ? `<span class="you tally">Tally understood</span><div class="chips">${under.map(u => `<span class="chip">${esc(u)}</span>`).join('')}</div><p class="small">Each of these answers its question in advance; you can change any of them when it comes up.</p>` : `<p class="small">Nothing understood yet. That is fine: leave the lines blank and Tally asks everything.</p>`}</div>
      <div class="btnrow"><button class="btn" data-act="blank">Start from blank</button><button class="btn primary" data-act="intake">Go on</button></div>`;
  }
  function renderSingle(q) {
    const pre = state.answers[state.at]; const n = state.history.length + 1;
    return `<span class="where">${n} · ${esc(q.section.toUpperCase())}</span><h1>${esc(q.text)}</h1><p class="you">${esc(q.who)}</p>${q.help ? `<p class="help">${esc(q.help)}</p>` : ''}
      ${q.options.map((o, i) => `<div class="ans ${pre === o.id ? 'on' : ''}" data-opt="${o.id}"><span class="k">${String.fromCharCode(65 + i)}</span>${esc(o.label)}</div>`).join('')}
      <div class="btnrow"><button class="btn" data-act="back">Back</button><button class="btn primary" data-act="next" ${pre ? '' : 'disabled'}>Next</button></div>`;
  }
  function renderText(q) {
    const v = state.answers[state.at] !== undefined ? state.answers[state.at] : (state.at === 'aim' && matchIntake().aim) || '';
    return `<span class="where">${state.history.length + 1} · ${esc(q.section.toUpperCase())}</span><h1>${esc(q.text)}</h1><p class="you">${esc(q.who)}</p>${q.help ? `<p class="help">${esc(q.help)}</p>` : ''}
      <input class="input big" id="text-in" value="${esc(v)}" placeholder="${esc(q.example || '')}">
      <div class="btnrow"><button class="btn" data-act="back">Back</button><button class="btn primary" data-act="next">Next</button></div>`;
  }
  function planSentence() {
    const f = state.facts, a = state.answers; const subj = label('subject', f.subject) || 'subjects';
    if (f.goal === 'compare') return `To find out ${esc(a.aim || 'whether the groups differ')}, I will compare <b>${f.groups === 'two' ? 'two' : 'three or more'} groups</b> of <b>${esc(subj.toLowerCase())}</b>, treating <b>${esc(label('unit', f.unit).toLowerCase())}</b> as the unit, with <b>${f.paired === 'paired' ? 'the same individuals measured in each condition' : 'different individuals in each group'}</b>, measured <b>${f.repeated === 'once' ? 'once' : 'several times'}</b>; the measurement is <b>${esc(a.measure_name || 'not yet named')}</b>, ${f.measure === 'numbers' ? 'a number on a scale' : f.measure === 'categories' ? 'a category' : 'a time until an event'}, and the smallest difference that matters is <b>${esc(a.effect || 'not yet given')}</b>.`;
    if (f.goal === 'relate') return `To find out ${esc(a.aim || 'whether the two measures are related')}, I will take <b>${esc(a.measure_name || 'two measures')}</b> on the same <b>${esc(subj.toLowerCase())}</b> and ask <b>${f.relation === 'predict' ? 'how to predict one from the other' : 'whether they move together'}</b>.`;
    return `To ${esc(a.aim || 'describe the measurements')}, I will describe <b>${esc(a.measure_name || 'the measurement')}</b> in <b>${esc(subj.toLowerCase())}</b>.`;
  }
  function methodsPreview() {
    const f = state.facts, a = state.answers, subj = label('subject', f.subject) || 'subjects';
    if (f.goal === 'compare') return `${subj} were allocated to ${f.groups === 'two' ? 'two' : 'three or more'} groups. The ${label('unit', f.unit).toLowerCase().replace('each ', '')} was the unit of analysis. ${a.measure_name ? `The outcome measure was ${a.measure_name}` : 'The outcome measure was [not yet named]'}, recorded ${f.repeated === 'once' ? 'once' : 'at several time points'}. The smallest difference of interest was ${a.effect || '[not yet given]'}.`;
    if (f.goal === 'relate') return `In each ${subj.toLowerCase().replace(/s$/, '')}, ${a.measure_name || '[two measures]'} were recorded, and their ${f.relation === 'predict' ? 'relationship was modelled by regression' : 'association was assessed by correlation'}.`;
    return `${a.measure_name || '[the measurement]'} was recorded in ${subj.toLowerCase()} and summarised.`;
  }
  function renderCheck() {
    return `<span class="where">${state.history.length + 1} · CHECK</span><h1>Your plan in one breath</h1><p class="you tally">Tally replies</p><p class="plan">${planSentence()}</p>
      <p class="you tally">How it will read in the Methods</p><p class="preview">${esc(methodsPreview())}</p><p class="small">A wrong word here is wrong everywhere. Change it once with Back; it flows into the report.</p>
      <div class="btnrow"><button class="btn" data-act="back">Change something</button><button class="btn primary" data-act="next">Seal the plan</button></div>`;
  }
  // ---------- data ----------
  const numeric = col => col.filter(v => v !== '' && v !== 'NA').map(Number).filter(Number.isFinite);
  const colType = (ds, c) => { const vals = ds.rows.map(r => r[c]).filter(v => v !== '' && v !== 'NA'); const nums = vals.map(Number).filter(Number.isFinite); const distinct = new Set(vals).size; return nums.length === vals.length && distinct > 8 ? 'number' : distinct <= 12 ? 'category' : nums.length === vals.length ? 'number' : 'text'; };
  function renderData() {
    const d = state.data; const names = Object.keys(D); const dsName = d.set || names[0]; const ds = D[dsName]; d.set = dsName;
    const cats = ds.cols.filter(c => colType(ds, c) === 'category'), nums = ds.cols.filter(c => colType(ds, c) === 'number');
    const f = state.facts;
    const sel = (id, cols, cur, blank) => `<select class="input" id="${id}">${blank ? `<option value="">${blank}</option>` : ''}${cols.map(c => `<option ${cur === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
    let fields = `<label class="field"><span>Data set</span><select class="input" id="ds">${names.map(n => `<option ${n === dsName ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><small>${esc(ds.about)}</small></label>`;
    fields += `<label class="field"><span>Keep only rows where (optional)</span><div class="row">${sel('filt-col', cats, d.filtCol, 'any column')}${sel('filt-val', d.filtCol ? [...new Set(ds.rows.map(r => r[d.filtCol]))].sort() : [], d.filtVal, 'value')}</div></label>`;
    if (f.goal === 'compare') fields += `<label class="field"><span>Which column names the groups?</span>${sel('grp', cats, d.group)}</label><label class="field"><span>Which column holds the measurement?</span>${sel('val', nums, d.value)}</label>`;
    else if (f.goal === 'relate') fields += `<label class="field"><span>First measure (x)</span>${sel('x', nums, d.x)}</label><label class="field"><span>Second measure (y)</span>${sel('y', nums, d.y)}</label>`;
    else fields += `<label class="field"><span>Which column holds the measurement?</span>${sel('val', nums, d.value)}</label>`;
    const prep = prepare(); let summary = '';
    if (prep.ok) summary = f.goal === 'relate' ? `<p class="small">${prep.n} rows with both values.</p>` : `<p class="small">${prep.groups.map(g => `${esc(g.name)}: ${g.v.length}`).join(' · ')}${f.goal === 'compare' && f.groups === 'two' && prep.groups.length !== 2 ? ' <b class="warn">Your plan says two groups; this column has ' + prep.groups.length + '. Filter, or go back and change the plan.</b>' : ''}${f.goal === 'compare' && f.groups === 'three' && prep.groups.length < 3 ? ' <b class="warn">Your plan says three or more groups; this column has ' + prep.groups.length + '.</b>' : ''}</p>`;
    else summary = `<p class="small warn">${esc(prep.why)}</p>`;
    return `<span class="where">${state.history.length + 1} · DATA</span><h1>Which data, and which columns?</h1><p class="you">You give Tally the data</p><p class="help">Real data from the trial sets (CC0). In Tally you would open your own file; here you pick one and say which columns play which part.</p>${fields}${summary}
      <div class="btnrow"><button class="btn" data-act="back">Back</button><button class="btn primary" data-act="next" ${prep.ok && !(f.goal === 'compare' && ((f.groups === 'two' && prep.groups.length !== 2) || (f.groups === 'three' && prep.groups.length < 3))) ? '' : 'disabled'}>Run the checks</button></div>`;
  }
  function prepare() {
    const d = state.data, ds = D[d.set]; if (!ds) return { ok: false, why: 'No data set.' };
    let rows = ds.rows; if (d.filtCol && d.filtVal) rows = rows.filter(r => r[d.filtCol] === d.filtVal);
    const f = state.facts;
    if (f.goal === 'relate') { if (!d.x || !d.y || d.x === d.y) return { ok: false, why: 'Pick two different measures.' }; const xy = rows.filter(r => Number.isFinite(+r[d.x]) && r[d.x] !== '' && Number.isFinite(+r[d.y]) && r[d.y] !== '').map(r => [+r[d.x], +r[d.y]]); return xy.length < 4 ? { ok: false, why: 'Fewer than 4 rows with both values.' } : { ok: true, n: xy.length, x: xy.map(p => p[0]), y: xy.map(p => p[1]) }; }
    if (!d.value) return { ok: false, why: 'Pick the measurement column.' };
    if (f.goal === 'describe') { const v = numeric(rows.map(r => r[d.value])); return v.length < 3 ? { ok: false, why: 'Fewer than 3 values.' } : { ok: true, groups: [{ name: d.value, v }] }; }
    if (!d.group) return { ok: false, why: 'Pick the group column.' };
    const by = {}; rows.forEach(r => { const g = r[d.group]; if (g === '' || g === 'NA') return; const v = +r[d.value]; if (r[d.value] === '' || !Number.isFinite(v)) return; (by[g] = by[g] || []).push(v); });
    const groups = Object.entries(by).map(([name, v]) => ({ name, v })).filter(g => g.v.length >= 3);
    return groups.length < 2 ? { ok: false, why: 'Fewer than two groups with at least 3 values each.' } : { ok: true, groups };
  }
  // ---------- analysis: checks, the test that fits, and the alternatives in Daniel's three groups ----------
  function analyse() {
    const f = state.facts, prep = prepare(); if (!prep.ok) return { ok: false, why: prep.why };
    const fits = Object.entries(Q.tests).filter(([id, t]) => Object.entries(t.fits).every(([k, v]) => f[k] === v)).map(([id, t]) => ({ id, ...t }));
    const checks = {}, notes = [];
    if (f.goal === 'relate') { const sx = S.shapiroWilk(prep.x), sy = S.shapiroWilk(prep.y); checks.normal_both = { pass: sx.ok && sy.ok && sx.p > 0.05 && sy.p > 0.05, text: `Shapiro–Wilk: x W = ${fmt(sx.W)}, ${pf(sx.p)}; y W = ${fmt(sy.W)}, ${pf(sy.p)}` }; }
    else if (f.goal === 'compare') { const sw = prep.groups.map(g => ({ g, r: g.v.length <= 5000 ? S.shapiroWilk(g.v) : { ok: false } })); checks.normal = { pass: sw.every(x => x.r.ok && x.r.p > 0.05), text: 'Shapiro–Wilk: ' + sw.map(x => `${x.g.name} W = ${x.r.ok ? fmt(x.r.W) : '?'}, ${x.r.ok ? pf(x.r.p) : 'not computed'}`).join('; ') }; const bf = S.brownForsythe(prep.groups.map(g => g.v)); checks.equal_var = { pass: bf.ok && bf.p > 0.05, text: bf.ok ? `Brown–Forsythe F(${bf.df1}, ${bf.df2}) = ${fmt(bf.F)}, ${pf(bf.p)}; SDs ${bf.sds.map(s => fmt(s)).join(', ')}` : 'not computed' }; checks.normal_diff = checks.normal; }
    const core = fits.filter(t => !t.addin), addins = fits.filter(t => t.addin);
    const meets = t => t.needs.every(c => checks[c] && checks[c].pass);
    // the chosen test: the first core test, in file order, whose needs the data meet, preferring the one with the most needs met (Welch before Student: Student needs equal variances too; Tally prefers Welch as safer when both fit)
    let chosen = null;
    if (f.goal === 'compare' && f.measure === 'numbers' && f.repeated !== 'series') {
      const pick = (ids) => ids.map(id => core.find(t => t.id === id)).filter(Boolean).find(meets);
      chosen = f.groups === 'two' ? (f.paired === 'paired' ? pick(['paired_t', 'wilcoxon']) : pick(['welch', 'mwu'])) : (f.paired === 'paired' ? null : pick(['anova', 'welch_anova', 'kruskal']));
      if (f.groups === 'three' && f.paired === 'independent' && chosen && chosen.id === 'anova' && checks.equal_var && !checks.equal_var.pass) chosen = core.find(t => t.id === 'welch_anova');
    } else if (f.goal === 'relate') chosen = f.relation === 'predict' ? core.find(t => t.id === 'linreg') : (meets(core.find(t => t.id === 'pearson')) ? core.find(t => t.id === 'pearson') : core.find(t => t.id === 'spearman'));
    else if (f.goal === 'describe') chosen = core.find(t => t.id === 'describe');
    const possible = core.filter(t => chosen && t.id !== chosen.id && meets(t)), ruledOut = core.filter(t => chosen && t.id !== chosen.id && !meets(t));
    const notApplicable = Object.entries(Q.tests).filter(([id, t]) => !fits.some(x => x.id === id) && (t.family === 'Group comparisons' && f.goal === 'compare' || t.family === 'Correlation and regression' && f.goal === 'relate')).map(([id, t]) => ({ id, ...t, reason: whyNot(t) }));
    return { ok: true, prep, checks, chosen, possible, ruledOut, addins, notApplicable };
  }
  function whyNot(t) { const f = state.facts, r = []; if (t.fits.groups && t.fits.groups !== f.groups) r.push(f.groups === 'two' ? 'two groups only' : 'three or more groups'); if (t.fits.paired && t.fits.paired !== f.paired) r.push(f.paired === 'paired' ? 'the same individuals were measured twice' : 'samples were not paired'); if (t.fits.measure && t.fits.measure !== f.measure) r.push(f.measure === 'numbers' ? 'the measure is a number, not ' + (t.fits.measure === 'times' ? 'a time to an event' : 'a category') : 'the measure is not a number'); if (t.fits.repeated && t.fits.repeated !== f.repeated) r.push('one measurement each'); if (t.fits.relation && t.fits.relation !== f.relation) r.push(f.relation === 'predict' ? 'the question is prediction' : 'the question is whether they move together'); return r.join('; ') || 'does not fit this design'; }
  function runTest(A) {
    const t = A.chosen, g = A.prep.groups, S_ = S; if (!t) return null;
    if (t.id === 'welch' || t.id === 'student' || t.id === 'mwu') { const [a, b] = [g[0].v, g[1].v]; const r = t.id === 'welch' ? S_.welch(a, b) : t.id === 'student' ? S_.studentT(a, b) : S_.mannWhitney(a, b); return { r, a: g[0], b: g[1] }; }
    if (t.id === 'anova' || t.id === 'welch_anova' || t.id === 'kruskal') { const r = t.id === 'anova' ? S_.anova(g.map(x => x.v)) : t.id === 'welch_anova' ? S_.welchAnova(g.map(x => x.v)) : S_.kruskal(g.map(x => x.v)); return { r }; }
    if (t.id === 'pearson' || t.id === 'spearman' || t.id === 'linreg') { const r = t.id === 'pearson' ? S_.pearson(A.prep.x, A.prep.y) : t.id === 'spearman' ? S_.spearman(A.prep.x, A.prep.y) : S_.linreg(A.prep.x, A.prep.y); return { r }; }
    if (t.id === 'describe') return { r: S_.describe ? S_.describe(g[0].v) : null };
    return null;
  }
  const mean = v => v.reduce((a, b) => a + b, 0) / v.length, sd = v => { const m = mean(v); return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1)); };
  function effectOf(A, run) { // not yet verified against R: labelled so in the player
    const t = A.chosen, E = Q.effects[t.effect]; if (!run || !run.r || !run.r.ok) return null;
    const r = run.r; let value, ci = null, extra = '';
    if (t.effect === 'hedges_g') { const a = run.a.v, b = run.b.v, n1 = a.length, n2 = b.length; const sp = Math.sqrt(((n1 - 1) * sd(a) ** 2 + (n2 - 1) * sd(b) ** 2) / (n1 + n2 - 2)); const d = Math.abs(mean(a) - mean(b)) / sp; const J = 1 - 3 / (4 * (n1 + n2) - 9); value = d * J; const se = Math.sqrt((n1 + n2) / (n1 * n2) + value * value / (2 * (n1 + n2))); ci = [value - 1.96 * se, value + 1.96 * se]; }
    else if (t.effect === 'rank_biserial') { const n1 = r.n1, n2 = r.n2; value = 1 - 2 * r.U2 / (n1 * n2); }
    else if (t.effect === 'eta2') { value = r.ssb !== undefined ? r.ssb / r.sst : (r.F * r.df1) / (r.F * r.df1 + r.df2); }
    else if (t.effect === 'epsilon2') { value = (r.H - r.k + 1) / (r.N - r.k); }
    else if (t.effect === 'r' || t.effect === 'rho') { value = r.r !== undefined ? r.r : r.rho; if (r.ci) ci = r.ci; extra = t.effect === 'r' ? `; r² = ${fmt(value * value)}` : ''; }
    else if (t.effect === 'r2') { value = r.r2; extra = `; slope ${fmt(r.slope)} per unit (SE ${fmt(r.seSlope)})`; }
    else return null;
    const mag = (() => { const v = Math.abs(value); if (['hedges_g'].includes(t.effect)) return v < 0.2 ? 'negligible' : v < 0.5 ? 'small' : v < 0.8 ? 'medium' : 'large'; if (['r', 'rho', 'rank_biserial'].includes(t.effect)) return v < 0.1 ? 'negligible' : v < 0.3 ? 'small' : v < 0.5 ? 'medium' : 'large'; if (['eta2', 'epsilon2', 'r2'].includes(t.effect)) return v < 0.01 ? 'negligible' : v < 0.06 ? 'small' : v < 0.14 ? 'medium' : 'large'; return ''; })();
    return { E, value, ci, extra, mag };
  }
  function resultSentence(A, run, eff) {
    const t = A.chosen, r = run && run.r, a = state.answers, m = a.measure_name || 'the measure'; if (!r || !r.ok) return 'The test could not be computed: ' + (r && r.message || 'unknown reason') + '.';
    if (t.id === 'welch' || t.id === 'student') { const hi = r.mean1 >= r.mean2; const [H, L_] = hi ? [[run.a.name, r.mean1, r.sd1, r.n1], [run.b.name, r.mean2, r.sd2, r.n2]] : [[run.b.name, r.mean2, r.sd2, r.n2], [run.a.name, r.mean1, r.sd1, r.n1]]; return `${esc(H[0])} had higher ${esc(m)} than ${esc(L_[0])}: ${fmt(H[1])} ± ${fmt(H[2])} against ${fmt(L_[1])} ± ${fmt(L_[2])} (mean ± SD; n = ${H[3]} and ${L_[3]}). The difference was ${fmt(Math.abs(r.diff))} (95% CI ${fmt(Math.min(...r.ci.map(Math.abs)))} to ${fmt(Math.max(...r.ci.map(Math.abs)))}), ${esc(t.name)} t(${fmt(r.df, 1)}) = ${fmt(Math.abs(r.t))}, ${pf(r.p)}.`; }
    if (t.id === 'mwu') return `${esc(run.a.name)} and ${esc(run.b.name)} differed in ${esc(m)}: medians ${fmt(r.median1)} and ${fmt(r.median2)} (n = ${r.n1} and ${r.n2}), Mann–Whitney U = ${r.U1}, ${pf(r.p)} (${r.how}).`;
    if (t.id === 'anova' || t.id === 'welch_anova') return `${esc(m)} differed among the ${A.prep.groups.length} groups: ${esc(t.name)} F(${fmt(r.df1, 0)}, ${fmt(r.df2, 1)}) = ${fmt(r.F)}, ${pf(r.p)}. Group means: ${A.prep.groups.map(g => `${esc(g.name)} ${fmt(mean(g.v))}`).join(', ')}.`;
    if (t.id === 'kruskal') return `${esc(m)} differed among the ${r.k} groups: Kruskal–Wallis H(${r.df}) = ${fmt(r.H)}, ${pf(r.p)}. Group medians: ${A.prep.groups.map(g => { const s = [...g.v].sort((x, y) => x - y); return `${esc(g.name)} ${fmt(s[Math.floor(s.length / 2)])}`; }).join(', ')}.`;
    if (t.id === 'pearson') return `${esc(m)} were ${r.r > 0 ? 'positively' : 'negatively'} correlated: r = ${fmt(r.r)} (95% CI ${fmt(r.ci[0])} to ${fmt(r.ci[1])}), n = ${r.n}, ${pf(r.p)}.`;
    if (t.id === 'spearman') return `${esc(m)} were ${r.rho > 0 ? 'positively' : 'negatively'} associated: Spearman's rho = ${fmt(r.rho)}, n = ${r.n}, ${pf(r.p)}.`;
    if (t.id === 'linreg') return `${esc(m)}: the slope was ${fmt(r.slope)} per unit (SE ${fmt(r.seSlope)}), t(${r.df}) = ${fmt(r.t)}, ${pf(r.p)}; R² = ${fmt(r.r2)}.`;
    return JSON.stringify(r).slice(0, 200);
  }
  function renderAnalyse() {
    const A = analyse(); state.A = A; if (!A.ok) return `<h1>Cannot analyse</h1><p>${esc(A.why)}</p><div class="btnrow"><button class="btn" data-act="back">Back</button></div>`;
    const C = Object.entries(A.checks).filter(([k]) => k !== 'normal_diff').map(([k, c]) => `<div class="node-l"><b>${esc(Q.checks[k])}</b><span>${esc(c.text)} · ${c.pass ? '<i class="ok">consistent</i>' : '<i class="no">not met</i>'}</span></div>`).join('');
    const t = A.chosen; let main;
    if (t) main = `<p class="says"><span class="ic">T</span><span>I will use <b>${esc(t.name)}</b>. This player picks it from its own checks, which Tally itself does not do; in Tally the reason would be that ${esc(t.why)}.</span></p>`;
    else if (A.addins.length) main = `<p class="says"><span class="ic">T</span><span>This needs the <b>${esc(A.addins[0].addin)}</b> add-in (${esc(A.addins[0].name)}). In Tally it would install in the background with your standing permission; the player stops here.</span></p>`;
    else main = `<p class="says"><span class="ic">T</span><span>No test in the core fits this plan yet. Please note what you expected.</span></p>`;
    const list = (title, arr, reasonOf) => arr.length ? `<div class="node-s"><div class="node-k">${title}</div>${arr.map(x => `<div class="node-l"><b>${esc(x.name)}</b><span>${esc(reasonOf(x))}</span></div>`).join('')}</div>` : '';
    const poss = list('Possible, not chosen', A.possible, x => x.id === 'student' ? `assumes equal variances; Welch's t test is the safer choice and gives the same conclusion` : x.id === 'mwu' || x.id === 'kruskal' || x.id === 'spearman' || x.id === 'wilcoxon' ? `needs no normality, but the data passed the normality check, so it would only lose power` : x.id === 'welch_anova' ? 'allows unequal variances; the variances were consistent, so plain ANOVA is used' : x.id === 'anova' ? 'assumes equal variances; Welch\'s version is safer here' : 'fits, but the chosen test fits better');
    const ruled = A.ruledOut.length ? list('Ruled out by the data', A.ruledOut, x => x.needs.filter(c => A.checks[c] && !A.checks[c].pass).map(c => Q.checks[c].split(':')[0].toLowerCase() + ' not met').join('; ')) : `<div class="node-s"><div class="node-k">Ruled out by the data</div><p class="small">None.</p></div>`;
    const na = A.notApplicable.length ? `<div class="node-s"><div class="node-k">Not applicable to this design <span class="count">${A.notApplicable.length}</span></div><div class="pad">${A.notApplicable.map(x => `<div class="pad-row"><b>${esc(x.name)}</b><span>${esc(x.reason)}</span></div>`).join('')}</div></div>` : '';
    return `<span class="where">${state.history.length + 1} · ANALYSE</span><h1>The checks, and the test that fits</h1><p class="you tally">Tally replies</p><div class="node-s"><div class="node-k">Assumption checks</div>${C || '<p class="small">No checks needed for this plan.</p>'}</div>${main}${poss}${ruled}${na}
      <div class="btnrow"><button class="btn" data-act="back">Back</button><button class="btn primary" data-act="next" ${t ? '' : 'disabled'}>Run ${t ? esc(t.name) : ''}</button></div>`;
  }
  function chart(A, run) {
    const g = A.prep.groups; if (!g || state.facts.goal !== 'compare') return '';
    const W = 560, H = 280, L = 60, R = 20, T = 20, B = 44; const all = g.flatMap(x => x.v); const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.08 || 1; const y = v => T + (H - T - B) * (1 - (v - (lo - pad)) / ((hi + pad) - (lo - pad))); const x = i => L + (W - L - R) * (i + 0.5) / g.length;
    let s = `<svg viewBox="0 0 ${W} ${H}" class="plot"><line class="ax" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/><line class="ax" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`;
    [lo, (lo + hi) / 2, hi].forEach(v => s += `<text class="tick" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`);
    g.forEach((gr, i) => { const cx = x(i); const m = mean(gr.v), se = sd(gr.v) / Math.sqrt(gr.v.length), tcrit = S.tInv ? S.tInv(0.975, gr.v.length - 1) : 2; gr.v.forEach((v, k) => s += `<circle class="pt" cx="${cx + ((k * 37) % 41 - 20)}" cy="${y(v)}" r="3.5"/>`); s += `<line class="ci" x1="${cx}" x2="${cx}" y1="${y(m - tcrit * se)}" y2="${y(m + tcrit * se)}"/><line class="mean" x1="${cx - 12}" x2="${cx + 12}" y1="${y(m)}" y2="${y(m)}"/><text class="lab" x="${cx}" y="${H - 14}" text-anchor="middle">${esc(gr.name)}</text>`; });
    return s + '</svg>';
  }
  function renderResult() {
    const A = state.A || analyse(); if (!A.ok || !A.chosen) return renderAnalyse(); const run = runTest(A); state.run = run; const eff = effectOf(A, run); state.eff = eff;
    const sentence = resultSentence(A, run, eff);
    const effText = eff ? `<p class="effect"><b>${esc(eff.E.name)} = ${fmt(eff.value)}${eff.ci ? ` (95% CI ${fmt(eff.ci[0])} to ${fmt(eff.ci[1])})` : ''}${esc(eff.extra)}</b>, a ${eff.mag} effect on ${esc(eff.E.scale)}. ${esc(eff.E.meaning.charAt(0).toUpperCase() + eff.E.meaning.slice(1))}. <i class="small">Effect sizes in this player are not yet verified against R; Tally will not ship them until they are.</i></p>` : '';
    const bars = state.facts.goal === 'compare' ? `<p class="small">Bars are 95% confidence intervals of the mean, because this chart compares means. <span class="link" data-act="bars">Change the bar</span></p>` + (state.showBars ? `<div class="bars"><div class="bar-row good"><b>95% confidence interval of the mean</b><span>appropriate: shows where each mean most likely lies, so the groups can be compared</span></div><div class="bar-row good"><b>Standard deviation</b><span>appropriate only if the point is how far the values spread; it does not support comparing the means</span></div><div class="bar-row grey"><b>Standard error of the mean</b><span>not appropriate here: the smallest bar, which is why it is often chosen, but it does not show where the mean lies or how the groups overlap</span></div><div class="bar-row grey"><b>Range</b><span>not appropriate here: the extremes only</span></div></div>` : '') : '';
    return `<span class="where">${state.history.length + 1} · RESULT</span><h1>${esc(state.answers.aim || 'The result')}</h1><p class="you tally">Tally replies</p><p class="result">${sentence}</p>${effText}<p class="small"><b>Why ${esc(A.chosen.name)}:</b> this player picks it from its own checks, which Tally itself does not do; in Tally the reason would be that ${esc(A.chosen.why)}.</p>${chart(A, run)}${bars}
      <div class="btnrow"><button class="btn" data-act="back">Back</button><button class="btn primary" data-act="next">See the report</button></div>`;
  }
  function renderReport() {
    const A = state.A, run = state.run, eff = state.eff, a = state.answers, f = state.facts; if (!A || !run) return renderResult();
    const subj = label('subject', f.subject) || 'subjects'; const checks = Object.entries(A.checks).filter(([k]) => k !== 'normal_diff').map(([k, c]) => `${Q.checks[k].split(':')[0].toLowerCase()} by ${Q.checks[k].split(': ')[1]}`).join(' and ');
    const methods = `${methodsPreview()} ${f.goal === 'compare' ? `Groups were compared with ${A.chosen.name} (two-sided, alpha 0.05). Before testing, ${checks} were checked; this trial player chose the test from those checks, which Tally itself does not do.` : f.goal === 'relate' ? `The relationship was assessed with ${A.chosen.name}; this trial player chose the test from its own checks, which Tally itself does not do.` : ''} ${eff ? `The effect size is reported as ${eff.E.name} with its 95% confidence interval.` : ''} Analyses were performed in Tally (Oscail Office), whose statistical functions are validated against R and SciPy.`;
    const results = `${resultSentence(A, run, eff).replace(/<[^>]+>/g, '')} ${eff ? `${eff.E.name} = ${fmt(eff.value)}${eff.ci ? ` (95% CI ${fmt(eff.ci[0])} to ${fmt(eff.ci[1])})` : ''}, a ${eff.mag} effect.` : ''} ${Object.entries(A.checks).filter(([k]) => k !== 'normal_diff').map(([k, c]) => c.text).join('. ')}.`;
    return `<span class="where">${state.history.length + 1} · REPORT</span><h1>Publication text</h1><p class="you tally">Tally replies</p><p class="small">Written from your answers and the numbers. Every noun came from what you typed; a wrong word at the start is wrong here.</p>
      <h2>Aim</h2><p class="rep">${esc(a.aim || '')}</p><h2>Methods</h2><p class="rep">${esc(methods)}</p><h2>Results</h2><p class="rep">${esc(results)}</p>
      <h2>Full account</h2><p class="small">In Tally: the answers, the sealed plan, the descriptive statistics and assumption checks as panel figures, the test and why, the stamps. The player stops at the Publication text.</p>
      <div class="btnrow"><button class="btn" data-act="back">Back</button><button class="btn" data-act="restart">Start another experiment</button></div>`;
  }
  // ---------- events ----------
  function go(next) { state.history.push(state.at); state.at = next; render(); window.scrollTo(0, 0); }
  function bind() {
    document.querySelectorAll('[data-opt]').forEach(el => el.onclick = () => { state.answers[state.at] = el.dataset.opt; state.facts[Q.questions[state.at].fact] = el.dataset.opt; render(); });
    document.querySelectorAll('[data-act]').forEach(el => el.onclick = () => {
      const act = el.dataset.act, q = Q.questions[state.at];
      if (act === 'back') { if (state.history.length) { state.at = state.history.pop(); render(); } return; }
      if (act === 'restart') { state.at = 'intake'; state.history = []; state.answers = {}; state.facts = {}; state.data = {}; render(); return; }
      if (act === 'blank') { state.intake = {}; go(Q.start); return; }
      if (act === 'intake') { Q.intake.prompts.forEach(p => state.intake[p.id] = $('#in-' + p.id).value.trim()); const f = matchIntake(); ['subject', 'goal', 'groups', 'measure'].forEach(k => { if (f[k]) { state.facts[k] = f[k]; state.answers[k] = f[k]; } }); if (f.aim) state.answers.aim = f.aim; go(Q.start); return; }
      if (act === 'bars') { state.showBars = !state.showBars; render(); return; }
      if (act === 'next') { if (q.type === 'text') { const v = $('#text-in').value.trim(); state.answers[state.at] = v; if (q.fact) state.facts[q.fact] = v; } if (q.type === 'single' && !state.answers[state.at]) return; const o = q.options && q.options.find(o => o.id === state.answers[state.at]); go(o ? o.next : q.next); }
    });
    document.querySelectorAll('#in-what, #in-how, #in-aim').forEach(el => el.oninput = () => { state.intake[el.id.slice(3)] = el.value; const f = matchIntake(); $('.understood').innerHTML = renderIntake().split('<div class="understood">')[1].split('<div class="btnrow">')[0].replace(/<\/div>\s*$/, ''); });
    const ds = $('#ds'); if (ds) ds.onchange = () => { state.data = { set: ds.value }; render(); };
    [['filt-col', 'filtCol'], ['filt-val', 'filtVal'], ['grp', 'group'], ['val', 'value'], ['x', 'x'], ['y', 'y']].forEach(([id, k]) => { const el = $('#' + id); if (el) { if (state.data[k] === undefined && el.value) state.data[k] = el.value; el.onchange = () => { state.data[k] = el.value; if (k === 'filtCol') state.data.filtVal = ''; render(); }; } });
    if (state.at === 'data') { const prep = prepare(); const btn = $('[data-act="next"]'); if (btn && prep.ok) { /* re-evaluate the enable state after defaults were filled */ render0(); } }
  }
  let rendering = false; function render0() { if (rendering) return; rendering = true; const html = renderData(); const main = $('#main'); if (main.innerHTML !== html) { main.innerHTML = html; bind(); } rendering = false; }
  $('#note').oninput = () => { state.notes[state.at] = $('#note').value; try { localStorage.setItem('tally.player.notes', JSON.stringify(state.notes)); } catch (e) { } };
  $('#copy-notes').onclick = () => { const text = Object.entries(state.notes).filter(([, v]) => v.trim()).map(([k, v]) => `[${k}] ${v.trim()}`).join('\n') || '(no notes yet)'; const box = $('#notes-out'); box.value = text; box.hidden = false; box.select(); try { navigator.clipboard.writeText(text).then(() => { $('#copy-notes').textContent = 'Copied'; setTimeout(() => $('#copy-notes').textContent = 'Copy all notes', 1500); }).catch(() => { }); } catch (e) { } };
  $('#clear-notes').onclick = () => { state.notes = {}; try { localStorage.removeItem('tally.player.notes'); } catch (e) { } render(); };
  document.querySelector('.sec[data-i="night"]').onclick = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'night' ? 'day' : 'night'; };
  render();
})();
