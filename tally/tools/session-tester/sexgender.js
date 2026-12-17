/* Sex and gender in studies with people (session tester only, 12 November 2026).
   Everything here comes from tally/docs/research/2026-11-11 sex and gender/Report.md: the age bands from section 3,
   the rules for small categories from sections 5.4 and 7(c)9, the small-cell convention from section 6, and the
   weaker comparison from the table in section 8.3. The wordings start from section 7(b) and were compared word for
   word with each primary source on 11 November 2026 (CHECKED); each carries its link and date. Quotation marks,
   brackets and apostrophes are as printed in the source; options are separated by ";" except where the source
   prints them on one line with "/" (Sullivan). Tally takes no side: every wording carries its source and
   who objects to it, in the same form (Appendix B, point 3).
   Not offered: OMB's single combined item (Appendix B, point 1; section 7(d)2 forbids a combined item). */
(function () {
  'use strict';
  const CHECKED = '11 November 2026';
  // who: adult (16 or 17 and over), teen (about 11 to 15), child (under about 11)
  const VARIANTS = [
    { id: 'nasem', who: 'adult', label: 'The US National Academies two questions (2022)',
      wording: 'Sex: "What sex were you assigned at birth, on your original birth certificate?" Female; Male; (Don’t know); (Prefer not to answer). Gender: "What is your current gender? [Mark only one]" Female; Male; Transgender; "[If respondent is AIAN:] Two-Spirit"; "I use a different term: [free text]"; (Don’t know); (Prefer not to answer). The brackets are printed so in the source, which does not say in the pages read what they mean on a form people fill in themselves. Two-Spirit is offered only to American Indian or Alaska Native respondents, in automated collection where race is asked first.',
      source: 'NASEM 2022, Measuring Sex, Gender Identity, and Sexual Orientation, Recommendation 4 (Summary and chapter 6)',
      link: 'https://www.nationalacademies.org/read/26424/chapter/2',
      objects: 'The Sullivan review calls "sex assigned at birth" inaccurate, and since 2025 US federal agency forms that require sex "shall not request gender identity" (Executive Order 14168).' },
    { id: 'gss', who: 'adult', label: 'The UK statistics standard for sex (9 October 2026)',
      wording: 'Sex: "What was your sex at birth?" with the line printed beside it "By sex at birth we mean the sex that was recorded on your birth certificate." Female; Male. (The standard\'s other question, for sex as modified by a Gender Recognition Certificate, is not offered here; it says never to ask both.) Gender: no UK standard yet. The interim guidance (11 December 2024) recommends waiting for one; if you cannot wait, it lists the two census questions. England and Wales 2021, voluntary, 16 and over: "Is the gender you identify with the same as your sex registered at birth?" Yes; No, enter gender identity; Prefer not to say. Scotland 2022: "Do you consider yourself to be trans, or have a trans history?" No; Yes; Prefer not to say. Sex is asked first, with gender identity next to it, and the gender question is voluntary.',
      source: 'Government Statistical Service, sex harmonised standard, 9 October 2026, and gender identity data harmonisation guidance (interim), 11 December 2024',
      link: 'https://analysisfunction.civilservice.gov.uk/policy-store/sex-harmonised-standard/ and https://analysisfunction.civilservice.gov.uk/policy-store/gender-identity-data-harmonisation-guidance',
      objects: 'TransActual and the Feminist Gender Equality Network say recording birth sex removes trans people\'s privacy and would deter people from taking part. The sex question is recommended so far only for forms filled in online by the person themselves, so say so if your form is on paper. ONS found some people misread the England and Wales gender question, and its figures are no longer accredited official statistics.' },
    { id: 'sullivan', who: 'adult', label: 'The Sullivan review wording (UK, March 2025)',
      wording: 'Sex: "What is your sex?" Female, Male, with the guidance ‘This question is about your sex at birth’. Trans identification, as a separate question in this format: ‘Are you’ [or ‘Do you identify as’ or ‘Do you consider yourself to be’] ‘transgender’ [or ‘trans’]?’ With response options such as: Yes, Trans woman/Yes, Trans man/Yes, Non-binary/Yes, Other, please specify if you wish [open text]/ No/Don’t know/ Prefer not to say. The review says the sex question may be optional for some purposes, and that a way not to answer may not be appropriate for medical or safeguarding data.',
      source: 'Independent review of data, statistics and research on sex and gender (Sullivan), executive summary, recommendations 4 to 7 and 30, published 19 March 2025',
      link: 'https://www.gov.uk/government/publications/independent-review-of-data-statistics-and-research-on-sex-and-gender/review-of-data-statistics-and-research-on-sex-and-gender-executive-summary',
      objects: 'TransActual and the Feminist Gender Equality Network say recording birth sex removes trans people\'s privacy, may breach human rights and data protection law, and would deter people from taking part. The review itself says "it would be desirable to conduct question testing" to settle on one form of the trans question.' },
    { id: 'cso', who: 'adult', label: 'The Irish Census 2027 pilot wording',
      wording: 'Sex: "What was your sex at birth?" Male; Female, with the printed note "A question on gender will follow". Gender: "What is your gender?" with the printed note "Gender may be the same or different to sex recorded at birth". Man or boy; Woman or girl; "Or please write in:"; Prefer not to say.',
      source: 'Central Statistics Office, Census 2027 pilot household form (Census Pilot Night, 22 September 2024), questions 2 and 9',
      link: 'https://www.cso.ie/en/media/csoie/census/censuspilotsurvey2027/Census_pilot_2024_Household_English_Form.pdf',
      objects: 'The Sullivan review says to avoid the word "gender" because it has several meanings. The final 2027 form was not found. The pilot\'s sex question has no "prefer not to say" (its gender question has one): whether yours does is your choice.' },
    { id: 'usfed', who: 'adult', label: 'The US federal form style (from 2025)',
      wording: 'The order sets the answers, not the question: agency forms that require sex "shall list male or female, and shall not request gender identity". The question CDC uses in its 2025 school survey: "What is your sex?" Female; Male. No gender question.',
      source: 'Executive Order 14168, section 3(e), 20 January 2025; CDC 2025 YRBS standard high school questionnaire, question 2',
      link: 'https://www.whitehouse.gov/presidential-actions/2025/01/defending-women-from-gender-ideology-extremism-and-restoring-biological-truth-to-the-federal-government/ and https://www.cdc.gov/yrbs/media/pdf/2025/2025-YRBS-Standard-HS-Questionnaire508.pdf',
      objects: 'NASEM says a single question misses many transgender people. No evidence that this wording was tested was found, and whether it binds a grant holder\'s own form is not settled.' },
    { id: 'lancet', who: 'adult', label: 'The journal style (The Lancet)',
      wording: 'No set words. The journal says: "When ascertaining gender and sex, researchers should use a two-step process: (1) ask for gender identity allowing for multiple options and (2) if relevant to the research question, ask for sex assigned at birth."',
      source: 'The Lancet, Information for Authors, August 2026',
      link: 'https://www.thelancet.com/pb-assets/Lancet/authors/tl-info-for-authors.pdf',
      objects: 'NASEM, the UK statistics guidance and the Irish census ask sex first, and the Sullivan review calls "sex assigned at birth" inaccurate.' },
    { id: 'hbsc', who: 'teen', label: 'The school health survey wording (HBSC 2022, optional part)',
      wording: 'Sex: "What sex were you registered at birth?" Male; Female. Then the printed line "Identities of people are varied: some people identify themselves as boys, others as girls, and there are people who don’t feel represented by either boy or girl." and "Please choose the option that best describes you.": "I identify myself as boy"; "I identify myself as girl"; "I identify myself as neither a boy nor a girl"; "I am not sure yet"; "I don’t understand the question".',
      source: 'Health Behaviour in School-aged Children, birth-registered sex and gender identity optional package 2022, as shown by Költő, Excellence in Pediatrics, December 2022 (a presentation by the survey\'s authors; the questionnaire itself was not found)',
      link: 'https://ucg.ie/media/healthpromotionresearchcentre/hbscdocs/presentations/2022-Kolto-Health-sexual-&-gender-minority-youth-in-Ireland-EiP-Amsterdam-Dec.pdf',
      objects: 'No authority sets an age for a gender question, and NASEM says more research is needed for this age. The survey\'s own authors say the boy or girl question "should be retained" and anything added "must be voluntary" (Költő 2020).' },
    { id: 'yrbs', who: 'teen', label: 'The US school survey wording (YRBS 2025)',
      wording: 'Sex: "What is your sex?" Female; Male. Then: "Some people describe themselves as transgender when their sex at birth does not match the way they think or feel about their gender. Are you transgender?" No, I am not transgender; Yes, I am transgender; I am not sure if I am transgender; I do not know what this question is asking.',
      source: 'CDC, 2025 YRBS standard high school questionnaire, questions 2 and 63, and the 2025 YRBS data user\'s guide, September 2026',
      link: 'https://www.cdc.gov/yrbs/media/pdf/2025/2025-YRBS-Standard-HS-Questionnaire508.pdf and https://www.cdc.gov/yrbs/files/2025/2025-YRBS-Data-Users-Guide-Final.pdf',
      objects: 'It is a survey for high school ages, and no authority sets an age for a gender question. STAT reported on 25 February 2025 that CDC "will no longer process transgender identity data" (a news report, not a CDC document), yet the question is in the September 2026 data user\'s guide.' },
    { id: 'boygirl', who: 'teen child', label: 'Sex only: "Are you a boy or a girl?" (HBSC)',
      wording: '"Are you a boy or a girl?" No gender question.',
      source: 'Health Behaviour in School-aged Children, the question it has asked since 1983, in its mandatory questionnaire (Heinz, Költő and others 2023, Children 10: 1695)',
      link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10605027/',
      objects: 'A blank answer must not be read as a statement about gender (Heinz and others 2023).' },
    { id: 'record', who: 'child', label: 'Sex only, from the parent or the record',
      wording: 'The sex is taken from the parent or from the record. The child is not asked, and nothing is asked about gender.',
      source: 'Practice of the large child studies in the report, section 3 (an inference there, not a rule; no wording to check)',
      objects: 'No source read sets this out as a rule. A parent or teacher is never asked to report a child\'s gender identity.' }
  ];
  const note = v => `${v.wording} Source: ${v.source}${v.link ? ` (${v.link}; checked word for word on ${CHECKED})` : ''}. Who objects: ${v.objects}`;
  // The options of the screen h_form in questions.json, made from the list above (test: they are the same).
  const whenFor = who => [{ a: 'h_age', is: who === 'adult' ? ['adult', 'nd'] : [who] }];
  function formOptions() {
    const out = [];
    VARIANTS.forEach(v => v.who.split(' ').forEach(w => out.push({ id: v.who.includes(' ') ? `${v.id}_${w}` : v.id, label: v.label, note: note(v), when: whenFor(w) })));
    return out.concat([{ id: 'own', label: 'Our own wording', typein: 'Which words?' }, { id: 'nd', label: 'Not decided yet', label_done: 'Not sure' }]); // label_done: a finished study (past forms, 25 Nov 2026)
  }
  const variant = id => VARIANTS.find(v => v.id === String(id || '').replace(/_(teen|child)$/, '')) || null;

  /* Small categories (report 5.4 and 7(c)9). A category with fewer than MIN_TERM people gets no term of its own
     in a model. "Fewer than 6" is Harrell's figure for pooling sparse categories when building a model; it is the
     only number found, and it is not from a source on gender or on small studies (Appendix B, point 6).
     Nobody is dropped, moved or renamed: every category keeps its own line, and so do "prefer not to say" and blank. */
  const MIN_TERM = 6;
  // Small cells in a table that is shared (report section 6): 10 behind any cell is a convention of output
  // checking; the CSO's example uses fewer than 5. No guidance sets a figure for small studies.
  const CELL = 10;
  const whole = n => Number.isInteger(n) && n >= 0;
  function check(counts) {
    if (!counts || typeof counts !== 'object' || Array.isArray(counts)) throw new Error('counts: one whole number for each category');
    const e = Object.entries(counts);
    if (!e.length || e.some(([, n]) => !whole(n))) throw new Error('counts: one whole number, 0 or more, for each category');
    return e;
  }
  // counts: { category: how many }. Which categories can carry a term, and which are described only.
  // In this tester gender is never a term of the model: this is the rule for a sensitivity analysis only.
  function terms(counts, min) {
    const m = min === undefined ? MIN_TERM : min; if (!whole(m) || m < 1) throw new Error('the smallest size must be a whole number of 1 or more');
    const e = check(counts), term = e.filter(([, n]) => n >= m).map(([k]) => k), described = e.filter(([, n]) => n > 0 && n < m).map(([k]) => k);
    // a term needs two categories to compare; with fewer, nothing is fitted
    return { min: m, term: term.length >= 2 ? term : [], described: term.length >= 2 ? described : e.filter(([, n]) => n > 0).map(([k]) => k), inComparison: e.reduce((a, [, n]) => a + n, 0), dropped: 0 };
  }
  /* A table for sharing. A cell with fewer than the threshold behind it is hidden. Every hidden cell carries
     the same mark, "not shown", and no range: a mark such as "fewer than 10" beside one cell and another mark
     beside the next lets a reader work both out from the total at the edges of the ranges (science review,
     12 November 2026: 321 such cells among three-cell tables). What a reader can still use: the hidden cells
     add up to the total minus the shown ones, and each holds at least 1 (zero counts are shown: nobody is
     behind them). So one hidden cell is known, and so are hidden cells that add up to their own number. While
     that is so, the next smallest cell is hidden too (the CSO's warning); when nothing is left to hide, the
     total is withheld. The limit, as in ordinary output checking: this guards against a reader who uses the
     table, not one who also reasons from the order in which this rule hides cells. */
  function shared(counts, threshold) {
    const t = threshold === undefined ? CELL : threshold; if (!whole(t) || t < 1) throw new Error('the threshold must be a whole number of 1 or more');
    const e = check(counts), total = e.reduce((a, [, n]) => a + n, 0);
    const hide = new Set(e.filter(([, n]) => n > 0 && n < t).map(([k]) => k)), rest = e.filter(([k, n]) => !hide.has(k) && n > 0).sort((a, b) => a[1] - b[1]);
    const known = () => { const h = e.filter(([k]) => hide.has(k)); return h.length === 1 || h.reduce((a, [, n]) => a + n, 0) === h.length; };
    while (hide.size && known() && rest.length) hide.add(rest.shift()[0]);
    return { threshold: t, total: hide.size && known() ? 'not shown' : total, hidden: [...hide], cells: e.map(([k, n]) => [k, hide.has(k) ? 'not shown' : n]), warn: hide.size > 0 };
  }

  /* The labelled weaker comparison (report 8.3, row "Before and after with one comparison site"): one place on
     each side, a start value on both, a study with people. Figures only: the report says no valid test or interval
     exists, so none is given. The two usual analyses are shown side by side because for groups that existed
     before the study they "cannot both be unbiased, and may contradict each other" (Van Breukelen 2006).
     g0, g1: arrays of { x: start, y: end } for the comparison side and the other side. */
  function weaker(g0, g1) {
    const ok = g => Array.isArray(g) && g.length >= 2 && g.every(o => o && Number.isFinite(o.x) && Number.isFinite(o.y));
    if (!ok(g0) || !ok(g1)) return null;
    const mean = a => a.reduce((p, q) => p + q, 0) / a.length, st = g => { const mx = mean(g.map(o => o.x)), my = mean(g.map(o => o.y)); return { n: g.length, mx, my, sxx: g.reduce((p, o) => p + (o.x - mx) ** 2, 0), sxy: g.reduce((p, o) => p + (o.x - mx) * (o.y - my), 0) }; };
    const a = st(g0), b = st(g1), sxx = a.sxx + b.sxx, pooledSd = Math.sqrt(sxx / (a.n + b.n - 2));
    const slope = (a.sxy + b.sxy) / sxx;
    // flat is tested on the values themselves: a sum of squares can be a rounding crumb when every start value is the same
    if ((g0.every(o => o.x === g0[0].x) && g1.every(o => o.x === g1[0].x)) || !(sxx > 0) || !Number.isFinite(sxx)) return { change: (b.my - b.mx) - (a.my - a.mx), flat: true };   // every start value on a side is the same: no slope
    return { change: (b.my - b.mx) - (a.my - a.mx), adjusted: (b.my - a.my) - slope * (b.mx - a.mx), slope, startGap: (b.mx - a.mx) / pooledSd };
  }
  const WEAKER_LABEL = 'Comparison with an assumption that cannot be tested';

  /* The lines for file 2. f: { people, concept, age, form, formText, seen, donor } (ids of the answers). */
  function summary(f) {
    const out = [], v = variant(f.form);
    if (f.donor === 'f' || f.donor === 'm') out.push('Cells: every donor or line has one sex, so sex is recorded for the methods and cannot be analysed (report 7(c)13).');
    if (f.donor === 'my') out.push('Cells: male-derived, with the Y chromosome not checked; recorded as such for the methods. Sex cannot be analysed.');
    if (f.donor === 'no' || f.donor === 'later') out.push('Cells: the sex of the donor is not known' + (f.donor === 'later' ? ' yet and will be determined' : '') + '; recorded as such for the methods.');
    if (f.donor === 'both') out.push('Cells: donors of both sexes. Sex can be analysed only across independent donors or lines, never across wells of one donor.');
    if (!f.people) return out.filter(Boolean);
    const C = { sex: 'sex', gender: 'gender', both: 'sex and gender, as two separate questions', none: 'neither sex nor gender', ns: 'sex, as one question (the answer was "Not sure", so Tally plans the minimum of the SAGER guidelines; change it before the stamp)' }[f.concept];
    if (!C) return out.filter(Boolean);
    out.push(`The study needs: ${C}.` + (f.concept === 'none' ? ' Nothing is asked of the participants about either; the methods must say why.' : ''));
    if (f.concept === 'none') return out.filter(Boolean);
    const A = { adult: '16 or 17 and over', teen: 'about 11 to 15', child: 'under about 11', nd: 'not decided' }[f.age] || 'not asked';
    out.push(`Age of those who answer: ${A}. The bands are practice read from large studies (sex only below about 11; an optional gender question with "not sure" from about 11 to 15; adult wording from 16 or 17), not a rule: no authority sets a minimum age.`);
    if (v) out.push(`Wording chosen for the form: ${v.label}. ${note(v)} Sources change: compare again with the source on the day the form is printed.`);
    else if (f.form === 'own') out.push('Wording chosen for the form: the trialist\'s own.');
    else out.push('Wording for the form: not decided.');
    out.push('Tally takes no side between the wordings. Sex and gender are never one combined question; the definition is printed beside the question; a gender or trans question is voluntary.');
    if (f.age === 'child' && (f.concept === 'gender' || f.concept === 'both')) out.push('CAUTION: a gender question is planned for children under about 11. The practice read is sex only at this age, unless the research question needs more.');
    if ((f.age === 'teen' || f.age === 'child') && f.seen && f.seen !== 'anon') out.push(`CAUTION: ${f.seen === 'nd' ? 'who can see an answer is not decided' : 'someone other than the young person can see the answers'}. An answer about gender can be exposed through a parent seeing the form, through school staff, or through small numbers in a class. Safest: filled in without a name, out of others' sight, with no individual answer passed on; the limits of confidentiality said at consent.`);
    if (f.concept === 'gender' || f.concept === 'both') {
      out.push(`Analysis: gender is not a term of Tally's model in this tester. Everyone stays in the main comparison whatever they answer; nobody is dropped, moved to another category or renamed "other". Each category, "prefer not to say" and blank are separate lines, described with counts and values and no test. A category could carry a term of its own only from ${MIN_TERM} people (Harrell's figure for pooling sparse categories in model building: the only number found, and not from a source on gender or small studies).`);
      out.push(`Shared tables: a cell with fewer than ${CELL} people behind it is given as "not shown", with no outcome beside it. Every hidden cell carries that one mark, and further cells are hidden while the hidden ones could be worked out from the total. This guards against a reader of the table, not one who also knows the order in which the rule hides cells (${CELL} is a convention of output checking, the Irish statistics office's example uses 5, and no guidance sets a figure for small studies).`);
      const direct = v && ['sullivan', 'yrbs', 'gss', 'hbsc'].includes(v.id);
      if (f.concept === 'both') out.push('Two questions, sex and gender, let whoever holds the answers work out who is trans. Plan for that as special category data from the start (report section 6; not legal advice).');
      else if (direct) out.push('The wording chosen asks about trans status or identity directly. Plan for the answers as special category data from the start (report section 6; not legal advice).');
    }
    return out.filter(Boolean);
  }
  const api = { CHECKED, VARIANTS, note, formOptions, variant, MIN_TERM, CELL, terms, shared, weaker, WEAKER_LABEL, summary };
  if (typeof window !== 'undefined') window.TrialSexGender = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialSexGender = api;
})();
