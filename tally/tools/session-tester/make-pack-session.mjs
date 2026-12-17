// Makes a session file from the built-in questions and one vocabulary pack, so a trial zip can hold, for example, a
// psychology question file beside emmi-session.json and the trialist opens each the same way (Stefan's trial,
// 17 November 2026: he could not tell which question set was open). Run from tally/:
//   node tools/session-tester/make-pack-session.mjs psychology out.json
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const here = import.meta.dirname, [id, out] = process.argv.slice(2);
if (!id || !out) { console.error('usage: make-pack-session.mjs <pack id> <out.json>'); process.exit(1); }
const Q = JSON.parse(readFileSync(resolve(here, 'questions.json'), 'utf8'));
const pack = JSON.parse(readFileSync(resolve(here, 'packs', id + '.json'), 'utf8'));
const session = {
  version: `${pack.name} questions, from built-in ${Q.version}`,
  settings: {
    title: `Tally question trial: ${pack.name.toLowerCase()}`,
    notice: `Thank you for trying Tally's questions for a ${pack.name.toLowerCase()}.\n\nAnswer for the study you were given. No answer is wrong, and where you are unsure you can say so.\n\nAt the bottom of every screen you can comment, mark words that are unclear or confusing, and move on with Next anyway.`,
    last: 'Thank you, that is everything.\n\nPlease click Save results and email the file, or click Copy all and paste it into an email.',
    email: 'tally@oscail.app',
  },
  sections: Q.sections, screens: Q.screens, packs: [pack],
};
writeFileSync(resolve(out), JSON.stringify(session, null, 1) + '\n');
console.log('wrote', out);
