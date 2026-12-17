// Reads the markdown question bank (docs/jobs/adaptive-questions-2026-12-03/QUESTION-BANK.md) and returns the problems
// found in its rows: a design or statistics word where it must not be (the same banned words as questions.json, passed in),
// and the bank's own row rules from its header (question under 15 words, no brackets, at most one comma, five answers at most,
// "Not sure" last when offered). Row shape: | Id | Stage | Guard | Question | Answers | Not sure does | Asked when | Examples |.
// MIT License, Copyright (c) 2026 Daniel Brady.
export const CELLS = 8;
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
export function bankRows(md) {
  return String(md).split(/\r?\n/).filter((l) => /^\|\s*F\.[\w.]+/.test(l)).map((line) => {
    const c = splitRow(line);
    const fu = /follow-up[^|]*/i.exec(c[6] || '');
    return { id: c[0].replace(/\s*\(.*$/, ''), cells: c.length, question: c[3] || '', answers: (c[4] || '').split(' · ').map((a) => a.trim()).filter(Boolean), followUp: fu ? fu[0] : '', examples: c[7] || '' };
  });
}
export function checkBank(md, banned) {
  const problems = [], rows = bankRows(md);
  if (!rows.length) problems.push('bank: no rows found');
  rows.forEach((r) => {
    const p = (m) => problems.push(`bank ${r.id}: ${m}`);
    if (r.cells !== CELLS) p(`has ${r.cells} cells, not ${CELLS}`);
    const words = r.question.split(/\s+/).filter(Boolean).length;
    // A "Typed boxes:" row lists boxes the user types into; it is not a sentence, so the sentence rules do not apply.
    const typed = /^typed boxes:/i.test(r.question);
    if (!r.question) p('no question');
    if (!typed && words >= 15) p(`question has ${words} words, not under 15`);
    if (!typed && /[()[\]]/.test(r.question)) p('question has a bracket');
    const commas = (r.question.match(/,/g) || []).length;
    if (!typed && commas > 1) p(`question has ${commas} commas, at most one`);
    if (r.answers.length > 5) p(`${r.answers.length} answers, at most five`);
    const ns = r.answers.findIndex((a) => /^not sure\b/i.test(a));
    if (ns >= 0 && ns !== r.answers.length - 1) p('"Not sure" is not the last answer');
    [['question', r.question], ['answers', r.answers.join(' ')], ['follow-up', r.followUp], ['examples', r.examples]].forEach(([k, t]) => {
      const m = t.match(banned); if (m) p(`${k} asks the user to know statistics: "${m[0]}"`);
    });
  });
  return problems;
}
