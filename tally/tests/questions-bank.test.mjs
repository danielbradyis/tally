// tools/questions-bank.mjs: the bank reader catches each banned word and each row rule (SPEC section 12).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkBank, bankRows } from '../tools/questions-bank.mjs';

const BANNED = /\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis)\b/i;
const row = (id, q, a, fu, ex) => `| ${id} | 1 | no | ${q} | ${a} | default | when · ${fu} | ${ex} |`;
const GOOD = row('F.good (A1)', 'Which column names each {one}?', 'Pick a column · Not sure', 'Follow-up: pick it', 'Ear tags · Store numbers · Shelf marks');
const one = (line) => checkBank('| Id |\n|---|\n' + line, BANNED);

test('a good row passes and is read in full', () => {
  assert.deepEqual(one(GOOD), []);
  const [r] = bankRows(GOOD);
  assert.equal(r.id, 'F.good'); assert.equal(r.answers.length, 2); assert.equal(r.cells, 8);
});
test('each row rule is caught', () => {
  assert.match(one(row('F.a', 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen?', 'Yes · Not sure', '', ''))[0], /15 words/);
  assert.match(one(row('F.b', 'Which column (the first) names each {one}?', 'Yes', '', ''))[0], /bracket/);
  assert.match(one(row('F.c', 'Which, or that, one?', 'Yes', '', ''))[0], /2 commas/);
  assert.match(one(row('F.d', 'Which one?', 'A · B · C · D · E · F', '', ''))[0], /six answers|6 answers/);
  assert.match(one(row('F.e', 'Which one?', 'Not sure · Yes', '', ''))[0], /not the last/);
  assert.match(one('| F.f | 1 | no | Which one? | Yes | default | when |')[0], /7 cells/);
});
test('banned words are caught in the question, answers, follow-up and examples', () => {
  assert.match(one(row('F.g', 'Which test do you want?', 'Yes', '', ''))[0], /question.*Which test/);
  assert.match(one(row('F.h', 'Which one?', 'The null hypothesis · Not sure', '', ''))[0], /answers.*null hypothesis/);
  assert.match(one(row('F.i', 'Which one?', 'Yes', 'Follow-up: name the experimental unit', ''))[0], /follow-up.*experimental unit/);
  assert.match(one(row('F.j', 'Which one?', 'Yes', '', 'The independent variable'))[0], /examples.*independent variable/);
});
test('a file with no rows is a problem', () => { assert.match(checkBank('# nothing', BANNED)[0], /no rows/); });
test('the real bank is read: every row found', () => {
  const md = fs.readFileSync(new URL('../docs/jobs/adaptive-questions-2026-12-03/QUESTION-BANK.md', import.meta.url), 'utf8');
  assert.ok(bankRows(md).length >= 37);
});
test('a "Typed boxes:" row is a list of boxes, so the sentence rules do not apply, but banned words still do', () => {
  assert.deepEqual(one(row('F.t', 'Typed boxes: ethics approval number; health status (living things only); data sharing, funding and interests', 'Typed · Not applicable', '', 'Licence PP1 · Grant 2026 · Archive grant')), []);
  assert.match(one(row('F.u', 'Typed boxes: the experimental unit', 'Typed', '', ''))[0], /banned|experimental unit|must not/i);
});
