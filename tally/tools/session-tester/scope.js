/* Tally session tester: who the result applies to, and the cautions about measuring (job M, 12 November 2026).
   Audit items 18 and 19 of tally/docs/design/2026-11-11 What Tally collects but does not use (audit).md. Every rule
   here was agreed by two independent subagents (pipeline/tally-v1/QUESTIONS.md, "job M"). The words are proposals
   for Daniel. Pure functions: the engine passes the answer ids and the pack's words; nothing here reads the page.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  /* Who the result applies to (audit 19). a: { sex, donor, elig: [ids], ageText, line, reuse, chosen, n,
     source, ownWord }, W: the pack's words. Returns { sentence, report: [lines] }. The sentence carries sex (animals
     and cell donors), a set age, earlier use in another study and "all there are" (ARRIVE 2.0 items 8 and 18; SAGER
     2016; CONSORT 2010 items 4a and 21); "healthy only", the source and how they were chosen go in the reporting
     text. Never "does not work in males": the study says nothing about the other sex. */
  function appliesTo(a, W) {
    const subj = W.subjects || 'subjects', report = [];
    const one = a.sex === 'female' || a.sex === 'male' ? a.sex : null, other = one === 'female' ? 'males' : one === 'male' ? 'females' : null;
    let who = '', tail = '';
    if (a.donor) {
      const d = { f: 'from a female donor', m: 'from a male donor', my: 'from a donor recorded as male (Y chromosome not checked)', no: 'from a donor of unrecorded sex', later: 'from a donor whose sex is still to be determined' }[a.donor];
      if (d) tail += ' ' + d;
    }
    const age = (a.elig || []).includes('age') ? (a.ageText ? ` aged ${a.ageText}` : ' of the set age') : '';
    const reuse = a.reuse === 'yes' ? ' that had first been used in another study' : '';
    const all = a.chosen === 'all' && a.n > 0;
    who = `${all ? `the ${a.n} ` : ''}${one ? one + ' ' : ''}${a.line ? a.line + ' ' : ''}${subj}${age}${reuse}${tail}${all ? ' (all that are available)' : ''}`;
    const limited = all || one || a.line || age || reuse || (a.donor && a.donor !== 'both');
    const sentence = limited ? `The result will apply to ${who}${one ? `; ${other} are not studied, so it says nothing about them` : ''}.` : '';
    if ((a.elig || []).includes('healthy')) report.push(`Only healthy ${subj} take part.`);
    if ((a.elig || []).includes('unused')) report.push(`Only ${subj} not used in another study take part.`);
    if ((a.elig || []).includes('agree')) report.push('Only those who agree take part.');
    if (a.source === 'buy') report.push(`The ${subj} come from a supplier: name it in the report.`);
    if (a.source === 'breed') report.push(`The ${subj} are bred for the study: say so in the report.`);
    if (a.reuse === 'yes') report.push(`The ${subj} had first been used in another study: say what was done to them, which may affect the result.`);
    if (a.chosen === 'hand') report.push(`The ${subj} are picked by hand, not at random, so they may not represent others.`);
    if (a.chosen === 'free') report.push(`Whoever was free takes part, not people drawn at random, so they may not represent others.`);
    // trial 6 fix 1 (ported 19 November 2026): how people join the study
    if (a.chosen === 'invite') report.push(`People who answer an invitation take part, not people drawn at random, so they may not represent others.`);
    if (a.chosen === 'avail') report.push(`Everyone available takes part, not people drawn at random, so they may not represent others.`);
    return { sentence, report };
  }
  /* The cautions about measuring (audit 18). a: { who, morder, morderDone, mtime, prepWho, giver, lot, batch, lotDone,
     shared, kind, given }, W: words. Returns { cautions: [text], tiedOrder: true when the order is tied to the side. */
  function measuring(a, W) {
    const s = W.subject || 'subject', ss = W.subjects || 'subjects', H = W.holders || 'holders', H1 = W.holder || 'holder', out = [];
    let tiedOrder = false;
    if (a.who === 'all') out.push(`Several people measure every ${s}: the value analysed is the mean of their readings for each ${s}, so the ${s} stays the unit; each person's own leaning is the same on both sides and cancels. Report how well they agree: ${a.kind === 'number' || a.kind === 'count' || a.kind === 'ask' ? 'the intraclass correlation, two-way random effects, absolute agreement, for the mean of the people, ICC(A,k), with its 95% interval, and for one person, ICC(A,1), if one person will measure alone later (McGraw and Wong 1996, Psychol Methods 1:30; Koo and Li 2016, J Chiropr Med 15:155)' : `Krippendorff's alpha with the ${a.kind === 'score' ? 'ordinal' : a.kind === 'time' ? 'ratio' : 'nominal'} metric, which covers any number of people (Hayes and Krippendorff 2007, Commun Methods Meas 1:77)`}.`);
    if (a.morder === 'own') out.push(`You will set the order of measuring yourselves. If all of one side are measured first, the time of measuring goes with the side and cannot be told apart from it. Tally's random order, or the sides taken in turn, keeps them apart (ARRIVE 2.0, item 4b).`);
    if (a.morderDone === 'set' && a.shared) { tiedOrder = true; }
    else if (a.morderDone === 'set' || a.morderDone === 'ns') out.push(`The ${ss} were measured ${a.morderDone === 'set' ? 'in a set order' : 'in an order that is not known'}. If it ran side by side, the time of measuring goes with the side and cannot be told apart from it. If each one's place in the order was recorded, report it, and the result can be checked with it as a further term.`);
    if (a.mtime === 'several') out.push(`The ${ss} are measured at different times of day: record the time of each, and measure both sides at each time, so that the time of day does not go with the side.`);
    if (['both', 'turns'].includes(a.prepWho) || ['both', 'several'].includes(a.giver)) out.push(`More than one person prepares or gives ${a.given || 'it'}: each should do it for both sides in about equal numbers, so that the person does not go with the side, and the person who gives it should not be the one who measures (blinding; ARRIVE 2.0, item 5).`);
    // job W (lot rule, two statisticians agreed): every one on it gets each lot, or each its own: the test stands, with
    // this caution; lots shared by some of them, or not known, are tied (engine.js outsideBlocks): no test, no caution here
    const many = ['week', 'day'].includes(a.lot) || a.batch === 'more' || a.lotDone === 'no';
    if (many && (a.lotAll === 'all' || a.lotAll === 'own')) out.push(`${cap(a.given || 'what is given')} comes from more than one lot, and only one side has it. ${a.lotAll === 'all' ? `Every ${s} on it gets each lot` : `Each ${s} on it has a lot of its own`}, so the lots do not split the ${ss} into hidden groups, but differences between lots are mixed into the effect: the result applies to these lots only. Record the lot numbers and dates, and repeat with new lots before you generalise (Lazic, Clarke-Williams and Munafò 2018, PLoS Biol 16:e2005282).`);
    else if (many && !a.lotAll) out.push(`${cap(a.given || 'what is given')} comes from more than one lot or batch, and only one side has it. Use one lot for the whole study if you can; otherwise record the lot of each ${s}. Lots add spread on that side, and ${ss} that share a lot are not independent of each other, so the result covers these lots, and with one or two lots it says nothing about how lots differ (Lazic, Clarke-Williams and Munafò 2018, PLoS Biol 16:e2005282). A term for the start day does not take it out: a lot on one side only is not removed by it.`);
    return { cautions: out, tiedOrder, tiedLabel: tiedOrder ? `the order of measuring (${H1} by ${H1}, with each ${H1} on one side)` : '', holders: H };
  }
  const api = { appliesTo, measuring };
  if (typeof window !== 'undefined') window.TrialScope = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialScope = api;
})();
