// Job ethics-plan (2 Dec 2026): the plan's two optional approval fields (answers.arrive.committee and .licence), their
// way into ARRIVE item 14, old sealed plans unchanged when empty, and the plain default word for the subject.
// Run from tally/: node --test tests/plan-approval.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as Seal from '../seal/seal.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), require = createRequire(import.meta.url);
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
for (const f of ['source/web/i18n.js', 'source/web/plan.js', 'source/web/plan-seal.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const P = ctx.TallyPlan;
require('../source/web/arrive.js');
globalThis.TallyReportWriter = require('../source/web/report-writer.js');
const X = require('../source/web/arrive-export.js');

test('a plan with no subject named uses the plain word, not "animal"', () => {
  const s = P.subj({}); assert.equal(s.one, 'subject'); assert.equal(s.many, 'subjects');
  assert.equal(P.subj({ org: 'mouse' }).one, 'mouse');
});

test('both fields are saved to answers.arrive.committee and .licence, trimmed and capped', () => {
  const a = {}; P.setApproval(a, 'committee', '  University ethics board  '); P.setApproval(a, 'licence', 'P123');
  assert.equal(JSON.stringify(a.arrive), JSON.stringify({ committee: 'University ethics board', licence: 'P123' }));
  assert.equal(JSON.stringify(P.approval(a)), JSON.stringify({ committee: 'University ethics board', licence: 'P123' }));
  P.setApproval(a, 'committee', 'x'.repeat(1000)); assert.equal(a.arrive.committee.length, 300);
});

test('both fields reach ARRIVE item 14 in the export', async () => {
  const a = { groups: ['A', 'B'], share: 'no' }; P.setApproval(a, 'committee', 'Board <1>'); P.setApproval(a, 'licence', 'P123');
  const { rows } = await X.rowsFor({ id: 'p', name: 'S', plan: { answers: a, sealed: null } });
  const r = rows.find(x => x.id === '14'); assert.equal(r.status, 'filled');
  assert.match(X.said(r), /Approved by Board <1>/); assert.match(X.said(r), /P123/);
});

test('empty fields leave no key, so an old sealed plan has the same fingerprint', async () => {
  const old = { groups: ['A', 'B'], share: 'no', smallest: 10 };
  const before = (await Seal.fingerprint({ kind: 'tally-plan', version: 1, answers: JSON.parse(JSON.stringify(old)) })).sha256;
  const a = JSON.parse(JSON.stringify(old)); P.setApproval(a, 'committee', 'Board'); P.setApproval(a, 'committee', '   ');
  assert.equal(JSON.stringify(a), JSON.stringify(old)); assert.ok(!('arrive' in a));
  assert.equal((await Seal.fingerprint({ kind: 'tally-plan', version: 1, answers: a })).sha256, before);
});

test('the sealed plan lists the fields only when filled; an old plan has the list it always had', () => {
  const a = { groups: ['A', 'B'], share: 'no', smallest: 10, measure: 'Weight', n: 6 };
  const names = x => ctx.TallyPlanSeal.items({ plan: { answers: x } }).map(r => r[0]);
  const base = names(a);
  assert.ok(!base.includes('Approved by') && !base.includes('Licence or approval number'));
  const b = JSON.parse(JSON.stringify(a)); P.setApproval(b, 'committee', 'Board'); P.setApproval(b, 'licence', 'P1');
  const n2 = names(b); assert.equal(n2.length, base.length + 2); assert.ok(n2.includes('Approved by') && n2.includes('Licence or approval number'));
  P.setApproval(b, 'committee', ''); P.setApproval(b, 'licence', ''); assert.equal(names(b).join('|'), base.join('|'));
});
