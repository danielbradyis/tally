// Job chooser-b, step 6 (1 Dec 2026; API-BRIEF.md "Added 1 Dec after chooser-a"): how a page test picks a field on the right panel's field question.
// The question shows the full two-level chooser, collapsed (the three domains, the search box and Something else), so a word list is no longer a row that
// is always on screen: the test types the study's name in the search box and clicks its row, as a user does.
//   await pickField(page, 'mice');                          // the question in #qf-pack
//   await pickField(page, 'mice', '#rpanel #qf-pack');      // or in the right panel, or '#questions #qf-pack'
// `pack` is the word list's id (the id a row carries in data-fieldpack); 'neutral' is the Something else row. It clicks the row only: Next is the test's.
// MIT License, Copyright (c) 2026 Daniel Brady.

/** The name the chooser shows for a word list: the study of the field tree that names it, or 'Something else' for the plain words. */
export async function fieldName(p, pack) {
  if (pack === 'neutral') return 'Something else';
  const name = await p.evaluate(id => {
    for (const d of window.OSCAIL_FIELD_TREE.domains) for (const q of d.panels) for (const s of q.studies) if ((s.pack || s.id) === id) return s.name;
    return null;
  }, pack);
  if (name === null) throw new Error('field-pick: the field tree has no study with the word list "' + pack + '"');
  return name;
}

/** Search the study's name, then click its row (the first, when the same word list sits under two panels). */
export async function pickField(p, pack, scope = '#qf-pack') {
  await p.fill(scope + ' input.fq', await fieldName(p, pack));
  await p.click(scope + ' [data-fieldpack="' + pack + '"] >> nth=0');
}
